#!/usr/bin/env python3
"""Nenhum palavrão em nenhuma peça (regra do Henrique, 30/11/2026).

Vale para short, corte longo, legenda, cartão, texto-chave, título e descrição, mesmo quando o palavrão está no
episódio original já publicado (caso do corte do PodSex da Maíra: "homem da porra"). Nunca bipe: a frase com
palavrão sai inteira e a emenda cai na pausa (a mesma emenda de qualquer corte da máquina). Se tirar a frase quebra
o sentido, escolha outro trecho.

Usado por:
- pipeline/preparar.py e longos/preparar.py: marcam 🚫 no palavras.txt, para o plano já nascer sem palavrão;
- pipeline/montar_short.py e longos/cortar.py: rejeitam o plano que mantém palavrão (fala ou texto na tela);
- longos/texto.py --limpar-plano: tira sozinho a frase com palavrão (cortes do Studio);
- pipeline/conferir_fala.py: ouve o corte pronto e barra a entrega se ainda tiver palavrão;
- pipeline/publicacao.py: barra título, descrição e tags com palavrão.

Também roda sozinho para conferir qualquer arquivo (transcrição .json, .srt, .txt, plano.json):
    python3 pipeline/palavroes.py arquivo [arquivo...]      → código 2 se achar
Falso positivo (palavra que não é palavrão naquele contexto): ponha o índice em "palavroes_ok" no plano.
"""
import json, re, sys, unicodedata

# Formas já normalizadas (minúsculas, sem acento, só letras e números: "foda-se" → "fodase").
_PALAVRAS = r'''
porra porras porrada porradas porrinha
caralho caralhos caraio carai krl crl cacete cacetes cacetada
merda merdas merdinha bosta bostas bostinha
foda fodas fodase fodasse foder fode fodeu fodi fodido fodida fodidos fodidas fodendo fodao fodona
fuder fudeu fudido fudida fudidos fudendo
puta putas puto putos putinha putaria putarias putona pqp fdp vsf tnc
cu cus cuzao cuzinho buceta bucetas boceta xoxota xereca piroca pirocas punheta punheteiro boquete
arrombado arrombada arrombados corno cornos escroto escrota viado viados
cagar cagada cagadas cagado cagando cagou caguei cagao
desgracado desgracada desgracados
fuck fucking fucked motherfucker shit bullshit bitch asshole
'''.split()
PALAVROES = frozenset(_PALAVRAS)
# Expressões em que cada palavra sozinha é inocente.
EXPRESSOES = [('pau', 'no', 'cu'), ('tomar', 'no', 'cu')]
PONTO_FINAL = ('.', '?', '!')


def norm(s):
    s = unicodedata.normalize('NFD', (s or '').lower())
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9]', '', s)


def e_palavrao(palavra):
    """Uma palavra (com ou sem pontuação, acento, hífen) é palavrão?"""
    return norm(palavra) in PALAVROES


def nas_palavras(textos, indices=None, ok=()):
    """textos: lista com o texto de cada palavra da transcrição. Devolve [(índice, palavra)] dos palavrões
    (só entre os índices dados, se houver), ignorando os índices em `ok`."""
    ids = list(range(len(textos))) if indices is None else sorted(set(indices))
    ok = set(ok or ())
    n = {i: norm(textos[i]) for i in ids}
    achados = {i for i in ids if n[i] in PALAVROES}
    for exp in EXPRESSOES:
        L = len(exp)
        for i in ids:
            if all(n.get(i + k) == exp[k] for k in range(L)):
                achados.update(range(i, i + L))
    return [(i, textos[i]) for i in sorted(achados) if i not in ok]


def no_texto(texto):
    """Palavrões num texto livre (título, cartão, descrição, legenda). Devolve a lista das palavras achadas."""
    ws = re.findall(r"[\wÀ-ÿ]+(?:-[\wÀ-ÿ]+)*", texto or '')
    return [w for _, w in nas_palavras(ws)]


def nos_textos(obj, ignorar=('busca', 'file_ids', 'arquivo')):
    """Procura palavrão em todo texto de um plano (dicionário/lista aninhados). Devolve [(caminho, palavra)]."""
    out = []
    def andar(x, cam):
        if isinstance(x, str):
            out.extend((cam, w) for w in no_texto(x))
        elif isinstance(x, dict):
            for k, v in x.items():
                if k not in ignorar:
                    andar(v, f'{cam}.{k}' if cam else str(k))
        elif isinstance(x, list):
            for k, v in enumerate(x):
                andar(v, f'{cam}[{k}]')
    andar(obj, '')
    return out


def frase(W, k, txt='word', ini='start', fim='end', pausa=0.6):
    """Índices [a, b] da frase inteira que contém a palavra k (vai até a pontuação final ou uma pausa > 0,6 s)."""
    a = k
    while a > 0 and not str(W[a - 1][txt]).endswith(PONTO_FINAL) and W[a][ini] - W[a - 1][fim] <= pausa:
        a -= 1
    b = k
    while b + 1 < len(W) and not str(W[b][txt]).endswith(PONTO_FINAL) and W[b + 1][ini] - W[b][fim] <= pausa:
        b += 1
    return a, b


def _palavras_do_arquivo(caminho):
    txt = open(caminho, encoding='utf-8', errors='replace').read()
    if caminho.endswith('.json'):
        d = json.loads(txt)
        if isinstance(d, dict) and isinstance(d.get('words'), list):
            return [(f"{w.get('start', 0):.1f}s", w.get('word', '')) for w in d['words']], d
        if isinstance(d, list) and d and isinstance(d[0], dict) and 'word' in d[0]:
            return [(f"{w.get('start', 0):.1f}s", w.get('word', '')) for w in d], None
        return None, d
    return [(f'linha {n}', w) for n, ln in enumerate(txt.splitlines(), 1) for w in no_texto(ln)], None


def main(args):
    if not args:
        raise SystemExit(__doc__)
    total = 0
    for arq in args:
        ws, obj = _palavras_do_arquivo(arq)
        if ws is not None:
            textos = [w for _, w in ws]
            achados = [(ws[i][0], w) for i, w in nas_palavras(textos)]
        else:
            achados = nos_textos(obj)
        total += len(achados)
        print(f'{arq}: ' + ('nenhum palavrão' if not achados else f'{len(achados)} palavrão(ões)'))
        for onde, w in achados:
            print(f'  - {onde}: "{w}"')
    sys.exit(2 if total else 0)


if __name__ == '__main__':
    main(sys.argv[1:])
