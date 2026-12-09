import { workflow, node, trigger, ifElse } from '@n8n/workflow-sdk';

// Robô | Pedir publicação (V1) · 08/12/2026
// Pedido do Henrique: na Grade, o Ismael cola o link do Drive do vídeo aprovado (ou da pasta dos shorts) e o robô do
// YouTube Studio (robo/ no repositório, roda no PC) publica agendado no horário da grade, com o SEO da máquina e a thumb.
// Painel → POST euforia-painel-robo {u, pin, acao: 'listar' | 'previa' | 'enviar', slot:{id}, data, link}
//   previa: mostra o que vai subir (ou o que falta). enviar: grava um .json por vídeo em ROBO/fila no Drive.
// O resultado volta pelo fluxo "Robô | Ler resultados (V1)", que marca Programado na grade com o link.
const NOTION = { httpHeaderAuth: { id: 'VYOze6gUMvjy3QXF', name: 'Notion Euforia' } };
const DRIVE = { googleDriveOAuth2Api: { id: 'rtZfUhZ3pDHQMYO1', name: 'Google Drive Euforia' } };
const NOTION_HDR = { parameters: [{ name: 'Notion-Version', value: '2022-06-28' }] };
const ORIGENS = 'https://lp.grupoeuforia.tech,https://grupoeuforia.com.br,https://www.grupoeuforia.com.br';
const ACESSO = { __rl: true, mode: 'id', value: 'ilXDZWGAcOjoajx7', cachedResultName: 'Painel equipe · acesso' };
const PACOTES = { __rl: true, mode: 'id', value: 'OR12YYdijdU644yQ', cachedResultName: 'Publicação · títulos e descrições' };
const LIBERADOS = { __rl: true, mode: 'id', value: '5tA5FNpVqd4kF7o7', cachedResultName: 'Robô · canais liberados' };
const PEDIDOS = { __rl: true, mode: 'id', value: 'FaGQ7cZ15lqewgft', cachedResultName: 'Robô · pedidos de publicação' };
const FILA = '1Cbwv8OcIxunqsF6lJfAFLyyTks9e_QRt'; // EUFORIA MEDIA/00 - SHORTS IA (MÁQUINA)/ROBO/fila
const THUMBS = '1AYok6q6UF-A2_mhTWtTMIU_OJGd8Q7au'; // .../ROBO/thumbs (cópia da thumb escolhida pelo link)
const SHARED = '0AGhEQwuC5NyjUk9PVA';             // drive compartilhado EUFORIA MEDIA
const NADA = '0000000000000000000000000000000';

const pedir = trigger({ type: 'n8n-nodes-base.webhook', version: 2.1, config: { name: 'Painel pede', parameters: {
  httpMethod: 'POST', path: 'euforia-painel-robo', responseMode: 'responseNode', options: { allowedOrigins: ORIGENS } } } });

const ler = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler pedido', parameters: { jsCode: `const b = ($input.first().json.body) || {};
const u = String(b.u || '').toLowerCase();
const id = v => { const s = String(v || '').replace(/-/g, '').toLowerCase(); return /^[0-9a-f]{32}$/.test(s) ? s : ''; };
const link = String(b.link || '').trim();
const drive = (link.match(/(?:\\/d\\/|\\/folders\\/|[?&]id=)([\\w-]{20,})/) || [])[1] || '';
const thumbDrive = (String(b.thumb || '').match(/(?:\\/d\\/|[?&]id=)([\\w-]{20,})/) || [])[1] || '';
return [{ json: { u: /^[0-9a-f]{24}$/.test(u) ? u : 'x', pin: String(b.pin || '').replace(/[^0-9]/g, '').slice(0, 6),
  acao: ['previa', 'enviar'].includes(b.acao) ? b.acao : 'listar',
  slot: id((b.slot || {}).id), data: /^\\d{4}-\\d{2}-\\d{2}$/.test(String(b.data || '')) ? String(b.data) : '', link: link.slice(0, 400), drive, thumbDrive, thumbLink: !!String(b.thumb || '').trim() } }];
` } } });

const acesso = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Achar pessoa', alwaysOutputData: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: ACESSO, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'token', condition: 'eq', keyValue: '={{ $("Ler pedido").first().json.u }}' }] }, limit: 1 } } });

const ehListar = ifElse({ version: 2.2, config: { name: 'Só listar?', parameters: { conditions: {
  options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $("Ler pedido").first().json.acao }}', rightValue: 'listar', operator: { type: 'string', operation: 'equals' } }],
  combinator: 'and' } } } });

/* ------------------------------------------------ listar: situação dos pedidos das últimas 3 semanas */
const pedidosRecentes = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Pedidos recentes', alwaysOutputData: true, executeOnce: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: PEDIDOS, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'dia', condition: 'gte', keyValue: '={{ DateTime.now().setZone("America/Recife").minus({ days: 21 }).toISODate() }}' }] }, returnAll: true } } });
const liberadosLista = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Canais liberados (lista)', alwaysOutputData: true, executeOnce: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: LIBERADOS, returnAll: true } } });
const resumir = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Resumir pedidos', executeOnce: true, parameters: { jsCode: `const p = $('Ler pedido').first().json;
const r = $('Achar pessoa').first().json || {};
if (!(r.token && r.token === p.u && r.ativo === true && String(r.pin) === p.pin)) return [{ json: { ok: false, motivo: 'acesso' } }];
const robo = {};
for (const it of $('Pedidos recentes').all()) { const x = it.json || {}; if (!x.chave) continue;
  const antes = robo[x.chave];
  if (!antes || String(x.atualizado || x.criado) > String(antes._t)) robo[x.chave] = { _t: x.atualizado || x.criado, status: x.status, titulo: x.titulo, quando: x.quando, link: x.link || '', erro: x.erro || '', arquivo: x.arquivo, por: x.por }; }
for (const k in robo) delete robo[k]._t;
const ult = {}; for (const i of $('Canais liberados (lista)').all().sort((x, y) => (x.json.id || 0) - (y.json.id || 0))) if (i.json.cliente_id) ult[i.json.cliente_id] = i.json.liberado === true;
const liberados = Object.keys(ult).filter(k => ult[k]);
return [{ json: { ok: true, robo, liberados } }];
` } } });
const responderLista = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Responder lista', parameters: { respondWith: 'json', responseBody: '={{ JSON.stringify($json) }}', options: {} } } });

/* ------------------------------------------------ prévia / enviar */
const slotAtual = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Horário', credentials: NOTION, onError: 'continueRegularOutput', alwaysOutputData: true, parameters: {
  method: 'GET', url: '=https://api.notion.com/v1/pages/{{ $("Ler pedido").first().json.slot || "' + NADA + '0" }}', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: NOTION_HDR, options: {} } } });
const clienteNode = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Ficha do cliente', credentials: NOTION, onError: 'continueRegularOutput', alwaysOutputData: true, parameters: {
  method: 'GET', url: '=https://api.notion.com/v1/pages/{{ ((($("Horário").first().json.properties || {})["Cliente"] || {}).relation || [])[0]?.id || "' + NADA + '0" }}', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: NOTION_HDR, options: {} } } });
const gradeCli = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Horários do cliente', credentials: NOTION, onError: 'continueRegularOutput', alwaysOutputData: true, parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/databases/2d21b7a7166240f5afaa4d697c3d1ae8/query', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: NOTION_HDR, sendBody: true, specifyBody: 'json',
  jsonBody: '={{ JSON.stringify({ filter: { and: [ { property: "Cliente", relation: { contains: ((($("Horário").first().json.properties || {})["Cliente"] || {}).relation || [])[0]?.id || "' + NADA + '0" } }, { property: "Status do slot", select: { equals: "✅ Publicar" } } ] }, page_size: 50 }) }}',
  options: {} } } });

const driveGet = (name, idExpr, fields) => node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name, credentials: DRIVE, onError: 'continueRegularOutput', alwaysOutputData: true, parameters: {
  method: 'GET', url: '=https://www.googleapis.com/drive/v3/files/{{ ' + idExpr + ' }}', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleDriveOAuth2Api',
  sendQuery: true, queryParameters: { parameters: [{ name: 'fields', value: fields }, { name: 'supportsAllDrives', value: 'true' }] }, options: {} } } });
const F = 'id,name,mimeType,size,parents,driveId,trashed';
const arquivo = driveGet('Arquivo do link', '$("Ler pedido").first().json.drive || "x"', F);
// Pasta base: a própria pasta (link de pasta) ou a pasta onde o vídeo está.
const BASE = '(($("Arquivo do link").first().json.mimeType === "application/vnd.google-apps.folder") ? $("Arquivo do link").first().json.id : (($("Arquivo do link").first().json.parents || [])[0] || "x"))';
const filhos = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Arquivos da pasta', credentials: DRIVE, onError: 'continueRegularOutput', alwaysOutputData: true, parameters: {
  method: 'GET', url: 'https://www.googleapis.com/drive/v3/files', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleDriveOAuth2Api',
  sendQuery: true, queryParameters: { parameters: [
    { name: 'q', value: '={{ "\'" + ' + BASE + ' + "\' in parents and trashed = false" }}' },
    { name: 'fields', value: 'files(id,name,mimeType,size)' }, { name: 'pageSize', value: '200' },
    { name: 'supportsAllDrives', value: 'true' }, { name: 'includeItemsFromAllDrives', value: 'true' }, { name: 'corpora', value: 'allDrives' }] }, options: {} } } });
// Caminho até a raiz do drive compartilhado: o robô acha o arquivo no PC por "@drive:EUFORIA MEDIA/.../arquivo".
const pai = (n, idExpr) => driveGet('Pasta ' + n, idExpr, 'id,name,parents');
const p1 = pai(1, BASE);
const p2 = pai(2, '($("Pasta 1").first().json.parents || ["x"])[0]');
const p3 = pai(3, '($("Pasta 2").first().json.parents || ["x"])[0]');
const p4 = pai(4, '($("Pasta 3").first().json.parents || ["x"])[0]');
const p5 = pai(5, '($("Pasta 4").first().json.parents || ["x"])[0]');
const p6 = pai(6, '($("Pasta 5").first().json.parents || ["x"])[0]');
const p7 = pai(7, '($("Pasta 6").first().json.parents || ["x"])[0]');
// Henrique 09/12: o Ismael pode colar o link exato da thumb (vale ela, em qualquer pasta do Drive).
const thumbEsc = driveGet('Thumb escolhida', '$("Ler pedido").first().json.thumbDrive || "x"', F);
const nomeDrive = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Nome do drive', credentials: DRIVE, onError: 'continueRegularOutput', alwaysOutputData: true, parameters: {
  method: 'GET', url: '=https://www.googleapis.com/drive/v3/drives/{{ $("Arquivo do link").first().json.driveId || "x" }}', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleDriveOAuth2Api',
  sendQuery: true, queryParameters: { parameters: [{ name: 'fields', value: 'id,name' }] }, options: {} } } });
const pacotes = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'SEO do cliente', alwaysOutputData: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: PACOTES, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'cliente_id', condition: 'eq', keyValue: '={{ String((($("Horário").first().json.properties || {})["Cliente"] || {}).relation?.[0]?.id || "x").replace(/-/g, "") }}' }] },
  limit: 60, orderBy: true, orderByColumn: 'createdAt', orderByDirection: 'DESC' } } });
const pedidosCli = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Pedidos do cliente', alwaysOutputData: true, executeOnce: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: PEDIDOS, matchType: 'allConditions',
  filters: { conditions: [{ keyName: 'cliente_id', condition: 'eq', keyValue: '={{ String((($("Horário").first().json.properties || {})["Cliente"] || {}).relation?.[0]?.id || "x").replace(/-/g, "") }}' }] }, returnAll: true } } });

// Henrique 08/12: canal que a conta do robô ainda não abre fica travado no painel (tabela "Robô · canais liberados").
const liberadosCli = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Canais liberados', alwaysOutputData: true, executeOnce: true, parameters: {
  resource: 'row', operation: 'get', dataTableId: LIBERADOS, returnAll: true } } });
const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar plano', executeOnce: true, parameters: { jsCode: `const Z = 'America/Recife';
const p = $('Ler pedido').first().json;
const r = $('Achar pessoa').first().json || {};
const h = $('Horário').first().json || {};
const ficha = $('Ficha do cliente').first().json || {};
const arq = $('Arquivo do link').first().json || {};
const sem = v => String(v || '').replace(/-/g, '');
const txt = v => { if (!v) return ''; const a = v.title || v.rich_text; if (a) return a.map(t => t.plain_text).join('').trim(); if (v.select) return v.select.name; if (v.url) return v.url; return ''; };
const agora = DateTime.now().setZone(Z);
const falta = [];
const fim = (motivo, extra) => [{ json: Object.assign({ ok: false, motivo, falta }, extra || {}) }];

// 1) Quem pede: quem posta (Ismael e Daniel), Rômulo e a diretoria. Teste só no cliente TESTE.
const acessoOk = !!r.token && r.token === p.u && r.ativo === true && String(r.pin) === p.pin;
if (!acessoOk) return fim('acesso');
if (!['revisor', 'conferente', 'calls', 'diretor', 'teste'].includes(r.papel)) return fim('permissao');

// 2) O horário da grade: YouTube, publicando, com hora, e a data bate com o dia.
const hp = h.properties || {};
if (sem((h.parent || {}).database_id) !== '2d21b7a7166240f5afaa4d697c3d1ae8') return fim('horario');
const plataforma = txt(hp['Plataforma']), formato = txt(hp['Formato']), diaSlot = txt(hp['Dia']), hora = txt(hp['Horário']);
const clienteId = sem((((hp['Cliente'] || {}).relation || [])[0] || {}).id);
const cliente = txt((ficha.properties || {})['Cliente']);
const lib = $('Canais liberados').all().map(i => i.json).filter(x => x.cliente_id === clienteId).sort((x, y) => (x.id || 0) - (y.id || 0)).pop();
if (!lib || lib.liberado !== true) return fim('sem_acesso');
if (r.papel === 'teste' && clienteId !== '40598c0cdde081c78b98f3984e7009e8') return fim('permissao');
if (plataforma !== 'YouTube') return fim('so_youtube');
if (!/^\\d{2}:\\d{2}$/.test(hora)) return fim('sem_hora');
const d0 = DateTime.fromISO(p.data, { zone: Z });
if (!d0.isValid || String(d0.weekday) !== diaSlot.slice(0, 1)) return fim('data');
const ehShort = formato === 'Shorts';

// 3) Canal do cliente (ID UC...) pela ficha.
let canal = '', linkCanal = '';
for (const [k, v] of Object.entries(ficha.properties || {})) { const s = txt(v); if (/youtube\\.com|youtu\\.be/i.test(s) && !/watch|shorts\\//.test(s)) { linkCanal = s; break; } }
canal = (linkCanal.match(/channel\\/(UC[\\w-]{22})/) || [])[1] || '';
if (!canal && linkCanal) {
  try { const html = await this.helpers.httpRequest({ url: linkCanal.split('?')[0], headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'pt-BR' }, timeout: 15000 });
    canal = (String(html).match(/"externalId":"(UC[\\w-]{22})"/) || String(html).match(/channel\\/(UC[\\w-]{22})/) || [])[1] || ''; } catch (e) {}
}
if (!canal) return fim('sem_canal');

// 4) Arquivos do link.
if (!arq.id || arq.trashed) return fim('link');
if (arq.driveId !== '${SHARED}') return fim('fora_do_drive');
const ehPasta = arq.mimeType === 'application/vnd.google-apps.folder';
const filhos = (($('Arquivos da pasta').first().json || {}).files || []);
const videos = (ehPasta ? filhos.filter(f => /^video\\//.test(f.mimeType)) : (/^video\\//.test(arq.mimeType) ? [arq] : []))
  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
if (!videos.length) return fim('sem_video');
if (!ehShort && videos.length > 1) return fim('varios_videos', { arquivos: videos.map(v => v.name) });
if (videos.length > 6) return fim('muitos_videos');

// 5) Caminho no PC: @drive:<drive>/<pastas>/<arquivo>.
const pastas = [];
for (let i = 1; i <= 7; i++) { const x = $('Pasta ' + i).first().json || {}; if (!x.id) break; if (x.id === '${SHARED}') break; pastas.unshift(x.name); if (!(x.parents || []).length || x.parents[0] === '${SHARED}') break; }
const driveNome = ($('Nome do drive').first().json || {}).name || 'EUFORIA MEDIA';
const ult = $('Pasta 7').first().json || {};
if (ult.id && (ult.parents || [])[0] && ult.parents[0] !== '${SHARED}') return fim('pasta_funda');
const caminho = nome => '@drive:' + [driveNome, ...pastas, nome].join('/');

// 6) Thumb (só no longo): imagem com "thumb" ou "capa" no nome, ou a única imagem da pasta.
let thumb = null, thumbCopiar = '';
const te = $('Thumb escolhida').first().json || {};
if (!ehShort && p.thumbLink) {
  if (!p.thumbDrive || !te.id || te.trashed || !/^image\\/(png|jpe?g)$/.test(te.mimeType || '')) falta.push('o link da thumb não abre uma imagem PNG ou JPG do Drive');
  else if (Number(te.size || 0) > 2 * 1024 * 1024) falta.push('a thumb passa de 2 MB (limite do YouTube)');
  else { thumb = te; thumbCopiar = te.id; }
} else if (!ehShort) {
  const imgs = filhos.filter(f => /^image\\/(png|jpe?g)$/.test(f.mimeType));
  thumb = imgs.find(f => /thumb/i.test(f.name)) || imgs.find(f => /capa/i.test(f.name)) || (imgs.length === 1 ? imgs[0] : null);
  if (!thumb) falta.push('thumb (PNG ou JPG com "thumb" no nome, na mesma pasta do vídeo)');
}

// 7) SEO da máquina: o .txt de título e descrição fica na mesma pasta do vídeo.
const idsPasta = new Set(filhos.map(f => f.id));
const fid = l => (String(l || '').match(/\\/d\\/([\\w-]{20,})/) || [])[1] || '';
const seo = $('SEO do cliente').all().map(i => i.json).filter(x => x.titulo && idsPasta.has(fid(x.link)) && x.tipo === (ehShort ? 'short' : 'longo'));
const seoDe = i => ehShort ? (seo.find(x => x.nome === 'SHORT ' + (i + 1)) || null) : (seo[0] || null);

// 8) Datas: o longo vai neste horário; os shorts ocupam este e os próximos horários de Shorts do cliente (21 dias).
const ocupados = new Set($('Pedidos do cliente').all().map(i => i.json).filter(x => ['fila', 'fazendo', 'agendado', 'publicado'].includes(x.status)).map(x => x.chave + '#' + (x.tipo || '')));
const slots = [];
if (ehShort) {
  for (const s of (($('Horários do cliente').first().json || {}).results || [])) {
    const sp = s.properties || {};
    if (txt(sp['Plataforma']) !== 'YouTube' || txt(sp['Formato']) !== 'Shorts') continue;
    const dd = Number(txt(sp['Dia']).slice(0, 1)), hh = txt(sp['Horário']), q = (sp['Quantidade'] || {}).number || 1;
    if (!dd || !/^\\d{2}:\\d{2}$/.test(hh)) continue;
    for (let k = 0; k <= 21; k++) { const d = d0.plus({ days: k }); if (d.weekday !== dd) continue;
      for (let n = 0; n < q; n++) slots.push({ id: sem(s.id), data: d.toISODate(), hora: hh, n }); }
  }
  slots.sort((a, b) => (a.data + a.hora + a.n).localeCompare(b.data + b.hora + b.n));
  const ini = slots.findIndex(s => s.id === p.slot && s.data === p.data);
  slots.splice(0, Math.max(0, ini));
} else slots.push({ id: p.slot, data: p.data, hora, n: 0 });

const livres = slots.filter(s => !ocupados.has(s.id + '|' + s.data + '#' + (ehShort ? 'short' + s.n : 'longo')));
if (!livres.length || livres[0].id !== p.slot || livres[0].data !== p.data) return fim('ja_pedido');
if (livres.length < videos.length) falta.push('horários de Shorts na grade para ' + videos.length + ' vídeos (só há ' + livres.length + ' nos próximos 21 dias)');

const itens = videos.slice(0, livres.length).map((v, i) => {
  const s = livres[i], q = DateTime.fromISO(s.data + 'T' + s.hora, { zone: Z }), x = seoDe(i);
  if (!x) falta.push('título e descrição da máquina para ' + v.name + (ehShort ? ' (SHORT ' + (i + 1) + ')' : ''));
  if (q < agora.plus({ minutes: 40 })) falta.push(v.name + ': o horário ' + q.toFormat('dd/MM HH:mm') + ' já passou ou está muito perto (mínimo 40 min)');
  const tipo = ehShort ? 'short' + s.n : 'longo';
  const pid = 'grade-' + s.id.slice(0, 8) + '-' + s.data + '-' + (ehShort ? 's' + s.n : 'l') + '-' + agora.toFormat('HHmmss');
  return { pedido_id: pid,
    chave: s.id + '|' + s.data, slot: s.id, dia: s.data, quando: q.toISO({ suppressMilliseconds: true }), quandoTxt: q.setLocale('pt-BR').toFormat("ccc dd/MM 'às' HH:mm"),
    tipo, arquivo: v.name, tamanho: Number(v.size || 0), video: caminho(v.name), thumb: !thumb ? '' : thumbCopiar ? '@drive:' + driveNome + '/00 - SHORTS IA (MÁQUINA)/ROBO/thumbs/' + pid + (/png$/.test(thumb.mimeType) ? '.png' : '.jpg') : caminho(thumb.name), thumbNome: thumb ? thumb.name : '', thumbCopiar, thumbArq: pid + (thumb && /png$/.test(thumb.mimeType) ? '.png' : '.jpg'),
    titulo: x ? x.titulo : '', descricao: x ? x.descricao : '', tags: x && x.tags ? String(x.tags).split(',').map(t => t.trim()).filter(Boolean).slice(0, 30) : [] };
});
for (const it of itens) if ((it.titulo || '').length > 100) falta.push(it.arquivo + ': título passa de 100 caracteres');
const ok = !falta.length;
return [{ json: { ok, motivo: ok ? '' : 'falta', falta, enviar: ok && p.acao === 'enviar', cliente, clienteId, canal, formato, por: r.nome || '', itens } }];
` } } });

const vaiEnviar = ifElse({ version: 2.2, config: { name: 'Enviar ao robô?', parameters: { conditions: {
  options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $json.enviar }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
  combinator: 'and' } } } });
const responderPrevia = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Responder prévia', parameters: { respondWith: 'json',
  responseBody: '={{ JSON.stringify({ ok: $json.ok, motivo: $json.motivo, falta: $json.falta, arquivos: $json.arquivos, cliente: $json.cliente, formato: $json.formato, itens: ($json.itens || []).map(i => ({ arquivo: i.arquivo, quando: i.quandoTxt, titulo: i.titulo, thumb: i.thumbNome, dia: i.dia, slot: i.slot })) }) }}', options: {} } } });

const separar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Um pedido por vídeo', parameters: { jsCode: `const m = $input.first().json;
const agora = DateTime.now().setZone('America/Recife').toISO();
return m.itens.map(i => ({ json: { ...i, cliente: m.cliente, clienteId: m.clienteId, canal: m.canal, por: m.por, criado: agora,
  conteudo: JSON.stringify({ id: i.pedido_id, tipo: 'publicar', canal: m.canal, cliente: m.cliente, video: i.video, video_tamanho: i.tamanho,
    thumb: i.thumb || undefined, titulo: i.titulo, descricao: i.descricao, tags: i.tags, visibilidade: 'agendar', quando: i.quando,
    origem: { chave: i.chave, slot: i.slot, dia: i.dia, por: m.por } }, null, 2) } }));
` } } });
const gravarFila = node({ type: 'n8n-nodes-base.googleDrive', version: 3, config: { name: 'Gravar na fila do robô', credentials: DRIVE, parameters: {
  resource: 'file', operation: 'createFromText', name: '={{ $json.pedido_id + ".json" }}', content: '={{ $json.conteudo }}',
  driveId: { __rl: true, mode: 'id', value: SHARED }, folderId: { __rl: true, mode: 'id', value: FILA }, options: {} } } });
const registrar = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Registrar pedido', parameters: {
  resource: 'row', operation: 'insert', dataTableId: PEDIDOS, columns: { mappingMode: 'defineBelow', value: {
    pedido_id: '={{ $("Um pedido por vídeo").item.json.pedido_id }}', chave: '={{ $("Um pedido por vídeo").item.json.chave }}', slot: '={{ $("Um pedido por vídeo").item.json.slot }}',
    dia: '={{ $("Um pedido por vídeo").item.json.dia }}', cliente_id: '={{ $("Um pedido por vídeo").item.json.clienteId }}', cliente: '={{ $("Um pedido por vídeo").item.json.cliente }}',
    tipo: '={{ $("Um pedido por vídeo").item.json.tipo }}', arquivo: '={{ $("Um pedido por vídeo").item.json.arquivo }}', titulo: '={{ $("Um pedido por vídeo").item.json.titulo }}',
    quando: '={{ $("Um pedido por vídeo").item.json.quando }}', status: 'fila', link: '', erro: '', por: '={{ $("Um pedido por vídeo").item.json.por }}',
    criado: '={{ $("Um pedido por vídeo").item.json.criado }}', atualizado: '={{ $("Um pedido por vídeo").item.json.criado }}' } }, options: {} } } });
// Thumb escolhida pelo link: copia para ROBO/thumbs/<pedido>.png; o robô espera o arquivo chegar no PC pelo Drive.
const copiarThumb = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Copiar thumb', credentials: DRIVE, onError: 'continueRegularOutput', alwaysOutputData: true, parameters: {
  method: 'POST', url: '=https://www.googleapis.com/drive/v3/files/{{ $("Um pedido por vídeo").item.json.thumbCopiar || "x" }}/copy', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleDriveOAuth2Api',
  sendQuery: true, queryParameters: { parameters: [{ name: 'supportsAllDrives', value: 'true' }, { name: 'fields', value: 'id,name' }] },
  sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify({ name: $("Um pedido por vídeo").item.json.thumbArq, parents: ["' + THUMBS + '"] }) }}', options: {} } } });
const responderEnvio = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Responder envio', parameters: { respondWith: 'json',
  responseBody: '={{ JSON.stringify({ ok: true, enviados: $("Um pedido por vídeo").all().map(i => ({ arquivo: i.json.arquivo, quando: i.json.quandoTxt, chave: i.json.chave })) }) }}', options: {} } } });

export default workflow('robo-pedir-publicacao', 'Robô | Pedir publicação (V1)')
  .add(pedir).to(ler).to(acesso).to(ehListar
    .onTrue(pedidosRecentes.to(liberadosLista).to(resumir).to(responderLista))
    .onFalse(slotAtual.to(clienteNode).to(gradeCli).to(arquivo).to(filhos).to(p1).to(p2).to(p3).to(p4).to(p5).to(p6).to(p7).to(thumbEsc).to(nomeDrive)
      .to(pacotes).to(pedidosCli).to(liberadosCli).to(montar).to(vaiEnviar
        .onTrue(separar.to(gravarFila).to(registrar).to(copiarThumb).to(responderEnvio))
        .onFalse(responderPrevia))));
