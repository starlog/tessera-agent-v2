// 게임 서버의 주소와 키. 앱에서 적은 것은 키를 암호화해 두고, 없으면 저장소의 .env를 쓴다
import { app, safeStorage } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import { loadJson, saveJson } from '../src/store.ts'

// 설치한 앱은 저장소가 없으므로 자료 폴더의 .env와 mcp.json을 본다
const DATA = app.isPackaged ? app.getPath('userData') : fileURLToPath(new URL('..', import.meta.url))
const ENV = process.env.DESKTOP_ENV_FILE ?? path.join(DATA, '.env') // 시험에서 진짜 .env를 읽지 않게 바꾼다
const NEAR = ['localhost', '127.0.0.1', '[::1]']
const dotenv = () => (fs.existsSync(ENV) ? parseEnv(fs.readFileSync(ENV, 'utf8')) : {})
const pairOf = (o, from) => { const url = o.TESSERA_URL?.trim(), key = o.TESSERA_KEY?.trim(); return url && key ? { url, key, from } : null }
const originOf = url => { try { return new URL(url).origin } catch { return null } }

/** 이용자가 고칠 수 있는 문제. message는 words.mjs의 이름이다 */
export class BadConnection extends Error {}

/** 암호화할 수 있는가. Linux의 basic_text는 누구나 아는 열쇠로 잠그는 것이라 치지 않는다 */
export async function sealed() {
  if (process.platform === 'linux' && ['basic_text', 'unknown'].includes(safeStorage.getSelectedStorageBackend())) return false
  return safeStorage.isAsyncEncryptionAvailable().catch(() => false)
}

export function openConnection(dir) {
  const FILE = path.join(dir, 'connection.json')
  /** 앱에서 고른 claude. 비어 있으면 저절로 찾는다 */
  const claude = () => { const v = loadJson(FILE)?.claude; return typeof v === 'string' ? v : '' }
  async function saved() {
    const o = loadJson(FILE)
    if (typeof o?.url !== 'string' || typeof o.key !== 'string') return null
    if (o.plain === true) return { url: o.url, key: o.key, from: 'app' }
    try { return { url: o.url, key: (await safeStorage.decryptStringAsync(Buffer.from(o.key, 'base64'))).result, from: 'app' } } catch { return { url: o.url, key: '', from: 'app' } } // 열쇠고리가 바뀌었다. 키만 다시 묻는다
  }
  /** 환경 변수, 앱에 적은 것, .env의 차례다. 주소와 키는 늘 한곳의 것을 함께 쓴다. 섞으면 키가 다른 서버로 갈 수 있다 */
  const load = async () => pairOf(process.env, 'env') ?? await saved() ?? pairOf(dotenv(), 'file')

  return {
    load,
    claude,
    /** 본체가 켤 claude를 적는 칸. 환경 변수, 앱에서 고른 것, .env의 차례다 */
    bin: (mine = claude()) => process.env.CLAUDE_BIN?.trim() || mine || dotenv().CLAUDE_BIN?.trim() || '',
    /** 본체에 줄 환경 변수 */
    env({ url, key }) { return { MCP_FILE: path.join(DATA, 'mcp.json'), ...dotenv(), ...process.env, TESSERA_URL: url, TESSERA_KEY: key, CLAUDE_BIN: this.bin() } },
    /** 키를 비우면 같은 서버일 때만 앞의 것을 그대로 쓴다 */
    async save(a, bin = claude()) {
      const text = typeof a?.url === 'string' ? a.url.trim() : '', now = await load()
      let url
      try { url = new URL(text) } catch { throw new BadConnection('badUrl') }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new BadConnection('badUrl')
      if (url.protocol === 'http:' && !NEAR.includes(url.hostname) && { ...dotenv(), ...process.env }.ALLOW_HTTP !== 'true') throw new BadConnection('needHttps')
      const key = (typeof a.key === 'string' ? a.key.trim() : '') || (now && originOf(now.url) === url.origin ? now.key : '')
      if (!key) throw new BadConnection('needKey')
      if (!/^[\x21-\x7e]{8,500}$/.test(key)) throw new BadConnection('badKey')
      const lock = await sealed()
      saveJson(FILE, { url: url.href, ...(lock ? { key: (await safeStorage.encryptStringAsync(key)).toString('base64') } : { key, plain: true }), ...(bin && { claude: bin }) })
    },
  }
}
