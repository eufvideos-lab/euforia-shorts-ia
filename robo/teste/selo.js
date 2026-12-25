// Selo do Juiz (não abre navegador): node teste/selo.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const assert = require('node:assert'); const { execFileSync } = require('node:child_process');
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'selo-'));
process.env.ROBO_PASTA = path.join(d, 'ROBO'); fs.mkdirSync(process.env.ROBO_PASTA);
const fila = require('../fila');
const video = path.join(d, 'v.mp4'); fs.writeFileSync(video, Buffer.alloc(3e6, 7));
const erros = (mais = {}) => fila.validar({ tipo: 'publicar', canal: 'UC' + 'a'.repeat(22), video, titulo: 'X', visibilidade: 'publico', ...mais });
assert.deepEqual(erros(), []); // sem EXIGIR-SELO nada muda
fs.writeFileSync(path.join(process.env.ROBO_PASTA, 'EXIGIR-SELO'), '');
assert.match(erros()[0], /sem o selo/);
assert.deepEqual(erros({ visibilidade: 'privado' }), []);
// o selo é gravado pelo Juiz de verdade: as duas contas têm que bater
execFileSync('python3', ['-c', 'import sys; sys.path.insert(0, sys.argv[1]); import juiz; juiz.selar({"video": sys.argv[2], "medidas": {"bastidor": 0}}, sys.argv[3], True)',
  path.join(__dirname, '..', '..', 'longos'), video, d]);
assert.deepEqual(erros(), []);
fs.appendFileSync(video, 'x');
assert.match(erros()[0], /mudou depois/);
fs.rmSync(d, { recursive: true });
console.log('OK selo do Juiz');
