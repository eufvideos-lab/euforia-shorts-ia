// Só as páginas do próprio Cronos (início e erro) ganham estas funções; sites da internet não veem nada.
// O processo principal confere de novo quem está chamando (main.js, ouvir()).
const { contextBridge, ipcRenderer } = require('electron');
if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('inicio', {
    dados: () => ipcRenderer.invoke('inicio:dados'),
    ir: (u) => ipcRenderer.invoke('nav:ir', u),
    atalho: (u) => ipcRenderer.invoke('nav:atalho', u),
    abrirAviso: (id) => ipcRenderer.invoke('aviso:abrir', id),
    lido: (id) => ipcRenderer.invoke('aviso:lido', id),
    aoMudar: (fn) => ipcRenderer.on('inicio:mudou', () => fn()),
  });
}
