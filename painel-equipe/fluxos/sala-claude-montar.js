// Fábrica | Sala do Claude (V1) · nó "Montar sala". Só leitura.
const AGORA = Date.now();
const rows = $input.all().map(i => i.json).filter(r => r && r.ts).sort((a, b) => a.ts - b.ts);
const ses = {}, pcs = {};
for (const r of rows) {
  if (r.tipo === 'pc') {
    const p = pcs[r.onde] = pcs[r.onde] || { onde: r.onde, serie: [] };
    Object.assign(p, { cpu: r.cpu, ram: r.ram, proc: r.proc, ts: r.ts });
    p.serie.push([r.ts, r.cpu]);
    continue;
  }
  const x = ses[r.sessao] = ses[r.sessao] || { id: r.sessao, onde: r.onde, passos: [], n: 0, desde: r.ts };
  x.n++; x.est = r.est; x.txt = r.txt; x.ts = r.ts; x.onde = r.onde;
  if (r.cpu != null) { x.cpu = r.cpu; x.ram = r.ram; }
  x.passos.push({ ts: r.ts, est: r.est, txt: r.txt });
}
const sessoes = Object.values(ses).map(x => {
  x.passos = x.passos.slice(-14);
  x.parado_seg = Math.round((AGORA - x.ts) / 1000);
  if (x.parado_seg > 600 && x.est !== 'dormindo') x.est = 'dormindo';
  return x;
}).filter(x => x.parado_seg < 3 * 3600).sort((a, b) => b.ts - a.ts).slice(0, 6);
const maquinas = Object.values(pcs).map(p => { p.serie = p.serie.slice(-90); p.parado_seg = Math.round((AGORA - p.ts) / 1000); return p; });
const feed = rows.filter(r => r.tipo === 'passo').slice(-40).map(r => ({ ts: r.ts, sessao: r.sessao, est: r.est, txt: r.txt }));
return [{ json: { agora: AGORA, sessoes, maquinas, feed } }];
