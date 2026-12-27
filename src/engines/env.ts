/** 엔진이 실행하는 프로그램에 줄 환경 변수. 게임의 열쇠와 다른 대화의 토큰은 뺀다 */
export function safeEnv(from: NodeJS.ProcessEnv = process.env): Record<string, string> {
  return Object.fromEntries(Object.entries(from).filter((x): x is [string, string] => x[1] !== undefined && !/^TESSERA_(KEY|TOOLS_)/i.test(x[0])))
}
