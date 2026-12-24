// O Cronos se atualiza sozinho: olha de tempos em tempos o que está publicado no repositório da Euforia (ramo main,
// pasta navegador/publicado), baixa, confere o SHA256 e deixa pronto. A troca acontece na próxima abertura, quando a pessoa
// clica em "Atualizar", ou sozinha quando o PC está parado (main.js). Para publicar: node publicar.js e juntar na main.
//   cronos.json: { versao, arquivo, sha256, motor, novidades }
// "motor" é a versão do Electron para a qual o código foi feito. Se mudar, o PC precisa do instalador novo.
const { net } = require('electron');
const fs = require('original-fs').promises;
const crypto = require('node:crypto');

const ORIGEM = process.env.NAV_ATUALIZA || 'https://raw.githubusercontent.com/eufvideos-lab/euforia-shorts-ia/main/navegador/publicado/';
const VERSAO = require('./package.json').version;
const MOTOR = Number(process.versions.electron.split('.')[0]);
const LIMITE = 30 * 1024 * 1024;
const C = global.CRONOS;

let pronta = null, rodando = false, avisar = () => {}, log = () => {};

async function pegar(nome) {
  const r = await net.fetch(ORIGEM + nome, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(`${nome}: ${r.status}`);
  return r;
}
async function conferir() {
  if (rodando || !C) return; rodando = true;
  try {
    const m = await (await pegar('cronos.json')).json(), e = C.ler();
    if (!/^\d+\.\d+\.\d+$/.test(m.versao) || !/^[\w.-]+\.asar$/.test(m.arquivo) || !/^[0-9a-f]{64}$/.test(m.sha256)) throw new Error('publicação inválida');
    if (!C.maior(m.versao, pronta?.versao || VERSAO) || (e.ruins || []).includes(m.versao)) return;
    const novidades = String(m.novidades || '').slice(0, 200);
    if (m.motor !== MOTOR) { pronta = { versao: m.versao, novidades, reinstalar: true }; log(`versão ${m.versao} pede o instalador novo (motor ${m.motor})`); avisar(); return; }
    const dados = Buffer.from(await (await pegar(m.arquivo)).arrayBuffer());
    if (dados.length > LIMITE) throw new Error('arquivo grande demais');
    if (crypto.createHash('sha256').update(dados).digest('hex') !== m.sha256) throw new Error('o arquivo baixado não confere');
    await fs.mkdir(C.pasta, { recursive: true });
    const arq = C.arquivo(m.versao);
    await fs.writeFile(arq + '.tmp', dados); await fs.rename(arq + '.tmp', arq);
    const antes = C.ler();
    C.gravar({ ...antes, atual: { versao: m.versao, sha256: m.sha256 }, anterior: antes.atual?.versao === VERSAO ? antes.atual : null, tentativas: 0 });
    pronta = { versao: m.versao, novidades }; log(`versão ${m.versao} baixada; entra na próxima abertura`); avisar();
  } catch (e) { log('atualização: ' + e.message); }
  finally { rodando = false; }
}
/** Esta versão abriu e funciona: zera a contagem de tentativas e apaga as que não servem mais. */
async function confirmar() {
  if (!C) return;
  const e = C.ler();
  if (e.atual?.versao === VERSAO && e.tentativas) C.gravar({ ...e, tentativas: 0 });
  const fica = [e.atual, e.anterior].filter(Boolean).map((v) => `${v.versao}.asar`);
  for (const n of await fs.readdir(C.pasta).catch(() => [])) if (/\.asar(\.tmp)?$/.test(n) && !fica.includes(n)) await fs.unlink(C.arquivo(n.replace(/\.asar(\.tmp)?$/, '')) + (n.endsWith('.tmp') ? '.tmp' : '')).catch(() => {});
}
function iniciar(o) {
  avisar = o.avisar; log = o.log;
  setTimeout(conferir, Number(process.env.NAV_ATUALIZA_MS || 60000));
  setInterval(conferir, Number(process.env.NAV_ATUALIZA_MS || 2 * 3600000));
}
module.exports = { iniciar, confirmar, pronta: () => pronta };
