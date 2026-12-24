// Painel | Fila de gravação no Notion (V1) · 24/12/2026
// Pedido, aprovação e escolha do cliente são guardados primeiro no nosso banco, na tabela notion_fila. Este fluxo leva ao Notion,
// a cada minuto, até 20 por rodada e 2 por segundo, para muitos clientes ao mesmo tempo não estourarem o limite do Notion.
// Falhou: tenta de novo na rodada seguinte. Na 10ª falha avisa a equipe; na 30ª para (status erro).
import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const NOTION = { httpHeaderAuth: { id: 'VYOze6gUMvjy3QXF', name: 'Notion Euforia' } };
const DISCORD = { httpHeaderAuth: { id: 'PY2ZcN5kAVFaS1io', name: 'Discord Bot' } };
const NH = { parameters: [{ name: 'Notion-Version', value: '2022-06-28' }] };
const RITMO = { batching: { batch: { batchSize: 1, batchInterval: 500 } }, timeout: 20000 };

const cada = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'A cada minuto', parameters: { rule: { interval: [{ field: 'minutes', minutesInterval: 1 }] } } } });

const garantir = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Garantir tabelas', credentials: PG, alwaysOutputData: true, parameters: { operation: 'executeQuery', query:
`CREATE TABLE IF NOT EXISTS notion_fila (id serial PRIMARY KEY, origem text NOT NULL, ref_id int, cliente text, metodo text NOT NULL, page_id text NOT NULL, props jsonb NOT NULL, linha text,
  status text NOT NULL DEFAULT 'pendente', tentativas int NOT NULL DEFAULT 0, erro text, notion_id text, criado timestamptz NOT NULL DEFAULT now(), tentado timestamptz, feito timestamptz);
CREATE INDEX IF NOT EXISTS notion_fila_aberta ON notion_fila (id) WHERE status IN ('pendente', 'enviando');
CREATE TABLE IF NOT EXISTS painel_autorizacao (id serial PRIMARY KEY, cliente_id text NOT NULL, acesso_id text NOT NULL, pessoa text, papel text, modo text NOT NULL, texto text NOT NULL, criado timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS painel_autorizacao_cliente ON painel_autorizacao (cliente_id, criado DESC);
CREATE INDEX IF NOT EXISTS notion_cache_cliente ON notion_cache USING gin ((props->'Cliente'->'relation') jsonb_path_ops) WHERE NOT arquivado;`, options: {} } } });

// "enviando" há mais de 5 minutos é rodada que caiu no meio: volta para a fila.
const pegar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Pegar da fila', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery', query:
`WITH v AS (SELECT id FROM notion_fila WHERE status = 'pendente' OR (status = 'enviando' AND tentado < now() - interval '5 minutes') ORDER BY id LIMIT 20 FOR UPDATE SKIP LOCKED),
u AS (UPDATE notion_fila f SET status = 'enviando', tentativas = tentativas + 1, tentado = now() FROM v WHERE f.id = v.id RETURNING f.id, f.origem, f.ref_id, f.cliente, f.metodo, f.page_id, f.props, f.linha, f.tentativas)
SELECT * FROM u ORDER BY id`, options: {} } } });

// Card que já existe: lê como está agora, para a linha nova entrar no topo da Obs sem apagar o que a equipe escreveu.
const atual = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Como está no Notion', credentials: NOTION, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  method: 'GET', url: expr("https://api.notion.com/v1/{{ $json.metodo === 'POST' ? 'databases' : 'pages' }}/{{ $json.page_id }}"),
  authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendHeaders: true, headerParameters: NH, options: RITMO } } });

const preparar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Preparar gravação', parameters: { jsCode:
`const fila = $('Pegar da fila').all().map(i => i.json);
const pedacos = s => (String(s).match(/[\\s\\S]{1,1990}/g) || ['']).slice(0, 10).map(x => ({ type: 'text', text: { content: x } }));
return $input.all().map((it, n) => {
  const f = fila[n], a = it.json || {}, leu = !!a.object && !a.error && !!a.id;
  const props = Object.assign({}, f.props);
  if (f.linha) { const obs = (((a.properties || {})['Obs'] || {}).rich_text || []).map(t => t.plain_text).join('').trim(); props['Obs'] = { rich_text: pedacos(f.linha + (obs.includes(f.linha) ? '' : obs ? '\\n' + obs : '')) }; if (obs.includes(f.linha)) props['Obs'] = { rich_text: pedacos(obs) }; }
  // Não leu: não grava às cegas; manda corpo vazio (não muda nada) e a linha volta para a fila.
  const novo = f.metodo === 'POST';
  return { json: { leu, metodo: f.metodo, url: 'https://api.notion.com/v1/pages' + (novo ? '' : '/' + f.page_id),
    corpo: !leu ? '{}' : JSON.stringify(novo ? { parent: { database_id: f.page_id }, properties: props } : { properties: props }) } };
});` } } });

const gravar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Gravar no Notion', credentials: NOTION, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  method: expr('{{ $json.metodo }}'), url: expr('{{ $json.url }}'), authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendHeaders: true, headerParameters: NH,
  sendBody: true, specifyBody: 'json', jsonBody: expr('{{ $json.corpo }}'), options: RITMO } } });

const conferir = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Conferir resultado', parameters: { jsCode:
`const fila = $('Pegar da fila').all().map(i => i.json), prep = $('Preparar gravação').all().map(i => i.json);
const out = $input.all().map((it, n) => {
  const f = fila[n], r = it.json || {}, ok = prep[n].leu && r.object === 'page' && !!r.id && !r.error;
  const e = r.error || r;
  return { id: f.id, origem: f.origem, ref_id: f.ref_id, cliente: f.cliente, metodo: f.metodo, tentativas: f.tentativas, ok,
    erro: ok ? null : String(e.message || e.description || JSON.stringify(e)).slice(0, 300), notion_id: ok ? r.id.replace(/-/g, '') : null,
    db: ok ? ({ '74b3076a325749e3bac4ba6659215e48': 'entregas', '3ddc91b406be49e98e630c298d9162d8': 'clientes' })[String((r.parent || {}).database_id || '').replace(/-/g, '')] || null : null,
    props: ok ? r.properties : null, criado: r.created_time || null, editado: r.last_edited_time || null };
});
const avisar = out.filter(o => !o.ok && o.tentativas === 10 && !/TESTE/i.test(o.cliente || ''));
return [{ json: { linhas: Buffer.from(JSON.stringify(out), 'utf8').toString('base64'), falhas: out.filter(o => !o.ok).length,
  aviso: avisar.length ? '⚠️ ' + avisar.length + (avisar.length > 1 ? ' pedidos feitos' : ' pedido feito') + ' no painel do cliente ainda não ' + (avisar.length > 1 ? 'viraram' : 'virou') + ' card. O pedido está guardado e a diretoria está resolvendo.\\n— Érica, time de suporte, Grupo Euforia' : '' } }];` } } });

const marcar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Marcar na fila e na cópia', credentials: PG, alwaysOutputData: true, parameters: { operation: 'executeQuery', query:
`WITH x AS (SELECT * FROM jsonb_to_recordset(convert_from(decode($1, 'base64'), 'UTF8')::jsonb) AS r(id int, origem text, ref_id int, metodo text, tentativas int, ok boolean, erro text, notion_id text, db text, props jsonb, criado timestamptz, editado timestamptz)),
f AS (UPDATE notion_fila q SET status = CASE WHEN x.ok THEN 'feito' WHEN x.tentativas >= 30 THEN 'erro' ELSE 'pendente' END, erro = x.erro, notion_id = x.notion_id, feito = CASE WHEN x.ok THEN now() END FROM x WHERE q.id = x.id RETURNING 1),
p AS (UPDATE ajustes_pedido a SET card_id = x.notion_id FROM x WHERE x.ok AND x.origem = 'pedido' AND x.metodo = 'POST' AND a.id = x.ref_id RETURNING 1),
u AS (SELECT DISTINCT ON (db, notion_id) * FROM x WHERE ok AND db IS NOT NULL ORDER BY db, notion_id, id DESC),
c AS (INSERT INTO notion_cache (db, id, props, criado, editado, arquivado, visto_em, fixo_ate) SELECT db, notion_id, props, criado, editado, false, now(), now() + interval '3 minutes' FROM u
  ON CONFLICT (db, id) DO UPDATE SET props = EXCLUDED.props, editado = EXCLUDED.editado, arquivado = false, visto_em = now(), fixo_ate = EXCLUDED.fixo_ate RETURNING 1)
SELECT (SELECT count(*) FROM f) AS fila, (SELECT count(*) FROM c) AS copia`, options: { queryReplacement: expr('{{ [ $json.linhas ] }}') } } } });

const temAviso = node({ type: 'n8n-nodes-base.if', version: 2.2, config: { name: 'Falhou 10 vezes?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr("{{ $('Conferir resultado').first().json.aviso }}"), rightValue: '', operator: { type: 'string', operation: 'notEmpty', singleValue: true } }], combinator: 'and' } } } });
const avisar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Avisar no #dia-a-dia', credentials: DISCORD, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: 'https://discord.com/api/v10/channels/1556642691410956339/messages', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendBody: true, specifyBody: 'json', jsonBody: expr("{{ JSON.stringify({ content: $('Conferir resultado').first().json.aviso }) }}"), options: {} } } });

export default workflow('fila-notion', 'Painel | Fila de gravação no Notion (V1)')
  .add(cada).to(garantir).to(pegar).to(atual).to(preparar).to(gravar).to(conferir).to(marcar).to(temAviso.onTrue(avisar));
