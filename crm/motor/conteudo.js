// Uma gravação vira peças para todas as redes, com dia, hora e convite certo.
(function (raiz) {
  const DIA = 86400e3, FUSO = 3 * 3600e3; // Recife = UTC-3
  // dia = quantos dias de postagem depois do início (domingo não conta)
  const FIXAS = [
    ['youtube', 'Vídeo longo', 0, 18], ['blog', 'Artigo', 1, 9], ['linkedin', 'Texto', 1, 8],
    ['instagram', 'Carrossel', 2, 12], ['linkedin', 'Vídeo curto', 3, 8]];
  const CORTES = [['instagram', 'Reels', 12], ['tiktok', 'Corte', 17], ['youtube', 'Short', 11]];

  /** Dia de postagem número n a partir de AAAA-MM-DD, pulando domingos. */
  function diaUtil(inicio, n) {
    let t = Date.parse(inicio + 'T00:00:00Z');
    for (;;) { if (new Date(t).getUTCDay() !== 0 && n-- === 0) return t + FUSO; t += DIA; }
  }

  /** p: {gravacao, inicio:'AAAA-MM-DD', cortes, redes:['instagram',…]} */
  function distribuir(p) {
    const pecas = [], por = (rede, formato, dia, hora, titulo) => { if (p.redes.includes(rede)) pecas.push({ rede, formato, titulo, gravacao: p.gravacao, em: diaUtil(p.inicio, dia) + hora * 3600e3 }); };
    FIXAS.forEach(([r, f, d, h]) => por(r, f, d, h, p.gravacao));
    // o corte n sai no mesmo dia nas três redes; o primeiro espera o vídeo longo ir ao ar
    for (let i = 0; i < p.cortes; i++) CORTES.forEach(([r, f, h]) => por(r, f, i + 1, h, p.gravacao + ' (corte ' + (i + 1) + ')'));
    return pecas.sort((a, b) => a.em - b.em);
  }

  /** Frase que leva a pessoa para a conversa. Fora do Instagram, o convite manda para o Instagram. */
  function convite(rede, palavra, perfil) {
    if (!palavra) return '';
    const w = palavra.toUpperCase();
    return rede === 'instagram' ? 'Comente ' + w + ' que eu te chamo no direct.'
      : perfil ? 'Vá ao Instagram ' + perfil + ' e comente ' + w + ' no último post.' : '';
  }

  const PASSOS = ['producao', 'aprovar', 'programado', 'no_ar'];
  /** Próxima situação da peça, ou o motivo de ela não poder andar. */
  function avancar(peca, rede, agora) {
    const i = PASSOS.indexOf(peca.situacao);
    if (i < 0 || i === 3) return { pode: false, motivo: 'Esta peça já está no ar.' };
    if (i >= 1 && (!rede || rede.situacao !== 'conectada')) return { pode: false, motivo: 'Conecte a rede antes de programar.' };
    if (i === 1 && peca.em < agora) return { pode: false, motivo: 'O horário já passou. Escolha outro.' };
    return { pode: true, situacao: PASSOS[i + 1] };
  }

  const api = { distribuir, convite, avancar, diaUtil, PASSOS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  raiz.CRMConteudo = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
