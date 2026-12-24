// Ponte da barra do navegador e do aviso grande com o processo principal (só estas funções, nada mais).
const { contextBridge, ipcRenderer } = require('electron');
const inv = (c) => (...a) => ipcRenderer.invoke(c, ...a);
contextBridge.exposeInMainWorld('nav', {
  nova: inv('nav:nova'), fechar: inv('nav:fechar'), selecionar: inv('nav:selecionar'), ir: inv('nav:ir'),
  voltar: inv('nav:voltar'), avancar: inv('nav:avancar'), recarregar: inv('nav:recarregar'), painel: inv('nav:painel'),
  configurar: inv('nav:configurar'), estado: inv('nav:estado'), externo: inv('nav:externo'),
  lido: inv('aviso:lido'), abrirAviso: inv('aviso:abrir'),
  aoEstado: (fn) => ipcRenderer.on('nav:estado', (_e, s) => fn(s)),
  aoFocarEndereco: (fn) => ipcRenderer.on('nav:focar-endereco', () => fn()),
  aoAviso: (fn) => ipcRenderer.on('aviso:dados', (_e, a) => fn(a)),
});
