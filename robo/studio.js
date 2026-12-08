// Ações no YouTube Studio pelo Chrome do robô (Chrome de verdade, perfil próprio, controlado por playwright-core).
// A sessão é a da conta Editor, logada UMA vez à mão pelo Henrique no perfil "persist:robo-youtube".
// O robô NUNCA digita senha. Se cair na tela de login, para e avisa.
// Os seletores são do Studio de dez/2026 (Polymer). Se o YouTube mudar a tela, a tarefa falha com print e o erro
// diz qual passo quebrou; é só ajustar o seletor aqui.
const fs = require('node:fs');
const path = require('node:path');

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

const BASE = process.env.ROBO_STUDIO || 'https://studio.youtube.com';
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

  js(code) { return this.page.evaluate(code); }

  async ir(url) {
    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await espera(2500);
    if (/accounts\.google\.com|ServiceLogin|signin/i.test(this.page.url())) throw new Error('SEM_LOGIN: a conta saiu do perfil do robô; clicar em "Logar conta" no robô e entrar de novo');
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
    return !/não tem permissão|don't have permission|you don't have access|não tem acesso/i.test(await this.js('document.body ? document.body.innerText.slice(0, 3000) : ""'));
  }

  /** Clica no canal de nome EXATO no seletor da conta au, com next= para o Studio do canal pedido. */
  async trocarPara(nome, au, proximo) {
    await this.ir(`https://www.youtube.com/channel_switcher?authuser=${au}&next=${encodeURIComponent(proximo)}`);
    const itens = this.page.locator('ytd-account-item-renderer');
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
  async garantirBase(au = 0) {
    const nome = this.base[String(au)];
    if (!nome || process.env.ROBO_STUDIO) return;
    const antes = await this.ativoId(au);
    if (this.baseId[au] && antes === this.baseId[au]) return;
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
    const alvo = `${BASE}/channel/${canal}`;
    if (process.env.ROBO_STUDIO) { await this.ir(alvo); return 'direto'; }
    const aus = Object.keys(this.base).length ? Object.keys(this.base).map(Number) : [0];
    for (const au of aus) {
      await this.garantirBase(au);
      await this.ir(au ? `${alvo}?authuser=${au}` : alvo);
      if (await this.noCanal(canal)) return 'direto';
    }
    if (soDireto) throw new Error('não abre direto (pode ser conta de marca: tentar pela troca)');
    const tentar = async (nome, au) => {
      if (!(await this.trocarPara(nome, au, alvo))) return false;
      await this.ir(alvo);
      if (await this.noCanal(canal)) return true;
      await this.garantirBase(au); // troca errada: volta ao canal pessoal antes de seguir
      return false;
    };
    const m = this.mapa[canal];
    if (m && await tentar(m.nome, m.au || 0)) return 'troca';
    if (m) { delete this.mapa[canal]; this.lembrar(''); }
    const sem = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    // Nome parecido: todas as palavras do cliente (até 2 primeiras com 4+ letras) no nome do canal. Sempre conferido pelo ID.
    const palavras = sem(dica).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !['consultoria', 'instituto', 'assessoria'].includes(w)).slice(0, 2);
    if (palavras.length) for (const c of await this.contas()) for (const nome of c.canais) {
      if (!palavras.every((w) => sem(nome).includes(w))) continue;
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

  lembrar(canal, nome, au = 0) {
    if (canal) this.mapa = { ...(this.mapa || {}), [canal]: { nome, au, ok: true } };
    try { fs.writeFileSync(path.join(this.prints, '..', 'canais.json'), JSON.stringify(this.mapa, null, 2)); } catch {}
  }

  /** Campo contenteditable do Studio (título/descrição): apaga e escreve. */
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
    await el.setInputFiles(caminho);
    await espera(1500);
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

  /** Varredura de acesso: quais canais as contas do robô abrem no Studio e quais faltam.
   *  t.lista = [{ canal: 'UC…', cliente: 'Nome' }] (vem das fichas ativas). */
  async canais(t) {
    const contas = await this.etapa('ler as contas logadas', () => this.contas());
    const acesso = [], resto = [], falta = [];
    // 1ª passada: só acesso direto (canal pessoal ativo); 2ª: troca para conta de marca, voltando ao pessoal no fim de cada uma.
    for (const c of (t.lista || [])) {
      this.passo = `direto ${c.cliente || c.canal}`;
      try { acesso.push({ ...c, como: await this.ativarCanal(c.canal, c.cliente, true) }); }
      catch (e) { if (/SEM_LOGIN/.test(e.message)) throw e; resto.push(c); }
    }
    for (const c of resto) {
      this.passo = `troca ${c.cliente || c.canal}`;
      try { acesso.push({ ...c, como: await this.ativarCanal(c.canal, c.cliente) }); }
      catch (e) { if (/SEM_LOGIN/.test(e.message)) throw e; falta.push({ ...c, erro: e.message }); }
      try { await this.garantirBase(0); } catch {}
    }
    return { ok: true, contas: contas.map((c) => ({ email: c.email, canais: c.canais.length, nomes: c.canais })), acesso, falta };
  }

  async publicar(t) {
    const vis = t.visibilidade || 'privado';
    await this.etapa('ativar o canal', () => this.ativarCanal(t.canal, t.cliente));
    await this.etapa('abrir a tela de envio do canal', () => this.ir(`${BASE}/channel/${t.canal}/videos/upload?d=ud`));
    if (!process.env.ROBO_STUDIO && !this.page.url().includes(t.canal)) throw new Error('o Studio abriu outro canal na tela de envio; nada foi enviado');
    await this.etapa('escolher o arquivo', () => this.arquivo(S.arquivo, t.video));
    await this.etapa('esperar a tela de detalhes', () => this.achar(S.titulo, 120000));
    await espera(2500);
    await this.etapa('título', () => this.escrever(S.titulo, t.titulo));
    if (t.descricao) await this.etapa('descrição', () => this.escrever(S.descricao, t.descricao));
    let avisoThumb;
    if (t.thumb) {
      try { await this.etapa('thumb', () => this.arquivo(S.thumb, t.thumb)); }
      catch (e) { avisoThumb = 'a thumb não entrou (canal sem thumb personalizada liberada?); subir a thumb à mão'; this.log('  ! ' + avisoThumb); }
    }
    await this.etapa('marcar "não é conteúdo para crianças"', () => this.clicar(S.naoInfantil));
    if (t.tags?.length) {
      await this.etapa('tags', async () => {
        await this.clicar(S.maisOpcoes);
        await this.achar(S.tags);
        await this.page.locator(S.tags).first().click();
        await this.page.keyboard.insertText(t.tags.join(',') + ',');
      });
    }
    // Detalhes → Elementos do vídeo → Verificações → Visibilidade
    for (let i = 0; i < 3; i++) await this.etapa(`avançar (${i + 1}/3)`, () => this.clicar(S.proximo));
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
    await espera(3000);
    await this.print(`${t.id}-salvo`);
    try { await this.clicar(S.fechar, 8000); } catch {}
    const videoId = (link.match(/(?:youtu\.be\/|v=|shorts\/)([\w-]{11})/) || [])[1] || '';
    return {
      ok: true,
      videoId, link: videoId ? `https://youtu.be/${videoId}` : link,
      visibilidade: vis === 'agendar' ? (agendado ? `agendado ${t.quando}` : 'privado (agendar à mão)') : vis,
      aviso: [vis === 'agendar' && !agendado ? 'o agendamento não foi aceito pela tela; o vídeo ficou privado' : '', avisoThumb || ''].filter(Boolean).join(' · ') || undefined,
      print,
    };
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
}

module.exports = { Studio, S };
