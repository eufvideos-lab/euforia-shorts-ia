// Painel | Saúde dos clientes ao vivo (V1) · nó "Montar saúde". Só leitura.
// Junta, por cliente: contrato (📄 Plano / 📄 Contrato início e fim), canal real do YouTube (auditor), grupo de WhatsApp e promessas atrasadas (telão).
// Nada de valores, pagamento ou jurídico: o telão já troca esses assuntos por "Assunto da diretoria" e eles não entram aqui.
const r = $('Ler a cópia').first().json.r || {};
let tel = {};
try { tel = $('Promessas do telão').first().json || {}; } catch (e) { tel = {}; }
const Z = 'America/Recife';
const agora = DateTime.fromISO(r.agora || DateTime.now().toISO()).setZone(Z);
const hoje = agora.startOf('day');
const NOMES = { '3ea98c0cdde081299709cf901fac7275': 'Rômulo', '3ea98c0cdde0812d9cb4c41ce70df4ae': 'Ismael', '3ea98c0cdde08163bd16f0213b098cb5': 'Lorena',
  '3ea98c0cdde0817e87aee637a96d4fd1': 'Daniel', '3ea98c0cdde0812bba06cba7e4261426': 'Escritório' };
// Fora do painel (encerrados, internos ou fora da operação). Decisões do Henrique em 02/12 e 04/12.
const FORA = /natureza brilhando|fatos lend|eleva mulher|^ign$|lubra|al[eé]m do cnpj|teste/i;
// Combinados que mudam a leitura (04/12). O motivo pessoal nunca aparece para a equipe.
const COMBINADOS = [
  { re: /adriana loch/i, nota: 'Ela mesma posta os vídeos no canal.', semVideo: true },
  { re: /nova acr[oó]p/i, nota: 'Ela posta parte dos vídeos; título fora do padrão pode não ser nosso.', semVideo: false },
  { re: /felipe alcantara/i, nota: 'Em pausa combinada com a diretoria. Não cobrar gravação.', semVideo: true, semGrupo: true },
  { re: /valicir/i, nota: 'Saindo. Assunto com a diretoria.', saindo: true },
  { re: /jean crapanzani/i, nota: 'Saindo. Assunto com a diretoria.', saindo: true }
];
const limpa = s => String(s || '').replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
const chave = s => limpa(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const dt = s => s ? DateTime.fromISO(String(s), { zone: Z }) : null;
const diasDesde = s => { const d = dt(s); return d && d.isValid ? Math.max(0, Math.floor(hoje.diff(d.setZone(Z).startOf('day'), 'days').days)) : null; };
const diasAte = s => { const d = dt(s); return d && d.isValid ? Math.round(d.startOf('day').diff(hoje, 'days').days) : null; };

// Promessas atrasadas por cliente (o telão calcula ao vivo; aqui só agrupamos)
const prom = {};
for (const x of (tel.atrasadas || [])) {
  if (x.diretoria || !x.cli) continue;
  const k = chave(x.cli);
  (prom[k] = prom[k] || []).push({ marco: x.marco, dono: x.dono, dias: x.dias, dep: !!x.dep, acao: x.acao || '', card: x.card_url || '', tipo: x.tipo || '' });
}

const clientes = [];
for (const c of (r.clientes || [])) {
  if (!c.nome || FORA.test(limpa(c.nome))) continue;
  let comb = COMBINADOS.find(x => x.re.test(c.nome)) || {};
  // Pausado na ficha ou fase de saída: aparece em cinza, sem cobrança.
  if (!comb.saindo && /paus/i.test(c.situacao || '')) comb = Object.assign({}, comb, { saindo: true, nota: comb.nota || 'Em pausa.' });
  if (!comb.saindo && /sa[ií]da/i.test(c.fase || '')) comb = Object.assign({}, comb, { saindo: true, nota: comb.nota || 'Em fase de saída.' });
  const guardiao = (c.guardiao || []).map(id => NOMES[id]).filter(Boolean)[0] || 'Rômulo';
  // Contrato
  const plano = c.plano || '';
  const ini = c.ini || c.entrada || '';
  const impl = /implementa/i.test(plano);
  const fimImpl = impl && ini ? dt(ini).plus({ days: 45 }).toISODate() : '';
  const fim = c.fim || fimImpl || '';
  const contrato = { plano, ini, fim, faltam: fim ? diasAte(fim) : null };
  if (impl && ini) {
    // Implementação: 45 dias. Se a ficha tem 📄 Contrato fim, ele manda (Protocolo antigo de 90 dias).
    const d = diasDesde(ini), de = Math.max(1, Math.round(dt(fim).diff(dt(ini), 'days').days));
    contrato.impl = { dia: d, de, alerta: d >= de ? 'passou' : de - d <= 7 ? 'perto' : '' };
  }
  // YouTube (canal real, auditor das 7h30 e 16h30)
  const y = c.yt || null;
  let yt = { canal: false, situacao: y ? y.situacao : 'sem_auditoria' };
  if (y && y.canal) {
    const ult = [y.ultimo_longo, y.ultimo_short].filter(Boolean).sort().pop() || '';
    yt = { canal: true, situacao: y.situacao, ultimo: ult, ultimo_longo: y.ultimo_longo || '', ultimo_short: y.ultimo_short || '',
      dias_sem_video: ult ? diasDesde(ult) : null, dias_sem_longo: y.ultimo_longo ? diasDesde(y.ultimo_longo) : null,
      longos_30d: y.longos_30d || 0, shorts_30d: y.shorts_30d || 0, longos_7d: y.longos_7d || 0, shorts_7d: y.shorts_7d || 0 };
  }
  // Grupo de WhatsApp
  let grupo = { tem: !!c.tem_grupo };
  if (c.gr) {
    const g = c.gr;
    const mudo = diasDesde(g.ult);
    let deve = null, espera_h = null;
    // Pergunta sem resposta há mais de 14 dias vira "grupo parado", não "devendo resposta" (a resposta pode ter saído por outro canal).
    if (g.pendentes > 0 && g.cliente && (!g.equipe || g.cliente > g.equipe) && diasDesde(g.cliente) <= 14) { deve = 'nos'; espera_h = Math.max(0, Math.round(agora.diff(dt(g.desde || g.cliente), 'hours').hours)); }
    else if (g.equipe && (!g.cliente || g.equipe > g.cliente) && diasDesde(g.cliente || g.equipe) >= 3) deve = 'cliente';
    grupo = { tem: true, mudo_dias: mudo, ult: g.ult, ult_cliente: g.cliente || '', ult_equipe: g.equipe || '', pendentes: g.pendentes || 0, deve, espera_h, quem: deve === 'nos' ? guardiao : deve === 'cliente' ? 'Cliente' : '' };
  } else if (c.tem_grupo) grupo = { tem: true, sem_historico: true };
  // Promessas
  const lista = (prom[chave(c.nome)] || []).sort((a, b) => b.dias - a.dias);
  const donos = {};
  for (const p of lista) donos[p.dep ? 'Cliente' : p.dono] = (donos[p.dep ? 'Cliente' : p.dono] || 0) + 1;
  const nossas = lista.filter(p => !p.dep).length;
  // Alertas e cor
  const al = [];
  const add = (nivel, txt) => al.push({ nivel, txt });
  if (comb.saindo) add('cinza', comb.nota);
  else {
    if (contrato.impl && contrato.impl.alerta === 'passou') add('vermelho', 'Implementação passou do prazo (dia ' + contrato.impl.dia + ' de ' + contrato.impl.de + ')');
    else if (contrato.impl && contrato.impl.alerta === 'perto') add('amarelo', 'Implementação no dia ' + contrato.impl.dia + ' de ' + contrato.impl.de);
    if (!impl && contrato.faltam !== null && contrato.faltam >= 0 && contrato.faltam <= 30) add('amarelo', 'Contrato acaba em ' + contrato.faltam + ' dias');
    else if (!impl && contrato.faltam !== null && contrato.faltam < 0) add('amarelo', 'Contrato venceu há ' + (-contrato.faltam) + ' dias (com a diretoria)');
    if (!plano) add('amarelo', 'Ficha sem tipo de contrato (📄 Plano)');
    if (!comb.semVideo && yt.canal && yt.dias_sem_video !== null) {
      if (yt.dias_sem_video >= 10) add('vermelho', (yt.dias_sem_video > 365 ? 'Mais de 1 ano' : yt.dias_sem_video + ' dias') + ' sem vídeo novo no canal');
      else if (yt.dias_sem_video >= 5) add('amarelo', yt.dias_sem_video + ' dias sem vídeo novo no canal');
    }
    if (!comb.semGrupo) {
      if (grupo.deve === 'nos' && grupo.espera_h >= 4) add('vermelho', 'Cliente esperando resposta há ' + (grupo.espera_h >= 48 ? Math.floor(grupo.espera_h / 24) + ' dias' : grupo.espera_h + 'h') + ' (' + grupo.quem + ')');
      else if (grupo.deve === 'nos') add('amarelo', 'Cliente esperando resposta (' + grupo.quem + ')');
      if (grupo.mudo_dias >= 14) add('vermelho', 'Grupo mudo há ' + grupo.mudo_dias + ' dias');
      else if (grupo.mudo_dias >= 7) add('amarelo', 'Grupo mudo há ' + grupo.mudo_dias + ' dias');
    }
    if (nossas && lista.some(p => !p.dep && p.dias >= 2)) add('vermelho', nossas + ' promessa' + (nossas > 1 ? 's' : '') + ' atrasada' + (nossas > 1 ? 's' : '') + ' nossa' + (nossas > 1 ? 's' : ''));
    else if (nossas) add('amarelo', nossas + ' promessa' + (nossas > 1 ? 's' : '') + ' atrasada' + (nossas > 1 ? 's' : ''));
    if (lista.length > nossas) add('amarelo', (lista.length - nossas) + ' com a bola no cliente');
  }
  const nivel = comb.saindo ? 'cinza' : al.some(a => a.nivel === 'vermelho') ? 'vermelho' : al.some(a => a.nivel === 'amarelo') ? 'amarelo' : 'verde';
  clientes.push({ id: c.id, nome: limpa(c.nome), faixa: c.faixa || '', vermelho: !!c.vermelho, guardiao, fase: String(c.fase || '').replace(/^\d\.\s*/, ''),
    aguardando_gravacao: !!c.aguardando_gravacao, nota: comb.nota || '', saindo: !!comb.saindo,
    contrato, yt, grupo, promessas: { total: lista.length, nossas, donos, lista: lista.slice(0, 12) }, alertas: al, nivel });
}
const ord = { vermelho: 0, amarelo: 1, verde: 2, cinza: 3 }, fx = { A: 0, B: 1, C: 2 };
clientes.sort((a, b) => (ord[a.nivel] - ord[b.nivel]) || (b.vermelho - a.vermelho) || ((fx[a.faixa] ?? 3) - (fx[b.faixa] ?? 3)) || (b.alertas.length - a.alertas.length) || a.nome.localeCompare(b.nome));
const donosAtraso = {};
for (const k of clientes) for (const [d, n] of Object.entries(k.promessas.donos)) donosAtraso[d] = (donosAtraso[d] || 0) + n;
const n = f => clientes.filter(f).length;
return [{ json: { resposta: {
  ok: true, hoje: hoje.toISODate(), agora: agora.toFormat('HH:mm'),
  auditor: r.auditor ? DateTime.fromISO(r.auditor).setZone(Z).toFormat('dd/MM HH:mm') : '',
  promessas_ok: Array.isArray(tel.atrasadas),
  numeros: {
    clientes: clientes.length, vermelho: n(k => k.nivel === 'vermelho'), amarelo: n(k => k.nivel === 'amarelo'), verde: n(k => k.nivel === 'verde'),
    impl45: n(k => k.contrato.impl && k.contrato.impl.alerta), sem_video: n(k => !k.saindo && k.yt.canal && k.yt.dias_sem_video >= 7 && !/adriana loch|felipe alcantara/i.test(k.nome)),
    sem_canal: n(k => !k.saindo && !k.yt.canal), mudo: n(k => !k.saindo && k.grupo.mudo_dias >= 7), devendo: n(k => !k.saindo && k.grupo.deve === 'nos'),
    promessas: n(k => k.promessas.nossas > 0)
  },
  donos: donosAtraso, clientes
} } }];
