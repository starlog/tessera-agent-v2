// 앱을 진짜로 켜 보는 시험: 창에 대시보드가 뜨고, claude가 도구를 부르고, 끄면 남는 프로세스가 없다.
// 가짜 서버와 가짜 claude를 쓰므로 .env와 진짜 계정은 건드리지 않는다
import electron from 'electron'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { fakeClaude } from '../src/test/fake-program.ts'
import { fakeServer, KEY } from '../src/test/fake-server.ts'

/** 묶은 앱을 시험할 때 그 실행 파일의 경로. Finder에서 켠 것처럼 짧은 PATH로 켠다 */
const APP = process.env.APP ? path.resolve(process.env.APP) : ''
const at = p => fileURLToPath(new URL(p, import.meta.url))
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tessera-desktop-'))), bin = fakeClaude(dir), w = await fakeServer()
let out = '', p, exit
const until = async (f, what) => {
  for (let i = 0; i < 100; i++) { const v = await f(); if (v) return v; await pause(100) }
  assert.fail(`시간 초과: ${what}\n${out}`)
}
/** 디버깅 포트로 창이나 메인 프로세스에 말을 건다 */
async function attach(url) {
  const ws = new WebSocket(url), waits = new Map()
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no })
  ws.onmessage = e => { const m = JSON.parse(e.data); waits.get(m.id)?.(m.result) }
  let n = 0
  const ask = (method, params = {}) => new Promise(ok => { waits.set(++n, ok); ws.send(JSON.stringify({ id: n, method, params })) })
  return { ask, close: () => ws.close(), run: async expression => { const r = await ask('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); return r?.result.value } }
}
const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
/** 앱을 켠다. 주소와 키는 주지 않는다. 진짜 .env와 열쇠고리도 쓰지 않는다 */
async function open() {
  out = ''
  const { TESSERA_URL: _, TESSERA_KEY: __, CLAUDE_BIN: ___, ...env } = process.env
  p = spawn(APP || electron, [...(APP ? [] : [at('.')]), `--user-data-dir=${path.join(dir, 'user')}`, '--remote-debugging-port=0', '--inspect=0', '--use-mock-keychain'], {
    env: { ...env, ...(APP && process.platform !== 'win32' && { PATH: '/usr/bin:/bin', TERM: '' }), DESKTOP_ENV_FILE: path.join(dir, 'none.env'), ENGINE: 'claude', MODEL: '', WORK_DIR: path.join(dir, 'work'), MCP_FILE: path.join(dir, 'mcp.json'), SETTINGS_FILE: '', CLAUDE_SETTINGS_FILE: '', DASHBOARD_PORT: '0' },
  })
  exit = new Promise(ok => p.on('exit', (code, signal) => ok({ code, signal })))
  for (const s of [p.stdout, p.stderr]) s.on('data', d => { out += d })
  const cdp = (await until(() => /DevTools listening on ws:\/\/([^/]+)/.exec(out), '디버깅 포트'))[1]
  const main = await attach(await until(() => /Debugger listening on (ws:\S+)/.exec(out)?.[1], '메인의 디버깅 포트'))
  const find = async part => (await (await fetch(`http://${cdp}/json`)).json()).find(x => x.type === 'page' && x.url.includes(part))
  return {
    main, find,
    page: async part => { const x = await until(() => find(part), `${part} 창`); return { url: x.url, ...await attach(x.webSocketDebuggerUrl) } },
    async quit() {
      await main.run(`setTimeout(() => process.getBuiltinModule('module').createRequire(process.execPath)('electron').app.quit(), 300); 0`) // 메뉴의 끝내기와 같다. Windows에는 부탁하는 신호가 없다
      main.close() // 디버거가 붙어 있으면 Node가 꺼지지 않고 기다린다
      const end = await Promise.race([exit, pause(15_000).then(() => null)])
      assert.ok(end, `앱이 꺼지지 않는다\n${out}`)
      return end
    },
  }
}
const shoot = async (ask, name) => { if (process.argv[2]) { await pause(400); fs.writeFileSync(path.join(process.argv[2], name), Buffer.from((await ask('Page.captureScreenshot')).data, 'base64')) } }
const FILE = path.join(dir, 'user/connection.json')
try {
  let a = await open()
  // 처음 켜면 연결할 곳을 묻는다
  const form = await a.page('setup.html'), send = async (url, key) => {
    await form.run(`document.getElementById('url').value = ${JSON.stringify(url)}; document.getElementById('key').value = ${JSON.stringify(key)}; document.getElementById('form').requestSubmit()`)
    return until(() => form.run(`!document.getElementById('save').disabled && document.getElementById('said').textContent`), '까닭')
  }
  await until(() => form.run(`document.getElementById('save').textContent`), '연결 화면')
  await form.run(`document.getElementById('lang').value = 'ko'; document.getElementById('lang').onchange()`)
  await until(() => form.run(`document.querySelector('h1').textContent === 'Tessera 연결'`), '한국어 연결 화면')
  assert.match(await send('아무 말', KEY), /주소가 올바르지/)
  assert.match(await send('http://example.com/', KEY), /https/)
  assert.match(await send(w.url, ''), /키를 적으세요/)
  assert.match(await send(w.url, '한글 키입니다아'), /키가 올바르지/)
  assert.ok(!fs.existsSync(FILE) && !w.hellos)
  // claude를 직접 고른다. 다른 파일은 받지 않고, 저절로 찾기로 되돌릴 수 있다. 파일을 고르는 창만 꾸민다
  const pick = async file => {
    await a.main.run(`process.getBuiltinModule('module').createRequire(process.execPath)('electron').dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [${JSON.stringify(file)}] }); 0`)
    await form.run(`document.getElementById('pick').click()`)
  }
  const where = () => form.run(`document.getElementById('where').textContent`), other = path.join(dir, 'other.txt')
  fs.writeFileSync(other, 'x')
  await pick(other)
  await until(() => form.run(`/Claude Code가 아니거나/.test(document.getElementById('said').textContent)`), '다른 파일 거절')
  await pick(bin)
  await until(async () => await where() === bin, '고른 claude')
  await form.run(`document.getElementById('auto').click()`)
  await until(async () => await where() !== bin && form.run(`document.getElementById('auto').hidden`), '저절로 찾기')
  await pick(bin)
  await until(async () => await where() === bin, '다시 고른 claude')
  await shoot(form.ask, 'setup.png')
  // 게임에서 받은 두 줄을 통째로 붙여 넣는다
  await form.run(`{ const d = new DataTransfer(); d.setData('text', ${JSON.stringify(`TESSERA_URL=${w.url}\nTESSERA_KEY=${KEY}\n`)}); document.getElementById('key').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, cancelable: true })) }`)
  assert.deepEqual(await form.run(`[document.getElementById('url').value, document.getElementById('key').value]`), [w.url, KEY])
  await form.run(`document.getElementById('form').requestSubmit()`)
  const page = await a.page('http://localhost:'), { ask, run } = page, { main } = a
  await until(async () => !await a.find('setup.html'), '연결 화면 닫기')
  const kept = fs.readFileSync(FILE, 'utf8')
  assert.equal(kept.includes(KEY), JSON.parse(kept).plain === true, '암호화할 수 있으면 키가 그대로 남지 않는다')
  if (process.platform !== 'linux') assert.ok(!kept.includes(KEY))
  if (process.platform !== 'win32') assert.equal(fs.statSync(FILE).mode & 0o777, 0o600)
  console.log('처음 켜면 연결할 곳을 묻고, 저장합니다', JSON.parse(kept).plain ? '(암호화할 수 없는 컴퓨터)' : '(암호화)')

  await until(() => run(`document.querySelectorAll('#tabs button').length > 0`), '대시보드의 탭')
  assert.deepEqual(await run(`[typeof require, typeof process]`), ['undefined', 'undefined'], '창에서 Node를 쓸 수 없다')
  console.log('창에 대시보드가 떴습니다:', page.url)

  await until(() => w.waits, '서버와 연결')
  const talk = w.say('세계 ["say",{"text":"안녕"}]')
  await until(() => w.asked, '승인 요청')
  w.answers.push({ id: w.asked.id, ok: true })
  const said = await until(() => w.said(talk).at(-1), '도구를 쓴 답')
  assert.ok(w.got.some(m => m.op === 'make' && m.do === 'say'), `도구가 서버까지 닿지 않았다: ${said}`)
  console.log('claude → mcp.ts → 본체 → 서버로 도구가 닿았습니다')

  const second = w.say('살림')
  const kid = JSON.parse(await until(() => { const s = w.said(second).join(''); try { JSON.parse(s); return s } catch { return null } }, '긴 답'))
  assert.equal(kid.key, null, '게임의 열쇠가 claude에 넘어갔다')
  assert.ok(alive(kid.pid))
  // 메뉴에서 언어를 고르면 본체는 그대로 두고 화면만 바뀐다. 보던 탭도 남는다
  const hellos = w.hellos
  const menu = `process.getBuiltinModule('module').createRequire(process.execPath)('electron').Menu.getApplicationMenu()`
  await run(`document.getElementById('tab-log').click()`)
  for (const [id, lang, word] of [['ko', 'ko', '현황'], ['en', 'en', 'Overview'], ['ko', 'ko', '현황']]) {
    await main.run(`${menu}.getMenuItemById('lang-${id}').click()`)
    await until(() => run(`document.documentElement.lang === '${lang}' && document.getElementById('tab-home').textContent.includes('${word}') && location.hash === '#log'`), `${word} 화면`)
    assert.equal(await main.run(`${menu}.getMenuItemById('lang-${id}').checked`), true)
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'user/settings.json'), 'utf8')), { lang: 'ko' })
  assert.ok(alive(kid.pid) && w.hellos === hellos, '언어를 바꾸다가 비서가 다시 켜졌다')
  await run(`document.getElementById('tab-home').click()`)
  // 화면의 오른쪽 위에서 골라도 같다. 저장하지 않은 것이 있으면 묻고, 취소하면 그대로 둔다
  const choose = to => run(`{ const s = document.getElementById('lang'); s.value = '${to}'; s.dispatchEvent(new Event('change')); s.value }`)
  await run(`document.body.toggleAttribute('data-unsaved', true); window.confirm = () => false`)
  assert.equal(await choose('ja'), 'ko')
  await run(`document.body.toggleAttribute('data-unsaved', false)`)
  for (const to of ['ja', '', 'ko']) {
    await choose(to)
    await until(() => main.run(`${menu}.getMenuItemById('lang-${to || 'system'}').checked`), `메뉴의 ${to || '시스템'} 표시`)
    await until(() => run(`document.readyState === 'complete' && document.getElementById('lang').value === '${to}'`), `화면의 ${to || '시스템'} 표시`)
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'user/settings.json'), 'utf8')), { lang: to })
  }
  assert.ok(alive(kid.pid) && w.hellos === hellos)
  await until(() => run(`document.querySelectorAll('#stats b').length > 0`), '현황')
  await shoot(ask, 'window.png')

  const end = await a.quit()
  await until(() => !alive(kid.pid), 'claude가 꺼지기')
  console.log('앱을 끄니 claude도 함께 꺼졌습니다', end)

  assert.equal(JSON.parse(fs.readFileSync(FILE, 'utf8')).claude, bin)
  // 다시 켜면 묻지 않고 잇고, 고른 언어도 남아 있다
  let before = w.hellos
  a = await open()
  const again = await a.page('http://localhost:')
  await until(() => w.hellos > before, '다시 연결')
  await until(() => again.run(`document.documentElement.lang === 'ko' && document.getElementById('tab-home').textContent.includes('현황')`), '남은 언어')
  assert.ok(!await a.find('setup.html'))
  // 대시보드에서 연결 화면을 연다. 키는 보여 주지 않고, 다른 서버로는 앞의 키를 보내지 않는다
  assert.equal(await again.run(`document.getElementById('connection').hidden`), false)
  await again.run(`document.getElementById('connection').click()`)
  const edit = await a.page('setup.html')
  await until(() => edit.run(`document.getElementById('url').value === ${JSON.stringify(w.url)}`), '지금 주소')
  assert.equal(await edit.run(`document.getElementById('key').value`), '')
  await edit.run(`document.getElementById('url').value = 'https://other.example/'; document.getElementById('form').requestSubmit()`)
  await until(() => edit.run(`/키를 적으세요/.test(document.getElementById('said').textContent)`), '키를 다시 묻기')
  // 같은 서버면 키를 비워도 되고, 본체만 다시 켠다
  before = w.hellos
  await edit.run(`document.getElementById('url').value = ${JSON.stringify(w.url)}; document.getElementById('form').requestSubmit()`)
  await until(() => w.hellos > before, '본체 다시 켜기')
  await until(async () => !await a.find('setup.html'), '연결 화면 닫기')
  await until(() => again.run(`document.getElementById('link').className === 'soft' && /연결됨/.test(document.getElementById('link').textContent)`), '새 대시보드')
  await a.quit()
  console.log('다시 켜면 그대로 잇고, 연결을 바꿀 수 있습니다')
} finally {
  if (p?.exitCode === null && p.signalCode === null) { p.kill('SIGKILL'); await exit }
  await w.close()
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
