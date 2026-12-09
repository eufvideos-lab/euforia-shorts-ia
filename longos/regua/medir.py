#!/usr/bin/env python3
"""Régua do Juiz: confere se o Juiz apontou o que o revisor humano apontou.

Uso:
  python3 longos/regua/medir.py CASO PASTA_JUIZ          um caso (id em casos.json), depois do `juiz.py fechar`
  python3 longos/regua/medir.py CASO PASTA_JUIZ --suspeitas   mede só o código (suspeitas), antes do parecer
  python3 longos/regua/medir.py --placar PASTA_COM_VARIAS    soma os casos em PASTA/<id do caso>/

Um item do revisor conta como achado (✅) quando o Juiz tem o mesmo critério (ou um parente próximo) a até 8 s do minuto;
item sem minuto vale para o vídeo todo e basta o critério aparecer. Itens de fala (repetição x tomada errada) e de
enquadramento (cabeça cortada x fora do centro) são parentes: o revisor nem sempre usa o mesmo nome. 🟡 = o Juiz
reprovou aquele minuto, mas por outro motivo; ❌ = passou batido."""
import json, os, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(AQUI, '..'))
from juiz import seg

PARENTES = [{'fala_repetida', 'tomada_errada', 'palavra_cortada'}, {'cabeca_cortada', 'fora_do_centro'},
            {'pausa_longa', 'frame_solto'}, {'broll_sem_relacao', 'broll_ruim', 'preferencia_cliente'},
            {'trilha_alta', 'audio_ruim'}]


# 'ponto' só vale entre problemas do mesmo lado: B-roll ruim perto de uma palavra repetida não é ter achado a palavra.
CORTE = {'fala_repetida', 'tomada_errada', 'palavra_cortada', 'fala_desconexa', 'pausa_longa', 'frame_solto'}


def mesmo(a, b):
    return a == b or any(a in g and b in g for g in PARENTES)


def medir(caso, apontados, tol=8.0):
    """caso: {'itens': [...]}; apontados: [{'t': segundos|None, 'criterio'}]. Devolve [(item, achou)], em que achou é
    'criterio' (mesmo problema no mesmo ponto), 'ponto' (apontou aquele minuto, mas com outro nome) ou '' (passou)."""
    out = []
    for it in caso['itens']:
        t = seg(it.get('minuto'))
        perto = [a for a in apontados if t is None or a.get('t') is None or abs(a['t'] - t) <= tol]
        if any(mesmo(it['criterio'], a['criterio']) for a in perto):
            out.append((it, 'criterio'))
        elif t is not None and any(a.get('t') is not None and (a['criterio'] in CORTE) == (it['criterio'] in CORTE)
                                   for a in perto):
            out.append((it, 'ponto'))
        else:
            out.append((it, ''))
    return out


def carregar(pasta, so_suspeitas=False):
    if so_suspeitas:
        return json.load(open(os.path.join(pasta, 'evidencias.json')))['suspeitas']
    return json.load(open(os.path.join(pasta, 'veredito.json')))['achados']


def main():
    a = sys.argv[1:]
    casos = {c['id']: c for c in json.load(open(os.path.join(AQUI, 'casos.json')))['casos']}
    sus = '--suspeitas' in a
    a = [x for x in a if x != '--suspeitas']
    if a and a[0] == '--placar':
        tot = ach = pto = 0
        for cid in sorted(os.listdir(a[1])):
            p = os.path.join(a[1], cid)
            if cid in casos and os.path.exists(os.path.join(p, 'evidencias.json' if sus else 'veredito.json')):
                r = medir(casos[cid], carregar(p, sus))
                tot += len(r); ach += sum(1 for _, ok in r if ok == 'criterio'); pto += sum(1 for _, ok in r if ok == 'ponto')
                print(f"{cid}: {sum(1 for _, ok in r if ok == 'criterio')}/{len(r)}"
                      + (f" (+{sum(1 for _, ok in r if ok == 'ponto')} só o ponto)" if any(ok == 'ponto' for _, ok in r) else ''))
        print(f'PLACAR: de {tot} itens do revisor, o Juiz apontou {ach} com o mesmo problema ({100 * ach / max(1, tot):.0f}%), '
              f'{pto} só pelo minuto e deixou passar {tot - ach - pto}')
        return
    r = medir(casos[a[0]], carregar(a[1], sus))
    for it, ok in r:
        print(f"{ {'criterio': '✅', 'ponto': '🟡', '': '❌'}[ok]} {it.get('minuto') or 'geral'} · {it['criterio']}: {it['texto']}")
    print(f"{sum(1 for _, ok in r if ok == 'criterio')} de {len(r)} com o mesmo problema; "
          f"{sum(1 for _, ok in r if ok == 'ponto')} só pelo minuto (🟡)")


if __name__ == '__main__':
    main()
