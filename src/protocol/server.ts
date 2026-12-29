// 게임 서버에 할 수 있는 일. 대화 하나에 묶여 있다. 주고받는 모양은 v1과 같다

/** 서버가 준 답. 모양은 서버가 정하므로 쓰는 곳에서 필요한 칸만 본다. any는 여기 한 곳에만 둔다 */
export type Reply = Record<string, any>

/** 서버가 거절했다. 까닭은 AI에게 그대로 보인다 */
export class ServerError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

export interface Named { shown: string; item?: string; object?: string }

export interface Question {
  /** 승인 화면에 보일 도구의 이름 */
  tool: string
  detail: string
  /** 주인이 미리 승인할 수 있는 일의 이름. 없으면 언제나 묻는다 */
  kind?: string
  /** 세계 밖의 일(이 컴퓨터, 웹, 연결). 서버가 '모든 요청 승인'에 넣지 않고 언제나 묻는다 */
  local?: true
  /** 휴지통으로 옮길 것. 이름은 서버가 찾아 승인 화면에 적는다 */
  items?: unknown
  /** 승인 글(detail)에 적은 물건의 이름. 비서에게는 사람의 이름이 가려져 오므로, 서버가 번호로 찾아 진짜 이름으로 바꾼다. 글에 나오는 차례로 적는다 */
  names?: Named[]
}

export type UploadKind = 'model' | 'texture' | 'motion' | 'clothes' | 'last' | 'picture' | 'tessera'

export interface TalkServer {
  /** 세계에서 일을 한다. ms: 기다릴 시간. 기본 40초 */
  make(does: string, args: object, ms?: number): Promise<Reply>
  upload(kind: UploadKind, bytes: Uint8Array, name: string, more?: { part?: boolean; replace?: string; id?: string; cost?: number }): Promise<Reply>
  /** 서버에 있는 옷의 본 */
  asset(file: string): Promise<Uint8Array>
  /** 승인을 묻는다. 답은 나중에 따로 온다. id가 null이면 물을 것이 없다는 뜻이고, items를 보냈을 때만 온다 */
  ask(q: Question): Promise<{ id: string | null }>
}
