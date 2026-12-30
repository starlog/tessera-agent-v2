// 옷과 아바타의 모양은 서버가 만들고 검사한다. 여기서는 그림을 보여 주고 VRM 파일을 남긴다
import fs from 'node:fs'
import path from 'node:path'
import { BadTool, show, type ToolContext } from './tool.ts'

/** 이미 있는 파일은 덮어쓰지 않는다 */
function keepVrm(cwd: string, name: string, bytes: Buffer): string {
  const base = name.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 40) || 'avatar'
  for (let i = 1; i < 1000; i++) {
    const file = `${base}${i > 1 ? `-${i}` : ''}.vrm`
    try { fs.writeFileSync(path.join(cwd, file), bytes, { flag: 'wx' }); return file } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e }
  }
  throw new BadTool('같은 이름의 파일이 너무 많습니다')
}

export async function atelier(does: 'garment' | 'avatar', input: { name: string; spec: object; replace?: string; preview: boolean }, { server, cwd, ai }: ToolContext, notes: string[] = []) {
  const { picture, vrm, ...r } = await server.make(does, input, 120_000)
  return show({ ...r, ...(notes.length && { notes: notes.map(n => ai(n)) }), ...(vrm && { file: keepVrm(cwd, input.name, Buffer.from(vrm, 'base64')) }) }, picture ? { bytes: picture } : undefined)
}
