// 서버로 올리는 글에서 토큰, 주민등록번호, 카드 번호를 가린다. 모든 비밀을 알아보지는 못한다
const SECRETS = [
  /\bxox[abeoprs]-[A-Za-z0-9-]{10,}/g,
  /\bxapp-[A-Za-z0-9-]{10,}/g,
  /\bsk-ant-[A-Za-z0-9_-]{20,}/g,
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{40,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}/g,
  /\b(?:tagent|tsk)_[0-9a-f]{32,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
]
const RESIDENT = /(?<![\w.:/])(\d{2})(\d{2})(\d{2})([- ])([1-8])\d{6}(?!\w)/g
const CARD = /(?<![\w.:/])\d(?:[ -]?\d){12,18}(?!\w)/g

const luhn = (digits: string) => [...digits].reverse().reduce((sum, c, i) => {
  let n = +c
  if (i % 2 && (n *= 2) > 9) n -= 9
  return sum + n
}, 0) % 10 === 0

/** 카드 회사가 쓰는 번호인가. 주문 번호 같은 긴 숫자를 가리지 않으려고 본다 */
function issued(d: string): boolean {
  const head = +d.slice(0, 4)
  return /^(4|5[1-5]|35|30[0-5]|3[689]|6011|65|64[4-9]|62)/.test(d)
    || (head >= 2221 && head <= 2720)
    || (/^3[47]/.test(d) && d.length === 15)
    || (/^9/.test(d) && d.length === 16)
}

export function redact(text: unknown): string {
  let s = String(text ?? '')
  for (const r of SECRETS) s = s.replace(r, '[비밀 값 가림]')
  s = s.replace(RESIDENT, (all: string, y: string, m: string, d: string, sep: string, g: string) =>
    (+m < 1 || +m > 12 || +d < 1 || +d > 31 ? all : `${y}${m}${d}${sep}${g}******`))
  return s.replace(CARD, all => {
    const d = all.replace(/[ -]/g, '')
    return issued(d) && luhn(d) ? `[카드 번호 가림 · 끝자리 ${d.slice(-4)}]` : all
  })
}
