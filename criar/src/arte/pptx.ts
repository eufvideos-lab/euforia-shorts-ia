// Exporta a arte como PowerPoint (.pptx) para abrir no Canva (ou PowerPoint/Google Slides) EDITÁVEL:
// texto vira caixa de texto de verdade (fonte, cor, tamanho, destaque), retângulo/círculo viram forma,
// foto vira imagem já recortada e sem fundo. Cada página da arte vira um slide do mesmo tamanho.
import JSZip from 'jszip';
import { Arte, Elemento, Fundo, Texto, Forma, Sombra, clonar } from './modelo';
import { desenharElemento, esperarImagens, srcsDaPagina, fotoComMascara, normaliza } from './render';

const EMU = 9525; // 1 px a 96 dpi
const e = (px: number) => Math.round(px * EMU);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// '#RRGGBB', '#RGB', 'rgba(r,g,b,a)' → { hex, alfa }
function cor(c: string): { hex: string; alfa: number } {
  c = (c || '#000000').trim();
  const m = c.match(/^rgba?\(([^)]+)\)$/i);
  if (m) {
    const [r, g, b, a = '1'] = m[1].split(',').map((x) => x.trim());
    const h = [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(+v))).toString(16).padStart(2, '0')).join('');
    return { hex: h.toUpperCase(), alfa: +a };
  }
  let h = c.replace('#', '');
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  return { hex: h.slice(0, 6).toUpperCase().padEnd(6, '0'), alfa: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
}
function solido(c: string, opac = 1) {
  const { hex, alfa } = cor(c);
  const a = Math.round(alfa * opac * 100000);
  return `<a:solidFill><a:srgbClr val="${hex}">${a < 100000 ? `<a:alpha val="${a}"/>` : ''}</a:srgbClr></a:solidFill>`;
}
function gs(pos: number, c: string, opac = 1) {
  const { hex, alfa } = cor(c);
  const a = Math.round(alfa * opac * 100000);
  return `<a:gs pos="${pos}"><a:srgbClr val="${hex}">${a < 100000 ? `<a:alpha val="${a}"/>` : ''}</a:srgbClr></a:gs>`;
}
function sombra(s: Sombra) {
  if (!s) return '';
  const dist = Math.hypot(s.x, s.y), dir = Math.round(((Math.atan2(s.y, s.x) * 180) / Math.PI + 360) % 360 * 60000);
  const { hex, alfa } = cor(s.cor);
  return `<a:effectLst><a:outerShdw blurRad="${e(s.blur)}" dist="${e(dist)}" dir="${dir}" algn="ctr" rotWithShape="0"><a:srgbClr val="${hex}"><a:alpha val="${Math.round(alfa * 100000)}"/></a:srgbClr></a:outerShdw></a:effectLst>`;
}
const xfrm = (el: Elemento, x = el.x, y = el.y, w = el.w, h = el.h) =>
  `<a:xfrm${el.rot ? ` rot="${Math.round(el.rot * 60000)}"` : ''}${el.tipo === 'imagem' && el.espelharX ? ' flipH="1"' : ''}><a:off x="${e(x)}" y="${e(y)}"/><a:ext cx="${e(Math.max(1, w))}" cy="${e(Math.max(1, h))}"/></a:xfrm>`;

function fundoXml(f: Fundo) {
  if (f.tipo === 'cor') return `<p:bg><p:bgPr>${solido(f.cor)}<a:effectLst/></p:bgPr></p:bg>`;
  const ang = Math.round((((f.angulo - 90) % 360) + 360) % 360 * 60000);
  return `<p:bg><p:bgPr><a:gradFill rotWithShape="1"><a:gsLst>${gs(0, f.de)}${gs(100000, f.para)}</a:gsLst><a:lin ang="${ang}" scaled="0"/></a:gradFill><a:effectLst/></p:bgPr></p:bg>`;
}

function textoXml(t: Texto, id: number) {
  const pt = (px: number) => px * 0.75;
  const destaques = new Set((t.destaque?.palavras || '').split(/[\s,]+/).map(normaliza).filter(Boolean));
  const negrito = t.peso >= 600 ? ' b="1"' : '';
  const contorno = t.contorno ? `<a:ln w="${e(t.contorno.largura)}">${solido(t.contorno.cor)}</a:ln>` : '';
  const rPr = (c: string) =>
    `<a:rPr lang="pt-BR" sz="${Math.round(pt(t.tamanho) * 100)}"${negrito}${t.italico ? ' i="1"' : ''}${t.maiusculas ? ' cap="all"' : ''}${t.espacamento ? ` spc="${Math.round(pt(t.espacamento) * 100)}"` : ''} dirty="0">${contorno}${solido(c, t.opacidade)}${sombra(t.sombra)}<a:latin typeface="${esc(t.fonte)}"/><a:cs typeface="${esc(t.fonte)}"/></a:rPr>`;
  const algn = t.alinhamento === 'center' ? 'ctr' : t.alinhamento === 'right' ? 'r' : 'l';
  const paras = t.texto.split('\n').map((linha) => {
    const partes = destaques.size ? linha.split(/(\s+)/) : [linha];
    // junta partes vizinhas da mesma cor num só trecho (fica mais fácil de editar no Canva)
    const trechos: { c: string; s: string }[] = [];
    for (const p of partes) {
      if (!p) continue;
      const c = destaques.size && destaques.has(normaliza(p)) ? t.destaque!.cor : t.cor;
      const ult = trechos[trechos.length - 1];
      if (ult && (ult.c === c || !p.trim())) ult.s += p;
      else trechos.push({ c, s: p });
    }
    const runs = trechos.map((r) => `<a:r>${rPr(r.c)}<a:t>${esc(r.s)}</a:t></a:r>`).join('');
    return `<a:p><a:pPr algn="${algn}"><a:lnSpc><a:spcPts val="${Math.round(pt(t.tamanho * t.alturaLinha) * 100)}"/></a:lnSpc></a:pPr>${runs || ''}<a:endParaRPr lang="pt-BR" sz="${Math.round(pt(t.tamanho) * 100)}"/></a:p>`;
  });
  const tarja = t.fundo ? solido(t.fundo.cor) : '<a:noFill/>';
  const pad = t.fundo ? e(t.fundo.pad) : 0;
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${esc(t.nome || 'Texto')}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(t)}<a:prstGeom prst="${t.fundo?.raio ? 'roundRect' : 'rect'}"><a:avLst/></a:prstGeom>${tarja}</p:spPr><p:txBody><a:bodyPr wrap="square" lIns="${pad}" tIns="${pad}" rIns="${pad}" bIns="${pad}" anchor="t" rtlCol="0"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paras.join('')}</p:txBody></p:sp>`;
}

function formaXml(f: Forma, id: number) {
  const prst = f.forma === 'circulo' ? 'ellipse' : f.raio > 0 ? 'roundRect' : 'rect';
  const adj = prst === 'roundRect' ? `<a:gd name="adj" fmla="val ${Math.round(Math.min(50000, (f.raio / Math.min(f.w, f.h)) * 100000))}"/>` : '';
  const preench = f.cor2
    ? `<a:gradFill rotWithShape="1"><a:gsLst>${gs(0, f.cor, f.opacidade)}${gs(100000, f.cor2, f.opacidade)}</a:gsLst><a:lin ang="5400000" scaled="0"/></a:gradFill>`
    : solido(f.cor, f.opacidade);
  const ln = f.borda ? `<a:ln w="${e(f.borda.largura)}">${solido(f.borda.cor)}</a:ln>` : '<a:ln><a:noFill/></a:ln>';
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${esc(f.nome || 'Forma')}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(f)}<a:prstGeom prst="${prst}"><a:avLst>${adj}</a:avLst></a:prstGeom>${preench}${ln}${sombra(f.sombra)}</p:spPr></p:sp>`;
}

const fotoXml = (el: Elemento, id: number, rid: string, x: number, y: number, w: number, h: number) =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${esc(el.nome || 'Imagem')}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(el, x, y, w, h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;

// foto (com corte, máscara, filtros, canto) ou forma especial → PNG do tamanho do elemento, sem girar
async function pngDoElemento(el: Elemento): Promise<{ blob: Blob; folga: number }> {
  const s = (el as any).sombra as Sombra;
  const folga = Math.ceil(s ? s.blur * 2 + Math.hypot(s.x, s.y) : 0) + ((el as any).borda?.largura || 0);
  const c = document.createElement('canvas');
  const k = el.tipo === 'imagem' ? Math.min(2, Math.max(1, (el as any).corte.w / el.w)) : 1; // não perde resolução da foto
  c.width = Math.ceil((el.w + folga * 2) * k);
  c.height = Math.ceil((el.h + folga * 2) * k);
  const ctx = c.getContext('2d')!;
  ctx.scale(k, k);
  const copia = clonar(el);
  copia.x = folga; copia.y = folga; copia.rot = 0; copia.oculto = false;
  if (copia.tipo === 'imagem') { copia.espelharX = false; }
  desenharElemento(ctx, copia);
  return { blob: await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/png')), folga };
}

export async function arteParaPptx(arte: Arte): Promise<Blob> {
  const z = new JSZip();
  const W = e(arte.largura), H = e(arte.altura);
  const slides: string[] = [];
  let midia = 0;
  for (let i = 0; i < arte.paginas.length; i++) {
    const pg = arte.paginas[i];
    await esperarImagens(srcsDaPagina(pg));
    let id = 2;
    const rels: string[] = [`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`];
    const formas: string[] = [];
    for (const el of pg.elementos) {
      if (el.oculto) continue;
      if (el.tipo === 'texto') formas.push(textoXml(el, id++));
      else if (el.tipo === 'forma' && (el.forma === 'retangulo' || el.forma === 'circulo')) formas.push(formaXml(el, id++));
      else {
        if (el.tipo === 'imagem') { if (!el.src) continue; fotoComMascara(el); }
        const { blob, folga } = await pngDoElemento(el);
        const nome = `imagem${++midia}.png`;
        z.file('ppt/media/' + nome, blob);
        const rid = 'rId' + (rels.length + 1);
        rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${nome}"/>`);
        formas.push(fotoXml(el, id++, rid, el.x - folga, el.y - folga, el.w + folga * 2, el.h + folga * 2));
      }
    }
    z.file(`ppt/slides/slide${i + 1}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld>${fundoXml(pg.fundo)}<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${formas.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`);
    z.file(`ppt/slides/_rels/slide${i + 1}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`);
    slides.push(`slide${i + 1}`);
  }
  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  z.file('[Content_Types].xml', X + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>${slides.map((s) => `<Override PartName="/ppt/slides/${s}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('')}</Types>`);
  z.file('_rels/.rels', X + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/></Relationships>`);
  z.file('docProps/core.xml', X + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(arte.nome)}</dc:title><dc:creator>Elfig · Grupo Euforia</dc:creator></cp:coreProperties>`);
  z.file('docProps/app.xml', X + `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Elfig</Application><Slides>${slides.length}</Slides></Properties>`);
  z.file('ppt/presentation.xml', X + `<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${W}" cy="${H}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
  z.file('ppt/_rels/presentation.xml.rels', X + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/slideMaster" Target="slideMasters/slideMaster1.xml"/><Relationship Id="rId2" Type="${REL}/theme" Target="theme/theme1.xml"/>${slides.map((s, i) => `<Relationship Id="rId${i + 3}" Type="${REL}/slide" Target="slides/${s}.xml"/>`).join('')}</Relationships>`);
  const arvore = `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree>`;
  z.file('ppt/slideMasters/slideMaster1.xml', X + `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>${arvore}</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`);
  z.file('ppt/slideMasters/_rels/slideMaster1.xml.rels', X + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="${REL}/theme" Target="../theme/theme1.xml"/></Relationships>`);
  z.file('ppt/slideLayouts/slideLayout1.xml', X + `<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Em branco">${arvore}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
  z.file('ppt/slideLayouts/_rels/slideLayout1.xml.rels', X + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`);
  const c = (n: string, v: string) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`;
  z.file('ppt/theme/theme1.xml', X + `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Euforia"><a:themeElements><a:clrScheme name="Euforia"><a:dk1><a:srgbClr val="050505"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>${c('dk2', '1A1A1A')}${c('lt2', 'F2EFEA')}${c('accent1', 'FF6518')}${c('accent2', 'C2410C')}${c('accent3', '102838')}${c('accent4', 'D0CABE')}${c('accent5', 'FAC800')}${c('accent6', '444444')}${c('hlink', 'FF6518')}${c('folHlink', 'C2410C')}</a:clrScheme><a:fontScheme name="Euforia"><a:majorFont><a:latin typeface="Archivo"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Inter"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Euforia"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`);
  return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
}
