// Produção | Cobrador de bruto com plano B (V1)
// 24/12/2026: pula a lista do dono e não monta cobrança no recesso (23–27/12 e 31/12–03/01).
// MODO SOMBRA: só grava rascunhos na tabela bruto_cobranca (status 'rascunho'). Nada sai para cliente e nenhum card muda.
// Regra (15/12/2026, decisões do Henrique no mapa da linha):
//  - olha os longos com Status "A fazer", sem "Link do arquivo" e sem outro longo pronto na mesma data, com "Postar em" nos próximos 7 dias, de clientes Ativos
//    ("Aguardando cliente" NÃO serve: é peça pronta esperando a aprovação do cliente, não gravação faltando);
//  - escada pela data do cronograma: 7 dias antes (lembrete), 5 (cobrança), 3 (último aviso), 2 (decisão);
//  - na decisão: plano B se o cliente autorizou no formulário de entrada; senão o vídeo passa para a próxima data;
//  - cada passo de cada card é montado uma vez só; dois vídeos do mesmo cliente na mesma data viram uma mensagem;
//  - não cobra canal interno nem cliente cujo bruto o vigia viu chegar nos últimos 10 dias (o card é que está atrasado).
import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const VIGIA = { __rl: true, mode: 'id', value: 'giluD8bc6kChoaKY', cachedResultName: 'Vigia · brutos que chegaram' };

// O relógio da agenda do n8n é o de Nova York: 7h lá = 9h no Recife em dezembro.
const dia = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'Todo dia de manhã', parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 0 7 * * *' }] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Rodar agora' } });

const tabela = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Garantir tabela', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery',
  query: `CREATE TABLE IF NOT EXISTS bruto_cobranca (card_id text NOT NULL, passo int NOT NULL, cliente_id text, cliente text, grupo text, postar_em date, acao text, texto text, status text NOT NULL DEFAULT 'rascunho', criado timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (card_id, passo))`, options: {} } } });

const ler = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Longos esperando gravação', credentials: PG, executeOnce: true, alwaysOutputData: true, parameters: { operation: 'executeQuery',
  query: `WITH hoje AS (SELECT (now() AT TIME ZONE 'America/Recife')::date AS d)
SELECT replace(e.id, '-', '') AS card_id,
  (SELECT string_agg(x->>'plain_text', '') FROM jsonb_array_elements(e.props->'Entrega'->'title') x) AS entrega,
  (e.props->'Postar em'->'date'->>'start')::date AS postar_em,
  ((e.props->'Postar em'->'date'->>'start')::date - (SELECT d FROM hoje)) AS faltam,
  replace(c.id, '-', '') AS cliente_id,
  (SELECT string_agg(x->>'plain_text', '') FROM jsonb_array_elements(c.props->'Cliente'->'title') x) AS cliente,
  nullif(trim((SELECT string_agg(x->>'plain_text', '') FROM jsonb_array_elements(c.props->'Grupo WhatsApp (ID)'->'rich_text') x)), '') AS grupo,
  coalesce((SELECT r.dados->>'plano_b' FROM entrada_resposta r WHERE r.cliente_id = replace(c.id, '-', '')), '') AS plano_b,
  coalesce((SELECT json_agg(b.passo) FROM bruto_cobranca b WHERE b.card_id = replace(e.id, '-', '')), '[]'::json) AS feitos
FROM notion_cache e
JOIN notion_cache c ON c.db = 'clientes' AND replace(c.id, '-', '') = replace(e.props->'Cliente'->'relation'->0->>'id', '-', '')
WHERE e.db = 'entregas' AND NOT coalesce(e.arquivado, false)
  AND e.props->'Tipo'->'select'->>'name' = 'Vídeo longo'
  AND e.props->'Status'->'select'->>'name' = 'A fazer'
  AND coalesce(e.props->'Link do arquivo'->>'url', '') = ''
  AND NOT EXISTS (SELECT 1 FROM notion_cache o WHERE o.db = 'entregas' AND NOT coalesce(o.arquivado, false) AND o.id <> e.id
    AND o.props->'Tipo'->'select'->>'name' = 'Vídeo longo'
    AND o.props->'Cliente'->'relation'->0->>'id' = e.props->'Cliente'->'relation'->0->>'id'
    AND o.props->'Postar em'->'date'->>'start' = e.props->'Postar em'->'date'->>'start'
    AND coalesce(o.props->'Link do arquivo'->>'url', '') <> '')
  AND (e.props->'Postar em'->'date'->>'start')::date BETWEEN (SELECT d FROM hoje) AND (SELECT d FROM hoje) + 7
  AND c.props->'Situação'->'select'->>'name' = 'Ativo'
  AND coalesce(c.props->'Fase'->'select'->>'name', '') NOT ILIKE '%sa_da%'
ORDER BY 3, 1`, options: {} } } });

const vigia = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Brutos que chegaram em 10 dias', executeOnce: true, alwaysOutputData: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: VIGIA, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'dia', condition: 'gte', keyValue: expr('{{ $now.minus({ days: 10 }).toISODate() }}') }] }, returnAll: true } } });

const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar rascunhos', parameters: { jsCode:
`const SEM = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const ASS = '\\n\\nÉrica, time de suporte, Grupo Euforia';
const FORA = /al[eé]m do cnpj|^teste|nova acr[oó]pole|bet[aâ]nia/i; // interno, teste e canais de cortes (palestra/podcast), que não gravam
// 24/12: lista do dono (a Helen também não fala com eles; casos que o Henrique trata) e recesso de fim de ano.
const DONO = /nova acr[oó]pole|eleva|eliana|iza[ií]as|ma[ií]ra|priscilia|saul|gustavo|horus|sandra souto|\\bign\\b|regina|felipe|marcio|fl[aá]vio moura|bruno javorski|jean|valicir|bet[aâ]nia|lucilene|s[oô]nia|adriana loch|andrea boanova|\\balex\\b|aposentado rico/i;
const RECESSO = [['2026-12-23', '2026-12-27'], ['2026-12-31', '2027-01-03']];
const noRecesso = iso => RECESSO.some(r => iso >= r[0] && iso <= r[1]);
const hojeIso = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); // Recife = UTC-3
if (noRecesso(hojeIso)) return [{ json: { tem: false, total: 0, pulados: ['recesso: nenhuma cobrança montada em ' + hojeIso], b64: '', resumo: [] } }];
const limpa = v => String(v || '').replace(/-/g, '').toLowerCase();
const chegou = new Set($input.all().map(i => limpa((i.json || {}).cliente)).filter(Boolean));
const cards = $('Longos esperando gravação').all().map(i => i.json).filter(c => c && c.card_id);
const isoDe = c => (c.postar_em instanceof Date ? c.postar_em.toISOString() : String(c.postar_em)).slice(0, 10);
const quantos = {};
for (const c of cards) { const k = c.cliente_id + '|' + isoDe(c); quantos[k] = (quantos[k] || 0) + 1; }
const visto = new Set(), linhas = [], pulados = [];
for (const c of cards) {
  const iso = isoDe(c), k = c.cliente_id + '|' + iso;
  if (visto.has(k)) continue; // dois vídeos na mesma data: uma mensagem só
  visto.add(k);
  if (FORA.test(c.cliente || '')) { pulados.push(c.cliente + ' · interno'); continue; }
  if (DONO.test(c.cliente || '')) { pulados.push(c.cliente + ' · lista do dono, o Henrique trata'); continue; }
  if (noRecesso(iso)) { pulados.push(c.cliente + ' · ' + iso + ' · data no recesso'); continue; }
  if (chegou.has(limpa(c.cliente_id))) { pulados.push(c.cliente + ' · ' + iso + ' · bruto chegou nos últimos 10 dias, conferir o card'); continue; }
  const f = Number(c.faltam);
  const passo = f >= 6 ? 1 : f >= 4 ? 2 : f === 3 ? 3 : 4;
  const feitos = typeof c.feitos === 'string' ? JSON.parse(c.feitos) : (c.feitos || []);
  if (feitos.includes(passo)) continue;
  const d = new Date(iso + 'T12:00:00Z');
  const data = SEM[d.getUTCDay()] + ', ' + iso.slice(8, 10) + '/' + iso.slice(5, 7);
  const n = quantos[k], b = c.plano_b === 'sim';
  const daGrav = n > 1 ? 'As gravações dos ' + n + ' vídeos de ' + data : 'A gravação do vídeo de ' + data;
  const pl = n > 1;
  let texto, acao = 'cobrar';
  if (passo === 1) texto = 'Olá! Tudo bem?\\n\\nPassando para lembrar que ' + (pl ? 'você tem ' + n + ' vídeos programados' : 'o seu próximo vídeo está programado') + ' para ' + data + '.\\n\\nPara sair com todo o capricho, precisamos receber ' + (pl ? 'as gravações' : 'a gravação') + ' na sua pasta de brutos até hoje.\\n\\nJá conseguiu gravar?';
  else if (passo === 2) texto = 'Olá! Tudo bem?\\n\\nAinda não recebemos ' + (pl ? 'as gravações dos ' + n + ' vídeos programados' : 'a gravação do vídeo programado') + ' para ' + data + '.\\n\\nConsegue subir na sua pasta de brutos até amanhã? Assim mantemos a data do cronograma.';
  else if (passo === 3) texto = 'Olá! Tudo bem?\\n\\n' + daGrav + ' ainda não ' + (pl ? 'chegaram' : 'chegou') + ' na pasta de brutos.\\n\\n' + (b
    ? 'Se não chegar até amanhã, para o seu canal não ficar sem conteúdo nessa data, publicamos um vídeo preparado com os seus melhores momentos, como combinamos no início.'
    : 'Se não chegar até amanhã, essa data fica sem vídeo novo e a gravação entra na próxima data do cronograma.');
  else { acao = b ? 'plano_b' : 'pular_data'; texto = 'Olá! Tudo bem?\\n\\n' + daGrav + ' não ' + (pl ? 'chegaram' : 'chegou') + ' a tempo.\\n\\n' + (b
    ? 'Seguimos com o que combinamos: nessa data publicamos um conteúdo preparado com os seus melhores momentos. Assim que a gravação nova chegar, ela entra na próxima data do cronograma.'
    : 'Assim que você subir na pasta de brutos, encaixamos na próxima data do cronograma.'); }
  linhas.push({ card_id: c.card_id, passo, cliente_id: c.cliente_id, cliente: c.cliente, grupo: c.grupo || null, postar_em: iso, acao, texto: texto + ASS });
}
return [{ json: { tem: linhas.length > 0, total: linhas.length, pulados, b64: Buffer.from(JSON.stringify(linhas), 'utf8').toString('base64'), resumo: linhas.map(l => l.cliente + ' · ' + l.postar_em + ' · passo ' + l.passo + ' · ' + l.acao) } }];` } } });

const tem = node({ type: 'n8n-nodes-base.if', version: 2.2, config: { name: 'Tem rascunho novo?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr('{{ $json.tem }}'), rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' } } } });

const gravar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Gravar rascunhos', credentials: PG, parameters: { operation: 'executeQuery',
  query: `INSERT INTO bruto_cobranca (card_id, passo, cliente_id, cliente, grupo, postar_em, acao, texto)
SELECT card_id, passo, cliente_id, cliente, grupo, postar_em, acao, texto
FROM jsonb_to_recordset(convert_from(decode($1, 'base64'), 'UTF8')::jsonb) AS x(card_id text, passo int, cliente_id text, cliente text, grupo text, postar_em date, acao text, texto text)
ON CONFLICT DO NOTHING`, options: { queryReplacement: expr('{{ $json.b64 }}') } } } });

export default workflow('ZMv8pS3LMgUigULl', 'Produção | Cobrador de bruto com plano B (V1)')
  .add(dia).to(tabela)
  .add(manual).to(tabela)
  .add(tabela).to(ler).to(vigia).to(montar).to(tem.onTrue(gravar));
