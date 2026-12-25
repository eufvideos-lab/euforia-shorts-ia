#!/usr/bin/env python3
"""Testes da trava de bastidor (sem rede): python3 longos/testes/teste_bastidor.py"""
import os, sys, tempfile, wave
import numpy as np
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(AQUI, '..', '..', 'pipeline'))
import bastidor as B


def P(*grupos):
    """grupos: (início, 'texto'), palavras coladas de 0,3 s."""
    return [{'word': w, 'start': t + i * 0.3, 'end': t + (i + 1) * 0.3} for t, txt in grupos for i, w in enumerate(txt.split())]


def teste_fala():
    # Dr. Gustavo, short 2 de 26/12, 0:20: a tosse virou uma palavra inventada pela transcrição
    r = B.fala(P((14, 'antes mesmo de qualquer cirurgia.'), (20.2, 'Desce um pouco'), (25.0, 'Foda'), (27, 'Quando você soma esse')))
    assert [(o['certo'], round(o['t'])) for o in r] == [(True, 20), (False, 25)], r
    # longo de 24/12: "volta um pouquinho" com sobra de conversa
    r = B.fala(P((1, 'essa é a pergunta'), (4, 'Volta um pouquinho, isso.'), (8, 'Quinto ponto')))
    assert r[0]['certo'] and 'olta' in r[0]['texto'], r
    # como a transcrição escreveu de verdade nesse vídeo
    assert B.fala(P((1, 'essa é a pergunta'), (4, 'Volto um pouquinho'), (9, 'Mas o que')))[0]['certo']
    # a mesma expressão dentro de uma frase é conteúdo
    assert not B.fala(P((1, 'a pressão do olho sobe um pouco depois da cirurgia'), (6, 'e volta ao normal em poucos dias')))
    assert not B.fala(P((1, 'corta o açúcar da sua rotina hoje mesmo'), (6, 'e olha para a câmera do celular com calma')))
    # ambíguo sozinho: só para conferir
    assert [o['certo'] for o in B.fala(P((1, 'eu contratei rápido demais.'), (4, 'Errei.'), (6, 'E paguei caro por isso')))] == [False]
    assert B.fala([]) == []


def teste_plano():
    W = P((1, 'antes da cirurgia'), (4, 'Desce um pouco'), (9, 'Quando você soma'))
    txt, tem = [w['word'] for w in W], [(w['start'], w['end']) for w in W]
    assert B.comandos(txt, tem) == [(3, 5, 'Desce um pouco')]
    assert B.comandos(txt, tem, range(0, 3)) == []            # o plano já tirou
    assert B.comandos(txt, tem, range(5, 9))                   # sobrou só o fim do comando
    assert B.comandos(txt, tem, range(0, 9), ok=[3]) == []


def cena(n=240):
    """Cliente parado no meio, mexendo as mãos no centro; 4 quadros por segundo."""
    F = np.full((n, 90, 160, 3), 120, np.uint8)
    F[:, 20:70, 60:100] = 230
    for i in range(n):
        x = 60 + (i * 7) % 30
        F[i, 60:68, x:x + 10] = (90, 110, 180)
    return F


def teste_imagem():
    assert B.nos_quadros(cena()) == []
    F = cena(); F[100:102, 55:85, 115:160] = (60, 70, 110)     # mão da equipe por 0,5 s, vinda da direita
    r = B.nos_quadros(F)
    assert len(r) == 1 and r[0]['t'] == 25 and 'direita' in r[0]['lados'], r
    F = cena(); F[100:112, 30:60, 105:130] = (60, 70, 110)     # cartão que não encosta na borda
    assert B.nos_quadros(F) == []
    F = cena(); F[100:140] = 30                                 # B-roll: outra imagem inteira
    assert B.nos_quadros(F) == []


def teste_som():
    """O modelo do repositório carrega e não acusa silêncio nem tom puro."""
    with tempfile.TemporaryDirectory() as d:
        arq = os.path.join(d, 'a.wav')
        x = (np.sin(np.arange(16000 * 4) * 0.08) * 6000).astype(np.int16)
        with wave.open(arq, 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000); w.writeframes(x.tobytes())
        assert B.som(arq) == []


for nome, f in list(globals().items()):
    if nome.startswith('teste_'):
        f(); print('OK', nome)
