// 로컬 모델의 말버릇을 다룬다. 한국어 식은 v1에서 실제 모델을 써 보며 맞춘 것이라 뜻 없이 고치지 않는다.
// 영어 식(EN)은 AI에게 영어로 말할 때만 쓴다. 답이 일본어, 중국어, 스페인어이면 어느 식에도 걸리지 않고 그대로 지나간다
import { ai, type Tongue } from '../../aiwords.ts'
import { OPEN } from './shelf.ts'

/** 서버가 가려내지 못해 답에 섞인 모델의 생각을 걷어 낸다. 닫히지 않은 것은 끝까지 생각으로 본다 */
export const spoken = (s: string): string => s
  .replace(/<\|channel>(?:thought|analysis)\b[\s\S]*?(?:<channel\|>|$)/g, '')
  .replace(/^\s*<think>[\s\S]*?(?:<\/think>|$)/, '')
  .trim()

const INNER = /(?<![\p{L}\p{N}])[a-z]+_[a-z_]+|(?<![a-z])(help|json|spec|plan|script_test)(?![a-z])|문법|설명서|도움말|스크립트 (문서|테스트|시험)|(테스트|만들기|음악|스크립트) 도구|도구(를|가|는|의)?[^.!?]{0,6}(묶음|목록|열|없)|묶음을|`|[a-z]+ 도구|형식을|필드|배열|예약어|변수|도큐멘|(?<![a-z])(parts|shapes)(?![a-z])/iu
const INNER_EN = /(?<![\p{L}\p{N}])[a-z]+_[a-z_]+|`|\b(json|spec|syntax|arrays?|variables?|reserved word|parameters?|documentation|docs)\b|\b(read|check|look at|consult|open)(ing)? (the |its )?(help|manual)\b|\b(help|manual) (topic|page|entry)\b|\btool (group|list|call)s?\b|\b[a-z]+ tool\b/iu
const CODE = /[{};]\s*$|^\s*(let|fn|on|if|else|state|return|\/\/)\b.*[({=]|^\s*[a-zA-Z]\w*\(.*\)/ // 감싸지 않고 적은 코드의 줄

/** 일하는 중에 한 말에서 속사정(도구 이름, 문법, 설명서)이 든 문장을 뺀다. 로컬 모델은 말하지 말라고 적어도 말한다. 마지막 답에는 쓰지 않는다 */
export function discreet(s: string, lang?: Tongue): string {
  const plain = s.replace(/```[\s\S]*?(```|$)/g, '\n').split('\n').filter(l => !CODE.test(l)).join('\n')
  return plain.split(/(?<=[.!?~…])\s+|\n+/).filter(x => x.trim() && !(lang === 'en' ? INNER_EN : INNER).test(x)).join(' ').trim()
}

const sentences = (s: string) => s.trim().split(/(?<=[.!?~…])\s+|\n+/).filter(x => /\p{L}/u.test(x))
const lastLine = (s: string) => s.trim().split('\n').at(-1)!.trim()

/** 하겠다는 말로 끝난 답인가. 묻는 말은 아니다. 로컬 모델은 "만들어 볼게요"라고만 하고 도구를 부르지 않은 채 끝낼 때가 있다 */
export function promised(s: string): boolean {
  const L = sentences(s)
  if (/잠시만|기다려/.test(L.at(-1) ?? '')) L.pop()
  return /(게요|겠습니다|겠어요|고 있어요|고 있습니다|중이에요|중입니다|(읽어|봐|보아|확인해|알아|만들어|찾아|열어)야 (해요|합니다|돼요|됩니다|겠어요|겠네요))[^\p{L}?]*$/u.test(L.at(-1) ?? '')
}
/** 도구가 감춰져 있다며 멈춘 답인가. 묶음을 여는 것은 주인에게 물을 일이 아니다 */
export const locked = (s: string): boolean => /tools_open|도구[^.!?\n]{0,20}(열|없|필요)|["'“‘`](object|motion|clothes|home)["'”’`]/i.test(s)
/** 만들라고 한 것을 만들지 되묻는 답인가. 틸이 드는 일이나 무엇을 고르는 물음은 주인에게 그대로 간다 */
export const offered = (s: string): boolean => /(만들|지어|그려|시작)[^.!?]{0,8}까요\?/.test(sentences(s).at(-1) ?? '') && !/무슨|무엇|뭐|어떤|어느|어떻게|어디|몇|아니면|틸/.test(s)
/** 주인이 분명히 시킨 말인가. "만들 수 있어?"처럼 묻기만 한 말에 일을 시작하지 않게, 모델에게 맡기지 않고 여기서 가린다 */
export const ordered = (s: string): boolean => !lastLine(s).includes('?') && /(줘|줘요|주세요|주라|다오|부탁해|부탁해요|부탁합니다|만들어라|만들자)[\s.!~^ㅎㅋ]*$/.test(lastLine(s))
/** 묻기만 한 말인가. "만들어 줄래?"는 시킨 말로 본다 */
export const asking = (s: string): boolean => lastLine(s).includes('?') && !/줄래|주실래|줄 수|주시겠|주겠/.test(lastLine(s))

const DOOR = '(연결 프로그램이 알림: 도구 묶음은 주인에게 묻지 않고 네가 tools_open으로 연다. 주인은 묶음을 모른다. 지금 열어서 맡은 일을 한다.)'
const OFFER = '(연결 프로그램이 알림: 주인이 이미 만들라고 한 것이면 되묻지 말고 지금 만든다. 만들라고 하지 않았거나 시킨 것과 다르면 그대로 다시 묻는다.)'
const AGAIN = '(연결 프로그램이 알림: 하겠다고 말했지만 부른 도구가 거절되어 일이 되지 않았다. 까닭을 보고 고쳐서 지금 도구를 부른다. 이미 된 일은 다시 하지 않는다. 할 수 없으면 까닭을 주인에게 말한다.)'
const NUDGE = '(연결 프로그램이 알림: 하겠다고 말했지만 도구를 부르지 않아 아직 아무 일도 하지 않았다. 지금 도구를 불러 그 일을 한다. 주인에게 물어야 하면 묻는다.)'
const BACK = 3 // 이만큼까지 되돌린다

// 영어로 말하는 모델에 쓰는 식. 뜻은 위의 같은 이름과 같다
const WORK = "(?:mak|build|creat|work|start|check|look|read|open|plac|add|fix|sett|gett|prepar|chang|putt|walk|head|com|draw|writ|search|try)ing"
export const EN = {
  promised(s: string): boolean {
    const L = sentences(s)
    if (/\b(one|just a|give me a) (moment|second|sec|minute)\b|\b(hold on|please wait)\b/i.test(L.at(-1) ?? '') && L.length > 1) L.pop()
    const x = L.at(-1) ?? ''
    return !/\?\W*$/.test(x) && !/\blet me know\b|\bI['’]ll be (here|around|waiting|right here)\b|\blooking forward\b|\b(if|once|when|whenever|after|until) (you|there)\b/i.test(x)
      && new RegExp(`\\b(I['’]ll|I will|I['’]m going to|I am going to|let me|let['’]s|I (?:need|have) to|I(?:['’]m| am) (?:now |just )?${WORK})\\b`, 'i').test(x)
  },
  locked: (s: string): boolean => /tools_open|\btools?\b[^.!?\n]{0,30}\b(open|opened|locked|hidden|unavailable|missing|needed|not available)\b|["'“‘`](object|motion|clothes|home)["'”’`]/i.test(s),
  offered: (s: string): boolean => /\b(shall|should|want me|like me|may|can) [^.!?]*\b(make|build|create|draw|start|begin)\b[^.!?]*\?/i.test(sentences(s).at(-1) ?? '') && !/\b(what|which|how|where|or|Til)\b/i.test(s),
  ordered: (s: string): boolean => !lastLine(s).includes('?') && (/^\W*((ok|okay|hey|now|so|then|and|please|just|yes|go ahead and)\b\W*)*(make|build|create|draw|design|sew|write|put|place|add|give|let['’]s (make|build|create|draw)|I (want|need)|I['’]d like)\b/i.test(lastLine(s)) || /\bplease\W*$/i.test(lastLine(s))),
  asking: (s: string): boolean => lastLine(s).includes('?') && !/(?<!\b(?:what|how|which|where|when|why|who)\b[^?]*)\b(can|could|would|will) you\b|\bplease\b/i.test(lastLine(s)),
}

/** 도구 없이 말만 하고 끝내려는 모델을 되돌린다. 주인의 말 하나마다 새로 만든다 */
export function newPush(told: string, lang?: Tongue) {
  const is = lang === 'en' ? EN : { promised, locked, offered, ordered, asking }
  let did = false, failed = false, asked = false, back = 0
  return {
    /** 일을 했다. 되었는지 모르거나 주인이 거절한 것도 친다. 또 시키면 안 되기 때문이다 */
    done() { did = true },
    failed() { failed = true },
    /** 일하는 중에 주인이 말을 더했다 */
    told(more: string) { told = more },
    /** 되돌릴 때 모델에게 할 말. 그대로 끝내도 되면 null. hold면 방금 한 말을 나중에 주인에게 보인다 */
    next(said: string, shown: string[]): { text: string; hold: boolean } | null {
      if (did || back >= BACK || is.asking(told)) return null
      const text = is.locked(said) && shown.includes(OPEN) ? DOOR
        : is.promised(said) ? (failed ? AGAIN : NUDGE)
          : is.offered(said) && !asked && is.ordered(told) ? OFFER : null
      if (!text) return null
      back++
      if (text === OFFER) asked = true
      return { text: ai(lang, text), hold: text !== OFFER }
    },
  }
}
