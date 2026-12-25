// Painel equipe | Conversa do painel do cliente (V1) · 19/12/2026
// Webhook POST euforia-painel-conversa-equipe, com o mesmo login {u, pin} do painel da equipe (tabela "Painel equipe · acesso").
// Ações: lista (clientes com conversa, quem espera resposta, espera em minutos, assunto de diretoria, etapas atrasadas da Euforia),
// ler (conversa de um cliente; marca como lida pela equipe), responder (grava a resposta no painel do cliente e deixa um
// lembrete em rascunho para o grupo: "tem resposta no seu painel").
// Assunto de diretoria (dinheiro, contrato, jurídico): só papel diretor responde.
import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const ACESSO = { __rl: true, mode: 'id', value: 'ilXDZWGAcOjoajx7', cachedResultName: 'Painel equipe · acesso' };
const ORIG = 'https://grupoeuforia.com.br,https://www.grupoeuforia.com.br,https://lp.grupoeuforia.tech';
// Palavras de assunto da diretoria (também usadas no SQL abaixo): (pagamento|pagar|boleto|pix|parcela|valor|preço|preco|desconto|reembolso|devolu|contrato|cancel|rescis|distrato|multa|advogad|procon|reclame aqui|processo|jur[ií]dic|nota fiscal)

const gancho = trigger({ type: 'n8n-nodes-base.webhook', version: 2.1, config: { name: 'Painel da equipe pede', parameters: { httpMethod: 'POST', path: 'euforia-painel-conversa-equipe', responseMode: 'responseNode', options: { allowedOrigins: ORIG } } } });

const ler = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler pedido', parameters: { jsCode:
`const b = $input.first().json.body || {};
const cli = String(b.cliente || '').replace(/-/g, '').toLowerCase();
return [{ json: { u: /^[0-9a-f]{24}$/.test(String(b.u || '').toLowerCase()) ? String(b.u).toLowerCase() : 'x', pin: String(b.pin || '').replace(/[^0-9]/g, '').slice(0, 6),
  acao: ['lista', 'ler', 'responder'].includes(b.acao) ? b.acao : 'lista', cli: /^[0-9a-f]{32}$/.test(cli) ? cli : 'x',
  texto: typeof b.texto === 'string' ? b.texto.trim().slice(0, 3000) : '' } }];` } } });

const pessoa = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Achar pessoa do painel', alwaysOutputData: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: ACESSO, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'token', condition: 'eq', keyValue: expr('{{ $("Ler pedido").first().json.u }}') }] }, limit: 1 } } });

const conferir = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Conferir acesso', parameters: { jsCode:
`const p = $('Ler pedido').first().json; const r = $input.first().json || {};
const ok = !!(p.u !== 'x' && r.token && r.token === p.u && r.ativo === true && String(r.pin) === p.pin && r.papel !== 'editor');
const teste = r.papel === 'teste';
return [{ json: { ok, por: ok ? String(r.nome || 'Equipe') : '', papel: ok ? String(r.papel || '') : '', diretor: ok && r.papel === 'diretor', teste,
  acao: p.acao, cli: ok && (!teste || p.cli === '40598c0cdde081c78b98f3984e7009e8') ? p.cli : 'x',
  texto64: Buffer.from(p.acao === 'responder' ? p.texto : '', 'utf8').toString('base64'),
  por64: Buffer.from(ok ? String(r.nome || 'Equipe') : '', 'utf8').toString('base64') } }];` } } });

const agir = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Agir e ler', credentials: PG, alwaysOutputData: true, parameters: { operation: 'executeQuery', query:
`WITH p AS (SELECT $1::text AS ok, $2::text AS acao, $3::text AS cli, convert_from(decode($4, 'base64'), 'UTF8') AS texto, convert_from(decode($5, 'base64'), 'UTF8') AS por, $6::text AS diretor),
diret AS (SELECT EXISTS (SELECT 1 FROM painel_conversa WHERE cliente_id = (SELECT cli FROM p) AND autor = 'cliente' AND criado > now() - interval '7 days' AND texto ~* '(pagamento|pagar|boleto|pix|parcela|valor|preço|preco|desconto|reembolso|devolu|contrato|cancel|rescis|distrato|multa|advogad|procon|reclame aqui|processo|jur[ií]dic|nota fiscal)') AS d),
pode AS (SELECT (p.ok = 'true' AND p.cli <> 'x' AND (NOT (SELECT d FROM diret) OR p.diretor = 'true')) AS sim FROM p),
ins AS (
  INSERT INTO painel_conversa (cliente_id, autor, pessoa, texto)
  SELECT p.cli, 'equipe', p.por, p.texto FROM p, pode WHERE p.acao = 'responder' AND pode.sim AND length(p.texto) > 0
  RETURNING id, autor, pessoa, texto, criado),
avisa AS (
  INSERT INTO jornada_lembrete (cliente_id, chave, cliente, dia, etapa, tipo, texto, escalar)
  SELECT i.cliente_id, 'resposta:' || to_char(now() AT TIME ZONE 'America/Recife', 'YYYY-MM-DD'), (SELECT max(cliente) FROM jornada_etapa WHERE cliente_id = i.cliente_id),
    (now() AT TIME ZONE 'America/Recife')::date, 'conversa', 'resposta',
    'Oi! A equipe respondeu a sua mensagem no painel. É só abrir a aba Conversa.' || E'\\n\\n' || 'Érica, time de suporte, Grupo Euforia', false
  FROM (SELECT p.cli AS cliente_id FROM p WHERE EXISTS (SELECT 1 FROM ins)) i
  ON CONFLICT (cliente_id, chave) DO NOTHING RETURNING 1),
lido AS (UPDATE painel_conversa SET lido_equipe_em = now() WHERE cliente_id = (SELECT cli FROM p) AND (SELECT acao FROM p) IN ('ler', 'responder') AND (SELECT ok FROM p) = 'true' AND autor = 'cliente' AND lido_equipe_em IS NULL RETURNING 1),
lista AS (
  SELECT c.cliente_id, (SELECT max(e.cliente) FROM jornada_etapa e WHERE e.cliente_id = c.cliente_id) AS cliente,
    count(*) FILTER (WHERE c.autor = 'cliente' AND c.lido_equipe_em IS NULL) AS esperando,
    floor(extract(epoch FROM now() - min(c.criado) FILTER (WHERE c.autor = 'cliente' AND c.lido_equipe_em IS NULL)) / 60)::int AS espera_min,
    bool_or(c.autor = 'cliente' AND c.criado > now() - interval '7 days' AND c.texto ~* '(pagamento|pagar|boleto|pix|parcela|valor|preço|preco|desconto|reembolso|devolu|contrato|cancel|rescis|distrato|multa|advogad|procon|reclame aqui|processo|jur[ií]dic|nota fiscal)') AS diretoria,
    max(c.criado) AS ultima,
    (array_agg(left(c.texto, 160) ORDER BY c.criado DESC))[1] AS ultima_msg
  FROM painel_conversa c
  WHERE (SELECT ok FROM p) = 'true' AND (SELECT acao FROM p) = 'lista' AND c.criado > now() - interval '60 days'
  GROUP BY c.cliente_id)
SELECT
  (SELECT sim FROM pode) AS pode_responder, (SELECT d FROM diret) AS diretoria,
  (SELECT count(*) FROM ins) AS respondeu,
  (SELECT coalesce(json_agg(l ORDER BY l.esperando DESC, l.espera_min DESC NULLS LAST, l.ultima DESC), '[]'::json) FROM lista l) AS lista,
  (SELECT coalesce(json_agg(json_build_object('cliente_id', e.cliente_id, 'cliente', e.cliente, 'etapa', e.etapa, 'titulo', e.titulo, 'prazo', e.prazo, 'dias', current_date - e.prazo) ORDER BY e.prazo), '[]'::json)
     FROM jornada_etapa e WHERE (SELECT ok FROM p) = 'true' AND (SELECT acao FROM p) = 'lista' AND e.dono = 'euforia' AND e.status = 'atrasado' AND NOT e.legado) AS atrasadas_euforia,
  (SELECT coalesce(json_agg(m ORDER BY m.criado), '[]'::json) FROM (
     SELECT * FROM (SELECT id, autor, pessoa, texto, criado, lido_cliente_em FROM painel_conversa WHERE (SELECT ok FROM p) = 'true' AND cliente_id = (SELECT cli FROM p) ORDER BY criado DESC LIMIT 150) h
     UNION ALL SELECT id, autor, pessoa, texto, criado, NULL FROM ins) m) AS conversa,
  (SELECT coalesce(json_agg(json_build_object('etapa', e.etapa, 'titulo', e.titulo, 'dono', e.dono, 'status', e.status, 'prazo', e.prazo) ORDER BY e.ordem), '[]'::json)
     FROM jornada_etapa e WHERE (SELECT ok FROM p) = 'true' AND e.cliente_id = (SELECT cli FROM p)) AS jornada`,
  options: { queryReplacement: expr("{{ [ String($json.ok), $json.acao, $json.cli, $json.texto64, $json.por64, String($json.diretor) ] }}") } } } });

const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar resposta', parameters: { jsCode:
`const A = $('Conferir acesso').first().json;
if (!A.ok) return [{ json: { resposta: { ok: false, motivo: 'acesso' } } }];
const r = $input.first().json || {};
const J = v => typeof v === 'string' ? JSON.parse(v || 'null') : v;
const resp = { ok: true, por: A.por, papel: A.papel };
if (A.acao === 'lista') { resp.lista = J(r.lista) || []; resp.atrasadas_euforia = J(r.atrasadas_euforia) || []; }
else {
  resp.conversa = J(r.conversa) || []; resp.jornada = J(r.jornada) || []; resp.diretoria = r.diretoria === true || r.diretoria === 'true';
  resp.pode_responder = r.pode_responder === true || r.pode_responder === 'true';
  if (A.acao === 'responder') { resp.respondeu = Number(r.respondeu || 0) > 0; if (!resp.respondeu) resp.motivo = resp.diretoria && !A.diretor ? 'diretoria' : 'vazio'; }
}
return [{ json: { resposta: resp } }];` } } });

const responder = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.4, config: { name: 'Responder', parameters: { respondWith: 'json', responseBody: expr('{{ JSON.stringify($json.resposta) }}'), options: {} } } });

export default workflow('painel-conversa-equipe', 'Painel equipe | Conversa do painel do cliente (V1)')
  .add(gancho).to(ler).to(pessoa).to(conferir).to(agir).to(montar).to(responder);
