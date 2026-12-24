// Trava de promessa de data (24/12/2026, Henrique, caso Além do CNPJ: "ele está proibido de prometer datas
// se não tiver total certeza que irá cumprir").
// Código do nó "Conferir promessa" do fluxo n8n "Painel | Trava de promessa de data (V1)".
// Só regra, sem IA paga. Entrada: texto da equipe, cards do cliente (cópia do Notion) e o "hoje" de Recife.
// Saída: { ok, razoes: [{ tipo, frase, data, detalhe }], sugestao }.
// A resposta só é barrada quando promete uma data que:
//   1) cai em domingo ou no recesso;
//   2) é de uma peça com card "FALTA MATERIAL" aberto;
//   3) é de uma peça sem nenhum card que garanta o prazo (pronto, em revisão, agendado, ou com prazo antes da data prometida).

const RECESSO = [['2026-12-23', '2026-12-27'], ['2026-12-31', '2027-01-03']];
const VOLTA = { '2026-12-23': '28/12', '2026-12-31': '04/01' };

const semAcento = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const iso = d => d.toISOString().slice(0, 10);
const somaDias = (d, n) => { const x = new Date(d.getTime()); x.setUTCDate(x.getUTCDate() + n); return x; };
const br = s => s.slice(8, 10) + '/' + s.slice(5, 7);
const SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const SEMANA_BR = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const NUM = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7 };

function noRecesso(s){ for (const [a, b] of RECESSO) if (s >= a && s <= b) return a; return ''; }

// Datas prometidas numa frase (sem acento, minúscula). Devolve [{ data: 'AAAA-MM-DD', trecho }].
function datasDaFrase(n, hoje){
  const out = [], add = (d, trecho) => { if (d && !out.some(x => x.data === iso(d))) out.push({ data: iso(d), trecho }); };
  let m;
  const reDm = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g;
  while ((m = reDm.exec(n))) {
    const dd = +m[1], mm = +m[2]; if (dd < 1 || dd > 31 || mm < 1 || mm > 12) continue;
    let yy = m[3] ? +m[3] : hoje.getUTCFullYear(); if (yy < 100) yy += 2000;
    if (!m[3] && mm < hoje.getUTCMonth() + 1 - 6) yy += 1; // "05/01" dito em dezembro = ano que vem
    add(new Date(Date.UTC(yy, mm - 1, dd)), m[0]);
  }
  const reDia = /\bdia\s+(\d{1,2})\b(?!\s*\/)/g;
  while ((m = reDia.exec(n))) {
    const dd = +m[1]; if (dd < 1 || dd > 31) continue;
    let d = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), dd));
    if (d < hoje) d = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1, dd));
    if (!out.length || !out.some(x => +x.data.slice(8, 10) === dd)) add(d, m[0]);
  }
  if (/\bdepois\s+de\s+amanha\b/.test(n)) add(somaDias(hoje, 2), 'depois de amanhã');
  else if (/\bamanha\b/.test(n)) add(somaDias(hoje, 1), 'amanhã');
  if (/\b(ainda\s+hoje|hoje|ate\s+o\s+(fim|final)\s+do\s+dia|mais\s+tarde|daqui\s+a\s+pouco|em\s+instantes|em\s+\d+\s+(horas?|minutos?|h|min))\b/.test(n)) add(hoje, 'hoje');
  const reSem = /\b(na|no|ate|nesta|nessa|neste|nesse|esta|essa|proxima|proximo|de|para|pra|a\s+partir\s+de|ate\s+a)\s+(segunda|terca|quarta|quinta|sexta|sabado|domingo)(\s*-?\s*feira)?\b|\b(segunda|terca|quarta|quinta|sexta|sabado|domingo)\s*-?\s*feira\b/g;
  while ((m = reSem.exec(n))) {
    const nome = m[2] || m[4]; const wd = SEMANA.indexOf(nome); if (wd < 0) continue;
    let delta = (wd - hoje.getUTCDay() + 7) % 7; if (delta === 0) delta = 7;
    add(somaDias(hoje, delta), m[0].trim());
  }
  if (/\b(proxima\s+semana|semana\s+que\s+vem)\b/.test(n)) { const delta = ((1 - hoje.getUTCDay() + 7) % 7) || 7; add(somaDias(hoje, delta), 'próxima semana'); }
  if (/\b(esta|essa|nesta|nessa)\s+semana\b/.test(n)) { const delta = Math.max(0, 5 - hoje.getUTCDay()); add(somaDias(hoje, delta), 'esta semana'); }
  if (/\b(fim|final)\s+de\s+semana\b/.test(n)) { const delta = (6 - hoje.getUTCDay() + 7) % 7; add(somaDias(hoje, delta), 'fim de semana'); }
  const reEm = /\bem\s+(\d+|um|uma|dois|duas|tres|quatro|cinco|seis|sete)\s+dias?(\s+uteis)?\b/g;
  while ((m = reEm.exec(n))) { const q = /\d/.test(m[1]) ? +m[1] : NUM[m[1]]; if (q > 0 && q < 60) add(somaDias(hoje, q), m[0]); }
  return out.filter(x => x.data >= iso(hoje));
}

const FUTURO = /\b(ate|vai|vao|vamos|iremos|irei|ira|irao|sera|serao|estara|estarao|ficara|ficarao|fica|ficam|sai|saem|saira|sairao|envio|enviamos|enviaremos|enviarei|enviar|mando|mandamos|mandaremos|mandar|entrego|entregamos|entregaremos|entregar|entregue|subo|subimos|subir|posto|postamos|postar|programad[oa]s?|previst[oa]s?|previsao|prazo|pront[oa]s?|deixo|deixamos|teremos|tera|chega|chegam|retorno|trago|trazemos|finaliz\w*|conclu\w*|passo|passamos|aviso|avisamos|encaminh\w*|disponibiliz\w*|publica\w*)\b/;
const PASSADO = /\b(ontem|foi|foram|ja\s+(foi|foram|esta|estao|saiu|sairam|enviamos|mandamos|postamos|subimos)|passad[oa])\b/;
const PECA = /\b(videos?|shorts?|cortes?|reels?|carross\w*|capas?|thumbs?|thumbnails?|banners?|artes?|episodios?|ep|retrospectiva|roteiros?|pautas?|paginas?|landing|pacotes?|materia(l|is)|legendas?|edicao|edicoes|editad[oa]s?|ajustes?|relatorios?|cronogramas?|apresentac\w*|pdfs?|arquivos?|posts?|postage\w*|publicac\w*|blog|pecas?|entregas?|logo|identidade|perfil|stor(y|ies)|destaques?|longos?|podcast|vinheta|trailer|abertura|textos?|descric\w*|titulos?)\b/;
const CALL = /\b(call|calls|reuniao|reunioes|encontro|alinhamento|onboarding)\b/;
const AVISO_RECESSO = /\b(recesso|voltamos|retornamos|retorno\s+das\s+atividades|ferias)\b/;

const VAZIAS = new Set(('para pra com dos das que esta estao sera serao estara estarao fica ficam pronto pronta prontos prontas material materiais equipe ' +
  'cliente grupo responder resposta semana semanal hoje amanha depois ainda dia ate mais isso essa esse este esta aqui sobre tudo todos todas ' +
  'segunda terca quarta quinta sexta sabado domingo feira janeiro dezembro vamos iremos vai envio enviamos enviar mandar mando entregar entrega ' +
  'entregue fazer feito falta tambem quando assim como pelo pela pelos pelas nosso nossa nossos nossas voce voces seu sua seus suas card cards ' +
  'aprovacao aprovar enviaremos ficara outro outros novo nova novos novas painel pedido pedidos iremos').split(' '));
const SINON = { ep: 'episodio', eps: 'episodio', thumbnail: 'thumb', carrossei: 'carrossel', carroussel: 'carrossel', video: 'video', reel: 'reel' };
function tokens(s, tirar){
  const n = semAcento(s).replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ');
  const out = new Set();
  for (let w of n.split(/[^a-z0-9]+/)) {
    if (!w) continue;
    if (/^\d+$/.test(w)) { if (w.length >= 2 && w.length <= 4) out.add(String(+w)); continue; }
    if (w.length > 4 && w.endsWith('s')) w = w.slice(0, -1);
    w = SINON[w] || w;
    if ((w.length < 4 && w !== 'ep') || VAZIAS.has(w) || (tirar && tirar.has(w))) continue;
    out.add(w);
  }
  return out;
}

const PRONTO = ['Feito', 'Postado', 'Agendado', 'Aprovado', 'Em revisão'];
const ANDANDO = ['A fazer', 'Fazendo', 'Ajustes'];
const ehFalta = t => /falta\s+material/i.test(semAcento(t));

function semData(frase){
  let s = frase;
  const tira = [
    /\s*,?\s*(at[ée]|para|pra|no|na|a\s+partir\s+d[eo])?\s*(o\s+|a\s+)?(dia\s+)?\d{1,2}\/\d{1,2}(\/\d{2,4})?/gi,
    /\s*,?\s*(at[ée]\s+(o\s+)?|no\s+|para\s+o\s+|pra\s+o\s+)?dia\s+\d{1,2}\b/gi,
    /\s*,?\s*(at[ée]\s+|para\s+|pra\s+)?depois\s+de\s+amanh[ãa]/gi,
    /\s*,?\s*(at[ée]\s+|para\s+|pra\s+)?amanh[ãa](\s+(cedo|de\s+manh[ãa]|[àa]\s+tarde|[àa]\s+noite))?/gi,
    /\s*,?\s*(at[ée]\s+)?(o\s+)?(fim|final)\s+do\s+dia/gi,
    /\s*,?\s*(ainda\s+)?hoje(\s+(ainda|cedo|de\s+manh[ãa]|[àa]\s+tarde|[àa]\s+noite))?/gi,
    /\s*,?\s*(daqui\s+a\s+pouco|em\s+instantes|mais\s+tarde)/gi,
    /\s*,?\s*(na|no|at[ée]|nesta|nessa|neste|nesse|esta|essa|pr[óo]xima|pr[óo]ximo|para|pra|at[ée]\s+a|a\s+partir\s+de)\s+(segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)(\s*-?\s*feira)?/gi,
    /\s*,?\s*(segunda|ter[çc]a|quarta|quinta|sexta)\s*-?\s*feira/gi,
    /\s*,?\s*(na\s+|at[ée]\s+a\s+)?(pr[óo]xima\s+semana|semana\s+que\s+vem)/gi,
    /\s*,?\s*(nesta|nessa|esta|essa)\s+semana/gi,
    /\s*,?\s*(at[ée]\s+o\s+|no\s+)?(fim|final)\s+de\s+semana/gi,
    /\s*,?\s*em\s+(\d+|um|uma|dois|duas|tr[êe]s|quatro|cinco|seis|sete)\s+(dias?(\s+[úu]teis)?|horas?|minutos?)/gi
  ];
  for (const r of tira) s = s.replace(r, '');
  s = s.replace(/\s+at[ée](?=\s*[.!?]|$)/i, '').replace(/\s{2,}/g, ' ').replace(/\s+([.,!?])/g, '$1').trim();
  s = s.replace(/\b(estar[áa]|ficar[áa]|vai\s+ficar|fica)\s+pront[oa]/i, 'está em produção').replace(/\b(estar[ãa]o|ficar[ãa]o|v[ãa]o\s+ficar|ficam)\s+pront[oa]s/i, 'estão em produção');
  if (s && !/[.!?]$/.test(s)) s += '.';
  return s.length >= 6 ? s : '';
}

function conferir(texto, cards, hojeIso){
  const hoje = new Date(hojeIso + 'T00:00:00Z');
  const lista = (cards || []).filter(c => c && c.t);
  // Nome do cliente (antes do primeiro " | ") não conta na comparação de palavras.
  const tirar = new Set(); for (const c of lista) { const p = String(c.t).split('|')[0]; if (p && String(c.t).includes('|')) tokens(p).forEach(w => tirar.add(w)); }
  ['isa', 'pedido', 'maestro', 'volta', 'montar', 'producao', 'direta', 'regra', 'henrique'].forEach(w => tirar.add(w));
  const linhas = String(texto || '').split(/\n/);
  const razoes = [], novas = [];
  let mexeu = false;
  for (const linha of linhas) {
    const frases = linha.match(/[^.!?]+[.!?]*\s*/g) || [linha];
    const saida = [];
    for (const fr of frases) {
      const n = semAcento(fr);
      const datas = /https?:\/\//.test(fr) || PASSADO.test(n) ? [] : datasDaFrase(n, hoje);
      const promete = datas.length && FUTURO.test(n);
      if (!promete) { saida.push(fr); continue; }
      const daFrase = [];
      const aviso = AVISO_RECESSO.test(n);
      for (const d of datas) {
        const wd = new Date(d.data + 'T00:00:00Z').getUTCDay();
        const rec = noRecesso(d.data);
        if (rec && !aviso) daFrase.push({ tipo: 'recesso', frase: fr.trim(), data: d.data, detalhe: `${br(d.data)} cai no recesso. A equipe volta em ${VOLTA[rec]}.` });
        else if (wd === 0 && !aviso) daFrase.push({ tipo: 'domingo', frase: fr.trim(), data: d.data, detalhe: `${br(d.data)} é domingo. Não prometemos entrega em domingo.` });
      }
      if (PECA.test(n) && !CALL.test(n)) {
        const ult = datas.map(d => d.data).sort().pop();
        const tf = tokens(fr, tirar);
        let melhor = 0; const casados = [];
        for (const c of lista) {
          const tc = tokens(String(c.t).replace(/falta\s+material\s*:?/i, ''), tirar);
          let k = 0; tf.forEach(w => { if (tc.has(w)) k++; });
          if (!k) continue;
          if (k > melhor) { melhor = k; casados.length = 0; }
          if (k === melhor) casados.push(c);
        }
        const falta = casados.filter(c => ehFalta(c.t) && !['Feito', 'Postado', 'Cancelado'].includes(c.s));
        const garante = casados.filter(c => !ehFalta(c.t) && (PRONTO.includes(c.s) || (ANDANDO.includes(c.s) && c.p && c.p >= hojeIso && c.p <= ult)));
        if (falta.length) daFrase.push({ tipo: 'material', frase: fr.trim(), data: ult, detalhe: `Card aberto de falta de material: "${falta[0].t}". Sem o material não dá para garantir a data.` });
        else if (!garante.length) {
          const visto = casados.find(c => !ehFalta(c.t));
          daFrase.push({ tipo: 'sem_garantia', frase: fr.trim(), data: ult, detalhe: visto
            ? `O card "${visto.t}" está em ${visto.s || 'sem status'}${visto.p ? ', prazo ' + br(visto.p) : ''}. Nada mostra que fica pronto até ${br(ult)}.`
            : `Não há card desta peça pronto, em revisão ou com prazo até ${br(ult)}. Crie o pedido antes de prometer data.` });
        }
      }
      if (daFrase.length) { razoes.push(...daFrase); mexeu = true; const s = semData(fr); if (s) saida.push(s + (/\n$/.test(fr) ? '\n' : ' ')); }
      else saida.push(fr);
    }
    novas.push(saida.join('').trim());
  }
  let sugestao = '';
  if (mexeu) {
    sugestao = novas.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const fecho = 'Assim que concluirmos, enviamos aqui no grupo.';
    if (!semAcento(sugestao).includes(semAcento(fecho))) sugestao = (sugestao ? sugestao + '\n\n' : '') + fecho;
  }
  return { ok: !razoes.length, razoes, sugestao };
}

if (typeof module !== 'undefined') module.exports = { conferir, datasDaFrase, semData, tokens };
