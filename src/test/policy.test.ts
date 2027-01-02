import assert from 'node:assert/strict'
import { test } from 'node:test'
import { flatRules, readRules } from '../policy/read-rules.ts'
import { redact } from '../policy/redact.ts'

test('카드 번호, 주민등록번호, 토큰을 가리고 주문 번호는 둔다', () => {
  assert.equal(redact('카드 4111 1111 1111 1111, 번호 900101-1234567, 주문 1234567890123'), '카드 [카드 번호 가림 · 끝자리 1111], 번호 900101-1******, 주문 1234567890123')
  for (const s of ['tagent_' + 'a'.repeat(48), 'sk-ant-' + 'a'.repeat(30), 'ghp_' + 'a'.repeat(36), 'AKIA' + 'A'.repeat(16), '-----BEGIN PRIVATE KEY-----\nabc']) assert.equal(redact(s), '[비밀 값 가림]')
  assert.equal(redact(undefined), '')
})

test('읽기 규칙: 경로마다 막고, 뜻을 모르면 통째로 막는다', () => {
  const r = readRules({ deny: ['Read(./개인/**)', 'Read(*.key)', 'Read(**/.env)', 'Bash'], ask: ['Read'] })
  assert.equal(r.rule, 'ask')
  for (const f of ['개인/일기.txt'.normalize('NFD'), '안/열쇠.key', '안/열쇠.KEY', '.env', '안/.ENV']) assert.ok(r.blocks(f), f)
  for (const f of ['안/글.md', '안/개인/글.md', 'env']) assert.ok(!r.blocks(f), f)
  assert.equal(readRules(undefined).rule, 'allow')
  for (const v of ['Read', 'Read()', 'Read(~/x)', 'Read(//etc/**)', 'Read(a[0].txt)', 'Read(../x)']) {
    const all = readRules({ deny: [v] })
    assert.equal(all.rule, 'deny', v)
    assert.ok(all.blocks('아무것'), v)
  }
})

test('하위 폴더를 막는 규칙: 전체 경로로 적고, 이름이 나뉜 한글도 막고, 적을 수 없는 이름은 알린다', () => {
  assert.deepEqual(flatRules('/a/b c', false), ['Read(//a/b c/*/*)'])
  assert.deepEqual(flatRules('/가', false), ['Read(//가/*/*)', `Read(//${'가'.normalize('NFD')}/*/*)`])
  assert.deepEqual(flatRules('C:\\src\\x', true), ['Read(//c/src/x/*/*)'])
  for (const f of ['/a/(b)', '/a/b*', '/a/[b]', '/a\\b']) assert.equal(flatRules(f, false), undefined, f)
  assert.equal(flatRules('\\\\nas\\x', true), undefined)
})
