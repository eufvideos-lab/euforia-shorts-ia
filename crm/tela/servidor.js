// Liga as telas ao servidor. Sem endereço (prévia), nada daqui roda e os dados ficam no navegador.
const Servidor = (() => {
  const K = 'euforia-sessao', CADA = 6000, copia = x => JSON.parse(JSON.stringify(x));
  let base = null, marca = null, fila = Promise.resolve(), pendentes = 0, relogio, ensinando = false, foraDoAr = false;
  const sessao = () => { try { return localStorage.getItem(K); } catch (_) { return null; } };
  const sair = () => { location.href = '/entrar?para=crm'; };

  async function pedir(caminho, corpo) {
    let r;
    try { r = await fetch(CRM_API + '/api/' + caminho, { method: 'POST', headers: { authorization: 'Bearer ' + sessao(), 'content-type': 'application/json' }, body: JSON.stringify(corpo) }); }
    catch (_) { throw Object.assign(new Error('Sem conexão com o servidor.'), { rede: true }); }
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) sair();
    if (!r.ok) throw Object.assign(new Error(j.erro || 'Não deu certo agora.'), { codigo: r.status });
    return j;
  }
  /** Troca o que está na tela pelo que está no servidor, sem perder a conversa de teste. */
  function receber(s) {
    if (s.igual) return;
    const antigo = D.empresas.find(e => e.id === s.atual), nova = s.empresa; if (antigo && antigo.teste) nova.teste = antigo.teste;
    marca = s.marca; base = copia(s.empresa); delete base.teste; D.eu = s.eu; D.atual = s.atual;
    D.empresas = s.nomes.map(n => n.id === s.atual ? nova : { ...vazia(), id: n.id, nome: n.nome }); pintar();
  }
  const vazia = () => ({ ligado: {}, redes: {}, leads: [], reunioes: [], conteudos: [], regras: [], quedas: [], agenda: { dias: [], blocos: [], duracao: 30 }, robo: { respostas: [], qualificar: [], assistente: '' }, cienteReconexao: true });
  /** A pessoa está escrevendo num campo que a tela redesenharia? */
  const escrevendo = () => ensinando || $('#janela').open || !!document.activeElement?.closest('[data-m], #testar, #disparar') || E().teste?.pensando;

  const carregar = id => pedir('estado', { empresa: id, marca: id === (base || {}).id ? marca : null });
  async function volta() {
    clearTimeout(relogio);
    if (!pendentes && !document.hidden && !escrevendo()) {
      const antes = marca, atual = D.atual;
      try { const s = await carregar(atual); if (!pendentes && marca === antes && D.atual === atual && !escrevendo()) receber(s); if (foraDoAr) { foraDoAr = false; avisar('Conexão de volta'); } }
      catch (e) { if (e.rede && !foraDoAr) { foraDoAr = true; avisar('Sem conexão com o servidor. Tentando de novo.'); } }
    }
    relogio = setTimeout(volta, CADA);
  }
  /** Coloca um pedido na fila. A tela já mostra a mudança; se o servidor recusar, ela volta ao que vale. */
  function enfileirar(fazer, quieto) {
    pendentes++;
    fila = fila.then(fazer).then(s => { pendentes--; if (s && !pendentes && !$('#janela').open) receber(s); }, async e => {
      pendentes--; marca = null; try { receber(await carregar(base.id)); } catch (_) {}
      avisar(e.rede ? 'Sem conexão. A última mudança não foi salva.' : e.message);
    });
    return fila;
  }
  function salvar() {
    if (!base) return; const e = E();
    if (e.id !== base.id) {
      if (e.novaDaqui) { delete e.novaDaqui; const nova = copia(e); return enfileirar(() => pedir('criar', { nova })); }
      marca = null; return enfileirar(() => pedir('estado', { empresa: e.id }));
    }
    const mudancas = CRMSincronia.diferenca(base, e); if (!mudancas.length) return;
    base = copia(e); delete base.teste; const empresa = e.id;
    enfileirar(() => pedir('mudar', { empresa, mudancas, marca: null }));
  }
  /** O que desfaz a mudança que acabou de ser feita. Mensagem enviada não se desfaz. */
  const inverso = antes => { const a = JSON.parse(antes), x = a.empresas.find(e => e.id === D.atual); return x && a.atual === D.atual ? CRMSincronia.diferenca(E(), x) : []; };
  const desfazer = m => { CRMSincronia.aplicar(E(), m); };
  const conferir = rede => { avisar('Conferindo…'); return enfileirar(() => pedir('conferir', { empresa: D.atual, rede })); };

  const conectar = rede => pedir('entrar', { empresa: D.atual, rede });

  async function abrir() {
    if (!sessao()) return sair();
    document.addEventListener('input', ev => { if (ev.target.closest('#ensinar')) ensinando = true; });
    document.addEventListener('submit', ev => { if (ev.target.id === 'ensinar') ensinando = false; }, true);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) volta(); });
    $('.pe').textContent = '';
    baixador = { save: async ({ filename, data }) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([data], { type: 'text/csv' })), download: filename }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); } };
    const inicio = async () => {
      try { receber(await pedir('estado', {})); }
      catch (e) { $('#tela').innerHTML = `<section class="carta" style="max-width:520px"><h2>${esc(e.message)}</h2><p class="sub" style="margin:10px 0 16px">${e.codigo === 403 ? 'Fale com o time de suporte da Euforia no seu grupo.' : 'Confira a internet e tente de novo.'}</p><button class="bt pri" id="denovo">Tentar de novo</button></section>`; $('#denovo').onclick = inicio; return; }
      Robo.ligarIA(async (e, l, hs) => (await pedir('ensaiar', { empresa: e.id, gatilho: l.origem.gatilho, canal: l.canal, marcada: l.marcada > Date.now() ? CRMAgenda.rotulo(l.marcada) : '', horarios: hs, mensagens: l.msgs.filter(m => m.de !== 'sistema') })).texto);
      pintar(); relogio = setTimeout(volta, CADA);
    };
    await inicio();
  }
  return { abrir, salvar, inverso, desfazer, conferir, conectar, atualizar: () => { marca = null; return enfileirar(() => pedir('estado', { empresa: D.atual })); }, vazia, saiu: () => { ensinando = false; } };
})();
