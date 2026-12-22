// Saída | Pendências do encerramento (V1)
// MODO SOMBRA: todo dia tira um retrato, em encerramento_pendencias, do que ainda está ligado para cada cliente
// com Situação "Em cancelamento" ou "Encerrado". Não cancela card, não pausa horário, não avisa ninguém.
// Passos do encerramento limpo (proposta de 15/12/2026, a aprovar pelo Henrique):
//  1 marcar a Situação na ficha (é o gatilho: CS, cobrador de bruto e radar só falam com Situação Ativo);
//  2 pausar os horários da Grade e cancelar os cards futuros (com cópia para desfazer);
//  3 levantar o saldo (contratado x entregue) para o demonstrativo da Isabela, sempre rascunho;
//  4 devolver os acessos (sair do canal, entregar a pasta do Drive);
//  5 despedida com pesquisa de saída, rascunho da Érica;
//  6 arquivar o grupo.
// Jurídico (advogado, Procon, processo, Reclame Aqui): para tudo e avisa a diretoria.
import { workflow, node, trigger } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };

// O relógio da agenda do n8n é o de Nova York: 7h20 lá = 9h20 no Recife em dezembro.
const dia = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'Todo dia de manhã', parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 20 7 * * *' }] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Rodar agora' } });

const tabela = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Garantir tabela', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery',
  query: `CREATE TABLE IF NOT EXISTS encerramento_pendencias (cliente_id text NOT NULL, dia date NOT NULL, cliente text, situacao text, plano text, horarios_na_grade int, cards_abertos int, cards_futuros int, longos_contratados int, longos_no_ar int, tem_grupo boolean, tem_canal boolean, tem_drive boolean, ultima_mensagem date, status text NOT NULL DEFAULT 'sombra', PRIMARY KEY (cliente_id, dia))`, options: {} } } });

const gravar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Tirar o retrato', credentials: PG, executeOnce: true, alwaysOutputData: true, parameters: { operation: 'executeQuery',
  query: `WITH hoje AS (SELECT (now() AT TIME ZONE 'America/Recife')::date AS d),
f AS (
  SELECT replace(c.id, '-', '') AS id,
    (SELECT string_agg(x->>'plain_text', '') FROM jsonb_array_elements(c.props->'Cliente'->'title') x) AS cliente,
    c.props->'Situação'->'select'->>'name' AS situacao,
    c.props->'📄 Plano'->'select'->>'name' AS plano,
    jsonb_array_length(coalesce(c.props->'Grade de postagem'->'relation', '[]'::jsonb)) AS slots,
    (c.props->'📄 Contratado longos'->>'number')::numeric::int AS contratados,
    nullif(trim((SELECT string_agg(x->>'plain_text', '') FROM jsonb_array_elements(c.props->'Grupo WhatsApp (ID)'->'rich_text') x)), '') AS grupo,
    c.props->'YouTube'->>'url' AS canal, c.props->'Drive'->>'url' AS drive
  FROM notion_cache c
  WHERE c.db = 'clientes' AND NOT coalesce(c.arquivado, false)
    AND c.props->'Situação'->'select'->>'name' IN ('Em cancelamento', 'Encerrado')
)
INSERT INTO encerramento_pendencias (cliente_id, dia, cliente, situacao, plano, horarios_na_grade, cards_abertos, cards_futuros, longos_contratados, longos_no_ar, tem_grupo, tem_canal, tem_drive, ultima_mensagem)
SELECT f.id, h.d, f.cliente, f.situacao, f.plano, f.slots,
  (SELECT count(*) FROM notion_cache e WHERE e.db = 'entregas' AND NOT coalesce(e.arquivado, false) AND replace(e.props->'Cliente'->'relation'->0->>'id', '-', '') = f.id
     AND e.props->'Status'->'select'->>'name' IN ('A fazer', 'Fazendo', 'Ajustes', 'Em revisão', 'Aguardando cliente')),
  (SELECT count(*) FROM notion_cache e WHERE e.db = 'entregas' AND NOT coalesce(e.arquivado, false) AND replace(e.props->'Cliente'->'relation'->0->>'id', '-', '') = f.id
     AND e.props->'Status'->'select'->>'name' IN ('A fazer', 'Fazendo', 'Ajustes', 'Em revisão', 'Aguardando cliente')
     AND (e.props->'Postar em'->'date'->>'start')::date >= h.d),
  f.contratados,
  (SELECT count(*) FROM notion_cache e WHERE e.db = 'entregas' AND NOT coalesce(e.arquivado, false) AND replace(e.props->'Cliente'->'relation'->0->>'id', '-', '') = f.id
     AND e.props->'Tipo'->'select'->>'name' = 'Vídeo longo' AND e.props->'Status'->'select'->>'name' IN ('Postado', 'Agendado')),
  f.grupo IS NOT NULL, f.canal IS NOT NULL, f.drive IS NOT NULL,
  (SELECT max(m.enviado_em)::date FROM mensagens m WHERE m.chat_id = f.grupo)
FROM f, hoje h
ON CONFLICT DO NOTHING
RETURNING cliente, situacao, horarios_na_grade, cards_abertos, cards_futuros, tem_grupo, ultima_mensagem`, options: {} } } });

export default workflow('encerramento-pendencias', 'Saída | Pendências do encerramento (V1)')
  .add(dia).to(tabela)
  .add(manual).to(tabela)
  .add(tabela).to(gravar);
