import { workflow, node, trigger, ifElse, sticky } from '@n8n/workflow-sdk';

// 04/12/2026 (Henrique): calendário de entregas no painel. Pacote semanal = 48h antes do longo (sáb/dom caem na sexta).
// listar: devolve os cards de pacote que já existem no Entregas (o previsto a página calcula pela Grade).
// criar (botão "Criar pacote"): abre o card PACOTE SEMANAL (se ainda não existe) e pede a montagem ao Claude completo da Isa
// pelo "Isa | Ações do escritório" (ação claude_completo), o mesmo caminho da produção direta do Flau IA.
const ORIGENS = 'https://lp.grupoeuforia.tech,https://grupoeuforia.com.br,https://www.grupoeuforia.com.br';
const NOTION = { httpHeaderAuth: { id: 'VYOze6gUMvjy3QXF', name: 'Notion Euforia' } };
const NOTION_HDR = { parameters: [{ name: 'Notion-Version', value: '2022-06-28' }] };
const ACESSO = { __rl: true, mode: 'id', value: 'ilXDZWGAcOjoajx7', cachedResultName: 'Painel equipe · acesso' };
const CACHE = { __rl: true, mode: 'id', value: 'MsQKViah1gK8oetH', cachedResultName: 'Cache | Consultar como Notion (V1)' };
const ISA = { __rl: true, mode: 'id', value: 'Sb7JPe6qhDOItUDR', cachedResultName: 'Isa | Ações do escritório (V1)' };
const SCHEMA = [
  { id: 'db', displayName: 'db', required: false, defaultMatch: false, display: true, canBeUsedToMatch: true, type: 'string' },
  { id: 'consulta', displayName: 'consulta', required: false, defaultMatch: false, display: true, canBeUsedToMatch: true, type: 'string' },
  { id: 'forcar', displayName: 'forcar', required: false, defaultMatch: false, display: true, canBeUsedToMatch: true, type: 'string' }];
const SCHEMA_ISA = [
  { id: 'acao', displayName: 'acao', required: false, defaultMatch: false, display: true, canBeUsedToMatch: true, type: 'string' },
  { id: 'dados', displayName: 'dados', required: false, defaultMatch: false, display: true, canBeUsedToMatch: true, type: 'string' },
  { id: 'pedido_id', displayName: 'pedido_id', required: false, defaultMatch: false, display: true, canBeUsedToMatch: true, type: 'number' }];

const pedir = trigger({ type: 'n8n-nodes-base.webhook', version: 2.1, config: { name: 'Entregas do painel', parameters: {
  httpMethod: 'POST', path: 'euforia-painel-entregas', responseMode: 'responseNode', options: { allowedOrigins: ORIGENS } } } });

const ler = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler pedido', parameters: { jsCode: `const b = ($input.first().json.body) || {};
const u = String(b.u || '').toLowerCase();
const id = v => { const s = String(v || '').replace(/-/g, '').toLowerCase(); return /^[0-9a-f]{32}$/.test(s) ? s : ''; };
return [{ json: { u: /^[0-9a-f]{24}$/.test(u) ? u : 'x', pin: String(b.pin || '').replace(/[^0-9]/g, '').slice(0, 6),
  acao: b.acao === 'criar' ? 'criar' : 'listar', cliente: id(b.cliente),
  postar: /^\\d{4}-\\d{2}-\\d{2}$/.test(String(b.postar || '')) ? String(b.postar) : '' } }];
` } } });

const acesso = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Achar pessoa', alwaysOutputData: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: ACESSO, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'token', condition: 'eq', keyValue: '={{ $json.u }}' }] }, limit: 1 } } });

const validar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Validar acesso', parameters: { jsCode: `const p = $('Ler pedido').first().json;
const r = $input.first().json || {};
let ok = !!r.token && r.token === p.u && r.ativo === true && String(r.pin) === p.pin;
const hoje = DateTime.now().setZone('America/Recife');
let motivo = ok ? '' : 'acesso';
// Criar pacote: Ismael/Daniel (revisor, conferente), Rômulo/Lorena (calls) e a diretoria. Longo de hoje até 14 dias.
if (ok && p.acao === 'criar') {
  // 04/12 (Henrique): liberado para a diretoria e os meninos (revisor, conferente, calls).
  if (!['revisor', 'conferente', 'calls', 'diretor'].includes(r.papel)) motivo = 'papel';
  else if (!p.cliente || !p.postar) motivo = 'campos';
  else if (p.postar < hoje.toISODate() || p.postar > hoje.plus({ days: 14 }).toISODate()) motivo = 'data';
  if (motivo) ok = false;
}
const desde = hoje.minus({ days: 21 }).toISODate(), ate = hoje.plus({ days: 38 }).toISODate();
const filtro = r.papel === 'teste'
  ? { and: [{ property: 'Entrega', title: { contains: 'TESTE PAINEL' } }, { property: 'Entrega', title: { contains: 'PACOTE' } }] }
  : { and: [{ property: 'Entrega', title: { contains: 'PACOTE' } }, { property: 'Entrega', title: { does_not_contain: 'TESTE' } },
      { property: 'Postar em', date: { on_or_after: desde } }, { property: 'Postar em', date: { on_or_before: ate } }] };
return [{ json: { ok, acao: p.acao, nome: r.nome || '', papel: r.papel || '', consulta: JSON.stringify({ filter: filtro, sorts: [{ property: 'Postar em', direction: 'ascending' }], page_size: 100 }),
  resposta: { ok: false, motivo } } }];
` } } });

const podeSeguir = ifElse({ version: 2.2, config: { name: 'Acesso válido?', parameters: { conditions: {
  options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $json.ok }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
  combinator: 'and' } } } });

const ehCriar = ifElse({ version: 2.2, config: { name: 'Criar pacote?', parameters: { conditions: {
  options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $json.acao }}', rightValue: 'criar', operator: { type: 'string', operation: 'equals' } }],
  combinator: 'and' } } } });

const pacotes = node({ type: 'n8n-nodes-base.executeWorkflow', version: 1.3, config: { name: 'Cards de pacote', executeOnce: true, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  source: 'database', workflowId: CACHE, mode: 'once', options: { waitForSubWorkflow: true },
  workflowInputs: { mappingMode: 'defineBelow', value: { db: 'entregas', consulta: '={{ $json.consulta }}', forcar: '' }, matchingColumns: [], schema: SCHEMA } } } });

const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar entregas', parameters: { jsCode: `const sem = id => String(id || '').replace(/-/g, '');
const txt = v => { if (!v) return ''; const a = v.title || v.rich_text; if (a) return a.map(t => t.plain_text).join('').trim(); if (v.select) return v.select.name; if (v.date) return v.date.start; if (v.url !== undefined) return v.url || ''; return ''; };
const EQUIPE = { '3ea98c0cdde08182a952f3d9a5b73575': 'Victor', '3ea98c0cdde08163bd16f0213b098cb5': 'Lorena', '3ea98c0cdde0817e87aee637a96d4fd1': 'Daniel', '3ea98c0cdde0812d9cb4c41ce70df4ae': 'Ismael', '3ea98c0cdde081299709cf901fac7275': 'Rômulo', '3ea98c0cdde0812bba06cba7e4261426': 'Escritório' };
const pacotes = [], envios = [];
for (const it of $('Cards de pacote').all()) for (const p of (it.json.results || [])) {
  const pr = p.properties || {};
  const titulo = txt(pr['Entrega']), obs = txt(pr['Obs']);
  const envio = /ENVIAR PACOTE/i.test(titulo);
  if (!envio && !/PACOTE SEMANAL/i.test(titulo)) continue;
  const status = txt(pr['Status']);
  if (status === 'Cancelado') continue;
  const linhas = obs.split('\\n');
  const ordem = q => (m => m ? m[2] + m[1] + (m[3] || '') : '')(String(q).match(/(\\d\\d)\\/(\\d\\d)\\s*(\\d\\d:\\d\\d)?/));
  const conf = linhas.map(l => l.match(/\\[Maestro ([^\\]]+)\\]\\s*(?:OK\\s*)?(\\d+)\\s*\\/\\s*(\\d+)(?:[^\\n]*?falta:\\s*(.*))?/i)).filter(Boolean).sort((a, b) => ordem(b[1]).localeCompare(ordem(a[1])))[0] || null;
  const pediu = obs.match(/\\[Painel (\\d\\d\\/\\d\\d \\d\\d:\\d\\d)\\] ([^\\n]*?) pediu a montagem/) || [];
  const pasta = (obs.match(/Pasta do pacote:\\s*(https:\\/\\/\\S+)/) || [])[1] || '';
  const item = { id: sem(p.id), cliente: sem((((pr['Cliente'] || {}).relation || [])[0] || {}).id), clienteNome: titulo.split('|')[0].trim(),
    titulo, status, postar: txt(pr['Postar em']).slice(0, 10), prazo: txt(pr['Prazo']).slice(0, 10),
    resp: ((pr['Responsável'] || {}).relation || []).map(r => EQUIPE[sem(r.id)] || 'Outro'),
    link: pasta || txt(pr['Link do arquivo']), pedido: pediu[1] ? pediu[2] + ' · ' + pediu[1] : '' };
  if (envio) envios.push(item);
  else pacotes.push(Object.assign(item, conf ? { feito: Number(conf[2]), total: Number(conf[3]), falta: (conf[4] || '').slice(0, 240), conferido: conf[1] } : {}));
}
return [{ json: { ok: true, pacotes, envios, podeCriar: ['revisor', 'conferente', 'calls', 'diretor'].includes($('Validar acesso').first().json.papel) } }];
` } } });

const devolver = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Devolver entregas', parameters: {
  respondWith: 'json', responseBody: '={{ JSON.stringify($json) }}', options: {} } } });

const fichaCliente = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Ficha do cliente', credentials: NOTION, onError: 'continueRegularOutput', alwaysOutputData: true, parameters: {
  method: 'GET', url: '=https://api.notion.com/v1/pages/{{ $("Ler pedido").first().json.cliente }}', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: NOTION_HDR, options: {} } } });

const jaExiste = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Pacote já aberto', credentials: NOTION, onError: 'continueRegularOutput', alwaysOutputData: true, parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/databases/74b3076a325749e3bac4ba6659215e48/query', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: NOTION_HDR, sendBody: true, specifyBody: 'json',
  jsonBody: '={{ JSON.stringify({ page_size: 20, filter: { and: [ { property: "Entrega", title: { contains: "PACOTE SEMANAL" } }, { property: "Cliente", relation: { contains: $("Ler pedido").first().json.cliente } }, { property: "Postar em", date: { equals: $("Ler pedido").first().json.postar } } ] } }) }}',
  options: {} } } });

const planejar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Planejar pacote', parameters: { jsCode: `const p = $('Ler pedido').first().json, v = $('Validar acesso').first().json;
const ficha = $('Ficha do cliente').first().json || {};
const txt = x => { if (!x) return ''; const a = x.title || x.rich_text; if (a) return a.map(t => t.plain_text).join('').trim(); if (x.select) return x.select.name; return ''; };
const Z = 'America/Recife', agora = DateTime.now().setZone(Z);
const nome = txt((ficha.properties || {})['Cliente']);
if (!ficha.id || !nome) return [{ json: { seguir: false, resposta: { ok: false, motivo: 'cliente' } } }];
const SIGLA = ['', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'];
const dia = DateTime.fromISO(p.postar, { zone: Z });
let prazo = dia.minus({ days: 2 });
if (prazo.weekday === 6) prazo = prazo.minus({ days: 1 }); else if (prazo.weekday === 7) prazo = prazo.minus({ days: 2 });
if (prazo < agora.startOf('day')) prazo = agora.startOf('day');
const longo = SIGLA[dia.weekday] + ' ' + dia.toFormat('dd/MM'), ate = SIGLA[prazo.weekday] + ' ' + prazo.toFormat('dd/MM');
const existentes = ($('Pacote já aberto').first().json.results || []).filter(c => txt((c.properties || {})['Status']) !== 'Cancelado');
const card = existentes[0] || null;
const obsAtual = card ? txt(card.properties['Obs']) : '';
// Trava: o mesmo pacote só pode ser pedido de novo depois de 3 horas; pacote pronto não volta para a máquina.
const ult = obsAtual.match(/\\[Painel (\\d\\d)\\/(\\d\\d) (\\d\\d):(\\d\\d)\\] [^\\n]*pediu a montagem/) || [];
if (ult[1]) { const t = DateTime.fromObject({ year: agora.year, month: Number(ult[2]), day: Number(ult[1]), hour: Number(ult[3]), minute: Number(ult[4]) }, { zone: Z });
  if (agora.diff(t, 'hours').hours < 3) return [{ json: { seguir: false, resposta: { ok: false, motivo: 'ja_pedido' } } }]; }
if (card && ['Feito', 'Postado', 'Em revisão', 'Aprovado', 'Agendado'].includes(txt(card.properties['Status']))) return [{ json: { seguir: false, resposta: { ok: false, motivo: 'pronto' } } }];
const linha = '[Painel ' + agora.toFormat('dd/MM HH:mm') + '] ' + v.nome + ' pediu a montagem do pacote pelo Calendário de entregas.';
const titulo = (nome.toUpperCase() + ' | PACOTE SEMANAL · ' + longo).slice(0, 200);
const obsNova = (linha + '\\n' + (obsAtual || 'Aberto pelo botão Criar pacote do painel. Longo vai ao ar ' + longo + '. Pacote: longo, thumb, SEO, 3 shorts com capa, carrossel, story de divulgação e textos do IG, tudo na pasta até ' + ate + ' (48h antes).')).slice(0, 1990);
const props = {
  'Entrega': { title: [{ text: { content: titulo } }] }, 'Tipo': { select: { name: 'Outro' } }, 'Status': { select: { name: 'A fazer' } },
  'Origem': { select: { name: 'Pacote semanal' } }, 'Prioridade': { select: { name: 'Alta' } },
  'Postar em': { date: { start: p.postar } }, 'Prazo': { date: { start: prazo.toISODate() } },
  'Responsável': { relation: [{ id: '3ea98c0c-dde0-812b-ba06-cba7e4261426' }] }, '🏢 Escritório IA': { select: { name: 'Foi para outra máquina' } },
  'Cliente': { relation: [{ id: ficha.id }] }, 'Obs': { rich_text: [{ text: { content: obsNova } }] } };
return [{ json: { seguir: true, existe: !!card, cardId: card ? card.id : '', nome, titulo, longo, ate,
  criar: JSON.stringify({ parent: { database_id: '74b3076a325749e3bac4ba6659215e48' }, properties: props }),
  ajustar: JSON.stringify({ properties: { 'Obs': props['Obs'] } }) } }];
` } } });

const seguir = ifElse({ version: 2.2, config: { name: 'Pode montar?', parameters: { conditions: {
  options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $json.seguir }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
  combinator: 'and' } } } });

const existe = ifElse({ version: 2.2, config: { name: 'Card já existe?', parameters: { conditions: {
  options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $json.existe }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
  combinator: 'and' } } } });

const criarCard = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Abrir card do pacote', credentials: NOTION, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/pages', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: NOTION_HDR, sendBody: true, specifyBody: 'json', jsonBody: '={{ $json.criar }}', options: {} } } });

const anotarCard = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Anotar no card', credentials: NOTION, onError: 'continueRegularOutput', parameters: {
  method: 'PATCH', url: '=https://api.notion.com/v1/pages/{{ $json.cardId }}', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: NOTION_HDR, sendBody: true, specifyBody: 'json', jsonBody: '={{ $json.ajustar }}', options: {} } } });

const pedidoIsa = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar pedido à Isa', parameters: { jsCode: `const pl = $('Planejar pacote').first().json, v = $('Validar acesso').first().json;
const c = $input.first().json || {};
if (c.object !== 'page') return [{ json: { pedir: false, resposta: { ok: false, motivo: 'notion' } } }];
const texto = [
  'MONTAR O PACOTE SEMANAL. Cliente: ' + pl.nome + '. O longo vai ao ar ' + pl.longo + '; a pasta tem que estar completa até ' + pl.ate + ' (48h antes).',
  'Pedido de ' + v.nome + ' pelo botão Criar pacote do Calendário de entregas do painel.',
  'Card do pacote no Entregas: ' + (c.url || ''),
  '',
  'O que fazer: siga pacote/TAREFA.md do repositório eufvideos-lab/euforia-shorts-ia (se não estiver na main, use a branch claude/project-thread-s9c5ll) SÓ para este card: crie a pasta do pacote, ponha o link no card, peça às máquinas as peças que faltam (longo, thumb, SEO, 3 shorts com capa, carrossel, story de divulgação, textos do IG com as datas da Grade) e faça a conferência ([Maestro dd/MM HH:mm] OK n/N falta: ... no Obs).',
  '',
  'REGRAS (valem acima de qualquer outra coisa)',
  '1. Só produzir. É PROIBIDO mandar mensagem a cliente ou em grupo de cliente, prometer data, postar ou publicar.',
  '2. Pacote completo: card do pacote em Em revisão com Revisor Ismael (ele confere a pasta antes de ir ao cliente), como manda a seção Completo do TAREFA.md.',
  '3. Nenhum palavrão em nenhuma peça. Capricho: foto de ensaio em alta, recortada, rosto grande e centralizado; títulos em CAIXA ALTA; sem LinkedIn.',
  '4. Se faltar material bruto ou informação, não invente: anote no Obs do card como falta do cliente e siga com o resto.',
  '5. Nada de dinheiro, contrato ou jurídico.'
].join('\\n');
return [{ json: { pedir: true, card: c.url || '', dados: JSON.stringify({ texto }) } }];
` } } });

const vaiPedir = ifElse({ version: 2.2, config: { name: 'Card ok?', parameters: { conditions: {
  options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $json.pedir }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
  combinator: 'and' } } } });

const chamarIsa = node({ type: 'n8n-nodes-base.executeWorkflow', version: 1.3, config: { name: 'Pedir à Isa', onError: 'continueRegularOutput', alwaysOutputData: true, parameters: {
  source: 'database', workflowId: ISA, mode: 'once', options: { waitForSubWorkflow: true },
  workflowInputs: { mappingMode: 'defineBelow', value: { acao: 'claude_completo', dados: '={{ $json.dados }}' }, matchingColumns: [], schema: SCHEMA_ISA } } } });

const fim = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Resposta do criar', parameters: { jsCode: `const r = $input.first().json || {};
const card = $('Montar pedido à Isa').first().json.card;
return [{ json: { ok: true, card, montagem: r.ok ? 'pedida' : 'na_fila' } }];
` } } });

const devolverCriar = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Devolver criação', parameters: {
  respondWith: 'json', responseBody: '={{ JSON.stringify($json) }}', options: {} } } });

const recusarCriar = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Recusar criação', parameters: {
  respondWith: 'json', responseBody: '={{ JSON.stringify($json.resposta) }}', options: {} } } });

const recusarCard = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Recusar card', parameters: {
  respondWith: 'json', responseBody: '={{ JSON.stringify($json.resposta) }}', options: {} } } });

const recusar = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Recusar', parameters: {
  respondWith: 'json', responseBody: '={{ JSON.stringify($json.resposta) }}', options: {} } } });

const nota = sticky('## Painel da equipe · calendário de entregas (V1)\nPedido do Henrique (04/12/2026): calendário dos pacotes semanais, entregues 48h antes do longo (sábado e domingo caem na sexta, mesma regra do "Pacote | Abrir pacote semanal").\nlistar: a página calcula o previsto pela Grade; aqui só saem os cards "PACOTE SEMANAL" e "ENVIAR PACOTE DA SEMANA" (3 semanas atrás até 5 à frente), com etapa, progresso do maestro e a pasta. Leitura pela cópia no Postgres.\ncriar (botão "Criar pacote": diretoria e equipe (revisor, conferente, calls), no ar desde 04/12; longo de hoje até 14 dias): abre o card PACOTE SEMANAL se ainda não existe (ou anota no que existe) e pede a montagem ao Claude completo da Isa pelo "Isa | Ações do escritório" (claude_completo). Trava: o mesmo pacote só pode ser pedido de novo depois de 3 h; pacote pronto não volta. Nada vai ao cliente.', [], { color: 4 });

export default workflow('painel-entregas', 'Painel | Calendário de entregas (V1)')
  .add(pedir).to(ler).to(acesso).to(validar)
  .to(podeSeguir
    .onTrue(ehCriar
      .onTrue(fichaCliente.to(jaExiste).to(planejar).to(seguir
        .onTrue(existe
          .onTrue(anotarCard.to(pedidoIsa.to(vaiPedir.onTrue(chamarIsa.to(fim).to(devolverCriar)).onFalse(recusarCard))))
          .onFalse(criarCard.to(pedidoIsa)))
        .onFalse(recusarCriar)))
      .onFalse(pacotes.to(montar).to(devolver)))
    .onFalse(recusar))
  .add(nota);
