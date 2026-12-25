-- Diretoria | Sala ao vivo (V1) · nó "Ler tudo". Só leitura: uma linha com tudo o que a tela da diretoria precisa.
WITH tz AS (SELECT now() AT TIME ZONE 'America/Recife' AS agora, to_char(now() AT TIME ZONE 'America/Recife','YYYY-MM-DD') AS hoje,
  to_char((now() AT TIME ZONE 'America/Recife') + interval '1 day','YYYY-MM-DD') AS amanha),
f AS (
  SELECT replace(c.id,'-','') AS id,
    trim(regexp_replace((SELECT string_agg(x->>'plain_text','') FROM jsonb_array_elements(c.props->'Cliente'->'title') x), '[ ]*[(].*?[)][ ]*', ' ', 'g')) AS nome,
    c.props->'📄 Plano'->'select'->>'name' AS plano,
    c.props->'📄 Contrato fim'->'date'->>'start' AS fim,
    c.props->'Faixa'->'formula'->>'string' AS faixa,
    coalesce((c.props->'🔴 Atenção redobrada'->>'checkbox')::boolean, false) AS vermelho,
    nullif(trim((SELECT string_agg(x->>'plain_text','') FROM jsonb_array_elements(c.props->'🎥 Aguardando gravação'->'rich_text') x)),'') AS gravacao,
    nullif(trim((SELECT string_agg(x->>'plain_text','') FROM jsonb_array_elements(c.props->'Grupo WhatsApp (ID)'->'rich_text') x)),'') AS grupo,
    c.props->'Situação'->'select'->>'name' = 'Ativo' AS ativo
  FROM notion_cache c WHERE c.db = 'clientes' AND NOT coalesce(c.arquivado,false)
),
team AS (
  SELECT DISTINCT m.autor_jid FROM mensagens m
  WHERE m.chat_id IN (SELECT chat_id FROM chats WHERE nome ILIKE '%pend%ncias%') AND NOT m.from_me AND m.autor_jid IS NOT NULL
  UNION SELECT '5581996928808@s.whatsapp.net' UNION SELECT '5581995667045@s.whatsapp.net'
),
m AS (
  SELECT msg_id, min(chat_id) AS chat_id, min(enviado_em) AS em,
    bool_or(from_me) OR bool_or(coalesce(autor_nome,'') ILIKE '%euforia%') OR bool_or(autor_jid IN (SELECT autor_jid FROM team WHERE autor_jid IS NOT NULL)) AS equipe,
    max(texto) AS texto
  FROM mensagens
  WHERE chat_id IN (SELECT grupo FROM f WHERE ativo AND grupo IS NOT NULL) AND enviado_em > now() - interval '14 days'
    AND tipo NOT IN ('reactionMessage','stickerMessage','protocolMessage','pollUpdateMessage')
  GROUP BY msg_id
),
g AS (
  SELECT chat_id, max(em) FILTER (WHERE equipe AND NOT coalesce(texto,'') ~* '(sua mensagem chegou|recebemos sua mensagem|registramos sua mensagem|j[aá] vimos sua mensagem|time j[aá] est[aá] verificando|j[aá] estamos vendo isso|obrigada por escrever|fora do expediente|fora do hor[aá]rio de atendimento|hor[aá]rio de almo[cç]o|pausa para o almo[cç]o|intervalo de almo[cç]o|volta(mos)? do almo[cç]o|expediente)') AS ult_equipe
  FROM m GROUP BY chat_id
),
esp AS (
  SELECT m.chat_id, count(*) AS qtd, min(m.em) AS desde, left((array_agg(m.texto ORDER BY m.em DESC) FILTER (WHERE coalesce(m.texto,'') <> ''))[1], 160) AS ultima
  FROM m JOIN g ON g.chat_id = m.chat_id
  WHERE NOT m.equipe AND m.em > coalesce(g.ult_equipe, '-infinity'::timestamptz) GROUP BY m.chat_id
),
cl AS (SELECT DISTINCT ON (cliente_id) * FROM clima_clientes ORDER BY cliente_id, lido_em DESC),
pr AS (
  SELECT p.id, replace(p.props->'Cliente'->'relation'->0->>'id','-','') AS cid, left((SELECT string_agg(x->>'plain_text','') FROM jsonb_array_elements(p.props->'Marco'->'title') x),140) AS marco,
    left(p.props->'Quando'->'date'->>'start',10) AS quando, p.props->'Status'->'select'->>'name' AS status,
    replace(p.props->'Responsável'->'relation'->0->>'id','-','') AS resp, coalesce((p.props->'Depende do cliente'->>'checkbox')::boolean,false) AS dep, p.editado
  FROM promessas_cache p WHERE p.props->'Status'->'select'->>'name' IN ('Atrasado','Com card','Cumprido')
),
en AS (
  SELECT e.id, replace(e.props->'Cliente'->'relation'->0->>'id','-','') AS cid, left((SELECT string_agg(x->>'plain_text','') FROM jsonb_array_elements(e.props->'Entrega'->'title') x),140) AS card,
    e.props->'Status'->'select'->>'name' AS status, e.props->'Tipo'->'select'->>'name' AS tipo, left(e.props->'Prazo'->'date'->>'start',10) AS prazo,
    left(e.props->'Postar em'->'date'->>'start',10) AS postar, left(e.props->'Postado em'->'date'->>'start',10) AS postado, left(e.props->'Concluído em'->'date'->>'start',10) AS concluido,
    replace(e.props->'Responsável'->'relation'->0->>'id','-','') AS resp
  FROM notion_cache e, tz WHERE e.db = 'entregas' AND NOT coalesce(e.arquivado,false) AND e.props->'Status'->'select'->>'name' <> 'Cancelado'
    AND (left(e.props->'Postar em'->'date'->>'start',10) IN (tz.hoje, tz.amanha)
      OR left(e.props->'Concluído em'->'date'->>'start',10) = tz.hoje OR left(e.props->'Postado em'->'date'->>'start',10) = tz.hoje
      OR (left(e.props->'Prazo'->'date'->>'start',10) <= tz.amanha AND e.props->'Status'->'select'->>'name' IN ('A fazer','Fazendo','Em revisão','Ajustes','Aprovado','Aguardando cliente')))
),
la AS (
  SELECT l.props->'Status'->'select'->>'name' AS status, (l.props->'Valor'->>'number')::numeric AS valor,
    left(coalesce(l.props->'Pago em'->'date'->>'start', l.props->'Vencimento'->'date'->>'start'),10) AS dia
  FROM notion_cache l WHERE l.db = 'lancamentos' AND NOT coalesce(l.arquivado,false)
    AND l.props->'Escopo'->'select'->>'name' = 'Empresa' AND l.props->'Tipo'->'select'->>'name' = 'Entrada'
),
au AS (SELECT DISTINCT ON (cliente_id) replace(cliente_id,'-','') AS cid, dias_sem_postar, ultimo_longo, longos_30d, shorts_30d, visto FROM auditoria_canais ORDER BY cliente_id, dia DESC, visto DESC)
SELECT json_build_object(
  'agora', now(), 'hoje', tz.hoje, 'amanha', tz.amanha,
  'fontes', json_build_object('notion', (SELECT max(visto_em) FROM promessas_cache), 'canais', (SELECT max(visto) FROM au), 'clima', (SELECT max(lido_em) FROM cl), 'mensagens', (SELECT max(enviado_em) FROM mensagens)),
  'clientes', (SELECT json_agg(json_build_object('id', f.id, 'nome', f.nome, 'plano', f.plano, 'fim', f.fim, 'faixa', f.faixa, 'vermelho', f.vermelho, 'gravacao', left(f.gravacao,120),
      'clima', cl.clima, 'risco', cl.risco, 'lido_em', cl.lido_em, 'dados', cl.dados, 'esp_desde', esp.desde, 'esp_qtd', esp.qtd, 'esp_ultima', esp.ultima,
      'dias_sem_postar', au.dias_sem_postar, 'longos_30d', au.longos_30d, 'shorts_30d', au.shorts_30d, 'trilha', cs.trilha, 'saldo_longos', cs.saldo_longos, 'saldo_shorts', cs.saldo_shorts, 'saldo_carrosseis', cs.saldo_carrosseis, 'frente', cs.semanas_a_frente) ORDER BY f.nome)
    FROM f LEFT JOIN cl ON cl.cliente_id = f.id LEFT JOIN esp ON esp.chat_id = f.grupo LEFT JOIN au ON au.cid = f.id
      LEFT JOIN LATERAL (SELECT * FROM contrato_saldo s WHERE replace(s.cliente_id,'-','') = f.id LIMIT 1) cs ON true
    WHERE f.ativo AND f.nome !~* '(natureza brilhando|fatos lend|lubra|teste)'),
  'nomes', (SELECT json_object_agg(id, nome) FROM f),
  'promessas', (SELECT json_agg(pr) FROM pr, tz t WHERE pr.status <> 'Cumprido' OR to_char(pr.editado AT TIME ZONE 'America/Recife','YYYY-MM-DD') = t.hoje),
  'entregas', (SELECT json_agg(en) FROM en),
  'privados', (SELECT json_agg(x) FROM (SELECT id, contato, gravidade, categoria, left(resumo,400) AS resumo, left(acao,500) AS acao, status, ultima_cliente, decidido_em FROM isa_sugestoes
      WHERE quem = 'contato' AND ((status = 'aguardando' AND criado_em > now() - interval '15 days') OR (status <> 'substituida' AND decidido_em > now() - interval '24 hours')) ORDER BY id DESC LIMIT 40) x),
  'pedidos', (SELECT json_agg(x) FROM (SELECT id, criado_em, left(resumo,180) AS resumo FROM isa_pedidos WHERE status = 'aguardando_ok' ORDER BY id DESC LIMIT 20) x),
  'alarmes', (SELECT json_agg(x) FROM (SELECT a.id, tipo, nivel, cliente, left(titulo,160) AS titulo, criado_em FROM coo_alarmes a, tz t WHERE a.dia::text = t.hoje AND a.resolvido_em IS NULL AND a.tipo <> 'lembrete_henrique' ORDER BY a.id DESC LIMIT 150) x),
  'caixa', (SELECT json_build_object('entrou', coalesce(sum(valor) FILTER (WHERE status='Pago'),0), 'previsto', coalesce(sum(valor) FILTER (WHERE status='Previsto'),0),
      'hoje', coalesce(sum(valor) FILTER (WHERE status='Pago' AND dia = t.hoje),0), 'ontem', coalesce(sum(valor) FILTER (WHERE status='Pago' AND dia = to_char(t.agora - interval '1 day','YYYY-MM-DD')),0),
      'vencido', coalesce(sum(valor) FILTER (WHERE status='Previsto' AND dia < t.hoje),0)) FROM la, tz t WHERE left(la.dia,7) = left(t.hoje,7)),
  'marcas', (SELECT json_agg(x) FROM (SELECT chave, acao, texto, ate, em FROM sala_marcas WHERE ate > now() OR em > now() - interval '2 days' ORDER BY em DESC LIMIT 300) x)
) AS r FROM tz
