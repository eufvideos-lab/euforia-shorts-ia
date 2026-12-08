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

  /** O Studio só abre o canal ATIVO da conta. Troca pelo youtube.com/channel_switcher, lembrando nome↔ID em canais.json. */
  async ativarCanal(canal, nomeDica) {
    const alvo = `${BASE}/channel/${canal}`;
    const semPermissao = async () => /não tem permissão|don't have permission|you don't have access|não tem acesso/i.test(await this.js('document.body ? document.body.innerText.slice(0, 3000) : ""'));
    await this.ir(alvo);
    if (!(await semPermissao())) return;
    if (process.env.ROBO_STUDIO) return; // teste local: sem troca
    const mapa = this.mapa || {};
    const tentar = async (nome) => {
      await this.ir(`https://www.youtube.com/channel_switcher?next=${encodeURIComponent(alvo)}`);
      const item = this.page.locator('ytd-account-item-renderer').filter({ hasText: nome }).first();
      if (!(await item.count())) return false;
      await item.click();
      await this.page.waitForLoadState('domcontentloaded').catch(() => {});
      await espera(3000);
      if (!/studio\.youtube\.com/.test(this.page.url())) await this.ir(alvo);
      return !(await semPermissao());
    };
    for (const nome of [mapa[canal], nomeDica].filter(Boolean)) if (await tentar(nome)) { this.lembrar(canal, nome); return; }
    // Não sabe o nome: tenta cada canal da lista até o Studio abrir.
    await this.ir(`https://www.youtube.com/channel_switcher?next=${encodeURIComponent(alvo)}`);
    const nomes = await this.page.locator('ytd-account-item-renderer #channel-title, ytd-account-item-renderer yt-formatted-string#channel-title').allInnerTexts();
    for (const nome of nomes.map((n) => n.trim()).filter(Boolean)) if (await tentar(nome)) { this.lembrar(canal, nome); return; }
    throw new Error('a conta do robô não tem acesso a este canal (nenhum canal da lista abriu; pedir acesso de Editor)');
  }

  lembrar(canal, nome) {
    this.mapa = { ...(this.mapa || {}), [canal]: nome };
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
    await this.etapa('abrir o Studio do canal', () => this.ativarCanal(t.canal, t.canal_nome));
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

  async publicar(t) {
    const vis = t.visibilidade || 'privado';
    await this.etapa('ativar o canal', () => this.ativarCanal(t.canal, t.canal_nome));
    await this.etapa('abrir a tela de envio do canal', () => this.ir(`${BASE}/channel/${t.canal}/videos/upload?d=ud`));
    await this.etapa('escolher o arquivo', () => this.arquivo(S.arquivo, t.video));
    await this.etapa('esperar a tela de detalhes', () => this.achar(S.titulo, 120000));
    await espera(2500);
    await this.etapa('título', () => this.escrever(S.titulo, t.titulo));
    if (t.descricao) await this.etapa('descrição', () => this.escrever(S.descricao, t.descricao));
    if (t.thumb) await this.etapa('thumb', () => this.arquivo(S.thumb, t.thumb));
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
      aviso: vis === 'agendar' && !agendado ? 'o agendamento não foi aceito pela tela; o vídeo ficou privado' : undefined,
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
    await this.etapa('ativar o canal', () => this.ativarCanal(t.canal, t.canal_nome));
    await this.etapa('abrir o vídeo no Studio', () => this.ir(`${BASE}/video/${t.videoId}/edit`));
    await this.etapa('abrir visibilidade', () => this.clicar('#visibility-container ytcp-icon-button, ytcp-video-metadata-visibility #select-button, #visibility-button'));
    await this.etapa('marcar privado', () => this.clicar(S.vis.privado));
    await this.etapa('confirmar', () => this.clicar('#save-button, ytcp-button#save-button'));
    await this.etapa('salvar o vídeo', () => this.clicar('ytcp-button#save, #save'));
    return { ok: true, videoId: t.videoId, visibilidade: 'privado', print: await this.print(`${t.id}-ocultado`) };
  }
}

module.exports = { Studio, S };
