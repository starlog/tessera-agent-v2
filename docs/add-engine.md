[← README](../README.md)

# 새 AI 붙이기

AI 하나는 **엔진** 파일 하나입니다. 서버 연결, 대기열, 비서 도구의 승인, 비밀값 가리기, 답 올리기는 본체의 몫이므로 엔진은 AI와 말하는 일만 합니다.

> v2는 만드는 중입니다. 지금은 엔진을 만들어 시험할 수 있지만 게임에 연결할 수는 없습니다. `tools.mcp()`도 도구를 옮긴 뒤에 쓸 수 있습니다.

## 순서
1. `src/engines/example.ts`를 복사합니다. 예: `src/engines/my-ai.ts`
2. AI와 말하는 부분(`Model`)을 바꾸고 `name`, `can`, `check`를 고칩니다. 약속은 `src/engines/types.ts`에 있습니다.
3. `src/engines/index.ts`에 한 줄을 더합니다.
   ```ts
   'my-ai': () => myAi(),
   ```
4. 자기 AI를 흉내 내는 가짜를 만들어 공통 시험을 돌립니다. `src/test/engines.test.ts`에 보기가 있습니다.
   ```ts
   contract('my-ai', scene => myAi(fake[scene]))
   ```
   ```sh
   npm test
   ```

## 비서의 도구를 주는 두 방법
| AI의 종류 | 쓰는 것 |
|---|---|
| MCP를 쓰는 에이전트 | `job.tools.mcp()`의 실행 정보를 넘깁니다 |
| 모델 API를 직접 부름 | `job.tools.list()`로 알리고 `job.tools.call()`로 부릅니다 |

도구는 주인의 승인을 기다리느라 오래 걸릴 수 있습니다. 에이전트의 MCP 제한 시간을 넉넉히 잡으세요.

## 꼭 지킬 것
- **에이전트에 내장된 도구는 본체가 막지 못합니다.** 명령 실행이나 파일 수정이 있는 에이전트라면 그쪽의 샌드박스나 승인 설정으로 제한하세요. 물어 오는 승인은 `on.approve()`로 주인에게 넘기고, `false`면 거절합니다.
- **`can.chat`은 확실할 때만 `true`로 합니다.** 세계의 채팅은 다른 사람도 듣습니다. 비서의 도구 말고는 파일, 웹, 다른 연결을 하나도 쓰지 못할 때만 켜세요.
- 실패는 던지지 말고 `error`로 돌려줍니다. 무엇을 하면 되는지 적어 주세요.
- `signal`이 꺼지면 바로 끝내고, 실행한 프로그램도 함께 끕니다.
- 엔진이 실행하는 프로그램에 `TESSERA_KEY`를 넘기지 않습니다.

## ACP를 지원하는 에이전트
[Agent Client Protocol](https://agentclientprotocol.com)은 에이전트를 부리는 공개 규격입니다. 세션 시작, 멈추기, 승인 요청이 있고 MCP 서버도 넘길 수 있습니다. 문서에 따르면 Hermes Agent는 `hermes acp`로, Codex는 `codex-acp` 어댑터로 쓸 수 있습니다. 이 저장소에서 시험해 본 것은 아닙니다.
