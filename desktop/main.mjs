// 데스크톱 앱(시제품). 본체를 켜고, 그 대시보드를 창에 보인다. 연결할 곳을 모르면 먼저 묻는다. 대시보드의 창에는 Node도 preload도 주지 않는다
import { app, BrowserWindow, dialog, ipcMain, Menu, session, shell, utilityProcess } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { findClaude } from '../src/engines/claude/find.ts'
import { versionOf } from '../src/engines/claude/status.ts'
import { safeEnv } from '../src/engines/env.ts'
import { OPEN } from '../src/words.ts'
import { BadConnection, openConnection, sealed } from './connection.mjs'
import { fillPath } from './path.mjs'
import { wordsOf } from './words.mjs'

const CORE = fileURLToPath(new URL('./core.mjs', import.meta.url)), SLOWEST = 10_000
const SAFE = { sandbox: true, contextIsolation: true, nodeIntegration: false }, connection = openConnection(app.getPath('userData'))
let core = null, origin = '', win = null, setup = null, leaving = false

// ---------- 화면의 언어 ----------
const NAMES = { ko: '한국어', ja: '日本語', en: 'English', zh: '中文', es: 'Español' }, SAVED = path.join(app.getPath('userData'), 'settings.json')
/** 고른 언어. 빈 글이면 시스템의 언어를 따른다 */
let lang = ''
try { const v = JSON.parse(fs.readFileSync(SAVED, 'utf8')).lang; if (OPEN.includes(v)) lang = v } catch { /* 아직 고르지 않았다 */ }
/** 연결 화면의 언어. 대시보드와 같은 차례로 고른다 */
const spoken = () => lang || app.getPreferredSystemLanguages().map(x => x.toLowerCase().split('-')[0]).find(x => OPEN.includes(x)) || 'en'
const pageOf = (tab = '') => `${origin}/?lang=${lang}${tab}`

/** 화면만 다시 읽는다. 비서가 하던 일은 이어진다 */
async function speak(to) {
  if (to === lang) return
  if (win && await win.webContents.executeJavaScript(`document.body.hasAttribute('data-unsaved')`)) {
    const { response } = await dialog.showMessageBox(win, { type: 'warning', message: '저장하지 않은 것이 있습니다', detail: '언어를 바꾸면 사라집니다.\nChanging the language discards unsaved changes.', buttons: ['바꾸기 (Change)', '취소 (Cancel)'], defaultId: 1, cancelId: 1 })
    if (response !== 0) return menu() // 눌린 표시를 되돌린다
  }
  keep(to)
  if (win) void win.loadURL(pageOf(new URL(win.webContents.getURL()).hash))
}

function keep(to) {
  lang = to
  menu()
  try { fs.mkdirSync(path.dirname(SAVED), { recursive: true }); fs.writeFileSync(SAVED, JSON.stringify({ lang })) } catch (e) { console.error('언어를 저장하지 못했습니다:', e.message) }
}

function menu() {
  const pick = (id, label) => ({ id: `lang-${id || 'system'}`, label, type: 'radio', checked: lang === id, click: () => void speak(id) })
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { role: 'fileMenu', submenu: [{ id: 'connection', label: '연결 바꾸기 (Connection)…', click: ask }, { type: 'separator' }, { role: process.platform === 'darwin' ? 'close' : 'quit' }] },
    { role: 'editMenu' }, { role: 'viewMenu' },
    { label: '언어 (Language)', submenu: [pick('', '시스템 설정 따르기 (System)'), { type: 'separator' }, ...OPEN.map(x => pick(x, NAMES[x] ?? x))] },
    { role: 'windowMenu' },
  ]))
}

function show() {
  if (!origin) return setup && setup.focus()
  if (win) { if (win.isMinimized()) win.restore(); win.show(); return win.focus() }
  win = new BrowserWindow({ width: 1120, height: 800, minWidth: 420, minHeight: 480, title: 'Tessera 비서', webPreferences: SAFE })
  win.on('closed', () => { win = null })
  // 화면에서 고른 언어는 주소로 안다. 창에 preload를 주지 않으려는 것이다
  win.webContents.on('did-navigate', (_, url) => {
    const u = new URL(url), to = u.searchParams.get('lang')
    if (u.origin === origin && to !== null && to !== lang && (to === '' || OPEN.includes(to))) keep(to)
  })
  void win.loadURL(pageOf())
}

// ---------- 연결할 곳을 묻는 창 ----------
/** 이 화면에서 고른 claude. 연결을 누를 때 저장한다. 비밀번호가 없는 대시보드에서는 고르지 못하게 한다. 다른 사용자가 제 프로그램을 켜게 할 수 있다 */
let chosen = ''
function ask() {
  if (setup) return setup.focus()
  chosen = connection.claude()
  setup = new BrowserWindow({ width: 560, height: 620, minWidth: 380, minHeight: 420, title: 'Tessera', webPreferences: { ...SAFE, preload: fileURLToPath(new URL('./setup-preload.cjs', import.meta.url)) } })
  setup.on('closed', () => { setup = null; if (!core && !origin) app.quit() }) // 적지 않고 닫으면 할 일이 없다
  void setup.loadFile(fileURLToPath(new URL('./setup.html', import.meta.url)))
}
/** 연결 화면이 부른 것만 듣는다. 키는 화면으로 돌려주지 않는다 */
const hear = (name, f) => ipcMain.handle(name, (e, a) => { if (!setup || e.sender !== setup.webContents) throw new Error('모르는 창입니다'); return f(a) })
async function info() {
  const now = await connection.load(), found = findClaude(connection.bin(chosen))
  return { claude: fs.existsSync(found) ? found : '', picked: !!chosen, url: now?.url ?? '', hasKey: !!now?.key, from: now?.from ?? '', running: !!core, sealed: await sealed(), lang: spoken(), words: wordsOf(spoken()), names: Object.fromEntries(OPEN.map(x => [x, NAMES[x] ?? x])) }
}
hear('setup:info', info)
hear('setup:speak', async to => { if (OPEN.includes(to)) await speak(to); return info() })
hear('setup:pick', async how => {
  if (how === 'auto') { chosen = ''; return info() }
  const { canceled, filePaths: [file] } = await dialog.showOpenDialog(setup, { properties: ['openFile', 'showHiddenFiles', 'dontAddToRecent'], ...(process.platform === 'win32' && { filters: [{ name: 'Claude Code', extensions: ['exe', 'cmd'] }] }) })
  if (canceled || !file) return info()
  if (!await versionOf({ bin: findClaude(file), env: safeEnv(), cwd: app.getPath('userData') })) return { bad: 'notClaude' } // 로그인이나 판이 오래된 것은 대시보드가 알린다
  chosen = file
  return info()
})
hear('setup:save', async a => {
  try { await connection.save(a, chosen) } catch (e) {
    if (!(e instanceof BadConnection)) console.error('연결을 저장하지 못했습니다:', e.message)
    return { bad: e instanceof BadConnection ? e.message : 'failed' }
  }
  await stop()
  void start()
  return {}
})

/** 창은 대시보드 밖으로 나가지 않는다. 바깥 주소는 브라우저로 연다 */
app.on('web-contents-created', (_, c) => {
  const out = url => { if (/^https:\/\//.test(url)) void shell.openExternal(url) }
  c.setWindowOpenHandler(({ url }) => { out(url); return { action: 'deny' } })
  c.on('will-navigate', e => {
    const u = new URL(e.url)
    if (u.origin !== origin) { e.preventDefault(); out(e.url) } else if (u.pathname === '/connection') { e.preventDefault(); ask() } // 대시보드의 '연결 바꾸기'
  })
  c.on('will-attach-webview', e => e.preventDefault())
})

function fail(why) {
  if (leaving) return
  leaving = true
  dialog.showErrorBox('Tessera 비서를 켤 수 없습니다', why)
  app.quit()
}

/** 본체를 끄고 기다린다. 켠 claude와 도구까지 꺼진다 */
async function stop() {
  const old = core
  if (!old) return
  core = null
  const gone = new Promise(ok => old.once('exit', ok)), late = setTimeout(() => old.kill(), SLOWEST)
  old.postMessage('close')
  await gone
  clearTimeout(late)
}

async function start() {
  const now = await connection.load()
  if (leaving) return
  if (!now?.key) return ask()
  const mine = core = utilityProcess.fork(CORE, [], { env: connection.env(now), stdio: 'inherit', serviceName: 'Tessera 비서' })
  core.on('message', m => {
    if (core !== mine) return
    if (m.bad) return fail(m.bad)
    if (!m.port) return fail('대시보드를 열지 못했습니다')
    origin = `http://localhost:${m.port}`
    if (win) void win.loadURL(pageOf()) // 다시 켜면 포트가 바뀐다
    show()
    setup?.close()
  })
  core.on('exit', code => {
    if (core !== mine) return // 연결을 바꾸려고 끈 것이다
    core = null
    if (leaving) return app.quit()
    fail(code === 3 ? '같은 키로 다른 연결 프로그램이 켜졌습니다. 한곳에서만 켜 주세요' : `비서가 꺼졌습니다(종료 코드 ${code})`)
  })
}

if (process.platform === 'win32') app.setAppUserModelId('io.github.starlog.tessera-agent') // 알림에 앱의 이름이 나온다. electron-builder.json의 appId와 같아야 한다
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', show)
  app.on('activate', show)
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() }) // macOS에서는 창을 닫아도 계속 일한다
  // 본체가 켠 claude와 도구까지 끄고 나서 끝낸다
  app.on('before-quit', e => {
    leaving = true
    if (!core) return
    e.preventDefault()
    core.postMessage('close')
    setTimeout(() => core?.kill(), SLOWEST).unref()
  })
  // 여기서 await하면 안 된다. Electron은 이 파일을 다 읽은 뒤에 ready를 알린다
  void app.whenReady().then(() => {
    // 대시보드의 알림만 허락한다. 카메라, 위치 등은 모두 막는다
    const ok = (what, from) => { try { return what === 'notifications' && new URL(from).origin === origin } catch { return false } }
    session.defaultSession.setPermissionRequestHandler((_, what, done, d) => done(ok(what, d.requestingUrl)))
    session.defaultSession.setPermissionCheckHandler((_, what, from) => ok(what, from))
    menu()
    void fillPath().then(start)
  })
}
