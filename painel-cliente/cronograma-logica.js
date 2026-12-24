// Cronograma do contrato inteiro, a partir da entrada do cliente (24/12/2026).
// Função pura usada no n8n "Entrada | Cronograma automático (V1)" (copiada pelo montar-fluxos.py) e nos testes.
// Regras:
//  - nasce no dia da entrada, como PROVISÓRIO: o cliente abre o painel e já vê o caminho; o painel mostra "Previsão";
//  - firma quando o formulário chega. Formulário atrasado empurra a estreia: nunca sobra data que não dá para cumprir;
//  - quantidades do Catálogo de Planos; 1 longo por semana em dia útil, 3 shorts por longo, 1 carrossel, nada em domingo;
//  - nada cai no recesso, nem publicação nem prazo de gravação;
//  - sem plano ou sem data de entrada, não inventa: devolve o motivo.
// ==INICIO==
function calcularCronograma(clientes, hojeISO) {
  const PLANOS = [ // Catálogo de Planos, lido em 15/12/2026
    [/implementa/i, { longos: 2, shorts: 4, carrosseis: 2, ate: 24 }], // 45 dias no total
    [/trimestral/i, { longos: 8, shorts: 24, carrosseis: 8 }],
    [/semestral/i, { longos: 20, shorts: 60, carrosseis: 20 }],
    [/anual/i, { longos: 44, shorts: 132, carrosseis: 44 }],
    [/mensal/i, { longos: 4, shorts: 12, carrosseis: 4 }],
    [/clone/i, { longos: 4, shorts: 12, carrosseis: 0 }],
  ];
  const DIAS_ATE_ESTREIA = 30, FOLGA_APOS_FORM = 21, MINIMO_DE_HOJE = 21, BRUTO_ANTES = 7, PACOTE_ANTES = 2;
  const RECESSO = [['2026-12-23', '2026-12-27'], ['2026-12-31', '2027-01-03']]; // decidido em 18/12/2026; incluir os próximos
  const ORDEM = [2, 4, 1, 3, 5]; // desempate do dia da semana: terça, quinta, segunda, quarta, sexta
  const dia = s => new Date(String(s).slice(0, 10) + 'T12:00:00Z');
  const iso = d => d.toISOString().slice(0, 10);
  const mais = (d, n) => new Date(d.getTime() + n * 86400000);
  const dow = d => d.getUTCDay() || 7;
  const recesso = d => RECESSO.find(([a, b]) => iso(d) >= a && iso(d) <= b);
  const livre = d => { while (dow(d) === 7 || recesso(d)) d = mais(d, 1); return d; };
  const antes = d => { while (dow(d) === 7 || recesso(d)) d = mais(d, -1); return d; };
  const dataOk = s => /^\d{4}-\d{2}-\d{2}/.test(String(s || ''));
  const linhas = [], resumo = [], uso = {};
  for (const c of clientes) for (const o of (typeof c.ocupacao === 'string' ? JSON.parse(c.ocupacao) : c.ocupacao || [])) uso[o.dia] = Math.max(uso[o.dia] || 0, Number(o.qtd) || 0);
  for (const c of clientes) {
    if (!c.cliente_id) continue;
    const p = (PLANOS.find(([re]) => re.test(c.plano || '')) || [])[1];
    if (!p || !dataOk(c.entrada)) { resumo.push({ cliente: c.cliente, motivo: p ? 'ficha sem data de entrada' : 'ficha sem plano com produção' }); continue; }
    const firme = dataOk(c.form_em);
    const alvo = Number(c.dia_atual) || ORDEM.slice().sort((a, b) => (uso[a] || 0) - (uso[b] || 0) || ORDEM.indexOf(a) - ORDEM.indexOf(b))[0];
    if (!c.dia_atual) uso[alvo] = (uso[alvo] || 0) + 1;
    const pelaEntrada = mais(dia(c.entrada), p.ate || DIAS_ATE_ESTREIA);
    const peloForm = mais(dia(firme ? c.form_em : hojeISO), FOLGA_APOS_FORM);
    const piso = mais(dia(hojeISO), MINIMO_DE_HOJE);
    let d = [pelaEntrada, peloForm, piso].reduce((a, b) => a > b ? a : b);
    while (dow(d) !== alvo) d = mais(d, 1);
    const porLongo = Math.round(p.shorts / p.longos), carPorLongo = p.carrosseis / p.longos;
    const status = firme ? 'proposta' : 'provisorio', meus = [];
    let nS = 0, nC = 0;
    for (let k = 1; k <= p.longos; k++) {
      while (recesso(d)) d = mais(d, 7);
      const nn = String(k).padStart(2, '0');
      const base = { cliente_id: c.cliente_id, horario: '19:00', status, prazo_bruto: null, abre_pacote: null };
      meus.push({ ...base, tipo: 'longo', n: k, data: iso(d), titulo: 'Vídeo ' + nn, prazo_bruto: iso(antes(mais(d, -BRUTO_ANTES))), abre_pacote: iso(antes(mais(d, -PACOTE_ANTES))) });
      const usados = new Set([iso(d)]);
      for (const o of [1, 3, 5].slice(0, porLongo)) {
        let s = livre(mais(d, o)); while (usados.has(iso(s))) s = livre(mais(s, 1));
        usados.add(iso(s)); nS++;
        if (nS <= p.shorts) meus.push({ ...base, tipo: 'short', n: nS, data: iso(s), titulo: 'Short ' + nS + ' (do Vídeo ' + nn + ')' });
      }
      if (nC < Math.round(k * carPorLongo)) { nC++; meus.push({ ...base, tipo: 'carrossel', n: nC, data: iso(livre(mais(d, 2))), titulo: 'Carrossel ' + nC }); }
      d = mais(d, 7);
    }
    linhas.push(...meus);
    const l = meus.filter(x => x.tipo === 'longo');
    resumo.push({ cliente: c.cliente, plano: c.plano, status, estreia: l[0].data, primeiro_bruto_ate: l[0].prazo_bruto, ultimo_video: l[l.length - 1].data, pecas: meus.length });
  }
  return { linhas, resumo };
}
// ==FIM==
if (typeof module !== 'undefined') module.exports = { calcularCronograma };
