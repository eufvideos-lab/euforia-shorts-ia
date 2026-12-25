#!/usr/bin/env python3
"""O JUIZ da máquina de edição (Henrique, 09/12/2026: "a edição tem que ficar impecável").

Assiste o vídeo PRONTO, como o revisor faria, e só libera o que passa. Não usa o plano nem nada da edição: recebe só o
mp4 final (serve para vídeo da máquina, do Escritório ou editado à mão). Tem duas partes:

1. EXAMINAR (código): mede o que dá para medir e separa o que precisa de olho.
     python3 longos/juiz.py examinar VIDEO.mp4 PASTA_JUIZ [--cliente cliente.json] [--modelo podcast|short] [--memoria memoria.json] [--sem-transcrever]
   Gera em PASTA_JUIZ:
     evidencias.json  medidas, suspeitas (S1, S2...) e a lista das folhas
     fala.txt         tudo o que é dito no vídeo pronto, com o minuto
     folha-NN.png     quadros do vídeo com o minuto e a fala daquele momento (inserções, enquadramento, suspeitas)
   Na 2ª e 3ª voltas: `fechar PASTA --anterior PASTA_DA_VOLTA_ANTERIOR` (achado de gosto que não existia antes vira
   aviso; defeito objetivo reprova sempre). `PASTA/fixos.json` lista o que a máquina não tem como mudar
   ([{"de": "7:30", "ate": "7:52", "o_que": "encerramento fixo"}, {"criterio": "...", "o_que": "queimado no bruto"}]).
2. PARECER (uma IA que NÃO editou o vídeo): segue longos/prompts/juiz.md, olha TODAS as folhas, lê a fala e grava
   PASTA_JUIZ/parecer.json.
3. FECHAR (código): junta as medidas com o parecer e dá o veredito.
     python3 longos/juiz.py fechar PASTA_JUIZ
   Gera veredito.json e veredito.md. Código 0 = APROVADO (selo do Juiz), 2 = REPROVADO (volta para a estação que
   errou), 3 = parecer incompleto (faltou responder suspeita ou olhar folha).

De onde vêm os critérios: os 19 pedidos de ajuste da revisão entre 20/11 e 09/12/2026 (longos/regua/casos.json).
"""
import json, os, re, subprocess, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(AQUI, '..', 'pipeline'))

# critério -> (estação que conserta, o que é)
CRITERIOS = {
    'palavra_cortada': ('corte', 'palavra comida numa emenda'),
    'fala_repetida': ('corte', 'palavra ou frase dita duas vezes'),
    'tomada_errada': ('corte', 'frase começada, errada e recomeçada; a errada ficou'),
    'pausa_longa': ('corte', 'silêncio ou pessoa parada sem falar'),
    'frame_solto': ('corte', 'pedaço curto perdido: pigarro, olhada para o lado, andando até a câmera'),
    'fala_desconexa': ('corte', 'trecho que não faz sentido onde está (ex.: fala solta antes da vinheta)'),
    'palavrao': ('corte', 'palavrão no áudio'),
    'bastidor': ('corte', 'bastidor de gravação: comando da equipe, tosse, pigarro, mão ou pessoa da equipe, equipamento'),
    'broll_sem_relacao': ('imagem', 'a imagem não mostra o que a fala diz'),
    'broll_ruim': ('imagem', 'imagem amadora, tremida, desenho/3D, com marca d\'água ou esticada'),
    'cabeca_cortada': ('imagem', 'cabeça do cliente cortada no enquadramento'),
    'fora_do_centro': ('imagem', 'cliente jogado para o lado'),
    'imagem_deitada': ('imagem', 'imagem girada'),
    'olhar_fora': ('imagem', 'rosto aparece enquanto a pessoa lê ou olha para fora da câmera'),
    'cores_erradas': ('imagem', 'textos, cartões ou lowers fora das cores do cliente'),
    'texto_errado': ('imagem', 'texto na tela com erro de português ou diferente do que é dito'),
    'elemento_desproporcional': ('imagem', 'lower, logo ou inserção grande demais ou cobrindo o rosto'),
    'texto_ilegivel': ('imagem', 'texto pequeno, cortado ou sem contraste'),
    'trilha_alta': ('som', 'música ou ruído competindo com a voz'),
    'audio_ruim': ('som', 'voz abafada, estourada ou difícil de entender'),
    'resolucao': ('entrega', 'vídeo fora de 1920x1080'),
    'tela_preta': ('entrega', 'tela preta no meio do vídeo'),
    'abertura_suja': ('imagem', 'antes do título/vinheta: B-roll ou cartão em cima do gancho, rosto espremido entre inserções'),
    'final_sujo': ('imagem', 'antes da tela final: B-roll, cartão ou lower nos últimos segundos, ou despedida cortada seca'),
    'preferencia_cliente': ('memoria', 'contraria um gosto ou proibição gravada na memória do cliente'),
}
NOTAS = ('fala', 'imagem', 'marca', 'som')

PAUSA_SUSPEITA = 1.6     # s sem voz no meio do vídeo
PAUSA_REPROVA = 2.5      # pausa confirmada abaixo disso é aviso, não volta (11/12/2026: vídeo nota 8-9 reprovado só por 1,6 s)
VOZ_SOBRE_FUNDO_MIN = 14  # dB: abaixo disso a música/ruído compete com a voz
CURTAS = {'a', 'o', 'e', 'de', 'do', 'da', 'que', 'um', 'uma', 'eu', 'se', 'em', 'no', 'na', 'os', 'as', 'pra', 'para',
          'com', 'nao', 'ele', 'ela', 'ta', 'ne', 'ai', 'so', 'mas', 'por', 'muito', 'mais', 'voce', 'isso', 'como'}


def fmt(t):
    return f'{int(t // 60)}:{int(t % 60):02d}'


def seg(txt):
    """'2:18' ou '138' ou 138.0 -> segundos (None se vazio)."""
    if txt is None or txt == '':
        return None
    if isinstance(txt, (int, float)):
        return float(txt)
    p = [float(x) for x in str(txt).strip().split(':')]
    return p[0] if len(p) == 1 else p[-2] * 60 + p[-1] + (p[0] * 3600 if len(p) == 3 else 0)


def norm(s):
    import unicodedata
    s = unicodedata.normalize('NFD', (s or '').lower())
    return re.sub(r'[^a-z0-9]+', '', ''.join(c for c in s if unicodedata.category(c) != 'Mn'))


# ---------- fala ----------

def repeticoes(palavras):
    """palavras: [{'word','start','end'}]. Acha (1) palavra não trivial dita duas vezes seguidas e (2) começo de frase
    (3 palavras, 2 não triviais) que volta em até 12 s: quase sempre é tomada errada que ficou."""
    W = [(norm(w['word']), w) for w in palavras if norm(w['word'])]
    out, usados = [], set()
    for i in range(len(W) - 1):
        a, b = W[i], W[i + 1]
        if a[0] == b[0] and len(a[0]) >= 5 and a[0] not in CURTAS:
            out.append({'t': a[1]['start'], 'criterio': 'fala_repetida',
                        'texto': f"\"{a[1]['word']}\" dito duas vezes seguidas"})
            usados.add(i)
    n = [x for x, _ in W]
    i = 0
    while i < len(n) - 5:
        if i not in usados:
            achou = None
            for tam, janela in ((4, 12.0), (3, 3.0)):  # 4 palavras em até 12 s; 3 palavras só se recomeça na hora
                chave = n[i:i + tam]
                if sum(1 for x in chave if x not in CURTAS and len(x) >= 3) < 2:
                    continue
                for j in range(i + tam, len(n) - tam + 1):
                    if W[j][1]['start'] - W[i][1]['start'] > janela:
                        break
                    if n[j:j + tam] == chave:
                        achou = (j, tam)
                        break
                if achou:
                    break
            if achou:
                j, tam = achou
                out.append({'t': W[i][1]['start'], 'criterio': 'tomada_errada',
                            'texto': f"a frase volta {W[j][1]['start'] - W[i][1]['start']:.0f} s depois: \""
                                     + ' '.join(w['word'] for _, w in W[i:j + tam])[:150] + '"'})
                i = j + tam - 1
        i += 1
    return out


def pausas(env, passo, dur, limite=PAUSA_SUSPEITA, borda=4.0):
    """env: nível (dB) a cada `passo` s. Voz = perto do nível alto do vídeo. Devolve [(ini, fim)] sem voz por mais de
    `limite` s, fora das bordas (vinheta de abertura e tela final não têm fala)."""
    import numpy as np
    env = np.asarray(env, dtype=float)
    if len(env) < 20:
        return [], 0.0, 0.0
    voz = float(np.percentile(env, 90))
    tem = env > voz - 18
    k = max(1, int(0.25 / passo))  # fecha buracos de até 0,25 s (consoantes, respiro curto)
    cheio = tem.copy()
    for i in range(len(tem)):
        if not tem[i] and tem[max(0, i - k):i].any() and tem[i + 1:i + 1 + k].any():
            cheio[i] = True
    out, ini = [], None
    for i, v in enumerate(list(cheio) + [True]):
        if not v and ini is None:
            ini = i
        elif v and ini is not None:
            a, b = ini * passo, i * passo
            if b - a >= limite and a > borda and b < dur - borda:
                out.append((round(a, 2), round(b, 2)))
            ini = None
    fundo = float(np.median(env[~cheio])) if (~cheio).sum() > 10 else voz - 60
    return out, voz, fundo


def pontas(planos, dur):
    """Abertura e final (14/12/2026). planos = [{'ini','fim','tipo'}] em ordem. Nos vídeos bons o gancho é só o rosto e
    os últimos segundos também. Devolve ([(t, criterio, texto)], início da tela final)."""
    out = []
    ins = [x for x in planos if x['tipo'] == 'insercao']
    tf = dur
    if planos and planos[-1]['tipo'] == 'insercao' and planos[-1]['fim'] - planos[-1]['ini'] >= 4:
        tf = planos[-1]['ini']; ins = ins[:-1]
    cedo = [x for x in ins if 1.0 <= x['ini'] < 12.0]
    if ins and 1.0 <= ins[0]['ini'] < 4.0:
        out.append((ins[0]['ini'], 'abertura_suja', f"o rosto fica só {ins[0]['ini']:.1f} s e já entra uma inserção: "
                                                     f"o gancho tem que ser dito olhando para a câmera, sem nada por cima"))
    elif len(cedo) >= 2:
        out.append((cedo[0]['ini'], 'abertura_suja', f"{len(cedo)} inserções nos primeiros 12 s ("
                    + ', '.join(fmt(x['ini']) for x in cedo) + '): antes do título só o rosto'))
    for a, b, c in zip(planos, planos[1:], planos[2:]):
        if b['ini'] < 30 and b['tipo'] == 'cliente' and a['tipo'] == c['tipo'] == 'insercao' and 0.6 <= b['fim'] - b['ini'] < 2.0:
            out.append((b['ini'], 'abertura_suja', f"{b['fim'] - b['ini']:.1f} s de rosto espremido entre duas inserções "
                                                   f"na abertura"))
            break
    fim = [x for x in ins if x['fim'] > tf - 8.0 and x['ini'] < tf]
    if fim:
        out.append((fim[0]['ini'], 'final_sujo', f"inserção nos últimos 8 s antes da tela final ({fmt(fim[0]['ini'])} a "
                                                 f"{fmt(fim[0]['fim'])}): a despedida é só o rosto"))
    return out, tf


def envelope(audio_wav, passo=0.05):
    import numpy as np
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', audio_wav, '-ac', '1', '-ar', '16000', '-f', 's16le', '-'],
                       capture_output=True)
    x = np.frombuffer(r.stdout, dtype=np.int16).astype(np.float32) / 32768.0
    n = int(16000 * passo)
    x = x[:len(x) // n * n].reshape(-1, n)
    return (20 * np.log10(np.sqrt((x ** 2).mean(axis=1)) + 1e-6)).tolist()


def fundo_com_voz(env, passo, palavras):
    """Quanto a voz fica acima do fundo (trilha + ruído), em dB: nível durante as palavras x nível nos intervalos
    entre palavras (0,25 a 1,5 s), onde só sobra o fundo."""
    import numpy as np
    env = np.asarray(env)
    voz, gaps = [], []
    for a, b in zip(palavras, palavras[1:]):
        i0, i1 = int(a['start'] / passo), int(a['end'] / passo)
        if i1 > i0:
            voz.append(float(np.percentile(env[i0:i1], 75)))
        g = b['start'] - a['end']
        if 0.25 <= g <= 1.5:
            j0, j1 = int((a['end'] + 0.08) / passo), int((b['start'] - 0.08) / passo)
            if j1 > j0:
                gaps.append(float(np.percentile(env[j0:j1], 25)))
    if len(voz) < 20 or len(gaps) < 5:
        return None
    return round(float(np.median(voz) - np.median(gaps)), 1)


# ---------- imagem ----------

def cortes_de_cena(video, limiar=0.22):
    r = subprocess.run(['ffmpeg', '-v', 'info', '-i', video, '-an', '-vf',
                        f"fps=10,scale=320:-2,select='gt(scene,{limiar})',showinfo", '-f', 'null', '-'],
                       capture_output=True, text=True)
    brutos = sorted({round(float(x), 2) for x in re.findall(r'pts_time:([\d.]+)', r.stderr)})
    out = []  # transição animada (fade, cartão entrando) dispara vários cortes colados: fica só o último
    for c in brutos:
        if out and c - out[-1] <= 0.3:
            out[-1] = c
        else:
            out.append(c)
    return out


def quadro(video, t, largura=640):
    import cv2, numpy as np
    r = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{max(0, t):.2f}', '-i', video, '-frames:v', '1', '-vf',
                        f'scale={largura}:-2', '-f', 'image2pipe', '-vcodec', 'png', '-'], capture_output=True)
    return cv2.imdecode(np.frombuffer(r.stdout, np.uint8), cv2.IMREAD_COLOR) if r.stdout else None


def _cascatas():
    import cv2
    base = getattr(getattr(cv2, 'data', None), 'haarcascades', '') or ''
    for d in (base, os.path.join(AQUI, '..', 'carrossel')):
        if os.path.exists(os.path.join(d, 'haarcascade_frontalface_default.xml')):
            return d
    return base


_MP = None


def _mediapipe():
    """Detector de rosto do olhar.py (mediapipe), bem mais firme que o do OpenCV. None se não estiver instalado."""
    global _MP
    if _MP is None:
        try:
            from mediapipe.tasks.python import vision, BaseOptions
            modelo = os.path.join(AQUI, 'modelos', 'olhar', 'face_landmarker.task')
            _MP = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
                base_options=BaseOptions(model_asset_path=modelo), output_face_blendshapes=True, num_faces=1,
                running_mode=vision.RunningMode.IMAGE))
        except Exception:
            _MP = False
    return _MP or None


def rosto(img, olhar=None):
    """Maior rosto do quadro como (cx, cy, w, h) em fração da tela, ou None. Se `olhar` for uma lista, recebe
    (baixo, lado) de 0 a 1 quando o detector consegue medir para onde a pessoa olha."""
    import cv2
    H, Wd = img.shape[:2]
    det = _mediapipe()
    if det is not None:
        import mediapipe as mp, numpy as np
        r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,
                                data=np.ascontiguousarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))))
        if r.face_landmarks:
            xs = [p.x for p in r.face_landmarks[0]]; ys = [p.y for p in r.face_landmarks[0]]
            if olhar is not None and r.face_blendshapes:
                b = {c.category_name: c.score for c in r.face_blendshapes[0]}
                olhar.append(((b.get('eyeLookDownLeft', 0) + b.get('eyeLookDownRight', 0)) / 2,
                              max((b.get('eyeLookOutLeft', 0) + b.get('eyeLookInRight', 0)) / 2,
                                  (b.get('eyeLookInLeft', 0) + b.get('eyeLookOutRight', 0)) / 2)))
            # os pontos vão da sobrancelha/testa ao queixo: a caixa equivale à do rosto, sem o cabelo
            return ((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, max(xs) - min(xs), max(ys) - min(ys))
    g = cv2.equalizeHist(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY))
    achados = []
    for nome in ('haarcascade_frontalface_default.xml', 'haarcascade_profileface.xml'):
        arq = os.path.join(_cascatas(), nome)
        if not os.path.exists(arq):
            continue
        cl = cv2.CascadeClassifier(arq)
        for (x, y, w, h) in cl.detectMultiScale(g, 1.1, 6, minSize=(int(H * 0.08), int(H * 0.08))):
            achados.append((x, y, w, h))
        if achados:
            break
    if not achados:
        return None
    x, y, w, h = max(achados, key=lambda r: r[2] * r[3])
    return ((x + w / 2) / Wd, (y + h / 2) / H, w / Wd, h / H)


def assinatura(img):
    import cv2
    h = cv2.calcHist([cv2.cvtColor(cv2.resize(img, (160, 90)), cv2.COLOR_BGR2HSV)], [0, 1], None, [18, 8],
                     [0, 180, 0, 256])
    return cv2.normalize(h, h).flatten()


def enquadramento(r):
    """r = rosto em fração. Devolve lista de (criterio, texto) suspeitos."""
    cx, cy, w, h = r
    out = []
    if cy - h * 0.75 < -0.02:   # o topo da cabeça fica ~0,25 h acima da caixa do rosto
        out.append(('cabeca_cortada', f'topo da cabeça encostando ou fora do quadro (rosto a {cy * 100:.0f}% da altura)'))
    if abs(cx - 0.5) > 0.2:
        out.append(('fora_do_centro', f"cliente a {cx * 100:.0f}% da largura (o centro é 50%)"))
    return out


# ---------- folhas ----------

def _fonte(tam):
    from PIL import ImageFont
    for f in ('InterDisplay-SemiBold.otf', 'InterDisplay-Bold.otf'):
        p = os.path.join(AQUI, 'fontes', f)
        if os.path.exists(p):
            return ImageFont.truetype(p, tam)
    return ImageFont.load_default()


def _quebrar(txt, n):
    out, lin = [], ''
    for p in txt.split():
        if len(lin) + len(p) + 1 > n:
            out.append(lin); lin = p
        else:
            lin = (lin + ' ' + p).strip()
    return out + ([lin] if lin else [])


def folha(itens, arq, titulo, colunas=4, lw=480, lh=270):
    """itens: [{'img' (BGR), 'rotulo', 'fala', 'alerta'?}] -> PNG com o quadro, o minuto e a fala embaixo."""
    import cv2
    from PIL import Image, ImageDraw
    leg = 104
    linhas = (len(itens) + colunas - 1) // colunas
    W, H = colunas * lw, 44 + linhas * (lh + leg)
    im = Image.new('RGB', (W, H), (18, 18, 18))
    d = ImageDraw.Draw(im)
    d.text((12, 8), titulo, fill=(255, 255, 255), font=_fonte(24))
    f1, f2 = _fonte(19), _fonte(16)
    for k, it in enumerate(itens):
        x, y = (k % colunas) * lw, 44 + (k // colunas) * (lh + leg)
        q = cv2.cvtColor(cv2.resize(it['img'], (lw - 8, lh - 4)), cv2.COLOR_BGR2RGB)
        im.paste(Image.fromarray(q), (x + 4, y))
        cor = (255, 110, 80) if it.get('alerta') else (255, 200, 60)
        d.text((x + 8, y + lh + 2), it['rotulo'][:52], fill=cor, font=f1)
        for i, l in enumerate(_quebrar(it.get('fala') or '(sem fala)', 56)[:4]):
            d.text((x + 8, y + lh + 26 + i * 18), l, fill=(225, 225, 225), font=f2)
    im.save(arq)


def fala_em(palavras, t, antes=1.2, depois=2.6):
    return ' '.join(w['word'] for w in palavras if t - antes <= w['start'] <= t + depois)


# ---------- examinar ----------

def examinar(video, saida, cliente=None, modelo='padrao', sem_transcrever=False, memoria=None):
    import numpy as np, cv2
    os.makedirs(saida, exist_ok=True)
    S, medidas = [], {}

    def suspeita(t, criterio, texto, auto='conferir'):
        S.append({'id': f'S{len(S) + 1}', 't': None if t is None else round(float(t), 1),
                  'minuto': '' if t is None else fmt(t), 'criterio': criterio, 'texto': texto, 'auto': auto})

    # técnico
    p = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries',
                                   'stream=width,height,r_frame_rate:format=duration', '-of', 'json', video],
                                  capture_output=True, text=True).stdout)
    st = p['streams'][0]
    dur = float(p['format']['duration'])
    medidas.update(largura=st['width'], altura=st['height'], duracao=round(dur, 1))
    padrao = (1080, 1920) if modelo == 'short' else (1920, 1080)  # short = vertical (11/12/2026, revisão IA)
    if (st['width'], st['height']) != padrao:
        suspeita(None, 'resolucao', f"vídeo em {st['width']}x{st['height']}, o padrão é {padrao[0]}x{padrao[1]}", 'reprova')
    r = subprocess.run(['ffmpeg', '-v', 'info', '-i', video, '-an', '-vf', 'fps=5,scale=320:-2,blackdetect=d=0.7:pix_th=0.08',
                        '-f', 'null', '-'], capture_output=True, text=True)
    for a, b in re.findall(r'black_start:([\d.]+) black_end:([\d.]+)', r.stderr):
        if 2 < float(a) and float(b) < dur - 2:
            suspeita(float(a), 'tela_preta', f'tela preta por {float(b) - float(a):.1f} s')

    # fala
    wav = os.path.join(saida, 'audio.wav')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video, '-vn', '-ac', '1', '-ar', '16000', wav], check=True)
    cache = os.path.join(saida, 'fala.json')
    if sem_transcrever and os.path.exists(cache):
        palavras = json.load(open(cache))
    else:
        import ponte
        mp3 = os.path.join(saida, 'audio.mp3')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-b:a', '32k', mp3], check=True)
        palavras = [w for w in ponte.transcrever(mp3)['words'] if w.get('word')]
        json.dump(palavras, open(cache, 'w'), ensure_ascii=False)
    linhas, atual, t0 = [], [], None
    for i, w in enumerate(palavras):
        t0 = w['start'] if t0 is None else t0
        atual.append(w['word'])
        prox = palavras[i + 1]['start'] if i + 1 < len(palavras) else None
        if w['word'].endswith(('.', '?', '!')) or prox is None or prox - w['end'] > 0.7 or len(atual) >= 28:
            linhas.append(f"[{fmt(t0)}] {' '.join(atual)}"); atual, t0 = [], None
    open(os.path.join(saida, 'fala.txt'), 'w').write('\n'.join(linhas) + '\n')
    for x in repeticoes(palavras):
        suspeita(x['t'], x['criterio'], x['texto'])
    try:
        import palavroes
        for k, w in palavroes.nas_palavras([x['word'] for x in palavras]):
            suspeita(palavras[k]['start'], 'palavrao', f'"{w}" no áudio', 'reprova')
    except ImportError:
        pass
    # tema que o cliente recusou (Henrique, 22/12/2026; caso Priscilia, vendas)
    try:
        import temas_recusados
        temas = temas_recusados.carregar(cliente)
        for t, tipo, tema, termo, trecho in temas_recusados.nas_palavras(palavras, temas):
            crit = 'tema_recusado' if tipo == 'reprova' else 'tema_conferir'
            suspeita(t, crit, f'"{termo}" toca o tema recusado "{tema.split(" (")[0]}": {trecho}', tipo)
    except ImportError:
        pass

    # bastidor de gravação (Henrique, 25/12/2026): comando da equipe, tosse, mão ou pessoa entrando no quadro. Em
    # conversa (podcast) tosse e fala curta são da conversa: ali tudo é para conferir.
    import bastidor
    bast = [(o['t'], o['fim'], o['t'], o['texto'], o['certo']) for o in bastidor.fala(palavras)] \
        + [(o['t'], o['fim'], (o['t'] + o['fim']) / 2, o['texto'], o['certo']) for o in bastidor.som(wav)] \
        + [(o['t'], o['fim'], o['pico'], o['texto'], False) for o in bastidor.imagem(video)]
    bast.sort()
    for a, b, _, txt, certo in bast:
        suspeita(a, 'bastidor', txt, 'reprova' if certo and modelo != 'podcast' else 'conferir')
    medidas['bastidor'] = len(bast)

    # som
    passo = 0.05
    env = envelope(wav, passo)
    ps, voz, fundo = pausas(env, passo, dur)
    sobra = fundo_com_voz(env, passo, palavras)
    import voz_solta
    for o in voz_solta.ilhas_orfas(env, palavras, passo):
        suspeita(o['t'], 'fala_repetida',
                 f"{o['fim'] - o['t']:.1f} s de som de voz que a transcrição não escreveu, entre \"{o['antes']}\" e "
                 f"\"{o['depois']}\". Pode ser palavra repetida, gaguejo ou começo de frase abandonado (a transcrição "
                 f"apaga isso). Pode também ser efeito sonoro: se nesse instante entra texto animado, transição ou "
                 f"B-roll, é alarme falso. Sem troca de imagem ali, vale como achado.")
    medidas.update(voz_db=round(voz, 1), voz_sobre_fundo_db=sobra, pausas=len(ps))
    if sobra is not None and sobra < VOZ_SOBRE_FUNDO_MIN:
        suspeita(None, 'trilha_alta', f'a voz fica só {sobra} dB acima do fundo (música ou ruído); o mínimo é '
                                      f'{VOZ_SOBRE_FUNDO_MIN} dB', 'reprova' if sobra < 8 else 'conferir')
    lufs = re.findall(r'I:\s+(-?[\d.]+) LUFS', subprocess.run(
        ['ffmpeg', '-v', 'info', '-i', wav, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr)
    if lufs:
        medidas['volume_lufs'] = float(lufs[-1])
        if not -20 <= float(lufs[-1]) <= -11:
            suspeita(None, 'audio_ruim', f'volume geral em {lufs[-1]} LUFS (o padrão do YouTube é perto de -14)')

    # imagem: planos, quem é cliente e quem é inserção
    cortes = [c for c in cortes_de_cena(video) if 0.3 < c < dur - 0.3]
    bordas = [0.0] + cortes + [dur]
    planos = [{'ini': a, 'fim': b} for a, b in zip(bordas, bordas[1:]) if b - a > 0.05]
    for pl in planos:
        pl['t'] = pl['ini'] + min(0.6, (pl['fim'] - pl['ini']) / 2)
        pl['img'] = quadro(video, pl['t'])
    planos = [pl for pl in planos if pl['img'] is not None]
    # plano comprido (cliente falando sem corte de cena) ganha quadros extras a cada 8 s
    extras = []
    for pl in planos:
        t = pl['t'] + 8
        while t < pl['fim'] - 1:
            q = quadro(video, t)
            if q is not None:
                extras.append({'ini': pl['ini'], 'fim': pl['fim'], 't': t, 'img': q, 'extra': True})
            t += 8
    todos = sorted(planos + extras, key=lambda x: x['t'])
    assin = [assinatura(x['img']) for x in todos]
    pesos = [max(0.5, x['fim'] - x['ini']) if not x.get('extra') else 8.0 for x in todos]
    ordem = np.argsort(pesos)[::-1][:max(3, len(todos) // 3)]
    ref = np.median(np.array([assin[i] for i in ordem]), axis=0).astype('float32')
    for x, a in zip(todos, assin):
        x['parecido'] = float(cv2.compareHist(ref, a.astype('float32'), cv2.HISTCMP_CORREL))
        ol = []
        x['rosto'] = rosto(x['img'], ol)
        x['olhar'] = ol[0] if ol else None
        # cliente = mesmo cenário da maior parte do vídeo; com rosto na tela a exigência é menor
        x['tipo'] = 'cliente' if x['parecido'] >= 0.8 or (x['rosto'] and x['parecido'] >= 0.45) else 'insercao'
    medidas.update(planos=len(planos), insercoes=sum(1 for x in todos if x['tipo'] == 'insercao' and not x.get('extra')))

    alerta = {}
    for x in todos:
        d = x['fim'] - x['ini']
        if not x.get('extra') and d < 0.6 and x['tipo'] == 'cliente' and 1 < x['ini'] < dur - 1:
            suspeita(x['ini'], 'frame_solto', f'plano de {d:.2f} s entre dois cortes')
            alerta[id(x)] = True
        if x['tipo'] == 'cliente' and x['rosto'] and modelo != 'podcast':
            for crit, txt in enquadramento(x['rosto']):
                suspeita(x['t'], crit, txt)
                alerta[id(x)] = True
        if x['tipo'] == 'cliente' and x['olhar'] and modelo != 'podcast' and max(x['olhar']) > 0.75:
            suspeita(x['t'], 'olhar_fora', 'olhando para ' + ('baixo' if x['olhar'][0] >= x['olhar'][1] else 'o lado')
                     + ' neste quadro (lendo, ou tomada que começa antes da fala)')
            alerta[id(x)] = True
        if x['tipo'] == 'cliente' and not x['rosto'] and modelo != 'podcast':
            deitada = False
            for giro in (cv2.ROTATE_90_CLOCKWISE, cv2.ROTATE_90_COUNTERCLOCKWISE):
                rr = rosto(cv2.rotate(x['img'], giro))
                if rr and rr[3] > 0.12:
                    suspeita(x['t'], 'imagem_deitada', 'só se acha o rosto girando a imagem 90 graus')
                    alerta[id(x)] = deitada = True
                    break
            if not deitada and x['parecido'] >= 0.8:
                suspeita(x['t'], 'cabeca_cortada', 'cenário do cliente sem rosto visível: cabeça cortada, de costas, '
                                                   'abaixada ou fora do quadro')
                alerta[id(x)] = True
    # junta suspeitas iguais e coladas (mesmo critério em até 20 s) para o parecer não virar lista sem fim
    junt, ult = [], {}
    for s in S:
        u = ult.get(s['criterio'])
        if u is not None and s['t'] is not None and u['t'] is not None and s['t'] - u['fim'] <= 20 \
                and s['criterio'] in ('cabeca_cortada', 'fora_do_centro', 'imagem_deitada', 'olhar_fora'):
            u['fim'] = s['t']; u['vezes'] += 1
            continue
        s['fim'], s['vezes'] = s['t'], 1
        junt.append(s); ult[s['criterio']] = s
    S[:] = junt
    for k, s in enumerate(S):
        s['id'] = f'S{k + 1}'
        if s['vezes'] > 1:
            s['texto'] += f" (de {fmt(s['t'])} a {fmt(s['fim'])}, {s['vezes']} quadros)"
        del s['fim'], s['vezes']
    for a, b in ps:  # pausa: o quadro do meio mostra se é cartão/vinheta (normal) ou a pessoa parada (corta)
        suspeita(a, 'pausa_longa', f'{b - a:.1f} s sem voz (de {fmt(a)} a {fmt(b)})')
        S[-1]['dur'] = round(b - a, 2)

    # abertura (antes do título/vinheta) e final (antes da tela final): onde a diretoria mais achou erro
    # (quadro a cada 0,5 s nos primeiros 30 s e nos últimos 40 s: cartão e tela final entram com fade e o detector de
    # corte de cena junta com o plano vizinho, então aqui a conta é quadro a quadro)
    def faixa(t0, t1):
        runs, t = [], t0
        while t < t1:
            q = quadro(video, t, 320)
            if q is not None:
                par = float(cv2.compareHist(ref, assinatura(q).astype('float32'), cv2.HISTCMP_CORREL))
                tipo = 'cliente' if par >= 0.8 or (par >= 0.45 and rosto(q)) else 'insercao'
                if runs and runs[-1]['tipo'] == tipo:
                    runs[-1]['fim'] = t + 0.5
                else:
                    runs.append({'ini': t, 'fim': t + 0.5, 'tipo': tipo})
            t += 0.5
        return runs

    pl = faixa(0.0, min(30.0, dur / 3))
    meio = max(pl[-1]['fim'] if pl else 0.0, dur - 40.0)
    pl += [{'ini': pl[-1]['fim'] if pl else 0.0, 'fim': meio, 'tipo': 'cliente'}] + faixa(meio, dur)
    if pl:
        pl[-1]['fim'] = dur
    ach, t_final = pontas(pl, dur) if modelo != 'podcast' else ([], pontas(pl, dur)[1])
    for t, crit, txt in ach:
        suspeita(t, crit, txt)
    medidas['tela_final_em'] = round(t_final, 1)
    # folhas
    folhas = []

    def gravar(itens, nome, titulo):
        for k in range(0, len(itens), 12):
            arq = f'folha-{len(folhas) + 1:02d}.png'
            folha(itens[k:k + 12], os.path.join(saida, arq), f'{titulo} ({k // 12 + 1}/{(len(itens) + 11) // 12})')
            folhas.append({'arquivo': arq, 'tipo': nome, 'quadros': len(itens[k:k + 12])})

    def item(x, extra=''):
        d = x['fim'] - x['ini']
        return {'img': x['img'], 'alerta': alerta.get(id(x)),
                'rotulo': f"{fmt(x['t'])} · {'inserção' if x['tipo'] == 'insercao' else 'cliente'} · {d:.1f} s{extra}",
                'fala': fala_em(palavras, x['t'])}

    ins = [item(x) for x in todos if x['tipo'] == 'insercao']  # com os quadros extras das inserções compridas
    gravar(ins, 'insercoes', 'INSERÇÕES (B-roll, foto, cartão): a imagem mostra o que a fala diz?')
    cli = [x for x in todos if x['tipo'] == 'cliente']
    passo_cli = max(1, len(cli) // 36)  # até ~36 quadros do cliente + todos os que têm alerta
    esc = [item(x) for i, x in enumerate(cli) if alerta.get(id(x)) or i % passo_cli == 0]
    gravar(esc, 'cliente', 'CLIENTE: cabeça inteira, no centro, olhando para a câmera, textos nas cores certas?')
    pts = []
    for nome_p, t0, t1 in (('ABERTURA', 0.3, min(24.0, dur / 3)), ('FINAL', max(dur / 2, t_final - 16.0), min(dur - 0.2, t_final + 1.0))):
        t = t0
        while t <= t1 and len(pts) < 36:
            q = quadro(video, t)
            if q is not None:
                pts.append({'img': q, 'alerta': None, 'rotulo': f'{nome_p} · {fmt(t)}', 'fala': fala_em(palavras, t, 0.3, 1.4)})
            t += 1.5
    gravar(pts, 'pontas', 'ABERTURA E FINAL: antes do título/vinheta e antes da tela final é só o rosto, falando para a câmera?')
    bsq = []  # antes, no pico e no fim de cada momento: a mão de 0,4 s não aparece no quadro a cada 8 s
    for a, b, pico, txt, _ in bast:
        for t, nome_q in ((max(0, a - 0.6), 'antes'), (pico, 'NO MOMENTO'), (min(dur - 0.1, b + 0.1), 'fim')):
            q = quadro(video, t)
            if q is not None:
                bsq.append({'img': q, 'alerta': nome_q == 'NO MOMENTO', 'rotulo': f'{int(t // 60)}:{t % 60:04.1f} · {nome_q}',
                            'fala': txt if nome_q == 'NO MOMENTO' else fala_em(palavras, t)})
    gravar(bsq, 'bastidor', 'BASTIDOR: mão, braço, pessoa da equipe, equipamento, tosse ou espera entre tomadas?')
    psq = []
    for a, b in ps:
        q = quadro(video, (a + b) / 2)
        if q is not None:
            psq.append({'img': q, 'alerta': True, 'rotulo': f'{fmt(a)} · pausa de {b - a:.1f} s',
                        'fala': 'antes: ' + fala_em(palavras, a, 3, 0) + ' | depois: ' + fala_em(palavras, b, 0, 3)})
    if psq:
        gravar(psq, 'pausas', 'PAUSAS: é cartão, vinheta ou tela final (normal) ou a pessoa parada (cortar)?')

    ev = {'video': os.path.abspath(video), 'modelo': modelo, 'medidas': medidas, 'suspeitas': S, 'folhas': folhas,
          'cliente': json.load(open(cliente)) if cliente and os.path.exists(cliente) else None,
          # o que o Juiz já aprendeu: regras gerais e deste cliente (longos/TAREFA.md, passo 2a)
          'memoria': json.load(open(memoria)) if memoria and os.path.exists(memoria) else [],
          'criterios': {k: v[1] for k, v in CRITERIOS.items()}}
    json.dump(ev, open(os.path.join(saida, 'evidencias.json'), 'w'), ensure_ascii=False, indent=1)
    print(f"Juiz examinou {fmt(dur)} de vídeo: {medidas['planos']} planos, {medidas['insercoes']} inserções, "
          f"{len(S)} suspeitas, {len(folhas)} folhas em {saida}")
    for s in S:
        print(f"  {s['id']} {s['minuto'] or '--:--'} {s['criterio']} [{s['auto']}]: {s['texto']}")
    print('Agora o parecer: siga longos/prompts/juiz.md e grave parecer.json; depois `juiz.py fechar`.')
    return ev


# ---------- fechar ----------

def digital(video):
    """Identidade barata do arquivo: tamanho e resumo do primeiro e do último 1 MB. O robô confere igual (robo/fila.js)."""
    import hashlib
    n, mb = os.path.getsize(video), 1 << 20
    with open(video, 'rb') as f:
        h = hashlib.sha256(f.read(mb))
        f.seek(max(0, n - mb))
        h.update(f.read(mb))
    return {'bytes': n, 'sha256_pontas': h.hexdigest()}


def selar(ev, saida, aprovado):
    """Selo do Juiz ao lado do vídeo (VIDEO.mp4.selo.json): só o arquivo exato que foi aprovado tem. O robô do YouTube
    recusa vídeo sem selo quando a trava está ligada (25/12/2026: um lote subiu sem passar pelo Juiz)."""
    video = ev.get('video') or ''
    if not os.path.isfile(video):
        return
    selo = video + '.selo.json'
    if not aprovado:
        if os.path.exists(selo):
            os.remove(selo)
        return
    import time
    dados = {'aprovado': True, 'arquivo': os.path.basename(video), **digital(video), 'bastidor': 'bastidor' in ev['medidas'],
             'quando': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}
    for arq in (os.path.join(saida, 'selo.json'), selo):
        json.dump(dados, open(arq, 'w'), ensure_ascii=False, indent=1)


# Defeito objetivo: reprova em qualquer volta, mesmo aparecendo só depois de um conserto (a emenda nova pode comer uma
# palavra). O resto é juízo de gosto: só reprova na 1ª volta ou se já tinha sido apontado; achado de gosto que nasce na
# 2ª ou 3ª volta vira aviso para o revisor, senão cada juiz novo acha outra coisa e o vídeo nunca sai.
DUROS = {'abertura_suja', 'final_sujo', 'palavra_cortada', 'tomada_errada', 'fala_repetida', 'texto_errado', 'imagem_deitada', 'cabeca_cortada',
         'trilha_alta', 'audio_ruim', 'bastidor'}


def _fixo(a, fixos):
    """Devolve o motivo se o achado cai em algo que a máquina não tem como mudar (fixos.json da pasta do Juiz)."""
    for f in fixos:
        if f.get('criterio') and f['criterio'] != a['criterio']:
            continue
        de, ate = seg(f.get('de')), seg(f.get('ate'))
        if de is None and ate is None:
            if f.get('criterio'):
                return f.get('o_que', 'fixo')
            continue
        if a['t'] is not None and (de or 0) - 1 <= a['t'] <= (ate if ate is not None else 1e9) + 1:
            return f.get('o_que', 'fixo')


def fechar(saida, anterior=None):
    ev = json.load(open(os.path.join(saida, 'evidencias.json')))
    arq = os.path.join(saida, 'parecer.json')
    if not os.path.exists(arq):
        print('Falta o parecer.json (siga longos/prompts/juiz.md).'); return 3
    P = json.load(open(arq))
    faltas = []
    vistas = set(P.get('folhas_vistas') or [])
    for f in ev['folhas']:
        if f['arquivo'] not in vistas:
            faltas.append(f"folha não olhada: {f['arquivo']}")
    resp = P.get('suspeitas') or {}
    for s in ev['suspeitas']:
        r = resp.get(s['id'])
        if not isinstance(r, dict) or 'confirma' not in r or not (r.get('motivo') or '').strip():
            faltas.append(f"suspeita sem resposta com motivo: {s['id']} ({s['criterio']} em {s['minuto'] or 'geral'})")
    for a in P.get('achados') or []:
        if a.get('criterio') not in CRITERIOS:
            faltas.append(f"critério desconhecido no achado: {a.get('criterio')}")
        if a.get('gravidade') not in ('reprova', 'aviso'):
            faltas.append(f"achado sem gravidade (reprova|aviso): {a.get('o_que', '')[:40]}")
    # O que já foi aprendido como alarme falso ou fora da máquina não reprova de novo sem o Juiz dizer por que este
    # caso é diferente do da regra.
    livres = {}
    for r in ev.get('memoria') or []:
        if (r.get('tipo') or '').startswith(('Não reprovar', 'Fora da máquina')) and r.get('criterio'):
            livres.setdefault(r['criterio'].strip(), r.get('regra', ''))
    if livres and not P.get('memoria_lida'):
        faltas.append('falta "memoria_lida": true (leia evidencias.memoria antes de julgar)')
    for a in P.get('achados') or []:
        if a.get('gravidade') == 'reprova' and a.get('criterio') in livres and not (a.get('apesar_da_regra') or '').strip():
            faltas.append(f"achado {a.get('minuto', '')} {a['criterio']}: a memória diz \"{livres[a['criterio']][:90]}\". "
                          'Rebaixe para aviso ou explique em "apesar_da_regra" por que este caso é outro.')
    for s in ev['suspeitas']:
        r = resp.get(s['id']) or {}
        if r.get('confirma') and s['criterio'] in livres and s['auto'] != 'reprova' and not (r.get('apesar_da_regra') or '').strip():
            faltas.append(f"suspeita {s['id']} ({s['criterio']}): a memória diz \"{livres[s['criterio']][:90]}\". "
                          'Não confirme, ou explique em "apesar_da_regra".')
    notas = P.get('notas') or {}
    for n in NOTAS:
        if not isinstance(notas.get(n), (int, float)):
            faltas.append(f'falta a nota de {n} (0 a 10)')
    if faltas:
        print('PARECER INCOMPLETO:\n- ' + '\n- '.join(faltas)); return 3

    achados = []
    for s in ev['suspeitas']:
        r = resp[s['id']]
        if s['auto'] == 'reprova' or r['confirma']:
            curta = s['criterio'] == 'pausa_longa' and s.get('dur', 99) < PAUSA_REPROVA and s['auto'] != 'reprova'
            achados.append({'t': s['t'], 'minuto': s['minuto'], 'criterio': s['criterio'],
                            'gravidade': 'aviso' if curta else 'reprova',
                            'o_que': s['texto'] + (f" · {r['motivo']}" if r['confirma'] else '')
                                     + (' [pausa curta: aviso, não volta]' if curta else ''),
                            'como_corrigir': r.get('como_corrigir', ''), 'origem': s['id']})
    for a in P.get('achados') or []:
        t = seg(a.get('minuto'))
        achados.append({'t': t, 'minuto': '' if t is None else fmt(t), 'criterio': a['criterio'],
                        'gravidade': a['gravidade'], 'o_que': a.get('o_que', ''),
                        'como_corrigir': a.get('como_corrigir', ''), 'origem': 'parecer'})
    achados.sort(key=lambda a: (a['t'] is None, a['t'] or 0))
    for a in achados:
        a['estacao'] = CRITERIOS[a['criterio']][0]
    arqf = os.path.join(saida, 'fixos.json')
    fixos = json.load(open(arqf)) if os.path.exists(arqf) else []
    antes = None
    if anterior:
        antes = [x for x in json.load(open(os.path.join(anterior, 'veredito.json')))['achados']
                 if x['gravidade'] == 'reprova' or x.get('era_reprova')]
    for a in achados:
        if a['gravidade'] != 'reprova':
            continue
        motivo = _fixo(a, fixos)
        if motivo:
            a.update(gravidade='aviso', era_reprova=True, fora='fixo',
                     o_que=a['o_que'] + f' [a máquina não muda: {motivo}; resolver fora do vídeo]')
        elif antes is not None and a['criterio'] not in DUROS and not any(
                x['criterio'] == a['criterio'] and (x['t'] is None or a['t'] is None or abs(x['t'] - a['t']) <= 10)
                for x in antes):
            a.update(gravidade='aviso', era_reprova=True, fora='novo',
                     o_que=a['o_que'] + ' [apontado só nesta volta: fica para o revisor]')
    reprova = [a for a in achados if a['gravidade'] == 'reprova']
    # nota baixa sozinha só reprova na 1ª volta; depois quem reprova é achado
    baixa = [n for n in NOTAS if notas[n] < 7] if antes is None else []
    aprovado = not reprova and not baixa
    V = {'aprovado': aprovado, 'notas': {n: notas[n] for n in NOTAS}, 'achados': achados,
         'reprovas': len(reprova), 'avisos': len(achados) - len(reprova), 'medidas': ev['medidas'],
         'estacoes': sorted({a['estacao'] for a in reprova})}
    json.dump(V, open(os.path.join(saida, 'veredito.json'), 'w'), ensure_ascii=False, indent=1)
    selar(ev, saida, aprovado)
    L = [f"# Juiz: {'APROVADO ✅' if aprovado else 'REPROVADO ❌'}", '',
         'Notas: ' + ' · '.join(f'{n} {notas[n]:g}' for n in NOTAS), '']
    if baixa and not reprova:
        L += [f"Reprovado por nota abaixo de 7 em: {', '.join(baixa)}.", '']
    for est in ('corte', 'imagem', 'som', 'entrega', 'memoria'):
        do = [a for a in achados if a['estacao'] == est]
        if do:
            L.append(f'## Volta para: {est}' if any(a['gravidade'] == 'reprova' for a in do) else f'## Avisos: {est}')
            L += [f"- {a['minuto'] or 'geral'} · {a['criterio']} ({a['gravidade']}): {a['o_que']}"
                  + (f" → {a['como_corrigir']}" if a['como_corrigir'] else '') for a in do]
            L.append('')
    if not achados and aprovado:
        L.append('Nenhum problema encontrado.')
    open(os.path.join(saida, 'veredito.md'), 'w').write('\n'.join(L) + '\n')
    print('\n'.join(L))
    return 0 if aprovado else 2


def _main_fechar(a):
    ant = None
    if '--anterior' in a:
        k = a.index('--anterior'); ant = a[k + 1]; del a[k:k + 2]
    return fechar(a[1], ant)


def main():
    a = sys.argv[1:]

    def opcao(nome):
        if nome in a:
            k = a.index(nome); v = a[k + 1]; del a[k:k + 2]; return v
    cliente, modelo = opcao('--cliente'), (opcao('--modelo') or 'padrao').lower()
    memoria = opcao('--memoria')
    sem = '--sem-transcrever' in a
    a = [x for x in a if not x.startswith('--')]
    if len(a) >= 3 and a[0] == 'examinar':
        examinar(a[1], a[2], cliente, modelo, sem, memoria)
    elif len(a) >= 2 and a[0] == 'fechar':
        sys.exit(_main_fechar(a))
    else:
        print(__doc__); sys.exit(1)


if __name__ == '__main__':
    main()
