import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const NOTION = { httpHeaderAuth: { id: 'VYOze6gUMvjy3QXF', name: 'Notion Euforia' } };
const DRIVE = { googleDriveOAuth2Api: { id: 'rtZfUhZ3pDHQMYO1', name: 'Google Drive Euforia' } };
const OPENAI = { openAiApi: { id: 'u7RcyOlBeXqe5JeH', name: 'OpenAI Transcrição' } };
const DISCORD = { httpHeaderAuth: { id: 'PY2ZcN5kAVFaS1io', name: 'Discord Bot' } };
const NH = { parameters: [{ name: 'Notion-Version', value: '2022-06-28' }] };
const N = { authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendHeaders: true, headerParameters: NH };
const ACESSO = { __rl: true, mode: 'id', value: 'ilXDZWGAcOjoajx7', cachedResultName: 'Painel equipe · acesso' };
const ORIG = 'https://grupoeuforia.com.br,https://www.grupoeuforia.com.br,https://lp.grupoeuforia.tech';
const Z32 = '00000000000000000000000000000000';

const gancho = trigger({ type: 'n8n-nodes-base.webhook', version: 2.1, config: { name: 'Cliente ou painel manda o ajuste', parameters: { httpMethod: 'POST', path: 'euforia-ajustes-pedido', responseMode: 'responseNode', options: { allowedOrigins: ORIG } } } });

const ler = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler pedido', parameters: { jsCode:
`const b = $input.first().json.body || {};
const hex = v => String(v || '').replace(/-/g, '').toLowerCase();
const c = hex(b.c), card = hex(b.card);
const fid = v => /^[A-Za-z0-9_-]{20,80}$/.test(String(v || '')) ? String(v) : '';
const TIPOS = ['Vídeo longo','Shorts','Carrossel','Thumbnail','Arte','Banner','Página','Roteiro','Outro'];
const anexos = (Array.isArray(b.anexos) ? b.anexos : []).map(fid).filter(Boolean).slice(0, 10);
const ASSUNTOS = { peca_nova: 'PEÇA NOVA', data: 'TROCA DE DATA', material: 'MATERIAL ENVIADO' };
const assunto = Object.prototype.hasOwnProperty.call(ASSUNTOS, String(b.assunto || '')) ? ASSUNTOS[b.assunto] : '';
return [{ json: { assunto, portal: b.portal === true, u: /^[0-9a-f]{24}$/.test(String(b.u || '').toLowerCase()) ? String(b.u).toLowerCase() : 'x', pin: String(b.pin || '').replace(/[^0-9]/g, '').slice(0, 6), cli: /^[0-9a-f]{32}$/.test(String(b.cliente || '').replace(/-/g, '').toLowerCase()) ? String(b.cliente).replace(/-/g, '').toLowerCase() : '', c: /^[0-9a-f]{32}$/.test(c) ? c : 'x', card: /^[0-9a-f]{32}$/.test(card) ? card : '${Z32}', outro: !/^[0-9a-f]{32}$/.test(card),
  tipoOutro: TIPOS.includes(b.tipo) ? b.tipo : 'Outro', minuto: String(b.minuto || '').replace(/[^0-9:]/g, '').slice(0, 8),
  texto: String(b.texto || '').trim().slice(0, 2000), msg: String(b.msg || '').trim().slice(0, 2000), audio: fid(b.audio), anexos } }];` } } });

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
  method: 'GET', url: expr(`https://api.notion.com/v1/pages/{{ $json.cliente_id || '${Z32}' }}`), ...N, options: {} } } });

const card = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Card da peça', credentials: NOTION, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  method: 'GET', url: expr(`https://api.notion.com/v1/pages/{{ $('Ler pedido').first().json.card }}`), ...N, options: {} } } });

const temAudio = node({ type: 'n8n-nodes-base.if', version: 2.2, config: { name: 'Tem áudio?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr("{{ $('Ler pedido').first().json.audio }}"), rightValue: '', operator: { type: 'string', operation: 'notEmpty', singleValue: true } }], combinator: 'and' } } } });

const baixar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Baixar áudio', credentials: DRIVE, onError: 'continueRegularOutput', parameters: {
  method: 'GET', url: expr("https://www.googleapis.com/drive/v3/files/{{ $('Ler pedido').first().json.audio }}"),
  authentication: 'predefinedCredentialType', nodeCredentialType: 'googleDriveOAuth2Api',
  sendQuery: true, queryParameters: { parameters: [{ name: 'alt', value: 'media' }, { name: 'supportsAllDrives', value: 'true' }] },
  options: { response: { response: { responseFormat: 'file', outputPropertyName: 'data' } } } } } });

const nomear = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Nomear áudio', parameters: { jsCode:
`const it = $input.first();
if (!it.binary || !it.binary.data) return [{ json: { semArquivo: true } }];
const m = String(it.binary.data.mimeType || '');
const ext = /mp4|m4a|aac/.test(m) ? 'm4a' : /ogg|opus/.test(m) ? 'ogg' : /mpeg|mp3/.test(m) ? 'mp3' : /wav/.test(m) ? 'wav' : 'webm';
it.binary.data.fileName = 'audio.' + ext;
return [it];` } } });

const transcrever = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Transcrever áudio', credentials: OPENAI, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: 'https://api.openai.com/v1/audio/transcriptions',
  authentication: 'predefinedCredentialType', nodeCredentialType: 'openAiApi',
  sendBody: true, contentType: 'multipart-form-data',
  bodyParameters: { parameters: [ { parameterType: 'formBinaryData', name: 'file', inputDataFieldName: 'data' }, { name: 'model', value: 'whisper-1' }, { name: 'language', value: 'pt' } ] },
  options: { timeout: 120000 } } } });

const textoAudio = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Texto do áudio', parameters: { jsCode:
`return [{ json: { transcricao: String($input.first().json.text || '').trim().slice(0, 3000) } }];` } } });

const semAudio = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Sem áudio', parameters: { jsCode: `return [{ json: { transcricao: '' } }];` } } });

const fila = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Fila de ajustes', credentials: NOTION, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/databases/74b3076a325749e3bac4ba6659215e48/query', ...N,
  sendBody: true, specifyBody: 'json',
  jsonBody: expr(`{{ (() => { const cp = ($('Card da peça').first().json.properties) || {}; const fp = ($('Ficha do cliente').first().json.properties) || {};
    const r = (((cp['Responsável'] || {}).relation || [])[0] || ((fp['Responsável principal'] || {}).relation || [])[0] || {}).id;
    const st = { or: ['Ajustes', 'Fazendo'].map(s => ({ property: 'Status', select: { equals: s } })) };
    return JSON.stringify({ page_size: 100, filter: r ? { and: [st, { property: 'Responsável', relation: { contains: r } }] } : st }); })() }}`),
  options: {} } } });

const filaMaquina = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Fila da máquina de longos', credentials: NOTION, alwaysOutputData: true, onError: 'continueRegularOutput', executeOnce: true, parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/databases/3fea57fbb3ca4a7d9d16921d2f0b00cf/query', ...N,
  sendBody: true, specifyBody: 'json', jsonBody: '{"page_size":100,"filter":{"or":[{"property":"Status","select":{"equals":"Editar"}},{"property":"Status","select":{"equals":"Ajustar"}}]}}',
  options: {} } } });

const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar pedido', parameters: { jsCode:
`const Z = 'America/Recife';
const p = $('Ler pedido').first().json; const L = $('Achar link').first().json || {}; const A = $('Conferir acesso').first().json || {}; const por = A.painel ? A.por : '';
const ficha = $('Ficha do cliente').first().json || {}; const card = $('Card da peça').first().json || {};
let tr = ''; try { tr = $('Texto do áudio').first().json.transcricao || ''; } catch (e) {}
const txt = v => { if (!v) return ''; const a = v.title || v.rich_text; if (a) return a.map(t => t.plain_text).join('').trim(); if (v.select) return v.select.name; return ''; };
const fp = ficha.properties || {}, cp = card.properties || {};
const cid = L.cliente_id || '';
const doCliente = !p.outro && card.object === 'page' && ((cp['Cliente'] || {}).relation || []).some(r => r.id.replace(/-/g, '') === cid);
let erro = '';
if (!cid || !txt(fp['Cliente'])) erro = 'link';
else if (!p.outro && !doCliente) erro = 'peca';
else if (p.texto.length < 3 && p.msg.length < 3 && !p.audio && !p.anexos.length) erro = 'vazio';
else if (p.audio && !tr && !p.texto && !p.msg && !p.anexos.length) erro = 'audio';
const nome = L.cliente || txt(fp['Cliente']);
const primeiro = nome.split(/\\s+/)[0];
const tipo = p.outro ? p.tipoOutro : (txt(cp['Tipo']) || 'Outro');
const peca = p.outro ? (p.assunto ? p.assunto.charAt(0) + p.assunto.slice(1).toLowerCase() : 'Outro pedido (' + tipo + ')') : txt(cp['Entrega']).replace(/^[^|]*\\|\\s*/, '');
// Previsão: dias úteis por tipo + fila de quem faz (Ajustes/Fazendo do responsável) + fila da máquina de longos
const BASE = { 'Thumbnail': 1, 'Arte': 1, 'Banner': 1, 'Carrossel': 1, 'Shorts': 2, 'Vídeo longo': 2, 'Podcast': 2 };
const fila = ((($('Fila de ajustes').first().json.results) || []).filter(r => r.id.replace(/-/g, '') !== p.card)).length;
const filaM = (($('Fila da máquina de longos').first().json.results) || []).length;
const dias = (BASE[tipo] || 3) + Math.floor(fila / 5) + (/V[íi]deo longo|Podcast/.test(tipo) ? Math.floor(filaM / 6) : 0);
let d = DateTime.now().setZone(Z);
const RECESSO = [['2026-12-23', '2026-12-27'], ['2026-12-31', '2027-01-03']];
const util = x => x.weekday <= 5 && !RECESSO.some(([a, b]) => x.toISODate() >= a && x.toISODate() <= b);
if (d.hour >= 17 || !util(d)) { d = d.plus({ days: 1 }).startOf('day'); while (!util(d)) d = d.plus({ days: 1 }); }
let n = dias; while (n > 0) { d = d.plus({ days: 1 }); if (util(d)) n--; }
const previsao = d.toISODate();
const SEM = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
const previsaoTexto = SEM[d.weekday] + ', ' + d.toFormat('dd/MM');
// Linha no card (formato que a máquina de longos já entende)
const agora = DateTime.now().setZone(Z);
const umaLinha = s => String(s || '').replace(/\\s*\\n+\\s*/g, ' / ').replace(/\\[/g, '(').replace(/\\]/g, ')');
const anexos = p.anexos.map(id => 'https://drive.google.com/file/d/' + id + '/view');
const audioLink = p.audio ? 'https://drive.google.com/file/d/' + p.audio + '/view' : '';
let pedido = umaLinha(p.texto);
if (p.msg) pedido += (pedido ? ' / ' : '') + 'Mensagem do cliente: "' + umaLinha(p.msg) + '"';
if (tr) pedido += (pedido ? ' / ' : '') + 'Áudio do cliente: "' + umaLinha(tr) + '"';
if (p.minuto) pedido += ' / no minuto ' + p.minuto;
if (anexos.length) pedido += ' / Anexos: ' + anexos.join(' ');
if (audioLink) pedido += ' / Áudio: ' + audioLink;
const linha = '[Painel ' + agora.toFormat('dd/MM HH:mm') + '] ' + (por ? por + ' (correção pelo painel)' : primeiro + (p.portal ? ' (painel do cliente)' : ' (link de ajustes)')) + (p.assunto ? ' pediu: ' : ' pediu ajuste: ') + pedido + (por || p.portal ? ' / Previsão: ' : ' / Previsão dada ao cliente: ') + previsaoTexto;
const pedacos = s => (String(s).match(/[\\s\\S]{1,1990}/g) || ['']).slice(0, 10).map(x => ({ type: 'text', text: { content: x } }));
const resp = ((cp['Responsável'] || {}).relation || []).length ? cp['Responsável'].relation : (((fp['Responsável principal'] || {}).relation) || []);
let url, metodo, body;
if (p.outro) {
  metodo = 'POST'; url = 'https://api.notion.com/v1/pages';
  body = { parent: { database_id: '74b3076a325749e3bac4ba6659215e48' }, properties: {
    'Entrega': { title: [{ type: 'text', text: { content: nome.toUpperCase() + (p.assunto ? ' | PEDIDO DO CLIENTE: ' + p.assunto + ' ' : por ? ' | AJUSTE PELO PAINEL ' : ' | AJUSTE PELO LINK ') + agora.toFormat('dd/MM') } }] },
    'Cliente': { relation: [{ id: cid }] }, 'Status': { select: { name: p.assunto ? 'A fazer' : 'Ajustes' } }, 'Tipo': { select: { name: tipo } },
    'Prioridade': { select: { name: 'Alta' } }, 'Origem': { select: { name: 'Extra' } }, 'Prazo': { date: { start: previsao } },
    'Responsável': { relation: resp.slice(0, 1).map(r => ({ id: r.id })) }, 'Obs': { rich_text: pedacos(linha) } } };
} else {
  metodo = 'PATCH'; url = 'https://api.notion.com/v1/pages/' + p.card;
  const obs = txt(cp['Obs']);
  body = { properties: { 'Status': { select: { name: 'Ajustes' } }, 'Obs': { rich_text: pedacos(linha + (obs ? '\\n' + obs : '')) } } };
}
const M = { '3ea98c0cdde081299709cf901fac7275': '<@1490768736876237082>', '3ea98c0cdde0812d9cb4c41ce70df4ae': '<@1410287139169763471>' };
const quem = resp.map(r => M[r.id.replace(/-/g, '')]).filter(Boolean).join(' ') || 'Equipe';
const resumo = (p.texto || p.msg || tr || (anexos.length ? 'mandou anexos' : '')).replace(/\\n/g, ' ').slice(0, 300);
const confirmacao = por || p.portal ? '' : 'Olá, ' + primeiro + '! Recebemos seu pedido de ajuste em ' + peca + '.\\n\\nA previsão é ' + previsaoTexto + '. Assim que ficar pronto, avisamos por aqui.\\n\\nÉrica, time de suporte, Grupo Euforia';
return [{ json: { ok: !erro, erro, metodo, url, body: JSON.stringify(body), previsao, previsaoTexto, peca, tipo, fila, dias,
  sql: { cliente_id: cid, cliente: nome, card_id: p.outro ? '' : p.card, peca, tipo, minuto: p.minuto, texto: p.texto, transcricao: tr, anexos: JSON.stringify(anexos.concat(audioLink ? [audioLink] : [])), destino: p.outro ? 'card novo' : 'card da peça', fila, previsao, confirmacao, por, origem: por ? 'painel' : 'cliente', msg_cliente: p.msg },
  discord: (por ? '🔁 **' + por + '** levou para correção: **' + nome + '** · **' + peca + '**' : '🔁 **' + nome + (p.assunto ? '** fez um pedido no painel: **' : p.portal ? '** pediu ajuste no painel em **' : '** pediu ajuste pelo link em **') + peca + '**') + (p.minuto ? ' (minuto ' + p.minuto + ')' : '') + (tr ? ' (áudio transcrito)' : '') + (anexos.length ? ' (' + anexos.length + ' anexo' + (anexos.length > 1 ? 's' : '') + ')' : '') + ':\\n> ' + resumo + (por || p.portal ? '\\nPrevisão: **' : '\\nPrevisão dada ao cliente: **') + previsaoTexto + '**' + (dias > 5 ? ' ⚠️ acima de 5 dias úteis' : '') + '. O card está em ' + (p.assunto ? 'A fazer' : 'Ajustes') + ' no Entregas.\\n' + quem + ', é com vocês.\\n— Érica, time de suporte, Grupo Euforia',
  resposta: erro ? { ok: false, motivo: erro } : { ok: true, previsao, previsaoTexto, peca, destino: p.outro ? 'card novo' : 'card da peça' } } }];` } } });

const valido = node({ type: 'n8n-nodes-base.if', version: 2.2, config: { name: 'Pedido válido?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr('{{ $json.ok }}'), rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' } } } });

const gravarCard = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Gravar no Entregas', credentials: NOTION, parameters: {
  method: expr('{{ $json.metodo }}'), url: expr('{{ $json.url }}'), ...N, sendBody: true, specifyBody: 'json', jsonBody: expr('{{ $json.body }}'), options: {} } } });

const gravarPedido = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Guardar pedido', credentials: PG, parameters: { operation: 'executeQuery',
  query: expr(`ALTER TABLE ajustes_pedido ADD COLUMN IF NOT EXISTS por text, ADD COLUMN IF NOT EXISTS origem text, ADD COLUMN IF NOT EXISTS msg_cliente text, ADD COLUMN IF NOT EXISTS resultado text;
INSERT INTO ajustes_pedido (cliente_id, cliente, card_id, peca, tipo, minuto, texto, transcricao, anexos, destino, fila, previsao, confirmacao, por, origem, msg_cliente)
SELECT x->>'cliente_id', x->>'cliente', coalesce(nullif(x->>'card_id', ''), '{{ $json.id ? $json.id.replace(/-/g, '') : '' }}'), x->>'peca', x->>'tipo', x->>'minuto', x->>'texto', x->>'transcricao', x->>'anexos', x->>'destino', (x->>'fila')::int, (x->>'previsao')::date, x->>'confirmacao', nullif(x->>'por', ''), x->>'origem', nullif(x->>'msg_cliente', '')
FROM (SELECT '{{ JSON.stringify($('Montar pedido').first().json.sql).replace(/'/g, "''") }}'::jsonb AS x) t RETURNING id;`) } } });

const avisar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Avisar no #dia-a-dia', credentials: DISCORD, onError: 'continueRegularOutput', parameters: {
  method: expr("{{ /TESTE/i.test($('Montar pedido').first().json.sql.cliente) ? 'GET' : 'POST' }}"), url: 'https://discord.com/api/v10/channels/1556642691410956339/messages', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendBody: true, specifyBody: 'json', jsonBody: expr("{{ JSON.stringify({ content: $('Montar pedido').first().json.discord.slice(0, 1990) }) }}"), options: {} } } });

const confirmar = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Confirmar na página', parameters: { respondWith: 'json', responseBody: expr("{{ JSON.stringify({ ...$('Montar pedido').first().json.resposta, n: ($('Guardar pedido').first().json || {}).id || null }) }}"), options: {} } } });
const recusar = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Recusar', parameters: { respondWith: 'json', responseBody: expr('{{ JSON.stringify($json.resposta) }}'), options: {} } } });

export default workflow('ajustes-pedido', 'Ajustes | Pedido do link do cliente (V1)')
  .add(gancho).to(ler).to(pessoa).to(conferir).to(link).to(ficha).to(card)
  .to(temAudio.onTrue(baixar.to(nomear.to(transcrever.to(textoAudio.to(fila))))).onFalse(semAudio.to(fila)))
  .add(fila).to(filaMaquina).to(montar)
  .to(valido.onTrue(gravarCard.to(gravarPedido.to(avisar.to(confirmar)))).onFalse(recusar));
