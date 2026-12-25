// Prepara uma melhoria do Cronos para sair: node publicar.js "O que mudou, numa frase"
// Suba antes a versão no package.json. Gera navegador/publicado/; os PCs baixam sozinhos depois que isso entra na main.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { juntar } = require('./empacotar');
const { version, devDependencies } = require('./package.json');

(async () => {
  const novidades = process.argv[2]; if (!novidades) { console.error('uso: node publicar.js "O que mudou, numa frase"'); process.exit(1); }
  const pasta = process.env.SAIDA || path.join(__dirname, 'publicado'), arquivo = `cronos-${version}.asar`;
  fs.rmSync(pasta, { recursive: true, force: true }); fs.mkdirSync(pasta, { recursive: true });
  await juntar(path.join(pasta, arquivo));
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(path.join(pasta, arquivo))).digest('hex');
  fs.writeFileSync(path.join(pasta, 'cronos.json'), JSON.stringify({ versao: version, arquivo, sha256, motor: Number(devDependencies.electron.match(/\d+/)[0]), novidades }, null, 2) + '\n');
  console.log(`publicado/${arquivo} pronto. Só vale depois de entrar na main.`);
})();
