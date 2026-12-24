// Trava antiduplicado (21/12/2026, pedido do Henrique).
// Antes de subir, lê a lista do canal no Studio (públicos, programados, privados, não listados E rascunhos) e compara
// título parecido + duração com até 3 s de diferença, ou o MESMO título numa versão ajustada (caso Aline: 3:17 x 3:25).
// Achou: não sobe nada e o pedido volta como "duplicado" com o ID.
const { execFile } = require('node:child_process');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const FOLGA = 3; // segundos

const VAZIAS = new Set(['a', 'o', 'e', 'de', 'do', 'da', 'em', 'um', 'uma', 'que', 'para', 'no', 'na', 'os', 'as', 'com', 'por', 'se', 'shorts', 'short']);
const normal = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const palavras = (s) => new Set(normal(s).split(' ').filter((p) => p && !VAZIAS.has(p)));

/** 0 a 1: quanto os títulos se parecem (palavras em comum sobre o título MAIOR; igual sem acento/maiúscula = 1). */
function parecido(a, b) {
  const na = normal(a), nb = normal(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const A = palavras(a), B = palavras(b);
  if (!A.size || !B.size) return 0;
  let n = 0; for (const p of A) if (B.has(p)) n++;
  return n / Math.max(A.size, B.size);
}

/** Mesmo título com os mesmos números ("parte 1" e "parte 2" são vídeos diferentes). */
const numeros = (s) => (normal(s).match(/\d+/g) || []).join(',');
/** Versão ajustada do mesmo vídeo: título igual e tamanho próximo (até 30%). Short e longo com o mesmo título passam. */
const mesmaPeca = (a, b, sim) => sim >= 0.9 && numeros(a.titulo) === numeros(b.titulo) && Math.abs(a.duracao - b.duracao) <= 0.3 * Math.max(a.duracao, b.duracao);

/** Decide se o vídeo do canal é o mesmo do pedido. Devolve o motivo ou ''. Sem duração, só título igual conta. */
function motivo(novo, v) {
  const sim = parecido(novo.titulo, v.titulo);
  if (novo.duracao == null || v.duracao == null) return sim === 1 ? 'título igual (duração não lida)' : '';
  const dif = Math.abs(novo.duracao - v.duracao);
  if (dif <= FOLGA && sim >= 0.7 && numeros(novo.titulo) === numeros(v.titulo)) return `título ${sim === 1 ? 'igual' : 'muito parecido'} e duração igual (diferença de ${dif.toFixed(0)} s)`;
  if (mesmaPeca(novo, v, sim)) return `mesmo título em outra versão (${Math.round(novo.duracao)} s x ${v.duracao} s): se for troca de versão, tirar a antiga antes ou usar "forcar"`;
  // Envio que falhou no meio fica como rascunho com o título padrão do canal: vale a duração (caso Polyana, 20/12).
  if (v.rascunho && dif <= 1) return 'rascunho com a mesma duração (sobra de um envio que falhou): terminar esse rascunho em vez de subir de novo';
  return '';
}

/** Duração do arquivo em segundos (ffprobe). null se não conseguir ler. */
function duracaoArquivo(arq) {
  return new Promise((ok) => {
    execFile('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', arq], { timeout: 90000, windowsHide: true }, (e, out) => {
      const n = parseFloat(out); ok(!e && Number.isFinite(n) ? n : null);
    });
  });
}

const LER = `(() => [...document.querySelectorAll('ytcp-video-row')].map((r) => {
  const v = r.video || {};
  const link = [...r.querySelectorAll('a[href]')].map((a) => a.href).find((h) => /\\/video\\/[\\w-]{11}/.test(h)) || '';
  const txt = r.innerText.replace(/\\s+/g, ' ');
  const vis = ((r.querySelector('.tablecell-visibility') || {}).innerText || '').replace(/\\s+/g, ' ').trim();
  let d = Number(v.lengthSeconds); 
  if (!d) { const m = txt.match(/^\\s*(?:(\\d+):)?(\\d{1,2}):(\\d{2})\\b/); d = m ? (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]) : null; }
  return { id: v.videoId || (link.match(/\\/video\\/([\\w-]{11})/) || [])[1] || '', titulo: ((r.querySelector('#video-title') || {}).textContent || '').trim(),
    duracao: d || null, rascunho: v.draftStatus ? v.draftStatus !== 'DRAFT_STATUS_NONE' : /rascunho/i.test(vis), situacao: vis, criado: Number(v.timeCreatedSeconds) || null };
}))()`;

/** Lê até `paginas` páginas (30 por página) das abas Vídeos e Shorts. */
async function listarCanal(st, canal, paginas = 3) {
  const todos = [], vistos = new Set(); let leu = false;
  for (const aba of ['upload', 'short']) {
    await st.ir(`https://studio.youtube.com/channel/${canal}/videos/${aba}`);
    if (!st.page.url().includes(canal)) throw new Error('o Studio abriu outro canal na conferência de duplicados');
    for (let p = 0; p < paginas; p++) {
      let linhas = [];
      for (let i = 0; i < 20; i++) {
        linhas = await st.js(LER).catch(() => []);
        if (linhas.length && linhas.some((l) => l.id && !vistos.has(l.id))) break;
        if (i >= 6 && await st.js(`/Nenhum conteúdo|No content/i.test(document.body.innerText)`).catch(() => false)) { leu = true; break; }
        await espera(1000);
      }
      if (linhas.length) leu = true;
      const novos = linhas.filter((l) => l.id && !vistos.has(l.id));
      novos.forEach((l) => { vistos.add(l.id); todos.push({ ...l, aba }); });
      if (!novos.length || linhas.length < 30 || p === paginas - 1) break;
      const prox = st.page.locator('ytcp-icon-button#navigate-after').first();
      const off = await prox.evaluate((e) => e.hasAttribute('disabled') || e.getAttribute('aria-disabled') === 'true').catch(() => true);
      if (off) break;
      await prox.click({ timeout: 5000 }).catch(() => {});
      await espera(1500);
    }
  }
  if (!leu) throw new Error('não consegui ler a lista do canal para conferir duplicados; nada foi enviado');
  return todos;
}

/** Para o envio (erro com .duplicado) se o vídeo do pedido já estiver no canal. "forcar": true no pedido pula a trava. */
async function travar(st, t) {
  if (t.forcar === true) { st.log('  · trava antiduplicado pulada (forcar no pedido)'); return; }
  if (process.env.ROBO_STUDIO) return; // testes contra o Studio falso (não há lista de vídeos)
  const novo = { titulo: t.titulo, duracao: await duracaoArquivo(t.video) };
  const lista = await listarCanal(st, t.canal);
  for (const v of lista) {
    const m = motivo(novo, v);
    if (!m) continue;
    const e = new Error(`DUPLICADO: já existe no canal o vídeo ${v.id} "${v.titulo}" (${v.situacao || '?'}); ${m}. Nada foi enviado`);
    e.duplicado = { videoId: v.id, titulo: v.titulo, situacao: v.situacao, duracao: v.duracao, motivo: m };
    throw e;
  }
  st.log(`  · trava antiduplicado: ${lista.length} vídeos conferidos, nenhum igual`);
}

/** Grupos repetidos dentro de uma lista já lida. */
function repetidos(lista) {
  const grupos = [], usados = new Set();
  for (let i = 0; i < lista.length; i++) {
    if (usados.has(i)) continue;
    const g = [lista[i]];
    for (let j = i + 1; j < lista.length; j++) {
      const a = lista[i], b = lista[j];
      if (usados.has(j) || a.duracao == null || b.duracao == null) continue;
      const sim = parecido(a.titulo, b.titulo);
      if ((Math.abs(a.duracao - b.duracao) <= FOLGA && sim >= 0.7 && numeros(a.titulo) === numeros(b.titulo)) || mesmaPeca(a, b, sim)) { g.push(b); usados.add(j); }
    }
    if (g.length > 1) grupos.push(g);
  }
  return grupos;
}

module.exports = { travar, listarCanal, repetidos, motivo, parecido, duracaoArquivo };
