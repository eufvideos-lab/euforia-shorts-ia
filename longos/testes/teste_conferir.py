"""Teste da conferência da fala: python3 longos/testes/teste_conferir.py"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'pipeline'))
from conferir_fala import comparar


def seq(txt, t0=0.0, passo=0.35):
    return [{'w': w, 't': t0 + i * passo} for i, w in enumerate(txt.split())]


esp = seq('no segundo passo ela fala a palavra segundo inteira e segue o assunto até o fim da frase')
# emenda em ~0,7 s; o áudio cortado perdeu o começo de "segundo"
ouv = seq('no gundo passo ela fala a palavra segundo inteira e segue o assunto até o fim da frase')
p = comparar(esp, ouv, [0.6], [])
assert any(x['tipo'] == 'palavra cortada' for x in p), p
# tudo igual: nada
assert comparar(esp, esp, [0.6], []) == [], comparar(esp, esp, [0.6], [])
# frase repetida (a 1ª tomada ficou)
rep = seq('e uma briga imensa começa quando e uma briga imensa começa quando ninguém escuta')
p = comparar(seq('e uma briga imensa começa quando ninguém escuta'), rep, [], [])
assert any(x['tipo'] == 'frase repetida' for x in p), p
# repetição que o plano manda (ênfase) não conta
assert not any(x['tipo'] == 'frase repetida' for x in comparar(rep, rep, [], [])), 'ênfase de propósito'
# frame solto
assert comparar(esp, esp, [], [(8.0, 8.2)])[0]['tipo'] == 'frame solto'
print('OK: conferência acha palavra cortada, frase repetida e frame solto')

# voz que a transcrição não escreveu (11/12/2026): 3 ilhas de voz, a transcrição só tem palavra na 1ª e na 3ª
import voz_solta


def _env(blocos):   # [(segundos, dB)]
    e = []
    for dur, db in blocos:
        e += [db] * int(round(dur / 0.05))
    return e


def _pal(t0, n, d=0.25):
    return [{'word': f'p{int(t0)}{i}', 'start': t0 + i * d, 'end': t0 + (i + 1) * d} for i in range(n)]


env = _env([(0.5, -50), (2.0, -15), (0.3, -50), (0.6, -15), (0.8, -50), (2.0, -15), (0.5, -50)])
pal = _pal(0.5, 8) + _pal(4.2, 8)
pal[7]['end'] = 3.0   # a transcrição estica a palavra vizinha por cima da repetida, como o Whisper faz
o = voz_solta.ilhas_orfas(env, pal)
assert len(o) == 1 and abs(o[0]['t'] - 2.8) < 0.06, o
# pausa normal entre frases (sem ilha no meio) e respiro curto (0,15 s) não acusam
assert voz_solta.ilhas_orfas(_env([(0.5, -50), (2.0, -15), (1.7, -50), (2.0, -15), (0.5, -50)]), pal) == []
assert voz_solta.ilhas_orfas(_env([(0.5, -50), (2.0, -15), (0.5, -50), (0.15, -15), (1.05, -50), (2.0, -15), (0.5, -50)]), pal) == []
print('OK: voz sem palavra (repetição que a transcrição apaga) é achada pelo som')
