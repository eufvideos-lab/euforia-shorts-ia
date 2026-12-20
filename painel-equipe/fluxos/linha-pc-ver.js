import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

const pedido = trigger({
  type: 'n8n-nodes-base.webhook', version: 2.1,
  config: { name: 'Pedido da página', parameters: { httpMethod: 'GET', path: 'linha-pc', responseMode: 'responseNode',
    options: { allowedOrigins: 'https://lp.grupoeuforia.tech,https://grupoeuforia.com.br,https://www.grupoeuforia.com.br' } } }
});

const lerEstado = node({
  type: 'n8n-nodes-base.dataTable', version: 1.1,
  config: { name: 'Ler retrato do PC', alwaysOutputData: true, executeOnce: true, parameters: {
    resource: 'row', operation: 'get',
    dataTableId: { __rl: true, mode: 'id', value: 'VcDOmhagv8sUfnDI' },
    matchType: 'allConditions',
    filters: { conditions: [{ keyName: 'chave', condition: 'eq', keyValue: 'pc' }] },
    returnAll: false, limit: 1
  } }
});

const lerRobo = node({
  type: 'n8n-nodes-base.dataTable', version: 1.1,
  config: { name: 'Ler pedidos do robô', alwaysOutputData: true, executeOnce: true, parameters: {
    resource: 'row', operation: 'get',
    dataTableId: { __rl: true, mode: 'id', value: 'FaGQ7cZ15lqewgft' },
    returnAll: false, limit: 120, orderBy: true, orderByColumn: 'updatedAt', orderByDirection: 'DESC'
  } }
});

const montar = node({
  type: 'n8n-nodes-base.code', version: 2,
  config: { name: 'Montar tela', parameters: { mode: 'runOnceForAllItems', jsCode: `
// Linha da diretoria | Tela (V1): junta o último retrato do PC com os pedidos do robô do YouTube. Só leitura.
const PROIBIDO = /parcel|contrat|pagament|r\\$|valor|jur[ií]dic|advogad|rescis|financ|boleto|\\bpix\\b|d[ií]vida|procon|processo judicial|reclame aqui|fatura|senha|token|webhook/i;
const limpo = s => !PROIBIDO.test(String(s || ''));
const agora = new Date();
const row = ($('Ler retrato do PC').all()[0] || {}).json || {};
let pc = null;
try { pc = row.dados ? JSON.parse(row.dados) : null; } catch (e) { pc = null; }
const idade = row.recebido ? Math.round((agora - new Date(row.recebido)) / 1000) : null;
if (pc && Array.isArray(pc.eventos)) pc.eventos = pc.eventos.filter(e => limpo(e.texto) && limpo(e.cliente));
if (pc && pc.agora && !limpo(pc.agora.texto)) pc.agora.texto = 'Trabalhando';
const corte = agora.getTime() - 36 * 3600 * 1000;
const robo = $('Ler pedidos do robô').all().map(i => i.json).filter(r => r && r.pedido_id)
  .filter(r => new Date(r.updatedAt || r.atualizado || 0).getTime() > corte)
  .map(r => ({ id: r.pedido_id, cliente: r.cliente || '', tipo: r.tipo || '', titulo: String(r.titulo || '').slice(0, 110),
    quando: r.quando || r.dia || '', status: r.status || '', link: /^https:\\/\\/(youtu\\.be|www\\.youtube\\.com|studio\\.youtube\\.com)\\//.test(r.link || '') ? r.link : '',
    erro: limpo(r.erro) ? String(r.erro || '').slice(0, 140) : (r.erro ? 'erro' : ''), por: r.por || '', em: r.updatedAt || r.atualizado || '' }))
  .filter(r => limpo(r.titulo));
return [{ json: { agora: agora.toISOString(), recebido: row.recebido || null, idade_s: idade, pc, robo } }];
` } }
});

const responder = node({
  type: 'n8n-nodes-base.respondToWebhook', version: 1.5,
  config: { name: 'Responder', parameters: { respondWith: 'json', responseBody: expr('{{ JSON.stringify($json) }}'),
    options: { responseHeaders: { entries: [{ name: 'Cache-Control', value: 'no-store' }] } } } }
});

export default workflow('linha-pc-ver', 'Linha da diretoria | Tela (V1)')
  .add(pedido).to(lerEstado).to(lerRobo).to(montar).to(responder);
