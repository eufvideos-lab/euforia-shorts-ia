-- Painel | Saúde dos clientes ao vivo (V1) · nó "Ler a cópia". Só leitura.
-- Fichas (notion_cache) + canal real do YouTube (auditoria_canais, auditor 7h30/16h30) + grupo de WhatsApp (mensagens).
WITH f AS (
  SELECT replace(c.id,'-','') AS id,
    (SELECT string_agg(x->>'plain_text','') FROM jsonb_array_elements(c.props->'Cliente'->'title') x) AS nome,
    c.props->'📄 Plano'->'select'->>'name' AS plano,
    c.props->'📄 Contrato início'->'date'->>'start' AS ini,
    c.props->'📄 Contrato fim'->'date'->>'start' AS fim,
    c.props->'Entrada (onboarding)'->'date'->>'start' AS entrada,
    c.props->'Canal no ar desde'->'date'->>'start' AS no_ar_desde,
    c.props->'Situação'->'select'->>'name' AS situacao,
    c.props->'Fase'->'select'->>'name' AS fase,
    coalesce(c.props->'Faixa'->'formula'->>'string', c.props->'Faixa base'->'select'->>'name') AS faixa,
    coalesce((c.props->'🔴 Atenção redobrada'->>'checkbox')::boolean, false) AS vermelho,
    nullif(trim((SELECT string_agg(x->>'plain_text','') FROM jsonb_array_elements(c.props->'Grupo WhatsApp (ID)'->'rich_text') x)),'') AS grupo,
    (SELECT json_agg(replace(x->>'id','-','')) FROM jsonb_array_elements(c.props->'🛡️ Guardião'->'relation') x) AS guardiao,
    (SELECT string_agg(x->>'plain_text','') FROM jsonb_array_elements(c.props->'🎥 Aguardando gravação'->'rich_text') x) AS aguardando_gravacao
  FROM notion_cache c
  WHERE c.db = 'clientes' AND NOT coalesce(c.arquivado, false)
    AND coalesce(c.props->'Situação'->'select'->>'name','') <> 'Encerrado'
),
a AS (
  SELECT DISTINCT ON (cliente_id) cliente_id, dia, canal, ultimo_longo, ultimo_short, dias_sem_postar, dias_sem_longo,
    longos_7d, shorts_7d, longos_30d, shorts_30d, situacao, visto
  FROM auditoria_canais ORDER BY cliente_id, dia DESC, visto DESC
),
team AS (
  SELECT DISTINCT m.autor_jid FROM mensagens m
  WHERE m.chat_id IN (SELECT chat_id FROM chats WHERE nome ILIKE '%pend%ncias%')
    AND NOT m.from_me AND m.autor_jid IS NOT NULL
  UNION SELECT '5581996928808@s.whatsapp.net'
  UNION SELECT '5581995667045@s.whatsapp.net'
),
msgs AS (
  SELECT msg_id, min(chat_id) AS chat_id, min(enviado_em) AS enviado_em,
    bool_or(from_me) OR bool_or(coalesce(autor_nome,'') ILIKE '%euforia%') OR bool_or(autor_jid IN (SELECT autor_jid FROM team WHERE autor_jid IS NOT NULL)) AS da_equipe,
    max(texto) AS texto, max(tipo) AS tipo
  FROM mensagens
  WHERE chat_id IN (SELECT grupo FROM f WHERE grupo IS NOT NULL)
    AND enviado_em > now() - interval '120 days'
    AND tipo NOT IN ('reactionMessage','stickerMessage','protocolMessage','pollUpdateMessage')
  GROUP BY msg_id
),
m2 AS (
  SELECT *, da_equipe AND coalesce(texto,'') ~* '(sua mensagem chegou|recebemos sua mensagem|registramos sua mensagem|j[aá] vimos sua mensagem|time j[aá] est[aá] verificando|j[aá] estamos vendo isso|obrigada por escrever|fora do expediente|fora do hor[aá]rio de atendimento|hor[aá]rio de almo[cç]o|pausa para o almo[cç]o|intervalo de almo[cç]o|volta(mos)? do almo[cç]o|expediente)' AS auto
  FROM msgs
),
g AS (
  SELECT chat_id,
    max(enviado_em) AS ult_qualquer,
    max(enviado_em) FILTER (WHERE da_equipe AND NOT auto) AS ult_equipe,
    max(enviado_em) FILTER (WHERE NOT da_equipe) AS ult_cliente,
    count(*) AS msgs_120d
  FROM m2 GROUP BY chat_id
),
p AS (
  SELECT y.chat_id, count(*) AS qtd, min(y.enviado_em) AS desde
  FROM m2 y JOIN g ON g.chat_id = y.chat_id
  WHERE NOT y.da_equipe AND y.enviado_em > coalesce(g.ult_equipe, '-infinity'::timestamptz)
  GROUP BY y.chat_id
)
SELECT json_build_object(
  'agora', now(),
  'auditor', (SELECT max(visto) FROM auditoria_canais),
  'clientes', coalesce((SELECT json_agg(json_build_object(
      'id', f.id, 'nome', f.nome, 'plano', f.plano, 'ini', f.ini, 'fim', f.fim, 'entrada', f.entrada, 'no_ar_desde', f.no_ar_desde,
      'situacao', f.situacao, 'fase', f.fase, 'faixa', f.faixa, 'vermelho', f.vermelho, 'tem_grupo', f.grupo IS NOT NULL,
      'guardiao', f.guardiao, 'aguardando_gravacao', f.aguardando_gravacao,
      'yt', CASE WHEN a.cliente_id IS NULL THEN NULL ELSE json_build_object('dia', a.dia, 'canal', a.canal, 'ultimo_longo', a.ultimo_longo, 'ultimo_short', a.ultimo_short,
              'dias_sem_postar', a.dias_sem_postar, 'dias_sem_longo', a.dias_sem_longo, 'longos_7d', a.longos_7d, 'shorts_7d', a.shorts_7d,
              'longos_30d', a.longos_30d, 'shorts_30d', a.shorts_30d, 'situacao', a.situacao) END,
      'gr', CASE WHEN g.chat_id IS NULL THEN NULL ELSE json_build_object('ult', g.ult_qualquer, 'equipe', g.ult_equipe, 'cliente', g.ult_cliente, 'msgs', g.msgs_120d,
              'pendentes', coalesce(p.qtd, 0), 'desde', p.desde) END
    ) ORDER BY f.nome) FROM f
    LEFT JOIN a ON a.cliente_id = f.id
    LEFT JOIN g ON g.chat_id = f.grupo
    LEFT JOIN p ON p.chat_id = f.grupo
    WHERE a.cliente_id IS NOT NULL OR f.plano IS NOT NULL), '[]'::json)
) AS r
