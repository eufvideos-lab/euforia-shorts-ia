// Testes das regras do painel do cliente: node painel-cliente/teste.js
const assert = require('assert');
const { calcularJornada } = require('./jornada-logica.js');
const { calcularCronograma } = require('./cronograma-logica.js');
const { calcularProntidao } = require('./prontidao-logica.js');
const HOJE = '2026-12-24';
const jornada = c => Object.fromEntries(calcularJornada([{ cliente_id: 'x', cliente: 'Ana Teste', grupo_id: 'g', ...c }], HOJE).etapas.map(e => [e.etapa, e]));

// Cliente da casa, contrato vencido: nunca vê renovação nem atraso.
let j = jornada({ contrato_ini: '2025-09-01', contrato_fim: '2026-09-01', fase: '1. Onboarding', longos_no_ar: 5 });
assert(!j.renovacao && !j.resultados);
assert(Object.values(j).every(e => e.status !== 'atrasado'));
assert.equal(j.producao.status, 'agora');
// Contrato que começa no futuro não vira "feito" no futuro.
j = jornada({ contrato_ini: '2027-01-18', entrada: '2026-11-24' });
assert.equal(j.contrato.feito_em, '2026-11-24');
// Quem nunca recebeu prazo não abre em atraso; quem recebeu, sim, e só na parte dele.
assert.equal(jornada({ contrato_ini: '2026-12-01' }).formulario.status, 'agora');
assert.equal(jornada({ contrato_ini: '2026-12-01', tem_link: true }).formulario.status, 'atrasado');

// Cronograma: provisório na entrada, firme com o formulário, nada em domingo nem no recesso.
const novo = { cliente_id: 'x', cliente: 'Ana', plano: 'Anual', entrada: HOJE };
const prov = calcularCronograma([novo], HOJE), firme = calcularCronograma([{ ...novo, form_em: HOJE }], HOJE);
assert.equal(prov.resumo[0].status, 'provisorio');
assert.equal(firme.resumo[0].status, 'proposta');
assert.equal(prov.linhas.filter(l => l.tipo === 'longo').length, 44);
assert.equal(new Set(prov.linhas.map(l => l.tipo + l.n)).size, prov.linhas.length);
for (const l of calcularCronograma([{ ...novo, entrada: '2026-12-01', form_em: '2026-12-02' }], '2026-12-02').linhas) for (const d of [l.data, l.prazo_bruto].filter(Boolean)) {
  assert.notEqual(new Date(d + 'T12:00:00Z').getUTCDay(), 0, d);
  assert(!(d >= '2026-12-23' && d <= '2026-12-27') && !(d >= '2026-12-31' && d <= '2027-01-03'), d);
}
assert.equal(calcularCronograma([{ ...novo, plano: '' }], HOJE).linhas.length, 0);

// Prontidão: contrato vencido é da diretoria mesmo com a ficha completa.
const ficha = { cliente_id: 'x', acessos: 1, grupo_id: 'g', tem_drive: true, youtube: 'u', plano: 'Anual', contrato_ini: '2026-06-01', contrato_fim: '2027-06-01' };
const card = { cid: 'x', tipo: 'Vídeo longo', st: 'Aprovado', postar: '2026-12-29' };
assert.equal(calcularProntidao([ficha], [card], HOJE)[0].faixa, 'pronto');
assert.equal(calcularProntidao([ficha], [], HOJE)[0].faixa, 'arrumar');
assert.equal(calcularProntidao([{ ...ficha, contrato_fim: '2026-12-01' }], [card], HOJE)[0].faixa, 'diretoria');
// Implementação recém-assinada não é "perto do fim"; sem contrato e rescisão vão para a diretoria; peça vencida só segura quem aprova antes.
const pr = (f, cs = [card]) => calcularProntidao([{ ...ficha, ...f }], cs, HOJE)[0], velha = { ...card, st: 'Aguardando cliente', lk: true, postar: '2026-12-18' };
assert.equal(pr({ novo: true, tem_link: true, plano: 'Implementação', contrato_ini: '2026-12-18', contrato_fim: '2027-02-01' }).faixa, 'pronto');
assert.equal(pr({ contrato_ini: null, contrato_fim: null }).faixa, 'diretoria');
assert.equal(pr({ contrato_ini: null, contrato_fim: null, entrada: '2026-11-24' }).aviso.length, 1);
assert.equal(pr({ clima: 'Em rescisão' }).faixa, 'diretoria');
assert.equal(pr({}, [card, velha]).faixa, 'pronto');
assert.equal(pr({}, [card, velha]).aviso.length, 1);
assert.equal(pr({ aprova: true }, [card, velha]).faixa, 'arrumar');
console.log('ok');
