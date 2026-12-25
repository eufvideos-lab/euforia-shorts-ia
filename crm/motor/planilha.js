// Contatos que entram e saem por planilha: CSV do Excel, do Google ou colado direto das células.
(function (raiz) {
  const sem = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  /** Texto para linhas. Descobre sozinho se separa por ponto e vírgula, vírgula ou tabulação. */
  function ler(texto) {
    const t = String(texto || '').replace(/^\uFEFF/, ''), l1 = t.split(/\r?\n/)[0].replace(/"[^"]*"/g, '');
    const sep = ['\t', ';', ','].sort((a, b) => l1.split(b).length - l1.split(a).length)[0];
    const linhas = []; let linha = [], campo = '', aspas = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (aspas) { if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else campo += c; }
      else if (c === '"' && !campo) aspas = true;
      else if (c === sep) { linha.push(campo.trim()); campo = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; linha.push(campo.trim()); linhas.push(linha); linha = []; campo = ''; }
      else campo += c;
    }
    linha.push(campo.trim()); linhas.push(linha);
    return linhas.filter(l => l.some(Boolean));
  }
  const COLUNAS = { nome: /^(nome|name|cliente|contato)/, tel: /(whats|telefone|celular|fone|phone)/, arroba: /(instagram|perfil|arroba|^@)/, resumo: /(interesse|observa|resumo|nota|quer)/, valor: /(valor|preco)/ };
  /** Texto para contatos. Sem cabeçalho reconhecido, a primeira coluna é o nome e a segunda o WhatsApp. */
  function contatos(texto, existentes, numero) {
    const linhas = ler(texto), saida = [], repetidos = [], ruins = []; if (!linhas.length) return { novos: saida, repetidos, ruins };
    const cab = linhas[0].map(sem), col = {};
    for (const k in COLUNAS) { const i = cab.findIndex(c => COLUNAS[k].test(c)); if (i >= 0) col[k] = i; }
    if (col.nome == null) { col.nome = 0; if (col.tel == null) col.tel = 1; } else linhas.shift();
    const chaves = c => [numero(c.tel), sem(c.arroba).replace(/^@/, '')].filter(Boolean), visto = new Set(existentes.flatMap(chaves));
    for (const l of linhas) {
      const c = {}; for (const k in COLUNAS) c[k] = col[k] == null ? '' : l[col[k]] || '';
      if (!c.nome) { ruins.push(l.join(' ')); continue; }
      const ks = chaves(c); if (ks.some(k => visto.has(k))) { repetidos.push(c.nome); continue; }
      ks.forEach(k => visto.add(k)); saida.push(c);
    }
    return { novos: saida, repetidos, ruins };
  }
  /** Linhas para CSV que o Excel em português abre direto. Célula que parece fórmula vira texto. */
  function escrever(linhas) {
    return '\uFEFF' + linhas.map(l => l.map(v => { v = String(v == null ? '' : v); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return /[";\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(';')).join('\r\n');
  }
  const api = { ler, contatos, escrever };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  raiz.CRMPlanilha = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
