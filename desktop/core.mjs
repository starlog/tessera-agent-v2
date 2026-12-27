// 비서의 본체를 창과 다른 프로세스에서 돌린다. main.mjs가 utilityProcess로 켠다
import { openApp } from '../src/app.ts'
import { BadConfig, readConfig } from '../src/config.ts'

const tell = m => process.parentPort.postMessage(m)

let conf
try { conf = readConfig() } catch (e) {
  if (!(e instanceof BadConfig)) throw e
  tell({ bad: e.message })
}
delete process.env.TESSERA_KEY // 여기서 켜는 어떤 프로그램에도 넘어가지 않게 한다
delete process.env.MODEL_KEY

if (conf) {
  // 창이 대시보드를 보이므로 DASHBOARD_PORT와 상관없이 늘 연다. 빈 포트를 써서 다른 프로그램과 겹치지 않는다
  const app = await openApp({ ...conf, port: 0 }, line => console.log(line))
  process.parentPort.on('message', ({ data }) => { if (data === 'close') void app.close() })
  tell({ port: app.port })
  const code = await app.done
  process.exit(code)
}
