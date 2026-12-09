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
    this.log(`▶ ${t.tipo} · ${t.cliente || t.canal} · ${t.id}`);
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
        const st = new Studio(page, path.join(this.raiz, 'prints'), (m) => this.log(m));
        try { res = await st[t.tipo](t); }
        catch (e) { res = { ok: false, erro: `${e.message}`, passo: st.passo, print: await st.print(`${t.id}-erro`) }; }
        // Toda tarefa termina com o canal pessoal ativo (canal de marca ativo derruba a próxima tarefa de Editor).
        if (!process.env.ROBO_STUDIO) { try { await st.garantirBase(0, true); } catch (e) { this.log(`  ! não voltei ao canal pessoal: ${e.message}`); } }
      } catch (e) { res = { ok: false, erro: e.message }; }
      finally { try { await page?.close(); } catch {} }
    }
    fila.concluir(this.raiz, t, res);
    this.historico.unshift({ id: t.id, tipo: t.tipo, cliente: t.cliente || t.canal, ok: res.ok, detalhe: res.ok ? (res.acesso ? `${res.acesso.length} com acesso, ${res.falta.length} sem` : res.feito ? `${res.simulacao ? 'simulação · ' : ''}${res.feito.length} itens` : (res.link || res.canal_nome || res.visibilidade || '')) : res.erro, hora: new Date().toISOString() });
    this.log(res.ok ? `✔ ${t.id} ${res.link || res.canal_nome || ''}` : `✖ ${t.id} ${res.erro}`);
    this.ocupado = false;
    if (/SEM_LOGIN/.test(res.erro || '')) { this.ligado = false; this.log('⏸ robô pausado: precisa logar a conta de novo'); }
  }

  iniciar(intervaloMs = 20000) {
    this.timer = setInterval(() => this.rodada().catch((e) => { this.ocupado = false; this.log('erro na rodada: ' + e.message); }), intervaloMs);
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
