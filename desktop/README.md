[← README](../README.md)

# 데스크톱 앱(시제품)

비서의 본체를 켜고 그 대시보드를 창으로 보여 주는 Electron 앱입니다. Electron은 이 폴더에만 있고, `./start.sh`로 켤 때는 필요 없습니다.

## 직접 만들어 설치하기
[Git](https://git-scm.com/)과 [Node.js](https://nodejs.org/) 24 이상이 필요합니다. 만들 때 Electron 등을 인터넷에서 받습니다. 쓸 AI(Claude Code나 로컬 모델)는 따로 준비합니다.

```sh
git clone https://github.com/starlog/tessera-agent-v2.git
cd tessera-agent-v2/desktop
npm ci
npm run pack
```

`desktop/dist/`에 이 컴퓨터에 맞는 설치 파일이 생깁니다.

| OS | 설치하기 |
|---|---|
| macOS | `.dmg`를 열고 **Tessera Agent**를 응용 프로그램 폴더로 끌어다 놓습니다 |
| Windows | `.exe`를 켭니다. 관리자 권한은 필요 없습니다. PowerShell이 `npm`을 막으면 명령 프롬프트에서 합니다 |
| Ubuntu, Debian | `sudo apt install ./dist/*.deb` |
| 그 밖의 Linux | `.AppImage`에 실행 권한을 주고 켭니다 |

**새 판으로 바꾸기**: 앱을 끄고 `git pull`을 한 뒤 `npm ci`와 `npm run pack`을 다시 하고, 새로 생긴 파일로 덮어 설치합니다. 연결과 설정은 남습니다.

## 설치하지 않고 켜기
```sh
cd desktop
npm install
npm start
```

## 쓰기

처음 켜면 게임의 주소와 키를 묻습니다. 게임에서 받은 두 줄을 통째로 붙여 넣어도 됩니다. 나중에는 대시보드 위의 **연결 바꾸기**나 메뉴의 **File**에서 고칩니다.

- 주소와 키는 환경 변수, 앱에 적은 것, 저장소의 `.env`의 차례로 씁니다. 그래서 `.env`가 있으면 묻지 않고 켜집니다. 나머지 설정은 늘 `.env`를 따릅니다.
- 앱에 적은 키는 운영체제의 열쇠로 암호화해 앱의 자료 폴더의 `connection.json`에 둡니다. 암호화할 수 없는 Linux에서는 그대로 저장하고 화면에 알립니다. 지우려면 그 파일을 지웁니다.
- **Claude Code**는 PATH와 흔히 설치되는 자리에서 저절로 찾습니다. 찾은 경로가 이 화면에 나오고, 틀리면 직접 고릅니다. 대시보드에서는 고를 수 없습니다. 비밀번호가 없어 이 컴퓨터의 다른 사용자가 제 프로그램으로 바꿀 수 있기 때문입니다.
- Finder 등에서 켜면 PATH가 짧으므로 로그인 셸을 한 번 켜서 PATH를 묻습니다.
- 서버를 바꾸면 키를 새로 적어야 합니다. 앞의 키를 다른 서버로 보내지 않기 위해서입니다.

**같은 키로는 한곳에서만 켭니다.** `start.sh`로 켠 비서가 있으면 앱이 이어받고 그쪽은 꺼집니다.

- `main.mjs`: 창. 대시보드 밖의 주소로는 가지 않고, Node를 쓸 수 없습니다.
- `setup.html`, `connection.mjs`: 연결할 곳을 묻는 화면과 저장. 글은 `words.mjs`에 다섯 언어로 있습니다.
- `core.mjs`: 본체. 창과 다른 프로세스에서 `src/`의 `.ts`를 빌드 없이 돌립니다. 대시보드는 `DASHBOARD_PORT`와 상관없이 빈 포트에 엽니다.
- `npm test`: 가짜 서버와 가짜 claude로 앱을 처음 켜서 연결하고, 도구를 부르고, 언어를 바꾸고, 껐다가 다시 켭니다. 창이 잠깐 뜹니다. GitHub에 올리면 세 OS에서 저절로 돕니다.

**언어**는 화면 오른쪽 위나 메뉴 막대의 **언어 (Language)** 에서 고릅니다. 처음에는 시스템의 언어를 따릅니다. 화면만 바뀌고 비서가 하던 일은 이어집니다.

macOS에서는 창을 닫아도 계속 일합니다. 끝내려면 ⌘Q를 누릅니다.

## 설치 파일에 대해
`npm run pack:dir`은 설치 파일 없이 앱만 만듭니다.

- **설치한 앱은 이 저장소와 따로입니다.** 연결과 언어를 새로 적습니다. 나머지 설정은 앱의 자료 폴더에 있는 `.env`와 `mcp.json`에 적습니다. macOS는 `~/Library/Application Support/Tessera Agent`, Windows는 `%APPDATA%\Tessera Agent`, Linux는 `~/.config/Tessera Agent`입니다. 일하는 폴더의 처음 값은 같으므로 AI와 권한, 기록은 이어집니다.
- **아직 서명하지 않았습니다.** 그래서 지금은 각자 만들어 씁니다. 만든 파일을 남에게 보내면 받은 사람의 macOS와 Windows가 막거나 경고합니다. 나누어 주려면 Apple 개발자 계정과 Windows 인증서로 서명해야 합니다.
- **Ubuntu에서는 `.deb`를 쓰세요.** 요즘 Ubuntu는 AppImage로 된 Electron 앱의 샌드박스를 막아 켜지지 않을 수 있습니다.
- 세 OS용은 GitHub Actions가 만듭니다. `package.json`의 `version`을 올리고 `v0.1.0`처럼 같은 판의 태그를 올리면 릴리스 초안에 붙습니다.
- 아이콘은 게임의 로고 '쌓아 올린 섬'입니다. 원본은 게임 저장소의 `docs/logo`에 있고, 로고가 바뀌면 `assets/`의 SVG와 PNG도 함께 바꿉니다. macOS용(`icon-mac`)만 둘레에 여백이 있습니다.
- `package.json`의 `overrides`는 electron-builder가 쓰는 `tar`, `minimatch`, `semver`의 취약한 판을 고친 판으로 바꿉니다. electron-builder가 스스로 고친 판을 쓰면 지웁니다. 지운 뒤 `npm audit`이 0개인지 봅니다.
- `APP=(앱의 실행 파일) npm test`로 묶은 앱을 시험합니다.

아직 없는 것: 트레이, 서명, 자동 업데이트.
