"""Gera src/arte/letras.ts: contornos da Archivo Black (licença OFL) para os selos com texto do banco de elementos.
Uso: python3 ferramentas/letras.py caminho/archivo-black.ttf|woff   (a fonte vem do pacote @fontsource/archivo-black)"""
import json
import sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZÁÂÃÀÉÊÍÓÔÕÚÇ0123456789 .,!?%$+-:/•&@R'
f = TTFont(sys.argv[1])
gs, cmap, upm, hm = f.getGlyphSet(), f.getBestCmap(), f['head'].unitsPerEm, f['hmtx']
s = 100 / upm
saida = {}
for ch in dict.fromkeys(LETRAS):
    g = cmap[ord(ch)]
    pen = SVGPathPen(gs, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.'))
    gs[g].draw(TransformPen(pen, (s, 0, 0, -s, 0, 0)))
    saida[ch] = [round(hm[g][0] * s, 1), pen.getCommands()]
with open('src/arte/letras.ts', 'w') as a:
    a.write('// Gerado por ferramentas/letras.py. Archivo Black em curvas, corpo 100, linha de base em y=0: [avanço, desenho].\n')
    a.write('export const GLIFOS: Record<string, [number, string]> = ' + json.dumps(saida, ensure_ascii=False) + ';\n')
