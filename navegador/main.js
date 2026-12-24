// Euforia Cronos (antes "Navegador Euforia"; nome dado pelo Henrique em 24/12/2026): o navegador de trabalho da Euforia.
//  - Abas com a cara da marca, atalhos de trabalho (painel, YouTube Studio, TikTok, Instagram, LinkedIn, Drive, Notion).
//  - Logins guardados até alguém sair (sessão persistente própria, separada do Chrome pessoal).
//  - Aviso grande na tela vindo da diretoria ("o cliente tal precisa disso"), com caixa de mensagens e confirmação de leitura.
//  - Registro de uso (sites, horário, tempo ativo) SÓ dentro deste navegador, avisado por escrito na primeira abertura.
// Ponte com a diretoria pela pasta do Drive (como o Euforia Robô): sem webhook, sem senha. Ver ponte.js.
const { app, BrowserWindow, WebContentsView, ipcMain, session, shell, Menu, powerMonitor, screen } = require('electron');
const path = require('node:path');
const ponte = require('./ponte');

const VERSAO = require('./package.json').version;
const ALTO = 124;          // altura da barra (abas + endereço + atalhos)
const PAINEL = 360;        // largura da caixa de mensagens aberta
const UA = () => session.defaultSession.getUserAgent().replace(/\s*Electron\/\S+/, '').replace(/\s*euforia-(navegador|cronos)\/\S+/i, '').replace(/\s*Euforia Cronos\/\S+/i, '');
const INICIO = 'euforia://inicio';

app.setName('Euforia Cronos');
if (process.env.NAV_DADOS) app.setPath('userData', process.env.NAV_DADOS); // testes
else { // quem instalou a 0.1.0 ("Navegador Euforia") não perde os logins nem o aceite
  const novo = path.join(app.getPath('appData'), 'Euforia Cronos'), velho = path.join(app.getPath('appData'), 'Navegador Euforia');
  try { if (!require('node:fs').existsSync(novo) && require('node:fs').existsSync(velho)) require('node:fs').renameSync(velho, novo); } catch {}
  app.setPath('userData', novo);
}
if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId('br.com.grupoeuforia.navegador');
Menu.setApplicationMenu(null);

let win, avisoWin, ses;
const abas = [];           // { id, view, titulo, url, carregando, icone }
let ativa = null, painelAberto = !!process.env.NAV_PAINEL_ABERTO, seq = 0;

/* ------------------------------------------------------------ janela */

function criar() {
  ses = session.fromPartition('persist:euforia');
  ses.setUserAgent(UA()); // sem "Electron" no nome: alguns sites recusam navegador embutido
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(['clipboard-sanitized-write', 'fullscreen', 'notifications', 'media'].includes(perm)));
  ses.on('will-download', (_e, item) => { item.setSavePath(path.join(app.getPath('downloads'), item.getFilename())); });

  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 980, minHeight: 640, title: 'Euforia Cronos', backgroundColor: '#050505',
    icon: path.join(__dirname, 'build', 'icon.png'), show: false,
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#050505', symbolColor: '#F2EFEA', height: 44 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.on('resize', ajustar);
  win.on('focus', () => ponte.foco(true));
  win.on('blur', () => ponte.foco(false));
  win.webContents.on('did-finish-load', () => { if (!abas.length && ponte.config().aceite) novaAba(INICIO); enviarEstado(); });
}

function areaDaAba() {
  const [w, h] = win.getContentSize();
  return { x: 0, y: ALTO, width: Math.max(200, w - (painelAberto ? PAINEL : 0)), height: Math.max(100, h - ALTO) };
}
function ajustar() { for (const a of abas) a.view.setBounds(areaDaAba()); }

/* ------------------------------------------------------------ abas */

function resolverEndereco(t) {
  const s = String(t || '').trim();
  if (!s) return INICIO;
  if (s === INICIO || /^[a-z]+:\/\//i.test(s)) return s;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(s) && !/\s/.test(s)) return 'https://' + s;
  return 'https://www.google.com/search?q=' + encodeURIComponent(s);
}

function novaAba(url) {
  const view = new WebContentsView({ webPreferences: { session: ses, contextIsolation: true, sandbox: true,
    preload: path.join(__dirname, 'preload-inicio.js') } });
  view.setBackgroundColor('#050505');
  const a = { id: ++seq, view, titulo: 'Nova aba', url: '', carregando: true, icone: '' };
  abas.push(a);
  const wc = view.webContents;
  wc.setWindowOpenHandler(({ url: u }) => { novaAba(u); return { action: 'deny' }; });
  const at = () => { a.url = wc.getURL(); a.titulo = wc.getTitle() || a.titulo; enviarEstado(); };
  wc.on('page-title-updated', at);
  wc.on('did-start-loading', () => { a.carregando = true; enviarEstado(); });
  wc.on('did-stop-loading', () => { a.carregando = false; at(); });
  wc.on('did-navigate', (_e, u) => { at(); if (a === ativa) ponte.pagina(u, wc.getTitle()); });
  wc.on('did-navigate-in-page', (_e, u, principal) => { if (principal) at(); });
  wc.on('page-favicon-updated', (_e, f) => { a.icone = f[0] || ''; enviarEstado(); });
  wc.on('before-input-event', (_e, i) => atalhosTeclado(i));
  carregar(a, url);
  selecionar(a.id);
  return a;
}

function carregar(a, url) {
  const u = resolverEndereco(url);
  if (u === INICIO) { a.titulo = 'Início'; a.view.webContents.loadFile(path.join(__dirname, 'ui', 'inicio.html')); }
  else a.view.webContents.loadURL(u).catch(() => {});
}

function selecionar(id) {
  const a = abas.find((x) => x.id === id); if (!a) return;
  if (ativa && ativa !== a) win.contentView.removeChildView(ativa.view);
  ativa = a;
  win.contentView.addChildView(a.view);
  a.view.setBounds(areaDaAba());
  a.view.webContents.focus();
  ponte.pagina(a.view.webContents.getURL(), a.view.webContents.getTitle());
  enviarEstado();
}

function fechar(id) {
  const i = abas.findIndex((x) => x.id === id); if (i < 0) return;
  const [a] = abas.splice(i, 1);
  if (ativa === a) { win.contentView.removeChildView(a.view); ativa = null; }
  a.view.webContents.close();
  if (!abas.length) novaAba(INICIO); else if (!ativa) selecionar(abas[Math.min(i, abas.length - 1)].id);
  enviarEstado();
}

function atalhosTeclado(i) {
  if (i.type !== 'keyDown') return;
  const c = i.control || i.meta;
  if (c && i.key.toLowerCase() === 't') novaAba(INICIO);
  else if (c && i.key.toLowerCase() === 'w' && ativa) fechar(ativa.id);
  else if (c && i.key.toLowerCase() === 'l') win.webContents.send('nav:focar-endereco');
  else if (i.key === 'F5' && ativa) ativa.view.webContents.reload();
  else if (i.alt && i.key === 'ArrowLeft' && ativa?.view.webContents.navigationHistory.canGoBack()) ativa.view.webContents.navigationHistory.goBack();
}

function enviarEstado() {
  if (!win || win.isDestroyed()) return;
  const wc = ativa?.view.webContents;
  win.webContents.send('nav:estado', {
    versao: VERSAO, painelAberto, pessoa: ponte.config().pessoa || '', configurado: !!ponte.config().aceite,
    abas: abas.map((a) => ({ id: a.id, titulo: a.titulo, url: a.url, carregando: a.carregando, icone: a.icone, ativa: a === ativa })),
    url: wc && !wc.getURL().startsWith('file:') ? wc.getURL() : '',
    voltar: !!wc?.navigationHistory.canGoBack(), avancar: !!wc?.navigationHistory.canGoForward(),
    avisos: ponte.avisos(), naoLidos: ponte.avisos().filter((a) => !a.lido).length,
  });
}

/* ------------------------------------------------------------ aviso grande */

function mostrarAviso(av) {
  ponte.log(`aviso na tela: ${av.id}`);
  if (avisoWin && !avisoWin.isDestroyed()) { avisoWin.webContents.send('aviso:dados', av); avisoWin.focus(); return; }
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  avisoWin = new BrowserWindow({ ...area, frame: false, alwaysOnTop: true, opacity: process.platform === 'win32' ? 0.97 : 1, skipTaskbar: true, resizable: false,
    movable: false, minimizable: false, fullscreenable: false, focusable: true, backgroundColor: '#050505',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true } });
  avisoWin.setAlwaysOnTop(true, 'screen-saver');
  avisoWin.loadFile(path.join(__dirname, 'ui', 'aviso.html'));
  avisoWin.webContents.once('did-finish-load', () => avisoWin.webContents.send('aviso:dados', av));
  avisoWin.on('closed', () => { avisoWin = null; });
  if (win && !win.isDestroyed()) win.flashFrame(true);
}

/* ------------------------------------------------------------ IPC */

ipcMain.handle('nav:nova', (_e, url) => { novaAba(url || INICIO); });
ipcMain.handle('nav:fechar', (_e, id) => fechar(id));
ipcMain.handle('nav:selecionar', (_e, id) => selecionar(id));
ipcMain.handle('nav:ir', (_e, url) => { if (ativa) carregar(ativa, url); else novaAba(url); });
ipcMain.handle('nav:voltar', () => ativa?.view.webContents.navigationHistory.goBack());
ipcMain.handle('nav:avancar', () => ativa?.view.webContents.navigationHistory.goForward());
ipcMain.handle('nav:recarregar', () => ativa?.view.webContents.reload());
ipcMain.handle('nav:painel', (_e, abrir) => { painelAberto = abrir === undefined ? !painelAberto : !!abrir; ajustar(); enviarEstado(); });
ipcMain.handle('nav:configurar', (_e, pessoa) => { ponte.configurar(pessoa); if (!abas.length) novaAba(INICIO); enviarEstado(); });
ipcMain.handle('nav:estado', () => enviarEstado());
ipcMain.handle('nav:externo', (_e, url) => { if (/^https?:\/\//.test(url || '')) shell.openExternal(url); });
ipcMain.handle('aviso:lido', (_e, id) => { ponte.marcarLido(id); enviarEstado(); const prox = ponte.proximoUrgente(); if (prox) mostrarAviso(prox); else avisoWin?.close(); });
ipcMain.handle('aviso:abrir', (_e, id) => { const av = ponte.avisos().find((a) => a.id === id); if (av?.link) novaAba(av.link); ponte.marcarLido(id); avisoWin?.close(); enviarEstado(); win.show(); win.focus(); });
ipcMain.handle('inicio:dados', () => ({ pessoa: ponte.config().pessoa || '', naoLidos: ponte.avisos().filter((a) => !a.lido).slice(0, 4) }));

/* ------------------------------------------------------------ início */

app.whenReady().then(() => {
  criar();
  // Avisos: confere a pasta a cada 15 s; aviso novo abre grande na tela (até a pessoa clicar em "Entendi").
  ponte.aoChegarAviso((av) => { enviarEstado(); if (win.webContents.isLoading()) win.webContents.once('did-finish-load', () => mostrarAviso(av)); else mostrarAviso(av); });
  ponte.iniciar({ versao: VERSAO, ocioso: () => powerMonitor.getSystemIdleTime() });
  if (process.platform === 'win32' && !process.env.NAV_TESTE) app.setLoginItemSettings({ openAtLogin: true });
});
app.on('second-instance', () => { if (win) { win.restore(); win.focus(); } });
app.on('window-all-closed', () => { ponte.parar(); app.quit(); });
process.on('uncaughtException', (e) => ponte.log('erro solto: ' + (e?.stack || e)));

module.exports = { resolverEndereco };
