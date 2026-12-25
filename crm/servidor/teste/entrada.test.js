const { test, before, after, beforeEach } = require('node:test'), assert = require('node:assert/strict'), http = require('node:http'), { randomBytes } = require('node:crypto');
let dono, banco, cofre, ig, entrada, conexoes, srv, falso, E, C, W, m, porta;
const QR = 'data:image/png;base64,AAAA';
before(async () => {
  ({ dono, banco, cofre } = await require('./base')());
  // Evolution e troca de código do Instagram, de mentira
  falso = http.createServer(async (q, r) => {
    const p = []; for await (const x of q) p.push(x); const corpo = Buffer.concat(p).toString(), u = new URL(q.url, 'http://x'), k = `${q.method} ${u.pathname.split('/').slice(1, 3).join('/')}`; m.pedidos.push([k, corpo, q.headers.apikey]);
    const ok = j => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(j)); };
    if (k === 'POST token') return m.troca(new URLSearchParams(corpo)) ? ok({ data: [{ access_token: 'curto', user_id: '100', permissions: m.permissoes }] }) : (r.writeHead(400), r.end('{"error_message":"x"}'));
    if (k === 'GET longo') return ok({ access_token: 'bom', expires_in: 5183944 });
    if (k === 'POST instance/create') return ok({ hash: 'chave-da-instancia', instance: {} });
    if (k === 'GET instance/connectionState') return ok({ instance: { state: m.aberta ? 'open' : 'close' } });
    if (k === 'GET instance/connect') return ok({ base64: QR, count: 1 });
    if (k === 'GET instance/fetchInstances') return ok([{ ownerJid: m.numero + '@s.whatsapp.net' }]);
    if (k === 'DELETE instance/logout') { m.aberta = false; return ok({}); }
    ok({});
  }); await new Promise(z => falso.listen(0, '127.0.0.1', z));
});
after(async () => { ig && ig.fechar(); srv && srv.close(); falso.closeAllConnections(); falso.close(); await banco.fechar(); await dono.fechar(); });
beforeEach(async () => {
  if (ig) ig.fechar(); if (srv) srv.close(); ig = await require('./instagram-falso')();
  m = { pedidos: [], aberta: false, numero: '558155550100', permissoes: 'instagram_business_basic,instagram_business_content_publish,instagram_business_manage_comments,instagram_business_manage_messages', troca: p => p.get('code') === 'certo' && p.get('client_secret') === 'seg' };
  const b = `http://127.0.0.1:${falso.address().port}`, redes = { instagram: require('../redes/instagram')({ base: ig.base }), whatsapp_nao_oficial: require('../redes/whatsapp').naoOficial({ base: b }) };
  conexoes = require('../conexoes')({ banco, cofre, redes });
  entrada = require('../entrada')({ banco, cofre, conexoes, chave: randomBytes(32).toString('base64'), endereco: 'https://crm.teste', instagram: { appId: '7', segredo: 'seg', trocar: b + '/token', longo: b + '/longo' }, whatsapp: { base: b, chave: 'geral', senhaAvisos: 'sa' } });
  srv = require('../index').porta({ banco, entrada }); await new Promise(z => srv.listen(0, '127.0.0.1', z)); porta = `http://127.0.0.1:${srv.address().port}`;
  await dono.fora('delete from crm.empresas'); [{ id: E }] = await dono.fora(`insert into crm.empresas (nome) values ('A') returning id`);
  [{ id: C }] = await dono.fora(`insert into crm.conexoes (empresa_id, rede, conta) values ($1,'instagram','@Conta') returning id`, [E]);
  [{ id: W }] = await dono.fora(`insert into crm.conexoes (empresa_id, rede, conta, numero_novo) values ($1,'whatsapp_nao_oficial','(81) 95555-0100',true) returning id`, [E]);
});
const con = async id => (await dono.fora('select * from crm.conexoes where id=$1', [id]))[0], guardados = () => dono.fora('select * from crm.credenciais');
const volta = async p => { const r = await fetch(`${porta}/entrar/instagram?${new URLSearchParams(p)}`); return { n: r.status, t: await r.text() }; };

test('Instagram: o link pede as quatro permissões e a volta conecta a conta certa', async () => {
  const u = new URL((await entrada.comecar(E, 'instagram')).abrir), state = u.searchParams.get('state');
  assert.equal(u.searchParams.get('scope').split(',').length, 4); assert.equal(u.searchParams.get('redirect_uri'), 'https://crm.teste/entrar/instagram');
  const r = await volta({ code: 'certo#_', state }); assert.equal(r.n, 200); assert.match(r.t, /conectado/);
  const c = await con(C); assert.equal(c.situacao, 'conectada'); assert.equal(c.externo_id, '100'); assert.equal(c.conta, 'conta'); assert.ok(c.vence_em && c.renova_sozinha);
  assert.equal(cofre.abrir((await guardados())[0].cifrado, C), 'bom');
});
test('Instagram: link mexido, cancelado, permissão faltando ou conta errada não guardam nada', async () => {
  const state = new URL((await entrada.comecar(E, 'instagram')).abrir).searchParams.get('state');
  assert.match((await volta({ code: 'certo', state: state.slice(0, -2) + 'xx' })).t, /não é válido/); assert.match((await volta({ code: 'certo' })).t, /não é válido/);
  assert.match((await volta({ error: 'access_denied', state })).t, /cancelada/); assert.match((await volta({ code: 'velho', state })).t, /não confirmou/);
  m.permissoes = 'instagram_business_basic,instagram_business_content_publish'; assert.match((await volta({ code: 'certo', state })).t, /comentários, mensagens/);
  m.permissoes = ''; await dono.fora(`update crm.conexoes set conta='@outra' where id=$1`, [C]); assert.match((await volta({ code: 'certo', state })).t, /@conta, mas o cadastro é @outra/);
  assert.equal((await guardados()).length, 0); assert.equal((await con(C)).situacao, 'falta_cliente');
});
test('WhatsApp: mostra o QR, conecta quando o número certo lê e cria a ligação uma vez só', async () => {
  assert.deepEqual(await entrada.comecar(E, 'whatsapp'), { qr: QR }); assert.deepEqual(await entrada.comecar(E, 'whatsapp'), { qr: QR });
  assert.equal(m.pedidos.filter(p => p[0] === 'POST instance/create').length, 1); assert.equal((await con(W)).situacao, 'falta_cliente');
  const w = JSON.parse(m.pedidos.find(p => p[0] === 'POST webhook/set')[1]).webhook; assert.equal(w.url, 'https://crm.teste/avisos/whatsapp'); assert.equal(w.headers['x-crm-senha'], 'sa');
  m.aberta = true; assert.deepEqual(await entrada.comecar(E, 'whatsapp'), { conectada: true });
  const c = await con(W); assert.equal(c.situacao, 'conectada'); assert.equal(c.externo_id, `crm-${W}`); assert.equal(m.pedidos.filter(p => p[0] === 'GET instance/connectionState').at(-1)[2], 'chave-da-instancia');
});
test('WhatsApp: outro número é desconectado na hora, e número que não é novo nem começa', async () => {
  await entrada.comecar(E, 'whatsapp'); m.aberta = true; m.numero = '5581988887777';
  await assert.rejects(entrada.comecar(E, 'whatsapp'), /final 7777/); assert.equal(m.aberta, false); assert.equal((await con(W)).situacao, 'falta_cliente');
  await dono.fora('update crm.conexoes set numero_novo=false where id=$1', [W]); await assert.rejects(entrada.comecar(E, 'whatsapp'), /número novo/);
});
