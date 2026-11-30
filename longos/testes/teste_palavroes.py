#!/usr/bin/env python3
"""Teste rápido da regra "nenhum palavrão" (30/11/2026), sem vídeo: python3 longos/testes/teste_palavroes.py"""
import json, os, subprocess, sys, tempfile
RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
sys.path.insert(0, os.path.join(RAIZ, 'pipeline'))
sys.path.insert(0, os.path.join(RAIZ, 'longos'))
import palavroes as P
import texto as T

# palavra a palavra: acento, hífen, maiúscula e pontuação não escondem; palavra inocente parecida não pega
for w in ['porra', 'Porra!', 'CARALHO,', 'foda-se', 'merda.', 'puta', 'Fodido', 'pqp', 'cu']:
    assert P.e_palavrao(w), w
for w in ['computador', 'disputa', 'reputação', 'pica-pau', 'picar', 'cuidado', 'cultura', 'porre', 'cartaz',
          'fodder', 'merdeiro', 'curto', 'cagaita', 'putz', 'droga', 'caramba', 'porta', 'carinho', 'bostão']:
    assert not P.e_palavrao(w), w
assert P.no_texto('Ele é um homem da porra, viu?') == ['porra']
assert P.no_texto('O SEGREDO DA DISPUTA') == []
assert P.nos_textos({'titulo': 'ok', 'cartoes': [{'texto': 'Que merda é essa'}], 'brolls': [{'busca': 'shit'}]}) \
    == [('cartoes[0].texto', 'merda')]
# expressão em que cada palavra é inocente
assert [i for i, _ in P.nas_palavras('ele mandou tomar no cu'.split())] == [2, 3, 4]
assert P.nas_palavras('o pau no barco'.split()) == []
# índice liberado ("palavroes_ok") não conta
assert P.nas_palavras(['a', 'porra'], ok=[1]) == []


def fala(txt):
    W, t = [], 0.0
    for tok in txt.split():
        if tok.startswith('<'):
            t += float(tok[1:-1]); continue
        W.append({'word': tok, 'start': round(t, 2), 'end': round(t + 0.3, 2)}); t += 0.4
    return W


# frase inteira: da pontuação anterior até a próxima
W = fala('Começo bom aqui. Ele é um homem da porra, viu? Depois segue o assunto.')
assert P.frase(W, 8) == (3, 9), P.frase(W, 8)

# longos/texto.py --limpar-plano tira a frase do palavrão e deixa o resto
novos, rem = T.limpar_trechos([[0, len(W) - 1]], {'comandos': [], 'regravacoes_provaveis': []}, W)
assert novos == [[0, 2], [10, 13]], novos
assert rem[0]['motivo'] == 'palavrão "porra,"', rem
novos, rem = T.limpar_trechos([[0, len(W) - 1]], {'comandos': [], 'regravacoes_provaveis': []}, W, ok=[8])
assert novos == [[0, 13]] and not rem

# montar_short.py rejeita short com palavrão (mesmo com --forcar) e aceita depois do "remover"
frases = ['Hoje eu vou falar de um assunto que muda a vida de muita gente que trabalha sozinha.'] * 3 + \
         ['E esse cara é um homem da porra, viu?'] + \
         ['O mais importante é ter constância e cuidar da rotina todos os dias sem desculpa nenhuma.'] * 4
txt = ' '.join(frases)
words, t = [], 0.0
for w in txt.split():
    words.append({'word': w.strip('.,?!'), 'start': round(t, 2), 'end': round(t + 0.35, 2)}); t += 0.45
d = tempfile.mkdtemp()
json.dump({'text': txt, 'words': words}, open(os.path.join(d, 'tr.json'), 'w'))
fim = len(words) - 1
i_porra = next(i for i, w in enumerate(words) if w['word'] == 'porra')
a, b = P.frase([{'word': w, 'start': x['start'], 'end': x['end']} for w, x in zip(txt.split(), words)], i_porra)


def montar(sh, *extra):
    json.dump({'shorts': [sh]}, open(os.path.join(d, 'plano.json'), 'w'))
    return subprocess.run([sys.executable, os.path.join(RAIZ, 'pipeline', 'montar_short.py'), os.path.join(d, 'tr.json'),
                           os.path.join(d, 'plano.json'), '0', os.path.join(d, 'props.json'), '--modelo', 'institucional',
                           '--video', 'x.mp4', '--sem-audio', *extra], capture_output=True, text=True)


r = montar({'titulo': 'CONSTÂNCIA', 'inicio_i': 0, 'fim_i': fim}, '--forcar')
assert r.returncode != 0 and 'palavrão' in r.stderr and f'[{a}, {b}]' in r.stderr, r.stderr
r = montar({'titulo': 'CONSTÂNCIA', 'inicio_i': 0, 'fim_i': fim, 'remover': [[a, b]]})
assert r.returncode == 0, r.stdout + r.stderr
legenda = json.dumps(json.load(open(os.path.join(d, 'props.json'))), ensure_ascii=False)
assert 'porra' not in legenda
r = montar({'titulo': 'QUE MERDA', 'inicio_i': 0, 'fim_i': fim, 'remover': [[a, b]]})
assert r.returncode != 0 and 'titulo' in r.stderr, r.stderr
# correção de legenda não esconde o palavrão do áudio
json.dump({'shorts': [{'titulo': 'X', 'inicio_i': 0, 'fim_i': fim}], 'correcoes': [{'i': i_porra, 'de': 'porra', 'para': 'p*rra'}]},
          open(os.path.join(d, 'plano.json'), 'w'))
r = subprocess.run([sys.executable, os.path.join(RAIZ, 'pipeline', 'montar_short.py'), os.path.join(d, 'tr.json'),
                    os.path.join(d, 'plano.json'), '0', os.path.join(d, 'props.json'), '--modelo', 'institucional',
                    '--video', 'x.mp4', '--sem-audio'], capture_output=True, text=True)
assert r.returncode != 0 and 'palavrão' in r.stderr, r.stderr

# conferência do corte pronto acha o palavrão no que ouviu
sys.path.insert(0, os.path.join(RAIZ, 'pipeline'))
import conferir_fala as C
probs = C.comparar([], [{'w': 'homem', 't': 1.0}, {'w': 'da', 't': 1.3}, {'w': 'porra,', 't': 1.5}], [], [])
assert [p['tipo'] for p in probs] == ['palavrão'], probs
print('ok')
