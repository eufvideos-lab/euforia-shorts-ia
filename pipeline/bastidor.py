#!/usr/bin/env python3
"""Nenhum bastidor de gravação em vídeo de cliente (regra do Henrique, 25/12/2026).

Bastidor é o que só quem estava gravando deveria ver ou ouvir: comando da equipe ("desce um pouco", "volta um
pouquinho"), tosse e pigarro, mão, braço ou pessoa da equipe na frente da câmera. Caso que virou regra: os longos do
Dr. Gustavo Bonfadini de 24 e 26/12/2026. A revisão achou quatro mãos num deles; havia uma quinta, de 0,4 s.

Três buscas, todas gratuitas e na própria máquina:
- fala(palavras): comando de direção na transcrição e fala curta perdida no meio do silêncio;
- som(video ou áudio): tosse, pigarro e espirro (YAMNet, 521 sons; o modelo fica em longos/modelos/som);
- imagem(video): 4 quadros por segundo contra o fundo do próprio enquadramento. O que entra pela borda, fica pouco
  tempo e sai é gente ou equipamento da gravação. O braço do próprio cliente saindo do quadro também aparece aqui:
  por isso a imagem é suspeita para o Juiz olhar, nunca reprovação automática.

Limite conhecido: quem fica parado no quadro o vídeo inteiro vira parte do fundo e não é achado; isso só o olho pega.

Usado por longos/juiz.py (vídeo pronto) e pipeline/conferir_fala.py (fala já cortada).
Sozinho: python3 pipeline/bastidor.py VIDEO.mp4 [palavras.json]      → código 2 se achar alguma coisa
"""
import json
import os
import re
import subprocess
import sys
import unicodedata

AQUI = os.path.dirname(os.path.abspath(__file__))
MODELO_SOM = os.path.join(AQUI, '..', 'longos', 'modelos', 'som', 'yamnet.tflite')
VERSAO_LITERT = 'ai-edge-litert>=2.0,<3'

# ---------------------------------------------------------------- fala
_POUCO = r'(?:so )?(?:mais )?(?:um )?(?:pouco|pouquinho|tiquinho|bocadinho)(?: mais)?'
# Frases que a equipe diz para quem está gravando. Texto já normalizado: minúsculas, sem acento nem pontuação.
_DIRECAO = [re.compile(r'\b(?:' + p + r')\b') for p in (
    r'(?:desce|desco|sobe|subo|abaixa|levanta|volta|volto|chega|vira|inclina|afasta|aproxima) (?:ai )?' + _POUCO,
    r'(?:desce|sobe|abaixa|levanta|vira) (?:a|o) (?:cabeca|queixo|rosto|camera|microfone|mao|braco|cadeira)',
    r'(?:olha|olhando|olhe) (?:aqui )?(?:pra|para a|na|direto pra) (?:camera|lente)',
    r'(?:ta|esta|estou|to|estamos|ja ta) gravando', r'(?:pode|vamos) gravar', r'parou de gravar',
    r'gravando', r'corta(?: ai| essa| isso)?')]
# Também são comando, mas alguém pode dizer isso para o público ("Errei." numa história): entram só para conferir.
_TALVEZ = [re.compile(r'\b(?:' + p + r')\b') for p in (
    r'pode (?:comecar|continuar|repetir|falar|recomecar|voltar|ir)', r'(?:tres|3) (?:dois|2) (?:um|1)',
    r'(?:faz|fala|vai|vamos) de novo', r'repete(?: essa| isso| ai| de novo)?', r'errei',
    r'(?:deixa eu|vou) (?:repetir|voltar|recomecar)')]
_ENCHE = {'', 'ta', 'ai', 'e', 'so', 'pronto', 'isso', 'ok', 'agora', 'entao', 'por', 'favor', 'doutor', 'doutora', 'da', 'dai'}
PAUSA_GRUPO = 0.5     # silêncio que separa uma fala da outra
SOLTA_SILENCIO = 1.5  # fala de até 3 palavras com esse silêncio de um lado (e uma pausa do outro) é fala perdida


def norm(s):
    s = unicodedata.normalize('NFD', (s or '').lower())
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9]+', '', s)


def fala(palavras):
    """palavras = [{'word','start','end'}]. Devolve [{'t','fim','texto','certo'}]: `certo` quando o comando está
    sozinho entre duas pausas (ninguém diz "desce um pouco" assim para o público)."""
    W = [w for w in palavras if norm(w.get('word'))]
    grupos, ini = [], 0
    for i in range(len(W)):
        if i + 1 == len(W) or W[i + 1]['start'] - W[i]['end'] >= PAUSA_GRUPO:
            grupos.append((ini, i))
            ini = i + 1
    out = []
    for a, b in grupos:
        G = W[a:b + 1]
        dito = ' '.join(w['word'] for w in G)
        limpo = ' '.join(norm(w['word']) for w in G)
        antes = G[0]['start'] - W[a - 1]['end'] if a else 0.0
        depois = W[b + 1]['start'] - G[-1]['end'] if b + 1 < len(W) else 0.0
        item = {'t': round(G[0]['start'], 2), 'fim': round(G[-1]['end'], 2)}
        achou, certo = next(((m, c) for m, c in ((r.search(limpo), c) for c, L in ((True, _DIRECAO), (False, _TALVEZ))
                                                 for r in L) if m), (None, False))
        if achou and len(G) <= 10:
            resto = (limpo[:achou.start()] + ' ' + limpo[achou.end():]).split()
            if all(x in _ENCHE for x in resto):
                out.append({**item, 'certo': certo, 'texto': f'comando de gravação sozinho entre duas pausas: "{dito}"'})
                continue
        if len(G) <= 3 and min(antes, depois) >= PAUSA_GRUPO and max(antes, depois) >= SOLTA_SILENCIO:
            out.append({**item, 'certo': False,
                        'texto': f'fala solta no silêncio: "{dito}" ({antes:.1f} s de silêncio antes, {depois:.1f} s depois)'})
    return out


def comandos(textos, tempos, indices=None, ok=()):
    """Para o plano: textos e tempos [(início, fim)] das palavras do BRUTO. Devolve [(primeira, última, texto)]
    de cada comando isolado que o plano mantém (só entre `indices`, se houver; ignora os de `ok`)."""
    W = [{'word': t, 'start': a, 'end': b, 'i': i} for i, (t, (a, b)) in enumerate(zip(textos, tempos))]
    achados = [o for o in fala(W) if o['certo']]
    mantidas = None if indices is None else set(indices)
    out = []
    for o in achados:
        ks = [w['i'] for w in W if o['t'] - 0.01 <= w['start'] and w['end'] <= o['fim'] + 0.01 and norm(w['word'])]
        if ks and ks[0] not in set(ok or ()) and (mantidas is None or mantidas & set(ks)):
            out.append((ks[0], ks[-1], ' '.join(textos[k] for k in ks)))
    return out


# ---------------------------------------------------------------- som
SONS = {'Cough': 'tosse', 'Throat clearing': 'pigarro', 'Sneeze': 'espirro'}
SOM_CONFERIR, SOM_CERTO = 0.25, 0.4
_som = None


def _classificador():
    global _som
    if _som is None:
        try:
            from ai_edge_litert.interpreter import Interpreter
        except ImportError:  # mesmo caminho do faster-whisper: instala só quando precisa
            subprocess.run([sys.executable, '-m', 'pip', 'install', '--break-system-packages', '-q', VERSAO_LITERT], check=True)
            from ai_edge_litert.interpreter import Interpreter
        import zipfile
        with zipfile.ZipFile(MODELO_SOM) as z:
            nomes = z.read('yamnet_label_list.txt').decode().split('\n')
        it = Interpreter(MODELO_SOM)
        it.allocate_tensors()
        _som = (it, it.get_input_details()[0], it.get_output_details()[0]['index'], {nomes.index(k): v for k, v in SONS.items()})
    return _som


def som(audio):
    """Tosse, pigarro e espirro: [{'t','fim','texto','certo','nota'}]. Erra alto se o modelo não carregar."""
    import numpy as np
    it, ent, sai, quais = _classificador()
    pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', audio, '-vn', '-ac', '1', '-ar', '16000', '-f', 's16le', '-'],
                         capture_output=True, check=True).stdout
    x = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768.0
    n, passo = int(ent['shape'][-1]), 4000
    out = []
    for i in range(0, max(1, len(x) - n + 1), passo):
        j = x[i:i + n]
        if len(j) < n:
            j = np.pad(j, (0, n - len(j)))
        it.set_tensor(ent['index'], j.reshape(ent['shape']))
        it.invoke()
        notas = it.get_tensor(sai).ravel()
        k = max(quais, key=lambda q: notas[q])
        v = float(notas[k])
        if v < SOM_CONFERIR:
            continue
        a, b = i / 16000, (i + n) / 16000
        if out and a <= out[-1]['fim'] + 0.5:
            out[-1]['fim'] = b
            if v > out[-1]['nota']:
                out[-1].update(nota=v, som=quais[k])
        else:
            out.append({'t': a, 'fim': b, 'nota': v, 'som': quais[k]})
    for o in out:
        o.update(t=round(o['t'], 2), fim=round(o['fim'], 2), nota=round(o['nota'], 2), certo=o['nota'] >= SOM_CERTO,
                 texto=f"{o.pop('som')} no áudio (certeza {o['nota'] * 100:.0f}%)")
    return out


# ---------------------------------------------------------------- imagem
MUDOU = 28            # diferença de cor (0 a 255) para um ponto contar como mudado
RARO = 0.2            # ponto que muda em mais de 20% do tempo é o cliente se mexendo ali
AREA_MIN = 0.006      # fração da tela
SO_EMBAIXO = 0.05     # só pela borda de baixo quase sempre é a mão do próprio cliente: exige área maior
TELA_TODA = 0.35      # mudou mais que isso de uma vez: cartão, B-roll ou transição, não é mão


def ler_quadros(video, fps=4, lado=160):
    """Quadros pequenos do vídeo inteiro (n, altura, largura, 3)."""
    import numpy as np
    p = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of',
                        'csv=p=0:s=x', video], capture_output=True, text=True, check=True).stdout.strip().split('x')
    w, h = int(p[0]), int(p[1])
    e = lado / max(w, h)
    w, h = max(2, round(w * e / 2) * 2), max(2, round(h * e / 2) * 2)
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', video, '-an', '-vf', f'fps={fps},scale={w}:{h}:flags=area', '-f',
                        'rawvideo', '-pix_fmt', 'bgr24', '-'], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.uint8).reshape(-1, h, w, 3)


def _enquadramentos(F):
    """Número do enquadramento (câmera + zoom) de cada quadro: o fundo só vale dentro do mesmo."""
    import cv2
    import numpy as np
    n, h, w, _ = F.shape
    P = [cv2.resize(x, (max(1, w // 4), max(1, h // 4)), interpolation=cv2.INTER_AREA).astype(np.int16) for x in F]
    dif = lambda a, b: float((np.abs(a - b).max(2) > 30).mean())
    refs, ids = [], np.zeros(n, int)
    for i in range(n):
        if i and dif(P[i], P[i - 1]) < 0.25:
            ids[i] = ids[i - 1]
            continue
        d, k = min(((dif(P[i], r), k) for k, r in enumerate(refs)), default=(1.0, 0))
        if d < 0.3:
            ids[i] = k
        else:
            refs.append(P[i])
            ids[i] = len(refs) - 1
    return ids


def nos_quadros(F, fps=4):
    """Momentos em que algo entra pela borda e sai: [{'t','fim','area','lados','pico'}]."""
    import cv2
    import numpy as np
    n, h, w, _ = F.shape
    if not n:
        return []
    ids = _enquadramentos(F)
    borda = max(2, int(0.03 * min(w, h)))
    ach = []
    for k in np.unique(ids):
        q = np.where(ids == k)[0]
        if len(q) < 3 * fps:
            continue
        for ini in range(0, len(q), 40 * fps):
            viz = q[max(0, ini - 20 * fps):ini + 60 * fps]
            V = F[viz[::max(1, len(viz) // 120)]]
            fundo = np.median(V, axis=0).astype(np.uint8)
            raro = np.mean([cv2.absdiff(x, fundo).max(2) > MUDOU for x in V], axis=0) < RARO
            for i in q[ini:ini + 40 * fps]:
                muda = cv2.absdiff(F[i], fundo).max(2) > MUDOU
                if muda.mean() > TELA_TODA:
                    continue
                m = cv2.morphologyEx((muda & raro).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
                nc, _, st, _ = cv2.connectedComponentsWithStats(m)
                for x, y, lw, lh, ar in st[1:nc]:
                    area = ar / (w * h)
                    if area < AREA_MIN:
                        continue
                    lados = {nome for nome, tem in (('esquerda', x < borda), ('direita', x + lw > w - borda),
                                                    ('cima', y < borda), ('baixo', y + lh > h - borda)) if tem}
                    if not lados or (lados == {'baixo'} and area < SO_EMBAIXO):
                        continue
                    ach.append((int(i), float(area), lados))
    ach.sort(key=lambda a: a[0])
    out = []
    for i, area, lados in ach:
        t = i / fps
        if out and t - out[-1]['fim'] <= 1.01:
            o = out[-1]
            o['fim'], o['lados'] = t, o['lados'] | lados
            if area > o['area']:
                o['area'], o['pico'] = area, t
        else:
            out.append({'t': t, 'fim': t, 'area': area, 'pico': t, 'lados': set(lados)})
    # um quadro só, encostando só em cima, é o cartão entrando com fade
    out = [o for o in out if o['lados'] != {'cima'} or o['fim'] > o['t']]
    for o in out:
        o['lados'] = sorted(o['lados'])
        o['area'] = round(o['area'], 3)
        o['texto'] = (f"algo entra no quadro pela borda ({', '.join(o['lados'])}) e sai: {o['area'] * 100:.0f}% da tela por "
                      f"{o['fim'] - o['t'] + 1 / fps:.1f} s")
    return out


def imagem(video, fps=4):
    return nos_quadros(ler_quadros(video, fps), fps)


def fmt(t):
    return f'{int(t // 60)}:{t % 60:04.1f}'


def main(args):
    if not args:
        raise SystemExit(__doc__)
    ach = [('som', o) for o in som(args[0])] + [('imagem', o) for o in imagem(args[0])]
    if len(args) > 1:
        P = json.load(open(args[1]))
        ach += [('fala', o) for o in fala(P['words'] if isinstance(P, dict) else P)]
    for tipo, o in sorted(ach, key=lambda a: a[1]['t']):
        print(f"{fmt(o['t'])} a {fmt(o['fim'])} · {tipo}: {o['texto']}")
    print('nenhum bastidor achado' if not ach else f'{len(ach)} momento(s) para conferir')
    sys.exit(2 if ach else 0)


if __name__ == '__main__':
    main(sys.argv[1:])
