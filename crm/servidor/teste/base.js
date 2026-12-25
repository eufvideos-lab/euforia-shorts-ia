// Prepara o Postgres de teste: CRM_TESTE_BANCO=postgres://dono@host/banco (o esquema crm dele é apagado).
const fs = require('node:fs'), path = require('node:path'), { randomBytes } = require('node:crypto');
module.exports = async function base() {
  const url = process.env.CRM_TESTE_BANCO; if (!url) throw new Error('Defina CRM_TESTE_BANCO.');
  const dono = require('../banco')(url);
  await dono.fora('drop schema if exists crm cascade');
  await dono.fora(fs.readFileSync(path.join(__dirname, '../../banco.sql'), 'utf8'));
  await dono.fora(`do $$ begin if not exists (select from pg_roles where rolname='crm_teste') then create role crm_teste login in role crm_app; end if; end $$`);
  const u = new URL(url); u.username = 'crm_teste';
  return { dono, banco: require('../banco')(u.href), cofre: require('../cofre')(randomBytes(32).toString('base64')) };
};
