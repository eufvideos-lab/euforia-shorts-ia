// Portal | Aprovar ou pedir ajuste (V1) · czoYg3PKyxNgTJ6b
// 24/12/2026: confere tudo pela cópia no nosso banco (notion_cache), grava a resposta do cliente aqui primeiro (notion_fila) e
// responde na hora. O Notion recebe depois, pelo fluxo painel-cliente/fluxos/fila-notion.js.
import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const DISCORD = { httpHeaderAuth: { id: 'PY2ZcN5kAVFaS1io', name: 'Discord Bot' } };
const ORIG = 'https://lp.grupoeuforia.tech,https://grupoeuforia.com.br,https://www.grupoeuforia.com.br';

const gancho = trigger({ type: 'n8n-nodes-base.webhook', version: 2.1, config: { name: 'Cliente aprova ou pede ajuste', parameters: { httpMethod: 'POST', path: 'euforia-portal-acao', responseMode: 'responseNode', options: { allowedOrigins: ORIG } }, webhookId: '8668988e-9f99-4e66-8550-f4a32eb52df2' } });

const ler = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler pedido', parameters: { jsCode:
`const b = ($input.first().json.body) || {};
const limpa = v => String(v || '').replace(/-/g, '').toLowerCase();
const id = limpa(b.a), card = limpa(b.card), ok32 = v => /^[0-9a-f]{32}$/.test(v), Z32 = '00000000000000000000000000000000';
return [{ json: { id: ok32(id) ? id : Z32, card: ok32(card) ? card : Z32, acao: ['aprovar', 'ajuste'].includes(b.acao) ? b.acao : '',
  texto: String(b.texto || '').trim().slice(0, 1500), tc: String(b.minuto || '').trim().slice(0, 12) } }];` } } });

const banco = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Ler do nosso banco', credentials: PG, alwaysOutputData: true, parameters: { operation: 'executeQuery', query:
`WITH a AS (SELECT props, replace(props->'Cliente'->'relation'->0->>'id', '-', '') AS cid FROM notion_cache WHERE db = 'portal_acessos' AND id = $1 AND NOT arquivado AND props->'Ativo'->>'checkbox' = 'true')
SELECT a.cid, a.props AS acesso, (SELECT props FROM notion_cache WHERE db = 'clientes' AND id = a.cid AND NOT arquivado) AS ficha, (SELECT props FROM notion_cache WHERE db = 'entregas' AND id = $2 AND NOT arquivado) AS card FROM a`,
  options: { queryReplacement: expr('{{ [ $json.id, $json.card ] }}') } } } });

const validar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Validar pedido', parameters: { jsCode:
`const p = $('Ler pedido').first().json, B = $input.first().json || {};
const txt = v => { if (!v) return ''; const a = v.title || v.rich_text; if (a) return a.map(t => t.plain_text).join('').trim(); if (v.select) return v.select.name; return ''; };
const ac = B.acesso || {}, fp = B.ficha || {}, cp = B.card || {};
const nome = txt(fp['Cliente']), pessoa = txt(ac['Pessoa']).replace(/\\s*\\(.*?\\)\\s*$/, '');
const doCliente = !!B.cid && ((cp['Cliente'] || {}).relation || []).some(r => r.id.replace(/-/g, '') === B.cid);
let erro = '';
if (!nome || !doCliente) erro = 'link';
else if (!p.acao) erro = 'acao';
else if (!['Dono', 'Sócio'].includes(txt(ac['Papel']))) erro = 'papel';
else if (txt(cp['Status']) !== 'Aguardando cliente') erro = 'status';
else if (p.acao === 'ajuste' && p.texto.length < 3) erro = 'texto';
const agora = DateTime.now().setZone('America/Recife'), titulo = txt(cp['Entrega']);
const status = p.acao === 'aprovar' ? 'Aprovado' : 'Ajustes';
const linha = '[Portal ' + agora.toFormat('dd/MM HH:mm') + '] ' + pessoa + (p.acao === 'aprovar' ? ' aprovou pelo portal.' : ' pediu ajuste pelo portal' + (p.tc ? ' (minuto ' + p.tc + ')' : '') + ': ' + p.texto);
const props = { 'Status': { select: { name: status } } };
if (p.acao === 'aprovar') props['Concluído em'] = { date: { start: agora.toISODate() } };
const M = { '3ea98c0cdde081299709cf901fac7275': '<@1490768736876237082>', '3ea98c0cdde0812d9cb4c41ce70df4ae': '<@1410287139169763471>' };
const quem = ((fp['Responsável principal'] || {}).relation || []).map(r => M[r.id.replace(/-/g, '')]).filter(Boolean).join(' ') || 'Equipe';
const aviso = p.acao === 'aprovar'
  ? '✅ **' + pessoa + '** (' + nome + ') aprovou pelo portal: **' + titulo + '**. ' + quem + ', pode seguir para a postagem.'
  : '🔁 **' + pessoa + '** (' + nome + ') pediu ajuste pelo portal em **' + titulo + '**' + (p.tc ? ' (minuto ' + p.tc + ')' : '') + ':\\n> ' + p.texto.replace(/\\n/g, '\\n> ') + '\\n' + quem + ', o card voltou para Ajustes.';
const b64 = v => Buffer.from(String(v), 'utf8').toString('base64');
return [{ json: { ok: !erro, teste: /TESTE/i.test(nome), card: p.card, status, dados: b64(JSON.stringify({ cliente: nome, props, linha })),
  discord: JSON.stringify({ content: (aviso + '\\n— Érica, time de suporte, Grupo Euforia').slice(0, 1990) }), resposta: erro ? { ok: false, motivo: erro } : { ok: true, acao: p.acao } } }];` } } });

const valido = node({ type: 'n8n-nodes-base.if', version: 2.2, config: { name: 'Pedido válido?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr('{{ $json.ok }}'), rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' } } } });

// O UPDATE só pega card ainda em "Aguardando cliente": dois toques seguidos (ou dois sócios) contam uma vez só.
const guardar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Guardar resposta', credentials: PG, alwaysOutputData: true, parameters: { operation: 'executeQuery', query:
`WITH d AS (SELECT convert_from(decode($1, 'base64'), 'UTF8')::jsonb AS j),
copia AS (UPDATE notion_cache SET props = props || jsonb_build_object('Status', jsonb_build_object('type', 'select', 'select', jsonb_build_object('name', $3::text))), editado = now()
  WHERE db = 'entregas' AND id = $2 AND props->'Status'->'select'->>'name' = 'Aguardando cliente' RETURNING id),
fil AS (INSERT INTO notion_fila (origem, cliente, metodo, page_id, props, linha) SELECT 'resposta', j->>'cliente', 'PATCH', copia.id, j->'props', j->>'linha' FROM d, copia RETURNING id)
SELECT count(*)::int AS gravou FROM fil`, options: { queryReplacement: expr('{{ [ $json.dados, $json.card, $json.status ] }}') } } } });

const confirmar = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Confirmar ao cliente', parameters: { respondWith: 'json', responseBody: expr("{{ JSON.stringify($json.gravou ? $('Validar pedido').first().json.resposta : { ok: false, motivo: 'status' }) }}"), options: {} } } });
const recusar = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Recusar pedido', parameters: { respondWith: 'json', responseBody: expr('{{ JSON.stringify($json.resposta) }}'), options: {} } } });
const deveAvisar = node({ type: 'n8n-nodes-base.if', version: 2.2, config: { name: 'Avisar a equipe?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr("{{ $('Guardar resposta').first().json.gravou > 0 && !$('Validar pedido').first().json.teste }}"), rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' } } } });
const avisar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Avisar no #dia-a-dia', credentials: DISCORD, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: 'https://discord.com/api/v10/channels/1556642691410956339/messages', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendBody: true, specifyBody: 'json', jsonBody: expr("{{ $('Validar pedido').first().json.discord }}"), options: {} } } });

export default workflow('portal-acao', 'Portal | Aprovar ou pedir ajuste (V1)')
  .add(gancho).to(ler).to(banco).to(validar)
  .to(valido.onTrue(guardar.to(confirmar.to(deveAvisar.onTrue(avisar)))).onFalse(recusar));
