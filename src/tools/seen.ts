import type { Seen } from './tool.ts'

/** 승인 화면에 보일 물건의 이름과 자리 */
export const quoted = (x: Seen): string => `'${String(x.name).replace(/\s+/g, ' ')}'(x ${Math.round(x.x)}, z ${Math.round(x.z)})`
