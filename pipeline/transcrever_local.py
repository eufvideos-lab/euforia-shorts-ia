#!/usr/bin/env python3
"""Transcrição gratuita, na própria máquina (Whisper large-v3-turbo pelo faster-whisper, 24/12/2026).

Devolve o mesmo formato da ponte: {'text', 'duration', 'words': [{'word', 'start', 'end'}]}. Nada sai da máquina e não
depende de crédito na OpenAI, que desliga o whisper-1 em 26/02/2027.

DESLIGADA por padrão. ponte.transcrever só usa esta quando o ambiente tem TRANSCRITOR=local.
Uso avulso: python3 pipeline/transcrever_local.py audio.mp3 saida.json

Na primeira transcrição da rodada, instala o faster-whisper e baixa o modelo (1,6 GB). O modelo vem do Hugging Face; onde
esse site é bloqueado, aponte WHISPER_MODELO para uma pasta com o modelo já baixado."""
import json, os, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

MODELO = os.environ.get('WHISPER_MODELO', 'large-v3-turbo')
VERSAO = 'faster-whisper==1.2.1'
_modelo = None


def _carregar():
    global _modelo
    if _modelo is None:
        os.environ.setdefault('HF_HUB_DISABLE_XET', '1')  # o servidor xet é bloqueado em algumas redes; o comum não
        try:
            from faster_whisper import WhisperModel
        except ImportError:  # só instala quando vai transcrever: a rodada com fila vazia não gasta tempo com isso
            subprocess.run([sys.executable, '-m', 'pip', 'install', '--break-system-packages', '-q', VERSAO], check=True)
            from faster_whisper import WhisperModel
        _modelo = WhisperModel(MODELO, device=os.environ.get('WHISPER_PLACA', 'cpu'), compute_type='int8',
                               cpu_threads=os.cpu_count() or 4)
    return _modelo


def ajustar_pelo_som(palavras, som, sr=16000, silencio=0.25, sobra=0.25):
    """O modelo às vezes estica a palavra por cima do silêncio vizinho ("assim" começando no fim do "pois" de antes), e o
    corte levava um pedaço da palavra errada. Quando há um silêncio dentro da palavra e o que sobra de um dos lados é
    curto, essa sobra é da palavra vizinha: o começo (ou o fim) vai para depois (ou antes) do silêncio, e a vizinha colada
    ganha a sobra."""
    import emenda
    for i, w in enumerate(palavras):
        if w['end'] - w['start'] < silencio + 0.1:
            continue
        pausas = [p for p in emenda.pausas(som, w['start'], w['end'], sr)[0] if p[1] - p[0] >= silencio]
        if not pausas:
            continue
        a, b = max(pausas, key=lambda p: p[1] - p[0])
        antes, depois = a - w['start'], w['end'] - b
        if antes <= sobra and depois > 0.05:
            if i and antes > 0 and w['start'] - palavras[i - 1]['end'] <= 0.05:
                palavras[i - 1]['end'] = round(a, 3)
            w['start'] = round(b, 3)
        elif depois <= sobra and antes > 0.05:
            if i + 1 < len(palavras) and depois > 0 and palavras[i + 1]['start'] - w['end'] <= 0.05:
                palavras[i + 1]['start'] = round(b, 3)
            w['end'] = round(a, 3)
    return palavras


def transcrever(audio, idioma='pt', prompt=None):
    import numpy as np
    # decodifica com o ffmpeg: o leitor de áudio do faster-whisper quebra com PyAV novo
    pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', audio, '-f', 's16le', '-ac', '1', '-ar', '16000', '-'],
                         capture_output=True, check=True).stdout
    som = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768
    print(f'transcrição gratuita, na própria máquina: cerca de {len(som) / 16000 / 60 / 3.5 + 1:.0f} min (rode com timeout maior '
          'que isso ou em segundo plano, acompanhando até acabar)', file=sys.stderr, flush=True)
    trechos, info = _carregar().transcribe(som, language=idioma, word_timestamps=True, vad_filter=True, beam_size=5,
                                           initial_prompt=prompt or None)
    textos, palavras = [], []
    for s in trechos:
        textos.append(s.text)
        for w in s.words:
            # a ponte devolve a palavra sem pontuação (ela fica só no texto corrido); aqui sai igual
            limpa = w.word.strip().strip('.,;:!?…"“”') or w.word.strip()
            if limpa:
                palavras.append({'word': limpa, 'start': round(float(w.start), 3), 'end': round(float(w.end), 3)})
    return {'text': ''.join(textos).strip(), 'duration': info.duration, 'words': ajustar_pelo_som(palavras, som * 32768)}


if __name__ == '__main__':
    r = transcrever(sys.argv[1])
    json.dump(r, open(sys.argv[2], 'w'), ensure_ascii=False)
    print(f"{len(r['words'])} palavras em {r['duration']:.0f} s de áudio")
