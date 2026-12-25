import { workflow, node, trigger } from '@n8n/workflow-sdk';

// Entrada | Links e cobrador (V1)
// De hora em hora: cria o link pessoal do formulário para cliente novo (Fase 1. Onboarding, Situação Ativo,
// contrato ou entrada a partir de 01/12/2026, até 45 dias, e ainda sem o formulário antigo respondido; a ficha TESTE Portal sempre tem link) e prepara a cobrança em escada (D+1, D+2, D+4, D+6) de quem não enviou.
// MODO SOMBRA: a cobrança só vira rascunho na tabela entrada_cobranca. Nada é enviado por este fluxo.
const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };

const cada = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'A cada hora', parameters: { rule: { interval: [{ field: 'hours', hoursInterval: 1 }] } } } });

const tabelas = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Criar tabelas', credentials: PG, parameters: { operation: 'executeQuery', query:
`CREATE TABLE IF NOT EXISTS entrada_link (cliente_id text PRIMARY KEY, token text UNIQUE NOT NULL, cliente text, plano text, ativo boolean DEFAULT true, criado timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS entrada_resposta (cliente_id text PRIMARY KEY, dados jsonb NOT NULL DEFAULT '{}'::jsonb, criado timestamptz DEFAULT now(), atualizado timestamptz DEFAULT now(), enviado_em timestamptz, notion_em timestamptz);
CREATE TABLE IF NOT EXISTS entrada_cobranca (cliente_id text, passo int, texto text, status text DEFAULT 'rascunho', criado timestamptz DEFAULT now(), PRIMARY KEY (cliente_id, passo));
SELECT 1 AS ok;` } } });

const rodar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Links e cobrança', credentials: PG, parameters: { operation: 'executeQuery', query:
`WITH novos AS (
  SELECT replace(id, '-', '') AS cid, trim(props->'Cliente'->'title'->0->>'plain_text') AS nome, props->'📄 Plano'->'select'->>'name' AS plano
  FROM notion_cache
  WHERE db = 'clientes' AND NOT arquivado
    AND ((props->'Fase'->'select'->>'name' = '1. Onboarding'
    AND props->'Situação'->'select'->>'name' = 'Ativo'
    AND greatest(props->'Entrada (onboarding)'->'date'->>'start', props->'📄 Contrato início'->'date'->>'start') >= greatest(to_char(now() - interval '45 days', 'YYYY-MM-DD'), '2026-12-01')
    AND NOT EXISTS (SELECT 1 FROM setup_clientes s WHERE replace(s.notion_id, '-', '') = replace(notion_cache.id, '-', '') AND s.formulario_em IS NOT NULL))
    OR replace(id, '-', '') = '40598c0cdde081c78b98f3984e7009e8')
), ins AS (
  INSERT INTO entrada_link (cliente_id, token, cliente, plano)
  SELECT cid, replace(gen_random_uuid()::text, '-', ''), nome, plano FROM novos WHERE nome <> ''
  ON CONFLICT (cliente_id) DO UPDATE SET cliente = EXCLUDED.cliente, plano = EXCLUDED.plano
  RETURNING cliente_id
), devendo AS (
  SELECT l.cliente_id, l.cliente, l.token, floor(extract(epoch FROM now() - l.criado) / 86400)::int AS dias
  FROM entrada_link l LEFT JOIN entrada_resposta r ON r.cliente_id = l.cliente_id
  WHERE l.ativo AND r.enviado_em IS NULL AND l.cliente NOT ILIKE 'TESTE%'
), passos AS (
  SELECT d.*, p.passo FROM devendo d JOIN (VALUES (1, 1), (2, 2), (3, 4), (4, 6)) AS p(passo, dia) ON d.dias >= p.dia
), cob AS (
  INSERT INTO entrada_cobranca (cliente_id, passo, texto)
  SELECT cliente_id, passo, CASE passo
    WHEN 1 THEN 'Olá! Passando para lembrar do seu formulário de entrada. É com ele que preparamos a identidade do seu canal e o seu cronograma. Leva poucos minutos e dá para salvar e continuar depois.'
    WHEN 2 THEN 'Olá! O seu formulário de entrada ainda está em aberto. Assim que ele chegar, o seu cronograma é gerado e a produção começa. Se preferir, responda só o que souber agora e complete depois.'
    WHEN 3 THEN 'Olá! Para manter a data de estreia do seu canal, precisamos do formulário de entrada com as suas fotos. Se não tiver fotos em alta, marque essa opção no formulário e nós cuidamos disso.'
    ELSE 'Olá! Seguimos aguardando o seu formulário de entrada para iniciar o seu canal. Ficou com alguma dúvida? É só responder aqui que ajudamos a preencher.' END
    || E'\\n\\nSeu link: https://grupoeuforia.com.br/entrada?c=' || token || E'\\n\\nÉrica, time de suporte, Grupo Euforia'
  FROM passos ON CONFLICT (cliente_id, passo) DO NOTHING RETURNING cliente_id
)
SELECT (SELECT count(*) FROM ins) AS links_conferidos, (SELECT count(*) FROM devendo) AS sem_formulario, (SELECT count(*) FROM cob) AS rascunhos_novos;` } } });

export default workflow('entrada-links', 'Entrada | Links e cobrador (V1)').add(cada).to(tabelas).to(rodar);
