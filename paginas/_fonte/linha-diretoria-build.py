# Gera paginas/linha-diretoria-4ae38e.html a partir do modelo (logo + exemplo do robô para a demonstração).
import json, os, re
AQUI = os.path.dirname(os.path.abspath(__file__))
tpl = open(os.path.join(AQUI, 'linha-diretoria.tpl.html'), encoding='utf-8').read()
linha = open(os.path.join(AQUI, '..', 'fabrica-linha-6b4613.html'), encoding='utf-8').read()
logo = re.search(r'src="data:image/svg\+xml;base64,[^"]*"', linha).group(0)
demo = json.load(open(os.path.join(AQUI, 'linha-diretoria-demo-robo.json'), encoding='utf-8'))
html = tpl.replace('__LOGO__', logo).replace('__DEMO_ROBO__', json.dumps(demo, ensure_ascii=False))
open(os.path.join(AQUI, '..', 'linha-diretoria-4ae38e.html'), 'w', encoding='utf-8').write(html)
print('ok', len(html))
