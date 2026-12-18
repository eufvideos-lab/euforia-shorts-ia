// Relação | Isa pergunta o valor da renovação (V1)
// Decisão do Henrique (15/12/2026): o valor da renovação não vem de tabela. Quando o cliente entra no radar
// (marcos de 45, 30 ou 15 dias do fim do contrato), a Isa pergunta o valor a ele no WhatsApp pessoal, em texto.
// A resposta é lida pelo fluxo "Relação | Isa lê o valor da renovação (V1)" e gravada em renovacao_valor.
// Nada vai ao cliente: a proposta da Isabela só sai depois do "pode mandar" dele.
// Marco 0 (contrato já vencido) fica de fora até a limpeza da situação real dos clientes.
import { workflow, node, trigger } from '@n8n/workflow-sdk';

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const EVO = { httpHeaderAuth: { id: 'MqNLRX9duuYKJSR2', name: 'Evolution API' } };
const CHAT = '558183246872@s.whatsapp.net';

// Relógio do n8n = Nova York: 7h30 lá = 9h30 no Recife (20 min depois do radar). Segunda a sábado.
const dia = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'Todo dia depois do radar', parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 30 7 * * 1-6' }] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Rodar agora' } });

const tabela = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Garantir tabelas', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery',
  query: `CREATE TABLE IF NOT EXISTS renovacao_valor (cliente_id text NOT NULL, contrato_fim date NOT NULL, cliente text, plano text, marco int, longos_contratados int, longos_no_ar int, status text NOT NULL DEFAULT 'perguntado', perguntas int NOT NULL DEFAULT 0, perguntado_em timestamptz, pergunta_msg_id text, valor numeric, condicao text, resposta_texto text, resposta_msg_id text, respondido_em timestamptz, criado timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (cliente_id, contrato_fim));
CREATE TABLE IF NOT EXISTS renovacao_lida (msg_id text PRIMARY KEY, lida_em timestamptz NOT NULL DEFAULT now(), resultado text);
SELECT 1 AS ok`, options: {} } } });

// Quem perguntar: entrou no radar (45/30/15, contrato ainda não venceu) e nunca foi perguntado,
// ou foi perguntado 1 vez há mais de 3 dias sem resposta (1 lembrete só).
const quem = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Quem perguntar', credentials: PG, executeOnce: true, alwaysOutputData: true, parameters: { operation: 'executeQuery',
  query: `WITH hoje AS (SELECT (now() AT TIME ZONE 'America/Recife')::date AS d),
r AS (
  SELECT DISTINCT ON (r.cliente_id, r.contrato_fim) r.*
  FROM renovacao_radar r, hoje h
  WHERE r.marco IN (45, 30, 15) AND r.contrato_fim >= h.d
  ORDER BY r.cliente_id, r.contrato_fim, r.marco
)
SELECT r.cliente_id, r.contrato_fim, to_char(r.contrato_fim, 'DD/MM') AS fim_txt, r.contrato_fim - h.d AS dias,
  r.cliente, r.plano, r.marco, r.longos_contratados, r.longos_no_ar, coalesce(v.perguntas, 0) AS perguntas
FROM r CROSS JOIN hoje h LEFT JOIN renovacao_valor v USING (cliente_id, contrato_fim)
WHERE v.cliente_id IS NULL OR (v.status = 'perguntado' AND v.perguntas = 1 AND v.perguntado_em < now() - interval '3 days')
ORDER BY r.contrato_fim`, options: {} } } });

const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar pergunta', parameters: { jsCode: `const itens = $input.all().map(i => i.json).filter(j => j.cliente_id);
if (!itens.length) return [];
const linha = (j) => {
  let ent = '';
  const noAr = Number(j.longos_no_ar || 0);
  if (j.longos_contratados) ent = 'entregamos ' + noAr + ' de ' + j.longos_contratados + ' longos';
  else ent = noAr + (noAr === 1 ? ' longo no ar' : ' longos no ar') + ' (sem total contratado na ficha)';
  const plano = j.plano ? ' (' + j.plano + ')' : '';
  const lembrete = Number(j.perguntas) >= 1 ? ' [lembrete]' : '';
  return '*' + j.cliente + '*' + plano + ': vence ' + j.fim_txt + ', daqui a ' + j.dias + ' dias; ' + ent + '.' + lembrete;
};
let texto;
if (itens.length === 1) {
  texto = 'Flau, renovação chegando:\\n\\n' + linha(itens[0]) + '\\n\\nQual o valor da renovação? Me responde aqui com o valor (e a condição, se tiver). Se não for renovar, é só dizer.';
} else {
  texto = 'Flau, renovações chegando:\\n\\n' + itens.map((j, i) => (i + 1) + ') ' + linha(j)).join('\\n') + '\\n\\nQual o valor da renovação de cada um? Pode responder tudo numa mensagem, tipo "1) 4.500 em 3x, 2) não renova". Eu anoto e monto a proposta para você aprovar.';
}
return [{ json: { texto, itens } }];` } } });

const enviar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Enviar ao Henrique (Isabela)', credentials: EVO, parameters: { method: 'POST', url: 'https://api.grupoeuforia.tech/message/sendText/isabela',
  authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendBody: true, specifyBody: 'json',
  jsonBody: "={{ JSON.stringify({ number: '558183246872', text: $json.texto, delay: 0 }) }}", options: { timeout: 60000 } } } });

// Registra a pergunta e põe no histórico da Isa (isa_conversa), para ela entender a resposta dele na conversa.
const registrar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Registrar pergunta', credentials: PG, executeOnce: true, parameters: { operation: 'executeQuery',
  query: `WITH it AS (SELECT * FROM json_to_recordset($1::json) AS x(cliente_id text, contrato_fim date, cliente text, plano text, marco int, longos_contratados int, longos_no_ar int)),
up AS (
  INSERT INTO renovacao_valor (cliente_id, contrato_fim, cliente, plano, marco, longos_contratados, longos_no_ar, status, perguntas, perguntado_em, pergunta_msg_id)
  SELECT cliente_id, contrato_fim, cliente, plano, marco, longos_contratados, longos_no_ar, 'perguntado', 1, now(), $2 FROM it
  ON CONFLICT (cliente_id, contrato_fim) DO UPDATE SET perguntas = renovacao_valor.perguntas + 1, perguntado_em = now(), pergunta_msg_id = EXCLUDED.pergunta_msg_id
  RETURNING 1
), conv AS (
  INSERT INTO isa_conversa (msg_id, chat_id, resposta, entrada, recebido_em, respondido_em, modo)
  VALUES ('renov-' || coalesce(nullif($2, ''), md5(now()::text)), '${CHAT}', $3, '(a própria Isa puxou o assunto: pergunta automática do valor da renovação)', now(), now(), 'texto')
  ON CONFLICT (msg_id) DO NOTHING RETURNING 1
)
SELECT (SELECT count(*) FROM up) AS perguntados`,
  options: { queryReplacement: "={{ [ JSON.stringify($('Montar pergunta').first().json.itens), String(($json.key && $json.key.id) || ''), $('Montar pergunta').first().json.texto ] }}" } } } });

export default workflow('renovacao-pergunta', 'Relação | Isa pergunta o valor da renovação (V1)')
  .add(dia).to(tabela)
  .add(manual).to(tabela)
  .add(tabela).to(quem)
  .add(quem).to(montar)
  .add(montar).to(enviar)
  .add(enviar).to(registrar);
