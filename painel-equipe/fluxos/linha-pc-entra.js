// Linha da diretoria | Receber do PC (V1)
// O agente "Linha do PC" (robo/linha-pc/linha_pc.py) manda, a cada ~10 s, um retrato do que o PC está fazendo.
// Este fluxo confere o token e guarda o último retrato numa linha só da tabela "Linha da diretoria · estado do PC".
// O token fica no nó "Conferir token" (no n8n) e no config.json do PC; nunca no repositório.
import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

const entrada = trigger({
  type: 'n8n-nodes-base.webhook', version: 2.1,
  config: { name: 'Retrato do PC', parameters: { httpMethod: 'POST', path: 'linha-pc-entra', responseMode: 'onReceived',
    options: { responseCode: { values: { responseCode: 204 } }, noResponseBody: true } } }
});

const conferir = node({
  type: 'n8n-nodes-base.code', version: 2,
  config: { name: 'Conferir token', parameters: { mode: 'runOnceForAllItems', jsCode: `
const TOKEN = '__TOKEN__';
const it = $input.first().json || {};
const h = it.headers || {};
if (String(h['x-linha-token'] || '') !== TOKEN) return [];
const b = it.body || {};
const s = JSON.stringify(b);
if (s.length > 250000) return [];
return [{ json: { chave: 'pc', dados: s, recebido: new Date().toISOString() } }];
` } }
});

const guardar = node({
  type: 'n8n-nodes-base.dataTable', version: 1.1,
  config: { name: 'Guardar retrato', parameters: {
    resource: 'row', operation: 'upsert',
    dataTableId: { __rl: true, mode: 'id', value: 'VcDOmhagv8sUfnDI' },
    matchType: 'allConditions',
    filters: { conditions: [{ keyName: 'chave', condition: 'eq', keyValue: 'pc' }] },
    columns: { mappingMode: 'defineBelow', matchingColumns: ['chave'], value: {
      chave: expr('{{ $json.chave }}'), dados: expr('{{ $json.dados }}'), recebido: expr('{{ $json.recebido }}') },
      schema: [
        { id: 'chave', displayName: 'chave', type: 'string', display: true, required: false, defaultMatch: false, canBeUsedToMatch: true },
        { id: 'dados', displayName: 'dados', type: 'string', display: true, required: false, defaultMatch: false, canBeUsedToMatch: true },
        { id: 'recebido', displayName: 'recebido', type: 'string', display: true, required: false, defaultMatch: false, canBeUsedToMatch: true }
      ] }
  } }
});

export default workflow('linha-pc-entra', 'Linha da diretoria | Receber do PC (V1)')
  .add(entrada).to(conferir).to(guardar);
