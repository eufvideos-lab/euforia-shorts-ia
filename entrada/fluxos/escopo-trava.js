// Produção | Trava de escopo dos ajustes (V1)
// MODO SOMBRA: de hora em hora lista as peças que chegaram ao limite de voltas de ajuste e grava em escopo_alerta.
// Não bloqueia pedido, não muda card e não avisa ninguém.
// Limite decidido pelo Henrique em 15/12/2026: 2 voltas de ajuste por peça em todos os planos.
// voltas = 2 e a peça em Ajustes: está na última volta incluída. voltas >= 3: passou do limite, caso para o Ismael.
import { workflow, node, trigger } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };

const hora = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'De hora em hora', parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 50 * * * *' }] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Rodar agora' } });

const tabela = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Garantir tabela', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery',
  query: `CREATE TABLE IF NOT EXISTS escopo_alerta (card_id text NOT NULL, voltas int NOT NULL, cliente_id text, cliente text, plano text, entrega text, tipo text, situacao text, status text NOT NULL DEFAULT 'sombra', criado timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (card_id, voltas))`, options: {} } } });

const gravar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Registrar peças no limite', credentials: PG, executeOnce: true, alwaysOutputData: true, parameters: { operation: 'executeQuery',
  query: `INSERT INTO escopo_alerta (card_id, voltas, cliente_id, cliente, plano, entrega, tipo, situacao)
SELECT replace(e.id, '-', ''), (e.props->'⏱️ Voltas de ajuste'->>'number')::numeric::int,
  replace(c.id, '-', ''),
  (SELECT string_agg(x->>'plain_text', '') FROM jsonb_array_elements(c.props->'Cliente'->'title') x),
  c.props->'📄 Plano'->'select'->>'name',
  (SELECT string_agg(x->>'plain_text', '') FROM jsonb_array_elements(e.props->'Entrega'->'title') x),
  e.props->'Tipo'->'select'->>'name',
  CASE WHEN (e.props->'⏱️ Voltas de ajuste'->>'number')::numeric >= 3 THEN 'passou do limite' ELSE 'na última volta' END
FROM notion_cache e
LEFT JOIN notion_cache c ON c.db = 'clientes' AND replace(c.id, '-', '') = replace(e.props->'Cliente'->'relation'->0->>'id', '-', '')
WHERE e.db = 'entregas' AND NOT coalesce(e.arquivado, false)
  AND e.props->'Status'->'select'->>'name' = 'Ajustes'
  AND coalesce((e.props->'⏱️ Voltas de ajuste'->>'number')::numeric, 0) >= 2
ON CONFLICT DO NOTHING
RETURNING cliente, entrega, voltas, situacao`, options: {} } } });

export default workflow('escopo-trava-sombra', 'Produção | Trava de escopo dos ajustes (V1)')
  .add(hora).to(tabela)
  .add(manual).to(tabela)
  .add(tabela).to(gravar);
