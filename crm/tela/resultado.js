// Tela Resultado: o mês do cliente em números e o texto pronto para mandar.
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = m => MESES[+m.slice(5) - 1] + ' de ' + m.slice(0, 4), pl = (n, a, b) => n + ' ' + (n === 1 ? a : b);
const mesAntes = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 2, 1)).toISOString().slice(0, 7);
TELA.resultado = e => {
  const atual = CRMResultado.mesDe(Date.now()), ms = [atual]; while (ms.length < 6) ms.push(mesAntes(ms[ms.length - 1]));
  const m = ms.includes(U.mes) ? U.mes : atual, r = CRMResultado.mes(e, m), mx = Math.max(1, ...r.origens.map(o => o.contatos));
  const n = (v, t, s) => `<div><strong>${v}</strong><b>${t}</b>${s ? `<span class="sub">${s}</span>` : ''}</div>`;
  return `<div class="cab"><div><h1>Resultado</h1><p>O que o conteúdo e o assistente trouxeram para ${esc(e.nome)}.</p></div><select id="mes" aria-label="Mês">${opc(ms.map(x => [x, nomeMes(x)]), m)}</select><button class="bt pri" data-a="relatorio">Texto do mês</button></div>
  <div class="carta nums">${n(r.contatos, r.contatos === 1 ? 'contato novo' : 'contatos novos', r.responderam + ' seguiram a conversa')}${n(r.reunioes, r.reunioes === 1 ? 'reunião' : 'reuniões', r.vieram + r.faltaram ? pl(r.vieram, 'veio', 'vieram') + ', ' + pl(r.faltaram, 'faltou', 'faltaram') : 'presença ainda não anotada')}${n(r.ganhos, r.ganhos === 1 ? 'negócio fechado' : 'negócios fechados', din(r.valor))}${n(r.foraDoHorario, r.foraDoHorario === 1 ? 'conversa fora do horário' : 'conversas fora do horário', 'à noite, no fim de semana ou em feriado')}${n(r.pecas, r.pecas === 1 ? 'peça no ar' : 'peças no ar')}</div>
  <section class="carta" style="margin-top:16px"><h2>De onde vieram</h2>${r.origens.length ? r.origens.slice(0, 12).map(o => `<div class="orig"><div><b>${esc(o.nome)}</b><i style="width:${o.contatos / mx * 100}%"></i></div><p class="sub">${pl(o.contatos, 'contato', 'contatos')}, ${pl(o.reunioes, 'reunião', 'reuniões')}, ${pl(o.ganhos, 'fechado', 'fechados')}</p></div>`).join('') : '<p class="sub" style="margin-top:10px">Nenhum contato novo neste mês.</p>'}</section>`;
};
function textoDoMes(e, m) {
  const r = CRMResultado.mes(e, m), melhor = r.origens[0];
  return [`${e.nome}, resultado de ${nomeMes(m)}`, '', `${pl(r.contatos, 'contato novo', 'contatos novos')} e ${pl(r.reunioes, 'reunião marcada', 'reuniões marcadas')}.`,
    r.ganhos ? `${pl(r.ganhos, 'negócio fechado', 'negócios fechados')}${r.valor ? ', somando ' + din(r.valor) : ''}.` : '', r.pecas ? `${pl(r.pecas, 'peça publicada', 'peças publicadas')} nas redes.` : '',
    r.foraDoHorario ? `${pl(r.foraDoHorario, 'conversa atendida', 'conversas atendidas')} fora do horário comercial.` : '', melhor && melhor.contatos > 1 ? `O que mais trouxe gente: ${melhor.nome} (${melhor.contatos} contatos).` : ''].filter((x, i) => x || i === 1).join('\n');
}
/** Lista de implantação na tela Hoje, enquanto houver algo por fazer. */
function implantacao(e) {
  const it = CRMResultado.implantacao(e), ok = it.filter(i => i.feito).length; if (ok === it.length) return '';
  const falta = it.filter(i => !i.feito), prox = falta[0];
  return `<section class="carta impl"><div class="topo"><div><h2>Implantação: ${ok} de ${it.length}</h2><p class="sub">Próximo passo: ${prox.nome[0].toLowerCase() + prox.nome.slice(1)}</p></div><button class="bt pri" data-a="ir" data-id="${prox.tela}">Continuar</button></div><div class="trilho" aria-hidden="true">${it.map(i => `<i class="${i.feito ? 'f' : ''}"></i>`).join('')}</div>
  <details><summary>Ver o que falta</summary>${falta.map(i => `<button class="lin" data-a="ir" data-id="${i.tela}"><div><b>${i.nome}</b></div><span class="tag${i.quem === 'cliente' ? ' q' : ''}">${i.quem === 'cliente' ? 'Com o cliente' : 'Com a Euforia'}</span></button>`).join('')}</details></section>`;
}
Object.assign(A, {
  relatorio: () => {
    const d = $('#janela'), t = textoDoMes(E(), U.mes || CRMResultado.mesDe(Date.now()));
    d.innerHTML = '<div class="grade"><h2>Texto do mês</h2><p class="sub">Confira antes de mandar. Nada sai daqui sozinho.</p><textarea id="rel" rows="10" aria-label="Texto do mês"></textarea><div class="r"><button class="bt" data-a="fechar">Fechar</button><button class="bt pri" data-a="copiar">Copiar</button></div></div>';
    $('#rel').value = t; d.showModal();
  },
  copiar: async () => { const c = $('#rel'); c.select(); let ok = false; try { await navigator.clipboard.writeText(c.value); ok = true; } catch (_) { try { ok = document.execCommand('copy'); } catch (_) {} } if (ok) { $('#janela').close(); avisar('Texto copiado'); } }
});
document.addEventListener('change', ev => { if (ev.target.id === 'mes') { U.mes = ev.target.value; pintar(); } });
