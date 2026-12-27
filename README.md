# Tessera 비서 v2

3D 가상 세계 **Tessera** 안에 사는 AI 비서를 내 컴퓨터의 AI와 잇는 연결 프로그램입니다.

> **만드는 중입니다.** 게임 서버와 이어져 일을 맡고 답할 수 있고, 웹 대시보드가 있습니다.

## 어떤 AI를 쓸지는 직접 정합니다
이 프로그램은 AI를 정해 두지 않습니다. 이용자가 아래에서 고릅니다.

| 선택지 | 필요한 것 | 상태 |
|---|---|---|
| Claude Code (`claude`, `claude -p`로 실행) | 이용자가 직접 설치하고 로그인한 Claude Code 2.1.352 이상 | 됨 |
| 로컬 모델 (`ollama`, `lmstudio`) | 이 컴퓨터에서 도는 모델. 도구를 쓸 줄 알고 문맥이 24,000토큰 이상이어야 합니다 | 됨 |
| 다른 AI | [엔진 파일 하나](docs/add-engine.md) | 직접 더하기 |

**`claude -p`는 여러 선택지 가운데 하나입니다. 쓸지는 이용자가 판단해 정합니다.** 고르기 전에 자기 계정과 쓰임새에 맞는지 [Claude Code의 법률과 규정 안내](https://code.claude.com/docs/en/legal-and-compliance)와 자기 요금제의 약관을 확인하세요. 이 프로그램은 Claude 로그인을 제공하거나 대신하지 않습니다. `ANTHROPIC_API_KEY`가 환경 변수에 있으면 구독 대신 API 요금이 나올 수 있습니다.

다른 AI를 고를 때도 그 서비스의 약관과 요금을 확인하세요.

## 켜기
Node.js 24 이상이 필요합니다.

```sh
./start.sh
```

처음 켜면 `.env`를 만들고 멈춥니다. 게임의 설정 → 사람 → 내 AI 에이전트에서 받은 `TESSERA_URL`과 `TESSERA_KEY` 두 줄을 적고 다시 켭니다.

그다음 **http://localhost:7420/** 의 [대시보드](docs/dashboard.md)에서 쓸 AI와 모델을 고릅니다. 기본값은 없고, 고를 때까지 게임에 연결하지 않습니다. 화면 대신 `.env`에 적어도 됩니다.

| 이름 | 적을 것 |
|---|---|
| `ENGINE` | 쓸 AI: `claude`, `ollama`, `lmstudio` |
| `MODEL` | 쓸 모델. `claude`는 비우면 Claude Code의 기본 모델이고, 로컬 모델은 꼭 적습니다 |

대시보드에서 한 번 저장하면 그 뒤로는 `.env`보다 그것이 앞섭니다. 나머지 설정은 [.env.example](.env.example)에 있습니다. 끌 때는 Ctrl+C를 누릅니다.

- **같은 키로는 한곳에서만 켭니다.** v1이 켜져 있으면 나중에 켠 쪽이 이어받고 먼저 켠 쪽은 꺼집니다.
- **일하는 폴더**(`WORK_DIR`, 처음 값 `~/tessera-agent`)는 v1과 함께 쓸 수 있습니다. v2의 기록은 그 안의 `.tessera/v2/`에 있습니다.
- **도구의 허락**은 `.tessera/v2/settings.json`에 있습니다. 처음 켤 때 이 저장소의 `settings.json`을 옮겨 적은 것입니다. 다른 파일을 쓰려면 `SETTINGS_FILE`에 적습니다. v1의 이름인 `CLAUDE_SETTINGS_FILE`도 알아듣습니다.

### v1을 쓰고 있었다면
v1과 같은 `WORK_DIR`로 처음 켤 때 한 번, v1의 대화 세션과 끝내지 못한 말, 폴더에 준 권한, 일한 기록을 복사해 옵니다. **v1의 파일은 고치지 않습니다.**

- 한 번 옮긴 뒤에 v1에서 나눈 말은 다시 옮기지 않습니다.
- Claude의 세션은 Claude Code가 보관하는 것을 그대로 잇습니다. v2에서 이어 간 말은 v1에서 그 대화를 열어도 남아 있습니다.
- 권한을 준 폴더라도 이 프로그램이나 설정 파일, 일하는 폴더와 겹치면 읽기만 됩니다.
- v1의 모델 설정(`llm.json`)은 옮기지 않습니다. 대시보드에서 다시 고릅니다.

## 개발
새 AI는 [새 AI 붙이기](docs/add-engine.md), 새 도구는 [도구 더하기](docs/add-tool.md), 보이는 글의 번역은 [다국어](docs/languages.md)를 보세요.

빌드는 없고, 실행과 시험에는 `npm install`도 필요 없습니다.

```sh
npm test
```

타입 검사를 할 때만 개발용 꾸러미를 받습니다.

```sh
npm install
npm run typecheck
```
