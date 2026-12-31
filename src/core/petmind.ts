// 반려동물이 쓰는 AI. 비서와 같은 것을 쓰거나 따로 고른다. 이 컴퓨터의 대시보드에서만 바꾸고 서버로 보내지 않는다
import type { Engine, Health } from '../engines/types.ts'
import { loadJson, saveJson } from '../store.ts'
import { BadChoice, type Brain } from './brain.ts'

export function openPetMind({ file, brain, own, log }: { file: string; /** 비서의 AI */ brain: Brain; /** 반려동물만의 AI */ own: Brain; log(...a: unknown[]): void }) {
  const saved = loadJson(file)
  let on = saved?.on !== false, same = saved?.same !== false, health: Health | null = null, fault = ''
  const keep = () => saveJson(file, { on, same }), now = (): Brain => (same || !own.engine ? brain : own)
  async function check(): Promise<void> {
    const { engine } = now()
    health = null
    if (now() === brain || !engine) return // 비서의 것은 report.ts가 살핀다
    const found = await engine.check().catch((e): Health => ({ ok: false, why: e instanceof Error ? e.message : String(e) }))
    if (now().engine === engine) health = found
  }
  return {
    on: () => on,
    mind(): { engine: Engine; model: string; wait: boolean } | null {
      const b = now(), { engine } = b
      return engine && { engine, model: b.model(), wait: !engine.limits && engine.name === brain.engine?.name } // limits가 없으면 이 컴퓨터의 모델이다
    },
    check,
    done(error: string): void { fault = error },
    turn(v: unknown): void {
      if (typeof v !== 'boolean') throw new BadChoice('올바르지 않습니다')
      on = v
      keep()
      log(`반려동물이 AI를 ${on ? '쓰게' : '쓰지 않게'} 했습니다`)
    },
    /** name이 비면 비서와 같은 AI를 쓴다 */
    async save(name: unknown, options: unknown): Promise<void> {
      if (name) {
        if (typeof name === 'string' && own.of(name)?.can.chat === false) throw new BadChoice('반려동물에게 쓸 수 없는 AI입니다. 다른 AI를 고르세요')
        await own.save(name, options)
      }
      same = !name
      fault = ''
      keep()
      log(`반려동물의 AI를 바꿨습니다: ${same ? '비서와 같은 AI' : `${own.title()} · ${own.model() || '기본 모델'}`}`)
      void check()
    },
    view: () => ({ on, same: now() === brain, health, fault }),
  }
}
export type PetMind = ReturnType<typeof openPetMind>
