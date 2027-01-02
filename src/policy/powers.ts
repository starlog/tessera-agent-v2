// 비서가 읽을 폴더(settings.json)와, 폴더마다 허락한 일(powers.json)을 읽는다. 바꾸는 것은 folders.ts에 있다
import fs from 'node:fs'
import { within, type Asked, type Folder, type Power, type Powers } from '../files.ts'
import { loadJson } from '../store.ts'

export const ALL: Power[] = ['write', 'delete', 'run']
export const ASKED: Asked[] = ['read', 'write', 'delete']
export const LOCKED = ['./.tessera/**', '**/.env', '**/.env.*', '**/mcp.json', '**/.mcp.json'] // 늘 막혀 있어 따로 알릴 것이 없다
export const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter(x => typeof x === 'string') : [])

/** powers.json에 적은 것을 읽는다. 적은 것이 없거나 옛 모양(할 수 있는 일의 배열)이면 묻는지는 일하는 폴더를 따른다(careful). 모르는 모양이면 묻는다 */
export function folderOf(at: string, all: Record<string, any>, careful: boolean): Folder {
  const v = Object.hasOwn(all, at) ? all[at] : [], old = Array.isArray(v), can = strings(old ? v : v?.can)
  const flat = !old && v?.flat !== undefined && v.flat !== false // 적지 않았으면 전처럼 하위 폴더도 된다
  const autoRun = !old && v?.autoRun === true && can.includes('run')
  return { path: at, can: ALL.filter(k => can.includes(k)), ask: ASKED.filter(k => (old ? careful : !Array.isArray(v?.ask) || v.ask.includes(k))), ...(flat && { flat }), ...(autoRun && { autoRun }) }
}

/** 이 폴더에 쓰기나 실행을 허락해도 되는가 */
export function guard(own: string[]): (folder: string) => boolean {
  const kept = own.map(p => { try { return fs.realpathSync.native(p) } catch { return p } })
  return f => !kept.some(p => within(f, p) || within(p, f))
}

/** 읽지 못하면 아무것도 허락하지 않는다. own: 비서의 프로그램과 설정이 있는 곳. 비서가 제 허락을 넓히지 못하게, 이곳과 겹치는 폴더에는 읽기만 허락한다 */
export const openPowers = (settings: string, store: string, own: string[], careful: () => boolean): Powers => () => {
  const strong = guard(own)
  const p = loadJson(settings)?.permissions, can = loadJson(store) ?? {}
  const sound = (f: string) => { try { return strong(f) && fs.realpathSync.native(f) === f } catch { return false } } // 그사이 다른 곳을 가리키게 된 폴더에는 읽기만 남긴다
  const folders = strings(p?.additionalDirectories).map(f => folderOf(f, can, careful())).map(x => (sound(x.path) ? x : { ...x, can: [] }))
  return {
    folders,
    blocks: strings(p?.deny).flatMap(r => /^Read\((.*)\)$/s.exec(r)?.[1] ?? []).filter(v => !LOCKED.includes(v)),
  }
}
