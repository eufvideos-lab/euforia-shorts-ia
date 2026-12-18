import { workflow, node, trigger, ifElse, sticky } from '@n8n/workflow-sdk';

// 18/12/2026 (regra do Henrique, caso Eleva Mulher: só o longo estava na Grade, o maestro anotou "falta dia dos reels na grade"
// duas semanas seguidas e os shorts prontos nunca foram ao ar): TODO cliente tem dia de shorts claro na Grade, como o longo.
// De hora em hora: cliente Ativo com longo "✅ Publicar" no YouTube e nenhum Shorts "✅ Publicar" no YouTube ganha 3 dias de
// Shorts no YouTube às 19:00, nunca domingo e nunca no dia do longo. Quem quiser outro dia ajusta no painel (aba Grade).
// "Rodar agora (só lista)" não cria nada: só mostra o que criaria.
const NOTION = { httpHeaderAuth: { id: 'VYOze6gUMvjy3QXF', name: 'Notion Euforia' } };
const HDR = { parameters: [{ name: 'Notion-Version', value: '2022-06-28' }] };
const PAG = { pagination: { pagination: { paginationMode: 'updateAParameterInEachRequest', parameters: { parameters: [{ type: 'body', name: 'start_cursor', value: '={{ $response.body.next_cursor }}' }] }, paginationCompleteWhen: 'other', completeExpression: '={{ !$response.body.has_more }}', limitPagesFetched: true, maxRequests: 20 } } };

const hora = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'De hora em hora', parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 40 * * * *' }] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Rodar agora (só lista)' } });

const grade = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Buscar slots da grade', credentials: NOTION, executeOnce: true, parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/databases/2d21b7a7166240f5afaa4d697c3d1ae8/query', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: HDR, sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify({ page_size: 100, filter: { property: "Status do slot", select: { equals: "✅ Publicar" } } }) }}', options: PAG } } });
const clientes = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Buscar clientes ativos', credentials: NOTION, executeOnce: true, parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/databases/3ddc91b406be49e98e630c298d9162d8/query', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: HDR, sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify({ page_size: 100, filter: { property: "Situação", select: { equals: "Ativo" } } }) }}', options: PAG } } });

const decidir = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Decidir', parameters: { jsCode: `
const SECO = $execution.mode !== 'production';
const GRADE_DB = '2d21b7a7166240f5afaa4d697c3d1ae8';
// Fora do automático: clientes saindo/encerrados (mesma lista do pacote semanal) e caso em aberto com a diretoria (18/12).
const FORA = ['VALICIR', 'IGN', 'SANDRA', 'ANA MANGIA', 'JEAN', 'MAÍRA', 'MAIRA', 'LUBRA', 'ELEVA', 'SILVANA', 'TESTE'];
const DIAS = ['1 Seg','2 Ter','3 Qua','4 Qui','5 Sex','6 Sáb']; // nunca domingo
const LONGO = ['Vídeo padrão', 'Corte horizontal', 'Podcast'];
const PADRAO = { '1 Seg': ['2 Ter','4 Qui','6 Sáb'], '2 Ter': ['3 Qua','5 Sex','6 Sáb'], '3 Qua': ['2 Ter','4 Qui','6 Sáb'], '4 Qui': ['2 Ter','5 Sex','6 Sáb'],
  '5 Sex': ['1 Seg','3 Qua','6 Sáb'], '6 Sáb': ['1 Seg','3 Qua','5 Sex'], '7 Dom': ['2 Ter','4 Qui','6 Sáb'] };
const txt = p => p ? ((p.title || p.rich_text || []).map(t => t.plain_text).join('')) : '';
const sel = p => (p && (p.select || p.status)) ? (p.select || p.status).name : '';
const rel = p => (p && p.relation) ? p.relation.map(r => r.id) : [];
const todas = n => $(n).all().flatMap(i => i.json.results || []);
const rec = new Date(Date.now() - 3 * 3600e3);
const carimbo = String(rec.getUTCDate()).padStart(2, '0') + '/' + String(rec.getUTCMonth() + 1).padStart(2, '0') + ' ' + String(rec.getUTCHours()).padStart(2, '0') + ':' + String(rec.getUTCMinutes()).padStart(2, '0');
const ativos = new Set(todas('Buscar clientes ativos').map(c => c.id));
const slots = todas('Buscar slots da grade').filter(s => sel(s.properties['Plataforma']) === 'YouTube');
const comShorts = new Set(slots.filter(s => sel(s.properties['Formato']) === 'Shorts').flatMap(s => rel(s.properties['Cliente'])));
const longoDe = {};
for (const s of slots) {
  const P = s.properties; if (!LONGO.includes(sel(P['Formato']))) continue;
  const id = rel(P['Cliente'])[0]; if (!id || comShorts.has(id) || !ativos.has(id)) continue;
  const nome = txt(P['Slot']).split('|')[0].trim().toUpperCase();
  if (!nome || FORA.some(t => nome.includes(t))) continue;
  (longoDe[id] = longoDe[id] || { nome, dias: [] }).dias.push(sel(P['Dia']));
}
const out = [], resumo = { seco: SECO, criar: [] };
for (const [id, c] of Object.entries(longoDe)) {
  const livres = DIAS.filter(d => !c.dias.includes(d));
  const dias = (PADRAO[c.dias.slice().sort()[0]] || []).filter(d => livres.includes(d));
  for (const d of livres) if (dias.length < 3 && !dias.includes(d)) dias.push(d);
  dias.sort();
  resumo.criar.push(c.nome + ': ' + dias.map(d => d.slice(2)).join('/') + ' 19:00 (longo ' + c.dias.map(d => d.slice(2)).join('/') + ')');
  if (SECO) continue;
  for (const d of dias) out.push({ json: { body: JSON.stringify({ parent: { database_id: GRADE_DB }, properties: {
    'Slot': { title: [{ text: { content: c.nome + ' | SHORTS | ' + d.slice(2).toUpperCase() } }] }, 'Cliente': { relation: [{ id }] },
    'Status do slot': { select: { name: '✅ Publicar' } }, 'Plataforma': { select: { name: 'YouTube' } }, 'Formato': { select: { name: 'Shorts' } },
    'Dia': { select: { name: d } }, 'Horário': { rich_text: [{ text: { content: '19:00' } }] }, 'Quantidade': { number: 1 },
    'Obs': { rich_text: [{ text: { content: '[Grade auto ' + carimbo + '] criado pelo guardião de shorts: o cliente tinha longo e nenhum dia de shorts (regra da diretoria 18/12). Prefere outro dia? Ajuste no painel (nunca domingo).' } }] } } }) } });
}
if (SECO || !out.length) return [{ json: Object.assign({ tipo: 'resumo' }, resumo) }];
return out;
` } } });

const temBody = ifElse({ version: 2.2, config: { name: 'Tem dia para criar?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $json.body }}', rightValue: '', operator: { type: 'string', operation: 'exists', singleValue: true } }], combinator: 'and' } } } });
const criar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Criar dia de shorts na grade', credentials: NOTION, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/pages', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: HDR, sendBody: true, specifyBody: 'json', jsonBody: '={{ $json.body }}', options: { batching: { batch: { batchSize: 1, batchInterval: 400 } } } } } });

const nota = sticky('## Grade · Guardião de dia de shorts (V1)\nRegra do Henrique 18/12/2026 (caso Eleva Mulher): todo cliente tem shorts com dia claro na Grade, como o longo.\nDe hora em hora (:40): cliente Ativo com longo "✅ Publicar" no YouTube e nenhum Shorts "✅ Publicar" no YouTube ganha 3 dias de Shorts às 19:00 (nunca domingo, nunca no dia do longo).\nFora: clientes saindo (lista do pacote semanal) e Eleva Mulher (caso em aberto).\nAjuste de dia: painel › Grade de postagem. "Rodar agora" só lista.', [], { color: 4 });

export default workflow('guardiao-shorts', 'Grade | Guardião de dia de shorts (V1)')
  .add(hora).to(grade).to(clientes).to(decidir).to(temBody.onTrue(criar))
  .add(manual).to(grade)
  .add(nota);
