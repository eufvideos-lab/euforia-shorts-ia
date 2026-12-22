#!/usr/bin/env python3
"""Voz que a transcrição não escreveu (11/12/2026).

O Whisper "limpa" a fala: palavra repetida e começo de frase abandonado somem do texto ("com segurança, segurança, o
curso" vira "com segurança o curso") e o tempo da palavra vizinha estica para cobrir o som. Por isso a conferência da
fala e o Juiz não viam a repetição: comparavam texto com texto.

Aqui a conta é pelo som. O áudio é dividido em ilhas de voz (trechos com som de fala separados por silêncio de pelo
menos 0,1 s). Cada palavra transcrita vai para a ilha em que mais se encaixa. Ilha de 0,3 s ou mais que fica sem
nenhuma palavra é voz que a transcrição não escreveu: quase sempre repetição, gaguejo ou tomada abandonada.

Calibrado na régua (Sônia 25/11): achou 3:13, 3:34 e 5:12, os três itens de fala que a revisão apontou e que a
transcrição não mostrava. No áudio FINAL (com efeito sonoro) também acusa whoosh e pop: ali vale como suspeita, não
como prova. Na fala cortada (sem trilha nem efeito) vale como trava.

Uso: python3 pipeline/voz_solta.py AUDIO PALAVRAS.json
"""
import json
import subprocess
import sys

PASSO = 0.05


def envelope(audio, passo=PASSO):
    """Volume (dB) em janelas de `passo` s, 16 kHz mono."""
    import numpy as np
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', audio, '-ac', '1', '-ar', '16000', '-f', 's16le', '-'],
                       capture_output=True)
    x = np.frombuffer(r.stdout, dtype=np.int16).astype(np.float32) / 32768.0
    n = int(16000 * passo)
    x = x[:len(x) // n * n].reshape(-1, n)
    return (20 * np.log10(np.sqrt((x ** 2).mean(axis=1)) + 1e-6)).tolist()


def ilhas_orfas(env, palavras, passo=PASSO, queda=20, minimo=0.3, silencio=2):
    """Devolve [{'t', 'fim', 'antes', 'depois'}]: ilhas de voz sem nenhuma palavra da transcrição.
    palavras = [{'word', 'start', 'end'}] no tempo do mesmo áudio do envelope."""
    import numpy as np
    env = np.asarray(env, dtype=float)
    pal = [w for w in palavras if w.get('word')]
    if len(env) < 40 or len(pal) < 10:
        return []
    dentro = []
    for w in pal:
        i0, i1 = int(w['start'] / passo), int(w['end'] / passo)
        if i1 > i0:
            dentro.append(float(np.percentile(env[i0:i1], 75)))
    if not dentro:
        return []
    tem = env > float(np.median(dentro)) - queda
    ilhas, ini, vazio = [], None, 0
    for i, v in enumerate(tem):
        if v:
            if ini is None:
                ini = i
            vazio = 0
        elif ini is not None:
            vazio += 1
            if vazio >= silencio:
                ilhas.append([ini * passo, (i - vazio + 1) * passo, 0])
                ini, vazio = None, 0
    if ini is not None:
        ilhas.append([ini * passo, len(tem) * passo, 0])
    if not ilhas:
        return []
    k0 = 0
    for w in pal:
        a, b = w['start'], max(w['end'], w['start'] + passo)
        while k0 < len(ilhas) - 1 and ilhas[k0][1] < a - 1:
            k0 += 1
        melhor, sobra = None, 0.0
        for k in range(k0, len(ilhas)):
            x, y, _ = ilhas[k]
            if x > b + 1:
                break
            o = min(b, y) - max(a, x)
            if o > sobra:
                melhor, sobra = k, o
        if melhor is None:   # palavra caiu no silêncio: vai para a ilha mais perto
            m = (a + b) / 2
            perto = range(max(0, k0 - 1), min(len(ilhas), k0 + 6))
            melhor = min(perto, key=lambda k: min(abs(ilhas[k][0] - m), abs(ilhas[k][1] - m)))
        ilhas[melhor][2] += 1
    t0, t1 = pal[0]['start'], pal[-1]['end']
    out = []
    for x, y, n in ilhas:
        if n or y - x < minimo or not t0 < x < t1:
            continue
        antes = [w['word'] for w in pal if w['start'] < x][-3:]
        depois = [w['word'] for w in pal if w['start'] >= y - passo][:3]
        out.append({'t': round(x, 2), 'fim': round(y, 2), 'antes': ' '.join(antes), 'depois': ' '.join(depois)})
    return out


def achar(audio, palavras, **kw):
    return ilhas_orfas(envelope(audio), palavras, **kw)


if __name__ == '__main__':
    P = json.load(open(sys.argv[2]))
    for o in achar(sys.argv[1], P['words'] if isinstance(P, dict) else P):
        print(f"{int(o['t'] // 60)}:{o['t'] % 60:04.1f} · {o['fim'] - o['t']:.2f} s de voz sem palavra entre "
              f"\"{o['antes']}\" e \"{o['depois']}\"")
