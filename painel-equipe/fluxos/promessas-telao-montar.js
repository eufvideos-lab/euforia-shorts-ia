// Promessas | Telão ao vivo (V1) · nó "Montar telão". Só leitura.
const r = $('Ler a cópia').first().json.r || {};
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
const acaoDe = (tipo, s, dep, marco, dono, temCard) => {
  const post = SO_POSTADO.includes(tipo);
  if (!temCard) return 'Ainda não tem card. O gerador cria na próxima hora; se não aparecer, a diretoria cria e passa para ' + dono + '.';
  if (dep) return 'A bola está com o cliente. O guardião cobra o cliente no grupo (pelo painel) e registra o novo combinado na promessa.';
  if (/retorno ao cliente/i.test(marco) && ['A fazer', 'Fazendo', ''].includes(s)) return 'Responder o cliente no grupo, pelo painel, com o retorno prometido. Respondeu, fecha o card.';
  switch (s) {
    case 'A fazer': return 'Ninguém começou. ' + dono + ' faz a entrega agora e vai mudando o card (Fazendo, Em revisão).';
    case 'Fazendo': return dono + ' está fazendo. Terminou, manda para a revisão e muda o card.';
    case 'Ajustes': return 'Tem ajuste pendente. Terminar o ajuste, passar pela revisão e reenviar ao cliente.';
    case 'Em revisão': return 'Parado na revisão. Revisar e liberar para o cliente hoje.';
    case 'Aguardando cliente': return post ? 'Enviado, mas o cliente ainda não aprovou. O guardião cobra a aprovação no grupo; aprovou, posta.' : 'Entregue, esperando o retorno do cliente. Se ele já respondeu, mudar o card para Aprovado ou Feito.';
    case 'Aprovado': return post ? 'Já aprovado. Agendar ou postar no canal e mudar o card para Postado com o link.' : 'Aprovado. Fechar o card como Feito.';
    case 'Agendado': return 'Agendado. Conferir no canal se saiu e mudar o card para Postado.';
    case 'Feito': return post ? 'Card está Feito, mas a promessa só conta com a postagem. Postar e mudar para Postado com o link.' : 'Card feito. Conferir se o cliente recebeu.';
    default: return 'Abrir o card e resolver com o dono.';
  }
};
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
  if (!diretoria) {
    const semLink = s => String(s || '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
    item.origem = semLink(origem).slice(0, 400);
    if (card) {
      item.card_titulo = PROIBIDO.test(card.t || '') ? '' : semLink(card.t);
      const linhas = String(card.obs || '').split(/\n+/).map(semLink).filter(l => l && !PROIBIDO.test(l));
      item.card_obs = linhas.slice(-2).join(' · ').slice(-320);
      item.card_url = 'https://www.notion.so/' + cardId;
    }
    item.acao = acaoDe(tipo, cardSt, item.dep, marco0, item.dono, !!card);
  }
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
// Material que o cliente mandou (WhatsApp pela Gerente + vídeos brutos no Drive pelo vigia), últimas 48 h
const material = [];
const nomeGrupo = s => limpaCli(String(s || '').replace(/^(GRUPO )?EUFORIA\s*(\||&|<>)\s*/i, '').replace(/\|.*$/, '').replace(/[^\p{L}\p{N}\s().&-]/gu, '').trim());
for (const m of (r.mat || [])) {
  const t = String(m.txt || '').replace(/https?:\/\/\S+/g, '[link]').replace(/\s+/g, ' ').trim();
  const dir = PROIBIDO.test(t);
  const q = DateTime.fromISO(m.criado_em).setZone(Z);
  const tratado = !!(m.painel_em || m.enviado_em);
  material.push({ id: 'w' + m.id, via: 'WhatsApp', cli: dir ? '' : nomeGrupo(m.cliente), diretoria: dir, ts: q.toMillis(), quando: q.toFormat('dd/MM HH:mm'), hoje: q.toISODate() === hoje,
    texto: dir ? '' : t, card_url: dir ? '' : (m.card_url || ''), tratado,
    acao: dir ? 'Chamando a diretoria.' : tratado ? 'A equipe já respondeu pelo painel. Conferir se o material entrou no card certo.' : 'Responder o cliente pelo painel confirmando que recebeu, colocar o material na pasta do Drive e ligar no card.' });
}
for (const it of $('Brutos no Drive').all()) {
  const b = it.json || {}; if (!b.chegou) continue; if (/(^|[^A-Za-zÀ-ú])IA([^A-Za-zÀ-ú]|$)|VERTICA|EDITAD|M[ÁA]QUINA/i.test(b.pasta_nome || '')) continue; // entrega da máquina, não é material do cliente
  const q = DateTime.fromISO(b.chegou).setZone(Z);
  if (q < agora.minus({ hours: 48 })) continue;
  material.push({ id: 'd' + (b.pasta || b.id), via: 'Drive', cli: limpaCli(b.nome_cliente || b.cliente || 'Cliente'), diretoria: false, ts: q.toMillis(), quando: q.toFormat('dd/MM HH:mm'), hoje: q.toISODate() === hoje,
    texto: 'Subiu vídeo bruto no Drive: ' + [b.pasta_nome, b.video].filter(Boolean).join(' · '), card_url: (String(b.pedido || '').match(/https:\S+/) || [''])[0], tratado: !!b.pedido,
    acao: /^card/.test(b.pedido || '') ? 'Card BRUTO NOVO criado para o editor do cliente. Abrir a pasta, pedir cada vídeo à máquina de longos pelo painel e avisar o cliente que recebemos.' : b.pedido ? 'Pedido de edição já criado na máquina de longos. Conferir que entrou na fila e avisar o cliente que recebemos.' : 'Criar o card de edição para o editor do cliente e avisar o cliente que recebemos.' });
}
material.sort((a, b) => b.ts - a.ts);
const donos = {};
for (const x of out.atrasadas) donos[x.dono] = (donos[x.dono] || 0) + 1;
return [{ json: {
  agora: agora.toMillis(), hoje,
  copia_ha_seg: r.sync ? Math.round((agora.toMillis() - DateTime.fromISO(r.sync).toMillis()) / 1000) : null,
  numeros: { material_hoje: material.filter(x => x.hoje).length, atrasadas: out.atrasadas.length, atrasadas_cliente: out.atrasadas.filter(x => x.dep).length, hoje: out.hoje.length, novas: out.novas.length, cumpridas: out.cumpridas.length },
  donos, material, ...out
} }];
