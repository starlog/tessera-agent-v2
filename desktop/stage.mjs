// 설치 파일에 넣을 것만 build/app에 모은다. 저장소와 같은 모양이라 경로를 바꾸지 않아도 된다
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = fileURLToPath(new URL('./build/app', import.meta.url))
const APP = ['main.mjs', 'core.mjs', 'connection.mjs', 'path.mjs', 'words.mjs', 'setup.html', 'setup.js', 'setup-preload.cjs'] // 하나씩 적는다. 열쇠나 시험이 딸려 가지 않게 한다

fs.rmSync(OUT, { recursive: true, force: true })
const copy = f => fs.cpSync(path.join(ROOT, f), path.join(OUT, f), { recursive: true, filter: at => path.relative(ROOT, at) !== path.join('src', 'test') && path.basename(at) !== '.DS_Store' })
for (const f of ['src', 'settings.json', 'LICENSE', ...APP.map(f => `desktop/${f}`)]) copy(f)
const { version, description } = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop/package.json'), 'utf8'))
fs.writeFileSync(path.join(OUT, 'package.json'), JSON.stringify({ name: 'tessera-agent', productName: 'Tessera Agent', version, description, author: 'starlog', homepage: 'https://github.com/starlog/tessera-agent-v2', license: 'MIT', private: true, type: 'module', main: 'desktop/main.mjs' }, null, 2) + '\n')
