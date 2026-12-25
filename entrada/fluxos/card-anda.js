// Produção | Card anda sozinho (V1)
// MODO SOMBRA: só registra, na tabela card_anda, os cards de vídeo longo que deveriam ter mudado de coluna.
// Nenhum card muda e ninguém é avisado. Serve para medir quantos cards ficam para trás antes de ligar a mudança de verdade.
// Regras (15/12/2026):
//  1 "A fazer" sem arquivo, mas o vigia viu o bruto do cliente chegar nos últimos 10 dias  → deveria estar em "Fazendo" (gravação recebida);
//  2 "A fazer" ou "Fazendo" com "Link do arquivo" preenchido                                → deveria estar em "Em revisão" (peça pronta);
//  3 "Aguardando cliente" com "Postar em" já vencido                                        → silêncio do cliente = vai ao ar (decisão de 15/12): deveria ir para a postagem.
// Só olha clientes com Situação Ativo e cards com "Postar em" de 7 dias atrás até 14 dias à frente.
import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const VIGIA = { __rl: true, mode: 'id', value: 'giluD8bc6kChoaKY', cachedResultName: 'Vigia · brutos que chegaram' };

// O relógio da agenda do n8n é o de Nova York: minuto 40 de cada hora.
const hora = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'De hora em hora', parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 40 * * * *' }] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Rodar agora' } });

const tabela = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Garantir tabela', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery',
  query: `CREATE TABLE IF NOT EXISTS card_anda (card_id text NOT NULL, regra int NOT NULL, cliente_id text, cliente text, entrega text, postar_em date, de text, para text, motivo text, visto_em timestamptz NOT NULL DEFAULT now(), status text NOT NULL DEFAULT 'sombra', PRIMARY KEY (card_id, regra))`, options: {} } } });

const ler = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Longos da janela', credentials: PG, executeOnce: true, alwaysOutputData: true, parameters: { operation: 'executeQuery',
  query: `SELECT replace(e.id, '-', '') AS card_id,
  replace(e.props->'Cliente'->'relation'->0->>'id', '-', '') AS cliente_id,
  (SELECT string_agg(x->>'plain_text', '') FROM jsonb_array_elements(c.props->'Cliente'->'title') x) AS cliente,
  (SELECT string_agg(x->>'plain_text', '') FROM jsonb_array_elements(e.props->'Entrega'->'title') x) AS entrega,
  e.props->'Status'->'select'->>'name' AS status,
  (e.props->'Postar em'->'date'->>'start')::date AS postar_em,
  coalesce(e.props->'Link do arquivo'->>'url', '') <> '' AS tem_arquivo,
  ((e.props->'Postar em'->'date'->>'start')::date < (now() AT TIME ZONE 'America/Recife')::date) AS vencido
FROM notion_cache e
JOIN notion_cache c ON c.db = 'clientes' AND replace(c.id, '-', '') = replace(e.props->'Cliente'->'relation'->0->>'id', '-', '')
WHERE e.db = 'entregas' AND NOT coalesce(e.arquivado, false)
  AND e.props->'Tipo'->'select'->>'name' = 'Vídeo longo'
  AND e.props->'Status'->'select'->>'name' IN ('A fazer', 'Fazendo', 'Aguardando cliente')
  AND c.props->'Situação'->'select'->>'name' = 'Ativo'
  AND (e.props->'Postar em'->'date'->>'start')::date BETWEEN (now() AT TIME ZONE 'America/Recife')::date - 7 AND (now() AT TIME ZONE 'America/Recife')::date + 14`, options: {} } } });

const vigia = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Brutos que chegaram em 10 dias', executeOnce: true, alwaysOutputData: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: VIGIA, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'dia', condition: 'gte', keyValue: expr('{{ $now.minus({ days: 10 }).toISODate() }}') }] }, returnAll: true } } });

const decidir = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Decidir', parameters: { jsCode:
`const FORA = /al[eé]m do cnpj|^teste/i;
const limpa = v => String(v || '').replace(/-/g, '').toLowerCase();
const chegou = new Set($input.all().map(i => limpa((i.json || {}).cliente)).filter(Boolean));
const cards = $('Longos da janela').all().map(i => i.json).filter(c => c && c.card_id);
const iso = c => (c.postar_em instanceof Date ? c.postar_em.toISOString() : String(c.postar_em)).slice(0, 10);
const linhas = [];
for (const c of cards) {
  if (FORA.test(c.cliente || '')) continue;
  const base = { card_id: c.card_id, cliente_id: c.cliente_id, cliente: c.cliente, entrega: c.entrega, postar_em: iso(c), de: c.status };
  if (c.status === 'A fazer' && !c.tem_arquivo && chegou.has(limpa(c.cliente_id)))
    linhas.push({ ...base, regra: 1, para: 'Fazendo', motivo: 'bruto do cliente chegou nos últimos 10 dias' });
  if ((c.status === 'A fazer' || c.status === 'Fazendo') && c.tem_arquivo)
    linhas.push({ ...base, regra: 2, para: 'Em revisão', motivo: 'card já tem o arquivo pronto' });
  if (c.status === 'Aguardando cliente' && c.vencido)
    linhas.push({ ...base, regra: 3, para: 'Postagem', motivo: 'cliente não respondeu até a data do cronograma' });
}
return [{ json: { tem: linhas.length > 0, total: linhas.length, resumo: linhas.map(l => l.cliente + ' · ' + l.postar_em + ' · ' + l.de + ' → ' + l.para), b64: Buffer.from(JSON.stringify(linhas)).toString('base64') } }];` } } });

const tem = node({ type: 'n8n-nodes-base.if', version: 2.2, config: { name: 'Tem card para trás?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr('{{ $json.tem }}'), rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' }, options: {} } } });

const gravar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Registrar', credentials: PG, parameters: { operation: 'executeQuery',
  query: `INSERT INTO card_anda (card_id, regra, cliente_id, cliente, entrega, postar_em, de, para, motivo)
SELECT card_id, regra, cliente_id, cliente, entrega, postar_em, de, para, motivo
FROM jsonb_to_recordset(convert_from(decode($1, 'base64'), 'UTF8')::jsonb) AS x(card_id text, regra int, cliente_id text, cliente text, entrega text, postar_em date, de text, para text, motivo text)
ON CONFLICT DO NOTHING`, options: { queryReplacement: expr('{{ $json.b64 }}') } } } });

export default workflow('card-anda', 'Produção | Card anda sozinho (V1)')
  .add(hora).to(tabela)
  .add(manual).to(tabela)
  .add(tabela).to(ler).to(vigia).to(decidir).to(tem.onTrue(gravar));
