const $ = id => document.getElementById(id)
let info, said = ''

function draw() {
  const { words: W } = info
  document.documentElement.lang = info.lang
  document.title = W.title
  for (const e of document.querySelectorAll('[data-word]')) e.textContent = W[e.dataset.word]
  $('store').textContent = info.sealed ? W.sealed : W.plain
  $('where').textContent = info.claude || W.none
  $('where').className = info.claude ? '' : 'err'
  $('auto').hidden = !info.picked
  $('env').hidden = info.from !== 'env'
  $('restart').hidden = !info.running
  $('key').placeholder = info.hasKey ? W.same : ''
  $('said').textContent = W[said] ?? ''
  $('said').hidden = !said
}
/** 게임에서 받은 두 줄을 통째로 붙여 넣으면 나누어 채운다 */
function split(e) {
  const text = e.clipboardData?.getData('text') ?? '', of = name => new RegExp(`^\\s*${name}\\s*=\\s*["']?([^"'\\s]+)`, 'm').exec(text)?.[1]
  const url = of('TESSERA_URL'), key = of('TESSERA_KEY')
  if (!url && !key) return
  e.preventDefault()
  if (url) $('url').value = url
  if (key) $('key').value = key
}

$('url').onpaste = $('key').onpaste = split
$('lang').onchange = async () => { info = await app.speak($('lang').value); draw() }
for (const how of ['pick', 'auto']) $(how).onclick = async () => {
  const r = await app.pick(how).catch(() => ({ bad: 'failed' }))
  said = r.bad ?? ''
  if (!r.bad) info = r
  draw()
}
$('form').onsubmit = async e => {
  e.preventDefault()
  $('save').disabled = true
  $('save').textContent = info.words.busy
  said = (await app.save({ url: $('url').value, key: $('key').value }).catch(() => ({ bad: 'failed' }))).bad ?? ''
  if (!said) return // 본체가 켜지면 앱이 이 창을 닫는다
  $('save').disabled = false
  draw()
}
void app.info().then(i => {
  info = i
  for (const [id, name] of Object.entries(i.names)) $('lang').add(new Option(name, id))
  $('lang').value = i.lang
  $('url').value = i.url
  draw()
})
