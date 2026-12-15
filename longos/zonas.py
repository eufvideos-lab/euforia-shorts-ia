"""Abertura e final limpos (14/12/2026).

A diretoria apontou que as máquinas erravam sempre em dois lugares: o início, antes da vinheta/título, e o fim, antes
da tela final. Comparando 15 longos: nos que ficaram bons o gancho é só o rosto, o título vem depois dele e os últimos
segundos são a pessoa falando para a câmera. Nos que erraram havia B-roll e cartão em cima do gancho, 1 s de rosto
espremido entre o título e outro cartão, e B-roll, cartão e lower nos segundos antes da tela final.

Regra (vale para todo plano, sem depender de quem planejou):
 - até o fim do gancho nada entra por cima (B-roll, cartão, texto-chave); o título começa quando o gancho acaba
 - título de no máximo 4,5 s; o próximo cartão ou B-roll só 3 s depois dele
 - últimos 8 s antes da tela final: só o rosto; lower termina pelo menos 10 s antes do fim
 - exceção: inserção que cobre trecho em que a pessoa lê ou olha para fora (olhar.json) fica, porque rosto lendo é pior
"""
TITULO_MAX, DEPOIS_TITULO, LIMPO_FIM, LOWER_FIM = 4.5, 3.0, 8.0, 10.0
NOMES = {'full': 'cartão', 'broll': 'B-roll', 'kw': 'texto-chave'}


def limpar(EV, titulo_arq, gfim, total, lendo=()):
    """EV = [(tipo, arquivo, t0, dur)]. Devolve (EV limpo, fim da abertura, lista do que mudou)."""
    ajustes, t_tit, ev = [], gfim, []
    for e in EV:
        if e[1] == titulo_arq:
            t0, d = max(e[2], gfim), min(e[3], TITULO_MAX)
            if (t0, d) != (e[2], e[3]):
                ajustes.append(f'título ajustado: entra em {t0:.1f} s (fim do gancho) por {d:.1f} s')
            e = (e[0], e[1], t0, d); t_tit = t0 + d
        ev.append(e)
    out = []
    for e in ev:
        k, arq, t0, d = e
        nome = NOMES.get(k, k)
        cobre = k in ('full', 'broll') and any(t0 < f and t0 + d > i for i, f in lendo)
        if arq == titulo_arq or cobre:
            out.append(e)
        elif t0 < gfim:
            ajustes.append(f'abertura limpa: tirei {nome} de {t0:.1f} s (em cima do gancho)')
        elif k in ('full', 'broll') and t_tit > gfim and t0 < t_tit + DEPOIS_TITULO:
            ajustes.append(f'abertura limpa: tirei {nome} de {t0:.1f} s (colado no título)')
        elif t0 + d > total - LIMPO_FIM:
            ajustes.append(f'final limpo: tirei {nome} de {t0:.1f} s (últimos {LIMPO_FIM:.0f} s antes da tela final)')
        else:
            out.append(e)
    return out, t_tit, ajustes
