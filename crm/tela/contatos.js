// Tela Contatos: lista completa, com busca, etiquetas, entrada e saída por planilha.
let baixador = null;
const filtrados = e => { const b = CRMRegras.semAcento(U.buscaC || ''); return e.leads.filter(l => (!U.etiqueta || l.etiquetas.includes(U.etiqueta)) && CRMRegras.semAcento([l.nome, l.arroba, l.tel, l.resumo].join(' ')).includes(b)); };
const etapaNome = k => ETAPAS.find(x => x[0] === k)[1], ultima = l => (l.msgs.slice(-1)[0] || { em: l.criado }).em;
TELA.contatos = e => {
  const ls = filtrados(e).sort((a, b) => ultima(b) - ultima(a)), ts = [...new Set(e.leads.flatMap(l => l.etiquetas))].sort();
  return `<div class="cab"><div><h1>Contatos</h1><p>${e.leads.length} no total. Quem entra por planilha não recebe mensagem automática.</p></div>${baixador ? '<button class="bt" data-a="exportar">Baixar planilha</button>' : ''}<button class="bt" data-a="importar">Trazer planilha</button><button class="bt pri" data-a="novo">Novo contato</button></div>
  <div class="barra"><input id="buscaC" type="search" placeholder="Buscar nome, perfil, telefone ou interesse" aria-label="Buscar contato" value="${esc(U.buscaC || '')}">${ts.length ? `<div class="filtros">${ts.map(t => `<button data-a="etiqueta" data-id="${esc(t)}" aria-pressed="${U.etiqueta === t}">${esc(t)}</button>`).join('')}</div>` : ''}</div>
  ${ls.length ? `<div class="carta rola"><table><thead><tr><th>Nome</th><th>Contato</th><th>O que quer</th><th>Etapa</th><th>Chegou por</th><th>Última conversa</th></tr></thead><tbody>${ls.slice(0, 300).map(l => `<tr><td><button class="lk" data-a="abrir" data-id="${l.id}">${esc(l.nome)}</button>${l.etiquetas.map(t => ` <span class="tag">${esc(t)}</span>`).join('')}</td><td>${esc(l.arroba)}${l.arroba && l.tel ? '<br>' : ''}${esc(l.tel)}</td><td>${esc(l.resumo)}</td><td>${etapaNome(l.etapa)}</td><td>${esc(l.origem.conteudo)}</td><td>${l.msgs.length ? quando(ultima(l)) : 'Nenhuma'}</td></tr>`).join('')}</tbody></table></div>${ls.length > 300 ? '<p class="sub" style="margin-top:12px">Mostrando os 300 mais recentes. Use a busca para achar os outros.</p>' : ''}` : '<p class="sub">Ninguém com esta busca.</p>'}`;
};
Object.assign(A, {
  etiqueta: t => { U.etiqueta = U.etiqueta === t ? null : t; pintar(); },
  exportar: async () => {
    const e = E(), linhas = [['Nome', 'Instagram', 'WhatsApp', 'Interesse', 'Etapa', 'Valor', 'Chegou por', 'Etiquetas']].concat(filtrados(e).map(l => [l.nome, l.arroba.replace(/^@/, ''), l.tel, l.resumo, etapaNome(l.etapa), l.valor || '', l.origem.conteudo, l.etiquetas.join(', ')]));
    try { await baixador.save({ filename: 'contatos-' + e.id + '.csv', data: CRMPlanilha.escrever(linhas) }); } catch (_) { avisar('A planilha não foi baixada.'); }
  },
  importar: () => {
    janela('<h2>Trazer planilha</h2><p class="sub">Escolha um arquivo CSV ou copie as células e cole abaixo. Colunas que o CRM entende: Nome, WhatsApp, Instagram, Interesse e Valor.</p><label>Arquivo CSV<input type="file" id="i-arq" accept=".csv,.txt,text/csv"></label><label>Ou cole aqui<textarea name="texto" id="i-texto" rows="6" required></textarea></label><label>Etiqueta para este grupo<input name="etiqueta" id="i-etiqueta" placeholder="Ex.: evento de março"></label>', v => {
      const r = CRMPlanilha.contatos(v.texto, E().leads, CRMPassagem.numero), t = v.etiqueta.trim(); if (!r.novos.length) return r.repetidos.length ? 'Todos já estavam no CRM.' : 'Não achei nenhum nome.';
      mudar(r.novos.length + (r.novos.length === 1 ? ' contato entrou' : ' contatos entraram') + (r.repetidos.length ? ', ' + r.repetidos.length + (r.repetidos.length === 1 ? ' já existia' : ' já existiam') : '') + (r.ruins.length ? ', ' + r.ruins.length + ' sem nome ficaram de fora' : ''), () => E().leads.push(...r.novos.map((c, i) => ({ id: 'l' + Date.now() + i, nome: c.nome, arroba: c.arroba && '@' + c.arroba.replace(/^@/, ''), tel: c.tel, valor: numero(c.valor), resumo: c.resumo, nota: 0, etapa: 'novo', quem: 'pessoa', motivo: '', origem: { gatilho: 'whatsapp_mensagem', conteudo: 'Planilha' }, canal: 'whatsapp', etiquetas: t ? [t] : [], msgs: [], criado: Date.now(), ultimaDoContato: 0, lembretes: 0, saiu: false }))));
    });
    $('#i-arq').onchange = async ev => { const f = ev.target.files[0]; if (!f) return; const b = await f.arrayBuffer(); let t = new TextDecoder('utf-8').decode(b); if (t.includes('\uFFFD')) t = new TextDecoder('windows-1252').decode(b); $('#i-texto').value = t; };
  },
  veio: id => mudar('Presença anotada', () => { E().reunioes.find(r => r.id === id).veio = true; }),
  faltou: id => mudar('Falta anotada', () => { const r = E().reunioes.find(r => r.id === id), l = L(r.lead); r.veio = false; l.etapa = 'qualificado'; l.quem = 'pessoa'; l.motivo = 'faltou na reunião'; }),
  tocarLink: () => { const e = E(), l = e.teste, lig = e.ligado; e.ligado = { instagram: true, whatsapp: true }; Robo.chegouNoWhatsApp(e, l, 'Oi, vim do Instagram. Código ' + l.passe.codigo); e.ligado = lig; pinta(); }
});
document.addEventListener('input', ev => { if (ev.target.id === 'buscaC') { U.buscaC = ev.target.value; pintar(); } });
