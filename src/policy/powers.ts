// 비서가 읽을 폴더(settings.json)와, 폴더마다 허락한 쓰기·지우기·실행하기(powers.json)를 읽는다. 바꾸는 것은 folders.ts에 있다
import fs from 'node:fs'
import { within, type Power, type Powers } from '../files.ts'
import { loadJson } from '../store.ts'

export const ALL: Power[] = ['write', 'delete', 'run']
export const LOCKED = ['./.tessera/**', '**/.env', '**/.env.*', '**/mcp.json', '**/.mcp.json'] // 늘 막혀 있어 따로 알릴 것이 없다
export const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter(x => typeof x === 'string') : [])

/** 이 폴더에 쓰기나 실행을 허락해도 되는가 */
export function guard(own: string[]): (folder: string) => boolean {
  const kept = own.map(p => { try { return fs.realpathSync.native(p) } catch { return p } })
  return f => !kept.some(p => within(f, p) || within(p, f))
}

/** 읽지 못하면 아무것도 허락하지 않는다. own: 비서의 프로그램과 설정이 있는 곳. 비서가 제 허락을 넓히지 못하게, 이곳과 겹치는 폴더에는 읽기만 허락한다 */
export const openPowers = (settings: string, store: string, own: string[]): Powers => () => {
  const strong = guard(own)
  const p = loadJson(settings)?.permissions, can = loadJson(store) ?? {}
  const folders = strings(p?.additionalDirectories).map(f => ({ path: f, can: Object.hasOwn(can, f) ? ALL.filter(k => strings(can[f]).includes(k)) : [] }))
  return {
    folders: folders.filter(x => { try { return x.can.length > 0 && strong(x.path) && fs.realpathSync.native(x.path) === x.path } catch { return false } }), // 그사이 다른 곳을 가리키게 된 폴더는 뺀다
    blocks: strings(p?.deny).flatMap(r => /^Read\((.*)\)$/s.exec(r)?.[1] ?? []).filter(v => !LOCKED.includes(v)),
  }
}
