const test = require('node:test'), assert = require('node:assert/strict');
const V = require('../motor/resultado.js');
const T = Date.UTC(2027, 0, 5, 13), l = (id, o) => ({ id, etapa: 'novo', criado: T, valor: 0, origem: { conteudo: 'Reel A' }, msgs: [], ...o });
test('mês: vira no horário do Recife e conta cada coisa no seu mês', () => {
  assert.equal(V.mesDe(Date.UTC(2027, 1, 1, 2)), '2027-01');
  const e = { leads: [l('a', { etapa: 'ganho', valor: 100, criado: T - 40 * 864e5, ganhoEm: T }), l('b', { msgs: [{ de: 'contato', em: T }, { de: 'robo', em: Date.UTC(2027, 0, 6, 1) }, { de: 'contato', em: T }] }), l('c', { criado: T - 40 * 864e5 })],
    reunioes: [{ lead: 'b', inicio: T, veio: true }, { id: 'bloqueio', inicio: T }] };
  const r = V.mes(e, '2027-01', T);
  assert.deepEqual([r.contatos, r.responderam, r.reunioes, r.vieram, r.ganhos, r.valor, r.foraDoHorario], [1, 1, 1, 1, 1, 100, 1]);
  assert.deepEqual(r.origens, [{ nome: 'Reel A', contatos: 1, reunioes: 1, ganhos: 0 }]);
});
test('implantação começa vazia e só marca o que existe', () => {
  const e = { robo: { respostas: [] }, redes: {}, regras: [], ligado: {}, conteudos: [] };
  assert.ok(V.implantacao(e).every(i => !i.feito));
  e.redes = { youtube: { situacao: 'conectada' }, tiktok: { situacao: 'falta_cliente' } };
  assert.equal(V.implantacao(e)[2].feito, false); e.redes.tiktok.situacao = 'conectada'; assert.equal(V.implantacao(e)[2].feito, true);
});
