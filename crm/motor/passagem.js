// Passagem do Instagram para o WhatsApp sem perder a conversa.
// O link leva um código; quando a pessoa manda a mensagem pronta, o CRM sabe de quem é.
(function (raiz) {
  const LETRAS = 'ACDEFGHJKLMNPQRTUVWXY34679', TAMANHO = 6, VALE = 7 * 86400e3; // sem letras que se confundem
  /** sorteio: função que devolve um inteiro de 0 a n-1. No servidor, usar crypto.randomInt. */
  function criar(agora, sorteio) {
    let c = ''; while (c.length < TAMANHO) c += LETRAS[sorteio(LETRAS.length)];
    return { codigo: c, vence: agora + VALE, usado: false };
  }
  /** Número do WhatsApp só com dígitos e com o 55. null quando não parece um número do Brasil. */
  function numero(texto) {
    let n = String(texto || '').replace(/\D/g, '').replace(/^0+/, '');
    if (n.length === 10 || n.length === 11) n = '55' + n;
    return /^55[1-9]\d{9,10}$/.test(n) ? n : null;
  }
  function link(whatsapp, passe) {
    const n = numero(whatsapp);
    return n && 'https://wa.me/' + n + '?text=' + encodeURIComponent('Oi, vim do Instagram. Código ' + passe.codigo);
  }
  /** Acha de quem é o código de uma mensagem. Serve uma vez só e vence em 7 dias. */
  function achar(texto, contatos, agora) {
    const m = String(texto || '').toUpperCase().match(new RegExp('C[OÓ]DIGO\\W*([' + LETRAS + ']{' + TAMANHO + '})\\b'));
    return (m && contatos.find(c => c.passe && c.passe.codigo === m[1] && !c.passe.usado && agora < c.passe.vence)) || null;
  }
  const api = { criar, numero, link, achar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  raiz.CRMPassagem = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
