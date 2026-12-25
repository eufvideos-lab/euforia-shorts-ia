const $ = (s, r) => (r || document).querySelector(s), esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ICO = { hoje: 'M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z', conversas: 'M4 5h16v11H9l-5 4z', funil: 'M4 5h16l-6 8v6l-4-2v-4z', agenda: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', conteudo: 'M4 5h16v14H4zM10 9l5 3-5 3z', contatos: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 20c0-4 3-6 7-6s7 2 7 6M17 5a3 3 0 0 1 0 6M18 14c2.5.7 4 2.5 4 6', conexoes: 'M9 15l6-6M8 11l-3 3a3.5 3.5 0 0 0 5 5l3-3M16 13l3-3a3.5 3.5 0 0 0-5-5l-3 3', assistente: 'M5 9h14v10H5zM12 9V5M9 13v2M15 13v2M12 5h.01', resultado: 'M4 20V4M4 20h16M8 16v-4M13 16V8M18 16v-7',
  instagram: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM17 7h.01', whatsapp: 'M4 20l1.5-4A8 8 0 1 1 8.5 19zM9 9c0 3 3 6 6 6', youtube: 'M3 6h18v12H3zM10 9.5l5 2.5-5 2.5z', tiktok: 'M13 4v11a3.5 3.5 0 1 1-3.5-3.5M13 4c0 3 2 5 5 5', linkedin: 'M4 4h16v16H4zM8 11v5M8 8h.01M12 16v-5M12 13c0-3 4-3 4 0v3', blog: 'M5 3h14v18H5zM8 8h8M8 12h8M8 16h5' };
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICO[n]}"/></svg>`;
const ETAPAS = [['novo', 'Novo'], ['conversando', 'Conversando'], ['qualificado', 'Qualificado'], ['reuniao', 'Reunião'], ['ganho', 'Ganho'], ['perdido', 'Perdido']];
const REDES = [
  ['instagram', 'Instagram', 'Responde comentário, direct e story. Publica reels, carrossel e foto.', 'O cliente entra na conta dele, no aparelho dele.', '@perfil'],
  ['whatsapp', 'WhatsApp', 'Atende quem chama, tira dúvida e marca reunião.', 'O cliente lê um QR code. Tem de ser um número novo, só para o atendimento.', '(81) 95555-0100'],
  ['youtube', 'YouTube', 'Publica vídeos e shorts, com título e descrição.', 'O cliente convida a Euforia como Editor do canal.', 'Nome do canal'],
  ['tiktok', 'TikTok', 'Publica os cortes.', 'O cliente lê um QR code uma vez.', '@perfil'],
  ['linkedin', 'LinkedIn', 'Publica o roteiro em texto e o carrossel.', 'O cliente entra na conta dele, no aparelho dele.', 'linkedin.com/in/nome'],
  ['blog', 'Blog', 'Transforma o roteiro em artigo.', 'A Euforia cria e publica no endereço do cliente.', 'site.com.br/blog']];
const SITU = { conectada: ['Conectada', 'ok'], falta_cliente: ['Falta o cliente', 'q'], falta_euforia: ['Falta a Euforia', 'q'], tentando: ['Tentando de novo', 'q'], caiu: ['Caiu', 'mal'] };
const CAMINHO = { robo_pc: 'Computador da Euforia', servidor: 'Servidor da Euforia', oficial: 'Ligação oficial da rede' };
const TELAS = [['hoje', 'Hoje'], ['conversas', 'Conversas'], ['funil', 'Funil'], ['agenda', 'Agenda'], ['contatos', 'Contatos'], ['conteudo', 'Conteúdo'], ['conexoes', 'Conexões'], ['assistente', 'Assistente'], ['resultado', 'Resultado']];
const din = v => v ? 'R$ ' + Math.round(v).toLocaleString('pt-BR') : '';
const CHAVE = 'crm-euforia-v1';

let D, U = { tela: 'hoje', lead: null, filtro: 'todas', busca: '', aberta: false, ficha: false, gatilho: 'comentario' }, rasc = {}, antes = null, tAviso;
/** Identificação de tudo que nasce na tela. O servidor usa a mesma. */
const novoId = () => { const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128; return [...b].map((x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + x.toString(16).padStart(2, '0')).join(''); };
if (CRM_API) D = { v: 1, atual: '', eu: { papel: 'atendente' }, empresas: [] };
else {
  try { D = JSON.parse(localStorage.getItem(CHAVE)); } catch (_) {}
  if (!D || D.v !== 1) D = dadosExemplo(Date.now());
  completar(D);
}
// na prévia todo mundo pode tudo; com o servidor, vale o acesso de cada pessoa (e o servidor confere de novo)
const papel = () => CRM_API ? D.eu.papel : 'euforia';
const E = () => D.empresas.find(e => e.id === D.atual) || D.empresas[0];
const L = id => E().leads.find(l => l.id === id);
function salvar() { if (CRM_API) return Servidor.salvar(); try { localStorage.setItem(CHAVE, JSON.stringify(D, (k, v) => k === 'pensando' ? undefined : v)); } catch (_) {} }
function avisar(t, volta) { const a = $('#aviso'); a.innerHTML = '<span></span>' + (volta ? '<button data-a="desfazer">Desfazer</button>' : ''); a.firstChild.textContent = t; a.hidden = false; clearTimeout(tAviso); tAviso = setTimeout(() => a.hidden = true, 6000); }
/** Guarda o estado antes de uma mudança que a pessoa pode querer desfazer. */
function mudar(t, f) { antes = JSON.stringify(D); f(); if (CRM_API) antes = Servidor.inverso(antes); salvar(); pintar(); avisar(t, !CRM_API || antes.length > 0); }
const quando = ms => { const d = CRMAgenda.local(ms), h = CRMAgenda.local(Date.now()), hm = d.toISOString().slice(11, 16); return d.toISOString().slice(0, 10) === h.toISOString().slice(0, 10) ? hm : d.toISOString().slice(8, 10) + '/' + d.toISOString().slice(5, 7); };
const ini = n => esc((n || '?').replace(/^(Dra?\.) /, '').split(' ').map(x => x[0]).slice(0, 2).join(''));
const espera = l => l.quem === 'pessoa' && l.msgs.length && !['ganho', 'perdido'].includes(l.etapa) && l.msgs.filter(m => m.de !== 'sistema').slice(-1)[0]?.de !== 'pessoa';
const origem = l => CRMRegras.GATILHOS[l.origem.gatilho].nome;
const reuniao = l => E().reunioes.filter(r => r.lead === l.id).sort((a, b) => b.inicio - a.inicio)[0];
const opc = (lista, v) => lista.map(([a, b]) => `<option value="${esc(a)}"${a === v ? ' selected' : ''}>${esc(b)}</option>`).join('');
const chave = (a, id, on, t) => `<button class="chave" role="switch" aria-checked="${!!on}" data-a="${a}" data-id="${id}"><span>${t}</span><i></i></button>`;

const TELA = {
  hoje(e) {
    const n = f => e.leads.filter(f).length, i = l => ETAPAS.findIndex(x => x[0] === l.etapa), viva = l => l.etapa !== 'perdido';
    const passos = [['Chegaram', e.leads.length], ['Responderam', n(l => l.msgs.filter(m => m.de === 'contato').length > 1)], ['Qualificados', n(l => viva(l) && i(l) >= 2)], ['Reuniões', n(l => viva(l) && i(l) >= 3)], ['Fecharam', n(l => l.etapa === 'ganho')]];
    const mx = Math.max(1, passos[0][1]), pend = e.leads.filter(espera), prox = e.reunioes.filter(r => r.fim > Date.now()).sort((a, b) => a.inicio - b.inicio);
    const falta = REDES.filter(r => (e.redes[r[0]] || {}).situacao !== 'conectada');
    return alertaConexoes(e) + implantacao(e) + `<div class="faixa"><div><strong>${pend.length}</strong><p style="font-weight:600;font-size:18px">${pend.length === 1 ? 'conversa espera a sua equipe' : 'conversas esperam a sua equipe'}</p></div>
    <div class="passos">${passos.map(([t, v]) => `<div><span>${t}</span><i style="width:${v / mx * 100}%"></i><b>${v}</b></div>`).join('')}</div></div>
    <div class="duas"><section class="carta"><h2>Responder agora</h2>${pend.map(l => `<button class="lin" data-a="abrir" data-id="${l.id}"><span class="av">${ini(l.nome)}</span><div><h3>${esc(l.nome)}</h3><p class="sub">${esc(l.resumo || l.msgs.filter(m => m.de === 'contato').slice(-1)[0]?.texto)}</p></div><span class="tag q">${esc(l.motivo || 'com a equipe')}</span></button>`).join('') || '<p class="sub" style="margin-top:10px">Nada esperando. O assistente está cuidando das conversas abertas.</p>'}</section>
    <div class="grade"><section class="carta"><h2>Próximas reuniões</h2>${prox.slice(0, 4).map(r => { const l = L(r.lead); return `<button class="lin" data-a="abrir" data-id="${r.lead}"><div><h3>${esc(l ? l.nome : '')}</h3><p class="sub">${CRMAgenda.rotulo(r.inicio)}</p></div></button>`; }).join('') || '<p class="sub" style="margin-top:10px">Nenhuma reunião marcada.</p>'}</section>
    ${falta.length ? `<section class="carta"><h2>Falta conectar</h2><p class="sub" style="margin:8px 0">${falta.map(r => r[1]).join(', ')}</p><button class="lk" data-a="ir" data-id="conexoes">Abrir Conexões</button></section>` : ''}</div></div>`;
  },
  conversas(e) {
    const b = CRMRegras.semAcento(U.busca), f = { todas: () => true, equipe: espera, assistente: l => l.quem === 'robo' && !['ganho', 'perdido'].includes(l.etapa) }[U.filtro];
    const ls = e.leads.filter(l => l.msgs.length && f(l) && CRMRegras.semAcento(l.nome + l.arroba + l.resumo + l.msgs.map(m => m.texto).join(' ')).includes(b)).sort((a, c) => c.msgs.slice(-1)[0].em - a.msgs.slice(-1)[0].em);
    const l = L(U.lead) || ls[0];
    return `<div class="chat${U.aberta ? ' aberta' : ''}"><div class="fila"><div class="busca"><input id="busca" type="search" placeholder="Buscar nome ou mensagem" aria-label="Buscar conversa" value="${esc(U.busca)}">
    <div class="filtros">${[['todas', 'Todas'], ['equipe', 'Com a equipe'], ['assistente', 'Assistente']].map(x => `<button data-a="filtro" data-id="${x[0]}" aria-pressed="${U.filtro === x[0]}">${x[1]}</button>`).join('')}</div></div>
    ${ls.map(x => { const m = x.msgs.filter(m => m.de !== 'sistema').slice(-1)[0] || x.msgs[0]; return `<button class="item" data-a="abrir" data-id="${x.id}" aria-current="${l === x}"><span class="av">${ini(x.nome)}</span><div><div class="t"><h3>${esc(x.nome)}</h3><time>${quando(m.em)}</time></div><p>${m.de === 'contato' ? '' : 'Nós: '}${esc(m.texto)}</p>${espera(x) ? `<span class="tag q">${esc(x.motivo || 'com a equipe')}</span>` : ''}</div></button>`; }).join('') || '<p class="sub" style="padding:16px">Nenhuma conversa aqui.</p>'}</div>
    ${l ? papo(e, l) + ficha(e, l) : '<div class="papo"><p class="nota" style="margin:auto">Quando alguém comentar ou chamar, a conversa aparece aqui.</p></div>'}</div>`;
  },
  funil(e) {
    return `<div class="cab"><div><h1>Funil</h1><p>O assistente move cada contato conforme a conversa. Você também pode arrastar ou trocar a etapa.</p></div><button class="bt pri" data-a="novo">Novo contato</button></div>
    <div class="funil">${ETAPAS.map(([k, t]) => { const ls = e.leads.filter(l => l.etapa === k), v = ls.reduce((n, l) => n + (l.valor || 0), 0); return `<section class="col" data-etapa="${k}"><header>${t}<span>${ls.length}${v ? ' · ' + din(v) : ''}</span></header>${ls.map(l => { const r = reuniao(l); return `<article class="neg" draggable="true" data-lead="${l.id}"><button data-a="abrir" data-id="${l.id}" style="text-align:left;padding:0"><h3>${esc(l.nome)}</h3></button>${l.resumo ? `<p>${esc(l.resumo)}</p>` : ''}${r && k === 'reuniao' ? `<span class="tag q" style="white-space:normal">${CRMAgenda.rotulo(r.inicio)}</span>` : ''}<div class="r"><b>${din(l.valor)}</b><span class="sub">${esc(origem(l))}</span></div><select data-m="etapa" data-id="${l.id}" aria-label="Etapa de ${esc(l.nome)}">${opc(ETAPAS, l.etapa)}</select></article>`; }).join('')}</section>`; }).join('')}</div>`;
  },
  agenda(e) {
    const hs = CRMAgenda.livres(e.agenda, [], Date.now() - 864e5, 600), dias = {};
    hs.concat(e.reunioes.map(r => r.inicio)).forEach(t => { const k = CRMAgenda.local(t).toISOString().slice(0, 10); (dias[k] = dias[k] || new Set()).add(t); });
    const hoje = CRMAgenda.local(Date.now()).toISOString().slice(0, 10);
    return `<div class="cab"><div><h1>Agenda</h1><p>O assistente oferece só os horários livres daqui, com 2 h de antecedência. Clique num horário livre para bloquear.</p></div><button class="bt" data-a="agenda">Mudar horários</button></div>
    <div class="dias">${Object.keys(dias).filter(k => k >= hoje).sort().slice(0, 5).map(k => { const ts = [...dias[k]].sort(); return `<section class="dia"><h3>${CRMAgenda.rotulo(ts[0]).split(' às')[0]}</h3>${ts.map(t => { const r = e.reunioes.find(x => x.inicio === t), l = r && L(r.lead), h = CRMAgenda.local(t).toISOString().slice(11, 16); return r ? `<button class="m" data-a="${l ? 'reuniao' : 'livrar'}" data-id="${r.id}"><b>${h}</b> ${esc(l ? l.nome : 'Bloqueado')}</button>` : t < Date.now() ? '' : `<button data-a="bloquear" data-id="${t}">${h} livre</button>`; }).join('')}</section>`; }).join('')}</div>`;
  },
  assistente(e) {
    const g = CRMRegras.GATILHOS;
    return `<div class="cab"><div><h1>Assistente</h1><p>${esc(e.robo.assistente)} atende por ${esc(e.nome)}. Ensine, teste ao lado e só depois ligue.</p></div></div><div class="teste"><div class="grade">
    <section class="carta"><h2>Ligar por rede</h2>${chave('ligar', 'instagram', e.ligado.instagram, 'Instagram')}<br>${chave('ligar', 'whatsapp', e.ligado.whatsapp, 'WhatsApp')}</section>
    <section class="carta"><h2>Quando conversar</h2>${e.regras.map(r => `<div class="gat"><div><h3>${esc(r.nome)}</h3><p class="sub">${esc(r.palavras.length ? 'Comentou “' + r.palavras.join(', ').toUpperCase() + '” em qualquer post' : r.gatilho === 'resposta_story' ? 'Qualquer resposta a um story' : r.gatilho === 'direct' ? 'Qualquer mensagem no direct' : 'Qualquer mensagem no número')}</p></div>${chave('regra', r.id, r.ativa, '')}</div>`).join('')}
    <div class="gat"><div><h3>Curtiu ou começou a seguir</h3><p class="sub">O Instagram não avisa sistemas nestes casos. Os posts e stories convidam a pessoa a comentar a palavra ou responder.</p></div><span class="tag">Por convite</span></div><button class="lk" data-a="palavra">Criar palavra de convite</button></section>
    <section class="carta"><h2>O que ele sabe</h2><form id="ensinar" class="grade" style="margin-top:14px">${[['oferta', 'O que vende'], ['paraQuem', 'Para quem é'], ['comoFunciona', 'Como funciona'], ['resultado', 'Resultado que a pessoa busca'], ['provas', 'Provas que pode citar'], ['nuncaDizer', 'O que nunca dizer'], ['quandoChamar', 'Quando chamar uma pessoa']].map(([k, t]) => `<label>${t}<textarea name="${k}" id="en-${k}" rows="2">${esc(e.robo[k] || '')}</textarea></label>`).join('')}
    <label>Dúvidas comuns <small>Uma por linha, no formato: pergunta = resposta</small><textarea name="respostas" id="en-respostas" rows="4">${esc(e.robo.respostas.map(r => r.p + ' = ' + r.r).join('\n'))}</textarea></label>
    <label>O que descobrir na conversa <small>Uma por linha</small><textarea name="qualificar" id="en-qualificar" rows="3">${esc(e.robo.qualificar.join('\n'))}</textarea></label>
    <label>Lembretes para quem parou de responder <small>Até dois, um por linha: 4 h e 22 h depois, só entre 8h e 21h. {nome} vira o nome da pessoa</small><textarea name="lembretes" id="en-lembretes" rows="3">${esc(((e.robo.lembretes || []).length ? e.robo.lembretes : Robo.LEMBRETES).join('\n'))}</textarea></label>
    <div class="pares"><label>Nome do assistente<input name="assistente" id="en-assistente" required value="${esc(e.robo.assistente)}"></label><label>Jeito de falar<input name="tom" id="en-tom" value="${esc(e.robo.tom)}"></label></div><button class="bt pri">Salvar</button></form></section></div>${fone(e)}</div>`;
  }
};
const bolhas = (l, x) => l.msgs.map((m, i) => m.de === 'sistema' ? `<p class="nota">${esc(m.texto)}</p>` : (i && l.msgs[i - 1].canal !== m.canal ? '<p class="nota">Continuou no WhatsApp</p>' : '') + `<div class="bo ${x && m.de === 'contato' ? 'robo' : x ? '' : m.de}">${esc(m.texto.replace(/https:\/\/wa\.me\/(\d+)\S*/, 'wa.me/$1'))}<small>${x ? '' : { contato: '', robo: 'Assistente · ', pessoa: 'Equipe · ' }[m.de]}${m.audio ? 'áudio · ' : ''}${quando(m.em)}${m.falhou ? ' · <b>não saiu</b>' : m.saindo ? ' · saindo' : ''}</small></div>`).join('') + (l.pensando ? `<div class="bo ${x ? '' : 'robo'} pensa"></div>` : '');
function papo(e, l) {
  const p = Robo.pode(e, l, { humano: false, seguidas: 0 });
  return `<section class="papo"><header><button class="bt voltar" data-a="voltar" aria-label="Voltar para a lista">Voltar</button><span class="av">${ini(l.nome)}</span><div><h2>${esc(l.nome)}</h2><p class="sub">${l.canal === 'instagram' ? 'Instagram' : 'WhatsApp'}</p></div>${l.saiu ? '<span class="tag">Não quer receber</span>' : l.quem === 'pessoa' ? '<button class="bt" data-a="devolver">Devolver ao assistente</button>' : '<button class="bt" data-a="assumir">Assumir</button>'}<button class="bt fichabt" data-a="ficha">Ficha</button></header>
  <div class="msgs" data-fim>${bolhas(l)}</div><div class="escreve">${p.pode ? '' : `<p class="sub">${esc(p.motivo)}</p>`}<form id="enviar"><textarea id="msg" aria-label="Mensagem" placeholder="${l.quem === 'pessoa' ? 'Escreva como equipe' : 'Escrever aqui tira o assistente da conversa'}"${p.pode ? '' : ' disabled'}>${esc(rasc[l.id] || '')}</textarea><button class="bt pri"${p.pode ? '' : ' disabled'}>Enviar</button></form></div></section>`;
}
function ficha(e, l) {
  const r = reuniao(l), px = Robo.proximo(e, l);
  return `<aside class="ficha${U.ficha ? ' abre' : ''}"><div class="grade" style="grid-template-columns:1fr auto;align-items:center"><h2>Ficha</h2><button class="bt voltar" style="display:${U.ficha ? 'block' : 'none'}" data-a="ficha">Fechar</button></div><label>Etapa<select data-m="etapa" data-id="${l.id}">${opc(ETAPAS, l.etapa)}</select></label><label>Valor do negócio (R$)<input inputmode="numeric" data-m="valor" data-id="${l.id}" value="${l.valor || ''}"></label>
  <dl><div><dt>O que a pessoa quer</dt><dd>${esc(l.resumo || 'Ainda não disse')}</dd></div><div><dt>Chance de fechar</dt><dd>${l.nota} de 10</dd></div><div><dt>Chegou por</dt><dd>${esc(origem(l))}${l.origem.conteudo === origem(l) ? '' : `<br><span class="sub">${esc(l.origem.conteudo)}</span>`}</dd></div><div><dt>Perfil</dt><dd>${esc(l.arroba || 'Sem perfil')}</dd></div><div><dt>WhatsApp</dt><dd>${esc(l.tel || 'Ainda não passou')}</dd></div><div><dt>Reunião</dt><dd>${r ? CRMAgenda.rotulo(r.inicio) + (r.veio == null ? '' : r.veio ? ' (veio)' : ' (faltou)') : 'Não marcada'}</dd></div>${px ? `<div><dt>Próximo lembrete</dt><dd>${CRMAgenda.rotulo(px)}</dd></div>` : ''}</dl>${r && r.fim < Date.now() && r.veio == null ? `<div class="pares"><button class="bt" data-a="veio" data-id="${r.id}">Veio</button><button class="bt" data-a="faltou" data-id="${r.id}">Faltou</button></div>` : ''}<label>Etiquetas <small>Separadas por vírgula</small><input data-m="etiquetas" data-id="${l.id}" value="${esc(l.etiquetas.join(', '))}"></label></aside>`;
}
function fone(e) {
  const l = e.teste, g = CRMRegras.GATILHOS[U.gatilho], w = (e.regras.find(r => r.gatilho === 'comentario') || { palavras: [''] }).palavras[0];
  const sug = { comentario: w.toUpperCase(), direct: 'Oi, quanto custa?', resposta_story: 'Passo por isso aqui', whatsapp_mensagem: 'Oi, vim pelo Instagram' }[U.gatilho];
  return `<aside class="fone"><div><header><span class="av">${ini(e.nome)}</span><div><h3>${esc(e.nome)}</h3><p class="sub">Teste. ${Robo.comIA() ? 'Respondendo com IA' : 'Respostas de ensaio'}</p></div>${l ? '<button class="lk" style="margin-left:auto" data-a="reteste">Recomeçar</button>' : ''}</header>
  <div class="msgs" data-fim>${l ? bolhas(l, true) : `<p class="nota">${esc(U.recado || 'Finja ser um seguidor. Escolha o que a pessoa fez e veja a conversa acontecer.')}</p>`}</div>
  ${l && l.passe && !l.passe.usado && l.canal === 'instagram' ? '<div class="ops"><button data-a="tocarLink">Tocar no link do WhatsApp</button></div>' : ''}${l ? `<form id="testar"><input id="tmsg" aria-label="Sua resposta como seguidor" placeholder="Responda como o seguidor" autocomplete="off"${l.pensando ? ' disabled' : ''}><button class="bt pri"${l.pensando ? ' disabled' : ''}>Enviar</button></form>` : `<div class="ops">${Object.entries(CRMRegras.GATILHOS).filter(x => !/mencao|curtida_story/.test(x[0])).map(([k, x]) => `<button data-a="gatilho" data-id="${k}" aria-pressed="${U.gatilho === k}" style="${U.gatilho === k ? 'background:var(--tinta);color:var(--fundo)' : ''}">${x.nome}</button>`).join('')}</div><form id="disparar"><input id="tini" aria-label="O que a pessoa escreveu" value="${esc(g.via === 'oficial' ? sug : '')}" placeholder="${g.via === 'oficial' ? '' : 'Sem mensagem'}"><button class="bt pri">Testar</button></form>`}</div></aside>`;
}

const podeVer = k => papel() !== 'atendente' || !['conexoes', 'assistente'].includes(k);
function pintar() {
  if (!podeVer(U.tela)) U.tela = 'hoje';
  const e = E(), f = document.activeElement, fid = f && f.id, sel = fid && f.selectionStart, tela = $('#tela'), rol = tela.scrollTop, fx = $('.funil')?.scrollLeft;
  $('#nav').innerHTML = TELAS.filter(([k]) => podeVer(k)).map(([k, t]) => { const n = k === 'conversas' ? e.leads.filter(espera).length : 0; return `<button data-a="ir" data-id="${k}"${U.tela === k ? ' aria-current="page"' : ''}>${ic(k)}<span>${t}</span>${n ? `<b>${n}</b>` : ''}</button>`; }).join('');
  $('#empresa').innerHTML = opc(D.empresas.map(x => [x.id, x.nome]), D.atual) + (papel() === 'euforia' ? '<option value="+">Cadastrar cliente…</option>' : '');
  const on = e.ligado.instagram || e.ligado.whatsapp; $('#geral').setAttribute('aria-checked', on); $('#geral span').textContent = on ? 'Assistente ligado' : 'Assistente desligado'; $('#geral').disabled = papel() === 'atendente';
  const igual = tela.dataset.t === U.tela + D.atual; tela.className = U.tela === 'conversas' ? 'cheia' : ''; tela.dataset.t = U.tela + D.atual;
  tela.innerHTML = TELA[U.tela](e); tela.scrollTop = igual ? rol : 0; if (igual && fx) { const x = $('.funil'); if (x) x.scrollLeft = fx; }
  document.querySelectorAll('[data-fim]').forEach(x => x.scrollTop = x.scrollHeight);
  if (fid) { const n = document.getElementById(fid); if (n && !n.disabled) { n.focus(); try { n.setSelectionRange(sel, sel); } catch (_) {} } }
}
function ir(t) { if (CRM_API) Servidor.saiu(); U.tela = t; U.ficha = false; if (location.hash !== '#' + t) history.replaceState(null, '', '#' + t); pintar(); }
function janela(html, ok) {
  const d = $('#janela'); d.innerHTML = `<form method="dialog">${html}<div class="r"><button class="bt" type="button" data-a="fechar">Cancelar</button><button class="bt pri">Salvar</button></div></form>`;
  $('form', d).onsubmit = ev => { ev.preventDefault(); const v = Object.fromEntries(new FormData(ev.target)); const erro = ok(v); if (erro) avisar(erro); else d.close(); }; d.showModal();
}
const lista = t => t.split('\n').map(x => x.trim()).filter(Boolean), pinta = () => { salvar(); pintar(); };

const A = {
  ir: id => ir(id), voltar: () => { U.aberta = false; pintar(); }, ficha: () => { U.ficha = !U.ficha; pintar(); }, filtro: id => { U.filtro = id; pintar(); }, fechar: () => $('#janela').close(),
  abrir: id => { U.lead = id; U.aberta = true; ir('conversas'); },
  desfazer: () => { if (antes) { if (CRM_API) Servidor.desfazer(antes); else D = JSON.parse(antes); antes = null; $('#aviso').hidden = true; pinta(); } },
  assumir: () => { const l = aberta(); mudar('Você assumiu a conversa', () => { l.quem = 'pessoa'; l.motivo = 'equipe assumiu'; Robo.nota(l, 'A equipe assumiu a conversa'); }); },
  devolver: () => { const l = aberta(); mudar('O assistente voltou para a conversa', () => { l.quem = 'robo'; l.motivo = ''; Robo.nota(l, 'A conversa voltou para o assistente'); }); },
  geral: () => { const e = E(), on = !(e.ligado.instagram || e.ligado.whatsapp), tem = k => (e.redes[k] || {}).situacao === 'conectada'; if (on && !tem('instagram') && !tem('whatsapp')) return avisar('Conecte o Instagram ou o WhatsApp antes de ligar.'); mudar(on ? 'Assistente ligado' : 'Assistente desligado. As mensagens ficam para a equipe.', () => { e.ligado = { instagram: on && tem('instagram'), whatsapp: on && tem('whatsapp') }; }); },
  ligar: id => { const e = E(), on = !e.ligado[id]; if (on && (e.redes[id] || {}).situacao !== 'conectada') return avisar('Conecte ' + (id === 'instagram' ? 'o Instagram' : 'o WhatsApp') + ' antes de ligar.'); mudar(on ? 'Ligado' : 'Desligado', () => { e.ligado[id] = on; }); },
  regra: id => { const r = E().regras.find(x => x.id === id); r.ativa = !r.ativa; pinta(); },
  gatilho: id => { U.gatilho = id; U.recado = ''; pintar(); }, reteste: () => { delete E().teste; U.recado = ''; pinta(); },
  bloquear: t => { const e = E(); mudar('Horário bloqueado', () => e.reunioes.push({ id: novoId(), inicio: +t, fim: +t + e.agenda.duracao * 6e4 })); },
  livrar: id => { const e = E(); mudar('Horário livre de novo', () => { e.reunioes = e.reunioes.filter(r => r.id !== id); }); },
  reuniao: id => A.abrir(E().reunioes.find(r => r.id === id).lead),
  conectei: id => id === 'whatsapp' && E().redes.whatsapp.caminho !== 'oficial' && !E().redes.whatsapp.numeroNovo ? A.rede(id) : mudar('Conexão confirmada', () => { Object.assign(E().redes[id], { situacao: 'conectada', conferidaEm: Date.now() }); }),
  novo: () => janela(`<h2>Novo contato</h2><label>Nome<input name="nome" id="n-nome" required></label><div class="pares"><label>WhatsApp<input name="tel" id="n-tel" inputmode="tel"></label><label>Valor do negócio (R$)<input name="valor" id="n-valor" inputmode="numeric"></label></div><label>O que a pessoa quer<input name="resumo" id="n-resumo"></label>`, v => { mudar('Contato criado', () => E().leads.unshift({ id: novoId(), nome: v.nome.trim(), arroba: '', tel: v.tel, valor: numero(v.valor), resumo: v.resumo, nota: 0, etapa: 'novo', quem: 'pessoa', motivo: '', origem: { gatilho: 'whatsapp_mensagem', conteudo: 'Cadastrado pela equipe' }, canal: 'whatsapp', etiquetas: [], msgs: [], criado: Date.now(), ultimaDoContato: 0, lembretes: 0, saiu: false })); }),
  palavra: () => janela('<h2>Palavra de convite</h2><p class="sub">Use no fim do vídeo e na legenda: “comente a palavra que eu te chamo”.</p><label>Palavra<input name="palavra" id="p-palavra" required maxlength="20"></label><label>Resposta no post<input name="publica" id="p-publica" value="Te chamei no direct!"></label><label>Primeira mensagem no direct<textarea name="abertura" id="p-abertura" required></textarea></label>', v => { const w = v.palavra.trim(); if (!w || /\s/.test(w)) return 'Use uma palavra só.'; if (E().regras.some(r => r.palavras.some(p => CRMRegras.semAcento(p) === CRMRegras.semAcento(w)))) return 'Esta palavra já existe.'; mudar('Palavra criada', () => E().regras.unshift({ id: novoId(), nome: 'Palavra ' + w.toUpperCase(), gatilho: 'comentario', palavras: [w.toLowerCase()], ativa: true, publica: v.publica, abertura: v.abertura })); }),
  // O WhatsApp começa pela ligação comum. Ela pode cair, por isso o número é novo e não é o pessoal do cliente.
  rede: k => { const zap = k === 'whatsapp'; const n = REDES.find(r => r[0] === k), r = E().redes[k] || { conta: '', caminho: k === 'whatsapp' || k === 'blog' ? 'servidor' : 'robo_pc', situacao: 'falta_cliente' }; janela(`<h2>${n[1]}</h2><p class="sub">${n[3]}</p><label>Conta<input name="conta" id="rd-conta" required placeholder="${n[4]}" value="${esc(r.conta)}"></label><label>${zap ? "Tipo de ligação" : "Quem faz o trabalho"}<select name="caminho" id="rd-caminho">${opc(zap ? [['servidor', 'Ligação comum (padrão)'], ['oficial', 'Ligação oficial (custo por mensagem, já no valor do plano)']] : Object.entries(CAMINHO), r.caminho)}</select></label>${zap ? `<label class="marca"><input type="checkbox" name="numeroNovo"${r.numeroNovo ? ' checked' : ''}>É um número novo, só para o atendimento</label><p class="sub">Na ligação comum o número pode cair e precisar entrar de novo. Nunca use o número pessoal do cliente.</p>` : ''}<label>Situação<select name="situacao" id="rd-situacao">${opc(['conectada', 'falta_cliente', 'falta_euforia'].concat(['tentando', 'caiu'].filter(x => x === r.situacao)).map(a => [a, SITU[a][0]]), r.situacao)}</select></label>`, v => { if (zap) { v.numeroNovo = !!v.numeroNovo; if (v.situacao === 'conectada' && v.caminho !== 'oficial' && !v.numeroNovo) return 'Para conectar, use um número novo, só para o atendimento.'; } mudar(n[1] + ' salvo', () => { E().redes[k] = { ...E().redes[k], ...v }; }); }); },
  agenda: () => { const g = E().agenda, N = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']; janela(`<h2>Horários de reunião</h2><div class="filtros" style="flex-wrap:wrap">${[1, 2, 3, 4, 5, 6].map(d => `<label style="display:flex;align-items:center;min-height:44px"><input type="checkbox" style="width:20px;height:20px" name="d${d}"${g.dias.includes(d) ? ' checked' : ''}>${N[d]}</label>`).join('')}</div><div class="pares">${[0, 1].map(i => `<label>${i ? 'Tarde' : 'Manhã'}, início<input type="time" name="a${i}" value="${(g.blocos[i] || [''])[0]}"></label><label>${i ? 'Tarde' : 'Manhã'}, fim<input type="time" name="b${i}" value="${(g.blocos[i] || ['', ''])[1]}"></label>`).join('')}</div><label>Duração em minutos<input name="duracao" type="number" min="15" max="120" step="5" value="${g.duracao}"></label>`, v => { const dias = [1, 2, 3, 4, 5, 6].filter(d => v['d' + d]), blocos = [0, 1].map(i => [v['a' + i], v['b' + i]]).filter(b => b[0] && b[1]); if (!dias.length || !blocos.length || blocos.some(b => b[0] >= b[1])) return 'Confira os dias e os horários.'; mudar('Agenda salva', () => { Object.assign(E().agenda, { dias, blocos, duracao: +v.duracao }); E().agendaConferida = true; }); }); }
};
const numero = v => parseInt(String(v).replace(/,\d{1,2}$/, '').replace(/\D/g, '')) || 0;
const aberta = () => L(U.lead) || L($('.item[aria-current=true]')?.dataset.id);
function etapa(id, k) { const l = L(id); if (l && l.etapa !== k) mudar(l.nome + ' foi para ' + ETAPAS.find(x => x[0] === k)[1], () => { l.etapa = k; if (k === 'ganho') l.ganhoEm = Date.now(); }); }

document.addEventListener('click', ev => { const b = ev.target.closest('[data-a]'); if (b) A[b.dataset.a]?.(b.dataset.id); });
document.addEventListener('change', ev => { const t = ev.target;
  if (t.id === 'empresa') { if (t.value === '+') { t.value = D.atual; return novaEmpresa(); } D.atual = t.value; Object.assign(U, { lead: null, aberta: false, busca: '' }); pinta(); }
  if (t.dataset.m === 'etapa') etapa(t.dataset.id, t.value);
  if (t.dataset.m === 'etiquetas') { const l = L(t.dataset.id); mudar('Etiquetas salvas', () => { l.etiquetas = [...new Set(t.value.split(',').map(x => x.trim()).filter(Boolean))]; }); }
  if (t.dataset.m === 'valor') { const l = L(t.dataset.id); mudar('Valor salvo', () => { l.valor = numero(t.value); }); } });
document.addEventListener('input', ev => { if (ev.target.id === 'busca') { U.busca = ev.target.value; pintar(); } if (ev.target.id === 'msg') { const l = aberta(); if (l) rasc[l.id] = ev.target.value; } });
document.addEventListener('keydown', ev => { if (ev.target.id === 'msg' && ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); $('#enviar').requestSubmit(); } });
document.addEventListener('submit', async ev => { const id = ev.target.id; if (!['enviar', 'testar', 'disparar', 'ensinar'].includes(id)) return; ev.preventDefault(); const e = E();
  if (id === 'enviar') { const l = aberta(), t = $('#msg').value.trim(); if (!t) return; if (l.quem !== 'pessoa') { l.quem = 'pessoa'; l.motivo = 'equipe assumiu'; } Robo.fala(l, 'pessoa', t); U.lead = l.id; delete rasc[l.id]; $('#msg').value = ''; pinta(); }
  if (id === 'testar') { const t = $('#tmsg').value.trim(); if (!t) return; $('#tmsg').value = ''; await Robo.ouvir(e, e.teste, t, pinta); if (e.teste && ['reuniao', 'perdido'].includes(e.teste.etapa) || e.teste?.quem === 'pessoa') e.testado = true; pinta(); $('#tmsg')?.focus(); }
  if (id === 'disparar') { const g = CRMRegras.GATILHOS[U.gatilho], t = $('#tini').value.trim(); if (g.via === 'oficial' && !t) return; const lig = e.ligado; e.ligado = { instagram: true, whatsapp: true }; const r = await Robo.evento(e, { gatilho: U.gatilho, texto: t, nome: 'Seguidor de teste', arroba: '@teste', teste: true }, pinta); e.ligado = lig; U.recado = r.motivo || ''; pinta(); }
  if (id === 'ensinar') { const v = Object.fromEntries(new FormData(ev.target)); mudar('Assistente atualizado', () => Object.assign(e.robo, v, { qualificar: lista(v.qualificar), lembretes: lista(v.lembretes).slice(0, 2), respostas: lista(v.respostas).map(x => { const [p, ...r] = x.split('='); return { p: p.trim(), r: r.join('=').trim() }; }).filter(x => x.r) })); } });
document.addEventListener('dragstart', ev => { const c = ev.target.closest?.('[data-lead]'); if (c) ev.dataTransfer.setData('text/plain', c.dataset.lead); });
document.addEventListener('dragover', ev => { const c = ev.target.closest?.('[data-etapa]'); document.querySelectorAll('.alvo').forEach(x => x !== c && x.classList.remove('alvo')); if (c) { ev.preventDefault(); c.classList.add('alvo'); } });
document.addEventListener('drop', ev => { const c = ev.target.closest?.('[data-etapa]'); if (c) { ev.preventDefault(); c.classList.remove('alvo'); etapa(ev.dataTransfer.getData('text/plain'), c.dataset.etapa); } });
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (D.empresas.length && TELA[h] && h !== U.tela) ir(h); });
