// Laço do robô: pega o próximo pedido da fila, executa no Studio, grava o resultado. Um de cada vez.
const fs = require('node:fs');
const path = require('node:path');
const fila = require('./fila');
const chrome = require('./chrome');
const { Studio } = require('./studio');

class Robo {
  constructor(onEstado) {
    this.raiz = fila.raiz();
    this.ligado = true;
    this.ocupado = false;
    this.historico = [];
    this.onEstado = onEstado || (() => {});
    this.arqLog = path.join(this.raiz, 'robo.log');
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
    return { ligado: this.ligado, ocupado: this.ocupado, pasta: this.raiz, perfil: chrome.PERFIL, pendentes: pend, historico: this.historico.slice(0, 15), ultima };
  }

  async rodada() {
    if (!this.ligado || this.ocupado) return;
    const t = fila.proxima(this.raiz);
    if (!t) return;
    this.ocupado = true;
    this.log(`▶ ${t.tipo} · ${t.cliente || t.canal || (t.tipo === 'convites' ? 'Gmail do robô' : '')} · ${t.id}`);
    let res;
    t.video = fila.resolver(t.video); t.thumb = fila.resolver(t.thumb);
    if (fila.aindaSincronizando(t)) { this.log(`  … ${t.id}: vídeo ainda sincronizando no Drive, tento de novo em 3 min`); fila.adiar(this.raiz, t); this.ocupado = false; return; }
    const problemas = fila.validar(t);
    if (problemas.length) res = { ok: false, erro: 'pedido inválido: ' + problemas.join('; ') };
    else {
      let page;
      try {
        const { ctx } = await chrome.conectar();
        page = await ctx.newPage();
        await page.setViewportSize({ width: 1600, height: 1000 }).catch(() => {});
        await chrome.minimizar(page);
        const st = new Studio(page, path.join(this.raiz, 'prints'), (m) => this.log(m));
        try { res = await st[t.tipo](t); }
        catch (e) { res = { ok: false, erro: `${e.message}`, passo: st.passo, print: await st.print(`${t.id}-erro`) }; }
        // Toda tarefa termina com o canal pessoal ativo (canal de marca ativo derruba a próxima tarefa de Editor).
        if (!process.env.ROBO_STUDIO) { try { await st.garantirBase(0, true); } catch (e) { this.log(`  ! não voltei ao canal pessoal: ${e.message}`); } }
      } catch (e) { res = { ok: false, erro: e.message }; }
      finally { try { await page?.close(); } catch {} }
    }
    fila.concluir(this.raiz, t, res);
    // Varredura de canais: guarda a lista; convite aceito → nova varredura com ela (o n8n destrava o canal no painel pelo resultado).
    if (t.tipo === 'canais' && Array.isArray(t.lista)) { try { fs.writeFileSync(path.join(this.raiz, 'canais-lista.json'), JSON.stringify(t.lista)); } catch {} }
    if (t.tipo === 'convites' && res.ok && res.aceitos && res.aceitos.length) {
      try { const lista = JSON.parse(fs.readFileSync(path.join(this.raiz, 'canais-lista.json'), 'utf8')); this.pedir({ tipo: 'canais', lista, origem: 'convites' }); }
      catch { this.log('  ! aceitei convite, mas não achei a lista de canais para conferir de novo'); }
    }
    this.historico.unshift({ id: t.id, tipo: t.tipo, cliente: t.cliente || t.canal, ok: res.ok, detalhe: res.ok ? (res.aceitos ? `${res.simulacao ? 'simulação · ' : ''}${res.achados.length} convites, ${res.aceitos.length} aceitos` : res.acesso ? `${res.acesso.length} com acesso, ${res.falta.length} sem` : res.feito ? `${res.simulacao ? 'simulação · ' : ''}${res.feito.length} itens` : (res.link || res.canal_nome || res.visibilidade || '')) : res.erro, hora: new Date().toISOString() });
    this.log(res.ok ? `✔ ${t.id} ${res.link || res.canal_nome || ''}` : `✖ ${t.id} ${res.erro}`);
    this.ocupado = false;
    if (/SEM_LOGIN/.test(res.erro || '')) { this.ligado = false; this.log('⏸ robô pausado: precisa logar a conta de novo'); }
  }

  iniciar(intervaloMs = 20000) {
    this.timer = setInterval(() => this.rodada().catch((e) => { this.ocupado = false; this.log('erro na rodada: ' + e.message); }), intervaloMs);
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
    if (!process.env.ROBO_STUDIO) { setTimeout(convite, 5 * 60e3); this.timerConvites = setInterval(convite, 3600e3); }
    this.log(`robô no ar · pasta ${this.raiz}`);
  }

  /** Pedido manual pela janela (ex.: conferir um canal). */
  pedir(t) {
    const id = `${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}-${t.tipo}-${Math.random().toString(36).slice(2, 6)}`;
    fs.writeFileSync(path.join(this.raiz, 'fila', `${id}.json`), JSON.stringify({ id, ...t }, null, 2));
    this.log(`pedido criado: ${id}`);
    return id;
  }
}

module.exports = { Robo };
