#!/usr/bin/env python3
"""Ouvido do CRM: recebe um áudio e devolve o texto. É o Whisper aberto da OpenAI (large-v3-turbo) rodando na nossa máquina, sem custo por áudio.

POST /ouvir com os bytes do áudio  ->  {"texto": "...", "segundos": 12.3}     GET /saude  ->  ok
Ouve um áudio por vez, com o processador inteiro. Para ouvir mais ao mesmo tempo, suba outra cópia e acrescente o endereço em CRM_OUVIDO.
Não guarda o som nem o texto. Fica só na rede interna: não tem senha."""
import json, os, subprocess, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
from faster_whisper import WhisperModel

MAXIMO, TAMANHO = 600, 25_000_000
modelo = WhisperModel(os.environ.get('WHISPER_MODELO', 'large-v3-turbo'), device='cpu', compute_type='int8', cpu_threads=int(os.environ.get('WHISPER_NUCLEOS', os.cpu_count() or 4)))
vez = threading.Lock()


def ouvir(dados):
    # corta logo depois do limite: um arquivo enorme não ocupa a memória
    p = subprocess.run(['ffmpeg', '-v', 'error', '-i', 'pipe:0', '-t', str(MAXIMO + 1), '-f', 's16le', '-ac', '1', '-ar', '16000', '-'], input=dados, capture_output=True, timeout=60)
    som = np.frombuffer(p.stdout[:len(p.stdout) // 2 * 2], np.int16).astype(np.float32) / 32768
    segundos = len(som) / 16000
    if segundos < 0.3 or segundos > MAXIMO:
        return None
    with vez:
        trechos, _ = modelo.transcribe(som, language='pt', beam_size=5, vad_filter=True, condition_on_previous_text=False)
        # no silêncio e no barulho o modelo inventa frases: só fica o que ele tem certeza de que é fala
        texto = ' '.join(t.text.strip() for t in trechos if not (t.no_speech_prob > 0.6 and t.avg_logprob < -0.7))
    return {'texto': texto.strip(), 'segundos': round(segundos, 1)}


class Porta(BaseHTTPRequestHandler):
    def responder(self, status, corpo):
        b = json.dumps(corpo, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('content-type', 'application/json; charset=utf-8')
        self.send_header('content-length', str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        self.responder(200 if self.path == '/saude' else 404, 'ok')

    def do_POST(self):
        n = int(self.headers.get('content-length') or 0)
        if self.path != '/ouvir' or not 0 < n <= TAMANHO:
            return self.responder(422, {'erro': 'áudio vazio ou grande demais'})
        try:
            r = ouvir(self.rfile.read(n))
        except Exception as e:
            print('ouvido:', type(e).__name__, e, flush=True)
            return self.responder(500, {'erro': 'não consegui ouvir'})
        self.responder(200 if r else 422, r or {'erro': 'sem áudio que dê para ouvir'})

    def log_message(self, *a):
        pass


if __name__ == '__main__':
    ThreadingHTTPServer((os.environ.get('OUVIDO_REDE', '127.0.0.1'), int(os.environ.get('PORT', 3500))), Porta).serve_forever()
