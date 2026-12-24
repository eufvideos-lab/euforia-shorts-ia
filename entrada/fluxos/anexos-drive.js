// Entrada | Anexos dos grupos para o Drive (V1) — NeEkn990n6vfZ3Ht
// A cada 10 min pega zip/documentos e links WeTransfer que clientes mandam nos grupos e salva em
// <pasta do cliente>/00 - RECEBIDOS DO WHATSAPP. Acima de 200 MB deixa um pedido _BAIXAR para o PC.
// 24/12/2026: filtro "Só anexos novos de verdade" depois da busca. Sem ele, rodada sem anexo novo
// mandava o item {success:true} do Postgres para o Drive e dava erro 404 a cada 10 min (alarme vermelho falso).
import { workflow, node, trigger, expr, ifElse, switchCase, splitInBatches, nextBatch } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const DRIVE = { googleDriveOAuth2Api: { id: 'rtZfUhZ3pDHQMYO1', name: 'Google Drive Euforia' } };
const EVO = { httpHeaderAuth: { id: 'MqNLRX9duuYKJSR2', name: 'Evolution API' } };
const SHARED = { __rl: true, mode: 'id', value: '0AGhEQwuC5NyjUk9PVA' };

const relogio = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'A cada 10 min', parameters: { rule: { interval: [{ field: 'minutes', minutesInterval: 10 }] } } } });

const preparar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Preparar tabela', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery',
  query: `CREATE TABLE IF NOT EXISTS anexos_drive (msg_id text PRIMARY KEY, chat_id text, cliente text, arquivo text, fonte text, status text, origem text, from_me boolean, link text, tamanho bigint, pasta_cliente text, detalhe text, drive_id text, drive_link text, enviado_em timestamptz, criado_em timestamptz DEFAULT now(), atualizado_em timestamptz DEFAULT now()); DELETE FROM anexos_drive WHERE status = 'grande_pc' AND detalhe = 'acima de 200 MB: o PC baixa'`, options: {} } } });

const achar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Achar anexos novos', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery',
  query: `WITH c AS (
  SELECT props->'Cliente'->'title'->0->>'plain_text' AS cliente,
         props->'Grupo WhatsApp (ID)'->'rich_text'->0->>'plain_text' AS grupo,
         substring(props->'Drive'->>'url' from '/folders/([A-Za-z0-9_-]+)') AS pasta
  FROM notion_cache WHERE db = 'clientes'
), m AS (
  SELECT msg_id, chat_id, bool_or(from_me) AS nosso, min(enviado_em) AS quando,
    (array_agg(origem ORDER BY (origem = 'suporte') DESC, origem))[1] AS origem,
    max(tipo) AS tipo, max(texto) AS texto,
    max(COALESCE(raw->'message'->'documentMessage'->'fileLength'->>'low',
                 raw->'message'->'documentWithCaptionMessage'->'message'->'documentMessage'->'fileLength'->>'low',
                 raw->'message'->'documentMessage'->>'fileLength',
                 raw->'message'->'documentWithCaptionMessage'->'message'->'documentMessage'->>'fileLength', '0'))::bigint AS tam,
    max(COALESCE(raw->'message'->'documentMessage'->>'fileName',
                 raw->'message'->'documentWithCaptionMessage'->'message'->'documentMessage'->>'fileName')) AS nome
  FROM mensagens
  WHERE chat_id LIKE '%@g.us' AND enviado_em > now() - interval '3 days'
    AND (tipo IN ('documentMessage','documentWithCaptionMessage') OR texto ~* '(wetransfer\\.com/downloads/|we\\.tl/)')
  GROUP BY msg_id, chat_id
)
INSERT INTO anexos_drive (msg_id, chat_id, cliente, arquivo, fonte, status, origem, from_me, link, tamanho, pasta_cliente, enviado_em)
SELECT m.msg_id, m.chat_id, c.cliente, COALESCE(m.nome, m.texto),
  CASE WHEN m.tipo LIKE 'document%' THEN (CASE WHEN m.tam > 200000000 THEN 'grande' ELSE 'whatsapp' END) ELSE 'wetransfer' END,
  'pendente', m.origem, false,
  substring(m.texto from '(https?://(?:www\\.)?(?:wetransfer\\.com|we\\.tl)/[^\\s]+)'),
  m.tam, c.pasta, m.quando
FROM m JOIN c ON c.grupo = m.chat_id
WHERE NOT m.nosso AND c.pasta IS NOT NULL AND COALESCE(m.texto, '') NOT LIKE '*%:*%'
ORDER BY m.quando
LIMIT 6
ON CONFLICT (msg_id) DO NOTHING
RETURNING msg_id, chat_id, cliente, arquivo, fonte, origem, link, tamanho, pasta_cliente`, options: {} } } });

const soNovos = node({ type: 'n8n-nodes-base.filter', version: 2.2, config: { name: 'Só anexos novos de verdade', parameters: {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [
    { leftValue: expr('{{ $json.msg_id }}'), rightValue: '', operator: { type: 'string', operation: 'notEmpty', singleValue: true } },
    { leftValue: expr('{{ $json.pasta_cliente }}'), rightValue: '', operator: { type: 'string', operation: 'notEmpty', singleValue: true } }
  ], combinator: 'and' }, options: {} } } });

const umPorVez = splitInBatches({ version: 3, config: { name: 'Um por vez', parameters: { batchSize: 1, options: {} } } });

const procurarPasta = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Procurar pasta RECEBIDOS', credentials: DRIVE, parameters: {
  method: 'GET', url: 'https://www.googleapis.com/drive/v3/files', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleDriveOAuth2Api', sendQuery: true,
  queryParameters: { parameters: [
    { name: 'q', value: expr(`{{ "'" + $json.pasta_cliente + "' in parents and name = '00 - RECEBIDOS DO WHATSAPP' and mimeType = 'application/vnd.google-apps.folder' and trashed = false" }}`) },
    { name: 'supportsAllDrives', value: 'true' }, { name: 'includeItemsFromAllDrives', value: 'true' }, { name: 'corpora', value: 'allDrives' }, { name: 'fields', value: 'files(id,name)' } ] },
  options: {} } } });

const jaTemPasta = ifElse({ version: 2.2, config: { name: 'Já tem a pasta?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: expr('{{ ($json.files || []).length }}'), rightValue: 0, operator: { type: 'number', operation: 'gt' } }], combinator: 'and' } } } });

const criarPasta = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Criar pasta RECEBIDOS', credentials: DRIVE, parameters: {
  method: 'POST', url: 'https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,name', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleDriveOAuth2Api',
  sendBody: true, specifyBody: 'json', jsonBody: expr(`{{ JSON.stringify({ name: '00 - RECEBIDOS DO WHATSAPP', mimeType: 'application/vnd.google-apps.folder', parents: [ $('Um por vez').item.json.pasta_cliente ] }) }}`), options: {} } } });

const pastaPronta = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Pasta pronta', parameters: { mode: 'runOnceForEachItem', jsCode:
`const a = $('Um por vez').item.json;
const destino = ($json.files && $json.files[0] && $json.files[0].id) || $json.id;
let wt = null;
if (a.fonte === 'wetransfer' && a.link) wt = a.link.replace(/[).,;]+$/, '');
return { json: { ...a, destino, wt } };` } } });

const deOndeVem = switchCase({ version: 3.2, config: { name: 'De onde vem?', parameters: { rules: { values: [
  { outputKey: 'whatsapp', conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr('{{ $json.fonte }}'), rightValue: 'whatsapp', operator: { type: 'string', operation: 'equals' } }], combinator: 'and' } },
  { outputKey: 'wetransfer', conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr('{{ $json.fonte }}'), rightValue: 'wetransfer', operator: { type: 'string', operation: 'equals' } }], combinator: 'and' } },
  { outputKey: 'grande', conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr('{{ $json.fonte }}'), rightValue: 'grande', operator: { type: 'string', operation: 'equals' } }], combinator: 'and' } }
] }, options: {} } } });

const baixarWpp = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Baixar do WhatsApp', credentials: EVO, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: expr(`https://api.grupoeuforia.tech/chat/getBase64FromMediaMessage/{{ $json.origem || 'suporte' }}`), authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendBody: true, specifyBody: 'json', jsonBody: expr('{{ JSON.stringify({ message: { key: { id: $json.msg_id, remoteJid: $json.chat_id, fromMe: false } }, convertToMp4: false }) }}'), options: { timeout: 600000 } } } });

const virarArquivo = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Virar arquivo', parameters: { mode: 'runOnceForEachItem', jsCode:
`const a = $('Pasta pronta').item.json;
const r = $json || {};
if (!r.base64) return { json: { ...a, erro: 'WhatsApp não devolveu o arquivo: ' + JSON.stringify(r).slice(0, 200) } };
const nome = (a.arquivo || r.fileName || a.msg_id).replace(/[\\\\/:*?"<>|]/g, '_').slice(0, 180);
const bin = await this.helpers.prepareBinaryData(Buffer.from(r.base64, 'base64'), nome, r.mimetype || 'application/octet-stream');
return { json: { ...a, nome }, binary: { data: bin } };` } } });

const abrirWt = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Abrir link WeTransfer', onError: 'continueRegularOutput', parameters: {
  method: 'GET', url: expr('{{ $json.wt }}'), options: { redirect: { redirect: { followRedirects: false } }, response: { response: { fullResponse: true, neverError: true, responseFormat: 'text' } } } } } });

const lerWt = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler transferência', parameters: { mode: 'runOnceForEachItem', jsCode:
`const a = $('Pasta pronta').item.json;
const loc = ($json.headers && ($json.headers.location || $json.headers.Location)) || a.wt;
const m = String(loc).match(/downloads\\/([a-z0-9]+)\\/(?:([a-z0-9]+)\\/)?([a-z0-9]+)/i);
if (!m) return { json: { ...a, erro: 'Link WeTransfer não reconhecido: ' + String(loc).slice(0, 120) } };
const corpo = { security_hash: m[3], intent: 'entire_transfer' };
if (m[2]) corpo.recipient_id = m[2];
return { json: { ...a, wt_id: m[1], wt_corpo: corpo } };` } } });

const pedirLink = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Pedir link direto', onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: expr('https://wetransfer.com/api/v4/transfers/{{ $json.wt_id }}/download'), sendBody: true, specifyBody: 'json', jsonBody: expr('{{ JSON.stringify($json.wt_corpo || {}) }}'),
  sendHeaders: true, headerParameters: { parameters: [{ name: 'Content-Type', value: 'application/json' }, { name: 'x-requested-with', value: 'XMLHttpRequest' }] }, options: {} } } });

const baixarWt = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Baixar do WeTransfer', onError: 'continueRegularOutput', parameters: {
  method: 'GET', url: expr(`{{ $json.direct_link || 'https://wetransfer.com/sem-link' }}`), options: { timeout: 1800000, response: { response: { responseFormat: 'file', outputPropertyName: 'data' } } } } } });

const conferirWt = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Conferir WeTransfer', parameters: { mode: 'runOnceForEachItem', jsCode:
`const a = $('Ler transferência').item.json;
if (a.erro) return { json: a };
if (!$input.item.binary || !$input.item.binary.data) return { json: { ...a, erro: 'WeTransfer não entregou o arquivo (link vencido?)' } };
const b = $input.item.binary.data;
const nome = (b.fileName || ('wetransfer-' + a.wt_id + '.zip')).replace(/[\\\\/:*?"<>|]/g, '_');
b.fileName = nome;
return { json: { ...a, nome }, binary: { data: b } };` } } });

const temArquivo = ifElse({ version: 2.2, config: { name: 'Tem arquivo?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: expr(`{{ $json.erro || '' }}`), rightValue: '', operator: { type: 'string', operation: 'empty', singleValue: true } }], combinator: 'and' } } } });

const subir = node({ type: 'n8n-nodes-base.googleDrive', version: 3, config: { name: 'Subir na pasta do cliente', credentials: DRIVE, onError: 'continueRegularOutput', parameters: {
  resource: 'file', operation: 'upload', inputDataFieldName: 'data', name: expr('{{ $json.nome }}'), driveId: SHARED, folderId: { __rl: true, mode: 'id', value: expr('{{ $json.destino }}') }, options: { simplifyOutput: false } } } });

const marcarSalvo = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Marcar salvo', credentials: PG, parameters: { operation: 'executeQuery',
  query: `UPDATE anexos_drive SET status = CASE WHEN $2 = '' THEN 'erro' ELSE 'salvo' END, drive_id = NULLIF($2, ''), drive_link = NULLIF($3, ''), detalhe = NULLIF($4, ''), atualizado_em = now() WHERE msg_id = $1`,
  options: { queryReplacement: expr(`{{ [ $('Pasta pronta').item.json.msg_id, $json.id || '', $json.webViewLink || '', $json.error ? String($json.error.message || $json.error).slice(0,200) : '' ] }}`) } } } });

const marcarErro = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Marcar erro', credentials: PG, parameters: { operation: 'executeQuery',
  query: `UPDATE anexos_drive SET status = 'erro', detalhe = $2, atualizado_em = now() WHERE msg_id = $1`,
  options: { queryReplacement: expr(`{{ [ $json.msg_id, String($json.erro || '').slice(0, 300) ] }}`) } } } });

const pegarChave = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Pegar chave do arquivo', credentials: PG, parameters: { operation: 'executeQuery',
  query: `SELECT COALESCE(raw->'message'->'documentMessage', raw->'message'->'documentWithCaptionMessage'->'message'->'documentMessage', raw->'message'->'videoMessage') AS doc FROM mensagens WHERE msg_id = $1 AND raw IS NOT NULL LIMIT 1`,
  options: { queryReplacement: expr('{{ [$json.msg_id] }}') } } } });

const montarPedido = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar pedido para o PC', parameters: { mode: 'runOnceForEachItem', jsCode:
`const a = $('Pasta pronta').item.json;
const d = $json.doc || {};
const bytes = (o) => { if (!o) return ''; if (typeof o === 'string') return o; const n = Object.keys(o).length; const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = o[String(i)]; return b.toString('base64'); };
const tam = d.fileLength && typeof d.fileLength === 'object' ? (d.fileLength.low >>> 0) + (d.fileLength.high || 0) * 4294967296 : Number(d.fileLength || a.tamanho || 0);
const pedido = { tipo: 'anexo_whatsapp', msg_id: a.msg_id, cliente: a.cliente, arquivo: d.fileName || a.arquivo, mimetype: d.mimetype || '', tamanho: tam,
  url: d.url || '', directPath: d.directPath || '', mediaKey: bytes(d.mediaKey), fileEncSha256: bytes(d.fileEncSha256), fileSha256: bytes(d.fileSha256),
  pasta_destino_id: a.destino, criado: new Date().toISOString() };
const nome = '_BAIXAR - ' + String(pedido.arquivo || a.msg_id).replace(/[\\\\/:*?"<>|]/g, '_') + ' - ' + a.msg_id + '.json';
const bin = await this.helpers.prepareBinaryData(Buffer.from(JSON.stringify(pedido, null, 1)), nome, 'application/json');
return { json: { ...a, nome, sem_chave: !pedido.mediaKey }, binary: { data: bin } };` } } });

const deixarPedido = node({ type: 'n8n-nodes-base.googleDrive', version: 3, config: { name: 'Deixar pedido na pasta', credentials: DRIVE, onError: 'continueRegularOutput', parameters: {
  resource: 'file', operation: 'upload', inputDataFieldName: 'data', name: expr('{{ $json.nome }}'), driveId: SHARED, folderId: { __rl: true, mode: 'id', value: expr('{{ $json.destino }}') }, options: {} } } });

const marcarGrande = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Marcar grande (PC baixa)', credentials: PG, parameters: { operation: 'executeQuery',
  query: `UPDATE anexos_drive SET status = 'grande_pc', detalhe = 'acima de 200 MB: pedido _BAIXAR deixado na pasta para o PC', atualizado_em = now() WHERE msg_id = $1`,
  options: { queryReplacement: expr(`{{ [$('Pasta pronta').item.json.msg_id] }}`) } } } });

const aposPasta = pastaPronta.to(deOndeVem
  .onCase(0, baixarWpp.to(virarArquivo).to(temArquivo
    .onTrue(subir.to(marcarSalvo).to(nextBatch(umPorVez)))
    .onFalse(marcarErro.to(nextBatch(umPorVez)))))
  .onCase(1, abrirWt.to(lerWt).to(pedirLink).to(baixarWt).to(conferirWt).to(temArquivo))
  .onCase(2, pegarChave.to(montarPedido).to(deixarPedido).to(marcarGrande).to(nextBatch(umPorVez))));

export default workflow('NeEkn990n6vfZ3Ht', 'Entrada | Anexos dos grupos para o Drive (V1)')
  .add(relogio).to(preparar).to(achar).to(soNovos)
  .to(umPorVez.onEachBatch(procurarPasta.to(jaTemPasta
    .onTrue(aposPasta)
    .onFalse(criarPasta.to(pastaPronta)))));
