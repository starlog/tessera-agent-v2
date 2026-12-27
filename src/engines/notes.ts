import fs from 'node:fs'
import path from 'node:path'
import type { Job } from './types.ts'

/** 주인이 일하는 폴더의 CLAUDE.md에 적어 둔 지시. 파일을 허락했을 때만 읽는다 */
export function notesOf(job: Job): string {
  if (job.mode === 'chat' || !job.reach?.files || job.reach.ask === 'all') return ''
  try { return fs.readFileSync(path.join(job.cwd, 'CLAUDE.md'), 'utf8').slice(0, 20_000) } catch { return '' }
}
