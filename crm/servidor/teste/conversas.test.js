// Do aviso da rede até a resposta na fila, com a IA trocada por uma função.
const { test, before, after, beforeEach } = require('node:test'), assert = require('node:assert/strict');
const avisos = require('../avisos');
let dono, banco, fila, conversas, E, IG, ZAP, resposta, pedidos, n = 0;
const J = o => ({ texto: JSON.stringify({ mensagens: [], nota: 5, ...o }), uso: { ia_entrada: 10, ia_saida: 5 } });

before(async () => { ({ dono, banco } = await require('./base')()); });
after(async () => { await banco.fechar(); await dono.fechar(); });
beforeEach(async () => {
  await dono.fora('delete from crm.empresas'); pedidos = [];
  fila = require('../fila')({ banco, conexoes: {}, redes: {} });
  conversas = require('../conversas')({ banco, fila, ia: async (i, c) => { pedidos.push(c); return typeof resposta === 'function' ? resposta() : resposta; } });
  const agenda = { dias: [1, 2, 3, 4, 5], blocos: [['09:00', '12:00'], ['14:00', '17:30']], duracao: 30, antecedenciaMin: 120, bloqueios: [] };
  [{ id: E }] = await dono.fora(`insert into crm.empresas (nome, assistente_em, agenda, robo) values ('Marina', '{instagram,whatsapp}', $1, $2) returning id`, [agenda, { assistente: 'Lia', oferta: 'Mentoria por R$ 4.800', respostas: [], qualificar: ['tamanho da equipe'], tom: 'breve', reuniao: 'conversa', oque: 'x' }]);
  [{ id: IG }] = await dono.fora(`insert into crm.conexoes (empresa_id, rede, conta, externo_id, situacao) values ($1,'instagram','marina','100','conectada') returning id`, [E]);
  [{ id: ZAP }] = await dono.fora(`insert into crm.conexoes (empresa_id, rede, conta, externo_id, situacao) values ($1,'whatsapp_nao_oficial','(81) 95555-0148','marina','conectada') returning id`, [E]);
  await dono.fora(`insert into crm.regras (empresa_id, nome, gatilho, palavras, resposta_publica, abertura, ativa) values ($1,'EQUIPE','comentario','{equipe}','{Te chamei no direct!}','Oi! Quantas pessoas você lidera?',true)`, [E]);
});

const insta = (texto, mais = {}) => avisos.separar({ object: 'instagram', entry: [{ id: '100', messaging: [{ sender: { id: '7' }, recipient: { id: '100' }, timestamp: Date.now(), message: { mid: `m${++n}`, text: texto, ...mais } }] }] });
const comenta = (texto, id = `c${++n}`) => avisos.separar({ object: 'instagram', entry: [{ id: '100', changes: [{ field: 'comments', value: { id, text: texto, from: { id: '7', username: 'rafa' }, media: { id: 'p1' } } }] }] });
const zap = (mensagem, key = {}) => avisos.separarComum({ event: 'messages.upsert', instance: 'marina', data: { key: { id: `z${++n}`, fromMe: false, remoteJid: '5581988887777@s.whatsapp.net', ...key }, pushName: 'Rafael', message: mensagem, messageTimestamp: Math.floor(Date.now() / 1000) } });
const chega = async l => { await avisos.guardar(banco, l); await conversas.rodada(); };
const responde = async () => { await dono.fora(`update crm.conversas set responder_em = now() where responder_em is not null`); await conversas.rodada(); };
const saidas = async () => (await dono.fora(`select conexao_id, corpo from crm.tarefas order by marcada_para`)).map(t => ({ ig: t.conexao_id === IG, modo: t.corpo.modo, para: t.corpo.para, texto: t.corpo.texto }));
const conversa = async canal => (await dono.fora('select * from crm.conversas where canal=$1', [canal]))[0];

test('comentário com a palavra: responde no post, chama no direct uma vez por dia; sem a palavra, nada', async () => {
  await chega(comenta('que legal')); assert.equal((await saidas()).length, 0);
  await chega(comenta('Equipe!', 'cX')); await chega(comenta('Equipe!', 'cX')); await chega(comenta('equipe de novo'));
  assert.deepEqual((await saidas()).map(s => [s.modo, s.texto]), [['comentario', 'Te chamei no direct!'], ['privada', 'Oi! Quantas pessoas você lidera?']]);
  assert.equal((await dono.fora('select * from crm.contatos')).length, 1);
});

test('duas mensagens seguidas viram uma resposta só, com a conversa inteira', async () => {
  resposta = J({ acao: 'responder', mensagens: ['Entendi!', 'Quantas pessoas?'], nota: 8, nome: 'Rafael', resumo: 'quer mentoria' });
  await chega(insta('oi')); await chega(insta('quero saber da mentoria'));
  assert.equal(pedidos.length, 0); // espera a pessoa terminar
  await responde(); assert.equal(pedidos.length, 1); assert.match(pedidos[0], /PESSOA: oi\nPESSOA: quero saber/);
  assert.deepEqual((await saidas()).map(s => s.texto), ['Entendi!', 'Quantas pessoas?']);
  const [g] = await dono.fora('select etapa, nota, resumo from crm.negocios'); assert.deepEqual(g, { etapa: 'qualificado', nota: 8, resumo: 'quer mentoria' });
  assert.equal(+(await dono.fora(`select quantidade from crm.uso where item='ia_entrada'`))[0].quantidade, 10);
  await responde(); assert.equal(pedidos.length, 1);
  // a segunda mensagem só sai depois da primeira
  await dono.fora(`update crm.tarefas set executar_em = now() + interval '1 minute' where corpo->>'texto'='Entendi!'`);
  assert.equal((await banco.fora('select * from crm.pegar_tarefas(5)')).length, 0);
});

test('a pessoa escreve enquanto a IA pensa: a resposta velha não sai', async () => {
  resposta = async () => { await avisos.guardar(banco, insta('na verdade esquece')); await conversas.receber(E, `m:m${n}`); return J({ acao: 'responder', mensagens: ['velha'] }); };
  await chega(insta('oi')); await responde(); assert.equal((await saidas()).length, 0);
  resposta = J({ acao: 'responder', mensagens: ['nova'] }); await responde(); assert.deepEqual((await saidas()).map(s => s.texto), ['nova']);
});

test('marca reunião e leva para o WhatsApp como a mesma pessoa', async () => {
  resposta = J({ acao: 'marcar', horario: 'h1' });
  await chega(insta('pode ser')); await responde();
  assert.equal((await dono.fora('select * from crm.reunioes')).length, 1);
  const s = await saidas(); assert.match(s[0].texto, /^Marcado: /);
  const cod = decodeURIComponent(s[1].texto).match(/Código (\w{6})/)[1];
  await chega(zap({ conversation: `Oi, vim do Instagram. Código ${cod}` }));
  assert.equal((await dono.fora('select * from crm.contatos')).length, 1); assert.equal((await dono.fora('select telefone from crm.contatos'))[0].telefone, '5581988887777');
  const u = (await saidas()).pop(); assert.equal(u.ig, false); assert.match(u.texto, /Achei você! Sua conversa está marcada/);
  await chega(zap({ conversation: `Código ${cod}` }, { remoteJid: '5511900000000@s.whatsapp.net' })); // código já usado: é outra pessoa
  assert.equal((await dono.fora('select * from crm.contatos')).length, 2);
});

test('duas pessoas escolhem o mesmo horário ao mesmo tempo: uma fica, a outra recebe opções', async () => {
  resposta = async () => { await new Promise(f => setTimeout(f, 80)); return J({ acao: 'marcar', horario: 'h1' }); };
  await avisos.guardar(banco, [...insta('sim'), ...zap({ conversation: 'sim' })]); await conversas.rodada(); await responde();
  assert.equal((await dono.fora('select * from crm.reunioes')).length, 1);
  const t = (await saidas()).map(s => s.texto); assert.equal(t.filter(x => /^Marcado/.test(x)).length, 1); assert.equal(t.filter(x => /acabou de ser ocupado/.test(x)).length, 1);
});

test('assuntos de pessoa, pedido para sair, áudio e equipe respondendo pelo celular', async () => {
  await chega(insta('quero falar com uma pessoa')); let k = await conversa('instagram'); assert.equal(k.quem, 'pessoa');
  await chega(insta('oi?')); await responde(); assert.equal(pedidos.length, 0); assert.equal((await saidas()).length, 1);
  await chega(zap({ audioMessage: {} })); assert.match((await saidas()).pop().texto, /Não consegui ouvir.*Pode me escrever/);
  await chega(zap({ audioMessage: {} })); k = await conversa('whatsapp'); assert.equal(k.motivo_pessoa, 'mandou áudios que não deu para ouvir');
  await dono.fora(`update crm.conversas set quem='robo'`);
  const nossa = (await saidas()).pop().texto, antes = (await dono.fora('select * from crm.mensagens')).length;
  await chega(zap({ conversation: nossa }, { fromMe: true })); assert.equal((await conversa('whatsapp')).quem, 'robo'); assert.equal((await dono.fora('select * from crm.mensagens')).length, antes);
  await chega(zap({ conversation: 'Oi, é a Marina' }, { fromMe: true })); assert.equal((await conversa('whatsapp')).quem, 'pessoa');
  await chega(zap({ conversation: 'pare' })); assert.ok((await dono.fora(`select saiu_em from crm.contatos where telefone is not null`))[0].saiu_em);
});

test('grupo, status e figurinha não viram atendimento; assistente desligado não responde', async () => {
  await chega([...zap({ conversation: 'oi' }, { remoteJid: '1@g.us' }), ...zap({ conversation: 'oi' }, { remoteJid: 'status@broadcast' }), ...zap({ stickerMessage: {} })]);
  assert.equal((await dono.fora('select * from crm.contatos')).length, 0);
  await dono.fora(`update crm.empresas set assistente_em='{}'`); await chega(zap({ conversation: 'oi' })); await responde();
  assert.equal((await saidas()).length, 0); assert.equal((await conversa('whatsapp')).motivo_pessoa, 'assistente desligado');
});

test('IA fora do ar ou com valor inventado: vai para a equipe, nada errado sai', async () => {
  resposta = J({ acao: 'responder', mensagens: ['Fica R$ 99'] }); await chega(insta('quanto custa?')); await responde();
  assert.equal((await saidas()).length, 0); assert.match((await conversa('instagram')).motivo_pessoa, /valor que não está/);
  resposta = () => { throw new Error('fora'); }; await chega(zap({ conversation: 'oi' })); await responde(); await responde(); assert.equal((await conversa('whatsapp')).quem, 'robo');
  await responde(); assert.equal((await conversa('whatsapp')).motivo_pessoa, 'a inteligência não respondeu');
});

test('aviso com defeito sai da frente depois de 5 vezes e não trava os outros', async () => {
  resposta = J({ acao: 'responder', mensagens: ['ok'] });
  await dono.fora(`insert into crm.eventos (empresa_id, externo_id, gatilho, corpo, recebido_em) values ($1,'ruim','comentario',$2, now() - interval '1 hour')`, [E, { conexao: IG }]);
  await chega(insta('oi')); assert.ok(await conversa('instagram'));
  for (let i = 0; i < 4; i++) await conversas.rodada();
  assert.ok((await dono.fora(`select tratado_em from crm.eventos where externo_id='ruim'`))[0].tratado_em);
});

test('queda avisada pelo próprio WhatsApp: o vigia confere na hora', async () => {
  await dono.fora(`update crm.conexoes set proxima_em = now() + interval '1 hour'`);
  await avisos.guardar(banco, avisos.separarComum({ event: 'CONNECTION_UPDATE', instance: 'marina', data: { state: 'close' } }));
  assert.deepEqual((await banco.fora('select conexao_id from crm.pegar_conferencias(5)')).map(x => x.conexao_id), [ZAP]);
});
