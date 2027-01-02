// npm test. 옆 폴더에 세계(tessera)가 있으면 그 시험 도구로 돌려, 이 컴퓨터의 다른 시험과 한 줄로 서고 CPU의 빈 자리에 맞춘다. 없으면(혼자 쓰는 저장소, GitHub) 바로 돌린다
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url)), args = process.argv.slice(2), tool = path.join(root, '../tessera/tools/fulltest.mjs');
const all = args.some(a => !a.startsWith('-') && /\.test\./.test(a)) ? [] : ['src/test/*.test.{ts,mjs}'];
const p = spawn(process.execPath, fs.existsSync(tool) ? [tool, ...args] : ['--test', '--test-timeout=90000', ...args, ...all], { cwd: root, stdio: 'inherit' });
const halt = () => p.kill('SIGTERM'); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, halt); // 시험이 스스로 정리하고 끝날 때까지 기다린다
p.on('error', e => { console.error(e.message); process.exitCode = 1; }).on('close', code => { process.exitCode = code ?? 1; });
