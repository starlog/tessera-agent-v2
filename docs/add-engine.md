[← README](../README.md)

# 새 AI 붙이기

AI 하나는 **엔진** 파일 하나입니다. 서버 연결, 대기열, 비서 도구의 승인, 비밀값 가리기, 답 올리기는 본체의 몫이므로 엔진은 AI와 말하는 일만 합니다.

## 순서
1. `src/engines/example.ts`를 복사합니다. 예: `src/engines/my-ai.ts`
2. AI와 말하는 부분(`Model`)을 바꾸고 `name`, `can`, `check`를 고칩니다. 약속은 `src/engines/types.ts`에 있습니다.
3. `src/engines/index.ts`에 한 줄을 더합니다.
   ```ts
   'my-ai': { open: home => myAi(home), title: '내 AI' },
   ```
   이것만으로 `.env`의 `ENGINE`과 대시보드에서 고를 수 있습니다.

   `home.options`는 이용자가 이 엔진에 정한 값(모델, 주소 등)이고, `home.dir`은 이 엔진만 쓰는 폴더입니다. 필요 없으면 받지 않아도 됩니다. 스스로 도구를 쓰는 에이전트라면 `home.settings`(주인의 허락 규칙 파일)도 넘깁니다.
4. 자기 AI를 흉내 내는 가짜를 만들어 공통 시험을 돌립니다. `src/test/engines.test.ts`에 보기가 있습니다.
   ```ts
   contract('my-ai', scene => myAi(fake[scene]))
   ```
   ```sh
   npm test
   ```

## 대시보드에 설정 칸 두기
화면은 고치지 않습니다. 목록에 적은 것(`src/engines/types.ts`의 `EngineKind`)을 대시보드가 그대로 그립니다. 모두 없어도 됩니다.

```ts
'my-ai': {
  open: home => myAi(home),
  title: '내 AI',
  about: '고르기 전에 알아야 할 것. 요금이나 약관도 적습니다',
  fields: [
    { key: 'url', label: '서버 주소', type: 'url', initial: 'http://localhost:9000' },
    { key: 'model', label: '모델', type: 'model' },
    { key: 'key', label: 'API 토큰', type: 'secret' },
  ],
  tidy(o) { if (!o.model) throw new Error('모델을 고르세요'); return o },
  models: async o => [{ id: 'small', name: 'Small' }],
},
```

- `fields`의 `key`가 `home.options`의 이름이 됩니다. **켜 둔 채로 바뀌므로 일을 시작할 때마다 읽으세요.** 만들 때 한 번 읽어 두면 저장해도 바뀌지 않습니다.
- `secret` 값은 화면에 주지 않고 저장했는지만 보입니다. `url`이 다른 서버로 바뀌면 지웁니다.
- `tidy`는 저장하기 전에 검사하고, `models`는 고를 목록을(칸에 `typed: true`를 적으면 목록에 없는 이름도 적을 수 있습니다), `buttons`는 시험하기 같은 단추를 만듭니다. 보기는 `src/engines/local/index.ts`에 있습니다.
- 다른 AI로 바꿔도 앞의 엔진은 하던 일을 마칠 때까지 켜져 있습니다.

## 비서의 도구를 주는 두 방법
| AI의 종류 | 쓰는 것 |
|---|---|
| MCP를 쓰는 에이전트 | `job.tools.mcp()`의 실행 정보를 넘깁니다 |
| 모델 API를 직접 부름 | `job.tools.list()`로 알리고 `job.tools.call()`로 부릅니다 |

두 방법 모두 같은 승인 문을 지납니다. 거절되거나 입력이 틀리면 `error`가 붙은 결과가 오니 그대로 AI에게 보여 주세요. `refused`도 붙어 있으면 허락받지 못한 것이니 다시 시키지 않습니다.

`mcp()`의 `env`에는 이 대화에서만 쓰는 토큰이 있습니다. 명령줄에 적지 말고, 파일에 적어야 하면 주인만 읽게(`0600`) 만드세요. 한 대화에서는 주인의 화면 언어가 바뀌지 않는 한 같은 값을 주므로 에이전트를 켜 두고 다음 일에 이어 써도 됩니다.

도구는 주인의 승인을 기다리느라 오래 걸릴 수 있습니다. 에이전트의 MCP 제한 시간을 넉넉히 잡으세요.

## 꼭 지킬 것
- **에이전트에 내장된 도구는 본체가 막지 못합니다.** 명령 실행이나 파일 수정이 있는 에이전트라면 그쪽의 샌드박스나 승인 설정으로 제한하세요. 물어 오는 승인은 `on.approve()`로 주인에게 넘기고, `ok`가 `false`면 거절하고 `why`를 AI에게 알립니다.
- **`can.chat`은 확실할 때만 `true`로 합니다.** 세계의 채팅은 다른 사람도 듣습니다. 비서의 도구 말고는 파일, 웹, 다른 연결을 하나도 쓰지 못할 때만 켜세요. `false`인 엔진은 접근 수준이 기본이면 쓸 수 없습니다.
- **`can.rereads`는 이어 하는 대화에서도 `job.system`을 매번 새로 읽을 때만 `true`로 합니다.** 적지 않으면 주인이 지시를 고쳤을 때 본체가 고친 글 전체를 말로도 한 번 전합니다.
- **`reach.flat`에 적힌 폴더는 바로 안의 파일만 읽게 합니다.** 하위 폴더는 읽기와 찾기를 모두 막으세요. 그럴 수 없으면 일을 시작하지 마세요.
- **`can.files`는 에이전트가 허락된 폴더를 스스로 읽을 수 있을 때만 `true`로 합니다.** 그러면 본체가 파일을 쓰고 실행하는 도구를 줍니다. 적지 않으면 일하는 폴더를 읽는 도구만 줍니다.
- `job.servers`는 주인이 `mcp.json`에 적은 MCP 서버입니다. MCP를 쓰는 에이전트에는 그대로 넘기고, 모델 API를 직접 부른다면 `src/engines/mcp.ts`의 `openServers()`로 도구를 받습니다. 그 도구는 부르기 전에 `on.approve()`로 묻습니다. 허락하지 않은 서버는 여기에 오지 않습니다.
- `job.memo`는 주인에 대한 기억입니다. 지시문 뒤에 붙입니다. 대화를 이을 때 처음 지시문을 그대로 쓰는 AI라면, 바뀌었을 때 주인의 말 앞에 적어 알립니다(`src/engines/claude/index.ts`의 `news`). 채팅에서는 쓰지 않습니다.
- **`job.reach`는 주인이 대시보드에서 허락한 것입니다. 없으면 기본 수준이니 `job.tools` 말고는 아무것도 켜지 않습니다.** 에이전트에 내장된 파일(`files`), 웹 검색(`search`), 웹 읽기(`fetch`)는 `true`인 것만 켜고, `ask`가 있으면 파일을 읽을 때마다 `on.approve()`로 묻고, AI의 계정에 이어진 연결은 `links.use`에 있는 것만 씁니다. 켠 뒤에 에이전트가 알려 주는 도구 목록도 확인해, 허락하지 않은 것이 있으면 시작하지 않습니다(`src/engines/claude/index.ts`).
- 세션을 파일로 남기면 `forget()`에서 지웁니다.
- 실패는 던지지 말고 `error`로 돌려줍니다. 무엇을 하면 되는지 적어 주세요.
- `signal`이 꺼지면 바로 끝내고, 실행한 프로그램도 함께 끕니다.
- 엔진이 실행하는 프로그램에 `TESSERA_KEY`를 넘기지 않습니다. 환경 변수는 `src/engines/env.ts`의 `safeEnv()`로 만듭니다.

프로그램을 켜 두고 MCP로 도구를 주는 엔진의 큰 보기는 `src/engines/claude/`, 모델 API를 직접 부르는 엔진의 큰 보기는 `src/engines/local/`입니다. 문맥 줄이기, 도구 묶음, 말만 하고 끝내는 모델 되돌리기가 들어 있습니다.

## 이용자의 언어
답할 언어에는 엔진이 할 일이 없습니다. 답할 언어는 본체가 `job.system`과 `job.text`에 적어 주고, `on.step`과 `error`, `why`에 적은 한국어 글은 본체가 이용자의 언어로 옮깁니다. 번역은 `src/words.ts`에 더하고, 없으면 한국어로 보입니다. 자세한 것은 [다국어](languages.md)에 있습니다.

## ACP를 지원하는 에이전트
[Agent Client Protocol](https://agentclientprotocol.com)은 에이전트를 부리는 공개 규격입니다. 세션 시작, 멈추기, 승인 요청이 있고 MCP 서버도 넘길 수 있습니다. 문서에 따르면 Hermes Agent는 `hermes acp`로, Codex는 `codex-acp` 어댑터로 쓸 수 있습니다. 이 저장소에서 시험해 본 것은 아닙니다.

본체가 AI에게 주는 글은 한국어나 영어이고, 어느 쪽인지 `job.lang`(`'ko'` 또는 `'en'`)에 있습니다. 엔진이 AI에게 덧붙이는 글이 있으면 `src/aiwords.ts`의 `ai(job.lang, '원문 {0}', 값)`으로 적고 `src/prompts/en.ts`에 영어를 더하세요. `adds(lang)`도 같습니다. 하지 않아도 엔진은 그대로 돌아갑니다.
