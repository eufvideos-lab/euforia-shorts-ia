// Fábrica | Estado ao vivo (V1) · nó "Montar estado"
// Transforma o que já existe no banco em eventos e retrato da fábrica. Só leitura.
const r = $('Ler o banco').first().json.r || {};
const AGORA = new Date(r.agora || Date.now()).getTime();
const H26 = AGORA - 26 * 3600e3;
const PROIBIDO = /parcel|contrat|pagament|r\$|valor|jur[ií]dic|advogad|rescis|renova|financ|boleto|\bpix\b|cobran[cç]a d|d[ií]vida|procon|processo|reclame aqui|saldo|fatura/i;
const NOMES = { '3ea98c0cdde081299709cf901fac7275': 'Rômulo', '3ea98c0cdde0812d9cb4c41ce70df4ae': 'Ismael', '3ea98c0cdde0817e87aee637a96d4fd1': 'Daniel', '3ea98c0cdde0812bba06cba7e4261426': 'Escritório' };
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
  if (x.para === 'Em revisão') { push(ts, st0, c, (x.de === 'Aguardando cliente' ? 'Voltou do cliente para revisão: ' : 'Pronto para revisão: ') + tp.toLowerCase(), { pc: [[t, c + ' · ' + tp, 'rev']] }); continue; }
  if (x.para === 'Aguardando cliente') { push(ts, 'equipe', c, 'Revisado e liberado para o cliente aprovar: ' + tp.toLowerCase(), { pc: [[t, c + ' · ' + tp, 'cli']] }); continue; }
  if (x.para === 'Ajustes' || (x.de === 'Em revisão' && x.para === 'A fazer')) { push(ts, 'equipe', c, 'Pediu ajuste: ' + tp.toLowerCase(), { pc: [[t, c + ' · ' + tp, 'prod']] }); continue; }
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

// 8) Capacidade de cada máquina (09/12, pedido do Henrique): o que está sendo produzido agora, fila e quanto cabe hoje.
// Rodadas iguais às da Central de Demandas (seg a sex; cada rodada pega porRodada pedidos e leva ~1 h).
const ROD = { longos: { porRodada: 1, horas: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17] }, shorts: { porRodada: 3, horas: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17] },
  carrosseis: { porRodada: 2, horas: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17] }, escritorio: { porRodada: 3, horas: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18] } };
const rec = new Date(AGORA - recifeOff), hRec = rec.getUTCHours(), dSem = rec.getUTCDay();
const rodadasHoje = k => (dSem === 0 || dSem === 6) ? 0 : ROD[k].horas.filter(h => h >= hRec).length;
const pt = v => { if (!v) return ''; if (v.title) return v.title.map(x => x.plain_text).join(''); if (v.rich_text) return v.rich_text.map(x => x.plain_text).join(''); if (v.select) return v.select.name || ''; if (v.status) return v.status.name || ''; if (v.date) return v.date.start || ''; return ''; };
const quadro = nome => { const o = { fila: 0, fazendo: 0, erro: 0, feitos7: 0, ok: true, agora: [], proximos: [], run: [], prox: [], errs: [] };
  let pages = []; try { for (const it of $(nome).all()) { if (it.json.error || it.json.object === 'error') o.ok = false; pages = pages.concat(it.json.results || []); } } catch (e) { o.ok = false; }
  for (const pg of pages) { const pr = pg.properties || {}, s = pt(pr['Status']); const cli = cap(pt(pr['Pedido']).split('|')[0].trim()) || 'Cliente';
    if (['Editar', 'Criar', 'Ajustar'].includes(s)) { o.fila++; if (o.proximos.length < 6) o.proximos.push(cli + (s === 'Ajustar' ? ' (ajuste)' : '')); o.prox.push({ item: cli + (s === 'Ajustar' ? ' · ajuste' : ''), criado: pg.created_time || '' }); }
    else if (['Em edição', 'Em produção'].includes(s)) { o.fazendo++; o.agora.push(cli); const lg = pt(pr['Log da máquina']).trim().split('\n').filter(Boolean).pop() || ''; o.run.push({ item: cli, inicio: pg.last_edited_time || '', etapa: lg.replace(/https?:\/\/\S+/g, '').replace(/^\[[^\]]*\]\s*/, '').slice(0, 70) }); }
    else if (s === 'Erro') { o.erro++; o.errs.push({ item: cli, desde: pg.last_edited_time || '', log: pt(pr['Log da máquina']).trim().split('\n').filter(Boolean).slice(-3).join(' ') }); }
    if (pt(pr['Entregue em'])) o.feitos7++; }
  o.prox.sort((a, b) => String(a.criado).localeCompare(String(b.criado)));
  return o; };
const estadoCap = (fila, cabe, rodadas) => rodadas === 0 ? 'parada' : fila > cabe ? 'cheia' : fila > cabe / 2 ? 'apertada' : 'livre';
const capacidade = [];
const RUN = {};
for (const [k, nome, faz, q] of [['longos', 'Máquina de Longos', 'vídeo longo', 'Quadro de Longos'], ['shorts', 'Máquina de Shorts', 'pedido de shorts', 'Quadro de Shorts'], ['carrosseis', 'Máquina de Carrosséis', 'carrossel', 'Quadro de Carrosséis']]) {
  const o = quadro(q), rods = rodadasHoje(k), cabe = rods * ROD[k].porRodada; RUN[k] = o;
  capacidade.push({ id: k, nome, faz, agora: o.agora.slice(0, 6), fila: o.fila, proximos: o.proximos, erro: o.erro, cabe_hoje: cabe, feitos7: o.feitos7, ritmo: ROD[k].porRodada + ' por rodada, de hora em hora', estado: o.ok ? estadoCap(o.fila, cabe, rods) : 'sem-leitura' });
}
// Escritório e pacote semanal: pelos cards do Entregas
const ESC = '3ea98c0cdde0812bba06cba7e4261426', ABERTO = ['A fazer', 'Fazendo', 'Ajustes'];
const esc = { fila: 0, agora: [], proximos: [], run: [], prox: [] }, pac = { produzindo: [], prontos: 0, enviados: 0, proximos: [], run: [] };
for (const k of cards) {
  const t = txt(k.t); if (!t || /^TESTE/i.test(t) || !limpo(t)) continue;
  const c = cliDe(t), u = t.toUpperCase();
  const tit = (() => { const r = t.replace(/^ISA · /i, '').split('|').slice(1).join('|').trim() || t; return limpo(r) ? r.slice(0, 80) : ''; })(), cid = String(k.id || '').replace(/-/g, '');
  const ehEsc = (k.resp || []).some(x => String(x.id || '').replace(/-/g, '') === ESC);
  if (ehEsc && ABERTO.includes(k.s) && !/RESPONDER GRUPO|^ISA · PEDIDO/i.test(t)) {
    if (k.ia === 'Fazendo (IA)') { esc.agora.push(c + ' · ' + tipoCurto(k.tipo, t).toLowerCase()); if (!u.includes('PACOTE SEMANAL')) esc.run.push({ item: c + ' · ' + tipoCurto(k.tipo, t).toLowerCase(), inicio: k.editado, etapa: tit, card: cid }); }
    else if (!k.ia || k.ia === 'Na fila') { esc.fila++; if (esc.proximos.length < 6) esc.proximos.push(c); esc.prox.push({ item: c + ' · ' + tipoCurto(k.tipo, t).toLowerCase(), prazo: k.prazo || '9', titulo: tit, card: cid }); }
  }
  if (u.includes('PACOTE SEMANAL') && !u.includes('ENVIAR') && !/^ISA · PEDIDO/i.test(t)) {
    if (ABERTO.includes(k.s) && (k.s === 'Fazendo' || k.ia === 'Fazendo (IA)')) pac.run.push({ item: c + ' · pacote semanal', inicio: k.editado, etapa: tit, card: cid });
    if (ABERTO.includes(k.s)) { (k.s === 'Fazendo' || k.ia === 'Fazendo (IA)' ? pac.produzindo : pac.proximos).push(c + (k.prazo ? ' · ' + k.prazo.slice(8, 10) + '/' + k.prazo.slice(5, 7) : '')); }
    else if (['Em revisão', 'Aguardando cliente', 'Aprovado'].includes(k.s)) pac.prontos++;
  }
  if (u.includes('ENVIAR PACOTE') && ['Feito', 'Postado'].includes(k.s) && new Date(k.editado).getTime() > AGORA - 7 * 86400e3) pac.enviados++;
}
{ const rods = rodadasHoje('escritorio'), cabe = rods * ROD.escritorio.porRodada;
  capacidade.push({ id: 'escritorio', nome: 'Máquina do Escritório', faz: 'thumb, arte, página, roteiro, apresentação', agora: esc.agora.slice(0, 6), fila: esc.fila, proximos: esc.proximos, cabe_hoje: cabe, ritmo: '3 por rodada, de hora em hora', estado: estadoCap(esc.fila, cabe, rods) }); }
capacidade.push({ id: 'pacote', nome: 'Pacote semanal', faz: 'pacote completo da semana (longo, shorts, carrossel, thumbs)', agora: pac.produzindo.slice(0, 6), fila: pac.proximos.length, proximos: pac.proximos.slice(0, 6), prontos: pac.prontos, enviados7: pac.enviados, ritmo: 'até 3 h por pacote', estado: pac.proximos.length > 6 ? 'apertada' : 'livre' });

// Robô do YouTube (pedidos do painel; resultado lido pelo "Robô | Ler resultados")
const hojeRec = rec.toISOString().slice(0, 10);
const rob = { fila: 0, agora: [], ok: 0, erro: 0, proximos: [], run: [], prox: [] };
for (const it of $('Robô · pedidos').all()) { const x = it.json || {}; if (!x.pedido_id) continue;
  const c = cap(x.cliente || ''), quando = new Date(x.atualizado || x.criado || 0).getTime();
  if (x.status === 'fila') { rob.fila++; if (rob.proximos.length < 6) rob.proximos.push(c + ' · ' + (x.tipo || 'vídeo')); rob.prox.push({ item: c + ' · ' + (x.tipo || 'vídeo'), criado: x.criado || '' }); }
  else if (x.status === 'fazendo') { rob.agora.push(c + ' · ' + (x.tipo || 'vídeo')); rob.run.push({ item: c + ' · ' + (x.tipo || 'vídeo'), inicio: x.atualizado || x.criado || '' }); }
  if (String(x.atualizado || '').slice(0, 10) === hojeRec || String(x.dia || '') === hojeRec) { if (x.status === 'agendado') rob.ok++; if (x.status === 'erro') rob.erro++; }
  if (x.status === 'agendado') push(quando, 'robo', c, (x.quando ? 'Agendou no YouTube: ' : 'Postou no YouTube: ') + (x.tipo || 'vídeo'));
  else if (x.status === 'erro') push(quando, 'robo', c, 'Não conseguiu postar e avisou a diretoria', { tipo: 'trava' });
  else if (x.status === 'fila') push(new Date(x.criado || 0).getTime(), 'painel', c, 'Ismael mandou ' + (x.tipo || 'vídeo') + ' para o robô postar');
}
capacidade.push({ id: 'robo', nome: 'Robô do YouTube', faz: 'posta, agenda e faz a limpeza do canal', agora: rob.agora, fila: rob.fila, proximos: rob.proximos, feitos_hoje: rob.ok, erro: rob.erro, ritmo: '1 por vez, ~2 min cada (mais o upload)', estado: rob.fila > 20 ? 'apertada' : 'livre' });

// Juiz da edição (placar): vereditos de hoje
const jz = { aprovados: 0, reprovados: 0 };
for (const it of $('Placar do Juiz').all()) { const x = it.json || {}; if (!x.pedido) continue;
  const quando = new Date(x.updatedAt || x.createdAt || (x.dia ? x.dia + 'T12:00:00-03:00' : 0)).getTime();
  if (String(x.dia || '').slice(0, 10) === hojeRec) x.aprovado ? jz.aprovados++ : jz.reprovados++;
  push(quando, 'juiz', cap(x.cliente || ''), x.aprovado ? 'Assistiu o longo e aprovou' + (x.volta > 1 ? ' na ' + x.volta + 'ª volta' : '') : 'Reprovou o longo e mandou de volta (volta ' + (x.volta || 1) + ')', x.aprovado ? undefined : { tipo: 'trava' });
}
capacidade.push({ id: 'juiz', nome: 'Juiz da edição', faz: 'assiste o longo pronto antes da revisão', agora: [], fila: 0, proximos: [], aprovados_hoje: jz.aprovados, reprovados_hoje: jz.reprovados, ritmo: 'roda junto com a Máquina de Longos', estado: 'livre' });

// CS da Érica: toques de hoje
const cs = { enviado: 0, rascunho: 0, pulado: 0 };
for (const it of $('CS · mensagens').all()) { const x = it.json || {}; if (!x.cliente || String(x.dia || '').slice(0, 10) !== hojeRec) continue;
  if (cs[x.status] != null) cs[x.status]++;
  if (x.status === 'enviado') push(new Date(x.quando || x.updatedAt || 0).getTime(), 'cs', cap(x.cliente), x.tipo === 'dica' ? 'Mandou a dica da semana no grupo' : 'Mandou o resumo da semana no grupo');
  else if (x.status === 'rascunho') push(new Date(x.updatedAt || x.createdAt || 0).getTime(), 'cs', cap(x.cliente), 'Escreveu o ' + (x.tipo === 'dica' ? 'toque de dica' : 'toque da semana') + ' (ensaio, não enviado)');
}
capacidade.push({ id: 'cs', nome: 'CS da Érica', faz: 'toque semanal e dica nos grupos', agora: [], fila: 0, proximos: [], enviados_hoje: cs.enviado, rascunhos_hoje: cs.rascunho, ritmo: 'seg/ter 9h30 semana · qui/sex dica', estado: 'livre' });

// 9) Projetor (09/12, pedido do Henrique): agora por tipo, avisos e ordens do Luiz para cada pessoa.
const amanha = new Date(AGORA - recifeOff + 86400e3).toISOString().slice(0, 10);
const ontemD = new Date(AGORA - recifeOff - 86400e3).toISOString().slice(0, 10);
const dm = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '';
const capDe = id => capacidade.find(x => x.id === id) || { agora: [], proximos: [] };
const tipos = { edicao: { tipo: 'Edição', agora: [], proximos: [] }, pacote: { tipo: 'Pacote semanal', agora: [], proximos: [] }, apresentacao: { tipo: 'Apresentações', agora: [], proximos: [] },
  postagem: { tipo: 'Postagens', agora: [], proximos: [] }, limpeza: { tipo: 'Limpeza de canal', agora: [], proximos: [] }, correcao: { tipo: 'Correções pedidas pelo cliente', agora: [], proximos: [] } };
for (const x of capDe('longos').agora) tipos.edicao.agora.push(x + ' · longo (máquina)');
for (const x of capDe('shorts').agora) tipos.edicao.agora.push(x + ' · shorts (máquina)');
for (const x of capDe('longos').proximos) tipos.edicao.proximos.push(x + ' · longo');
for (const x of capDe('shorts').proximos) tipos.edicao.proximos.push(x + ' · shorts');
tipos.pacote.agora = capDe('pacote').agora.slice(); tipos.pacote.proximos = capDe('pacote').proximos.slice();
for (const x of capDe('robo').agora) tipos.postagem.agora.push(x + ' (robô)');
for (const x of capDe('robo').proximos) tipos.postagem.proximos.push(x + ' (robô)');
const ordens = { 'Rômulo': [], 'Ismael': [], 'Daniel': [] };
const ordem = (quem, txt, urg) => { if (ordens[quem] && ordens[quem].length < 12 && limpo(txt)) ordens[quem].push({ t: txt, urg: !!urg }); };
const avisos = [];
for (const k of cards) {
  const t = txt(k.t); if (!t || /^TESTE/i.test(t) || !limpo(t)) continue;
  const c = cliDe(t), u = t.toUpperCase(), tp = tipoCurto(k.tipo, t), pz = k.prazo ? k.prazo.slice(0, 10) : '';
  const resp = (k.resp || []).map(x => NOMES[String(x.id || '').replace(/-/g, '')] || '').filter(Boolean);
  const aberto = ABERTO.includes(k.s);
  if (u.includes('APRESENTAÇÃO') || u.includes('APRESENTACAO')) {
    if (aberto) (k.s === 'Fazendo' || k.ia === 'Fazendo (IA)' ? tipos.apresentacao.agora : tipos.apresentacao.proximos).push(c + (pz ? ' · ' + dm(pz) : ''));
    if (pz === hoje || pz === amanha) ordem('Rômulo', 'Confira a apresentação e a call de ' + (pz === hoje ? 'hoje' : 'amanhã') + ' de ' + c, pz === hoje);
  }
  if (u.includes('LIMPEZA') && aberto) (k.s === 'Fazendo' ? tipos.limpeza.agora : tipos.limpeza.proximos).push(c + (pz ? ' · ' + dm(pz) : ''));
  if (!/PACOTE SEMANAL|APRESENTA|RESPONDER GRUPO|^ISA · PEDIDO/i.test(t) && (tp === 'Vídeo' || tp === 'Shorts') && aberto && !resp.includes('Escritório') && k.s !== 'A fazer') tipos.edicao.agora.push(c + ' · ' + tp.toLowerCase() + (resp.length ? ' (' + resp.join(' + ') + ')' : ''));
  if ((k.s === 'Aprovado' || k.s === 'Agendado') && pz && pz <= amanha) {
    (k.s === 'Agendado' ? tipos.postagem.agora : tipos.postagem.proximos).push(c + ' · ' + tp.toLowerCase() + ' · ' + dm(pz));
    if (k.s === 'Aprovado' && pz <= hoje) ordem('Ismael', 'Programe ' + tp.toLowerCase() + ' de ' + c + ' (era para ' + dm(pz) + ')', true);
    else if (k.s === 'Aprovado') ordem('Ismael', 'Programe para amanhã: ' + tp.toLowerCase() + ' de ' + c);
  }
  if (k.s === 'Em revisão') { const quem = /PACOTE|PÁGINA|PAGINA/.test(u) ? 'Ismael' : 'Daniel'; ordem(quem, 'Revise ' + tp.toLowerCase() + ' de ' + c + (pz ? ' (prazo ' + dm(pz) + ')' : ''), pz && pz <= hoje); }
  if (k.s === 'Ajustes' && resp.includes('Daniel')) ordem('Daniel', 'Faça o ajuste: ' + tp.toLowerCase() + ' de ' + c, pz && pz <= hoje);
  if (k.s === 'A fazer' && resp.includes('Daniel') && pz && pz <= amanha) ordem('Daniel', 'Edite ' + tp.toLowerCase() + ' de ' + c + ' (prazo ' + dm(pz) + ')', pz <= hoje);
}
// robô: conferir no canal o que ele programou hoje e ontem
const robConf = [];
for (const it of $('Robô · pedidos').all()) { const x = it.json || {}; if (x.status === 'agendado' && [hoje, ontemD].includes(String(x.atualizado || '').slice(0, 10))) robConf.push(cap(x.cliente || '')); }
if (robConf.length) ordem('Ismael', 'Confira no canal se o robô programou: ' + [...new Set(robConf)].join(', '));
// avisos: cliente aguardando resposta e promessa vencendo
for (const e of esperando.filter(x => !/^avisos/i.test(x.nome)).sort((a, b) => a.desde - b.desde)) {
  const min = Math.round((AGORA - e.desde) / 60e3), h = min >= 60 ? Math.floor(min / 60) + 'h' + String(min % 60).padStart(2, '0') : min + ' min';
  avisos.push({ tipo: 'resposta', urg: min >= 120, t: e.nome + ' aguardando resposta há ' + h });
  ordem('Rômulo', 'Responda ' + e.nome + ' pelo painel (esperando há ' + h + ')', min >= 60);
}
const FECHADA = /cumpr|cancel|feit|resolv|entreg|conclu/i;
for (const x of (r.prom || [])) {
  if (!x.quando || FECHADA.test(x.st || '') || !limpo(x.marco) || !limpo(x.cliente)) continue;
  const quem = NOMES[String(x.resp || '').replace(/-/g, '')] || '', cli = cap(x.cliente || '') || 'Cliente';
  const q = x.quando.slice(0, 10), quando = q < hoje ? 'venceu ' + dm(q) : q === hoje ? 'vence hoje' : 'vence amanhã';
  const marco = String(x.marco || '').slice(0, 90);
  avisos.push({ tipo: 'promessa', urg: q <= hoje, t: 'Promessa de ' + cli + ' ' + quando + ': ' + marco + (x.dep === 'true' ? ' (depende do cliente)' : '') + (quem ? ' · ' + quem : '') });
  if (ordens[quem]) ordem(quem, 'Cumpra a promessa de ' + cli + ' (' + quando + '): ' + marco, q <= hoje);
}
// correções pedidas pelo link de ajustes (tabela ajustes_pedido): aberta enquanto o card está em A fazer, Fazendo ou Ajustes
for (const a of (r.aj || [])) {
  if (!['A fazer', 'Fazendo', 'Ajustes'].includes(a.st) || !limpo(a.cliente) || !limpo(a.peca)) continue;
  const cli = cap(a.cliente || ''), pv = a.previsao ? String(a.previsao).slice(0, 10) : '';
  (a.st === 'Fazendo' ? tipos.correcao.agora : tipos.correcao.proximos).push(cli + ' · ' + String(a.peca || 'peça').slice(0, 40) + (pv ? ' · prev. ' + dm(pv) : ''));
  if (pv && pv <= hoje) avisos.push({ tipo: 'correcao', urg: true, t: 'Correção de ' + cli + (pv < hoje ? ' passou da previsão (' + dm(pv) + ')' : ' tem previsão para hoje') + ': ' + String(a.peca || '').slice(0, 60) });
}
avisos.sort((a, b) => (b.urg ? 1 : 0) - (a.urg ? 1 : 0));
for (const q in ordens) ordens[q].sort((a, b) => (b.urg ? 1 : 0) - (a.urg ? 1 : 0));
for (const k in tipos) { tipos[k].agora = [...new Set(tipos[k].agora)].slice(0, 8); tipos[k].proximos = [...new Set(tipos[k].proximos)].slice(0, 6); }
// andamento (barra de progresso) e fila com previsão de começo (09/12, pedido do Henrique para o telão da equipe).
// Duração estimada por trabalho (min): rodadas da Central levam ~1 h; pacote até 3 h; robô ~3 min + upload. Estimativa, não promessa.
const DUR = { longos: 60, shorts: 45, carrosseis: 30, escritorio: 20, pacote: 180, robo: 5 };
const iso = n => new Date(n).toISOString();
const andamento = [];
const RUNS = { longos: (RUN.longos || {}).run, shorts: (RUN.shorts || {}).run, carrosseis: (RUN.carrosseis || {}).run, escritorio: esc.run, pacote: pac.run, robo: rob.run };
for (const m in RUNS) for (const x of (RUNS[m] || [])) {
  if (!limpo(x.item)) continue;
  const ini = new Date(x.inicio || 0).getTime(), ok = ini > AGORA - 2 * 86400e3 && ini <= AGORA + 60e3;
  const fim = ok ? ini + DUR[m] * 60e3 : 0;
  andamento.push({ maquina: m, item: x.item, etapa: x.etapa && limpo(x.etapa) ? x.etapa : '', inicio: ok ? iso(ini) : null, fim_previsto: ok ? iso(Math.max(fim, AGORA + 5 * 60e3)) : null,
    ...(x.card ? { card: x.card } : {}), pct: ok ? Math.max(3, Math.min(95, Math.round((AGORA - ini) / (DUR[m] * 60e3) * 100))) : null, atrasado: ok && AGORA > fim });
}
// próxima rodada útil (seg a sex, horas da Central), em Recife
const proxRodada = (m, n) => { // n-ésima rodada a partir de agora (0 = próxima)
  const hs = ROD[m].horas; let d = new Date(AGORA - recifeOff); d.setUTCMinutes(0, 0, 0); let cont = -1;
  for (let i = 0; i < 24 * 14; i++) { d = new Date(d.getTime() + 3600e3); const dw = d.getUTCDay(); if (dw === 0 || dw === 6 || !hs.includes(d.getUTCHours())) continue; if (++cont === n) return iso(d.getTime() + recifeOff); }
  return null; };
const fila_maquinas = [];
for (const m of ['longos', 'shorts', 'carrosseis']) (((RUN[m] || {}).prox) || []).slice(0, 8).forEach((x, i) => { if (limpo(x.item)) fila_maquinas.push({ maquina: m, item: x.item, comeca_previsto: proxRodada(m, Math.floor(i / ROD[m].porRodada)) }); });
esc.prox.sort((a, b) => a.prazo.localeCompare(b.prazo)).slice(0, 8).forEach((x, i) => { if (limpo(x.item)) fila_maquinas.push({ maquina: 'escritorio', item: x.item, titulo: x.titulo, card: x.card, comeca_previsto: proxRodada('escritorio', Math.floor(i / ROD.escritorio.porRodada)) }); });
{ const livre = Math.max(AGORA, ...andamento.filter(a => a.maquina === 'robo' && a.fim_previsto).map(a => new Date(a.fim_previsto).getTime()));
  rob.prox.sort((a, b) => String(a.criado).localeCompare(String(b.criado))).slice(0, 8).forEach((x, i) => fila_maquinas.push({ maquina: 'robo', item: x.item, comeca_previsto: iso(livre + i * DUR.robo * 60e3) })); }
// travas para a faixa piscando do telão (09/12): só o que a EQUIPE resolve (falta de material, postagem que o robô não fez).
// Erro técnico de máquina fica com a diretoria e não vira ordem para a equipe.
const travas = [];
const FALTA = /bruto|material|sem v[ií]deo|link|drive|arquivo|n[ãa]o encontr|sem acesso ao|pasta vazia|falta/i;
const PEC = { longos: 'vídeo longo', shorts: 'shorts', carrosseis: 'carrossel' };
for (const m of ['longos', 'shorts', 'carrosseis']) for (const x of (((RUN[m] || {}).errs) || [])) {
  if (!FALTA.test(x.log) || !limpo(x.item)) continue;
  const d = new Date(x.desde || 0).getTime(); if (!d || d < AGORA - 7 * 86400e3) continue;
  travas.push({ quem: 'Rômulo', ordem: 'consiga o bruto ' + (m === 'carrosseis' ? 'ou o material ' : '') + 'de ' + x.item + ' e ponha no Drive', maquina: m, item: x.item + ' · ' + PEC[m], desde: iso(d), motivo: 'máquina parada por falta de material' });
}
const vistoT = new Set();
for (const e of ev) if (e.tipo === 'trava' && /falta|sem bruto|n[ãa]o h[áa]|material/i.test(e.t) && e.c && !vistoT.has(e.c) && ['escritorio', 'longos', 'shorts', 'carrosseis', 'canva', 'promessas'].includes(e.st)) {
  vistoT.add(e.c); travas.push({ quem: 'Rômulo', ordem: 'peça a ' + e.c + ' o material que falta e ponha no Drive', maquina: e.st, item: e.c, desde: iso(e.ts), motivo: e.t.slice(0, 120) });
}
for (const it of $('Robô · pedidos').all()) { const x = it.json || {}; if (x.status !== 'erro' || String(x.atualizado || '').slice(0, 10) < ontemD) continue;
  const c = cap(x.cliente || ''); if (!c || !limpo(c)) continue;
  travas.push({ quem: 'Ismael', ordem: 'poste à mão ' + (x.tipo || 'o vídeo') + ' de ' + c + ' (o robô não conseguiu)', maquina: 'robo', item: c + ' · ' + (x.tipo || 'vídeo'), desde: x.atualizado || x.criado || iso(AGORA), motivo: 'o robô não conseguiu postar' }); }
travas.sort((a, b) => String(a.desde).localeCompare(String(b.desde)));
const projetor = { tipos: Object.values(tipos), avisos: avisos.slice(0, 14), ordens, andamento, fila_maquinas, travas: travas.slice(0, 10) };

ev.sort((a, b) => a.ts - b.ts);
return [{ json: {
  agora: AGORA, copia_ha_seg: r.sync ? Math.round((AGORA - new Date(r.sync).getTime()) / 1000) : null,
  eventos: ev.slice(-400), esteira, esperando, agoraFaz,
  auditor: r.aud || { n: 0, atencao: 0 }, msgs_hora: r.msg_h || 0, capacidade, projetor
} }];
