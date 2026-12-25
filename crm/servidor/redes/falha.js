// Uma falha da rede, já traduzida para o vigia.
//   falha: um dos tipos de motor/conexoes.js, ou 'pedido' = a conta está bem, este pedido é que não serve
//   incerta: o pedido saiu e não sabemos se a rede executou. Nunca repetir sem olhar antes.
class Falha extends Error {
  constructor(falha, texto, incerta = false) { super(texto); this.falha = falha; this.incerta = incerta; }
}

/** Chamada HTTP com prazo. grava = o pedido cria algo na rede, então resposta perdida vira dúvida, não "não foi". */
async function chamar(url, { metodo = 'GET', cabecalhos = {}, corpo, grava = false, prazo = 30e3, traduzir }) {
  let r, texto;
  try {
    r = await fetch(url, {
      method: metodo, signal: AbortSignal.timeout(prazo),
      headers: corpo ? { 'content-type': 'application/json', ...cabecalhos } : cabecalhos,
      body: corpo ? JSON.stringify(corpo) : undefined
    });
    texto = await r.text();
  } catch (e) {
    // conexão recusada ou endereço não achado: o pedido nem saiu daqui
    const naoSaiu = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(e.cause && e.cause.code);
    throw new Falha('sem_internet', 'Sem resposta da rede', grava && !naoSaiu);
  }
  let j = null;
  try { j = JSON.parse(texto); } catch { /* página de erro no lugar da resposta */ }
  if (r.ok && j) return j;
  if (r.ok) throw new Falha('rede_fora', 'Resposta ilegível', grava);
  const t = traduzir(r.status, j);
  throw new Falha(t.falha, t.texto || `Erro ${r.status}`, grava && (r.status >= 500 || t.falha === 'rede_fora'));
}

/** Baixa um arquivo pequeno (áudio de conversa) para a memória. */
async function baixar(url, { cabecalhos = {}, maximo = 25e6, prazo = 60e3 } = {}) {
  let r;
  try { r = await fetch(url, { headers: cabecalhos, signal: AbortSignal.timeout(prazo) }); } catch { throw new Falha('sem_internet', 'O arquivo não baixou'); }
  if (!r.ok) throw new Falha('pedido', `O arquivo não baixou: erro ${r.status}`);
  const partes = []; let n = 0;
  for await (const p of r.body) { if ((n += p.length) > maximo) throw new Falha('pedido', 'Arquivo grande demais'); partes.push(p); }
  return Buffer.concat(partes);
}

/** Códigos de erro da Meta (Instagram e WhatsApp oficial). */
function traduzirMeta(status, j) {
  const e = (j && j.error) || {}, c = e.code, sub = e.error_subcode, texto = [c && `código ${c}`, sub && `sub ${sub}`, e.message].filter(Boolean).join(' · ').slice(0, 300);
  const f = falha => ({ falha, texto });
  if (c === 190) return f({ 458: 'permissao', 459: 'confirmacao', 460: 'senha_trocada', 463: 'vencida', 464: 'confirmacao' }[sub] || (/expired/i.test(e.message || '') ? 'vencida' : 'sessao_encerrada'));
  if (c === 368) return f('bloqueada');
  if ([4, 17, 32, 613, 80002, 80007, 130429, 131048, 131056].includes(c) || status === 429) return f('limite');
  if (c === 10 || c === 3 || (c >= 200 && c <= 299)) return f('permissao');
  if (c === 1 || c === 2 || e.is_transient || status >= 500) return f('rede_fora');
  return f('pedido');
}

module.exports = { Falha, chamar, baixar, traduzirMeta };
