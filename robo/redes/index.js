// Redes sociais do Euforia Robô (0.6.0, 23/12/2026): TikTok, Instagram e LinkedIn no mesmo molde, em cima do
// Navegador Euforia (navegador.js: um Chrome por conta, logado até deslogar).
//
// Pedidos na fila (ROBO\fila\<id>.json), trocando <rede> por tiktok, instagram ou linkedin:
//   {"tipo":"<rede>_logar","conta":"@usuario"}       abre a janela da conta na tela de login; a pessoa loga (QR ou senha DELA)
//   {"tipo":"<rede>_conferir","conta":"@usuario"}    confere se a conta segue logada e é a certa
//   {"tipo":"<rede>_publicar","conta":"@usuario","cliente":"Nome","video":"@drive:..." (ou "midias":[...]),
//    "legenda":"texto #tag","quando":"2026-12-26T18:00:00-03:00","simular":false, ...campos da rede}
// Hora: sem "quando" = publica agora. Rede que agenda sozinha (TikTok, até 10 dias) recebe o agendamento e o PC pode
// desligar. Rede sem agendamento pelo navegador (Instagram, LinkedIn) ou "segurar":true: o pedido espera na fila e o
// robô publica na hora (o PC precisa estar ligado).
// Segurança: conta logada diferente da pedida = erro "conta errada" (nunca posta no perfil errado); limite de posts por
// conta por dia; pausas de pessoa entre cliques; sessão caída não pausa o YouTube, só marca a conta.
const fs = require('node:fs');
const path = require('node:path');
const nav = require('../navegador');

const REDES = { tiktok: require('./tiktok'), instagram: require('./instagram'), linkedin: require('./linkedin') };
const ACOES = ['logar', 'conferir', 'publicar'];
const TIPOS = Object.keys(REDES).flatMap((r) => ACOES.map((a) => `${r}_${a}`));
const eh = (tipo) => TIPOS.includes(tipo);
const partes = (tipo) => { const [rede, acao] = String(tipo).split('_'); return { rede, acao, R: REDES[rede] }; };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const humano = (a = 400, b = 1100) => espera(a + Math.random() * (b - a));
const ESPERA_LOGIN = Number(process.env.ROBO_LOGIN_ESPERA_MS || 60000); // 1 min com o login feito antes de fechar (o Chrome grava os cookies)
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife' }).format(new Date());

function arquivos(t) { return [...(Array.isArray(t.midias) ? t.midias : []), ...(t.video ? [t.video] : [])].filter(Boolean); }

/** Valida o pedido (lista de problemas). resolver = fila.resolver (troca "@drive:" pelo caminho no PC). */
function validar(t, resolver) {
  const { R, acao } = partes(t.tipo);
  const e = [];
  if (!R) return ['rede desconhecida'];
  if (!R.contaValida(String(t.conta || '').trim())) e.push(`conta do ${R.nome} inválida (ex.: ${R.exemploConta})`);
  if (acao !== 'publicar') return e;
  if (t.video) t.video = resolver ? resolver(t.video) : t.video;
  if (Array.isArray(t.midias)) t.midias = t.midias.map((m) => (resolver ? resolver(m) : m));
  const arqs = arquivos(t);
  if (R.precisaMidia && !arqs.length) e.push('falta o vídeo (ou as mídias)');
  for (const a of arqs) if (!fs.existsSync(a)) e.push(`arquivo não encontrado no PC: ${a}`);
  if ((t.legenda || '').length > R.maxLegenda) e.push(`legenda passa de ${R.maxLegenda} caracteres`);
  if (!arqs.length && !String(t.legenda || '').trim()) e.push('post sem mídia e sem texto');
  if (t.quando && isNaN(new Date(t.quando))) e.push('"quando" inválido (ex.: 2026-12-26T18:00:00-03:00)');
  return e.concat(R.validar ? R.validar(t, arqs) : []);
}

/** Pedido com hora que a rede não agenda sozinha (ou "segurar"): fica na fila até 3 min antes da hora. */
function aindaNaoEHora(t) {
  if (!eh(t.tipo) || partes(t.tipo).acao !== 'publicar' || !t.quando) return false;
  const { R } = partes(t.tipo);
  const falta = new Date(t.quando) - Date.now();
  if (isNaN(falta) || falta <= 3 * 60e3) return false;
  if (t.segurar || !R.agenda) return true;
  return falta > R.agenda.max;
}

/** Já bateu o limite de posts desta conta hoje? (devolve quantos já foram) */
function postsHoje(rede, conta) { const c = nav.registro()[nav.chave(rede, conta)]; return (c && c.posts && c.posts[hoje()]) || 0; }

/** Ajudantes de cada tarefa: passo atual, print, pausa de pessoa, pop-ups. */
class Sessao {
  constructor(page, t, pastaPrints, log, R) { this.page = page; this.t = t; this.prints = pastaPrints; this.log = log; this.R = R || {}; this.passo = ''; this.humano = humano; }
  /** Pausa; se a janela da conta foi fechada no meio (alguém clicou no X), para na hora em vez de esperar à toa. */
  async espera(ms) { await espera(ms); this.fechada(); }
  fechada() { if (this.page.isClosed()) throw new Error(`a janela do Chrome da conta ${this.t.conta} foi fechada no meio (${this.passo}); nada foi publicado por mim depois disso`); }
  async etapa(nome, fn) { this.passo = nome; this.log(`  · ${nome}`); await this.limparTela(); this.caiu(); return fn(); }
  async print(nome) { try { const p = path.join(this.prints, `${nome}.png`); await this.page.screenshot({ path: p }); return p; } catch { return null; } }
  /** A sessão caiu no meio (a rede mandou para a tela de login)? */
  caiu() { this.fechada(); if (this.R.urlEhLogin && this.R.urlEhLogin(this.page.url())) throw new Error(`SEM_LOGIN_REDE: a sessão da conta ${this.t.conta} no ${this.R.nome} caiu no meio (${this.passo})`); }
  /** Abre a página; se a rede mostrar "algo deu errado", recarrega até 2 vezes. */
  async ir(url) {
    for (let i = 0; i < 3; i++) {
      await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 }); await humano(1500, 2500);
      const erro = await this.page.locator('text=/^(algo deu errado|something went wrong|ocorreu um erro|não foi possível carregar|couldn.t load)/i').first().isVisible().catch(() => false);
      if (!erro) return;
      this.log(`  … a página do ${this.R.nome || 'site'} deu erro ao carregar; recarrego`); await espera(4000 * (i + 1));
    }
    throw new Error(`a página do ${this.R.nome || 'site'} não carregou (deu erro 3 vezes)`);
  }
  /** Fecha os avisos que atrapalham (cookies, notificações, novidades, verificação de conteúdo). Nunca fecha a caixa do post. */
  async limparTela() {
    for (const p of this.R.popups || []) {
      for (const sel of [].concat(p)) {
        const b = this.page.locator(sel).first();
        if (await b.isVisible().catch(() => false)) { await b.click({ timeout: 3000 }).catch(() => {}); this.log(`  · fechei um aviso da tela (${sel.replace(/^.*has-text\("([^"]+)"\).*$/, '$1')})`); await humano(400, 800); }
      }
    }
  }
  /** Digita texto com #hashtag e @menção sem deixar a lista de sugestões trocar o que foi escrito.
   *  Nunca usa Esc (no Instagram e no LinkedIn o Esc pergunta se quer descartar o post): a sugestão fecha com o espaço. */
  async digitar(texto) {
    const partes = String(texto || '').split(/(\s+)/).filter(Boolean);
    for (let i = 0; i < partes.length; i++) {
      const parte = partes[i];
      if (/^\s+$/.test(parte)) {
        const linhas = (parte.match(/\n/g) || []).length;
        if (!linhas) { await this.page.keyboard.insertText(parte); continue; }
        if (/^[#@]/.test(partes[i - 1] || '')) { await this.page.keyboard.insertText(' '); await espera(400); } // fecha a sugestão antes do Enter
        for (let j = 0; j < linhas; j++) await this.page.keyboard.press('Shift+Enter');
        continue;
      }
      await this.page.keyboard.insertText(parte);
      if (/^[#@]/.test(parte)) await espera(700);
    }
    if (/^[#@]/.test(partes[partes.length - 1] || '')) { await this.page.keyboard.insertText(' '); await espera(400); }
  }
  /** Confere que o texto ficou no campo (compara sem espaços extras). */
  async conferirTexto(loc, texto) {
    const lido = (await loc.innerText().catch(() => '') || await loc.inputValue().catch(() => '')).replace(/\s+/g, ' ').trim();
    const quero = String(texto || '').replace(/\s+/g, ' ').trim();
    if (quero && lido !== quero) throw new Error(`o texto não ficou certo (ficou: "${lido.slice(0, 80)}")`);
  }
  /** Clica no primeiro seletor visível da lista. Se um aviso estiver por cima, fecha e tenta de novo. */
  async clicar(seletores, { timeout = 15000, obrigatorio = true } = {}) {
    const ate = Date.now() + timeout;
    let ultimo = '';
    while (Date.now() < ate) {
      for (const s of [].concat(seletores)) {
        const el = this.page.locator(s).first();
        if (!(await el.isVisible().catch(() => false))) continue;
        await humano(300, 800);
        try { await el.click({ timeout: 5000 }); return true; } catch (e) { ultimo = e.message.split('\n')[0]; await this.limparTela(); }
      }
      this.caiu();
      await espera(500);
    }
    if (obrigatorio) throw new Error(`não achei o botão (${[].concat(seletores)[0]})${ultimo ? ': ' + ultimo.slice(0, 120) : ''}`);
    return false;
  }
  /** Manda arquivos: direto no campo de arquivo se ele já existe; senão clica no botão e pega a janela de arquivo
   *  pelo próprio robô (a janela do Windows nunca abre na tela). */
  async enviarArquivos(campo, botoes, arqs) {
    const inp = this.page.locator(campo).first();
    if (await inp.count().catch(() => 0)) { await inp.setInputFiles(arqs); return; }
    const escolha = this.page.waitForEvent('filechooser', { timeout: 20000 }).catch(() => null);
    await this.clicar(botoes, { timeout: 15000 });
    const fc = await escolha;
    if (fc) { await fc.setFiles(arqs); return; }
    await inp.waitFor({ state: 'attached', timeout: 15000 });
    await inp.setInputFiles(arqs);
  }
  async ve(seletores) { for (const s of [].concat(seletores)) if (await this.page.locator(s).first().isVisible().catch(() => false)) return true; return false; }
}

/** Marca de um post (rede, conta, texto e arquivos) para não publicar duas vezes o mesmo em 48 h. */
function assinatura(rede, conta, t, arqs) {
  const h = require('node:crypto').createHash('sha1');
  h.update([rede, nav.slug(conta), String(t.legenda || '').replace(/\s+/g, ' ').trim()].join('|'));
  for (const a of arqs) { let tam = 0; try { tam = fs.statSync(a).size; } catch {} h.update(`|${path.basename(a)}:${tam}`); }
  return h.digest('hex').slice(0, 16);
}

/** Abre a conta na tela inicial da rede e confere que é ela que está logada. */
async function garantirConta(R, s, conta) {
  await s.etapa(`abrir o ${R.nome}`, () => s.ir(R.urlInicio()));
  if (await R.noLogin(s.page)) throw new Error(`SEM_LOGIN_REDE: a sessão da conta ${conta} no ${R.nome} caiu (pedir ${R.rede}_logar)`);
  const eu = await s.etapa('conferir a conta logada', () => R.quemSou(s.page));
  if (!eu) throw new Error(`SEM_LOGIN_REDE: não consegui ler a conta logada no perfil ${conta} do ${R.nome}`);
  if (nav.slug(eu.usuario) !== nav.slug(conta)) throw new Error(`conta errada: o perfil ${conta} do ${R.nome} está logado como ${eu.usuario}`);
  return eu;
}

/** Executa um pedido de rede do começo ao fim. aoPasso(s) deixa o robô saber o passo (para o tempo máximo). */
async function executar(t, pastaPrints, log, aoPasso = () => {}) {
  const { rede, acao, R } = partes(t.tipo);
  const conta = String(t.conta).trim();
  nav.conta(rede, conta); // registra (porta e perfil) na primeira vez

  if (acao === 'logar') {
    const { ctx } = await nav.abrir(rede, conta, { url: R.urlLogin(), visivel: true });
    const a = nav.abertos.get(nav.chave(rede, conta)); if (a) a.login = Date.now();
    const [page, ...velhas] = ctx.pages();
    for (const v of velhas) await v.close().catch(() => {}); // abas reabertas da sessão anterior: deixa só a do login
    if (page) {
      if (!R.urlEhLogin(page.url())) await page.goto(R.urlLogin(), { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
      await nav.janela(page, 'normal'); await page.bringToFront().catch(() => {});
    }
    nav.marcar(rede, conta, { situacao: 'esperando_login', pedido_login_em: new Date().toISOString(), erro: null });
    return { ok: true, aviso: `Janela da conta ${conta} no ${R.nome} aberta na tela de login. ${R.comoLogar} Quando entrar, o robô confere sozinho e fecha a janela.` };
  }

  if (acao === 'publicar') {
    const n = postsHoje(rede, conta);
    const lim = Number(process.env.ROBO_REDES_LIMITE) || R.limiteDia; // ROBO_REDES_LIMITE só nos testes de repetição
    if (n >= lim && !t.forcar) return { ok: false, adiar: true, erro: `LIMITE_DIA: a conta ${conta} já teve ${n} posts hoje no ${R.nome} (limite ${lim}); fica para amanhã` };
    const a = assinatura(rede, conta, t, arquivos(t));
    const igual = ((nav.registro()[nav.chave(rede, conta)] || {}).recentes || []).find((x) => x.a === a && Date.now() - new Date(x.em) < 48 * 3600e3);
    if (igual && !t.forcar && !t.simular) return { ok: false, erro: `DUPLICADO: este mesmo post já saiu na conta ${conta} do ${R.nome} em ${igual.em} (pedido ${igual.id}); para repetir de propósito, mandar "forcar": true` };
  }

  let page, s;
  try {
    const { ctx } = await nav.abrir(rede, conta);
    page = await ctx.newPage();
    await page.setViewportSize({ width: 1500, height: 1000 }).catch(() => {});
    await nav.janela(page, 'minimized');
    s = new Sessao(page, t, pastaPrints, (m) => { log(m); aoPasso(s.passo); }, R);
    aoPasso('', s);
    const eu = await garantirConta(R, s, conta);
    if (acao === 'conferir') {
      nav.marcar(rede, conta, { situacao: 'logado', usuario: eu.usuario, conferido_em: new Date().toISOString(), erro: null });
      return { ok: true, rede, conta: eu.usuario, nome: eu.nome, print: await s.print(`${t.id}-conferir`) };
    }
    const r = await R.publicar(s, t, arquivos(t), eu);
    if (r.ok && !r.simulacao) {
      const c = nav.registro()[nav.chave(rede, conta)] || {};
      const posts = { [hoje()]: ((c.posts || {})[hoje()] || 0) + 1 }; // só o dia de hoje (não cresce para sempre)
      const recentes = [...(c.recentes || []).filter((x) => Date.now() - new Date(x.em) < 48 * 3600e3), { a: assinatura(rede, conta, t, arquivos(t)), em: new Date().toISOString(), id: t.id }].slice(-30);
      nav.marcar(rede, conta, { situacao: 'logado', usuario: eu.usuario, ultimo_post: new Date().toISOString(), posts, recentes, erro: null });
    }
    if (!r.ok && r.talvezSaiu) { // clicou em Publicar e não viu a confirmação: guarda a marca para um novo pedido igual não postar duas vezes
      const c = nav.registro()[nav.chave(rede, conta)] || {};
      nav.marcar(rede, conta, { recentes: [...(c.recentes || []), { a: assinatura(rede, conta, t, arquivos(t)), em: new Date().toISOString(), id: t.id, talvez: true }].slice(-30) });
    }
    return { rede, conta: eu.usuario, ...r };
  } catch (e) {
    if (/SEM_LOGIN_REDE/.test(e.message)) nav.marcar(rede, conta, { situacao: 'caiu', erro: e.message.slice(0, 200), caiu_em: new Date().toISOString() });
    else if (/conta errada/.test(e.message)) nav.marcar(rede, conta, { situacao: 'conta_errada', erro: e.message.slice(0, 200) });
    return { ok: false, erro: e.message, passo: s?.passo, print: s ? await s.print(`${t.id}-erro`) : null };
  } finally {
    try { await Promise.race([page?.close(), espera(10000)]); } catch {}
    await nav.fechar(rede, conta); // fecha pelo próprio Chrome (grava o login); a próxima tarefa reabre
  }
}

/**
 * Vigia das janelas de login (o robô chama a cada 30 s). Olha só a lista de abas pela porta (sem mexer na página).
 * Saiu da tela de login → confere quem entrou, espera 1 min (o Chrome grava os cookies) e fecha a janela do jeito certo.
 */
async function vigiarLogins(log) {
  for (const c of nav.listar().filter((x) => x.situacao === 'esperando_login')) {
    const R = REDES[c.rede]; if (!R) continue;
    const k = nav.chave(c.rede, c.conta);
    const abas = await nav.abas(c.porta);
    if (!abas.length) { // janela fechada no X antes de terminar
      if (!(await nav.portaViva(c.porta))) { nav.abertos.delete(k); nav.marcar(c.rede, c.conta, { situacao: 'janela_fechada', erro: 'a janela de login foi fechada; conferir com ' + c.rede + '_conferir' }); log(`  · janela de login de ${c.conta} (${R.nome}) fechada; peço conferência`); }
      continue;
    }
    const naRede = abas.filter((a) => R.naRede(a.url));
    // basta uma aba da rede fora da tela de login (o Chrome pode ter reaberto abas velhas paradas no login); quem
    // entrou é conferido logo abaixo pela própria sessão
    if (!naRede.some((a) => !R.urlEhLogin(a.url))) { c._ok = 0; continue; }
    const a = nav.abertos.get(k);
    if (!a) continue;
    if (!a.loginOk) { a.loginOk = Date.now(); log(`  · ${c.conta} (${R.nome}) saiu da tela de login; confiro em 1 min`); continue; }
    if (Date.now() - a.loginOk < ESPERA_LOGIN) continue;
    let page;
    try {
      page = await a.ctx.newPage();
      await page.goto(R.urlInicio(), { waitUntil: 'domcontentloaded', timeout: 60000 }); await espera(2500);
      const eu = (await R.noLogin(page)) ? null : await R.quemSou(page);
      if (!eu) { a.loginOk = 0; continue; }
      if (nav.slug(eu.usuario) !== nav.slug(c.conta)) {
        nav.marcar(c.rede, c.conta, { situacao: 'conta_errada', usuario: eu.usuario, erro: `logou como ${eu.usuario}, esperava ${c.conta}` });
        log(`  ! a janela de ${c.conta} (${R.nome}) logou como ${eu.usuario}: conta errada, sair e entrar com a certa`);
        continue;
      }
      nav.marcar(c.rede, c.conta, { situacao: 'logado', usuario: eu.usuario, logado_em: new Date().toISOString(), conferido_em: new Date().toISOString(), erro: null });
      log(`✔ ${c.conta} logada no ${R.nome}; fecho a janela (o login fica guardado)`);
    } catch (e) { log(`  ! não conferi o login de ${c.conta}: ${e.message}`); continue; }
    finally { try { await page?.close(); } catch {} }
    await nav.fechar(c.rede, c.conta);
  }
}

module.exports = { REDES, TIPOS, eh, partes, validar, aindaNaoEHora, executar, vigiarLogins, postsHoje, Sessao, arquivos, assinatura };
