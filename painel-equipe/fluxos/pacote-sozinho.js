import { workflow, node, trigger, ifElse, sticky } from '@n8n/workflow-sdk';

// 09/12/2026 (Henrique escolheu "Pacote semanal sozinho"): o pacote abre, monta e volta sozinho até fechar, sem ninguém clicar.
// Substitui o "Pacote | Abrir pacote semanal (V1)" ni8wz34M2YBxm0GM (despublicado) e usa o mesmo caminho do botão Criar pacote:
// "Isa | Ações do escritório" (claude_completo) segue pacote/TAREFA.md. Nada vai ao cliente: pacote completo vai para Em revisão (Ismael).
// Relógio do n8n é o de Nova York: a hora de Recife é decidida no código.
const NOTION = { httpHeaderAuth: { id: 'VYOze6gUMvjy3QXF', name: 'Notion Euforia' } };
const HDR = { parameters: [{ name: 'Notion-Version', value: '2022-06-28' }] };
const ISA = { __rl: true, mode: 'id', value: 'Sb7JPe6qhDOItUDR', cachedResultName: 'Isa | Ações do escritório (V1)' };
const SCHEMA_ISA = [
  { id: 'acao', displayName: 'acao', required: false, defaultMatch: false, display: true, canBeUsedToMatch: true, type: 'string' },
  { id: 'dados', displayName: 'dados', required: false, defaultMatch: false, display: true, canBeUsedToMatch: true, type: 'string' },
  { id: 'pedido_id', displayName: 'pedido_id', required: false, defaultMatch: false, display: true, canBeUsedToMatch: true, type: 'number' }];
const PAG = { pagination: { pagination: { paginationMode: 'updateAParameterInEachRequest', parameters: { parameters: [{ type: 'body', name: 'start_cursor', value: '={{ $response.body.next_cursor }}' }] }, paginationCompleteWhen: 'other', completeExpression: '={{ !$response.body.has_more }}', limitPagesFetched: true, maxRequests: 20 } } };
const horario = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.3, config: { name: 'De hora em hora', parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 15 * * * *' }] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Rodar agora (só lista)' } });
const grade = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Buscar longos da grade', credentials: NOTION, executeOnce: true, parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/databases/2d21b7a7166240f5afaa4d697c3d1ae8/query', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: HDR, sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify({ page_size: 100, filter: { property: "Status do slot", select: { equals: "✅ Publicar" } } }) }}', options: PAG } } });
const clientes = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Buscar clientes', credentials: NOTION, executeOnce: true, parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/databases/3ddc91b406be49e98e630c298d9162d8/query', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: HDR, sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify({ page_size: 100, filter: { property: "Grade de postagem", relation: { is_not_empty: true } } }) }}', options: PAG } } });
const pacotes = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Buscar pacotes', credentials: NOTION, executeOnce: true, parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/databases/74b3076a325749e3bac4ba6659215e48/query', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: HDR, sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify({ page_size: 100, filter: { and: [ { property: "Entrega", title: { contains: "PACOTE SEMANAL" } }, { property: "Postar em", date: { on_or_after: $now.setZone("America/Recife").toISODate() } } ] } }) }}', options: PAG } } });

// 10/12: cada volta virava um card ISA novo; o Escritório viu 40+ repetidos na fila e parou pedindo OK. Agora: 1 pedido aberto por pacote.
const pedidos = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Buscar pedidos ao maestro', credentials: NOTION, executeOnce: true, parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/databases/74b3076a325749e3bac4ba6659215e48/query', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: HDR, sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify({ page_size: 100, filter: { and: [ { property: "Entrega", title: { contains: "ISA · PEDIDO" } }, { property: "Entrega", title: { contains: "PACOTE SEMANAL" } }, { property: "Status", select: { does_not_equal: "Cancelado" } }, { or: [ { property: "🏢 Escritório IA", select: { equals: "Na fila" } }, { property: "🏢 Escritório IA", select: { equals: "Fazendo (IA)" } } ] } ] } }) }}', options: PAG } } });

// 11/12 Henrique ("só chamar quando algo mudou"): ~2 de cada 3 voltas só escreviam "sem mudança" e cada uma abre uma sessão do Claude.
// Cards do Entregas editados nas últimas 30 h (o que as máquinas e a equipe mexeram); o Decidir compara com a última conferência do maestro.
const andaram = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Buscar cards que andaram', credentials: NOTION, executeOnce: true, parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/databases/74b3076a325749e3bac4ba6659215e48/query', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: HDR, sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify({ page_size: 100, filter: { timestamp: "last_edited_time", last_edited_time: { on_or_after: $now.minus({ hours: 30 }).toISO() } } }) }}', options: PAG } } });

const decidir = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Decidir', parameters: { jsCode: `
// Manual = só lista (nada é criado nem pedido).
const SECO = $execution.mode !== 'production'; // teste no editor ou execução manual = só lista
// Encerrados/parados/tratados à parte: nunca abrir pacote.
const EXCLUIR = ['VALICIR', 'IGN', 'SANDRA', 'ANA MANGIA', 'JEAN', 'MAÍRA', 'MAIRA', 'LUBRA'];
// 09/12 Henrique: roda em todos os horários, com prioridade fora do expediente (para chegarmos e estar pronto).
const VOLTAS_DIA = 4;      // 14/12 (economia do plano): era 8. Depois disso no mesmo dia, para e vira trava para a diretoria
const TETO_DIA = 20;       // 14/12 Henrique (gasto do plano): no máximo 20 chamadas ao maestro por dia, somando todos os pacotes
const ENTREGAS = '74b3076a325749e3bac4ba6659215e48', ESCRITORIO = '3ea98c0c-dde0-812b-ba06-cba7e4261426';
const DIAS = ['7 Dom','1 Seg','2 Ter','3 Qua','4 Qui','5 Sex','6 Sáb'], SIGLA = ['DOM','SEG','TER','QUA','QUI','SEX','SÁB'];
const LONGO = ['Vídeo padrão', 'Corte horizontal', 'Podcast'];
const FECHADO = ['Em revisão', 'Aguardando cliente', 'Aprovado', 'Agendado', 'Feito', 'Postado', 'Cancelado'];
const txt = p => p ? ((p.title || p.rich_text || []).map(t => t.plain_text).join('')) : '';
const sel = p => (p && (p.select || p.status)) ? (p.select || p.status).name : '';
const rel = p => (p && p.relation) ? p.relation.map(r => r.id) : [];
const todas = n => $(n).all().flatMap(i => i.json.results || []);
const rec = new Date(Date.now() - 3 * 3600e3), H = rec.getUTCHours(), WD = rec.getUTCDay();
const hoje = new Date(Date.UTC(rec.getUTCFullYear(), rec.getUTCMonth(), rec.getUTCDate()));
const iso = d => d.toISOString().slice(0, 10), ddmm = d => iso(d).slice(8, 10) + '/' + iso(d).slice(5, 7);
const add = (d, n) => new Date(d.getTime() + n * 86400e3);
const carimbo = String(rec.getUTCDate()).padStart(2, '0') + '/' + String(rec.getUTCMonth() + 1).padStart(2, '0') + ' ' + String(H).padStart(2, '0') + ':' + String(rec.getUTCMinutes()).padStart(2, '0');
const EXPEDIENTE = WD >= 1 && WD <= 5 && H >= 8 && H < 18;
// 12/12 Henrique ("mais poderoso e rápido"): cada pedido abre uma sessão própria do Escritório, então mais pedidos = mais pacotes em paralelo.
const LIMITE_BASE = 3; // 14/12 (economia do plano): era 4 no expediente e 6 fora
const hojeTotal = abertosHoje();
const LIMITE_RODADA = Math.max(0, Math.min(LIMITE_BASE, TETO_DIA - hojeTotal));
function abertosHoje() { const d = carimbo.slice(0, 5); return todas('Buscar pacotes').reduce((n, p) => n + [...txt((p.properties || {})['Obs']).matchAll(/\\[Pacote (?:auto|material) (\\d\\d\\/\\d\\d) /g)].filter(x => x[1] === d).length, 0); }
const MATERIAL_LIMITE = 2;              // conferências de material (D-8 a D-5) por rodada
const MATERIAL_DESDE = '2026-12-21';     // pacotes de 14 a 20/12 estão com outra thread hoje: não mexer neles
const ABRIR = true, PEDIR = true;        // toda hora, todos os dias (abrir não duplica: confere o título)
const cli = {}; for (const c of todas('Buscar clientes')) cli[c.id] = txt(c.properties['Cliente']);
const abertos = todas('Buscar pacotes');
const jaTem = new Set(abertos.map(p => txt(p.properties['Entrega']).trim().toUpperCase()));
const out = [], resumo = { seco: SECO, hora_recife: H, expediente: EXPEDIENTE, limite: LIMITE_RODADA, chamadas_hoje: hojeTotal, teto_dia: TETO_DIA, criar: [], pedir: [], esperando: [], completos: [], travas: [] };
if (ABRIR) for (let n = 1; n <= 8; n++) {
  const dia = add(hoje, n), wd = dia.getUTCDay();
  for (const s of todas('Buscar longos da grade')) {
    const P = s.properties; if (sel(P['Dia']) !== DIAS[wd] || !LONGO.includes(sel(P['Formato']))) continue;
    const clienteId = rel(P['Cliente'])[0];
    const nome = (txt(P['Slot']).split('|')[0].trim() || cli[clienteId] || '').toUpperCase();
    if (!nome || EXCLUIR.some(t => nome.includes(t))) continue;
    const titulo = nome + ' | PACOTE SEMANAL · ' + SIGLA[wd] + ' ' + ddmm(dia);
    if (jaTem.has(titulo)) continue; jaTem.add(titulo);
    let prazo = add(dia, -2); if (prazo.getUTCDay() === 6) prazo = add(prazo, -1); if (prazo.getUTCDay() === 0) prazo = add(prazo, -2); if (prazo < hoje) prazo = hoje;
    const obs = 'Aberto pela máquina de pacote semanal (sozinha). Longo vai ao ar ' + SIGLA[wd] + ' ' + ddmm(dia) + '. Pacote completo na pasta até ' + SIGLA[prazo.getUTCDay()] + ' ' + ddmm(prazo) + ' (48h antes). O maestro é chamado sozinho a partir de 4 dias antes do longo.';
    const props = { 'Entrega': { title: [{ text: { content: titulo } }] }, 'Tipo': { select: { name: 'Outro' } }, 'Status': { select: { name: 'A fazer' } },
      'Origem': { select: { name: 'Pacote semanal' } }, 'Prioridade': { select: { name: 'Alta' } }, 'Postar em': { date: { start: iso(dia) } }, 'Prazo': { date: { start: iso(prazo) } },
      'Responsável': { relation: [{ id: ESCRITORIO }] }, '🏢 Escritório IA': { select: { name: 'Foi para outra máquina' } }, 'Obs': { rich_text: [{ text: { content: obs } }] } };
    if (clienteId) props['Cliente'] = { relation: [{ id: clienteId }] };
    resumo.criar.push(titulo);
    if (!SECO) out.push({ json: { tipo: 'criar', body: JSON.stringify({ parent: { database_id: ENTREGAS }, properties: props }) } });
  }
}
// Pedidos ao maestro ainda abertos (Na fila / Fazendo (IA)). Título novo: "ISA · PEDIDO ? | MAESTRO · <CARD DO PACOTE> · VOLTA n".
// Antigos (título "MONTAR O PACOTE SEMANAL (RODADA AUTOMÁTICA...") e repetidos do mesmo pacote: fechados aqui (Cancelado), fica só o mais antigo.
const abertoPara = new Set(), vistos = new Set();
const peds = todas('Buscar pedidos ao maestro').sort((a, b) => a.created_time.localeCompare(b.created_time));
for (const q of peds) {
  const t = txt(q.properties['Entrega']).toUpperCase(), ia = sel(q.properties['🏢 Escritório IA']);
  const idade = (Date.now() - Date.parse(q.created_time)) / 3600e3;
  const mm = t.match(/MAESTRO · (.+?) · VOLTA/);
  const chave = mm ? mm[1].trim() : null;
  if (ia === 'Fazendo (IA)' && idade <= 8) { if (chave) { vistos.add(chave); abertoPara.add(chave); } continue; } // alguém está trabalhando nele: não mexe
  const velho = !chave || (ia === 'Na fila' && idade > 24) || ia === 'Fazendo (IA)';
  if (!velho && !vistos.has(chave)) { vistos.add(chave); abertoPara.add(chave); continue; }
  resumo.fechar = (resumo.fechar || 0) + 1;
  if (!SECO) out.push({ json: { tipo: 'fechar', cardId: q.id, ajustar: JSON.stringify({ properties: { 'Status': { select: { name: 'Cancelado' } }, '🏢 Escritório IA': { select: { name: 'Foi para outra máquina' } }, 'Obs': { rich_text: [{ text: { content: '[Pacote auto ' + carimbo + '] pedido repetido ou antigo fechado pela máquina de pacote (fica 1 pedido aberto por pacote).' } }] } } }) } });
}
// Última mexida por cliente (id e nome), sem contar o próprio card do pacote nem os pedidos ao maestro.
const mexeuId = {}, mexeuNome = {};
for (const c of todas('Buscar cards que andaram')) {
  const t = txt(c.properties['Entrega']).toUpperCase();
  if (t.includes('PACOTE SEMANAL') || t.startsWith('ISA ·')) continue;
  const quando = Date.parse(c.last_edited_time);
  for (const id of rel(c.properties['Cliente'])) mexeuId[id] = Math.max(mexeuId[id] || 0, quando);
  const nm = t.split('|')[0].trim(); if (nm) mexeuNome[nm] = Math.max(mexeuNome[nm] || 0, quando);
}
// "[Maestro dd/MM HH:mm]" é hora de Recife: vira UTC somando 3 h. Vale a mais recente.
const ultMaestro = obs => { let mx = 0; for (const x of obs.matchAll(/\\[Maestro (\\d\\d)\\/(\\d\\d) (\\d\\d):(\\d\\d)\\]/g)) { const t = Date.UTC(rec.getUTCFullYear(), +x[2] - 1, +x[1], +x[3] + 3, +x[4]); if (t > mx) mx = t; } return mx; };
const SEM_MUDANCA_MAX_H = 20; // sem nada mudar, ainda confere 1 vez a cada 20 h (pega arquivo solto no Drive)
const material = [];
if (PEDIR) {
  const fila = [];
  for (const p of abertos) {
    const P = p.properties, titulo = txt(P['Entrega']).trim(), st = sel(P['Status']);
    const nome = titulo.split('|')[0].trim().toUpperCase();
    if (EXCLUIR.some(t => nome.includes(t)) || /^TESTE/i.test(nome) || FECHADO.includes(st)) continue;
    const postar = (P['Postar em'] && P['Postar em'].date || {}).start || '', prazo = (P['Prazo'] && P['Prazo'].date || {}).start || postar;
    if (!postar || postar.slice(0, 10) <= iso(hoje)) continue; // longo já foi ao ar (ou vai hoje): o pacote não volta para a máquina
    // 12/12: a thread "Zerar atrasos e produzir pacotes da semana" fecha à mão os pacotes de 12 a 20/12 hoje: o maestro não mexe neles até o fim do dia.
    if (iso(hoje) <= '2026-12-12' && postar.slice(0, 10) <= '2026-12-20') { resumo.esperando.push(titulo + ' (fechado à mão hoje)'); continue; }
    const obs = txt(P['Obs']);
    if (!postar || postar.slice(0, 10) > iso(add(hoje, 4))) {
      // 12/12: de D-8 a D-5, 1 conferência só de material (bruto do longo). Bruto faltando vira card Urgente do Rômulo já com 8 dias.
      if (postar.slice(0, 10) >= MATERIAL_DESDE && postar.slice(0, 10) <= iso(add(hoje, 8)) && !/\\[Pacote material /.test(obs) && !/\\[Maestro /.test(obs) && !abertoPara.has(titulo.toUpperCase()))
        material.push({ p, titulo, postar: postar.slice(0, 10), prazo: prazo.slice(0, 10), obs });
      else resumo.esperando.push(titulo);
      continue;
    } // ainda longe: o maestro monta a partir de 4 dias antes do longo
    // vale a conferência MAIS NOVA pela hora (o maestro às vezes escreve no topo do Obs, às vezes no fim)
    const m = [...obs.matchAll(/\\[Maestro (\\d\\d)\\/(\\d\\d) (\\d\\d):(\\d\\d)\\] OK (\\d+)\\/(\\d+)/g)]
      .map(x => ({ t: Date.UTC(rec.getUTCFullYear(), +x[2] - 1, +x[1], +x[3], +x[4]), 1: x[5], 2: x[6] }))
      .sort((a, b) => a.t - b.t).pop();
    if (m && +m[1] >= +m[2]) { resumo.completos.push(titulo); continue; }
    if (abertoPara.has(titulo.toUpperCase())) { resumo.esperando.push(titulo + ' (pedido já na fila do maestro)'); continue; }
    const tM = ultMaestro(obs);
    if (tM) {
      const mexeu = Math.max(0, ...rel(P['Cliente']).map(id => mexeuId[id] || 0), mexeuNome[nome] || 0);
      const andou = mexeu > tM + 5 * 60e3;
      if (!andou && Date.now() - tM < SEM_MUDANCA_MAX_H * 3600e3) { (resumo.parados = resumo.parados || []).push(titulo + ' (nada mudou desde a conferência)'); continue; }
    }
    const voltas = [...obs.matchAll(/\\[Pacote auto (\\d\\d)\\/(\\d\\d) (\\d\\d):(\\d\\d)\\]/g)];
    const ult = voltas.pop();
    if (ult) { const t = Date.UTC(rec.getUTCFullYear(), +ult[2] - 1, +ult[1], +ult[3], +ult[4]); if (rec.getTime() - t < 55 * 60e3) continue; } // 12/12: 1 h (antes ~2 h); o pedido aberto já impede volta dupla
    const hojeVoltas = [...obs.matchAll(/\\[Pacote auto (\\d\\d)\\/(\\d\\d) /g)].filter(x => x[1] + '/' + x[2] === carimbo.slice(0, 5)).length;
    if (hojeVoltas >= VOLTAS_DIA) { resumo.travas.push(titulo + ' (' + hojeVoltas + ' voltas hoje, ' + (m ? m[1] + '/' + m[2] : 'sem conferência') + ')'); continue; }
    fila.push({ p, titulo, postar: postar.slice(0, 10), prazo: prazo.slice(0, 10), obs, prog: m ? m[1] + '/' + m[2] : '0', volta: voltas.length + (ult ? 2 : 1) });
  }
  fila.sort((a, b) => a.prazo.localeCompare(b.prazo));
  for (const f of fila.slice(0, LIMITE_RODADA)) {
    resumo.pedir.push(f.titulo + ' (' + f.prog + ', volta ' + f.volta + ')');
    if (SECO) continue;
    const linha = '[Pacote auto ' + carimbo + '] maestro chamado sozinho (volta ' + f.volta + ', estava ' + f.prog + ').';
    let base = f.obs || '';
    while (base.length + linha.length + 1 > 1990) { const i = base.search(/\\[Pacote auto [^\\]]*\\][^\\n]*\\n?/); if (i < 0) break; base = base.replace(/\\n?\\[Pacote auto [^\\]]*\\][^\\n]*/, ''); }
    if (base.length + linha.length + 1 > 1990) base = base.slice(0, 1990 - linha.length - 1);
    const corpo = (base ? base + '\\n' : '') + linha;
    const texto = [
      'MAESTRO · ' + f.titulo + ' · VOLTA ' + f.volta + '. Montar o pacote semanal (rodada automática). O longo vai ao ar ' + f.postar + '; a pasta tem que estar completa até ' + f.prazo + ' (48h antes).',
      'Card do pacote no Entregas: ' + (f.p.url || ''),
      '',
      'Pedidos repetidos do mesmo pacote: a máquina de pacote já fecha sozinha; NÃO pare para pedir OK por causa deles, trate este card.',
      'O que fazer: siga pacote/TAREFA.md do repositório eufvideos-lab/euforia-shorts-ia (se não estiver na main, use a branch claude/project-thread-s9c5ll) SÓ para este card. Se a pasta já existe, NÃO recomece: leia a última linha [Maestro ...] do Obs, confira o que já está pronto, peça às máquinas só o que falta e cobre o que está parado. Termine SEMPRE com a linha [Maestro dd/MM HH:mm] OK n/N falta: ... no Obs.',
      'Longo: conta como pronto no pacote com o veredito APROVADO do Juiz da edição (passo 9 do TAREFA.md dos longos; tabela n8n "Máquina de edição · placar do Juiz") e a Revisão IA sem ponto grave. A revisão humana (Ismael) NÃO segura o pacote: ele confere depois no YouTube Studio. Não escreva "falta: longo aprovado na revisão do Daniel" quando o Juiz já aprovou. Longo feito fora da máquina de longos: rode longos/juiz.py examinar no arquivo final; reprovado volta à máquina de longos com os pontos do Juiz.',
      'Thumb e capas (regra de 12/12, vale acima do TAREFA.md): se a thumb do longo ou as capas dos 3 shorts não estão na pasta, VOCÊ faz agora, em PNG (thumb 1280x720, capa 1080x1920), COPIANDO o modelo do cliente (Ismael 15/12: "às vezes foge do padrão, faz uma thumb mais ou menos comparada com o padrão do cliente"). Siga prompts/seguir_modelo.md com o modelo nesta ordem: PADRÃO mais recente em 04 - IDENTIDADE VISUAL/MODELOS DE THUMB (thumb) ou CAPAS DE SHORTS (capa); senão a thumb/capa do último pacote aprovado ou postado do cliente (pasta PACOTE SEMANAL anterior, YOUTUBE/INSTAGRAM); senão as 3 últimas thumbs do canal no YouTube. Mesma composição, fonte, cores, posição do rosto e do texto; muda só o texto e a foto. Faça a comparacao-modelo.jpg (modelo à esquerda, nova à direita) e só salve se alguém da equipe diria "é o mesmo estilo" (até 2 refeitas). Sem modelo nenhum: faça pela ficha e escreva no Obs "thumb/capa sem modelo do cliente". Salve em YOUTUBE e INSTAGRAM (a comparação fica na raiz do pacote, nunca na INSTAGRAM). NÃO espere card de Editáveis no Canva; o editável no Canva é extra, pode chegar depois e não conta no n/N. Se já existir card EDITÁVEIS NO CANVA desse pacote em A fazer, deixe-o como está e anote no Obs dele que o PNG já está na pasta.',
      'Vídeo certo da semana (15/12, caso Além do CNPJ: a máquina cortou o episódio da semana passada porque ele chegou no dia em que ia ao ar): antes de pedir longo ou shorts, confira que o vídeo/episódio escolhido NÃO foi usado em pedido de longos ou de shorts, nem em card Postado/Agendado do cliente nos últimos 45 dias (busque pelo nome do arquivo, número do EP e convidado). A data em que o bruto chegou não decide qual é o da semana. Além do CNPJ: cada episódio é a pasta "<EP> - <CONVIDADO>"; o da semana é o de menor número que ainda tem corte livre (3 cortes por episódio; conte os cortes já pedidos/postados desse EP) e o pedido leva "EP <n> · CORTE <k>/3" no título. Ficou em dúvida entre dois vídeos/episódios: não chute; crie no Entregas "<CLIENTE> | CONFIRMAR VÍDEO DA SEMANA · <DIA dd/MM>", Responsável Ismael, prazo no próximo dia útil (nunca domingo), com as opções em uma frase, e anote "falta: confirmar vídeo da semana" no Obs do pacote.',
      'Dia dos reels (regra do Henrique 12/12): os reels saem nos MESMOS dias dos shorts do cliente na Grade de postagem (slots de Shorts "✅ Publicar" da semana do longo). Escreva esses dias no 08 - TEXTOS e não marque mais "dia dos reels na grade" como falta. Dia do carrossel: se a Grade não tiver, deixe "a definir" e isso NÃO conta como falta no n/N.',
      '',
      'REGRAS (valem acima de qualquer outra coisa)',
      '1. Só produzir. É PROIBIDO mandar mensagem a cliente ou em grupo de cliente, prometer data, postar ou publicar.',
      '2. Pacote completo: card do pacote em Em revisão com Revisor Ismael, como manda a seção Completo do TAREFA.md.',
      '3. Nenhum palavrão. Capricho: foto de ensaio em alta, recortada, rosto grande e centralizado; títulos em CAIXA ALTA; sem LinkedIn.',
      '4. Faltou bruto ou informação: não invente; anote no Obs como falta do cliente (com a palavra "falta") e siga com o resto.',
      '5. Nada de dinheiro, contrato ou jurídico.'
    ].join('\\n');
    out.push({ json: { tipo: 'pedir', cardId: f.p.id, ajustar: JSON.stringify({ properties: { 'Obs': { rich_text: [{ text: { content: corpo } }] } } }), dados: JSON.stringify({ texto }) } });
  }
  material.sort((a, b) => a.postar.localeCompare(b.postar));
  for (const f of material.slice(0, Math.max(0, Math.min(MATERIAL_LIMITE, TETO_DIA - hojeTotal - resumo.pedir.length)))) {
    (resumo.material = resumo.material || []).push(f.titulo);
    if (SECO) continue;
    const linha = '[Pacote material ' + carimbo + '] conferência de material pedida ao maestro (8 dias antes).';
    const base = (f.obs || '').slice(0, 1990 - linha.length - 1);
    const texto = [
      'MAESTRO · ' + f.titulo + ' · VOLTA 0 (MATERIAL). Só conferir o MATERIAL deste pacote, ainda NÃO montar. O longo vai ao ar ' + f.postar + '.',
      'Card do pacote no Entregas: ' + (f.p.url || ''),
      '',
      'O que fazer: pela ficha do cliente, pela Grade e pela pasta do cliente no Drive (ARQUIVOS BRUTOS, VÍDEOS EDITADOS, pedidos de longos abertos), descubra qual vídeo vai ao ar nesse dia e se o bruto ou o longo editado já existe.',
      'Vídeo certo da semana (15/12, caso Além do CNPJ: a máquina cortou o episódio da semana passada porque ele chegou no dia em que ia ao ar): antes de pedir longo ou shorts, confira que o vídeo/episódio escolhido NÃO foi usado em pedido de longos ou de shorts, nem em card Postado/Agendado do cliente nos últimos 45 dias (busque pelo nome do arquivo, número do EP e convidado). A data em que o bruto chegou não decide qual é o da semana. Além do CNPJ: cada episódio é a pasta "<EP> - <CONVIDADO>"; o da semana é o de menor número que ainda tem corte livre (3 cortes por episódio; conte os cortes já pedidos/postados desse EP) e o pedido leva "EP <n> · CORTE <k>/3" no título. Ficou em dúvida entre dois vídeos/episódios: não chute; crie no Entregas "<CLIENTE> | CONFIRMAR VÍDEO DA SEMANA · <DIA dd/MM>", Responsável Ismael, prazo no próximo dia útil (nunca domingo), com as opções em uma frase, e anote "falta: confirmar vídeo da semana" no Obs do pacote.',
      'Tem material: escreva no Obs do card do pacote a linha [Maestro dd/MM HH:mm] OK 0/N material ok: <qual vídeo e onde está>. Pode já pedir o longo à máquina de longos se ainda não houver pedido, seguindo pacote/TAREFA.md.',
      'Falta material: crie no Entregas um card "<CLIENTE> | FALTA BRUTO · LONGO <DIA dd/MM>", Responsável Rômulo, Prioridade Urgente, Status A fazer, prazo no próximo dia útil (nunca domingo), com o que falta em uma frase. No Obs do pacote: [Maestro dd/MM HH:mm] OK 0/N falta do cliente: <o quê>. Se já houver card de falta desse longo aberto, não crie outro.',
      '',
      'REGRAS: proibido mandar mensagem a cliente ou grupo, prometer data, postar ou publicar. Não invente vídeo nem data. Nada de dinheiro, contrato ou jurídico.'
    ].join('\\n');
    out.push({ json: { tipo: 'pedir', cardId: f.p.id, ajustar: JSON.stringify({ properties: { 'Obs': { rich_text: [{ text: { content: (base ? base + '\\n' : '') + linha } }] } } }), dados: JSON.stringify({ texto }) } });
  }
}
if (SECO || !out.length) return [{ json: Object.assign({ tipo: 'resumo' }, resumo) }];
return out;
` } } });

const ehCriar = ifElse({ version: 2.2, config: { name: 'Criar card?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $json.tipo }}', rightValue: 'criar', operator: { type: 'string', operation: 'equals' } }], combinator: 'and' } } } });
const ehPedir = ifElse({ version: 2.2, config: { name: 'Pedir ao maestro?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $json.tipo }}', rightValue: 'pedir', operator: { type: 'string', operation: 'equals' } }], combinator: 'and' } } } });
const ehFechar = ifElse({ version: 2.2, config: { name: 'Fechar repetido?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
  conditions: [{ leftValue: '={{ $json.tipo }}', rightValue: 'fechar', operator: { type: 'string', operation: 'equals' } }], combinator: 'and' } } } });
const fechar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Fechar pedido repetido', credentials: NOTION, onError: 'continueRegularOutput', parameters: {
  method: 'PATCH', url: '={{ "https://api.notion.com/v1/pages/" + $json.cardId }}', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: HDR, sendBody: true, specifyBody: 'json', jsonBody: '={{ $json.ajustar }}', options: { batching: { batch: { batchSize: 1, batchInterval: 400 } } } } } });
const criar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Criar card do pacote', credentials: NOTION, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/pages', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: HDR, sendBody: true, specifyBody: 'json', jsonBody: '={{ $json.body }}', options: { batching: { batch: { batchSize: 1, batchInterval: 400 } } } } } });
const anotar = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Anotar a volta no card', credentials: NOTION, onError: 'continueRegularOutput', parameters: {
  method: 'PATCH', url: '={{ "https://api.notion.com/v1/pages/" + $json.cardId }}', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
  sendHeaders: true, headerParameters: HDR, sendBody: true, specifyBody: 'json', jsonBody: '={{ $json.ajustar }}', options: { batching: { batch: { batchSize: 1, batchInterval: 400 } } } } } });
const isa = node({ type: 'n8n-nodes-base.executeWorkflow', version: 1.3, config: { name: 'Pedir ao maestro (Isa)', onError: 'continueRegularOutput', alwaysOutputData: true, parameters: {
  source: 'database', workflowId: ISA, mode: 'each', options: { waitForSubWorkflow: false },
  workflowInputs: { mappingMode: 'defineBelow', value: { acao: 'claude_completo', dados: '={{ $("Pedir ao maestro?").item.json.dados }}' }, matchingColumns: [], schema: SCHEMA_ISA } } } });

const nota = sticky('## Pacote semanal sozinho (V2)\nPedido do Henrique 09/12/2026. Toda hora, todos os dias:\n• abre o card PACOTE SEMANAL de cada longo "✅ Publicar" da Grade nos próximos 8 dias (prazo 48h antes; não duplica).\n• chama o maestro (Isa · claude_completo) para os pacotes abertos com longo em 1 a 4 dias, mais apertado primeiro: 3 por rodada, no máximo 20 por dia somando todos (14/12, economia do plano). Não chama de novo antes de ~1 h, para quando a conferência dá OK n/N completo e trava depois de 4 voltas no dia.\n• Só chama o maestro se algum card do cliente mudou desde a última conferência (ou a cada 20 h, no máximo).\n• 1 pedido aberto por pacote: repetidos e antigos na fila do Escritório são fechados (Cancelado).\n• 12/12: de D-8 a D-5 (pacotes desde 21/12), 1 conferência de material; bruto faltando vira card Urgente do Rômulo.\n• Maestro faz thumb e capas na hora (Canva é extra). Longo conta com Juiz + Revisão IA; Ismael confere depois. Nada vai ao cliente: completo = Em revisão (Ismael).\n"Rodar agora" (manual) só lista, não cria nem pede.\n• 15/12 (feedback do Ismael): o maestro confere se o vídeo/episódio da semana já foi usado (caso Além do CNPJ) e faz thumb e capas copiando o modelo do cliente.', [], { color: 4 });

export default workflow('pacote-sozinho', 'Pacote | Pacote semanal sozinho (V2)')
  .add(horario).to(grade).to(clientes).to(pacotes).to(pedidos).to(andaram).to(decidir)
  .to(ehCriar.onTrue(criar).onFalse(ehPedir.onTrue(anotar.to(isa)).onFalse(ehFechar.onTrue(fechar))))
  .add(manual).to(grade)
  .add(nota);
