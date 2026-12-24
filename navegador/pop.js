// Pop-up pequeno no canto da tela quando chega mensagem num site aberto no Cronos (Discord, WhatsApp...).
// O texto só passa pela tela: não é gravado no registro de uso nem em lugar nenhum.
const { BrowserWindow, screen } = require('electron');
const path = require('node:path');
const LARGO = 380;
let w = null, pronta = null, janela = () => null;

function criar() {
  w = new BrowserWindow({ width: LARGO, height: 100, frame: false, show: false, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, alwaysOnTop: true, focusable: false, transparent: true, hasShadow: false, title: 'Euforia Cronos',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true } });
  w.setAlwaysOnTop(true, 'pop-up-menu');
  pronta = w.loadFile(path.join(__dirname, 'ui', 'pop.html'));
  w.on('closed', () => { w = pronta = null; });
}
async function mostrar(d) { if (!w) criar(); await pronta; if (w) w.webContents.send('pop:novo', d); }
function tirar(chave) { if (w) w.webContents.send('pop:tirar', chave); }
/** A própria página diz a altura que precisa; 0 = acabou. */
function altura(h) {
  if (!w) return;
  if (!h) return w.hide();
  const a = screen.getDisplayMatching((janela() || w).getBounds()).workArea, alto = Math.min(a.height - 20, Math.ceil(h));
  w.setBounds({ x: a.x + a.width - LARGO - 8, y: a.y + a.height - alto - 8, width: LARGO, height: alto });
  if (!w.isVisible()) w.showInactive();
}
module.exports = { iniciar: (f) => { janela = f; }, mostrar, tirar, altura, fechar: () => { if (w && !w.isDestroyed()) w.destroy(); } };
