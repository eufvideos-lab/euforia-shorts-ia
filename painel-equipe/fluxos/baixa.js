import { workflow, node, trigger, sticky } from '@n8n/workflow-sdk';

// 21/12/2026 (Henrique): "sempre tem demanda que já foi feita e não foi conferida". Fecha sozinho, de hora em hora,
// o card de vídeo que já está NO AR no YouTube. Prova = o auditor de canais ligou o vídeo publicado a este card
// (auditoria_videos.card_id) ou o Link da postagem do card aponta para um vídeo já publicado. Sem prova, nada fecha.
const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const NOTION = { httpHeaderAuth: { id: 'VYOze6gUMvjy3QXF', name: 'Notion Euforia' } };
const NOTION_HDR = { parameters: [{ name: 'Notion-Version', value: '2022-06-28' }] };

const SQL = `with ab as (
  select id, props->'Entrega'->'title'->0->>'plain_text' as titulo, props->'Status'->'select'->>'name' as st,
    left(props->'Postar em'->'date'->>'start', 10) as dia, coalesce(props->'Link da postagem'->>'url', '') as lp,
    props->'Tipo'->'select'->>'name' as tipo,
    (select string_agg(t->>'plain_text', '') from jsonb_array_elements(coalesce(props->'Obs'->'rich_text', '[]'::jsonb)) t) as obs
  from notion_cache where db = 'entregas'
    and coalesce(props->'Status'->'select'->>'name', '') not in ('Postado', 'Feito', 'Cancelado')
    and props->'Tipo'->'select'->>'name' in ('Shorts', 'Vídeo longo', 'Podcast'))
select distinct on (ab.id) ab.id, ab.titulo, ab.st, ab.dia, ab.tipo, ab.lp, coalesce(ab.obs, '') as obs, v.video,
  to_char(v.publicado at time zone 'America/Fortaleza', 'YYYY-MM-DD') as pub,
  case when v.card_id = ab.id then 'auditor' else 'link do card' end as como
from ab join auditoria_videos v on (v.card_id = ab.id or (ab.lp <> '' and ab.lp like '%' || v.video || '%'))
where v.publicado is not null and v.publicado <= now()
  and (ab.dia is null or abs((v.publicado at time zone 'America/Fortaleza')::date - ab.dia::date) <= 3)
order by ab.id, v.publicado`;

// 21/12 (coordenação): card "EDITÁVEIS NO CANVA" de vídeo que já foi ao ar não serve mais para nada e ficava parado.
// Prova = TODOS os cards de vídeo citados na Obs do editável (fora o card do pacote) estão Postado com link da postagem.
const SQL_ED = `with ed as (
  select id, props->'Entrega'->'title'->0->>'plain_text' as titulo, props->'Status'->'select'->>'name' as st,
    props->'Obs'->'rich_text' as rt,
    (select string_agg(t->>'plain_text', '') from jsonb_array_elements(coalesce(props->'Obs'->'rich_text', '[]'::jsonb)) t) as obs
  from notion_cache where db = 'entregas'
    and props->'Entrega'->'title'->0->>'plain_text' ilike '%EDITÁVEIS NO CANVA%'
    and coalesce(props->'Status'->'select'->>'name', '') not in ('Postado', 'Feito', 'Cancelado', 'Entregue')),
m as (
  select ed.id, v.props->'Status'->'select'->>'name' as vs, coalesce(v.props->'Link da postagem'->>'url', '') as vl,
    v.props->'Entrega'->'title'->0->>'plain_text' as vt
  from ed cross join lateral jsonb_array_elements(coalesce(ed.rt, '[]'::jsonb)) e
  join notion_cache v on v.db = 'entregas' and v.id = replace(e->'mention'->'page'->>'id', '-', '')
  where e->>'type' = 'mention' and v.props->'Entrega'->'title'->0->>'plain_text' not ilike '%PACOTE%'
    and (v.props->'Tipo'->'select'->>'name' in ('Shorts', 'Vídeo longo', 'Podcast')
      or v.props->'Entrega'->'title'->0->>'plain_text' ~* '(SHORTS|V[IÍ]DEO|CORTE)'))
select ed.id, ed.titulo, ed.st, coalesce(ed.obs, '') as obs,
  string_agg(distinct m.vl, ' ') as links
from ed join m on m.id = ed.id
group by ed.id, ed.titulo, ed.st, ed.obs
having count(*) > 0 and bool_and(m.vs = 'Postado' and m.vl <> '')`;

const hora = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'De hora em hora', parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 50 * * * *' }] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Rodar agora' } });

const achar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Cards abertos com vídeo no ar', credentials: PG, alwaysOutputData: true, parameters: {
  operation: 'executeQuery', query: SQL, options: {} } } });

const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar baixa', parameters: { jsCode: `const LIGADO = true; // false = só lista, não grava
const out = [];
for (const it of $input.all()) {
  const c = it.json || {};
  if (!c.id || !c.video) continue;
  if (/\\[Baixa /.test(c.obs || '')) continue; // já fechado por aqui, esperando a cópia atualizar
  const link = 'https://youtu.be/' + c.video;
  const d = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10).split('-');
  const linha = '[Baixa ' + d[2] + '/' + d[1] + '] Fechado com prova: vídeo no ar em ' + c.pub.split('-').reverse().join('/') + ' (' + link + '), achado pelo ' + c.como + '.';
  const obs = (linha + (c.obs ? '\\n' + c.obs : '')).match(/[\\s\\S]{1,1990}/g).slice(0, 10).map(x => ({ type: 'text', text: { content: x } }));
  const props = { 'Status': { select: { name: 'Postado' } }, 'Postado em': { date: { start: c.pub } }, 'Obs': { rich_text: obs } };
  if (!/youtu/.test(c.lp || '')) props['Link da postagem'] = { url: link };
  out.push({ json: { ligado: LIGADO, card: c.titulo, de: c.st, video: link, url: 'https://api.notion.com/v1/pages/' + c.id, body: JSON.stringify({ properties: props }) } });
}
return out.filter(x => x.json.ligado);
` } } });

const acharEd = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Editáveis de vídeo já no ar', credentials: PG, alwaysOutputData: true, parameters: {
  operation: 'executeQuery', query: SQL_ED, options: {} } } });

const montarEd = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar baixa dos editáveis', parameters: { jsCode: `const LIGADO = true; // false = só lista, não grava
const out = [];
for (const it of $input.all()) {
  const c = it.json || {};
  if (!c.id || !c.links) continue;
  if (/\\[Baixa /.test(c.obs || '')) continue;
  const d = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10).split('-');
  const linha = '[Baixa ' + d[2] + '/' + d[1] + '] Não precisa mais: o vídeo deste editável já está no ar (' + c.links + ').';
  const obs = (linha + (c.obs ? '\\n' + c.obs : '')).match(/[\\s\\S]{1,1990}/g).slice(0, 10).map(x => ({ type: 'text', text: { content: x } }));
  const props = { 'Status': { select: { name: 'Cancelado' } }, 'Obs': { rich_text: obs } };
  out.push({ json: { ligado: LIGADO, card: c.titulo, de: c.st, video: c.links, url: 'https://api.notion.com/v1/pages/' + c.id, body: JSON.stringify({ properties: props }) } });
}
return out.filter(x => x.json.ligado);
` } } });

const fechar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Fechar card no Notion', credentials: NOTION, onError: 'continueRegularOutput', parameters: {
  method: 'PATCH', url: '={{ $json.url }}', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: NOTION_HDR, sendBody: true, specifyBody: 'json', jsonBody: '={{ $json.body }}',
  options: { batching: { batch: { batchSize: 2, batchInterval: 1200 } } } } } });

const nota = sticky('## Cards · Baixa automática com prova (V1)\nPedido do Henrique 21/12: card de vídeo que já está no ar não pode ficar aberto.\nDe hora em hora (:50) lê a cópia do Entregas e o auditor de canais (auditoria_videos). Fecha como Postado (+ Postado em + Link da postagem + linha [Baixa dd/mm] na Obs) só o card de Shorts/Vídeo longo/Podcast cujo vídeo está PUBLICADO no YouTube: ligado ao card pelo auditor ou pelo link do próprio card, e publicado até 3 dias da data do card.\nEditáveis no Canva: cancela o card de editável quando TODOS os vídeos citados nele já estão Postado com link (linha [Baixa dd/mm] Não precisa mais).\nSem prova, nada fecha. Para só listar: LIGADO = false no nó Montar baixa.', [], { color: 4 });

export default workflow('baixa-automatica', 'Cards | Baixa automática com prova (V1)')
  .add(hora).to(achar).to(montar).to(fechar)
  .add(manual).to(achar)
  .add(hora).to(acharEd).to(montarEd).to(fechar)
  .add(manual).to(acharEd)
  .add(nota);
