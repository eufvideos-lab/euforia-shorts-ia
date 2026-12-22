// Relação | Radar de renovação (V1)
// MODO SOMBRA: todo dia registra em renovacao_radar quem entra em cada marco do contrato. Não avisa ninguém e não manda proposta.
// Regra decidida pelo Henrique em 15/12/2026: proposta preparada 45 dias antes do fim, lembretes aos 30 e 15.
// A proposta sai pela Isabela, no privado do cliente, sempre como rascunho para aprovação. Valores são da diretoria.
// Marco 0 = contrato já venceu e o cliente segue Ativo (em produção sem proposta).
// Atenção: "📄 Contrato fim" das fichas não é confiável em vários clientes; conferir antes de qualquer envio.
import { workflow, node, trigger } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };

// O relógio da agenda do n8n é o de Nova York: 7h10 lá = 9h10 no Recife em dezembro.
const dia = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'Todo dia de manhã', parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 10 7 * * *' }] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Rodar agora' } });

const tabela = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Garantir tabela', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery',
  query: `CREATE TABLE IF NOT EXISTS renovacao_radar (cliente_id text NOT NULL, contrato_fim date NOT NULL, marco int NOT NULL, cliente text, plano text, dias int, longos_contratados int, longos_no_ar int, status text NOT NULL DEFAULT 'sombra', criado timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (cliente_id, contrato_fim, marco))`, options: {} } } });

const gravar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Registrar marcos', credentials: PG, executeOnce: true, alwaysOutputData: true, parameters: { operation: 'executeQuery',
  query: `WITH hoje AS (SELECT (now() AT TIME ZONE 'America/Recife')::date AS d),
f AS (
  SELECT replace(c.id, '-', '') AS cliente_id,
    (SELECT string_agg(x->>'plain_text', '') FROM jsonb_array_elements(c.props->'Cliente'->'title') x) AS cliente,
    c.props->'📄 Plano'->'select'->>'name' AS plano,
    (c.props->'📄 Contrato fim'->'date'->>'start')::date AS fim,
    (c.props->'📄 Contratado longos'->>'number')::numeric::int AS contratados
  FROM notion_cache c
  WHERE c.db = 'clientes' AND NOT coalesce(c.arquivado, false)
    AND c.props->'Situação'->'select'->>'name' = 'Ativo'
    AND c.props->'📄 Contrato fim'->'date'->>'start' IS NOT NULL
)
INSERT INTO renovacao_radar (cliente_id, contrato_fim, marco, cliente, plano, dias, longos_contratados, longos_no_ar)
SELECT f.cliente_id, f.fim,
  CASE WHEN f.fim - h.d <= 0 THEN 0 WHEN f.fim - h.d <= 15 THEN 15 WHEN f.fim - h.d <= 30 THEN 30 ELSE 45 END,
  f.cliente, f.plano, f.fim - h.d, f.contratados,
  (SELECT count(*) FROM notion_cache e WHERE e.db = 'entregas' AND NOT coalesce(e.arquivado, false)
     AND replace(e.props->'Cliente'->'relation'->0->>'id', '-', '') = f.cliente_id
     AND e.props->'Tipo'->'select'->>'name' = 'Vídeo longo'
     AND e.props->'Status'->'select'->>'name' IN ('Postado', 'Agendado'))
FROM f, hoje h
WHERE f.fim - h.d <= 45 AND f.cliente !~* '^teste'
ON CONFLICT DO NOTHING
RETURNING cliente, plano, contrato_fim, marco, dias, longos_contratados, longos_no_ar`, options: {} } } });

export default workflow('renovacao-radar', 'Relação | Radar de renovação (V1)')
  .add(dia).to(tabela)
  .add(manual).to(tabela)
  .add(tabela).to(gravar);
