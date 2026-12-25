// Login único do Grupo Euforia. Quem é a pessoa vem da entrada que o CRM divide com a escola; aqui não existe senha.
const { Pool } = require('pg');
const GUARDA = 60e3;

/** onde: endereço https da entrada (CRM em outro servidor) ou do banco que tem o esquema "acesso".
 *  Devolve uma função: sessão → { pessoa, nome, email, produtos } ou null. */
module.exports = function acesso(onde) {
  let perguntar;
  if (/^https?:/.test(onde)) perguntar = async sessao => {
    const r = await fetch(onde, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ acao: 'quem', sessao }), signal: AbortSignal.timeout(10e3) });
    if (!r.ok) throw new Error('entrada respondeu ' + r.status);
    const j = await r.json(); return j.ok ? j : null;
  };
  else {
    const pool = new Pool({ connectionString: onde, max: 3 }); pool.on('error', e => console.error('acesso:', e.message));
    perguntar = async sessao => (await pool.query('select acesso.conferir($1) p', [sessao])).rows[0].p;
  }
  const vistos = new Map(); // a tela pergunta a cada poucos segundos; o corte de acesso vale em até 1 minuto
  return async sessao => {
    if (typeof sessao !== 'string' || !sessao || sessao.length > 200) return null;
    const v = vistos.get(sessao); if (v && Date.now() - v.em < GUARDA) return v.pessoa;
    const pessoa = await perguntar(sessao);
    if (vistos.size > 5000) vistos.clear();
    if (pessoa) vistos.set(sessao, { pessoa, em: Date.now() }); else vistos.delete(sessao);
    return pessoa;
  };
};
