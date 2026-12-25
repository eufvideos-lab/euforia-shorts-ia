// Números do mês e lista de implantação de um cliente. Só conta o que está registrado.
(function (raiz) {
  const no = typeof module !== 'undefined' && module.exports, A = no ? require('./agenda.js') : raiz.CRMAgenda;
  const mesDe = ms => A.local(ms).toISOString().slice(0, 7);
  const deFora = ms => { const d = A.local(ms), h = d.getUTCHours(); return h < 8 || h >= 18 || [0, 6].includes(d.getUTCDay()) || A.feriado(d.toISOString().slice(0, 10)); };

  /** mes: 'AAAA-MM', no horário do Recife. */
  function mes(e, mes, agora) {
    const no = ms => ms && mesDe(ms) === mes, novos = e.leads.filter(l => no(l.criado)), ids = new Set(e.leads.map(l => l.id));
    const reunioes = e.reunioes.filter(r => ids.has(r.lead) && no(r.inicio)), ganhos = e.leads.filter(l => l.etapa === 'ganho' && no(l.ganhoEm || l.criado));
    const por = {};
    novos.forEach(l => { const o = por[l.origem.conteudo] = por[l.origem.conteudo] || { nome: l.origem.conteudo, contatos: 0, reunioes: 0, ganhos: 0 }; o.contatos++; if (e.reunioes.some(r => r.lead === l.id)) o.reunioes++; if (l.etapa === 'ganho') o.ganhos++; });
    return {
      contatos: novos.length, responderam: novos.filter(l => l.msgs.filter(m => m.de === 'contato').length > 1).length,
      reunioes: reunioes.length, vieram: reunioes.filter(r => r.veio === true).length, faltaram: reunioes.filter(r => r.veio === false).length,
      ganhos: ganhos.length, valor: ganhos.reduce((n, l) => n + (l.valor || 0), 0),
      foraDoHorario: e.leads.filter(l => l.msgs.some(m => m.de === 'robo' && no(m.em) && deFora(m.em))).length,
      pecas: (e.conteudos || []).filter(p => p.situacao === 'no_ar' && no(p.em)).length,
      origens: Object.values(por).sort((a, b) => b.contatos - a.contatos || b.ganhos - a.ganhos)
    };
  }

  /** O que falta para o cliente começar. quem: de quem depende. */
  function implantacao(e) {
    const r = e.robo, viva = k => !!e.redes[k] && e.redes[k].situacao === 'conectada';
    return [
      ['Conectar o Instagram', viva('instagram'), 'cliente', 'conexoes'],
      ['Separar um número novo só para o atendimento', !!e.redes.whatsapp && (e.redes.whatsapp.caminho === 'oficial' || !!e.redes.whatsapp.numeroNovo), 'cliente', 'conexoes'],
      ['Conectar o WhatsApp', viva('whatsapp'), 'cliente', 'conexoes'],
      ['Conectar as redes de postagem', ['youtube', 'tiktok', 'linkedin', 'blog'].some(k => e.redes[k]) && ['youtube', 'tiktok', 'linkedin', 'blog'].every(k => !e.redes[k] || viva(k)), 'cliente', 'conexoes'],
      ['Explicar que a rede às vezes pede novo acesso', !!e.cienteReconexao, 'euforia', 'conexoes'],
      ['Ensinar a oferta e o que nunca dizer', !!(r.oferta && r.nuncaDizer), 'euforia', 'assistente'],
      ['Responder 3 dúvidas comuns', r.respostas.length >= 3, 'cliente', 'assistente'],
      ['Criar a palavra de convite', e.regras.some(x => x.gatilho === 'comentario' && x.ativa && x.palavras.length), 'euforia', 'assistente'],
      ['Conferir os horários de reunião', !!e.agendaConferida, 'cliente', 'agenda'],
      ['Testar uma conversa até o fim', !!e.testado, 'euforia', 'assistente'],
      ['Aprovar a primeira gravação', (e.conteudos || []).some(p => ['programado', 'no_ar'].includes(p.situacao)), 'cliente', 'conteudo'],
      ['Ligar o assistente', !!(e.ligado.instagram || e.ligado.whatsapp), 'euforia', 'assistente']
    ].map(([nome, feito, quem, tela]) => ({ nome, feito, quem, tela }));
  }
  const api = { mes, mesDe, implantacao, deFora };
  if (no) module.exports = api;
  raiz.CRMResultado = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
