// 모델에게 말하고 답을 흘려 받는다. Ollama와 LM Studio가 모두 알아듣는 Messages 형식을 쓴다
import http from 'node:http'
import https from 'node:https'
import readline from 'node:readline'
import { BadLocal, type Place } from './models.ts'

export type Text = { type: 'text'; text: string }
export type Image = { type: 'image'; source: { type: 'base64'; media_type: string; data: string } }
export type ToolUse = { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
export type ToolResultBlock = { type: 'tool_result'; tool_use_id: string; content: string | (Text | Image)[]; is_error?: true }
export type Block = Text | Image | ToolUse | ToolResultBlock
export interface Message { role: 'user' | 'assistant'; content: Block[] }

export const words = (text: string): Text => ({ type: 'text', text })
export const stopped = () => new BadLocal('멈췄습니다')

/** 흘러온 조각을 모은 것. 도구의 입력은 아직 글이다 */
export interface Heard { type: string; id?: string; name?: string; text: string; json: string; input?: unknown }
export interface Answer { blocks: Heard[]; stop: string | null; usage: { input: number; output: number } }
export interface Said {
  system: string
  messages: Message[]
  tools: { name: string; description: string; input_schema: unknown }[]
  max_tokens: number
}

function wrong(s: string): BadLocal {
  let m: unknown = s
  try { const o = JSON.parse(s); m = o.error?.message || o.error || s } catch { /* 글 그대로 */ }
  return new BadLocal(`모델 서버의 오류: ${(typeof m === 'string' ? m : JSON.stringify(m)).slice(0, 500)}`)
}

/** 처음 답이 나오기까지 오래 걸릴 수 있어 fetch(5분에 끊는다)를 쓰지 않는다 */
export function speakTo(to: Place, said: Said, { signal, onBlock }: { signal?: AbortSignal; onBlock?(b: { type: string; name?: string }): void }): Promise<Answer> {
  return new Promise((ok, fail) => {
    const url = new URL(to.url + '/v1/messages'), data = JSON.stringify({ ...said, model: to.model, stream: true })
    const blocks: Heard[] = [], usage = { input: 0, output: 0 }
    let stop: string | null = null, done = false

    const end = (e: Error | null) => {
      if (done) return
      done = true
      signal?.removeEventListener('abort', halt)
      if (e) { q.destroy(); fail(e) } else ok({ blocks: blocks.filter(Boolean), stop, usage })
    }
    const halt = () => end(stopped())
    const count = (x: any) => {
      if (!x) return
      usage.input = Math.max(usage.input, (x.input_tokens || 0) + (x.cache_read_input_tokens || 0) + (x.cache_creation_input_tokens || 0))
      usage.output = Math.max(usage.output, x.output_tokens || 0)
    }
    function hear(e: any): void {
      if (e.type === 'message_start') count(e.message?.usage)
      else if (e.type === 'content_block_start') {
        const b = e.content_block ?? {}
        blocks[e.index] = { type: b.type, id: b.id, name: b.name, text: b.text || '', json: '', input: b.input }
        onBlock?.(b)
      } else if (e.type === 'content_block_delta') {
        const b = blocks[e.index], d = e.delta ?? {}
        if (b && d.type === 'text_delta') b.text += d.text
        else if (b && d.type === 'input_json_delta') b.json += d.partial_json
      } else if (e.type === 'message_delta') {
        stop = e.delta?.stop_reason || stop
        count(e.usage)
      } else if (e.type === 'error') end(wrong(JSON.stringify(e)))
      else if (e.type === 'message_stop') end(null)
    }

    const q = (url.protocol === 'https:' ? https : http).request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data), 'anthropic-version': '2023-06-01', ...(to.key && { Authorization: `Bearer ${to.key}` }) },
    }, r => {
      r.setEncoding('utf8')
      r.on('error', e => end(new BadLocal(`모델 서버와 끊겼습니다: ${e.message}`)))
      if (r.statusCode !== 200) {
        let s = ''
        r.on('data', d => { s += d })
        r.on('end', () => end(wrong(s || `HTTP ${r.statusCode}`)))
        return
      }
      readline.createInterface({ input: r }).on('line', l => {
        if (done || !l.startsWith('data:')) return
        let e
        try { e = JSON.parse(l.slice(5)) } catch { return }
        if (e) hear(e)
      }).on('error', () => {}).on('close', () => end(new BadLocal('모델 서버가 답을 끝내지 않고 끊었습니다')))
    })
    q.on('error', e => end(new BadLocal(`모델 서버에 닿지 않습니다: ${e.message}`)))
    if (signal?.aborted) return halt()
    signal?.addEventListener('abort', halt, { once: true })
    q.end(data)
  })
}
