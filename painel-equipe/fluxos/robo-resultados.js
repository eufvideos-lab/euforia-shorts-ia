import { workflow, node, trigger, ifElse } from '@n8n/workflow-sdk';

// Robô | Ler resultados (V1) · 08/12/2026
// A cada 5 min: pega os pedidos do botão "🤖 Robô" ainda na fila, procura o resultado em ROBO/feito (o robô do PC grava
// lá pelo Drive), atualiza a tabela de pedidos e, se deu certo, marca Programado na Grade com o link do vídeo.
// Erro: detalhe técnico no #ia-status; a equipe vê no painel só "deu erro, a diretoria está resolvendo".
const DRIVE = { googleDriveOAuth2Api: { id: 'rtZfUhZ3pDHQMYO1', name: 'Google Drive Euforia' } };
const DISCORD = { httpHeaderAuth: { id: 'PY2ZcN5kAVFaS1io', name: 'Discord Bot' } };
const PEDIDOS = { __rl: true, mode: 'id', value: 'FaGQ7cZ15lqewgft', cachedResultName: 'Robô · pedidos de publicação' };
const MARCAS = { __rl: true, mode: 'id', value: 'eyJ8FrBneYnl3Htu', cachedResultName: 'Painel · grade marcações' };
const FEITO = '1oT3k0n_2eJxmdPZhH2rS326r3ah8eMbH'; // ROBO/feito
const IA_STATUS = '1559987978774777998';

const relogio = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'A cada 5 min', parameters: {
  rule: { interval: [{ field: 'minutes', minutesInterval: 5 }] } } } });

const naFila = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Pedidos na fila', alwaysOutputData: true, executeOnce: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: PEDIDOS, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'status', condition: 'eq', keyValue: 'fila' }] }, returnAll: true } } });

const temPendente = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Tem pendente?', executeOnce: true, parameters: { jsCode: `const ids = $input.all().map(i => i.json.pedido_id).filter(Boolean);
return ids.length ? [{ json: { ids } }] : [];
` } } });

const listarFeito = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Resultados do robô', credentials: DRIVE, parameters: {
  method: 'GET', url: 'https://www.googleapis.com/drive/v3/files', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleDriveOAuth2Api',
  sendQuery: true, queryParameters: { parameters: [
    { name: 'q', value: `={{ "'${FEITO}' in parents and trashed = false and name contains 'grade-' and modifiedTime > '" + DateTime.now().minus({ days: 10 }).toUTC().toISO() + "'" }}` },
    { name: 'fields', value: 'files(id,name)' }, { name: 'pageSize', value: '500' },
    { name: 'supportsAllDrives', value: 'true' }, { name: 'includeItemsFromAllDrives', value: 'true' }, { name: 'corpora', value: 'allDrives' }] }, options: {} } } });

const casar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Casar com pedidos', executeOnce: true, parameters: { jsCode: `const ids = new Set($('Tem pendente?').first().json.ids);
const out = [];
for (const f of ($input.first().json.files || [])) { const id = String(f.name || '').replace(/\\.json$/, ''); if (ids.has(id)) { out.push({ json: { fileId: f.id, pedido_id: id } }); ids.delete(id); } }
return out;
` } } });

const baixar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Baixar resultado', credentials: DRIVE, onError: 'continueRegularOutput', parameters: {
  method: 'GET', url: '=https://www.googleapis.com/drive/v3/files/{{ $json.fileId }}', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleDriveOAuth2Api',
  sendQuery: true, queryParameters: { parameters: [{ name: 'alt', value: 'media' }, { name: 'supportsAllDrives', value: 'true' }] },
  options: { response: { response: { responseFormat: 'text' } } } } } });

const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar atualização', parameters: { jsCode: `const base = $('Casar com pedidos').all();
const agora = DateTime.now().setZone('America/Recife');
return $input.all().map((it, i) => {
  let r = it.json.data !== undefined ? it.json.data : it.json;
  if (typeof r === 'string') { try { r = JSON.parse(r); } catch (e) { r = { ok: false, erro: 'resultado ilegível' }; } }
  const o = (r.pedido || {}).origem || {};
  const ok = r.ok === true && !!r.link;
  const erro = ok ? '' : String(r.erro || 'sem link no resultado').slice(0, 400);
  const quando = (r.pedido || {}).quando ? DateTime.fromISO(r.pedido.quando).setZone('America/Recife').toFormat('dd/MM HH:mm') : '';
  return { json: { pedido_id: base[i].json.pedido_id, ok, status: ok ? 'agendado' : 'erro', link: ok ? r.link : '', erro, aviso: r.aviso || '',
    chave: o.chave || '', slot: o.slot || '', dia: o.dia || '', atualizado: agora.toISO(), marcaQuando: agora.toFormat('dd/MM HH:mm'),
    discord: JSON.stringify({ content: (ok ? '🤖 Robô: aviso em ' : '🤖 Robô: ERRO em ') + (r.cliente || '') + ' · ' + ((r.pedido || {}).titulo || '').slice(0, 80) + ' · ' + quando + '\\n' + (ok ? r.aviso : erro + (r.passo ? ' (passo: ' + r.passo + ')' : '')) + '\\nPedido ' + base[i].json.pedido_id }),
    avisar: !ok || !!r.aviso } };
});
` } } });

const gravar = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Atualizar pedido', parameters: {
  resource: 'row', operation: 'update', dataTableId: PEDIDOS, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'pedido_id', condition: 'eq', keyValue: '={{ $json.pedido_id }}' }] },
  columns: { mappingMode: 'defineBelow', value: { status: '={{ $json.status }}', link: '={{ $json.link }}', erro: '={{ $json.erro }}', atualizado: '={{ $json.atualizado }}' },
    matchingColumns: [], schema: [
      { id: 'status', displayName: 'status', type: 'string', display: true, required: false, defaultMatch: false },
      { id: 'link', displayName: 'link', type: 'string', display: true, required: false, defaultMatch: false },
      { id: 'erro', displayName: 'erro', type: 'string', display: true, required: false, defaultMatch: false },
      { id: 'atualizado', displayName: 'atualizado', type: 'string', display: true, required: false, defaultMatch: false }] }, options: {} } } });

const devolver = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Um por resultado', executeOnce: true, parameters: { jsCode: `return $('Montar atualização').all().map(i => ({ json: i.json }));
` } } });

const deuCerto = ifElse({ version: 2.2, config: { name: 'Deu certo?', parameters: { conditions: {
  options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $json.ok && !!$json.chave }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
  combinator: 'and' } } } });

const marcar = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Marcar Programado na grade', parameters: {
  resource: 'row', operation: 'upsert', dataTableId: MARCAS, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'chave', condition: 'eq', keyValue: '={{ $json.chave }}' }] },
  columns: { mappingMode: 'defineBelow', value: {
    chave: '={{ $json.chave }}', slot: '={{ $json.slot }}', dia: '={{ $json.dia }}', status: 'programado', por: 'Robô', quando: '={{ $json.marcaQuando }}', link: '={{ $json.link }}' },
    matchingColumns: [], schema: [
      { id: 'chave', displayName: 'chave', type: 'string', display: true, required: false, defaultMatch: false },
      { id: 'slot', displayName: 'slot', type: 'string', display: true, required: false, defaultMatch: false },
      { id: 'dia', displayName: 'dia', type: 'string', display: true, required: false, defaultMatch: false },
      { id: 'status', displayName: 'status', type: 'string', display: true, required: false, defaultMatch: false },
      { id: 'por', displayName: 'por', type: 'string', display: true, required: false, defaultMatch: false },
      { id: 'quando', displayName: 'quando', type: 'string', display: true, required: false, defaultMatch: false },
      { id: 'link', displayName: 'link', type: 'string', display: true, required: false, defaultMatch: false }] }, options: {} } } });

const soAvisos = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Só os com aviso', executeOnce: true, parameters: { jsCode: `return $('Um por resultado').all().filter(i => i.json.ok && i.json.avisar).map(i => ({ json: i.json }));
` } } });

const avisar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Avisar no #ia-status', credentials: DISCORD, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: `https://discord.com/api/v10/channels/${IA_STATUS}/messages`, authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendBody: true, specifyBody: 'json', jsonBody: '={{ $json.discord }}', options: {} } } });

const avisar2 = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Avisar erro no #ia-status', credentials: DISCORD, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: `https://discord.com/api/v10/channels/${IA_STATUS}/messages`, authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendBody: true, specifyBody: 'json', jsonBody: '={{ $json.discord }}', options: {} } } });

export default workflow('robo-ler-resultados', 'Robô | Ler resultados (V1)')
  .add(relogio).to(naFila.to(temPendente.to(listarFeito.to(casar.to(baixar.to(montar.to(gravar.to(devolver.to(
    deuCerto.onTrue(marcar.to(soAvisos.to(avisar))).onFalse(avisar2))))))))));
