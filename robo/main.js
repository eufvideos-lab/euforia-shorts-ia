// Euforia Robô: janela pequena que mostra o que o robô está fazendo. Abre com o Windows e fica rodando.
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

// Cópia "só redes" (24/12/2026): um app à parte (Euforia Robô Redes) para testar TikTok, Instagram e LinkedIn sem tocar no
// robô do YouTube que está rodando. Liga com o arquivo so-redes.txt ao lado do main.js (o instalador põe) ou ROBO_SO_REDES=1.
// Fila própria e local (Documentos\Euforia Robo Redes), dados do app próprios, não abre com o Windows, nunca abre o Chrome do YouTube.
const SO_REDES = !!(process.env.ROBO_SO_REDES || fs.existsSync(path.join(__dirname, 'so-redes.txt')));
if (SO_REDES) {
  process.env.ROBO_SO_REDES = '1';
  const pasta = path.join(app.getPath('documents'), 'Euforia Robo Redes');
  fs.mkdirSync(pasta, { recursive: true });
  process.env.ROBO_PASTA = pasta;
  app.setName('Euforia Robô Redes');
  app.setPath('userData', path.join(app.getPath('appData'), 'euforia-robo-redes'));
}
const { Robo } = require('./robo');
const chrome = require('./chrome');

if (!app.requestSingleInstanceLock()) app.quit();
let win, robo;

function criar() {
  win = new BrowserWindow({
    width: 780, height: 760, minWidth: 680, minHeight: 600, title: SO_REDES ? 'Euforia Robô · Redes' : 'Euforia Robô', backgroundColor: '#050505', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.on('close', (e) => { if (!app.sair) { e.preventDefault(); win.minimize(); } }); // fechar = minimizar; o robô segue
}

app.whenReady().then(() => {
  if (process.platform === 'win32' && !SO_REDES) app.setLoginItemSettings({ openAtLogin: true });
  criar();
  robo = new Robo((est) => win?.webContents.send('robo:estado', est));
  robo.iniciar();
});
app.on('second-instance', () => { if (win) { win.restore(); win.focus(); } });

ipcMain.handle('robo:estado', () => robo.estado());
ipcMain.handle('robo:ligar', (_e, on) => {
  robo.ligado = !!on;
  if (on) robo.login = 'ok'; // Ligar à mão: se o login ainda estiver fora, a primeira tarefa pausa de novo
  robo.log(on ? '▶ robô ligado' : '⏸ robô pausado');
  return robo.estado();
});
ipcMain.handle('robo:logar', async () => {
  if (SO_REDES) return robo.estado(); await robo.abrirLogin(); return robo.estado(); });
ipcMain.handle('robo:conferir', (_e, canal) => robo.pedir({ tipo: 'conferir', canal: String(canal || '').trim(), cliente: 'teste manual' }));
// Redes (TikTok, Instagram, LinkedIn): "Logar conta da rede" e "Conferir" viram pedidos na fila como os do n8n.
ipcMain.handle('robo:rede', (_e, rede, acao, conta) => {
  if (!['tiktok', 'instagram', 'linkedin'].includes(rede) || !['logar', 'conferir'].includes(acao)) return null;
  return robo.pedir({ tipo: `${rede}_${acao}`, conta: String(conta || '').trim(), cliente: 'pedido pela janela' });
});
ipcMain.handle('robo:pasta', () => shell.openPath(robo.raiz));
// "Fechar de vez": espera a tarefa em andamento (até 2 min) e fecha o Chrome do robô do jeito certo, sem matar processo.
ipcMain.handle('robo:sair', async () => {
  app.sair = true; robo.ligado = false; robo.parar();
  for (let i = 0; i < 120 && robo.ocupado; i++) await new Promise((r) => setTimeout(r, 1000));
  if (!SO_REDES) { try { await chrome.fecharGracioso(); } catch {} }
  try { await require('./navegador').fecharTodos(); } catch {} // Chrome das contas de rede, também pelo próprio Chrome
  app.quit();
});

// Um erro solto não derruba o robô: vai para o robo.log e ele segue.
process.on('uncaughtException', (e) => { try { robo?.log('erro solto: ' + (e?.stack || e)); } catch {} });
process.on('unhandledRejection', (e) => { try { robo?.log('erro solto (promessa): ' + (e?.message || e)); } catch {} });
