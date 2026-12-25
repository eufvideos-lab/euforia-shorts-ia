// O que mudou na tela, em mudanças pequenas. A tela manda só isso ao servidor: duas pessoas mexendo ao mesmo tempo não se apagam.
(function (raiz) {
  const CAMPOS = {
    leads: ['nome', 'arroba', 'tel', 'etapa', 'valor', 'resumo', 'quem', 'etiquetas'],
    reunioes: ['veio'],
    regras: ['nome', 'palavras', 'ativa', 'publica', 'abertura'],
    conteudos: ['titulo', 'em', 'texto', 'capa', 'situacao'],
    redes: ['conta', 'caminho', 'numeroNovo', 'situacao'],
    empresa: ['nome', 'oque', 'ligado', 'agenda', 'robo', 'agendaConferida', 'testado', 'cienteReconexao']
  };
  const LISTAS = ['leads', 'reunioes', 'regras', 'conteudos'];
  const igual = (a, b) => JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
  const mudou = (a, b, campos) => { const c = {}; campos.forEach(k => { if (!igual(a[k], b[k])) c[k] = b[k] == null ? null : b[k]; }); return Object.keys(c).length ? c : null; };

  /** Mudanças que levam a empresa de "a" para "b". Mensagem da equipe vira um pedido de envio. */
  function diferenca(a, b) {
    const m = [], e = mudou(a, b, CAMPOS.empresa); if (e) m.push({ em: 'empresa', campos: e });
    const redes = l => l.redes || {};
    for (const k in redes(b)) { const c = mudou(redes(a)[k] || {}, redes(b)[k], CAMPOS.redes); if (c) m.push({ em: 'redes', id: k, campos: c }); }
    for (const k in redes(a)) if (!redes(b)[k]) m.push({ em: 'redes', id: k, fora: true });
    for (const t of LISTAS) {
      const era = new Map((a[t] || []).map(x => [x.id, x])), sao = new Set();
      for (const x of b[t] || []) {
        sao.add(x.id); const o = era.get(x.id);
        if (!o) { const { msgs, ...novo } = x; m.push({ em: t, id: x.id, novo }); continue; }
        const falas = t === 'leads' ? (x.msgs || []).slice((o.msgs || []).length).filter(f => f.de === 'pessoa') : [];
        const c = mudou(o, x, CAMPOS[t]); if (falas.length && c) delete c.quem; // escrever já assume a conversa
        if (c && Object.keys(c).length) m.push({ em: t, id: x.id, campos: c });
        falas.forEach(f => m.push({ em: 'mensagem', id: x.id, canal: f.canal, texto: f.texto }));
      }
      for (const id of era.keys()) if (!sao.has(id)) m.push({ em: t, id, fora: true });
    }
    return m;
  }

  /** Aplica mudanças numa empresa (usado pelo Desfazer, que não pode voltar o que chegou nesse meio tempo). */
  function aplicar(e, mudancas) {
    for (const x of mudancas) {
      if (x.em === 'empresa') Object.assign(e, x.campos);
      else if (x.em === 'redes') { if (x.fora) delete e.redes[x.id]; else e.redes[x.id] = { ...e.redes[x.id], ...x.campos }; }
      else if (LISTAS.includes(x.em)) {
        const l = e[x.em], i = l.findIndex(o => o.id === x.id);
        if (x.fora) { if (i >= 0) l.splice(i, 1); } else if (x.novo) { if (i < 0) l.push(x.novo); } else if (i >= 0) Object.assign(l[i], x.campos);
      }
    }
    return e;
  }
  const api = { CAMPOS, diferenca, aplicar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  raiz.CRMSincronia = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
