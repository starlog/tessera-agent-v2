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
    /** Job.tools 말고는 아무 도구도 쓰지 못하게 할 수 있다. 확실할 때만 true. 세계의 채팅은 남도 들으므로 이것이 true인 엔진만 쓴다 */
    chat: boolean
  }
  /** 쓸 수 있는지 본다(설치, 로그인, 주소). 안 되면 why에 무엇을 하면 되는지 적는다 */
  check(): Promise<{ ok: boolean; why?: string }>
  /** 일 하나를 처리한다. 실패는 던지지 않고 Result.error로 알린다. signal이 꺼지면 바로 끝낸다 */
  run(job: Job, on: Events): Promise<Result>
  /** 프로그램을 끌 때 부른다. 켜 둔 프로세스가 있으면 여기서 끈다 */
  close?(): Promise<void>
}

export interface Job {
  /** 주인이 맡긴 말 */
  text: string
  /** 비서의 지시문 */
  system: string
  /** 이 엔진이 전에 준 세션 번호 */
  session?: string
  /** 일하는 폴더 */
  cwd: string
  /** chat: 세계의 채팅. tools 말고는 쓰지 않는다 */
  mode: 'work' | 'chat'
  tools: Toolbox
  signal: AbortSignal
  /** 일하는 중에 온 말을 받을 함수를 건다. can.steer일 때만 쓴다 */
  onMore(take: (text: string) => void): void
}

export interface Events {
  /** 지금 하는 일. 짧게 */
  step(text: string): void
  /** 일하는 중간에 한 말 */
  note(text: string): void
  usage(u: Usage): void
  /** 에이전트에 내장된 도구를 써도 되는지 주인에게 묻는다. Job.tools의 도구는 본체가 묻으므로 부르지 않는다. 안 되면 why를 AI에게 알린다 */
  approve(ask: Ask): Promise<{ ok: boolean; why?: string }>
}

export interface Result {
  text: string
  session?: string
  error?: string
}

export interface Usage {
  input: number
  output: number
  /** 지금 문맥이 찬 만큼과 그 한도 */
  context?: { used: number; max: number }
}

export interface Ask { tool: string; input: unknown }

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
}
export type Content = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }
export interface ToolResult { content: Content[]; error?: boolean }
export interface McpServer { name: string; command: string; args: string[]; env: Record<string, string> }
