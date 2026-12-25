const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('robo', {
  estado: () => ipcRenderer.invoke('robo:estado'),
  ligar: (on) => ipcRenderer.invoke('robo:ligar', on),
  logar: () => ipcRenderer.invoke('robo:logar'),
  conferir: (canal) => ipcRenderer.invoke('robo:conferir', canal),
  rede: (rede, acao, conta) => ipcRenderer.invoke('robo:rede', rede, acao, conta),
  pasta: () => ipcRenderer.invoke('robo:pasta'),
  sair: () => ipcRenderer.invoke('robo:sair'),
  aoMudar: (fn) => ipcRenderer.on('robo:estado', (_e, est) => fn(est)),
});
