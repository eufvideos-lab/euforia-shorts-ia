// Tela Conexões: situação de cada rede, o que falhou, quem resolve e o que está esperando.
const CORES = { conectada: 'ok', tentando: 'q', caiu: 'mal', falta_cliente: 'q', falta_euforia: 'q' };
const caidas = e => REDES.filter(r => (e.redes[r[0]] || {}).situacao === 'caiu');
const presas = (e, k) => (e.conteudos || []).filter(p => p.rede === k && p.situacao === 'programado');
const faz = { cliente: 'O cliente resolve', euforia: 'A Euforia resolve', sozinho: 'Volta sozinha' };
TELA.conexoes = e => {
  const c = REDES.filter(r => (e.redes[r[0]] || {}).situacao === 'conectada').length;
  const cartao = ([k, t, oque, como]) => {
    const r = e.redes[k], ruim = r && ['tentando', 'caiu'].includes(r.situacao), n = presas(e, k).length, p = r && k !== 'blog' ? [n ? pl(n, 'publicação esperando', 'publicações esperando') : '', ['instagram', 'whatsapp'].includes(k) ? 'mensagens novas ficam para a equipe' : ''].filter(Boolean).join(' e ') : '';
    const v = r && r.situacao === 'conectada' ? CRMConexoes.vencimento(r, Date.now()) : {};
    return `<article class="carta rede${r && r.situacao === 'caiu' ? ' caiu' : ''}"><header><span class="m">${ic(k)}</span><div><h2>${t}</h2><p class="sub">${esc(r ? r.conta : 'Ainda não cadastrado')}</p></div>${r ? `<span class="tag ${CORES[r.situacao]}">${SITU[r.situacao][0]}</span>` : ''}</header>
    ${ruim ? `<div class="falha"><b>${CRMConexoes.FALHAS[r.falha][1]}</b><p class="sub">Desde ${quando(r.caiuEm)}. ${r.situacao === 'tentando' ? 'Nova tentativa às ' + isoLocal(r.tentarEm).slice(11, 16) + '.' : faz[r.quem] + '.'}${p ? ' Nada se perde: ' + p + '.' : ''}</p></div>` : `<p>${oque}</p>${r && r.situacao === 'conectada' ? `<p class="sub">Conferida às ${quando(r.conferidaEm || Date.now())}. Feito por: <b>${CAMINHO[r.caminho]}</b>${v.acao === 'avisar' ? `. <b>A autorização vence em ${v.dias} ${v.dias === 1 ? 'dia' : 'dias'}</b>` : ''}</p>` : `<p class="sub">${como}</p>`}`}
    <div class="r">${CRM_API && r && ['instagram', 'whatsapp'].includes(k) && r.caminho !== (k === 'whatsapp' ? 'oficial' : '') && r.situacao !== 'conectada' ? `<button class="bt pri" data-a="entrarRede" data-id="${k}">${ruim ? 'Entrar de novo' : 'Conectar'}</button>${ruim ? `<button class="bt" data-a="reconectar" data-id="${k}">Tentar agora</button>` : ''}` : ruim ? `<button class="bt pri" data-a="reconectar" data-id="${k}">${r.quem === 'cliente' ? 'Já entrou de novo' : 'Tentar agora'}</button>${r.quem === 'cliente' ? `<button class="bt" data-a="avisoCliente" data-id="${k}">Aviso para o cliente</button>` : ''}` : r && r.situacao !== 'conectada' ? `<button class="bt pri" data-a="conectei" data-id="${k}">Marcar como conectada</button>` : ''}<button class="bt${r ? '' : ' pri'}" data-a="rede" data-id="${k}">${r ? 'Editar' : 'Cadastrar'}</button>${!CRM_API && r && r.situacao === 'conectada' ? `<button class="lk" data-a="queda" data-id="${k}">Simular queda</button>` : ''}</div></article>`;
  };
  return `<div class="cab"><div><h1>Conexões</h1><p>${c} de 6 conectadas. Todas as redes de ${esc(e.nome)} ficam aqui. A senha nunca é digitada nesta tela: quem entra é o próprio cliente.</p></div><button class="bt" data-a="visaoCliente">Como o cliente vê</button></div>
  ${e.cienteReconexao ? '' : '<section class="carta" style="margin-bottom:16px"><h2>Combine isto no onboarding</h2><p style="margin:8px 0;max-width:70ch">De tempos em tempos a rede encerra a sessão e pede para entrar de novo. É normal. Quando acontecer, nós avisamos, o cliente entra outra vez e as publicações guardadas seguem.</p><button class="bt" data-a="ciente">O cliente já sabe</button></section>'}
  <div class="redes">${[...REDES].sort((a, b) => ((e.redes[b[0]] || {}).situacao === 'caiu') - ((e.redes[a[0]] || {}).situacao === 'caiu')).map(cartao).join('')}</div>
  ${(e.quedas || []).length ? `<section class="carta" style="margin-top:16px"><h2>Histórico</h2>${e.quedas.slice(-8).reverse().map(q => `<div class="lin"><div><b>${nomeRede(q.rede)}</b><p class="sub">${esc(q.texto)}</p></div><time>${quando(q.em)}</time></div>`).join('')}</section>` : ''}`;
};
/** Passa o resultado de uma conferência pelo vigia e registra o que mudou. */
function vigiar(e, k, r) {
  const x = CRMConexoes.conferir(e.redes[k], r, Date.now()), c = e.redes[k].caiuEm; e.redes[k] = x.conexao;
  const anota = t => (e.quedas = e.quedas || []).push({ rede: k, em: Date.now(), texto: t });
  if (x.aviso === 'caiu') anota(CRMConexoes.FALHAS[r.falha][1]);
  if (x.aviso === 'voltou') anota('Voltou depois de ' + Math.max(1, Math.round((Date.now() - c) / 6e4)) + ' min. A fila seguiu.');
}
const alertaConexoes = e => caidas(e).map(([k, t]) => `<button class="alerta" data-a="ir" data-id="conexoes"><b>${t} caiu.</b> ${CRMConexoes.FALHAS[e.redes[k].falha][1]}. ${faz[e.redes[k].quem]}.</button>`).join('');
Object.assign(A, {
  ciente: () => mudar('Anotado', () => { E().cienteReconexao = true; }),
  visaoCliente: () => {
    const e = E(), ls = REDES.filter(r => e.redes[r[0]]), precisa = ls.filter(([k]) => { const r = e.redes[k]; return r.situacao === 'falta_cliente' || r.situacao === 'caiu' && r.quem === 'cliente'; }), d = $('#janela');
    d.innerHTML = `<div class="grade"><p class="sub">Página do cliente</p><h2>${precisa.length ? 'Precisamos de você em ' + pl(precisa.length, 'rede', 'redes') : 'Tudo certo com as suas redes'}</h2><div>${ls.map(([k, t]) => { const r = e.redes[k], p = precisa.some(x => x[0] === k); return `<div class="lin"><span>${ic(k)}</span><div><b>${t}</b><p class="sub">${p ? (r.situacao === 'caiu' ? 'A rede pediu para você entrar de novo' : 'Falta você entrar na conta') : r.situacao === 'conectada' ? 'Funcionando' : 'Estamos cuidando disso'}</p></div>${p ? '<span class="tag q">Entrar</span>' : r.situacao === 'conectada' ? '<span class="tag ok">Certo</span>' : ''}</div>`; }).join('') || '<p class="sub">Nenhuma rede cadastrada.</p>'}</div><p class="sub">De tempos em tempos a rede pede para entrar de novo. É normal, leva poucos minutos e as publicações guardadas seguem depois.</p><div class="r"><button class="bt" data-a="fechar">Fechar</button></div></div>`; d.showModal();
  },
  queda: k => janela(`<h2>Simular queda do ${nomeRede(k)}</h2><p class="sub">Só na prévia, para ver como o CRM reage.</p><label>O que aconteceu<select name="falha" id="q-falha">${opc(Object.entries(CRMConexoes.FALHAS).map(([a, b]) => [a, b[1]]), 'sessao_encerrada')}</select></label>`, v => mudar('Queda simulada', () => vigiar(E(), k, { falha: v.falha }))),
  reconectar: k => CRM_API ? Servidor.conferir(k) : mudar(nomeRede(k) + ' voltou. A fila segue de onde parou.', () => vigiar(E(), k, { ok: true })),
  /** Instagram abre a autorização da própria rede; WhatsApp mostra o QR code até o aparelho ler. */
  entrarRede: async k => {
    const d = $('#janela'), corpo = h => { d.innerHTML = `<div class="grade">${h}<div class="r"><button class="bt" data-a="fechar">Fechar</button></div></div>`; };
    corpo(`<h2>Conectar o ${nomeRede(k)}</h2><p class="sub">Preparando…</p>`); d.showModal();
    try {
      if (k === 'instagram') {
        const { abrir } = await Servidor.conectar(k);
        corpo(`<h2>Conectar o Instagram</h2><p>Quem entra é o dono da conta, na página do próprio Instagram. A conta precisa ser profissional.</p><a class="bt pri" id="ig-abrir" target="_blank" rel="noopener">Entrar agora</a><label>Ou mande este link para o cliente <small>Vale 7 dias</small><textarea id="rel" rows="3" readonly></textarea></label><button class="bt" data-a="copiar">Copiar link</button>`);
        $('#ig-abrir').href = abrir; $('#rel').value = abrir; return;
      }
      for (let i = 0; d.open && i < 60; i++) {
        const r = await Servidor.conectar(k); if (!d.open) return;
        if (r.conectada) { d.close(); avisar('WhatsApp conectado'); return Servidor.atualizar(); }
        if (r.qr) { corpo('<h2>Leia com o WhatsApp do número novo</h2><p class="sub">No aparelho: Aparelhos conectados, Conectar aparelho. O código troca sozinho.</p><img id="qr" alt="QR code do WhatsApp" width="280" height="280" style="background:#fff;padding:12px;border-radius:12px;justify-self:center">'); $('#qr').src = r.qr; }
        await new Promise(z => setTimeout(z, 5000));
      }
      if (d.open) corpo('<h2>O tempo acabou</h2><p>Abra de novo quando estiver com o aparelho na mão.</p>');
    } catch (e) { if (d.open) corpo(`<h2>Ainda não conectou</h2><p>${esc(e.message)}</p>`); }
  },
  avisoCliente: k => {
    const d = $('#janela'), t = `Oi! O ${nomeRede(k)} pediu para você entrar de novo na sua conta. Isso acontece quando a rede encerra a sessão ou a senha muda.\n\nQuando puder, avise por aqui que mandamos o passo a passo. Leva poucos minutos, e as publicações já programadas ficam guardadas até lá.\n\nÉrica, time de suporte, Grupo Euforia`;
    d.innerHTML = '<div class="grade"><h2>Aviso para o cliente</h2><p class="sub">Confira antes de mandar. Nada sai daqui sozinho.</p><textarea id="rel" rows="10" aria-label="Aviso para o cliente"></textarea><div class="r"><button class="bt" data-a="fechar">Fechar</button><button class="bt pri" data-a="copiar">Copiar</button></div></div>'; $('#rel').value = t; d.showModal();
  }
});
