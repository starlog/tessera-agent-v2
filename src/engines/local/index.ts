// 이 컴퓨터의 모델(Ollama, LM Studio)로 일하는 엔진
import { randomUUID } from 'node:crypto'
import { ai, type Tongue } from '../../aiwords.ts'
import { groupsOf } from '../../tools/crafthelp.mjs'
import { safeEnv } from '../env.ts'
import { openServers } from '../mcp.ts'
import { notesOf } from '../notes.ts'
import type { Engine, EngineHome, EngineKind, Events, Job } from '../types.ts'
import { converse } from './converse.ts'
import { discreet } from './manner.ts'
import { listModels, look, NAME, placeOf, prepare, reload, START_CONTEXT, tryOut, URLS, type Kind, type LocalModel } from './models.ts'
import { shelf, type LocalTool } from './shelf.ts'
import { openTalks } from './talks.ts'

const THINK = '생각하고 있어요'
const LOST = '(이 컴퓨터에 앞의 대화 기록이 없어 새로 시작합니다. 앞의 내용이 필요하면 주인에게 물으세요.)\n\n'
const why = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** 로컬 모델은 할 수 있는 것과 없는 것을 분명히 적어 주어야 한다 */
const addsNow = (lang?: Tongue) => ai(lang, '지금은 {0}이다. 웹 검색과 Slack, 메일 같은 연결은 지금 쓸 수 없다. 파일 쓰기, 고치기, 지우기와 명령 실행도 할 수 없다. 대시보드에서 허용해도 되지 않으니 허용해 달라고 하지 말고, 할 수 없다고 말한다. 도구 목록에 있는 것만 쓴다. 무엇을 하겠다고 말한 답에서는 도구도 함께 부른다. 도구 없이 말만 하면 거기서 일이 끝난다.', new Date().toLocaleString(lang === 'en' ? 'en-US' : 'ko-KR', { dateStyle: 'full', timeStyle: 'short' }))

function systemOf(job: Job): string {
  if (job.mode === 'chat') return job.system // 기억은 주인만의 것이라 채팅에는 주지 않는다
  return [
    job.system,
    addsNow(job.lang),
    notesOf(job),
    job.memo ?? '',
  ].filter(Boolean).join('\n\n')
}

/** 비서의 도구와 주인이 연결한 도구를 한데 모은다 */
async function toolsOf(job: Job, on: Events): Promise<{ tools: LocalTool[]; close(): void }> {
  const own = job.tools.list().map((t): LocalTool => ({ ...t, call: input => job.tools.call(t.name, input) }))
  if (job.mode === 'chat' || !job.servers || !Object.keys(job.servers).length) return { tools: own, close() {} }
  const box = await openServers(job.servers, { env: safeEnv(), cwd: job.cwd, signal: job.signal })
  on.links?.(box.links)
  const theirs = box.tools.map((t): LocalTool => ({
    ...t,
    async call(input) {
      const a = await on.approve({ tool: t.name, input })
      if (!a.ok) return { content: [{ type: 'text', text: a.why || ai(job.lang, '허락되지 않은 도구입니다') }], error: true, refused: true }
      job.signal.throwIfAborted()
      return t.call(input)
    },
  }))
  return { tools: [...own, ...theirs], close: box.close }
}

const n = (v: number) => v.toLocaleString('ko-KR')
const aboutOf = (m: LocalModel): string => [
  m.tools && '도구 사용 가능', m.vision === false ? '그림을 보지 못해 미리보기를 확인할 수 없음' : m.vision && '그림 보기 가능',
  m.max && `문맥 최대 ${n(m.max)}`, m.size && `${(m.size / 1e9).toFixed(1)} GB`,
  m.isLoaded ? (m.loaded ? `지금 문맥 ${n(m.loaded)}으로 불러와 있음` : '지금 불러와 있음') : '첫 일에서 불러오므로 시간이 걸림',
].filter(Boolean).join(' · ')

export const localKind = (kind: Kind): EngineKind => ({
  open: home => local(kind, home),
  title: kind === 'lmstudio' ? 'LM Studio, Bionic' : NAME[kind],
  about: '이 컴퓨터의 모델로 일합니다. 웹 검색, claude.ai에 붙은 연결(Slack, Gmail 등), 폴더에 쓰기와 실행하기는 쓸 수 없습니다. 아바타, 만들기, 기억, mcp.json의 도구는 됩니다.',
  ...(kind === 'lmstudio' && { badge: 'bionic' }),
  fields: [
    { key: 'url', label: '서버 주소', type: 'url', initial: URLS[kind] },
    { key: 'model', label: '모델', type: 'model' },
    { key: 'context', label: '문맥 크기 (토큰, 32000 이상을 권합니다)', type: 'number', initial: START_CONTEXT },
    { key: 'key', label: 'API 토큰 (서버가 요구할 때만)', type: 'secret' },
  ],
  tidy(o) {
    const { url, model, context, key } = placeOf(kind, o)
    if (!model) throw new Error('모델을 고르세요')
    return { url, model, context, key }
  },
  models: async o => (await listModels(placeOf(kind, { ...o, model: '' }))).map(m => ({ id: m.id, name: m.name, about: aboutOf(m), ...(m.tools === false && { warn: '도구를 쓰도록 훈련되지 않아 비서로 쓰기 어렵습니다' }) })),
  buttons: [
    {
      id: 'test', label: '시험하기', doing: '모델에 말을 걸고 있습니다. 처음에는 불러오느라 몇 분 걸릴 수 있습니다',
      async run(o) {
        const r = await tryOut(placeOf(kind, o)), sec = (r.ms / 1000).toFixed(1)
        return r.tools ? `${sec}초 만에 답했습니다. 도구도 쓸 수 있습니다.` : `${sec}초 만에 답했습니다. 하지만 도구를 부르지 않았습니다. 비서로 쓰기 어려울 수 있습니다.`
      },
    },
    ...(kind === 'lmstudio' ? [{
      id: 'reload', label: '이 문맥으로 다시 불러오기', doing: '모델을 다시 불러오고 있습니다',
      async run(o: Record<string, unknown>) { await reload(placeOf(kind, o)); return '정한 문맥으로 불러왔습니다.' },
    }] : []),
  ],
})

export function local(kind: Kind, { dir, options }: EngineHome): Engine {
  const talks = openTalks(dir)
  return {
    name: kind,
    // 그림을 못 보는 모델이면 converse가 뺀다
    can: { resume: true, images: true, steer: true, chat: true, rereads: true },
    adds: addsNow,

    async check() {
      try { await look(placeOf(kind, options)); return { ok: true } } catch (e) { return { ok: false, why: why(e) } }
    },

    async run(job, on) {
      const more: string[] = []
      job.onMore(text => { more.push(text) })
      let session = job.session, close = () => {} // 새 대화는 기록을 남긴 뒤에야 번호를 준다
      try {
        on.step('모델을 준비하고 있어요')
        const to = await prepare(placeOf(kind, options), job.signal)
        const before = session ? talks.read(session) : null
        const messages = before ?? [], text = (session && !before ? ai(job.lang, LOST) : '') + job.text, id = session ?? randomUUID()
        const box = await toolsOf(job, on)
        close = box.close
        const rack = shelf(box.tools, messages, groupsOf(job.lang), job.lang)
        rack.hear(text)
        const out = await converse({
          to, system: systemOf(job), messages, text, lang: job.lang, shelf: rack, signal: job.signal,
          more() { const L = more.splice(0); L.forEach(rack.hear); return L },
          onBlock(b) {
            if (b.type === 'thinking') on.step(THINK)
            else if (b.type === 'tool_use') on.step(rack.find(b.name ?? '')?.doing ?? THINK)
          },
          onNote(said) { const s = discreet(said, job.lang); if (s) on.note(s) },
          onUsage(u) { on.usage({ ...u, ...(u.input && { context: { used: u.input + u.output, max: to.context } }) }) },
          onSave() { talks.save(id, messages, job.lang); session = id },
        })
        return { text: out.join('\n\n'), session: id }
      } catch (e) {
        return { text: '', error: why(e), ...(session && { session }) }
      } finally { close() }
    },

    async forget(session) { talks.drop(session) },
  }
}
