// Dados de exemplo. Pessoas e empresas são fictícias; as datas acompanham o dia de hoje.
function dadosExemplo(agora) {
  const H = 3600e3, D = 24 * H, id = (() => { let n = 0; return p => p + (++n); })();
  const agenda = { dias: [1, 2, 3, 4, 5], blocos: [['09:00', '12:00'], ['14:00', '17:30']], duracao: 30, antecedenciaMin: 120, folga: 0, bloqueios: [] };
  const lead = (nome, arroba, gatilho, conteudo, etapa, valor, nota, resumo, quem, horas, falas, extra) => {
    const l = { id: id('l'), nome, arroba, tel: '', origem: { gatilho, conteudo }, etapa, valor, nota, resumo, quem, motivo: '', etiquetas: [], lembretes: 0, saiu: false,
      canal: gatilho === 'whatsapp_mensagem' ? 'whatsapp' : 'instagram', criado: agora - horas * H, ...extra };
    const passo = falas.length > 1 ? Math.min(6 * 60e3, horas * H / falas.length / 2) : 0;
    l.msgs = falas.map(([de, texto, canal], i) => ({ de, texto, canal: canal || l.canal, em: agora - horas * H + i * passo }));
    const u = [...l.msgs].reverse().find(m => m.de === 'contato'); l.ultimaDoContato = u ? u.em : 0;
    if (l.msgs.length) l.canal = l.msgs[l.msgs.length - 1].canal;
    return l;
  };
  const marina = {
    id: 'marina', nome: 'Marina Duarte', oque: 'consultora de liderança para empresas familiares', ligado: { instagram: true, whatsapp: true }, agenda,
    robo: { assistente: 'Lia', tom: 'próximo, seguro e breve', reuniao: 'conversa de 30 minutos por vídeo com a Marina',
      oferta: 'Mentoria de liderança em grupo, 12 encontros, por R$ 4.800. Diagnóstico de equipe para empresas, com proposta sob medida.',
      respostas: [{ p: 'Quanto custa?', r: 'A mentoria em grupo é R$ 4.800. O diagnóstico depende do tamanho da equipe.' }, { p: 'É online?', r: 'A mentoria é online e ao vivo. O diagnóstico pode ser presencial.' }],
      paraQuem: 'Donos e gestores que lideram de 5 a 100 pessoas.', comoFunciona: 'Encontros semanais ao vivo, com tarefa entre um e outro.', resultado: 'Equipe que resolve sem depender do dono.', provas: '', nuncaDizer: 'Prazo de resultado, desconto, nome de outros alunos.', quandoChamar: 'Empresa com mais de 50 pessoas ou pedido de proposta.',
      qualificar: ['quantas pessoas lidera', 'qual problema quer resolver na equipe', 'para quando precisa'] },
    regras: [
      { id: 'r1', nome: 'Palavra EQUIPE', gatilho: 'comentario', palavras: ['equipe'], ativa: true, publica: 'Te chamei no direct!', abertura: 'Oi! Vi seu comentário sobre equipe. Quantas pessoas você lidera hoje?' },
      { id: 'r2', nome: 'Respondeu o story', gatilho: 'resposta_story', palavras: [], ativa: true, publica: '', abertura: 'Que bom que respondeu! O que mais pesa hoje na sua equipe?' },
      { id: 'r3', nome: 'Mandou direct', gatilho: 'direct', palavras: [], ativa: true, publica: '', abertura: '' },
      { id: 'r4', nome: 'Chamou no WhatsApp', gatilho: 'whatsapp_mensagem', palavras: [], ativa: true, publica: '', abertura: '' }],
    redes: { instagram: { conta: '@marinaduarte.lider', caminho: 'oficial', situacao: 'conectada' }, whatsapp: { conta: '(81) 95555-0148', caminho: 'servidor', numeroNovo: true, situacao: 'conectada' }, youtube: { conta: 'Marina Duarte', caminho: 'robo_pc', situacao: 'conectada' }, tiktok: { conta: '@marinaduarte', caminho: 'robo_pc', situacao: 'falta_cliente' } },
    leads: [
      lead('Rafael Nogueira', '@rafa.nogueira', 'comentario', 'Reel: 3 sinais de equipe cansada', 'reuniao', 4800, 8, 'Lidera 14 pessoas e perde gente boa todo semestre.', 'robo', 5, [['contato', 'EQUIPE'], ['robo', 'Oi, Rafael! Vi seu comentário sobre equipe. Quantas pessoas você lidera hoje?'], ['contato', 'São 14. Tô perdendo gente boa todo semestre'], ['robo', 'Isso pesa, ainda mais quando quem sai é quem puxava o time. A Marina trabalha exatamente essa retenção. Vamos marcar 30 minutos com ela?'], ['contato', 'Bora. De manhã é melhor'], ['robo', 'Marcado! A Marina te espera. Mando o lembrete por aqui.']], { etiquetas: ['Indústria'] }),
      lead('Camila Prates', '@camilaprates.rh', 'resposta_story', 'Story: enquete de feedback', 'qualificado', 12000, 7, 'RH de empresa com 80 funcionários, quer diagnóstico.', 'pessoa', 3, [['contato', 'Aqui ninguém dá feedback, fica todo mundo reclamando no corredor'], ['robo', 'Que bom que respondeu! Isso acontece em toda a empresa ou numa área só?'], ['contato', 'Na empresa toda, somos 80. Queria falar com uma pessoa sobre proposta'], ['robo', 'Claro! Já chamei a equipe da Marina para falar com você aqui mesmo.']], { motivo: 'pediu uma pessoa' }),
      lead('Otávio Sá', '@otaviosa', 'comentario', 'Reel: 3 sinais de equipe cansada', 'conversando', 4800, 5, 'Sócio de restaurante, equipe de 9.', 'robo', 2, [['contato', 'equipe'], ['robo', 'Oi, Otávio! Vi seu comentário sobre equipe. Quantas pessoas você lidera hoje?'], ['contato', '9, no restaurante. Quanto custa a mentoria?'], ['robo', 'A mentoria em grupo é R$ 4.800, com 12 encontros ao vivo. O que você mais quer resolver com esse time?']]),
      lead('Bianca Toledo', '@biancatoledo', 'whatsapp_mensagem', 'Link da bio', 'ganho', 4800, 9, 'Entrou na mentoria.', 'pessoa', 74, [['contato', 'Oi, vim pelo Instagram. Quero saber da mentoria'], ['robo', 'Oi, Bianca! Que bom te ver por aqui. Quantas pessoas você lidera?'], ['contato', '6 no meu escritório'], ['pessoa', 'Bianca, aqui é da equipe da Marina. Sua vaga está confirmada!']]),
      lead('Tiago Brandão', '@tiagobrandao', 'direct', 'Direct', 'conversando', 0, 4, 'Quer entender o formato online.', 'robo', 9, [['contato', 'Boa noite, é online?'], ['robo', 'Boa noite, Tiago! Sim, a mentoria é online e ao vivo. Você quer para você ou para a sua empresa?']]),
      lead('Helena Couto', '@helenacouto', 'comentario', 'Carrossel: demitir sem quebrar o time', 'novo', 0, 2, '', 'robo', 1, [['contato', 'equipe por favor'], ['robo', 'Oi, Helena! Vi seu comentário sobre equipe. Quantas pessoas você lidera hoje?']]),
      lead('Sérgio Pontes', '@sergiopontes', 'resposta_story', 'Story: bastidor da palestra', 'perdido', 0, 1, 'Só elogiou a palestra.', 'robo', 50, [['contato', 'Parabéns pela palestra!'], ['robo', 'Muito obrigada, Sérgio! Você lidera equipe também?'], ['contato', 'Não, sou aposentado kkk'], ['robo', 'Então aproveita! Obrigada pelo carinho.']])],
    reunioes: []
  };
  const [r1] = CRMAgenda.oferecer(agenda, [], agora, 1);
  marina.reunioes.push({ id: 'm1', lead: marina.leads[0].id, inicio: r1, fim: r1 + 30 * 60e3 });
  const contab = {
    id: 'rocha', nome: 'Rocha & Lima Contabilidade', oque: 'escritório contábil para clínicas e consultórios', ligado: { instagram: false, whatsapp: false }, agenda,
    robo: { assistente: 'Bia', tom: 'claro e profissional', reuniao: 'conversa de 30 minutos com um contador', oferta: 'Contabilidade mensal para clínicas e revisão de impostos dos últimos 5 anos. Valor sob consulta.', respostas: [{ p: 'Quanto custa?', r: 'Depende do faturamento e do número de funcionários. O contador passa o valor na conversa.' }], qualificar: ['tipo de clínica', 'se já tem contador', 'o que incomoda hoje'] },
    regras: [{ id: 'q1', nome: 'Palavra IMPOSTO', gatilho: 'comentario', palavras: ['imposto'], ativa: true, publica: 'Te mandei no direct!', abertura: 'Oi! Vi seu comentário sobre imposto. Que tipo de clínica você tem?' }, { id: 'q2', nome: 'Mandou direct', gatilho: 'direct', palavras: [], ativa: true, publica: '', abertura: '' }],
    redes: { instagram: { conta: '@rochaelima.contabil', caminho: 'robo_pc', situacao: 'conectada' } },
    leads: [lead('Dra. Lúcia Farias', '@draluciafarias', 'comentario', 'Reel: imposto que clínica paga à toa', 'novo', 0, 3, '', 'pessoa', 6, [['contato', 'IMPOSTO']], { motivo: 'assistente desligado' })], reunioes: []
  };
  return { v: 1, empresas: [marina, contab], atual: 'marina' };
}

/** Acrescenta o que versões mais novas da tela esperam. Vale para dados já guardados no navegador. */
function completar(d) {
  d.empresas.forEach(e => {
    e.reunioes.forEach(r => { const l = e.leads.find(x => x.id === r.lead); if (l && !l.marcada) l.marcada = r.inicio; });
    // quem só comentou ainda não abriu a janela de 24 h do Instagram
    e.leads.forEach(l => { if (l.origem.gatilho === 'comentario' && l.canal === 'instagram' && l.msgs.filter(m => m.de === 'contato').length < 2) l.ultimaDoContato = 0; if (l.msgs.some(m => m.canal === 'whatsapp' && m.de === 'contato')) l.whatsappFalou = true; });
    if (e.id === 'marina' && e.agendaConferida == null) e.agendaConferida = e.testado = true;
    if (e.id === 'marina' && e.cienteReconexao == null) e.cienteReconexao = true;
    if (e.conteudos) return;
    e.conteudos = [];
    if (e.id !== 'marina') return;
    const dia = n => new Date(Date.now() - 108e5 + n * 864e5).toISOString().slice(0, 10), redes = ['youtube', 'instagram', 'tiktok', 'linkedin', 'blog'];
    const por = (gravacao, inicio, cortes, situacao) => CRMConteudo.distribuir({ gravacao, inicio: dia(inicio), cortes, redes }).forEach(p => e.conteudos.push({ id: 'p' + e.conteudos.length, palavra: 'equipe', ...p, situacao: situacao(p) }));
    por('3 sinais de equipe cansada', -3, 3, p => p.rede === 'tiktok' || p.rede === 'linkedin' || p.rede === 'blog' ? 'aprovar' : p.em < Date.now() ? 'no_ar' : 'programado');
    por('Como demitir sem quebrar o time', 4, 3, p => p.formato === 'Vídeo longo' ? 'aprovar' : 'producao');
  });
}
