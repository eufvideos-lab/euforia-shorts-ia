const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../motor/conexoes.js'), M = 60e3, T = Date.UTC(2027, 0, 4, 13);
test('falha passageira tenta sozinha antes de avisar; avisa uma vez; volta avisando', () => {
  let c = { situacao: 'conectada' }, avisos = [], t = T;
  for (let i = 0; i < 7; i++) { const r = C.conferir(c, { falha: 'sem_internet' }, t); c = r.conexao; avisos.push(r.aviso); assert.ok(c.tentarEm > t); t = c.tentarEm; }
  assert.deepEqual(avisos, [null, null, null, null, 'caiu', null, null]); assert.equal(c.quem, 'euforia'); assert.equal(c.caiuEm, T);
  const v = C.conferir(c, { ok: true }, t); assert.equal(v.aviso, 'voltou'); assert.equal(v.conexao.falhas, 0); assert.equal(v.conexao.caiuEm, null);
  assert.equal(C.conferir(v.conexao, { ok: true }, t).aviso, null);
});
test('conta que saiu avisa na hora e aponta o cliente; falha nova não vira silêncio', () => {
  const r = C.conferir({ situacao: 'conectada' }, { falha: 'sessao_encerrada' }, T); assert.equal(r.aviso, 'caiu'); assert.equal(r.conexao.quem, 'cliente');
  assert.equal(C.conferir({ situacao: 'conectada' }, { falha: 'xyz' }, T).conexao.quem, 'euforia');
  // já caída, uma falha passageira não esconde a queda
  assert.equal(C.conferir({ situacao: 'caiu', falhas: 1 }, { falha: 'limite' }, T).conexao.situacao, 'caiu');
});
test('vigia parado aparece', () => {
  const c = { situacao: 'conectada', conferidaEm: T };
  assert.equal(C.semNoticia(c, 'whatsapp', T + 5 * M), false); assert.equal(C.semNoticia(c, 'whatsapp', T + 7 * M), true);
});
test('vencimento: renova sozinho ou avisa uma vez por marco', () => {
  const D = 864e5; assert.equal(C.vencimento({ venceEm: T + 19 * D, renovaSozinha: true }, T).acao, 'renovar');
  assert.equal(C.vencimento({ venceEm: T + 19 * D }, T).acao, null);
  assert.deepEqual(C.vencimento({ venceEm: T + 6 * D }, T), { acao: 'avisar', dias: 7 });
  assert.equal(C.vencimento({ venceEm: T + 6 * D, avisosDados: [15, 7] }, T).acao, null);
  assert.equal(C.vencimento({ venceEm: T }, T).acao, 'vencida');
});
test('fila espera, não perde e não repete', () => {
  const ok = { situacao: 'conectada' }, t = { tipo: 'publicar', situacao: 'na_fila', em: T };
  assert.equal(C.tarefa(t, { situacao: 'caiu' }, T).acao, 'esperar'); assert.equal(C.tarefa(t, ok, T).acao, 'fazer');
  assert.equal(C.tarefa({ ...t, enviouSemResposta: true }, ok, T).acao, 'olhar_na_rede');
  assert.equal(C.tarefa(t, ok, T + 7 * 60 * M).acao, 'pessoa'); assert.equal(C.tarefa({ ...t, situacao: 'feita' }, ok, T).acao, 'nada');
});
