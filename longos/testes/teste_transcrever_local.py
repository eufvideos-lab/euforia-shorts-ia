"""Teste do ajuste de tempo da transcrição local: python3 longos/testes/teste_transcrever_local.py
Áudio sintético: "pois" 1.00-1.50 | pausa 0.70 | "assim" 2.20-2.50, colado em "que" 2.50-2.80 | pausa 0.50 | "sim"
3.30-4.10. O modelo diz que "assim" começa em 1.35 (no fim do "pois"): tem que ir para depois da pausa. Não baixa modelo."""
import os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'pipeline'))
import transcrever_local as T

SR = 16000
rng = np.random.default_rng(1)
audio = rng.normal(0, 30, SR * 6).astype(np.float32)
for a, b in ((1.00, 1.50), (2.20, 2.80), (3.30, 4.10)):
    audio[int(a * SR):int(b * SR)] += rng.normal(0, 3000, int(b * SR) - int(a * SR))

W = [{'word': 'pois', 'start': 1.00, 'end': 1.35}, {'word': 'assim', 'start': 1.35, 'end': 2.50},
     {'word': 'que', 'start': 2.50, 'end': 3.40}, {'word': 'sim', 'start': 3.40, 'end': 4.10}]
T.ajustar_pelo_som(W, audio)
assert 2.10 < W[1]['start'] < 2.25 and W[1]['end'] == 2.50, f'começo de "assim": {W[1]}'
assert 2.75 < W[2]['end'] < 2.90 and W[2]['start'] == 2.50, f'fim de "que": {W[2]}'
assert W[0]['start'] == 1.00 and 1.45 < W[0]['end'] < 1.60, f'"pois" devia ganhar a sobra: {W[0]}'
assert 3.20 < W[3]['start'] < 3.35 and W[3]['end'] == 4.10, f'"sim" devia ganhar a sobra: {W[3]}'
print('OK: palavra esticada volta para o som dela; a vizinha ganha a sobra')
