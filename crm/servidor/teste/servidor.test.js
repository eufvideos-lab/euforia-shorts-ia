// Precisa de um Postgres só para teste: CRM_TESTE_BANCO=postgres://dono@host/banco (o esquema crm dele é apagado).
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), { createHmac, randomBytes } = require('node:crypto');
const url = process.env.CRM_TESTE_BANCO;
if (!url) throw new Error('Defina CRM_TESTE_BANCO.');
const MIN = 60e3, DIA = 86400e3;
let dono, banco, cofre, ig, conexoes, fila, E, E2, C;

before(async () => {
  dono = require('../banco')(url);
  await dono.fora('drop schema if exists crm cascade');
  await dono.fora(fs.readFileSync(path.join(__dirname, '../../banco.sql'), 'utf8'));
  await dono.fora(`do $$ begin if not exists (select from pg_roles where rolname='crm_teste') then create role crm_teste login in role crm_app; end if; end $$`);
  const u = new URL(url); u.username = 'crm_teste'; banco = require('../banco')(u.href);
  cofre = require('../cofre')(randomBytes(32).toString('base64'));
});
after(async () => { ig && ig.fechar(); await banco.fechar(); await dono.fechar(); });

beforeEach(async () => {
  if (ig) ig.fechar();
  ig = await require('./instagram-falso')();
  const redes = { instagram: require('../redes/instagram')({ base: ig.base }) };
  conexoes = require('../conexoes')({ banco, cofre, redes }); fila = require('../fila')({ banco, conexoes, redes });
  await dono.fora('delete from crm.empresas');
  [{ id: E }] = await dono.fora(`insert into crm.empresas (nome) values ('A') returning id`);
  [{ id: E2 }] = await dono.fora(`insert into crm.empresas (nome) values ('B') returning id`);
  [{ id: C }] = await dono.fora(`insert into crm.conexoes (empresa_id, rede, conta) values ($1,'instagram','conta') returning id`, [E]);
  await conexoes.conectar(E, C, { token: 'bom', venceEm: Date.now() + 60 * DIA, renovaSozinha: true });
});

const con = async () => (await dono.fora('select * from crm.conexoes where id=$1', [C]))[0];
const tar = async id => (await dono.fora('select * from crm.tarefas where id=$1', [id]))[0];
const avisos = () => dono.fora('select para, tipo, texto from crm.avisos order by criado_em, para');
const post = (mais = {}) => fila.colocar(E, { conexaoId: C, tipo: 'publicar', chave: 'peca-1', corpo: { formato: 'reels', midias: ['https://x/v.mp4'], legenda: 'oi' }, ...mais });
const cedo = () => dono.fora(`update crm.tarefas set executar_em = now() - interval '1 second', enviada_em = enviada_em - interval '3 minutes'`);

test('guarda o token cifrado e recusa a conta errada sem perder o acesso atual', async () => {
  const [k] = await dono.fora('select cifrado from crm.credenciais');
  assert.ok(!k.cifrado.includes('bom')); assert.equal(cofre.abrir(k.cifrado, C), 'bom'); assert.throws(() => cofre.abrir(k.cifrado, E));
  ig.usuario = '999';
  await assert.rejects(conexoes.conectar(E, C, { token: 'bom' }), e => e.falha === 'outra_conta');
  assert.equal((await con()).situacao, 'conectada');
  assert.equal((await dono.fora('select cifrado from crm.credenciais'))[0].cifrado, k.cifrado);
});

test('uma empresa não enxerga a outra', async () => {
  await post();
  assert.equal((await banco.naEmpresa(E2, q => q('select * from crm.tarefas'))).length, 0);
  assert.equal((await banco.naEmpresa(E2, q => q('select * from crm.credenciais'))).length, 0);
  assert.equal((await banco.fora('select * from crm.conexoes')).length, 0);
  await assert.rejects(fila.colocar(E2, { conexaoId: C, tipo: 'publicar', corpo: {}, chave: 'x' }));
});

test('publica uma vez, esperando o vídeo ficar pronto', async () => {
  ig.demora = 1; const id = await post();
  assert.equal(await post(), null); // mesma peça não entra duas vezes
  await fila.rodada(); assert.equal((await tar(id)).situacao, 'na_fila'); assert.equal(ig.publicados.length, 0);
  await cedo(); await fila.rodada();
  assert.equal((await tar(id)).situacao, 'feita'); assert.equal(ig.publicados.length, 1); assert.equal(ig.n, 1); // aproveitou o mesmo rascunho
  await cedo(); await fila.rodada(); assert.equal(ig.publicados.length, 1);
});

test('carrossel que para no meio continua sem refazer as fotos', async () => {
  let vezes = 0; ig.defeito = k => (k === 'POST /100/media' && ++vezes === 2 ? 'corta' : null);
  const id = await post({ corpo: { formato: 'carrossel', midias: ['https://x/1.jpg', 'https://x/2.jpg'], legenda: 'oi' } });
  await fila.rodada(); assert.equal((await tar(id)).situacao, 'na_fila');
  await cedo(); await fila.rodada();
  assert.equal((await tar(id)).situacao, 'feita'); assert.equal(ig.n, 3);
  assert.deepEqual(ig.rascunhos.r3.corpo.children, ['r1', 'r2']);
});

test('publicou mas a resposta se perdeu: olha na rede e não repete', async () => {
  ig.defeito = k => (k.endsWith('media_publish') ? 'faz_e_corta' : null);
  const id = await post(); await fila.rodada();
  assert.equal((await tar(id)).enviou_sem_resposta, true);
  ig.defeito = null; await cedo(); await fila.rodada();
  assert.equal((await tar(id)).situacao, 'feita'); assert.equal(ig.publicados.length, 1);
});

test('o pedido se perdeu antes de publicar: olha, vê que não saiu e publica uma vez', async () => {
  ig.defeito = k => (k.endsWith('media_publish') ? 'corta' : null);
  const id = await post(); await fila.rodada(); ig.defeito = null;
  await cedo(); await fila.rodada(); assert.equal(ig.publicados.length, 0);
  await cedo(); await fila.rodada(); assert.equal((await tar(id)).situacao, 'feita'); assert.equal(ig.publicados.length, 1);
});

test('servidor desligado no meio da publicação: outra volta termina sem repetir', async () => {
  ig.defeito = k => (k.endsWith('media_publish') ? 'faz_e_corta' : null);
  const id = await post(); await fila.rodada(); ig.defeito = null;
  await dono.fora(`update crm.tarefas set situacao='fazendo'`); await dono.fora(`update crm.conexoes set ocupada_ate = now() + interval '5 minutes'`);
  await cedo(); assert.equal(await fila.rodada(), 0); // ainda reservada
  await dono.fora(`update crm.conexoes set ocupada_ate = now() - interval '1 second'`);
  await fila.rodada(); assert.equal((await tar(id)).situacao, 'feita'); assert.equal(ig.publicados.length, 1);
});

test('dois servidores ao mesmo tempo não pegam a mesma tarefa', async () => {
  await post(); await post({ chave: 'peca-2' });
  const n = await Promise.all(Array.from({ length: 6 }, () => banco.fora('select * from crm.pegar_tarefas(5)')));
  assert.equal(n.flat().length, 1); // uma por conta de cada vez
});

test('senha trocada: cai, avisa uma vez, guarda a fila, e tudo segue depois do novo acesso', async () => {
  ig.token = 'novo'; const id = await post(); await fila.rodada();
  let c = await con(); assert.equal(c.situacao, 'caiu'); assert.equal(c.falha, 'senha_trocada'); assert.equal(c.quem_resolve, 'cliente');
  await conexoes.conferir(E, C); await conexoes.conferir(E, C);
  assert.deepEqual((await avisos()).map(a => a.para + a.tipo).sort(), ['clientecaiu', 'euforiacaiu']);
  assert.ok(!(await avisos()).some(a => /rob[ôo]/i.test(a.texto)));
  await cedo(); assert.equal(await fila.rodada(), 0); assert.equal((await tar(id)).situacao, 'na_fila'); assert.equal((await tar(id)).tentativas, 0);
  await conexoes.conectar(E, C, { token: 'novo' });
  assert.equal((await con()).situacao, 'conectada'); assert.equal((await avisos()).filter(a => a.tipo === 'voltou').length, 2);
  await fila.rodada(); assert.equal((await tar(id)).situacao, 'feita'); assert.equal(ig.publicados.length, 1);
});

test('internet oscilou: tenta de novo quieto, sem assustar ninguém', async () => {
  ig.defeito = () => 'corta'; await conexoes.conferir(E, C);
  const c = await con(); assert.equal(c.situacao, 'tentando'); assert.equal((await avisos()).length, 0);
  assert.ok(new Date(c.proxima_em) - Date.now() < 2 * MIN);
  ig.defeito = null; await conexoes.conferir(E, C); assert.equal((await con()).situacao, 'conectada'); assert.equal((await avisos()).length, 0);
});

test('cliente entra de novo durante uma conferência antiga: o resultado velho não derruba', async () => {
  let entrou = false;
  ig.token = 'novo';
  const original = conexoes.conferir(E, C); // usa o token velho e vai receber erro
  ig.defeito = () => { if (!entrou) { entrou = true; } return null; };
  await conexoes.conectar(E, C, { token: 'novo' }); await original;
  await conexoes.conferir(E, C); assert.equal((await con()).situacao, 'conectada');
});

test('resultado antigo que chega depois do novo acesso é descartado', async () => {
  let solta; const espera = new Promise(f => { solta = f; });
  const lento = require('../conexoes')({ banco, cofre, redes: { instagram: { conferir: async () => { await espera; throw Object.assign(new Error('x'), { falha: 'senha_trocada' }); } } } });
  const velha = lento.conferir(E, C); await new Promise(f => setTimeout(f, 50));
  await conexoes.conectar(E, C, { token: 'bom' }); solta();
  assert.equal(await velha, null); assert.equal((await con()).situacao, 'conectada'); assert.equal((await avisos()).length, 0);
});

test('a Meta parou de mandar os avisos: o vigia religa', async () => {
  ig.assinados = []; await conexoes.conferir(E, C); assert.deepEqual(ig.assinados, ['comments', 'messages']);
});

test('autorização perto de vencer renova sozinha; sem conseguir, avisa a Euforia uma vez', async () => {
  await dono.fora(`update crm.conexoes set vence_em = now() + interval '10 days'`);
  await conexoes.conferir(E, C); assert.ok(new Date((await con()).vence_em) - Date.now() > 50 * DIA);
  assert.equal((await conexoes.conferir(E, C)).situacao, 'conectada'); // já usa o token novo
  await dono.fora(`update crm.conexoes set vence_em = now() + interval '6 days', renovar_em = null`);
  ig.defeito = k => (k.includes('refresh') ? [400, 2] : null);
  await conexoes.conferir(E, C); await conexoes.conferir(E, C);
  const a = await avisos(); assert.equal(a.length, 1); assert.match(a[0].texto, /vence em 7 dias|vence em \d dias/);
});

test('erro de um pedido não derruba a conta', async () => {
  ig.defeito = k => (k.endsWith('/messages') ? [400, 10, 2534022, 'fora da janela'] : null);
  const id = await fila.colocar(E, { conexaoId: C, tipo: 'responder', chave: 'd1', corpo: { modo: 'direct', para: '7', texto: 'oi' } });
  await fila.rodada(); assert.equal((await tar(id)).situacao, 'pessoa'); assert.equal((await con()).situacao, 'conectada'); assert.equal((await avisos()).length, 0);
});

test('direct com resposta perdida vai para uma pessoa; comentário confere e fecha', async () => {
  ig.defeito = k => (k.startsWith('POST') ? 'faz_e_corta' : null);
  const d = await fila.colocar(E, { conexaoId: C, tipo: 'responder', chave: 'd1', corpo: { modo: 'direct', para: '7', texto: 'oi' } });
  await fila.rodada();
  const r = await fila.colocar(E, { conexaoId: C, tipo: 'responder', chave: 'c1', corpo: { modo: 'comentario', comentario: 'c1', texto: 'Te chamei' } });
  await fila.rodada(); ig.defeito = null; await cedo(); await fila.rodada(); await fila.rodada();
  assert.equal((await tar(d)).situacao, 'pessoa'); assert.equal(ig.diretos.length, 1);
  assert.equal((await tar(r)).situacao, 'feita'); assert.equal(ig.respostas.length, 1);
});

test('resposta fora do prazo e publicação muito atrasada não saem', async () => {
  const r = await fila.colocar(E, { conexaoId: C, tipo: 'responder', chave: 'd1', valeAte: Date.now() - MIN, corpo: { modo: 'direct', para: '7', texto: 'oi' } });
  await fila.rodada(); assert.equal((await tar(r)).situacao, 'cancelada');
  const p = await post({ em: Date.now() - 7 * 60 * MIN }); await fila.rodada();
  assert.equal((await tar(p)).situacao, 'pessoa'); assert.equal(ig.publicados.length + ig.diretos.length, 0);
});

test('porta: só aceita aviso assinado, guarda uma vez, na empresa certa, e diz se o vigia parou', async () => {
  const s = require('../index').porta({ banco, segredos: ['seg'], senhaMeta: 'abc' }); await new Promise(f => s.listen(0, '127.0.0.1', f));
  const b = `http://127.0.0.1:${s.address().port}`;
  const corpo = JSON.stringify({ object: 'instagram', entry: [
    { id: '100', changes: [{ field: 'comments', value: { id: 'c9', text: 'EU QUERO ç', from: { id: '7' } } }, { field: 'comments', value: { id: 'c10', text: 'nossa', from: { id: '100' } } }] },
    { id: '100', messaging: [{ sender: { id: '7' }, message: { mid: 'm1', text: 'oi', reply_to: { story: { id: '1' } } } }] },
    { id: '555', messaging: [{ sender: { id: '7' }, message: { mid: 'm2', text: 'conta de outro' } }] }] });
  const manda = (a, x = corpo) => fetch(`${b}/avisos/meta`, { method: 'POST', body: x, headers: { 'x-hub-signature-256': a } }).then(r => r.status);
  const certa = 'sha256=' + createHmac('sha256', 'seg').update(corpo).digest('hex');
  assert.equal(await manda('sha256=00'), 401); assert.equal(await manda(certa, corpo + ' '), 401);
  assert.equal(await manda(certa), 200); assert.equal(await manda(certa), 200);
  const e = await dono.fora('select empresa_id, externo_id, gatilho from crm.eventos order by 2');
  assert.deepEqual(e, [{ empresa_id: E, externo_id: 'c:c9', gatilho: 'comentario' }, { empresa_id: E, externo_id: 'm:m1', gatilho: 'resposta_story' }]);
  assert.equal((await fetch(`${b}/avisos/meta?hub.verify_token=errada&hub.challenge=1`)).status, 403);
  assert.equal(await (await fetch(`${b}/avisos/meta?hub.verify_token=abc&hub.challenge=42`)).text(), '42');
  await conexoes.rodada(); await fila.rodada(); assert.equal((await fetch(`${b}/saude`)).status, 200);
  await dono.fora(`update crm.batimentos set em = now() - interval '1 hour' where parte='vigia'`);
  const r = await fetch(`${b}/saude`); assert.equal(r.status, 503); assert.equal(await r.text(), 'parado: vigia');
  s.closeAllConnections(); s.close();
});
