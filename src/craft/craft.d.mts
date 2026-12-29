// craft.mjs의 타입. 계산은 v1의 것을 한 글자도 바꾸지 않고 옮겼다. spec은 AI가 적은 것이라 craft.mjs가 스스로 검사하고, 틀리면 BadCraft를 던진다

export class BadCraft extends Error {}

type Vec3 = [number, number, number]
export interface Picture { rgba: Uint8Array; w: number; bytes: Buffer; /** 여러 장을 놓은 그림의 [가로 칸, 세로 칸] */ frames?: number[] }
/** image_draw로 그린 그림. spec의 image에 적은 이름으로 찾는다 */
export type Pictures = Map<string, Picture>

export interface Model {
  /** GLB */
  bytes: Buffer
  tris: number
  size: Vec3
  bottom: number
  solids: number
  moves?: { count: number; seconds: number; jumps?: unknown }
  /** 세계에서 다르게 보이는 것 */
  notes?: string[]
  /** 미리보기 PNG */
  view(): Buffer
}
export interface Motion {
  bytes: Buffer
  dur: number
  loop: boolean
  kind: string
  frames: unknown
  faces: unknown[]
  report: unknown
  view(): Buffer
}

export function png(w: number, h: number, rgba: Uint8Array): Buffer
export function makeImage(spec: unknown): Picture
export function makeModel(spec: unknown, images?: Pictures): Model
export function makeShoes(spec: unknown, images?: Pictures): { bytes: Buffer; tris: number; size: Vec3; notes: string[] }
export function makeAccessory(spec: unknown, images?: Pictures): { bytes: Buffer; tris: number; notes: string[] }
export function makeMotion(spec: unknown): Motion
/** src: 서버가 준 옷의 본. 모양은 두고 그림만 새로 칠한다 */
export function makeClothes(src: Uint8Array, spec: unknown): { bytes: Buffer; slot: string; view(): Buffer }
/** 서버의 표와 같은 손 모양 */
export const HANDS: Record<string, number[]>
