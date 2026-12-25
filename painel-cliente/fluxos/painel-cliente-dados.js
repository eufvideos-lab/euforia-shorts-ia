// Painel do cliente | Jornada, aulas e conversa (V1) · 19/12/2026
// Webhook POST euforia-painel-cliente, chamado pelo portal (grupoeuforia.com.br/portal) com a sessão do PIN (a = id do acesso).
// Ações: ler (jornada + aulas + conversa + cronograma), enviar (mensagem para a equipe; fica no painel, não vai ao grupo),
// autorizar (24/12/2026: escolha de aprovação do dono ou sócio, uma vez: 'geral' = sem pedido, vai ao ar na data; 'cada' = OK em cada peça,
// que também marca "✋ Aprova antes de postar" na ficha; guarda nome, papel, data, hora e o texto aceito em painel_autorizacao),
// canal (cliente avisa que deu o acesso, ou pede que a Euforia crie o canal e informa o e-mail de gerente), aula (marca vista).
import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const NOTION = { httpHeaderAuth: { id: 'VYOze6gUMvjy3QXF', name: 'Notion Euforia' } };
const NH = { parameters: [{ name: 'Notion-Version', value: '2022-06-28' }] };
const ORIG = 'https://grupoeuforia.com.br,https://www.grupoeuforia.com.br,https://lp.grupoeuforia.tech';

const gancho = trigger({ type: 'n8n-nodes-base.webhook', version: 2.1, config: { name: 'Portal pede a jornada', parameters: { httpMethod: 'POST', path: 'euforia-painel-cliente', responseMode: 'responseNode', options: { allowedOrigins: ORIG } }, webhookId: 'ff07a16a-1a04-49e8-b9d5-bb670839e1ae' } });

const ler = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler pedido', parameters: { jsCode:
`const b = $input.first().json.body || {};
const a = String(b.a || '').replace(/-/g, '').toLowerCase();
const acao = ['ler', 'enviar', 'canal', 'aula', 'autorizar'].includes(b.acao) ? b.acao : 'ler';
const texto = typeof b.texto === 'string' ? b.texto.trim().slice(0, 3000) : '';
const email = typeof b.email === 'string' && /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(b.email.trim()) ? b.email.trim().toLowerCase().slice(0, 120) : '';
const canal = ['dei_acesso', 'euforia_cria'].includes(b.canal) ? b.canal : '';
const aula = /^[a-z0-9-]{2,40}$/.test(String(b.aula || '')) ? String(b.aula) : '';
return [{ json: { a: /^[0-9a-f]{32}$/.test(a) ? a : '00000000000000000000000000000000', acao, texto, email, canal, aula, modo: ['geral', 'cada'].includes(b.modo) ? b.modo : '' } }];` } } });

// 24/12/2026: o acesso sai da cópia no nosso banco; o Notion só entra se ele ainda não chegou à cópia.
const acessoBanco = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Acesso no nosso banco', credentials: PG, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: { operation: 'executeQuery',
  query: "SELECT 'page' AS object, jsonb_build_object('database_id', 'a95cdc41664547f58c0f99a85e31fb4e') AS parent, props AS properties FROM notion_cache WHERE db = 'portal_acessos' AND id = $1 AND NOT arquivado", options: { queryReplacement: expr('{{ [ $json.a ] }}') } } } });
const noBanco = node({ type: 'n8n-nodes-base.if', version: 2.2, config: { name: 'Está no nosso banco?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr('{{ !!$json.properties }}'), rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' } } } });

const acesso = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Acesso da pessoa', credentials: NOTION, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  method: 'GET', url: expr("https://api.notion.com/v1/pages/{{ $('Ler pedido').first().json.a }}"),
  authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendHeaders: true, headerParameters: NH, options: {} } } });

const conferir = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Conferir acesso', parameters: { jsCode:
`const p = $('Ler pedido').first().json;
const a = $input.first().json || {};
const pr = a.properties || {};
const txt = v => { if (!v) return ''; const t = v.title || v.rich_text; if (t) return t.map(x => x.plain_text).join('').trim(); if (v.select) return v.select.name; return ''; };
const valido = a.object === 'page' && !a.archived && !a.in_trash && ((a.parent || {}).database_id || '').replace(/-/g, '') === 'a95cdc41664547f58c0f99a85e31fb4e' && (pr['Ativo'] || {}).checkbox === true;
const cli = valido ? ((((pr['Cliente'] || {}).relation || [])[0] || {}).id || '').replace(/-/g, '') : '';
const pessoa = valido ? txt(pr['Pessoa']).replace(/\\s*\\(.*?\\)\\s*$/, '') : '';
const extra = {};
if (p.acao === 'canal' && p.canal === 'dei_acesso') { extra.acesso_ok = true; extra.acesso_ok_em = $now.setZone('America/Recife').toISODate(); }
if (p.acao === 'canal' && p.canal === 'euforia_cria') { extra.canal_criar = 'euforia'; if (p.email) extra.email_gerente = p.email; }
// Os textos que o cliente aceita ficam só aqui: a página mostra estes e o banco guarda estes.
const TERMOS = {
  geral: 'Autorizo o Grupo Euforia a publicar nos meus canais, na data do cronograma, cada peça que estiver neste painel para eu conferir e na qual eu não pedir ajuste até o prazo indicado nela.',
  cada: 'Quero aprovar cada peça. Nada é publicado nos meus canais sem o meu OK neste painel, e a data da peça depende desse OK.' };
const papel = txt(pr['Papel']) || 'Equipe', podeAut = ['Dono', 'Sócio'].includes(papel);
const modo = p.acao === 'autorizar' && podeAut ? p.modo : '';
return [{ json: { termos: TERMOS, podeAut, modo, papel64: Buffer.from(papel, 'utf8').toString('base64'), acesso: p.a, termo: Buffer.from(modo ? TERMOS[modo] : '', 'utf8').toString('base64'), ok: valido && /^[0-9a-f]{32}$/.test(cli), cli: /^[0-9a-f]{32}$/.test(cli) ? cli : 'x', pessoa, papel,
  acao: p.acao, texto: Buffer.from(p.acao === 'enviar' ? p.texto : '', 'utf8').toString('base64'), pessoa64: Buffer.from(pessoa, 'utf8').toString('base64'), aula: p.acao === 'aula' ? p.aula : '',
  extra: Object.keys(extra).length ? Buffer.from(JSON.stringify(extra), 'utf8').toString('base64') : '' } }];` } } });

// As tabelas painel_autorizacao e notion_fila são criadas pelo fluxo da fila (painel-cliente/fluxos/fila-notion.js).
const agir = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Agir e ler', credentials: PG, alwaysOutputData: true, parameters: { operation: 'executeQuery', query:
`WITH p AS (SELECT $1::text AS cli, $2::text AS acao, convert_from(decode($3, 'base64'), 'UTF8') AS texto, convert_from(decode($4, 'base64'), 'UTF8') AS pessoa, $5::text AS aula, $6::text AS extra, $7::text AS modo, convert_from(decode($8, 'base64'), 'UTF8') AS termo, $9::text AS acesso, convert_from(decode($10, 'base64'), 'UTF8') AS papel),
aut AS (
  INSERT INTO painel_autorizacao (cliente_id, acesso_id, pessoa, papel, modo, texto)
  SELECT p.cli, p.acesso, p.pessoa, p.papel, p.modo, p.termo FROM p WHERE p.acao = 'autorizar' AND p.modo <> '' AND p.cli <> 'x'
  RETURNING modo, pessoa, criado),
marca AS (SELECT '{"✋ Aprova antes de postar":{"type":"multi_select","multi_select":[{"name":"Vídeo longo"},{"name":"Shorts"},{"name":"Carrossel"}]}}'::jsonb AS m),
fil AS (
  INSERT INTO notion_fila (origem, cliente, metodo, page_id, props)
  SELECT 'escolha de aprovação', p.cli, 'PATCH', p.cli, '{"✋ Aprova antes de postar":{"multi_select":[{"name":"Vídeo longo"},{"name":"Shorts"},{"name":"Carrossel"}]}}'::jsonb FROM p WHERE EXISTS (SELECT 1 FROM aut WHERE modo = 'cada')),
copia AS (
  UPDATE notion_cache c SET props = c.props || marca.m, editado = now() FROM p, marca WHERE c.db = 'clientes' AND c.id = p.cli AND EXISTS (SELECT 1 FROM aut WHERE modo = 'cada')),
ins AS (
  INSERT INTO painel_conversa (cliente_id, autor, pessoa, texto)
  SELECT p.cli, 'cliente', p.pessoa, p.texto FROM p WHERE p.acao = 'enviar' AND length(p.texto) > 0 AND p.cli <> 'x'
  RETURNING id, autor, pessoa, texto, criado),
lido AS (UPDATE painel_conversa SET lido_cliente_em = now() WHERE cliente_id = (SELECT cli FROM p) AND autor = 'equipe' AND lido_cliente_em IS NULL RETURNING 1),
vista AS (UPDATE jornada_aula SET vista_em = coalesce(vista_em, now()) WHERE cliente_id = (SELECT cli FROM p) AND aula = (SELECT aula FROM p) RETURNING 1),
canal AS (
  INSERT INTO entrada_resposta (cliente_id, dados)
  SELECT p.cli, convert_from(decode(p.extra, 'base64'), 'UTF8')::jsonb FROM p WHERE p.acao = 'canal' AND p.extra <> '' AND p.cli <> 'x'
  ON CONFLICT (cliente_id) DO UPDATE SET dados = entrada_resposta.dados || EXCLUDED.dados, atualizado = now()
  RETURNING 1)
SELECT
  (SELECT coalesce(json_agg(json_build_object('etapa', e.etapa, 'fase', e.fase, 'titulo', e.titulo, 'dono', e.dono, 'status', e.status, 'prazo', e.prazo, 'feito_em', e.feito_em, 'detalhe', e.detalhe, 'acao', e.acao) ORDER BY e.ordem), '[]'::json)
     FROM jornada_etapa e WHERE e.cliente_id = (SELECT cli FROM p) AND e.etapa NOT IN ('resultados', 'renovacao')) AS etapas,
  (SELECT coalesce(json_agg(json_build_object('aula', x.aula, 'titulo', x.titulo, 'liberada', x.liberada, 'liberada_em', x.liberada_em, 'nova', x.nova, 'vista', x.vista_em IS NOT NULL OR x.aula = (SELECT aula FROM p))), '[]'::json)
     FROM jornada_aula x WHERE x.cliente_id = (SELECT cli FROM p)) AS aulas,
  (SELECT coalesce(json_agg(m ORDER BY m.criado), '[]'::json) FROM (
     SELECT * FROM (SELECT id, autor, pessoa, texto, criado FROM painel_conversa WHERE cliente_id = (SELECT cli FROM p) ORDER BY criado DESC LIMIT 120) h
     UNION ALL SELECT id, autor, pessoa, texto, criado FROM ins) m) AS conversa,
  (SELECT coalesce(json_agg(json_build_object('tipo', k.tipo, 'n', k.n, 'data', k.data, 'titulo', k.titulo, 'prazo_bruto', k.prazo_bruto, 'provisorio', k.status = 'provisorio') ORDER BY k.data, k.tipo, k.n), '[]'::json)
     FROM entrada_cronograma k WHERE k.cliente_id = (SELECT cli FROM p) AND k.data >= current_date - 14) AS cronograma,
  (SELECT coalesce(json_agg(x ORDER BY x.criado DESC), '[]'::json) FROM (
     SELECT a.id AS n, a.peca, a.tipo, left(coalesce(nullif(a.texto, ''), a.transcricao, ''), 160) AS resumo, a.criado,
       e.props->'Status'->'select'->>'name' AS st, e.props->'Prazo'->'date'->>'start' AS prazo
     FROM ajustes_pedido a LEFT JOIN notion_cache e ON e.db = 'entregas' AND replace(e.id, '-', '') = a.card_id
     WHERE a.cliente_id = (SELECT cli FROM p) AND coalesce(a.origem, 'cliente') <> 'painel' ORDER BY a.criado DESC LIMIT 30) x) AS pedidos,
  (SELECT token FROM ajustes_link WHERE cliente_id = (SELECT cli FROM p) AND ativo LIMIT 1) AS token_pedido,
  (SELECT dados FROM entrada_resposta WHERE cliente_id = (SELECT cli FROM p)) AS dados,
  (SELECT token FROM entrada_link WHERE cliente_id = (SELECT cli FROM p) AND ativo LIMIT 1) AS token_entrada,
  (SELECT row_to_json(z) FROM (SELECT * FROM (SELECT modo, pessoa, criado FROM aut UNION ALL SELECT modo, pessoa, criado FROM painel_autorizacao WHERE cliente_id = (SELECT cli FROM p)) q ORDER BY criado DESC LIMIT 1) z) AS autorizacao,
  (SELECT count(*) FROM ins) AS enviou, (SELECT count(*) FROM canal) AS canal_ok`,
  options: { queryReplacement: expr("{{ (j => [ j.cli, j.acao, j.texto, j.pessoa64, j.aula, j.extra, j.modo, j.termo, j.acesso, j.papel64 ])($('Conferir acesso').first().json) }}") } } } });

const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar resposta', parameters: { jsCode:
`const A = $('Conferir acesso').first().json;
if (!A.ok) return [{ json: { resposta: { ok: false, motivo: 'link' } } }];
const r = $('Agir e ler').first().json || {};
const J = v => typeof v === 'string' ? JSON.parse(v || 'null') : v;
const dados = J(r.dados) || {};
const etapas = J(r.etapas) || [];
// Situação do pedido como o cliente vê. Data só aparece quando a equipe já está fazendo e o prazo do card ainda vale: nunca prometer antes disso.
const hoje = $now.setZone('America/Recife').toISODate();
const pedidos = (J(r.pedidos) || []).map(x => {
  const sit = ['Aguardando cliente', 'Aprovado', 'Agendado', 'Postado', 'Feito'].includes(x.st) ? 'pronto' : ['Fazendo', 'Em revisão'].includes(x.st) ? 'fazendo' : x.st === 'Cancelado' ? 'encerrado' : 'recebido';
  return { n: x.n, peca: x.peca, tipo: x.tipo, resumo: x.resumo, criado: x.criado, sit, previsao: sit === 'fazendo' && x.prazo && x.prazo.slice(0, 10) >= hoje ? x.prazo.slice(0, 10) : '' };
});
const agora = etapas.filter(e => ['agora', 'atrasado'].includes(e.status));
const feitas = etapas.filter(e => e.status === 'feito').length;
return [{ json: { resposta: { ok: true, pessoa: A.pessoa,
  etapas, aulas: J(r.aulas) || [], conversa: (J(r.conversa) || []).map(m => ({ id: m.id, autor: m.autor, pessoa: m.pessoa, texto: m.texto, criado: m.criado })),
  cronograma: J(r.cronograma) || [], pedidos, pedir: ['Dono', 'Sócio'].includes(A.papel) ? (r.token_pedido || '') : '', pct: etapas.length ? Math.round(feitas * 100 / etapas.length) : 0,
  suaVez: agora.filter(e => e.dono === 'cliente').map(e => e.etapa),
  formulario: r.token_entrada ? 'https://grupoeuforia.com.br/entrada?c=' + r.token_entrada : '',
  agendar: 'https://grupoeuforia.com.br/agendar-call-1?c=' + A.cli,
  canal: { tem: dados.tem_canal || '', criar: dados.canal_criar || '', acesso_ok: !!dados.acesso_ok, email_gerente: dados.email_gerente || '' },
  autorizacao: J(r.autorizacao) || null, termos: A.podeAut ? A.termos : null,
  enviou: Number(r.enviou || 0) > 0, canal_ok: Number(r.canal_ok || 0) > 0 } } }];` } } });

const responder = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.4, config: { name: 'Responder', parameters: { respondWith: 'json', responseBody: expr('{{ JSON.stringify($json.resposta) }}'), options: {} } } });

export default workflow('painel-cliente-dados', 'Painel do cliente | Jornada, aulas e conversa (V1)')
  .add(gancho).to(ler).to(acessoBanco).to(noBanco.onTrue(conferir).onFalse(acesso.to(conferir)))
  .add(conferir).to(agir).to(montar).to(responder);
