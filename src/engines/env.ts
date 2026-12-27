/** 엔진이 실행하는 프로그램에 줄 환경 변수. 게임과 모델의 열쇠, 다른 대화의 토큰은 뺀다 */
export function safeEnv(from: NodeJS.ProcessEnv = process.env): Record<string, string> {
  return Object.fromEntries(Object.entries(from).filter((x): x is [string, string] => x[1] !== undefined && !/^(TESSERA_(KEY|TOOLS_)|MODEL_KEY$)/i.test(x[0])))
}
