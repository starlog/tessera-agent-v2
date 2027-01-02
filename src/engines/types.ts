// 본체와 AI 엔진의 약속. 새 AI를 붙이는 사람은 Engine 하나만 만들면 된다. 만드는 법: docs/add-engine.md
// 이 약속을 바꾸면 다른 사람이 만든 엔진도 고쳐야 한다. 더할 때는 없어도 되는 칸으로 더한다

export interface Engine {
  name: string
  can: {
    /** Result.session으로 준 번호를 받아 앞의 대화를 잇는다 */
    resume: boolean
    /** 도구가 돌려준 그림을 본다 */
    images: boolean
    /** 일하는 중에 온 말을 받는다(Job.onMore). 아니면 본체가 다음 차례로 미룬다 */
    steer: boolean
    /** Job.tools 말고는 아무 도구도 쓰지 못하게 할 수 있다. 확실할 때만 true. 세계의 채팅과 기본 접근 수준에서는 이것이 true인 엔진만 쓴다 */
    chat: boolean
    /** 주인이 허락한 폴더를 스스로 읽을 수 있다. true면 본체가 그 폴더에 쓰고 실행하는 도구를 주고, 아니면 일하는 폴더를 읽는 도구만 준다 */
    files?: boolean
    /** 이어 하는 대화에서도 job.system을 새로 읽는다. 아니면 지시가 바뀌었을 때 본체가 전문을 말로도 전한다 */
    rereads?: boolean
  }
  /** 쓸 수 있는지 본다(설치, 로그인, 주소). 안 되면 why에 무엇을 하면 되는지 적는다. 되지만 알아 둘 것이 있어도 why에 적는다.
   * links는 AI의 계정에 이미 이어진 도구다. AI를 부르지 않고 알 수 있을 때만 준다 */
  check(): Promise<Health>
  /** 비서 창의 지시 뒤에 이 엔진이 늘 덧붙이는 글. 대시보드에 보여 준다. lang은 Job.lang과 같다 */
  adds?(lang?: 'ko' | 'en'): string
  /** 요금제의 사용률. AI를 부르지 않고 알 수 있을 때만 만든다. 모르면 빈 배열 */
  limits?(): Promise<Limit[]>
  /** 일 하나를 처리한다. 실패는 던지지 않고 Result.error로 알린다. signal이 꺼지면 바로 끝낸다 */
  run(job: Job, on: Events): Promise<Result>
  /** 주인이 대화를 지웠다. 이 세션에 남긴 것을 지운다 */
  forget?(session: string): Promise<void>
  /** 프로그램을 끌 때 부른다. 켜 둔 프로세스가 있으면 여기서 끈다 */
  close?(): Promise<void>
}

/** 엔진을 만들 때 본체가 주는 것 */
export interface EngineHome {
  /** 이 엔진만 쓰는 폴더. 대화처럼 꺼도 남길 것을 둔다 */
  dir: string
  /** 이용자가 이 엔진에 정한 값(모델, 주소 등). 엔진을 켜 둔 채로 대시보드에서 바꾸므로, 따로 적어 두지 말고 일을 시작할 때마다 읽는다 */
  options: Record<string, unknown>
  /** 주인의 허락 규칙(settings.json)의 경로. 스스로 도구를 쓰는 에이전트에 넘긴다 */
  settings?: string
}

/** 엔진의 소개. src/engines/index.ts의 목록에 넣는다. open만 있으면 되고, 나머지를 적으면 대시보드가 그대로 그린다 */
export interface EngineKind {
  open(home: EngineHome): Engine
  /** 화면에 보일 이름. 없으면 목록의 이름 */
  title?: string
  /** 고르기 전에 알아야 할 것. 한두 문장 */
  about?: string
  /** 게임의 '연결됨' 뒤에 보이는 짧은 이름 */
  badge?: string
  /** 이용자가 정할 값. 이름(key)이 그대로 EngineHome.options의 이름이 된다 */
  fields?: Field[]
  /** 저장하기 전에 검사하고 다듬는다. 틀리면 무엇을 고치면 되는지 적어 던진다 */
  tidy?(options: Record<string, unknown>): Record<string, unknown>
  /** 'model' 칸에서 고를 목록. AI를 부르지 않고 알 수 있을 때만 만든다. id가 빈 것은 모델을 정하지 않는다는 뜻이다. .env에 적은 bin도 준다 */
  models?(options: Record<string, unknown>): Promise<ModelChoice[]>
  /** 대시보드에 둘 단추. 돌려준 글을 보인다 */
  buttons?: { id: string; label: string; doing: string; run(options: Record<string, unknown>): Promise<string> }[]
}
export interface Field {
  key: string
  label: string
  /** secret: 저장했는지만 보이고 값은 화면에 주지 않는다. url이 다른 서버로 바뀌면 secret을 지운다 */
  type: 'text' | 'url' | 'number' | 'secret' | 'model' | 'choice'
  /** 비웠을 때 쓰는 값 */
  initial?: string | number
  /** model 칸에서 목록에 없는 이름도 적을 수 있다 */
  typed?: boolean
  /** choice 칸에서 고를 것 */
  choices?: { value: string | number; label: string }[]
  /** 칸 아래에 보일 설명 */
  note?: string
}
/** about: 크기나 문맥 같은 것. warn: 쓰기 어려운 까닭 */
export interface ModelChoice { id: string; name: string; about?: string; warn?: string }

export interface Health {
  ok: boolean
  why?: string
  links?: Link[]
  /** 게임의 비서 창이 알아듣는 까닭: 로그인 안 됨, API 키로 로그인함, 설치 안 됨, 오래됨 */
  login?: 'none' | 'key' | 'missing' | 'old'
}

export interface Job {
  /** 주인이 맡긴 말 */
  text: string
  /** 비서의 지시문 */
  system: string
  /** 본체가 AI에게 준 글(지시문, 도구의 설명과 답)의 언어. 엔진이 AI에게 덧붙이는 글도 이것으로 적는다. 주인이 답을 들을 언어는 아니다(지시문에 적혀 있다). 없으면 한국어 */
  lang?: 'ko' | 'en'
  /** 주인에 대한 기억. 지시문 뒤에 붙인다. 일마다 바뀔 수 있으므로, 지시문을 처음에만 받는 AI에는 바뀌었을 때 말로 알린다 */
  memo?: string
  /** 이 엔진이 전에 준 세션 번호 */
  session?: string
  /** 일하는 폴더 */
  cwd: string
  /** chat: 세계의 채팅과 놀이의 차례. tools 말고는 쓰지 않는다 */
  mode: 'work' | 'chat'
  tools: Toolbox
  /** 주인이 대시보드에서 허락한 것. 없으면(기본 수준과 채팅) tools 말고는 아무것도 쓰지 못하게 한다. 에이전트에 내장된 도구도 여기 적힌 것만 켠다 */
  reach?: Reach
  /** 주인이 mcp.json에 적은 MCP 서버 가운데 허락한 것. 그 도구를 부르기 전에는 on.approve로 묻는다. chat에서는 주지 않는다 */
  servers?: Record<string, ServerSpec>
  signal: AbortSignal
  /** 일하는 중에 온 말을 받을 함수를 건다. can.steer일 때만 쓴다 */
  onMore(take: (text: string) => void): void
}

export interface Reach {
  /** 일하는 폴더와 settings.json의 additionalDirectories를 읽는다 */
  files: boolean
  /** 파일을 읽을 때마다 on.approve로 묻는다. all: 일하는 폴더도, some: 더한 폴더 가운데 일부만(묻지 않을 것은 on.approve가 바로 답한다) */
  ask?: 'all' | 'some'
  /** 더한 폴더 가운데 바로 안의 파일만 읽을 것의 전체 경로. 하위 폴더는 읽지도 찾지도 못하게 한다 */
  flat?: string[]
  search: boolean
  fetch: boolean
  /** AI의 계정에 이어진 연결 가운데 쓸 것과 막을 것 */
  links: { use: string[]; off: string[] }
}

export interface Events {
  /** 지금 하는 일. 짧게 */
  step(text: string): void
  /** 일하는 중간에 한 말 */
  note(text: string): void
  /** 모델을 부를 때마다 그 한 번에 쓴 만큼. 본체가 더한다 */
  usage(u: Usage): void
  /** Job.servers에 연결해 본 결과 */
  links?(list: Link[]): void
  /** 에이전트에 내장된 도구나 연결한 도구를 써도 되는지 묻는다. 부를 때마다 묻고, 주인에게 물을지는 본체가 접근 수준을 보고 정한다. Job.tools의 도구는 본체가 묻으므로 부르지 않는다. 안 되면 why를 AI에게 알린다 */
  approve(ask: Ask): Promise<{ ok: boolean; why?: string }>
}

export interface Result {
  text: string
  session?: string
  error?: string
}

export interface Usage {
  input: number
  /** input 가운데 캐시에서 읽은 것. 알 수 없으면 적지 않는다 */
  cached?: number
  output: number
  /** 지금 문맥이 찬 만큼과 그 한도 */
  context?: { used: number; max: number }
}

export interface Ask {
  tool: string
  input: unknown
}
/** mcp.json에 적힌 모양 그대로다 */
export interface ServerSpec { type?: string; command?: string; args?: string[]; env?: Record<string, string>; url?: string; headers?: Record<string, string> }
/** percent는 0~100, reset은 다시 0이 되는 때(밀리초). 모르면 0 */
export interface Limit { kind: 'session' | 'week' | 'model'; name?: string; percent: number; reset: number }
export interface Link { name: string; state: 'on' | 'login' | 'off'; why?: string }

/** 비서의 도구. 승인은 본체가 실행 직전에 확인하므로 엔진은 신경 쓰지 않아도 된다 */
export interface Toolbox {
  list(): ToolInfo[]
  /** 거절되거나 입력이 틀려도 던지지 않고 error가 붙은 결과를 준다. 그대로 AI에게 보여 준다. 승인을 기다리느라 오래 걸릴 수 있다 */
  call(name: string, input: unknown): Promise<ToolResult>
  /** MCP를 쓰는 에이전트에 줄 서버(stdio) */
  mcp(): McpServer
}

export interface ToolInfo {
  name: string
  about: string
  schema: Record<string, unknown>
  /** 읽기만 한다 */
  reads?: boolean
  /** 되돌리기 어렵다 */
  destroys?: boolean
  /** 부르는 동안 Events.step으로 보이기 좋은 말 */
  doing?: string
}
export type Content = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }
export interface ToolResult {
  content: Content[]
  error?: boolean
  /** error 가운데 허락받지 못한 것. 다시 시키지 않는다 */
  refused?: boolean
}
export interface McpServer { name: string; command: string; args: string[]; env: Record<string, string> }
