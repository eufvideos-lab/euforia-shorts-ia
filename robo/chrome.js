// Chrome de verdade com perfil só do robô (%LOCALAPPDATA%\EuforiaRobo\chrome-perfil). Não mistura com o Chrome pessoal.
// O Chrome 136+ não deixa controlar o perfil padrão; por isso o perfil é uma pasta própria.
//
// 0.5.0 (22/12/2026): o Chrome do robô é UM só e fica aberto o tempo todo com a porta de controle.
//  - "Logar conta" abre uma janela do MESMO Chrome no Studio (não fecha nem abre outro). Antes, o login abria um Chrome
//    sem porta; fechado no X ele seguia rodando escondido e prendia o perfil, e o robô não conseguia abrir o dele.
//  - Nunca finaliza o Chrome à força enquanto há chance de login novo sem gravar: fechar é pelo próprio Chrome
//    (Browser.close), que grava os cookies. Matar o processo logo depois do login derrubou as 5 contas em 22/12.
//  - "Continuar rodando em segundo plano" desligado no perfil: fechar no X fecha de verdade.
//  - A conexão de controle é reaproveitada entre tarefas (antes abria uma nova a cada pedido e nunca fechava).
// ROBO_LOGIN_SEM_PORTA=1 volta ao login antigo (Chrome sem porta), caso o Google implique com o login.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');

const PORTA = Number(process.env.ROBO_PORTA || 9333);
const PERFIL = process.env.ROBO_PERFIL || path.join(process.env.LOCALAPPDATA || os.homedir(), 'EuforiaRobo', 'chrome-perfil');
const STUDIO = 'https://studio.youtube.com';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let log = (m) => console.log(m);
function aoLogar(fn) { log = fn; }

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

const base = () => ['--user-data-dir=' + PERFIL, '--no-first-run', '--no-default-browser-check', '--disable-features=Translate', '--window-size=1700,1100',
  // 12/12: a janela do robô fica minimizada; estes flags evitam que o Chrome "congele" a aba minimizada (upload, cliques e prints seguem normais).
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-features=CalculateNativeWinOcclusion', ...(process.env.ROBO_HEADLESS ? ['--headless=new', '--no-sandbox'] : [])];
const comPorta = () => [`--remote-debugging-port=${PORTA}`, '--remote-debugging-address=127.0.0.1'];

/** Desliga "Continuar executando apps em segundo plano" no perfil do robô (só com o Chrome dele fechado). */
function desligarSegundoPlano() {
  const arq = path.join(PERFIL, 'Local State');
  try {
    if (!fs.existsSync(arq)) return;
    const j = JSON.parse(fs.readFileSync(arq, 'utf8'));
    if (j.background_mode && j.background_mode.enabled === false) return;
    j.background_mode = { ...(j.background_mode || {}), enabled: false };
    fs.writeFileSync(arq, JSON.stringify(j));
    log('  · Chrome do robô: "continuar em segundo plano" desligado');
  } catch (e) { log(`  ! não consegui ajustar o Local State do perfil: ${e.message}`); }
}

async function portaViva() {
  try { const r = await fetch(`http://127.0.0.1:${PORTA}/json/version`, { signal: AbortSignal.timeout(3000) }); return r.ok; } catch { return false; }
}

/** Abas abertas no Chrome do robô, sem conectar o controle (só lê a lista da porta). */
async function abas() {
  try { const r = await fetch(`http://127.0.0.1:${PORTA}/json/list`, { signal: AbortSignal.timeout(3000) }); return r.ok ? (await r.json()).filter((t) => t.type === 'page') : []; } catch { return []; }
}

/** PIDs dos chrome.exe principais que usam o perfil do robô (Windows). */
function processosDoPerfil() {
  if (process.platform !== 'win32') { // Linux/Mac: usado nos testes
    return new Promise((res) => execFile('ps', ['-eo', 'pid=,args='], (_e, out) => res(String(out || '').split('\n')
      .filter((l) => l.includes('--user-data-dir=' + PERFIL) && !l.includes('--type=')).map((l) => Number(l.trim().split(/\s+/)[0])).filter(Boolean))));
  }
  const alvo = PERFIL.toLowerCase().replace(/'/g, "''");
  const ps = `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.ToLower().Contains('${alvo}') -and $_.CommandLine -notmatch '--type=' } | ForEach-Object { $_.ProcessId }`;
  return new Promise((res) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 30000, windowsHide: true },
    (_e, out) => res(String(out || '').split(/\s+/).map(Number).filter(Boolean))));
}
const taskkill = (args) => new Promise((res) => {
  if (process.platform !== 'win32') { try { process.kill(Number(args[1]), args.includes('/F') ? 'SIGKILL' : 'SIGTERM'); } catch {} return res(); }
  execFile('taskkill.exe', args, { timeout: 20000, windowsHide: true }, () => res());
});

let loginDesde = 0;
let abertoEm = 0; // quando ESTE app abriu o Chrome (0 = já estava aberto quando o app subiu) // quando a janela de login foi aberta (para não fechar nada logo depois de um login)

/** Chrome do perfil rodando SEM a porta (o caso que prendia o robô): pede para fechar com calma; força só se não houver login recente. */
async function liberarPerfil() {
  let pids = await processosDoPerfil();
  if (!pids.length) return true;
  log(`  · Chrome do robô aberto sem controle (pid ${pids.join(', ')}): pedindo para fechar`);
  for (const p of pids) await taskkill(['/PID', String(p)]); // sem /F: o Windows pede para fechar e o Chrome grava os cookies
  for (let i = 0; i < 20 && pids.length; i++) { await espera(1000); pids = await processosDoPerfil(); }
  if (!pids.length) return true;
  // Janela fechada no X com "segundo plano" ligado: não há janela para receber o pedido. O Chrome grava cookies a cada ~30 s,
  // então só força quando o último login tem mais de 3 min (ou não houve login nesta sessão do app).
  const desdeLogin = loginDesde ? Date.now() - loginDesde : Infinity;
  if (desdeLogin < 3 * 60e3) { log('  ! Chrome do robô preso logo após um login: espero 3 min antes de fechar'); return false; }
  log('  · Chrome do robô seguia preso: finalizando (login gravado há mais de 3 min)');
  for (const p of pids) await taskkill(['/PID', String(p), '/T', '/F']);
  await espera(3000);
  return !(await processosDoPerfil()).length;
}

/** Garante o Chrome do robô aberto com a porta de controle. `url` abre essa página (visível) em vez de about:blank. */
async function abrir(url) {
  if (await portaViva()) return true;
  if (!(await liberarPerfil())) throw new Error('o Chrome do robô está preso logo após um login; tento de novo em instantes');
  fs.mkdirSync(PERFIL, { recursive: true });
  desligarSegundoPlano();
  // detached: o Chrome sobrevive a um reinício do app e o robô reaproveita a sessão (sem abrir e fechar Chrome).
  const p = spawn(chromeExe(), [...base(), ...comPorta(), url || 'about:blank'], { detached: true, stdio: 'ignore' });
  p.unref();
  for (let i = 0; i < 60 && !(await portaViva()); i++) await espera(500);
  if (!(await portaViva())) throw new Error('o Chrome do robô não abriu a porta de controle em 30 s');
  abertoEm = Date.now();
  log('  · Chrome do robô aberto');
  return true;
}

let conexao = null;

/** Conecta (ou reaproveita a conexão) ao Chrome do robô e devolve o browser do playwright-core. */
async function conectar() {
  if (conexao && conexao.browser.isConnected() && (await portaViva())) return conexao;
  await desconectar();
  await abrir();
  const { chromium } = require('playwright-core');
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORTA}`, { timeout: 30000 });
  const ctx = browser.contexts()[0] || (await browser.newContext());
  conexao = { browser, ctx };
  browser.on('disconnected', () => { if (conexao && conexao.browser === browser) conexao = null; });
  return conexao;
}

/** Solta a conexão de controle sem fechar o Chrome (o Chrome segue aberto com o login). */
async function desconectar() {
  const c = conexao; conexao = null;
  if (!c) return;
  // Em connectOverCDP, close() só fecha a conexão de controle; o Chrome e as abas dele continuam.
  try { await Promise.race([c.browser.close(), espera(10000)]); } catch {}
}

/** 12/12 (Henrique): a janela do robô não aparece na frente; minimiza pelo CDP. ROBO_VISIVEL=1 mantém visível. */
async function janela(page, estado) {
  if (estado === 'minimized' && (process.env.ROBO_VISIVEL || process.env.ROBO_HEADLESS || process.env.ROBO_STUDIO)) return;
  try {
    const cdp = await page.context().newCDPSession(page);
    const { windowId } = await cdp.send('Browser.getWindowForTarget');
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: estado } });
    await cdp.detach().catch(() => {});
  } catch {}
}
const minimizar = (page) => janela(page, 'minimized');

/** "Logar conta": mostra o Studio no MESMO Chrome do robô, numa janela visível. O robô fica pausado enquanto isso. */
async function abrirParaLogin() {
  loginDesde = Date.now();
  if (process.env.ROBO_LOGIN_SEM_PORTA) { // modo antigo, só se o Google recusar o login com a porta aberta
    await fecharGracioso();
    if (!(await liberarPerfil())) throw new Error('o Chrome do robô ainda está fechando; tente de novo em 1 min');
    desligarSegundoPlano();
    spawn(chromeExe(), [...base(), STUDIO], { detached: true, stdio: 'ignore' }).unref();
    return 'sem-porta';
  }
  if (!(await portaViva())) { await abrir(STUDIO); return 'aberto'; }
  // Já aberto (minimizado): abre uma aba no Studio e traz a janela para a frente; depois solta o controle.
  const { ctx } = await conectar();
  const page = await ctx.newPage();
  await page.goto(STUDIO, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  await janela(page, 'normal');
  await page.bringToFront().catch(() => {});
  await desconectar();
  return 'janela';
}

/** O login está bom? Olha as abas sem conectar: alguma no Studio e nenhuma na tela de login do Google. */
async function loginNaTela() {
  const a = await abas();
  const studio = a.some((t) => /^https:\/\/studio\.youtube\.com\//.test(t.url));
  const tela = a.some((t) => /accounts\.google\.com|ServiceLogin|signin/i.test(t.url));
  return { studio, tela, abas: a.length };
}

/** Fecha o Chrome do robô do jeito certo (o Chrome grava cookies e sessão antes de sair). */
async function fecharGracioso() {
  if (!(await portaViva())) return;
  try {
    const { browser } = await conectar();
    const s = await browser.newBrowserCDPSession();
    await s.send('Browser.close').catch(() => {});
  } catch {}
  conexao = null; abertoEm = 0;
  for (let i = 0; i < 30 && (await portaViva()); i++) await espera(500);
}

// Compatibilidade com quem chamava a versão antiga.
const fecharRobo = () => fecharGracioso();

/** Há quanto tempo o Chrome do robô está aberto (ms). Se já estava aberto quando o app subiu, conta desde o 1º uso. */
function idadeChrome() { if (!abertoEm) abertoEm = Date.now(); return Date.now() - abertoEm; }

module.exports = { idadeChrome, abrir, abrirParaLogin, conectar, desconectar, minimizar, janela, loginNaTela, portaViva, fecharGracioso, fecharRobo, liberarPerfil, processosDoPerfil, aoLogar, PERFIL, PORTA };
