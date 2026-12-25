import { workflow, node, trigger, sticky, expr } from '@n8n/workflow-sdk';

// Equipe | Avisar erros no Euforia Cronos (V1) · 24/12/2026, pedido do Henrique ("deixa isso dentro do navegador e do painel").
// A cada 10 min, das 8h às 19h50 de Recife (relógio do n8n é o de Nova York: 6h às 17h50), grava um aviso por pessoa em CRONOS\avisos:
//  1 erro publicado → a pessoa do erro (aviso_em)
//  2 contestação feita → Henrique (contestacao.aviso_dir)
//  3 contestação respondida → a pessoa (contestacao.aviso_resp)
// Nunca usa "todos". Acerto não avisa, porque todo aviso abre em tela cheia. Marca como avisado só depois de gravar no Drive;
// se repetir, o id é o mesmo e o Cronos não mostra de novo o que já foi lido. Vale 7 dias.
const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const DRIVE = { googleDriveOAuth2Api: { id: 'rtZfUhZ3pDHQMYO1', name: 'Google Drive Euforia' } };
const SHARED = '0AGhEQwuC5NyjUk9PVA';                 // drive compartilhado EUFORIA MEDIA
const AVISOS = '1yudPt_yM7U29bNKKn3wc93Gu30Sbq63a';   // 00 - SHORTS IA (MÁQUINA)/CRONOS/avisos

const relogio = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'A cada 10 min (8h às 20h)', parameters: {
  rule: { interval: [{ field: 'cronExpression', expression: '0 */10 6-17 * * *' }] } } } });

const SQL = `WITH base AS (
  SELECT id, cliente, titulo, regra, gravidade, contestacao c, aviso_em, entendido_em,
    CASE WHEN pessoa = 'Equipe' THEN '["Rômulo","Ismael"]'::jsonb ELSE jsonb_build_array(pessoa) END para, pessoa
  FROM equipe_erros_acertos
  WHERE tipo = 'erro' AND status = 'publicado' AND pessoa <> 'Escritório' AND criado > now() - interval '30 days'),
fila AS (
  SELECT id, 'erro' tipo, 'erro-' || id aviso, para, cliente, coalesce(gravidade = 'grave', false) urgente,
    CASE WHEN gravidade = 'grave' THEN 'Erro grave: ' ELSE 'Erro registrado: ' END || titulo titulo,
    concat_ws(E'\\n\\n', 'Como não repetir: ' || regra, 'Abra o painel, leia e marque Entendi. Se não concorda, aperte Contestar e explique a sua parte.') texto
  FROM base WHERE aviso_em IS NULL AND entendido_em IS NULL AND c IS NULL
  UNION ALL
  SELECT id, 'contestou', 'contestou-' || id, '["Henrique","Flau"]'::jsonb, cliente, false,
    pessoa || ' contestou um erro', concat_ws(E'\\n\\n', 'Erro: ' || titulo, 'Explicação: ' || left(c->>'texto', 500), 'Responda no painel: manter o erro ou aceitar e agradecer.')
  FROM base WHERE c ? 'texto' AND NOT c ? 'decisao' AND NOT c ? 'aviso_dir'
  UNION ALL
  SELECT id, 'resposta', 'resposta-' || id, para, cliente, false,
    CASE WHEN c->>'decisao' = 'aceita' THEN 'Contestação aceita' ELSE 'Contestação respondida: o erro continua' END,
    concat_ws(E'\\n\\n', 'Erro: ' || titulo, c->>'resposta')
  FROM base WHERE c ? 'decisao' AND NOT c ? 'aviso_resp')
SELECT id, tipo, aviso || '.json' arquivo, jsonb_build_object('id', aviso, 'para', para, 'titulo', titulo, 'texto', texto, 'cliente', coalesce(cliente, ''),
  'link', 'https://grupoeuforia.com.br/equipe#erros', 'urgente', urgente, 'de', 'Diretoria',
  'criado', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'expira', to_char((now() + interval '7 days') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))::text conteudo
FROM fila ORDER BY id LIMIT 20`;

const ler = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'O que falta avisar', credentials: PG, parameters: {
  operation: 'executeQuery', query: SQL, options: {} } } });

const gravar = node({ type: 'n8n-nodes-base.googleDrive', version: 3, config: { name: 'Gravar aviso no Cronos', credentials: DRIVE, parameters: {
  resource: 'file', operation: 'createFromText', name: expr('{{ $json.arquivo }}'), content: expr('{{ $json.conteudo }}'),
  driveId: { __rl: true, mode: 'id', value: SHARED }, folderId: { __rl: true, mode: 'id', value: AVISOS }, options: {} } } });

const MARCAR = `UPDATE equipe_erros_acertos SET
  aviso_em = CASE WHEN $2 = 'erro' THEN now() ELSE aviso_em END,
  contestacao = CASE WHEN $2 = 'contestou' THEN contestacao || '{"aviso_dir":true}'::jsonb WHEN $2 = 'resposta' THEN contestacao || '{"aviso_resp":true}'::jsonb ELSE contestacao END
WHERE id = $1::int RETURNING id`;
const marcar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Marcar avisado', credentials: PG, parameters: {
  operation: 'executeQuery', query: MARCAR, options: { queryReplacement: expr("{{ $('O que falta avisar').item.json.id }},{{ $('O que falta avisar').item.json.tipo }}") } } } });

const nota = sticky('## Avisos de erro no Euforia Cronos (V1)\nErro publicado avisa a pessoa; contestação avisa o Henrique; resposta avisa a pessoa. Grava um .json por aviso na pasta CRONOS/avisos. Acerto não avisa (o aviso abre em tela cheia).', { color: 4 });

export default workflow('equipe-erros-avisos', 'Equipe | Avisar erros no Euforia Cronos (V1)')
  .add(relogio).to(ler).to(gravar).to(marcar)
  .add(nota);
