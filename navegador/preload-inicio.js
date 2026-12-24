// Só a página de início (arquivo local) ganha estas funções; sites da internet não veem nada.
const { contextBridge, ipcRenderer } = require('electron');
if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('inicio', {
    dados: () => ipcRenderer.invoke('inicio:dados'),
    ir: (u) => ipcRenderer.invoke('nav:ir', u),
    abrirAviso: (id) => ipcRenderer.invoke('aviso:abrir', id),
  });
}
