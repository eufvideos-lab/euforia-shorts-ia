const test = require('node:test'), assert = require('node:assert/strict');
const P = require('../motor/passagem.js'), S = require('../motor/planilha.js'), M = require('../motor/lembretes.js'), R = require('../motor/regras.js');
const T = Date.UTC(2027, 0, 4, 13); // segunda, 10h no Recife
test('código junta Instagram e WhatsApp uma vez só', () => {
  const passe = P.criar(T, n => n - 1), c = { passe };
  const u = P.link('(81) 95555-0148', passe); assert.ok(u.startsWith('https://wa.me/5581955550148?text='));
  const msg = decodeURIComponent(u.split('text=')[1]);
  assert.equal(P.achar(msg, [c], T), c); assert.equal(P.achar(msg.toLowerCase(), [c], T), c);
  assert.equal(P.achar(msg, [c], T + 8 * R.DIA), null); assert.equal(P.achar('oi', [c], T), null);
  passe.usado = true; assert.equal(P.achar(msg, [c], T), null);
  assert.equal(P.numero('123'), null); assert.equal(P.link('sem número', passe), null);
});
test('planilha: separador, aspas, cabeçalho, repetidos e fórmula', () => {
  const r = S.contatos('Nome;WhatsApp;Observação\n"Souza; Ana";81 95555-0001;"disse ""oi"""\nBeto;(81) 95555-0001;x\n;81955550009;', [], P.numero);
  assert.deepEqual(r.novos.map(c => [c.nome, c.resumo]), [['Souza; Ana', 'disse "oi"']]);
  assert.deepEqual(r.repetidos, ['Beto']); assert.equal(r.ruins.length, 1);
  assert.equal(S.contatos('Ana\t81955550001\nCaio\t81955550002', [{ tel: '+55 81 95555-0002' }], P.numero).novos.length, 1);
  const v = S.escrever([['=1+1', 'a;b']]); assert.ok(v.includes("'=1+1;\"a;b\""));
  assert.equal(S.contatos('', [], P.numero).novos.length, 0);
});
test('lembrete de conversa respeita a noite e as 24 h', () => {
  assert.equal(M.conversa({ ultimaDoContato: T }), T + 4 * R.HORA);
  const noite = T + 9 * R.HORA; // 19h: +4 h cai às 23h, vai para 8h
  assert.equal(M.conversa({ ultimaDoContato: noite }), Date.UTC(2027, 0, 5, 11));
  assert.equal(M.conversa({ ultimaDoContato: T - 12 * R.HORA, lembretes: 1, ultimaNossa: T }), T + 10 * R.HORA);
  assert.equal(M.conversa({ ultimaDoContato: T, saiu: true }), null);
  assert.equal(M.conversa({ ultimaDoContato: Date.UTC(2027, 0, 4, 9), lembretes: 1 }), null); // 6h: +22 h = 4h, e às 8h já venceu
});
test('lembrete de reunião', () => {
  assert.equal(M.reuniao(Date.UTC(2027, 0, 5, 18)), Date.UTC(2027, 0, 5, 15));
  assert.equal(M.reuniao(Date.UTC(2027, 0, 5, 12)), Date.UTC(2027, 0, 4, 21)); // 9h: véspera às 18h
  const ig = { canal: 'instagram', ultimaDoContato: T };
  assert.equal(M.viaReuniao({ ...ig, quando: T + 5 * R.HORA }), 'instagram');
  assert.equal(M.viaReuniao({ ...ig, quando: T + 30 * R.HORA }), 'equipe');
  assert.equal(M.viaReuniao({ ...ig, whatsappFalou: true, quando: T + 90 * R.HORA }), 'whatsapp');
});
