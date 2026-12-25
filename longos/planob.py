"""Plano B: vídeo de MELHORES MOMENTOS a partir de vídeos já entregues do cliente (15/12/2026).

Uso: python3 longos/planob.py pedidos/<id-curto>

Quando o cliente não manda a gravação até a data e autorizou o plano B, o canal não fica sem vídeo: a máquina junta
os melhores trechos de 2 ou 3 vídeos que já foram ao ar. Os vídeos de origem já estão editados (legenda, textos,
trilha), então aqui NADA é legendado nem tratado de novo: só corte seco com fade curto, um cartão de abertura, um
cartão antes de cada trecho e o volume igualado.

Lê pedidos/<id-curto>/plano_b.json:
{
  "titulo": "MELHORES MOMENTOS",
  "subtitulo": "3 CONVERSAS QUE VOCÊ PRECISA REVER",
  "cores": {"fundo": "#050505", "texto": "#F2EFEA", "destaque": "#FF6518"},
  "trechos": [
    {"arquivo": "fonte1.mp4", "inicio": 42.0, "fim": 171.5, "rotulo": "TÍTULO DO VÍDEO DE ORIGEM"}
  ]
}
As cores são as da ficha do cliente (as do exemplo são só o padrão). "arquivo" é relativo à pasta do pedido.
Escreve pedidos/<id-curto>/final.mp4 e planob_relatorio.json (duração, trechos, avisos).
"""
import json, os, subprocess, sys, tempfile

from PIL import Image, ImageDraw, ImageFont

AQUI = os.path.dirname(os.path.abspath(__file__))
FONTE_TITULO = os.path.join(AQUI, 'fontes', 'InterDisplay-Black.otf')
FONTE_TEXTO = os.path.join(AQUI, 'fontes', 'InterDisplay-SemiBold.otf')
L, A, FPS = 1920, 1080, 30
ABERTURA, CARTAO, FADE = 2.6, 1.8, 0.25
MIN_TRECHO, MIN_TOTAL, MAX_TOTAL = 20.0, 240.0, 720.0
PADRAO = {'fundo': '#050505', 'texto': '#F2EFEA', 'destaque': '#FF6518'}
VIDEO = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', str(FPS)]
AUDIO = ['-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2']


def rodar(args):
    r = subprocess.run(['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error'] + args, capture_output=True, text=True)
    if r.returncode:
        raise SystemExit('ffmpeg falhou: ' + r.stderr[-800:])


def duracao(caminho):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', caminho],
                       capture_output=True, text=True)
    return float(r.stdout.strip() or 0)


def quebrar(desenho, texto, fonte, largura):
    linhas, atual = [], ''
    for palavra in texto.split():
        teste = (atual + ' ' + palavra).strip()
        if desenho.textlength(teste, font=fonte) <= largura or not atual:
            atual = teste
        else:
            linhas.append(atual)
            atual = palavra
    return linhas + ([atual] if atual else [])


def cartao(destino, cores, grande, pequeno='', etiqueta=''):
    """Cartão chapado (sem degradê): etiqueta em destaque, título grande em caixa alta, linha de apoio."""
    img = Image.new('RGB', (L, A), cores['fundo'])
    d = ImageDraw.Draw(img)
    f_grande = ImageFont.truetype(FONTE_TITULO, 118)
    f_pequeno = ImageFont.truetype(FONTE_TEXTO, 50)
    f_etiqueta = ImageFont.truetype(FONTE_TITULO, 44)
    linhas = quebrar(d, grande.upper(), f_grande, L - 320)[:4]
    while len(linhas) > 3 and f_grande.size > 80:
        f_grande = ImageFont.truetype(FONTE_TITULO, f_grande.size - 12)
        linhas = quebrar(d, grande.upper(), f_grande, L - 320)[:4]
    passo = int(f_grande.size * 1.08)
    altura = passo * len(linhas) + (90 if etiqueta else 0) + (90 if pequeno else 0)
    y = (A - altura) // 2
    d.rectangle([160, y, 172, y + altura], fill=cores['destaque'])
    x = 220
    if etiqueta:
        d.text((x, y), etiqueta.upper(), font=f_etiqueta, fill=cores['destaque'])
        y += 90
    for linha in linhas:
        d.text((x, y), linha, font=f_grande, fill=cores['texto'])
        y += passo
    if pequeno:
        d.text((x, y + 30), pequeno, font=f_pequeno, fill=cores['texto'])
    img.save(destino)


def peca_cartao(png, segundos, destino):
    rodar(['-loop', '1', '-t', f'{segundos}', '-i', png, '-f', 'lavfi', '-t', f'{segundos}', '-i',
           'anullsrc=r=48000:cl=stereo', '-vf', f'fade=t=in:st=0:d={FADE},fade=t=out:st={segundos - FADE}:d={FADE}',
           '-shortest'] + VIDEO + AUDIO + [destino])


def peca_trecho(origem, inicio, fim, destino):
    dur = fim - inicio
    vf = (f'scale={L}:{A}:force_original_aspect_ratio=decrease,pad={L}:{A}:(ow-iw)/2:(oh-ih)/2,setsar=1,'
          f'fade=t=in:st=0:d={FADE},fade=t=out:st={dur - FADE}:d={FADE}')
    af = f'afade=t=in:st=0:d={FADE},afade=t=out:st={dur - FADE}:d={FADE}'
    rodar(['-ss', f'{inicio}', '-t', f'{dur}', '-i', origem, '-vf', vf, '-af', af] + VIDEO + AUDIO + [destino])


def main(pasta):
    plano = json.load(open(os.path.join(pasta, 'plano_b.json'), encoding='utf-8'))
    cores = {**PADRAO, **(plano.get('cores') or {})}
    trechos = plano.get('trechos') or []
    if len(trechos) < 2:
        raise SystemExit('plano_b.json precisa de pelo menos 2 trechos')
    avisos, total = [], 0.0
    for i, t in enumerate(trechos, 1):
        t['_origem'] = os.path.join(pasta, t['arquivo'])
        if not os.path.exists(t['_origem']):
            raise SystemExit(f'trecho {i}: arquivo {t["arquivo"]} não está na pasta do pedido')
        d = duracao(t['_origem'])
        if not (0 <= float(t['inicio']) < float(t['fim']) <= d + 0.5):
            raise SystemExit(f'trecho {i}: início/fim fora do vídeo ({t["inicio"]} a {t["fim"]}, vídeo tem {d:.1f} s)')
        if float(t['fim']) - float(t['inicio']) < MIN_TRECHO:
            raise SystemExit(f'trecho {i}: menos de {MIN_TRECHO:.0f} s não é um "melhor momento"')
        total += float(t['fim']) - float(t['inicio'])
    if total < MIN_TOTAL:
        avisos.append(f'fala somada de {total:.0f} s: abaixo de {MIN_TOTAL:.0f} s o vídeo fica curto para um longo')
    if total > MAX_TOTAL:
        avisos.append(f'fala somada de {total:.0f} s: acima de {MAX_TOTAL:.0f} s deixa de ser "melhores momentos"')

    with tempfile.TemporaryDirectory() as tmp:
        pecas = []

        def nova(nome):
            pecas.append(os.path.join(tmp, nome))
            return pecas[-1]

        png = os.path.join(tmp, 'abertura.png')
        cartao(png, cores, plano.get('titulo') or 'MELHORES MOMENTOS', plano.get('subtitulo') or '')
        peca_cartao(png, ABERTURA, nova('00.mp4'))
        for i, t in enumerate(trechos, 1):
            png = os.path.join(tmp, f'c{i}.png')
            cartao(png, cores, t.get('rotulo') or f'MOMENTO {i}', etiqueta=f'{i} de {len(trechos)}')
            peca_cartao(png, CARTAO, nova(f'{i:02d}a.mp4'))
            peca_trecho(t['_origem'], float(t['inicio']), float(t['fim']), nova(f'{i:02d}b.mp4'))
        lista = os.path.join(tmp, 'lista.txt')
        open(lista, 'w').write(''.join(f"file '{p}'\n" for p in pecas))
        junto = os.path.join(tmp, 'junto.mp4')
        rodar(['-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', junto])
        final = os.path.join(pasta, 'final.mp4')
        rodar(['-i', junto, '-c:v', 'copy', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11'] + AUDIO + ['-movflags', '+faststart', final])

    rel = {'final': final, 'duracao': round(duracao(final), 1), 'fala': round(total, 1), 'avisos': avisos,
           'trechos': [{'arquivo': t['arquivo'], 'inicio': t['inicio'], 'fim': t['fim'], 'rotulo': t.get('rotulo', '')} for t in trechos]}
    json.dump(rel, open(os.path.join(pasta, 'planob_relatorio.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(json.dumps(rel, ensure_ascii=False))


if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    main(os.path.abspath(sys.argv[1]))
