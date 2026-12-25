const { test } = require('node:test'), assert = require('node:assert/strict');
const S = require('../motor/sincronia');
const base = () => ({ nome: 'A', ligado: { instagram: true }, robo: { oferta: 'x' }, redes: { instagram: { conta: '@a', situacao: 'conectada', conferidaEm: 1 } }, reunioes: [], regras: [], conteudos: [],
  leads: [{ id: '1', nome: 'Ana', etapa: 'novo', quem: 'robo', etiquetas: [], msgs: [{ de: 'contato', texto: 'oi' }] }, { id: '2', nome: 'Bia', etapa: 'novo', quem: 'robo', etiquetas: [], msgs: [] }] });

test('manda só o campo que mudou e ignora o que é do servidor', () => {
  const a = base(), b = base(); b.leads[0].etapa = 'ganho'; b.leads[0].msgs.push({ de: 'sistema', texto: 'nota' }); b.redes.instagram.conferidaEm = 9; b.leads[1].nota = 7;
  assert.deepEqual(S.diferenca(a, b), [{ em: 'leads', id: '1', campos: { etapa: 'ganho' } }]);
  assert.deepEqual(S.diferenca(a, a), []);
});
test('mensagem da equipe vira pedido de envio, sem mandar a troca de dono junto', () => {
  const a = base(), b = base(); b.leads[0].quem = 'pessoa'; b.leads[0].msgs.push({ de: 'pessoa', texto: 'olá', canal: 'instagram' });
  assert.deepEqual(S.diferenca(a, b), [{ em: 'mensagem', id: '1', canal: 'instagram', texto: 'olá' }]);
});
test('desfazer volta só o que a pessoa fez, sem apagar o que chegou depois', () => {
  const a = base(), b = base(); b.leads[0].etapa = 'perdido'; b.leads.push({ id: '3', nome: 'Novo', msgs: [] });
  const volta = S.diferenca(b, a), agora = structuredClone(b);
  agora.leads[0].msgs.push({ de: 'contato', texto: 'cheguei agora' }); agora.leads.push({ id: '4', nome: 'Chegou', msgs: [] });
  S.aplicar(agora, volta);
  assert.deepEqual(agora.leads.map(l => l.id), ['1', '2', '4']); assert.equal(agora.leads[0].etapa, 'novo'); assert.equal(agora.leads[0].msgs.length, 2);
});
