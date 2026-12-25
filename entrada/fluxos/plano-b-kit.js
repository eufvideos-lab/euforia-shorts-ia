// Produção | Plano B: kit de melhores momentos (V1)
// MODO SOMBRA: todo dia deixa pronto, na tabela plano_b_kit, de quais vídeos já entregues sairia o
// "melhores momentos" de cada cliente Ativo, para o dia em que a gravação não chegar (decisão de 15/12/2026:
// sem bruto na data = publica o plano B, só para quem autorizou). Não cria card, não edita e não publica nada.
// Fonte: longos do Entregas já postados/feitos com "Link do arquivo"; a ordem é pelas visualizações que o
// auditor de canais mediu (auditoria_videos.card_id) e, sem medida, pelo mais recente. Até 3 vídeos por cliente.
// pronto = true quando há pelo menos 2 vídeos de origem. autorizado = resposta plano_b do formulário de entrada.
import { workflow, node, trigger } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };

// O relógio da agenda do n8n é o de Nova York: 7h30 lá = 9h30 no Recife em dezembro.
const dia = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'Todo dia de manhã', parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 30 7 * * *' }] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Rodar agora' } });

const tabela = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Garantir tabela', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery',
  query: `CREATE TABLE IF NOT EXISTS plano_b_kit (cliente_id text PRIMARY KEY, cliente text, autorizado boolean NOT NULL DEFAULT false, pronto boolean NOT NULL DEFAULT false, quantos int NOT NULL DEFAULT 0, videos jsonb NOT NULL DEFAULT '[]'::jsonb, atualizado timestamptz NOT NULL DEFAULT now())`, options: {} } } });

const montar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Montar os kits', credentials: PG, executeOnce: true, alwaysOutputData: true, parameters: { operation: 'executeQuery',
  query: `WITH f AS (
  SELECT replace(c.id, '-', '') AS id,
    (SELECT string_agg(x->>'plain_text', '') FROM jsonb_array_elements(c.props->'Cliente'->'title') x) AS cliente
  FROM notion_cache c
  WHERE c.db = 'clientes' AND NOT coalesce(c.arquivado, false) AND c.props->'Situação'->'select'->>'name' = 'Ativo'
), l AS (
  SELECT replace(e.props->'Cliente'->'relation'->0->>'id', '-', '') AS cliente_id, replace(e.id, '-', '') AS card_id,
    (SELECT string_agg(x->>'plain_text', '') FROM jsonb_array_elements(e.props->'Entrega'->'title') x) AS entrega,
    e.props->'Link do arquivo'->>'url' AS arquivo,
    (e.props->'Postar em'->'date'->>'start')::date AS postado,
    (SELECT max(v.views) FROM auditoria_videos v WHERE replace(v.card_id, '-', '') = replace(e.id, '-', '')) AS views
  FROM notion_cache e
  WHERE e.db = 'entregas' AND NOT coalesce(e.arquivado, false)
    AND e.props->'Tipo'->'select'->>'name' = 'Vídeo longo'
    AND e.props->'Status'->'select'->>'name' IN ('Postado', 'Feito', 'Agendado')
    AND coalesce(e.props->'Link do arquivo'->>'url', '') <> ''
    AND (e.props->'Postar em'->'date'->>'start')::date < (now() AT TIME ZONE 'America/Recife')::date
), o AS (
  SELECT l.*, row_number() OVER (PARTITION BY cliente_id ORDER BY views DESC NULLS LAST, postado DESC) AS n FROM l
), k AS (
  SELECT f.id, f.cliente, count(o.card_id) AS quantos,
    coalesce(jsonb_agg(jsonb_build_object('card_id', o.card_id, 'entrega', o.entrega, 'arquivo', o.arquivo, 'postado', o.postado, 'views', o.views) ORDER BY o.n) FILTER (WHERE o.card_id IS NOT NULL), '[]'::jsonb) AS videos,
    EXISTS (SELECT 1 FROM entrada_resposta r WHERE replace(r.cliente_id, '-', '') = f.id AND r.dados->>'plano_b' = 'sim') AS autorizado
  FROM f LEFT JOIN o ON o.cliente_id = f.id AND o.n <= 3
  WHERE f.cliente !~* '^teste'
  GROUP BY f.id, f.cliente
)
INSERT INTO plano_b_kit (cliente_id, cliente, autorizado, pronto, quantos, videos, atualizado)
SELECT id, cliente, autorizado, quantos >= 2, quantos, videos, now() FROM k
ON CONFLICT (cliente_id) DO UPDATE SET cliente = EXCLUDED.cliente, autorizado = EXCLUDED.autorizado, pronto = EXCLUDED.pronto, quantos = EXCLUDED.quantos, videos = EXCLUDED.videos, atualizado = now()
RETURNING cliente, autorizado, pronto, quantos`, options: {} } } });

export default workflow('plano-b-kit', 'Produção | Plano B: kit de melhores momentos (V1)')
  .add(dia).to(tabela)
  .add(manual).to(tabela)
  .add(tabela).to(montar);
