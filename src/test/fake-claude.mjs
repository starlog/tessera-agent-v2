#!/usr/bin/env node
// 시험에서 claude 대신 쓰는 프로그램. 진짜와 같은 모양으로 주고받는다. AI는 부르지 않는다
// FAKE_SCENE: contract.ts의 장면. 없으면 받은 말에 적힌 대로 한다
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { connect } from './mcp-client.ts'

const a = process.argv.slice(2), E = process.env, login = E.FAKE_LOGIN || 'claude.ai', put = o => console.log(JSON.stringify(o))
const lines = () => readline.createInterface({ input: process.stdin })
const control = (m, response) => put({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } })

if (a[0] === '--version') { console.log(`${E.FAKE_VERSION || '2.1.400'} (Claude Code)`); process.exit() }
if (a[0] === 'auth') { console.log(JSON.stringify({ loggedIn: login !== 'no', authMethod: login, email: 'secret@example.com' })); process.exit(login === 'no' ? 1 : 0) }
if (a[0] === 'mcp') { console.log('Checking MCP server health…\n\nclaude.ai Slack: https://mcp.slack.com/mcp - ✔ Connected\nclaude.ai Microsoft 365: https://secret.example/mcp - ! Needs authentication\nclaude.ai 고장: https://x.example/mcp - ✗ Failed to connect\nblender: uvx mcp - ✔ Connected'); process.exit() }
if (a.includes('--no-session-persistence')) { // 사용률만 묻는다
  const resets_at = new Date(Date.now() + 86_400_000).toISOString()
  for await (const l of lines()) {
    const m = JSON.parse(l)
    if (m.type !== 'control_request') throw new Error('AI를 불렀다')
    control(m, m.request.subtype === 'initialize' ? { account: { email: 'secret@example.com' }, ...(!E.FAKE_NOMODELS && { models: [{ value: 'default', resolvedModel: 'claude-big-2', displayName: 'Default (recommended)' }, { value: 'big', resolvedModel: 'claude-big-2', displayName: 'Big 2' }, { value: 'claude-big-1', displayName: 'Big 1' }, { value: '--evil', displayName: 'x' }, { value: 1 }] }) } : m.request.subtype === 'get_usage' ? { subscription_type: 'secret-plan', rate_limits: { limits: [{ kind: 'session', percent: 12, resets_at }, { kind: 'weekly_all', percent: 34, resets_at }, { kind: 'weekly_scoped', percent: 2, resets_at, scope: { model: { display_name: 'Fable' } } }, { kind: '모르는 것', percent: 1 }] } } : {})
  }
  process.exit()
}

const opt = k => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined), resume = a.includes('--resume'), sid = opt('--resume') ?? opt('--session-id')
const config = JSON.parse(fs.readFileSync(opt('--mcp-config'), 'utf8')).mcpServers, file = path.join(path.dirname(opt('--mcp-config')), `${sid}.fake`)
if (resume && !fs.existsSync(file)) { console.error(`No conversation found with session ID: ${sid}`); process.exit(1) }
// 진짜처럼, 이어 할 때는 처음 받은 지시문을 그대로 쓴다
const state = resume ? JSON.parse(fs.readFileSync(file, 'utf8')) : { prompt: fs.readFileSync(opt('--append-system-prompt-file'), 'utf8'), heard: [] }
const plain = s => s.replace(/[^a-zA-Z0-9_-]/g, '_'), tools = [...(opt('--tools') ?? 'Bash,Read,Write').split(',').filter(Boolean), ...Object.keys(config).map(k => `mcp__${plain(k)}__x`), ...(E.FAKE_EXTRA ? [E.FAKE_EXTRA] : [])]
put({ type: 'system', subtype: 'init', session_id: sid, tools, mcp_servers: Object.keys(config).map(name => ({ name, status: 'connected' })) })

const wait = ms => new Promise(ok => setTimeout(ok, ms)), mine = { parent_tool_use_id: null }
const end = (result, is_error = false) => put({ type: 'result', is_error, result, usage: { input_tokens: 10, cache_read_input_tokens: 5, output_tokens: 3 } })
async function call(server, name, input) {
  const s = config[server], mcp = connect({ name: server, ...s })
  try { return await mcp.call(name, input) } finally { mcp.close() }
}
const textOf = r => r.content.map(c => c.text ?? c.mimeType).join(' ')
const use = (id, name, input = {}) => {
  put({ type: 'stream_event', ...mine, event: { type: 'content_block_start', content_block: { type: 'tool_use', id, name, input: {} } } })
  put({ type: 'assistant', ...mine, message: { content: [{ type: 'tool_use', id, name, input }] } })
}
const say = (text, more = mine) => put({ type: 'assistant', ...more, message: { content: [{ type: 'text', text }] } })

async function answer(text) {
  const { heard } = state
  if (E.FAKE_SCENE === 'hang' || text === '오래') return
  if (E.FAKE_SCENE === 'fail') return end('한도를 다 썼습니다', true)
  if (E.FAKE_SCENE === 'tool') return end(textOf(await call('studio', 'say', { text: '안녕' })))
  if (E.FAKE_SCENE === 'echo') { await wait(60); return end(heard.join(' / ')) }
  const pet = /(?:주인이 한 말|What the owner said|주인의 요청|What the owner asked for): (".*")$/.exec(text) // 반려동물에게 한 말(petdesk.ts)
  if (pet) return answer(JSON.parse(pet[1]))
  if (text.startsWith('세계 ')) return end(textOf(await call('studio', ...JSON.parse(text.slice(3)))))
  if (text.startsWith('묻기 ')) { const [tool_name, input] = JSON.parse(text.slice(3)); if (!config.approval) return end('물을 곳이 없습니다'); return end(textOf(await call('approval', 'request', { tool_name, input }))) }
  if (text === '차근차근') {
    say('벽부터 쌓아 볼게요.'); use('a', 'mcp__studio__say'); say('남이 한 말', { parent_tool_use_id: 'a' })
    put({ type: 'user', ...mine, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a', content: 'ok' }] } })
    say('이제 찾아볼게요.'); use('b', 'mcp__claude_ai_Slack__slack_search'); use('c', 'Read'); say('다 됐어요.')
    return end('다 됐어요.')
  }
  if (text.endsWith('살림'))  {
    const at = opt('--append-system-prompt-file')
    return end(JSON.stringify({ argv: a, pid: process.pid, resume, prompt: state.prompt, files: [opt('--mcp-config'), at].map(f => [f, fs.existsSync(f) && fs.statSync(f).mode & 0o777]), config, key: E.TESSERA_KEY ?? null, quiet: E.CLAUDE_CODE_DISABLE_AUTO_MEMORY ?? null }))
  }
  end(`했습니다: ${text}`)
}
lines().on('line', async l => {
  const m = JSON.parse(l)
  if (m.type === 'control_request') return E.FAKE_MUTE || control(m, { totalTokens: 30_000, maxTokens: 200_000 })
  state.heard.push(m.message.content)
  fs.writeFileSync(file, JSON.stringify(state))
  put({ ...m, isReplay: true })
  // 진짜처럼, 말에 적힌 @경로의 파일을 도구 없이 읽어 붙인다
  const files = [...m.message.content.matchAll(/(?:^|\s)@(?:"([^"]+)"|(\S+))/g)].flatMap(x => { try { return [fs.readFileSync(path.resolve(x[1] ?? x[2]), 'utf8')] } catch { return [] } })
  await answer(m.message.content + files.map(s => `\n[붙인 파일] ${s}`).join(''))
}).on('close', () => process.exit(0))
