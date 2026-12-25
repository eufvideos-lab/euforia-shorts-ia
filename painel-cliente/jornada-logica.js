// Jornada do cliente: a "lei" de cada cliente, da venda à saída (19/12/2026).
// Função pura: recebe as linhas de clientes (uma por cliente) e o dia de hoje (Recife) e devolve
// etapas, aulas liberadas e lembretes do grupo. Usada no n8n "Painel do cliente | Jornada viva (V1)"
// (o código entre os marcadores INICIO/FIM é copiado para o nó Code pelo montar-fluxos.py).
// Regras:
//  - o relógio começa no contrato (D0). Quando o cliente responde o formulário (F), os prazos seguintes
//    passam a contar de F; quando marca a reunião (C), contam de C; a estreia vem do cronograma automático.
//  - prazos em dias úteis (seg a sex). Nada vence em domingo.
//  - cliente "legado" (entrou antes da linha nova) tem a fase de entrada dada como feita.
//  - quem ainda não recebeu os prazos pelo painel (sem link de entrada nem formulário novo) nunca abre a tela em atraso;
//  - etapa da Euforia nunca aparece como atrasada, e data nossa que já passou não é mostrada;
//  - renovação e resultados NÃO entram na jornada do cliente: contrato quem trata é a diretoria, um a um (22/12/2026);
//  - "no ar" vale pelo que está de fato no canal (longos_no_ar, ultimo_post), não só pela Fase da ficha.
//  - lembrete só para etapa do CLIENTE com prazo; texto fixo, assinado pela Érica; nasce como rascunho.
// ==INICIO==
function calcularJornada(clientes, hojeISO) {
  const D = s => new Date(String(s).slice(0, 10) + 'T12:00:00Z');
  const iso = d => d.toISOString().slice(0, 10);
  const mais = (d, n) => new Date(d.getTime() + n * 86400000);
  // Recesso de fim de ano (decidido 18/12/2026): não conta como dia útil.
  const RECESSO = [['2026-12-23', '2026-12-27'], ['2026-12-31', '2027-01-03']];
  const ehUtil = x => { const w = x.getUTCDay(); const s = x.toISOString().slice(0, 10); return w !== 0 && w !== 6 && !RECESSO.some(([a, b]) => s >= a && s <= b); };
  const util = (d, n) => { let x = new Date(d.getTime()); let k = 0; while (k < n) { x = mais(x, 1); if (ehUtil(x)) k++; } return x; };
  const utilAntes = (d, n) => { let x = new Date(d.getTime()); let k = 0; while (k < n) { x = mais(x, -1); if (ehUtil(x)) k++; } return x; };
  const semDomingo = d => d.getUTCDay() === 0 ? mais(d, 1) : d;
  const hoje = D(hojeISO);
  const dataOk = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s);
  const fmt = d => { const m = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez']; return d.getUTCDate() + ' de ' + m[d.getUTCMonth()]; };
  const LINHA_NOVA = '2026-12-01'; // quem entrou a partir daqui passa pela entrada completa
  const ASSINA = '\n\nÉrica, time de suporte, Grupo Euforia';

  // Aulas (ids da área de membros). "nova" = aula a gravar.
  const AULAS = [
    { id: 'bem-vindo', t: 'Bem-vindo: como o seu canal é feito', quando: 'entrada', dias: 0 },
    { id: 'painel', t: 'O seu painel em três minutos', quando: 'entrada', dias: 0 },
    { id: 'cronograma', t: 'O cronograma é o seu guia', quando: 'entrada', dias: 0 },
    { id: 'gravar', t: 'Como gravar com o celular', quando: 'call', dias: 0 },
    { id: 'enviar', t: 'Como enviar a gravação', quando: 'call', dias: 0 },
    { id: 'plano-b', t: 'Quando não der para gravar', quando: 'call', dias: 0 },
    { id: 'aprovar', t: 'Como aprovar e pedir ajuste', quando: 'call', dias: 2 },
    { id: 'crescer', t: 'Como o seu canal cresce', quando: 'call', dias: 7 },
    { id: 'bambu', t: 'O bambu chinês: por que os primeiros meses são de raiz', quando: 'call', dias: 14, nova: true },
    { id: 'lancamento', t: 'A semana do lançamento', quando: 'estreia', dias: -7, nova: true },
    { id: 'instagram', t: 'O que fazer com o pacote da semana', quando: 'estreia', dias: 0 },
    { id: 'oferta', t: 'Da audiência à venda', quando: 'estreia', dias: 28 },
  ];

  const etapas = [], aulas = [], lembretes = [], resumo = [];
  for (const c of clientes) {
    if (!c || !c.cliente_id) continue;
    const r = (typeof c.dados === 'string' ? JSON.parse(c.dados || '{}') : c.dados) || {};
    const fase = parseInt(String(c.fase || '0'), 10) || 0;
    // Contrato com início no futuro (ex.: assinou em novembro para começar em janeiro) não vira "feito" no futuro.
    const inicios = [c.contrato_ini, c.entrada, c.setup_em].filter(dataOk);
    const d0s = inicios.find(s => String(s).slice(0, 10) <= hojeISO);
    const legado = !(d0s && d0s >= LINHA_NOVA) && !c.tem_link;
    const D0 = d0s ? D(d0s) : null;
    const Fs = [c.form_em, c.setup_form_em].find(dataOk);
    const F = Fs ? D(Fs) : null;
    const formAntigo = !!F && !c.form_em; // respondeu o formulário antigo (Notion): fotos vieram por lá
    const C = dataOk(c.call_em) ? D(c.call_em) : null;
    const callFeita = !!C && C <= hoje;
    const avisado = !!c.tem_link || !!c.form_em; // já recebeu os prazos por escrito
    const est = [c.no_ar_desde, c.estreia].find(dataOk);
    const E = est ? D(est) : null;
    const noAr = Number(c.longos_no_ar || 0) > 0 || dataOk(c.ultimo_post) || (dataOk(c.no_ar_desde) && D(c.no_ar_desde) <= hoje);
    const produzindo = noAr || fase === 3 || fase === 4;
    const aprova = !!c.aprova; // ficha "✋ Aprova antes de postar"
    const idv = String(c.identidade || ''); // situação da identidade visual no Entregas: '', 'enviada' ou 'aprovada'
    const lista = [];
    const add = (o) => lista.push(Object.assign({ dono: 'cliente', prazo: null, feito: false, feito_em: null, detalhe: '', acao: '' }, o));

    // FASE 1 · ENTRADA
    add({ etapa: 'contrato', fase: 'Entrada', titulo: 'Contrato assinado', dono: 'euforia', feito: true, feito_em: d0s || null, detalhe: 'Bem-vindo ao Grupo Euforia.' });
    add({ etapa: 'grupo', fase: 'Entrada', titulo: 'Grupo de avisos e painel liberados', dono: 'euforia', prazo: D0, feito: legado || !!c.grupo_id, detalhe: 'O grupo do WhatsApp é só para avisos. Pedidos e conversas ficam aqui no painel.' });
    add({ etapa: 'formulario', fase: 'Entrada', titulo: 'Responder o formulário de entrada', prazo: D0 ? util(D0, 2) : null, feito: legado || !!F, feito_em: Fs || null, acao: 'formulario',
      detalhe: 'É o passo mais importante. Com ele sabemos do seu canal, das suas fotos e da sua marca, e o seu cronograma começa a andar.' });
    const tc = String(r.tem_canal || '');
    const criaEuforia = r.canal_criar === 'euforia';
    let tituloCanal = 'Dar acesso do seu canal à Euforia', detCanal = 'Siga o tutorial: YouTube Studio, Configurações, Permissões, Convidar, com o e-mail estrategia@euforiamedia.com.br como Editor. Se você já deu o acesso, toque em "Já dei o acesso".', donoCanal = 'cliente';
    if (/Não tenho/.test(tc) && criaEuforia) { tituloCanal = 'A Euforia cria o seu canal'; donoCanal = 'euforia'; detCanal = 'Nós criamos o canal e mandamos o acesso de gerente para o e-mail que você informou' + (r.email_gerente ? ' (' + r.email_gerente + ')' : '') + '. Depois é só aceitar o convite.'; }
    else if (/Não tenho/.test(tc)) { tituloCanal = 'Criar o seu canal e nos dar acesso'; detCanal = 'Crie o canal com o seu e-mail e convide estrategia@euforiamedia.com.br como Editor. Se travar, marque no painel que prefere que a gente crie.'; }
    add({ etapa: 'canal', fase: 'Entrada', titulo: tituloCanal, dono: donoCanal, prazo: F ? util(F, 2) : null, feito: legado || produzindo || !!r.acesso_ok || (formAntigo && !!c.youtube), feito_em: r.acesso_ok_em || null, detalhe: detCanal, acao: donoCanal === 'cliente' ? 'canal' : '' });
    const semFoto = r.fotos === 'nao_tenho';
    add({ etapa: 'fotos', fase: 'Entrada', titulo: semFoto ? 'A Euforia prepara as suas fotos' : 'Enviar as suas fotos', dono: semFoto ? 'euforia' : 'cliente', prazo: F ? util(F, semFoto ? 3 : 0) : null,
      feito: legado || produzindo || formAntigo || (!!F && !semFoto && ['enviei', 'link'].includes(r.fotos)) || !!r.fotos_ok, detalhe: semFoto ? 'Como você não tem fotos profissionais, montamos um ensaio a partir das suas fotos do dia a dia.' : 'Fotos em alta, de rosto, com boa luz. Elas viram capa, banner e thumbs.' });
    add({ etapa: 'marcar_call', fase: 'Entrada', titulo: 'Marcar a Reunião de Onboarding + Oferta', prazo: F ? util(F, 3) : (D0 ? util(D0, 5) : null), feito: legado || !!C, acao: 'agendar',
      detalhe: 'Escolha o melhor horário na agenda. É nela que apresentamos a identidade do canal, as pautas e a oferta.' });

    // FASE 2 · ONBOARDING
    add({ etapa: 'preparo', fase: 'Onboarding', titulo: 'Preparamos identidade, pautas e roteiros', dono: 'euforia', prazo: C ? utilAntes(C, 1) : null, feito: legado || callFeita || fase >= 2, detalhe: 'Nome e descrição do canal, banner, capas, pautas e os primeiros roteiros.' });
    add({ etapa: 'call', fase: 'Onboarding', titulo: 'Reunião de Onboarding + Oferta', dono: 'euforia', prazo: C, feito: legado || callFeita || fase >= 2, detalhe: C ? 'Marcada para ' + fmt(C) + '.' : 'A data aparece aqui assim que você marcar.' });
    add({ etapa: 'aprovar_identidade', fase: 'Onboarding', titulo: 'Aprovar a identidade do canal', prazo: C ? util(C, 3) : null, feito: legado || produzindo || idv === 'aprovada', acao: 'entregas',
      detalhe: 'Você aprova ou pede ajuste aqui no painel. Cada peça tem até 2 rodadas de ajuste.' });
    const brutoAte = E ? utilAntes(E, 5) : (C ? util(C, 5) : null);
    add({ etapa: 'gravar', fase: 'Onboarding', titulo: 'Gravar e enviar os primeiros vídeos', prazo: brutoAte, feito: produzindo || !!c.bruto_em || !!c.tem_video, feito_em: c.bruto_em || null, acao: 'gravacoes',
      detalhe: 'Grave seguindo os roteiros e envie pela aba Gravações. A gravação precisa chegar 7 dias antes da data de cada vídeo.' });

    // FASE 3 · LANÇAMENTO E PRODUÇÃO (a última que o cliente vê)
    add({ etapa: 'estreia', fase: 'Lançamento', titulo: 'Estreia do canal', dono: 'euforia', prazo: E && E > hoje ? E : null, feito: produzindo, detalhe: produzindo ? 'O seu canal já está no ar.' : E && E > hoje ? (c.estreia_provisoria ? 'Previsão: ' + fmt(E) + '. A data firma quando você responder o formulário e marcar a reunião.' : 'Primeiro vídeo no ar em ' + fmt(E) + '.') : 'A data aparece aqui assim que a sua primeira gravação estiver com a equipe.' });
    add({ etapa: 'producao', fase: 'Produção', titulo: 'Produção semanal', dono: 'euforia', feito: false,
      detalhe: 'Toda semana: você envia a gravação até 7 dias antes e o pacote chega no painel 2 dias antes. ' + (aprova ? 'Cada peça vai ao ar depois do seu OK.' : 'Se quiser mudar algo, é só pedir ajuste. Sem pedido, vai ao ar na data.') });

    // Status em ordem: a primeira etapa não feita de cada trilha fica "agora"; dependências seguram as outras.
    const DEP = { formulario: ['grupo'], canal: ['formulario'], fotos: ['formulario'], marcar_call: ['formulario'], preparo: ['marcar_call'], call: ['marcar_call'],
      aprovar_identidade: ['call'], gravar: ['call'], estreia: ['gravar', 'aprovar_identidade'], producao: ['estreia'] };
    const st = {};
    lista.forEach((e, i) => {
      let s;
      if (e.feito) s = 'feito';
      else if ((DEP[e.etapa] || []).some(x => st[x] !== 'feito')) s = 'proximo';
      else if (e.etapa === 'producao') s = produzindo ? 'agora' : 'proximo';
      else if (e.dono === 'cliente' && avisado && e.prazo && e.prazo < hoje) s = 'atrasado';
      else s = 'agora';
      st[e.etapa] = s;
      // Prazo que já passou só fica na tela quando é do cliente e ele foi avisado antes.
      if (s !== 'feito' && s !== 'atrasado' && e.prazo && e.prazo < hoje) e.prazo = null;
      etapas.push({ cliente_id: c.cliente_id, cliente: c.cliente, etapa: e.etapa, ordem: i + 1, fase: e.fase, titulo: e.titulo, dono: e.dono, status: s,
        prazo: e.prazo ? iso(semDomingo(e.prazo)) : null, feito_em: e.feito_em ? String(e.feito_em).slice(0, 10) : null, detalhe: e.detalhe, acao: e.acao, legado });
    });

    // Aulas liberadas
    for (const a of AULAS) {
      const base = a.quando === 'entrada' ? (D0 || hoje) : a.quando === 'call' ? (callFeita ? C : null) : (E || null);
      const lib = legado ? D0 || hoje : base ? mais(base, a.dias) : null;
      aulas.push({ cliente_id: c.cliente_id, aula: a.id, titulo: a.t, liberada_em: lib ? iso(lib) : null, liberada: legado || (!!lib && lib <= hoje), nova: !!a.nova });
    }

    // Lembretes (só linha nova; etapa do cliente com prazo)
    const etC = etapas.filter(x => x.cliente_id === c.cliente_id);
    if (!legado) {
      const nome = String(c.primeiro || c.cliente || '').split(' ')[0];
      const TXT = {
        formulario: 'o seu formulário de entrada',
        canal: 'o acesso do seu canal do YouTube',
        fotos: 'o envio das suas fotos',
        marcar_call: 'a marcação da sua Reunião de Onboarding + Oferta',
        aprovar_identidade: 'a aprovação da identidade do seu canal',
        gravar: 'o envio das suas primeiras gravações',
      };
      for (const e of etC) {
        if (e.dono !== 'cliente' || !e.prazo || !TXT[e.etapa] || !['agora', 'atrasado'].includes(e.status)) continue;
        const p = D(e.prazo);
        const marcos = [[utilAntes(p, 1), 'vespera'], [p, 'dia'], [util(p, 1), 'atraso1'], [util(p, 3), 'atraso3']];
        for (const [quando, tipo] of marcos) {
          if (iso(quando) !== iso(hoje)) continue;
          let t;
          if (tipo === 'vespera') t = `Oi, ${nome}! Passando para lembrar que amanhã é o prazo para ${TXT[e.etapa]}. Está tudo no seu painel, em Minha jornada.`;
          else if (tipo === 'dia') t = `Oi, ${nome}! Hoje é o prazo para ${TXT[e.etapa]}. Leva poucos minutos e está tudo no seu painel, em Minha jornada.`;
          else if (tipo === 'atraso1') t = `Oi, ${nome}! Ainda falta ${TXT[e.etapa]}. Assim que você concluir no painel, o seu cronograma segue andando.`;
          else t = `Oi, ${nome}! ${TXT[e.etapa].charAt(0).toUpperCase() + TXT[e.etapa].slice(1)} segue pendente e está segurando os próximos passos do seu canal. Consegue concluir hoje pelo painel?`;
          lembretes.push({ cliente_id: c.cliente_id, cliente: c.cliente, chave: e.etapa + ':' + tipo + ':' + e.prazo, dia: iso(hoje), etapa: e.etapa, tipo, texto: t + ASSINA, escalar: tipo === 'atraso3' });
        }
      }
      for (const a of aulas.filter(x => x.cliente_id === c.cliente_id && x.liberada_em === iso(hoje) && x.liberada && !['bem-vindo', 'painel', 'cronograma'].includes(x.aula))) {
        lembretes.push({ cliente_id: c.cliente_id, cliente: c.cliente, chave: 'aula:' + a.aula, dia: iso(hoje), etapa: 'aula', tipo: 'aula',
          texto: `Oi, ${nome}! Uma aula nova foi liberada no seu painel: "${a.titulo}". Vale os poucos minutos.` + ASSINA, escalar: false });
      }
    }
    const agora = etC.filter(x => ['agora', 'atrasado'].includes(x.status));
    resumo.push({ cliente: c.cliente, legado, agora: agora.map(x => x.etapa + (x.status === 'atrasado' ? '!' : '')).join(',') });
  }
  return { etapas, aulas, lembretes, resumo };
}
// ==FIM==
if (typeof module !== 'undefined') module.exports = { calcularJornada };
