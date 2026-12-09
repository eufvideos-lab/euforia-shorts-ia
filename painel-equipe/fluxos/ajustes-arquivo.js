import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const NOTION = { httpHeaderAuth: { id: 'VYOze6gUMvjy3QXF', name: 'Notion Euforia' } };
const DRIVE = { googleDriveOAuth2Api: { id: 'rtZfUhZ3pDHQMYO1', name: 'Google Drive Euforia' } };
const NH = { parameters: [{ name: 'Notion-Version', value: '2022-06-28' }] };
const ACESSO = { __rl: true, mode: 'id', value: 'ilXDZWGAcOjoajx7', cachedResultName: 'Painel equipe · acesso' };
const ORIG = 'https://grupoeuforia.com.br,https://www.grupoeuforia.com.br,https://lp.grupoeuforia.tech';
const D = { authentication: 'predefinedCredentialType', nodeCredentialType: 'googleDriveOAuth2Api' };

const gancho = trigger({ type: 'n8n-nodes-base.webhook', version: 2.1, config: { name: 'Página abre envio', parameters: { httpMethod: 'POST', path: 'euforia-ajustes-arquivo', responseMode: 'responseNode', options: { allowedOrigins: ORIG } } } });

const ler = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler pedido', parameters: { jsCode:
`const j = $input.first().json; const b = j.body || {}, h = j.headers || {};
const c = String(b.c || '').toLowerCase();
const OK = ['https://grupoeuforia.com.br','https://www.grupoeuforia.com.br','https://lp.grupoeuforia.tech'];
const limpa = (v, n) => String(v || '').replace(/[\\\\/:*?"<>|\\r\\n]+/g, ' ').trim().slice(0, n);
const tamanho = Math.max(0, Math.floor(Number(b.tamanho) || 0));
const tipo = /^[a-z]+\\/[a-z0-9.+-]+$/i.test(String(b.tipo || '')) ? String(b.tipo) : 'application/octet-stream';
const tipoPt = b.papel === 'audio' ? 'Áudio' : /^image\\//.test(tipo) ? 'Print' : 'Anexo';
return [{ json: { u: /^[0-9a-f]{24}$/.test(String(b.u || '').toLowerCase()) ? String(b.u).toLowerCase() : 'x', pin: String(b.pin || '').replace(/[^0-9]/g, '').slice(0, 6), cli: /^[0-9a-f]{32}$/.test(String(b.cliente || '').replace(/-/g, '').toLowerCase()) ? String(b.cliente).replace(/-/g, '').toLowerCase() : '', c: /^[0-9a-f]{32}$/.test(c) ? c : 'x', origem: OK.includes(h.origin) ? h.origin : OK[0], tipo, tamanho, tipoPt, arquivo: limpa(b.nome, 100) || 'arquivo' } }];` } } });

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

const ficha = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Ficha do cliente', credentials: NOTION, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  method: 'GET', url: expr('https://api.notion.com/v1/pages/{{ $json.cliente_id || "00000000000000000000000000000000" }}'),
  authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendHeaders: true, headerParameters: NH, options: {} } } });

const acharPasta = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Achar pasta do cliente', credentials: DRIVE, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  method: 'GET', url: 'https://www.googleapis.com/drive/v3/files', ...D, sendQuery: true, queryParameters: { parameters: [
    { name: 'q', value: expr(`{{ "'1mKfwiEOXjEj-6HDx9BFpZv9AesJRxGHR' in parents and name contains '" + String($('Achar link').first().json.cliente || 'nenhum').trim().toUpperCase().replace(/'/g, "\\\\'") + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false" }}`) },
    { name: 'fields', value: 'files(id,name)' }, { name: 'supportsAllDrives', value: 'true' }, { name: 'includeItemsFromAllDrives', value: 'true' } ] }, options: {} } } });

const escolher = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Escolher pasta', parameters: { jsCode:
`const fp = ($('Ficha do cliente').first().json.properties) || {};
const doLink = (String((fp['Drive'] || {}).url || '').match(/folders\\/([A-Za-z0-9_-]{10,})/) || [])[1];
const achada = (($input.first().json.files || [])[0] || {}).id;
return [{ json: { pai: doLink || achada || 'nenhuma' } }];` } } });

const subpasta = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Pasta AJUSTES DO CLIENTE', credentials: DRIVE, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  method: 'GET', url: 'https://www.googleapis.com/drive/v3/files', ...D, sendQuery: true, queryParameters: { parameters: [
    { name: 'q', value: expr(`{{ "'" + $json.pai + "' in parents and name = 'AJUSTES DO CLIENTE' and mimeType = 'application/vnd.google-apps.folder' and trashed = false" }}`) },
    { name: 'fields', value: 'files(id,name)' }, { name: 'supportsAllDrives', value: 'true' }, { name: 'includeItemsFromAllDrives', value: 'true' } ] }, options: {} } } });

const criar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Criar pasta se faltar', credentials: DRIVE, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  method: expr(`{{ ((($json.files || [])[0] || {}).id || $('Escolher pasta').first().json.pai === 'nenhuma') ? 'GET' : 'POST' }}`),
  url: expr(`{{ (($json.files || [])[0] || {}).id ? 'https://www.googleapis.com/drive/v3/files/' + $json.files[0].id : ($('Escolher pasta').first().json.pai === 'nenhuma' ? 'https://www.googleapis.com/drive/v3/files/nenhuma' : 'https://www.googleapis.com/drive/v3/files') }}`),
  ...D, sendQuery: true, queryParameters: { parameters: [ { name: 'supportsAllDrives', value: 'true' }, { name: 'fields', value: 'id,name' } ] },
  sendBody: true, specifyBody: 'json',
  jsonBody: expr(`{{ (($json.files || [])[0] || {}).id ? '{}' : JSON.stringify({ name: 'AJUSTES DO CLIENTE', mimeType: 'application/vnd.google-apps.folder', parents: [$('Escolher pasta').first().json.pai] }) }}`),
  options: {} } } });

const preparar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Preparar envio', parameters: { jsCode:
`const p = $('Ler pedido').first().json; const L = $('Achar link').first().json || {};
const pasta = $input.first().json.id || '';
let erro = '';
if (!L.cliente_id) erro = 'link'; else if (!pasta || pasta === 'nenhuma') erro = 'sem-pasta'; else if (p.tamanho < 1 || p.tamanho > 2 * 1024 ** 3) erro = 'tamanho';
const agora = DateTime.now().setZone('America/Recife');
const nome = agora.toFormat("dd-MM HH'h'mm") + ' - ' + p.tipoPt + ' - ' + p.arquivo;
return [{ json: { ok: !erro, erro, pasta, tipo: p.tipo, tamanho: p.tamanho, origem: p.origem, meta: JSON.stringify({ name: nome, parents: [pasta] }) } }];` } } });

const valido = node({ type: 'n8n-nodes-base.if', version: 2.2, config: { name: 'Pode enviar?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr('{{ $json.ok }}'), rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' } } } });

const abrir = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Abrir envio no Drive', credentials: DRIVE, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: 'https://www.googleapis.com/upload/drive/v3/files', ...D,
  sendQuery: true, queryParameters: { parameters: [ { name: 'uploadType', value: 'resumable' }, { name: 'supportsAllDrives', value: 'true' }, { name: 'fields', value: 'id,name' } ] },
  sendHeaders: true, headerParameters: { parameters: [ { name: 'X-Upload-Content-Type', value: expr('{{ $json.tipo }}') }, { name: 'X-Upload-Content-Length', value: expr('{{ String($json.tamanho) }}') }, { name: 'Origin', value: expr('{{ $json.origem }}') } ] },
  sendBody: true, specifyBody: 'json', jsonBody: expr('{{ $json.meta }}'),
  options: { response: { response: { fullResponse: true, neverError: true } } } } } });

const endereco = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Endereço do envio', parameters: { jsCode:
`const url = (($input.first().json.headers) || {}).location || '';
return [{ json: { resposta: url ? { ok: true, url } : { ok: false, motivo: 'drive' } } }];` } } });

const devolver = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Devolver endereço', parameters: { respondWith: 'json', responseBody: expr('{{ JSON.stringify($json.resposta) }}'), options: {} } } });
const recusar = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Recusar', parameters: { respondWith: 'json', responseBody: expr('{{ JSON.stringify({ ok: false, motivo: $json.erro }) }}'), options: {} } } });

export default workflow('ajustes-arquivo', 'Ajustes | Envio de arquivo do link (V1)')
  .add(gancho).to(ler).to(pessoa).to(conferir).to(link).to(ficha).to(acharPasta).to(escolher).to(subpasta).to(criar).to(preparar)
  .to(valido.onTrue(abrir.to(endereco.to(devolver))).onFalse(recusar));
