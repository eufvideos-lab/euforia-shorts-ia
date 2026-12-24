// Ponte da barra do navegador e do aviso grande com o processo principal (só estas funções, nada mais).
const { contextBridge, ipcRenderer } = require('electron');
const inv = (c) => (...a) => ipcRenderer.invoke(c, ...a);
const ouve = (c) => (fn) => ipcRenderer.on(c, (_e, x) => fn(x));
contextBridge.exposeInMainWorld('nav', {
  nova: inv('nav:nova'), fechar: inv('nav:fechar'), selecionar: inv('nav:selecionar'), mover: inv('nav:mover'), ir: inv('nav:ir'), atalho: inv('nav:atalho'),
  voltar: inv('nav:voltar'), avancar: inv('nav:avancar'), recarregar: inv('nav:recarregar'), parar: inv('nav:parar'), painel: inv('nav:painel'),
  configurar: inv('nav:configurar'), estado: inv('nav:estado'), atualizar: inv('nav:atualizar'), externo: inv('nav:externo'),
  achar: inv('nav:achar'), acharFim: inv('nav:achar-fim'), zoom: inv('nav:zoom'), baixado: inv('nav:baixado'), menuAba: inv('nav:menu-aba'),
  lido: inv('aviso:lido'), abrirAviso: inv('aviso:abrir'),
  aoEstado: ouve('nav:estado'), aoAvisos: ouve('nav:avisos'), aoFocarEndereco: ouve('nav:focar-endereco'),
  popAltura: inv('pop:altura'), popAbrir: inv('pop:abrir'), aoPop: ouve('pop:novo'), aoPopTirar: ouve('pop:tirar'),
  aoAchar: ouve('nav:abrir-achar'), aoAchado: ouve('nav:achado'), aoBaixar: ouve('nav:baixando'), aoAviso: ouve('aviso:dados'),
});
