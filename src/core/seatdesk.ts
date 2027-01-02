// 자세 맞추기 창에서 말로 한 요청을 자세 설정의 값으로 바꾸는 짧은 세션. 비서가 쓰는 AI를 쓴다
// 맞추는 계산과 검사는 게임이 하고, 저장은 주인이 창에서 한다. 여기서는 값만 고른다
import { ai } from '../aiwords.ts'
import type { SeatJob } from '../protocol/client.ts'
import { openSideDesk, type SideOptions } from './sidedesk.ts'

export const openSeatDesk = (o: Omit<SideOptions<SeatJob>, 'op' | 'label' | 'tell' | 'faults' | 'on' | 'onDone'>) => openSideDesk<SeatJob>({
  ...o, op: 'seat', label: '자세의 요청', on: () => true,
  onDone(error) { if (error) o.log('자세의 요청:', error) },
  faults: { engine: '도구만 쓰게 할 수 없는 AI라 맡기지 않았습니다', idle: '모델이 도구를 쓰지 않았습니다' },
  tell: (j, to) => ai(to, '가구와 지금 자세(JSON): {0}\n주인의 요청: {1}', JSON.stringify(j.seat ?? {}), JSON.stringify(j.text)),
})
