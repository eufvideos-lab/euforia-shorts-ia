// Arranque do Euforia Cronos: escolhe qual versão do código abrir e chama o main.js dela.
//   - a versão que veio no instalador fica em resources\app.asar e nunca é mexida;
//   - as melhorias baixadas (atualizar.js) ficam em <dados>\versoes\<versão>.asar, com o SHA256 em versoes\estado.json.
// Versão baixada que não chega a abrir direito 2 vezes é descartada, e volta a que funcionava. Este arquivo só muda
// reinstalando, então precisa continuar pequeno.
const { app } = require('electron');
const fs = require('original-fs'); // o fs comum do Electron trata .asar como pasta
const path = require('node:path');
const crypto = require('node:crypto');

app.setName('Euforia Cronos');
if (process.env.NAV_DADOS) app.setPath('userData', process.env.NAV_DADOS); // testes
else { // quem instalou a 0.1.0 ("Navegador Euforia") não perde os logins nem o aceite
  const novo = path.join(app.getPath('appData'), 'Euforia Cronos'), velho = path.join(app.getPath('appData'), 'Navegador Euforia');
  try { if (!fs.existsSync(novo) && fs.existsSync(velho)) fs.renameSync(velho, novo); } catch {}
  app.setPath('userData', novo);
}

const EMBUTIDA = require('./package.json').version;
const PASTA = path.join(app.getPath('userData'), 'versoes');
const ESTADO = path.join(PASTA, 'estado.json');
const maior = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
const ler = () => { try { return JSON.parse(fs.readFileSync(ESTADO, 'utf8')); } catch { return {}; } };
function gravar(e) { fs.mkdirSync(PASTA, { recursive: true }); fs.writeFileSync(ESTADO + '.tmp', JSON.stringify(e, null, 2)); fs.renameSync(ESTADO + '.tmp', ESTADO); }
const arquivo = (v) => path.join(PASTA, `${v}.asar`);
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

function inteira(v) { try { return !!v && /^\d+\.\d+\.\d+$/.test(v.versao) && maior(v.versao, EMBUTIDA) && sha(arquivo(v.versao)) === v.sha256; } catch { return false; } }
function descartar(e) { e.ruins = [...new Set([...(e.ruins || []), e.atual.versao])].slice(-10); e.atual = e.anterior || null; e.anterior = null; e.tentativas = 0; }

/** Devolve a versão baixada que deve abrir, ou null para a do instalador. */
function escolher() {
  const e = ler();
  while (e.atual) {
    if (inteira(e.atual) && (e.tentativas || 0) < 2) { e.tentativas = (e.tentativas || 0) + 1; gravar(e); return e.atual; }
    if (!maior(e.atual.versao, EMBUTIDA)) { e.atual = e.anterior = null; e.tentativas = 0; } // reinstalou com uma mais nova
    else descartar(e);
    gravar(e);
  }
  return null;
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  let v = null; try { v = escolher(); } catch {}
  global.CRONOS = { pasta: PASTA, embutida: EMBUTIDA, ler, gravar, maior, arquivo, sha };
  if (!v) require('./main.js');
  else {
    try { require(path.join(arquivo(v.versao), 'main.js')); }
    catch { // nem carregou: descarta e abre de novo com a anterior
      const e = ler(); if (e.atual) descartar(e); try { gravar(e); } catch {}
      app.relaunch(); app.exit(0);
    }
  }
}
