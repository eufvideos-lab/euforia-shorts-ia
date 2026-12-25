// Os dois caminhos do WhatsApp contra um servidor de mentira.
const { test } = require('node:test'), assert = require('node:assert/strict'), http = require('node:http');
const zap = require('../redes/whatsapp');

async function falso(resposta) {
  const s = http.createServer((q, r) => { const p = []; q.on('data', x => p.push(x)).on('end', () => { const [st, j] = resposta(q, p.length ? JSON.parse(Buffer.concat(p)) : null); r.writeHead(st); r.end(JSON.stringify(j)); }); });
  await new Promise(f => s.listen(0, '127.0.0.1', f));
  return { base: `http://127.0.0.1:${s.address().port}`, fechar: () => { s.closeAllConnections(); s.close(); } };
}

test('não oficial: sabe quando está ligado, quando caiu e manda com a chave no cabeçalho', async () => {
  let estado = 'open', visto;
  const f = await falso((q, c) => { visto = { url: q.url, chave: q.headers.apikey, c }; return q.method === 'GET' ? [200, { instance: { state: estado } }] : [201, { key: { id: 'W1' } }]; });
  const r = zap.naoOficial(f), c = { externoId: 'cliente 1', token: 'k' };
  await r.conferir(c); assert.equal(visto.url, '/instance/connectionState/cliente%201'); assert.equal(visto.chave, 'k');
  estado = 'close'; await assert.rejects(r.conferir(c), e => e.falha === 'sessao_encerrada');
  estado = 'connecting'; await assert.rejects(r.conferir(c), e => e.falha === 'sem_internet');
  assert.deepEqual(await r.responder(c, { para: '+55 (81) 9', texto: 'oi' }), { externoId: 'W1' }); assert.deepEqual(visto.c, { number: '55819', text: 'oi' });
  f.fechar();
});

test('oficial: confere o número e separa queda de pedido recusado', async () => {
  let r = [200, { display_phone_number: '+55 81 9999-0000' }];
  const f = await falso(() => r), z = zap.oficial(f), c = { externoId: '1', token: 't', conta: '558199990000' };
  await z.conferir(c);
  await assert.rejects(z.conferir({ ...c, conta: '1' }), e => e.falha === 'outra_conta');
  r = [400, { error: { code: 131047, message: 'fora das 24 h' } }]; await assert.rejects(z.responder(c, { para: '1', texto: 'a' }), e => e.falha === 'pedido' && !e.incerta);
  r = [500, { error: { code: 2 } }]; await assert.rejects(z.responder(c, { para: '1', texto: 'a' }), e => e.falha === 'rede_fora' && e.incerta);
  f.fechar();
  const vazia = await falso(() => []); vazia.fechar();
  await assert.rejects(zap.oficial(vazia).responder(c, { para: '1', texto: 'a' }), e => e.falha === 'sem_internet' && !e.incerta); // nem saiu daqui
});

test('a senha do aviso e a leitura da IA', async () => {
  const { senhaVale } = require('../avisos');
  assert.equal(senhaVale('a', 'a'), true); assert.equal(senhaVale('b', 'a'), false); assert.equal(senhaVale('', ''), false); assert.equal(senhaVale(undefined, undefined), false);
  let pedido; const cliente = { messages: { create: async p => { pedido = p; return { stop_reason: p.messages[0].content, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{}' }], usage: { input_tokens: 1, output_tokens: 2 } }; } } };
  const ia = require('../ia')({ cliente });
  assert.equal((await ia('i', 'end_turn')).texto, '{}'); assert.equal((await ia('i', 'refusal')).texto, ''); assert.equal((await ia('i', 'max_tokens')).texto, '');
  assert.equal(pedido.system[0].cache_control.type, 'ephemeral');
});
