// Promessas | Telão ao vivo (V1) · nó "Montar telão". Só leitura.
const r = $input.first().json.r || {};
const Z = 'America/Recife';
const agora = DateTime.fromISO(r.agora || DateTime.now().toISO()).setZone(Z);
const hoje = agora.toISODate();
const PROIBIDO = /parcel|contrat|pagament|r\$|valor|jur[ií]dic|advogad|rescis|renova|financ|boleto|\bpix\b|cobran[cç]a|d[ií]vida|procon|processo judicial|processar|reclame aqui|saldo|fatura|reembols|nota fiscal|\bnf\b|multa|distrato|cancelament|estorno/i;
const NOMES = { '3ea98c0cdde081299709cf901fac7275': 'Rômulo', '3ea98c0cdde0812d9cb4c41ce70df4ae': 'Ismael', '3ea98c0cdde08163bd16f0213b098cb5': 'Lorena',
  '3ea98c0cdde0817e87aee637a96d4fd1': 'Daniel', '3ea98c0cdde0812bba06cba7e4261426': 'Escritório' };
const sem = id => String(id || '').replace(/-/g, '');
const txt = v => { if (!v) return ''; const a = v.title || v.rich_text; if (a) return a.map(t => t.plain_text).join('').trim(); if (v.select) return v.select.name; if (v.status) return v.status.name; if (v.date) return v.date.start || ''; return ''; };
const rel = v => ((v || {}).relation || []).map(x => sem(x.id));
const clientes = r.clientes || {}, cards = r.cards || {};
const SO_POSTADO = ['Vídeo longo', 'Shorts', 'Carrossel'];
const feitos = tipo => SO_POSTADO.includes(tipo) ? ['Postado'] : tipo === 'Aprovação do cliente' ? ['Aguardando cliente', 'Aprovado', 'Feito', 'Agendado', 'Postado'] : ['Aprovado', 'Feito', 'Agendado', 'Postado'];
const limpaCli = s => String(s || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
const out = { atrasadas: [], hoje: [], novas: [], cumpridas: [] };
for (const p of (r.prom || [])) {
  const pr = p.props || {};
  const st = txt(pr['Status']); if (st === 'Cancelado') continue;
  const tipo = txt(pr['Tipo']), marco0 = txt(pr['Marco']), origem = txt(pr['Origem']);
  const q = (pr['Quando'] || {}).date ? pr['Quando'].date.start : '';
  if (!q) continue;
  const dia = q.slice(0, 10), temHora = q.length > 10;
  const quando = DateTime.fromISO(q, { zone: Z });
  const cardId = rel(pr['Card'])[0], card = cards[cardId] || null;
  const cardSt = card ? card.s : '';
  const cliNome = clientes[rel(pr['Cliente'])[0]] || '';
  if (/^TESTE/i.test(cliNome) || /^TESTE/i.test(marco0)) continue;
  const mq = origem.match(/enviad[ao] por ([A-ZÀ-Ú][\wÀ-ú]+)/);
  const quem = mq ? mq[1] : /grupo/i.test(origem) ? 'Equipe no grupo' : '';
  if (cardSt === 'Cancelado') continue;
  const cumprida = st === 'Cumprido' || (card && feitos(tipo).includes(cardSt));
  const diretoria = PROIBIDO.test(marco0) || PROIBIDO.test(origem);
  const resp = rel(pr['Responsável']).map(id => NOMES[id]).filter(Boolean);
  const item = {
    id: sem(p.id), diretoria,
    cli: diretoria ? '' : limpaCli(cliNome || 'Cliente'), quem: diretoria ? '' : quem,
    marco: diretoria ? 'Assunto da diretoria' : marco0,
    tipo: diretoria ? '' : tipo,
    dono: diretoria ? 'Diretoria' : (resp.join(' + ') || 'Sem dono'),
    dia, hora: temHora ? quando.toFormat("HH'h'mm").replace('h00', 'h') : '',
    card: diretoria ? '' : cardSt,
    dep: !!(pr['Depende do cliente'] || {}).checkbox,
    criado: p.criado
  };
  const criado = DateTime.fromISO(p.criado).setZone(Z);
  if (cumprida) {
    const quandoFez = DateTime.fromISO(st === 'Cumprido' ? p.editado : (card.editado || p.editado)).setZone(Z);
    if (quandoFez.toISODate() === hoje) { item.feito_em = quandoFez.toFormat('HH:mm'); item.no_prazo = quandoFez.toISODate() <= dia; out.cumpridas.push(item); }
    continue;
  }
  if (!p.vivo) continue; // sumiu do Notion (apagada)
  if (criado.toISODate() === hoje) out.novas.push(Object.assign({ dito_em: criado.toFormat('HH:mm') }, item));
  const passou = dia < hoje || (dia === hoje && temHora && quando < agora);
  if (passou) {
    item.dias = Math.max(0, Math.floor(agora.startOf('day').diff(DateTime.fromISO(dia, { zone: Z }).startOf('day'), 'days').days));
    out.atrasadas.push(item);
  } else if (dia === hoje) out.hoje.push(item);
}
out.atrasadas.sort((a, b) => (b.dias - a.dias) || a.cli.localeCompare(b.cli));
out.hoje.sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99'));
out.novas.sort((a, b) => b.criado.localeCompare(a.criado));
out.cumpridas.sort((a, b) => b.feito_em.localeCompare(a.feito_em));
const donos = {};
for (const x of out.atrasadas) donos[x.dono] = (donos[x.dono] || 0) + 1;
return [{ json: {
  agora: agora.toMillis(), hoje,
  copia_ha_seg: r.sync ? Math.round((agora.toMillis() - DateTime.fromISO(r.sync).toMillis()) / 1000) : null,
  numeros: { atrasadas: out.atrasadas.length, atrasadas_cliente: out.atrasadas.filter(x => x.dep).length, hoje: out.hoje.length, novas: out.novas.length, cumpridas: out.cumpridas.length },
  donos, ...out
} }];
