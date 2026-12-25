"""Monta a escola: textos de escola/aulas (fora do repositório, que é público) + aulas de paginas/membros.html.
Uso: python3 escola/montar.py [pasta das aulas]   Depois: bash escola/fechar.sh (cifra as aulas para o servidor).
Gera paginas/entrar.html, escola.html, acessos.html, legado-digital.html e aulas/escola.json.
VIDEOS: quando uma aula for gravada, coloque o código do YouTube aqui (ex.: 'm1-1': 'abcdefghijk')."""
import base64, io, json, pathlib, re, subprocess, sys
from PIL import Image

AQUI = pathlib.Path(__file__).parent
PAG = AQUI.parent / 'paginas'
AULAS = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else AQUI / 'aulas'
VIDEOS = json.loads((AQUI / 'videos.json').read_text())


def modulo(n):
    linhas = (AULAS / f'm{n}.md').read_text().splitlines()
    m = {'id': f'm{n}', 't': linhas[0][2:], 'sobre': linhas[1], 'aulas': []}
    for l in filter(None, linhas[2:]):
        if l.startswith('## '):
            i = f'm{n}-{len(m["aulas"]) + 1}'
            m['aulas'].append({'id': i, 't': l[3:], 'video': VIDEOS.get(i, ''), 'txt': []})
        elif l.startswith('> '):
            m['aulas'][-1]['leva'] = l[2:]
        elif l.startswith('! '):
            m['aulas'][-1]['tarefa'] = l[2:]
        else:
            m['aulas'][-1]['txt'].append(l)
    for a in m['aulas']:
        a['min'] = max(1, round(sum(len(p.split()) for p in a['txt']) / 180))
        assert a['leva'] and a['tarefa'] and a['txt'], a['id']
    return m


def canal():
    js = re.search(r'var MODULOS = \[.*?\n\];', (PAG / 'membros.html').read_text(), re.S).group(0)
    ms = json.loads(subprocess.check_output(['node', '-e', js + ';console.log(JSON.stringify(MODULOS))']))
    for i, m in enumerate(ms, 1):
        m.update(id=f'c{i}', t=m.pop('nome'))
        for a in m['aulas']:
            a['video'] = a['video'].split('/embed/')[1][:11]
    return ms


def auloes():
    # Aulão novo: acrescente em auloes.json {"id": "ia-1", "t": "", "leva": "", "video": "código do YouTube", "txt": ["parágrafo"]}. O mais novo vem primeiro.
    aulas = json.loads((AQUI / 'auloes.json').read_text())
    for a in aulas:
        a['min'] = max(1, round(sum(len(p.split()) for p in a['txt']) / 180))
        assert re.fullmatch('ia-[0-9]+', a['id']) and a['t'] and a['leva'], a
    return {'id': 'm7', 't': 'Aulões de IA', 'sobre': 'Novas estratégias e grandes novidades do mundo da IA, explicadas na prática.', 'aulas': aulas}


def kit():
    g = []
    for bloco in re.split(r'^# ', (AULAS / 'kit.md').read_text(), flags=re.M)[1:]:
        t, *itens = re.split(r'\n## ', bloco)
        g.append({'t': t.strip(), 'itens': [dict(zip(('t', 'txt'), (x.strip() for x in i.split('\n', 1)))) for i in itens]})
    return g


def img(nome, larg, q=72):
    im = Image.open(AQUI / 'img' / nome).convert('RGB')
    im.thumbnail((larg, larg * 2))
    b = io.BytesIO()
    im.save(b, 'WEBP', quality=q)
    return 'data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode()


aovivo = json.loads((AQUI / 'aovivo.json').read_text())
dados = {'trilhas': [{'t': 'Formação Legado Digital', 'modulos': [modulo(n) for n in range(1, 7)]},
                     {'t': 'Seu canal com a Euforia', 'modulos': canal()},
                     {'t': 'Aulões de IA', 'modulos': [auloes()]}], 'kit': kit(), 'aovivo': aovivo}
assert sum(len(m['aulas']) for m in dados['trilhas'][0]['modulos']) == 24
(AULAS / 'escola.json').write_text(json.dumps(dados, ensure_ascii=False).replace('R$ 10 mil', 'R$\u00a010\u00a0mil'))

F = AQUI / 'fonte'
logo = (F / 'logo.svg').read_text().strip()
troca = {
    '{{CSS}}': (F / 'base.css').read_text(), '{{LOGO}}': logo, '{{LOGOJS}}': json.dumps(logo),
    '{{HERO}}': img('hero.jpg', 1400), '{{CAPAS}}': json.dumps({f'm{n}': img(f'm{n}.jpg', 480) for n in range(1, 8)}),
    '{{ICONE}}': '<link rel="icon" href="data:image/svg+xml;base64,' + base64.b64encode(logo.encode()).decode() + '">',
    '{{FONTES}}': '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,500..900&family=Inter:wght@400;500;600;700&display=swap">',
}
for p in ('entrar', 'escola', 'acessos', 'legado-digital'):
    h = (F / f'{p}.html').read_text()
    for k, v in troca.items():
        h = h.replace(k, v)
    assert '{{' not in h, p
    (PAG / f'{p}.html').write_text(h)
    print(p, len(h) // 1024, 'KB')
