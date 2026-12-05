// Fábrica | Estado ao vivo (V1) · nó "Montar estado"
// Transforma o que já existe no banco em eventos e retrato da fábrica. Só leitura.
const r = $input.first().json.r || {};
const AGORA = new Date(r.agora || Date.now()).getTime();
const H26 = AGORA - 26 * 3600e3;
const PROIBIDO = /parcel|contrat|pagament|r\$|valor|jur[ií]dic|advogad|rescis|renova|financ|boleto|\bpix\b|cobran[cç]a d|d[ií]vida|procon|processo|reclame aqui|saldo|fatura/i;
const NOMES = { '3ea98c0cdde081299709cf901fac7275': 'Rômulo', '3ea98c0cdde0812d9cb4c41ce70df4ae': 'Ismael', '3ea98c0cdde08163bd16f0213b098cb5': 'Lorena',
  '3ea98c0cdde0817e87aee637a96d4fd1': 'Daniel', '3ea98c0cdde0812bba06cba7e4261426': 'Escritório' };
const ev = [];
const cap = s => String(s || '').toLowerCase().replace(/(^|[\s(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\b(Da|De|Do|Das|Dos|E)\b/g, w => w.toLowerCase());
const cliDe = t => cap(String(t || '').split('|')[0].trim().replace(/^ISA · /i, ''));
const limpo = s => !PROIBIDO.test(String(s || ''));
const push = (ts, st, c, t, extra) => { const n = typeof ts === 'number' ? ts : new Date(ts).getTime(); if (!n || n < H26 || n > AGORA + 60e3) return; if (!limpo(c) || !limpo(t)) return; ev.push(Object.assign({ ts: n, st, c: c || '', t }, extra || {})); };

// qual máquina, pelo título do card
function maquina(t, resp) {
  const u = String(t || '').toUpperCase();
  if (u.includes('RESPONDER GRUPO')) return 'gerente';
  if (u.startsWith('ISA · PEDIDO')) return 'escritorio';
  if (u.includes('EDITÁVEIS NO CANVA') || u.includes('THUMB AUTOM') || u.includes('CAPAS AUTOM')) return 'canva';
  if (u.includes('APRESENTAÇÃO DE CALL')) return resp === 'Escritório' ? 'escritorio' : 'agenda';
  if (resp === 'Escritório') {
    if (u.includes('SHORTS (PAINEL)') || u.includes('AJUSTE EM VÍDEO (SHORTS)')) return 'shorts';
    if (u.includes('CARROSSEL (PAINEL)')) return 'carrosseis';
    if (u.includes('(PAINEL)') && (u.includes('VÍDEO') || u.includes('LONGO'))) return 'longos';
    return 'escritorio';
  }
  return 'edicao';
}
const tipoCurto = (tipo, t) => { const u = String(t || '').toUpperCase(); if (/short/i.test(tipo || '') || u.includes('SHORT')) return 'Shorts'; if (/carross/i.test(tipo || '') || u.includes('CARROSSEL')) return 'Carrossel'; if (/longo/i.test(tipo || '') || u.includes('VÍDEO')) return 'Vídeo'; if (/apresenta/i.test(tipo || '')) return 'Apresentação'; if (u.includes('CANVA')) return 'Thumb/capas'; return tipo || 'Peça'; };

// 1) mudanças de status dos cards
const grade = {};
for (const x of (r.ev || [])) {
  const t = x.titulo || '', c = cliDe(t), st0 = maquina(t, x.responsavel), tp = tipoCurto(x.tipo, t), ts = new Date(x.quando).getTime();
  if (st0 === 'gerente') {
    if (!x.de) push(ts, 'gerente', c, 'Cliente esperando resposta no grupo. Card criado para a equipe');
    else if (x.para === 'Feito') push(ts, 'equipe', c, 'Respondido pelo painel. Card fechado');
    continue;
  }
  if (!x.de && x.para === 'A fazer') {
    if (st0 === 'edicao') { const k = Math.floor(ts / 120e3); (grade[k] = grade[k] || { ts, n: 0, cli: new Set() }).n++; grade[k].cli.add(c); continue; }
    push(ts, 'painel', c, 'Pedido de ' + tp.toLowerCase() + ' entrou na fila' + (st0 === 'escritorio' ? ' do Escritório' : st0 === 'canva' ? ' do Canva' : st0 === 'shorts' ? ' da Máquina de Shorts' : st0 === 'carrosseis' ? ' da Máquina de Carrosséis' : ''), { pc: [[t, c + ' · ' + tp, 'fila']] });
    continue;
  }
  if (x.para === 'Fazendo') { push(ts, st0, c, 'Começou: ' + tp.toLowerCase(), { pc: [[t, c + ' · ' + tp, 'prod']], d: 30 }); continue; }
  if (x.para === 'Em revisão') { push(ts, st0, c, (x.de === 'Aguardando cliente' ? 'Voltou do cliente para revisão: ' : 'Pronto para a revisão da Lorena: ') + tp.toLowerCase(), { pc: [[t, c + ' · ' + tp, 'rev']] }); continue; }
  if (x.para === 'Aguardando cliente') { push(ts, 'lorena', c, 'Revisado e liberado para o cliente aprovar: ' + tp.toLowerCase(), { pc: [[t, c + ' · ' + tp, 'cli']] }); continue; }
  if (x.para === 'Ajustes' || (x.de === 'Em revisão' && x.para === 'A fazer')) { push(ts, 'lorena', c, 'Pediu ajuste: ' + tp.toLowerCase(), { pc: [[t, c + ' · ' + tp, 'prod']] }); continue; }
  if (x.para === 'Aprovado' && x.de === 'Aguardando cliente') { push(ts, 'cliente', c, 'Cliente aprovou: ' + tp.toLowerCase(), { pc: [[t, c + ' · ' + tp, 'post']] }); continue; }
  if (x.para === 'Aprovado' && (x.de === 'Feito' || x.de === 'Postado')) { push(ts, 'trava', c, 'Card Feito sem prova voltou para Aprovado', { tipo: 'trava' }); continue; }
  if (x.para === 'Agendado') { push(ts, 'postagem', c, 'Agendado no canal: ' + tp.toLowerCase(), { pc: [[t, c + ' · ' + tp, 'post']] }); continue; }
  if (x.para === 'Postado') { push(ts, 'postagem', c, 'Postado: ' + tp.toLowerCase(), { pc: [[t, '', 'fim']] }); continue; }
  if (x.para === 'Feito') { push(ts, st0 === 'edicao' ? 'postagem' : st0, c, 'Entregue: ' + tp.toLowerCase(), { pc: [[t, '', 'fim']] }); continue; }
}
for (const k in grade) { const g = grade[k]; push(g.ts, g.n > 2 ? 'grade' : 'painel', g.cli.size + (g.cli.size > 1 ? ' clientes' : ' cliente'), g.n > 2 ? g.n + ' cards da semana criados' : 'Card novo para a equipe: ' + [...g.cli].join(', ')); }

// 2) Gerente lendo os grupos
const CLASSE = { status: 'cliente perguntou como está', ajuste: 'cliente pediu ajuste', pedido: 'pedido novo do cliente', material: 'cliente mandou material', equipe_aprovar: 'resposta para a equipe aprovar', elogio: 'elogio do cliente', call: 'cliente falou de call' };
for (const x of (r.rasc || [])) push(x.criado_em, 'gerente', cap(String(x.cliente || '').replace(/^EUFORIA \| /i, '').replace(/[^\p{L}\p{N}\s().&-]/gu, '').trim()), 'Leu o grupo: ' + (CLASSE[x.classe] || 'mensagem nova'), { d: 1 });

// 3) cliente esperando x respondido
const esperando = [];
for (const x of (r.cob || [])) {
  const g = cap(String(x.grupo || '').replace(/^(GRUPO )?EUFORIA\s*(\||&|<>)\s*/i, '').replace(/\|.*$/, '').trim()).slice(0, 28);
  if (x.respondido_em) { const min = Math.max(1, Math.round((new Date(x.respondido_em) - new Date(x.desde)) / 60e3)); push(x.respondido_em, 'equipe', g, 'Cliente respondido em ' + (min >= 60 ? Math.floor(min / 60) + 'h' + String(min % 60).padStart(2, '0') : min + ' min')); }
  else if (!x.card_fechado) esperando.push({ nome: g, desde: new Date(x.desde).getTime() });
}

// 4) Isa e Flau IA (sem conteúdo das conversas nem dos pedidos)
for (const x of (r.isa || [])) push(x.recebido_em, 'isa', '', x.modo === 'audio' ? 'Respondeu o Henrique em áudio' : 'Respondeu o Henrique', { d: 2 });
for (const x of (r.ped || [])) {
  if (x.tipo === 'producao_auto') push(x.criado_em, 'flau', 'Cliente 🔴', 'Mandou produzir direto (pedido ' + x.id + ')', { d: 2 });
  else push(x.criado_em, 'flau', '', 'Propôs uma ação para a diretoria (pedido ' + x.id + ', aguardando o "faz")', { d: 2 });
  if (x.aprovado_em && x.tipo !== 'producao_auto') push(x.aprovado_em, 'isa', '', 'Henrique aprovou o pedido ' + x.id + '. Mandou para o Escritório', { d: 2 });
  if (x.aprovado_em) push(new Date(x.aprovado_em).getTime() + 60e3, 'escritorio', 'Pedido ' + x.id, 'Trabalhando no pedido ' + x.id, { d: Math.max(3, x.terminado_em ? Math.round((new Date(x.terminado_em) - new Date(x.aprovado_em)) / 60e3) : 20) });
  if (x.terminado_em) push(x.terminado_em, 'escritorio', 'Pedido ' + x.id, 'Terminou o pedido ' + x.id + (x.status === 'feito' ? '' : ' (' + x.status + ')'));
}

// 5) Ouvido: áudios transcritos, juntados de 10 em 10 min
const ouv = {};
for (const x of (r.tr || [])) { const k = Math.floor(new Date(x.atualizado).getTime() / 600e3); ouv[k] = (ouv[k] || 0) + 1; }
for (const k in ouv) push(+k * 600e3 + 599e3, 'ouvido', '', ouv[k] > 1 ? 'Transcreveu ' + ouv[k] + ' áudios do WhatsApp' : 'Transcreveu um áudio do WhatsApp', { d: 1 });

// 6) Obs dos cards: o que cada máquina escreveu
const txt = a => Array.isArray(a) ? a.map(p => p.plain_text || '').join('') : '';
const MAQ = { 'Escritório': 'escritorio', 'Máquina': null, 'Agenda': 'agenda', 'Trava': 'trava', 'Promessas': 'promessas' };
const recifeOff = 3 * 3600e3;
const ano = new Date(AGORA).getUTCFullYear();
const cards = r.cards || [];
for (const k of cards) {
  if (!k.obs) continue;
  const t = txt(k.t), c = cliDe(t), o = txt(k.obs);
  const re = /\[([^\]\d]+?) (\d\d)\/(\d\d) (\d\d):(\d\d)\] ([^\n]+)/g; let m;
  while ((m = re.exec(o))) {
    const tag = m[1].trim(); if (!(tag in MAQ)) continue;
    let ts = Date.UTC(ano, +m[3] - 1, +m[2], +m[4], +m[5]) + recifeOff;
    if (ts > AGORA + 120e3) ts -= recifeOff; // algumas linhas do Escritório vêm em UTC
    const st = MAQ[tag] || maquina(t, 'Escritório');
    let frase = m[6].replace(/https?:\/\/\S+/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    frase = frase.split(/(?<=[.:;])\s/)[0].slice(0, 150);
    push(ts, st, c, frase, { d: st === 'escritorio' ? 4 : 2, tipo: /falta|parad|sem bruto|não há/i.test(frase) ? 'trava' : undefined });
  }
}

// 7) Retrato da esteira e quem está fazendo agora
const hoje = new Date(AGORA - recifeOff).toISOString().slice(0, 10);
const ate = new Date(AGORA - recifeOff + 3 * 86400e3).toISOString().slice(0, 10);
const esteira = { fila: [], prod: [], rev: [], cli: [], post: [] };
const agoraFaz = {};
for (const k of cards) {
  const t = txt(k.t); if (!t || /RESPONDER GRUPO|^TESTE/i.test(t) || /^ISA · PEDIDO/i.test(t)) continue;
  const c = cliDe(t), tp = tipoCurto(k.tipo, t); if (!limpo(t)) continue;
  const resp = (k.resp || []).map(x => NOMES[String(x.id || '').replace(/-/g, '')] || '').filter(Boolean);
  const rot = c + ' · ' + tp, item = { id: k.id, rot, resp: resp.join(' + '), prazo: k.prazo ? k.prazo.slice(0, 10) : '' };
  if (k.ia === 'Fazendo (IA)') agoraFaz[maquina(t, 'Escritório')] = { c, t: 'Fazendo agora: ' + tp.toLowerCase() };
  if (k.s === 'A fazer' && k.prazo && k.prazo.slice(0, 10) <= ate) esteira.fila.push(item);
  else if (k.s === 'Fazendo' || k.s === 'Ajustes') esteira.prod.push(item);
  else if (k.s === 'Em revisão') esteira.rev.push(item);
  else if (k.s === 'Aguardando cliente' && new Date(k.editado).getTime() > AGORA - 14 * 86400e3) esteira.cli.push(item);
  else if ((k.s === 'Aprovado' || k.s === 'Agendado') && (!k.prazo || k.prazo.slice(0, 10) >= hoje)) esteira.post.push(item);
}
for (const k in esteira) esteira[k].sort((a, b) => (a.prazo || '9').localeCompare(b.prazo || '9'));

ev.sort((a, b) => a.ts - b.ts);
return [{ json: {
  agora: AGORA, copia_ha_seg: r.sync ? Math.round((AGORA - new Date(r.sync).getTime()) / 1000) : null,
  eventos: ev.slice(-400), esteira, esperando, agoraFaz,
  auditor: r.aud || { n: 0, atencao: 0 }, msgs_hora: r.msg_h || 0
} }];
