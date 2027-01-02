// AI에게 가는 글의 영어판: 빠진 것이 없고, 한국어판과 값과 이름이 같다
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ai, aiHidden, aiSay, aiSchema, changed, tongue, tongueOf } from '../aiwords.ts'
import { wordsOf } from '../core/events.ts'
import { discreet, EN as MANNER, newPush } from '../engines/local/manner.ts'
import { shelf } from '../engines/local/shelf.ts'
import { EN } from '../prompts/en.ts'
import { tellAccess } from '../policy/access.ts'
import { redact } from '../policy/redact.ts'
import { makeModel } from '../craft/craft.mjs'
import { bodyPart, groupsOf, HELP, helpOf, scriptPart } from '../tools/crafthelp.mjs'
import { tools } from '../tools/index.ts'
import { LANGS } from '../words.ts'

const SRC = fileURLToPath(new URL('..', import.meta.url)), HANGUL = /[가-힣]/
const read = (f: string) => fs.readFileSync(path.join(SRC, f), 'utf8')

/** 코드에 적힌 한국어 글. ${값}은 {0}, {1}로 바꾼다. 주석은 뺀다 */
function texts(s: string): string[] {
  const out: string[] = []
  let i = 0
  const str = (q: string): string => { let t = ''; for (i++; s[i] !== q; i++) t += s[i] === '\\' ? (s[++i] === 'n' ? '\n' : s[i]) : s[i]; i++; return t }
  function template(): void {
    let t = '', n = 0
    for (i++; s[i] !== '`';) {
      if (s[i] === '\\') { t += s[i + 1] === 'n' ? '\n' : s[i + 1]; i += 2 } else if (s.startsWith('${', i)) { i += 2; t += `{${n++}}`; code(true) } else t += s[i++]
    }
    i++
    out.push(t)
  }
  function code(inner: boolean): void {
    let deep = 0, last = ''
    while (i < s.length) {
      const c = s[i]!
      if (s.startsWith('//', i)) { while (i < s.length && s[i] !== '\n') i++; continue }
      if (s.startsWith('/*', i)) { i = s.indexOf('*/', i) + 2; continue }
      if (c === '/' && /[=(,:;!&|?{}[\n>]|^$/.test(last)) { for (let set = false, go = true; go;) { i++; if (s[i] === '\\') i++; else if (s[i] === '[') set = true; else if (s[i] === ']') set = false; else if (s[i] === '/' && !set) go = false } i++; last = 'x'; continue }
      if (c === "'" || c === '"') { out.push(str(c)); last = 'x'; continue }
      if (c === '`') { template(); last = 'x'; continue }
      if (c === '{') deep++
      if (c === '}' && deep-- === 0 && inner) { i++; return }
      if (!/\s/.test(c)) last = c
      i++
    }
  }
  code(false)
  return out.filter(t => HANGUL.test(t))
}
const filled = (key: string) => key.replace(/\{(\d)\}/g, 'v$1')

test('표: 값의 자리가 같고, 영어에 한글이 없고, 쓰지 않는 글이 없다', () => {
  const spots = (s: string) => [...s.matchAll(/\{(\d)\*?\}/g)].map(m => m[1]).sort().join()
  for (const [key, en] of Object.entries(EN)) {
    assert.equal(spots(en), spots(key), key)
    assert.doesNotMatch(en, HANGUL)
    assert.doesNotMatch(aiSay('en', filled(key)), HANGUL, key)
  }
  const used = new Set((fs.readdirSync(SRC, { recursive: true, encoding: 'utf8' })).filter(f => /\.(ts|mjs)$/.test(f) && !/^(test|prompts)[/\\]|crafthelp|^words\.ts$/.test(f)).flatMap(f => texts(read(f))).flatMap(x => [x, aiSay('en', filled(x))]))
  assert.deepEqual(Object.keys(EN).filter(k => !used.has(k) && !used.has(aiSay('en', filled(k))) && k !== '서버의 답이 올바르지 않습니다'), [])
})

test('도구의 설명과 입력, AI에게 돌려보내는 까닭이 모두 영어로 있다', () => {
  for (const t of tools) assert.doesNotMatch(aiSay('en', t.about) + JSON.stringify(aiSchema('en', t.schema)), HANGUL, t.name)
  assert.deepEqual(aiSchema('ko', tools[0]!.schema), tools[0]!.schema)
  assert.deepEqual(Object.keys((aiSchema('en', { type: 'object', properties: { description: { type: 'string', description: '전체 경로' } } }) as any).properties), ['description'])
  // 주인에게만 보이는 글과 기록은 뺀다
  const own = new Set(tools.flatMap(t => [t.title, t.doing])), shown = (s: string) => new Set([...s.matchAll(/(?:\btr\(|\bnote: |\blog\()(?:'([^'\n]*)'|`([^`\n]*)`)/g)].map(m => (m[1] ?? m[2]!).replace(/\$\{[^}]*\}/g, '')))
  const missing: string[] = []
  const all = (f: string, skip: RegExp = /^$/) => { const src = read(f), ui = shown(src); for (const x of texts(src)) if (!own.has(x) && !ui.has(x) && !skip.test(x) && HANGUL.test(aiSay('en', filled(x)))) missing.push(`${f}: ${x}`) }
  const dir = (d: string) => fs.readdirSync(path.join(SRC, d)).filter(f => /\.(ts|mjs)$/.test(f) && !/crafthelp|\.d\.mts$/.test(f)).map(f => `${d}/${f}`)
  for (const f of dir('tools')) all(f, /이 컴퓨터의 파일을 Tessera에|IP 주소가|서 있는 내 땅의|^내 물건|^내가 놓은 물건 \{0\}|^이미 세계에 놓은|^집에 가구|^\{0\}틸$|^비서가 놓은 가구/)
  all('craft/craft.mjs', /^내 옷$/)
  all('craft/surface.mjs')
  all('files.ts', /^이 컴퓨터에서 명령을|^폴더: |^폴더 안 파일|^(바꿀|지울) 수 (있음|없음)$/)
  all('schema.ts', /^입력$/)
  all('policy/gate.ts')
  all('core/events.ts')
  all('core/petdesk.ts', /^(반려동물의 말$|반려동물에게 쓸 수 없는|모델이 반려동물의)/)
  all('core/seatdesk.ts', /^(자세의 요청:?$|도구만 쓰게|모델이 도구를)/)
  all('core/sidedesk.ts', /^(\{0\}: |오류:$|여기서는 쓸 수 없는 도구)/)
  all('core/toolbox.ts', /^도구 오류:$/)
  for (const f of ['manner', 'shelf', 'fit', 'converse']) all(`engines/local/${f}.ts`, /^모델이 같은 일을|번 넘게 써서/)
  assert.deepEqual(missing, [])
})

test('도움말: 주제와 숫자, 값의 이름이 한국어판과 같다', () => {
  const en = helpOf('en'), nums = (s: string) => (s.match(/\d*\.?\d+/g) ?? []).sort(), words = (s: string) => new Set(s.match(/[A-Za-z_]\w{2,}/g))
  assert.equal(helpOf('ko'), HELP)
  assert.deepEqual(Object.keys(en), Object.keys(HELP))
  for (const [k, ko] of Object.entries(HELP)) {
    assert.deepEqual(nums(en[k]!.replaceAll('a minute', '1')).filter(x => x !== '1'), nums(ko).filter(x => x !== '1'), k)
    assert.deepEqual([...words(ko)].filter(x => !words(en[k]!).has(x)), [], k)
    assert.doesNotMatch(en[k]!.replace(/"(왼쪽|오른쪽)"/g, ''), HANGUL, k) // 스크립트가 받는 값이다
  }
  const ko = groupsOf('ko'), g = groupsOf('en')
  assert.deepEqual(Object.keys(g), Object.keys(ko))
  for (const k of Object.keys(ko)) { assert.deepEqual([g[k]!.tools, g[k]!.topics, !!g[k]!.note], [ko[k]!.tools, ko[k]!.topics, !!ko[k]!.note]); assert.doesNotMatch(g[k]!.about + (g[k]!.note ?? ''), HANGUL) }
  assert.doesNotMatch(JSON.stringify(bodyPart({ units: 'm' }, undefined, 'en')), HANGUL)
  const help = { Shop: 'x', '가게': 'y', Basics: 'z' }
  assert.deepEqual(scriptPart({ help }, 'script_shop', 'en'), { Shop: 'x', '가게': 'y' })
  const basic = scriptPart({ help }, 'script', 'en') as any
  assert.deepEqual(basic.help, { Basics: 'z' })
  assert.doesNotMatch(basic.first + basic.more, HANGUL)
})

test('지시: 두 언어의 짜임이 같고, 지시가 가리키는 알림의 글이 실제 알림과 같다', () => {
  for (const k of ['work', 'chat', 'game', 'pet', 'seat']) {
    const ko = read(`prompts/${k}.md`), en = read(`prompts/${k}.en.md`), lines = (s: string, re: RegExp) => s.match(re)?.length ?? 0
    assert.doesNotMatch(k === 'pet' ? en.replace('"벤치"', '') : en, HANGUL) // 물체의 이름은 한국어로 저장되어 있어 한국어 낱말도 적게 한다
    for (const re of [/^#+ /gm, /^- /gm]) assert.equal(lines(en, re), lines(ko, re), `${k}: ${re}`)
    const names = (s: string) => new Set(s.match(/\b[a-z]+_[a-z_]+\b/g))
    assert.deepEqual([...names(en)].sort(), [...names(ko)].sort(), k)
  }
  const event = (event: 'come' | 'out' | 'turn', more = {}) => wordsOf({ talk: 'a', text: '', event, lang: 'ja', ...more } as any)!, work = read('prompts/work.en.md'), chat = read('prompts/chat.en.md')
  for (const [text, quote] of [[event('come'), "(Notice: The owner pressed 'Call over'"], [event('out'), "(Notice: The owner pressed 'Send away'"], [event('out', { stay: true }), 'still in the world'], [event('come', { how: 'wave' }), 'The owner left a note to do this'], [event('turn', { object: 'o1', name: 'Table' }), '(Notice: It is your turn at the object you were playing with'], [event('turn', { object: 'o1', name: 'Game', game: 'usergame' }), '(Notice: It is your turn in a player-made game you joined (usergame)']] as const) {
    assert.ok(text.includes(quote) && work.includes(quote), quote)
    assert.doesNotMatch(text, HANGUL)
  }
  assert.ok(chat.includes("(Notice: The owner pressed 'Call over'") && [chat, read('prompts/game.en.md')].every(s => s.includes('(Notice: It is your turn at the object')))
  assert.ok(read('prompts/game.en.md').includes('(Notice: It is your turn in a player-made game you joined (usergame)'))
  assert.equal(wordsOf({ talk: 'a', n: 1, text: '', event: 'turn' }), null)
})

test('언어 고르기와 옮기기: 한국어만 한국어이고, 남이 쓴 글은 그대로 둔다', () => {
  assert.deepEqual(LANGS.map(tongueOf), ['ko', 'en', 'en', 'en', 'en'])
  assert.equal(tongueOf(undefined), 'ko')
  for (const l of LANGS) if (l !== 'ko') assert.doesNotMatch(tongue(l) + changed(l), HANGUL)
  assert.equal(aiSay('ko', '끝난 일입니다'), '끝난 일입니다')
  assert.equal(aiSay('en', '하지 못했습니다: 게임 서버에 닿지 않습니다'), 'Could not do it: Cannot reach the game server')
  assert.equal(aiSay('en', '시간이 지나 거절함. 주인이 허락하지 않았습니다. 다른 방법으로 돌아가지 마세요'), 'Refused because time ran out. The owner did not allow it. Do not look for another way around')
  assert.equal(aiSay('en', 'spec.name: 꼭 있어야 합니다'), 'spec.name: is required')
  assert.equal(aiSay('en', '입력: 객체여야 합니다'), 'input: must be an object')
  assert.equal(aiSay('en', '/내 폴더/지우기: 열 수 없습니다'), '/내 폴더/지우기: cannot be opened')
  assert.equal(aiSay('en', '메모: 우유 사기'), '메모: 우유 사기')
  assert.equal(ai('en', '{0}\n목록: {1}', '{1}', '$&'), '{1}\nList: $&')
  assert.equal(aiHidden('en', redact('sk-ant-api03-' + 'a1B2'.repeat(12) + ' 끝')), '[secret hidden] 끝')
  const custom = { level: 'custom', files: 'allow', search: 'off', fetch: 'ask', links: { Slack: { read: 'allow', write: 'off' } } } as const
  assert.match(tellAccess(custom, 'en'), /has allowed: files in allowed folders, reading web pages, Slack\. .*cannot be changed through this conversation/)
  assert.doesNotMatch(tellAccess({ ...custom, level: 'basic' }, 'en'), HANGUL)
})

test('로컬 모델: 영어로 말하는 모델도 말만 하고 끝내면 되돌리고, 끝난 말은 그대로 둔다', () => {
  for (const s of ["Sure, I'll build a small table for you.", "I'm making the legs now.", "Let me start with the walls. One moment."]) assert.ok(MANNER.promised(s), s)
  for (const s of ['The table is done.', 'Let me know if you want changes.', "I'll be here if you need me.", 'Should I use oak or pine?', 'I am doing well.']) assert.ok(!MANNER.promised(s), s)
  for (const s of ['Make me a chair', 'Okay, build a house.', 'A red hat, please', "I'd like a lamp"]) assert.ok(MANNER.ordered(s), s)
  for (const s of ['Can you make things?', 'Nice weather today']) assert.ok(!MANNER.ordered(s), s)
  assert.ok(MANNER.offered('It will be small. Shall I make it?') && !MANNER.offered('Shall I make it red or blue?'))
  assert.ok(MANNER.asking('What can you make?') && !MANNER.asking('Can you make me a chair?'))
  assert.ok(MANNER.locked('The object tools are not available yet.'))
  const push = newPush('Make me a chair', 'en'), back = push.next("I'll make a chair.", [])!
  assert.match(back.text, /called no tool/)
  assert.doesNotMatch(back.text, HANGUL)
  assert.equal(newPush('의자 만들어 줘').next('만들어 볼게요.', [])!.text.slice(0, 11), '(연결 프로그램이 알')
  assert.equal(discreet("I'll help you with that. Calling model_make with the spec. The roof looks low, so I'm raising it.", 'en'), "I'll help you with that. The roof looks low, so I'm raising it.")
  const all = tools.map(t => ({ name: t.name, about: '', schema: {}, call: async () => ({ content: [] }) })), door = shelf(all, [], groupsOf('en'), 'en').shown().at(-1)!
  assert.equal(door.name, 'tools_open')
  assert.doesNotMatch(door.about, HANGUL)
})

test('입력 검사의 오류는 칸의 이름을 문장 밖에 둔다', () => {
  assert.equal(aiSay('en', 'point: skull, face 가운데 하나여야 합니다'), 'point: must be one of skull, face'); assert.equal(aiSay('en', 'images: 4개까지입니다'), 'images: up to 4 items'); assert.equal(aiSay('en', '1번 자세의 t: 0~45의 수입니다'), 'pose 1, t: a number 0~45')
})

test('서버가 영어로 옮긴 글은 한국어 이름이 들어 있어도 뒤집지 않는다', () => {
  for (const s of ["contents[0]: There is no '나의 노트' in the contents. Check the names with object_read", 'There is no such material set. You can use: 두리의 색', "contents[0]: There is no 'P2의 메모' in the contents. Check the names with object_read", 'There is no such material set. You can use: P1의 색', "There is no 'P2의 memo' in the contents"]) assert.equal(aiSay('en', s), s)
  assert.equal(aiSay('en', '0번 모양의 at'), 'at of shape 0'); assert.equal(aiSay('en', 'morph의 to'), 'to of morph')
  for (const [a, b] of [['0번 모양의 round: 0~100의 수입니다', 'round of shape 0: a number 0~100'], ['0번 층의 alpha: 0~1의 수입니다', 'alpha of layer 0: a number 0~1'], ['0번 모양의 repeat의 step: -64~64의 수 3개입니다', 'step of repeat of shape 0: 3 numbers, each -64~64'], ['0번 모양: outline의 선이 서로 엇갈립니다', 'shape 0: the lines of outline cross each other']] as const) assert.equal(aiSay('en', a), b)
})

test('만들고 나서 붙이는 말(notes)은 값이 채워져 있어도 영어로 준다', () => {
  const box = { shape: 'box', size: [1, 1, 1] }
  const { notes } = makeModel({ materials: { a: { color: '#ffffff' }, p: { color: '#ffffff', tile: 2 } }, shapes: [{ ...box, mat: 'p' }] })
  assert.ok(notes!.length >= 2, JSON.stringify(notes))
  for (const n of notes!) { assert.match(n, HANGUL); assert.doesNotMatch(ai('en', n), HANGUL); assert.equal(ai('ko', n), n) }
})
