import { workflow, node, trigger, ifElse, sticky } from '@n8n/workflow-sdk';

// 04/12/2026 (Henrique): calendário de entregas no painel. Pacote semanal = 48h antes do longo (sáb/dom caem na sexta).
// A página calcula o previsto pela Grade; este fluxo só devolve os cards de pacote que já existem no Entregas.
const ORIGENS = 'https://lp.grupoeuforia.tech,https://grupoeuforia.com.br,https://www.grupoeuforia.com.br';
const ACESSO = { __rl: true, mode: 'id', value: 'ilXDZWGAcOjoajx7', cachedResultName: 'Painel equipe · acesso' };
const CACHE = { __rl: true, mode: 'id', value: 'MsQKViah1gK8oetH', cachedResultName: 'Cache | Consultar como Notion (V1)' };
const SCHEMA = [
  { id: 'db', displayName: 'db', required: false, defaultMatch: false, display: true, canBeUsedToMatch: true, type: 'string' },
  { id: 'consulta', displayName: 'consulta', required: false, defaultMatch: false, display: true, canBeUsedToMatch: true, type: 'string' },
  { id: 'forcar', displayName: 'forcar', required: false, defaultMatch: false, display: true, canBeUsedToMatch: true, type: 'string' }];

const pedir = trigger({ type: 'n8n-nodes-base.webhook', version: 2.1, config: { name: 'Entregas do painel', parameters: {
  httpMethod: 'POST', path: 'euforia-painel-entregas', responseMode: 'responseNode', options: { allowedOrigins: ORIGENS } } } });

const ler = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler pedido', parameters: { jsCode: `const b = ($input.first().json.body) || {};
const u = String(b.u || '').toLowerCase();
return [{ json: { u: /^[0-9a-f]{24}$/.test(u) ? u : 'x', pin: String(b.pin || '').replace(/[^0-9]/g, '').slice(0, 6) } }];
` } } });

const acesso = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Achar pessoa', alwaysOutputData: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: ACESSO, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'token', condition: 'eq', keyValue: '={{ $json.u }}' }] }, limit: 1 } } });

const validar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Validar acesso', parameters: { jsCode: `const p = $('Ler pedido').first().json;
const r = $input.first().json || {};
const ok = !!r.token && r.token === p.u && r.ativo === true && String(r.pin) === p.pin;
const hoje = DateTime.now().setZone('America/Recife');
const desde = hoje.minus({ days: 21 }).toISODate(), ate = hoje.plus({ days: 38 }).toISODate();
const filtro = r.papel === 'teste'
  ? { and: [{ property: 'Entrega', title: { contains: 'TESTE PAINEL' } }, { property: 'Entrega', title: { contains: 'PACOTE' } }] }
  : { and: [{ property: 'Entrega', title: { contains: 'PACOTE' } }, { property: 'Entrega', title: { does_not_contain: 'TESTE' } },
      { property: 'Postar em', date: { on_or_after: desde } }, { property: 'Postar em', date: { on_or_before: ate } }] };
return [{ json: { ok, papel: r.papel || '', consulta: JSON.stringify({ filter: filtro, sorts: [{ property: 'Postar em', direction: 'ascending' }], page_size: 100 }),
  resposta: { ok: false, motivo: 'acesso' } } }];
` } } });

const podeSeguir = ifElse({ version: 2.2, config: { name: 'Acesso válido?', parameters: { conditions: {
  options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $json.ok }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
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
  const pasta = (obs.match(/Pasta do pacote:\\s*(https:\\/\\/\\S+)/) || [])[1] || '';
  const item = { id: sem(p.id), cliente: sem((((pr['Cliente'] || {}).relation || [])[0] || {}).id), clienteNome: titulo.split('|')[0].trim(),
    titulo, status, postar: txt(pr['Postar em']).slice(0, 10), prazo: txt(pr['Prazo']).slice(0, 10),
    resp: ((pr['Responsável'] || {}).relation || []).map(r => EQUIPE[sem(r.id)] || 'Outro'),
    link: pasta || txt(pr['Link do arquivo']) };
  if (envio) envios.push(item);
  else pacotes.push(Object.assign(item, conf ? { feito: Number(conf[2]), total: Number(conf[3]), falta: (conf[4] || '').slice(0, 240), conferido: conf[1] } : {}));
}
return [{ json: { ok: true, pacotes, envios } }];
` } } });

const devolver = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Devolver entregas', parameters: {
  respondWith: 'json', responseBody: '={{ JSON.stringify($json) }}', options: {} } } });

const recusar = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Recusar', parameters: {
  respondWith: 'json', responseBody: '={{ JSON.stringify($json.resposta) }}', options: {} } } });

const nota = sticky('## Painel da equipe · calendário de entregas (V1)\nPedido do Henrique (04/12/2026): calendário dos pacotes semanais, entregues 48h antes do longo (sábado e domingo caem na sexta, mesma regra do "Pacote | Abrir pacote semanal").\nA página calcula o previsto pela Grade (longos ✅ Publicar). Este fluxo só devolve os cards "PACOTE SEMANAL" e "ENVIAR PACOTE DA SEMANA" do Entregas (3 semanas atrás até 5 à frente), com etapa, progresso do maestro e a pasta.\nSó leitura, pela cópia no Postgres (Cache | Consultar como Notion). Todos veem.', [], { color: 4 });

export default workflow('painel-entregas', 'Painel | Calendário de entregas (V1)')
  .add(pedir).to(ler).to(acesso).to(validar)
  .to(podeSeguir.onTrue(pacotes.to(montar).to(devolver)).onFalse(recusar))
  .add(nota);
