#!/usr/bin/env python3
"""Leitura dos posts da Máquina de Blogs e aprovação do texto.

Pasta de um cliente:
    blog.json            identidade e regras do blog (ver blog/exemplo/blog.json)
    posts/*.md           um post por arquivo: cabeçalho "chave: valor" entre linhas ---, depois o texto em Markdown
    fontes/*.txt         transcrição da gravação de onde o post saiu
    aprovacoes.json      quem aprovou cada post e a impressão digital do texto aprovado (gravado por este arquivo)

Aprovar (só depois do OK de quem manda):
    python3 blog/post.py aprovar <pasta do cliente> <slug> --por "Nome"
Baixar do YouTube as capas que ainda faltam na pasta:
    python3 blog/post.py capas <pasta do cliente>
Mudou uma vírgula do post depois do OK: a aprovação deixa de valer.
"""
import argparse, datetime, hashlib, json, os, re, sys, unicodedata, urllib.request

LISTAS = ('tags', 'numeros_ok')
APELIDOS = {'título': 'titulo', 'title': 'titulo', 'description': 'resumo', 'excerpt': 'resumo', 'date': 'data',
            'youtube': 'video', 'vídeo': 'video', 'palavra-chave': 'palavra_chave', 'category': 'categoria', 'imagem_destacada': 'imagem',
            'data_no_blog': 'data'}
MARCA_TRANSCRICAO = re.compile(r'^##\s+Transcri[çc][ãa]o.*$', re.M | re.I)
# Formato do Além do CNPJ: conversa editada numa sanfona e marcas de onde entra o vídeo.
SANFONA = re.compile(r'<details>\s*(?:<summary>(.*?)</summary>)?(.*?)</details>', re.S)
MARCA_VIDEO = re.compile(r'^\[V[ÍI]DEO DO EPIS[ÓO]DIO NO (TOPO|FIM)\]\s*$', re.M)
CAPA_YOUTUBE = re.compile(r'https://(?:i\.ytimg|img\.youtube)\.com/vi/([\w-]{11})/\w+\.jpg')
MARCA_FAQ = re.compile(r'^##\s+Perguntas frequentes.*$', re.M | re.I)


def sem_acento(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s or '') if unicodedata.category(c) != 'Mn')


def slugificar(s):
    return re.sub(r'[^a-z0-9]+', '-', sem_acento(s).lower()).strip('-')


def id_youtube(url):
    m = re.search(r'(?:v=|youtu\.be/|shorts/|embed/|live/)([\w-]{11})', url or '')
    return m.group(1) if m else ''


class Post:
    def __init__(self, caminho):
        self.caminho = caminho
        self.bruto = open(caminho, encoding='utf-8').read().replace('\r\n', '\n')
        m = re.match(r'\s*---\n(.*?)\n---\n(.*)', self.bruto, re.S)
        if not m:
            raise ValueError(f'{caminho}: falta o cabeçalho entre linhas ---')
        self.d = {}
        for linha in m.group(1).split('\n'):
            if ':' not in linha or linha.lstrip().startswith('#'):
                continue
            k, v = linha.split(':', 1)
            k = k.strip().lower()
            k = APELIDOS.get(k, k)
            v = v.strip()
            if len(v) > 1 and v[0] == v[-1] and v[0] in '"\'':
                v = v[1:-1]
            # Em numeros_ok a vírgula colada ao dígito é decimal ("10,5; 2027" ou "10,5, 2027").
            sep = r';|,(?!\d)' if k == 'numeros_ok' else ','
            self.d[k] = [x.strip() for x in re.split(sep, v) if x.strip()] if k in LISTAS else v
        corpo = m.group(2).strip()
        self.video_no_fim = any(x == 'FIM' for x in MARCA_VIDEO.findall(corpo))
        corpo = MARCA_VIDEO.sub('', corpo)
        self.rotulo_transcricao = 'Leia a transcrição completa'
        s = SANFONA.search(corpo)
        if s:
            self.rotulo_transcricao = (s.group(1) or self.rotulo_transcricao).strip()
            corpo = f'{corpo[:s.start()].strip()}\n\n{corpo[s.end():].strip()}'.strip() + f'\n\n## Transcrição\n\n{s.group(2).strip()}'
        self.corpo = corpo
        # Capa do YouTube vira arquivo na pasta do cliente (post.py capas): o site não depende de imagem de fora.
        self.capa_origem = self.d.get('imagem', '')
        c = CAPA_YOUTUBE.fullmatch(self.capa_origem)
        if c:
            self.d['imagem'] = f'imagens/{c.group(1)}.jpg'
        self.slug = self.d.get('slug') or slugificar(self.d.get('titulo', ''))
        self.video_id = id_youtube(self.d.get('video'))

    def __getattr__(self, k):
        if k.startswith('_') or 'd' not in self.__dict__:
            raise AttributeError(k)
        return self.d.get(k, [] if k in LISTAS else '')

    @property
    def dia(self):
        """Data (AAAA-MM-DD) como date, ou None se estiver errada."""
        try:
            return datetime.date.fromisoformat(self.data[:10])
        except ValueError:
            return None

    @property
    def digital(self):
        return hashlib.sha256(self.bruto.encode()).hexdigest()[:16]

    def partes(self):
        """(texto do post, transcrição) — a transcrição é a seção '## Transcrição', se houver."""
        m = MARCA_TRANSCRICAO.search(self.corpo)
        return (self.corpo[:m.start()].strip(), self.corpo[m.end():].strip()) if m else (self.corpo, '')

    def perguntas(self):
        """[(pergunta, resposta em Markdown)] da seção '## Perguntas frequentes'."""
        texto = self.partes()[0]
        m = MARCA_FAQ.search(texto)
        if not m:
            return []
        bloco = re.split(r'^##\s', texto[m.end():], maxsplit=1, flags=re.M)[0]
        itens = re.split(r'^###\s+(.+)$', bloco, flags=re.M)
        return [(itens[i].strip(), itens[i + 1].strip()) for i in range(1, len(itens) - 1, 2)]


def puro(md):
    """Markdown sem marcação, para contar e comparar."""
    md = re.sub(r'!\[[^\]]*\]\([^)]*\)', ' ', md)
    md = re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', md)
    return re.sub(r'[*_#>`|]+', ' ', md)


def ler_blog(pasta):
    cfg = json.load(open(os.path.join(pasta, 'blog.json'), encoding='utf-8'))
    dp = os.path.join(pasta, 'posts')
    posts = [Post(os.path.join(dp, f)) for f in sorted(os.listdir(dp)) if f.endswith('.md')]
    return cfg, posts


def ler_aprovacoes(pasta):
    p = os.path.join(pasta, 'aprovacoes.json')
    return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}


def aprovado(pasta, post, aprovacoes=None):
    a = (ler_aprovacoes(pasta) if aprovacoes is None else aprovacoes).get(post.slug)
    return bool(a) and a.get('digital') == post.digital


def achar(posts, slug):
    for p in posts:
        if p.slug == slug:
            return p
    sys.exit(f'ERRO: não achei o post "{slug}". Existem: ' + ', '.join(p.slug for p in posts))


def baixar_capas(pasta, posts):
    for p in posts:
        destino = os.path.join(pasta, p.imagem) if p.imagem else ''
        if destino and CAPA_YOUTUBE.fullmatch(p.capa_origem) and not os.path.exists(destino):
            os.makedirs(os.path.dirname(destino), exist_ok=True)
            with urllib.request.urlopen(p.capa_origem, timeout=60) as r:
                dados = r.read()
            with open(destino, 'wb') as f:
                f.write(dados)
            print(f'capa: {p.imagem}')


def main():
    ap = argparse.ArgumentParser(description='Aprovação e capas dos posts')
    ap.add_argument('acao', choices=['aprovar', 'capas'])
    ap.add_argument('pasta')
    ap.add_argument('slug', nargs='?')
    ap.add_argument('--por', help='quem deu o OK')
    a = ap.parse_args()
    cfg, posts = ler_blog(a.pasta)
    if a.acao == 'capas':
        return baixar_capas(a.pasta, posts)
    if not a.slug or not a.por:
        ap.error('aprovar precisa do slug e de --por')
    from conferir import conferir
    p = achar(posts, a.slug)
    erros = conferir(a.pasta, cfg, posts)[p.slug][0]
    if erros:
        sys.exit('ERRO: o post não passou na conferência:\n- ' + '\n- '.join(erros))
    ap_ = ler_aprovacoes(a.pasta)
    ap_[p.slug] = {'digital': p.digital, 'por': a.por, 'em': datetime.datetime.now().isoformat(timespec='seconds')}
    with open(os.path.join(a.pasta, 'aprovacoes.json'), 'w', encoding='utf-8') as f:
        json.dump(ap_, f, ensure_ascii=False, indent=1)
    print(f'aprovado: {p.slug} (por {a.por})')


if __name__ == '__main__':
    main()
