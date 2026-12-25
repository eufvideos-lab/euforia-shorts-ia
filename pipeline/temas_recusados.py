#!/usr/bin/env python3
"""Temas que o cliente recusou não vão ao ar (Henrique, 22/12/2026).

Caso que originou a trava: a Priscilia Queiroz recusou o tema vendas em 10/11/2026 ("não falo mais de vendas") e,
em 21/12, foi ao ar no canal dela o longo "PROSPECÇÃO SEM LIMITES" (corte do Marcelo Baratella), postado à mão.
A regra estava só na "Direção criativa" da ficha, que o Juiz, a revisão e a postagem não liam.

A lista de cada cliente fica em pipeline/temas_recusados.json:
    {"Nome do cliente": {"temas": [{"tema": "...", "desde": "...", "bloquear": [...], "conferir": [...]}]}}
- "bloquear": termos que, se aparecem no título, na descrição, nas tags ou na fala, travam a peça (erro);
- "conferir": termos ambíguos (ex.: "vender" no quadro de empreendedorismo dela) que só levantam suspeita para o
  revisor decidir. Os termos são comparados sem acento e sem maiúsculas, por começo de palavra ("prospec" pega
  prospecção, prospectar, prospector).

Usado por:
- pipeline/publicacao.py: erro se título/descrição/tags tocam um termo de "bloquear"; aviso para "conferir";
- longos/juiz.py examinar: suspeita "tema_recusado" (reprova) ou "tema_conferir" na fala do vídeo.

Falso positivo: ponha "temas_ok": true no item da publicacao.json (ou no plano), com o motivo em "temas_ok_motivo".

Conferir à mão qualquer texto ou arquivo:
    python3 pipeline/temas_recusados.py --cliente "Priscilia Queiroz" --texto "PROSPECÇÃO SEM LIMITES ..."
    python3 pipeline/temas_recusados.py --cliente "Priscilia Queiroz" arquivo.txt [arquivo.json ...]
→ código 2 se achar termo de bloquear, 1 se só achar termo de conferir, 0 se limpo.
"""
import argparse, json, os, re, sys, unicodedata

AQUI = os.path.dirname(os.path.abspath(__file__))
ARQUIVO = os.path.join(AQUI, 'temas_recusados.json')


def norm(s):
    s = unicodedata.normalize('NFD', (s or '').lower())
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()


def _chave(nome):
    return norm(nome).replace(' ', '')


def carregar(cliente, arquivo=ARQUIVO):
    """Temas recusados do cliente (lista vazia se ele não tiver nenhum). Aceita o nome com ou sem acento."""
    if not cliente or not os.path.exists(arquivo):
        return []
    dados = json.load(open(arquivo, encoding='utf-8'))
    alvo = _chave(cliente)
    for nome, v in dados.items():
        if nome.startswith('_'):
            continue
        k = _chave(nome)
        if k == alvo or k in alvo or alvo in k:
            return v.get('temas') or []
    return []


def _acha(texto_norm, termo):
    t = norm(termo)
    if not t:
        return False
    return re.search(r'(?:^| )' + re.escape(t), texto_norm) is not None


def no_texto(texto, temas):
    """Devolve (bloqueios, conferir): listas de (tema, termo) achados no texto."""
    tn = norm(texto)
    blo, conf = [], []
    for t in temas:
        for termo in t.get('bloquear') or []:
            if _acha(tn, termo):
                blo.append((t.get('tema', ''), termo))
        if not any(b[0] == t.get('tema', '') for b in blo):
            for termo in t.get('conferir') or []:
                if _acha(tn, termo):
                    conf.append((t.get('tema', ''), termo))
    return blo, conf


def nos_textos(obj, temas, ignorar=('busca', 'file_ids', 'arquivo')):
    """Procura em todo texto de um dicionário/lista aninhados. Devolve (bloqueios, conferir) com o caminho."""
    blo, conf = [], []

    def andar(x, cam):
        if isinstance(x, str):
            b, c = no_texto(x, temas)
            blo.extend((cam, t, w) for t, w in b)
            conf.extend((cam, t, w) for t, w in c)
        elif isinstance(x, dict):
            for k, v in x.items():
                if k not in ignorar:
                    andar(v, f'{cam}.{k}' if cam else str(k))
        elif isinstance(x, list):
            for k, v in enumerate(x):
                andar(v, f'{cam}[{k}]')
    andar(obj, '')
    return blo, conf


def nas_palavras(palavras, temas, janela=12):
    """palavras: transcrição [{'word','start'}]. Procura termos (inclusive de mais de uma palavra) numa janela
    deslizante. Devolve [(segundo, 'reprova'|'conferir', tema, termo, trecho)] sem repetir o mesmo termo em 30 s."""
    textos = [str(w.get('word', '')) for w in palavras]
    out, ultimo = [], {}
    for i in range(len(textos)):
        trecho = ' '.join(textos[i:i + janela])
        b, c = no_texto(' '.join(textos[i:i + 4]), temas)
        for tipo, lista in (('reprova', b), ('conferir', c)):
            for tema, termo in lista:
                t = float(palavras[i].get('start', 0))
                if t - ultimo.get(termo, -99) < 30:
                    continue
                ultimo[termo] = t
                out.append((t, tipo, tema, termo, trecho))
    return out


def _texto_do_arquivo(caminho):
    txt = open(caminho, encoding='utf-8', errors='replace').read()
    if caminho.endswith('.json'):
        try:
            d = json.loads(txt)
        except ValueError:
            return txt
        if isinstance(d, dict) and isinstance(d.get('words'), list):
            return ' '.join(str(w.get('word', '')) for w in d['words'])
        return d
    return txt


def main(argv):
    ap = argparse.ArgumentParser(description='Confere se um texto toca tema recusado pelo cliente.')
    ap.add_argument('--cliente', required=True)
    ap.add_argument('--texto', default=None)
    ap.add_argument('arquivos', nargs='*')
    a = ap.parse_args(argv)
    temas = carregar(a.cliente)
    if not temas:
        print(f'{a.cliente}: nenhum tema recusado cadastrado.'); return 0
    fontes = ([('texto', a.texto)] if a.texto else []) + [(f, _texto_do_arquivo(f)) for f in a.arquivos]
    pior = 0
    for nome, conteudo in fontes:
        if isinstance(conteudo, str):
            b, c = no_texto(conteudo, temas)
            b = [('', t, w) for t, w in b]; c = [('', t, w) for t, w in c]
        else:
            b, c = nos_textos(conteudo, temas)
        if not b and not c:
            print(f'{nome}: limpo'); continue
        for cam, t, w in b:
            print(f'{nome}: BLOQUEAR, tema recusado "{t}" (termo "{w}"{", em " + cam if cam else ""})')
        for cam, t, w in c:
            print(f'{nome}: conferir, pode tocar "{t}" (termo "{w}"{", em " + cam if cam else ""})')
        pior = max(pior, 2 if b else 1)
    return pior


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
