import type { Seen } from './tool.ts'

/** 승인 화면에 보일 이름. 서버가 가려 준 이름이므로, 도구의 names에도 적어 서버가 진짜 이름으로 바꾸게 한다 */
export const titled = (name: unknown): string => `'${String(name ?? '').replace(/\s+/g, ' ')}'`

/** 승인 화면에 보일 물건의 이름과 자리 */
export const quoted = (x: Seen): string => `${titled(x.name)}(x ${Math.round(x.x)}, z ${Math.round(x.z)})`
