// 데스크톱 앱(시제품). 본체를 켜고, 그 대시보드를 창에 보인다. 창에는 Node도 preload도 주지 않는다
import { app, BrowserWindow, dialog, Menu, session, shell, utilityProcess } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import { OPEN } from '../src/words.ts'

const CORE = fileURLToPath(new URL('./core.mjs', import.meta.url)), ENV = fileURLToPath(new URL('../.env', import.meta.url)), SLOWEST = 10_000
let core = null, origin = '', win = null, leaving = false

/** start.sh와 같은 .env를 읽는다. node --env-file처럼 이미 있는 환경 변수가 앞선다 */
const envOf = () => ({ ...(fs.existsSync(ENV) && parseEnv(fs.readFileSync(ENV, 'utf8'))), ...process.env })

// ---------- 화면의 언어 ----------
const NAMES = { ko: '한국어', ja: '日本語', en: 'English', zh: '中文', es: 'Español' }, SAVED = path.join(app.getPath('userData'), 'settings.json')
/** 고른 언어. 빈 글이면 시스템의 언어를 따른다 */
let lang = ''
try { const v = JSON.parse(fs.readFileSync(SAVED, 'utf8')).lang; if (OPEN.includes(v)) lang = v } catch { /* 아직 고르지 않았다 */ }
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
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []), { role: 'fileMenu' }, { role: 'editMenu' }, { role: 'viewMenu' },
    { label: '언어 (Language)', submenu: [pick('', '시스템 설정 따르기 (System)'), { type: 'separator' }, ...OPEN.map(x => pick(x, NAMES[x] ?? x))] },
    { role: 'windowMenu' },
  ]))
}

function show() {
  if (!origin) return
  if (win) { if (win.isMinimized()) win.restore(); win.show(); return win.focus() }
  win = new BrowserWindow({ width: 1120, height: 800, minWidth: 420, minHeight: 480, title: 'Tessera 비서', webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } })
  win.on('closed', () => { win = null })
  // 화면에서 고른 언어는 주소로 안다. 창에 preload를 주지 않으려는 것이다
  win.webContents.on('did-navigate', (_, url) => {
    const u = new URL(url), to = u.searchParams.get('lang')
    if (u.origin === origin && to !== null && to !== lang && (to === '' || OPEN.includes(to))) keep(to)
  })
  void win.loadURL(pageOf())
}

/** 창은 대시보드 밖으로 나가지 않는다. 바깥 주소는 브라우저로 연다 */
app.on('web-contents-created', (_, c) => {
  const out = url => { if (/^https:\/\//.test(url)) void shell.openExternal(url) }
  c.setWindowOpenHandler(({ url }) => { out(url); return { action: 'deny' } })
  c.on('will-navigate', e => { if (new URL(e.url).origin !== origin) { e.preventDefault(); out(e.url) } })
  c.on('will-attach-webview', e => e.preventDefault())
})

function fail(why) {
  if (leaving) return
  leaving = true
  dialog.showErrorBox('Tessera 비서를 켤 수 없습니다', why)
  app.quit()
}

function start() {
  core = utilityProcess.fork(CORE, [], { env: envOf(), stdio: 'inherit', serviceName: 'Tessera 비서' })
  core.on('message', m => {
    if (m.bad) return fail(m.bad)
    if (!m.port) return fail('대시보드를 열지 못했습니다')
    origin = `http://localhost:${m.port}`
    show()
  })
  core.on('exit', code => {
    core = null
    if (leaving) return app.quit()
    fail(code === 3 ? '같은 키로 다른 연결 프로그램이 켜졌습니다. 한곳에서만 켜 주세요' : `비서가 꺼졌습니다(종료 코드 ${code})`)
  })
}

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
    start()
  })
}
