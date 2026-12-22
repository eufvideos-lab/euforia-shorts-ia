// Gera o código do fluxo "Diretoria | Sala ao vivo (V1)" a partir de sala.sql e sala-montar.js.
// Uso: node sala-ao-vivo.build.js > /tmp/sala.workflow.js
const fs = require('fs'), path = require('path');
const ler = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const J = JSON.stringify;
const sql = ler('sala.sql').replace(/^--.*\n/gm, '').trim();
const montar = ler('sala-montar.js');
const marca = `INSERT INTO sala_marcas (chave, acao, texto, cliente_id, ate, em)
SELECT x->>'chave', x->>'acao', x->>'texto', x->>'cid',
  CASE x->>'acao' WHEN 'amanha' THEN (date_trunc('day', now() AT TIME ZONE 'America/Recife') + interval '1 day 6 hours') AT TIME ZONE 'America/Recife' WHEN 'resolvi' THEN now() + interval '45 days' ELSE now() END, now()
FROM (SELECT $1::jsonb AS x) y WHERE x->>'acao' IN ('resolvi','amanha','desfeito') AND coalesce(x->>'chave','') <> ''
ON CONFLICT (chave) DO UPDATE SET acao = EXCLUDED.acao, texto = coalesce(nullif(EXCLUDED.texto,''), sala_marcas.texto), cliente_id = EXCLUDED.cliente_id, ate = EXCLUDED.ate, em = EXCLUDED.em`;
const pedido = `const b = ($input.first().json.body) || {};
const u = String(b.u || '').toLowerCase();
const m = b.marca || {};
return [{ json: { u: /^[0-9a-f]{24}$/.test(u) ? u : 'x', pin: String(b.pin || '').replace(/[^0-9]/g, '').slice(0, 6),
  marca: { chave: String(m.chave || '').slice(0, 120), acao: String(m.acao || ''), texto: String(m.texto || '').slice(0, 300), cid: String(m.cid || '').slice(0, 40) } } }];`;
const validar = `const p = $('Ler pedido').first().json;
const r = $input.first().json || {};
// A sala é só da diretoria (22/12/2026).
const ok = !!r.token && r.token === p.u && r.ativo === true && String(r.pin) === p.pin && ['diretor', 'teste'].includes(r.papel);
return [{ json: { ok, resposta: { ok: false, motivo: 'acesso' } } }];`;
process.stdout.write(`import { workflow, node, trigger, ifElse, expr } from '@n8n/workflow-sdk';
const pg = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const entrada = trigger({ type: 'n8n-nodes-base.webhook', version: 2.1, config: { name: 'Pedir a sala', parameters: { httpMethod: 'POST', path: 'euforia-sala-diretoria', responseMode: 'responseNode', options: { allowedOrigins: 'https://lp.grupoeuforia.tech,https://grupoeuforia.com.br,https://www.grupoeuforia.com.br' } } } });
const pedido = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler pedido', parameters: { jsCode: ${J(pedido)} } } });
const pessoa = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Achar pessoa', alwaysOutputData: true, parameters: { resource: 'row', operation: 'get', dataTableId: { __rl: true, mode: 'id', value: 'ilXDZWGAcOjoajx7' }, matchType: 'allConditions', filters: { conditions: [{ keyName: 'token', condition: 'eq', keyValue: expr('{{ $json.u }}') }] }, limit: 1 } } });
const validar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Validar acesso', parameters: { jsCode: ${J(validar)} } } });
const ok = ifElse({ version: 2.2, config: { name: 'Acesso válido?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr('{{ $json.ok }}'), operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' } } } });
const tabela = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Garantir a tabela de marcas', executeOnce: true, alwaysOutputData: true, credentials: pg, parameters: { operation: 'executeQuery', query: 'CREATE TABLE IF NOT EXISTS sala_marcas (chave text PRIMARY KEY, acao text NOT NULL, texto text, cliente_id text, ate timestamptz NOT NULL, em timestamptz NOT NULL DEFAULT now())', options: {} } } });
const marca = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Gravar a marca, se houver', executeOnce: true, alwaysOutputData: true, credentials: pg, parameters: { operation: 'executeQuery', query: ${J(marca)}, options: { queryReplacement: expr("{{ [ JSON.stringify($('Ler pedido').first().json.marca) ] }}") } } } });
const tudo = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Ler tudo', executeOnce: true, credentials: pg, parameters: { operation: 'executeQuery', query: ${J(sql)}, options: {} } } });
const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar a sala', parameters: { jsCode: ${J(montar)} } } });
const devolver = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Devolver a sala', parameters: { respondWith: 'json', responseBody: expr('{{ JSON.stringify($json.resposta) }}'), options: { responseHeaders: { entries: [{ name: 'Cache-Control', value: 'no-store' }] } } } } });
const recusar = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Recusar acesso', parameters: { respondWith: 'json', responseBody: expr('{{ JSON.stringify($json.resposta) }}'), options: {} } } });
export default workflow('diretoria-sala', 'Diretoria | Sala ao vivo (V1)')
  .add(entrada).to(pedido).to(pessoa).to(validar).to(ok.onTrue(tabela.to(marca.to(tudo.to(montar.to(devolver))))).onFalse(recusar));
`);
