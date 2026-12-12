import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

// Ajuste ao vivo na call (10/12/2026, ideia do Henrique): o cliente pede uma mudança pequena numa peça
// (thumb, banner, carrossel, arte) durante a call; o Rômulo cola a peça no painel, fala ou escreve o pedido,
// a IA ajusta em segundos e ele já mostra na reunião. "Cliente aprovou" guarda no Drive do cliente.
// acao = 'ajustar' (imagem em data URI + pedido) ou 'salvar' (url da versão escolhida).

const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const NOTION = { httpHeaderAuth: { id: 'VYOze6gUMvjy3QXF', name: 'Notion Euforia' } };
const DRIVE = { googleDriveOAuth2Api: { id: 'rtZfUhZ3pDHQMYO1', name: 'Google Drive Euforia' } };
const FAL = { httpHeaderAuth: { id: '7YPMGktvqbmrNvgM', name: 'fal.ai' } };
const CLAUDE = { anthropicApi: { id: 'NSAFLaAWGkUDHJLn', name: 'Anthropic account' } };
const NH = { parameters: [{ name: 'Notion-Version', value: '2022-06-28' }] };
const ACESSO = { __rl: true, mode: 'id', value: 'ilXDZWGAcOjoajx7', cachedResultName: 'Painel equipe · acesso' };
const ORIG = 'https://grupoeuforia.com.br,https://www.grupoeuforia.com.br,https://lp.grupoeuforia.tech';
const D = { authentication: 'predefinedCredentialType', nodeCredentialType: 'googleDriveOAuth2Api' };
const SIM = (nome, cond) => node({ type: 'n8n-nodes-base.if', version: 2.2, config: { name: nome, parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr(cond), rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' } } } });
const RESP = (nome, corpo) => node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: nome, parameters: { respondWith: 'json', responseBody: expr(corpo), options: {} } } });

const gancho = trigger({ type: 'n8n-nodes-base.webhook', version: 2.1, config: { name: 'Painel pede ajuste ao vivo', parameters: { httpMethod: 'POST', path: 'euforia-ajuste-ao-vivo', responseMode: 'responseNode', options: { allowedOrigins: ORIG } } } });

const ler = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler pedido', parameters: { jsCode:
`const b = $input.first().json.body || {};
const img = String(b.imagem || '');
const imagem = /^data:image\\/(png|jpeg|webp);base64,[A-Za-z0-9+\\/=]+$/.test(img) && img.length < 9e6 ? img : '';
const pv = String(b.previa || '');
const previa = /^data:image\\/jpeg;base64,[A-Za-z0-9+\\/=]+$/.test(pv) && pv.length < 4e6 ? pv : '';
const url = /^https:\\/\\/[a-z0-9.-]*fal\\.media\\/[A-Za-z0-9_\\/.-]+$/.test(String(b.url || '')) ? String(b.url) : '';
const limpa = (v, n) => String(v || '').replace(/[\\\\/:*?"<>|\\r\\n]+/g, ' ').trim().slice(0, n);
return [{ json: { acao: b.acao === 'salvar' ? 'salvar' : 'ajustar', u: /^[0-9a-f]{24}$/.test(String(b.u || '').toLowerCase()) ? String(b.u).toLowerCase() : 'x', pin: String(b.pin || '').replace(/[^0-9]/g, '').slice(0, 6),
  cli: /^[0-9a-f]{32}$/.test(String(b.cliente || '').replace(/-/g, '').toLowerCase()) ? String(b.cliente).replace(/-/g, '').toLowerCase() : '',
  imagem, previa, url, pedido: String(b.pedido || '').trim().slice(0, 1500), peca: limpa(b.peca, 80) || 'peca', caprichada: b.modelo === 'caprichada', volta: Math.max(1, Math.min(20, Math.floor(Number(b.volta) || 1))) } }];` } } });

const pessoa = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Achar pessoa do painel', alwaysOutputData: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: ACESSO, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'token', condition: 'eq', keyValue: '={{ $("Ler pedido").first().json.u }}' }] }, limit: 1 } } });

// Só quem faz call: calls (Rômulo), revisor (Ismael), diretor e teste (só cliente TESTE Portal).
const conferir = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Conferir acesso', parameters: { jsCode:
`const p = $('Ler pedido').first().json; const r = $input.first().json || {};
const ok = !!(p.u !== 'x' && r.token && r.token === p.u && r.ativo === true && String(r.pin) === p.pin && ['calls', 'revisor', 'diretor', 'teste'].includes(r.papel) && (r.papel !== 'teste' || p.cli === '40598c0cdde081c78b98f3984e7009e8'));
let erro = '';
if (!ok) erro = 'acesso'; else if (!p.cli) erro = 'cliente'; else if (p.acao === 'ajustar' && !p.imagem) erro = 'imagem'; else if (p.acao === 'ajustar' && p.pedido.length < 3) erro = 'pedido'; else if (p.acao === 'salvar' && !p.url && !p.imagem) erro = 'url';
return [{ json: { ok: !erro, erro, acao: p.acao, por: ok ? String(r.nome || 'Equipe') : '' } }];` } } });

const pode = SIM('Pode?', '{{ $json.ok }}');
const recusar = RESP('Recusar', '{{ JSON.stringify({ ok: false, motivo: $json.erro }) }}');
const ehSalvar = SIM('É salvar?', '{{ $json.acao === "salvar" }}');

// ---------- AJUSTAR ----------
const SISTEMA = `Você recebe uma peça de marketing de um cliente do Grupo Euforia (thumbnail de YouTube, banner de canal, card de carrossel, capa de short, post ou arte) e o pedido de ajuste que o cliente fez AO VIVO numa reunião, anotado pela equipe em português.
Sua tarefa: transformar o pedido numa instrução de edição de imagem, em inglês, para um modelo de edição de imagem (Nano Banana), que vai editar a imagem enviada.
Regras da instrução:
- Mude SOMENTE o que foi pedido. Diga explicitamente para manter todo o resto idêntico: enquadramento, layout, fontes, cores, logotipos, fundo, e principalmente o rosto e a identidade da pessoa (não alterar traços do rosto).
- Descreva a cor atual de cada texto e elemento que fica igual (ex.: título em vinho escuro, etiqueta de cima em vermelho) e diga para mantê-la; não deixe o modelo trocar cores, zoom ou enquadramento.
- Todo texto que deve aparecer na imagem vai entre aspas duplas, em português, exatamente como deve ser escrito, com acentos corretos. Títulos de thumbnail e de vídeo sempre em CAIXA ALTA.
- Nunca invente texto novo que o cliente não pediu, nunca acrescente logotipo, marca d'água, LinkedIn ou palavrão.
- Se o pedido for vago ("deixa mais bonito"), faça a interpretação mais conservadora e profissional.
- Se o pedido não for possível numa edição de imagem (ex.: mudar um vídeo, a voz, o roteiro), marque possivel=false.
Responda SÓ com JSON, sem crase: {"possivel": true|false, "instrucao": "<inglês>", "resumo": "<em português, até 15 palavras, o que vai mudar>", "motivo": "<se impossível, por quê, em português>"}`;

const entender = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Entender o pedido (Claude)', credentials: CLAUDE, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: 'https://api.anthropic.com/v1/messages', authentication: 'predefinedCredentialType', nodeCredentialType: 'anthropicApi',
  sendHeaders: true, headerParameters: { parameters: [{ name: 'anthropic-version', value: '2023-06-01' }] },
  sendBody: true, specifyBody: 'json',
  jsonBody: expr(`{{ (() => { const p = $('Ler pedido').first().json; const m = (p.previa || p.imagem).match(/^data:(image\\/[a-z]+);base64,(.*)$/);
    return JSON.stringify({ model: 'claude-sonnet-5-5', max_tokens: 700, system: ${JSON.stringify(SISTEMA)},
      messages: [{ role: 'user', content: [ { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } }, { type: 'text', text: 'Pedido do cliente na call: ' + p.pedido } ] }] }); })() }}`),
  options: { timeout: 60000 } } } });

const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar edição', parameters: { jsCode:
`const p = $('Ler pedido').first().json; const r = $input.first().json || {};
const t = ((r.content || [])[0] || {}).text || '';
let j = null; try { j = JSON.parse(t.replace(/^[^{]*/, '').replace(/[^}]*$/, '')); } catch (e) {}
// Sem o Claude, manda o pedido direto (o modelo entende português), com a trava de manter o resto.
if (!j) j = { possivel: true, instrucao: 'Edit this marketing image. Change ONLY this, keep everything else (layout, fonts, colors, logos, the person\\'s face and identity) exactly the same. Request in Portuguese: ' + p.pedido, resumo: p.pedido.slice(0, 120) };
// 10/12 (Henrique achou caro): padrão Nano Banana 2, 1 versão em 1K (~US$ 0,08); "versão caprichada" usa o Pro em 2K (US$ 0,15).
const corpo = { prompt: String(j.instrucao || '').slice(0, 4000), image_urls: [p.imagem], num_images: 1, output_format: 'png', aspect_ratio: 'auto', resolution: p.caprichada ? '2K' : '1K' };
const modelo = p.caprichada ? 'fal-ai/nano-banana-pro/edit' : 'fal-ai/nano-banana-2/edit';
return [{ json: { possivel: j.possivel !== false, motivo: String(j.motivo || ''), resumo: String(j.resumo || ''), instrucao: corpo.prompt, modelo, corpo: JSON.stringify(corpo) } }];` } } });

const possivel = SIM('Dá para fazer na hora?', '{{ $json.possivel }}');
const naoDa = RESP('Não dá na hora', '{{ JSON.stringify({ ok: false, motivo: "impossivel", explicacao: $json.motivo || "Esse pedido não é de imagem. Use Levar para correção." }) }}');

const editar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Editar a peça (Nano Banana)', credentials: FAL, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: expr('https://fal.run/{{ $json.modelo }}'), authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendBody: true, specifyBody: 'json', jsonBody: expr('{{ $json.corpo }}'), options: { timeout: 180000 } } } });

const resultado = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Resultado', parameters: { jsCode:
`const m = $('Montar edição').first().json; const r = $input.first().json || {};
const imagens = (r.images || []).map(i => i.url).filter(u => /^https:\\/\\//.test(u || ''));
return [{ json: { resposta: imagens.length ? { ok: true, imagens, resumo: m.resumo, modelo: /pro/.test(m.modelo) ? 'caprichada' : 'barata' } : { ok: false, motivo: 'ia', detalhe: String((r.error && (r.error.message || r.error)) || r.detail || '').slice(0, 300) },
  log: { acao: 'ajustar', imagens: imagens.length, erro: imagens.length ? '' : JSON.stringify(r).slice(0, 500) } } }];` } } });

const registrarAjuste = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Registrar ajuste', credentials: PG, onError: 'continueRegularOutput', parameters: { operation: 'executeQuery',
  query: `=CREATE TABLE IF NOT EXISTS ajuste_ao_vivo (id serial PRIMARY KEY, em timestamptz DEFAULT now(), acao text, por text, cliente_id text, peca text, volta int, pedido text, instrucao text, resumo text, imagens jsonb, drive_id text, erro text);
INSERT INTO ajuste_ao_vivo (acao, por, cliente_id, peca, volta, pedido, instrucao, resumo, imagens, erro)
SELECT 'ajustar', x->>'por', x->>'cli', x->>'peca', (x->>'volta')::int, x->>'pedido', x->>'instrucao', x->>'resumo', x->'imagens', nullif(x->>'erro', '')
FROM (SELECT '{{ JSON.stringify({ por: $('Conferir acesso').first().json.por, cli: $('Ler pedido').first().json.cli, peca: $('Ler pedido').first().json.peca, volta: $('Ler pedido').first().json.volta, pedido: $('Ler pedido').first().json.pedido, instrucao: '[' + $('Montar edição').first().json.modelo + '] ' + $('Montar edição').first().json.instrucao, resumo: $('Montar edição').first().json.resumo, imagens: $json.resposta.imagens || [], erro: $json.log.erro }).replace(/'/g, "''") }}'::jsonb AS x) t;` } } });

const devolverAjuste = RESP('Devolver versões', `{{ JSON.stringify($('Resultado').first().json.resposta) }}`);

// ---------- SALVAR (cliente aprovou) ----------
const ficha = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Ficha do cliente', credentials: NOTION, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  method: 'GET', url: expr('https://api.notion.com/v1/pages/{{ $("Ler pedido").first().json.cli }}'),
  authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendHeaders: true, headerParameters: NH, options: {} } } });

const acharPasta = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Achar pasta do cliente', credentials: DRIVE, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  method: 'GET', url: 'https://www.googleapis.com/drive/v3/files', ...D, sendQuery: true, queryParameters: { parameters: [
    { name: 'q', value: expr(`{{ "'1mKfwiEOXjEj-6HDx9BFpZv9AesJRxGHR' in parents and name contains '" + String(((($json.properties || {})['Cliente'] || {}).title || []).map(t => t.plain_text).join('') || 'nenhum').trim().toUpperCase().replace(/'/g, "\\\\'") + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false" }}`) },
    { name: 'fields', value: 'files(id,name)' }, { name: 'supportsAllDrives', value: 'true' }, { name: 'includeItemsFromAllDrives', value: 'true' } ] }, options: {} } } });

const escolher = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Escolher pasta', parameters: { jsCode:
`const fp = ($('Ficha do cliente').first().json.properties) || {};
const doLink = (String((fp['Drive'] || {}).url || '').match(/folders\\/([A-Za-z0-9_-]{10,})/) || [])[1];
const achada = (($input.first().json.files || [])[0] || {}).id;
return [{ json: { pai: doLink || achada || 'nenhuma' } }];` } } });

const PASTA = 'AJUSTES AO VIVO (CALLS)';
const subpasta = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Pasta AJUSTES AO VIVO', credentials: DRIVE, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  method: 'GET', url: 'https://www.googleapis.com/drive/v3/files', ...D, sendQuery: true, queryParameters: { parameters: [
    { name: 'q', value: expr(`{{ "'" + $json.pai + "' in parents and name = '${PASTA}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false" }}`) },
    { name: 'fields', value: 'files(id,name)' }, { name: 'supportsAllDrives', value: 'true' }, { name: 'includeItemsFromAllDrives', value: 'true' } ] }, options: {} } } });

const criar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Criar pasta se faltar', credentials: DRIVE, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  method: expr(`{{ ((($json.files || [])[0] || {}).id || $('Escolher pasta').first().json.pai === 'nenhuma') ? 'GET' : 'POST' }}`),
  url: expr(`{{ (($json.files || [])[0] || {}).id ? 'https://www.googleapis.com/drive/v3/files/' + $json.files[0].id : ($('Escolher pasta').first().json.pai === 'nenhuma' ? 'https://www.googleapis.com/drive/v3/files/nenhuma' : 'https://www.googleapis.com/drive/v3/files') }}`),
  ...D, sendQuery: true, queryParameters: { parameters: [ { name: 'supportsAllDrives', value: 'true' }, { name: 'fields', value: 'id,name' } ] },
  sendBody: true, specifyBody: 'json',
  jsonBody: expr(`{{ (($json.files || [])[0] || {}).id ? '{}' : JSON.stringify({ name: '${PASTA}', mimeType: 'application/vnd.google-apps.folder', parents: [$('Escolher pasta').first().json.pai] }) }}`),
  options: {} } } });

const baixar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Baixar versão aprovada', onError: 'continueRegularOutput', parameters: {
  method: 'GET', url: expr('{{ $("Ler pedido").first().json.url || "https://v3b.fal.media/nenhum" }}'),
  options: { response: { response: { responseFormat: 'file', outputPropertyName: 'data' } }, timeout: 60000 } } } });

const nomear = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Nomear arquivo', parameters: { jsCode:
`const p = $('Ler pedido').first().json; const pasta = $('Criar pasta se faltar').first().json.id || '';
// O painel manda a versão aprovada já no tamanho da peça original (imagem); sem ela, usa a baixada da IA.
let binary = $input.first().binary;
if (p.imagem) { const m = p.imagem.match(/^data:(image\\/[a-z]+);base64,(.*)$/); binary = { data: await this.helpers.prepareBinaryData(Buffer.from(m[2], 'base64'), 'peca.png', m[1]) }; }
const it = { binary };
const ok = !!(it.binary && it.binary.data) && !!pasta && pasta !== 'nenhuma';
const nome = DateTime.now().setZone('America/Recife').toFormat("dd-MM HH'h'mm") + ' - ' + p.peca + ' (aprovado na call).png';
return [{ json: { ok, pasta, meta: JSON.stringify({ name: nome, parents: [pasta] }), nome }, binary: it.binary }];` } } });

const podeSubir = SIM('Pode subir?', '{{ $json.ok }}');
const semPasta = RESP('Sem pasta', '{{ JSON.stringify({ ok: false, motivo: "drive" }) }}');

const abrir = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Abrir envio no Drive', credentials: DRIVE, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: 'https://www.googleapis.com/upload/drive/v3/files', ...D,
  sendQuery: true, queryParameters: { parameters: [ { name: 'uploadType', value: 'resumable' }, { name: 'supportsAllDrives', value: 'true' }, { name: 'fields', value: 'id,name,webViewLink' } ] },
  sendHeaders: true, headerParameters: { parameters: [ { name: 'X-Upload-Content-Type', value: 'image/png' } ] },
  sendBody: true, specifyBody: 'json', jsonBody: expr('{{ $json.meta }}'),
  options: { response: { response: { fullResponse: true, neverError: true } } } } } });

const juntar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Juntar arquivo', parameters: { jsCode:
`const loc = (($input.first().json.headers) || {}).location || '';
return [{ json: { loc }, binary: $('Nomear arquivo').first().binary }];` } } });

const enviar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Enviar arquivo', credentials: DRIVE, onError: 'continueRegularOutput', parameters: {
  method: 'PUT', url: expr('{{ $json.loc || "https://www.googleapis.com/upload/drive/v3/files/nenhum" }}'), ...D,
  sendBody: true, contentType: 'binaryData', inputDataFieldName: 'data', options: {} } } });

const registrarSalvo = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Registrar aprovado', credentials: PG, onError: 'continueRegularOutput', parameters: { operation: 'executeQuery',
  query: `=CREATE TABLE IF NOT EXISTS ajuste_ao_vivo (id serial PRIMARY KEY, em timestamptz DEFAULT now(), acao text, por text, cliente_id text, peca text, volta int, pedido text, instrucao text, resumo text, imagens jsonb, drive_id text, erro text);
INSERT INTO ajuste_ao_vivo (acao, por, cliente_id, peca, imagens, drive_id) VALUES ('salvar', $1, $2, $3, to_jsonb(ARRAY[$4]), nullif($5, ''));`,
  options: { queryReplacement: expr(`{{ [$('Conferir acesso').first().json.por, $('Ler pedido').first().json.cli, $('Ler pedido').first().json.peca, $('Ler pedido').first().json.url || 'enviada pelo painel', $json.id || ''] }}`) } } } });

const devolverSalvo = RESP('Confirmar salvo', `{{ JSON.stringify($('Enviar arquivo').first().json.id ? { ok: true, id: $('Enviar arquivo').first().json.id, link: 'https://drive.google.com/file/d/' + $('Enviar arquivo').first().json.id + '/view', pasta: 'https://drive.google.com/drive/folders/' + $('Nomear arquivo').first().json.pasta } : { ok: false, motivo: 'drive' }) }}`);

export default workflow('ajuste-ao-vivo', 'Calls | Ajuste ao vivo na call (V1)')
  .add(gancho).to(ler).to(pessoa).to(conferir)
  .to(pode
    .onTrue(ehSalvar
      .onTrue(ficha.to(acharPasta).to(escolher).to(subpasta).to(criar).to(baixar).to(nomear)
        .to(podeSubir.onTrue(abrir.to(juntar).to(enviar).to(registrarSalvo).to(devolverSalvo)).onFalse(semPasta)))
      .onFalse(entender.to(montar).to(possivel.onTrue(editar.to(resultado).to(registrarAjuste).to(devolverAjuste)).onFalse(naoDa))))
    .onFalse(recusar));
