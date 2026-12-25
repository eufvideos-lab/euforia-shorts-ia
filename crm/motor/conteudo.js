// Uma gravação vira peças para todas as redes, com dia, hora e convite certo.
(function (raiz) {
  const DIA = 86400e3, FUSO = 3 * 3600e3; // Recife = UTC-3
  // Ecossistema 360, por mês: 4 vídeos no YouTube; de cada um saem 3 cortes, 1 carrossel e o roteiro.
  const PLANO = { videos: 4, cortes: 3, carrosseis: 1 };
  // dia = quantos dias de postagem depois do início (domingo não conta). O último item diz de onde a peça sai.
  const FIXAS = [
    ['youtube', 'Vídeo longo', 0, 18, 'gravação'], ['blog', 'Artigo', 1, 9, 'roteiro'], ['linkedin', 'Texto', 1, 8, 'roteiro'],
    ['instagram', 'Carrossel', 2, 12, 'carrossel'], ['linkedin', 'Carrossel', 3, 8, 'carrossel']];
  const CORTES = [['instagram', 'Reels', 12], ['tiktok', 'Corte', 17], ['youtube', 'Short', 11]];

  /** Dia de postagem número n a partir de AAAA-MM-DD, pulando domingos. */
  function diaUtil(inicio, n) {
    let t = Date.parse(inicio + 'T00:00:00Z');
    for (;;) { if (new Date(t).getUTCDay() !== 0 && n-- === 0) return t + FUSO; t += DIA; }
  }

  /** p: {gravacao, inicio:'AAAA-MM-DD', cortes, redes:['instagram',…]} */
  function distribuir(p) {
    const pecas = [], por = (rede, formato, dia, hora, titulo, sai) => { if (p.redes.includes(rede)) pecas.push({ rede, formato, titulo, sai, gravacao: p.gravacao, em: diaUtil(p.inicio, dia) + hora * 3600e3 }); };
    FIXAS.forEach(([r, f, d, h, sai]) => por(r, f, d, h, p.gravacao, sai));
    // o corte n sai no mesmo dia nas três redes; o primeiro espera o vídeo longo ir ao ar
    for (let i = 0; i < p.cortes; i++) CORTES.forEach(([r, f, h]) => por(r, f, i + 1, h, p.gravacao + ' (corte ' + (i + 1) + ')', 'corte ' + (i + 1)));
    return pecas.sort((a, b) => a.em - b.em);
  }

  /** O mês inteiro: um vídeo por semana, cada um com as suas peças. p: {assuntos:[…], inicio, redes} */
  const mes = p => p.assuntos.flatMap((gravacao, i) => distribuir({
    gravacao, redes: p.redes, cortes: PLANO.cortes, inicio: new Date(Date.parse(p.inicio + 'T00:00:00Z') + i * 7 * DIA).toISOString().slice(0, 10)
  }));

  /** Quanto do combinado do mês já está no ar. mes: 'AAAA-MM'. */
  function combinado(pecas, mes) {
    const l = pecas.filter(p => new Date(p.em - FUSO).toISOString().slice(0, 7) === mes);
    const linha = (nome, total, rede, formato) => { const x = l.filter(p => p.rede === rede && p.formato === formato); return { nome, total, marcadas: x.length, noAr: x.filter(p => p.situacao === 'no_ar').length }; };
    return [linha('Vídeos no YouTube', PLANO.videos, 'youtube', 'Vídeo longo'), linha('Reels', PLANO.videos * PLANO.cortes, 'instagram', 'Reels'),
      linha('Carrosséis', PLANO.videos * PLANO.carrosseis, 'instagram', 'Carrossel')];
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
    if (i === 0 && peca.formato === 'Reels' && !peca.capa) return { pode: false, motivo: 'Falta a capa do Reels.' };
    if (i >= 1 && (!rede || rede.situacao !== 'conectada')) return { pode: false, motivo: 'Conecte a rede antes de programar.' };
    if (i === 1 && peca.em < agora) return { pode: false, motivo: 'O horário já passou. Escolha outro.' };
    return { pode: true, situacao: PASSOS[i + 1] };
  }

  const api = { PLANO, distribuir, mes, combinado, convite, avancar, diaUtil, PASSOS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  raiz.CRMConteudo = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
