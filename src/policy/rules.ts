// settings.json의 allow, ask, deny를 도구 하나에 맞춰 본다
import type { Rule } from '../tools/tool.ts'

export interface Permissions { allow?: unknown; ask?: unknown; deny?: unknown; additionalDirectories?: unknown }

const plain = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')

function matches(rule: string, tool: string): boolean {
  if (rule === tool) return true
  if (/^mcp__(?!.*__)/.test(rule) && tool.startsWith(rule + '__')) return true // mcp__이름은 그 서버의 도구 모두
  return rule.includes('*') && new RegExp('^' + rule.split('*').map(plain).join('.*') + '$').test(tool)
}

/** 적힌 규칙이 없으면 undefined. 괄호로 값을 따지는 규칙은 여기서 볼 수 없으므로, allow에 있으면 믿지 않고 ask와 deny에 있으면 도구 전체에 건다 */
export function ruleOf(permissions: Permissions | undefined, tool: string): Rule | undefined {
  const hit = (list: unknown, strict = false) => Array.isArray(list) && list.some(r => {
    const m = /^([^(]+)(\(.*\))?$/s.exec(String(r))
    return !!m?.[1] && !(strict && m[2]) && matches(m[1], tool)
  })
  if (hit(permissions?.deny)) return 'deny'
  if (hit(permissions?.ask)) return 'ask'
  return hit(permissions?.allow, true) ? 'allow' : undefined
}
