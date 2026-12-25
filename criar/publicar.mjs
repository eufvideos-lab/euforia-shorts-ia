// Copia o HTML único gerado pelo Vite para paginas/criar.html (o fluxo "Sites | Publicar LP do GitHub" sobe de lá).
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
let html = readFileSync('dist/index.html', 'utf8');
if (!/<meta charset="utf-8">/i.test(html)) throw new Error('falta <meta charset="utf-8">');
// a versão é a marca do próprio conteúdo: a aba aberta compara com a do site e se atualiza (src/atualizar.ts)
if (html.split('__VERSAO__').length !== 2) throw new Error('falta a marca __VERSAO__');
html = html.replace('__VERSAO__', createHash('sha256').update(html).digest('hex').slice(0, 12));
writeFileSync('../paginas/criar.html', html);
console.log('paginas/criar.html', (html.length / 1024).toFixed(0), 'KB');
