"""Abertura e final limpos: python3 longos/testes/teste_zonas.py"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import zonas as Z

T = 'gfx/titulo.mp4'
# caso real (Saul Sastre 02, 14/12): B-roll em 5 s e 10 s em cima do gancho (acaba em 11 s), título, cartão 1 s depois
EV = [('broll', 'b1', 5.0, 2.0), ('broll', 'b2', 10.0, 1.0), ('full', T, 11.0, 4.0), ('full', 'c0', 16.0, 4.0),
      ('kw', 'k0', 30.0, 2.8), ('broll', 'b3', 100.0, 3.0), ('full', 'c9', 205.0, 5.0), ('broll', 'b9', 212.0, 4.0),
      ('kw', 'k9', 216.0, 2.8)]
ev, t_tit, aj = Z.limpar(EV, T, 11.0, 220.0)
assert [e[1] for e in ev] == [T, 'k0', 'b3', 'c9'], ev          # c9 acaba em 210 s, antes dos últimos 8 s
assert t_tit == 15.0 and len(aj) == 5, aj
# título que o plano pôs no meio do gancho vai para o fim do gancho e não passa de 4,5 s (Sônia 65: 7 s de título)
ev, t_tit, aj = Z.limpar([('full', T, 6.0, 7.0)], T, 9.0, 220.0)
assert ev == [('full', T, 9.0, 4.5)] and t_tit == 13.5
# inserção que cobre trecho em que a pessoa lê fica, mesmo no gancho e no final
ev, _, aj = Z.limpar([('broll', 'b1', 5.0, 2.0), ('broll', 'b9', 214.0, 3.0)], T, 11.0, 220.0, lendo=[(4.5, 6.5), (213.0, 216.0)])
assert len(ev) == 2 and not aj
# plano já limpo: nada muda
ok = [('full', T, 11.0, 4.0), ('broll', 'b3', 100.0, 3.0)]
assert Z.limpar(ok, T, 11.0, 220.0) == (ok, 15.0, [])
print('OK: abertura e final limpos')
