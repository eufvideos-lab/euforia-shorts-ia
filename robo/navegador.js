// Navegador Euforia (23/12/2026, ideia do Henrique): o "nosso navegador" para as redes sociais dos clientes.
//
// É o Chrome de verdade do PC, mas com UM perfil só para cada conta de cada rede (TikTok, Instagram, LinkedIn).
// A pessoa loga UMA vez (cliente lê o QR code ou digita a senha dele na janela); o perfil guarda o login e fica logado
// até alguém deslogar. O robô nunca vê nem guarda senha. Nada de plataforma paga, nada de API de terceiro.
//
// Por que no PC e não num servidor na nuvem: TikTok, Instagram, LinkedIn e Google desconfiam de login vindo de IP de
// servidor (datacenter) e pedem verificação ou bloqueiam a conta. O PC tem internet de casa/escritório, igual a uma
// pessoa. O mesmo código roda num PC dedicado (mini PC no escritório) quando houver.
//
// Lições da 0.5.0 (YouTube) que valem aqui:
//  - Todo Chrome de conta abre SEMPRE com a porta de controle, inclusive no login (Chrome sem porta prendia o perfil).
//  - Nunca finaliza o Chrome à força: fecha pelo próprio Chrome (Browser.close), que grava os cookies.
//    Matar o processo logo depois do login derrubou as 5 contas do YouTube em 22/12.
//  - "Continuar em segundo plano" desligado em cada perfil: fechar no X fecha de verdade.
//
// Onde fica: %LOCALAPPDATA%\EuforiaRobo\redes\<rede>\<conta>\ (perfil) e redes\contas.json (porta e situação de cada
// conta). Cópia sem nada sigiloso em ROBO\redes-contas.json, para o painel e o n8n verem quem está logado.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');

const RAIZ = process.env.ROBO_REDES || path.join(process.env.LOCALAPPDATA || os.homedir(), 'EuforiaRobo', 'redes');
const PORTA_INICIAL = Number(process.env.ROBO_PORTA_REDES || 9340); // YouTube usa 9333; 9340 a 9399 são das contas
const PORTA_FINAL = PORTA_INICIAL + 59;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let log = (m) => console.log(m);
function aoLogar(fn) { log = fn; }

const slug = (conta) => String(conta || '').trim().replace(/^@/, '').replace(/^https?:\/\/[^/]+\//, '').replace(/^in\//, '').replace(/\/+$/, '').toLowerCase();
const chave = (rede, conta) => `${rede}:${slug(conta)}`;
const pastaPerfil = (rede, conta) => path.join(RAIZ, rede, slug(conta).replace(/[^\w.-]/g, '_'));

/* ------------------------------------------------------------ registro das contas */

const arqRegistro = () => path.join(RAIZ, 'contas.json');
function registro() { try { return JSON.parse(fs.readFileSync(arqRegistro(), 'utf8')); } catch { return {}; } }
let espelho = null; // pasta ROBO do Drive (definida pelo robô)
function espelharEm(pasta) { espelho = pasta; }
function salvarRegistro(r) {
  fs.mkdirSync(RAIZ, { recursive: true });
  fs.writeFileSync(arqRegistro(), JSON.stringify(r, null, 2));
  if (espelho) { // sem perfil local nem porta: só rede, conta, situação e datas
    const pub = Object.values(r).map(({ rede, conta, situacao, usuario, logado_em, conferido_em, ultimo_post, erro }) => ({ rede, conta, situacao, usuario, logado_em, conferido_em, ultimo_post, erro }));
    try { fs.writeFileSync(path.join(espelho, 'redes-contas.json'), JSON.stringify(pub, null, 2)); } catch {}
  }
}
/** Dados da conta (cria com porta livre na primeira vez). */
function conta(rede, nome) {
  const r = registro(); const k = chave(rede, nome);
  if (!r[k]) {
    const usadas = new Set(Object.values(r).map((c) => c.porta));
    let p = PORTA_INICIAL; while (usadas.has(p) && p <= PORTA_FINAL) p++;
    if (p > PORTA_FINAL) throw new Error('o robô já tem 60 contas de redes; liberar alguma antes');
    r[k] = { rede, conta: '@' + slug(nome), porta: p, perfil: pastaPerfil(rede, nome), situacao: 'nunca_logou', criado_em: new Date().toISOString() };
    salvarRegistro(r);
  }
  return r[k];
}
function marcar(rede, nome, dados) {
  const r = registro(); const k = chave(rede, nome);
  if (!r[k]) return;
  r[k] = { ...r[k], ...dados };
  salvarRegistro(r);
}
const listar = () => Object.values(registro());

/* ------------------------------------------------------------ Chrome de cada conta */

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

const flags = (c, visivel) => ['--user-data-dir=' + c.perfil, `--remote-debugging-port=${c.porta}`, '--remote-debugging-address=127.0.0.1',
  '--no-first-run', '--no-default-browser-check', '--disable-features=Translate,CalculateNativeWinOcclusion', '--lang=pt-BR', '--window-size=1500,1000',
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
  ...(visivel ? [] : ['--start-minimized']),
  ...(process.env.ROBO_HEADLESS ? ['--headless=new', '--no-sandbox'] : [])];

/** Ajusta o perfil antes de abrir (Chrome fechado): sem "segundo plano" e reabrindo a sessão (cookies de sessão ficam). */
function prepararPerfil(c) {
  fs.mkdirSync(path.join(c.perfil, 'Default'), { recursive: true });
  const ler = (a) => { try { return JSON.parse(fs.readFileSync(a, 'utf8')); } catch { return {}; } };
  try {
    const ls = path.join(c.perfil, 'Local State'); const j = ler(ls);
    if (!(j.background_mode && j.background_mode.enabled === false)) { j.background_mode = { ...(j.background_mode || {}), enabled: false }; fs.writeFileSync(ls, JSON.stringify(j)); }
    const pf = path.join(c.perfil, 'Default', 'Preferences'); const p = ler(pf);
    if (!(p.session && p.session.restore_on_startup === 1)) { p.session = { ...(p.session || {}), restore_on_startup: 1 }; fs.writeFileSync(pf, JSON.stringify(p)); }
  } catch (e) { log(`  ! não ajustei o perfil ${c.conta}: ${e.message}`); }
}

async function portaViva(porta) {
  try { const r = await fetch(`http://127.0.0.1:${porta}/json/version`, { signal: AbortSignal.timeout(3000) }); return r.ok; } catch { return false; }
}
async function abas(porta) {
  try { const r = await fetch(`http://127.0.0.1:${porta}/json/list`, { signal: AbortSignal.timeout(3000) }); return r.ok ? (await r.json()).filter((t) => t.type === 'page') : []; } catch { return []; }
}

/** chrome.exe principais usando o perfil desta conta (para achar um Chrome sem porta prendendo o perfil). */
function processosDoPerfil(c) {
  if (process.platform !== 'win32') {
    return new Promise((res) => execFile('ps', ['-eo', 'pid=,args='], (_e, out) => res(String(out || '').split('\n')
      .filter((l) => l.includes('--user-data-dir=' + c.perfil + ' ') && !l.includes('--type=')).map((l) => Number(l.trim().split(/\s+/)[0])).filter(Boolean))));
  }
  const alvo = c.perfil.toLowerCase().replace(/'/g, "''");
  const ps = `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.ToLower().Contains('${alvo}') -and $_.CommandLine -notmatch '--type=' } | ForEach-Object { $_.ProcessId }`;
  return new Promise((res) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 30000, windowsHide: true },
    (_e, out) => res(String(out || '').split(/\s+/).map(Number).filter(Boolean))));
}

const abertos = new Map(); // chave → { browser, ctx, desde, visivel }

/** Abre (ou reaproveita) o Chrome da conta com a porta de controle. visivel=true para login. */
async function abrir(rede, nome, { url, visivel } = {}) {
  const c = conta(rede, nome);
  if (!(await portaViva(c.porta))) {
    const presos = await processosDoPerfil(c);
    if (presos.length) {
      // Nunca força: pede para fechar com calma (sem /F); se não fechar, a tarefa volta e tenta mais tarde.
      log(`  · Chrome da conta ${c.conta} aberto sem controle (pid ${presos.join(', ')}): pedindo para fechar`);
      for (const p of presos) await new Promise((r) => (process.platform === 'win32'
        ? execFile('taskkill.exe', ['/PID', String(p)], { timeout: 20000, windowsHide: true }, () => r())
        : (() => { try { process.kill(p, 'SIGTERM'); } catch {} r(); })()));
      for (let i = 0; i < 20 && (await processosDoPerfil(c)).length; i++) await espera(1000);
      if ((await processosDoPerfil(c)).length) throw new Error(`PERFIL_OCUPADO: a janela da conta ${c.conta} está aberta fora do robô; fechar no X e pedir de novo`);
    }
    prepararPerfil(c);
    spawn(chromeExe(), [...flags(c, visivel), url || 'about:blank'], { detached: true, stdio: 'ignore' }).unref();
    for (let i = 0; i < 60 && !(await portaViva(c.porta)); i++) await espera(500);
    if (!(await portaViva(c.porta))) throw new Error(`o Chrome da conta ${c.conta} não abriu a porta de controle em 30 s`);
    log(`  · Chrome da conta ${c.conta} aberto`);
  }
  const k = chave(rede, nome);
  let a = abertos.get(k);
  if (!a || !a.browser.isConnected()) {
    const { chromium } = require('playwright-core');
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${c.porta}`, { timeout: 30000 });
    a = { browser, ctx: browser.contexts()[0] || (await browser.newContext()), desde: Date.now() };
    browser.on('disconnected', () => { if (abertos.get(k) === a) abertos.delete(k); });
    abertos.set(k, a);
  }
  a.usado = Date.now();
  return { ...a, conta: c };
}

/** Fecha o Chrome da conta do jeito certo (o Chrome grava cookies e sessão antes de sair). Nunca mata processo. */
async function fechar(rede, nome) {
  const c = registro()[chave(rede, nome)];
  if (!c) return;
  const k = chave(rede, nome);
  if (await portaViva(c.porta)) {
    try {
      let a = abertos.get(k);
      if (!a || !a.browser.isConnected()) { const { chromium } = require('playwright-core'); a = { browser: await chromium.connectOverCDP(`http://127.0.0.1:${c.porta}`, { timeout: 15000 }) }; }
      const s = await a.browser.newBrowserCDPSession();
      await s.send('Browser.close').catch(() => {});
    } catch {}
    for (let i = 0; i < 30 && (await portaViva(c.porta)); i++) await espera(500);
  }
  abertos.delete(k);
}

/** Minimiza a janela (o robô trabalha sem aparecer na frente). ROBO_VISIVEL=1 deixa visível. */
async function janela(page, estado) {
  if (estado === 'minimized' && (process.env.ROBO_VISIVEL || process.env.ROBO_HEADLESS)) return;
  try {
    const cdp = await page.context().newCDPSession(page);
    const { windowId } = await cdp.send('Browser.getWindowForTarget');
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: estado } });
    await cdp.detach().catch(() => {});
  } catch {}
}

/** Fecha o que ficou aberto e parado há mais de `min` minutos (janela de login esquecida conta só depois de 30 min). */
async function fecharParados(min = 10) {
  for (const [k, a] of [...abertos]) {
    const lim = (a.login ? 30 : min) * 60e3;
    if (Date.now() - (a.usado || a.desde) > lim) { const [rede, nome] = k.split(':'); log(`  · fechando o Chrome parado da conta @${nome} (${rede})`); await fechar(rede, nome); }
  }
}

async function fecharTodos() { for (const k of [...abertos.keys()]) { const [rede, nome] = k.split(':'); await fechar(rede, nome); } }

module.exports = { abrir, fechar, fecharTodos, fecharParados, janela, abas, portaViva, conta, marcar, listar, registro, espelharEm, aoLogar, slug, chave, pastaPerfil, abertos, RAIZ };
