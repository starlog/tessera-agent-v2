import { obj, opt, pick, str } from '../schema.ts'
import { BadTool, tool } from './tool.ts'

export const ACTS = [
  'stop', 'follow', 'sit', 'stand', 'dance', 'wave', 'clap', 'bow', 'cheer', 'laugh', 'shrug', 'point',
  'victory', 'confused', 'salute', 'vsign', 'thumbup', 'okay', 'fheart', 'one', 'two', 'three', 'four', 'five',
  'dance1', 'dance2', 'wave2', 'nod', 'headshake', 'agree', 'reject', 'beckon', 'stopit', 'hush', 'whisper', 'listen',
  'present', 'curtsy', 'namaste', 'bigbow', 'blowkiss', 'bigheart', 'chestheart', 'help', 'angry', 'cry', 'shy', 'surprised',
  'think', 'sigh', 'facepalm', 'yawn', 'proud', 'scared', 'touched', 'stomp', 'bellylaugh', 'giggle', 'pout', 'dizzy',
  'shiver', 'tired', 'fistpump', 'fistup', 'eat', 'drinkup', 'brush', 'comb', 'stretch', 'selfie', 'photo', 'texting',
  'clock', 'reading', 'note', 'umbrella', 'lantern', 'fanning', 'sweep', 'hammer', 'dig', 'watering', 'pickup', 'reach',
  'carry', 'frypan', 'fishing', 'telescope', 'lookout', 'petting', 'jumpjack', 'pushup', 'situp', 'squat', 'jumprope', 'hulahoop',
  'liftweight', 'yogatree', 'warrior', 'boxing', 'kick', 'fightready', 'tennis', 'batting', 'golf', 'dribble', 'guitar', 'drums',
  'violin', 'flute', 'conduct', 'headbang', 'snap', 'twist', 'robot', 'moonwalk', 'heropose', 'swordready', 'magic', 'roar',
  'flap', 'zombie', 'crouch', 'kneel', 'pray', 'hurt', 'highfive', 'shake', 'greet', 'hug', 'hands', 'waltz',
  'step', 'whirl', 'fistbump', 'doublefive', 'lowfive', 'pinky', 'rps', 'headpat', 'secret', 'handkiss', 'propose', 'armlink',
  'shoulders', 'leanon', 'duoheart', 'backtoback', 'patty', 'hop', 'tango', 'slow', 'twirl', 'salsa',
]
export const DANCES = ['line', 'disco', 'ring', 'groove', 'wave', 'charleston', 'club', 'pump'] as const
export const FORMS = ['line', 'ring'] as const

export default tool({
  name: 'act',
  about: '몸짓, 표정, 춤. do: sit stand follow stop wave nod clap bow, dance 단체 춤, hug는 상대가 받아야 한다. 나머지는 help의 act',
  input: obj({ do: opt(str()), who: opt(str('owner나 P1')), object: opt(str('sit할 가구')), dance: opt(pick(DANCES)), form: opt(pick(FORMS)), face: opt(pick(['none', 'smile', 'joy', 'sad', 'angry', 'surprise'])) }),
  rule: 'allow',
  title: '몸 움직이기',
  doing: '몸을 움직이고 있어요',
  chat: 'too',
  // 몸짓의 이름은 많아서 목록에 적지 않는다. 틀리면 찾는 곳을 알려 준다
  prepare(a) {
    if (a.do === undefined && [a.who, a.object, a.dance, a.form].some(v => v !== undefined)) throw new BadTool('do도 적으세요. 춤이면 dance, 앉기면 sit입니다')
    if (a.do === undefined && a.face === undefined) throw new BadTool('do나 face를 적으세요')
    if (a.do !== 'dance' && (a.dance !== undefined || a.form !== undefined)) throw new BadTool('dance와 form은 do가 dance일 때만 적습니다')
    if (a.do === 'dance' && a.who !== undefined) throw new BadTool('단체 춤에는 who를 적지 않습니다. 보고 있는 사람이 참여를 눌러야 함께 춥니다. 한 사람과 추려면 do에 waltz 같은 커플 댄스를 적으세요')
    if (a.do !== 'sit' && a.object !== undefined) throw new BadTool('object는 do가 sit일 때만 적습니다')
    if (a.do !== undefined && !ACTS.includes(a.do)) throw new BadTool(`없는 동작입니다: ${a.do.slice(0, 40)}. 쓸 수 있는 것: ${ACTS.join(', ')}`)
  },
})
