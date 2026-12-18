// Relação | Isa lê o valor da renovação (V1)
// Lê o que o Henrique escreveu (ou falou, já transcrito) no WhatsApp da Isa depois da pergunta do valor da renovação
// e grava em renovacao_valor: valor + condição, ou "não renova". Não manda mensagem: quem responde a ele é a própria Isa,
// que vê a pergunta no histórico da conversa. Cada mensagem dele é lida uma vez só (renovacao_lida).
import { workflow, node, trigger } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const ANT = { anthropicApi: { id: 'NSAFLaAWGkUDHJLn', name: 'Anthropic account' } };

const relogio = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'A cada 2 minutos', parameters: { rule: { interval: [{ field: 'minutes', minutesInterval: 2 }] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Rodar agora' } });

// Só roda se houver pergunta em aberto. Pega as mensagens dele depois da pergunta mais antiga em aberto (até 7 dias),
// ainda não lidas. Áudio só entra depois de transcrito (ou após 10 min, para não travar a fila).
const ler = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Perguntas e mensagens novas', credentials: PG, executeOnce: true, alwaysOutputData: true, parameters: { operation: 'executeQuery',
  query: `WITH p AS (
  SELECT cliente_id, cliente, plano, to_char(contrato_fim, 'DD/MM/YYYY') AS fim, perguntado_em
  FROM renovacao_valor WHERE status = 'perguntado' AND perguntado_em > now() - interval '7 days'
), m AS (
  SELECT DISTINCT ON (x.msg_id) x.msg_id, x.tipo, coalesce(x.texto, '') AS texto, x.enviado_em
  FROM mensagens x
  WHERE EXISTS (SELECT 1 FROM p)
    AND x.chat_id = '558183246872@s.whatsapp.net' AND x.origem = 'isabela' AND x.from_me = false
    AND x.enviado_em > (SELECT min(perguntado_em) FROM p)
    AND NOT EXISTS (SELECT 1 FROM renovacao_lida l WHERE l.msg_id = x.msg_id)
    AND (coalesce(x.texto, '') <> '' OR x.enviado_em < now() - interval '10 minutes')
  ORDER BY x.msg_id
)
SELECT (SELECT json_agg(p ORDER BY p.perguntado_em) FROM p) AS pendentes,
       (SELECT json_agg(m ORDER BY m.enviado_em) FROM m) AS mensagens
WHERE EXISTS (SELECT 1 FROM m)`, options: {} } } });

const prompt = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar leitura', parameters: { jsCode: `const j = $input.first() ? $input.first().json : {};
const pend = j.pendentes || [], msgs = j.mensagens || [];
if (!pend.length || !msgs.length) return [];
const lista = pend.map((p, i) => (i + 1) + ') cliente_id=' + p.cliente_id + ' | ' + p.cliente + (p.plano ? ' (' + p.plano + ')' : '') + ' | contrato vence ' + p.fim).join('\\n');
const falas = msgs.map(m => '- ' + (m.texto || '(áudio sem transcrição)')).join('\\n');
const pedido = 'A Isa (assistente) perguntou ao Henrique, dono da empresa, o valor da renovação destes clientes (na ordem numerada):\\n' + lista +
  '\\n\\nDepois disso ele escreveu estas mensagens (podem falar de outros assuntos):\\n' + falas +
  '\\n\\nPara cada cliente que ele respondeu de forma clara, devolva uma decisão. Só valores ditos por ele; nunca invente nem deduza. ' +
  'Se ele citou o número da lista ("1) 4500"), use a ordem acima. Se não ficou claro para qual cliente, não devolva nada para ele. ' +
  'decisao: "valor" (diga o valor total ou mensal em reais como número em valor, e a condição em texto curto, ex.: "3x no cartão", "mensal", "anual à vista"), "nao_renovar" (ele disse que não renova, deixa encerrar) ou "outro" (respondeu algo que não é valor, ex.: "a data está errada", "vou pensar"; explique em condicao). ' +
  'trecho: a frase dele que justifica. Responda APENAS com JSON: {"respostas":[{"cliente_id":"...","decisao":"valor","valor":4500,"condicao":"...","trecho":"..."}]}. Sem nada claro: {"respostas":[]}.';
return [{ json: { pedido, ids: msgs.map(m => m.msg_id), validos: pend.map(p => p.cliente_id) } }];` } } });

const claude = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Claude lê a resposta', credentials: ANT, parameters: { method: 'POST', url: 'https://api.anthropic.com/v1/messages',
  authentication: 'predefinedCredentialType', nodeCredentialType: 'anthropicApi',
  sendHeaders: true, headerParameters: { parameters: [{ name: 'anthropic-version', value: '2023-06-01' }] },
  sendBody: true, specifyBody: 'json',
  jsonBody: "={{ JSON.stringify({ model: 'claude-sonnet-5-5', max_tokens: 1500, messages: [{ role: 'user', content: $json.pedido }] }) }}",
  options: { timeout: 90000 } } } });

const parse = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Separar decisões', parameters: { jsCode: `const base = $('Montar leitura').first().json;
const r = $input.first().json || {};
const txt = ((r.content || []).find(c => c.type === 'text') || {}).text || '';
let respostas = [];
try { const m = txt.match(/\\{[\\s\\S]*\\}/); respostas = (JSON.parse(m ? m[0] : '{}').respostas) || []; } catch (e) { respostas = []; }
respostas = respostas.filter(x => x && base.validos.includes(x.cliente_id) && ['valor', 'nao_renovar', 'outro'].includes(x.decisao))
  .map(x => ({ cliente_id: x.cliente_id, status: x.decisao === 'valor' ? 'respondido' : x.decisao, valor: x.decisao === 'valor' && Number(x.valor) > 0 ? Number(x.valor) : null, condicao: String(x.condicao || '').slice(0, 300), trecho: String(x.trecho || '').slice(0, 500) }))
  .filter(x => x.status !== 'respondido' || x.valor !== null);
return [{ json: { respostas, ids: base.ids } }];` } } });

const gravar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Gravar valores', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery',
  query: `WITH r AS (SELECT * FROM json_to_recordset($1::json) AS x(cliente_id text, status text, valor numeric, condicao text, trecho text)),
up AS (
  UPDATE renovacao_valor v SET status = r.status, valor = r.valor, condicao = nullif(r.condicao, ''), resposta_texto = r.trecho, respondido_em = now(),
    resposta_msg_id = ($2::json->>-1)
  FROM r WHERE v.cliente_id = r.cliente_id AND v.status = 'perguntado'
  RETURNING v.cliente, v.status, v.valor
), li AS (
  INSERT INTO renovacao_lida (msg_id, resultado) SELECT x, (SELECT count(*) FROM r)::text FROM json_array_elements_text($2::json) x
  ON CONFLICT (msg_id) DO NOTHING RETURNING 1
)
SELECT (SELECT json_agg(up) FROM up) AS gravados, (SELECT count(*) FROM li) AS lidas`,
  options: { queryReplacement: "={{ [ JSON.stringify($json.respostas), JSON.stringify($json.ids) ] }}" } } } });

export default workflow('renovacao-resposta', 'Relação | Isa lê o valor da renovação (V1)')
  .add(relogio).to(ler)
  .add(manual).to(ler)
  .add(ler).to(prompt)
  .add(prompt).to(claude)
  .add(claude).to(parse)
  .add(parse).to(gravar);
