// 연결 화면의 글. 대시보드의 글은 src/words.ts에 있다
const LANGS = ['ko', 'ja', 'en', 'zh', 'es']
const TABLE = {
  title: ['Tessera 연결', 'Tesseraに接続', 'Connect to Tessera', '连接 Tessera', 'Conectar con Tessera'],
  about: ['게임의 설정 → 사람 → 내 AI 에이전트에서 만든 주소와 키를 적으세요. 두 줄을 통째로 붙여 넣어도 됩니다.', 'ゲームの設定 → 人 → 自分のAIエージェントで作ったアドレスとキーを入力してください。2行をまとめて貼り付けてもかまいません。', 'Enter the address and key you created in the game under Settings → People → My AI agent. You can paste both lines at once.', '请输入在游戏的“设置 → 人物 → 我的 AI 代理”中创建的地址和密钥。可以把两行一起粘贴。', 'Escribe la dirección y la clave que creaste en el juego en Ajustes → Personas → Mi agente de IA. Puedes pegar las dos líneas a la vez.'],
  url: ['주소 (TESSERA_URL)', 'アドレス (TESSERA_URL)', 'Address (TESSERA_URL)', '地址 (TESSERA_URL)', 'Dirección (TESSERA_URL)'],
  key: ['키 (TESSERA_KEY)', 'キー (TESSERA_KEY)', 'Key (TESSERA_KEY)', '密钥 (TESSERA_KEY)', 'Clave (TESSERA_KEY)'],
  same: ['비우면 지금 키를 그대로 씁니다', '空欄なら今のキーをそのまま使います', 'Leave blank to keep the current key', '留空则继续使用当前密钥', 'Déjala vacía para conservar la actual'],
  sealed: ['키는 이 컴퓨터에 암호화해 저장합니다.', 'キーはこのコンピューターに暗号化して保存します。', 'The key is stored encrypted on this computer.', '密钥会加密保存在这台电脑上。', 'La clave se guarda cifrada en este ordenador.'],
  plain: ['이 컴퓨터에서는 키를 암호화할 수 없어, 내 계정만 읽을 수 있는 파일에 그대로 저장합니다.', 'このコンピューターではキーを暗号化できないため、自分のアカウントだけが読めるファイルにそのまま保存します。', 'This computer can’t encrypt the key, so it’s stored as is in a file only your account can read.', '这台电脑无法加密密钥，因此会原样保存在只有你的账户能读取的文件中。', 'Este ordenador no puede cifrar la clave, así que se guarda tal cual en un archivo que solo tu cuenta puede leer.'],
  env: ['지금은 환경 변수에 적힌 연결을 씁니다. 여기에 저장해도 환경 변수가 앞섭니다.', '現在は環境変数の接続を使っています。ここで保存しても環境変数が優先されます。', 'The connection currently comes from environment variables, which take priority over what you save here.', '当前使用环境变量中的连接。即使在此保存，环境变量仍然优先。', 'Ahora se usa la conexión de las variables de entorno, que tienen prioridad sobre lo que guardes aquí.'],
  restart: ['저장하면 비서가 다시 켜지고, 하던 일은 멈춥니다.', '保存するとアシスタントが再起動し、作業中のことは止まります。', 'Saving restarts the assistant and stops anything it’s doing.', '保存后助手会重新启动，正在进行的工作会停止。', 'Al guardar, el asistente se reinicia y se detiene lo que esté haciendo.'],
  claude: ['Claude Code', 'Claude Code', 'Claude Code', 'Claude Code', 'Claude Code'],
  none: ['찾지 못했습니다', '見つかりません', 'Not found', '未找到', 'No encontrado'],
  pick: ['직접 고르기…', '選択…', 'Choose…', '手动选择…', 'Elegir…'],
  auto: ['저절로 찾기', '自動で探す', 'Find automatically', '自动查找', 'Buscar automáticamente'],
  notClaude: ['고른 파일은 Claude Code가 아니거나 켤 수 없습니다.', '選んだファイルはClaude Codeではないか、起動できません。', 'That file isn’t Claude Code or can’t be run.', '所选文件不是 Claude Code，或无法运行。', 'Ese archivo no es Claude Code o no se puede ejecutar.'],
  save: ['연결', '接続', 'Connect', '连接', 'Conectar'],
  busy: ['연결하는 중…', '接続中…', 'Connecting…', '正在连接…', 'Conectando…'],
  language: ['언어', '言語', 'Language', '语言', 'Idioma'],
  badUrl: ['주소가 올바르지 않습니다. 예: https://tessera.example.com/', 'アドレスが正しくありません。例: https://tessera.example.com/', 'That address isn’t valid. Example: https://tessera.example.com/', '地址不正确。例如：https://tessera.example.com/', 'La dirección no es válida. Ejemplo: https://tessera.example.com/'],
  needHttps: ['다른 컴퓨터의 Tessera에는 https 주소로 연결해야 합니다. http로는 키가 그대로 드러납니다.', '別のコンピューターのTesseraにはhttpsのアドレスで接続してください。httpではキーがそのまま見えてしまいます。', 'Use an https address for Tessera on another computer. Over http, your key would be exposed.', '连接其他电脑上的 Tessera 必须使用 https 地址。使用 http 会暴露密钥。', 'Usa una dirección https para un Tessera en otro ordenador. Con http, tu clave quedaría expuesta.'],
  needKey: ['키를 적으세요. 서버를 바꾸면 키도 새로 적어야 합니다.', 'キーを入力してください。サーバーを変えるときはキーも入力し直します。', 'Enter the key. Changing servers requires entering the key again.', '请输入密钥。更换服务器时需要重新输入密钥。', 'Escribe la clave. Si cambias de servidor, hay que volver a escribirla.'],
  badKey: ['키가 올바르지 않습니다. 빠지거나 더 붙은 글자가 없는지 확인하세요.', 'キーが正しくありません。抜けた文字や余分な文字がないか確認してください。', 'That key isn’t valid. Check for missing or extra characters.', '密钥不正确。请检查是否有缺失或多余的字符。', 'La clave no es válida. Comprueba que no falten ni sobren caracteres.'],
  failed: ['저장하지 못했습니다. 다시 해 보세요.', '保存できませんでした。もう一度お試しください。', 'Couldn’t save. Try again.', '无法保存。请重试。', 'No se pudo guardar. Inténtalo de nuevo.'],
}
export const wordsOf = lang => { const i = Math.max(0, LANGS.indexOf(lang)); return Object.fromEntries(Object.entries(TABLE).map(([k, row]) => [k, row[i]])) }
