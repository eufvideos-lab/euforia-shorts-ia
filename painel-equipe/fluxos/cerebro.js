import { workflow, node, trigger, ifElse, sticky } from '@n8n/workflow-sdk';

// Cérebro | Foco da operação (V1) · 21/12/2026, pedido do Henrique ("o cérebro da nossa operação": calcula o risco e diz em quem focar acima da urgência).
// Lê a Situação ao vivo (mesma do painel) + o que só a diretoria vê (risco, clima, parcela, renovação, valor) e devolve, por cliente,
// uma NOTA e um NÍVEL. Para a equipe só sai nota, nível e motivos sem valores; o porquê completo só para o papel diretor.
// Os pesos ficam na tabela "Cérebro · como priorizar" (TdW8Rp7me0eYt5Nw): treinar o cérebro = mudar o peso ali, sem mexer no fluxo.
const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const ORIGENS = 'https://lp.grupoeuforia.tech,https://grupoeuforia.com.br,https://www.grupoeuforia.com.br';
const ACESSO = { __rl: true, mode: 'id', value: 'ilXDZWGAcOjoajx7', cachedResultName: 'Painel equipe · acesso' };
const PESOS = { __rl: true, mode: 'id', value: 'TdW8Rp7me0eYt5Nw', cachedResultName: 'Cérebro · como priorizar' };

const pedir = trigger({ type: 'n8n-nodes-base.webhook', version: 2.1, config: { name: 'Painel pede o foco', parameters: {
  httpMethod: 'POST', path: 'euforia-cerebro', responseMode: 'responseNode', options: { allowedOrigins: ORIGENS } } } });

const ler = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler pedido', parameters: { jsCode: `const b = ($input.first().json.body) || {};
const u = String(b.u || '').toLowerCase();
return [{ json: { u: /^[0-9a-f]{24}$/.test(u) ? u : 'x', pin: String(b.pin || '').replace(/[^0-9]/g, '').slice(0, 6) } }];` } } });

const acesso = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Achar pessoa', alwaysOutputData: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: ACESSO, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'token', condition: 'eq', keyValue: '={{ $json.u }}' }] }, limit: 1 } } });

const conferir = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Conferir acesso', parameters: { jsCode: `const p = $('Ler pedido').first().json;
const r = $('Achar pessoa').first().json || {};
const ok = !!r.token && r.token === p.u && r.ativo === true && String(r.pin) === p.pin && ['revisor', 'conferente', 'calls', 'diretor', 'teste'].includes(r.papel);
return [{ json: { ok, papel: r.papel || '', nome: r.nome || '', u: p.u, pin: p.pin, resposta: { ok: false, motivo: 'acesso' } } }];` } } });

const pode = ifElse({ version: 2.2, config: { name: 'Pode ver?', parameters: { conditions: {
  options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $json.ok }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
  combinator: 'and' } } } });

const saude = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Situação ao vivo', onError: 'continueRegularOutput', alwaysOutputData: true, parameters: {
  method: 'POST', url: 'https://n8n.grupoeuforia.tech/webhook/euforia-painel-saude', sendBody: true, specifyBody: 'json',
  jsonBody: '={{ JSON.stringify({ u: $("Conferir acesso").first().json.u, pin: $("Conferir acesso").first().json.pin }) }}', options: { timeout: 60000 } } } });

const SQL = `WITH f AS (
  SELECT replace(c.id,'-','') AS id,
    (SELECT string_agg(x->>'plain_text','') FROM jsonb_array_elements(c.props->'Cliente'->'title') x) AS nome,
    c.props->'Risco de cancelamento'->'select'->>'name' AS risco,
    c.props->'Clima'->'select'->>'name' AS clima,
    c.props->'⭐ Foco até'->'date'->>'start' AS foco_ate,
    c.props->'📄 Plano'->'select'->>'name' AS plano,
    c.props->'📄 Contrato fim'->'date'->>'start' AS fim,
    nullif(trim((SELECT string_agg(x->>'plain_text','') FROM jsonb_array_elements(c.props->'Grupo WhatsApp (ID)'->'rich_text') x)),'') AS grupo
  FROM notion_cache c
  WHERE c.db = 'clientes' AND NOT coalesce(c.arquivado, false) AND coalesce(c.props->'Situação'->'select'->>'name','') <> 'Encerrado'
),
rq AS (
  SELECT chat_id, count(*) AS n, max(enviado_em) AS ult, left(max(texto), 200) AS ex
  FROM mensagens
  WHERE chat_id IN (SELECT grupo FROM f WHERE grupo IS NOT NULL) AND NOT from_me AND enviado_em > now() - interval '14 days'
    AND coalesce(texto,'') ~* '(insatisf|reclama[cç][aã]o|vou reclamar|(um|que|isso [eé]) absurdo|decepcion|cancelar|cancelamento|rescis|distrato|devolu|reembols|n[aã]o est[aá] ok|p[eé]ssim|descaso|abandon|ningu[eé]m (me )?respond|continuo esperando|at[eé] agora nada|ainda n[aã]o (recebi|postaram|saiu|vi)|cad[eê] (o|os|a|as) )'
  GROUP BY chat_id
),
l AS (
  SELECT (SELECT string_agg(x->>'plain_text','') FROM jsonb_array_elements(props->'Descrição'->'title') x) AS d,
    props->'Status'->'select'->>'name' AS s, props->'Vencimento'->'date'->>'start' AS v, (props->'Valor'->>'number')::numeric AS val
  FROM notion_cache
  WHERE db = 'lancamentos' AND props->'Tipo'->'select'->>'name' = 'Entrada'
    AND props->'Vencimento'->'date'->>'start' BETWEEN to_char(now() - interval '365 days','YYYY-MM-DD') AND to_char(now() + interval '45 days','YYYY-MM-DD')
)
SELECT json_build_object('hoje', to_char(now() AT TIME ZONE 'America/Recife','YYYY-MM-DD'),
  'fichas', coalesce((SELECT json_agg(json_build_object('id', f.id, 'nome', f.nome, 'risco', f.risco, 'clima', f.clima, 'foco_ate', f.foco_ate, 'plano', f.plano, 'fim', f.fim,
     'reclamou', coalesce(rq.n, 0), 'reclamou_em', rq.ult, 'reclamou_ex', rq.ex)) FROM f LEFT JOIN rq ON rq.chat_id = f.grupo), '[]'::json),
  'lanc', coalesce((SELECT json_agg(json_build_object('d', d, 's', s, 'v', v, 'val', val)) FROM l), '[]'::json)) AS r`;

const privado = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Só a diretoria vê', credentials: PG, alwaysOutputData: true, executeOnce: true, parameters: {
  operation: 'executeQuery', query: SQL, options: {} } } });

const pesos = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Como priorizar', alwaysOutputData: true, onError: 'continueRegularOutput', executeOnce: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: PESOS, returnAll: true } } });

const calcular = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Calcular foco', parameters: { jsCode: `const quem = $('Conferir acesso').first().json;
const dir = quem.papel === 'diretor';
let sv = {}; try { sv = $('Situação ao vivo').first().json || {}; } catch (e) {}
const priv = ($('Só a diretoria vê').first().json || {}).r || {};
const W = { reclamou: 35, risco_alto: 35, risco_medio: 15, sensivel: 20, vermelho: 20, foco: 30, parcela_7d: 30, parcela_15d: 15, renovacao_15d: 35, renovacao_45d: 20,
  anual: 15, semestral: 8, valor_alto: 15, valor_medio: 7, esperando_resposta: 25, promessa_atrasada: 20, sem_video_10d: 15, grupo_mudo_10d: 10, implementacao_fim: 10,
  limite_acima_urgente: 80, limite_urgente: 50, limite_atencao: 25 };
for (const i of $('Como priorizar').all()) { const x = i.json || {}; if (x.fator && x.fator in W) W[x.fator] = x.ativo === false ? 0 : Number(x.peso) || 0; }
const hoje = priv.hoje || DateTime.now().setZone('America/Recife').toISODate();
const dias = s => s ? Math.round((new Date(String(s).slice(0, 10)) - new Date(hoje)) / 864e5) : null;
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/\\(.*?\\)/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\\s+/g, ' ').trim();
const STOP = ['dra', 'dr', 'de', 'da', 'do', 'dos', 'das', 'e', 'consultoria', 'instituto'];
const toks = s => norm(s).split(' ').filter(t => t.length > 2 && !STOP.includes(t));
// Lançamentos por cliente: casa pelo nome no começo da descrição ("Nome — mensalidade").
const lanc = (priv.lanc || []).map(x => Object.assign({}, x, { k: norm(String(x.d || '').split(/[—–-]/)[0]) }));
const doCliente = nome => { const t = toks(nome); if (!t.length) return []; return lanc.filter(x => t.slice(0, 2).every(w => x.k.includes(w)) || (t[0].length > 4 && x.k.startsWith(t[0]) && t.length === 1)); };
const fichas = {}; for (const f of (priv.fichas || [])) fichas[f.id] = f;
// Valor: terços da carteira pelas entradas dos últimos 12 meses (o número nunca sai daqui).
const somas = {};
for (const c of (sv.clientes || [])) somas[c.id] = doCliente(c.nome).filter(x => x.s === 'Pago' && dias(x.v) <= 0).reduce((a, x) => a + (Number(x.val) || 0), 0);
const ord = Object.values(somas).filter(v => v > 0).sort((a, b) => a - b);
const corte = q => ord.length ? ord[Math.floor(ord.length * q)] : Infinity;
const alto = corte(2 / 3), medio = corte(1 / 3);
const out = [];
for (const c of (sv.clientes || [])) {
  if (c.saindo) continue;
  const f = fichas[c.id] || {}, M = [];
  const soma = (fator, txtEq, txtDir) => { if (!W[fator]) return; M.push({ fator, p: W[fator], eq: txtEq, dir: txtDir || txtEq }); };
  if (f.reclamou) soma('reclamou', 'Cliente cobrou ou reclamou no grupo nos últimos dias', 'Reclamou no grupo (' + f.reclamou + 'x em 14 dias): "' + String(f.reclamou_ex || '').slice(0, 120) + '"');
  if (/alto/i.test(f.risco || '')) soma('risco_alto', 'Risco de cancelamento');
  else if (/m[eé]dio/i.test(f.risco || '')) soma('risco_medio', 'Pede cuidado');
  if (/sens[ií]vel|rescis/i.test(f.clima || '') && !/ex-/i.test(f.clima || '')) soma('sensivel', 'Cliente sensível', 'Clima: ' + f.clima);
  if (c.vermelho) soma('vermelho', '🔴 Atenção redobrada');
  if (f.foco_ate && dias(f.foco_ate) >= 0) soma('foco', '⭐ Foco da diretoria');
  const prox = doCliente(c.nome).filter(x => x.s !== 'Pago' && x.s !== 'Cancelado' && dias(x.v) !== null && dias(x.v) >= -3).sort((a, b) => String(a.v).localeCompare(String(b.v)))[0];
  if (prox && dias(prox.v) <= 7) soma('parcela_7d', 'Fase decisiva do contrato: entregue antes', 'Parcela vence ' + prox.v + ' (' + prox.d + ')');
  else if (prox && dias(prox.v) <= 15) soma('parcela_15d', 'Fase decisiva do contrato chegando', 'Parcela vence ' + prox.v + ' (' + prox.d + ')');
  const plano = (c.contrato || {}).plano || f.plano || '', fim = (c.contrato || {}).faltam;
  if (!/implementa/i.test(plano) && fim !== null && fim !== undefined && fim >= 0 && fim <= 15) soma('renovacao_15d', 'Renovação agora: tudo entregue e impecável', 'Contrato acaba em ' + fim + ' dias');
  else if (!/implementa/i.test(plano) && fim !== null && fim !== undefined && fim > 15 && fim <= 45) soma('renovacao_45d', 'Renovação chegando', 'Contrato acaba em ' + fim + ' dias');
  if (/anual/i.test(plano)) soma('anual', 'Plano anual: capricho no detalhe');
  else if (/semestral/i.test(plano)) soma('semestral', 'Plano semestral');
  const v = somas[c.id] || 0;
  if (v > 0 && v >= alto) soma('valor_alto', 'Cliente estratégico', 'Terço mais alto da carteira em entradas (12 meses)');
  else if (v > 0 && v >= medio) soma('valor_medio', 'Cliente importante', 'Terço do meio da carteira em entradas (12 meses)');
  const g = c.grupo || {};
  if (g.deve === 'nos') soma('esperando_resposta', 'Esperando nossa resposta no grupo' + (g.espera_h ? ' há ' + (g.espera_h >= 48 ? Math.floor(g.espera_h / 24) + ' dias' : g.espera_h + 'h') : ''));
  const pr = c.promessas || {};
  if (pr.nossas) soma('promessa_atrasada', pr.nossas + (pr.nossas > 1 ? ' promessas atrasadas' : ' promessa atrasada'));
  const yt = c.yt || {};
  if (yt.canal && yt.dias_sem_video >= 10) soma('sem_video_10d', yt.dias_sem_video + ' dias sem vídeo novo no canal');
  const mudo = g.mudo_dias >= 10 && g.deve !== 'nos';
  if (mudo) soma('grupo_mudo_10d', 'Grupo parado há ' + g.mudo_dias + ' dias');
  const impl = (c.contrato || {}).impl;
  if (impl && impl.alerta) soma('implementacao_fim', impl.alerta === 'passou' ? 'Implementação passou do prazo' : 'Implementação perto do fim');
  const nota = M.reduce((a, x) => a + x.p, 0);
  const nivel = nota >= W.limite_acima_urgente ? 4 : nota >= W.limite_urgente ? 3 : nota >= W.limite_atencao ? 2 : 1;
  // Tarefas que o cérebro manda para a linha (só passos, sem decidir nada).
  const tarefas = [];
  const sens = M.some(x => ['reclamou', 'risco_alto', 'sensivel'].includes(x.fator));
  if ((mudo || (sens && g.deve !== 'nos' && (g.mudo_dias || 0) >= 4)) && g.tem) tarefas.push({ tipo: 'acompanhar', para: c.guardiao || 'Rômulo',
    porque: mudo ? 'O grupo está parado há ' + g.mudo_dias + ' dias.' : 'Cliente sensível sem conversa há ' + g.mudo_dias + ' dias.',
    sugestao: 'Oi! Passando para saber como você está e como está sendo acompanhar o canal nesta semana. Tem alguma coisa que você queira ver diferente? Estamos por aqui.' });
  for (const x of (pr.lista || []).filter(x => !x.dep)) tarefas.push({ tipo: 'promessa', para: x.dono || c.guardiao || 'Rômulo', marco: x.marco, dias: x.dias, acao: x.acao, card: x.card });
  out.push({ id: c.id, nome: c.nome, guardiao: c.guardiao, nota, nivel, motivos: M.map(x => dir ? x.dir + ' (+' + x.p + ')' : x.eq), tarefas });
}
out.sort((a, b) => b.nota - a.nota);
const NIVEL = { 4: 'Acima do urgente', 3: 'Urgente', 2: 'Atenção', 1: 'Normal' };
return [{ json: { resposta: { ok: true, hoje, agora: DateTime.now().setZone('America/Recife').toFormat('HH:mm'), situacao_ok: !!(sv && sv.ok), niveis: NIVEL,
  pesos: dir ? W : undefined, clientes: out } } }];` } } });

const responder = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Responder', parameters: {
  respondWith: 'json', responseBody: '={{ JSON.stringify($json.resposta) }}', options: {} } } });
const recusar = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Recusar', parameters: {
  respondWith: 'json', responseBody: '={{ JSON.stringify($json.resposta) }}', options: {} } } });

const nota = sticky('## Cérebro · foco da operação (V1)\nPainel da equipe pede (token+PIN). Junta a Situação ao vivo com o que só a diretoria vê (risco, clima, parcela, renovação, valor, reclamação no grupo) e devolve nota e nível por cliente + tarefas (acompanhar cliente, resolver promessa). Equipe recebe só motivos sem valores. Treinar = mudar pesos na tabela "Cérebro · como priorizar".', { color: 4 });

export default workflow('cerebro-foco', 'Cérebro | Foco da operação (V1)')
  .add(pedir).to(ler).to(acesso).to(conferir)
  .to(pode
    .onTrue(saude.to(privado).to(pesos).to(calcular).to(responder))
    .onFalse(recusar))
  .add(nota);
