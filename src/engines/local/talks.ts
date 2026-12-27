// 로컬 모델과 나눈 대화를 파일로 남겨, 프로그램을 껐다 켜도 잇는다
import fs from 'node:fs'
import path from 'node:path'
import { ai, type Tongue } from '../../aiwords.ts'
import { BadLocal } from './models.ts'
import { words, type Block, type Message } from './speak.ts'

const light = (b: Block, lang?: Tongue): Block => (b.type === 'tool_result' && Array.isArray(b.content) ? { ...b, content: b.content.map(c => (c.type === 'image' ? words(ai(lang, '(전에 본 그림)')) : c)) } : b) // 그림은 커서 남기지 않는다

export function openTalks(dir: string) {
  function file(id: string): string {
    if (!/^[\w-]{1,64}$/.test(id)) throw new BadLocal('올바르지 않은 대화입니다')
    return path.join(dir, id + '.json')
  }
  return {
    /** 없거나 읽을 수 없으면 null */
    read(id: string): Message[] | null {
      const f = file(id)
      try {
        const L = JSON.parse(fs.readFileSync(f, 'utf8'))
        return Array.isArray(L) ? L : null
      } catch { return null }
    },
    save(id: string, messages: Message[], lang?: Tongue): void {
      const f = file(id)
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
      fs.writeFileSync(f + '.tmp', JSON.stringify(messages.map(m => ({ ...m, content: m.content.map(b => light(b, lang)) }))), { mode: 0o600 })
      fs.renameSync(f + '.tmp', f)
    },
    drop(id: string): void { fs.rmSync(file(id), { force: true }) },
  }
}
