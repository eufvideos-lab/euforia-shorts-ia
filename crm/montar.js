// Junta tudo em um arquivo só: node crm/montar.js  →  crm/crm.html (prévia, dados de exemplo)
// Com CRM_API=https://endereço-do-servidor  →  crm/app.html (dados de verdade, login único)
const fs = require('fs'), p = f => __dirname + '/' + f, ler = f => fs.readFileSync(p(f), 'utf8');
const API = (process.env.CRM_API || '').replace(/\/$/, ''), saida = API ? 'app.html' : 'crm.html';
const js = `const CRM_API = ${JSON.stringify(API)};\n` + ['motor/regras.js', 'motor/agenda.js', 'motor/cerebro.js', 'motor/conteudo.js', 'motor/passagem.js', 'motor/planilha.js', 'motor/lembretes.js', 'motor/resultado.js', 'motor/conexoes.js', 'motor/sincronia.js', 'tela/dados.js', 'tela/robo.js', 'tela/telas.js', 'tela/conteudo.js', 'tela/contatos.js', 'tela/cadastro.js', 'tela/resultado.js', 'tela/conexoes.js', 'tela/servidor.js', 'tela/inicio.js'].map(ler).join('\n');
if (/<\/script/i.test(js)) throw new Error('há um </script> dentro do código');
const logo = 'data:image/svg+xml;base64,' + Buffer.from(ler('tela/logo.svg').replace(/#050505/gi, '#F2EFEA')).toString('base64');
const html = ler('tela/modelo.html').replace('/*CSS*/', () => ler('tela/app.css')).replace('/*LOGO*/', logo).replace('/*JS*/', () => js);
fs.writeFileSync(p(saida), API ? html.replace(/<meta name="claude:search"[^>]*>\n/, '<meta name="robots" content="noindex">\n') : html); console.log(saida, Math.round(html.length / 1024) + ' KB');
