# Tessera 비서 v2

3D 가상 세계 **Tessera** 안에 사는 AI 비서를 내 컴퓨터의 AI와 잇는 연결 프로그램입니다.

> **만드는 중입니다.** 아직 켤 수 없습니다. 지금 있는 것은 엔진의 약속과 예제, 입력 검사, 3D 모델과 옷 만들기, 비서의 도구와 승인 문, 도구를 에이전트에 주는 MCP 서버, 엔진 세 개(`claude`, `ollama`, `lmstudio`)입니다. 게임 서버와는 아직 이어지지 않았습니다.

## 어떤 AI를 쓸지는 직접 정합니다
이 프로그램은 AI를 정해 두지 않습니다. 이용자가 아래에서 고릅니다.

| 선택지 | 필요한 것 | 상태 |
|---|---|---|
| Claude Code (`claude`, `claude -p`로 실행) | 이용자가 직접 설치하고 로그인한 Claude Code 2.1.352 이상 | 엔진은 됨. 게임 연결은 아직 |
| 로컬 모델 (`ollama`, `lmstudio`) | 이 컴퓨터에서 도는 모델. 도구를 쓸 줄 알고 문맥이 24,000토큰 이상이어야 합니다 | 엔진은 됨. 게임 연결은 아직 |
| 다른 AI | [엔진 파일 하나](docs/add-engine.md) | 직접 더하기 |

**`claude -p`는 여러 선택지 가운데 하나입니다. 쓸지는 이용자가 판단해 정합니다.** 고르기 전에 자기 계정과 쓰임새에 맞는지 [Claude Code의 법률과 규정 안내](https://code.claude.com/docs/en/legal-and-compliance)와 자기 요금제의 약관을 확인하세요. 이 프로그램은 Claude 로그인을 제공하거나 대신하지 않습니다. `ANTHROPIC_API_KEY`가 환경 변수에 있으면 구독 대신 API 요금이 나올 수 있습니다.

다른 AI를 고를 때도 그 서비스의 약관과 요금을 확인하세요.

## 개발
새 AI는 [새 AI 붙이기](docs/add-engine.md), 새 도구는 [도구 더하기](docs/add-tool.md)를 보세요.

Node.js 24 이상이 필요합니다. 빌드는 없고, 실행과 시험에는 `npm install`도 필요 없습니다.

```sh
npm test
```

타입 검사를 할 때만 개발용 꾸러미를 받습니다.

```sh
npm install
npm run typecheck
```
