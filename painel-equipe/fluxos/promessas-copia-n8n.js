import { workflow, node, trigger } from '@n8n/workflow-sdk';

const relogio = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.2, config: { name: 'De 2 em 2 minutos', parameters: { rule: { interval: [{ field: 'minutes', minutesInterval: 2 }] } } } });

const hora = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Janela', parameters: { jsCode: `const agora = DateTime.now().setZone('America/Recife');
if (agora.hour < 6 || agora.hour >= 23) return [];
return [{ json: { desde: agora.minus({ days: 3 }).toUTC().toISO() } }];
` } } });

const ler = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Ler promessas', parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/databases/824c669471e5424d8c846936a63c16d4/query',
  authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: { parameters: [{ name: 'Notion-Version', value: '2022-06-28' }] },
  sendBody: true, specifyBody: 'json',
  jsonBody: '={{ JSON.stringify({ filter: { or: [ ...["Prometido","Com card","Em risco","Atrasado"].map(s => ({ property: "Status", select: { equals: s } })), { timestamp: "last_edited_time", last_edited_time: { on_or_after: $json.desde } } ] }, page_size: 100 }) }}',
  options: { pagination: { pagination: { paginationMode: 'updateAParameterInEachRequest', parameters: { parameters: [{ type: 'body', name: 'start_cursor', value: '={{ $response.body.next_cursor }}' }] }, paginationCompleteWhen: 'other', completeExpression: '={{ !$response.body.has_more }}', limitPagesFetched: true, maxRequests: 15 } } }
}, credentials: { httpHeaderAuth: { id: 'VYOze6gUMvjy3QXF', name: 'Notion Euforia' } } } });

const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar lote', parameters: { jsCode: `const rows = [];
for (const it of $input.all()) for (const p of (it.json.results || [])) rows.push({ id: String(p.id).replace(/-/g, ''), props: p.properties || {}, criado: p.created_time, editado: p.last_edited_time });
if (!rows.length) return [];
return [{ json: { n: rows.length, lote: JSON.stringify(rows).replace(/\\$prom7\\$/g, '') } }];
` } } });

const gravar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Gravar na cópia', parameters: {
  operation: 'executeQuery',
  query: "=CREATE TABLE IF NOT EXISTS promessas_cache (id TEXT PRIMARY KEY, props JSONB, criado TIMESTAMPTZ, editado TIMESTAMPTZ, visto_em TIMESTAMPTZ DEFAULT now());\nINSERT INTO promessas_cache (id, props, criado, editado, visto_em)\nSELECT x->>'id', x->'props', (x->>'criado')::timestamptz, (x->>'editado')::timestamptz, now()\nFROM jsonb_array_elements($prom7${{ $json.lote }}$prom7$::jsonb) x\nON CONFLICT (id) DO UPDATE SET props = EXCLUDED.props, editado = EXCLUDED.editado, visto_em = now();\nSELECT count(*) AS total FROM promessas_cache;",
  options: {}
}, credentials: { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } } } });

export default workflow('promessas-copia', 'Promessas | Cópia para o telão (V1)')
  .add(relogio).to(hora).to(ler).to(montar).to(gravar);
