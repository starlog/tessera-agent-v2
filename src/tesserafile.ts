// .tessera 파일의 짜임을 읽는다. 올리기 전에 승인 화면에 무엇이 들었는지 보이려는 것이고, 값은 서버가 다시 검사한다
// 형식은 세계의 저장소 public/js/tesserafile.js에 있다. 바뀌면 함께 고친다
export const TESSERA = { bytes: 40_000_000, version: 1 }

export interface Inside { name: string; parts: number; scripts: number; contents: number; images: number }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
export const isTessera = (b: Buffer): boolean => b.toString('latin1', 0, 8) === 'TESSERA\0'

/** 읽을 수 없으면 null */
export function lookInside(b: Buffer): Inside | null {
  if (b.length < 16 || !isTessera(b) || b.readUInt32LE(8) !== TESSERA.version) return null
  let man: unknown
  try { man = JSON.parse(b.toString('utf8', 16, 16 + b.readUInt32LE(12))) } catch { return null }
  if (!isObj(man) || !isObj(man.object) || !Array.isArray(man.files)) return null
  const n = { name: typeof man.object.name === 'string' ? man.object.name : '', parts: Array.isArray(man.object.prims) ? man.object.prims.length : 0, scripts: 0, contents: 0, images: man.files.filter(f => isObj(f) && f.kind === 'image').length }
  const walk = (d: unknown, depth: number) => {
    if (!isObj(d) || depth > 4) return
    if (d.script) n.scripts++
    for (const i of Array.isArray(d.contents) ? d.contents.slice(0, 1000) : []) {
      if (!isObj(i)) continue
      n.contents++
      if (i.type === 'script') n.scripts++
      if (i.type === 'object') walk(i.data, depth + 1)
    }
  }
  walk(man.object, 0)
  return n
}
