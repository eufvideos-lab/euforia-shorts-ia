// O que o assistente precisa mandar sozinho agora. Roda de tempos em tempos; chamar duas vezes não repete.
(function (raiz) {
  const no = typeof module !== 'undefined' && module.exports, R = no ? require('./regras.js') : raiz.CRMRegras, A = no ? require('./agenda.js') : raiz.CRMAgenda;
  const ABRE = 8, FECHA = 21; // só escreve entre 8h e 21h
  const horaBoa = ms => { const h = A.local(ms).getUTCHours(); return h >= ABRE && h < FECHA; };

  /** Quando sai o próximo lembrete da conversa parada, ou null. c: ver proximoLembrete, mais canal. */
  function conversa(c) {
    let t = R.proximoLembrete(c); if (!t) return null;
    if (c.ultimaNossa) t = Math.max(t, c.ultimaNossa + 3 * R.HORA); // nunca dois lembretes colados
    const limite = c.ultimaDoContato + R.LIMITES.janela;
    while (!horaBoa(t)) t += 15 * 60e3;
    return t < limite ? t : null; // de manhã já passou das 24 h: não manda
  }
  /** Lembrete da reunião: 3 h antes, ou às 18h da véspera quando a reunião é cedo. */
  function reuniao(inicio) {
    const t = inicio - 3 * R.HORA; if (horaBoa(t)) return t;
    const l = A.local(inicio); return Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate() - 1, 18 + 3);
  }
  /** Como o lembrete da reunião pode sair. Só o WhatsApp de quem já falou com o número é seguro sempre. */
  function viaReuniao(c) {
    if (c.saiu) return 'nenhuma';
    if (c.whatsappFalou) return 'whatsapp';
    if (c.canal === 'instagram' && c.ultimaDoContato && c.quando - c.ultimaDoContato < R.LIMITES.janela) return 'instagram';
    return 'equipe';
  }
  const api = { conversa, reuniao, viaReuniao, horaBoa };
  if (no) module.exports = api;
  raiz.CRMLembretes = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
