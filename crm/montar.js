// Junta tudo em um arquivo só: node crm/montar.js  →  crm/crm.html
const fs = require('fs'), p = f => __dirname + '/' + f, ler = f => fs.readFileSync(p(f), 'utf8');
const js = ['motor/regras.js', 'motor/agenda.js', 'motor/cerebro.js', 'motor/conteudo.js', 'motor/passagem.js', 'motor/planilha.js', 'motor/lembretes.js', 'motor/resultado.js', 'motor/conexoes.js', 'tela/dados.js', 'tela/robo.js', 'tela/telas.js', 'tela/conteudo.js', 'tela/contatos.js', 'tela/cadastro.js', 'tela/resultado.js', 'tela/conexoes.js', 'tela/inicio.js'].map(ler).join('\n');
if (/<\/script/i.test(js)) throw new Error('há um </script> dentro do código');
const logo = 'data:image/svg+xml;base64,' + Buffer.from(ler('tela/logo.svg').replace(/#050505/gi, '#F2EFEA')).toString('base64');
const html = ler('tela/modelo.html').replace('/*CSS*/', () => ler('tela/app.css')).replace('/*LOGO*/', logo).replace('/*JS*/', () => js);
fs.writeFileSync(p('crm.html'), html); console.log('crm.html', Math.round(html.length / 1024) + ' KB');
