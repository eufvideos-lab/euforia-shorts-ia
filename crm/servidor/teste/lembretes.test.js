const { test, before, after, beforeEach } = require('node:test'), assert = require('node:assert/strict');
const H = 36e5; let dono, banco, lem, E, W;
before(async () => { ({ dono, banco } = await require('./base')()); const conversas = require('../conversas')({ banco, fila: {}, ia: null }); lem = require('../lembretes')({ banco, conversas }); });
after(async () => { await banco.fechar(); await dono.fechar(); });
beforeEach(async () => {
  await dono.fora('delete from crm.empresas'); [{ id: E }] = await dono.fora(`insert into crm.empresas (nome, assistente_em) values ('A','{whatsapp,instagram}') returning id`);
  [{ id: W }] = await dono.fora(`insert into crm.conexoes (empresa_id, rede, conta, externo_id, situacao) values ($1,'whatsapp_nao_oficial','1','m','conectada'), ($1,'instagram','i','9','conectada') returning id`, [E]);
});
/** Conversa em que a pessoa falou há h horas e nós respondemos logo depois. O relógio do teste é o de agora. */
async function conversa(h, { canal = 'whatsapp', de = 'robo', nome = 'Dra. Rita Lima', quem = 'robo', agora = Date.now() } = {}) {
  const [c] = await dono.fora('insert into crm.contatos (empresa_id, nome) values ($1,$2) returning id', [E, nome]), em = new Date(agora - h * H);
  await dono.fora('insert into crm.negocios (empresa_id, contato_id) values ($1,$2)', [E, c.id]);
  const [k] = await dono.fora('insert into crm.conversas (empresa_id, contato_id, canal, destino, ultima_do_contato, quem) values ($1,$2,$3,$4,$5,$6) returning id', [E, c.id, canal, c.id, em, quem]);
  await dono.fora(`insert into crm.mensagens (empresa_id, conversa_id, de, texto, criada_em) values ($1,$2,'contato','oi',$3), ($1,$2,$4,'olá',$3)`, [E, k.id, em, de]); return { c: c.id, k: k.id };
}
const saiu = () => dono.fora(`select corpo->>'texto' t from crm.tarefas order by marcada_para`).then(l => l.map(x => x.t));
// a hora do dia muda o resultado, então o teste escolhe uma hora boa perto de agora
const boa = () => { const d = new Date(Date.now() - 3 * H); d.setUTCHours(14, 0, 0, 0); return d.getTime() + 3 * H; };

test('conversa parada recebe um lembrete na hora certa, uma vez só', async () => {
  const agora = boa(); await conversa(5, { agora }); await conversa(2, { agora, nome: 'Cedo' }); await conversa(5, { agora, de: 'contato', nome: 'Falou' }); await conversa(5, { agora, quem: 'pessoa', nome: 'Equipe' });
  // a janela de 24 h é contada pelo relógio de verdade; aqui o horário do teste pode estar um pouco à frente
  await lem.rodada(agora); await lem.rodada(agora); assert.deepEqual(await saiu(), ['Oi, Rita! Ficou alguma dúvida?']);
});
test('fora do horário não sai nada', async () => { const n = boa() + 13 * H; await conversa(5, { agora: n }); assert.equal(await lem.rodada(n), 0); assert.deepEqual(await saiu(), []); });
test('reunião: lembra pelo WhatsApp, uma vez; sem caminho seguro, chama a equipe', async () => {
  const agora = boa(), marcar = c => dono.fora(`insert into crm.reunioes (empresa_id, contato_id, inicio, fim, criada_em) values ($1,$2,$3,$4,now() - interval '9 days')`, [E, c.c, new Date(agora + (c.h || 2) * H), new Date(agora + (c.h || 2) * H + 18e5)]);
  const a = await conversa(1, { quem: 'pessoa', agora: Math.min(agora, Date.now()) }), b = await conversa(60, { canal: 'instagram', nome: 'Beto' }); await marcar(a); await marcar({ ...b, h: 1 });
  await lem.rodada(agora); await lem.rodada(agora);
  const l = await saiu(); assert.equal(l.length, 1); assert.match(l[0], /^Oi, Rita! Passando para lembrar/);
  const [k] = await dono.fora('select quem, motivo_pessoa from crm.conversas where id=$1', [b.k]); assert.equal(k.quem, 'pessoa'); assert.match(k.motivo_pessoa, /lembrar da reunião/);
});
test('sem nome a frase continua certa', () => { assert.equal(lem.frase('Oi, {nome}! Ficou alguma dúvida?', ''), 'Oi! Ficou alguma dúvida?'); assert.equal(lem.frase('{nome}, ainda quer ver isso?', ''), 'Ainda quer ver isso?'); });
