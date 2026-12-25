// Regras do robô: quem pode receber mensagem, por qual caminho e quando.
// Sem rede e sem banco, para rodar igual no servidor, na tela e nos testes.
(function (raiz) {
  const HORA = 3600e3, DIA = 24 * HORA;

  // via: "oficial" = a Meta avisa e deixa responder. "nenhuma" = a Meta não avisa o app.
  // "beta" = só pelo ManyChat, em contas que a própria Meta libera.
  const GATILHOS = {
    comentario:        { nome: 'Comentou no post',          canal: 'instagram', via: 'oficial' },
    direct:            { nome: 'Mandou direct',             canal: 'instagram', via: 'oficial' },
    resposta_story:    { nome: 'Respondeu o story',         canal: 'instagram', via: 'oficial' },
    mencao_story:      { nome: 'Marcou o perfil no story',  canal: 'instagram', via: 'oficial' },
    novo_seguidor:     { nome: 'Começou a seguir',          canal: 'instagram', via: 'beta' },
    curtida:           { nome: 'Curtiu o post',             canal: 'instagram', via: 'nenhuma' },
    curtida_story:     { nome: 'Curtiu o story',            canal: 'instagram', via: 'nenhuma' },
    whatsapp_mensagem: { nome: 'Chamou no WhatsApp',        canal: 'whatsapp',  via: 'oficial' }
  };

  const LIMITES = {
    janela: DIA,                  // Instagram e WhatsApp oficial: 24 h desde a última fala da pessoa
    privada: 7 * DIA,             // resposta privada a comentário: até 7 dias, uma por comentário
    lembretes: [4 * HORA, 22 * HORA], // dois lembretes, os dois dentro das 24 h
    naoOficialDia: 200,           // freio nosso, não é número do WhatsApp; o assistente só responde quem chamou
    seguidasSemResposta: 3
  };

  const sem = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const palavras = s => ' ' + sem(s).replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  const nao = motivo => ({ pode: false, motivo });

  /** Decide se dá para escrever agora. Datas em milissegundos. */
  function podeEnviar(p) {
    const agora = p.agora;
    if (p.saiu) return nao('A pessoa pediu para não receber mensagens.');
    if (p.humano) return nao('Uma pessoa do time assumiu esta conversa.');
    if ((p.seguidas || 0) >= LIMITES.seguidasSemResposta) return nao('Já são 3 mensagens nossas sem resposta.');
    const ultima = p.ultimaDoContato || 0;
    const dentro = ultima && agora - ultima < LIMITES.janela;

    if (p.canal === 'instagram') {
      if (dentro) return { pode: true, modo: 'direct' };
      if (p.gatilho === 'comentario') {
        if (p.privadaEnviada) return nao('Este comentário já recebeu a resposta privada. Agora depende de a pessoa responder.');
        if (agora - p.eventoEm >= LIMITES.privada) return nao('O comentário tem mais de 7 dias.');
        return { pode: true, modo: 'resposta_privada' };
      }
      const g = GATILHOS[p.gatilho];
      if (g && g.via !== 'oficial') return nao('O Instagram não avisa sistemas neste caso. Use um convite para comentar ou responder o story.');
      return nao('Passaram 24 h da última mensagem da pessoa no Instagram.');
    }
    if (p.canal === 'whatsapp') {
      if (p.conexao === 'oficial') return dentro ? { pode: true, modo: 'livre' } : { pode: true, modo: 'modelo_aprovado' };
      if (!ultima) return nao('No WhatsApp não oficial o assistente só fala com quem chamou primeiro.');
      if (!dentro) return nao('No WhatsApp não oficial o assistente não retoma conversa depois de 24 h. Uma pessoa pode retomar.');
      if ((p.enviadasHoje || 0) >= LIMITES.naoOficialDia) return nao('O número chegou ao limite de segurança de hoje.');
      return { pode: true, modo: 'livre' };
    }
    return nao('Canal desconhecido.');
  }

  /** Regra que vale para o evento. Regra de um post específico ganha da regra geral. */
  function escolherRegra(evento, regras) {
    const texto = palavras(evento.texto);
    return regras
      .filter(r => r.ativa && r.gatilho === evento.gatilho)
      .filter(r => !r.post || r.post === evento.post)
      .filter(r => (r.palavras || []).length
        ? r.palavras.some(w => palavras(w).trim() && texto.includes(palavras(w)))
        : r.gatilho !== 'comentario' || !!r.post)
      .sort((a, b) => (b.post ? 1 : 0) - (a.post ? 1 : 0) || (b.palavras || []).length - (a.palavras || []).length)[0] || null;
  }

  /** Assuntos que o robô não resolve: entrega para uma pessoa antes de chamar a IA. */
  const HUMANO = [
    [/\b(advogad|procon|processo judicial|processar|reclame aqui|notificacao extrajudicial|justica)/, 'jurídico'],
    [/\b(reembolso|estorno|devolucao|cancelar|cancelamento|cobranca indevida)/, 'cancelamento ou dinheiro'],
    [/\b(falar com (uma )?(pessoa|humano|atendente|alguem)|atendente humano)/, 'pediu uma pessoa'],
    [/\b(suicid|me matar|tirar minha vida|me machucar)/, 'pessoa em risco'],
    [/\b(pessimo|absurdo|vergonha|enganad|golpe|palhacada)/, 'pessoa irritada']
  ];
  const SAIR = /^(pare|parar|sair|stop|nao quero( mais)?( receber)?( mensagens?)?|me tira da lista|descadastrar)$/;

  function triagem(texto) {
    const t = sem(texto).replace(/[.!?,]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (SAIR.test(t)) return { acao: 'sair' };
    const h = HUMANO.find(([re]) => re.test(t));
    return h ? { acao: 'humano', motivo: h[1] } : { acao: 'robo' };
  }

  /** Próximo lembrete, contado da última fala da pessoa. null = não há mais o que mandar. */
  function proximoLembrete(c) {
    if (c.saiu || c.humano || !c.ultimaDoContato || c.encerrada) return null;
    const i = c.lembretes || 0;
    return i < LIMITES.lembretes.length ? c.ultimaDoContato + LIMITES.lembretes[i] : null;
  }

  const api = { GATILHOS, LIMITES, HORA, DIA, semAcento: sem, podeEnviar, escolherRegra, triagem, proximoLembrete };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  raiz.CRMRegras = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
