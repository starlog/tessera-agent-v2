import fs from 'node:fs'
import path from 'node:path'

/** 쓰다가 꺼져도 앞의 것이 남게, 다른 이름으로 쓴 뒤 바꾼다. 따로 정하지 않으면 주인만 읽는다 */
export function saveJson(file: string, value: unknown, { mode = 0o600, pretty = false }: { mode?: number; pretty?: boolean } = {}): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  fs.writeFileSync(file + '.tmp', pretty ? JSON.stringify(value, null, 2) + '\n' : JSON.stringify(value), { mode })
  fs.renameSync(file + '.tmp', file)
}
/** 없거나 깨졌으면 undefined */
export function loadJson(file: string): any {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return undefined }
}
