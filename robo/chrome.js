// Chrome de verdade com perfil só do robô. Login: o Henrique entra uma vez com o Chrome aberto NORMAL (sem controle),
// então o Google vê um Chrome comum. Depois o robô abre o mesmo perfil com a porta de controle (CDP) e usa a sessão.
// O Chrome 136+ não deixa controlar o perfil padrão; por isso o perfil é uma pasta própria (e não mistura com o seu).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const PORTA = Number(process.env.ROBO_PORTA || 9333);
const PERFIL = process.env.ROBO_PERFIL || path.join(process.env.LOCALAPPDATA || os.homedir(), 'EuforiaRobo', 'chrome-perfil');

function chromeExe() {
  if (process.env.ROBO_CHROME) return process.env.ROBO_CHROME;
  const c = [
    path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    '/usr/bin/google-chrome', '/opt/pw-browsers/chromium', '/usr/bin/chromium',
  ];
  const achado = c.find((p) => p && fs.existsSync(p));
  if (!achado) throw new Error('Google Chrome não encontrado no PC (instalar o Chrome)');
  return achado;
}

let proc = null;
const base = () => ['--user-data-dir=' + PERFIL, '--no-first-run', '--no-default-browser-check', '--disable-features=Translate', '--window-size=1700,1100',
  // 12/12: a janela do robô fica minimizada; estes flags evitam que o Chrome "congele" a aba minimizada (upload, cliques e prints seguem normais).
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-features=CalculateNativeWinOcclusion', ...(process.env.ROBO_HEADLESS ? ['--headless=new', '--no-sandbox'] : [])];

/** Abre o Chrome do robô sem controle, para logar a conta Editor. */
function abrirParaLogin() {
  fecharRobo();
  fs.mkdirSync(PERFIL, { recursive: true });
  return spawn(chromeExe(), [...base(), 'https://studio.youtube.com'], { detached: true, stdio: 'ignore' });
}

async function portaViva() {
  try { const r = await fetch(`http://127.0.0.1:${PORTA}/json/version`); return r.ok; } catch { return false; }
}

/** Abre (ou reaproveita) o Chrome do robô com a porta de controle e devolve o browser do playwright-core. */
async function conectar() {
  const { chromium } = require('playwright-core');
  if (!(await portaViva())) {
    fs.mkdirSync(PERFIL, { recursive: true });
    proc = spawn(chromeExe(), [...base(), `--remote-debugging-port=${PORTA}`, '--remote-debugging-address=127.0.0.1', 'about:blank'], { stdio: 'ignore' });
    for (let i = 0; i < 40 && !(await portaViva()); i++) await new Promise((r) => setTimeout(r, 500));
    if (!(await portaViva())) throw new Error('o Chrome do robô não abriu (feche janelas do Chrome do robô abertas para login e tente de novo)');
  }
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORTA}`);
  const ctx = browser.contexts()[0] || (await browser.newContext());
  return { browser, ctx };
}

/** 12/12 (Henrique): a janela do robô não aparece na frente; minimiza pelo CDP. ROBO_VISIVEL=1 mantém visível (para olhar o que ele faz). */
async function minimizar(page) {
  if (process.env.ROBO_VISIVEL || process.env.ROBO_HEADLESS || process.env.ROBO_STUDIO) return;
  try {
    const cdp = await page.context().newCDPSession(page);
    const { windowId } = await cdp.send('Browser.getWindowForTarget');
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
    await cdp.detach().catch(() => {});
  } catch {}
}

function fecharRobo() { if (proc && !proc.killed) { try { proc.kill(); } catch {} } proc = null; }

module.exports = { abrirParaLogin, conectar, minimizar, fecharRobo, PERFIL, PORTA };
