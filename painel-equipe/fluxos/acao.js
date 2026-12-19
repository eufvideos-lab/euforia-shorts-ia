import { workflow, node, trigger, ifElse, sticky } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const NOTION = { httpHeaderAuth: { id: 'VYOze6gUMvjy3QXF', name: 'Notion Euforia' } };
const DISCORD = { httpHeaderAuth: { id: 'PY2ZcN5kAVFaS1io', name: 'Discord Bot' } };
const ORIGENS = 'https://lp.grupoeuforia.tech,https://grupoeuforia.com.br,https://www.grupoeuforia.com.br';
const NOTION_HDR = { parameters: [{ name: 'Notion-Version', value: '2022-06-28' }] };
const ACESSO = { __rl: true, mode: 'id', value: 'ilXDZWGAcOjoajx7', cachedResultName: 'Painel equipe · acesso' };

const pedir = trigger({ type: 'n8n-nodes-base.webhook', version: 2.1, config: { name: 'Botão do painel', parameters: {
  httpMethod: 'POST', path: 'euforia-painel-acao', responseMode: 'responseNode', options: { allowedOrigins: ORIGENS } } } });

const ler = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler pedido', parameters: { jsCode: `const b = ($input.first().json.body) || {};
const u = String(b.u || '').toLowerCase();
const card = String(b.card || '').replace(/-/g, '').toLowerCase();
const ACOES = ['comecar', 'revisao', 'aprovar', 'ajuste', 'agendei', 'postei', 'passar', 'naoemeu', 'jafeito', 'pegar', 'completar', 'apagar', 'naogravou', 'gravou', 'travei', 'criar', 'feito', 'prazo', 'conferido', 'ajustemaq'];
const PARA = ['victor', 'daniel', 'ismael', 'romulo', 'escritorio', 'eu'];
const TIPOS = ['Vídeo longo', 'Shorts', 'Podcast', 'Carrossel', 'Thumbnail', 'Arte', 'Banner', 'ID visual', 'Limpeza de canal', 'Página', 'Funil', 'Blog', 'Roteiro', 'Copy', 'Apresentação', 'Relatório', 'Estratégia', 'Insta-Blindado', 'Outro'];
const cli = String(b.cliente || '').replace(/-/g, '').toLowerCase();
const link = String(b.link || '').trim().slice(0, 500);
return [{ json: { u: /^[0-9a-f]{24}$/.test(u) ? u : 'x', pin: String(b.pin || '').replace(/[^0-9]/g, '').slice(0, 6),
  card: /^[0-9a-f]{32}$/.test(card) ? card : '00000000000000000000000000000000',
  acao: ACOES.includes(b.acao) ? b.acao : '', para: PARA.includes(b.para) ? b.para : '', fim: ['Postado', 'Feito', 'Cancelado'].includes(b.fim) ? b.fim : '', texto: String(b.texto || '').trim().slice(0, 1200),
  link: /^https:\\/\\/[^\\s]+$/.test(link) ? link : '',
  // Nova demanda (04/11/2026): qualquer pessoa da equipe cria um card para si ou para outra pessoa.
  cliente: /^[0-9a-f]{32}$/.test(cli) ? cli : '', nome: String(b.nome || '').replace(/[\\r\\n|]+/g, ' ').trim().slice(0, 80), tipo: TIPOS.includes(b.tipo) ? b.tipo : '',
  prazo: /^\\d{4}-\\d{2}-\\d{2}$/.test(String(b.prazo || '')) ? b.prazo : '', urgente: b.urgente === true,
  anexos: (Array.isArray(b.anexos) ? b.anexos : []).slice(0, 20).map(a => ({ nome: String((a || {}).nome || 'Anexo').replace(/[\\r\\n]+/g, ' ').slice(0, 120), link: String((a || {}).link || '').trim().slice(0, 500) })).filter(a => /^https:\\/\\/[^\\s]+$/.test(a.link)) } }];
` } } });

const acesso = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Achar pessoa', alwaysOutputData: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: ACESSO, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'token', condition: 'eq', keyValue: '={{ $json.u }}' }] }, limit: 1 } } });

const cardNode = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Card da entrega', credentials: NOTION, onError: 'continueRegularOutput', alwaysOutputData: true, parameters: {
  method: 'GET', url: '=https://api.notion.com/v1/pages/{{ $("Ler pedido").first().json.card }}', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: NOTION_HDR, options: {} } } });

// Limite da Fila de demandas: conta os cards em produção (A fazer, Fazendo, Ajustes) que já estão no nome da pessoa.
const abertosNode = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Cards abertos da pessoa', credentials: NOTION, onError: 'continueRegularOutput', alwaysOutputData: true, parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/databases/74b3076a325749e3bac4ba6659215e48/query', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: NOTION_HDR, sendBody: true, specifyBody: 'json',
  jsonBody: '={{ JSON.stringify({ filter: { and: [{ property: "Responsável", relation: { contains: $("Achar pessoa").first().json.ficha || "00000000000000000000000000000000" } }, { or: [{ property: "Status", select: { equals: "A fazer" } }, { property: "Status", select: { equals: "Fazendo" } }, { property: "Status", select: { equals: "Ajustes" } }] }] }, page_size: 100 }) }}',
  options: {} } } });

// Fase 3 (04/11/2026): a ficha do cliente diz quem é o guardião (🛡️ Guardião) para o botão "Travei".
const fichaNode = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Ficha do cliente', credentials: NOTION, onError: 'continueRegularOutput', alwaysOutputData: true, parameters: {
  method: 'GET', url: '={{ "https://api.notion.com/v1/pages/" + ((((($("Card da entrega").first().json.properties || {})["Cliente"] || {}).relation || [])[0] || {}).id || $("Ler pedido").first().json.cliente || "00000000000000000000000000000000") }}',
  authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendHeaders: true, headerParameters: NOTION_HDR, options: {} } } });

// Cada botão só vale para quem pode apertar e só na etapa certa. Fora disso, nada muda no Notion.
// Vigia de brutos (23/11/2026): vídeos novos do cliente no Drive nos últimos 10 dias.
const brutosNode = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Brutos do cliente', alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  resource: 'row', operation: 'get', dataTableId: { __rl: true, mode: 'id', value: 'giluD8bc6kChoaKY', cachedResultName: 'Vigia · brutos que chegaram' }, matchType: 'allConditions',
  filters: { conditions: [
    { keyName: 'cliente', condition: 'eq', keyValue: '={{ String((((($("Card da entrega").first().json.properties || {})["Cliente"] || {}).relation || [])[0] || {}).id || "x").replace(/-/g, "") }}' },
    { keyName: 'dia', condition: 'gte', keyValue: '={{ $now.setZone("America/Recife").minus({ days: 10 }).toISODate() }}' }] }, returnAll: true } } });

const validar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Validar botão', parameters: { jsCode: `const Z = 'America/Recife';
const p = $('Ler pedido').first().json;
const r = $('Achar pessoa').first().json || {};
const card = $('Card da entrega').first().json || {};
const txt = v => { if (!v) return ''; const a = v.title || v.rich_text; if (a) return a.map(t => t.plain_text).join('').trim(); if (v.select) return v.select.name; return ''; };
const cp = card.properties || {};
const sem = id => String(id || '').replace(/-/g, '');
const acessoOk = !!r.token && r.token === p.u && r.ativo === true && String(r.pin) === p.pin;
const titulo = txt(cp['Entrega']);
const status = txt(cp['Status']);
const doEntregas = sem((card.parent || {}).database_id) === '74b3076a325749e3bac4ba6659215e48';
const teste = r.papel === 'teste';
const resp = ((cp['Responsável'] || {}).relation || []).map(x => sem(x.id));
const meu = teste ? /TESTE PAINEL/.test(titulo) : resp.includes(r.ficha);
const revisor = teste ? /TESTE PAINEL/.test(titulo) : ['revisor', 'conferente', 'diretor'].includes(r.papel);
const posta = revisor || (!teste && ['calls', 'producao'].includes(r.papel));
// Passar para: Ismael, Rômulo e diretoria mudam o Responsável. O Escritório cai na fila da máquina.
const QUEM = { victor: ['3ea98c0cdde08182a952f3d9a5b73575', 'Victor', '1142062975071551528'],
  daniel: ['3ea98c0cdde0812d9cb4c41ce70df4ae', 'Ismael', '1410287139169763471'] /* Daniel saiu 18/12/2026: quem passava para ele cai no Ismael */, ismael: ['3ea98c0cdde0812d9cb4c41ce70df4ae', 'Ismael', '1410287139169763471'], romulo: ['3ea98c0cdde081299709cf901fac7275', 'Rômulo', '1490768736876237082'], escritorio: ['3ea98c0cdde0812bba06cba7e4261426', 'Escritório (máquinas)', ''] };
const alvo = QUEM[p.para];
// Cliente que a pessoa não pode atender (decisão da diretoria 04/11: Victor fora da Ana Mangia e da Além do CNPJ).
const BLOQUEIO = { '3ea98c0cdde08182a952f3d9a5b73575': ['3ea98c0cdde081578305ec053b215822', '3ea98c0cdde081aaa244c92b808677f9'] };
const cid = sem((((cp['Cliente'] || {}).relation || [])[0] || {}).id);
// Assistente de postagem (04/11): o que o Victor agenda ou posta fica em Agendado até o Daniel conferir e marcar Postado.
const ASSISTENTE = { '3ea98c0cdde08182a952f3d9a5b73575': 'daniel' };
const chefe = QUEM[ASSISTENTE[r.ficha]];
const confere = !!chefe && !teste && ['agendei', 'postei'].includes(p.acao);
const LIMITE = 8;
const TIPOS_LIVRE = ['Vídeo longo', 'Shorts', 'Podcast', 'Carrossel', 'Thumbnail'];
const abertos = (($('Cards abertos da pessoa').first().json || {}).results || []).length;
// Só volta pela fila quem foi parado por "cliente ainda não gravou" (não mexe no que está com o cliente para aprovar).
const brutos = $('Brutos do cliente').all().map(i => i.json || {}).filter(x => x.pasta && x.cliente === cid);
const naoGravou = ((txt(cp['Obs']).split('\\n').find(x => /marcou: cliente (ainda não gravou|mandou o material)/.test(x)) || '').includes('ainda não gravou'));
const REGRA = {
  comecar: { pode: meu, de: ['A fazer'], para: 'Fazendo', verbo: 'começou' },
  revisao: { pode: meu, de: ['A fazer', 'Fazendo', 'Ajustes'], para: 'Em revisão', verbo: 'mandou para revisão', precisaLink: true },
  // Revisado (10/11/2026, pedido da diretoria): quem revisa já conferiu texto e ortografia; a peça vai direto para o cliente aprovar no portal.
  aprovar: { pode: revisor, de: ['Em revisão'], para: 'Aguardando cliente', verbo: 'revisou e liberou para o cliente aprovar no portal' },
  ajuste: { pode: revisor, de: ['Em revisão'], para: 'Ajustes', verbo: 'pediu ajuste à mão', precisaTexto: true },
  // Ajuste pela máquina (10/11/2026): o card volta para o Escritório (fila da máquina). Vídeo de máquina: o painel já mandou o ajuste ao pedido original no quadro de Longos/Shorts.
  ajustemaq: { pode: revisor, de: ['Em revisão'], para: 'Ajustes', verbo: 'pediu ajuste à máquina', precisaTexto: true },
  agendei: { pode: posta, de: ['Aprovado'], para: 'Agendado', verbo: 'agendou', precisaLink: true },
  postei: { pode: posta, de: ['Aprovado', 'Agendado'], para: 'Postado', verbo: 'postou', precisaLink: true },
  naoemeu: { pode: meu, de: ['A fazer', 'Fazendo', 'Ajustes', 'Em revisão', 'Aguardando cliente', 'Aprovado', 'Agendado'], para: '', verbo: 'disse que não é com ele(a)', precisaTexto: true },
  jafeito: { pode: meu, de: ['A fazer', 'Fazendo', 'Ajustes', 'Em revisão', 'Aguardando cliente', 'Aprovado', 'Agendado'], para: p.fim, verbo: 'marcou como já feito (' + (p.fim === 'Cancelado' ? 'cancelado' : p.fim === 'Feito' ? 'feito, não vai ao ar' : 'postado') + ')', precisaTexto: true },
  // Feito (05/11/2026): fim de quem não vai ao ar (roteiro, página, apresentação, relatório...). Conta como entregue, sai da fila e dos alertas.
  feito: { pode: posta || meu, de: ['Em revisão', 'Aguardando cliente', 'Aprovado'], para: 'Feito', verbo: 'marcou como feito (não vai ao ar)' },
  // Completar pedido: a Máquina do Escritório devolveu o card a quem pediu com "Falta informação"; a pessoa completa e o card volta para a fila da máquina.
  completar: { pode: meu, de: ['A fazer', 'Fazendo', 'Ajustes'], para: 'A fazer', verbo: 'completou o pedido', precisaTexto: true },
  pegar: { pode: teste ? /TESTE PAINEL/.test(titulo) : !!r.ficha && r.papel !== 'teste', de: ['A fazer', 'Fazendo', 'Ajustes'], para: '', verbo: 'pegou na fila de demandas' },
  // Apagar: quem pediu pelo painel (ou a diretoria) tira o pedido errado ou que não precisa mais. Vai para a lixeira do Notion (volta em até 30 dias).
  apagar: { pode: teste ? /TESTE PAINEL/.test(titulo) : r.papel === 'diretor' || (['revisor', 'conferente', 'calls', 'producao'].includes(r.papel) && txt(cp['Obs']).includes('Pedido de ' + r.nome + ' ·')), de: ['A fazer', 'Fazendo', 'Em revisão', 'Ajustes', 'Aguardando cliente', 'Aprovado', 'Agendado', 'Cancelado'], para: '', verbo: 'apagou o pedido' },
  // Cliente ainda não gravou: o card sai da fila de quem edita e espera o cliente. Quem estava no card continua nele.
  naogravou: { pode: meu || posta, de: ['A fazer', 'Fazendo', 'Ajustes'], para: 'Aguardando cliente', verbo: 'marcou: cliente ainda não gravou' },
  gravou: { pode: meu || posta, de: ['Aguardando cliente'], para: 'A fazer', verbo: 'marcou: cliente mandou o material' },
  // Travei: o card continua com quem está; o guardião do cliente é chamado no #dia-a-dia para destravar hoje.
  travei: { pode: meu || posta, de: ['A fazer', 'Fazendo', 'Ajustes', 'Em revisão', 'Aguardando cliente', 'Aprovado', 'Agendado'], para: '', verbo: 'TRAVOU, pediu ajuda', precisaTexto: true },
  passar: { pode: posta, de: ['A fazer', 'Fazendo', 'Em revisão', 'Ajustes', 'Aguardando cliente', 'Aprovado', 'Agendado'], para: '', verbo: 'passou para ' + (alvo ? alvo[1] : '') } };
// Mudar prazo (05/11/2026, pedido da diretoria): Ismael, Daniel e Rômulo (papéis revisor, conferente e calls) e a diretoria mudam o Prazo de qualquer card aberto.
const prazoAntes = String(((cp['Prazo'] || {}).date || {}).start || '').slice(0, 10);
const postarEm = String(((cp['Postar em'] || {}).date || {}).start || '').slice(0, 10);
const dm = s => s ? DateTime.fromISO(s).toFormat('dd/MM') : 'sem prazo';
REGRA.prazo = { pode: teste ? /TESTE PAINEL/.test(titulo) : ['revisor', 'conferente', 'calls', 'diretor'].includes(r.papel), de: ['A fazer', 'Fazendo', 'Ajustes', 'Em revisão', 'Aguardando cliente', 'Aprovado', 'Agendado'], para: '', verbo: 'mudou o prazo de ' + dm(prazoAntes) + ' para ' + dm(p.prazo) };
// Conferido (05/11/2026): Ismael (revisor) ou Daniel (conferente) conferem texto e ortografia; só depois a peça aparece para o cliente aprovar no portal.
const jaConferido = !!(cp['✔️ Conferido pela equipe'] || {}).checkbox;
REGRA.conferido = { pode: teste ? /TESTE PAINEL/.test(titulo) : ['revisor', 'conferente'].includes(r.papel), de: ['Aguardando cliente'], para: '', verbo: 'conferiu texto e ortografia (liberado para o cliente aprovar no portal)' };
const g = REGRA[p.acao];
if (g && confere) { g.para = 'Agendado'; g.verbo += ' (falta a conferência do Ismael)'; }
// Nova demanda: não tem card ainda; quem cria fica em ✍️ Criada por e quem faz em Responsável (para medir as duas pontas).
const criar = p.acao === 'criar';
const fichaC = $('Ficha do cliente').first().json || {};
const fichaOk = sem((fichaC.parent || {}).database_id) === '3ddc91b406be49e98e630c298d9162d8';
const nomeCli = fichaOk ? txt(Object.values(fichaC.properties || {}).find(v => v && v.type === 'title')) : '';
const paraQuem = criar ? (p.para === 'eu' ? Object.values(QUEM).find(q => q[0] === r.ficha) || [r.ficha, r.nome, ''] : QUEM[p.para]) : null;
const ehPost = l => /^https:\\/\\/([\\w-]+\\.)?(youtube\\.com|youtu\\.be|instagram\\.com|tiktok\\.com)\\//i.test(l || '');
const linkArq = String((cp['Link do arquivo'] || {}).url || '');
let erro = '';
if (criar) {
  if (!acessoOk) erro = 'acesso';
  else if (!r.ficha && !teste) erro = 'permissao';
  else if (!fichaOk) erro = 'cliente';
  else if (p.nome.length < 3 || !p.tipo) erro = 'campos';
  else if (!p.prazo || p.prazo < DateTime.now().setZone(Z).toISODate()) erro = 'prazo';
  else if (!paraQuem || p.para === 'escritorio') erro = 'pessoa';
  else if ((BLOQUEIO[paraQuem[0]] || []).includes(p.cliente)) erro = 'bloqueio';
}
else if (!acessoOk) erro = 'acesso';
else if (!g) erro = 'acao';
else if (!card.id || !doEntregas) erro = 'card';
else if (!g.pode) erro = 'permissao';
else if (!g.de.includes(status)) erro = 'etapa';
else if (g.precisaLink && !p.link) erro = 'link';
else if (g.precisaTexto && p.texto.length < 3) erro = 'texto';
else if (p.acao === 'jafeito' && !p.fim) erro = 'fim';
// Trava da prova (19/12/2026, linha de montagem; mapa do erro humano 18/12: "o sistema vê, a pessoa fecha sem fazer").
// Programei/Postei só com link do YouTube, Instagram ou TikTok; Feito só com link do arquivo; a equipe não cancela card.
else if ((['agendei', 'postei'].includes(p.acao) || (p.acao === 'jafeito' && p.fim === 'Postado')) && !ehPost(p.link)) erro = 'prova';
else if ((p.acao === 'feito' || (p.acao === 'jafeito' && p.fim === 'Feito')) && !/^https:\\/\\//.test(p.link || linkArq)) erro = 'prova';
else if (p.acao === 'jafeito' && p.fim === 'Cancelado' && r.papel !== 'diretor' && !teste) erro = 'cancelar';
else if (p.acao === 'prazo' && (!p.prazo || p.prazo < DateTime.now().setZone(Z).toISODate())) erro = 'prazo';
else if (p.acao === 'prazo' && p.prazo === prazoAntes) erro = 'nada';
else if (p.acao === 'conferido' && jaConferido) erro = 'conferido';
else if (p.acao === 'prazo' && postarEm && p.prazo > postarEm) erro = 'postar';
else if (p.acao === 'completar' && txt(cp['🏢 Escritório IA']) !== 'Falta informação') erro = 'etapa';
else if (p.acao === 'gravou' && !naoGravou) erro = 'etapa';
// Henrique 23/11/2026 (caso Valicir): "cliente ainda não gravou" não marca se o vigia de brutos viu vídeo novo desse cliente no Drive nos últimos 10 dias (diretoria passa por cima).
else if (p.acao === 'naogravou' && r.papel !== 'diretor' && !teste && brutos.length) erro = 'bruto_novo';
else if (p.acao === 'pegar' && !teste && (resp.length || !TIPOS_LIVRE.includes(txt(cp['Tipo'])))) erro = 'pego';
else if (p.acao === 'pegar' && !teste && abertos >= LIMITE) erro = 'limite';
else if (p.acao === 'passar' && (!alvo || (!teste && resp.length === 1 && resp[0] === alvo[0]))) erro = 'pessoa';
else if (!['naoemeu', 'travei'].includes(p.acao) && (BLOQUEIO[r.ficha] || []).includes(cid)) erro = 'bloqueio';
else if (p.acao === 'passar' && alvo && (BLOQUEIO[alvo[0]] || []).includes(cid)) erro = 'bloqueio';
const agora = DateTime.now().setZone(Z);
const linha = '[Painel ' + agora.toFormat('dd/MM HH:mm') + '] ' + (r.nome || '') + ' ' + (g ? g.verbo : '') + (p.texto ? ': ' + p.texto : '') + (p.link && ['revisao', 'completar'].includes(p.acao) ? ' (' + p.link + ')' : '')
  + (p.acao === 'completar' && p.anexos.length ? '\\nAnexos:\\n' + p.anexos.map(a => '- ' + a.nome + ': ' + a.link).join('\\n') : '');
// Notion aceita até 2000 caracteres por pedaço de texto: a Obs vai em pedaços.
const pedacos = s => (String(s).match(/[\\s\\S]{1,1990}/g) || ['']).slice(0, 10).map(x => ({ type: 'text', text: { content: x } }));
const obsAntiga = txt(cp['Obs']);
const quadroId = p.acao === 'apagar' ? ((obsAntigaQ => (obsAntigaQ.match(/Pedido criado no quadro[^:]*: *\\S*?([0-9a-f]{32})/) || [])[1] || '')(txt(cp['Obs']))) : '';
const props = g ? { 'Status': { select: { name: g.para || status } }, 'Obs': { rich_text: pedacos(linha + (obsAntiga ? '\\n' + obsAntiga : '')) } } : {};
if (p.acao === 'revisao') props['Link do arquivo'] = { url: p.link };
if ((p.acao === 'feito' || (p.acao === 'jafeito' && p.fim === 'Feito')) && p.link && !linkArq) props['Link do arquivo'] = { url: p.link };
if (p.acao === 'agendei' || p.acao === 'postei') props['Link da postagem'] = { url: p.link };
if ((p.acao === 'postei' && !confere) || (p.acao === 'jafeito' && p.fim === 'Postado')) props['Postado em'] = { date: { start: agora.toISODate() } };
if (p.acao === 'jafeito' && p.link) props['Link da postagem'] = { url: p.link };
if ((p.acao === 'feito' || (p.acao === 'jafeito' && p.fim === 'Feito')) && !((cp['Concluído em'] || {}).date || {}).start) props['Concluído em'] = { date: { start: agora.toISODate() } };
// Não é comigo: tira só o nome de quem apertou; o card fica com os outros ou cai em "Sem responsável".
if (p.acao === 'naoemeu' && !teste) props['Responsável'] = { relation: resp.filter(x => x !== r.ficha).map(id => ({ id })) };
if (p.acao === 'pegar' && !teste) props['Responsável'] = { relation: [{ id: r.ficha }] };
// Teste só ganha a linha no histórico: trocar o Responsável jogaria o card TESTE na fila real de alguém.
if (p.acao === 'passar' && alvo && !teste) {
  props['Responsável'] = { relation: [{ id: alvo[0] }] };
  props['🏢 Escritório IA'] = p.para === 'escritorio' ? { select: { name: 'Na fila' } } : { select: null };
}
if (p.acao === 'prazo') props['Prazo'] = { date: { start: p.prazo } };
if (p.acao === 'conferido' || p.acao === 'aprovar') props['✔️ Conferido pela equipe'] = { checkbox: true };
const VIDEO = ['Vídeo longo', 'Shorts', 'Podcast'].includes(txt(cp['Tipo']));
if (p.acao === 'ajustemaq' && !teste) {
  props['Responsável'] = { relation: [{ id: QUEM.escritorio[0] }] };
  props['🏢 Escritório IA'] = { select: { name: VIDEO && p.link ? 'Foi para outra máquina' : 'Na fila' } };
}
if (p.acao === 'completar') props['🏢 Escritório IA'] = teste ? { select: null } : { select: { name: 'Na fila' } };
if (p.acao === 'completar' && !teste) props['Responsável'] = { relation: [{ id: QUEM.escritorio[0] }] };
let aviso = '';
// Quem revisa (04/12/2026, diretoria): a revisão é do Daniel e do Ismael. Mesma regra da aba Revisão do painel (revisorDe):
// quem fez não revisa a própria peça; pacote semanal e página = Ismael; vídeo e arte = Daniel; o resto divide por cliente (soma dos caracteres do id, par = Daniel).
const REV_DANIEL = ['Vídeo longo', 'Shorts', 'Podcast', 'Carrossel', 'Thumbnail', 'Arte', 'Banner'];
// Saída do Daniel (Henrique, 11/12/2026): a revisão é do Ismael; a Revisão IA julga antes e ele só vê a exceção.
const revisa = QUEM.ismael;
if (p.acao === 'revisao' && !teste) props['Revisor'] = { relation: [{ id: revisa[0] }] };
if (p.acao === 'revisao') aviso = '🎬 **' + titulo + '** foi para revisão (feito por ' + r.nome + '). <@' + revisa[2] + '>, está na sua fila de Revisão do painel.' + (p.texto ? '\\n> ' + p.texto : '');
if (p.acao === 'passar' && alvo) aviso = '📌 **' + titulo + '** passou para ' + (alvo[2] ? '<@' + alvo[2] + '>' : 'o Escritório (máquinas)') + ' (por ' + r.nome + ').' + (p.texto ? '\\n> ' + p.texto : '');
if (p.acao === 'naoemeu') aviso = '↩️ **' + titulo + '** voltou: ' + r.nome + ' disse que não é com ele(a). <@1410287139169763471> <@1490768736876237082>, passem para alguém pelo painel.\\n> ' + p.texto;
if (p.acao === 'jafeito') aviso = '✅ **' + titulo + '** marcado como ' + (p.fim === 'Cancelado' ? 'cancelado' : p.fim === 'Feito' ? 'feito (não vai ao ar)' : 'já postado') + ' por ' + r.nome + '.\\n> ' + p.texto;
if (p.acao === 'pegar') aviso = '🙋 **' + titulo + '** foi pego por ' + r.nome + ' na Fila de demandas.';
const editores = Object.values(QUEM).filter(q => q[2] && resp.includes(q[0]));
if (p.acao === 'naogravou') aviso = '⏸️ **' + titulo + '**: cliente ainda não gravou (marcado por ' + r.nome + '). Saiu da fila de edição e está em Aguardando cliente.' + (p.texto ? '\\n> ' + p.texto : '');
if (p.acao === 'gravou') aviso = '▶️ **' + titulo + '** voltou para a fila: o cliente mandou o material (por ' + r.nome + ').' + (editores.length ? ' ' + editores.map(q => '<@' + q[2] + '>').join(' ') + ', está em A fazer no painel.' : '') + (p.texto ? '\\n> ' + p.texto : '');
if (confere) aviso = '🔎 **' + titulo + '** foi ' + (p.acao === 'postei' ? 'postado' : 'agendado') + ' por ' + r.nome + '. <@1410287139169763471>, confira título, legenda e descrição e marquem Postei no painel: ' + p.link;
// Guardião do cliente (campo 🛡️ Guardião da ficha); sem guardião, o Rômulo.
const DISC = Object.fromEntries(Object.values(QUEM).filter(q => q[2]).map(q => [q[0], q[2]])); DISC['3ea98c0cdde081299709cf901fac7275'] = '1490768736876237082';
const fichaCli = $('Ficha do cliente').first().json || {};
const fp = fichaCli.properties || {};
const guard = ((fp['🛡️ Guardião'] || {}).relation || []).map(x => DISC[sem(x.id)]).filter(Boolean);
// Vazio: Rômulo (guardião de todos).
const focoCli = String(((fp['⭐ Foco até'] || {}).date || {}).start || '').slice(0, 10) >= agora.toISODate();
const faixaCli = String(((fp['Faixa'] || {}).formula || {}).string || txt(fp['Faixa base']) || '').replace(/[^ABC]/g, '').slice(0, 1);
const guardioes = guard.length ? guard : ['1490768736876237082'];
if (p.acao === 'travei') aviso = '🚧 **' + titulo + '** travou com ' + r.nome + '. ' + guardioes.map(i => '<@' + i + '>').join(' ') + ', destrave hoje (o card continua com quem está).\\n> ' + p.texto + (card.url ? '\\n' + card.url : '');
// Prazo mudado por outra pessoa: quem está no card é marcado no #dia-a-dia.
const outrosResp = editores.filter(q => q[0] !== r.ficha);
if (p.acao === 'prazo' && outrosResp.length) aviso = '📅 **' + titulo + '**: ' + r.nome + ' mudou o prazo de ' + dm(prazoAntes) + ' para ' + DateTime.fromISO(p.prazo).setLocale('pt-BR').toFormat('ccc, dd/MM') + '. ' + outrosResp.map(q => '<@' + q[2] + '>').join(' ') + ', o card já está com a data nova.' + (p.texto ? '\\n> ' + p.texto : '');
if (p.acao === 'ajustemaq') aviso = '🤖 **' + titulo + '** voltou para a máquina refazer (pedido de ' + r.nome + ').\\n> ' + p.texto;
if (p.acao === 'ajuste') aviso = '🔁 **' + titulo + '** voltou para ajuste. O pedido está no card e no topo da fila de quem fez.';
let criarBody = '';
if (criar && !erro) {
  const tituloN = (teste ? 'TESTE PAINEL | ' : '') + nomeCli.toUpperCase() + ' | ' + p.nome.toUpperCase();
  const pr = { 'Entrega': { title: [{ type: 'text', text: { content: tituloN } }] }, 'Cliente': { relation: [{ id: p.cliente }] }, 'Tipo': { select: { name: p.tipo } },
    'Status': { select: { name: 'A fazer' } }, 'Origem': { select: { name: 'Extra' } }, 'Prazo': { date: { start: p.prazo } }, 'Prioridade': { select: { name: p.urgente ? 'Urgente' : 'Normal' } },
    'Obs': { rich_text: pedacos('[Painel ' + agora.toFormat('dd/MM HH:mm') + '] ' + r.nome + ' criou pela Nova demanda para ' + (p.para === 'eu' ? 'si mesmo(a)' : paraQuem[1]) + (p.texto ? ': ' + p.texto : '') + (p.link ? ' (' + p.link + ')' : '')) } };
  if (p.link) pr['Link do arquivo'] = { url: p.link };
  if (!teste) { pr['Responsável'] = { relation: [{ id: paraQuem[0] }] }; pr['✍️ Criada por'] = { relation: [{ id: r.ficha }] }; }
  criarBody = JSON.stringify({ parent: { database_id: '74b3076a325749e3bac4ba6659215e48' }, properties: pr });
  if (p.para !== 'eu' && paraQuem[2]) aviso = '🆕 **' + tituloN + '**: nova demanda de ' + r.nome + ' para <@' + paraQuem[2] + '>, prazo ' + DateTime.fromISO(p.prazo).setLocale('pt-BR').toFormat('ccc, dd/MM') + (p.urgente ? ' (urgente)' : '') + '. Está na fila do painel.' + (p.texto ? '\\n> ' + p.texto : '');
}
return [{ json: { ok: !erro, cardId: card.id || '', avisar: !!aviso && !teste, criar, criarBody,
  body: JSON.stringify(p.acao === 'apagar' ? { properties: { 'Obs': props['Obs'] }, archived: true } : { properties: props }), apagar: p.acao === 'apagar', quadroId,
  discord: JSON.stringify({ content: (aviso + '\\n— Érica, time de suporte, Grupo Euforia').slice(0, 1990), allowed_mentions: { users: criar ? [paraQuem && paraQuem[2]].filter(Boolean) : p.acao === 'travei' ? guardioes : confere ? ['1410287139169763471'] : p.acao === 'naoemeu' ? ['1410287139169763471', '1490768736876237082'] : ['jafeito', 'pegar', 'naogravou'].includes(p.acao) ? [] : p.acao === 'gravou' ? editores.map(q => q[2]) : p.acao === 'prazo' ? outrosResp.map(q => q[2]) : p.acao === 'revisao' ? [revisa[2]] : [p.acao === 'passar' ? (alvo && alvo[2]) || '' : '1490768736876237082'].filter(Boolean) } }),
  resposta: erro ? { ok: false, motivo: erro, status } : { ok: true, status: criar ? 'A fazer' : g.para } } }];
` } } });

const podeSeguir = ifElse({ version: 2.2, config: { name: 'Botão válido?', parameters: { conditions: {
  options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $json.ok }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
  combinator: 'and' } } } });

const atualizar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Atualizar card no Entregas', credentials: NOTION, parameters: {
  method: 'PATCH', url: '=https://api.notion.com/v1/pages/{{ $("Validar botão").first().json.cardId }}', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: NOTION_HDR, sendBody: true, specifyBody: 'json', jsonBody: '={{ $("Validar botão").first().json.body }}', options: {} } } });

const ehCriar = ifElse({ version: 2.2, config: { name: 'É nova demanda?', parameters: { conditions: {
  options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $("Validar botão").first().json.criar }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
  combinator: 'and' } } } });

const criarCard = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Criar demanda no Entregas', credentials: NOTION, parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/pages', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: NOTION_HDR, sendBody: true, specifyBody: 'json', jsonBody: '={{ $("Validar botão").first().json.criarBody }}', options: {} } } });

// 20/11/2026 (Rômulo): o painel lê a cópia notion_cache, que só se atualiza a cada 2 min. Sem isto, o card voltava para a
// etapa antiga logo depois do botão (a página recarrega na hora). Agora o card que o Notion devolveu vai direto para a cópia,
// com fixo_ate de 3 min para a leitura do Notion (índice atrasado alguns segundos) não desfazer. Se falhar, segue igual.
const SQL_COPIA = `INSERT INTO notion_cache (db, id, props, criado, editado, arquivado, visto_em, fixo_ate)
SELECT 'entregas', replace($1, '-', ''), $2::jsonb, $3::timestamptz, $4::timestamptz, $5::boolean, now(), now() + interval '3 minutes'
WHERE $1 <> '' AND replace($6, '-', '') = '74b3076a325749e3bac4ba6659215e48'
ON CONFLICT (db, id) DO UPDATE SET
  props = CASE WHEN notion_cache.editado IS NULL OR EXCLUDED.editado >= notion_cache.editado THEN EXCLUDED.props ELSE notion_cache.props END,
  arquivado = CASE WHEN notion_cache.editado IS NULL OR EXCLUDED.editado >= notion_cache.editado THEN EXCLUDED.arquivado ELSE notion_cache.arquivado END,
  editado = GREATEST(notion_cache.editado, EXCLUDED.editado), visto_em = now(), fixo_ate = EXCLUDED.fixo_ate
RETURNING id;`;
const PARAM_COPIA = '={{ [ String($json.id || ""), JSON.stringify($json.properties || {}), $json.created_time || null, $json.last_edited_time || null, !!($json.archived || $json.in_trash), String(($json.parent || {}).database_id || "") ] }}';
const copiaCard = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Gravar card na cópia', credentials: PG, onError: 'continueRegularOutput', alwaysOutputData: true, executeOnce: true, parameters: {
  operation: 'executeQuery', query: SQL_COPIA, options: { queryReplacement: PARAM_COPIA } } } });
const copiaNova = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Gravar nova demanda na cópia', credentials: PG, onError: 'continueRegularOutput', alwaysOutputData: true, executeOnce: true, parameters: {
  operation: 'executeQuery', query: SQL_COPIA, options: { queryReplacement: PARAM_COPIA } } } });

const ehApagar = ifElse({ version: 2.2, config: { name: 'Foi apagar?', parameters: { conditions: {
  options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $("Validar botão").first().json.apagar }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
  combinator: 'and' } } } });

// Pedido que já tinha ido para o quadro de uma máquina (longos, shorts, carrosséis) também sai de lá, para a máquina não fazer.
const apagarQuadro = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Apagar pedido no quadro da máquina', credentials: NOTION, onError: 'continueRegularOutput', alwaysOutputData: true, parameters: {
  method: 'PATCH', url: '=https://api.notion.com/v1/pages/{{ $("Validar botão").first().json.quadroId || "00000000000000000000000000000000" }}', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: NOTION_HDR, sendBody: true, specifyBody: 'json', jsonBody: '{"archived":true}', options: {} } } });

const confirmarApagar = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Confirmar apagado', parameters: {
  respondWith: 'json', responseBody: '={{ JSON.stringify($("Validar botão").first().json.resposta) }}', options: {} } } });

const precisaAviso = ifElse({ version: 2.2, config: { name: 'Precisa de aviso?', parameters: { conditions: {
  options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $("Validar botão").first().json.avisar }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
  combinator: 'and' } } } });

const avisar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Avisar no #dia-a-dia', credentials: DISCORD, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: 'https://discord.com/api/v10/channels/1556642691410956339/messages', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendBody: true, specifyBody: 'json', jsonBody: '={{ $("Validar botão").first().json.discord }}', options: {} } } });

const confirmar = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Confirmar', parameters: {
  respondWith: 'json', responseBody: '={{ JSON.stringify($("Validar botão").first().json.resposta) }}', options: {} } } });

const confirmarSemAviso = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Confirmar sem aviso', parameters: {
  respondWith: 'json', responseBody: '={{ JSON.stringify($("Validar botão").first().json.resposta) }}', options: {} } } });

const recusar = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Recusar', parameters: {
  respondWith: 'json', responseBody: '={{ JSON.stringify($json.resposta) }}', options: {} } } });

const nota = sticky('## Painel da equipe · botões (V1)\nComecei (A fazer → Fazendo), Mandar para revisão (link obrigatório → Em revisão + Link do arquivo + aviso a quem revisa: Daniel ou Ismael pela regra do card, desde 04/12/2026), Revisado (botão Aprovar; Em revisão → Aguardando cliente + ✔️ Conferido, a peça aparece para o cliente no portal), Pedir ajuste à mão (→ Ajustes com quem fez) ou à máquina (acao ajustemaq: → Ajustes, Responsável Escritório, 🏢 Na fila; vídeo de máquina fica \'Foi para outra máquina\' porque o painel já mandou o ajuste ao quadro de Longos/Shorts), Pedir ajuste (texto obrigatório → Ajustes), Agendei / Postei (link obrigatório → Agendado / Postado + Link da postagem), Passar para (Ismael, Rômulo e diretoria trocam o Responsável para Victor, Daniel, Ismael, Rômulo ou Escritório; aviso no #dia-a-dia marcando a pessoa), Não é comigo (quem é Responsável sai do card, motivo obrigatório, aviso ao Ismael e Rômulo), Já foi feito (Responsável marca Postado, Feito ou Cancelado, motivo obrigatório), Feito (05/11/2026: o que não vai ao ar, como roteiro, página e apresentação; de Em revisão, Aguardando cliente ou Aprovado → Feito, grava Concluído em; quem posta ou o Responsável), Pegar (Fila de demandas: card sem Responsável de edição vira da pessoa; limite de 8 em produção), Apagar (quem pediu pelo painel ou a diretoria: card vai para a lixeira do Notion com a linha no histórico; o pedido no quadro da máquina também), Completar pedido (card que a Máquina do Escritório devolveu com 🏢 Escritório IA = Falta informação: texto obrigatório, links e anexos na Obs, volta para Escritório + Na fila), Cliente ainda não gravou (A fazer, Fazendo ou Ajustes → Aguardando cliente; desde 23/11 recusado com motivo bruto_novo se o Vigia de brutos viu vídeo novo do cliente no Drive nos últimos 10 dias; o Responsável fica no card; aviso no #dia-a-dia) Cliente mandou o material (volta para A fazer e marca os editores do card) Nova demanda (acao criar, 04/11/2026: qualquer pessoa com ficha cria card A fazer para si ou para Victor, Daniel, Ismael ou Rômulo; cliente, nome, tipo e prazo obrigatórios; grava ✍️ Criada por + Responsável; avisa no #dia-a-dia só quando é para outra pessoa) e Mudar prazo (05/11/2026: Ismael, Daniel, Rômulo e diretoria, papéis revisor, conferente, calls e diretor; qualquer card aberto; data de hoje em diante e nunca depois do Vai ao ar; motivo opcional; avisa no #dia-a-dia quem está no card, se não for quem mudou) e Conferido (05/11/2026: só Ismael e Daniel, card em Aguardando cliente; marca ✔️ Conferido pela equipe e a peça passa a aparecer para o cliente aprovar no portal; sem aviso no Discord) e Travei (texto obrigatório, status não muda, chama no #dia-a-dia o guardião do cliente, campo 🛡️ Guardião da ficha; vazio = Rômulo).\nSó o Responsável mexe no próprio card; revisão é do Daniel e do Ismael desde 04/12/2026: quem fez não revisa; pacote e página = Ismael; vídeo e arte = Daniel; o resto divide por cliente; postagem de revisor, calls e produção (Victor e Daniel). O que o Victor agenda ou posta fica em Agendado e avisa o Daniel e o Ismael; um dos dois confere e marca Postado. Victor não pega nem recebe card da Ana Mangia nem da Além do CNPJ (BLOQUEIO). Toda ação vira uma linha [Painel dd/mm] no topo da Obs. Teste só mexe em cards "TESTE PAINEL" e não avisa no Discord.', [], { color: 4 });

export default workflow('painel-acao', 'Painel | Botões da equipe (V1)')
  .add(pedir).to(ler).to(acesso).to(cardNode).to(abertosNode).to(fichaNode).to(brutosNode).to(validar)
  .to(podeSeguir
    .onTrue(ehCriar
      .onTrue(criarCard.to(copiaNova).to(precisaAviso))
      .onFalse(atualizar.to(copiaCard).to(ehApagar
        .onTrue(apagarQuadro.to(confirmarApagar))
        .onFalse(precisaAviso.onTrue(avisar.to(confirmar)).onFalse(confirmarSemAviso)))))
    .onFalse(recusar))
  .add(nota);
