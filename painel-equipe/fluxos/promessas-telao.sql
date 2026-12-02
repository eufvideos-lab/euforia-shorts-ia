WITH ult AS (SELECT max(visto_em) m FROM promessas_cache)
SELECT json_build_object(
'agora', now(),
'sync', (SELECT m FROM ult),
'prom', (SELECT json_agg(json_build_object('id', id, 'props', props, 'criado', criado, 'editado', editado, 'vivo', visto_em >= (SELECT m FROM ult) - interval '10 minutes'))
         FROM promessas_cache
         WHERE coalesce(props->'Status'->'select'->>'name','') NOT IN ('Cumprido','Cancelado') OR editado > now() - interval '30 hours'),
'clientes', (SELECT json_object_agg(replace(id,'-',''), (SELECT v->'title'->0->>'plain_text' FROM jsonb_each(props) e(k,v) WHERE v->>'type'='title' LIMIT 1)) FROM notion_cache WHERE db='clientes'),
'cards', (SELECT json_object_agg(replace(c.id,'-',''), json_build_object('s', coalesce(c.props->'Status'->'status'->>'name', c.props->'Status'->'select'->>'name'), 'editado', c.editado, 't', (SELECT string_agg(x->>'plain_text','') FROM jsonb_array_elements(c.props->'Entrega'->'title') x), 'obs', right((SELECT string_agg(x->>'plain_text','') FROM jsonb_array_elements(c.props->'Obs'->'rich_text') x), 700), 'url', c.props->>'url'))
          FROM notion_cache c WHERE c.db='entregas' AND replace(c.id,'-','') IN (SELECT replace(props->'Card'->'relation'->0->>'id','-','') FROM promessas_cache))
) AS r
