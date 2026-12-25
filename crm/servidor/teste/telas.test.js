const { test, before, after, beforeEach } = require('node:test'), assert = require('node:assert/strict'), { randomUUID } = require('node:crypto');
const S = require('../../motor/sincronia'), avisos = require('../avisos');
let dono, banco, cofre, telas, conversas, srv, url, E, OUTRA, C, pessoas, iaFez;
const P = { ana: randomUUID(), eq: randomUUID(), flau: randomUUID() }, ORIGEM = 'https://grupoeuforia.com.br';

before(async () => {
  ({ dono, banco, cofre } = await require('./base')());
  const fila = {}, redes = { whatsapp_nao_oficial: { conferir: async () => ({}) } }, conexoes = require('../conexoes')({ banco, cofre, redes });
  const ia = async () => { iaFez++; return { texto: '{"acao":"responder","mensagens":["oi"]}', uso: { ia_entrada: 10 } }; };
  conversas = require('../conversas')({ banco, fila, ia });
  telas = require('../telas')({ banco, conexoes, conversas, ia, entrar: async s => pessoas[s] || null });
  srv = require('../index').porta({ banco, api: require('../api')({ telas, origens: [ORIGEM] }) }); await new Promise(z => srv.listen(0, '127.0.0.1', z)); url = `http://127.0.0.1:${srv.address().port}/api/`;
});
after(async () => { srv.close(); await banco.fechar(); await dono.fechar(); });
beforeEach(async () => {
  iaFez = 0; await dono.fora('delete from crm.empresas');
  pessoas = { dona: { pessoa: P.ana, nome: 'Ana', email: 'ANA@x.com', produtos: ['crm'] }, atende: { pessoa: P.eq, nome: 'Edu', email: 'edu@x.com', produtos: ['crm'] }, casa: { pessoa: P.flau, nome: 'Casa', email: 'casa@x.com', produtos: ['crm', 'escola'] }, aluno: { pessoa: randomUUID(), nome: 'Al', email: 'al@x.com', produtos: ['escola'] }, solto: { pessoa: randomUUID(), nome: 'So', email: 'so@x.com', produtos: ['crm'] } };
  [{ id: E }] = await dono.fora(`insert into crm.empresas (nome, assistente_em) values ('Marina','{whatsapp}') returning id`); [{ id: OUTRA }] = await dono.fora(`insert into crm.empresas (nome) values ('Outra') returning id`);
  for (const [e, m, p] of [[E, 'ana@x.com', 'dono'], [E, 'edu@x.com', 'atendente'], [E, 'casa@x.com', 'euforia'], [OUTRA, 'casa@x.com', 'euforia']]) await dono.fora('insert into crm.usuarios (empresa_id, nome, email, papel) values ($1,$2,$2,$3)', [e, m, p]);
  [{ id: C }] = await dono.fora(`insert into crm.conexoes (empresa_id, rede, conta, externo_id, situacao, numero_novo) values ($1,'whatsapp_nao_oficial','81955550100','m1','conectada',true) returning id`, [E]);
  await dono.fora('insert into crm.credenciais values ($1,$2,$3)', [C, E, cofre.fechar('segredo-do-token', C)]);
});
const pedir = async (quem, caminho, corpo = {}) => { const r = await fetch(url + caminho, { method: 'POST', headers: { authorization: 'Bearer ' + quem, origin: ORIGEM }, body: JSON.stringify(corpo) }); return { n: r.status, ...(await r.json()) }; };
const mudar = (quem, ...mudancas) => pedir(quem, 'mudar', { empresa: E, mudancas });
const chega = async (texto, tel = '5581999990001', id = randomUUID()) => { await avisos.guardar(banco, avisos.separarComum({ event: 'messages.upsert', instance: 'm1', data: { key: { id, remoteJid: tel + '@s.whatsapp.net' }, pushName: 'Rui', message: { conversation: texto }, messageTimestamp: Date.now() / 1000 } })); for (const e of await banco.fora('select * from crm.eventos_parados(50)')) await conversas.receber(e.empresa_id, e.externo_id); };

test('só entra quem tem o CRM e só vê a própria empresa', async () => {
  assert.equal((await pedir('ninguem', 'estado')).n, 401); assert.equal((await pedir('aluno', 'estado')).n, 403); assert.equal((await pedir('solto', 'estado')).n, 403);
  const a = await pedir('dona', 'estado'); assert.equal(a.n, 200); assert.equal(a.empresa.nome, 'Marina'); assert.deepEqual(a.nomes.map(x => x.nome), ['Marina']);
  assert.equal((await pedir('dona', 'estado', { empresa: OUTRA })).n, 403); assert.equal((await pedir('dona', 'mudar', { empresa: OUTRA, mudancas: [{ em: 'empresa', campos: { nome: 'x' } }] })).n, 403);
  assert.deepEqual((await pedir('casa', 'estado')).nomes.map(x => x.nome), ['Marina', 'Outra']);
  assert.deepEqual((({ n, igual }) => ({ n, igual }))(await pedir('dona', 'estado', { marca: a.marca })), { n: 200, igual: true });
});
test('nenhum token sai para a tela e outra origem não recebe permissão', async () => {
  const t = JSON.stringify(await pedir('casa', 'estado')); assert.ok(!t.includes('segredo-do-token') && !/cifrado|externo_id|"m1"/.test(t));
  const r = await fetch(url + 'estado', { method: 'OPTIONS', headers: { origin: 'https://outro.com' } }); assert.equal(r.headers.get('access-control-allow-origin'), null);
});
test('a mensagem que chega aparece, a equipe responde e a resposta entra na fila uma vez', async () => {
  await chega('oi, quanto custa?'); const { empresa: e } = await pedir('atende', 'estado'), [l] = e.leads;
  assert.equal(l.nome, 'Rui'); assert.equal(l.tel, '(81) 99999-0001'); assert.equal(l.quem, 'robo'); assert.equal(l.msgs[0].texto, 'oi, quanto custa?');
  const d = structuredClone(e); d.leads[0].quem = 'pessoa'; d.leads[0].msgs.push({ de: 'pessoa', texto: 'Já te explico', canal: 'whatsapp' });
  const r = await mudar('atende', ...S.diferenca(e, d)), [m] = r.empresa.leads;
  assert.equal(r.n, 200); assert.equal(m.quem, 'pessoa'); assert.equal(m.msgs.at(-1).texto, 'Já te explico'); assert.equal(m.msgs.at(-1).de, 'pessoa'); assert.equal(m.msgs.at(-1).saindo, true);
  const t = await dono.fora('select corpo from crm.tarefas'); assert.equal(t.length, 1); assert.equal(t[0].corpo.texto, 'Já te explico');
  assert.equal((await dono.fora('select responder_em from crm.conversas'))[0].responder_em, null);
  // devolver: a última fala é nossa, então o assistente espera
  await mudar('atende', { em: 'leads', id: l.id, campos: { quem: 'robo' } }); assert.equal((await dono.fora('select responder_em from crm.conversas'))[0].responder_em, null);
  await mudar('atende', { em: 'leads', id: l.id, campos: { quem: 'pessoa' } }); await chega('e aí?'); await mudar('atende', { em: 'leads', id: l.id, campos: { quem: 'robo' } });
  assert.ok((await dono.fora('select responder_em from crm.conversas'))[0].responder_em);
});
test('fora das 24 h a mensagem é recusada e nada fica pela metade', async () => {
  await chega('oi'); await dono.fora(`update crm.conversas set ultima_do_contato = now() - interval '25 hours'`); const [l] = (await pedir('dona', 'estado')).empresa.leads;
  const r = await mudar('dona', { em: 'leads', id: l.id, campos: { nome: 'Rui Alves' } }, { em: 'mensagem', id: l.id, texto: 'olá' });
  assert.equal(r.n, 422); assert.match(r.erro, /24 h/); assert.equal((await pedir('dona', 'estado')).empresa.leads[0].nome, 'Rui'); assert.equal((await dono.fora('select * from crm.tarefas')).length, 0);
});
test('contato cadastrado à mão é o mesmo que chama depois, mesmo sem o nono dígito', async () => {
  const id = randomUUID(); const r = await mudar('dona', { em: 'leads', id, novo: { nome: 'Rui da Feira', tel: '(81) 99999-0001', valor: 1500, etapa: 'novo', etiquetas: ['feira'], origem: { conteudo: 'Planilha' } } });
  assert.equal(r.empresa.leads[0].valor, 1500); assert.equal(r.empresa.leads[0].origem.conteudo, 'Planilha');
  await chega('oi', '558199990001'); const { leads } = (await pedir('dona', 'estado')).empresa; assert.equal(leads.length, 1); assert.equal(leads[0].id, id); assert.equal(leads[0].nome, 'Rui da Feira'); assert.equal(leads[0].msgs.length, 1);
});
test('funil, agenda, palavra e conteúdo ficam guardados', async () => {
  await chega('oi'); const [l] = (await pedir('dona', 'estado')).empresa.leads, b = randomUUID(), p = randomUUID(), g = randomUUID(), t0 = Date.now() + 864e5;
  let r = await mudar('dona', { em: 'leads', id: l.id, campos: { etapa: 'ganho', valor: 4800 } }, { em: 'reunioes', id: b, novo: { inicio: t0, fim: t0 + 18e5 } }, { em: 'regras', id: g, novo: { nome: 'Palavra EQUIPE', gatilho: 'comentario', palavras: ['equipe'], publica: 'Te chamei!', abertura: 'Oi!', ativa: true } },
    { em: 'conteudos', id: p, novo: { rede: 'instagram', formato: 'Reels', titulo: 'Corte 1', em: t0, gravacao: 'Vídeo', sai: 'corte 1', palavra: 'equipe' } });
  assert.equal(r.empresa.leads[0].etapa, 'ganho'); assert.ok(r.empresa.leads[0].ganhoEm); assert.equal(r.empresa.reunioes[0].id, b); assert.equal(r.empresa.regras[0].publica, 'Te chamei!'); assert.equal(r.empresa.conteudos[0].situacao, 'producao');
  assert.equal((await mudar('dona', { em: 'reunioes', id: randomUUID(), novo: { inicio: t0 + 6e5, fim: t0 + 2e6 } })).n, 422); // horário ocupado
  assert.match((await mudar('dona', { em: 'conteudos', id: p, campos: { situacao: 'aprovar' } })).erro, /capa/);
  assert.equal((await mudar('dona', { em: 'conteudos', id: p, campos: { capa: true, situacao: 'aprovar' } })).n, 200);
  assert.match((await mudar('dona', { em: 'conteudos', id: p, campos: { situacao: 'programado' } })).erro, /Conecte/);
  r = await mudar('dona', { em: 'leads', id: l.id, campos: { etapa: 'conversando' } }, { em: 'reunioes', id: b, fora: true }); assert.equal(r.empresa.leads[0].etapa, 'conversando'); assert.equal(r.empresa.reunioes.length, 0);
});
test('cada papel muda só o que pode', async () => {
  assert.equal((await mudar('atende', { em: 'empresa', campos: { robo: { oferta: 'grátis' } } })).n, 403); assert.equal((await mudar('atende', { em: 'redes', id: 'whatsapp', campos: { conta: 'x' } })).n, 403);
  assert.equal((await pedir('dona', 'criar', { nova: { nome: 'X' } })).n, 403);
  assert.equal((await mudar('dona', { em: 'credenciais', id: C, fora: true })).n, 422); assert.equal((await mudar('dona', { em: 'constructor', campos: {} })).n, 422);
  const r = await mudar('dona', { em: 'empresa', campos: { situacao: 'encerrada', oque: 'mentora', robo: { oferta: 'Mentoria', invasor: 1, respostas: [{ p: 'Quanto?', r: 'R$ 10' }] }, agendaConferida: true } });
  assert.equal(r.empresa.oque, 'mentora'); assert.equal(r.empresa.robo.oferta, 'Mentoria'); assert.equal(r.empresa.agendaConferida, true); const [e] = await dono.fora('select * from crm.empresas where id=$1', [E]); assert.equal(e.robo.invasor, undefined); assert.equal(e.situacao, 'implantacao');
});
test('conexão: ninguém marca na mão o que o servidor confere, e o assistente só liga com a rede de pé', async () => {
  assert.match((await mudar('casa', { em: 'redes', id: 'instagram', campos: { conta: '@m', situacao: 'conectada' } })).erro, /Conectar/); assert.match((await mudar('dona', { em: 'empresa', campos: { ligado: { instagram: true, whatsapp: true } } })).erro, /Instagram/);
  assert.match((await mudar('dona', { em: 'redes', id: 'whatsapp', campos: { conta: '81900000000' } })).erro, /Desconecte/);
  assert.equal((await mudar('dona', { em: 'redes', id: 'youtube', campos: { conta: 'Canal', caminho: 'robo_pc', situacao: 'conectada' } })).n, 422);
  assert.equal((await mudar('casa', { em: 'redes', id: 'youtube', campos: { conta: 'Canal', caminho: 'robo_pc', situacao: 'conectada' } })).empresa.redes.youtube.situacao, 'conectada');
  assert.match((await pedir('casa', 'mudar', { empresa: OUTRA, mudancas: [{ em: 'redes', id: 'whatsapp', campos: { conta: '81955550100', numeroNovo: true } }] })).erro, /outro cliente/);
});
test('a Euforia cadastra um cliente completo e ele nasce separado', async () => {
  const r = await pedir('casa', 'criar', { nova: { nome: 'Nova', oque: 'nutri', robo: { assistente: 'Bia', oferta: 'Consulta' }, redes: { instagram: { conta: '@nova' } }, regras: [{ nome: 'Palavra DIETA', gatilho: 'comentario', palavras: ['dieta'], abertura: 'Oi!', ativa: true }, { nome: 'Direct', gatilho: 'direct', palavras: [], abertura: '', ativa: true }] } });
  assert.equal(r.n, 200); assert.equal(r.empresa.nome, 'Nova'); assert.equal(r.empresa.regras.length, 2); assert.equal(r.empresa.redes.instagram.situacao, 'falta_cliente'); assert.equal(r.nomes.length, 3); assert.equal((await pedir('dona', 'estado', { empresa: r.atual })).n, 403);
  assert.equal((await pedir('casa', 'criar', { nova: { nome: 'Ruim', regras: [{ gatilho: 'curtida', abertura: 'x' }] } })).n, 422); assert.equal((await dono.fora(`select 1 from crm.empresas where nome='Ruim'`)).length, 0);
});
test('o teste do assistente usa a IA, tem limite por dia e não cria contato', async () => {
  const x = { empresa: E, gatilho: 'direct', canal: 'instagram', horarios: [], mensagens: [{ de: 'contato', texto: 'oi' }] };
  assert.match((await pedir('dona', 'ensaiar', x)).texto, /responder/); assert.equal((await pedir('atende', 'ensaiar', x)).n, 403); await dono.fora(`update crm.uso set quantidade=150 where item='ensaios'`);
  assert.equal((await pedir('dona', 'ensaiar', x)).n, 422); assert.equal(iaFez, 1); assert.equal((await dono.fora('select * from crm.contatos')).length, 0);
});
