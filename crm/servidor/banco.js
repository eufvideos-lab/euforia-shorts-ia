// Toda leitura e gravação acontece dentro de uma empresa. Sem empresa, o banco não devolve nada.
const { Pool } = require('pg');

module.exports = function banco(url) {
  const pool = new Pool({ connectionString: url, max: 10 });
  pool.on('error', e => console.error('banco:', e.message)); // conexão parada que caiu; a próxima consulta abre outra
  return {
    pool,
    async naEmpresa(empresaId, fn) {
      const c = await pool.connect();
      let quebrada;
      try {
        await c.query('begin');
        await c.query("select set_config('crm.empresa', $1, true)", [empresaId]);
        const r = await fn((sql, p) => c.query(sql, p).then(x => x.rows));
        await c.query('commit');
        return r;
      } catch (e) {
        await c.query('rollback').catch(x => { quebrada = x; });
        throw e;
      } finally { c.release(quebrada); }
    },
    fora: (sql, p) => pool.query(sql, p).then(x => x.rows),
    fechar: () => pool.end()
  };
};
