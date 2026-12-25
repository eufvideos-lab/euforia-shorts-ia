"""Guia de gravação das 24 aulas em PDF. Uso: python3 escola/guia.py saida.pdf (rode montar.py antes)."""
import html, json, pathlib, subprocess, sys
A = pathlib.Path(__file__).parent
d = json.loads((A / 'aulas/escola.json').read_text())
e = html.escape
ms = d['trilhas'][0]['modulos']
logo = (A / 'fonte/logo.svg').read_text()
seg = lambda a: round(sum(len(p.split()) for p in a['txt']) / 140 * 60)
fmt = lambda s: f'{s // 60} min {s % 60:02d} s'
tot = sum(seg(a) for m in ms for a in m['aulas'])
o = f'''<!DOCTYPE html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,500..900&family=Inter:wght@400;600;700&display=swap"><style>
@page{{size:A4;margin:16mm 16mm 18mm}}*{{box-sizing:border-box}}body{{margin:0;font:15.5pt/1.55 Inter,sans-serif;color:#050505}}
h1,h2{{font-family:Archivo,sans-serif;font-stretch:118%;font-weight:900;text-transform:uppercase;line-height:1.04;margin:0;text-wrap:balance}}
.capa{{break-after:page}}.capa h1{{font-size:38pt;margin:14mm 0 6mm}}.l{{display:flex;gap:10px;align-items:center;font:800 12pt Archivo;letter-spacing:.12em}}.l svg{{width:34px}}
.capa p,.capa li{{font-size:13pt;margin:0 0 3mm}}table{{width:100%;border-collapse:collapse;font-size:10.5pt;line-height:1.3}}td{{padding:1.35mm 2mm 1.35mm 0;border-bottom:1px solid #ddd6cc;vertical-align:top}}td:first-child{{width:15mm;font-weight:700;color:#C2410C}}td:last-child{{width:25mm;text-align:right;white-space:nowrap}}.q{{width:5mm;height:5mm;border:1.5px solid #050505;display:inline-block;border-radius:2px;vertical-align:-1mm;margin-left:3mm}}
.aula{{break-before:page}}.n{{font:700 11pt Inter;color:#C2410C;margin:0 0 2mm}}.aula h2{{font-size:23pt}}.aula .leva{{font-weight:700;border-left:4px solid #FF6518;padding-left:5mm;margin:5mm 0}}.aula p{{margin:0 0 3.6mm;break-inside:avoid}}.t{{background:#F2EFEA;padding:4mm 5mm;break-inside:avoid;font-size:12.5pt}}.lista{{break-after:page}}.lista h2{{font-size:22pt;margin-bottom:5mm}}</style>
<section class="capa"><div class="l">{logo}EUFORIA</div><h1>Roteiros das 24 aulas</h1>
<p><b>Formação Legado Digital.</b> Cada aula tem de 2 a 3 minutos de fala. As 24 somam cerca de {round(tot / 60)} minutos.</p>
<ol><li>Grave deitado, com luz de frente e microfone. Olhe para a lente.</li><li>Comece direto no primeiro parágrafo, sem se apresentar. Fale com as suas palavras; o texto é o caminho.</li><li>Errou? Fique dois segundos em silêncio e repita a frase inteira.</li><li>Um arquivo por aula, com o número no nome: 1.1, 1.2, 1.3.</li><li>A frase em destaque é a ideia que não pode faltar. A tarefa do final também vai falada.</li></ol>
<p><b>Sugestão:</b> dois módulos por tarde, três tardes no total. Comece pelo módulo 1, porque é o primeiro que o aluno abre.</p>
<p>Tem exemplos inventados, marcados como exemplo. Se quiser, troque por uma história sua de verdade.</p></section>
<section class="lista"><h2>O que falta gravar</h2><table>'''
for i, m in enumerate(ms, 1):
    for j, a in enumerate(m['aulas'], 1):
        o += f'<tr><td>{i}.{j}</td><td>{e(a["t"])}</td><td>{fmt(seg(a))}<i class="q"></i></td></tr>'
o += '</table></section>'
for i, m in enumerate(ms, 1):
    for j, a in enumerate(m['aulas'], 1):
        o += f'<section class="aula"><p class="n">Aula {i}.{j} · {e(m["t"])} · cerca de {fmt(seg(a))}</p><h2>{e(a["t"])}</h2><p class="leva">{e(a["leva"])}</p>' + ''.join(f'<p>{e(p)}</p>' for p in a['txt']) + f'<div class="t"><b>Tarefa para falar no fim:</b> {e(a["tarefa"])}</div></section>'
(A / 'aulas/guia.html').write_text(o)
subprocess.run(['node', '-e', '''const{chromium}=require('playwright');(async()=>{const b=await chromium.launch(),p=await b.newPage();await p.goto('file://'+process.argv[1],{waitUntil:'networkidle'});await p.pdf({path:process.argv[2],preferCSSPageSize:true,printBackground:true,displayHeaderFooter:true,headerTemplate:'<i></i>',footerTemplate:'<div style="width:100%;font:9px sans-serif;text-align:center"><span class="pageNumber"></span></div>'});await b.close()})()''', str((A / 'aulas/guia.html').resolve()), sys.argv[1]], check=True)
