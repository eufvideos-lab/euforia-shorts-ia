// Áudio vira texto e segue como mensagem. E a busca do Instagram, enquanto a Meta não avisa sozinha.
const { test, before, after, beforeEach } = require('node:test'), assert = require('node:assert/strict'), http = require('node:http');
const avisos = require('../avisos');
let dono, banco, cofre, ig, falso, conexoes, conversas, ouvir, E, IG, ZAP, pedidos, ouvido, n = 0;

before(async () => {
  ({ dono, banco, cofre } = await require('./base')()); ig = await require('./instagram-falso')();
  // faz os dois papéis: devolve o áudio (WhatsApp) e transcreve (ouvido)
  falso = http.createServer((q, r) => { const p = []; q.on('data', x => p.push(x)).on('end', () => {
    const [st, j] = q.url === '/saude' ? [200, 'ok'] : q.url === '/ouvir' ? ouvido(Buffer.concat(p).toString()) : [200, { base64: Buffer.from('som ' + JSON.parse(Buffer.concat(p)).message.key.id).toString('base64') }];
    r.writeHead(st); r.end(JSON.stringify(j)); }); });
  await new Promise(f => falso.listen(0, '127.0.0.1', f));
});
after(async () => { falso.closeAllConnections(); falso.close(); ig.fechar(); await banco.fechar(); await dono.fechar(); });
beforeEach(async () => {
  await dono.fora('delete from crm.empresas'); pedidos = []; const base = `http://127.0.0.1:${falso.address().port}`;
  const redes = { instagram: require('../redes/instagram')({ base: ig.base }), whatsapp_nao_oficial: require('../redes/whatsapp').naoOficial({ base }) };
  conexoes = require('../conexoes')({ banco, cofre, redes }); ouvir = require('../ouvir')({ banco, conexoes, redes, enderecos: [base] });
  conversas = require('../conversas')({ banco, fila: {}, ouvir, ia: async (i, c) => { pedidos.push(c); return { texto: '{"acao":"responder","mensagens":["Certo!"],"nota":5}', uso: {} }; } }); ouvir.avisar = conversas.ouvida;
  [{ id: E }] = await dono.fora(`insert into crm.empresas (nome, assistente_em) values ('Marina', '{instagram,whatsapp}') returning id`);
  const nova = async (rede, conta, externo, token) => { const [{ id }] = await dono.fora(`insert into crm.conexoes (empresa_id, rede, conta, externo_id, situacao) values ($1,$2,$3,$4,'conectada') returning id`, [E, rede, conta, externo]);
    await dono.fora('insert into crm.credenciais (conexao_id, empresa_id, cifrado) values ($1,$2,$3)', [id, E, cofre.fechar(token, id)]); return id; };
  IG = await nova('instagram', 'conta', '100', ig.token); ZAP = await nova('whatsapp_nao_oficial', '5581', 'marina', 'k');
  await dono.fora(`insert into crm.regras (empresa_id, nome, gatilho, palavras, abertura, ativa) values ($1,'EQUIPE','comentario','{equipe}','Oi! Quantas pessoas você lidera?',true)`, [E]);
});

const zap = message => avisos.separarComum({ event: 'messages.upsert', instance: 'marina', data: { key: { id: `z${++n}`, remoteJid: '5581988887777@s.whatsapp.net' }, message, messageTimestamp: Math.floor(Date.now() / 1000) } });
const chega = async l => { await avisos.guardar(banco, l); await conversas.rodada(); };
const escuta = () => ouvir.rodada(ouvir.enderecos[0]);
const responde = async () => { await dono.fora('update crm.conversas set responder_em=now() where responder_em is not null'); await conversas.rodada(); };
const saidas = async () => (await dono.fora('select corpo from crm.tarefas order by marcada_para')).map(t => t.corpo.texto);
const agora = async () => dono.fora('update crm.audios set ouvir_em=now()');

test('áudio vira texto, espera ser ouvido e a resposta leva a conversa inteira', async () => {
  ouvido = som => [200, { texto: 'quero saber o preço, ' + som, segundos: 12.4 }];
  await chega(zap({ audioMessage: { seconds: 12 } })); await chega(zap({ conversation: 'pode ser hoje?' }));
  await responde(); assert.equal(pedidos.length, 0); // ainda não ouviu: não responde pela metade
  await escuta(); await responde(); assert.equal(pedidos.length, 1);
  assert.match(pedidos[0], /PESSOA: \(por áudio\) quero saber o preço, som z1\nPESSOA: pode ser hoje\?/);
  assert.deepEqual((await dono.fora(`select midia from crm.mensagens where midia is not null`))[0].midia, { audio: true, segundos: 12.4 });
  assert.equal(+(await dono.fora(`select quantidade from crm.uso where item='audio_segundos'`))[0].quantidade, 12);
  assert.equal((await dono.fora('select * from crm.audios')).length, 0);
});

test('o que a pessoa diz no áudio vale como escrito: parar e chamar alguém', async () => {
  ouvido = () => [200, { texto: 'Quero falar com uma pessoa.', segundos: 3 }]; await chega(zap({ audioMessage: {} })); await escuta();
  assert.equal((await dono.fora('select quem from crm.conversas'))[0].quem, 'pessoa');
  ouvido = () => [200, { texto: 'Pare.', segundos: 1 }]; await chega(zap({ audioMessage: {} })); await escuta();
  assert.ok((await dono.fora('select saiu_em from crm.contatos'))[0].saiu_em); assert.equal((await saidas()).length, 1);
});

test('ouvido fora do ar: tenta 3 vezes, pede para escrever e, no segundo, passa para a equipe', async () => {
  let vezes = 0; ouvido = () => { vezes++; return [500, {}]; };
  await chega(zap({ audioMessage: {} })); await escuta(); assert.equal(vezes, 1); assert.equal((await saidas()).length, 0);
  await agora(); await escuta(); await agora(); await escuta(); assert.equal(vezes, 3); assert.match((await saidas())[0], /Pode me escrever/);
  ouvido = () => [422, {}]; await chega(zap({ audioMessage: {} })); await escuta(); // arquivo ruim: não insiste
  assert.equal((await dono.fora('select motivo_pessoa from crm.conversas'))[0].motivo_pessoa, 'mandou áudios que não deu para ouvir');
});

test('áudio longo demais ou esquecido na fila não ocupa o ouvido', async () => {
  let vezes = 0; ouvido = () => { vezes++; return [200, { texto: 'x', segundos: 1 }]; };
  await chega(zap({ audioMessage: { seconds: 900 } })); assert.match((await saidas())[0], /Pode me escrever/);
  await chega(zap({ audioMessage: {} })); await dono.fora(`update crm.audios set chegou_em=now() - interval '20 minutes'`); await escuta(); assert.equal(vezes, 0);
});

test('busca do Instagram: ignora o antigo, acha o novo uma vez só e para quando a Meta avisa sozinha', async () => {
  const em = d => new Date(d).toISOString().replace(/\.\d+Z/, '+0000'), eu = { id: '100', username: 'conta' }, rafa = { id: '7', username: 'rafa' };
  const dm = (id, from, message, d = Date.now()) => ({ id, created_time: em(d), from, to: { data: [from === eu ? rafa : eu] }, message });
  const busca = async () => { await dono.fora('update crm.conexoes set buscar_em=now()'); await conexoes.buscar(); await conversas.rodada(); };
  const velho = Date.now() - 86400e3;
  ig.posts = [{ id: 'p1', comments_count: 1 }]; ig.comentarios.p1 = [{ id: 'a1', text: 'equipe', timestamp: em(velho), from: rafa }]; ig.conversas = [{ id: 'k', messages: { data: [dm('m1', rafa, 'oi velho', velho)] } }];
  await busca(); assert.equal((await dono.fora('select * from crm.eventos')).length, 0);
  ig.posts[0].comments_count = 3; ig.comentarios.p1.unshift({ id: 'a2', text: 'equipe', timestamp: em(Date.now() + 1000), from: rafa }, { id: 'a3', text: 'equipe obrigado', timestamp: em(Date.now() + 1000), from: eu });
  await busca(); assert.deepEqual(await saidas(), ['Oi! Quantas pessoas você lidera?']); // o comentário da própria conta não conta
  ig.conversas[0].messages.data.unshift(dm('m2', rafa, 'somos 12', Date.now() + 1000), dm('m3', eu, 'Oi! Quantas pessoas você lidera?', Date.now() + 1000));
  await busca(); await busca(); await responde(); assert.equal(pedidos.length, 1); assert.match(pedidos[0], /somos 12/);
  assert.equal((await dono.fora('select quem from crm.conversas'))[0].quem, 'robo'); // o eco da nossa mensagem não é a equipe
  assert.equal((await dono.fora(`select * from crm.eventos`)).length, 3);
  await avisos.guardar(banco, avisos.separar({ object: 'instagram', entry: [{ id: '100', messaging: [{ sender: { id: '7' }, recipient: { id: '100' }, timestamp: Date.now(), message: { mid: 'm9', text: 'ok' } }] }] }));
  await dono.fora('update crm.conexoes set buscar_em=now()'); assert.equal(await conexoes.buscar(), 0);
});
