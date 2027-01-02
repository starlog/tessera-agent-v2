// 이용자가 설치하고 로그인한 Claude Code를 claude -p로 부리는 엔진.
// 비서의 도구는 본체의 승인 문이 지키고, 그 밖의 도구는 접근 수준에서 허락한 것만 켜고 on.approve가 지킨다
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ai, type Tongue } from '../../aiwords.ts'
import { openBridge, type Bridge } from '../../core/bridge.ts'
import { plain } from '../../policy/foreign.ts'
import { flatRules } from '../../policy/read-rules.ts'
import { safeEnv } from '../env.ts'
import { notesOf } from '../notes.ts'
import type { Engine, EngineHome, EngineKind, Events, Job, Reach, Result, ToolResult } from '../types.ts'
import { findClaude } from './find.ts'
import { startAgent, type Agent, type Ears } from './agent.ts'
import { check, limits, modelsOf, stateOf, unfit, versionOf, type Program } from './status.ts'

const THINK = '생각하고 있어요'
const LOST = '(이 컴퓨터에 앞의 대화 기록이 없어 새로 시작합니다. 앞의 내용이 필요하면 주인에게 물으세요.)\n\n'
const STOPPED = '멈췄습니다'
const TEMP = /^(mcp-.*\.json|prompt-.*\.md)$/

/** 일하는 중에 화면에 보일 말. 비서의 도구는 ToolInfo.doing을 쓴다 */
const DOING: Record<string, string> = {
  Read: '파일을 읽고 있어요', Grep: '파일을 찾아보고 있어요', Glob: '파일을 찾아보고 있어요',
  WebSearch: '웹에서 찾아보고 있어요', WebFetch: '웹 페이지를 읽고 있어요',
  Agent: '여러 갈래로 나눠 알아보고 있어요', ToolSearch: '쓸 도구를 고르고 있어요',
}

/** 세계 밖에 닿는 길을 모두 뺀다: claude.ai 커넥터와 다른 MCP, 내장 도구, 설정과 CLAUDE.md, 스킬, 자동 기억. 채팅과 기본 접근 수준에서 쓴다 */
const closedArgs = (own: string) => [
  '--strict-mcp-config', '--settings', JSON.stringify({ permissions: { defaultMode: 'default', disableAutoMode: 'disable', disableBypassPermissionsMode: 'disable', blockReadsOutsideWorkingDirectories: true, allow: [own], deny: ['Read'] } }), // Read를 막으면 말에 적힌 @경로도 붙이지 않는다
]
const QUIET = { CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' }

interface Desk {
  agent: Agent
  /** 이것이 달라지면 새로 켠다 */
  sig: string
  session: string
  /** 지금 하는 일. 승인을 물을 곳이다 */
  on: Events | null
  /** AI에게 줄 글의 언어 */
  lang?: Tongue
  timer?: NodeJS.Timeout
  wipe(): void
}

function cleanModel(v: unknown): string {
  const s = String(v ?? '').trim()
  if (s.length > 200 || s.startsWith('-') || /[\s\x00-\x1f]/.test(s)) throw new Error('모델 이름이 올바르지 않습니다')
  return s
}

export const claudeKind: EngineKind = {
  open: claude,
  title: 'Claude Code',
  about: '이 컴퓨터에 설치하고 로그인한 Claude Code를 claude -p로 부립니다. 고르기 전에 자기 요금제의 약관에 맞는지 확인하세요.',
  fields: [
    { key: 'model', label: '모델', type: 'model', typed: true },
    {
      key: 'warm', label: '답한 뒤 Claude Code 켜 두기', type: 'choice', initial: 5,
      choices: [{ value: 0, label: '켜 두지 않기' }, { value: 5, label: '5분' }, { value: 10, label: '10분' }, { value: 30, label: '30분' }],
      note: '켜 둔 동안 이어서 말하면 답이 빨리 시작하고 문맥이 천천히 찹니다. 대신 이 컴퓨터의 메모리를 더 씁니다. 세계의 채팅에는 적용되지 않습니다.',
    },
  ],
  models: o => modelsOf({ bin: findClaude(String(o.bin ?? '')), env: safeEnv(), cwd: os.tmpdir() }),
  tidy(o) {
    const warm = Number(o.warm ?? 5)
    if (![0, 5, 10, 30].includes(warm)) throw new Error('켜 둘 시간을 목록에서 고르세요')
    return { model: cleanModel(o.model), warm }
  },
}

export function claude({ dir, options, settings }: EngineHome): Engine {
  const text = (k: string) => (typeof options[k] === 'string' ? options[k].trim() : '')
  const count = (k: string, or: number, most: number) => { const n = Number(options[k] ?? or); return Number.isFinite(n) ? Math.min(most, Math.max(0, n)) : or }
  const binOf = () => findClaude(text('bin')) // 부를 때마다 찾는다. 켜 둔 동안 설치하거나 옮길 수 있다
  const warmFor = () => count('warm', 5, 60) * 60_000 // 답한 뒤 켜 두는 시간(분). 이어서 말하면 도구 목록이 문맥에 다시 쌓이지 않는다
  const most = count('keep', 2, 10) // 켜 둘 수
  const env = { ...safeEnv(), MCP_TOOL_TIMEOUT: String(20 * 60_000), ...QUIET } // 승인을 오래 기다릴 수 있다

  const warm = new Map<string, Desk>(), busy = new Set<Desk>(), ending = new Map<string, Promise<void>>()
  let bridge: Promise<Bridge> | null = null, closed = false

  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  for (const f of fs.readdirSync(dir)) if (TEMP.test(f)) fs.rmSync(path.join(dir, f), { force: true }) // 갑자기 꺼져 남은 것
  const cwdOf = (): Program => ({ bin: binOf(), env, cwd: dir })

  /** 일을 맡길 수 있는 판인지 본다. 까닭이 있으면 맡기지 않는다. 같은 파일은 한 번만 켜 본다 */
  let fine = ''
  async function refuse(): Promise<string | undefined> {
    const at = cwdOf(), st = fs.statSync(at.bin, { throwIfNoEntry: false }), key = st ? `${at.bin} ${st.ino} ${st.mtimeMs} ${st.size}` : ''
    if (key && key === fine) return undefined
    const why = unfit(await versionOf(at))?.why
    if (!why) fine = key
    return why
  }

  // ---------- 세션마다 알려 준 기억 ----------
  // claude는 대화를 이을 때 처음 받은 지시문을 그대로 쓴다. 그 뒤에 바뀐 기억은 말로 알려야 한다. 내용은 적지 않고 같은지만 알 수 있게 남긴다
  const TOLD = path.join(dir, 'told.json'), hash = (s: string) => createHash('sha256').update(s).digest('hex')
  const told = new Map<string, string>()
  try { for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(TOLD, 'utf8')))) told.set(k, String(v)) } catch { /* 처음 */ }
  function remember(session: string, aside: string | null): void {
    if (aside === null ? !told.delete(session) : told.get(session) === hash(aside)) return
    if (aside !== null) { told.delete(session); told.set(session, hash(aside)) }
    while (told.size > 1000) told.delete(told.keys().next().value!)
    fs.writeFileSync(TOLD + '.tmp', JSON.stringify(Object.fromEntries(told)), { mode: 0o600 })
    fs.renameSync(TOLD + '.tmp', TOLD)
  }
  function asideOf(job: Job): string {
    if (job.mode === 'chat') return ''
    return job.memo ?? ''
  }

  function systemOf(job: Job): string { const notes = notesOf(job); return job.system + (notes && ai(job.lang, '\n\n## 주인이 적어 둔 지시\n{0}', notes)) }

  /** 켜 줄 내장 도구. ToolSearch는 비서의 도구 목록을 나눠 읽게 할 뿐이다 */
  function builtinsOf({ mode, reach }: Job): string[] {
    if (mode === 'chat') return []
    return ['ToolSearch', ...(reach?.files ? ['Read', 'Grep', 'Glob'] : []), ...(reach?.search ? ['WebSearch'] : []), ...(reach?.fetch ? ['WebFetch'] : [])]
  }
  /** 맞춤 수준의 설정. settings.json에 접근 수준을 더해 옮겨 적는다. 규칙의 경로가 같은 뜻이 되도록 같은 폴더에 둔다.
   * 웹과 연결의 allow는 뺀다. 남겨 두면 claude가 본체에 묻지 않고 부른다. allowedMcpServers는 고른 커넥터까지 막으므로 쓰지 않는다 */
  function settingsFor({ files, ask, flat = [], links }: Reach): { file: string; raw: string } {
    if (!settings) throw new Error('settings.json의 경로가 없습니다. 허락 규칙 없이 켜지 않습니다')
    const raw = fs.readFileSync(settings, 'utf8'), all = JSON.parse(raw)
    const p = (all.permissions ??= {})
    p.allow = (Array.isArray(p.allow) ? p.allow : []).filter((r: unknown) => /^(Read|Grep|Glob)\b/.test(String(r)))
    // ask가 allow보다 앞선다. 웹은 언제나 본체에 묻게 한다. 적지 않으면 claude가 미리 믿는 주소(docs.python.org 등)를 묻지 않고 연다
    p.ask = [...(Array.isArray(p.ask) ? p.ask : []), 'WebSearch', 'WebFetch', ...(ask ? ['Read', 'Grep', 'Glob'] : [])]
    p.blockReadsOutsideWorkingDirectories = true
    if (files && flat.length) p.deny = [...(Array.isArray(p.deny) ? p.deny : []), ...flat.flatMap(f => flatRules(f) ?? (() => { throw new Error(`${f}의 하위 폴더를 막을 수 없어 시작하지 않았습니다. 대시보드의 권한에서 이 폴더를 빼세요`) })())]
    if (!files) {
      delete p.additionalDirectories
      p.deny = [...(Array.isArray(p.deny) ? p.deny : []), 'Read']
    }
    all.deniedMcpServers = [...(Array.isArray(all.deniedMcpServers) ? all.deniedMcpServers : []), ...links.off.map(n => ({ serverName: `claude.ai ${n}` }))]
    const file = settings.replace(/(\.json)?$/, '.link.json'), next = JSON.stringify(all, null, 2) + '\n'
    fs.writeFileSync(file + '.tmp', next, { mode: 0o600 })
    fs.renameSync(file + '.tmp', file)
    return { file, raw: next }
  }

  // ---------- 켜고 끄기 ----------
  /** 같은 세션을 두 곳에서 쓰지 않도록, 다 꺼질 때까지 새로 켜지 않는다 */
  function leave(d: Desk, how: 'end' | 'kill'): void {
    clearTimeout(d.timer)
    if (warm.get(d.session) === d) warm.delete(d.session)
    d.agent[how]()
    const gone = d.agent.gone.then(() => { if (ending.get(d.session) === gone) ending.delete(d.session) })
    ending.set(d.session, gone)
  }
  function park(d: Desk): void {
    if (!warmFor() || !most || closed || d.agent.dead) return leave(d, 'end')
    d.wipe()
    warm.set(d.session, d)
    d.timer = setTimeout(() => leave(d, 'end'), warmFor())
    d.timer.unref()
    void d.agent.gone.then(() => { if (warm.get(d.session) === d) { clearTimeout(d.timer); warm.delete(d.session) } })
    if (warm.size > most) leave(warm.values().next().value!, 'end')
  }

  /** claude가 허락되지 않은 도구를 쓰려 할 때 부르는 도구. 조금이라도 어긋나면 거절한다 */
  async function permit(d: { on: Events | null; lang?: Tongue }, own: string, input: unknown): Promise<ToolResult> {
    const { tool_name: tool, input: values = {} } = (input ?? {}) as { tool_name?: unknown; input?: unknown }
    let a: { ok: boolean; why?: string } = { ok: false }
    if (typeof tool !== 'string' || !d.on) a.why = ai(d.lang, '확인할 수 없어 거절했습니다')
    else if (tool.startsWith(own + '__')) a.ok = true // 비서의 도구는 부를 때 본체가 묻는다
    else try { a = await d.on.approve({ tool, input: values }) } catch { a.why = ai(d.lang, '승인을 물을 수 없습니다') }
    return { content: [{ type: 'text', text: JSON.stringify(a.ok === true ? { behavior: 'allow', updatedInput: values } : { behavior: 'deny', message: a.why || ai(d.lang, '거절함') }) }] }
  }

  async function start(job: Job, session: string, old: boolean, sig: string, file: string): Promise<Desk> {
    const studio = job.tools.mcp(), own = `mcp__${studio.name}`, open = job.mode !== 'chat' && !!job.reach, id = randomUUID()
    const config = path.join(dir, `mcp-${id}.json`), prompt = path.join(dir, `prompt-${id}.md`)
    const now: { on: Events | null; lang?: Tongue } = { on: null }
    const spec = ({ command, args, env }: typeof studio) => ({ type: 'stdio', command, args, env })
    let shut = () => {}
    const servers: Record<string, unknown> = {}
    if (open) {
      bridge ??= openBridge()
      const door = (await bridge).add({
        list: () => [{ name: 'request', about: ai(job.lang, '도구를 써도 되는지 주인에게 묻는다. Claude Code가 부르며 모델이 직접 부르지 않는다'), schema: { type: 'object', properties: { tool_name: { type: 'string' }, input: { type: 'object' }, tool_use_id: { type: 'string' } }, required: ['tool_name', 'input'] } }],
        call: (_, input) => permit(now, own, input),
      })
      shut = door.close
      Object.assign(servers, job.servers, { approval: spec(door.server) })
    }
    servers[studio.name] = spec(studio)

    // 토큰과 기억은 명령줄에 적지 않는다. 명령줄은 이 컴퓨터의 다른 사용자도 볼 수 있다
    fs.writeFileSync(config, JSON.stringify({ mcpServers: servers }), { mode: 0o600 })
    fs.writeFileSync(prompt, systemOf(job) + asideOf(job), { mode: 0o600 })
    const wipe = () => { for (const f of [config, prompt]) fs.rmSync(f, { force: true }) }
    const agent = startAgent(binOf(), [
      '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--replay-user-messages', '--include-partial-messages', '--verbose',
      '--permission-mode', 'default', old ? '--resume' : '--session-id', session,
      '--append-system-prompt-file', prompt, '--mcp-config', config,
      '--tools', builtinsOf(job).join(','), '--setting-sources', '', '--disable-slash-commands',
      ...(!open ? closedArgs(own) : [...(job.reach!.links.use.length ? [] : ['--strict-mcp-config']), '--settings', file, '--permission-prompt-tool', 'mcp__approval__request', '--allowedTools', own]),
      ...(text('model') ? ['--model', text('model')] : []),
    ], { cwd: job.cwd, env })
    void agent.gone.then(() => { wipe(); shut() })
    return Object.assign(now, { agent, sig, session, wipe })
  }

  async function run(job: Job, on: Events): Promise<Result> {
    const model = cleanModel(options.model)
    const chat = job.mode === 'chat', set = chat || !job.reach ? { file: '', raw: '' } : settingsFor(job.reach)
    const names = job.tools.list().map(t => t.name), doing = new Map(job.tools.list().map(t => [`mcp__${job.tools.mcp().name}__${t.name}`, t.doing]))
    const sig = JSON.stringify([binOf(), model, job.mode, job.cwd, systemOf(job), job.reach, set.raw, names, job.tools.mcp(), job.servers]), aside = asideOf(job)
    let session = job.session, begun = false, d: Desk | null = null, stray = ''
    const more: string[] = [], said: string[] = [] // said는 새로 켜게 되면 다시 할 말이다

    job.onMore(s => { said.push(s); if (d && begun) d.agent.add(s); else more.push(s) })
    const halt = () => { if (d) leave(d, 'kill') }
    job.signal.addEventListener('abort', halt)
    const ears: Ears = {
      onTool: name => on.step(doing.get(name) ?? DOING[name] ?? (name.startsWith('mcp__') ? `${name.replace(/^mcp__(claude_ai_)?/, '').split('__')[0]!.replaceAll('_', ' ')}에서 일을 보고 있어요` : '일하고 있어요')),
      onThink: () => on.step(THINK),
      onNote: s => on.note(s),
      onUsage: u => on.usage(u),
      onStart(id, servers, tools) {
        // 켜 달라고 한 것 말고 다른 도구가 있으면 아무것도 하기 전에 끈다. 나중에 붙는 커넥터는 여기서 보이지 않을 수 있고, 그 도구는 승인 문이 막는다
        const mcp = [job.tools.mcp().name, 'approval', ...Object.keys(job.servers ?? {})].map(s => `mcp__${plain(s)}__`), builtins = builtinsOf(job), loose = !!job.reach?.links.use.length
        const odd = tools ? tools.filter(x => (x.startsWith('mcp__') ? !loose && !mcp.some(s => x.startsWith(s)) : !builtins.includes(x))) : ['?']
        if (odd.length) { stray = odd.slice(0, 5).join(', '); return halt() }
        session = id || d!.session
        const mine = Object.keys(job.servers ?? {}), list = servers.flatMap(s => { const state = stateOf(s.status); return mine.includes(s.name) && state !== 'wait' ? [{ name: s.name, state }] : [] })
        if (!chat && list.length) on.links?.(list)
      },
    }

    try {
      const no = await refuse()
      if (no) return { text: '', error: no, ...(session && { session }) }
      for (let lost = false; ; lost = true) {
        const old = lost ? undefined : job.session, kept = old && warm.get(old)
        if (kept && kept.sig === sig && !kept.agent.dead) {
          clearTimeout(kept.timer)
          warm.delete(kept.session)
          d = kept
        } else {
          if (kept) leave(kept, 'end')
          if (old) await ending.get(old)
          if (job.signal.aborted) return { text: '', error: STOPPED, ...(session && { session }) }
          d = await start(job, old ?? randomUUID(), !!old, sig, set.file)
        }
        busy.add(d)
        d.on = on
        d.lang = job.lang
        if (job.signal.aborted) halt() // 켜는 사이에 멈췄다
        const news = old && !chat && told.get(old) !== hash(aside) ? ai(job.lang, '(알림: 비서의 기억이 바뀌었습니다. 앞에 적힌 것 대신 이것을 봅니다.){0}\n\n## 주인의 말\n', aside || '\n지금은 적어 둔 기억이 없습니다.') : ''
        begun = true
        const first = (lost ? ai(job.lang, LOST) : '') + news + job.text, heard = await d.agent.turn([first, ...(lost ? said : more.splice(0))], ears)
        begun = false
        busy.delete(d)
        d.on = null

        if (stray) return { text: '', error: `허락하지 않은 도구가 켜져 있어 시작하지 않았습니다: ${stray}` }
        if (job.signal.aborted) return { text: '', error: STOPPED, ...(session && { session }) }
        if (heard.alive) {
          const { text } = heard, id = session ?? d.session
          d.session = id
          if (!chat) remember(id, aside)
          if (chat) leave(d, 'end')
          else park(d)
          return { text, session: id }
        }
        if (old && /No conversation found/i.test(heard.error ?? '')) { session = undefined; remember(old, null); continue }
        return { text: heard.text, error: heard.error ?? 'claude가 꺼졌습니다', ...(session && { session }) }
      }
    } finally { job.signal.removeEventListener('abort', halt) }
  }

  return {
    name: 'claude',
    can: { resume: true, images: true, steer: true, chat: true, files: true },
    check: () => check(cwdOf()),
    limits: () => limits(cwdOf()),
    async run(job, on) {
      try { return await run(job, on) } catch (e) { return { text: '', error: e instanceof Error ? e.message : String(e), ...(job.session && { session: job.session }) } }
    },
    /** 켜 둔 것과 남긴 표시를 지운다. Claude Code가 스스로 적은 대화 기록(~/.claude)은 건드리지 않는다 */
    async forget(session) {
      const d = warm.get(session)
      if (d) leave(d, 'end')
      remember(session, null)
      await ending.get(session)
    },
    async close() {
      closed = true
      for (const d of [...warm.values()]) leave(d, 'end')
      for (const d of [...busy]) leave(d, 'kill')
      await Promise.all(ending.values())
      await (await bridge)?.close()
    },
  }
}
