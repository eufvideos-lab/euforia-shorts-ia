#!/usr/bin/env python3
"""Copia a lógica de jornada-logica.js para dentro dos fluxos n8n (nó Code), entre /*LOGICA-INICIO*/ e /*LOGICA-FIM*/."""
import re, pathlib
aqui = pathlib.Path(__file__).parent
src = (aqui / 'jornada-logica.js').read_text()
logica = src.split('// ==INICIO==')[1].split('// ==FIM==')[0].strip('\n')
esc = logica.replace('\\', '\\\\').replace('`', '\\`').replace('${', '\\${')
for f in (aqui / 'fluxos').glob('*.js'):
    t = f.read_text()
    if '/*LOGICA-INICIO*/' not in t:
        continue
    novo = re.sub(r'/\*LOGICA-INICIO\*/.*?/\*LOGICA-FIM\*/', lambda m: '/*LOGICA-INICIO*/\n' + esc + '\n/*LOGICA-FIM*/', t, flags=re.S)
    f.write_text(novo)
    print('montado', f.name)
