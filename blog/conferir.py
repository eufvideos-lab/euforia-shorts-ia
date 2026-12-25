#!/usr/bin/env python3
"""Confere os posts de um cliente antes de qualquer aprovação ou publicação.

    python3 blog/conferir.py <pasta do cliente> [slug]        → código 2 se algum post tiver ERRO

ERRO barra (não aprova nem publica). AVISO só chama a atenção de quem revisa.
O foco é o que mais queima com o cliente: número que ele não disse, frase entre aspas que ele não falou, promessa
em área regulada, palavrão e transcrição colada no lugar de texto.
"""
import difflib, os, re, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [AQUI, os.path.join(AQUI, '..', 'pipeline')]
from post import ler_blog, puro, sem_acento  # noqa: E402
from palavroes import nas_palavras  # noqa: E402

OBRIGATORIOS = ('titulo', 'slug', 'resumo', 'data', 'categoria', 'tags')
# Palavras do post, sem contar transcrição: (mínimo, máximo).
TAMANHO = {'artigo': (500, 1600), 'podcast': (350, 2200)}
REGULADAS = {'saude', 'direito', 'financeiro'}
PROMESSAS = [r'garantid[oa]s?\b', r'garantimos', r'100 ?%', r'cura(mos)? (definitiva|garantida|total)', r'sem risco',
             r'milagr\w+', r'melhor (medico|medica|advogado|advogada|clinica|dentista) d[oea]', r'antes e depois',
             r'causa ganha', r'lucro certo', r'dinheiro facil', r'resultado certo']
EXTENSO = {'zero': 0, 'um': 1, 'uma': 1, 'dois': 2, 'duas': 2, 'tres': 3, 'quatro': 4, 'cinco': 5, 'seis': 6,
           'sete': 7, 'oito': 8, 'nove': 9, 'dez': 10, 'onze': 11, 'doze': 12, 'treze': 13, 'quatorze': 14,
           'catorze': 14, 'quinze': 15, 'dezesseis': 16, 'dezessete': 17, 'dezoito': 18, 'dezenove': 19, 'vinte': 20,
           'trinta': 30, 'quarenta': 40, 'cinquenta': 50, 'sessenta': 60, 'setenta': 70, 'oitenta': 80, 'noventa': 90,
           'cem': 100, 'mil': 1000}


def palavras(s):
    return re.findall(r'[a-z0-9]+', sem_acento(s).lower())


def numeros(s):
    """Números em algarismo, na forma comparável ("1.500" = "1500", "4.5" = "4,5")."""
    achados = re.findall(r'\d[\d.,]*', s)
    return [re.sub(r'\.(?=\d{3}(\D|$))', '', n.rstrip('.,')).replace('.', ',') for n in achados]


def numeros_da_fonte(s):
    return set(numeros(s)) | {str(EXTENSO[w]) for w in palavras(s) if w in EXTENSO}


def citacoes(texto):
    """Falas atribuídas ao cliente ou convidado: blocos '> "..."' e aspas longas no meio do texto."""
    limpo = re.sub(r'^>\s?', '', texto, flags=re.M)
    return [c for c in re.findall(r'[“"]([^”"\n]{12,})[”"]', puro(limpo)) if len(c.split()) >= 5]


def semelhanca(frase, fonte):
    """Quanto da frase aparece, em ordem e junto, no trecho mais parecido da fonte (0 a 1)."""
    f, alvo = palavras(frase), palavras(fonte)
    if not f or not alvo:
        return 0
    m = difflib.SequenceMatcher(None, alvo, f, autojunk=False).find_longest_match(0, len(alvo), 0, len(f))
    ini = max(0, m.a - m.b - 3)
    trecho = alvo[ini:ini + len(f) + 8]
    iguais = sum(b.size for b in difflib.SequenceMatcher(None, trecho, f, autojunk=False).get_matching_blocks())
    return iguais / len(f)


def colado(texto, fonte, n=12):
    """Fração do texto que é cópia corrida da fonte (sequências de n palavras)."""
    a, b = palavras(texto), palavras(fonte)
    if len(a) < n:
        return 0
    alvo = {tuple(b[i:i + n]) for i in range(len(b) - n + 1)}
    return sum(tuple(a[i:i + n]) in alvo for i in range(len(a) - n + 1)) / (len(a) - n + 1)


def conferir_post(pasta, cfg, p):
    erros, avisos = [], []
    texto, transcricao = p.partes()
    limpo = puro(texto)
    visivel = ' '.join([p.titulo, p.resumo, limpo])

    for k in OBRIGATORIOS:
        if not p.d.get(k):
            erros.append(f'falta "{k}" no cabeçalho')
    if p.data and not p.dia:
        erros.append(f'data "{p.data}" não está no formato AAAA-MM-DD')
    if p.d.get('slug') and not re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+)*', p.slug):
        erros.append(f'slug "{p.slug}" só pode ter letras minúsculas sem acento, números e hífen')
    if p.video and not p.video_id:
        erros.append('o link do vídeo não é do YouTube')
    if len(p.titulo) > 70:
        avisos.append(f'título com {len(p.titulo)} caracteres (o Google corta perto de 60 a 70)')
    if p.resumo and not 70 <= len(p.resumo) <= 160:
        avisos.append(f'resumo com {len(p.resumo)} caracteres (ideal de 70 a 160)')
    chave = ' '.join(palavras(p.palavra_chave))
    if not chave:
        avisos.append('sem "palavra_chave" (o termo que a pessoa digita no Google)')
    if chave and chave not in ' '.join(palavras(p.titulo + ' ' + p.resumo + ' ' + limpo[:900])):
        avisos.append(f'a palavra-chave "{p.palavra_chave}" não aparece no título, no resumo nem na abertura')

    modelo = p.modelo or cfg.get('modelo', 'artigo')
    if modelo not in TAMANHO:
        erros.append(f'modelo "{modelo}" não existe (use artigo ou podcast)')
        modelo = 'artigo'
    minimo, maximo = TAMANHO[modelo]
    total = len(limpo.split())
    if total < minimo:
        erros.append(f'texto curto: {total} palavras (mínimo {minimo})')
    elif total > maximo:
        avisos.append(f'texto longo: {total} palavras (máximo sugerido {maximo})')
    if re.search(r'^#\s', texto, re.M):
        erros.append('não use título de nível 1 (#) no texto; o título vem do cabeçalho')
    if re.search(r'<[a-zA-Z/!]', p.corpo):
        erros.append('o texto tem HTML; escreva só em Markdown')
    if modelo == 'artigo':
        if not re.match(r'\*\*Resposta curta:?\*\*:?\s+\S', texto):
            erros.append('o texto precisa abrir com "**Resposta curta:** ..."')
        if len(p.perguntas()) < 2:
            avisos.append('sem "## Perguntas frequentes" com pelo menos 2 perguntas (###)')

    # Fidelidade à gravação
    fonte = ''
    if p.fonte:
        cam = os.path.join(pasta, p.fonte)
        if os.path.exists(cam):
            fonte = open(cam, encoding='utf-8').read()
        else:
            erros.append(f'não achei a fonte {p.fonte}')
    else:
        erros.append('falta "fonte" no cabeçalho: o arquivo com a transcrição da gravação inteira (a conversa editada do '
                     'próprio post não serve de prova)')
    if fonte:
        # Número de lista ("1. ") é marcação, não dado.
        soltos = re.sub(r'^\s*\d+\.\s', '', ' '.join([p.titulo, p.resumo]) + '\n' + texto + '\n' + transcricao, flags=re.M)
        soltos = re.sub(r'\]\([^)]*\)', ']', soltos)
        soltos = re.sub(r'^(#+\s*)\d+[.)]\s', r'\1', soltos, flags=re.M)
        tem = numeros_da_fonte(fonte) | set(numeros(' '.join([*p.numeros_ok, p.episodio])))
        for n in dict.fromkeys(numeros(soltos)):
            if n not in tem:
                erros.append(f'o número {n} não está na gravação (se veio de outra fonte confirmada, ponha em numeros_ok)')
        for c in citacoes(texto):
            s = semelhanca(c, fonte)
            if s < 0.85:
                erros.append(f'a fala entre aspas não bate com a gravação ({s:.0%}): "{c[:80]}"')
        prosa = re.sub(r'^>.*$', '', texto, flags=re.M)
        q = colado(puro(prosa), fonte)
        if q > 0.10:
            erros.append(f'{q:.0%} do texto é transcrição colada; reescreva em texto de leitura')

    # Palavras e promessas
    todas = (visivel + ' ' + ' '.join(p.tags) + ' ' + transcricao).split()
    for _, w in nas_palavras(todas):
        erros.append(f'palavrão: {w}')
    corrido = ' '.join(palavras(visivel + ' ' + ' '.join(p.tags)))
    for w in cfg.get('proibidas', []):
        if re.search(r'\b' + ' '.join(palavras(w)) + r'\b', corrido):
            erros.append(f'palavra proibida para este cliente: {w}')
    if cfg.get('area') in REGULADAS:
        if not (p.aviso or cfg.get('aviso')):
            erros.append(f'área regulada ({cfg["area"]}): falta o "aviso" no blog.json ou no post')
        plano = sem_acento(visivel).lower()
        for r in PROMESSAS:
            m = re.search(r, plano)
            if m:
                erros.append(f'área regulada ({cfg["area"]}): promessa não permitida: "{m.group(0)}"')

    # Links e imagens
    livres = [cfg.get('dominio', ''), 'youtube.com', 'youtu.be', *cfg.get('links_ok', [])]
    for alt, img in re.findall(r'!\[([^\]]*)\]\(([^)\s]+)', texto):
        if not alt.strip():
            erros.append(f'imagem sem descrição: {img}')
        if not os.path.exists(os.path.join(pasta, img)):
            erros.append(f'imagem não encontrada: {img}')
    for url in re.findall(r'(?<!!)\[[^\]]*\]\(([^)\s]+)', texto):
        if url.startswith('http'):
            host = re.sub(r'^https?://(www\.)?', '', url).split('/')[0].lower()
            if not any(l and (host == l or host.endswith('.' + l)) for l in livres):
                erros.append(f'link para site não liberado: {url} (libere em links_ok)')
        elif not re.match(r'post:[a-z0-9-]+$', url):
            erros.append(f'link estranho: {url} (use https://... ou post:slug-do-post)')
    if p.imagem:
        if not os.path.exists(os.path.join(pasta, p.imagem)):
            erros.append(f'imagem de capa não encontrada: {p.imagem} (capa do YouTube: rode blog/post.py capas)')
        if not p.imagem_alt:
            avisos.append('falta "imagem_alt" (descrição da capa)')
    else:
        avisos.append('sem imagem de capa')
    return erros, avisos


def conferir(pasta, cfg, posts):
    """{slug: (erros, avisos)} de todos os posts, incluindo repetição entre eles."""
    r = {}
    vistos = {}
    slugs = {p.slug for p in posts}
    for p in posts:
        erros, avisos = conferir_post(pasta, cfg, p)
        for alvo in re.findall(r'\]\(post:([a-z0-9-]+)\)', p.corpo):
            if alvo not in slugs:
                erros.append(f'link para post que não existe: {alvo}')
        for campo, valor, lista in (('slug', p.slug, erros), ('vídeo', p.video_id, avisos),
                                    ('palavra-chave', ' '.join(palavras(p.palavra_chave)), avisos)):
            if valor and (campo, valor) in vistos:
                lista.append(f'{campo} repetido com o post {vistos[campo, valor]}')
            elif valor:
                vistos[campo, valor] = os.path.basename(p.caminho)
        r[p.slug] = (erros, avisos)
    return r


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    pasta = sys.argv[1]
    cfg, posts = ler_blog(pasta)
    r = conferir(pasta, cfg, posts)
    ruins = 0
    for slug, (erros, avisos) in r.items():
        if len(sys.argv) > 2 and slug != sys.argv[2]:
            continue
        ruins += bool(erros)
        print(('ERRO ' if erros else 'ok   ') + slug)
        for e in erros:
            print('   ERRO  ' + e)
        for v in avisos:
            print('   aviso ' + v)
    sys.exit(2 if ruins else 0)


if __name__ == '__main__':
    main()
