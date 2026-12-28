// 연결 화면에만 준다. 대시보드의 창에는 없다
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('app', {
  info: () => ipcRenderer.invoke('setup:info'),
  speak: lang => ipcRenderer.invoke('setup:speak', lang),
  pick: how => ipcRenderer.invoke('setup:pick', how),
  save: a => ipcRenderer.invoke('setup:save', a),
})
