// PDF simples: uma página por imagem JPEG, do tamanho da arte (para mandar carrossel/material ao cliente em PDF).
export async function pdfDeCanvases(canvases: HTMLCanvasElement[], qualidade = 0.92): Promise<Blob> {
  const enc = new TextEncoder();
  const partes: (Uint8Array | string)[] = [];
  const offsets: number[] = [];
  let pos = 0;
  const add = (p: Uint8Array | string) => {
    const b = typeof p === 'string' ? enc.encode(p) : p;
    partes.push(b);
    pos += b.length;
  };
  const obj = (n: number, corpo: () => void) => {
    offsets[n] = pos;
    add(`${n} 0 obj\n`);
    corpo();
    add('\nendobj\n');
  };
  add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = canvases.length;
  // 1 catálogo, 2 páginas, depois por página: página, conteúdo, imagem
  const kids = canvases.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  obj(1, () => add('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => add(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`));
  for (let i = 0; i < n; i++) {
    const c = canvases[i];
    const w = c.width * 0.75, h = c.height * 0.75; // 96 dpi → pontos
    const jpg = new Uint8Array(await (await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/jpeg', qualidade))).arrayBuffer());
    const pg = 3 + i * 3, ct = pg + 1, im = pg + 2;
    obj(pg, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w.toFixed(2)} ${h.toFixed(2)}] /Resources << /XObject << /Im${i} ${im} 0 R >> >> /Contents ${ct} 0 R >>`));
    const s = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} 0 0 cm /Im${i} Do Q`;
    obj(ct, () => add(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`));
    obj(im, () => {
      add(`<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
      add(jpg);
      add('\nendstream');
    });
  }
  const total = 3 + n * 3;
  const xref = pos;
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) x += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  add(x);
  add(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(partes as BlobPart[], { type: 'application/pdf' });
}
