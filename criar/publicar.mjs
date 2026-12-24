// Copia o HTML único gerado pelo Vite para paginas/criar.html (o fluxo "Sites | Publicar LP do GitHub" sobe de lá).
import { readFileSync, writeFileSync } from 'node:fs';
const html = readFileSync('dist/index.html', 'utf8');
if (!/<meta charset="utf-8">/i.test(html)) throw new Error('falta <meta charset="utf-8">');
writeFileSync('../paginas/criar.html', html);
console.log('paginas/criar.html', (html.length / 1024).toFixed(0), 'KB');
