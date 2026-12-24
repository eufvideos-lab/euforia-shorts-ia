// Monta o pacote de Windows do Euforia Cronos a partir do zip oficial do Electron.
//   node empacotar.js <electron-vXX-win32-x64.zip> <pasta de saída>
// Confira antes o SHA256 do zip com o SHASUMS256.txt da mesma versão no GitHub do Electron.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { version } = require('./package.json');

const ARQUIVOS = ['arranque.js', 'main.js', 'atualizar.js', 'contas.js', 'pop.js', 'ponte.js', 'preload.js', 'preload-inicio.js', 'ui', 'build/icon.png', 'build/icon.ico'];
const NOME = 'Euforia Cronos';

/** Junta o código num arquivo só (abre mais rápido e copia de uma vez). */
async function juntar(destino, mexer = () => {}) {
  const { createPackage } = await import('@electron/asar');
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'cronos-app-'));
  for (const a of ARQUIVOS) fs.cpSync(path.join(__dirname, a), path.join(tmp, a), { recursive: true });
  const { name, productName, description, main, author } = require('./package.json');
  fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name, productName, version, description, main, author }, null, 2));
  mexer(tmp); // testes
  await createPackage(tmp, destino);
  fs.rmSync(tmp, { recursive: true });
}
/** Logins cifrados no disco, e o .exe não serve para rodar outro programa por dentro. */
async function travar(exe) {
  const { flipFuses, FuseVersion, FuseV1Options: F } = await import('@electron/fuses');
  await flipFuses(exe, { version: FuseVersion.V1, [F.RunAsNode]: false, [F.EnableCookieEncryption]: true, [F.EnableNodeOptionsEnvironmentVariable]: false,
    [F.EnableNodeCliInspectArguments]: false, [F.OnlyLoadAppFromAsar]: true });
}
module.exports = { juntar, travar };

if (require.main === module) (async () => {
  const [, , zip, saida] = process.argv;
  if (!zip || !saida) { console.error('uso: node empacotar.js <electron-win32-x64.zip> <pasta de saída>'); process.exit(1); }
  const app = path.join(saida, 'app'), exe = path.join(app, NOME + '.exe');
  fs.rmSync(app, { recursive: true, force: true }); fs.mkdirSync(app, { recursive: true });
  execFileSync('unzip', ['-q', path.resolve(zip), '-d', app]);
  fs.rmSync(path.join(app, 'resources', 'default_app.asar'), { force: true });
  for (const l of fs.readdirSync(path.join(app, 'locales'))) if (!/^(pt-BR|en-US)\.pak$/.test(l)) fs.rmSync(path.join(app, 'locales', l));
  await juntar(path.join(app, 'resources', 'app.asar'));
  execFileSync('node', [path.join(__dirname, '../robo/ferramentas/marca-exe.js'), path.join(app, 'electron.exe'), exe, path.join(__dirname, 'build/icon.ico'), version, NOME], { stdio: 'inherit' });
  fs.rmSync(path.join(app, 'electron.exe'));
  await travar(exe);
  fs.copyFileSync(path.join(__dirname, 'instalar.ps1'), path.join(saida, 'INSTALAR-CRONOS.ps1'));
  fs.writeFileSync(path.join(saida, 'INSTALAR.bat'), '@echo off\r\npowershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0INSTALAR-CRONOS.ps1"\r\npause\r\n');
  console.log(`${NOME} ${version} em ${saida}`);
})();
