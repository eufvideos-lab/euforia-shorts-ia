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

  /** ID do canal ativo da conta au no youtube.com (a página "Configurações avançadas" mostra o ID do canal).
   *  0.2.2 lia pela raiz do Studio, que sempre volta ao canal padrão da conta: dava o mesmo ID para todos. */
  async ativo(au = 0) {
    await this.ir(`https://www.youtube.com/account_advanced?authuser=${au}`);
    for (let i = 0; i < 8; i++) {
      const txt = await this.js('document.body ? document.body.innerText : ""');
      const m = String(txt).match(/UC[\w-]{22}/);
      if (m) return m[0];
      await espera(1000);
    }
    return '';
  }

  /** Clica no canal de nome EXATO no seletor da conta au. Com "proximo", o YouTube já leva para lá depois da troca. */
  async trocarPara(nome, au, proximo) {
    await this.ir(`https://www.youtube.com/channel_switcher?authuser=${au}${proximo ? '&next=' + encodeURIComponent(proximo) : ''}`);
    const itens = this.page.locator('ytd-account-item-renderer');
    const n = await itens.count();
    for (let i = 0; i < n; i++) {
      const it = itens.nth(i);
      const t = (((await it.locator('#channel-title').first().innerText().catch(() => '')) || (await it.innerText().catch(() => ''))).split('\n')[0] || '').trim();
      if (t !== nome) continue;
      await it.click();
      await this.page.waitForLoadState('domcontentloaded').catch(() => {});
      await espera(3000);
      return proximo ? 'ok' : this.ativo(au);
    }
    return '';
  }

  /** Passa por todos os canais de todas as contas UMA vez e grava ID → {nome, au}. Para cedo se achar "procurado". */
  async mapear(procurado) {
    const contas = await this.contas();
    const vistos = new Set(Object.values(this.mapa || {}).filter((m) => m && typeof m === 'object' && m.ok).map((m) => m.au + '|' + m.nome));
    for (const c of contas) for (const nome of c.canais) {
      if (procurado && vistos.has(c.au + '|' + nome)) continue; // já sabe de quem é esse nome
      this.passo = `ler canal ${nome}`;
      const id = await this.trocarPara(nome, c.au);
      if (!id) continue;
      const ja = this.mapa[id];
      if (ja && ja.nome !== nome && ja.au === c.au) { delete this.mapa[id]; this.lembrar('', '', 0); throw new Error(`a troca de canal não funcionou: "${ja.nome}" e "${nome}" deram o mesmo ID ${id} (mapa não foi gravado)`); }
      this.lembrar(id, nome, c.au);
      if (procurado && id === procurado) return true;
    }
    return false;
  }

  async ativarCanal(canal) {
    if (process.env.ROBO_STUDIO) { await this.ir(`${BASE}/channel/${canal}`); return; } // teste local: sem troca
    const alvo = `${BASE}/channel/${canal}`;
    await this.ir(alvo);
    if (await this.noCanal(canal)) return;
    const m = this.mapa[canal];
    if (m && typeof m === 'object' && m.ok) {
      await this.trocarPara(m.nome, m.au || 0, alvo);
      await this.ir(alvo); if (await this.noCanal(canal)) return;
      delete this.mapa[canal];
    }
    if (await this.mapear(canal)) {
      const m2 = this.mapa[canal];
      await this.trocarPara(m2.nome, m2.au || 0, alvo);
      await this.ir(alvo); if (await this.noCanal(canal)) return;
    }
    const contas = await this.contas();
    throw new Error(`nenhuma das ${contas.length} conta(s) do robô tem acesso a este canal (pedir acesso de Editor para um dos e-mails do robô)`);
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
    await this.etapa('abrir o Studio do canal', () => this.ativarCanal(t.canal));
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
    await this.etapa('ler cada canal das contas (uma vez)', () => this.mapear());
    const acesso = [], falta = [];
    for (const c of (t.lista || [])) {
      const m = this.mapa[c.canal];
      if (m) acesso.push({ ...c, nome: m.nome, email: (contas.find((x) => x.au === m.au) || {}).email || '' });
      else falta.push(c);
    }
    const daLista = new Set((t.lista || []).map((c) => c.canal));
    const outros = Object.entries(this.mapa).filter(([id]) => !daLista.has(id)).map(([id, m]) => ({ canal: id, nome: m.nome }));
    return { ok: true, contas: contas.map((c) => ({ email: c.email, canais: c.canais.length })), acesso, falta, outros };
  }

  async publicar(t) {
    const vis = t.visibilidade || 'privado';
    await this.etapa('ativar o canal', () => this.ativarCanal(t.canal));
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
    await this.etapa('ativar o canal', () => this.ativarCanal(t.canal));
    await this.etapa('abrir o vídeo no Studio', () => this.ir(`${BASE}/video/${t.videoId}/edit`));
    await this.etapa('abrir visibilidade', () => this.clicar('#visibility-container ytcp-icon-button, ytcp-video-metadata-visibility #select-button, #visibility-button'));
    await this.etapa('marcar privado', () => this.clicar(S.vis.privado));
    await this.etapa('confirmar', () => this.clicar('#save-button, ytcp-button#save-button'));
    await this.etapa('salvar o vídeo', () => this.clicar('ytcp-button#save, #save'));
    return { ok: true, videoId: t.videoId, visibilidade: 'privado', print: await this.print(`${t.id}-ocultado`) };
  }
}

module.exports = { Studio, S };
