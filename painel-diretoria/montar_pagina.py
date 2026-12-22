"""Monta paginas/sala-diretoria-*.html a partir de sala.tpl.html (logo, símbolo e ícone embutidos). Uso: python3 montar_pagina.py"""
import pathlib
aqui = pathlib.Path(__file__).parent
p = lambda n: (aqui / 'partes' / n).read_text().strip()
h = (aqui / 'sala.tpl.html').read_text()
for k, v in {'%%ICONE%%': p('icone.txt'), '%%CSS%%': p('base.css'), '%%LOGO%%': p('logo.svg'), '%%SYJS%%': p('simbolo.svg').replace("'", "\\'"), '%%SY%%': p('simbolo.svg')}.items():
    h = h.replace(k, v)
(aqui.parent / 'paginas' / 'sala-diretoria-h4v9tq.html').write_text(h)
print(len(h))
