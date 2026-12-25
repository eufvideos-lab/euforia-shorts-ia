// Cadastro guiado: quatro passos curtos e o cliente sai com assistente, agenda e redes prontos para conectar.
const PASSOS_CADASTRO = [
  ['O cliente', () => `<label>Nome<input name="nome" required></label><label>O que faz<input name="oque" required placeholder="Ex.: nutricionista esportiva"></label><label>Para quem é<input name="paraQuem" placeholder="Ex.: corredores amadores"></label>`],
  ['O que ele vende', () => `<label>Oferta e preço <small>O assistente só fala os valores escritos aqui</small><textarea name="oferta" required></textarea></label><label>O que nunca dizer<textarea name="nuncaDizer" rows="2"></textarea></label>`],
  ['O assistente', () => `<div class="pares"><label>Nome do assistente<input name="assistente" required value="Lia"></label><label>Jeito de falar<input name="tom" value="próximo e breve"></label></div><label>Reunião que ele marca<input name="reuniao" required value="conversa de 30 minutos por vídeo"></label><label>Palavra de convite <small>A pessoa comenta e o assistente chama no direct</small><input name="palavra" required maxlength="20" pattern="[^ ]+" title="Use uma palavra só"></label>`],
  ['As redes', () => `<p class="sub">Preencha as que o cliente já tem. As outras podem entrar depois em Conexões.</p>${REDES.map(r => `<label>${r[1]}<input name="rede_${r[0]}" placeholder="${r[4]}"></label>${r[0] === 'whatsapp' ? '<label class="marca"><input type="checkbox" name="numeroNovo">É um número novo, só para o atendimento</label>' : ''}`).join('')}<label class="marca"><input type="checkbox" name="ciente">O cliente já sabe que as redes às vezes pedem para entrar de novo</label>`]];
function novaEmpresa() {
  const v = {}; let i = 0; const d = $('#janela');
  const passo = () => {
    const [t, campos] = PASSOS_CADASTRO[i], fim = i === PASSOS_CADASTRO.length - 1;
    d.innerHTML = `<form method="dialog"><p class="sub">Passo ${i + 1} de ${PASSOS_CADASTRO.length}</p><h2>${t}</h2>${campos()}<div class="r"><button class="bt" type="button" id="cad-volta">${i ? 'Voltar' : 'Cancelar'}</button><button class="bt pri">${fim ? 'Cadastrar cliente' : 'Continuar'}</button></div></form>`;
    const f = $('form', d), guardar = () => Object.assign(v, Object.fromEntries(new FormData(f)));
    Object.entries(v).forEach(([k, x]) => { if (f.elements[k]) f.elements[k].value = x; });
    $('#cad-volta').onclick = () => { guardar(); if (i) { i--; passo(); } else d.close(); };
    f.onsubmit = ev => { ev.preventDefault(); guardar(); if (!fim) { i++; return passo(); } d.close(); criarEmpresa(v); };
    $('input,textarea', f)?.focus();
  };
  passo(); d.showModal();
}
function criarEmpresa(v) {
  mudar('Cliente cadastrado', () => {
    const id = novoId(), w = v.palavra.trim().toLowerCase(), redes = {};
    REDES.forEach(([k]) => { const c = v['rede_' + k].trim(); if (c) redes[k] = { conta: c, caminho: k === 'whatsapp' || k === 'blog' ? 'servidor' : 'robo_pc', situacao: 'falta_cliente', ...(k === 'whatsapp' && { numeroNovo: !!v.numeroNovo }) }; });
    D.empresas.push({ id, novaDaqui: true, nome: v.nome.trim(), oque: v.oque, ligado: { instagram: false, whatsapp: false }, redes, leads: [], reunioes: [], conteudos: [], cienteReconexao: !!v.ciente,
      agenda: { dias: [1, 2, 3, 4, 5], blocos: [['09:00', '12:00'], ['14:00', '17:30']], duracao: 30, antecedenciaMin: 120, folga: 0, bloqueios: [] },
      robo: { assistente: v.assistente, tom: v.tom, reuniao: v.reuniao, oferta: v.oferta, paraQuem: v.paraQuem, nuncaDizer: v.nuncaDizer, respostas: [], qualificar: ['o que você quer resolver', 'para quando precisa'] },
      regras: [{ id: novoId(), nome: 'Palavra ' + w.toUpperCase(), gatilho: 'comentario', palavras: [w], ativa: true, publica: 'Te chamei no direct!', abertura: 'Oi! Vi seu comentário. O que você quer resolver?' },
        ...[['direct', 'Mandou direct'], ['resposta_story', 'Respondeu o story'], ['whatsapp_mensagem', 'Chamou no WhatsApp']].map(([g, n]) => ({ id: novoId(), nome: n, gatilho: g, palavras: [], ativa: true, publica: '', abertura: '' }))] });
    D.atual = id; U.tela = 'conexoes'; U.lead = null;
  });
}
