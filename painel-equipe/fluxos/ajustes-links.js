import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const NOTION = { httpHeaderAuth: { id: 'VYOze6gUMvjy3QXF', name: 'Notion Euforia' } };

const cada = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'A cada hora', parameters: { rule: { interval: [{ field: 'hours', hoursInterval: 1 }] } } } });

const tabelas = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Criar tabelas', credentials: PG, parameters: { operation: 'executeQuery', query:
`CREATE TABLE IF NOT EXISTS ajustes_link (cliente_id text PRIMARY KEY, token text UNIQUE NOT NULL, cliente text, ativo boolean DEFAULT true, criado timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS ajustes_pedido (id serial PRIMARY KEY, cliente_id text, cliente text, card_id text, peca text, tipo text, minuto text, texto text, transcricao text, anexos text, destino text, fila int, previsao date, criado timestamptz DEFAULT now(), confirmacao text, confirmacao_status text DEFAULT 'rascunho');
SELECT 1 AS ok;` } } });

const clientes = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Clientes ativos', credentials: NOTION, executeOnce: true, parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/databases/3ddc91b406be49e98e630c298d9162d8/query',
  authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: { parameters: [{ name: 'Notion-Version', value: '2022-06-28' }] },
  sendBody: true, specifyBody: 'json', jsonBody: '{"page_size":100,"filter":{"property":"Situação","select":{"equals":"Ativo"}}}', options: {} } } });

const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar lista', parameters: { jsCode:
`const r = $input.first().json.results || [];
const lista = r.map(p => ({ id: p.id.replace(/-/g, ''), nome: ((p.properties['Cliente'] || {}).title || []).map(t => t.plain_text).join('').trim() })).filter(x => x.nome && !/TESTE/i.test(x.nome));
return [{ json: { n: lista.length, sql: JSON.stringify(lista).replace(/'/g, "''") } }];` } } });

const gravar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Gravar links', credentials: PG, parameters: { operation: 'executeQuery', query:
expr(`INSERT INTO ajustes_link (cliente_id, token, cliente)
SELECT x->>'id', replace(gen_random_uuid()::text, '-', ''), x->>'nome' FROM jsonb_array_elements('{{ $json.sql }}'::jsonb) x
ON CONFLICT (cliente_id) DO UPDATE SET cliente = EXCLUDED.cliente, ativo = true;
UPDATE ajustes_link SET ativo = false WHERE {{ $json.n }} > 10 AND cliente NOT ILIKE 'TESTE%' AND cliente_id NOT IN (SELECT x->>'id' FROM jsonb_array_elements('{{ $json.sql }}'::jsonb) x);
SELECT count(*) FILTER (WHERE ativo) AS ativos, count(*) AS total FROM ajustes_link;`) } } });


export default workflow('ajustes-links', 'Ajustes | Links dos clientes (V1)')
  .add(cada).to(tabelas).to(clientes).to(montar).to(gravar);
