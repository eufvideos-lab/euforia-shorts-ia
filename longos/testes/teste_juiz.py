#!/usr/bin/env python3
"""Testes do Juiz e da régua (sem vídeo, sem rede): python3 longos/testes/teste_juiz.py"""
import json, os, sys, tempfile

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(AQUI, '..'))
sys.path.insert(0, os.path.join(AQUI, '..', 'regua'))
import juiz, medir


def W(txt, t0=0.0, passo=0.4):
    return [{'word': p, 'start': round(t0 + i * passo, 2), 'end': round(t0 + i * passo + 0.3, 2)}
            for i, p in enumerate(txt.split())]


def teste_repeticoes():
    # caso Sônia 3:14: a palavra "segurança" duas vezes seguidas
    r = juiz.repeticoes(W('a empresa precisa de segurança segurança para crescer'))
    assert [x['criterio'] for x in r] == ['fala_repetida'], r
    # caso Valicir 3:46: frase que recomeça
    r = juiz.repeticoes(W('da próxima vez que pensar em contar da próxima vez que pensar em contar uma história'))
    assert any(x['criterio'] == 'tomada_errada' for x in r), r
    # recomeço na hora com 3 palavras (caso Priscilia 1:30)
    r = juiz.repeticoes(W('então você pode ser você pode ser a melhor líder'))
    assert any(x['criterio'] == 'tomada_errada' for x in r), r
    # 3 palavras iguais longe uma da outra (paralelismo de propósito) não viram suspeita
    r = juiz.repeticoes(W('quem tem medo de errar não cresce e fica parado no mesmo lugar porque quem tem medo trava'))
    assert not r, r
    # fala limpa
    assert not juiz.repeticoes(W('hoje eu vou te mostrar três perguntas para fazer antes de contratar alguém'))


def teste_pausas():
    passo = 0.05
    env = [-15.0] * 200 + [-50.0] * 60 + [-15.0] * 200 + [-50.0] * 10 + [-15.0] * 200   # 3 s de buraco em 10 s
    ps, voz, fundo = juiz.pausas(env, passo, len(env) * passo)
    assert len(ps) == 1 and abs(ps[0][0] - 10.0) < 0.2 and abs(ps[0][1] - 13.0) < 0.2, ps
    # buraco no começo (vinheta) não conta
    env = [-50.0] * 60 + [-15.0] * 600
    assert not juiz.pausas(env, passo, len(env) * passo)[0]


def teste_enquadramento():
    assert not juiz.enquadramento((0.5, 0.36, 0.2, 0.3))
    assert [c for c, _ in juiz.enquadramento((0.5, 0.12, 0.2, 0.3))] == ['cabeca_cortada']
    assert [c for c, _ in juiz.enquadramento((0.13, 0.4, 0.15, 0.25))] == ['fora_do_centro']


def _pasta(suspeitas, parecer):
    d = tempfile.mkdtemp()
    json.dump({'suspeitas': suspeitas, 'folhas': [{'arquivo': 'folha-01.png'}], 'medidas': {}},
              open(os.path.join(d, 'evidencias.json'), 'w'))
    if parecer is not None:
        json.dump(parecer, open(os.path.join(d, 'parecer.json'), 'w'))
    return d


def teste_fechar():
    S = [{'id': 'S1', 't': 194.0, 'minuto': '3:14', 'criterio': 'fala_repetida', 'texto': 'x', 'auto': 'conferir'},
         {'id': 'S2', 't': 30.0, 'minuto': '0:30', 'criterio': 'pausa_longa', 'texto': 'y', 'auto': 'conferir'}]
    notas = {'fala': 9, 'imagem': 9, 'marca': 9, 'som': 9}
    # sem parecer, parecer sem folha vista, suspeita sem motivo: incompleto (3)
    assert juiz.fechar(_pasta(S, None)) == 3
    assert juiz.fechar(_pasta(S, {'folhas_vistas': [], 'suspeitas': {}, 'notas': notas})) == 3
    assert juiz.fechar(_pasta(S, {'folhas_vistas': ['folha-01.png'], 'notas': notas,
                                  'suspeitas': {'S1': {'confirma': False}, 'S2': {'confirma': False, 'motivo': 'cartão'}}})) == 3
    ok = {'S1': {'confirma': False, 'motivo': 'ênfase'}, 'S2': {'confirma': False, 'motivo': 'cartão de tópico'}}
    # tudo descartado com motivo e notas boas: aprovado
    assert juiz.fechar(_pasta(S, {'folhas_vistas': ['folha-01.png'], 'suspeitas': ok, 'notas': notas})) == 0
    # suspeita confirmada reprova e vai para a estação certa
    d = _pasta(S, {'folhas_vistas': ['folha-01.png'], 'notas': notas,
                   'suspeitas': {**ok, 'S1': {'confirma': True, 'motivo': 'repetiu sem ênfase'}}})
    assert juiz.fechar(d) == 2
    V = json.load(open(os.path.join(d, 'veredito.json')))
    assert V['estacoes'] == ['corte'] and V['reprovas'] == 1
    # achado do parecer reprova; aviso não reprova; nota baixa reprova
    base = {'folhas_vistas': ['folha-01.png'], 'suspeitas': ok, 'notas': notas}
    assert juiz.fechar(_pasta(S, {**base, 'achados': [{'minuto': '2:18', 'criterio': 'broll_sem_relacao',
                                                       'gravidade': 'reprova', 'o_que': 'esmerilhadeira'}]})) == 2
    assert juiz.fechar(_pasta(S, {**base, 'achados': [{'minuto': '2:18', 'criterio': 'broll_ruim',
                                                       'gravidade': 'aviso', 'o_que': 'meio escuro'}]})) == 0
    assert juiz.fechar(_pasta(S, {**base, 'notas': {**notas, 'imagem': 6}})) == 2
    # suspeita automática de reprova não pode ser descartada pelo parecer
    S2 = [{'id': 'S1', 't': None, 'minuto': '', 'criterio': 'resolucao', 'texto': '1280x720', 'auto': 'reprova'}]
    assert juiz.fechar(_pasta(S2, {'folhas_vistas': ['folha-01.png'], 'notas': notas,
                                   'suspeitas': {'S1': {'confirma': False, 'motivo': 'parece ok'}}})) == 2


def teste_regua():
    caso = {'itens': [{'minuto': '2:18', 'criterio': 'broll_sem_relacao'}, {'minuto': '3:14', 'criterio': 'fala_repetida'},
                      {'minuto': None, 'criterio': 'cabeca_cortada'}, {'minuto': '5:10', 'criterio': 'tomada_errada'}]}
    ap = [{'t': 140.0, 'criterio': 'broll_sem_relacao'}, {'t': 196.0, 'criterio': 'tomada_errada'},
          {'t': 12.0, 'criterio': 'cabeca_cortada'}, {'t': 400.0, 'criterio': 'tomada_errada'}]
    r = [ok for _, ok in medir.medir(caso, ap)]
    assert r == ['criterio', 'criterio', 'criterio', ''], r
    assert medir.medir({'itens': [{'minuto': '3:31', 'criterio': 'tomada_errada'}]}, [{'t': 213.0, 'criterio': 'frame_solto'}])[0][1] == 'ponto'
    casos = json.load(open(os.path.join(AQUI, '..', 'regua', 'casos.json')))['casos']
    assert len(casos) >= 17
    for c in casos:
        for it in c['itens']:
            assert it['criterio'] in juiz.CRITERIOS, (c['id'], it)
            juiz.seg(it['minuto'])



def teste_voltas():
    """Voltas 2 e 3: gosto novo vira aviso, defeito objetivo reprova, o que já estava apontado continua, fixo sai."""
    notas = {'fala': 9, 'imagem': 6, 'marca': 9, 'som': 9}
    base = {'folhas_vistas': ['folha-01.png'], 'suspeitas': {}, 'notas': notas}

    def ach(m, c):
        return {'minuto': m, 'criterio': c, 'gravidade': 'reprova', 'o_que': 'x'}
    v1 = _pasta([], {**base, 'achados': [ach('1:19', 'broll_sem_relacao')]})
    assert juiz.fechar(v1) == 2
    # mesmo B-roll ainda lá: continua reprovado
    assert juiz.fechar(_pasta([], {**base, 'achados': [ach('1:21', 'broll_sem_relacao')]}), v1) == 2
    # B-roll novo em outro ponto e nota 6: aviso, aprovado
    d = _pasta([], {**base, 'achados': [ach('4:00', 'broll_sem_relacao'), ach('0:10', 'olhar_fora')]})
    assert juiz.fechar(d, v1) == 0
    assert json.load(open(os.path.join(d, 'veredito.json')))['avisos'] == 2
    # palavra cortada nova (a emenda do conserto comeu): reprova
    assert juiz.fechar(_pasta([], {**base, 'achados': [ach('2:00', 'palavra_cortada')]}), v1) == 2
    # fixo do cliente: não reprova nem na 1ª volta
    d = _pasta([], {**base, 'notas': {**notas, 'imagem': 8}, 'achados': [ach('7:33', 'texto_errado'),
                                                                        ach('0:00', 'elemento_desproporcional')]})
    json.dump([{'de': '7:30', 'ate': '7:52', 'o_que': 'encerramento fixo'},
               {'criterio': 'elemento_desproporcional', 'o_que': 'lower queimado no bruto'}],
              open(os.path.join(d, 'fixos.json'), 'w'))
    assert juiz.fechar(d) == 0


def teste_memoria():
    """Regra aprendida de alarme falso: o Juiz tem que ler e não reprova de novo sem dizer por que o caso é outro."""
    notas = {'fala': 9, 'imagem': 9, 'marca': 9, 'som': 9}
    mem = [{'regra': 'contador animado termina em 29,90', 'tipo': 'Não reprovar (alarme falso)', 'criterio': 'texto_errado'},
           {'regra': 'sem gente de banco estrangeiro', 'tipo': 'Gosto do cliente', 'criterio': 'broll_ruim'}]

    def pasta(parecer):
        d = _pasta([], parecer)
        ev = json.load(open(os.path.join(d, 'evidencias.json'))); ev['memoria'] = mem
        json.dump(ev, open(os.path.join(d, 'evidencias.json'), 'w'))
        return d
    base = {'folhas_vistas': ['folha-01.png'], 'suspeitas': {}, 'notas': notas}
    preco = {'minuto': '5:43', 'criterio': 'texto_errado', 'gravidade': 'reprova', 'o_que': 'R$ 27,59'}
    assert juiz.fechar(pasta(base)) == 3                                           # não leu a memória
    assert juiz.fechar(pasta({**base, 'memoria_lida': True})) == 0
    assert juiz.fechar(pasta({**base, 'memoria_lida': True, 'achados': [preco]})) == 3   # repetiu o alarme falso
    assert juiz.fechar(pasta({**base, 'memoria_lida': True, 'achados': [{**preco, 'gravidade': 'aviso'}]})) == 0
    assert juiz.fechar(pasta({**base, 'memoria_lida': True, 'achados': [
        {**preco, 'apesar_da_regra': 'aqui é o cartão de tópico em 2:10, parado, com erro de grafia'}]})) == 2
    # regra de gosto não libera nada: reprova normal
    assert juiz.fechar(pasta({**base, 'memoria_lida': True, 'achados': [
        {'minuto': '1:00', 'criterio': 'broll_ruim', 'gravidade': 'reprova', 'o_que': 'banco estrangeiro'}]})) == 2

def teste_pausa_curta():
    """Pausa confirmada de menos de 2,5 s é aviso; de 2,5 s para cima volta."""
    notas = {'fala': 9, 'imagem': 9, 'marca': 9, 'som': 9}
    for dur, cod in ((1.6, 0), (3.0, 2)):
        S = [{'id': 'S1', 't': 649.0, 'minuto': '10:49', 'criterio': 'pausa_longa', 'texto': 'p', 'auto': 'conferir', 'dur': dur}]
        d = _pasta(S, {'folhas_vistas': ['folha-01.png'], 'notas': notas,
                       'suspeitas': {'S1': {'confirma': True, 'motivo': 'pessoa parada', 'como_corrigir': 'cortar'}}})
        assert juiz.fechar(d) == cod, (dur, cod)


def teste_pontas():
    """Abertura e final: inserção em cima do gancho, rosto espremido e inserção colada na tela final são suspeitas."""
    def P(*x):
        return [{'ini': a, 'fim': b, 'tipo': 'insercao' if t == 'i' else 'cliente'} for a, b, t in x]
    # João Vitor 14/12: 3 s de rosto, cartão, 1 s de rosto, título
    a, tf = juiz.pontas(P((0, 3, 'c'), (3, 7, 'i'), (7, 8, 'c'), (8, 11, 'i'), (11, 335, 'c'), (335, 343, 'i')), 343)
    assert [c for _, c, _ in a] == ['abertura_suja', 'abertura_suja'] and tf == 335, a
    # Saul 02: B-roll em 5 s e 10 s, título em 11 s
    a, _ = juiz.pontas(P((0, 5, 'c'), (5, 7, 'i'), (7, 10, 'c'), (10, 15, 'i'), (15, 214, 'c'), (214, 222, 'i')), 222)
    assert [c for _, c, _ in a] == ['abertura_suja'], a
    # Polyana: B-roll acaba 5 s antes da tela final
    a, _ = juiz.pontas(P((0, 6, 'c'), (6, 11, 'i'), (11, 217, 'c'), (217, 221, 'i'), (221, 226, 'c'), (226, 234, 'i')), 234)
    assert [c for _, c, _ in a] == ['final_sujo'], a
    # Dr. Gustavo 06 (bom): 15 s de rosto, título, corpo, 25 s de rosto, tela final
    a, _ = juiz.pontas(P((0, 16, 'c'), (16, 20, 'i'), (20, 22, 'c'), (22, 24, 'i'), (24, 880, 'c'), (880, 908, 'i')), 908)
    assert a == [], a


if __name__ == '__main__':
    for nome, f in sorted(globals().items()):
        if nome.startswith('teste_'):
            f(); print('ok', nome)
