# Nosso banco na frente, Notion de backup (12/12/2026)

Decisão do Henrique (12/12/2026): as máquinas leem do **nosso banco do servidor** (Postgres, tabela `notion_cache`)
e só usam o Notion como contingência. O fluxo "Cache | Notion → Postgres" copia a cada 2 min os quadros
`pedidos_shorts`, `pedidos_longos`, `pedidos_carrosseis`, a `memoria_juiz` e também `entregas` e `clientes`.

## Como consultar (não gasta cota do Notion)
Conector do n8n, `test_workflow` no fluxo `GA1jjw4atTdgz6Zz` com
`pinData = {"Consulta pedida": [{"json": {"sql": "<SQL>"}}]}`; depois `get_execution` (includeData, nó
"Resumir resultado"): `resultado` é a lista em JSON. Só SELECT/WITH, **um** comando, até 80 linhas / ~12 mil letras.

Toda consulta abaixo devolve a coluna `fresco` em todas as linhas (mesmo sem pedido, vem 1 linha com o resto vazio).
- `fresco = true` → use o resultado.
- `fresco` falso/nulo, nenhuma linha ou erro na consulta → **contingência**: faça a leitura antiga pelo Notion (a que
  a sua TAREFA descreve) e escreva no log "fila pelo Notion (cópia parada)". Avise uma vez no #ia-status.

A cópia serve para **achar** o trabalho. Antes de mexer num pedido continue abrindo a página dele no Notion (o passo
"confira que o Status ainda é ..."): é ela que vale na hora de gravar.

## Fila de pedidos (troque `<DB>` e `<STATUS>`)
`<DB>` = `pedidos_shorts` (Status 'Editar','Ajustar'), `pedidos_longos` ('Editar','Ajustar') ou
`pedidos_carrosseis` ('Criar','Ajustar'). Já vem na ordem certa: cliente em foco primeiro, depois o mais antigo.
```sql
with e as (select (erro is null and ultima_sync > now() - interval '10 minutes') fresco from notion_cache_estado where db = '<DB>'),
f as (select p.id, p.props#>>'{Pedido,title,0,plain_text}' pedido, p.props#>>'{Status,select,name}' status,
  p.props#>>'{Pedido em,created_time}' pedido_em, c.props#>>'{Cliente,title,0,plain_text}' cliente,
  (c.props#>>'{⭐ Foco até,date,start}')::date >= (now() at time zone 'America/Recife')::date foco
  from notion_cache p left join notion_cache c on c.db = 'clientes' and c.id = replace(p.props#>>'{Cliente,relation,0,id}', '-', '')
  where p.db = '<DB>' and not p.arquivado and p.props#>>'{Status,select,name}' in (<STATUS>))
select e.fresco, f.* from e left join f on true order by f.foco desc nulls last, f.pedido_em limit 20
```
`id` é o id da página no Notion (sem traços): abra com `fetch`.

## Memória do Juiz (troque `<CLIENTE>` pelo nome do cliente como na ficha)
```sql
with e as (select (erro is null and ultima_sync > now() - interval '30 minutes') fresco from notion_cache_estado where db = 'memoria_juiz'),
r as (select props#>>'{Regra,title,0,plain_text}' regra, props#>>'{Tipo,select,name}' tipo,
  (select string_agg(x->>'plain_text','') from jsonb_array_elements(props->'Critério'->'rich_text') x) criterio,
  (select string_agg(x->>'plain_text','') from jsonb_array_elements(props->'Cliente'->'rich_text') x) cliente,
  left((select string_agg(x->>'plain_text','') from jsonb_array_elements(props->'Exemplo'->'rich_text') x), 160) exemplo
  from notion_cache where db = 'memoria_juiz' and not arquivado and props#>>'{Ativa,checkbox}' = 'true')
select e.fresco, r.* from e left join r on (upper(trim(r.cliente)) = 'TODOS' or r.cliente ilike '%<CLIENTE>%') limit 80
```
Grave a lista em `memoria.json` (`{"regra","tipo","criterio","cliente","exemplo"}`).

## Fila do Escritório (cards do Entregas com Responsável = Escritório)
Mesmos cards da visão "🏢 Fila do escritório", já ordenados por Prazo. Se cortar (mais de ~12 mil letras), rode de novo
com `offset 40`.
```sql
with e as (select (erro is null and ultima_sync > now() - interval '10 minutes') fresco from notion_cache_estado where db = 'entregas'),
f as (select id, left(props#>>'{Entrega,title,0,plain_text}', 80) titulo, props#>>'{Status,select,name}' status,
  props#>>'{🏢 Escritório IA,select,name}' escritorio_ia, props#>>'{Prazo,date,start}' prazo, props#>>'{Tipo,select,name}' tipo
  from notion_cache where db = 'entregas' and not arquivado
  and props->'Responsável'->'relation' @> '[{"id":"3ea98c0c-dde0-812b-ba06-cba7e4261426"}]'
  and props#>>'{Status,select,name}' in ('A fazer','Fazendo','Ajustes'))
select e.fresco, f.* from e left join f on true order by f.prazo nulls last limit 40
```

## Gravação (por enquanto)
Gravar continua sendo no Notion (Status, Log, regra nova da Memória): a cópia pega a mudança em até 2 min.
A etapa 2 (gravar primeiro no banco e o Notion receber a cópia) vem depois, com OK do Henrique.
