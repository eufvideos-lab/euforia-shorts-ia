// Vigia das conexões: percebe a queda, tenta de novo, avisa quem resolve e segura a fila sem perder nem repetir.
(function (raiz) {
  const MIN = 60e3, DIA = 86400e3;
  const REGRAS = {
    conferirACada: { instagram: 5 * MIN, whatsapp: 2 * MIN, youtube: 30 * MIN, tiktok: 30 * MIN, linkedin: 30 * MIN, blog: 30 * MIN },
    esperas: [1 * MIN, 3 * MIN, 10 * MIN, 30 * MIN], // novas tentativas quando a falha é passageira
    avisos: [15, 7, 3, 1],        // dias antes de a autorização vencer
    renovarAntes: 20 * DIA,       // renova sozinho quando a rede deixa
    passouDaHora: 6 * 60 * MIN    // publicação presa por mais que isso volta para uma pessoa decidir a nova hora
  };
  // cura: "sozinho" = tenta de novo; "cliente" = só o dono da conta resolve; "euforia" = nós resolvemos
  const FALHAS = {
    sem_internet:     ['sozinho', 'A rede não respondeu'],
    rede_fora:        ['sozinho', 'A rede está com problema'],
    limite:           ['sozinho', 'A rede pediu para esperar'],
    sessao_encerrada: ['cliente', 'A conta saiu. É preciso entrar de novo'],
    senha_trocada:    ['cliente', 'A senha mudou. É preciso entrar de novo'],
    permissao:        ['cliente', 'A permissão foi retirada'],
    confirmacao:      ['cliente', 'A rede pediu uma confirmação de segurança'],
    vencida:          ['cliente', 'A autorização venceu'],
    bloqueada:        ['euforia', 'A rede limitou esta conta'],
    outra_conta:      ['euforia', 'Entrou uma conta diferente da cadastrada'],
    desconhecida:     ['euforia', 'Falha que ainda não conhecemos']
  };

  /** Guarda o resultado de uma conferência. Devolve a conexão nova e o que avisar: 'caiu', 'voltou' ou null. */
  function conferir(c, r, agora) {
    const antes = c.situacao, n = { ...c, conferidaEm: agora };
    if (r.ok) {
      const voltou = antes === 'caiu' ? 'voltou' : null;
      return { conexao: { ...n, situacao: 'conectada', falhas: 0, falha: null, quem: null, tentarEm: null, caiuEm: null, okEm: agora }, aviso: voltou };
    }
    const tipo = FALHAS[r.falha] ? r.falha : 'desconhecida', [cura] = FALHAS[tipo], falhas = (c.falhas || 0) + 1;
    const caiuEm = c.caiuEm || agora;
    if (cura === 'sozinho' && falhas <= REGRAS.esperas.length)
      return { conexao: { ...n, situacao: antes === 'caiu' ? 'caiu' : 'tentando', falhas, falha: tipo, quem: 'sozinho', tentarEm: agora + REGRAS.esperas[falhas - 1], caiuEm }, aviso: null };
    return { conexao: { ...n, situacao: 'caiu', falhas, falha: tipo, quem: cura === 'sozinho' ? 'euforia' : cura, tentarEm: agora + REGRAS.esperas[3], caiuEm }, aviso: antes === 'caiu' ? null : 'caiu' };
  }

  /** O vigia parou? Conexão "conectada" que ninguém confere há 3 rodadas não é confiável. */
  const semNoticia = (c, rede, agora) => c.situacao === 'conectada' && !!c.conferidaEm && agora - c.conferidaEm > 3 * REGRAS.conferirACada[rede];

  /** Autorização com prazo: o que fazer hoje. Cada aviso sai uma vez. */
  function vencimento(c, agora) {
    if (!c.venceEm) return { acao: null };
    const falta = c.venceEm - agora; if (falta <= 0) return { acao: 'vencida' };
    if (c.renovaSozinha && falta <= REGRAS.renovarAntes) return { acao: 'renovar' };
    const d = REGRAS.avisos.filter(x => falta <= x * DIA).pop();
    return d && !(c.avisosDados || []).includes(d) ? { acao: 'avisar', dias: d } : { acao: null };
  }

  /** O que fazer com uma tarefa da fila agora. t: {tipo, situacao, em, enviouSemResposta} */
  function tarefa(t, c, agora) {
    if (['feita', 'cancelada'].includes(t.situacao)) return { acao: 'nada' };
    if (!c || c.situacao !== 'conectada') return { acao: 'esperar', motivo: 'A conexão precisa voltar.' };
    // mandou e a resposta se perdeu: olhar na rede antes, para nunca sair duas vezes
    if (t.enviouSemResposta) return { acao: 'olhar_na_rede' };
    if (t.em > agora) return { acao: 'esperar', motivo: 'Ainda não é a hora.' };
    if (t.tipo === 'publicar' && agora - t.em > REGRAS.passouDaHora) return { acao: 'pessoa', motivo: 'Passou muito da hora. Escolha um novo horário.' };
    return { acao: 'fazer' };
  }

  const api = { REGRAS, FALHAS, conferir, semNoticia, vencimento, tarefa };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  raiz.CRMConexoes = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
