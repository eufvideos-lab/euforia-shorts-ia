// Euforia Cronos (antes "Navegador Euforia"; nome dado pelo Henrique em 24/12/2026): o navegador de trabalho da Euforia.
//  - Abas com a cara da marca e atalhos de trabalho (painel, YouTube Studio, TikTok, Instagram, LinkedIn, Drive, Notion).
//  - Logins guardados até alguém sair (sessão persistente própria, separada do Chrome pessoal).
//  - Aviso grande na tela vindo da diretoria ("o cliente tal precisa disso"), com caixa de mensagens e confirmação de leitura.
//  - Registro de uso (sites, horário, tempo ativo) SÓ dentro deste navegador, avisado por escrito na primeira abertura.
// Ponte com a diretoria pela pasta do Drive (como o Euforia Robô): sem webhook, sem senha. Ver ponte.js.
const { app, BrowserWindow, WebContentsView, ipcMain, session, shell, Menu, powerMonitor, screen, dialog, clipboard } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const ponte = require('./ponte');
const atualizar = require('./atualizar');
const contas = require('./contas');
const pop = require('./pop');

const VERSAO = require('./package.json').version;
const ALTO = 124;          // altura da barra (abas + endereço + atalhos)
const PAINEL = 360;        // largura da caixa de mensagens aberta
const INICIO = 'euforia://inicio', CONTAS = 'euforia://contas';
const UI = pathToFileURL(path.join(__dirname, 'ui')).href + '/';
const SONECA = Number(process.env.NAV_SONECA_MS || 60 * 60000);      // aba parada este tempo sai da memória
const REAVISO = Number(process.env.NAV_REAVISO_MS || 5 * 60000);     // aviso fechado sem "Entendi" volta depois disto
const PARADO = Number(process.env.NAV_PARADO_SEG || 60 * 60);          // PC parado este tempo: pode trocar de versão sozinho
const TESTE = !!process.env.NAV_TESTE;

app.setAppUserModelId('br.com.grupoeuforia.navegador');
Menu.setApplicationMenu(null);

let win, avisoWin, avisoAtual = null, ses;
// Uma aba pode estar "dormindo" (view null): guarda endereço, título e ícone, e só carrega quando a pessoa clica.
const abas = [];           // { id, view, conta, titulo, url, icone, carregando, som, falha, digitou, vista }
const fechadas = [];       // últimas abas fechadas (Ctrl+Shift+T)
let ativa = null, painelAberto = !!process.env.NAV_PAINEL_ABERTO, seq = 0, telaCheia = false, saindo = false, encerrando = false, calado = false, barraAbriu = false, trocaEm = 0;

/* ------------------------------------------------------------ sites */

const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const deCasa = (u, l) => { const h = host(u); return l.some((d) => h === d || h.endsWith('.' + d)); };
// Sites do trabalho: podem usar câmera, microfone, notificação e colar imagem. Os outros não.
const CONFIO = ['grupoeuforia.com.br', 'euforiamedia.com.br', 'google.com', 'youtube.com', 'whatsapp.com', 'tiktok.com', 'instagram.com', 'facebook.com', 'linkedin.com',
  'notion.com', 'notion.so', 'canva.com', 'discord.com', 'zoom.us', 'claude.ai'];
// Nestes a aba nunca dorme: costuma ter envio de vídeo ou conversa aberta.
const ACORDADA = ['studio.youtube.com', 'tiktok.com', 'instagram.com', 'facebook.com', 'linkedin.com', 'whatsapp.com', 'drive.google.com', 'meet.google.com', 'canva.com', 'discord.com', 'claude.ai'];

function resolverEndereco(t) {
  const s = String(t || '').trim();
  if (!s || s === INICIO) return INICIO;
  if (s === CONTAS) return CONTAS;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/\S*)?$/i.test(s)) return 'http://' + s;
  if (/^[^\s/?#@:]+(\.[^\s/?#@:.]+)+(:\d+)?([/?#]\S*)?$/.test(s) && /\.[a-z\u00c0-\u024f]{2,}(:\d+)?([/?#]|$)/i.test(s)) return 'https://' + s;
  return 'https://www.google.com/search?q=' + encodeURIComponent(s);
}

// Nestes a aba carrega sozinha na abertura, sem esperar o clique: é por ela que as mensagens chegam.
const CONVERSA = ['discord.com', 'web.whatsapp.com'];

function prepararSessao(ses) {
  // Sem "Electron" nem o nome do app: alguns sites recusam navegador embutido.
  ses.setUserAgent(ses.getUserAgent().replace(/\(KHTML, like Gecko\).*?Chrome\/(\d+)\S*.*$/, '(KHTML, like Gecko) Chrome/$1.0.0.0 Safari/537.36'));
  const LIVRES = ['clipboard-sanitized-write', 'fullscreen', 'pointerLock'], DE_CASA = ['media', 'notifications', 'clipboard-read', 'fileSystem', 'persistent-storage', 'storage-access', 'top-level-storage-access', 'display-capture'];
  const pode = (perm, u) => LIVRES.includes(perm) || (DE_CASA.includes(perm) && deCasa(u, CONFIO));
  ses.setPermissionRequestHandler((_wc, perm, cb, d) => cb(pode(perm, d.requestingUrl)));
  ses.setPermissionCheckHandler((_wc, perm, origem) => pode(perm, origem));
  ses.setSpellCheckerLanguages(['pt-BR']);
  ses.on('will-download', baixar);
}

/* ------------------------------------------------------------ janela */

const arqSessao = () => path.join(app.getPath('userData'), 'abas.json');
let tSessao = null;
function guardarAbas() {
  clearTimeout(tSessao);
  tSessao = setTimeout(guardarAbasJa, 1500);
}
function guardarAbasJa() {
  if (!abas.length) return;
  try { fs.writeFileSync(arqSessao(), JSON.stringify({ ativa: abas.indexOf(ativa), abas: abas.map((a) => ({ url: a.url, titulo: a.titulo, icone: a.icone, conta: a.conta })) })); } catch {}
}
/** Volta com as abas da última vez. Só a que estava aberta carrega; as outras esperam o clique. */
function abrirAbas() {
  if (abas.length || !ponte.config().aceite) return;
  let s = null; try { s = JSON.parse(fs.readFileSync(arqSessao(), 'utf8')); } catch {}
  for (const x of (s?.abas || []).slice(0, 40)) if (!x.conta || contas.achar(x.conta)) abas.push(ficha({ url: /^https?:/.test(x.url || '') || x.url === CONTAS ? x.url : '', titulo: x.titulo, icone: x.icone, conta: x.conta || null }));
  if (abas.length) selecionar((abas[s.ativa] || abas[0]).id); else novaAba(INICIO);
  setTimeout(() => { for (const a of abas) if (!a.view && deCasa(a.url, CONVERSA)) acordar(a); enviarEstado(); }, 5000);
}

function criar() {
  ses = session.fromPartition('persist:euforia');
  prepararSessao(ses);
  contas.iniciar({ preparar: prepararSessao, aoMudar: () => { for (const a of abas) if (a.view && a.url === CONTAS) a.view.webContents.send('contas:mudou'); enviarEstado(); } });
  pop.iniciar(() => win);
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 980, minHeight: 640, title: 'Euforia Cronos', backgroundColor: '#050505',
    icon: path.join(__dirname, 'build', 'icon.png'), show: false,
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#050505', symbolColor: '#F2EFEA', height: 43 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.on('resize', ajustar);
  win.on('focus', () => ponte.foco(true));
  win.on('blur', () => ponte.foco(false));
  win.on('close', aoFechar);
  win.on('session-end', () => { guardarAbasJa(); ponte.pararJa(); });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('before-input-event', teclado);
  win.webContents.on('did-finish-load', () => { abrirAbas(); enviarEstado(); enviarAvisos(); });
}

function ajustar() {
  if (!ativa?.view || win.isDestroyed()) return;
  const [w, h] = win.getContentSize();
  ativa.view.setBounds(telaCheia ? { x: 0, y: 0, width: w, height: h }
    : { x: 0, y: ALTO, width: Math.max(200, w - (painelAberto ? PAINEL : 0)), height: Math.max(100, h - ALTO) });
}

/** Fechar o Cronos: cada página pode avisar que ainda está enviando algo. Se a pessoa ficar, nada se perde. */
function aoFechar(e) { if (!saindo) { e.preventDefault(); encerrar(); } }
/** reabrir: volta em seguida (atualização). quieto: sem perguntar nada; se alguma página pedir para ficar, desiste. */
async function encerrar({ reabrir = false, quieto = false } = {}) {
  if (encerrando || saindo) return;
  calado = quieto;
  encerrando = true;
  guardarAbasJa(); clearTimeout(tSessao);
  const n = [...baixando.values()].filter((d) => d.estado === 'baixando').length;
  if (n && !perguntar('Ainda tem arquivo baixando. Fechar o Cronos cancela o download.', 'Fechar assim mesmo')) { encerrando = calado = false; return; }
  for (const a of [...abas]) if (a.view && !(await soltar(a))) { encerrando = calado = false; if (ativa !== a) selecionar(a.id); enviarEstado(); return; }
  win.hide();
  await Promise.all([ponte.parar(), barraAbriu && atualizar.confirmar().catch(() => {})]);
  saindo = true;
  if (avisoWin && !avisoWin.isDestroyed()) avisoWin.destroy();
  pop.fechar();
  win.destroy();
  if (reabrir) app.relaunch();
  app.quit();
}
/** Versão nova pronta e ninguém usando: troca sozinho. Nunca com página enviando, tocando, digitada ou download no meio. */
function trocarParado() {
  if (!atualizar.pronta() || atualizar.pronta().reinstalar || avisoWin || Date.now() < trocaEm || powerMonitor.getSystemIdleTime() < PARADO) return;
  if (abas.some((a) => a.view && (a.som || a.digitou || a.carregando)) || [...baixando.values()].some((d) => d.estado === 'baixando')) return;
  trocaEm = Date.now() + 60 * 60000; // se alguma página pedir para ficar, só tenta de novo daqui a 1 h
  encerrar({ reabrir: true, quieto: true });
}

/** true = a pessoa escolheu seguir. */
function perguntar(texto, seguir, janela = win) {
  if (calado) return false;
  if (process.env.NAV_RESPOSTA) return process.env.NAV_RESPOSTA === 'seguir'; // testes
  return dialog.showMessageBoxSync(janela, { type: 'warning', title: 'Euforia Cronos', message: texto, buttons: ['Ficar', seguir], defaultId: 0, cancelId: 0, noLink: true }) === 1;
}

/* ------------------------------------------------------------ abas */

const ficha = (o = {}) => ({ id: ++seq, view: null, conta: null, canal: '', alerta: '', titulo: '', url: '', icone: '', carregando: false, som: false, falha: '', digitou: false, vista: Date.now(), ...o, ...(o.titulo ? {} : { titulo: o.url ? host(o.url) : 'Início' }) });

function novaAba(url, { fundo = false, pos = abas.length, opcoes, conta = null, canal = '' } = {}) {
  const u = resolverEndereco(url);
  const a = ficha({ url: u === INICIO ? '' : u, conta, canal });
  abas.splice(pos, 0, a);
  if (fundo) { acordar(a, opcoes); enviarEstado(); guardarAbas(); } else selecionar(a.id, opcoes);
  return a;
}

/** Cria a página da aba (na abertura, ou quando a pessoa volta a uma aba que estava dormindo). */
function acordar(a, opcoes) {
  if (a.view) return;
  a.view = new WebContentsView({ webPreferences: { session: a.conta ? contas.sessao(a.conta) : ses, contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload-inicio.js') } });
  a.view.setBackgroundColor('#050505');
  const wc = a.view.webContents;
  const local = () => wc.getURL().startsWith(UI);
  const ler = () => {
    if (!a.view) return;
    const naContas = wc.getURL().startsWith(UI + 'contas.html');
    if (!local()) { a.url = wc.getURL() || a.url; a.falha = ''; } else if (!a.falha) { a.url = naContas ? CONTAS : ''; a.icone = ''; }
    a.titulo = a.falha ? host(a.falha) : naContas ? 'Contas' : local() ? 'Início' : wc.getTitle() || host(a.url);
    enviarEstado(); guardarAbas();
  };
  const canal = () => { if (a.conta) conferirCanal(a, wc); };
  const registrar = () => { if (a === ativa) ponte.pagina(a.falha || wc.getURL(), wc.getTitle()); };
  wc.on('page-title-updated', ler);
  wc.on('did-start-loading', () => { a.carregando = true; enviarEstado(); });
  wc.on('did-stop-loading', () => { a.carregando = false; ler(); canal(); });
  wc.on('did-navigate', () => { a.icone = ''; a.digitou = false; a.view?.setBackgroundColor(local() ? '#050505' : '#ffffff'); ler(); registrar(); });
  wc.on('did-navigate-in-page', (_e, _u, principal) => { if (principal) { ler(); registrar(); canal(); } }); // Studio, TikTok e painel trocam de tela sem recarregar
  wc.on('page-favicon-updated', (_e, f) => { a.icone = f.find((x) => /^(https:|data:image\/)/.test(x)) || ''; enviarEstado(); });
  wc.on('audio-state-changed', (e) => { a.som = e.audible; enviarEstado(); });
  wc.on('did-fail-load', (_e, cod, _d, u, principal) => {
    if (!principal || cod === -3 || !a.view || u.startsWith('file:')) return; // -3: a própria página trocou de endereço
    a.falha = u; a.url = u;
    wc.loadFile(path.join(__dirname, 'ui', 'erro.html'), { query: { u, c: String(cod) } }).catch(() => {});
  });
  wc.on('render-process-gone', (_e, d) => {
    ponte.log(`página caiu (${d.reason}): ${host(a.url)}`);
    if (d.reason === 'clean-exit' || !a.view) return;
    a.falha = a.url; const v = a.view; a.view = null; a.carregando = false;
    if (ativa === a) { win.contentView.removeChildView(v); }
    try { wc.close(); } catch {}
    if (ativa === a) mostrarView(a, { erro: 'caiu' }); else a.falha = '';
    enviarEstado();
  });
  wc.on('will-prevent-unload', (e) => {
    if (perguntar('Esta página ainda está trabalhando ou tem algo que não foi salvo. Se sair agora, pode perder o envio.', 'Sair assim mesmo')) e.preventDefault();
    else wc.emit('ficou');
  });
  wc.on('enter-html-full-screen', () => { telaCheia = true; ajustar(); });
  wc.on('leave-html-full-screen', () => { telaCheia = false; ajustar(); });
  wc.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key.length === 1 && !i.control && !i.alt) a.digitou = true; teclado(e, i); });
  wc.on('context-menu', (_e, p) => menuPagina(a, wc, p));
  wc.on('found-in-page', (_e, r) => { if (r.finalUpdate) win.webContents.send('nav:achado', { n: r.activeMatchOrdinal, de: r.matches }); });
  wc.on('will-navigate', (e) => { if (!/^(https?|about|blob|data):/.test(e.url) && !e.url.startsWith(UI)) { e.preventDefault(); foraDaWeb(e.url); } });
  janelas(wc, a);
  if (opcoes?.erro) wc.loadFile(path.join(__dirname, 'ui', 'erro.html'), { query: { u: a.url, c: opcoes.erro } }).catch(() => {});
  else carregar(a, a.url || INICIO, opcoes);
}

const foraDaWeb = (u) => { if (/^(mailto|tel):/i.test(u)) shell.openExternal(u); };

/** Link que abre outra janela: vira aba. Janelinha de login (Google, Facebook, Canva) continua janelinha, senão o login não volta. */
function janelas(wc, a) {
  wc.setWindowOpenHandler(({ url, disposition, features, referrer, postBody }) => {
    if (!/^https?:/i.test(url) && url !== 'about:blank' && !url.startsWith('blob:')) { foraDaWeb(url); return { action: 'deny' }; }
    if (disposition === 'new-window' && features || !/^https?:/i.test(url)) return { action: 'allow', overrideBrowserWindowOptions: {
      parent: win, autoHideMenuBar: true, backgroundColor: '#ffffff', icon: path.join(__dirname, 'build', 'icon.png'), webPreferences: { preload: undefined, sandbox: true, contextIsolation: true } } };
    novaAba(url, { fundo: disposition === 'background-tab', pos: abas.indexOf(a) + 1, conta: a.conta, opcoes: { httpReferrer: referrer, ...(postBody ? { postData: postBody.data, extraHeaders: `content-type: ${postBody.contentType}` } : {}) } });
    return { action: 'deny' };
  });
  wc.on('did-create-window', (w) => { janelas(w.webContents, a); w.webContents.on('context-menu', (_e, p) => menuPagina(a, w.webContents, p)); });
}

function carregar(a, url, opcoes) {
  const u = resolverEndereco(url);
  if (a.conta && u.startsWith('euforia:')) return void abrirLocal(u); // a aba de uma conta não vira página do Cronos
  const wc = a.view.webContents;
  a.falha = '';
  if (u === INICIO) wc.loadFile(path.join(__dirname, 'ui', 'inicio.html')).catch(() => {});
  else if (u === CONTAS) wc.loadFile(path.join(__dirname, 'ui', 'contas.html')).catch(() => {});
  else { a.url = u; wc.loadURL(u, opcoes).catch(() => {}); }
}

function mostrarView(a, opcoes) {
  acordar(a, opcoes);
  win.contentView.addChildView(a.view);
  ajustar();
}

function selecionar(id, opcoes) {
  const a = abas.find((x) => x.id === id); if (!a) return;
  const antes = ativa;
  if (antes) antes.vista = Date.now();
  if (telaCheia && antes !== a) { telaCheia = false; win.setFullScreen(false); }
  ativa = a; a.vista = Date.now();
  mostrarView(a, opcoes);                                                    // a nova entra antes de a velha sair: sem piscar
  if (antes?.view && antes !== a) win.contentView.removeChildView(antes.view); // fora da tela o Chromium freia a página
  a.view.webContents.focus();
  win.webContents.send('nav:achado', null);
  if (a.view.webContents.getURL()) ponte.pagina(a.view.webContents.getURL(), a.view.webContents.getTitle());
  enviarEstado(); guardarAbas();
}

/** Fecha a página (perguntando, se ela tiver algo pendente). A ficha da aba continua. false = a pessoa preferiu ficar. */
function soltar(a) {
  const v = a.view, wc = v?.webContents;
  if (!wc || wc.isDestroyed()) { a.view = null; return Promise.resolve(true); }
  return new Promise((res) => {
    let t = null;
    const fim = (ok) => { clearTimeout(t); wc.removeListener('ficou', nao); wc.removeListener('destroyed', sim); if (ok) { if (win && !win.isDestroyed()) win.contentView.removeChildView(v); a.view = null; a.carregando = a.som = false; } res(ok); };
    const nao = () => fim(false), sim = () => fim(true);
    wc.once('ficou', nao); wc.once('destroyed', sim);
    t = setTimeout(() => wc.close(), 4000); // página travada não segura ninguém
    wc.close({ waitForBeforeUnload: true });
  });
}

async function fechar(id) {
  const a = abas.find((x) => x.id === id); if (!a || a.fechando) return;
  a.fechando = true;
  const ok = await soltar(a);
  a.fechando = false;
  if (!ok) { if (ativa !== a) selecionar(a.id); return; }
  const i = abas.indexOf(a); if (i < 0) return;
  abas.splice(i, 1);
  if (a.url) { fechadas.push({ conta: a.conta, url: a.url, titulo: a.titulo, icone: a.icone, pos: i }); if (fechadas.length > 20) fechadas.shift(); }
  if (ativa === a) { ativa = null; if (abas.length) selecionar(abas[Math.min(i, abas.length - 1)].id); else novaAba(INICIO); }
  enviarEstado(); guardarAbas();
}
function reabrir() {
  const f = fechadas.pop(); if (!f) return;
  const a = ficha(f); abas.splice(Math.min(f.pos, abas.length), 0, a); selecionar(a.id);
}

/** Atalho de trabalho: se o site já está aberto numa aba, vai para ela. Nunca troca a página de quem está no meio de algo. */
function atalho(url) {
  if (url === CONTAS) return abrirLocal(CONTAS);
  const alvo = new URL(url);
  const a = abas.find((x) => { try { const u = new URL(x.url); return !x.conta && host(x.url) === host(url) && (host(url) !== 'grupoeuforia.com.br' || u.pathname.startsWith(alvo.pathname)); } catch { return false; } });
  if (a) { selecionar(a.id); if (alvo.hash && new URL(a.url).hash !== alvo.hash) { const u = new URL(a.url); u.hash = alvo.hash; carregar(a, u.href); } }
  else if (ativa && !ativa.url && !ativa.falha && !ativa.conta) carregar(ativa, url);
  else novaAba(url);
}

/** Início ou Contas: vai para a aba que já está nela; do início para Contas, troca na mesma aba. */
function abrirLocal(u) {
  const a = abas.find((x) => !x.conta && !x.falha && x.url === (u === CONTAS ? CONTAS : ''));
  if (a) selecionar(a.id); else if (u === CONTAS && ativa && !ativa.url && !ativa.conta) carregar(ativa, u); else novaAba(u);
}

/* ------------------------------------------------------------ contas */

async function abrirConta(id, canal) {
  const a = abas.find((x) => x.conta === id && (canal ? contas.canalDe(x.url) === canal : true));
  if (a) { selecionar(a.id); return; }
  const u = await contas.endereco(id, canal);
  if (u) novaAba(u, { conta: id, canal: canal || '', pos: ativa ? abas.indexOf(ativa) + 1 : abas.length });
}
/** Aprende os canais abertos por esta conta e avisa se o Studio caiu num canal diferente do que a pessoa pediu. */
function conferirCanal(a, wc) {
  const c = contas.canalDe(wc.getURL()); if (!c) return;
  if (a.canal && a.canal !== c) a.alerta = contas.achar(a.conta)?.canais.find((k) => k.id === a.canal)?.nome || 'pedido';
  else if (!a.canal && a.chegou !== c) a.alerta = '';
  a.canal = ''; a.chegou = c; enviarEstado();
  clearTimeout(a.tCanal);
  a.tCanal = setTimeout(async () => {
    if (wc.isDestroyed() || contas.canalDe(wc.getURL()) !== c) return;
    const nome = await wc.executeJavaScriptInIsolatedWorld(777, [{ code: "document.querySelector('#entity-name')?.innerText || ''" }]).catch(() => '');
    if (nome) contas.lembrarCanal(a.conta, c, nome);
  }, TESTE ? 300 : 4000);
}
async function removerConta(id) {
  const c = contas.achar(id); if (!c || !perguntar(`Sair de "${c.nome}" neste PC? Para usar de novo, será preciso entrar outra vez.`, 'Sair da conta')) return;
  for (const a of abas.filter((x) => x.conta === id)) await fechar(a.id);
  if (!abas.some((x) => x.conta === id)) await contas.remover(id);
  for (let i = fechadas.length - 1; i >= 0; i--) if (fechadas[i].conta === id) fechadas.splice(i, 1);
}

/** Abas que ninguém olha há 1 h saem da memória. Nunca as de envio/conversa, com som, ou onde a pessoa digitou algo. */
function soneca() {
  for (const a of abas) {
    if (a === ativa || !a.view || a.som || a.carregando || a.digitou || !a.url || deCasa(a.url, ACORDADA) || Date.now() - a.vista < SONECA) continue;
    const v = a.view; a.view = null; v.webContents.close();
    enviarEstado();
  }
}

/* ------------------------------------------------------------ downloads */

const baixando = new Map(); // id → { nome, arq, pct, estado }
let seqBaixa = 0;
function baixar(_e, item) {
  const dir = app.getPath('downloads'), { name, ext } = path.parse(item.getFilename());
  const ocupado = (p) => fs.existsSync(p) || [...baixando.values()].some((d) => d.arq === p);
  let arq = path.join(dir, name + ext);
  for (let i = 1; ocupado(arq); i++) arq = path.join(dir, `${name} (${i})${ext}`); // nunca por cima de arquivo que já existe
  item.setSavePath(arq);
  const id = ++seqBaixa, d = { id, nome: path.basename(arq), arq, pct: 0, estado: 'baixando' };
  baixando.set(id, d);
  const manda = () => { if (!win.isDestroyed()) win.webContents.send('nav:baixando', { id, nome: d.nome, pct: d.pct, estado: d.estado }); };
  let ult = 0;
  item.on('updated', () => { d.pct = item.getTotalBytes() ? Math.round((item.getReceivedBytes() / item.getTotalBytes()) * 100) : 0; if (Date.now() - ult > 250) { ult = Date.now(); manda(); } });
  item.once('done', (_x, st) => { d.estado = st === 'completed' ? 'pronto' : 'falhou'; d.pct = 100; manda(); });
  manda();
}

/* ------------------------------------------------------------ teclado e botão direito */

function teclado(e, i) {
  if (i.type !== 'keyDown' || !ponte.config().aceite) return; // antes do aceite não se navega
  const c = i.control || i.meta, k = i.key.toLowerCase(), wc = ativa?.view?.webContents;
  const faz = {
    'c+t': () => { novaAba(INICIO); focarEndereco(); }, 'c+w': () => ativa && fechar(ativa.id), 'c+s+t': reabrir,
    'c+l': focarEndereco, 'f6': focarEndereco, 'c+r': recarregar, 'f5': recarregar, 'c+f5': () => wc?.reloadIgnoringCache(), 'c+s+r': () => wc?.reloadIgnoringCache(),
    'c+f': () => { win.webContents.focus(); win.webContents.send('nav:abrir-achar'); }, 'c+p': () => wc?.print(),
    'c+tab': () => vizinha(1), 'c+s+tab': () => vizinha(-1), 'a+arrowleft': () => ir(-1), 'a+arrowright': () => ir(1),
    'c+=': () => zoom(1), 'c++': () => zoom(1), 'c+s++': () => zoom(1), 'c+-': () => zoom(-1), 'c+0': () => zoom(0),
    'f11': () => win.setFullScreen(!win.isFullScreen()),
  }[(c ? 'c+' : '') + (i.alt ? 'a+' : '') + (i.shift ? 's+' : '') + k];
  if (faz) { e.preventDefault(); faz(); } else if (c && !i.alt && !i.shift && /^[1-9]$/.test(k)) { e.preventDefault(); const a = k === '9' ? abas.at(-1) : abas[k - 1]; if (a) selecionar(a.id); }
}
const focarEndereco = () => { win.webContents.focus(); win.webContents.send('nav:focar-endereco'); };
const vizinha = (d) => { const n = abas.length; if (n > 1) selecionar(abas[(abas.indexOf(ativa) + d + n) % n].id); };
const ir = (d) => { const h = ativa?.view?.webContents.navigationHistory; if (h?.canGoToOffset(d)) h.goToOffset(d); };
function recarregar() { if (!ativa?.view) return; if (ativa.falha || ativa.view.webContents.getURL().includes('/ui/erro.html')) carregar(ativa, ativa.url); else ativa.view.webContents.reload(); }
function zoom(d) {
  const wc = ativa?.view?.webContents; if (!wc) return;
  wc.setZoomLevel(d ? Math.max(-4, Math.min(5, wc.getZoomLevel() + d * 0.5)) : 0);
  enviarEstado();
}

function menuPagina(a, wc, p) {
  const m = [], sep = () => { if (m.length && m.at(-1).type !== 'separator') m.push({ type: 'separator' }); };
  for (const s of p.dictionarySuggestions.slice(0, 4)) m.push({ label: s, click: () => wc.replaceMisspelling(s) });
  if (p.misspelledWord) { m.push({ label: 'Adicionar ao dicionário', click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) }); sep(); }
  if (/^https?:/.test(p.linkURL)) { m.push({ label: 'Abrir link em nova aba', click: () => novaAba(p.linkURL, { fundo: true, conta: a.conta, pos: abas.indexOf(a) + 1 }) }, { label: 'Copiar endereço do link', click: () => clipboard.writeText(p.linkURL) }); sep(); }
  if (p.mediaType === 'image') { m.push({ label: 'Copiar imagem', click: () => wc.copyImageAt(p.x, p.y) }, { label: 'Salvar imagem', click: () => wc.downloadURL(p.srcURL) }); sep(); }
  if (p.isEditable) m.push({ label: 'Desfazer', enabled: p.editFlags.canUndo, click: () => wc.undo() }, { label: 'Recortar', enabled: p.editFlags.canCut, click: () => wc.cut() });
  if (p.isEditable || p.selectionText) m.push({ label: 'Copiar', enabled: p.editFlags.canCopy, click: () => wc.copy() });
  if (p.isEditable) m.push({ label: 'Colar', enabled: p.editFlags.canPaste, click: () => wc.paste() }, { label: 'Colar sem formatação', enabled: p.editFlags.canPaste, click: () => wc.pasteAndMatchStyle() }, { label: 'Selecionar tudo', click: () => wc.selectAll() });
  const sel = p.selectionText.trim();
  if (sel && !p.isEditable) m.push({ label: `Pesquisar “${sel.length > 30 ? sel.slice(0, 30) + '…' : sel}”`, click: () => novaAba('https://www.google.com/search?q=' + encodeURIComponent(sel)) });
  sep();
  if (!p.linkURL && !sel && !p.isEditable) m.push({ label: 'Voltar', enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() }, { label: 'Avançar', enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() }, { label: 'Recarregar', click: () => wc.reload() }, { label: 'Imprimir', click: () => wc.print() });
  while (m.at(-1)?.type === 'separator') m.pop();
  if (m.length) Menu.buildFromTemplate(m).popup({ window: BrowserWindow.fromWebContents(wc) || win });
}
function menuAba(id) {
  const a = abas.find((x) => x.id === id); if (!a) return;
  Menu.buildFromTemplate([
    { label: 'Duplicar', enabled: !!a.url, click: () => novaAba(a.url, { conta: a.conta, pos: abas.indexOf(a) + 1 }) }, { label: 'Recarregar', click: () => { selecionar(id); recarregar(); } },
    { label: 'Abrir no Chrome', enabled: !!a.url, click: () => shell.openExternal(a.url) }, { type: 'separator' },
    { label: 'Fechar', click: () => fechar(id) }, { label: 'Fechar as outras', enabled: abas.length > 1, click: async () => { for (const x of [...abas]) if (x !== a) await fechar(x.id); } },
    { label: 'Reabrir aba fechada', enabled: !!fechadas.length, click: reabrir },
  ]).popup({ window: win });
}

/* ------------------------------------------------------------ estado da barra */

let tEstado = null;
/** Junta as mudanças que chegam juntas (uma página abrindo dispara dezenas) num envio só. */
function enviarEstado() { if (!tEstado) tEstado = setTimeout(() => { tEstado = null; mandarEstado(); }, 30); }
function mandarEstado() {
  if (!win || win.isDestroyed()) return;
  const wc = ativa?.view?.webContents, h = wc?.navigationHistory;
  win.webContents.send('nav:estado', {
    versao: VERSAO, nova: atualizar.pronta(), painelAberto, pessoa: ponte.config().pessoa || '', configurado: !!ponte.config().aceite,
    abas: abas.map((a) => ({ id: a.id, titulo: a.titulo, url: a.url, carregando: a.carregando, icone: a.icone, som: a.som, conta: contas.achar(a.conta)?.nome || '', dorme: !a.view, ativa: a === ativa })),
    url: ativa?.url || '', carregando: !!ativa?.carregando, voltar: !!h?.canGoBack(), avancar: !!h?.canGoForward(),
    alerta: ativa?.alerta || '',
    zoom: wc ? Math.round(wc.getZoomFactor() * 100) : 100,
  });
}
function enviarAvisos() {
  if (win && !win.isDestroyed()) win.webContents.send('nav:avisos', { avisos: ponte.avisos(), ligado: ponte.ligado() });
  for (const a of abas) if (a.view && !a.url) a.view.webContents.send('inicio:mudou');
}

/* ------------------------------------------------------------ aviso grande */

const adiados = new Map(); // aviso fechado sem "Entendi" → quando volta
/** Um aviso por vez: o próximo só aparece depois do "Entendi" do que está na tela. */
function proximoAviso() {
  if (avisoWin || !ponte.config().aceite || saindo) return;
  const a = ponte.avisos().filter((x) => !x.lido && !(adiados.get(x.id) > Date.now())).sort((x, y) => (y.urgente ? 1 : 0) - (x.urgente ? 1 : 0) || new Date(x.criado) - new Date(y.criado))[0];
  if (a) mostrarAviso(a);
}
function dadosAviso(av) { avisoAtual = av; avisoWin.webContents.send('aviso:dados', { ...av, restam: ponte.avisos().filter((x) => !x.lido && x.id !== av.id).length }); }
function mostrarAviso(av) {
  ponte.log(`aviso na tela: ${av.id}`);
  avisoAtual = av;
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const w = avisoWin = new BrowserWindow({ ...area, frame: false, alwaysOnTop: true, skipTaskbar: true, resizable: false, show: false,
    movable: false, minimizable: false, fullscreenable: false, backgroundColor: '#050505', title: 'Aviso da diretoria', icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, autoplayPolicy: 'no-user-gesture-required' } });
  w.setAlwaysOnTop(true, 'screen-saver');
  w.webContents.once('did-finish-load', () => { dadosAviso(av); w.show(); w.focus(); });
  w.loadFile(path.join(__dirname, 'ui', 'aviso.html'));
  w.on('closed', () => {
    if (avisoAtual && !ponte.avisos().find((x) => x.id === avisoAtual.id)?.lido) adiados.set(avisoAtual.id, Date.now() + REAVISO);
    avisoWin = avisoAtual = null;
  });
  if (win && !win.isDestroyed()) win.flashFrame(true);
}
/** Lido (na tela grande, na caixa de mensagens ou no início): troca pelo próximo ou fecha. */
function depoisDeLido(id) {
  if (!avisoWin || avisoAtual?.id !== id) return;
  const prox = ponte.avisos().filter((x) => !x.lido).sort((x, y) => (y.urgente ? 1 : 0) - (x.urgente ? 1 : 0))[0];
  if (prox) dadosAviso(prox); else avisoWin.close();
}

/* ------------------------------------------------------------ IPC */

/** Só as páginas do próprio Cronos (pasta ui) podem chamar; site da internet não consegue nem tentando. */
function ouvir(canal, fn) {
  ipcMain.handle(canal, (e, ...a) => { if (!e.senderFrame?.url.startsWith(UI)) throw new Error('não permitido'); return fn(...a); });
}
ouvir('nav:nova', (url) => { if (!ponte.config().aceite) return; novaAba(url || INICIO); if (!url) focarEndereco(); });
ouvir('nav:fechar', (id) => { fechar(id); });
ouvir('nav:selecionar', (id) => selecionar(id));
ouvir('nav:mover', (id, pos) => { const i = abas.findIndex((x) => x.id === id); if (i < 0) return; const [a] = abas.splice(i, 1); abas.splice(Math.max(0, Math.min(abas.length, pos)), 0, a); enviarEstado(); guardarAbas(); });
ouvir('nav:ir', (url) => { if (ativa) { carregar(ativa, url); ativa.view.webContents.focus(); } else novaAba(url); });
ouvir('nav:atalho', (url) => { if (/^https:\/\//.test(url) || url === CONTAS) atalho(url); });
ouvir('contas:lista', () => contas.retrato());
ouvir('contas:criar', (nome, servico) => { const c = contas.criar(nome, servico); if (c) return abrirConta(c.id); });
ouvir('contas:abrir', (id, canal) => abrirConta(id, canal));
ouvir('contas:renomear', (id, nome) => contas.renomear(id, nome));
ouvir('contas:esquecer', (id, canal) => contas.esquecerCanal(id, canal));
ouvir('contas:remover', (id) => removerConta(id));
ouvir('nav:voltar', () => ir(-1));
ouvir('nav:avancar', () => ir(1));
ouvir('nav:recarregar', recarregar);
ouvir('nav:parar', () => ativa?.view?.webContents.stop());
ouvir('nav:painel', (abrir) => { painelAberto = abrir === undefined ? !painelAberto : !!abrir; ajustar(); mandarEstado(); });
ouvir('nav:configurar', (pessoa) => { if (String(pessoa || '').trim().length < 2) return; ponte.configurar(pessoa); abrirAbas(); mandarEstado(); });
ouvir('nav:estado', () => { barraAbriu = true; mandarEstado(); enviarAvisos(); setTimeout(() => atualizar.confirmar().catch(() => {}), 5000); }); // a barra abriu: esta versão funciona
ouvir('nav:atualizar', () => { const p = atualizar.pronta(); if (p && !p.reinstalar) encerrar({ reabrir: true }); });
ouvir('nav:externo', (url) => { if (/^https?:\/\//.test(url || '')) shell.openExternal(url); });
ouvir('nav:achar', (texto, o = {}) => { const wc = ativa?.view?.webContents; if (!wc) return; if (texto) wc.findInPage(texto, { forward: o.frente !== false, findNext: !o.segue }); else wc.stopFindInPage('clearSelection'); });
ouvir('nav:achar-fim', () => { ativa?.view?.webContents.stopFindInPage('keepSelection'); ativa?.view?.webContents.focus(); });
ouvir('nav:zoom', (d) => zoom(d));
ouvir('nav:baixado', (id) => { const d = baixando.get(id); if (d?.estado === 'pronto') shell.showItemInFolder(d.arq); });
ouvir('nav:menu-aba', (id) => menuAba(id));
ouvir('aviso:lido', async (id) => { const p = ponte.marcarLido(id); depoisDeLido(id); await p; });
ouvir('aviso:abrir', (id) => {
  const av = ponte.avisos().find((a) => a.id === id); if (!av) return;
  ponte.marcarLido(id); // a janela do aviso fecha para a pessoa ver o link; o próximo aviso vem na conferência seguinte
  if (avisoWin) avisoWin.close();
  if (av.link) novaAba(av.link);
  win.show(); win.focus();
});
ouvir('inicio:dados', () => ({ pessoa: ponte.config().pessoa || '', ligado: ponte.ligado(), naoLidos: ponte.avisos().filter((a) => !a.lido).slice(0, 4) }));

/* ------------------------------------------------------------ mensagem no canto (Discord, WhatsApp) */

const pops = new Map(); // chave → { wc, id }
const SITES = { 'discord.com': 'Discord', 'web.whatsapp.com': 'WhatsApp' };
/** Vem da página (preload-inicio.js). Só vale para site de trabalho, aberto numa aba; o texto é cortado e mostrado como texto. */
ipcMain.on('pop:novo', (e, d) => {
  const a = abas.find((x) => x.view?.webContents === e.sender), u = e.senderFrame?.url || '';
  if (!a || e.senderFrame !== e.sender.mainFrame || !deCasa(u, CONFIO) || !d) return;
  if (a === ativa && win.isFocused()) return; // a pessoa já está olhando
  const t = (x, n) => String(x || '').slice(0, n), chave = `${a.id}:${t(d.tag, 80) || d.id}`;
  pops.set(chave, { wc: e.sender, id: Number(d.id) }); if (pops.size > 50) pops.delete(pops.keys().next().value);
  pop.mostrar({ chave, site: SITES[host(u)] || host(u), titulo: t(d.titulo, 120), texto: t(d.texto, 400), icone: /^(https:|data:image\/)/.test(d.icone || '') ? d.icone : '' });
  if (!win.isFocused()) win.flashFrame(true);
});
ipcMain.on('pop:sumiu', (e, id) => { for (const [k, p] of pops) if (p.wc === e.sender && p.id === id) { pops.delete(k); pop.tirar(k); } });
ouvir('pop:altura', (h) => pop.altura(Number(h) || 0));
ouvir('pop:abrir', (chave) => {
  const p = pops.get(chave), a = p && abas.find((x) => x.view?.webContents === p.wc); pops.delete(chave); if (!a) return;
  if (win.isMinimized()) win.restore(); win.show(); win.focus(); selecionar(a.id);
  p.wc.send('pop:clicou', p.id); // o próprio site abre a conversa certa
});

/** A atualização sozinha não troca o ícone de dentro do .exe; então os atalhos passam a apontar para o ícone desta versão. */
function iconeDosAtalhos() {
  try {
    const ico = path.join(app.getPath('userData'), `icone-${VERSAO}.ico`);
    if (!fs.existsSync(ico)) fs.writeFileSync(ico, fs.readFileSync(path.join(__dirname, 'build', 'icon.ico')));
    for (const p of [app.getPath('desktop'), path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs')]) {
      const lnk = path.join(p, 'Euforia Cronos.lnk');
      if (fs.existsSync(lnk) && shell.readShortcutLink(lnk).icon !== ico) shell.writeShortcutLink(lnk, 'update', { target: process.execPath, icon: ico, iconIndex: 0, appUserModelId: 'br.com.grupoeuforia.navegador' });
    }
  } catch (e) { ponte.log('ícone dos atalhos: ' + e.message); }
}

/* ------------------------------------------------------------ início */

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  process.on('uncaughtException', (e) => ponte.log('erro solto: ' + (e?.stack || e)));
  process.on('unhandledRejection', (e) => ponte.log('erro solto (promessa): ' + (e?.stack || e)));
  app.whenReady().then(() => {
    criar();
    const mudou = () => { enviarAvisos(); if (win.isVisible()) proximoAviso(); };
    ponte.iniciar({ versao: VERSAO, ocioso: () => powerMonitor.getSystemIdleTime(), aoMudar: mudou });
    win.once('show', () => setTimeout(proximoAviso, 800));
    setInterval(proximoAviso, Number(process.env.NAV_AVISOS_MS || 15000));
    setInterval(soneca, Math.min(60000, SONECA));
    atualizar.iniciar({ avisar: enviarEstado, log: ponte.log });
    setInterval(trocarParado, Math.min(60000, PARADO * 1000 + 500));
    if (process.platform === 'win32' && !TESTE) { app.setLoginItemSettings({ openAtLogin: true }); setTimeout(iconeDosAtalhos, 10000); }
  });
}
