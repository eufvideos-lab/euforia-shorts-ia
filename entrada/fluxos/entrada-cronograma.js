// Entrada | Cronograma automático (V1): quando o cliente envia o formulário, monta o cronograma do contrato inteiro.
// MODO SOMBRA: só grava a proposta na tabela entrada_cronograma (status 'proposta'). Não cria horário na Grade nem avisa ninguém.
// Regra (15/12/2026, a confirmar com o Henrique):
//  - quantidades vêm do Catálogo de Planos (longos, shorts, carrosséis); contrato assinado vale mais que o catálogo;
//  - 1 longo por semana às 19h, no dia útil menos ocupado entre os cronogramas já gerados (nunca sábado nem domingo);
//  - estreia = primeiro dia desses a partir de 30 dias da entrada (catálogo: produção começa no mês 2); Implementação a partir de 24 dias, para caber nos 45;
//  - 3 shorts por longo (1, 3 e 5 dias depois) e 1 carrossel (2 dias depois), nunca em domingo;
//  - o bruto de cada longo tem de chegar 7 dias antes; o pacote abre 2 dias antes;
//  - datas dentro do RECESSO empurram o cronograma para depois dele.
import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };

const hora = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'De hora em hora', parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 40 * * * *' }] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Rodar agora' } });

const tabela = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Garantir tabela', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery',
  query: `CREATE TABLE IF NOT EXISTS entrada_cronograma (cliente_id text NOT NULL, tipo text NOT NULL, n int NOT NULL, data date NOT NULL, horario text, titulo text, prazo_bruto date, abre_pacote date, status text NOT NULL DEFAULT 'proposta', criado timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (cliente_id, tipo, n))`, options: {} } } });

const ler = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Quem enviou e não tem cronograma', credentials: PG, executeOnce: true, alwaysOutputData: true, parameters: { operation: 'executeQuery',
  query: `SELECT l.cliente_id, l.cliente, coalesce(c.props->'📄 Plano'->'select'->>'name', l.plano, '') AS plano,
  coalesce(c.props->'Entrada (onboarding)'->'date'->>'start', to_char(r.enviado_em AT TIME ZONE 'America/Recife', 'YYYY-MM-DD')) AS entrada,
  (SELECT coalesce(json_agg(json_build_object('dia', d, 'qtd', q)), '[]'::json) FROM (SELECT extract(isodow FROM data)::int AS d, count(*) AS q FROM (SELECT cliente_id, min(data) AS data FROM entrada_cronograma WHERE tipo = 'longo' GROUP BY cliente_id) z GROUP BY 1) u) AS ocupacao
FROM entrada_resposta r JOIN entrada_link l ON l.cliente_id = r.cliente_id
LEFT JOIN notion_cache c ON c.db = 'clientes' AND replace(c.id, '-', '') = l.cliente_id
WHERE r.enviado_em IS NOT NULL AND NOT EXISTS (SELECT 1 FROM entrada_cronograma k WHERE k.cliente_id = r.cliente_id)
ORDER BY r.enviado_em LIMIT 10`, options: {} } } });

const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar cronograma', parameters: { jsCode:
`// Quantidades do Catálogo de Planos (lido em 15/12/2026). Mensal não está no catálogo: usa a entrega mensal padrão.
const PLANOS = [
  [/implementa/i, { longos: 2, shorts: 4, carrosseis: 2, ate: 24 }] /* 45 dias no total: tudo vai ao ar até o dia 43 */,
  [/trimestral/i, { longos: 8, shorts: 24, carrosseis: 8 }],
  [/semestral/i, { longos: 20, shorts: 60, carrosseis: 20 }],
  [/anual/i, { longos: 44, shorts: 132, carrosseis: 44 }],
  [/mensal/i, { longos: 4, shorts: 12, carrosseis: 4 }],
  [/clone/i, { longos: 4, shorts: 12, carrosseis: 0 }],
];
const DIAS_ATE_ESTREIA = 30, BRUTO_ANTES = 7, PACOTE_ANTES = 2;
const RECESSO = []; // pares ['AAAA-MM-DD', 'AAAA-MM-DD'] quando o Henrique definir as datas
const ORDEM = [2, 4, 1, 3, 5]; // desempate: terça, quinta, segunda, quarta, sexta
const dia = s => new Date(s + 'T12:00:00Z');
const iso = d => d.toISOString().slice(0, 10);
const mais = (d, n) => new Date(d.getTime() + n * 86400000);
const dow = d => d.getUTCDay() || 7;
const noRecesso = d => RECESSO.find(([a, b]) => iso(d) >= a && iso(d) <= b);
const semDomingo = d => dow(d) === 7 ? mais(d, 1) : d;
const linhas = [], resumo = [];
const uso = {};
for (const it of $input.all()) {
  const c = it.json; if (!c.cliente_id) continue;
  for (const o of (typeof c.ocupacao === 'string' ? JSON.parse(c.ocupacao) : c.ocupacao || [])) uso[o.dia] = Math.max(uso[o.dia] || 0, Number(o.qtd) || 0);
  const p = (PLANOS.find(([re]) => re.test(c.plano || '')) || [])[1];
  if (!p || !/^\\d{4}-\\d{2}-\\d{2}/.test(c.entrada || '')) { resumo.push({ cliente: c.cliente, plano: c.plano, motivo: p ? 'sem data de entrada' : 'plano sem produção recorrente no catálogo' }); continue; }
  const alvo = ORDEM.slice().sort((a, b) => (uso[a] || 0) - (uso[b] || 0) || ORDEM.indexOf(a) - ORDEM.indexOf(b))[0];
  uso[alvo] = (uso[alvo] || 0) + 1;
  let d = mais(dia(c.entrada.slice(0, 10)), p.ate || DIAS_ATE_ESTREIA);
  while (dow(d) !== alvo) d = mais(d, 1);
  const porLongo = Math.round(p.shorts / p.longos), carPorLongo = p.carrosseis / p.longos;
  let nS = 0, nC = 0;
  for (let k = 1; k <= p.longos; k++) {
    let r; while ((r = noRecesso(d))) { d = mais(dia(r[1]), 1); while (dow(d) !== alvo) d = mais(d, 1); }
    const base = { cliente_id: c.cliente_id, horario: '19:00' };
    linhas.push({ ...base, tipo: 'longo', n: k, data: iso(d), titulo: 'Vídeo ' + String(k).padStart(2, '0'), prazo_bruto: iso(mais(d, -BRUTO_ANTES)), abre_pacote: iso(mais(d, -PACOTE_ANTES)) });
    [1, 3, 5].slice(0, porLongo).forEach(o => { nS++; if (nS <= p.shorts) linhas.push({ ...base, tipo: 'short', n: nS, data: iso(semDomingo(mais(d, o))), titulo: 'Short ' + nS + ' (do Vídeo ' + String(k).padStart(2, '0') + ')', prazo_bruto: null, abre_pacote: null }); });
    if (nC < Math.round(k * carPorLongo)) { nC++; linhas.push({ ...base, tipo: 'carrossel', n: nC, data: iso(semDomingo(mais(d, 2))), titulo: 'Carrossel ' + nC, prazo_bruto: null, abre_pacote: null }); }
    d = mais(d, 7);
  }
  const meus = linhas.filter(l => l.cliente_id === c.cliente_id && l.tipo === 'longo');
  resumo.push({ cliente: c.cliente, plano: c.plano, entrada: c.entrada.slice(0, 10), dia_da_semana: ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta'][alvo], estreia: meus[0].data, primeiro_bruto_ate: meus[0].prazo_bruto, ultimo_video: meus[meus.length - 1].data, pecas: linhas.filter(l => l.cliente_id === c.cliente_id).length });
}
return [{ json: { tem: linhas.length > 0, b64: Buffer.from(JSON.stringify(linhas), 'utf8').toString('base64'), resumo } }];` } } });

const tem = node({ type: 'n8n-nodes-base.if', version: 2.2, config: { name: 'Tem cronograma novo?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr('{{ $json.tem }}'), rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' } } } });

const gravar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Gravar proposta', credentials: PG, parameters: { operation: 'executeQuery',
  query: `INSERT INTO entrada_cronograma (cliente_id, tipo, n, data, horario, titulo, prazo_bruto, abre_pacote)
SELECT cliente_id, tipo, n, data, horario, titulo, prazo_bruto, abre_pacote
FROM jsonb_to_recordset(convert_from(decode($1, 'base64'), 'UTF8')::jsonb) AS x(cliente_id text, tipo text, n int, data date, horario text, titulo text, prazo_bruto date, abre_pacote date)
ON CONFLICT DO NOTHING`, options: { queryReplacement: expr('{{ $json.b64 }}') } } } });

export default workflow('entrada-cronograma', 'Entrada | Cronograma automático (V1)')
  .add(hora).to(tabela)
  .add(manual).to(tabela)
  .add(tabela).to(ler).to(montar).to(tem.onTrue(gravar));
