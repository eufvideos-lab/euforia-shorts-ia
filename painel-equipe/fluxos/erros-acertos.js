import { workflow, node, trigger, ifElse, sticky, expr } from '@n8n/workflow-sdk';

// Equipe | Erros e acertos da semana (V1) · 24/12/2026, pedido do Henrique. Webhook do painel (token+PIN), aba "🏆 Erros e acertos".
// Ações: listar · entendi (a pessoa, no próprio erro, com compromisso) · contestar (a pessoa explica a parte dela) ·
// responder_contestacao (diretoria: mantido ou aceita, nunca pedindo desculpas) · aplaudir (acerto de outra pessoa) ·
// publicar / descartar / novo (diretoria). Tabela equipe_erros_acertos (Postgres), criada pelo detector.
// Equipe vê: os próprios erros publicados, os itens "Equipe" e os acertos publicados de todos. Escritório (máquinas) só a diretoria.
const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const ORIGENS = 'https://lp.grupoeuforia.tech,https://grupoeuforia.com.br,https://www.grupoeuforia.com.br';
const ACESSO = { __rl: true, mode: 'id', value: 'ilXDZWGAcOjoajx7', cachedResultName: 'Painel equipe · acesso' };

const pedir = trigger({ type: 'n8n-nodes-base.webhook', version: 2.1, config: { name: 'Painel pede erros e acertos', parameters: {
  httpMethod: 'POST', path: 'euforia-painel-erros', responseMode: 'responseNode', options: { allowedOrigins: ORIGENS } } } });

const ler = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler pedido', parameters: { jsCode: `const b = ($input.first().json.body) || {};
const u = String(b.u || '').toLowerCase();
const t = (v, n) => String(v == null ? '' : v).replace(/\\u0000/g, '').trim().slice(0, n);
return [{ json: { u: /^[0-9a-f]{24}$/.test(u) ? u : 'x', pin: String(b.pin || '').replace(/[^0-9]/g, '').slice(0, 6),
  acao: t(b.acao, 30) || 'listar', id: parseInt(b.id, 10) || 0, semana: /^\\d{4}-\\d{2}-\\d{2}$/.test(b.semana || '') ? b.semana : '',
  compromisso: t(b.compromisso, 400), texto: t(b.texto, 1200), decisao: t(b.decisao, 10), resposta: t(b.resposta, 800),
  tipo: b.tipo === 'acerto' ? 'acerto' : 'erro', pessoa: t(b.pessoa, 40), cliente: t(b.cliente, 120), titulo: t(b.titulo, 160),
  o_que: t(b.o_que, 1500), reclamacao: t(b.reclamacao, 800), regra: t(b.regra, 800), link: /^https:\\/\\//.test(b.link || '') ? t(b.link, 500) : '',
  publicar: !!b.publicar, gravidade: b.gravidade === 'grave' ? 'grave' : '' } }];` } } });

const acesso = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Achar pessoa', alwaysOutputData: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: ACESSO, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'token', condition: 'eq', keyValue: '={{ $json.u }}' }] }, limit: 1 } } });

const conferir = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Conferir acesso', parameters: { jsCode: `const p = $('Ler pedido').first().json;
const r = $('Achar pessoa').first().json || {};
const ok = !!r.token && r.token === p.u && r.ativo === true && String(r.pin) === p.pin && ['revisor', 'conferente', 'calls', 'producao', 'diretor', 'teste'].includes(r.papel);
const nome = String(r.nome || '');
const espelho = /espelho/i.test(nome);
const eu = nome.split(' ')[0];
const dir = r.papel === 'diretor';
const GRAVA = ['entendi', 'contestar', 'aplaudir', 'publicar', 'descartar', 'novo', 'responder_contestacao'];
let acao = GRAVA.concat(['listar']).includes(p.acao) ? p.acao : 'listar';
if (espelho && GRAVA.includes(acao)) acao = 'listar';
if (['publicar', 'descartar', 'novo', 'responder_contestacao'].includes(acao) && !dir) acao = 'listar';
// Regra do Henrique (24/12): a resposta à contestação nunca pede desculpas.
const DESCULPA = /desculp|perd[aã]o|foi mal|lament|erramos|nossa culpa|culpa (foi )?nossa/i;
let motivo = '';
if (acao === 'responder_contestacao' && (!['mantido', 'aceita'].includes(p.decisao) || DESCULPA.test(p.resposta) || p.resposta.length < 5)) { acao = 'listar'; motivo = 'resposta'; }
if (acao === 'entendi' && p.compromisso.length < 10) { acao = 'listar'; motivo = 'curto'; }
if (acao === 'contestar' && p.texto.length < 20) { acao = 'listar'; motivo = 'curto'; }
if (acao === 'novo' && (p.titulo.length < 5 || !['Rômulo', 'Ismael', 'Equipe', 'Escritório'].includes(p.pessoa))) { acao = 'listar'; motivo = 'novo'; }
const j = Object.assign({}, p, { acao, eu, dir, u: undefined, pin: undefined });
const b64 = Buffer.from(JSON.stringify(j), 'utf8').toString('base64');
return [{ json: { ok, dir, eu, motivo, pediu: p.acao, b64, resposta: { ok: false, motivo: 'acesso' } } }];` } } });

const pode = ifElse({ version: 2.2, config: { name: 'Pode?', parameters: { conditions: {
  options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $json.ok }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
  combinator: 'and' } } } });

const SQL_ACAO = `WITH p AS (SELECT convert_from(decode($1, 'base64'), 'UTF8')::jsonb j),
q AS (SELECT j->>'acao' a, (j->>'id')::int id, j->>'eu' eu, (j->>'dir')::boolean dir, j FROM p),
hora AS (SELECT to_char(now() AT TIME ZONE 'America/Recife', 'DD/MM HH24:MI') h),
e AS (UPDATE equipe_erros_acertos t SET entendido_em = now(), compromisso = q.j->>'compromisso' FROM q
  WHERE q.a = 'entendi' AND t.id = q.id AND t.pessoa = q.eu AND t.tipo = 'erro' AND t.status = 'publicado' AND t.entendido_em IS NULL
    AND (t.contestacao IS NULL OR t.contestacao->>'decisao' = 'mantido') RETURNING t.id),
c AS (UPDATE equipe_erros_acertos t SET contestacao = jsonb_build_object('texto', q.j->>'texto', 'por', q.eu, 'em', (SELECT h FROM hora)) FROM q
  WHERE q.a = 'contestar' AND t.id = q.id AND t.pessoa = q.eu AND t.tipo = 'erro' AND t.status = 'publicado' AND t.contestacao IS NULL AND t.entendido_em IS NULL RETURNING t.id),
rc AS (UPDATE equipe_erros_acertos t SET contestacao = t.contestacao || jsonb_build_object('decisao', q.j->>'decisao', 'resposta', q.j->>'resposta', 'respondido_em', (SELECT h FROM hora)) FROM q
  WHERE q.a = 'responder_contestacao' AND q.dir AND t.id = q.id AND t.contestacao IS NOT NULL AND NOT (t.contestacao ? 'decisao') RETURNING t.id),
ap AS (UPDATE equipe_erros_acertos t SET aplausos = array_append(t.aplausos, q.eu) FROM q
  WHERE q.a = 'aplaudir' AND t.id = q.id AND t.tipo = 'acerto' AND t.status = 'publicado' AND t.pessoa <> q.eu AND NOT (q.eu = ANY(t.aplausos)) RETURNING t.id),
pu AS (UPDATE equipe_erros_acertos t SET status = 'publicado', publicado_em = now() FROM q
  WHERE q.a = 'publicar' AND q.dir AND t.id = q.id AND t.status = 'rascunho' AND t.pessoa <> 'Escritório' RETURNING t.id),
de AS (UPDATE equipe_erros_acertos t SET status = 'descartado' FROM q WHERE q.a = 'descartar' AND q.dir AND t.id = q.id RETURNING t.id),
nv AS (INSERT INTO equipe_erros_acertos (semana, pessoa, tipo, status, gravidade, cliente, titulo, o_que, reclamacao, regra, link, fonte, quando, publicado_em)
  SELECT date_trunc('week', now() AT TIME ZONE 'America/Recife')::date, j->>'pessoa', j->>'tipo',
    CASE WHEN (j->>'publicar')::boolean AND j->>'pessoa' <> 'Escritório' THEN 'publicado' ELSE 'rascunho' END, nullif(j->>'gravidade', ''), nullif(j->>'cliente', ''),
    j->>'titulo', nullif(j->>'o_que', ''), nullif(j->>'reclamacao', ''), nullif(j->>'regra', ''), nullif(j->>'link', ''), 'diretoria', (SELECT h FROM hora),
    CASE WHEN (j->>'publicar')::boolean THEN now() END
  FROM q WHERE q.a = 'novo' AND q.dir RETURNING id)
SELECT (SELECT count(*) FROM e) + (SELECT count(*) FROM c) + (SELECT count(*) FROM rc) + (SELECT count(*) FROM ap) + (SELECT count(*) FROM pu) + (SELECT count(*) FROM de) + (SELECT count(*) FROM nv) AS mudou`;

const fazer = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Gravar ação', credentials: PG, parameters: {
  operation: 'executeQuery', query: SQL_ACAO, options: { queryReplacement: expr('{{ $json.b64 }}') } } } });

const SQL_LISTA = `WITH p AS (SELECT convert_from(decode($1, 'base64'), 'UTF8')::jsonb j),
s AS (SELECT coalesce(nullif(j->>'semana', '')::date, date_trunc('week', now() AT TIME ZONE 'America/Recife')::date) semana, j->>'eu' eu, (j->>'dir')::boolean dir FROM p)
SELECT json_build_object(
  'semana', (SELECT semana FROM s),
  'hoje', (now() AT TIME ZONE 'America/Recife')::date,
  'semanas', coalesce((SELECT json_agg(x ORDER BY x DESC) FROM (SELECT DISTINCT semana x FROM equipe_erros_acertos WHERE status <> 'descartado'
     UNION SELECT date_trunc('week', now() AT TIME ZONE 'America/Recife')::date ORDER BY 1 DESC LIMIT 8) w), '[]'::json),
  'itens', coalesce((SELECT json_agg(json_build_object('id', t.id, 'semana', t.semana, 'pessoa', t.pessoa, 'tipo', t.tipo, 'status', t.status, 'gravidade', t.gravidade,
      'cliente', t.cliente, 'titulo', t.titulo, 'o_que', t.o_que, 'reclamacao', t.reclamacao, 'regra', t.regra, 'regra_tipo', t.regra_tipo, 'link', t.link, 'fonte', t.fonte,
      'quando', t.quando, 'entendido_em', to_char(t.entendido_em AT TIME ZONE 'America/Recife', 'DD/MM HH24:MI'), 'compromisso', t.compromisso,
      'aplausos', t.aplausos, 'contestacao', t.contestacao, 'criado', t.criado) ORDER BY t.criado DESC)
    FROM equipe_erros_acertos t, s WHERE t.semana = s.semana AND t.status <> 'descartado'
      AND (s.dir OR (t.status = 'publicado' AND t.pessoa <> 'Escritório' AND (t.tipo = 'acerto' OR t.pessoa IN (s.eu, 'Equipe'))))), '[]'::json),
  'ultimo_erro', coalesce((SELECT json_object_agg(pessoa, d) FROM (SELECT pessoa, max(criado AT TIME ZONE 'America/Recife')::date d FROM equipe_erros_acertos
      WHERE tipo = 'erro' AND status = 'publicado' AND coalesce(contestacao->>'decisao', '') <> 'aceita' GROUP BY pessoa) u), '{}'::json)
) AS r`;

const listar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Ler a semana', credentials: PG, parameters: {
  operation: 'executeQuery', query: SQL_LISTA, options: { queryReplacement: expr("{{ $('Conferir acesso').first().json.b64 }}") } } } });

const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar resposta', parameters: { jsCode: `const c = $('Conferir acesso').first().json;
const r = $('Ler a semana').first().json.r || {};
const mudou = Number(($('Gravar ação').first().json || {}).mudou || 0);
const dia = s => String(s || '').slice(0, 10);
const itens = (r.itens || []).map(i => Object.assign(i, { semana: dia(i.semana) }));
// Mesma conta da demonstração do painel (eaPlacarCalc): acerto +10, erro −10 (grave −20), Entendi +4, repetido −5, contestação aceita não conta.
const nomes = ['Rômulo', 'Ismael'].concat(c.dir ? ['Escritório'] : []);
const P = {}; for (const n of nomes) P[n] = { pontos: 0, acertos: 0, erros: 0, erros_abertos: 0, dias_sem_erro: null };
const conta = itens.filter(i => c.dir ? true : i.status === 'publicado').slice().sort((a, b) => String(a.criado).localeCompare(String(b.criado)));
const vistos = {};
for (const i of conta) { const x = P[i.pessoa]; if (!x) continue;
  if (i.tipo === 'acerto') { x.acertos++; x.pontos += 10; continue; }
  if (i.contestacao && i.contestacao.decisao === 'aceita') continue;
  const peso = i.gravidade === 'grave' ? 2 : 1;
  x.erros++; x.pontos -= 10 * peso; if (i.entendido_em) x.pontos += 4; else x.erros_abertos++;
  const k = i.pessoa + '|' + (i.regra_tipo || i.id); if (vistos[k]) { x.pontos -= 5; i.repetido = true; } vistos[k] = 1; }
const hoje = DateTime.fromISO(dia(r.hoje));
for (const n of nomes) { const u = (r.ultimo_erro || {})[n]; P[n].dias_sem_erro = u ? Math.max(0, Math.round(hoje.diff(DateTime.fromISO(dia(u)), 'days').days)) : null; }
const visivel = c.dir ? P : Object.fromEntries(Object.entries(P).filter(([n]) => n === c.eu));
const pediuGravar = c.pediu !== 'listar';
return [{ json: { resposta: { ok: !pediuGravar || mudou > 0, motivo: pediuGravar && !mudou ? (c.motivo || 'nada') : undefined, mudou,
  semana: dia(r.semana), hoje: dia(r.hoje), semanas: (r.semanas || []).map(dia), itens: itens.map(i => { delete i.criado; return i; }), placar: visivel } } }];` } } });

const responder = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Responder', parameters: {
  respondWith: 'json', responseBody: '={{ JSON.stringify($json.resposta) }}', options: { responseHeaders: { entries: [{ name: 'Cache-Control', value: 'no-store' }] } } } } });
const recusar = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Recusar', parameters: {
  respondWith: 'json', responseBody: '={{ JSON.stringify($json.resposta) }}', options: {} } } });

const nota = sticky('## Erros e acertos da semana (V1)\nPainel pede (token+PIN). Grava a ação (Entendi, Contestar, resposta da diretoria sem desculpas, aplauso, publicar, descartar, novo) e devolve a semana com o placar. Rascunho e Escritório só para a diretoria. O detector "Equipe | Detectar erros e acertos" preenche a tabela.', { color: 4 });

export default workflow('equipe-erros-acertos', 'Equipe | Erros e acertos da semana (V1)')
  .add(pedir).to(ler).to(acesso).to(conferir)
  .to(pode
    .onTrue(fazer.to(listar).to(montar).to(responder))
    .onFalse(recusar))
  .add(nota);
