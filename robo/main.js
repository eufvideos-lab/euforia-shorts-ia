// Euforia Robô: janela pequena que mostra o que o robô está fazendo. Abre com o Windows e fica rodando.
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const { Robo } = require('./robo');
const chrome = require('./chrome');

if (!app.requestSingleInstanceLock()) app.quit();
let win, robo;

function criar() {
  win = new BrowserWindow({
    width: 760, height: 620, title: 'Euforia Robô', backgroundColor: '#050505', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.on('close', (e) => { if (!app.sair) { e.preventDefault(); win.minimize(); } }); // fechar = minimizar; o robô segue
}

app.whenReady().then(() => {
  if (process.platform === 'win32') app.setLoginItemSettings({ openAtLogin: true });
  criar();
  robo = new Robo((est) => win?.webContents.send('robo:estado', est));
  robo.iniciar();
});
app.on('second-instance', () => { if (win) { win.restore(); win.focus(); } });

ipcMain.handle('robo:estado', () => robo.estado());
ipcMain.handle('robo:ligar', (_e, on) => { robo.ligado = !!on; robo.log(on ? '▶ robô ligado' : '⏸ robô pausado'); return robo.estado(); });
ipcMain.handle('robo:logar', () => {
  robo.ligado = false;
  chrome.abrirParaLogin();
  robo.log('Chrome do robô aberto para login. Entre com a conta Editor, feche o Chrome e clique em Ligar.');
  return robo.estado();
});
ipcMain.handle('robo:conferir', (_e, canal) => robo.pedir({ tipo: 'conferir', canal: String(canal || '').trim(), cliente: 'teste manual' }));
ipcMain.handle('robo:pasta', () => shell.openPath(robo.raiz));
ipcMain.handle('robo:sair', () => { app.sair = true; chrome.fecharRobo(); app.quit(); });
