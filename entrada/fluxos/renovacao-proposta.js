// Relação | Rascunho da proposta de renovação (V1)
// Quando o Henrique responde o valor (tabela renovacao_valor, status 'respondido'), monta o rascunho da proposta da Isabela
// em renovacao_proposta (status 'rascunho'). NÃO envia nada: a proposta só vai ao cliente com o "pode mandar".
// Texto novo de 15/12/2026, ainda sem aprovação do Henrique.
import { workflow, node, trigger } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };

const hora = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'De hora em hora', parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 55 * * * *' }] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Rodar agora' } });

const tabela = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Garantir tabela', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery',
  query: `CREATE TABLE IF NOT EXISTS renovacao_proposta (cliente_id text NOT NULL, contrato_fim date NOT NULL, cliente text, whatsapp text, valor numeric, condicao text, texto text, status text NOT NULL DEFAULT 'rascunho', criado timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (cliente_id, contrato_fim))`, options: {} } } });

const gravar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Montar rascunhos', credentials: PG, executeOnce: true, alwaysOutputData: true, parameters: { operation: 'executeQuery',
  query: `INSERT INTO renovacao_proposta (cliente_id, contrato_fim, cliente, whatsapp, valor, condicao, texto)
SELECT v.cliente_id, v.contrato_fim,
  (SELECT string_agg(x->>'plain_text', '') FROM jsonb_array_elements(c.props->'Cliente'->'title') x),
  c.props->'WhatsApp do cliente'->>'phone_number',
  v.valor, v.condicao,
  'Olá! Tudo bem? Aqui é a Isabela, do time administrativo.' || E'\\n\\n' ||
  'O seu contrato com o Grupo Euforia vai até ' || to_char(v.contrato_fim, 'DD/MM/YYYY') || ', e queremos seguir cuidando do seu canal.' || E'\\n\\n' ||
  'A proposta de renovação é de R$ ' || translate(to_char(v.valor, 'FM999,999,990.00'), ',.', '.,') ||
  CASE WHEN coalesce(trim(v.condicao), '') <> '' THEN ', ' || trim(v.condicao) ELSE '' END || '.' || E'\\n\\n' ||
  'Se fizer sentido para você, me avisa por aqui que eu já preparo o contrato.' || E'\\n\\n' ||
  'Isabela, time administrativo, Grupo Euforia'
FROM renovacao_valor v
LEFT JOIN notion_cache c ON c.db = 'clientes' AND replace(c.id, '-', '') = v.cliente_id
WHERE v.status = 'respondido' AND v.valor IS NOT NULL
ON CONFLICT DO NOTHING
RETURNING cliente, contrato_fim, valor, (whatsapp IS NOT NULL) AS tem_whatsapp`, options: {} } } });

export default workflow('renovacao-proposta', 'Relação | Rascunho da proposta de renovação (V1)')
  .add(hora).to(tabela)
  .add(manual).to(tabela)
  .add(tabela).to(gravar);
