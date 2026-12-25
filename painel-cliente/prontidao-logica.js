// Prontidão do painel (24/12/2026): o cliente só recebe o link quando o painel dele está completo.
// Função pura: recebe as fichas ativas e os cards e devolve, por cliente, a faixa e o que falta.
//  - pronto: pode receber o link; arrumar: falta algo da equipe; diretoria: contrato vencido, perto do fim, sem contrato na ficha,
//    rescisão ou saída (só o Henrique trata);
//  - aviso: acerto interno que o cliente não vê (peça com data vencida aparece como "Em revisão final"); não segura o link.
// ==INICIO==
function calcularProntidao(clientes, cards, hojeISO) {
  const dataOk = s => /^\d{4}-\d{2}-\d{2}/.test(String(s || ''));
  const dias = s => Math.round((new Date(String(s).slice(0, 10) + 'T12:00:00Z') - new Date(hojeISO + 'T12:00:00Z')) / 86400000);
  const PECA = ['Vídeo longo', 'Shorts', 'Carrossel', 'Podcast'];
  const porCli = {};
  for (const k of cards) (porCli[k.cid] = porCli[k.cid] || []).push(k);
  return clientes.map(c => {
    const ks = porCli[c.cliente_id] || [], falta = [], motivo = [], aviso = [];
    const comData = ks.filter(k => PECA.includes(k.tipo) && dataOk(k.postar) && dias(k.postar) >= 0 && k.st !== 'Postado');
    const velhas = ks.filter(k => PECA.includes(k.tipo) && k.st === 'Aguardando cliente' && k.lk && dataOk(k.postar) && dias(k.postar) < 0);
    const noAr = Number(c.longos_no_ar_canal || 0) > 0 || ks.some(k => k.st === 'Postado' && k.tipo === 'Vídeo longo');
    const fase = parseInt(String(c.fase || '0'), 10) || 0;
    if (fase === 4 || fase === 5) motivo.push(fase === 5 ? 'está em saída' : 'está em renovação');
    if (/rescis/i.test(c.clima || '')) motivo.push('está em rescisão');
    // Implementação dura 45 dias no total: a que acabou de entrar só cai na regra do fim nos últimos 10.
    const perto = c.novo && /implementa/i.test(c.plano || '') ? 10 : 45;
    if (dataOk(c.contrato_fim) && dias(c.contrato_fim) < 0) motivo.push('contrato venceu');
    else if (dataOk(c.contrato_fim) && dias(c.contrato_fim) <= perto) motivo.push('contrato termina em até ' + perto + ' dias');
    if (!dataOk(c.contrato_ini) && !dataOk(c.contrato_fim) && !dataOk(c.entrada)) motivo.push('sem contrato na ficha');
    if (!c.acessos) falta.push('criar o acesso ao painel');
    if (!c.grupo_id) falta.push('ligar o grupo do WhatsApp');
    if (!c.tem_drive) falta.push('ligar a pasta do Drive');
    if (noAr && !c.youtube) falta.push('pôr o link do canal na ficha');
    if (!c.plano) falta.push('preencher o plano');
    if (dataOk(c.entrada) && (!dataOk(c.contrato_ini) || !dataOk(c.contrato_fim))) aviso.push('preencher as datas do contrato');
    if (!comData.length && !c.tem_cronograma) falta.push('pôr datas nas próximas peças');
    if (c.novo && !c.form_em && !c.setup_form_em && !c.tem_link) falta.push('gerar o formulário de entrada');
    if (velhas.length) (c.aprova ? falta : aviso).push('resolver ' + velhas.length + (velhas.length === 1 ? ' aprovação com data vencida' : ' aprovações com data vencida'));
    return { cliente_id: c.cliente_id, cliente: c.cliente, faixa: motivo.length ? 'diretoria' : falta.length ? 'arrumar' : 'pronto', motivo, falta, aviso, com_data: comData.length, vencidas: velhas.length, no_ar: noAr };
  });
}
// ==FIM==
if (typeof module !== 'undefined') module.exports = { calcularProntidao };
