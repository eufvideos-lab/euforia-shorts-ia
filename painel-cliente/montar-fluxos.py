#!/usr/bin/env python3
"""Copia as lógicas puras para dentro dos fluxos n8n (nó Code), entre /*LOGICA-INICIO*/ e /*LOGICA-FIM*/."""
import pathlib
import re

raiz = pathlib.Path(__file__).resolve().parent.parent
PARES = [
    ('painel-cliente/jornada-logica.js', 'painel-cliente/fluxos/jornada-viva.js'),
    ('painel-cliente/cronograma-logica.js', 'entrada/fluxos/entrada-cronograma.js'),
    ('painel-cliente/prontidao-logica.js', 'painel-cliente/fluxos/prontidao.js'),
]
for origem, fluxo in PARES:
    logica = (raiz / origem).read_text().split('// ==INICIO==')[1].split('// ==FIM==')[0].strip('\n')
    esc = logica.replace('\\', '\\\\').replace('`', '\\`').replace('${', '\\${')
    f = raiz / fluxo
    novo, n = re.subn(r'/\*LOGICA-INICIO\*/.*?/\*LOGICA-FIM\*/', lambda m: '/*LOGICA-INICIO*/\n' + esc + '\n/*LOGICA-FIM*/', f.read_text(), flags=re.S)
    assert n == 1, f'marcador da lógica não encontrado em {fluxo}'
    f.write_text(novo)
    print('montado', fluxo)
