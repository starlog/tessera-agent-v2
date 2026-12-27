#!/usr/bin/env node
import { openApp } from './app.ts'
import { BadConfig, readConfig, type Config } from './config.ts'
import { redact } from './policy/redact.ts'

const log = (...a: unknown[]) => console.log(new Date().toLocaleString('sv'), redact(a.map(x => (x instanceof Error ? x.message : String(x))).join(' ')))

let conf: Config
try { conf = readConfig() } catch (e) {
  if (!(e instanceof BadConfig)) throw e
  console.error(e.message)
  process.exit(1)
}
delete process.env.TESSERA_KEY // 여기서 켜는 어떤 프로그램에도 넘어가지 않게 한다
delete process.env.MODEL_KEY

const app = await openApp(conf, log)
log(`일하는 폴더: ${conf.cwd}`)
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { log('끕니다'); void app.close() })
process.exit(await app.done)
