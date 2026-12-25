// Horários livres para a reunião. Recife não tem horário de verão: UTC-3 o ano todo.
(function (raiz) {
  const MIN = 60e3, FUSO = -3 * 3600e3;
  const local = ms => new Date(ms + FUSO); // ler sempre com getUTC*
  const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const dois = n => String(n).padStart(2, '0');

  function rotulo(ms) {
    const d = local(ms);
    return SEMANA[d.getUTCDay()] + ', ' + dois(d.getUTCDate()) + '/' + dois(d.getUTCMonth() + 1) + ' às ' + dois(d.getUTCHours()) + 'h' + (d.getUTCMinutes() ? dois(d.getUTCMinutes()) : '');
  }

  /** Feriado nacional. Carnaval e feriados da cidade entram em cfg.bloqueios. */
  function feriado(iso) {
    if (['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'].includes(iso.slice(5))) return true;
    const a = +iso.slice(0, 4), g = a % 19, c = Math.floor(a / 100), h = (c - Math.floor(c / 4) - Math.floor((8 * c + 13) / 25) + 19 * g + 15) % 30;
    const i = h - Math.floor(h / 28) * (1 - Math.floor(29 / (h + 1)) * Math.floor((21 - g) / 11));
    const l = i - (a + Math.floor(a / 4) + i + 2 - c + Math.floor(c / 4)) % 7, m = 3 + Math.floor((l + 40) / 44);
    const pascoa = Date.UTC(a, m - 1, l + 28 - 31 * Math.floor(m / 4));
    return new Date(pascoa - 2 * 86400e3).toISOString().slice(0, 10) === iso;
  }

  /** cfg: {dias:[1..5], blocos:[['09:00','12:00']], duracao, antecedenciaMin, folga, bloqueios:['AAAA-MM-DD']} */
  function livres(cfg, ocupados, agora, quantos) {
    const out = [], base = local(agora);
    const zero = Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()) - FUSO;
    const min = agora + (cfg.antecedenciaMin || 0) * MIN, passo = (cfg.duracao + (cfg.folga || 0)) * MIN;
    for (let d = 0; d < 30 && out.length < quantos; d++) {
      const dia = zero + d * 86400e3, l = local(dia);
      if (l.getUTCDay() === 0 || !cfg.dias.includes(l.getUTCDay())) continue;
      const iso = l.toISOString().slice(0, 10);
      if (feriado(iso) || (cfg.bloqueios || []).includes(iso)) continue;
      for (const [a, b] of cfg.blocos) {
        const ms = h => { const [x, y] = h.split(':').map(Number); return dia + (x * 60 + y) * MIN; };
        for (let t = ms(a); t + cfg.duracao * MIN <= ms(b) && out.length < quantos; t += passo) {
          const fim = t + cfg.duracao * MIN;
          if (t >= min && !ocupados.some(o => t < o.fim && fim > o.inicio)) out.push(t);
        }
      }
    }
    return out;
  }

  /** Espalha as opções: no máximo uma de manhã e uma à tarde por dia. */
  function oferecer(cfg, ocupados, agora, quantos) {
    const visto = new Set();
    return livres(cfg, ocupados, agora, 400).filter(t => {
      const d = local(t), k = d.toISOString().slice(0, 10) + (d.getUTCHours() < 12 ? 'm' : 't');
      return visto.has(k) ? false : visto.add(k);
    }).slice(0, quantos);
  }

  const api = { feriado, livres, oferecer, rotulo, local };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  raiz.CRMAgenda = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
