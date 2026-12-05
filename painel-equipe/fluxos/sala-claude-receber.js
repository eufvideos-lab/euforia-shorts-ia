// Fábrica | Sala do Claude (V1) · nó "Conferir e limpar"
// Recebe passos do Claude (gancho) e leituras do PC (medidor). Nada de conteúdo: só rótulos curtos.
const sd = $getWorkflowStaticData('global');
const w = $input.first().json;
const tok = String((w.headers || {})['x-token'] || '');
let h = 5381; for (let i = 0; i < tok.length; i++) h = ((h * 33) ^ tok.charCodeAt(i)) >>> 0;
const hash = tok ? tok.length + ':' + h.toString(36) : '';
const conhecida = !!hash && (sd.ok || []).includes(hash);
const PROIBIDO = /parcel|contrat|pagament|r\$|valor|jur[ií]dic|advogad|rescis|financ|boleto|\bpix\b|d[ií]vida|procon|processo judicial|reclame aqui|saldo|fatura|senha|token|secret|password/i;
const EST = ['lendo', 'escrevendo', 'terminal', 'render', 'web', 'whatsapp', 'notion', 'drive', 'n8n', 'canva', 'pensando', 'conversando', 'ajudante', 'dormindo', 'git'];
const s = (v, n) => String(v == null ? '' : v).replace(/https?:\/\/\S+/g, '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const num = v => { const n = Number(v); return isFinite(n) ? Math.round(n * 10) / 10 : null; };
const b = w.body || {};
const lista = Array.isArray(b.eventos) ? b.eventos : [b];
const agora = Date.now();
const linhas = [];
for (const e of lista.slice(0, 20)) {
  const tipo = e.tipo === 'pc' ? 'pc' : 'passo';
  let txt = s(e.txt, 90);
  if (PROIBIDO.test(txt)) txt = 'Trabalhando num assunto reservado';
  let ts = Number(e.ts) || agora; if (Math.abs(ts - agora) > 600e3) ts = agora;
  linhas.push({
    tipo, sessao: s(e.sessao, 16) || 'sem-id', onde: s(e.onde, 24) || 'nuvem',
    est: EST.includes(e.est) ? e.est : (tipo === 'pc' ? '' : 'pensando'), txt,
    cpu: num(e.cpu), ram: num(e.ram), proc: s(e.proc, 120), ts,
  });
}
return [{ json: { conhecida, hash, linhas } }];
