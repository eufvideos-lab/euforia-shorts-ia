import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const NOTION = { httpHeaderAuth: { id: 'VYOze6gUMvjy3QXF', name: 'Notion Euforia' } };
const NH = { parameters: [{ name: 'Notion-Version', value: '2022-06-28' }] };
const ACESSO = { __rl: true, mode: 'id', value: 'ilXDZWGAcOjoajx7', cachedResultName: 'Painel equipe · acesso' };
const ORIG = 'https://grupoeuforia.com.br,https://www.grupoeuforia.com.br,https://lp.grupoeuforia.tech';

const gancho = trigger({ type: 'n8n-nodes-base.webhook', version: 2.1, config: { name: 'Página pede os dados', parameters: { httpMethod: 'POST', path: 'euforia-ajustes-dados', responseMode: 'responseNode', options: { allowedOrigins: ORIG } } } });

const ler = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler pedido', parameters: { jsCode:
`const b = $input.first().json.body || {};
const c = String(b.c || '').toLowerCase();
return [{ json: { lista: b.acao === 'lista', u: /^[0-9a-f]{24}$/.test(String(b.u || '').toLowerCase()) ? String(b.u).toLowerCase() : 'x', pin: String(b.pin || '').replace(/[^0-9]/g, '').slice(0, 6), cli: /^[0-9a-f]{32}$/.test(String(b.cliente || '').replace(/-/g, '').toLowerCase()) ? String(b.cliente).replace(/-/g, '').toLowerCase() : '', c: /^[0-9a-f]{32}$/.test(c) ? c : 'x' } }];` } } });

// Acesso pelo painel da equipe (09/12): {u, pin, cliente} no lugar do link do cliente.
const pessoa = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Achar pessoa do painel', alwaysOutputData: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: ACESSO, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'token', condition: 'eq', keyValue: '={{ $("Ler pedido").first().json.u }}' }] }, limit: 1 } } });
const conferir = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Conferir acesso', parameters: { jsCode:
`const p = $('Ler pedido').first().json; const r = $input.first().json || {};
const painel = !!(p.u !== 'x' && r.token && r.token === p.u && r.ativo === true && String(r.pin) === p.pin && r.papel !== 'editor' && (r.papel !== 'teste' || p.cli === '40598c0cdde081c78b98f3984e7009e8'));
return [{ json: { c: p.c, cid: painel && p.cli ? p.cli : 'x', painel, por: painel ? String(r.nome || 'Equipe') : '', papel: painel ? String(r.papel || '') : '' } }];` } } });

const link = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Achar link', credentials: PG, alwaysOutputData: true, parameters: { operation: 'executeQuery',
  query: 'SELECT cliente_id, cliente FROM ajustes_link WHERE ativo AND (token = $1 OR cliente_id = $2) LIMIT 1', options: { queryReplacement: expr('{{ $json.c }},{{ $json.cid }}') } } } });

const pecas = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Peças do cliente', credentials: NOTION, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/databases/74b3076a325749e3bac4ba6659215e48/query',
  authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendHeaders: true, headerParameters: NH,
  sendBody: true, specifyBody: 'json',
  jsonBody: expr('{{ JSON.stringify({ page_size: 40, sorts: [{ timestamp: "last_edited_time", direction: "descending" }], filter: { and: [ { property: "Cliente", relation: { contains: $json.cliente_id || "00000000000000000000000000000000" } }, { timestamp: "last_edited_time", last_edited_time: { on_or_after: $now.minus({ days: 45 }).toISO() } }, { or: ["Aguardando cliente","Aprovado","Agendado","Postado","Ajustes","Em revisão","Fazendo","Feito"].map(s => ({ property: "Status", select: { equals: s } })) } ] } }) }}'),
  options: {} } } });

const pedidos = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Pedidos anteriores', credentials: PG, alwaysOutputData: true, executeOnce: true, parameters: { operation: 'executeQuery',
  query: "SELECT id, card_id, peca, tipo, left(coalesce(nullif(texto, ''), transcricao, ''), 140) AS resumo, to_char(previsao, 'YYYY-MM-DD') AS previsao, to_char(criado AT TIME ZONE 'America/Recife', 'YYYY-MM-DD HH24:MI') AS criado FROM ajustes_pedido WHERE cliente_id = $1 ORDER BY criado DESC LIMIT 8",
  options: { queryReplacement: expr("{{ $('Achar link').first().json.cliente_id || 'x' }}") } } } });

const recentes = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Correções recentes', credentials: PG, alwaysOutputData: true, executeOnce: true, parameters: { operation: 'executeQuery',
  query: "SELECT id, cliente, card_id, peca, tipo, coalesce(por, '') AS por, coalesce(origem, 'cliente') AS origem, destino, left(coalesce(nullif(texto, ''), nullif(msg_cliente, ''), transcricao, ''), 160) AS resumo, to_char(previsao, 'YYYY-MM-DD') AS previsao, to_char(criado AT TIME ZONE 'America/Recife', 'YYYY-MM-DD HH24:MI') AS criado FROM ajustes_pedido WHERE $1 = 'sim' AND criado > now() - interval '21 days' ORDER BY criado DESC LIMIT 60",
  options: { queryReplacement: expr("{{ $('Conferir acesso').first().json.painel && $('Ler pedido').first().json.lista ? 'sim' : 'nao' }}") } } } });

const abertos = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Cards em ajuste', credentials: NOTION, alwaysOutputData: true, onError: 'continueRegularOutput', executeOnce: true, parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/databases/74b3076a325749e3bac4ba6659215e48/query',
  authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendHeaders: true, headerParameters: NH,
  sendBody: true, specifyBody: 'json', jsonBody: '{"page_size":100,"filter":{"or":[{"property":"Status","select":{"equals":"Ajustes"}},{"property":"Status","select":{"equals":"Fazendo"}}]}}', options: {} } } });

const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar resposta', parameters: { jsCode:
`const L = $('Achar link').first().json || {};
const A = $('Conferir acesso').first().json || {};
const abertos = new Set(((($('Cards em ajuste').first().json || {}).results) || []).map(r => r.id.replace(/-/g, '')));
const todos = A.painel ? $('Correções recentes').all().map(i => i.json).filter(r => r.id).map(r => ({ cliente: r.cliente, peca: r.peca, tipo: r.tipo, por: r.por, origem: r.origem, destino: r.destino, resumo: r.resumo, previsao: r.previsao, criado: r.criado, card: r.card_id || '', pronto: !!r.card_id && !abertos.has(r.card_id) })) : [];
if (!L.cliente_id) return [{ json: { resposta: A.painel ? { ok: true, todos } : { ok: false, motivo: A.painel === false && $('Ler pedido').first().json.u !== 'x' ? 'acesso' : 'link' } } }];
const txt = v => { if (!v) return ''; const a = v.title || v.rich_text; if (a) return a.map(t => t.plain_text).join('').trim(); if (v.select) return v.select.name; return ''; };
const VALE = ['Vídeo longo','Shorts','Podcast','Carrossel','Thumbnail','Arte','Banner','ID visual','Página','Roteiro','Copy','Funil','Insta-Blindado','Outro'];
const res = ($('Peças do cliente').first().json.results) || [];
const pecas = [];
const status = {};
for (const p of res) {
  const pr = p.properties || {};
  const st = txt(pr['Status']); const tipo = txt(pr['Tipo']);
  status[p.id.replace(/-/g, '')] = st;
  const titulo = txt(pr['Entrega']);
  if (!VALE.includes(tipo) || /PACOT|REVIS[ÃA]O DO FLAU/i.test(titulo) || (/TESTE/i.test(titulo) && !/TESTE/i.test(L.cliente || ''))) continue;
  if (!A.painel && (st === 'Em revisão' || st === 'Fazendo')) continue;
  const link = (pr['Link do arquivo'] || {}).url || (pr['Link da postagem'] || {}).url || '';
  pecas.push({ id: p.id.replace(/-/g, ''), titulo: titulo.replace(/^[^|]*\\|\\s*/, '').slice(0, 90), tipo, status: st, link,
    voltas: (pr['⏱️ Voltas de ajuste'] || {}).number || 0, postar: ((pr['Postar em'] || {}).date || {}).start || '' });
}
const FEITO = ['Aguardando cliente','Aprovado','Agendado','Postado','Feito'];
const lista = $('Pedidos anteriores').all().map(i => i.json).filter(r => r.id).map(r => {
  const st = status[r.card_id] || '';
  return { peca: r.peca, tipo: r.tipo, resumo: r.resumo, previsao: r.previsao, criado: r.criado, pronto: FEITO.includes(st) || (!!r.card_id && !abertos.has(r.card_id) && !st) };
});
const nome = String(L.cliente || '').split(/\\s+/)[0];
return [{ json: { resposta: { ok: true, nome, cliente: L.cliente, pecas: pecas.slice(0, A.painel ? 40 : 25), pedidos: lista, todos } } }];` } } });

const responder = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Devolver', parameters: { respondWith: 'json', responseBody: expr('{{ JSON.stringify($json.resposta) }}'), options: {} } } });

export default workflow('ajustes-dados', 'Ajustes | Dados do link do cliente (V1)')
  .add(gancho).to(ler).to(pessoa).to(conferir).to(link).to(pecas).to(pedidos).to(recentes).to(abertos).to(montar).to(responder);
