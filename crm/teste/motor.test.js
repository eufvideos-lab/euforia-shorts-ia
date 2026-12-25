const test = require('node:test'), assert = require('node:assert/strict');
const R = require('../motor/regras.js'), A = require('../motor/agenda.js'), C = require('../motor/cerebro.js');
const T = Date.UTC(2027, 0, 4, 13); // segunda, 10h no Recife
const ig = x => R.podeEnviar({ canal: 'instagram', agora: T, eventoEm: T, ...x });
const wa = x => R.podeEnviar({ canal: 'whatsapp', agora: T, ...x });

test('comentário recebe uma resposta privada, até 7 dias', () => {
  assert.equal(ig({ gatilho: 'comentario' }).modo, 'resposta_privada');
  assert.equal(ig({ gatilho: 'comentario', privadaEnviada: true }).pode, false);
  assert.equal(ig({ gatilho: 'comentario', eventoEm: T - 7 * R.DIA }).pode, false);
});
test('curtida e novo seguidor não abrem conversa', () => {
  for (const g of ['curtida', 'curtida_story', 'novo_seguidor']) assert.equal(ig({ gatilho: g }).pode, false);
});
test('janela de 24 h no direct', () => {
  assert.equal(ig({ gatilho: 'direct', ultimaDoContato: T - 23 * R.HORA }).pode, true);
  assert.equal(ig({ gatilho: 'direct', ultimaDoContato: T - 24 * R.HORA }).pode, false);
});
test('WhatsApp oficial pede modelo fora da janela; o não oficial não puxa conversa', () => {
  assert.equal(wa({ conexao: 'oficial', ultimaDoContato: T - 30 * R.HORA }).modo, 'modelo_aprovado');
  assert.equal(wa({ conexao: 'nao_oficial' }).pode, false);
  assert.equal(wa({ conexao: 'nao_oficial', ultimaDoContato: T - 1000 }).pode, true);
  assert.equal(wa({ conexao: 'nao_oficial', ultimaDoContato: T - 1000, enviadasHoje: 200 }).pode, false);
});
test('quem saiu ou está com uma pessoa não recebe robô', () => {
  assert.equal(wa({ conexao: 'oficial', ultimaDoContato: T, saiu: true }).pode, false);
  assert.equal(ig({ gatilho: 'direct', ultimaDoContato: T, humano: true }).pode, false);
  assert.equal(ig({ gatilho: 'direct', ultimaDoContato: T, seguidas: 3 }).pode, false);
});
test('escolha da regra: palavra inteira, sem acento, post ganha', () => {
  const g = { ativa: true, gatilho: 'comentario', palavras: ['LIDERANÇA'], id: 'geral' }, p = { ...g, post: 'p1', id: 'post' };
  assert.equal(R.escolherRegra({ gatilho: 'comentario', texto: 'quero lideranca!', post: 'p1' }, [g, p]).id, 'post');
  assert.equal(R.escolherRegra({ gatilho: 'comentario', texto: 'liderancas', post: 'p2' }, [g, p]), null);
  assert.equal(R.escolherRegra({ gatilho: 'comentario', texto: 'lindo' }, [{ ativa: true, gatilho: 'comentario', palavras: [] }]), null);
});
test('triagem', () => {
  assert.equal(R.triagem('Pare!').acao, 'sair');
  assert.equal(R.triagem('vou no Procon').motivo, 'jurídico');
  assert.equal(R.triagem('quero falar com uma pessoa').acao, 'humano');
  assert.equal(R.triagem('não quero parar de crescer').acao, 'robo');
});
test('lembretes: dois e só', () => {
  assert.equal(R.proximoLembrete({ ultimaDoContato: T }), T + 4 * R.HORA);
  assert.equal(R.proximoLembrete({ ultimaDoContato: T, lembretes: 1 }), T + 22 * R.HORA);
  assert.equal(R.proximoLembrete({ ultimaDoContato: T, lembretes: 2 }), null);
});
const cfg = { dias: [0, 1, 2, 3, 4, 5], blocos: [['09:00', '12:00'], ['14:00', '16:00']], duracao: 30, antecedenciaMin: 120, folga: 0 };
test('agenda: antecedência, ocupado, domingo e feriado', () => {
  const l = A.livres(cfg, [], T, 4);
  assert.equal(A.rotulo(l[0]), 'segunda, 04/01 às 14h');
  assert.ok(!A.livres(cfg, [{ inicio: l[0], fim: l[0] + 1 }], T, 4).includes(l[0]));
  assert.ok(A.livres(cfg, [], T, 300).every(t => A.local(t).getUTCDay() !== 0));
  assert.ok(A.rotulo(A.livres({ ...cfg, bloqueios: ['2027-01-04'] }, [], T, 1)[0]).startsWith('terça'));
});
test('feriados nacionais', () => {
  for (const d of ['2026-12-25', '2027-01-01', '2027-03-26', '2028-04-14']) assert.ok(A.feriado(d), d);
  assert.ok(!A.feriado('2027-03-25'));
  assert.equal(A.rotulo(A.livres(cfg, [], Date.UTC(2026, 11, 25, 11), 1)[0]), 'segunda, 28/12 às 09h');
});
const e = { nome: 'Marina', oque: 'x', assistente: 'Lia', reuniao: 'conversa', oferta: 'Mentoria por R$ 4.800,00', respostas: [], qualificar: ['a'], tom: 'leve' };
const H = [{ codigo: 'h1', rotulo: 'terça às 9h' }];
const conf = o => C.conferir(JSON.stringify(o), e, H);
test('conferência barra valor inventado, link, promessa e formato errado', () => {
  assert.equal(conf({ acao: 'responder', mensagens: ['Custa R$ 4.800'] }).acao, 'responder');
  assert.equal(conf({ acao: 'responder', mensagens: ['Faço por R$ 3.000'] }).acao, 'humano');
  assert.equal(conf({ acao: 'responder', mensagens: ['veja https://x.com'] }).acao, 'humano');
  assert.equal(conf({ acao: 'responder', mensagens: ['Garanto o resultado'] }).acao, 'humano');
  assert.equal(C.conferir('oi', e, H).acao, 'humano');
});
test('horário fora da lista nunca é marcado', () => {
  assert.equal(conf({ acao: 'marcar', horario: 'h1', mensagens: [] }).acao, 'marcar');
  const r = conf({ acao: 'marcar', horario: 'h9', mensagens: ['Marcado!'] });
  assert.equal(r.acao, 'responder'); assert.ok(r.mensagens[0].includes('terça às 9h'));
});
