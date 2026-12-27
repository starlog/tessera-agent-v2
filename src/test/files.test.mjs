// v1의 시험을 옮겼다. 도구의 이름만 바뀌었다(file_write → write)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { openFiles } from '../files.ts';

const temp = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'tessera-files-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
async function serve(t) { // 명령이 이 컴퓨터의 서버에 닿는지 본다
  const got = [], s = http.createServer((q, r) => { got.push(q.url); r.end('{}'); });
  await new Promise(r => s.listen(0, '127.0.0.1', r)); t.after(() => { s.closeAllConnections(); return new Promise(r => s.close(r)); }); return { got, url: `http://127.0.0.1:${s.address().port}` };
}

function yard(t, can, blocks = ['data/**']) { // 허락한 폴더 하나와 그 밖의 비밀
  const dir = fs.realpathSync.native(temp(t)), root = path.join(dir, 'world'), put = (f, v = '비밀') => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), v); return path.join(dir, f); };
  for (const f of ['secret', 'world/data/key', 'world/.env', 'world/.git/config', 'world/sub/.env', 'world2/a']) put(f); put('world/a.txt', '하나 둘 둘'); put('world/dir/b.txt', 'b'); fs.symlinkSync(path.join(dir, 'secret'), path.join(root, 'out')); fs.symlinkSync(dir, path.join(root, 'up')); fs.symlinkSync(path.join(dir, '없음'), path.join(root, 'broken'));
  const on = { can }; return { dir, root, on, at: f => path.join(root, f), read: f => fs.readFileSync(path.join(root, f), 'utf8'), F: openFiles({ powers: () => ({ folders: [{ path: root, can: on.can }], blocks }), trash: path.join(dir, 'trash') }) };
}

test('쓰기와 지우기: 체크한 폴더 안의 막지 않은 파일만, 전의 것은 휴지통에 남긴다', t => {
  const { dir, root, on, at, read, F } = yard(t, ['write', 'delete']), bad = { name: 'Error' };
  assert.equal(F.write({ path: at('새/c.txt'), content: '안녕' }).before, undefined); assert.equal(read('새/c.txt'), '안녕'); const w = F.write({ path: at('새/c.txt'), content: '$& 바꿈' }); assert.equal(fs.readFileSync(w.before, 'utf8'), '안녕');
  F.edit({ path: at('a.txt'), old: '하나', new: '$&$1' }); assert.equal(read('a.txt'), '$&$1 둘 둘'); for (const old of ['둘', '없는 글', '']) assert.throws(() => F.edit({ path: at('a.txt'), old, new: 'x' }), bad, old);
  for (const p of [path.join(dir, 'secret'), path.join(dir, 'world2/a'), at('../secret'), at('out'), at('up/secret'), at('up/새것'), at('broken'), at('data/key'), at('DATA/key'), at('data/새것'), at('data'), at('.env'), at('sub/.env'), at('.env.local'), at('mcp.json'), at('.git/hooks/pre-commit'), at('.GIT/config'), at('.claude/settings.json'), root, 'a.txt', '']) { assert.throws(() => F.write({ path: p, content: 'x' }), bad, `쓰기 ${p}`); if (p !== at('out') && p !== at('broken')) assert.throws(() => F.remove({ path: p }), bad, `지우기 ${p}`); }
  assert.throws(() => F.remove({ path: at('sub') }), /막아 둔/); assert.equal(fs.readFileSync(path.join(dir, 'secret'), 'utf8'), '비밀'); assert.equal(read('data/key'), '비밀');
  const d = F.remove({ path: at('dir') }); assert.ok(!fs.existsSync(at('dir'))); assert.equal(fs.readFileSync(path.join(d.kept, 'b.txt'), 'utf8'), 'b'); F.remove({ path: at('up') }); assert.ok(!fs.existsSync(at('up'))); assert.ok(fs.existsSync(path.join(dir, 'secret')), '바로가기만 지운다');
  on.can = ['write']; assert.throws(() => F.remove({ path: at('a.txt') }), /지우기가 허락/); on.can = ['delete']; assert.throws(() => F.write({ path: at('a.txt'), content: 'x' }), /쓰기가 허락/); on.can = []; assert.throws(() => F.ask({ dir: root, command: 'ls' }), /실행하기가 허락/);
});

test('실행하기: 폴더 밖, 막은 파일, 인터넷에 닿지 못하고, 쓰기와 지우기의 체크를 따른다', { skip: process.platform !== 'darwin' }, async t => {
  const { dir, root, on, at, read, F } = yard(t, ['run']), go = (command, more) => F.run({ dir: root, command, ...more });
  const [a, ...no] = await Promise.all(['cat a.txt; node -e "console.log(1+1)"; npm --version; echo "[$TESSERA_KEY]"', 'cat ../secret', 'cat out', 'cat data/key', 'ls data', 'cat .env', 'cat sub/.env', `ls ${JSON.stringify(os.homedir())}`, 'echo x > ../new', 'echo x > a.txt', 'rm -f dir/b.txt; test ! -e dir/b.txt', 'curl -sS -m 3 https://example.com'].map(c => go(c)));
  assert.equal(a.exit, 0, a.output); assert.match(a.output, /하나 둘 둘\s*2\n\d+\.\d+\.\d+\n\[\]/); no.forEach((r, i) => { assert.notEqual(r.exit, 0, `${i}: ${r.output}`); assert.doesNotMatch(r.output, /비밀/); });
  const near = await Promise.all([...Array(12)].map(() => serve(t))); for (const [i, r] of (await Promise.all(near.map(x => go(`curl -sS -m 3 ${x.url}`)))).entries()) { assert.notEqual(r.exit, 0, '이 컴퓨터의 서버(대시보드)에도 닿지 못한다'); assert.equal(near[i].got.length, 0); }
  on.can = ['write', 'run']; assert.equal((await go('echo 새 > a.txt')).exit, 0); assert.equal(read('a.txt'), '새\n'); for (const c of ['rm a.txt', 'mv dir dir2', 'echo x > .git/config', 'mkdir .claude', 'echo x > .env', 'echo x > ../new', 'mv data d2']) assert.notEqual((await go(c)).exit, 0, c);
  on.can = ['write', 'delete', 'run']; assert.equal((await go('rm a.txt')).exit, 0); for (const c of ['mv data d2', 'mv .git g2', 'rm -r data']) assert.notEqual((await go(c)).exit, 0, c); assert.equal(read('data/key'), '비밀'); assert.ok(!fs.existsSync(path.join(dir, 'new')));
  const from = Date.now(); assert.match((await go('sleep 30 & sleep 30', { minutes: 0.05 })).stopped, /시간/); assert.equal((await go('sleep 30 & echo 끝')).output, '끝\n'); const halt = new AbortController(); setTimeout(() => halt.abort(), 200); assert.match((await F.run({ dir: root, command: 'sleep 30' }, halt.signal)).stopped, /멈췄/); assert.ok(Date.now() - from < 15000);
  for (const command of ['', 'ls\u202e', 'a\0b']) assert.throws(() => F.ask({ dir: root, command })); assert.match(F.ask({ dir: at('dir'), command: 'npm test' }), /npm test/);
});
