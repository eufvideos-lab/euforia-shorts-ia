// Diretoria | Sala ao vivo (V1) · nó "Montar a sala". Só leitura, só diretoria.
// Transforma o retrato bruto (sala.sql) no que a TV, a Mesa e o celular mostram: o que fazer, quem faz, o que está atrasado e o que já foi feito.
const r = $('Ler tudo').first().json.r || {};
const META = { '2026-12': 45000 }; // meta de entradas do mês, dita pelo Henrique em 22/12/2026
const EQUIPE = { '3ea98c0cdde081299709cf901fac7275': 'Rômulo', '3ea98c0cdde0812d9cb4c41ce70df4ae': 'Ismael', '3ea98c0cdde0812bba06cba7e4261426': 'Escritório' };
const Z = 'America/Recife';
const agora = DateTime.fromISO(r.agora).setZone(Z), hoje = agora.startOf('day');
const dt = s => s ? DateTime.fromISO(String(s), { zone: Z }) : null;
const ate = s => { const d = dt(s); return d && d.isValid ? Math.round(d.startOf('day').diff(hoje, 'days').days) : null; };
const horas = s => s ? Math.max(0, Math.round(agora.diff(DateTime.fromISO(s), 'hours').hours)) : null;
const quando = s => { if (!s) return ''; const d = DateTime.fromISO(s).setZone(Z); return d.hasSame(agora, 'day') ? 'hoje ' + d.toFormat('HH:mm') : d.toFormat('dd/MM HH:mm'); };
const ha = h => h == null ? '' : h < 1 ? 'agora há pouco' : h < 48 ? 'há ' + h + 'h' : 'há ' + Math.floor(h / 24) + ' dias';
const dias = n => n === 1 ? '1 dia' : n + ' dias';
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, '').trim();
const hash = s => { let h = 5381; for (const c of norm(s)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
// A tela não mostra nome de modelo, de ferramenta nem "robô" (regra de 20/12).
const discreto = s => String(s || '').replace(/claude/gi, 'Núcleo').replace(/\bn8n\b/gi, 'servidor').replace(/\brob[oô]s?\b/gi, 'automação').replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim();
// Agradecimento curto encerra o assunto: não conta como grupo esperando resposta.
const encerra = s => { const k = norm(s); return k.length < 45 && !/[?]/.test(s || '') && /^(muito |super |que )?(obrigad|bom|boa|otimo|perfeito|show|maravilha|ok|okay|certo|combinado|beleza|top|excelente|lindo|amei|gratidao|valeu|sim)/.test(k); };
const cli = r.clientes || [], nomes = r.nomes || {}, prom = r.promessas || [], ent = r.entregas || [], priv = r.privados || [];
const marcas = {}; for (const m of (r.marcas || [])) if (!marcas[m.chave]) marcas[m.chave] = m;
const escondido = k => { const m = marcas[k]; return !!m && m.acao !== 'desfeito' && DateTime.fromISO(m.ate) > agora; };
const COM_VOCE = ['rescisao', 'renegociacao', 'reclamacao', 'juridico'];

// Cada cliente com seus sinais
const doCliente = p => { const n = norm(p.contato).split(' ').filter(x => x.length > 2); if (n.length < 2) return null;
  return cli.find(c => { const k = norm(c.nome).split(' ').filter(x => x.length > 2); return k.length > 1 && k[0] === n[0] && n.some((x, i) => i && k.includes(x)); }) || null; };
const clientes = cli.map(c => {
  if (c.esp_desde && encerra(c.esp_ultima)) c = Object.assign({}, c, { esp_desde: null });
  const d = c.dados || {}, atras = prom.filter(p => p.cid === c.id && p.status === 'Atrasado' && ate(p.quando) < 0);
  const nossas = atras.filter(p => !p.dep), faltam = ate(c.fim), esp = horas(c.esp_desde), sinais = [];
  let pt = 0; const s = (n, t) => { pt += n; if (t) sinais.push(t); };
  if (c.clima === 'critico') s(40, 'clima crítico'); else if (c.clima === 'sensivel') s(20, 'clima sensível');
  if (c.risco === 'alto') s(30, 'risco alto de sair'); else if (c.risco === 'medio') s(12, 'risco médio de sair');
  if (d.tendencia === 'piorando') s(8, 'piorando');
  if (nossas.length) s(Math.min(24, nossas.length * 4), nossas.length + (nossas.length > 1 ? ' promessas atrasadas' : ' promessa atrasada'));
  if (esp >= 4) s(10, 'grupo esperando ' + ha(esp));
  if (c.dias_sem_postar >= 10) s(8, c.dias_sem_postar + ' dias sem postar');
  if (faltam != null && faltam >= 0 && faltam <= 30) s(10, 'contrato acaba em ' + dias(faltam)); else if (faltam != null && faltam < 0) s(5, 'contrato vencido');
  if (pt && /^A/.test(c.faixa || '')) s(8); if (pt && c.vermelho) s(8);
  return { id: c.id, nome: c.nome, plano: c.plano || '', fim: c.fim || '', faltam, faixa: c.faixa || '', clima: c.clima || 'sem_leitura', risco: c.risco || 'indefinido', lido: quando(c.lido_em),
    tendencia: d.tendencia || '', confianca: d.confianca || '', motivo: discreto(d.motivo), frase: d.frase || '', frase_quando: d.frase_quando || '', fala: discreto(d.fala), previsao: discreto(d.previsao), oportunidade: discreto(d.oportunidade),
    atrasado: (d.atrasado || []).map(discreto), fazer: (d.fazer || []).map(x => ({ quem: x.quem, quando: x.quando, acao: discreto(x.acao), chave: 'fz:' + c.id + ':' + hash(x.acao) })),
    promessas: atras.sort((a, b) => a.quando < b.quando ? -1 : 1).map(p => ({ marco: discreto(p.marco), dias: -ate(p.quando), dono: p.dep ? 'Cliente' : EQUIPE[p.resp] || 'Sem dono' })),
    esperando: c.esp_desde ? { h: esp, desde: quando(c.esp_desde), texto: discreto(c.esp_ultima) } : null, dias_sem_postar: c.dias_sem_postar, gravacao: c.gravacao || '',
    saldo: c.saldo_longos != null ? [c.saldo_longos, c.saldo_shorts, c.saldo_carrosseis] : null, frente: c.frente, sinais, pontos: pt };
}).sort((a, b) => b.pontos - a.pontos || a.nome.localeCompare(b.nome));

// O que fazer agora, por pessoa. Some sozinho quando a fonte muda; os botões só guardam a marca do Henrique.
const itens = [];
const add = i => { i.oculto = escondido(i.chave); itens.push(i); };
for (const p of priv.filter(p => p.status === 'aguardando' && (p.gravidade === 'serio' || (p.gravidade === 'atencao' && ['pagamento', 'contrato', 'renovacao'].includes(p.categoria))))) {
  const c = doCliente(p), serio = p.gravidade === 'serio';
  const jur = /advogad|procon|danos morais|reclame aqui|jur[ií]dic|processo judicial/i.test(p.resumo || '');
  add({ chave: 'pv:' + p.id, quem: 'Henrique', cid: c && c.id, nome: c ? c.nome : p.contato, tag: jur ? 'jurídico' : ({ rescisao: 'rescisão', renegociacao: 'encerramento', reclamacao: 'reclamação', nota_fiscal: 'nota fiscal', pagamento: 'financeiro', contrato: 'contrato', renovacao: 'renovação' })[p.categoria] || 'privado',
    grave: jur || COM_VOCE.includes(p.categoria), t: discreto(p.resumo), s: jur || p.categoria === 'rescisao' ? 'Definir a posição com o jurídico. Ninguém responde antes de você.' : discreto(p.acao), atraso: ha(horas(p.ultima_cliente)), h: horas(p.ultima_cliente) || 0, peso: (jur ? 100 : COM_VOCE.includes(p.categoria) ? 90 : serio ? 72 : 30) });
}
for (const c of clientes) {
  if (c.faltam != null && c.faltam >= 0 && c.faltam <= 15) add({ chave: 'rn:' + c.id + ':' + c.fim, quem: 'Henrique', cid: c.id, nome: c.nome, tag: /implementa/i.test(c.plano) ? 'fim da implementação' : 'renovação', t: 'Contrato acaba ' + (c.faltam === 0 ? 'hoje' : c.faltam === 1 ? 'amanhã' : 'em ' + dias(c.faltam)) + '.' + (c.motivo ? ' ' + c.motivo : ''), s: 'A conversa é sua, com calma.', atraso: '', h: 0, peso: 70 - c.faltam });
  for (const x of c.fazer) if (x.quando !== 'depois') add({ chave: x.chave, quem: x.quem, cid: c.id, nome: c.nome, tag: x.quando === 'hoje' ? 'hoje' : 'esta semana', grave: c.clima === 'critico', t: x.acao, s: '', atraso: '', h: 0,
    peso: (x.quando === 'hoje' ? 25 : 5) + (c.clima === 'critico' ? 40 : 0) + (c.risco === 'alto' ? 20 : c.risco === 'medio' ? 8 : 0) });
  if (c.esperando && c.esperando.h >= 1) add({ chave: 'es:' + c.id + ':' + c.esperando.desde, quem: 'Rômulo', cid: c.id, nome: c.nome, tag: 'responder no grupo', t: c.esperando.texto || 'Mensagem sem texto.', s: '', atraso: ha(c.esperando.h), h: c.esperando.h, peso: 20 + Math.min(30, c.esperando.h / 2) + (c.clima === 'critico' ? 10 : 0) });
}
for (const p of prom.filter(p => p.status === 'Atrasado' && !p.dep && ate(p.quando) < 0)) { const d = -ate(p.quando);
  add({ chave: 'pr:' + p.id, quem: EQUIPE[p.resp] || 'Escritório', cid: p.cid, nome: nomes[p.cid] || 'Interno', tag: 'promessa', t: discreto(p.marco), s: '', atraso: dias(d) + ' de atraso', h: d * 24, peso: 15 + Math.min(25, d) }); }
for (const e of ent.filter(e => e.postar === r.hoje && e.cid && ['A fazer', 'Fazendo', 'Ajustes', 'Em revisão'].includes(e.status)))
  add({ chave: 'en:' + e.id + ':' + r.hoje, quem: EQUIPE[e.resp] || 'Ismael', cid: e.cid, nome: nomes[e.cid] || 'Interno', tag: 'postagem de hoje', t: (/pacote/i.test(e.card || '') ? 'Pacote semanal' : e.tipo && e.tipo !== 'Outro' ? e.tipo : discreto(e.card)) + ', ' + String(e.status).toLowerCase(), s: '', atraso: 'para hoje', h: 0, peso: 45 });
itens.sort((a, b) => b.peso - a.peso || b.h - a.h);
const visiveis = itens.filter(i => !i.oculto);

// Pede você agora: um item por cliente, o mais pesado primeiro
const vistos = new Set(), pede = [];
for (const i of visiveis.filter(i => i.quem === 'Henrique')) { const k = i.cid || norm(i.nome); if (vistos.has(k)) continue; vistos.add(k); pede.push(i); }

// Sua 1 hora: o cliente com mais sinais que não esteja só no jurídico
const emJur = new Set(itens.filter(i => i.tag === 'jurídico' || i.tag === 'rescisão' || i.tag === 'encerramento').map(i => i.cid));
const olho = clientes.filter(c => c.pontos > 0);
const focos = olho.filter(c => !emJur.has(c.id) && !escondido('fo:' + c.id));
const f0 = focos[0];
const foco = f0 ? { id: f0.id, chave: 'fo:' + f0.id, nome: f0.nome, por: f0.sinais.slice(0, 4).join(', '), previsao: f0.previsao,
  passos: (f0.fazer.length ? f0.fazer.map(x => (x.quem === 'Henrique' ? '' : x.quem + ': ') + x.acao) : f0.promessas.slice(0, 3).map(p => p.marco + ' (' + dias(p.dias) + ' de atraso)')).slice(0, 3), depois: focos.slice(1, 3).map(c => c.nome) } : null;

const PRONTO = ['Agendado', 'Postado', 'Feito', 'Aprovado'], REV = ['Em revisão', 'Ajustes'];
const dia = d => { const l = ent.filter(e => e.postar === d).map(e => ({ nome: nomes[e.cid] || 'Interno', tipo: /pacote/i.test(e.card || '') ? 'Pacote semanal' : !e.tipo || e.tipo === 'Outro' ? 'Peça' : e.tipo, st: PRONTO.includes(e.status) ? 'ok' : REV.includes(e.status) ? 'rv' : e.status === 'Aguardando cliente' ? 'cl' : 'af', status: e.status }));
  const pec = l.filter(x => !/pacote/i.test(x.tipo)), pac = l.filter(x => /pacote/i.test(x.tipo)); const n = s => pec.filter(x => x.st === s).length;
  return { total: pec.length, ok: n('ok'), rv: n('rv'), cl: n('cl'), af: n('af'), pecas: pec.sort((a, b) => 'afrvclok'.indexOf(a.st) - 'afrvclok'.indexOf(b.st) || a.nome.localeCompare(b.nome)), pacotes: pac.map(x => ({ nome: x.nome, status: x.status, gravacao: !!(clientes.find(c => c.nome === x.nome) || {}).gravacao })) }; };

const feitos = [];
for (const m of Object.values(marcas)) if (m.acao === 'resolvi' && DateTime.fromISO(m.em).setZone(Z).hasSame(agora, 'day')) feitos.push({ t: m.texto || 'Item resolvido', como: 'você marcou ' + quando(m.em), chave: m.chave });
for (const p of prom.filter(p => p.status === 'Cumprido')) feitos.push({ t: (nomes[p.cid] || 'Interno') + ': ' + discreto(p.marco), como: 'promessa cumprida' });
for (const p of priv.filter(p => p.status !== 'aguardando' && p.decidido_em && DateTime.fromISO(p.decidido_em).setZone(Z).hasSame(agora, 'day'))) feitos.push({ t: p.contato + ': ' + discreto(p.resumo), como: 'privado respondido ' + quando(p.decidido_em) });
for (const e of ent.filter(e => e.cid && (e.postado === r.hoje || e.concluido === r.hoje))) feitos.push({ t: (nomes[e.cid] || 'Interno') + ': ' + discreto(e.tipo || e.card), como: e.postado === r.hoje ? 'postado hoje' : 'concluído hoje' });

const conta = {}; for (const c of clientes) conta[c.clima] = (conta[c.clima] || 0) + 1;
// Alarme de "sem resposta" só vale se o grupo continua esperando neste momento
const esperando = new Set(clientes.filter(c => c.esperando).map(c => norm(c.nome)));
const NOME_AL = { grade: 'grade', erro: 'sistema', privado_isabela: 'privados', promessa: 'promessas', critico: 'críticos', sem_resposta: 'sem resposta', renovacao: 'renovação' };
const al = (r.alarmes || []).filter(a => a.tipo !== 'sem_resposta' || esperando.has(norm(a.cliente)));
const tipos = {}; for (const a of al) tipos[NOME_AL[a.tipo] || a.tipo] = (tipos[NOME_AL[a.tipo] || a.tipo] || 0) + 1;
const cx = r.caixa || {}, meta = META[r.hoje.slice(0, 7)] || null;
const max = (o, n) => o.slice(0, n);
return [{ json: { resposta: {
  ok: true, agora: agora.toFormat('HH:mm'), hoje: r.hoje, amanha: r.amanha,
  fontes: { clima: quando((r.fontes || {}).clima), canais: quando((r.fontes || {}).canais), mensagens: quando((r.fontes || {}).mensagens), cards: quando((r.fontes || {}).notion) },
  pede: max(pede, 20), foco, fazer: max(visiveis, 400).map(({ peso, h, oculto, ...i }) => Object.assign(i, { velho: i.tag === 'promessa' || (i.tag === 'responder no grupo' && h >= 4) })),
  depois: itens.filter(i => i.oculto && marcas[i.chave].acao === 'amanha').map(i => ({ chave: i.chave, nome: i.nome, t: i.t })),
  atrasados: { promessas: prom.filter(p => p.status === 'Atrasado' && !p.dep && ate(p.quando) < 0).length, com_cliente: prom.filter(p => p.status === 'Atrasado' && p.dep).length, cards: ent.filter(e => e.cid && e.prazo && e.prazo < r.hoje && ['A fazer', 'Fazendo', 'Em revisão', 'Ajustes'].includes(e.status)).length, grupos: clientes.filter(c => c.esperando && c.esperando.h >= 1).length },
  feitos: max(feitos, 60), feitos_n: feitos.length,
  clima: { total: clientes.length, conta, alto: clientes.filter(c => c.risco === 'alto').map(c => c.nome) },
  clientes, dias: { hoje: dia(r.hoje), amanha: dia(r.amanha) },
  caixa: Object.assign({}, cx, { meta }), pedidos: { n: (r.pedidos || []).length, desde: (r.pedidos || []).length ? quando(r.pedidos[r.pedidos.length - 1].criado_em) : '', lista: (r.pedidos || []).map(p => discreto(p.resumo)) },
  alarmes: { graves: al.filter(a => a.nivel === 'vermelho').length, atencao: al.filter(a => a.nivel === 'amarelo').length, tipos: Object.entries(tipos).sort((a, b) => b[1] - a[1]) },
  falas: clientes.filter(c => c.fala).sort((a, b) => (b.clima === 'critico') - (a.clima === 'critico')).slice(0, 24).map(c => ({ nome: c.nome, t: c.fala, clima: c.clima }))
} } }];
