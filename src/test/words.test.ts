// 다국어: 번역의 표에 빠진 말이 없고, 언어를 알려 주지 않으면 전과 똑같다
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { tools } from '../tools/index.ts'
import { changed, tongue } from '../aiwords.ts'
import { CLIPPED, langOf, LANGS, OPEN, say, SCREEN, t, WORDS } from '../words.ts'

const SRC = fileURLToPath(new URL('..', import.meta.url)), HANGUL = /[가-힣]/
const files = fs.readdirSync(SRC, { recursive: true, encoding: 'utf8' }).map(f => f.replaceAll('\\', '/')).filter(f => /\.(ts|mjs)$/.test(f) && !/^(test|craft)[/\\]|crafthelp|^words\.ts$|^aiwords\.ts$|^prompts[/\\]/.test(f))
const read = (f: string) => fs.readFileSync(path.join(SRC, f), 'utf8')

/** 글의 ${값}을 차례대로 {0}, {1}로 바꾼다. 값 안에 든 글은 뒤에 붙인다 */
function flat(s: string): string {
  let out = '', n = 0
  const inner: string[] = []
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '`') n = 0
    if (!s.startsWith('${', i)) { out += s[i]; continue }
    const from = i + 2
    for (let deep = 1; deep && ++i < s.length;) { if (s[i] === '{' && i >= from) deep++; else if (s[i] === '}') deep-- }
    out += `{${n++}}`
    inner.push(flat(s.slice(from, i)))
  }
  return [out, ...inner].join('\n')
}
const code = new Map(files.map(f => [f, flat(read(f))])), all = [...code.values()].join('\n')
/** head 바로 뒤에 적힌 한국어 글 */
const after = (s: string, head: RegExp) => [...s.matchAll(new RegExp(`${head.source}(?:'([^'\\n]*)'|\`([^\`\\n]*)\`)`, 'g'))].map(m => m[1] ?? m[2]!).filter(x => HANGUL.test(x))

test('번역의 표: 네 언어가 모두 있고, 값의 자리가 같고, 쓰지 않는 말이 없다', () => {
  const spots = (s: string) => [...s.matchAll(/\{\d\}/g)].map(String).sort().join(), page = read('dashboard/page.html')
  for (const [table, source] of [[WORDS, all + CLIPPED], [SCREEN, page.replace(/<\/?b>/g, '*')]] as const) for (const [key, row] of Object.entries(table)) {
    assert.equal(row.length, LANGS.length - 1, key)
    for (const s of row) { assert.ok(s && !HANGUL.test(s), `${key}: ${s}`); assert.equal(spots(s), spots(key), key) }
    assert.ok(source.includes(key.replace(/^‘\{0\}’ /, '')), `쓰지 않는 말: ${key}`)
  }
})

test('이용자에게 보이는 글은 모두 표에 있다', () => {
  const need = new Set(tools.flatMap(x => [x.title, x.doing, ...(x.named ? [`‘{0}’ ${x.doing}`] : [])]))
  const add = (f: string, ...heads: RegExp[]) => { for (const h of heads) { const L = after(code.get(f)!, h); assert.ok(L.length, `${f}: ${h}`); L.forEach(x => need.add(x)) } }
  for (const [f, s] of code) {
    if (f.startsWith('tools')) after(s, /\bnote: /).forEach(x => need.add(x))
    after(s, /\btr\(/).forEach(x => need.add(x))
  }
  add('files.ts', /may\('\w+', /, /may\('\w+', '[^']+', /)
  add('core/desk.ts', /say\(t\.lang, /, /notice\([^,]+, [^'`]*?/, /stepTo\([^'`\n]*/, /can\.chat \? /, /'방금[^']*' : |\? '생각하고 있어요' : /)
  add('core/brain.ts', /: bad\(/, /\?\? bad\(/)
  add('app.ts', /const how = /)
  add('core/prompts.ts', /new BadAccess\(/)
  add('policy/folders.ts', /\bbad\(/, /error: /)
  add('policy/foreign.ts', /\b[A-Z]\w+: /)
  add('protocol/client.ts', /'TimeoutError' \? /, /\? '게임[^']*' : /)
  add('dashboard/server.ts', /say\(lang, /)
  add('engines/claude/index.ts', /new Error\(/, /const (?:THINK|STOPPED) = /, /\b[A-Z]\w+: /, /\babout: (?=.이 컴퓨터)/, /label: /, /note: /, /heard\.error \?\? /, /doing\.get[^\n]*\? /, /에서 일을 보고 있어요` : /)
  add('engines/claude/agent.ts', /over\(/, /error: /)
  add('engines/claude/status.ts', /why: /)
  add('engines/local/index.ts', /const THINK = /, /new Error\(/, /on\.step\(/, /label: /, /doing: /, /warn: /, /  about: /, /m\.\w+ && /, /m\.vision === false \? /, /m\.loaded \? /, /불러와 있음` : /, /불러와 있음'\) : /, /return r\.tools \? /, /쓸 수 있습니다\.` : /, /return /)
  add('engines/local/converse.ts', /new BadLocal\(/)
  add('engines/local/speak.ts', /new BadLocal\(/)
  add('engines/local/talks.ts', /new BadLocal\(/)
  add('engines/local/models.ts', /\bbad\(/, /'TimeoutError' \? /, /답하지 않습니다` : /)
  add('engines/example.ts', /error: /)
  for (const x of ['멈췄습니다.', '시간 제한({0}분)을 넘어 멈췄습니다.', CLIPPED]) need.add(x)
  const missing = [...need].filter(x => !Object.hasOwn(WORDS, x))
  assert.deepEqual(missing, [])

  const page = read('dashboard/page.html'), [html, script] = page.split('<script>') as [string, string]
  const seen = [...after(script, /\btr\(/), ...[...html.replace(/<style>[^]*<\/style>/, '').replace(/<\/?b>/g, '*').matchAll(/>([^<>]*)(?=<)/g)].map(m => m[1]!.trim()).filter(x => HANGUL.test(x))]
  assert.ok(seen.length > 80)
  assert.deepEqual(seen.filter(x => !Object.hasOwn(SCREEN, x)), [])
  // 옮기지 않고 보이는 글이 남지 않게 한다. 주석과 tr로 감싼 것을 빼면 한글이 없어야 한다
  assert.doesNotMatch(script.replace(/(^|\s)\/\/.*$/gm, '').replace(/\btr\('[^']*'/g, ''), HANGUL)
})

test('이미 만들어진 글을 옮긴다: 더 자세한 원문을 고르고, 모르는 글과 한국어는 그대로 둔다', () => {
  assert.equal(say('en', '시간 제한(30분)을 넘어 멈췄습니다.'), 'Stopped after passing the time limit (30 min).')
  assert.equal(say('ja', '‘표지판 $& {0}’ 그림을 저장하고 있어요'), '「표지판 $& {0}」の絵を保存しています')
  assert.equal(say('en', 'http://localhost:1에 닿지 않습니다. 서버가 켜져 있는지, 포트가 맞는지 확인하세요'), 'Can’t reach http://localhost:1. Check that the server is running and the port is right')
  assert.equal(say('zh', '모델 서버의 오류: 첫 줄\n둘째 줄'), '模型服务器错误：첫 줄\n둘째 줄')
  assert.equal(say('en', '처음 보는 글'), '처음 보는 글')
  assert.equal(say(undefined, '멈췄습니다.'), '멈췄습니다.')
  assert.equal(t('en', '폴더: {0}', '도구'), 'Folder: 도구') // 이름은 옮기지 않는다
  assert.equal(t(undefined, '폴더: {0}', '{0}'), '폴더: {0}')
  for (const [key, row] of Object.entries(WORDS)) assert.equal(say('en', key.replaceAll(/\{(\d)\}/g, 'v$1')), row[1].replaceAll(/\{(\d)\}/g, 'v$1'), key)
})

test('언어의 값을 검사하고, 한국어이면 지시에 아무것도 더하지 않는다', () => {
  for (const v of [undefined, null, '', 'ko', 'xx', 'JA', 1, ['ja'], '__proto__']) assert.equal(langOf(v), 'ko')
  assert.deepEqual(LANGS.map(langOf), LANGS)
  assert.ok(OPEN.includes('ko') && OPEN.every(x => LANGS.includes(x)))
  assert.equal(tongue('ko'), '')
  assert.match(tongue('ja'), /screen language is Japanese[^]*If the owner speaks another language, reply in that language/)
  assert.match(changed('ko'), /한국어로 바뀌었습니다/)
})
