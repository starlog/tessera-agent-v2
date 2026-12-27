#!/bin/sh
# Tessera 비서를 켠다. 어느 폴더에서 불러도 된다. 끄려면 Ctrl+C
set -eu
cd -- "$(dirname -- "$0")"
HERE=$(pwd -P)

fail() { printf '%s\n' "$@" >&2; exit 1; }

command -v node >/dev/null 2>&1 || fail 'node를 찾을 수 없습니다. Node 24 이상을 설치하세요: https://nodejs.org'
node -e 'process.exit(+process.versions.node.split(".")[0] >= 24 ? 0 : 1)' ||
  fail "Node가 오래됐습니다($(node --version)). 24 이상이 필요합니다"

if [ ! -f .env ]; then
  (umask 077 && cp .env.example .env)
  fail "$HERE/.env 파일을 만들었습니다." '게임의 설정 → 사람 → 내 AI 에이전트에서 받은 TESSERA_URL과 TESSERA_KEY를 적고 다시 실행하세요. 쓸 AI는 켠 뒤에 대시보드에서 고릅니다.'
fi

# 이 폴더의 비서가 이미 켜져 있으면 또 켜지 않는다. 둘이 켜지면 먼저 켠 쪽이 꺼지고 대시보드의 포트가 겹친다
if command -v lsof >/dev/null 2>&1; then
  for pid in $(pgrep -f 'node .*src/main\.ts' || true); do
    if [ "$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')" = "$HERE" ]; then
      fail "비서가 이미 켜져 있습니다(프로세스 $pid)." "다시 켜려면 그 창에서 Ctrl+C를 누르거나 kill $pid 로 끈 뒤 실행하세요."
    fi
  done
fi

exec node --env-file=.env src/main.ts
