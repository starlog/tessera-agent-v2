// 반려동물에게 한 말을 알아듣는 짧은 세션. 비서와 다른 AI를 쓸 수 있다(app.ts의 petBrain)
import { ai } from '../aiwords.ts'
import type { PetJob } from '../protocol/client.ts'
import { openSideDesk, type SideOptions } from './sidedesk.ts'

const KINDS: Record<string, string> = { cat: '고양이', dog: '강아지', bunny: '토끼', bird: '새', dragon: '아기 용' }

export const openPetDesk = (o: Omit<SideOptions<PetJob>, 'op' | 'label' | 'tell' | 'faults'>) => openSideDesk<PetJob>({
  ...o, op: 'pet', label: '반려동물의 말',
  faults: { engine: '반려동물에게 쓸 수 없는 AI입니다. 다른 AI를 고르세요', idle: '모델이 반려동물의 도구를 쓰지 않았습니다. 도구를 쓸 줄 아는 모델을 고르세요' },
  tell: (j, to) => ai(to, '반려동물: {0*}. 타고난 재주: {1}. 더 배울 수 있는 재주: {2}개.\n주인이 한 말: {3}', KINDS[j.pet?.kind ?? ''] ?? '-', j.pet?.trick ?? '-', j.pet?.room ?? 0, JSON.stringify(j.text)),
})
