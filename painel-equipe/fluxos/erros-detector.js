import { workflow, node, trigger, sticky } from '@n8n/workflow-sdk';

// Equipe | Detectar erros e acertos (V1) · 24/12/2026, pedido do Henrique. Sem IA e sem API paga: só regras sobre o que o
// servidor já guarda. Roda 7h40 e 18h40 de Recife (relógio do n8n é o de Nova York: 5h40 e 16h40). Grava em equipe_erros_acertos
// com chave única (não repete). ERRO entra como rascunho (só a diretoria vê e publica); ACERTO entra publicado.
// Regras:
//  1 promessa vencida sem baixa que só dependia de nós (banco 🗓️ Promessas, cópia promessas_cache) → erro do responsável, 1 por pessoa por dia de vencimento
//  2 promessa cumprida até o prazo → acerto do responsável
//  3 cliente reclamou ou cobrou no grupo → erro do Rômulo (dono da relação), 1 por grupo por dia, com a frase do cliente
//  4 cliente elogiou ou aprovou logo depois de mensagem nossa pelo número do Rômulo → acerto do Rômulo, 1 por grupo por dia
//  5 card marcado Postado/Agendado pelo Ismael sem link da postagem → erro do Ismael, 1 por dia
//  6 Ismael fechou 3 ou mais postagens com link no dia → acerto do Ismael
// Depois de gravar, manda aviso no Euforia Cronos para o que foi PUBLICADO e ainda não avisou (fluxo de avisos, quando ligado).
const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const ROMULO = '3ea98c0c-dde0-8129-9709-cf901fac7275', ISMAEL = '3ea98c0c-dde0-812d-9cb4-c41ce70df4ae';
const INICIO = '2026-12-21'; // começa a contar na semana do pedido

const relogio = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: '7h40 e 18h40 (Recife)', parameters: {
  rule: { interval: [{ field: 'cronExpression', expression: '0 40 5,16 * * *' }] } } } });

const SQL = `CREATE TABLE IF NOT EXISTS equipe_erros_acertos (
  id serial PRIMARY KEY, semana date NOT NULL, pessoa text NOT NULL, tipo text NOT NULL, status text NOT NULL DEFAULT 'rascunho',
  gravidade text, cliente text, titulo text NOT NULL, o_que text, reclamacao text, regra text, regra_tipo text, link text,
  fonte text, chave text UNIQUE, quando text, criado timestamptz NOT NULL DEFAULT now(), publicado_em timestamptz,
  entendido_em timestamptz, compromisso text, aplausos text[] NOT NULL DEFAULT '{}', contestacao jsonb, aviso_em timestamptz);
WITH
hoje AS (SELECT (now() AT TIME ZONE 'America/Recife')::date d),
pr AS (
  SELECT p.id, p.criado, p.editado,
    (SELECT string_agg(x->>'plain_text', '') FROM jsonb_array_elements(p.props->'Marco'->'title') x) marco,
    (SELECT string_agg(x->>'plain_text', '') FROM jsonb_array_elements(p.props->'Origem'->'rich_text') x) origem,
    p.props->'Status'->'select'->>'name' st,
    left(p.props->'Quando'->'date'->>'start', 10)::date quando,
    coalesce((p.props->'Depende do cliente'->>'checkbox')::boolean, false) dep,
    CASE replace(p.props->'Responsável'->'relation'->0->>'id', '-', '') WHEN replace('${ROMULO}', '-', '') THEN 'Rômulo' WHEN replace('${ISMAEL}', '-', '') THEN 'Ismael' END pessoa,
    (SELECT string_agg(x->>'plain_text', '') FROM notion_cache c, jsonb_array_elements(c.props->'Cliente'->'title') x
      WHERE c.db = 'clientes' AND replace(c.id, '-', '') = replace(p.props->'Cliente'->'relation'->0->>'id', '-', '')) cliente
  FROM promessas_cache p
  WHERE p.criado >= date '${INICIO}' - 7 AND p.visto_em > now() - interval '2 days'),
venc AS (
  SELECT pessoa, quando, count(*) n, string_agg(regexp_replace(coalesce(cliente, '?'), '\\s*\\(.*\\)', '') || ': ' || marco || ' (' || to_char(quando, 'DD/MM') || ')', '; ' ORDER BY cliente) lista
  FROM pr, hoje WHERE pessoa IS NOT NULL AND NOT dep AND coalesce(st, '') NOT IN ('Cumprido', 'Cancelado') AND quando < hoje.d AND quando >= date '${INICIO}'
  GROUP BY pessoa, quando),
i1 AS (INSERT INTO equipe_erros_acertos (semana, pessoa, tipo, status, titulo, o_que, regra, regra_tipo, fonte, chave, quando)
  SELECT date_trunc('week', quando)::date, pessoa, 'erro', 'rascunho',
    CASE WHEN n = 1 THEN '1 promessa que só dependia de nós passou do prazo sem baixa' ELSE n || ' promessas que só dependiam de nós passaram do prazo sem baixa' END,
    'Vencidas em ' || to_char(quando, 'DD/MM') || ': ' || lista || '. Se já foi feito, faltou marcar Cumprido.',
    'Promessa feita no grupo vira card na hora. Cumpriu? Marque Cumprido no mesmo dia. Não vai dar tempo? Aperte "Travei" ou peça ao escritório ANTES do prazo vencer. Depende do cliente? Escreva "assim que você enviar, te entrego em até 2 dias úteis", sem data fixa.',
    'promessa_vencida', 'detector', 'pv|' || pessoa || '|' || quando, to_char(quando, 'DD/MM')
  FROM venc ON CONFLICT (chave) DO NOTHING RETURNING id),
i2 AS (INSERT INTO equipe_erros_acertos (semana, pessoa, tipo, status, publicado_em, cliente, titulo, o_que, regra, regra_tipo, fonte, chave, quando)
  SELECT date_trunc('week', (editado AT TIME ZONE 'America/Recife')::date)::date, pessoa, 'acerto', 'publicado', now(), regexp_replace(cliente, '\\s*\\(.*\\)', ''),
    'Cumpriu a promessa no prazo: ' || marco,
    CASE WHEN (editado AT TIME ZONE 'America/Recife')::date < quando THEN 'Entregue antes do prazo (' || to_char(quando, 'DD/MM') || ').' ELSE 'Entregue no dia prometido.' END,
    'Prometeu, fez e deu baixa. É assim que o cliente confia na gente.', 'promessa_cumprida', 'detector', 'pc|' || id, to_char(editado AT TIME ZONE 'America/Recife', 'DD/MM')
  FROM pr WHERE pessoa IS NOT NULL AND st = 'Cumprido' AND quando IS NOT NULL AND (editado AT TIME ZONE 'America/Recife')::date <= quando AND (editado AT TIME ZONE 'America/Recife')::date >= date '${INICIO}'
  ON CONFLICT (chave) DO NOTHING RETURNING id),
msg AS (
  SELECT DISTINCT ON (m.msg_id) m.msg_id, m.chat_id, m.texto, m.enviado_em, (m.enviado_em AT TIME ZONE 'America/Recife')::date d,
    (SELECT regexp_replace(nome, '^EUFORIA \\| ([^|]+).*$', '\\1') FROM chats c WHERE c.chat_id = m.chat_id AND c.nome LIKE 'EUFORIA |%' LIMIT 1) grupo
  FROM mensagens m WHERE m.is_group AND NOT m.from_me AND m.enviado_em > now() - interval '2 days' AND m.enviado_em >= date '${INICIO}'
    AND coalesce(m.texto, '') !~ '^\\*' AND length(coalesce(m.texto, '')) > 3),
rq AS (SELECT DISTINCT ON (chat_id, d) * FROM msg WHERE grupo IS NOT NULL AND texto ~* '(insatisf|reclama[cç][aã]o|vou reclamar|(um|que|isso [eé]) absurdo|decepcion|descaso|abandon|ningu[eé]m (me )?respond|continuo esperando|at[eé] agora nada|ainda n[aã]o (recebi|postaram|saiu|vi)|cad[eê] (o|os|a|as) |n[aã]o est[aá] ok|p[eé]ssim)' ORDER BY chat_id, d, enviado_em),
i3 AS (INSERT INTO equipe_erros_acertos (semana, pessoa, tipo, status, cliente, titulo, o_que, reclamacao, regra, regra_tipo, fonte, chave, quando)
  SELECT date_trunc('week', d)::date, 'Rômulo', 'erro', 'rascunho', trim(grupo), 'Cliente cobrou ou reclamou no grupo',
    'Mensagem do cliente no grupo. Confira se foi respondida pelo painel com o que já foi feito e uma data que já tem card.',
    '"' || left(texto, 400) || '"',
    'Cliente cobrou: responda pelo painel em até 30 minutos com o que já foi feito e a próxima data que já tem card. Nunca "vou verificar" sem prazo. Se for coisa séria, chame a diretoria.',
    'reclamacao', 'detector', 'rq|' || chat_id || '|' || d, to_char(enviado_em AT TIME ZONE 'America/Recife', 'DD/MM HH24:MI')
  FROM rq ON CONFLICT (chave) DO NOTHING RETURNING id),
el AS (SELECT DISTINCT ON (chat_id, d) msg.* FROM msg WHERE grupo IS NOT NULL
    AND texto ~* '(amei|adorei|maravilh|excelente|parab[eé]ns|ficou (lind|[oó]tim|top|show|incr[ií]vel|perfeit)|gostei muito|aprovad[oa]|aprovo|sensacional|show de bola|voc[eê]s s[aã]o (demais|[oó]timos|incr[ií]veis))'
    AND texto !~* '(insatisf|reclama|absurdo|n[aã]o gostei|n[aã]o aprov)'
    AND (SELECT a.origem FROM mensagens a WHERE a.chat_id = msg.chat_id AND a.from_me AND a.enviado_em < msg.enviado_em AND a.enviado_em > msg.enviado_em - interval '2 days' ORDER BY a.enviado_em DESC LIMIT 1) = 'suporte-romulo'
    ORDER BY chat_id, d, enviado_em),
i4 AS (INSERT INTO equipe_erros_acertos (semana, pessoa, tipo, status, publicado_em, cliente, titulo, reclamacao, regra, regra_tipo, fonte, chave, quando)
  SELECT date_trunc('week', d)::date, 'Rômulo', 'acerto', 'publicado', now(), trim(grupo), 'Cliente elogiou ou aprovou depois da sua mensagem',
    '"' || left(texto, 300) || '"', 'Resposta rápida e clara no grupo deixa o cliente satisfeito. Continue assim.', 'elogio', 'detector',
    'el|' || chat_id || '|' || d, to_char(enviado_em AT TIME ZONE 'America/Recife', 'DD/MM HH24:MI')
  FROM el ON CONFLICT (chave) DO NOTHING RETURNING id),
cards AS (
  SELECT e.id, e.props->'Status'->'select'->>'name' st, e.props->'Link da postagem'->>'url' lp,
    (SELECT string_agg(x->>'plain_text', '') FROM jsonb_each(e.props) kv, jsonb_array_elements(kv.value->'title') x WHERE kv.value->>'type' = 'title') nome,
    substring((SELECT string_agg(x->>'plain_text', '') FROM jsonb_array_elements(e.props->'Obs'->'rich_text') x) from '^\\[Painel (\\d\\d/\\d\\d) [^\\]]*\\] Ismael') dm
  FROM notion_cache e WHERE e.db = 'entregas' AND NOT coalesce(e.arquivado, false) AND e.editado > now() - interval '2 days' AND e.editado >= date '${INICIO}'
    AND e.props->'Status'->'select'->>'name' IN ('Postado', 'Agendado')),
ci AS (SELECT to_date(dm || '/' || extract(year FROM now()), 'DD/MM/YYYY') d, * FROM cards WHERE dm IS NOT NULL),
sp AS (SELECT d, count(*) n, string_agg(left(nome, 60), '; ') lista FROM ci WHERE coalesce(lp, '') !~ '^https://' GROUP BY d),
i5 AS (INSERT INTO equipe_erros_acertos (semana, pessoa, tipo, status, titulo, o_que, regra, regra_tipo, fonte, chave, quando)
  SELECT date_trunc('week', d)::date, 'Ismael', 'erro', 'rascunho', n || CASE WHEN n = 1 THEN ' card fechado' ELSE ' cards fechados' END || ' como postado sem o link',
    'Marcados como Postado ou Agendado sem o link da postagem: ' || lista || '.',
    'Postado só vale com o link do vídeo no canal. Sem link ninguém sabe se foi ao ar. Card fechado sem prova esteve em 4 saídas de cliente.',
    'sem_prova', 'detector', 'sp|' || d, to_char(d, 'DD/MM') FROM sp ON CONFLICT (chave) DO NOTHING RETURNING id),
cp AS (SELECT d, count(*) n FROM ci WHERE lp ~ '^https://' GROUP BY d HAVING count(*) >= 3),
i6 AS (INSERT INTO equipe_erros_acertos (semana, pessoa, tipo, status, publicado_em, titulo, o_que, regra, regra_tipo, fonte, chave, quando)
  SELECT date_trunc('week', d)::date, 'Ismael', 'acerto', 'publicado', now(), n || ' postagens fechadas com o link no dia',
    'Todas com a prova (link do canal) no card.', 'Postado com link é postado de verdade. Continue fechando assim.', 'postou_com_link', 'detector',
    'cp|' || d, to_char(d, 'DD/MM') FROM cp ON CONFLICT (chave) DO NOTHING RETURNING id)
SELECT (SELECT count(*) FROM i1) erros_promessa, (SELECT count(*) FROM i2) acertos_promessa, (SELECT count(*) FROM i3) reclamacoes,
  (SELECT count(*) FROM i4) elogios, (SELECT count(*) FROM i5) sem_prova, (SELECT count(*) FROM i6) postou_com_link`;

const detectar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Detectar e gravar', credentials: PG, parameters: {
  operation: 'executeQuery', query: SQL, options: {} } } });

const nota = sticky('## Detectar erros e acertos (V1)\nRegras sem IA sobre promessas, grupos e cards. Erro = rascunho (diretoria publica no painel, aba Erros e acertos). Acerto = publicado. Chave única: rodar de novo não duplica.', { color: 4 });

export default workflow('equipe-erros-detector', 'Equipe | Detectar erros e acertos (V1)')
  .add(relogio).to(detectar)
  .add(nota);
