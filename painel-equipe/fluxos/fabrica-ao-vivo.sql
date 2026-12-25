WITH c AS (
  SELECT id, props p, editado FROM notion_cache
  WHERE db='entregas' AND NOT arquivado AND editado > now()-interval '20 days'
)
SELECT json_build_object(
'agora', now(),
'sync', (SELECT max(editado) FROM notion_cache WHERE db='entregas'),
'ev', (SELECT json_agg(x) FROM (SELECT titulo,de,para,quando,responsavel,tipo FROM entregas_eventos WHERE quando > now()-interval '26 hours' ORDER BY quando) x),
'rasc', (SELECT json_agg(x) FROM (SELECT criado_em,cliente,classe FROM gerente_rascunhos WHERE criado_em > now()-interval '26 hours') x),
'cob', (SELECT json_agg(x) FROM (SELECT grupo,desde,respondido_em,card_fechado FROM gerente_cobranca WHERE desde > now()-interval '26 hours' OR (respondido_em IS NULL AND card_fechado IS NULL AND desde > now()-interval '4 days')) x),
'isa', (SELECT json_agg(x) FROM (SELECT recebido_em,modo FROM isa_conversa WHERE recebido_em > now()-interval '26 hours') x),
'ped', (SELECT json_agg(x) FROM (SELECT id,criado_em,tipo,status,aprovado_em,terminado_em FROM isa_pedidos WHERE greatest(criado_em,aprovado_em,terminado_em) > now()-interval '26 hours') x),
'tr', (SELECT json_agg(x) FROM (SELECT atualizado FROM transcricoes WHERE atualizado > now()-interval '26 hours') x),
'aud', (SELECT json_build_object('n',count(*),'atencao',count(*) FILTER (WHERE NOT coalesce(conferido,false))) FROM auditoria_canais WHERE dia = (now() AT TIME ZONE 'America/Recife')::date),
'aj', (SELECT json_agg(x) FROM (SELECT a.cliente, a.peca, a.previsao, a.destino, a.criado,
   (SELECT coalesce(c.props->'Status'->'status'->>'name', c.props->'Status'->'select'->>'name') FROM notion_cache c WHERE c.db='entregas' AND replace(c.id,'-','')=replace(a.card_id,'-','') LIMIT 1) st
 FROM ajustes_pedido a WHERE a.cliente NOT ILIKE 'TESTE%' AND a.criado > now()-interval '14 days') x),
'prom', (SELECT json_agg(x) FROM (SELECT p.props->'Marco'->'title'->0->>'plain_text' marco, p.props->'Quando'->'date'->>'start' quando,
   p.props->'Status'->'select'->>'name' st, p.props->'Responsável'->'relation'->0->>'id' resp, p.props->'Depende do cliente'->>'checkbox' dep,
   (SELECT c.props->'Cliente'->'title'->0->>'plain_text' FROM notion_cache c WHERE c.db='clientes' AND replace(c.id,'-','')=replace(p.props->'Cliente'->'relation'->0->>'id','-','') LIMIT 1) cliente
 FROM promessas_cache p WHERE (p.props->'Quando'->'date'->>'start') BETWEEN to_char((now() AT TIME ZONE 'America/Recife')::date - 7,'YYYY-MM-DD') AND to_char((now() AT TIME ZONE 'America/Recife')::date + 1,'YYYY-MM-DD')) x),
'msg_h', (SELECT count(*) FROM mensagens WHERE is_group AND recebido_em > now()-interval '1 hour'),
'cards', (SELECT json_agg(x) FROM (SELECT id, editado,
   (SELECT v->'title' FROM jsonb_each(p) e(k,v) WHERE v->>'type'='title' LIMIT 1) t,
   CASE WHEN editado > now()-interval '26 hours' THEN p->'Obs'->'rich_text' END obs,
   coalesce(p->'Status'->'status'->>'name', p->'Status'->'select'->>'name') s,
   p->'🏢 Escritório IA'->'select'->>'name' ia,
   coalesce(p->'Tipo'->'select'->>'name', p->'Tipo'->'multi_select'->0->>'name') tipo,
   p->'Responsável'->'relation' resp,
   p->'Prazo'->'date'->>'start' prazo
 FROM c) x)
) AS r
