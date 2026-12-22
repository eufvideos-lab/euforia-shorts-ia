// Painel | Conversas · Arquivo e correção (V1)
// Pedido do Henrique (11/12/2026): o Rômulo manda PDF e outros arquivos pelo painel (aba Conversas) e corrige o texto
// de uma mensagem que acabou de mandar. Fluxo separado do "Painel | Conversas com clientes (V1)" para não mexer no que está no ar.
// Webhook euforia-painel-conversas-extra. Ações:
//   arquivo  { chat, nome, mime, base64, legenda }  manda o arquivo no grupo (até 10 MB), legenda com "*Nome:*" na frente.
//   corrigir { chat, msg, texto }                    edita no WhatsApp uma mensagem de texto da própria pessoa, até 15 min depois.
//   apagar   { chat, msg }                           apaga para todos uma mensagem da própria pessoa, até 48 h depois.
// Mesmas travas do envio de texto: acesso pelo token + PIN, só grupo de cliente do suporte, frases proibidas, sem envio 22h–7h
// (correção e apagar valem a qualquer hora), Ismael não manda (resposta dele passa pela diretoria).
import { workflow, node, trigger, ifElse, expr } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const EVO = { httpHeaderAuth: { id: 'MqNLRX9duuYKJSR2', name: 'Evolution API' } };
const gancho = trigger({ type: 'n8n-nodes-base.webhook', version: 2.1, config: { name: 'Arquivo e correção do painel', parameters: {
  httpMethod: 'POST', path: 'euforia-painel-conversas-extra', responseMode: 'responseNode',
  options: { allowedOrigins: 'https://lp.grupoeuforia.tech,https://grupoeuforia.com.br,https://www.grupoeuforia.com.br' } } } });

const ler = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler pedido', parameters: { jsCode:
`const b = ($input.first().json.body) || {};
const u = String(b.u || '').toLowerCase();
const acao = ['arquivo', 'corrigir', 'apagar'].includes(b.acao) ? b.acao : '';
const b64 = acao === 'arquivo' ? String(b.base64 || '').replace(/^data:[^,]*,/, '').replace(/\\s/g, '') : '';
const nome = String(b.nome || 'arquivo').replace(/[\\\\/:*?"<>|\\r\\n]/g, ' ').trim().slice(0, 120) || 'arquivo';
const mime = /^[a-z]+\\/[A-Za-z0-9.+-]+$/.test(String(b.mime || '')) ? b.mime : 'application/octet-stream';
return [{ json: { u: /^[0-9a-f]{24}$/.test(u) ? u : 'x', pin: String(b.pin || '').replace(/[^0-9]/g, '').slice(0, 6), acao,
  chat: /^[0-9-]{6,40}@g[.]us$/.test(String(b.chat || '')) ? b.chat : '',
  msg: /^[A-Za-z0-9_-]{6,80}$/.test(String(b.msg || '')) ? b.msg : '',
  texto: String(b.acao === 'arquivo' ? (b.legenda || '') : (b.texto || '')).split(String.fromCharCode(13)).join('').trim().slice(0, 3000),
  nome, mime, base64: /^[A-Za-z0-9+/=]+$/.test(b64) ? b64 : '', bytes: Math.floor(b64.length * 3 / 4) } }];` } } });

const pessoa = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Achar pessoa', alwaysOutputData: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: { __rl: true, mode: 'id', value: 'ilXDZWGAcOjoajx7', cachedResultName: 'Painel equipe · acesso' },
  matchType: 'allConditions', filters: { conditions: [{ keyName: 'token', condition: 'eq', keyValue: expr('{{ $json.u }}') }] }, limit: 1 } } });

const validar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Validar acesso', parameters: { jsCode:
`const p = $('Ler pedido').first().json;
const r = $input.first().json || {};
const ok = !!r.token && r.token === p.u && r.ativo === true && String(r.pin) === p.pin && ['revisor', 'calls', 'diretor', 'teste'].includes(r.papel);
let motivo = ok ? '' : 'acesso';
if (!motivo && !p.acao) motivo = 'acao';
else if (!motivo && !p.chat) motivo = 'grupo';
else if (!motivo && p.acao === 'arquivo' && !p.base64) motivo = 'arquivo';
else if (!motivo && p.acao === 'arquivo' && p.bytes > 10 * 1024 * 1024) motivo = 'grande';
else if (!motivo && p.acao !== 'arquivo' && !p.msg) motivo = 'mensagem';
else if (!motivo && p.acao === 'corrigir' && p.texto.length < 2) motivo = 'texto';
return [{ json: { ok: !motivo, acao: p.acao, chat: p.chat || '-', msg: p.msg || '-', nome: r.nome || '', papel: r.papel || '',
  diretor: r.papel === 'diretor', teste: r.papel === 'teste', resposta: { ok: false, motivo } } }];` } } });

const acessoOk = ifElse({ version: 2.2, config: { name: 'Acesso válido?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: expr('{{ $json.ok }}'), rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' } } } });

const recusar = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Recusar', parameters: {
  respondWith: 'json', responseBody: expr('{{ JSON.stringify($json.resposta) }}'), options: {} } } });

const conferir = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Conferir grupo e mensagem', credentials: PG, parameters: { operation: 'executeQuery', query:
`WITH internos AS (
  SELECT DISTINCT chat_id FROM chats
  WHERE nome ILIKE ANY (ARRAY['%pend%ncias%','%euforia | marketing%','%central de gest%','%sala de guerra%','%teste wo%','%aquecimento%'])
)
SELECT (SELECT c.nome FROM chats c WHERE c.chat_id = $1 AND c.origem LIKE 'suporte%' AND c.nome IS NOT NULL LIMIT 1) AS grupo,
  ($1 IN (SELECT chat_id FROM internos)) AS interno,
  (SELECT json_build_object('origem', m.origem, 'tipo', m.tipo, 'texto', m.texto, 'min', extract(epoch FROM now() - m.enviado_em) / 60)
     FROM mensagens m WHERE m.msg_id = $2 AND m.chat_id = $1 AND m.from_me AND m.origem LIKE 'suporte%'
     ORDER BY m.enviado_em LIMIT 1) AS alvo;`,
  options: { queryReplacement: expr('{{ [ $json.chat, $json.msg ] }}') } } } });

const preparar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Preparar envio', parameters: { jsCode:
`const v = $('Validar acesso').first().json;
const p = $('Ler pedido').first().json;
const g = $input.first().json || {};
// Frases proibidas a cliente (Henrique, 18/11): mesmas do envio de texto.
const PROIB = [
  /\\b(voce|vc|ce)\\s+(tem|ta|esta)\\s+(toda\\s+|total\\s+|muita\\s+|completa\\s+)?(a\\s+)?razao\\b|\\btem\\s+toda\\s+(a\\s+)?razao\\b|\\bcom\\s+(toda|muita)\\s+razao\\b|\\bfaz\\s+(todo|total|muito)\\s+(o\\s+)?sentido\\b|\\bvoce\\s+esta\\s+cert[oa]\\b|\\b(entendo|compreendo)\\s+(perfeitamente\\s+|totalmente\\s+)?(a\\s+|sua\\s+|a\\s+sua\\s+)?(frustracao|insatisfacao|chateacao)/,
  /\\bagencias?\\b/,
  /\\b(erro|erros|erramos|errei|falha|falhas|falhamos|atraso|atrasos|atrasou|atrasamos|atrasad[oa]s?|demoramos|demorou|demora|gargalos?|oscilacao|oscilacoes|instabilidade|desculpa|desculpas|desculpe|perdao|lamentamos|deixamos\\s+a\\s+desejar)\\b|\\bsentimos\\s+muito\\b|\\bfase\\s+de\\s+ajustes?\\b|\\bproblemas?\\s+intern|\\bqueda\\s+(na|no|da|do)\\s+(recorrencia|ritmo|frequencia|constancia)/,
  /\\b(inteligencia\\s+artificial|chatgpt|gpt|robo|robos)\\b/,
  /\\b(henrique|flau)\\b/
];
const semAcento = s => String(s || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase();
const proibido = t => PROIB.some(r => r.test(semAcento(t))) || /(^|[^A-Za-z])IAs?([^A-Za-z]|$)/.test(String(t || ''));
const nome = String(v.nome || '').split(' ')[0];
const slug = nome.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const assinar = t => v.diretor ? (t ? t + String.fromCharCode(10, 10) : '') + '*Érica, time de suporte, Grupo Euforia*' : '*' + nome + ':*' + (t ? ' ' + t : '');
const h = DateTime.now().setZone('America/Recife').hour;
const a = g.alvo || null;
let motivo = '';
if (!g.grupo || g.interno) motivo = 'grupo';
else if (v.teste && !/teste/i.test(g.grupo)) motivo = 'grupo';
else if (!v.diretor && ['ismael'].includes(slug)) motivo = 'sodiretoria';
else if (v.acao === 'arquivo' && !v.diretor && (h >= 22 || h < 7)) motivo = 'noite';
else if (v.acao !== 'apagar' && !v.diretor && p.texto && proibido(p.texto)) motivo = 'proibido';
else if (v.acao !== 'arquivo') {
  if (!a) motivo = 'naoachei';
  else if (!v.diretor && !String(a.texto || '').startsWith('*' + nome + ':*')) motivo = 'outra';
  else if (v.acao === 'corrigir' && !['conversation', 'extendedTextMessage'].includes(a.tipo)) motivo = 'sotexto';
  else if (v.acao === 'corrigir' && Number(a.min) > 15) motivo = 'prazo';
  else if (v.acao === 'apagar' && Number(a.min) > 48 * 60) motivo = 'prazo';
}
let pedidos = [], novo = '';
if (!motivo && v.acao === 'arquivo') {
  const m = p.mime;
  const tipo = /^image\\/(jpeg|png|webp)$/.test(m) ? 'image' : /^video\\/mp4$/.test(m) ? 'video' : 'document';
  const legenda = assinar(p.texto);
  novo = '[arquivo] ' + p.nome + (p.texto ? ' · ' + p.texto : '');
  const corpo = { number: v.chat, mediatype: tipo, mimetype: m, caption: legenda, media: p.base64, fileName: p.nome };
  const ordem = (!v.diretor && slug ? ['suporte-' + slug] : []).concat(['suporte']);
  pedidos = ordem.map(i => ({ metodo: 'POST', url: 'https://api.grupoeuforia.tech/message/sendMedia/' + i, corpo, via: i }));
} else if (!motivo && v.acao === 'corrigir') {
  novo = assinar(p.texto);
  const corpo = { number: v.chat, key: { remoteJid: v.chat, fromMe: true, id: v.msg }, text: novo };
  pedidos = [{ metodo: 'POST', url: 'https://api.grupoeuforia.tech/chat/updateMessage/' + a.origem, corpo, via: a.origem }];
} else if (!motivo && v.acao === 'apagar') {
  const corpo = { id: v.msg, fromMe: true, remoteJid: v.chat };
  pedidos = [{ metodo: 'DELETE', url: 'https://api.grupoeuforia.tech/chat/deleteMessageForEveryone/' + a.origem, corpo, via: a.origem }];
}
while (pedidos.length && pedidos.length < 2) pedidos.push(pedidos[0]);
return [{ json: { ok: !motivo, acao: v.acao, chat: v.chat, msg: v.msg, grupo: g.grupo || '', novo, pedidos, resposta: { ok: false, motivo } } }];` } } });

const podeMandar = ifElse({ version: 2.2, config: { name: 'Pode mandar?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: expr('{{ $json.ok }}'), rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' } } } });

const chamar1 = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Chamar WhatsApp 1', credentials: EVO, parameters: {
  method: expr("{{ $('Preparar envio').first().json.pedidos[0].metodo }}"),
  url: expr("{{ $('Preparar envio').first().json.pedidos[0].url }}"),
  authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendBody: true, specifyBody: 'json', jsonBody: expr("{{ JSON.stringify($('Preparar envio').first().json.pedidos[0].corpo) }}"),
  options: { timeout: 120000, response: { response: { neverError: true, fullResponse: true } } } } } });
const chamar2 = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Chamar WhatsApp 2', credentials: EVO, parameters: {
  method: expr("{{ $('Preparar envio').first().json.pedidos[1].metodo }}"),
  url: expr("{{ $('Preparar envio').first().json.pedidos[1].url }}"),
  authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendBody: true, specifyBody: 'json', jsonBody: expr("{{ JSON.stringify($('Preparar envio').first().json.pedidos[1].corpo) }}"),
  options: { timeout: 120000, response: { response: { neverError: true, fullResponse: true } } } } } });

const saiu1 = ifElse({ version: 2.2, config: { name: 'Saiu no 1?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: expr('{{ $json.statusCode >= 200 && $json.statusCode < 300 }}'), rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' } } } });

const resultado = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Resultado', parameters: { jsCode:
`const r = $input.first().json || {};
const v = $('Validar acesso').first().json;
const c = $('Preparar envio').first().json;
const ok = r.statusCode >= 200 && r.statusCode < 300;
const via = ok ? c.pedidos[$('Chamar WhatsApp 2').isExecuted ? 1 : 0].via : '';
const corpo = r.body || {};
const id = (corpo.key && corpo.key.id) || '';
const erro = ok ? '' : String((corpo.response && JSON.stringify(corpo.response.message || '')) || corpo.message || r.statusCode || '').slice(0, 300);
return [{ json: { quando: new Date().toISOString(), nome: v.nome, chat_id: v.chat, grupo: c.grupo,
  texto: (c.acao === 'arquivo' ? '' : c.acao === 'corrigir' ? '[correção] ' : '[apagou] ') + (c.acao === 'apagar' ? v.msg : c.novo), ok,
  acao: c.acao, msg: v.msg, novo: c.novo, erro,
  resposta: ok ? { ok: true, via, id, texto: c.novo } : { ok: false, motivo: c.acao === 'corrigir' && /15 minutes|not found/i.test(erro) ? 'prazo' : 'whatsapp' } } }];` } } });

const atualizar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Atualizar histórico', credentials: PG, alwaysOutputData: true, parameters: { operation: 'executeQuery', query:
`UPDATE mensagens SET texto = CASE WHEN $2 = 'apagar' THEN '🚫 Mensagem apagada' ELSE $3 END,
  tipo = CASE WHEN $2 = 'apagar' THEN 'apagadaPainel' ELSE tipo END
WHERE $4 AND $2 IN ('corrigir', 'apagar') AND msg_id = $1;
SELECT 1 AS feito;`,
  options: { queryReplacement: expr('{{ [ $json.msg, $json.acao, $json.novo, $json.ok ] }}') } } } });

const registrar = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Registrar envio', executeOnce: true, parameters: {
  resource: 'row', operation: 'insert', dataTableId: { __rl: true, mode: 'id', value: 'Ygn3HyERIHdHpva4', cachedResultName: 'Painel · conversas enviadas' },
  columns: { mappingMode: 'defineBelow', value: {
    quando: expr("{{ $('Resultado').first().json.quando }}"), nome: expr("{{ $('Resultado').first().json.nome }}"),
    chat_id: expr("{{ $('Resultado').first().json.chat_id }}"), grupo: expr("{{ $('Resultado').first().json.grupo }}"),
    texto: expr("{{ $('Resultado').first().json.texto }}"), ok: expr("{{ $('Resultado').first().json.ok }}") },
    matchingColumns: [], schema: [
      { id: 'quando', displayName: 'quando', required: false, defaultMatch: false, display: true, type: 'dateTime', canBeUsedToMatch: true },
      { id: 'nome', displayName: 'nome', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
      { id: 'chat_id', displayName: 'chat_id', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
      { id: 'grupo', displayName: 'grupo', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
      { id: 'texto', displayName: 'texto', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
      { id: 'ok', displayName: 'ok', required: false, defaultMatch: false, display: true, type: 'boolean', canBeUsedToMatch: true }] },
  options: {} } } });

const responder = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Responder', parameters: {
  respondWith: 'json', responseBody: expr("{{ JSON.stringify($('Resultado').first().json.resposta) }}"), options: {} } } });

const recusarEnvio = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Recusar envio', parameters: {
  respondWith: 'json', responseBody: expr('{{ JSON.stringify($json.resposta) }}'), options: {} } } });

const fim = resultado.to(atualizar.to(registrar.to(responder)));

export default workflow('painel-conversas-extra', 'Painel | Conversas · Arquivo e correção (V1)')
  .add(gancho).to(ler).to(pessoa).to(validar).to(acessoOk
    .onTrue(conferir.to(preparar.to(podeMandar
      .onTrue(chamar1.to(saiu1.onTrue(fim).onFalse(chamar2.to(resultado))))
      .onFalse(recusarEnvio))))
    .onFalse(recusar));
