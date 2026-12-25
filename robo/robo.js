// Laço do robô: pega o próximo pedido da fila, executa no Studio, grava o resultado. Um de cada vez.
//
// 0.5.0 (22/12/2026), para o Henrique não precisar fechar e abrir o robô:
//  - Tempo máximo por tarefa: tarefa travada vira erro e a fila segue (antes o robô ficava "Trabalhando…" para sempre).
//  - Login caído: pausa, avisa no estado e volta SOZINHO quando o login aparece de novo (sem clicar em Ligar).
//  - "Logar conta" usa o mesmo Chrome do robô; depois do login ele religa sozinho.
//  - ROBO\estado.json a cada minuto (versão, ligado, tarefa atual, login, último ok/erro): o PC e o n8n veem se está vivo.
//  - Limpeza diária: prints com mais de 15 dias e robo.log acima de 5 MB.
const fs = require('node:fs');
const path = require('node:path');
const fila = require('./fila');
const chrome = require('./chrome');
const { Studio } = require('./studio');
const redes = require('./redes');
const nav = require('./navegador');

const VERSAO = (() => { try { return require('./package.json').version; } catch { return '?'; } })();
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const SO_REDES = !!process.env.ROBO_SO_REDES; // cópia "Euforia Robô Redes" (ver main.js)

/** Tempo máximo de cada tipo de tarefa (min). Canais: 5 min por canal da lista. */
function limiteMin(t) {
  if (process.env.ROBO_LIMITE_MIN) return Number(process.env.ROBO_LIMITE_MIN);
  if (redes.eh(t.tipo)) return /_publicar$/.test(t.tipo) ? 30 : 5; // redes: envio + processamento do vídeo
  if (t.tipo === 'publicar') return 75;           // envio de até 40 min + detalhes, thumb e agendamento
  if (t.tipo === 'canais') return 10 + 5 * ((t.lista || []).length || 1);
  if (t.tipo === 'canal') return 30;
  if (t.tipo === 'convites') return 20;
  if (t.tipo === 'duplicados') return 10 + 5 * ((t.lista || []).length || 1);
  return 10;                                       // conferir, ocultar
}

class Robo {
  constructor(onEstado) {
    this.raiz = fila.raiz();
    this.ligado = true;
    this.ocupado = false;
    this.atual = null;           // { id, tipo, cliente, desde, passo }
    this.login = 'ok';           // ok | caiu | esperando (Henrique logando)
    this.ultimoOk = null; this.ultimoErro = null;
    this.historico = [];
    this.onEstado = onEstado || (() => {});
    this.arqLog = path.join(this.raiz, 'robo.log');
    chrome.aoLogar((m) => this.log(m));
    nav.aoLogar((m) => this.log(m)); nav.espelharEm(this.raiz);
    fila.recuperar(this.raiz);
  }

  log(m) {
    const linha = `${new Date().toLocaleString('pt-BR', { timeZone: 'America/Recife' })} ${m}`;
    try { fs.appendFileSync(this.arqLog, linha + '\n'); } catch {}
    console.log(linha);
    this.onEstado(this.estado(linha));
  }

  estado(ultima) {
    const pend = (() => { try { return fs.readdirSync(path.join(this.raiz, 'fila')).filter((n) => n.endsWith('.json')).length; } catch { return 0; } })();
    return { versao: VERSAO, soRedes: SO_REDES, ligado: this.ligado, ocupado: this.ocupado, login: this.login, atual: this.atual, pasta: this.raiz, perfil: chrome.PERFIL,
      pendentes: pend, historico: this.historico.slice(0, 15), ultima,
      redes: nav.listar().map(({ rede, conta, situacao, usuario, ultimo_post, conferido_em }) => ({ rede, conta, situacao, usuario, ultimo_post, conferido_em })) };
  }

  /** ROBO\estado.json: batimento para quem vigia o robô (linha da diretoria, n8n). */
  gravarEstado() {
    const e = this.estado();
    const s = { versao: e.versao, ligado: e.ligado, ocupado: e.ocupado, login: e.login, pendentes: e.pendentes,
      atual: this.atual ? { ...this.atual, minutos: Math.round((Date.now() - this.atual.desde) / 60000) } : null,
      ultimo_ok: this.ultimoOk, ultimo_erro: this.ultimoErro, redes: e.redes, batida: new Date().toISOString() };
    try { fs.writeFileSync(path.join(this.raiz, 'estado.json'), JSON.stringify(s, null, 2)); } catch {}
  }

  async rodada() {
    if (!this.ligado || this.ocupado) return;
    const t = fila.proxima(this.raiz);
    if (!t) return;
    if (SO_REDES && !redes.eh(t.tipo)) { // cópia só das redes: nunca mexe no YouTube
      fila.concluir(this.raiz, t, { ok: false, erro: 'esta cópia do robô só faz TikTok, Instagram e LinkedIn' }); return;
    }
    this.ocupado = true;
    this.atual = { id: t.id, tipo: t.tipo, cliente: t.cliente || t.canal || '', desde: Date.now(), passo: '' };
    this.gravarEstado();
    this.log(`▶ ${t.tipo} · ${t.cliente || t.canal || (t.tipo === 'convites' ? 'Gmail do robô' : '')} · ${t.id}`);
    let res;
    try {
      t.video = fila.resolver(t.video); t.thumb = fila.resolver(t.thumb);
      if (fila.aindaSincronizando(t)) { this.log(`  … ${t.id}: vídeo ainda sincronizando no Drive, tento de novo em 3 min`); fila.adiar(this.raiz, t); return; }
      // Rede sem agendamento (ou além do que ela agenda): o pedido espera na fila até 3 min antes da hora.
      if (redes.aindaNaoEHora(t)) { const falta = (new Date(t.quando) - Date.now()) / 60e3; fila.adiar(this.raiz, t, Math.max(1, Math.min(60, Math.floor(falta - 3)))); return; }
      const problemas = fila.validar(t);
      res = problemas.length ? { ok: false, erro: 'pedido inválido: ' + problemas.join('; ') } : await this.executar(t);
      if (res.adiar) { this.log(`  … ${t.id}: ${res.erro}`); fila.adiar(this.raiz, t, 60); res = null; return; } // limite do dia da conta
      // 25/12 (Além, short de 06/01): Chrome travado ao abrir o Studio. Se nada subiu ainda, renova o Chrome e tenta 1 vez mais.
      if (/^TRAVOU/.test(res.erro || '') && !/rascunho no canal/.test(res.erro || '')) {
        this.log('  ! o Chrome travou ao abrir o Studio: renovo o Chrome e tento esta tarefa de novo');
        try { await chrome.fecharGracioso(); } catch (e) { this.log(`  ! não renovei o Chrome: ${e.message}`); }
        res = await this.executar(t);
        if (!res.ok && res.erro) res.erro += ' (já na 2ª tentativa, com o Chrome renovado)';
      }
      fila.concluir(this.raiz, t, res);
      await this.depois(t, res);
    } catch (e) {
      res = res || { ok: false, erro: e.message };
      try { fila.concluir(this.raiz, t, res); } catch {}
    } finally {
      this.ocupado = false; this.atual = null;
      if (res) this.registrar(t, res);
      this.gravarEstado();
    }
  }

  /** Executa no Studio com tempo máximo. Estourou: fecha a aba, solta a conexão e devolve erro (a fila segue). */
  async executar(t) {
    let page, st, estourou = false;
    const lim = limiteMin(t);
    const trabalho = redes.eh(t.tipo)
      // Redes: Chrome próprio da conta (Navegador Euforia), abre, faz e fecha pelo próprio Chrome.
      ? (async () => { const aoPasso = (p, sess) => { if (sess) st = sess; if (this.atual) this.atual.passo = p; }; return redes.executar(t, path.join(this.raiz, 'prints'), (m) => this.log(m), aoPasso); })()
      : (async () => {
      const { ctx } = await chrome.conectar();
      page = await ctx.newPage();
      await page.setViewportSize({ width: 1600, height: 1000 }).catch(() => {});
      await chrome.minimizar(page);
      st = new Studio(page, path.join(this.raiz, 'prints'), (m) => { this.log(m); if (this.atual) this.atual.passo = st?.passo || ''; });
      let r;
      try { r = await st[t.tipo](t); }
      catch (e) { if (st.travado && !/^TRAVOU/.test(e.message)) e.message = `TRAVOU: o Chrome do robô parou de responder (${e.message})`; r = { ok: false, erro: `${e.message}`, ...(e.duplicado ? { status: 'duplicado', duplicado: e.duplicado } : {}), passo: st.passo, print: estourou ? '' : await st.print(`${t.id}-erro`) }; }
      // Toda tarefa termina com o canal pessoal ativo (canal de marca ativo derruba a próxima tarefa de Editor).
      if (!estourou && !process.env.ROBO_STUDIO && !/SEM_LOGIN/.test(r.erro || '')) {
        try { await st.garantirBase(0, true); } catch (e) { this.log(`  ! não voltei ao canal pessoal: ${e.message}`); }
      }
      return r;
    })();
    let timer;
    const relogio = new Promise((res) => { timer = setTimeout(() => { estourou = true; res(null); }, lim * 60e3); });
    let res;
    try {
      res = await Promise.race([trabalho.catch((e) => ({ ok: false, erro: e.message })), relogio]);
      if (res === null) {
        const passo = st?.passo || '';
        this.log(`  ! ${t.id} passou de ${lim} min (parado em "${passo}"): encerro esta tarefa e sigo a fila`);
        const print = st ? await Promise.race([st.print(`${t.id}-tempo`), espera(15000)]).catch(() => '') : '';
        res = { ok: false, erro: `TEMPO: a tarefa passou de ${lim} min parada em "${passo}"; ${st?.rascunho ? 'rascunho no canal: ' + st.rascunho : 'conferir no Studio se ficou rascunho'} e pedir de novo`, passo, print: print || '' };
        trabalho.catch(() => {}); // o que sobrou dela morre com a aba fechada
      }
    } finally {
      clearTimeout(timer);
      try { await Promise.race([(page || st?.page)?.close(), espera(10000)]); } catch {}
      if (estourou && redes.eh(t.tipo)) await nav.fechar(redes.partes(t.tipo).rede, t.conta).catch(() => {});
      else if (estourou) await chrome.desconectar(); // conexão pode ter ficado presa; a próxima tarefa abre uma nova
    }
    return res;
  }

  /** Depois de cada tarefa: varredura guarda a lista; convite aceito pede nova varredura; login caído pausa. */
  async depois(t, res) {
    if (t.tipo === 'canais' && Array.isArray(t.lista)) { try { fs.writeFileSync(path.join(this.raiz, 'canais-lista.json'), JSON.stringify(t.lista)); } catch {} }
    if (t.tipo === 'convites' && res.ok && res.aceitos && res.aceitos.length) {
      try { const lista = JSON.parse(fs.readFileSync(path.join(this.raiz, 'canais-lista.json'), 'utf8')); this.pedir({ tipo: 'canais', lista, origem: 'convites' }); }
      catch { this.log('  ! aceitei convite, mas não achei a lista de canais para conferir de novo'); }
    }
    if (redes.eh(t.tipo)) { // conta de rede caída só marca a conta (ROBO\redes-contas.json); não pausa o YouTube
      if (/SEM_LOGIN_REDE/.test(res.erro || '')) this.log(`  ! ${t.conta} saiu do ${redes.partes(t.tipo).R.nome}: pedir ${redes.partes(t.tipo).rede}_logar`);
      return;
    }
    if (/crash|Target (page, context or browser )?closed|Target closed/i.test(res.erro || '')) this.precisaRenovar = true;
    if (/SEM_LOGIN/.test(res.erro || '')) this.loginCaiu();
    // Tarefa presa ou estourada costuma ser login caído sem a tela de login aparecer: testa já.
    else if (/^(TEMPO|PRESO|TRAVOU)/.test(res.erro || '') && !(await this.testarLogin())) this.loginCaiu();
  }

  registrar(t, res) {
    const quando = new Date().toISOString();
    if (res.ok) this.ultimoOk = { id: t.id, tipo: t.tipo, quando }; else this.ultimoErro = { id: t.id, tipo: t.tipo, erro: String(res.erro || '').slice(0, 300), quando };
    this.historico.unshift({ id: t.id, tipo: t.tipo, cliente: t.cliente || t.canal || t.conta, ok: res.ok, detalhe: res.ok ? (res.aceitos ? `${res.simulacao ? 'simulação · ' : ''}${res.achados.length} convites, ${res.aceitos.length} aceitos` : res.acesso ? `${res.acesso.length} com acesso, ${res.falta.length} sem` : res.feito ? `${res.simulacao ? 'simulação · ' : ''}${res.feito.length} itens` : (res.link || res.canal_nome || res.visibilidade || (res.conta ? `${res.conta}${res.modo ? ' · ' + res.modo : ''}${res.aviso ? ' · ' + res.aviso : ''}` : res.aviso || ''))) : res.erro, hora: quando });
    this.historico = this.historico.slice(0, 50);
    this.log(res.ok ? `✔ ${t.id} ${res.link || res.canal_nome || ''}` : `✖ ${t.id} ${res.erro}`);
  }

  /* ------------------------------------------------------------ login */

  loginCaiu() {
    this.ligado = false; this.login = 'caiu'; this.ultimoTeste = Date.now();
    this.log('⏸ robô pausado: a conta saiu do Chrome do robô. Clique em "Logar conta"; depois do login ele volta sozinho');
  }

  /** "Logar conta": abre o Studio no Chrome do robô e fica olhando; quando o login está feito, religa sozinho. */
  async abrirLogin() {
    this.ligado = false; this.login = 'esperando';
    this.log('Chrome do robô aberto no Studio para login. Entre com a conta; quando o Studio abrir, o robô volta sozinho (pode fechar a janela no X)');
    try { await chrome.abrirParaLogin(); } catch (e) { this.log(`  ! não abri o Chrome para login: ${e.message}`); }
    this.onEstado(this.estado());
  }

  /** Teste ativo: abre o Studio numa aba e vê se cai na tela de login. true = logado. */
  async testarLogin() {
    if (process.env.ROBO_STUDIO) return true;
    let page;
    try {
      const { ctx } = await chrome.conectar();
      page = await ctx.newPage();
      await chrome.minimizar(page);
      await page.goto('https://studio.youtube.com/', { waitUntil: 'domcontentloaded', timeout: 60000 });
      await espera(4000);
      return !/accounts\.google\.com|ServiceLogin|signin/i.test(page.url());
    } catch { return false; }
    finally { try { await Promise.race([page?.close(), espera(10000)]); } catch {} }
  }

  /** Vigia do login (a cada 30 s): esperando o Henrique → olha as abas sem mexer; login caído → testa a cada 15 min. */
  async vigiarLogin() {
    if (this.login === 'ok' || this.ocupado || this.vigiando) return;
    this.vigiando = true;
    try {
      if (this.login === 'esperando') {
        const v = await chrome.loginNaTela();
        if (v.tela) { this.okDesde = 0; return; }                  // ainda na tela de login do Google
        if (v.studio) this.okDesde = this.okDesde || Date.now();
        else if (!this.okDesde) this.okDesde = Date.now() + 60e3;  // janela fechada no X: confere com teste ativo em 1 min
        // Espera 1 min com o Studio aberto antes de religar: dá tempo de o Chrome gravar o login.
        if (this.okDesde && Date.now() - this.okDesde > 60e3) {
          if (await this.testarLogin()) { this.religar('login feito'); } else { this.okDesde = 0; this.login = 'caiu'; this.log('  ! o login ainda não está valendo no Studio'); }
        }
      } else if (this.login === 'caiu' && Date.now() - (this.ultimoTeste || 0) > 15 * 60e3) {
        this.ultimoTeste = Date.now();
        if (await this.testarLogin()) this.religar('o login voltou');
      }
    } finally { this.vigiando = false; this.onEstado(this.estado()); }
  }

  religar(motivo) {
    this.login = 'ok'; this.okDesde = 0; this.ligado = true;
    this.log(`▶ robô religado sozinho (${motivo})`);
  }

  /* ------------------------------------------------------------ manutenção */

  /** 24/12: Chrome aberto há dias chegou a ~7 GB e as abas davam "Page crashed". Com o robô parado e o login ok,
   *  fecha o Chrome do jeito certo a cada 6 h (ou logo após uma aba quebrar); a próxima tarefa abre um limpo, já logado. */
  async renovarChrome(motivo) {
    if (this.ocupado || this.login !== 'ok' || process.env.ROBO_STUDIO) return false;
    if (!(await chrome.portaViva())) return false;
    this.ocupado = true;
    try { this.log(`  · renovando o Chrome do robô (${motivo}); o login fica salvo`); await chrome.fecharGracioso(); return true; }
    catch (e) { this.log(`  ! não renovei o Chrome: ${e.message}`); return false; }
    finally { this.ocupado = false; }
  }

  limpar() {
    try {
      const pr = path.join(this.raiz, 'prints'), lim = Date.now() - 15 * 86400e3;
      let n = 0;
      for (const f of fs.readdirSync(pr)) { const p = path.join(pr, f); try { if (fs.statSync(p).mtimeMs < lim) { fs.rmSync(p, { force: true }); n++; } } catch {} }
      if (n) this.log(`  · limpeza: ${n} prints com mais de 15 dias apagados`);
    } catch {}
    try {
      if (fs.existsSync(this.arqLog) && fs.statSync(this.arqLog).size > 5 * 1024 * 1024) {
        fs.rmSync(this.arqLog + '.1', { force: true }); fs.renameSync(this.arqLog, this.arqLog + '.1');
        this.log('  · robo.log grande: o antigo virou robo.log.1');
      }
    } catch {}
  }

  iniciar(intervaloMs = 20000) {
    this.timer = setInterval(() => this.rodada().catch((e) => { this.ocupado = false; this.atual = null; this.log('erro na rodada: ' + e.message); }), intervaloMs);
    if (!SO_REDES) this.timerLogin = setInterval(() => this.vigiarLogin().catch(() => {}), 30000);
    // Janelas de login das redes: confere quem entrou e fecha do jeito certo; Chrome de conta parado fecha sozinho.
    this.timerRedes = setInterval(() => { if (this.vigiandoRedes) return; this.vigiandoRedes = true;
      redes.vigiarLogins((m) => this.log(m)).then(() => (this.ocupado ? null : nav.fecharParados())).catch(() => {}).finally(() => { this.vigiandoRedes = false; this.onEstado(this.estado()); }); }, Number(process.env.ROBO_VIGIA_REDES_MS || 30000));
    this.timerEstado = setInterval(() => this.gravarEstado(), 60000);
    this.limpar(); this.timerLimpeza = setInterval(() => this.limpar(), 24 * 3600e3);
    if (!SO_REDES) this.timerRenovar = setInterval(() => {
      const motivo = this.precisaRenovar ? 'uma aba quebrou' : chrome.idadeChrome() > 6 * 3600e3 ? 'aberto há mais de 6 h' : '';
      if (motivo) this.renovarChrome(motivo).then((ok) => { if (ok) this.precisaRenovar = false; }).catch(() => {});
    }, 5 * 60e3);
    // 12/12 (Henrique): confere o Gmail da conta do robô e aceita convites de canal UMA vez por dia (não a cada 2 h).
    // A hora do último pedido fica em ROBO\convites-ultimo.txt, assim reiniciar o robô não faz pedir de novo.
    const marca = path.join(this.raiz, 'convites-ultimo.txt');
    const convite = () => { try {
      const ult = fs.existsSync(marca) ? Number(fs.readFileSync(marca, 'utf8')) || 0 : 0;
      if (Date.now() - ult < 23 * 3600e3) return;
      if (fs.readdirSync(path.join(this.raiz, 'fila')).some((n) => n.includes('-convites-'))) return;
      // 12/12: lê o Gmail de TODAS as contas logadas (ROBO\\contas.json: {"0": ..., "1": ...}).
      let aus = [0]; try { aus = Object.keys(JSON.parse(fs.readFileSync(path.join(this.raiz, 'contas.json'), 'utf8'))).map(Number).filter((n) => n >= 0 && n < 10); if (!aus.length) aus = [0]; } catch {}
      for (const au of aus) this.pedir({ tipo: 'convites', au });
      fs.writeFileSync(marca, String(Date.now()));
    } catch {} };
    if (!process.env.ROBO_STUDIO && !SO_REDES) { setTimeout(convite, 5 * 60e3); this.timerConvites = setInterval(convite, 3600e3); }
    // 21/12: todo dia, das 5h às 7h, lista os vídeos repetidos dos canais em ROBO\\relatorios\\duplicados-AAAA-MM-DD.json (só leitura).
    const marcaDup = path.join(this.raiz, 'duplicados-ultimo.txt');
    const dups = () => { try {
      const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Recife', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
      if (h < 5 || h >= 7) return;
      const ult = fs.existsSync(marcaDup) ? Number(fs.readFileSync(marcaDup, 'utf8')) || 0 : 0;
      if (Date.now() - ult < 20 * 3600e3) return;
      const lista = JSON.parse(fs.readFileSync(path.join(this.raiz, 'canais-duplicados.json'), 'utf8'));
      if (!lista.length) return;
      this.pedir({ tipo: 'duplicados', lista, origem: 'diario' });
      fs.writeFileSync(marcaDup, String(Date.now()));
    } catch (e) { this.log('  ! relatório de duplicados: ' + e.message); } };
    if (!process.env.ROBO_STUDIO && !SO_REDES) this.timerDup = setInterval(dups, 20 * 60e3);
    this.gravarEstado();
    this.log(`robô ${VERSAO} no ar · pasta ${this.raiz}`);
  }

  parar() { for (const k of ['timer', 'timerLogin', 'timerRedes', 'timerEstado', 'timerLimpeza', 'timerConvites', 'timerDup', 'timerRenovar']) clearInterval(this[k]); }

  /** Pedido manual pela janela (ex.: conferir um canal). */
  pedir(t) {
    const id = `${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}-${t.tipo}-${Math.random().toString(36).slice(2, 6)}`;
    fs.writeFileSync(path.join(this.raiz, 'fila', `${id}.json`), JSON.stringify({ id, ...t }, null, 2));
    this.log(`pedido criado: ${id}`);
    return id;
  }
}

module.exports = { Robo, VERSAO };
