// Ações no YouTube Studio pelo Chrome do robô (Chrome de verdade, perfil próprio, controlado por playwright-core).
// A sessão é a da conta Editor, logada UMA vez à mão pelo Henrique no perfil "persist:robo-youtube".
// O robô NUNCA digita senha. Se cair na tela de login, para e avisa.
// Os seletores são do Studio de dez/2026 (Polymer). Se o YouTube mudar a tela, a tarefa falha com print e o erro
// diz qual passo quebrou; é só ajustar o seletor aqui.
const fs = require('node:fs');
const path = require('node:path');
const dup = require('./duplicado');

const S = {
  arquivo: 'ytcp-uploads-file-picker input[type="file"], input[type="file"][name="Filedata"]',
  titulo: '#title-textarea #textbox, ytcp-social-suggestions-textbox#title-textarea #textbox',
  descricao: '#description-textarea #textbox, ytcp-social-suggestions-textbox#description-textarea #textbox',
  naoInfantil: 'tp-yt-paper-radio-button[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"]',
  maisOpcoes: '#toggle-button',
  tags: '#tags-container input#text-input, ytcp-form-input-container#tags-container input',
  thumb: 'input#file-loader',
  proximo: '#next-button',
  pronto: '#done-button',
  vis: { privado: 'tp-yt-paper-radio-button[name="PRIVATE"]', nao_listado: 'tp-yt-paper-radio-button[name="UNLISTED"]', publico: 'tp-yt-paper-radio-button[name="PUBLIC"]' },
  agendarAbrir: '#second-container-expand-button',
  agendarData: '#datepicker-trigger',
  agendarDataInput: 'ytcp-date-picker tp-yt-paper-input input, ytcp-date-picker input',
  agendarHora: 'ytcp-datetime-picker #time-of-day-container input, #time-of-day-container tp-yt-paper-input input',
  link: 'span.video-url-fadeable a, a.ytcp-video-info, ytcp-video-info a',
  progresso: 'ytcp-video-upload-progress .progress-label, .progress-label',
  fechar: '#close-button, ytcp-button#close-button',
};

// Telas de Personalização e Configurações (mapeadas em 08/12 no canal Flau, só leitura; ROBO\\mapa-studio.json).
const C = {
  nome: 'ytcp-channel-editing-channel-name input',
  handle: 'ytcp-channel-editing-channel-handle input',
  descricao: '#description-textbox div#textbox',
  email: '#business-email input',
  link: 'ytcp-channel-link-item',
  addLink: 'ytcp-button:has-text("Adicionar link"), button:has-text("Adicionar link")',
  publicar: '#publish-button',
  descartar: '#discard-changes-button',
  img: { banner: 'ytcp-banner-upload', foto: 'ytcp-profile-image-upload', marca: 'ytcp-video-watermark-upload' },
  recortePronto: 'ytcp-dialog#editor-dialog #done-button',
  config: '#settings-item',
  dialogo: '#settings-dialog',
  dialogoVisivel: '#settings-dialog tp-yt-paper-dialog#dialog, #settings-dialog-title',
  pais: '#country-of-residence-select',
  palavras: '#keywords-container input#text-input, #keywords-container input',
  padTitulo: '#settings-dialog #title-textarea textarea',
  padDescricao: '#settings-dialog #description-textarea textarea',
  padTags: '#settings-dialog #tags-container input',
  padCategoria: '#settings-dialog #category-select',
  padIdioma: '#settings-dialog #audio-language',
  salvarConfig: '#settings-dialog #submit-button, #submit-button',
  cancelarConfig: '#settings-dialog #cancel-button',
  criar: 'ytcp-header ytcp-button.ytcpAppHeaderCreateIcon, ytcp-header ytcp-button:has-text("Criar"), ytcp-button#create-icon',
  plDialogo: 'ytcp-playlist-creation-dialog',
  plCriar: 'ytcp-playlist-creation-dialog #create-button',
  plFechar: 'ytcp-playlist-creation-dialog #close-button',
};
const VIS_PL = { publico: 'PUBLIC', nao_listado: 'UNLISTED', privado: 'PRIVATE' }; // test-id dos itens ("Particular" = PRIVATE)

const BASE = process.env.ROBO_STUDIO || 'https://studio.youtube.com';
const GMAIL = process.env.ROBO_GMAIL || 'https://mail.google.com';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

class Studio {
  /** page = aba do Chrome do robô (playwright-core ligado ao Chrome real por CDP). */
  constructor(page, pastaPrints, log) {
    this.page = page; this.prints = pastaPrints; this.log = log; this.passo = '';
    try { this.mapa = JSON.parse(fs.readFileSync(path.join(pastaPrints, '..', 'canais.json'), 'utf8')); } catch { this.mapa = {}; }
    // Canal pessoal de cada conta (authuser → nome no seletor). O acesso de Editor no Studio é dado ao e-mail, e o Studio só
    // abre esses canais com o canal pessoal ATIVO (08/12: estrategia@ → "Aías Albuquerque"). Arquivo ROBO\\contas.json: {"0": "Nome"}.
    try { this.base = JSON.parse(fs.readFileSync(path.join(pastaPrints, '..', 'contas.json'), 'utf8')); } catch { this.base = {}; }
    this.baseId = {};
    // Mapa antigo (texto, sem conferência pelo ID) pode estar errado: só vale o que foi conferido pela URL do Studio.
    for (const k of Object.keys(this.mapa)) if (!this.mapa[k] || typeof this.mapa[k] !== 'object' || !this.mapa[k].ok) delete this.mapa[k];
  }

  /** 25/12: o Studio às vezes navega sozinho no meio da leitura ("Execution context was destroyed"); espera a página e tenta de novo (até 3x). */
  async js(code) {
    // 25/12 (Além, 15h25–15h48): com o Chrome travado o evaluate não volta nunca e o teto da página não pega.
    // Cada leitura tem 60 s; estourou, a aba fica marcada como travada e tudo depois falha na hora (TRAVOU).
    if (this.travado) throw new Error('TRAVOU: o Chrome do robô parou de responder');
    for (let i = 0; ; i++) {
      let teto;
      const limite = new Promise((_, nao) => { teto = setTimeout(() => { this.travado = true; nao(new Error('TRAVOU: o Chrome do robô parou de responder (leitura da página passou de 60 s)')); }, (Number(process.env.ROBO_TETO_JS_S) || 60) * 1000); });
      try { return await Promise.race([this.page.evaluate(code), limite]); }
      catch (e) {
        if (i >= 2 || !/Execution context was destroyed|Cannot find context|navigat/i.test(e.message)) throw e;
        await this.page.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {});
        await espera(1500);
      } finally { clearTimeout(teto); }
    }
  }

  async ir(url) {
    if (this.travado) throw new Error('TRAVOU: o Chrome do robô parou de responder');
    // fix25 (22/12): canal aberto por outra conta (authuser) perde a conta nas telas seguintes; repõe o authuser
    if (this.auCanal && /studio\.youtube\.com\/channel\//.test(url) && !/[?&]authuser=/.test(url)) url += (url.includes('?') ? '&' : '?') + 'authuser=' + this.auCanal;
    // 25/12 (Dr. Gustavo, Fatos, Elis): o Studio às vezes não termina de "carregar" em 90 s, mas a página já está lá.
    // Timeout: se a tela já abriu no endereço pedido, segue; senão tenta mais uma vez esperando só o início da navegação.
    // 25/12 (Além, short de 06/01): o Chrome travou e a 2ª tentativa ficou 20 min parada. Teto de 4 min para abrir a página:
    // passou disso vira TRAVOU, o robô renova o Chrome e tenta a tarefa mais uma vez.
    let teto;
    const travou = new Promise((_, nao) => { teto = setTimeout(() => { this.travado = true; nao(new Error('TRAVOU: a página do Studio não abriu em 4 min (Chrome travado)')); }, (Number(process.env.ROBO_TETO_PAGINA_S) || 240) * 1000); });
    try { await Promise.race([this.abrir(url), travou]); } finally { clearTimeout(teto); }
    await espera(2500);
    const u = (() => { try { const x = new URL(this.page.url()); return x.host + x.pathname; } catch { return this.page.url(); } })(); // só host+caminho: a busca do Gmail tem "accounts.google.com" no #
    if (/accounts\.google\.com|ServiceLogin|signin/i.test(u)) throw new Error('SEM_LOGIN: a conta saiu do perfil do robô; clicar em "Logar conta" no robô e entrar de novo');
    if (/studio\.youtube\.com\/channel\//.test(url)) await this.passarSemPermissao(url);
  }

  async abrir(url) {
    // 25/12 (Dr. Gustavo, 18h): a tela de envio/conteúdo às vezes não termina de carregar, mas já funciona.
    // Nas telas /videos não espera o carregamento todo: segue quando a navegação começa e dá até 45 s para o resto.
    if (/studio\.youtube\.com\/channel\/[^/]+\/videos/.test(url)) {
      await this.page.goto(url, { waitUntil: 'commit', timeout: 90000 });
      await this.page.waitForLoadState('domcontentloaded', { timeout: 45000 }).catch(() => this.log('  · a tela segue carregando; sigo assim mesmo'));
      return;
    }
    try { await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 }); }
    catch (e) {
      if (!/Timeout/i.test(String(e && e.message))) throw e;
      const caminho = (x) => { try { return new URL(x).pathname.replace(/\/$/, ''); } catch { return x; } };
      const chegou = caminho(this.page.url()) === caminho(url) && (await this.js('document.body ? document.body.innerText.length : 0').catch(() => 0)) > 200;
      if (chegou) this.log('  · a página demorou para terminar de carregar, mas já abriu; sigo');
      else {
        this.log('  · a página não abriu em 90 s; tento de novo');
        await this.page.goto(url, { waitUntil: 'commit', timeout: 90000 });
        await this.page.waitForLoadState('domcontentloaded', { timeout: 60000 }).catch(() => {});
      }
    }
  }

  /** fix24 (19/12, Henrique): o Studio às vezes mostra "Ops, você não tem permissão" mesmo com acesso; clicar em
   *  "Voltar ao Studio" / "Ir ao Studio" entra normal. Clica no botão, espera e reabre a URL pedida (até 2 vezes). */
  async passarSemPermissao(url) {
    const negado = async () => /não tem permissão para acessar esta página|don't have permission to access this page/i.test(await this.js('document.body ? document.body.innerText.slice(0, 1500) : ""').catch(() => ''));
    for (let i = 0; i < (this._sondando === 'lembrado' ? 1 : this._sondando ? 0 : 2) && (await negado()); i++) {
      this.log('  · Studio disse "sem permissão": cliquei em ir ao Studio e tento de novo');
      const bt = this.page.locator('a, button, ytcp-button, tp-yt-paper-button').filter({ hasText: /Voltar ao Studio|Ir (para o|ao|para) (YouTube )?Studio|Go to (YouTube )?Studio|Back to Studio/i }).first();
      await bt.click({ timeout: 8000 }).catch(() => {});
      await this.page.waitForLoadState('domcontentloaded').catch(() => {});
      await espera(5000);
      const canal = (url.match(/\/channel\/(UC[\w-]{22})/) || [])[1];
      if (canal && this.page.url().includes(`/channel/${canal}`) && !(await negado())) return;
      await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
      await espera(4000);
    }
    if (!this._sondando && (await negado())) await this.pelaNavegacao(url, negado);
  }

  /** 25/12 (Junior Campos/KIAI, conta 4): o painel do canal abre, mas o link direto de outra tela dá "sem permissão".
   *  Abre o painel e chega na tela pelo menu do próprio Studio (Conteúdo, aba Shorts, Criar › Enviar vídeos). */
  async pelaNavegacao(url, negado) {
    const m = url.match(/\/channel\/(UC[\w-]{22})(\/[^?#]*)?/);
    if (!m || !m[2] || m[2] === '/') return;
    const resto = m[2];
    const painel = `${BASE}/channel/${m[1]}${this.auCanal ? `?authuser=${this.auCanal}` : ''}`;
    await this.page.goto(painel, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
    await espera(5000);
    if (await negado()) return;
    this.log(`  · o link direto deu "sem permissão"; abro ${resto} pelo menu do Studio`);
    if (/^\/videos/.test(resto)) {
      const menu = this.page.locator('ytcp-navigation-drawer a[href*="/videos"], #menu-paper-icon-item-1').first();
      await menu.click({ timeout: 10000 }).catch(() => {});
      await espera(5000);
      if (/\/videos\/short/.test(resto)) {
        await this.page.locator('#tabsContent tp-yt-paper-tab, tp-yt-paper-tab, [role="tab"]').filter({ hasText: /^\s*Shorts\s*$/i }).first().click({ timeout: 8000 }).catch(() => {});
        await espera(4000);
      }
      if (/[?&]d=ud\b/.test(url)) {
        await this.page.locator('ytcp-button#create-icon, #create-icon').first().click({ timeout: 10000 }).catch(() => {});
        await espera(1500);
        await this.page.locator('tp-yt-paper-item#text-item-0, tp-yt-paper-item').filter({ hasText: /Enviar vídeos|Upload videos/i }).first().click({ timeout: 10000 }).catch(() => {});
        await espera(3000);
      }
    } else {
      await this.page.locator(`ytcp-navigation-drawer a[href*="${resto.split('/')[1]}"]`).first().click({ timeout: 10000 }).catch(() => {});
      await espera(5000);
    }
  }

  async achar(sel, ms = 30000) {
    try { await this.page.locator(sel).first().waitFor({ state: 'visible', timeout: ms }); return true; }
    catch { throw new Error(`não achei na tela: ${sel}`); }
  }

  async clicar(sel, ms) {
    await this.achar(sel, ms);
    const el = this.page.locator(sel).first();
    await el.evaluate((e) => e.scrollIntoView({ block: 'center' })).catch(() => {});
    try { await el.click({ timeout: 8000 }); }
    catch { await el.click({ force: true, timeout: 8000 }).catch(() => el.evaluate((e) => e.click())); }
    await espera(700);
  }

  /** O Studio só abre o canal ATIVO da conta. Troca pelo youtube.com/channel_switcher, lembrando ID → {nome, au} em canais.json.
   *  Várias contas Google podem estar logadas no mesmo perfil (botão "Logar conta" → Adicionar conta): cada uma é um authuser.
   *  Trava (08/12, caso Sônia × Aías): só vale se a URL do Studio mostrar o ID pedido; se o Studio redirecionar para outro canal,
   *  NÃO é o canal certo, mesmo sem mensagem de "sem permissão". */
  async noCanal(canal) {
    const url = this.page.url();
    if (!url.includes(`/channel/${canal}`)) return false;
    const negado = async () => /não tem permissão|don't have permission|you don't have access|não tem acesso/i.test(await this.js('document.body ? document.body.innerText.slice(0, 3000) : ""').catch(() => ''));
    if (process.env.ROBO_STUDIO) return !(await negado());
    // 25/12 (Junior Campos/KIAI): o "sem permissão" às vezes aparece segundos depois de a página abrir, e o robô achava que
    // tinha entrado. Só vale como dentro do canal quando o nome do canal aparece no Studio e o aviso não veio.
    const nome = () => this.js(`(() => { const e = document.querySelector('#entity-name, ytcp-navigation-drawer #channel-title'); return e ? (e.innerText || '').trim() : ''; })()`).catch(() => '');
    for (let i = 0; i < 12; i++) {
      if (await negado()) return false;
      if (await nome()) { await espera(1500); return !(await negado()) && this.page.url().includes(`/channel/${canal}`); }
      await espera(1000);
    }
    this.log('  · o Studio abriu, mas não mostrou o nome do canal em 12 s: conto como sem acesso por esta conta');
    return false;
  }

  /** Clica no canal de nome EXATO no seletor da conta au, com next= para o Studio do canal pedido. */
  async trocarPara(nome, au, proximo) {
    await this.ir(`https://www.youtube.com/channel_switcher?authuser=${au}&next=${encodeURIComponent(proximo)}`);
    const itens = this.page.locator('ytd-account-item-renderer');
    // fix22 (19/12): o seletor de canais passou a levar ~17 s para mostrar a lista; sem esperar, contava 0 e dava "não abre o Studio".
    for (let i = 0; i < 45 && !(await itens.count().catch(() => 0)); i++) await espera(1000);
    const n = await itens.count();
    for (let i = 0; i < n; i++) {
      const it = itens.nth(i);
      const t = (((await it.locator('#channel-title').first().innerText().catch(() => '')) || (await it.innerText().catch(() => ''))).split('\n')[0] || '').trim();
      if (t !== nome) continue;
      await it.click();
      await this.page.waitForLoadState('domcontentloaded').catch(() => {});
      await espera(3000);
      return true;
    }
    return false;
  }

  /** ID do canal ativo da conta au (no account_advanced o ID fica num campo input). */
  async ativoId(au = 0) {
    await this.ir(`https://www.youtube.com/account_advanced?authuser=${au}`);
    for (let i = 0; i < 8; i++) {
      const id = await this.js(`(() => { const v = [...document.querySelectorAll('input')].map((i) => i.value || '').find((v) => /^UC[\\w-]{22}$/.test(v)); if (v) return v; const m = (document.body.innerText || '').match(/UC[\\w-]{22}/); return m ? m[0] : ''; })()`);
      if (id) return id;
      await espera(1000);
    }
    return '';
  }

  /** Deixa ATIVO o canal pessoal da conta (sem ele o Studio nega os canais de cliente).
   *  Depois do clique o account_advanced demora a mudar: relê por até 25 s. Na 1ª vez confere o nome na página. */
  async garantirBase(au = 0, forcar = false) {
    const nome = this.base[String(au)];
    if (!nome || process.env.ROBO_STUDIO) return;
    const antes = await this.ativoId(au);
    // forcar (fim de tarefa): o account_advanced demora a refletir a troca e ainda mostra o canal pessoal; troca sempre.
    if (!forcar && this.baseId[au] && antes === this.baseId[au]) return;
    await this.trocarPara(nome, au, 'https://www.youtube.com/account_advanced');
    const fim = Date.now() + 25000;
    let id = '';
    while (Date.now() < fim) {
      id = await this.ativoId(au);
      if (this.baseId[au] ? id === this.baseId[au] : (id && id !== antes) || (id && (await this.js('document.body ? document.body.innerText : ""')).includes(nome))) break;
      await espera(2500);
    }
    if (this.baseId[au] && id !== this.baseId[au]) throw new Error(`não consegui voltar ao canal pessoal "${nome}" da conta ${au}`);
    if (!this.baseId[au]) {
      const txt = await this.js('document.body ? document.body.innerText : ""');
      if (!id || !String(txt).includes(nome)) throw new Error(`não confirmei o canal pessoal "${nome}" da conta ${au}`);
      this.baseId[au] = id;
    }
  }

  /** Abre o Studio do canal pelo ID. 1º direto (vale para quem tem permissão de Studio, o caso da maioria dos clientes);
   *  2º, para canal da própria conta (conta de marca), troca pelo seletor do youtube.com com next=. Sempre confere o ID
   *  na URL do Studio: se o Studio cair em outro canal, NÃO aceita (caso Sônia × Aías, 08/12). */
  async ativarCanal(canal, dica, soDireto) {
    // fix11: o seletor de canais às vezes ainda está carregando (só "All channels" + spinner); lentidão não pode virar "sem acesso".
    try { return await this.ativarCanal1(canal, dica, soDireto); }
    catch (e) {
      if (soDireto === true || !/não abre o Studio deste canal/.test(String(e && e.message))) throw e;
      this.log('  · não achei o canal na 1ª tentativa; espero a lista de canais carregar e tento de novo');
      await espera(10000);
      this._contas = null;
      return await this.ativarCanal1(canal, dica, 'pular'); // o caminho direto já foi tentado: só a troca
    }
  }

  async ativarCanal1(canal, dica, soDireto) {
    const alvo = `${BASE}/channel/${canal}`; this.auCanal = 0;
    if (process.env.ROBO_STUDIO) { await this.ir(alvo); return 'direto'; }
    let aus = Object.keys(this.base).length ? Object.keys(this.base).map(Number) : [0];
    // 25/12 (Dr. Gustavo, conta 2): a conta que já abriu este canal vai primeiro; cada conta errada custava ~1 min de "sem permissão".
    const lembrado = this.mapa[canal];
    if (lembrado && Number.isInteger(lembrado.au)) aus = [lembrado.au, ...aus.filter((a) => a !== lembrado.au)];
    // 25/12 (Regina): com cargo limitado o painel do canal pode dar "sem permissão" e a tela Conteúdo abrir. Confere as duas.
    const entrar = async (au, falar) => {
      for (const tela of ['', '/videos/short', '/videos/upload']) { // /videos/short = o caminho do script do PC
        await this.ir((au ? `${alvo}${tela}?authuser=${au}` : `${alvo}${tela}`));
        if (await this.noCanal(canal)) return true;
        if (falar) { let p = ''; try { const x = new URL(this.page.url()); p = x.pathname + x.search; } catch {} this.log(`    ${tela || 'painel'}${au ? ' com authuser=' + au : ' sem authuser'}: não entrou (abriu ${p.slice(0, 90)})`); }
      }
      return false;
    };
    const tentar = async (nome, au) => {
      this.log(`  · troca de canal: "${nome}" na conta ${au}`);
      if (!(await this.trocarPara(nome, au, alvo))) { this.log('    não achei esse nome na troca de canal'); return false; }
      const antes = this._sondando; this._sondando = 'lembrado';
      try {
        if (await entrar(au, true)) { this.auCanal = au; return true; } // fix23 (19/12): canal de outra conta (ex.: operacional = 2) precisa do authuser
        // 25/12 (Junior Campos/KIAI na conta 4): depois da troca, com ?authuser o Studio volta para outro canal;
        // SEM authuser ele abre o canal trocado. Tenta assim e, dando certo, as telas seguintes vão sem authuser.
        if (au) { this.auCanal = 0; if (await entrar(0, true)) { this.log('  · canal abriu pela troca sem authuser'); return true; } }
      } finally { this._sondando = antes; }
      await this.garantirBase(au); // troca errada: volta ao canal pessoal antes de seguir
      return false;
    };
    const m = this.mapa[canal];
    // 25/12 (Junior Campos): canal que já abriu pela troca vai direto para a troca (o link direto só dava "sem permissão").
    const trocaConhecida = soDireto !== true && m && m.nome;
    if (trocaConhecida && await tentar(m.nome, m.au || 0)) return 'troca';
    if (soDireto !== 'pular') try {
      for (const au of aus) {
        // Sondar conta por conta: só a conta lembrada ganha 1 clique em "Ir ao Studio"; nas outras, "sem permissão" = não é aqui.
        this._sondando = lembrado && lembrado.au === au ? 'lembrado' : true;
        await this.garantirBase(au);
        if (await entrar(au)) { this.auCanal = au; if (!lembrado || lembrado.au !== au) this.lembrar(canal, (lembrado && lembrado.nome) || '', au); return 'direto'; }
      }
    } finally { this._sondando = false; }
    if (soDireto === true) throw new Error('não abre direto (pode ser conta de marca: tentar pela troca)');
    const sem = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    // Nome parecido: todas as palavras do cliente (até 2 primeiras com 4+ letras) no nome do canal. Sempre conferido pelo ID.
    const palavras = sem(dica).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !['consultoria', 'instituto', 'assessoria'].includes(w)).slice(0, 2);
    if (palavras.length) for (const c of await this.contas()) for (const nome of c.canais) {
      if (!palavras.every((w) => sem(nome).includes(w))) continue;
      if (await tentar(nome, c.au)) { this.lembrar(canal, nome, c.au); return 'troca'; }
    }
    // fix16 (12/12, caso "Valicir Trebien" × "Vali Trebien"): se nenhum nome bateu inteiro, tenta até 3 canais que tenham
    // QUALQUER palavra de 5+ letras do cliente (ex.: sobrenome). Sempre conferido pelo ID, então troca errada não passa.
    const soltas = sem(dica).split(/[^a-z0-9]+/).filter((w) => w.length >= 5 && !['consultoria', 'instituto', 'assessoria'].includes(w));
    let tentativas = 0;
    if (soltas.length) for (const c of await this.contas()) for (const nome of c.canais) {
      if (tentativas >= 3) break;
      if (palavras.length && palavras.every((w) => sem(nome).includes(w))) continue; // já tentado acima
      if (!soltas.some((w) => sem(nome).includes(w))) continue;
      tentativas++;
      if (await tentar(nome, c.au)) { this.lembrar(canal, nome, c.au); return 'troca'; }
    }
    throw new Error('a conta do robô não abre o Studio deste canal (pedir acesso de Editor no Studio para um dos e-mails do robô)');
  }

  /** Lista as contas Google logadas no perfil do robô e os canais que cada uma enxerga. */
  async contas() {
    if (this._contas) return this._contas;
    const lista = [], vistos = new Set();
    for (let au = 0; au < 8; au++) {
      try { await this.ir(`https://www.youtube.com/channel_switcher?authuser=${au}`); } catch (e) { if (au === 0) throw e; break; }
      // fix11: espera a lista sair do spinner (até ~15 s) antes de ler
      for (let i = 0; i < 45; i++) { if (await this.js(`document.querySelectorAll('ytd-account-item-renderer').length`).catch(() => 0)) break; await espera(1000); }
      const dados = await this.js(`(() => {
        const nomes = [...document.querySelectorAll('ytd-account-item-renderer')].map((e) => ((e.querySelector('#channel-title') || e).innerText || '').split('\\n')[0].trim()).filter(Boolean);
        const m = (document.body.innerText || '').match(/[\\w.+-]+@[\\w-]+\\.[\\w.]+/);
        return { nomes, email: m ? m[0] : '' };
      })()`);
      const chave = dados.email || dados.nomes.join('|');
      if (!dados.nomes.length || vistos.has(chave)) break; // authuser inexistente cai na conta 0: para
      vistos.add(chave);
      lista.push({ au, email: dados.email, canais: [...new Set(dados.nomes)] });
    }
    this._contas = lista;
    return lista;
  }

  /** Grava um caminho no ROBO\canais.json. 25/12: relê o arquivo e junta antes de gravar (entrada escrita à mão com o
   *  robô aberto não some) e nunca apaga entrada: troca que falhou fica no arquivo e é tentada de novo na próxima vez. */
  lembrar(canal, nome, au = 0) {
    if (!canal) return;
    const arq = path.join(this.prints, '..', 'canais.json');
    let disco = {}; try { disco = JSON.parse(fs.readFileSync(arq, 'utf8')) || {}; } catch {}
    const antigo = disco[canal] || (this.mapa || {})[canal] || {};
    disco[canal] = { ...antigo, nome: nome || antigo.nome || '', au, ok: true };
    this.mapa = { ...(this.mapa || {}), ...disco };
    try { fs.writeFileSync(arq, JSON.stringify(disco, null, 2)); } catch {}
  }

  /** Campo contenteditable do Studio (título/descrição): apaga e escreve. */
  /** Texto atual de um campo do Studio (contenteditable ou input). */
  async textoDe(sel) {
    return this.page.locator(sel).first().evaluate((e) => (e.value !== undefined ? e.value : e.innerText) || '').catch(() => '');
  }

  async escrever(sel, texto) {
    await this.achar(sel);
    const el = this.page.locator(sel).first();
    // O diálogo de envio sobrepõe cabeçalho/rodapé ao campo; foca por código em vez de clicar.
    await el.evaluate((e) => { e.scrollIntoView({ block: 'center' }); e.focus(); });
    await this.page.keyboard.press('Control+A');
    await this.page.keyboard.press('Delete');
    await this.page.keyboard.insertText(texto);
    await espera(500);
  }

  async arquivo(sel, caminho) {
    const el = this.page.locator(sel).first();
    await el.waitFor({ state: 'attached', timeout: 60000 }).catch(() => { throw new Error(`campo de arquivo não encontrado: ${sel}`); });
    await this.subir(el, caminho);
    await espera(1500);
  }

  /** fix18 (12/12): com connectOverCDP o Playwright recusa setInputFiles acima de 50 MB ("browser not co-located").
   *  Pelo CDP (DOM.setFileInputFiles) o Chrome lê o arquivo direto do disco do PC, sem limite de tamanho. */
  async subir(loc, caminho) {
    const marca = 'u' + Date.now() + Math.random().toString(36).slice(2, 6);
    try {
      await loc.evaluate((e, m) => e.setAttribute('data-robo-up', m), marca);
      const cdp = await this.page.context().newCDPSession(this.page);
      try {
        const { result } = await cdp.send('Runtime.evaluate', { expression: `document.querySelector('[data-robo-up="${marca}"]')` });
        if (!result || !result.objectId) throw new Error('campo de arquivo sumiu');
        await cdp.send('DOM.setFileInputFiles', { files: [caminho], objectId: result.objectId });
      } finally { await cdp.detach().catch(() => {}); }
    } catch (e) {
      this.log('  · envio pelo CDP falhou (' + String(e && e.message).slice(0, 80) + '); tento pelo Playwright');
      await loc.setInputFiles(caminho);
    }
  }

  async print(nome) {
    try { const arq = path.join(this.prints, `${nome}.png`); await this.page.screenshot({ path: arq }); return arq; } catch { return null; }
  }

  async etapa(nome, fn) { this.passo = nome; this.log(`  · ${nome}`); return fn(); }

  /* ------------------------------------------------------------ tarefas */

  /** Abre o Studio do canal e devolve o nome: prova que a conta Editor tem acesso. */
  async conferir(t) {
    await this.etapa('abrir o Studio do canal', () => this.ativarCanal(t.canal, t.cliente));
    // O Studio muda o layout com frequência: em vez de um elemento fixo, espera a página do canal carregar o texto.
    await this.etapa('esperar o painel do canal', async () => {
      const fim = Date.now() + 60000;
      while (Date.now() < fim) {
        const txt = await this.js('document.body ? document.body.innerText.slice(0, 4000) : ""');
        if (/permission|permissão|não tem acesso|don't have access/i.test(txt)) throw new Error('a conta do robô não tem acesso a este canal (pedir ao cliente para dar acesso de Editor)');
        if (txt.length > 20 && /Painel|Dashboard|Conteúdo|Content|Studio/i.test(txt)) return;
        await espera(1000);
      }
      throw new Error('o painel do canal não carregou em 60 s');
    });
    const info = await this.js(`(() => {
      const sel = ['#entity-name', 'ytcp-navigation-drawer #channel-title', '.entity-name', '#channel-title'];
      for (const s of sel) { const e = document.querySelector(s); if (e && e.textContent.trim()) return { nome: e.textContent.trim() }; }
      const linhas = document.body.innerText.split('\\n').map((l) => l.trim()).filter(Boolean);
      const i = linhas.findIndex((l) => /^(Editor|Proprietário|Gerente|Owner|Manager)$/i.test(l));
      return { nome: i > 0 ? linhas[i - 1] : document.title, papel: i >= 0 ? linhas[i] : '' };
    })()`);
    return { ok: true, canal_nome: info.nome, papel: info.papel || '', print: await this.print(`${t.id}-conferir`) };
  }

  /** 22/12: canal que demora mais de `min` minutos encerra a varredura (era sinal de login caído: Roberta ficou 50 min).
   *  Encerra em vez de pular para o próximo: a aba presa seguiria mexendo no Studio junto com o próximo canal. */
  async comLimite(promessa, min, c) {
    let timer;
    const limite = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`PRESO: passou de ${min} min no canal ${c.cliente || c.canal}; varredura interrompida (conferir o login)`)), min * 60e3); });
    try { return await Promise.race([promessa, limite]); }
    finally { clearTimeout(timer); promessa.catch(() => {}); }
  }

  /** Varredura de acesso: quais canais as contas do robô abrem no Studio e quais faltam.
   *  t.lista = [{ canal: 'UC…', cliente: 'Nome' }] (vem das fichas ativas). */
  async canais(t) {
    const contas = await this.etapa('ler as contas logadas', () => this.contas());
    const acesso = [], resto = [], falta = []; let presos = 0;
    // 1ª passada: só acesso direto (canal pessoal ativo); 2ª: troca para conta de marca, voltando ao pessoal no fim de cada uma.
    for (const c of (t.lista || [])) {
      this.passo = `direto ${c.cliente || c.canal}`;
      try { acesso.push({ ...c, como: await this.comLimite(this.ativarCanal(c.canal, c.cliente, true), 4, c) }); presos = 0; }
      catch (e) {
        if (/SEM_LOGIN|TRAVOU/.test(e.message)) throw e;
        // 25/12 (Junior/Regina): na passada direta, estourar o tempo num canal não para a varredura; 2 seguidos = problema de login.
        if (/PRESO/.test(e.message) && ++presos >= 2) throw e;
        resto.push(c);
      }
    }
    for (const c of resto) {
      this.passo = `troca ${c.cliente || c.canal}`;
      try { acesso.push({ ...c, como: await this.comLimite(this.ativarCanal(c.canal, c.cliente, 'pular'), 6, c) }); }
      catch (e) {
        if (/SEM_LOGIN|PRESO|TRAVOU/.test(e.message)) throw e;
        // 25/12: falta com print, endereço e o começo do texto da tela, para ver o que o Studio mostrou.
        const tela = { url: this.page.url(), texto: (await this.js('document.body ? document.body.innerText.replace(/\\s+/g, " ").slice(0, 300) : ""').catch(() => '')), print: await this.print(`canais-falta-${c.canal}`) };
        falta.push({ ...c, erro: e.message, tela });
      }
      try { await this.garantirBase(0); } catch {}
    }
    return { ok: true, contas: contas.map((c) => ({ email: c.email, canais: c.canais.length, nomes: c.canais })), acesso, falta };
  }

  /** 11/12 (Henrique): aceitar sozinho os convites de acesso aos canais que chegam no Gmail da conta do robô.
   *  Quando o dono dá Editor no Studio, o YouTube manda um e-mail e o acesso só vale depois de clicar em aceitar.
   *  t.simular = true: só lista os convites achados, não clica. Convites já tratados ficam em ROBO\convites-feitos.json. */
  async convites(t) {
    const au = t.au || 0;
    const arqFeitos = path.join(this.prints, '..', 'convites-feitos.json');
    let feitos = {}; try { feitos = JSON.parse(fs.readFileSync(arqFeitos, 'utf8')); } catch {}
    const q = '(from:youtube.com OR from:accounts.google.com) (convite OR convidou OR convidado OR invited OR invitation OR permissões OR permissions) newer_than:60d';
    const busca = `${GMAIL}/mail/u/${au}/#search/${encodeURIComponent(q)}`;
    const achados = [];
    await this.etapa('abrir o Gmail da conta do robô', async () => {
      await this.ir(busca);
      const fim = Date.now() + 40000;
      while (Date.now() < fim) {
        const n = await this.page.locator('tr.zA').count();
        const txt = await this.js('document.body ? document.body.innerText.slice(0, 6000) : ""');
        if (n || /Nenhuma mensagem corresponde|No messages matched/i.test(txt)) return;
        await espera(1000);
      }
      throw new Error('o Gmail não carregou a busca em 40 s');
    });
    const total = Math.min(await this.page.locator('tr.zA').count(), 25);
    for (let i = 0; i < total; i++) {
      this.passo = `ler convite ${i + 1}/${total}`;
      try {
        if (i) { await this.ir(busca); await this.page.locator('tr.zA').first().waitFor({ timeout: 30000 }); }
        await this.page.locator('tr.zA').nth(i).click();
        await this.page.locator('div.a3s').last().waitFor({ state: 'attached', timeout: 30000 }); // conversa recolhida deixa o corpo escondido
        await espera(1200);
        const e = await this.js(`(() => {
          const assunto = (document.querySelector('h2.hP') || {}).innerText || '';
          const todos = [...document.querySelectorAll('div.a3s')]; const corpo = todos.filter((d) => d.offsetParent).pop() || todos.pop();
          const links = corpo ? [...corpo.querySelectorAll('a[href]')].map((a) => ({ href: a.href, texto: (a.innerText || a.textContent || '').trim() })) : [];
          return { assunto, texto: corpo ? (corpo.innerText || corpo.textContent || '').slice(0, 1500) : '', links };
        })()`);
        const bom = (l) => /youtube\.com|google\.com/i.test(l.href) && (/aceitar|accept/i.test(l.texto) || /invit|convite|accept|aceitar/i.test(decodeURIComponent(l.href)));
        const cands = e.links.filter(bom).sort((a, b) => (/aceitar|accept/i.test(b.texto) ? 1 : 0) - (/aceitar|accept/i.test(a.texto) ? 1 : 0));
        if (!cands.length) continue;
        const url = cands[0].href;
        const chave = url.replace(/[?&](utm_[^&]*|feature=[^&]*)/g, '');
        if (achados.some((x) => x.chave === chave)) continue;
        achados.push({ assunto: e.assunto, url, chave, ja: !!feitos[chave] });
      } catch (err) { if (/SEM_LOGIN/.test(err.message)) throw err; this.log(`  ! não li o e-mail ${i + 1}: ${err.message}`); }
    }
    const aceitos = [], erros = [], prints = [];
    for (const c of achados.filter((x) => !x.ja)) {
      if (t.simular) continue;
      this.passo = `aceitar: ${c.assunto.slice(0, 60)}`;
      try {
        await this.page.goto(c.url, { waitUntil: 'domcontentloaded', timeout: 90000 }); await espera(3500);
        const botao = this.page.locator('button, ytcp-button, tp-yt-paper-button, a[role="button"], yt-button-renderer').filter({ hasText: /^\s*(Aceitar( convite)?|Accept( invitation)?|Aceito|I accept)\s*$/i });
        const txt0 = await this.js('document.body ? document.body.innerText.slice(0, 3000) : ""');
        if (await botao.count()) { await botao.first().click(); await espera(4000); }
        else if (!/já (foi )?aceit|aceito anteriormente|previously accepted|already accepted|já tem acesso|already have access/i.test(txt0)) throw new Error('não achei o botão de aceitar na página do convite');
        const txt = await this.js('document.body ? document.body.innerText.slice(0, 3000) : ""');
        if (/expirou|expired|inválido|invalid/i.test(txt)) throw new Error('convite expirado ou inválido');
        const pr = await this.print(`${t.id}-convite-${aceitos.length + 1}`); if (pr) prints.push(pr);
        feitos[c.chave] = new Date().toISOString();
        aceitos.push({ assunto: c.assunto });
      } catch (err) { if (/SEM_LOGIN/.test(err.message)) throw err; erros.push({ assunto: c.assunto, erro: err.message }); prints.push(await this.print(`${t.id}-convite-erro-${erros.length}`)); feitos[c.chave] = 'erro ' + new Date().toISOString() + ': ' + err.message; }
    }
    if (!t.simular) try { fs.writeFileSync(arqFeitos, JSON.stringify(feitos, null, 2)); } catch {}
    return { ok: true, simulacao: !!t.simular, achados: achados.map((x) => ({ assunto: x.assunto, ja_aceito: x.ja })), aceitos, erros, prints };
  }

  /** Lista os repetidos já existentes em cada canal (só lê, não mexe em nada). */
  async duplicados(t) {
    const canais = [], erros = [];
    for (const c of t.lista) {
      try {
        await this.ativarCanal(c.canal, c.cliente);
        const lista = await dup.listarCanal(this, c.canal);
        const grupos = dup.repetidos(lista);
        canais.push({ canal: c.canal, cliente: c.cliente, videos: lista.length, rascunhos: lista.filter((v) => v.rascunho), repetidos: grupos });
        if (grupos.length) this.log(`  · ${c.cliente}: ${grupos.length} grupo(s) de repetidos`);
      } catch (e) { erros.push({ canal: c.canal, cliente: c.cliente, erro: e.message }); if (/SEM_LOGIN/.test(e.message)) throw e; }
    }
    const dia = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Recife' }).format(new Date());
    const pasta = path.join(this.prints, '..', 'relatorios'); fs.mkdirSync(pasta, { recursive: true });
    const relatorio = path.join(pasta, `duplicados-${dia}.json`);
    const com = canais.filter((c) => c.repetidos.length);
    fs.writeFileSync(relatorio, JSON.stringify({ gerado: new Date().toISOString(), canais_lidos: canais.length, canais_com_repetidos: com.length, com_repetidos: com, com_rascunhos: canais.filter((c) => c.rascunhos.length).map(({ repetidos, ...c }) => c), erros }, null, 2));
    return { ok: true, relatorio, canais_lidos: canais.length, canais_com_repetidos: com.length, erros };
  }

  async publicar(t) {
    this.rascunho = '';
    try { return await this.publicar1(t); }
    catch (e) {
      // O vídeo já subiu e ficou como rascunho: o erro diz qual é, para terminar à mão ou apagar.
      if (this.rascunho && e && e.message && !e.message.includes(this.rascunho)) e.message += ` · rascunho no canal: ${this.rascunho}`;
      throw e;
    }
  }

  async publicar1(t) {
    const vis = t.visibilidade || 'privado';
    await this.etapa('ativar o canal', () => this.ativarCanal(t.canal, t.cliente));
    await this.etapa('conferir se já existe no canal (antiduplicado)', () => dup.travar(this, t));
    await this.etapa('abrir a tela de envio do canal', () => this.ir(`${BASE}/channel/${t.canal}/videos/upload?d=ud`));
    if (!process.env.ROBO_STUDIO && !this.page.url().includes(t.canal)) throw new Error('o Studio abriu outro canal na tela de envio; nada foi enviado');
    // Às vezes a tela de envio não abre (painel escurecido, sem o seletor de arquivo): recarrega e tenta mais uma vez.
    try { await this.etapa('escolher o arquivo', () => this.arquivo(S.arquivo, t.video)); }
    catch (e) {
      this.log(`  ! a tela de envio não abriu (${e.message}); tentando de novo`);
      await this.etapa('abrir a tela de envio de novo', () => this.ir(`${BASE}/channel/${t.canal}/videos/upload?d=ud`));
      try { await this.etapa('escolher o arquivo (2ª tentativa)', () => this.arquivo(S.arquivo, t.video)); }
      catch (e2) {
        // 3ª: abre o envio pelo botão Criar › Enviar vídeos da própria tela (como faria uma pessoa).
        this.log(`  ! a tela de envio não abriu de novo (${e2.message}); abro pelo botão Criar`);
        await this.etapa('abrir o envio pelo botão Criar', async () => {
          await this.page.locator('ytcp-button#create-icon, #create-icon').first().click({ timeout: 15000 });
          await espera(1500);
          await this.page.locator('tp-yt-paper-item#text-item-0, tp-yt-paper-item').filter({ hasText: /Enviar vídeos|Upload videos/i }).first().click({ timeout: 10000 });
          await espera(3000);
        });
        await this.etapa('escolher o arquivo (3ª tentativa)', () => this.arquivo(S.arquivo, t.video));
      }
    }
    await this.etapa('esperar a tela de detalhes', () => this.achar(S.titulo, 120000));
    await espera(2500);
    // 25/12: envio que para no meio fica como rascunho com o nome do arquivo; o erro passa a dizer qual é o rascunho.
    const linkCedo = await this.js(`(document.querySelector(${JSON.stringify(S.link)})||{}).href||''`).catch(() => '');
    this.rascunho = (linkCedo.match(/(?:youtu\.be\/|v=|shorts\/)([\w-]{11})/) || [])[1] || '';
    await this.etapa('título', () => this.escrever(S.titulo, t.titulo));
    if (t.descricao) await this.etapa('descrição', () => this.escrever(S.descricao, t.descricao));
    let avisoThumb;
    if (t.thumb) {
      try { await this.etapa('thumb', () => this.arquivo(S.thumb, t.thumb)); }
      catch (e) { avisoThumb = 'a thumb não entrou (canal sem thumb personalizada liberada?); subir a thumb à mão'; this.log('  ! ' + avisoThumb); }
    }
    let avisoPlaylist;
    if (t.playlist) {
      try { await this.etapa(`playlist "${t.playlist}"`, () => this.escolherPlaylist(t.playlist)); }
      catch (e) { avisoPlaylist = `a playlist não entrou (${String(e.message).slice(0, 80)}); pôr na playlist à mão`; this.log('  ! ' + avisoPlaylist); await this.page.keyboard.press('Escape').catch(() => {}); }
    }
    await this.etapa('marcar "não é conteúdo para crianças"', () => this.clicar(S.naoInfantil));
    let avisoTags;
    // fix22 (caso Betânia 12/12): as tags padrão do canal já vêm preenchidas e somam no limite de 500 caracteres;
    // passar disso trava os Detalhes. Corta as nossas em 250 caracteres.
    if (t.tags?.length) { const tg = []; let n = 0; for (const w of t.tags) { const c = String(w).length + 2; if (n + c > 250) break; tg.push(w); n += c; } if (tg.length < t.tags.length) this.log(`  · tags cortadas para caber no limite (${tg.length}/${t.tags.length})`); t.tags = tg; }
    if (t.tags?.length) {
      // fix19 (12/12): as tags ficam abaixo de "Mostrar mais" e uma extensão (painel lateral) empurra os campos.
      // Rola até o botão, só clica se o campo não estiver aberto, rola até o campo. Se falhar, segue sem tags (o vídeo já subiu).
      try {
        await this.etapa('tags', async () => {
          const campo = this.page.locator(S.tags).first();
          const aberto = async () => campo.isVisible().catch(() => false);
          for (let i = 0; i < 3 && !(await aberto()); i++) {
            const bt = this.page.locator(S.maisOpcoes).first();
            await bt.waitFor({ state: 'attached', timeout: 15000 }).catch(() => {});
            await bt.evaluate((e) => e.scrollIntoView({ block: 'center' })).catch(() => {});
            await espera(500);
            await bt.click({ timeout: 8000 }).catch(() => bt.evaluate((e) => e.click()).catch(() => {}));
            await espera(1200);
            await campo.evaluate((e) => e.scrollIntoView({ block: 'center' })).catch(() => {});
            await espera(500);
          }
          await campo.waitFor({ state: 'attached', timeout: 10000 });
          await campo.evaluate((e) => e.scrollIntoView({ block: 'center' })).catch(() => {});
          // 24/12 (6 shorts do Além): o clique falhou, o foco ficou na descrição e as tags foram parar no fim dela.
          // Só digita com o foco DENTRO do campo de tags; senão vira aviso e nada é digitado.
          const descAntes = await this.textoDe(S.descricao);
          const focoNasTags = () => campo.evaluate((e) => document.activeElement === e).catch(() => false);
          for (let i = 0; i < 3 && !(await focoNasTags()); i++) {
            await campo.click({ timeout: 8000 }).catch(() => {});
            if (!(await focoNasTags())) await campo.evaluate((e) => e.focus()).catch(() => {});
            await espera(400);
          }
          if (!(await focoNasTags())) throw new Error('o campo de tags não pegou o foco; nada foi digitado');
          await this.page.keyboard.insertText(t.tags.join(',') + ',');
          await espera(500);
          // Confere: a descrição não pode ter mudado. Mudou → reescreve a descrição pedida.
          if (t.descricao && (await this.textoDe(S.descricao)) !== descAntes) {
            this.log('  ! a descrição mudou ao digitar as tags: reescrevo a descrição');
            await this.escrever(S.descricao, t.descricao);
            throw new Error('as tags caíram na descrição (descrição reescrita)');
          }
        });
      } catch (e) { avisoTags = 'as tags não entraram (' + String(e.message).slice(0, 60) + '); colar as tags à mão'; this.log('  ! ' + avisoTags); }
      // volta ao topo do diálogo para o botão Próximo
      await this.page.locator(S.titulo).first().evaluate((e) => e.scrollIntoView({ block: 'center' })).catch(() => {});
    }
    // Detalhes → Elementos do vídeo → Verificações → Visibilidade
    // fix21: se o Próximo estiver cinza, algum campo dos Detalhes está com erro: lê o texto vermelho e para (em vez de seguir às cegas).
    const errosDetalhes = () => this.js(`(() => {
      const d = document.querySelector('ytcp-uploads-dialog') || document;
      const t = [...d.querySelectorAll('.error, .error-text, [class*="error-message"], ytcp-form-input-container[invalid] #error, .ytcp-form-input-container[invalid]')]
        .filter((e) => e.offsetParent !== null).map((e) => (e.innerText || '').trim()).filter(Boolean);
      return [...new Set(t)].slice(0, 4).join(' | ');
    })()`).catch(() => '');
    // fix21: o Studio às vezes falha ao salvar os Detalhes ("Ops! Algo deu errado. Tentar novamente", caso Betânia 12/12):
    // clica em Tentar novamente, espera, e se o título salvo não for o do pedido, escreve título e descrição de novo.
    await this.etapa('conferir se os detalhes salvaram', async () => {
      for (let k = 0; k < 4; k++) {
        const falhou = await this.js(`/Algo deu errado|Something went wrong/i.test((document.querySelector('ytcp-uploads-dialog')||document.body).innerText)`).catch(() => false);
        if (!falhou) break;
        this.log('  ! o Studio não salvou os detalhes; clico em "Tentar novamente"');
        const r = this.page.locator('ytcp-uploads-dialog').getByText(/Tentar novamente|Try again|Retry/i).first();
        await r.click({ timeout: 8000 }).catch(() => r.evaluate((e) => e.click()).catch(() => {}));
        await espera(5000);
        const tit = await this.page.locator(S.titulo).first().innerText().catch(() => '');
        if (tit.trim() !== String(t.titulo).trim()) {
          this.log('  · título salvo diferente do pedido; escrevo título e descrição de novo');
          await this.escrever(S.titulo, t.titulo);
          if (t.descricao) await this.escrever(S.descricao, t.descricao);
          if (t.thumb) await this.arquivo(S.thumb, t.thumb).catch(() => {});
          await espera(4000);
        }
      }
    });
    // 25/12: canal com monetização tem 5 passos (Detalhes, Monetização, Elementos, Verificações, Visibilidade).
    // Avança passo a passo até a Visibilidade, lendo qual passo está na tela (workflow-step do diálogo).
    const passoAtual = () => this.js(`(() => { const d = document.querySelector('ytcp-uploads-dialog'); return (d && d.getAttribute('workflow-step')) || ''; })()`).catch(() => '');
    const naVisibilidade = () => this.page.locator(S.vis.privado).first().isVisible().catch(() => false);
    let avisoMonet;
    for (let i = 0; i < 7 && !(await naVisibilidade()); i++) {
      const passo = await passoAtual();
      if (/REVIEW|VISIBILITY/i.test(passo)) { await this.achar(S.vis.privado, 15000); break; }
      // Nunca responde à autoclassificação de anúncios (não dá para desfazer): para e deixa o rascunho.
      // 25/12 (shorts do Junior Campos): o questionário pode vir dentro do passo de Monetização; vale o texto da tela também.
      const questionario = await this.js(`/não será possível alterar suas respostas|can't change your answers|contêm algum dos elementos abaixo|contain any of the following|autoclassifica/i.test(((document.querySelector('ytcp-uploads-dialog')||document.body).innerText)||'')`).catch(() => false);
      if (/SUITAB|RATING|QUESTION|SELF_CERT/i.test(passo) || (questionario && !/DETAILS/i.test(passo)))
        throw new Error('MONETIZACAO: o canal pede a autoclassificação de anúncios; o robô não responde isso sozinho. Terminar o rascunho à mão no Studio');
      if (/MONETIZ/i.test(passo)) avisoMonet = (await this.etapa('monetização', () => this.monetizacao(t))) || avisoMonet;
      await this.etapa(`avançar (${passo ? passo.toLowerCase() : i + 1})`, async () => {
        const bt = this.page.locator(S.proximo).first();
        await this.achar(S.proximo);
        const fora = () => bt.evaluate((e) => e.hasAttribute('disabled') || e.getAttribute('aria-disabled') === 'true').catch(() => false);
        if (await fora()) await espera(4000);
        if (await fora()) {
          if (/MONETIZ/i.test(passo)) throw new Error('MONETIZACAO: o botão Próximo está bloqueado na Monetização; escolher a monetização à mão no rascunho');
          throw new Error('o botão Próximo está bloqueado nos Detalhes: ' + ((await errosDetalhes()) || 'campo com erro (ver print)'));
        }
        await this.clicar(S.proximo);
        await espera(1200);
      });
    }
    if (!(await naVisibilidade())) await this.etapa('chegar na Visibilidade', () => this.achar(S.vis.privado, 15000).then((ok) => { if (!ok) throw new Error('não cheguei na tela de Visibilidade'); }));
    let agendado = false;
    if (vis === 'agendar') {
      try {
        await this.etapa('agendar', () => this.agendar(new Date(t.quando)));
        agendado = true;
      } catch (e) {
        this.log(`  ! agendamento falhou (${e.message}); fica PRIVADO para agendar à mão`);
        await this.clicar(S.vis.privado);
      }
    } else {
      await this.etapa(`visibilidade ${vis}`, () => this.clicar(S.vis[vis]));
    }
    const link = await this.js(`(document.querySelector(${JSON.stringify(S.link)})||{}).href||''`);
    await this.etapa('esperar o envio terminar', () => this.esperarEnvio());
    const print = await this.print(`${t.id}-antes-de-salvar`);
    await this.etapa('salvar', () => this.clicar(S.pronto));
    // Depois de Programar/Publicar o Studio pode abrir "Ainda estamos verificando seu conteúdo" com um botão Ok.
    // Sem o Ok o envio não é confirmado e o vídeo fica RASCUNHO (teste de 09/12 no Flau).
    await this.etapa('confirmar o envio', () => this.confirmarEnvio());
    await this.print(`${t.id}-salvo`);
    try { await this.clicar(S.fechar, 8000); } catch {}
    const videoId = (link.match(/(?:youtu\.be\/|v=|shorts\/)([\w-]{11})/) || [])[1] || '';
    // Só dá ok depois de ler o status na lista de vídeos do canal: Rascunho = erro.
    let status = '', avisoStatus;
    if (videoId && !process.env.ROBO_STUDIO) {
      status = await this.etapa('conferir o status no Studio', () => this.statusVideo(t.canal, videoId));
      this.log(`  · status no Studio: ${status || '(não li)'}`);
      if (/rascunho/i.test(status)) throw new Error(`o vídeo ${videoId} ficou como RASCUNHO no Studio (envio não confirmado)`);
      if (vis === 'agendar' && agendado && status && !/programad/i.test(status)) throw new Error(`pedi agendamento, mas o Studio mostra "${status}" para ${videoId}`);
      if (!status) avisoStatus = 'não consegui ler o status no Studio; conferir à mão';
    }
    return {
      ok: true,
      videoId, link: videoId ? `https://youtu.be/${videoId}` : link,
      visibilidade: vis === 'agendar' ? (agendado ? `agendado ${t.quando}` : 'privado (agendar à mão)') : vis,
      status_studio: status || undefined,
      aviso: [vis === 'agendar' && !agendado ? 'o agendamento não foi aceito pela tela; o vídeo ficou privado' : '', avisoThumb || '', avisoPlaylist || '', avisoMonet || '', avisoTags || '', avisoStatus || ''].filter(Boolean).join(' · ') || undefined,
      print,
    };
  }

  /** Passo Monetização do envio (25/12, Além do CNPJ: "Seu vídeo precisa de uma configuração de monetização").
   *  Já escolhido (Ativada/Desativada): segue. Sem escolha: põe DESATIVADA (dá para ligar depois no Studio) e devolve um aviso.
   *  Nunca liga os anúncios: ligar abre a autoclassificação de anúncios, que o robô não responde. */
  async monetizacao(t) {
    const caixa = 'ytcp-uploads-monetization, ytcp-video-metadata-monetization';
    const ler = () => this.js(`(() => { const e = document.querySelector(${JSON.stringify(caixa)}); return e ? e.innerText.replace(/\\s+/g, ' ').trim() : ''; })()`).catch(() => '');
    const pendente = (x) => /precisa de uma configuração|needs a monetization/i.test(x) || (/\b(Selecionar|Select)\b/i.test(x) && !/ativad|\b(On|Off)\b/i.test(x));
    let txt = await ler();
    this.log(`  · monetização na tela: ${txt.slice(0, 120) || '(vazia)'}`);
    if (!pendente(txt) && /Desativad|Ativad|\bOff\b|\bOn\b/i.test(txt)) return '';
    if (t.anuncios === 'ligados') throw new Error('MONETIZACAO: o pedido quer anúncios ligados; escolher à mão no rascunho (o robô não liga anúncios)');
    const abrir = this.page.locator('ytcp-video-monetization .m10n-text, ytcp-video-monetization ytcp-icon-button, ytcp-video-monetization #select-button, ytcp-video-monetization ytcp-dropdown-trigger').first();
    await abrir.click({ timeout: 10000 }).catch(() => abrir.evaluate((e) => e.click()));
    await espera(1200);
    const opcao = this.page.locator('tp-yt-paper-radio-button:visible, [role="radio"]:visible, tp-yt-paper-item:visible, ytcp-ve[role="option"]:visible').filter({ hasText: /^\s*(Desativad[ao]|Off)\s*$/i }).first();
    await opcao.click({ timeout: 10000 }).catch(() => { throw new Error('MONETIZACAO: não achei a opção "Desativada"; escolher à mão no rascunho'); });
    await espera(800);
    const pronto = this.page.locator('ytcp-video-monetization ytcp-button:visible, tp-yt-paper-dialog ytcp-button:visible, ytcp-dialog ytcp-button:visible, tp-yt-iron-dropdown ytcp-button:visible').filter({ hasText: /^\s*(Concluído|Concluir|Done|OK)\s*$/i }).first();
    await pronto.click({ timeout: 6000 }).catch(() => {});
    await espera(1200);
    txt = await ler();
    if (pendente(txt) || !/Desativad|\bOff\b/i.test(txt)) throw new Error('MONETIZACAO: a monetização não ficou escolhida (' + txt.slice(0, 80) + '); escolher à mão no rascunho');
    return 'anúncios DESATIVADOS neste vídeo (o Studio pediu a escolha); ligar no Studio se o cliente quiser';
  }

  /** Coloca o vídeo numa playlist que já existe no canal (Detalhes › Playlists). Procura pelo nome, sem diferença de acento/maiúscula. */
  async escolherPlaylist(nome) {
    const trig = this.page.locator('ytcp-video-metadata-playlists ytcp-dropdown-trigger, ytcp-video-metadata-playlists ytcp-text-dropdown-trigger').first();
    await trig.evaluate((e) => e.scrollIntoView({ block: 'center' })).catch(() => {});
    await trig.click({ timeout: 10000 }).catch(() => trig.evaluate((e) => e.click()));
    const concluir = this.page.locator('ytcp-playlist-dialog .done-button').first();
    await concluir.waitFor({ state: 'visible', timeout: 15000 });
    const busca = this.page.locator('ytcp-playlist-dialog #search-input input, ytcp-playlist-dialog ytcp-search-bar input').first();
    if (await busca.isVisible().catch(() => false)) { await busca.fill(String(nome).slice(0, 40)); await espera(1500); }
    const r = await this.js(`(() => {
      const n = (s) => String(s || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().replace(/\\s+/g, ' ').trim();
      const alvo = n(${JSON.stringify(String(nome))});
      const itens = [...document.querySelectorAll('ytcp-playlist-dialog #playlists-list ytcp-checkbox-lit')].map((c) => {
        const l = document.getElementById(c.getAttribute('aria-labelledby') || '') || c.parentElement;
        return { c, nome: ((l && (l.querySelector('.label-text') || l)).innerText || '').trim() };
      });
      const it = itens.find((i) => n(i.nome) === alvo) || itens.find((i) => n(i.nome).includes(alvo));
      if (!it) return { ok: false, vistas: itens.map((i) => i.nome).slice(0, 8) };
      const box = it.c.querySelector('[role="checkbox"]') || it.c;
      if (box.getAttribute('aria-checked') !== 'true') box.click();
      return { ok: true, nome: it.nome, marcado: (it.c.querySelector('[role="checkbox"]') || it.c).getAttribute('aria-checked') };
    })()`);
    if (!r.ok) { await concluir.click().catch(() => {}); throw new Error(`não achei a playlist "${nome}" (vi: ${r.vistas.join(', ') || 'nenhuma'})`); }
    await espera(600);
    await concluir.click({ timeout: 8000 });
    await espera(800);
    this.log(`  · playlist: ${r.nome}`);
  }

  /** Clica em Ok/Entendi de avisos que aparecem depois do Salvar e espera o diálogo de envio fechar (até 60 s). */
  async confirmarEnvio() {
    const ok = this.page.locator('ytcp-button:visible, button:visible').filter({ hasText: /^\s*(ok|entendi|got it)\s*$/i });
    // "Processando vídeo" (o vídeo ainda processa no Salvar): é sucesso; só fecha clicando em Fechar (teste de 09/12).
    const fechar = this.page.locator('ytcp-button:visible, button:visible').filter({ hasText: /^\s*(fechar|close)\s*$/i });
    const fim = Date.now() + 60000;
    let cliques = 0;
    while (Date.now() < fim) {
      await espera(1500);
      if (await ok.count().catch(() => 0)) {
        try { await ok.first().click({ timeout: 5000 }); cliques++; this.log('  · cliquei Ok no aviso do Studio'); continue; } catch {}
      }
      if (await fechar.count().catch(() => 0)) {
        try { await fechar.first().click({ timeout: 5000 }); this.log('  · cliquei Fechar no aviso "Processando vídeo"'); await espera(1500); return cliques; } catch {}
      }
      const aberto = await this.js(`!!document.querySelector('ytcp-uploads-dialog tp-yt-paper-dialog:not([aria-hidden="true"]) #done-button') && !!document.querySelector('#done-button')?.offsetParent`).catch(() => false);
      if (!aberto) return cliques;
    }
    throw new Error('a tela de envio não fechou em 60 s depois do Salvar (conferir no Studio)');
  }

  /** Texto da coluna de visibilidade do vídeo na lista do canal (Programado, Privado, Público, Rascunho...). */
  async statusVideo(canal, videoId) {
    await this.ir(`${BASE}/channel/${canal}/videos/upload`);
    const fim = Date.now() + 30000;
    while (Date.now() < fim) {
      const txt = await this.js(`(()=>{const a=[...document.querySelectorAll('ytcp-video-row')].find(r=>r.querySelector('a[href*="${videoId}"]'));if(!a)return '';const v=a.querySelector('.tablecell-visibility, #visibility, [class*="visibility"]');return (v?v.innerText:a.innerText).replace(/\s+/g,' ').trim().slice(0,200)})()`).catch(() => '');
      if (txt) {
        if (/rascunho/i.test(txt)) return 'Rascunho';
        const m = txt.match(/programad[oa](?: \d{1,2} de [a-zç]+\.? de \d{4})?|privad[oa]|p[úu]blico|n[ãa]o listado/i);
        return m ? m[0].trim() : txt.slice(0, 60);
      }
      await espera(2000);
    }
    return '';
  }

  /** Data e hora no fuso de Recife, no formato que o Studio em português aceita. */
  async agendar(q) {
    const fmt = (o) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', ...o }).format(q);
    const data = fmt({ day: 'numeric', month: 'short', year: 'numeric' }); // ex.: "10 de dez. de 2026"
    const hora = fmt({ hour: '2-digit', minute: '2-digit', hour12: false }); // ex.: "18:00"
    await this.clicar(S.agendarAbrir);
    await this.clicar(S.agendarData);
    await this.escreverInput(S.agendarDataInput, data);
    await this.escreverInput(S.agendarHora, hora);
    const lido = await this.js(`(document.querySelector(${JSON.stringify(S.agendarHora)})||{}).value||''`);
    if (!lido.startsWith(hora.slice(0, 2))) throw new Error(`hora não ficou (${lido})`);
  }

  async escreverInput(sel, texto) {
    await this.achar(sel);
    const el = this.page.locator(sel).first();
    await el.click();
    await el.fill(texto);
    await this.page.keyboard.press('Enter');
    await espera(800);
  }

  /** O botão Salvar só vale depois do upload; espera até 40 min (longo pesado). */
  async esperarEnvio() {
    const fim = Date.now() + 40 * 60 * 1000;
    while (Date.now() < fim) {
      const txt = await this.js(`(document.querySelector(${JSON.stringify(S.progresso)})||{}).textContent||''`);
      if (/conclu|complete|processa|process|verifica|check|SD|HD/i.test(txt) && !/enviando|uploading|\d+%/i.test(txt)) return;
      const desativado = await this.js(`(()=>{const b=document.querySelector('#done-button');return !b||b.hasAttribute('disabled')||b.getAttribute('aria-disabled')==='true'})()`);
      if (!desativado && !/\d+%/.test(txt)) return;
      await espera(3000);
    }
    throw new Error('o envio passou de 40 min');
  }

  /** Limpeza segura: deixa o vídeo PRIVADO (nunca apaga). */
  async ocultar(t) {
    await this.etapa('ativar o canal', () => this.ativarCanal(t.canal, t.cliente));
    await this.etapa('abrir o vídeo no Studio', () => this.ir(`${BASE}/video/${t.videoId}/edit`));
    await this.etapa('abrir visibilidade', () => this.clicar('#visibility-container ytcp-icon-button, ytcp-video-metadata-visibility #select-button, #visibility-button'));
    await this.etapa('marcar privado', () => this.clicar(S.vis.privado));
    await this.etapa('confirmar', () => this.clicar('#save-button, ytcp-button#save-button'));
    await this.etapa('salvar o vídeo', () => this.clicar('ytcp-button#save, #save'));
    return { ok: true, videoId: t.videoId, visibilidade: 'privado', print: await this.print(`${t.id}-ocultado`) };
  }

  /* --------------------------------------------- preparar canal (limpeza + SEO do lançamento) */

  async ativo(sel) {
    return this.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});return !!b&&!b.hasAttribute('disabled')&&b.getAttribute('aria-disabled')!=='true'})()`);
  }

  async trocarInput(sel, texto) {
    await this.achar(sel);
    const el = this.page.locator(sel).first();
    await el.evaluate((e) => e.scrollIntoView({ block: 'center' })).catch(() => {});
    await el.fill('');
    await el.fill(String(texto));
    await espera(1500);
  }

  /** Abre a lista (dropdown do Studio) e escolhe o item pelo texto. */
  async selecionar(sel, texto) {
    await this.clicar(sel);
    const item = this.page.locator(`tp-yt-paper-item:has-text(${JSON.stringify(texto)}), ytcp-ve:has-text(${JSON.stringify(texto)}) tp-yt-paper-item, [role="option"]:has-text(${JSON.stringify(texto)})`).first();
    await item.waitFor({ state: 'visible', timeout: 10000 }).catch(() => { throw new Error(`não achei a opção "${texto}"`); });
    await item.click();
    await espera(800);
  }

  /** Links do canal: preenche na ordem; cria linha nova pelo botão "Adicionar link" quando faltar. Links a mais ficam (aviso). */
  async links(lista) {
    for (let i = 0; i < lista.length; i++) {
      let itens = this.page.locator(C.link);
      if ((await itens.count()) <= i) { await this.clicar(C.addLink); await espera(800); itens = this.page.locator(C.link); }
      if ((await itens.count()) <= i) throw new Error('não consegui abrir uma linha nova de link');
      const ins = itens.nth(i).locator('input');
      await ins.nth(0).fill(lista[i].titulo || '');
      await ins.nth(1).fill(lista[i].url);
      await espera(400);
    }
    const sobra = (await this.page.locator(C.link).count()) - lista.length;
    return sobra > 0 ? `${sobra} link(s) antigo(s) continuam no canal` : '';
  }

  async imagem(qual, caminho) {
    const inp = this.page.locator(`${C.img[qual]} input#file-selector, ${C.img[qual]} input[type="file"]`).first();
    await inp.waitFor({ state: 'attached', timeout: 30000 }).catch(() => { throw new Error(`campo de imagem (${qual}) não encontrado`); });
    await this.subir(inp, caminho);
    await this.clicar(C.recortePronto, 60000);
    await espera(3000);
  }

  /**
   * Tarefa "canal": aplica no Studio o que o escritório escreveu (nada é inventado aqui).
   * { canal, cliente, simular?, perfil:{nome, handle, descricao, email, links:[{titulo,url}]}, imagens:{banner, foto, marca},
   *   config:{pais, palavras:[...]}, padroes:{titulo, descricao, tags:[...], categoria, idioma}, playlists:[{titulo, descricao, visibilidade}] }
   * simular = preenche tudo, tira print e DESCARTA (teste sem mudar o canal). Cada parte que falha vira aviso e o resto segue.
   */
  async canal(t) {
    const feito = [], avisos = [], prints = [];
    const P = async (n) => { const p = await this.print(`${t.id}-${n}`); if (p) prints.push(p); };
    const parte = async (nome, fn) => {
      try { const r = await this.etapa(nome, fn); feito.push(nome); if (typeof r === 'string' && r) avisos.push(`${nome}: ${r}`); }
      catch (e) { avisos.push(`${nome}: ${e.message}`); this.log(`  ! ${nome}: ${e.message}`); await P('erro-' + nome.replace(/[^\w]+/g, '-')); }
    };
    // "Descartar alterações?" (confirm) e beforeunload do Studio: aceitar. Sem isso o Playwright dispensa = não descarta,
    // e a navegação seguinte trava 90 s. Antes de navegar, cada parte confere que o Salvar/Publicar terminou.
    const aceitar = (d) => d.accept().catch(() => {});
    this.page.on('dialog', aceitar);
    try { return await this.canalPartes(t, feito, avisos, prints, P, parte); }
    finally { this.page.off('dialog', aceitar); } // a volta ao canal pessoal fica no robo.js, para toda tarefa
  }

  async canalPartes(t, feito, avisos, prints, P, parte) {
    await this.etapa('ativar o canal', () => this.ativarCanal(t.canal, t.cliente));
    const pf = t.perfil || {}, im = t.imagens || {}, cf = t.config || {}, pd = t.padroes || {};

    // 1) Personalização: nome, handle, descrição, links, e-mail, banner, foto e marca d'água (uma página, um Publicar).
    if (Object.keys(pf).length || Object.keys(im).length) {
      await this.etapa('abrir Personalização', () => this.ir(`${BASE}/channel/${t.canal}/editing/profile`));
      if (!process.env.ROBO_STUDIO && !this.page.url().includes(t.canal)) throw new Error('o Studio abriu outro canal na Personalização; nada foi mudado');
      await this.achar(C.nome, 60000); await espera(2000);
      await P('perfil-antes');
      if (pf.nome) await parte('nome', () => this.trocarInput(C.nome, pf.nome));
      if (pf.handle) await parte('handle', async () => { await this.trocarInput(C.handle, String(pf.handle).replace(/^@/, '')); await espera(3000); });
      if (pf.descricao != null) await parte('descrição', () => this.escrever(C.descricao, pf.descricao));
      if (pf.email) await parte('e-mail', () => this.trocarInput(C.email, pf.email));
      if (pf.links?.length) await parte('links', () => this.links(pf.links));
      for (const k of ['banner', 'foto', 'marca']) if (im[k]) await parte(k === 'marca' ? "marca d'água" : k, () => this.imagem(k, im[k]));
      await P('perfil-preenchido');
      if (t.simular) { if (await this.ativo(C.descartar)) await this.clicar(C.descartar); feito.push('perfil descartado (simulação)'); }
      else await parte('publicar Personalização', async () => {
        if (!(await this.ativo(C.publicar))) throw new Error('o botão Publicar ficou desativado (nada mudou ou o Studio recusou)');
        await this.clicar(C.publicar); await espera(4000);
        for (let i = 0; i < 15 && (await this.ativo(C.publicar)); i++) await espera(2000); // publicado = botão apaga de novo
        if (await this.ativo(C.publicar)) throw new Error('o Publicar não terminou em 30 s (conferir no Studio)');
        const erro = await this.js(`(()=>{const e=[...document.querySelectorAll('.error, [role=alert], ytcp-form-input-container[invalid] .error-area')].map(x=>x.innerText.trim()).filter(Boolean);return e.join(' | ')})()`);
        if (erro) throw new Error(`o Studio avisou: ${erro.slice(0, 300)}`);
      });
      await P('perfil-depois');
    }

    // 2) Configurações > Canal (país, palavras-chave) e Padrões de envio.
    if (Object.keys(cf).length || Object.keys(pd).length) {
      // O host ytcp-dialog#settings-dialog tem altura 0 (o Playwright acha invisível): espera o tp-yt-paper-dialog de dentro.
      const abriu = await (async () => { try { await this.etapa('abrir Configurações', async () => {
        await this.ir(`${BASE}/channel/${t.canal}`);
        await this.clicar(C.config, 60000);
        await this.achar(C.dialogoVisivel, 30000); await espera(1500);
      }); return true; } catch (e) { avisos.push(`abrir Configurações: ${e.message}`); await P('erro-configuracoes'); return false; } })();
      if (abriu) {
      const aba = (nome) => this.page.locator(C.dialogo).getByText(nome, { exact: true }).first().click().then(() => espera(1500));
      if (Object.keys(cf).length) {
        await parte('aba Canal', () => aba('Canal'));
        await P('config-canal-antes');
        if (cf.pais) await parte('país', () => this.selecionar(C.pais, cf.pais));
        if (cf.palavras?.length) await parte('palavras-chave', async () => {
          const ja = (await this.js(`[...document.querySelectorAll('#keywords-container ytcp-chip, #keywords-container .chip')].map(x=>x.innerText.trim().toLowerCase())`)) || [];
          const novas = cf.palavras.map((x) => String(x).trim()).filter((x) => x && !ja.includes(x.toLowerCase()));
          if (!novas.length) return 'já estavam todas no canal';
          const el = this.page.locator(C.palavras).first(); await el.click();
          for (const w of novas) { await this.page.keyboard.insertText(w); await this.page.keyboard.press('Enter'); await espera(400); }
          return ja.length ? `${ja.length} palavra(s) antiga(s) mantidas` : '';
        });
        await P('config-canal-preenchido');
      }
      if (Object.keys(pd).length) {
        await parte('aba Padrões de envio', () => aba('Padrões de envio'));
        await P('config-padroes-antes');
        if (pd.titulo != null) await parte('título padrão', () => this.page.locator(C.padTitulo).first().fill(pd.titulo));
        if (pd.descricao != null) await parte('descrição padrão', () => this.page.locator(C.padDescricao).first().fill(pd.descricao));
        if (pd.tags?.length) await parte('tags padrão', async () => { await this.page.locator(C.padTags).first().click(); for (const w of pd.tags) { await this.page.keyboard.insertText(String(w)); await this.page.keyboard.press('Enter'); await espera(400); } });
        if (pd.categoria) await parte('categoria padrão', () => this.selecionar(C.padCategoria, pd.categoria));
        if (pd.idioma) await parte('idioma padrão', () => this.selecionar(C.padIdioma, pd.idioma));
        await P('config-padroes-preenchido');
      }
      if (t.simular) { await this.clicar(C.cancelarConfig).catch(() => {}); feito.push('configurações descartadas (simulação)'); }
      else await parte('salvar Configurações', async () => {
        if (!(await this.ativo(C.salvarConfig))) throw new Error('o botão Salvar ficou desativado (nada mudou)');
        await this.clicar(C.salvarConfig);
        // Só segue quando o diálogo fechar: navegar antes faria o beforeunload (aceito) perder a mudança sem aviso.
        await this.page.locator(C.dialogoVisivel).first().waitFor({ state: 'hidden', timeout: 30000 }).catch(() => { throw new Error('o diálogo de Configurações não fechou depois do Salvar'); });
        await espera(1500);
      });
      }
    }

    // 3) Playlists novas (não mexe nas que já existem com o mesmo título).
    for (const pl of t.playlists || []) {
      await parte(`playlist "${pl.titulo}"`, async () => {
        await this.ir(`${BASE}/channel/${t.canal}/content/playlists`); await espera(2500);
        const existe = await this.js(`[...document.querySelectorAll('#video-title, .playlist-title, a#title, h3')].some(x=>x.innerText.trim().toLowerCase()===${JSON.stringify(String(pl.titulo).trim().toLowerCase())})`);
        if (existe) return 'já existe com esse título; não criei outra';
        await this.clicar(C.criar);
        await this.page.locator('tp-yt-paper-item:has-text("Nova playlist"), [role="menuitem"]:has-text("Nova playlist")').first().click();
        await this.achar(C.plCriar, 15000); // o host tem altura 0: espera o botão de dentro await espera(1000);
        const caixas = this.page.locator(`${C.plDialogo} div#textbox`);
        await caixas.nth(0).click(); await this.page.keyboard.insertText(pl.titulo);
        if (pl.descricao) { await caixas.nth(1).click(); await this.page.keyboard.insertText(pl.descricao); }
        if (pl.visibilidade && VIS_PL[pl.visibilidade]) { await this.clicar(`${C.plDialogo} #visibility-selector`); await this.clicar(`tp-yt-paper-item[test-id="${VIS_PL[pl.visibilidade]}"]`, 10000); }
        await P('playlist-' + String(pl.titulo).replace(/[^\w]+/g, '-').slice(0, 30));
        if (t.simular) { await this.clicar(C.plFechar).catch(() => {}); return 'simulação: não criei'; }
        await this.clicar(C.plCriar);
        await this.page.locator(C.plCriar).first().waitFor({ state: 'hidden', timeout: 20000 }).catch(() => { throw new Error('o diálogo da playlist não fechou depois do Criar'); });
        await espera(1500);
      });
    }

    const ok = !avisos.some((a) => !/já existe|já estavam|antigo|mantidas|simulação/.test(a));
    return { ok, simulacao: !!t.simular, feito, avisos, prints, erro: ok ? undefined : avisos.join(' · ') };
  }
}

module.exports = { Studio, S };
