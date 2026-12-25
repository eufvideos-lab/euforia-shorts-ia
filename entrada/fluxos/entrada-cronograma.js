// Entrada | Cronograma automático (V2): o cliente novo já abre o painel com o caminho inteiro na tela.
// Só grava a tabela entrada_cronograma (que o painel do cliente lê). Não cria horário na Grade nem avisa ninguém.
//  - quem entrou a partir de 01/12/2026 e ainda não respondeu o formulário ganha cronograma PROVISÓRIO, refeito de hora em hora;
//  - quem entrou antes de 01/12/2026 e ainda não estreou (fase Onboarding, sem vídeo no ar, sem Grade, sem peça datada e contrato em dia) ganha a mesma
//    previsão, que anda com o dia de hoje até o primeiro vídeo ter data. Nunca vira 'proposta' sozinha;
//  - quando o formulário chega, o provisório vira 'proposta' e para de se mexer;
//  - as regras de data ficam em painel-cliente/cronograma-logica.js (copiadas aqui por painel-cliente/montar-fluxos.py).
import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };

const hora = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'De hora em hora', parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 40 * * * *' }] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Rodar agora' } });

const tabela = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Garantir tabela', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery',
  query: `CREATE TABLE IF NOT EXISTS entrada_cronograma (cliente_id text NOT NULL, tipo text NOT NULL, n int NOT NULL, data date NOT NULL, horario text, titulo text, prazo_bruto date, abre_pacote date, status text NOT NULL DEFAULT 'proposta', criado timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (cliente_id, tipo, n));
DELETE FROM entrada_cronograma k WHERE k.status = 'provisorio' AND EXISTS (SELECT 1 FROM notion_cache c WHERE c.db = 'clientes' AND replace(c.id, '-', '') = k.cliente_id
  AND coalesce(c.props->'📄 Contrato início'->'date'->>'start', c.props->'Entrada (onboarding)'->'date'->>'start', '') < '2026-12-01'
  AND (c.props->'📄 Contrato fim'->'date'->>'start' < to_char(current_date, 'YYYY-MM-DD') OR EXISTS (SELECT 1 FROM notion_cache e WHERE e.db = 'entregas' AND e.arquivado IS NOT TRUE AND replace(e.props->'Cliente'->'relation'->0->>'id', '-', '') = k.cliente_id
  AND e.props->'Tipo'->'select'->>'name' = 'Vídeo longo' AND (e.props->'Status'->'select'->>'name' IN ('Postado', 'Agendado') OR (e.props->'Status'->'select'->>'name' <> 'Cancelado' AND e.props->'Postar em'->'date'->>'start' >= to_char(current_date, 'YYYY-MM-DD'))))))`, options: {} } } });

const ler = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Quem precisa de cronograma', credentials: PG, executeOnce: true, alwaysOutputData: true, parameters: { operation: 'executeQuery',
  query: `WITH cli AS (
  SELECT replace(c.id, '-', '') AS cliente_id, c.props->'Cliente'->'title'->0->>'plain_text' AS cliente,
    coalesce(c.props->'📄 Plano'->'select'->>'name', l.plano, '') AS plano,
    coalesce(c.props->'📄 Contrato início'->'date'->>'start', c.props->'Entrada (onboarding)'->'date'->>'start', to_char(s.criado_em AT TIME ZONE 'America/Recife', 'YYYY-MM-DD')) AS entrada,
    coalesce(to_char(r.enviado_em AT TIME ZONE 'America/Recife', 'YYYY-MM-DD'), to_char(s.formulario_em AT TIME ZONE 'America/Recife', 'YYYY-MM-DD')) AS form_em,
    coalesce(c.props->'Fase'->'select'->>'name', '') LIKE '1.%' AND jsonb_array_length(coalesce(c.props->'Grade de postagem'->'relation', '[]'::jsonb)) = 0
      AND coalesce(c.props->'Clima'->'select'->>'name', '') !~* 'rescis'
      AND coalesce(c.props->'📄 Contrato fim'->'date'->>'start', '9999') >= to_char(current_date, 'YYYY-MM-DD')
      AND NOT EXISTS (SELECT 1 FROM contrato_saldo cs WHERE replace(cs.cliente_id, '-', '') = replace(c.id, '-', '') AND cs.longos_no_ar_canal > 0) AS sem_estreia
  FROM notion_cache c
  LEFT JOIN entrada_link l ON l.cliente_id = replace(c.id, '-', '') AND l.ativo
  LEFT JOIN entrada_resposta r ON r.cliente_id = replace(c.id, '-', '')
  LEFT JOIN LATERAL (SELECT * FROM setup_clientes s WHERE replace(s.notion_id, '-', '') = replace(c.id, '-', '') ORDER BY s.criado_em DESC LIMIT 1) s ON true
  WHERE c.db = 'clientes' AND c.arquivado IS NOT TRUE
    AND (c.props->'Situação'->'select'->>'name' = 'Ativo' OR replace(c.id, '-', '') = '40598c0cdde081c78b98f3984e7009e8')
)
SELECT cli.cliente_id, cli.cliente, cli.plano, cli.entrada, CASE WHEN cli.entrada >= '2026-12-01' THEN cli.form_em END AS form_em,
  (SELECT extract(isodow FROM k.data)::int FROM entrada_cronograma k WHERE k.cliente_id = cli.cliente_id AND k.tipo = 'longo' ORDER BY k.n LIMIT 1) AS dia_atual,
  (SELECT coalesce(json_agg(json_build_object('dia', d, 'qtd', q)), '[]'::json) FROM (SELECT extract(isodow FROM data)::int AS d, count(*) AS q FROM (SELECT cliente_id, min(data) AS data FROM entrada_cronograma WHERE tipo = 'longo' GROUP BY cliente_id) z GROUP BY 1) u) AS ocupacao
FROM cli
WHERE (cli.entrada >= '2026-12-01' OR (cli.sem_estreia AND NOT EXISTS (SELECT 1 FROM notion_cache e WHERE e.db = 'entregas' AND e.arquivado IS NOT TRUE AND replace(e.props->'Cliente'->'relation'->0->>'id', '-', '') = cli.cliente_id AND e.props->'Tipo'->'select'->>'name' = 'Vídeo longo' AND e.props->'Status'->'select'->>'name' <> 'Cancelado' AND e.props->'Postar em'->'date'->>'start' >= to_char(current_date, 'YYYY-MM-DD'))))
  AND NOT EXISTS (SELECT 1 FROM entrada_cronograma k WHERE k.cliente_id = cli.cliente_id AND k.status <> 'provisorio')
  AND NOT EXISTS (SELECT 1 FROM notion_cache e WHERE e.db = 'entregas' AND e.arquivado IS NOT TRUE AND replace(e.props->'Cliente'->'relation'->0->>'id', '-', '') = cli.cliente_id AND e.props->'Tipo'->'select'->>'name' = 'Vídeo longo' AND e.props->'Status'->'select'->>'name' IN ('Postado', 'Agendado'))
ORDER BY cli.entrada LIMIT 40`, options: {} } } });

const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar cronograma', parameters: { jsCode:
`/*LOGICA-INICIO*/
function calcularCronograma(clientes, hojeISO) {
  const PLANOS = [ // Catálogo de Planos, lido em 15/12/2026
    [/implementa/i, { longos: 2, shorts: 4, carrosseis: 2, ate: 24 }], // 45 dias no total
    [/trimestral/i, { longos: 8, shorts: 24, carrosseis: 8 }],
    [/semestral/i, { longos: 20, shorts: 60, carrosseis: 20 }],
    [/anual/i, { longos: 44, shorts: 132, carrosseis: 44 }],
    [/mensal/i, { longos: 4, shorts: 12, carrosseis: 4 }],
    [/clone/i, { longos: 4, shorts: 12, carrosseis: 0 }],
  ];
  const DIAS_ATE_ESTREIA = 30, FOLGA_APOS_FORM = 21, MINIMO_DE_HOJE = 21, BRUTO_ANTES = 7, PACOTE_ANTES = 2;
  const RECESSO = [['2026-12-23', '2026-12-27'], ['2026-12-31', '2027-01-03']]; // decidido em 18/12/2026; incluir os próximos
  const ORDEM = [2, 4, 1, 3, 5]; // desempate do dia da semana: terça, quinta, segunda, quarta, sexta
  const dia = s => new Date(String(s).slice(0, 10) + 'T12:00:00Z');
  const iso = d => d.toISOString().slice(0, 10);
  const mais = (d, n) => new Date(d.getTime() + n * 86400000);
  const dow = d => d.getUTCDay() || 7;
  const recesso = d => RECESSO.find(([a, b]) => iso(d) >= a && iso(d) <= b);
  const livre = d => { while (dow(d) === 7 || recesso(d)) d = mais(d, 1); return d; };
  const antes = d => { while (dow(d) === 7 || recesso(d)) d = mais(d, -1); return d; };
  const dataOk = s => /^\\d{4}-\\d{2}-\\d{2}/.test(String(s || ''));
  const linhas = [], resumo = [], uso = {};
  for (const c of clientes) for (const o of (typeof c.ocupacao === 'string' ? JSON.parse(c.ocupacao) : c.ocupacao || [])) uso[o.dia] = Math.max(uso[o.dia] || 0, Number(o.qtd) || 0);
  for (const c of clientes) {
    if (!c.cliente_id) continue;
    const p = (PLANOS.find(([re]) => re.test(c.plano || '')) || [])[1];
    if (!p || !dataOk(c.entrada)) { resumo.push({ cliente: c.cliente, motivo: p ? 'ficha sem data de entrada' : 'ficha sem plano com produção' }); continue; }
    const firme = dataOk(c.form_em);
    const alvo = Number(c.dia_atual) || ORDEM.slice().sort((a, b) => (uso[a] || 0) - (uso[b] || 0) || ORDEM.indexOf(a) - ORDEM.indexOf(b))[0];
    if (!c.dia_atual) uso[alvo] = (uso[alvo] || 0) + 1;
    const pelaEntrada = mais(dia(c.entrada), p.ate || DIAS_ATE_ESTREIA);
    const peloForm = mais(dia(firme ? c.form_em : hojeISO), FOLGA_APOS_FORM);
    const piso = mais(dia(hojeISO), MINIMO_DE_HOJE);
    let d = [pelaEntrada, peloForm, piso].reduce((a, b) => a > b ? a : b);
    while (dow(d) !== alvo) d = mais(d, 1);
    const porLongo = Math.round(p.shorts / p.longos), carPorLongo = p.carrosseis / p.longos;
    const status = firme ? 'proposta' : 'provisorio', meus = [];
    let nS = 0, nC = 0;
    for (let k = 1; k <= p.longos; k++) {
      while (recesso(d)) d = mais(d, 7);
      const nn = String(k).padStart(2, '0');
      const base = { cliente_id: c.cliente_id, horario: '19:00', status, prazo_bruto: null, abre_pacote: null };
      meus.push({ ...base, tipo: 'longo', n: k, data: iso(d), titulo: 'Vídeo ' + nn, prazo_bruto: iso(antes(mais(d, -BRUTO_ANTES))), abre_pacote: iso(antes(mais(d, -PACOTE_ANTES))) });
      const usados = new Set([iso(d)]);
      for (const o of [1, 3, 5].slice(0, porLongo)) {
        let s = livre(mais(d, o)); while (usados.has(iso(s))) s = livre(mais(s, 1));
        usados.add(iso(s)); nS++;
        if (nS <= p.shorts) meus.push({ ...base, tipo: 'short', n: nS, data: iso(s), titulo: 'Short ' + nS + ' (do Vídeo ' + nn + ')' });
      }
      if (nC < Math.round(k * carPorLongo)) { nC++; meus.push({ ...base, tipo: 'carrossel', n: nC, data: iso(livre(mais(d, 2))), titulo: 'Carrossel ' + nC }); }
      d = mais(d, 7);
    }
    linhas.push(...meus);
    const l = meus.filter(x => x.tipo === 'longo');
    resumo.push({ cliente: c.cliente, plano: c.plano, status, estreia: l[0].data, primeiro_bruto_ate: l[0].prazo_bruto, ultimo_video: l[l.length - 1].data, pecas: meus.length });
  }
  return { linhas, resumo };
}
/*LOGICA-FIM*/
const clientes = $input.all().map(i => i.json).filter(c => c.cliente_id);
const r = calcularCronograma(clientes, $now.setZone('America/Recife').toISODate());
return [{ json: { tem: r.linhas.length > 0, b64: Buffer.from(JSON.stringify(r.linhas), 'utf8').toString('base64'), resumo: r.resumo } }];` } } });

const tem = node({ type: 'n8n-nodes-base.if', version: 2.2, config: { name: 'Tem cronograma novo?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr('{{ $json.tem }}'), rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' } } } });

const gravar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Gravar cronograma', credentials: PG, parameters: { operation: 'executeQuery',
  query: `WITH x AS (
  SELECT * FROM jsonb_to_recordset(convert_from(decode($1, 'base64'), 'UTF8')::jsonb) AS x(cliente_id text, tipo text, n int, data date, horario text, titulo text, prazo_bruto date, abre_pacote date, status text)),
sobra AS (
  DELETE FROM entrada_cronograma k WHERE k.status = 'provisorio' AND k.cliente_id IN (SELECT cliente_id FROM x)
    AND NOT EXISTS (SELECT 1 FROM x WHERE x.cliente_id = k.cliente_id AND x.tipo = k.tipo AND x.n = k.n) RETURNING 1)
INSERT INTO entrada_cronograma AS k (cliente_id, tipo, n, data, horario, titulo, prazo_bruto, abre_pacote, status)
SELECT cliente_id, tipo, n, data, horario, titulo, prazo_bruto, abre_pacote, status FROM x
ON CONFLICT (cliente_id, tipo, n) DO UPDATE SET data = EXCLUDED.data, horario = EXCLUDED.horario, titulo = EXCLUDED.titulo, prazo_bruto = EXCLUDED.prazo_bruto, abre_pacote = EXCLUDED.abre_pacote, status = EXCLUDED.status
  WHERE k.status = 'provisorio'`, options: { queryReplacement: expr('{{ $json.b64 }}') } } } });

export default workflow('entrada-cronograma', 'Entrada | Cronograma automático (V1)')
  .add(hora).to(tabela)
  .add(manual).to(tabela)
  .add(tabela).to(ler).to(montar).to(tem.onTrue(gravar));
