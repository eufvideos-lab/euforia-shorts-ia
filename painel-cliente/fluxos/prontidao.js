// Painel do cliente | Prontidão (V1) · 24/12/2026
// De hora em hora confere, ficha por ficha, se o cliente receberia tudo ao abrir o painel (acesso, grupo, pasta, plano,
// datas, aprovações vencidas) e grava em painel_prontidao. Ninguém recebe o link do painel fora da faixa "pronto".
// Só leitura das fontes; não avisa cliente nem equipe. Regras em painel-cliente/prontidao-logica.js.
import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };

const relogio = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'De hora em hora', parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 50 * * * *' }] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Rodar agora' } });

const tabela = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Garantir tabela', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery',
  query: `CREATE TABLE IF NOT EXISTS painel_prontidao (cliente_id text PRIMARY KEY, cliente text, faixa text NOT NULL, motivo jsonb, falta jsonb, com_data int, vencidas int, no_ar boolean, atualizado timestamptz NOT NULL DEFAULT now());
ALTER TABLE painel_prontidao ADD COLUMN IF NOT EXISTS aviso jsonb`, options: {} } } });

const fichas = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Ler fichas', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery',
  query: `SELECT replace(c.id, '-', '') AS cliente_id, c.props->'Cliente'->'title'->0->>'plain_text' AS cliente,
  c.props->'Fase'->'select'->>'name' AS fase, c.props->'📄 Plano'->'select'->>'name' AS plano,
  c.props->'📄 Contrato início'->'date'->>'start' AS contrato_ini, c.props->'📄 Contrato fim'->'date'->>'start' AS contrato_fim,
  c.props->'Entrada (onboarding)'->'date'->>'start' AS entrada, c.props->'Clima'->'select'->>'name' AS clima,
  jsonb_array_length(coalesce(c.props->'✋ Aprova antes de postar'->'multi_select', '[]'::jsonb)) > 0 AS aprova,
  c.props->'YouTube'->>'url' AS youtube, (c.props->'Drive'->>'url') IS NOT NULL AS tem_drive,
  c.props->'Grupo WhatsApp (ID)'->'rich_text'->0->>'plain_text' AS grupo_id,
  jsonb_array_length(coalesce(c.props->'Acessos do portal'->'relation', '[]'::jsonb)) AS acessos,
  EXISTS (SELECT 1 FROM entrada_link l WHERE l.cliente_id = replace(c.id, '-', '') AND l.ativo) AS tem_link,
  EXISTS (SELECT 1 FROM entrada_cronograma k WHERE k.cliente_id = replace(c.id, '-', '') AND k.data >= current_date) AS tem_cronograma,
  coalesce(c.props->'📄 Contrato início'->'date'->>'start', c.props->'Entrada (onboarding)'->'date'->>'start', '') >= '2026-12-01' AS novo,
  (SELECT to_char(max(s.formulario_em), 'YYYY-MM-DD') FROM setup_clientes s WHERE replace(s.notion_id, '-', '') = replace(c.id, '-', '')) AS setup_form_em,
  (SELECT to_char(r.enviado_em, 'YYYY-MM-DD') FROM entrada_resposta r WHERE r.cliente_id = replace(c.id, '-', '')) AS form_em,
  (SELECT cs.longos_no_ar_canal FROM contrato_saldo cs WHERE replace(cs.cliente_id, '-', '') = replace(c.id, '-', '') LIMIT 1) AS longos_no_ar_canal
FROM notion_cache c WHERE c.db = 'clientes' AND c.arquivado IS NOT TRUE AND c.props->'Situação'->'select'->>'name' = 'Ativo'`, options: {} } } });

const cards = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Ler entregas', credentials: PG, executeOnce: true, alwaysOutputData: true, parameters: { operation: 'executeQuery',
  query: `SELECT replace(props->'Cliente'->'relation'->0->>'id', '-', '') AS cid, props->'Status'->'select'->>'name' AS st, props->'Tipo'->'select'->>'name' AS tipo,
  props->'Postar em'->'date'->>'start' AS postar, coalesce(props->'Link do arquivo'->>'url', '') ~ '^https' AS lk
FROM notion_cache WHERE db = 'entregas' AND arquivado IS NOT TRUE
  AND (props->'Status'->'select'->>'name' IN ('A fazer', 'Fazendo', 'Em revisão', 'Aguardando cliente', 'Ajustes', 'Aprovado', 'Agendado')
    OR (props->'Status'->'select'->>'name' = 'Postado' AND props->'Tipo'->'select'->>'name' = 'Vídeo longo'))`, options: {} } } });

const conferir = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Conferir prontidão', parameters: { jsCode:
`/*LOGICA-INICIO*/
function calcularProntidao(clientes, cards, hojeISO) {
  const dataOk = s => /^\\d{4}-\\d{2}-\\d{2}/.test(String(s || ''));
  const dias = s => Math.round((new Date(String(s).slice(0, 10) + 'T12:00:00Z') - new Date(hojeISO + 'T12:00:00Z')) / 86400000);
  const PECA = ['Vídeo longo', 'Shorts', 'Carrossel', 'Podcast'];
  const porCli = {};
  for (const k of cards) (porCli[k.cid] = porCli[k.cid] || []).push(k);
  return clientes.map(c => {
    const ks = porCli[c.cliente_id] || [], falta = [], motivo = [], aviso = [];
    const comData = ks.filter(k => PECA.includes(k.tipo) && dataOk(k.postar) && dias(k.postar) >= 0 && k.st !== 'Postado');
    const velhas = ks.filter(k => PECA.includes(k.tipo) && k.st === 'Aguardando cliente' && k.lk && dataOk(k.postar) && dias(k.postar) < 0);
    const noAr = Number(c.longos_no_ar_canal || 0) > 0 || ks.some(k => k.st === 'Postado' && k.tipo === 'Vídeo longo');
    const fase = parseInt(String(c.fase || '0'), 10) || 0;
    if (fase === 4 || fase === 5) motivo.push(fase === 5 ? 'está em saída' : 'está em renovação');
    if (/rescis/i.test(c.clima || '')) motivo.push('está em rescisão');
    // Implementação dura 45 dias no total: a que acabou de entrar só cai na regra do fim nos últimos 10.
    const perto = c.novo && /implementa/i.test(c.plano || '') ? 10 : 45;
    if (dataOk(c.contrato_fim) && dias(c.contrato_fim) < 0) motivo.push('contrato venceu');
    else if (dataOk(c.contrato_fim) && dias(c.contrato_fim) <= perto) motivo.push('contrato termina em até ' + perto + ' dias');
    if (!dataOk(c.contrato_ini) && !dataOk(c.contrato_fim) && !dataOk(c.entrada)) motivo.push('sem contrato na ficha');
    if (!c.acessos) falta.push('criar o acesso ao painel');
    if (!c.grupo_id) falta.push('ligar o grupo do WhatsApp');
    if (!c.tem_drive) falta.push('ligar a pasta do Drive');
    if (noAr && !c.youtube) falta.push('pôr o link do canal na ficha');
    if (!c.plano) falta.push('preencher o plano');
    if (dataOk(c.entrada) && (!dataOk(c.contrato_ini) || !dataOk(c.contrato_fim))) aviso.push('preencher as datas do contrato');
    if (!comData.length && !c.tem_cronograma) falta.push('pôr datas nas próximas peças');
    if (c.novo && !c.form_em && !c.setup_form_em && !c.tem_link) falta.push('gerar o formulário de entrada');
    if (velhas.length) (c.aprova ? falta : aviso).push('resolver ' + velhas.length + (velhas.length === 1 ? ' aprovação com data vencida' : ' aprovações com data vencida'));
    return { cliente_id: c.cliente_id, cliente: c.cliente, faixa: motivo.length ? 'diretoria' : falta.length ? 'arrumar' : 'pronto', motivo, falta, aviso, com_data: comData.length, vencidas: velhas.length, no_ar: noAr };
  });
}
/*LOGICA-FIM*/
const r = calcularProntidao($('Ler fichas').all().map(i => i.json), $input.all().map(i => i.json).filter(k => k.cid), $now.setZone('America/Recife').toISODate());
const conta = r.reduce((a, x) => { a[x.faixa] = (a[x.faixa] || 0) + 1; return a; }, {});
return [{ json: { conta, b64: Buffer.from(JSON.stringify(r), 'utf8').toString('base64') } }];` } } });

const gravar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Gravar prontidão', credentials: PG, parameters: { operation: 'executeQuery',
  query: `WITH x AS (SELECT * FROM jsonb_to_recordset(convert_from(decode($1, 'base64'), 'UTF8')::jsonb) AS x(cliente_id text, cliente text, faixa text, motivo jsonb, falta jsonb, aviso jsonb, com_data int, vencidas int, no_ar boolean)),
fora AS (DELETE FROM painel_prontidao WHERE cliente_id NOT IN (SELECT cliente_id FROM x) RETURNING 1)
INSERT INTO painel_prontidao (cliente_id, cliente, faixa, motivo, falta, aviso, com_data, vencidas, no_ar, atualizado)
SELECT cliente_id, cliente, faixa, motivo, falta, aviso, com_data, vencidas, no_ar, now() FROM x
ON CONFLICT (cliente_id) DO UPDATE SET cliente = EXCLUDED.cliente, faixa = EXCLUDED.faixa, motivo = EXCLUDED.motivo, falta = EXCLUDED.falta, aviso = EXCLUDED.aviso, com_data = EXCLUDED.com_data, vencidas = EXCLUDED.vencidas, no_ar = EXCLUDED.no_ar, atualizado = now()`,
  options: { queryReplacement: expr('{{ $json.b64 }}') } } } });

export default workflow('painel-cliente-prontidao', 'Painel do cliente | Prontidão (V1)')
  .add(relogio).to(tabela).to(fichas).to(cards).to(conferir).to(gravar)
  .add(manual).to(tabela);
