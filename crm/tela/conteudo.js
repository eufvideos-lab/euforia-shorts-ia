// Tela Conteúdo: da gravação às peças de cada rede.
const PECA = { producao: ['Em produção', ''], aprovar: ['Falta aprovar', 'q'], programado: ['Programado', 'ok'], no_ar: ['No ar', 'ok'] };
const ANDAR = { producao: 'Mandar para aprovação', aprovar: 'Aprovar e programar', programado: 'Marcar como no ar' };
const nomeRede = k => REDES.find(r => r[0] === k)[1];
const isoLocal = ms => CRMAgenda.local(ms).toISOString();
const deLocal = v => Date.parse(v + ':00Z') + 3 * 3600e3; // campo de data e hora, no horário do Recife
/** Contatos que chegaram por uma gravação. */
const vieram = (e, g) => e.leads.filter(l => CRMRegras.semAcento(l.origem.conteudo).includes(CRMRegras.semAcento(g)));

TELA.conteudo = e => {
  const grav = [...new Set(e.conteudos.map(p => p.gravacao))], g = U.gravacao && grav.includes(U.gravacao) ? U.gravacao : null;
  const ls = e.conteudos.filter(p => (!g || p.gravacao === g) && (!U.soAprovar || p.situacao === 'aprovar')).sort((a, b) => a.em - b.em), dias = {};
  ls.forEach(p => { const k = isoLocal(p.em).slice(0, 10); (dias[k] = dias[k] || []).push(p); });
  const falta = e.conteudos.filter(p => p.situacao === 'aprovar').length, hoje = isoLocal(Date.now()).slice(0, 10), ks = Object.keys(dias).sort();
  const dia = k => `<section><h3>${CRMAgenda.rotulo(dias[k][0].em).split(' às')[0]}${k === hoje ? ' (hoje)' : ''}</h3>${dias[k].map(p => `<button class="lin peca" data-a="peca" data-id="${p.id}"><span class="m">${ic(p.rede)}</span><div><b>${esc(p.formato)}</b><p class="sub">${esc(p.titulo)}${p.sai && !p.sai.startsWith('corte') && p.sai !== 'gravação' ? '. Sai do ' + p.sai : ''}</p></div><time>${isoLocal(p.em).slice(11, 16)}</time><span class="tag ${PECA[p.situacao][1]}">${PECA[p.situacao][0]}</span></button>`).join('')}</section>`;
  const foi = ks.filter(k => k < hoje), vem = ks.filter(k => k >= hoje), atras = foi.flatMap(k => dias[k]).filter(p => p.situacao !== 'no_ar').length;
  const mes = isoLocal(Date.now()).slice(0, 7), vaiPara = ks.filter(k => k.slice(0, 7) >= mes).map(k => k.slice(0, 7))[0] || mes, meta = CRMConteudo.combinado(e.conteudos, vaiPara), nomeMes = new Date(vaiPara + '-15').toLocaleDateString('pt-BR', { month: 'long' });
  return `<div class="cab"><div><h1>Conteúdo</h1><p>Uma gravação vira peças para todas as redes. O convite de cada peça leva a pessoa para o Instagram, onde o assistente continua.</p></div><div class="r"><button class="bt" data-a="gravacao">Nova gravação</button><button class="bt pri" data-a="montarMes">Montar o mês</button></div></div>
  ${grav.length ? `<div class="meta"><b>Combinado de ${nomeMes}</b>${meta.map(m => `<span>${m.nome}: <b>${m.marcadas} de ${m.total}</b> ${m.noAr ? `(${m.noAr} no ar)` : 'marcados'}</span>`).join('')}</div>` : ''}
  ${grav.length ? `<div class="gravs">${grav.map(t => { const ps = e.conteudos.filter(p => p.gravacao === t), n = vieram(e, t).length; return `<button class="carta grav" data-a="filtrarGravacao" data-id="${esc(t)}" aria-pressed="${g === t}"><h2>${esc(t)}</h2><p class="sub">${ps.filter(p => p.situacao === 'no_ar').length} de ${ps.length} peças no ar</p><p><b>${n}</b> ${n === 1 ? 'contato chegou' : 'contatos chegaram'} por aqui</p></button>`; }).join('')}</div>
  <div class="filtros" style="margin:18px 0"><button data-a="soAprovar" aria-pressed="${!!U.soAprovar}">Falta aprovar (${falta})</button>${g ? `<button data-a="filtrarGravacao" data-id="${esc(g)}">Ver todas as gravações</button>` : ''}</div>
  ${foi.length ? `<details class="antes"${atras ? ' open' : ''}><summary>Já passou${atras ? ' (' + atras + (atras === 1 ? ' peça não saiu' : ' peças não saíram') + ')' : ''}</summary><div class="plano">${foi.map(dia).join('')}</div></details>` : ''}<div class="plano">${vem.map(dia).join('') || '<p class="sub">Nada marcado daqui para a frente com este filtro.</p>'}</div>`
    : '<section class="carta"><h2>Nenhuma gravação ainda</h2><p class="sub" style="margin-top:8px">Cadastre a primeira e o calendário das redes sai pronto para aprovar.</p></section>'}`;
};
Object.assign(A, {
  filtrarGravacao: t => { U.gravacao = U.gravacao === t ? null : t; pintar(); },
  soAprovar: () => { U.soAprovar = !U.soAprovar; pintar(); },
  montarMes: () => {
    const e = E(), ws = e.regras.filter(r => r.gatilho === 'comentario').flatMap(r => r.palavras), P = CRMConteudo.PLANO;
    janela(`<h2>Montar o mês</h2><p class="sub">Um vídeo por semana. De cada um saem ${P.cortes} cortes (Reels, TikTok e Shorts), um carrossel (Instagram e LinkedIn) e o roteiro (blog e LinkedIn).</p>
    ${Array.from({ length: P.videos }, (_, i) => `<label>Assunto do vídeo ${i + 1}<input name="a${i}" id="m-a${i}" required maxlength="90"></label>`).join('')}
    <div class="pares"><label>Primeiro vídeo<input type="date" name="inicio" id="m-inicio" required min="${isoLocal(Date.now()).slice(0, 10)}" value="${isoLocal(Date.now() + 7 * 864e5).slice(0, 10)}"></label><label>Palavra de convite<select name="palavra" id="m-palavra">${opc(ws.map(w => [w, w.toUpperCase()]).concat([['', 'Sem convite']]), ws[0] || '')}</select></label></div>`, v => {
      const assuntos = Array.from({ length: P.videos }, (_, i) => v['a' + i].trim());
      if (assuntos.some(a => !a)) return 'Escreva os quatro assuntos.';
      if (new Set(assuntos).size < assuntos.length || assuntos.some(a => e.conteudos.some(p => p.gravacao === a))) return 'Cada vídeo precisa de um assunto diferente dos que já existem.';
      const ps = CRMConteudo.mes({ assuntos, inicio: v.inicio, redes: REDES.map(r => r[0]).filter(k => k !== 'whatsapp') });
      U.gravacao = null; U.soAprovar = false;
      mudar(ps.length + ' peças criadas', () => ps.forEach((p, i) => E().conteudos.push({ id: 'p' + Date.now() + i, palavra: v.palavra, situacao: 'producao', ...p })));
    });
  },
  gravacao: () => {
    const e = E(), ws = e.regras.filter(r => r.gatilho === 'comentario').flatMap(r => r.palavras);
    janela(`<h2>Nova gravação</h2><label>Assunto<input name="gravacao" id="g-assunto" required maxlength="90"></label>
    <div class="pares"><label>Primeiro dia de postagem<input type="date" name="inicio" id="g-inicio" required min="${isoLocal(Date.now()).slice(0, 10)}" value="${isoLocal(Date.now() + 7 * 864e5).slice(0, 10)}"></label><label>Quantos cortes<input type="number" name="cortes" id="g-cortes" min="0" max="12" value="3" required></label></div>
    <label>Palavra de convite<select name="palavra" id="g-palavra">${opc(ws.map(w => [w, w.toUpperCase()]).concat([['', 'Sem convite']]), ws[0] || '')}</select></label>
    <fieldset><legend>Redes</legend>${REDES.filter(r => r[0] !== 'whatsapp').map(r => `<label class="marca"><input type="checkbox" name="r_${r[0]}"${e.redes[r[0]] ? ' checked' : ''}>${r[1]}</label>`).join('')}</fieldset>`, v => {
      const redes = REDES.map(r => r[0]).filter(k => v['r_' + k]), t = v.gravacao.trim();
      if (!t) return 'Escreva o assunto.'; if (!redes.length) return 'Escolha pelo menos uma rede.';
      if (e.conteudos.some(p => p.gravacao === t)) return 'Já existe uma gravação com este assunto.';
      const ps = CRMConteudo.distribuir({ gravacao: t, inicio: v.inicio, cortes: Math.min(12, +v.cortes || 0), redes });
      if (!ps.length) return 'Só com estas redes e sem cortes não sai nenhuma peça.';
      U.gravacao = t; U.soAprovar = false;
      mudar(ps.length + ' peças criadas', () => ps.forEach((p, i) => E().conteudos.push({ id: 'p' + Date.now() + i, palavra: v.palavra, situacao: 'producao', ...p })));
    });
  },
  peca: id => {
    const e = E(), p = e.conteudos.find(x => x.id === id), c = CRMConteudo.convite(p.rede, p.palavra, (e.redes.instagram || {}).conta), an = CRMConteudo.avancar(p, e.redes[p.rede], Date.now());
    janela(`<h2>${esc(p.formato)} no ${nomeRede(p.rede)}</h2><label>Título<input name="titulo" id="pc-titulo" required value="${esc(p.titulo)}"></label><label>Dia e hora<input type="datetime-local" name="em" id="pc-em" required value="${isoLocal(p.em).slice(0, 16)}"${p.situacao === 'no_ar' ? ' readonly' : ''}></label>
    <label>Texto do post<textarea name="texto" id="pc-texto" rows="4">${esc(p.texto == null ? c : p.texto)}</textarea></label>${p.formato === 'Reels' && p.situacao === 'producao' ? `<label class="marca"><input type="checkbox" name="capa"${p.capa ? ' checked' : ''}>A capa está pronta</label>` : ''}${p.situacao === 'no_ar' ? '' : an.pode || p.situacao === 'producao' ? `<label class="marca"><input type="checkbox" name="andar">${ANDAR[p.situacao]}</label>` : `<p class="sub">${esc(an.motivo)}</p>`}`, v => {
      const em = p.situacao === 'no_ar' ? p.em : deLocal(v.em); if (!em) return 'Confira o dia e a hora.';
      const a = v.andar ? CRMConteudo.avancar({ ...p, em, capa: p.capa || !!v.capa }, e.redes[p.rede], Date.now()) : null; if (a && !a.pode) return a.motivo;
      mudar('Peça salva', () => Object.assign(E().conteudos.find(x => x.id === id), { titulo: v.titulo.trim(), em, texto: v.texto, ...(p.formato === 'Reels' && p.situacao === 'producao' && { capa: !!v.capa }) }, a ? { situacao: a.situacao } : {}));
    });
  }
});
