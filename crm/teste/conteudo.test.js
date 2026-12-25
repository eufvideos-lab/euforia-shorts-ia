const test = require('node:test'), assert = require('node:assert/strict');
const K = require('../motor/conteudo.js');
const p = { gravacao: 'Demitir bem', inicio: '2027-01-08', cortes: 3, redes: ['youtube', 'instagram', 'tiktok', 'linkedin', 'blog'] };
const T = Date.parse('2027-01-08T00:00:00Z');
test('uma gravação vira peças para todas as redes, nunca no domingo', () => {
  const l = K.distribuir(p);
  assert.equal(l.length, 5 + 9);
  assert.equal(l[0].formato, 'Vídeo longo');
  assert.ok(l.every(x => new Date(x.em - 3 * 3600e3).getUTCDay() !== 0));
  assert.equal(new Date(l[0].em).toISOString(), '2027-01-08T21:00:00.000Z');
});
test('só entra a rede escolhida', () => assert.ok(K.distribuir({ ...p, redes: ['tiktok'] }).every(x => x.rede === 'tiktok')));
test('convite: no Instagram comenta ali, fora manda para o Instagram', () => {
  assert.match(K.convite('instagram', 'equipe', '@x'), /Comente EQUIPE/);
  assert.match(K.convite('youtube', 'equipe', '@x'), /Instagram @x/);
  assert.equal(K.convite('youtube', 'equipe', ''), ''); assert.equal(K.convite('blog', '', '@x'), '');
});
test('peça só é programada com rede conectada e horário futuro', () => {
  const ok = { situacao: 'conectada' };
  assert.equal(K.avancar({ situacao: 'producao' }, null, T).situacao, 'aprovar');
  assert.equal(K.avancar({ situacao: 'aprovar', em: T + 1 }, null, T).pode, false);
  assert.equal(K.avancar({ situacao: 'aprovar', em: T - 1 }, ok, T).pode, false);
  assert.equal(K.avancar({ situacao: 'aprovar', em: T + 1 }, ok, T).situacao, 'programado');
  assert.equal(K.avancar({ situacao: 'no_ar' }, ok, T).pode, false);
});
