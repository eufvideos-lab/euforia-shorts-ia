// O robô: recebe um evento, decide com as regras e responde com a IA ou com o ensaio pronto.
const Robo = (() => {
  let ia = null;
  const horarios = e => CRMAgenda.oferecer(e.agenda, e.reunioes, Date.now(), 6).map((t, i) => ({ codigo: 'h' + (i + 1), rotulo: CRMAgenda.rotulo(t), inicio: t }));
  const fala = (l, de, texto) => { l.msgs.push({ de, texto, em: Date.now(), canal: l.canal }); };
  const nota = (l, texto) => l.msgs.push({ de: 'sistema', texto, em: Date.now(), canal: l.canal });
  function seguidas(l) { let n = 0; for (const m of [...l.msgs].reverse()) { if (m.de === 'contato') break; if (m.de === 'robo') n++; } return n; }
  function pode(e, l, extra) {
    const w = e.redes.whatsapp, c = e.redes[l.canal];
    if (!l.teste && c && c.situacao === 'caiu') return { pode: false, motivo: 'A conexão com ' + (l.canal === 'instagram' ? 'o Instagram' : 'o WhatsApp') + ' caiu. As mensagens voltam quando ela voltar.' };
    return CRMRegras.podeEnviar({ canal: l.canal, conexao: w && w.caminho === 'oficial' ? 'oficial' : 'nao_oficial', gatilho: l.origem.gatilho, eventoEm: l.criado, agora: Date.now(),
      ultimaDoContato: l.ultimaDoContato, saiu: l.saiu, humano: l.quem === 'pessoa', seguidas: seguidas(l),
      enviadasHoje: e.leads.reduce((n, x) => n + x.msgs.filter(m => m.de === 'robo' && m.canal === 'whatsapp' && Date.now() - m.em < CRMRegras.DIA).length, 0), ...extra });
  }
  function passar(l, motivo) { l.quem = 'pessoa'; l.motivo = motivo; nota(l, 'O assistente passou a conversa para a equipe: ' + motivo); }

  /** Link do WhatsApp com o código desta pessoa. null quando já está lá ou o número não está conectado. */
  function convidar(e, l) {
    const w = e.redes.whatsapp; if (l.canal !== 'instagram' || !w || w.situacao !== 'conectada') return null;
    if (!l.passe || l.passe.usado || Date.now() > l.passe.vence) l.passe = CRMPassagem.criar(Date.now(), n => crypto.getRandomValues(new Uint32Array(1))[0] % n);
    return CRMPassagem.link(w.conta, l.passe);
  }
  /** A pessoa mandou no WhatsApp a mensagem com o código: é a mesma conversa. */
  function chegouNoWhatsApp(e, l, texto) {
    l.passe.usado = true; l.canal = 'whatsapp'; l.whatsappFalou = true; l.ultimaDoContato = Date.now(); l.lembretes = 0; fala(l, 'contato', texto);
    if (l.quem === 'pessoa' || l.saiu || !e.ligado.whatsapp) return;
    fala(l, 'robo', l.marcada > Date.now() ? 'Achei você! Sua conversa está marcada para ' + CRMAgenda.rotulo(l.marcada) + '. Eu te lembro por aqui.' : 'Achei você! Continuamos por aqui.');
  }
  const LEMBRETES = ['Oi, {nome}! Ficou alguma dúvida?', '{nome}, ainda quer ver isso? Se sim, me diz o melhor horário para você.'];
  const proximo = (e, l) => l.quem === 'robo' && ['novo', 'conversando', 'qualificado'].includes(l.etapa) && e.ligado[l.canal] && l.msgs.filter(m => m.de !== 'sistema').slice(-1)[0]?.de === 'robo'
    ? CRMLembretes.conversa({ ...l, humano: false, ultimaNossa: l.msgs.filter(m => m.de === 'robo').slice(-1)[0].em }) : null;
  /** Manda o que já venceu: lembrete de conversa parada e de reunião. Devolve quantas ações fez. */
  function rodar(e) {
    const agora = Date.now(), nome = l => l.nome.replace(/^Dra?\. /, '').split(' ')[0]; let n = 0; if (!CRMLembretes.horaBoa(agora)) return 0;
    for (const l of e.leads) {
      const t = proximo(e, l); if (!t || t > agora || !pode(e, l).pode) continue;
      const textos = (e.robo.lembretes || []).length ? e.robo.lembretes : LEMBRETES; l.lembretes++; n++;
      if (textos[l.lembretes - 1]) fala(l, 'robo', textos[l.lembretes - 1].replace('{nome}', nome(l)));
    }
    for (const r of e.reunioes) {
      const l = !r.avisada && r.inicio > agora && CRMLembretes.reuniao(r.inicio) <= agora && e.leads.find(x => x.id === r.lead); if (!l) continue;
      r.avisada = true; n++; const via = CRMLembretes.viaReuniao({ ...l, quando: agora });
      if (via === 'equipe') { l.quem = 'pessoa'; l.motivo = 'lembrar da reunião'; nota(l, 'O assistente não pode mais escrever aqui. A equipe precisa lembrar da reunião.'); }
      else if (via !== 'nenhuma') { l.canal = via; fala(l, 'robo', 'Oi, ' + nome(l) + '! Passando para lembrar da nossa conversa: ' + CRMAgenda.rotulo(r.inicio) + '. Posso confirmar?'); }
    }
    return n;
  }

  // Resposta pronta para quando a IA não está ligada. Usa só o que está no cadastro da empresa.
  function ensaio(e, l, hs) {
    const t = CRMRegras.semAcento(l.msgs[l.msgs.length - 1].texto), n = l.msgs.filter(m => m.de === 'contato').length;
    const ofertou = l.msgs.some(m => m.de === 'robo' && hs.some(h => m.texto.includes(h.rotulo)));
    const chave = w => CRMRegras.semAcento(w).split(/[^a-z]+/).filter(x => x.length > 4);
    const faq = e.robo.respostas.find(r => chave(r.p).some(w => t.includes(w)));
    const opc = hs.slice(0, 2).map(h => h.rotulo).join(' ou ');
    let r;
    if (/nao (tenho|quero) (interesse|nada)/.test(t)) r = { acao: 'sem_interesse', mensagens: ['Tudo bem, obrigada por responder!'] };
    else if (l.marcada > Date.now() && !/(remarc|mudar|outro (dia|horario)|nao (vou|posso|consigo))/.test(t)) r = { acao: 'responder', mensagens: ['Combinado! Está marcado para ' + CRMAgenda.rotulo(l.marcada) + '.'] };
    else if (ofertou && !/\bnao\b/.test(t)) {
      const h = hs.find(x => t.includes(CRMRegras.semAcento(x.rotulo.split(',')[0]))) || (/segund[oa] op|a segunda|ultim/.test(t) ? hs[1] : /primeir|pode|sim|bora|fechado|manha/.test(t) ? hs[0] : null);
      r = h ? { acao: 'marcar', horario: h.codigo, mensagens: [] } : { acao: 'responder', mensagens: ['Qual fica melhor para você: ' + opc + '?'] };
    } else if (faq) r = { acao: 'responder', mensagens: [faq.r, 'O que você mais quer resolver agora?'] };
    else if (n >= 3 && hs.length) r = { acao: 'responder', mensagens: ['Faz sentido marcar uma ' + e.robo.reuniao + '. Fica melhor ' + opc + '?'] };
    else r = { acao: 'responder', mensagens: ['Entendi. Me conta: ' + e.robo.qualificar[Math.min(n - 1, e.robo.qualificar.length - 1)] + '?'] };
    return JSON.stringify({ nota: Math.min(9, 2 + n * 2), resumo: '', ...r });
  }

  async function perguntar(e, l, hs) {
    if (!ia) return ensaio(e, l, hs);
    if (CRM_API) return ia(e, l, hs);
    const pedido = CRMCerebro.instrucoes({ ...e.robo, nome: e.nome, oque: e.oque }) + '\n\n---\n' + CRMCerebro.contexto({
      agora: CRMAgenda.rotulo(Date.now()), canal: l.canal === 'instagram' ? 'direct do Instagram' : 'WhatsApp', origem: CRMRegras.GATILHOS[l.origem.gatilho].nome, nome: l.nome,
      marcada: l.marcada > Date.now() ? CRMAgenda.rotulo(l.marcada) : '', horarios: hs, mensagens: l.msgs.filter(m => m.de !== 'sistema') });
    try { return (await ia(pedido, { modelTier: 'default', cache: false })).text; }
    catch (x) { if (CRM_API) avisar(x.message); else if (x && x.code === 'not_granted') ia = null; return ensaio(e, l, hs); }
  }

  function aplicar(e, l, r, hs) {
    if (r.nota) l.nota = r.nota; if (r.resumo) l.resumo = r.resumo;
    if (r.nome && /teste/i.test(l.nome) === false && !l.nome) l.nome = r.nome;
    if (r.whatsapp) l.tel = r.whatsapp;
    r.mensagens.forEach(m => fala(l, 'robo', m));
    if (r.acao === 'marcar') {
      const h = hs.find(x => x.codigo === r.horario);
      if (l.marcada === h.inicio) return;
      const mudou = l.marcada > Date.now(); l.marcada = h.inicio;
      if (mudou) e.reunioes = e.reunioes.filter(r => !(r.lead === l.id && r.inicio > Date.now())); // remarcar libera o horário antigo
      if (!l.teste) e.reunioes.push({ id: 'm' + Date.now(), lead: l.id, inicio: h.inicio, fim: h.inicio + e.agenda.duracao * 60e3, avisada: CRMLembretes.reuniao(h.inicio) <= Date.now() });
      l.etapa = 'reuniao'; fala(l, 'robo', (mudou ? 'Remarcado: ' : 'Marcado: ') + h.rotulo + '.');
      const u = convidar(e, l); if (u) fala(l, 'robo', 'Me chama no WhatsApp para receber o link e o lembrete. É só tocar e enviar a mensagem pronta: ' + u);
      nota(l, (l.teste ? 'No uso real, entraria na agenda: ' : 'Reunião na agenda: ') + h.rotulo);
    } else if (r.acao === 'whatsapp') {
      const u = convidar(e, l); if (u) { fala(l, 'robo', 'Continuo com você no WhatsApp. É só tocar e enviar a mensagem pronta: ' + u); nota(l, 'Convite para o WhatsApp enviado'); }
    } else if (r.acao === 'humano') passar(l, r.motivo || r.resumo || 'assunto para uma pessoa');
    else if (r.acao === 'sem_interesse') l.etapa = 'perdido';
    if (l.etapa === 'novo' && l.msgs.filter(m => m.de === 'contato').length > 1) l.etapa = 'conversando';
    if (l.etapa === 'conversando' && l.nota >= 7) l.etapa = 'qualificado';
  }

  /** Trata uma fala da pessoa. pinta() redesenha enquanto a IA pensa. */
  async function ouvir(e, l, texto, pinta) {
    fala(l, 'contato', texto); l.ultimaDoContato = Date.now(); l.lembretes = 0;
    const t = CRMRegras.triagem(texto);
    if (t.acao === 'sair') { l.saiu = true; nota(l, 'Pediu para não receber mensagens. O assistente não escreve mais.'); return; }
    if (l.quem === 'pessoa') return;
    if (t.acao === 'humano') { fala(l, 'robo', 'Entendi. Já chamei uma pessoa da equipe para falar com você aqui mesmo.'); passar(l, t.motivo); return; }
    await responder(e, l, pinta);
  }
  async function responder(e, l, pinta) {
    if (!e.ligado[l.canal]) { nota(l, 'O assistente está desligado neste canal. A mensagem ficou para a equipe.'); l.quem = 'pessoa'; l.motivo = 'assistente desligado'; return; }
    const p = pode(e, l); if (!p.pode) { nota(l, p.motivo); return; }
    const hs = horarios(e); l.pensando = true; pinta();
    const marca = l.msgs.length, r = CRMCerebro.conferir(await perguntar(e, l, hs), e.robo, hs);
    l.pensando = false;
    // enquanto a IA pensava alguém assumiu ou a pessoa escreveu de novo: não envia resposta velha
    if (l.quem === 'pessoa' || l.saiu || l.msgs.length !== marca) return;
    aplicar(e, l, r, hs);
  }

  /** Evento novo de uma rede. Devolve o contato criado, ou null quando não dá para agir. */
  async function evento(e, ev, pinta) {
    const g = CRMRegras.GATILHOS[ev.gatilho];
    const l = { id: 'l' + Date.now(), nome: ev.nome, arroba: ev.arroba || '', tel: '', origem: { gatilho: ev.gatilho, conteudo: ev.conteudo || 'Teste' }, etapa: 'novo', valor: 0, nota: 0, resumo: '', quem: 'robo', motivo: '', etiquetas: [], teste: !!ev.teste, lembretes: 0, saiu: false, canal: g.canal, criado: Date.now(), msgs: [], ultimaDoContato: 0 };
    if (g.via !== 'oficial') return { lead: null, motivo: pode(e, l).motivo };
    const r = CRMRegras.escolherRegra({ gatilho: ev.gatilho, texto: ev.texto }, e.regras);
    if (!r) return { lead: null, motivo: ev.gatilho === 'comentario' ? 'Nenhuma palavra combinada neste comentário. O assistente não responde.' : 'Esta regra está desligada.' };
    if (l.teste) e.teste = l; else e.leads.unshift(l);
    if (ev.gatilho === 'comentario') {
      fala(l, 'contato', ev.texto); if (r.publica) nota(l, 'Resposta no post: ' + r.publica);
      if (!e.ligado.instagram) await responder(e, l, pinta); else if (pode(e, l).pode) fala(l, 'robo', r.abertura);
    } else if (r.abertura && e.ligado[l.canal]) { fala(l, 'contato', ev.texto); l.ultimaDoContato = Date.now(); fala(l, 'robo', r.abertura); }
    else await ouvir(e, l, ev.texto, pinta);
    return { lead: l };
  }
  return { ligarIA: f => { ia = f; }, comIA: () => !!ia, ouvir, evento, chegouNoWhatsApp, rodar, proximo, LEMBRETES, pode, fala, nota, horarios };
})();
