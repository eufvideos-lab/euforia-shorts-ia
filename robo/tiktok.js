// Robô do TikTok (11/12/2026, pedido do Henrique): posta e agenda vídeos no TikTok dos clientes pelo TikTok Studio web.
//
// Por que navegador e não a API oficial: a Content Posting API só publica como "Somente eu" (e exige a conta PRIVADA)
// até o app passar na auditoria do TikTok, e no máximo 5 contas por dia. O navegador posta igual a uma pessoa.
//
// Diferença para o YouTube: o TikTok não tem cargo de "Editor". Cada conta de cliente é logada UMA vez num Chrome só dela
// (perfil próprio em %LOCALAPPDATA%\EuforiaRobo\tiktok\<conta>), de preferência pelo QR code lido no celular do cliente.
// O robô nunca vê nem guarda senha. Se a sessão cair, a tarefa volta com SEM_LOGIN_TIKTOK e a conta precisa logar de novo.
//
// Pedidos (ROBO\fila\<id>.json):
//   {"tipo":"tiktok_logar","conta":"@usuario"}                   abre o Chrome da conta na tela de login (pessoa loga)
//   {"tipo":"tiktok_conferir","conta":"@usuario"}                confere se a conta está logada e é a certa
//   {"tipo":"tiktok_publicar","conta":"@usuario","cliente":"Nome","video":"G:\\...\\short.mp4" ou "@drive:...",
//    "legenda":"texto #hashtag","visibilidade":"publico|amigos|privado","quando":"2026-12-12T18:00:00-03:00",
//    "comentarios":true,"dueto":false,"costura":false,"simular":false}
//   - sem "quando" (ou no passado): publica na hora.
//   - "quando" entre 16 min e 10 dias: agenda no próprio TikTok (o PC pode desligar depois).
//   - "quando" além de 10 dias, ou "segurar": true: o pedido espera na fila e o robô publica na hora marcada
//     (o PC precisa estar ligado nessa hora).
//   - "simular": true faz tudo (envia, preenche, agenda) e para antes de Publicar; nada vai ao ar.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');

const BASE = process.env.ROBO_TIKTOK || 'https://www.tiktok.com';
const PORTA = Number(process.env.ROBO_PORTA_TIKTOK || 9334);
const RAIZ_PERFIS = process.env.ROBO_PERFIS_TIKTOK || path.join(process.env.LOCALAPPDATA || os.homedir(), 'EuforiaRobo', 'tiktok');
const TIPOS = ['tiktok_logar', 'tiktok_conferir', 'tiktok_publicar'];
const MAX_AGENDA_MS = 10 * 24 * 3600e3 - 30 * 60e3; // TikTok agenda até 10 dias (margem de 30 min)
const MIN_AGENDA_MS = 16 * 60e3; // e no mínimo 15 min à frente
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const humano = (a = 400, b = 1100) => espera(a + Math.random() * (b - a));

// Seletores do TikTok Studio (dez/2026). Vários alternativos por campo; texto em português e inglês.
const S = {
  arquivo: 'input[type="file"][accept*="video"], input[type="file"]',
  legenda: '.public-DraftEditor-content[contenteditable="true"], div[contenteditable="true"][role="combobox"], div[contenteditable="true"]',
  publicar: 'button[data-e2e="post_video_button"], button:has-text("Publicar"), button:has-text("Post")',
  enviado: '[data-e2e="upload_status_container"]:has-text("Enviado"), [data-e2e="upload_status_container"]:has-text("Uploaded"), .info-status.success',
  enviadoTexto: /^\s*(Enviado|Carregado|Uploaded)\b/i,
  agendarRadio: 'label:has-text("Agendar"), label:has-text("Schedule"), [role="radio"]:has-text("Agendar"), [role="radio"]:has-text("Schedule")',
  agoraRadio: 'label:has-text("Agora"), label:has-text("Now")',
};

function slug(conta) { return String(conta || '').trim().replace(/^@/, '').toLowerCase(); }
function perfil(conta) { return path.join(RAIZ_PERFIS, slug(conta).replace(/[^\w.-]/g, '_')); }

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
const args = (dir) => ['--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check', '--disable-features=Translate', '--lang=pt-BR', '--window-size=1500,1000', ...(process.env.ROBO_HEADLESS ? ['--headless=new', '--no-sandbox'] : [])];

/** Valida o pedido do TikTok (devolve lista de problemas). Chamado pelo fila.validar. */
function validar(t, resolver) {
  const e = [];
  if (!/^@?[\w.]{2,24}$/.test(String(t.conta || '').trim())) e.push('conta do TikTok inválida (ex.: "@usuario")');
  if (t.tipo !== 'tiktok_publicar') return e;
  t.video = resolver ? resolver(t.video) : t.video;
  if (!t.video) e.push('falta o caminho do vídeo');
  else if (!fs.existsSync(t.video)) e.push(`vídeo não encontrado no PC: ${t.video}`);
  if ((t.legenda || '').length > 2200) e.push('legenda passa de 2.200 caracteres');
  if (t.visibilidade && !['publico', 'amigos', 'privado'].includes(t.visibilidade)) e.push('visibilidade deve ser publico, amigos ou privado');
  if (t.quando && isNaN(new Date(t.quando))) e.push('"quando" inválido (ex.: 2026-12-12T18:00:00-03:00)');
  return e;
}

/** Pedido com hora marcada além do que o TikTok agenda (ou "segurar"): fica na fila até 3 min antes. */
function aindaNaoEHora(t) {
  if (t.tipo !== 'tiktok_publicar' || !t.quando) return false;
  const falta = new Date(t.quando) - Date.now();
  if (isNaN(falta)) return false;
  return (t.segurar || falta > MAX_AGENDA_MS) && falta > 3 * 60e3;
}

/** Abre o Chrome da conta SEM controle, na tela de login (QR code). A pessoa loga e fecha a janela. */
function abrirParaLogin(conta) {
  const dir = perfil(conta);
  fs.mkdirSync(dir, { recursive: true });
  return spawn(chromeExe(), [...args(dir), `${BASE}/login/qrcode`], { detached: true, stdio: 'ignore' }).unref();
}

async function portaViva() { try { return (await fetch(`http://127.0.0.1:${PORTA}/json/version`)).ok; } catch { return false; } }

/** Abre o Chrome da conta com a porta de controle. Uma conta por vez; fecha ao fim da tarefa. */
async function conectar(conta) {
  const { chromium } = require('playwright-core');
  if (await portaViva()) await fechar();
  const dir = perfil(conta);
  if (!fs.existsSync(dir)) throw new Error(`SEM_LOGIN_TIKTOK: a conta ${conta} nunca foi logada neste PC (pedir tiktok_logar)`);
  const proc = spawn(chromeExe(), [...args(dir), `--remote-debugging-port=${PORTA}`, '--remote-debugging-address=127.0.0.1', 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 40 && !(await portaViva()); i++) await espera(500);
  if (!(await portaViva())) throw new Error(`o Chrome da conta ${conta} não abriu (feche a janela de login dessa conta, se estiver aberta)`);
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORTA}`);
  conectar.atual = { proc, browser };
  return { browser, ctx: browser.contexts()[0] || (await browser.newContext()) };
}

async function fechar() {
  const a = conectar.atual; conectar.atual = null;
  try { await a?.browser?.close(); } catch {}
  if (a?.proc && !a.proc.killed) { try { a.proc.kill(); } catch {} }
  for (let i = 0; i < 20 && (await portaViva()); i++) await espera(300);
  if (await portaViva() && process.platform === 'win32') {
    // Sobrou um Chrome na porta (robô fechado no meio): fecha só o da porta do TikTok.
    await new Promise((r) => execFile('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "name='chrome.exe'" | ? { $_.CommandLine -match 'remote-debugging-port=${PORTA}' } | % { Stop-Process -Id $_.ProcessId -Force }`], () => r()));
  }
}

class TikTok {
  constructor(page, pastaPrints, log) { this.page = page; this.prints = pastaPrints; this.log = log; this.passo = ''; }

  async etapa(nome, fn) { this.passo = nome; this.log(`  · ${nome}`); return fn(); }
  async print(nome) { try { const p = path.join(this.prints, `${nome}.png`); await this.page.screenshot({ path: p }); return p; } catch { return null; } }
  async ir(url) { await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 }); await humano(1500, 2500); }
  noLogin() { return /\/login/.test(this.page.url()); }

  /** Quem está logado (API da própria sessão do site; sem senha, sem token nosso). */
  async quemSou() {
    const r = await this.page.evaluate(async (b) => {
      try { const x = await fetch(`${b}/passport/web/account/info/?aid=1988`, { credentials: 'include' }); return await x.json(); } catch (e) { return { erro: String(e) }; }
    }, BASE).catch(() => null);
    const u = r?.data?.username || r?.data?.unique_id;
    if (u) return { usuario: '@' + u, nome: r.data.screen_name || r.data.nickname || '' };
    // Plano B: o link "Ver perfil" do Studio aponta para /@usuario.
    const href = await this.page.locator('a[href*="/@"]').first().getAttribute('href', { timeout: 4000 }).catch(() => null);
    const m = href && href.match(/\/@([\w.]+)/);
    return m ? { usuario: '@' + m[1], nome: '' } : null;
  }

  async garantirConta(conta) {
    await this.etapa('abrir o TikTok Studio', () => this.ir(`${BASE}/tiktokstudio`));
    if (this.noLogin()) throw new Error(`SEM_LOGIN_TIKTOK: a sessão da conta ${conta} caiu (pedir tiktok_logar)`);
    const eu = await this.etapa('conferir a conta logada', () => this.quemSou());
    if (!eu) throw new Error(`SEM_LOGIN_TIKTOK: não consegui ler a conta logada no perfil ${conta}`);
    if (slug(eu.usuario) !== slug(conta)) throw new Error(`conta errada: o perfil ${conta} está logado como ${eu.usuario}`);
    return eu;
  }

  async tiktok_conferir(t) {
    const eu = await this.garantirConta(t.conta);
    return { ok: true, conta: eu.usuario, nome: eu.nome, print: await this.print(`${t.id}-conferir`) };
  }

  async tiktok_publicar(t) {
    const eu = await this.garantirConta(t.conta);
    const prints = [];
    await this.etapa('abrir a tela de envio', () => this.ir(`${BASE}/tiktokstudio/upload?from=webapp`));
    if (this.noLogin()) throw new Error(`SEM_LOGIN_TIKTOK: a sessão da conta ${t.conta} caiu`);

    await this.etapa('enviar o vídeo', async () => {
      const inp = this.page.locator(S.arquivo).first();
      await inp.waitFor({ state: 'attached', timeout: 60000 });
      await inp.setInputFiles(t.video);
    });

    await this.etapa('esperar o envio terminar', async () => {
      const ate = Date.now() + 15 * 60e3;
      while (Date.now() < ate) {
        const pronto = await this.page.locator(S.enviado).first().isVisible().catch(() => false)
          || await this.page.getByText(S.enviadoTexto).first().isVisible().catch(() => false);
        const botao = this.page.locator(S.publicar).first();
        const habilitado = await botao.isEnabled({ timeout: 1000 }).catch(() => false) && !(await botao.getAttribute('aria-disabled').catch(() => null) === 'true') && !(await botao.getAttribute('data-disabled').catch(() => null) === 'true');
        if (pronto && habilitado) return;
        const erro = await this.page.locator('text=/(falha no upload|upload failed|não foi possível enviar|couldn.t upload)/i').first().isVisible().catch(() => false);
        if (erro) throw new Error('o TikTok recusou o envio do vídeo');
        await espera(3000);
      }
      throw new Error('o envio do vídeo passou de 15 min');
    });

    await this.etapa('escrever a legenda', async () => {
      const ed = this.page.locator(S.legenda).first();
      await ed.waitFor({ timeout: 30000 });
      await ed.click(); await humano();
      await this.page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await this.page.keyboard.press('Backspace'); await humano();
      const texto = String(t.legenda || '').trim();
      // Hashtag e @ abrem lista de sugestões: digita por partes e fecha a lista com Escape.
      for (const parte of texto.split(/(\s+)/)) {
        if (!parte) continue;
        if (/^\n+$/.test(parte.replace(/[ \t]/g, ''))) { for (let i = 0; i < (parte.match(/\n/g) || []).length; i++) await this.page.keyboard.press('Shift+Enter'); continue; }
        await this.page.keyboard.insertText(parte);
        if (/^[#@]/.test(parte)) { await espera(900); await this.page.keyboard.press('Escape').catch(() => {}); }
      }
      await this.page.keyboard.press('Escape').catch(() => {});
      const lido = (await ed.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
      const quero = texto.replace(/\s+/g, ' ').trim();
      if (quero && lido.slice(0, 40) !== quero.slice(0, 40)) throw new Error(`a legenda não ficou certa (ficou: "${lido.slice(0, 60)}")`);
    });

    await this.etapa('quem pode ver', () => this.visibilidade(t.visibilidade || 'publico'));
    await this.etapa('comentários, dueto e costura', () => this.permissoes(t));

    // Hora: agora, agendado no TikTok, ou (fora da janela) publica agora porque o robô segurou o pedido até a hora.
    let modo = 'agora';
    const q = t.quando ? new Date(t.quando) : null;
    if (q && !isNaN(q)) {
      const falta = q - Date.now();
      if (falta >= MIN_AGENDA_MS && falta <= MAX_AGENDA_MS) modo = 'agendar';
    }
    if (modo === 'agendar') await this.etapa('agendar', () => this.agendar(q));

    const p1 = await this.print(`${t.id}-pronto`); if (p1) prints.push(p1);
    if (t.simular) return { ok: true, simulacao: true, conta: eu.usuario, modo, quando: modo === 'agendar' ? q.toISOString() : null, prints, aviso: 'simulação: parei antes de Publicar, nada foi ao ar' };

    await this.etapa(modo === 'agendar' ? 'clicar em Agendar' : 'clicar em Publicar', async () => {
      const b = this.page.locator(S.publicar).first();
      await b.scrollIntoViewIfNeeded().catch(() => {});
      await humano(); await b.click();
      // Avisos que o TikTok pode abrir: verificação de conteúdo, "publicar mesmo assim", "continuar".
      for (let i = 0; i < 4; i++) {
        await espera(2500);
        const conf = this.page.locator('div[role="dialog"] button:has-text("Publicar agora"), div[role="dialog"] button:has-text("Post now"), div[role="dialog"] button:has-text("Continuar"), div[role="dialog"] button:has-text("Continue"), div[role="dialog"] button:has-text("Publicar"), div[role="dialog"] button:has-text("Agendar")').first();
        if (await conf.isVisible().catch(() => false)) { await conf.click().catch(() => {}); continue; }
        break;
      }
    });

    const ok = await this.etapa('confirmar que saiu', async () => {
      const ate = Date.now() + 3 * 60e3;
      while (Date.now() < ate) {
        if (/tiktokstudio\/content|\/manage/.test(this.page.url())) return true;
        if (await this.page.locator('text=/(foi publicado|vídeo publicado|seu vídeo está sendo publicado|agendado|video published|being uploaded|scheduled)/i').first().isVisible().catch(() => false)) return true;
        await espera(2000);
      }
      return false;
    });
    const p2 = await this.print(`${t.id}-depois`); if (p2) prints.push(p2);
    if (!ok) return { ok: false, erro: 'cliquei em Publicar mas não vi a confirmação; conferir no TikTok Studio (Publicações) antes de pedir de novo', passo: this.passo, prints };
    return { ok: true, conta: eu.usuario, modo, visibilidade: t.visibilidade || 'publico', quando: modo === 'agendar' ? q.toISOString() : new Date().toISOString(), perfil: `https://www.tiktok.com/${eu.usuario}`, prints };
  }

  /** "Quem pode ver este post": Todos / Amigos / Somente você. */
  async visibilidade(v) {
    const txt = { publico: /^(Todos|Everyone|Público)$/i, amigos: /^(Amigos|Friends)/i, privado: /^(Somente você|Somente eu|Only you|Privado)$/i }[v];
    const caixa = this.page.locator('xpath=//*[contains(text(),"Quem pode ver") or contains(text(),"Who can watch") or contains(text(),"Who can view")]/following::*[@role="combobox" or contains(@class,"select") or self::button][1]').first();
    if (!(await caixa.isVisible({ timeout: 8000 }).catch(() => false))) { if (v === 'publico') return; throw new Error('não achei o campo "Quem pode ver"'); }
    const atual = (await caixa.innerText().catch(() => '')).trim();
    if (txt.test(atual)) return;
    await caixa.click(); await humano();
    const op = this.page.locator('[role="option"], [role="menuitem"], li, .select-option, [class*="option"]').filter({ hasText: txt }).first();
    await op.click({ timeout: 8000 });
    await humano();
  }

  /** Liga/desliga comentários, dueto e costura quando o pedido disser (padrão: deixa como o TikTok trouxer). */
  async permissoes(t) {
    const marcar = async (rotulo, querer) => {
      if (querer === undefined) return;
      const cb = this.page.locator(`label:has-text("${rotulo[0]}"), label:has-text("${rotulo[1]}")`).locator('input[type="checkbox"]').first();
      if (!(await cb.count())) return;
      if ((await cb.isChecked().catch(() => querer)) !== !!querer) { await cb.click({ force: true }).catch(() => {}); await humano(200, 500); }
    };
    await marcar(['Comentário', 'Comment'], t.comentarios);
    await marcar(['Dueto', 'Duet'], t.dueto);
    await marcar(['Costura', 'Stitch'], t.costura);
  }

  /** Agenda no TikTok: marca "Agendar", escolhe o dia no calendário e a hora/minuto (de 5 em 5) na lista. */
  async agendar(q) {
    // Hora de Recife (o TikTok mostra a hora do PC, que é a de Recife/Brasília).
    const partes = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(q).map((p) => [p.type, p.value]));
    const ano = Number(partes.year), mes = Number(partes.month), dia = Number(partes.day);
    const hora = String(Number(partes.hour) % 24).padStart(2, '0');
    const min = String(Math.floor(Number(partes.minute) / 5) * 5).padStart(2, '0');

    await this.page.locator(S.agendarRadio).first().click({ timeout: 10000 });
    await humano(1200, 2000);
    // Primeira vez: o TikTok pede para permitir agendamento ("Permitir").
    const permitir = this.page.locator('div[role="dialog"] button:has-text("Permitir"), div[role="dialog"] button:has-text("Allow")').first();
    if (await permitir.isVisible().catch(() => false)) { await permitir.click(); await humano(); }

    const inputs = this.page.locator('input.TUXTextInputCore-input, .scheduled-picker input, input[readonly]');
    // Hora primeiro (o campo de hora é o 1º no Studio novo; procuro pelo formato hh:mm).
    const n = await inputs.count();
    let iHora = -1, iData = -1;
    for (let i = 0; i < n; i++) {
      const v = await inputs.nth(i).inputValue().catch(() => '');
      if (/^\d{1,2}:\d{2}$/.test(v)) iHora = i; else if (/\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4}/.test(v)) iData = i;
    }
    if (iHora < 0 || iData < 0) throw new Error('não achei os campos de data e hora do agendamento');

    // Data
    await inputs.nth(iData).click(); await humano();
    for (let i = 0; i < 2; i++) {
      const titulo = (await this.page.locator('.calendar-wrapper .month-title, [class*="calendar"] [class*="month"], [class*="calendar"] [class*="title"]').first().innerText().catch(() => '')).toLowerCase();
      const nomes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
      const nomesEn = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
      const certo = titulo.includes(nomes[mes - 1]) || titulo.includes(nomesEn[mes - 1]) || titulo.includes(`${String(mes).padStart(2, '0')}`);
      if (certo || !titulo) break;
      await this.page.locator('[class*="calendar"] [class*="arrow"]:last-child, [class*="calendar"] button:last-child').first().click().catch(() => {});
      await humano();
    }
    const diaEl = this.page.locator('[class*="calendar"] [class*="day"]:not([class*="disabled"]):not([class*="invalid"])').filter({ hasText: new RegExp(`^${dia}$`) }).first();
    await diaEl.click({ timeout: 8000 });
    await humano();

    // Hora e minuto
    await inputs.nth(iHora).click(); await humano();
    const listas = this.page.locator('[class*="timepicker"] [class*="option-list"], [class*="time-picker"] [class*="list"], [class*="timepicker"] ul');
    const lHora = listas.nth(0), lMin = listas.nth(1);
    await lHora.locator('[class*="option"], li, span').filter({ hasText: new RegExp(`^${hora}$`) }).first().click({ timeout: 8000 });
    await humano(300, 700);
    await lMin.locator('[class*="option"], li, span').filter({ hasText: new RegExp(`^${min}$`) }).first().click({ timeout: 8000 });
    await humano(300, 700);
    await this.page.keyboard.press('Escape').catch(() => {});

    // Confere o que ficou nos campos.
    const vh = await inputs.nth(iHora).inputValue().catch(() => '');
    const vd = await inputs.nth(iData).inputValue().catch(() => '');
    if (vh.replace(/^0/, '') !== `${hora}:${min}`.replace(/^0/, '')) throw new Error(`a hora do agendamento ficou ${vh}, queria ${hora}:${min}`);
    const dataOk = vd.includes(`${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`) || vd.includes(`${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}`);
    if (!dataOk) throw new Error(`a data do agendamento ficou ${vd}`);
  }
}

/** Executa um pedido tiktok_* do começo ao fim (abre o Chrome da conta, faz, fecha). Chamado pelo robo.js. */
async function executar(t, pastaPrints, log) {
  if (t.tipo === 'tiktok_logar') {
    abrirParaLogin(t.conta);
    return { ok: true, aviso: `Chrome da conta ${t.conta} aberto na tela de login (QR code). Logar, fechar a janela e pedir tiktok_conferir.` };
  }
  let page, tt;
  try {
    const { ctx } = await conectar(t.conta);
    page = await ctx.newPage();
    await page.setViewportSize({ width: 1500, height: 1000 }).catch(() => {});
    tt = new TikTok(page, pastaPrints, log);
    return await tt[t.tipo](t);
  } catch (e) {
    return { ok: false, erro: e.message, passo: tt?.passo, print: tt ? await tt.print(`${t.id}-erro`) : null };
  } finally {
    await fechar();
  }
}

module.exports = { TIPOS, validar, aindaNaoEHora, executar, abrirParaLogin, perfil, TikTok };
