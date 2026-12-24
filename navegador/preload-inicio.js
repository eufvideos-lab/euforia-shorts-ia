// Só as páginas do próprio Cronos (início, contas e erro) ganham estas funções; sites da internet não veem nada.
// Nos sites, a única coisa que muda é a notificação: em vez do balão do Windows, vira o pop-up do Cronos (pop.js).
// O processo principal confere de novo quem está chamando (main.js, ouvir()).
const { contextBridge, ipcRenderer } = require('electron');
if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('inicio', {
    dados: () => ipcRenderer.invoke('inicio:dados'),
    ir: (u) => ipcRenderer.invoke('nav:ir', u),
    atalho: (u) => ipcRenderer.invoke('nav:atalho', u),
    abrirAviso: (id) => ipcRenderer.invoke('aviso:abrir', id),
    lido: (id) => ipcRenderer.invoke('aviso:lido', id),
    contas: () => ipcRenderer.invoke('contas:lista'),
    contaCriar: (nome, servico) => ipcRenderer.invoke('contas:criar', nome, servico),
    contaAbrir: (id, canal) => ipcRenderer.invoke('contas:abrir', id, canal),
    contaRenomear: (id, nome) => ipcRenderer.invoke('contas:renomear', id, nome),
    contaEsquecer: (id, canal) => ipcRenderer.invoke('contas:esquecer', id, canal),
    contaRemover: (id) => ipcRenderer.invoke('contas:remover', id),
    aoContas: (fn) => ipcRenderer.on('contas:mudou', () => fn()),
    aoMudar: (fn) => ipcRenderer.on('inicio:mudou', () => fn()),
  });
} else if (location.protocol === 'https:') {
  let clicou = () => {};
  ipcRenderer.on('pop:clicou', (_e, id) => clicou(id));
  contextBridge.executeInMainWorld({
    args: [(d) => ipcRenderer.send('pop:novo', d), (id) => ipcRenderer.send('pop:sumiu', id), (fn) => { clicou = fn; }],
    func: (mostrar, sumir, aoClicar) => {
      const N = window.Notification; if (!N) return;
      const vivas = new Map(); let seq = 0;
      const dispara = (n, t) => { const e = new Event(t, { cancelable: true }); try { n['on' + t]?.call(n, e); } finally { n.dispatchEvent(e); } };
      const manda = (id, t, o) => mostrar({ id, titulo: String(t), texto: String(o.body || ''), icone: String(o.icon || ''), tag: String(o.tag || '') });
      class Notification extends EventTarget {
        constructor(titulo, o = {}) {
          super();
          if (N.permission !== 'granted') return new N(titulo, o);
          this._id = ++seq; Object.assign(this, { title: String(titulo), body: o.body || '', icon: o.icon || '', tag: o.tag || '', data: o.data ?? null, silent: !!o.silent, onclick: null, onclose: null, onshow: null, onerror: null });
          vivas.set(this._id, this); if (vivas.size > 50) vivas.delete(vivas.keys().next().value);
          manda(this._id, titulo, o); setTimeout(() => dispara(this, 'show'));
        }
        close() { if (vivas.delete(this._id)) { sumir(this._id); setTimeout(() => dispara(this, 'close')); } }
        static get permission() { return N.permission; }
        static get maxActions() { return N.maxActions; }
        static requestPermission(...a) { return N.requestPermission(...a); }
      }
      Object.defineProperty(window, 'Notification', { value: Notification, writable: true, configurable: true });
      if (window.ServiceWorkerRegistration) ServiceWorkerRegistration.prototype.showNotification = async function (t, o = {}) { if (N.permission === 'granted') manda(++seq, t, o); };
      aoClicar((id) => { const n = vivas.get(id); if (n) { dispara(n, 'click'); vivas.delete(id); } });
    },
  });
}
