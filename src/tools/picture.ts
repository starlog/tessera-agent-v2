// 이 프로그램이 만든 미리보기의 번호(image_id). 서버가 그린 그림의 번호는 서버가 붙인다.
// 만들 때마다 올리지 않고, 주인에게 보여 주거나 저장할 때 처음 올린다
import crypto from 'node:crypto'
import { BadTool, type Shot, type ToolContext } from './tool.ts'

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, KEEP = 30

export function keepPicture({ bytes }: Shot, { memory }: ToolContext): string {
  const id = crypto.randomUUID()
  memory.previews.set(id, typeof bytes === 'string' ? Buffer.from(bytes, 'base64') : bytes)
  if (memory.previews.size > KEEP) memory.previews.delete(memory.previews.keys().next().value!)
  return id
}

export async function sendPicture(id: string, { memory, server }: ToolContext): Promise<void> {
  if (!ID.test(id)) throw new BadTool('image_id에는 도구의 답에 있는 image_id만 적습니다. 주소, 파일 경로, img1 같은 번호는 쓸 수 없습니다')
  const bytes = memory.previews.get(id)
  if (!bytes) return // 서버가 아는 번호이거나 없는 번호다. 서버가 가린다
  await server.upload('picture', bytes, '', { id })
  memory.previews.delete(id)
}
