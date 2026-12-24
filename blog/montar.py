#!/usr/bin/env python3
"""Monta o site do blog de um cliente (páginas prontas, sem servidor nem banco).

    python3 blog/montar.py <pasta do cliente> <pasta de saída> [--previa]

Sem --previa entram só os posts aprovados e com data até hoje. Com --previa entram todos, com faixa de prévia e
fora do Google (noindex). Links e imagens são relativos: a mesma pasta abre num domínio, numa subpasta ou num link
privado.
"""
import argparse, datetime, email.utils, html, json, os, re, shutil, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import markdown  # noqa: E402
from post import MARCA_FAQ, aprovado, ler_aprovacoes, ler_blog, puro  # noqa: E402
from conferir import conferir  # noqa: E402

MESES = 'janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro'.split()
FUSO = datetime.timezone(datetime.timedelta(hours=-3))
CORES = {'fundo': '#FFFFFF', 'tinta': '#1B1F24', 'cinza': '#5A6470', 'linha': '#DDE2E7', 'topo': '#14181D',
         'topo_tinta': '#FFFFFF', 'destaque': '#0A5BA8', 'botao': '#0A5BA8', 'botao_tinta': '#FFFFFF', 'claro': '#F3F5F7'}
e = lambda s: html.escape(str(s or ''), quote=True)


def data_extenso(d):
    return f'{d.day} de {MESES[d.month - 1]} de {d.year}'


def leitura(p):
    return max(1, round(len(puro(p.partes()[0]).split()) / 200))


def md(texto):
    return markdown.markdown(texto, extensions=['tables', 'sane_lists'], output_format='html')


def corpo_html(p, link_post, link_imagem, faq_fechado=True):
    """HTML do texto do post. link_post(slug) e link_imagem(caminho) resolvem os endereços."""
    texto, transcricao = p.partes()
    m = MARCA_FAQ.search(texto)
    resto = ''
    if m and p.perguntas() and faq_fechado:
        depois = re.split(r'^(?=##\s)', texto[m.end():], maxsplit=1, flags=re.M)
        resto = depois[1] if len(depois) > 1 else ''
        texto = texto[:m.start()]
    h = md(texto)
    if m and p.perguntas() and faq_fechado:
        h += '\n<h2>Perguntas frequentes</h2>\n' + '\n'.join(
            f'<details><summary>{e(q)}</summary>{md(r)}</details>' for q, r in p.perguntas())
        h += '\n' + md(resto)
    if transcricao:
        h += f'\n<details class="transcricao"><summary>{e(p.rotulo_transcricao)}</summary>{md(transcricao)}</details>'
    h = re.sub(r'href="post:([a-z0-9-]+)"', lambda x: f'href="{e(link_post(x.group(1)))}"', h)
    h = re.sub(r'(<img[^>]*src=")([^"]+)"', lambda x: x.group(1) + e(link_imagem(html.unescape(x.group(2)))) + '"', h)
    return h.replace('<table>', '<div class="rolar"><table>').replace('</table>', '</table></div>')


def jsonld(obj):
    return '<script type="application/ld+json">' + json.dumps(obj, ensure_ascii=False).replace('<', '\\u003c') + '</script>'


CSS = '''
*{box-sizing:border-box;min-width:0}html{scroll-behavior:smooth}
body{margin:0;background:var(--fundo);color:var(--tinta);font:18px/1.7 var(--texto);overflow-x:clip}
a{color:var(--destaque);text-underline-offset:3px}img{max-width:100%;display:block}
a:focus-visible,summary:focus-visible,button:focus-visible{outline:3px solid var(--destaque);outline-offset:3px}
.previa{background:var(--botao);color:var(--botao_tinta);text-align:center;font-size:14px;padding:6px 16px}
.topo{background:var(--topo);color:var(--topo_tinta)}
.barra{max-width:1160px;margin:auto;padding:18px 20px;display:flex;gap:20px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.barra a{color:inherit;text-decoration:none}.barra .nome{font:700 20px/1.2 var(--titulo)}
.botao{display:inline-block;background:var(--botao);color:var(--botao_tinta)!important;font-weight:700;font-size:16px;line-height:1.3;padding:13px 22px;border-radius:6px;text-decoration:none}
.barra .botao{padding:11px 18px}
h1,h2,h3{font-family:var(--titulo);line-height:1.15;text-wrap:balance}
.abre{max-width:1160px;margin:auto;padding:44px 20px 60px;display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:48px;align-items:center}
.abre h1{font-size:clamp(34px,5vw,54px);margin:0 0 16px}.abre p{font-size:19px;margin:0;opacity:.85;max-width:34em}
.abre img{width:100%;max-height:440px;object-fit:contain;border-radius:8px}
.largo{max-width:1160px;margin:auto;padding:56px 20px 72px}
.grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:40px 32px}
.cartao{color:inherit;text-decoration:none;display:block}.cartao img{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:6px}
.cartao h2,.cartao h3{font-size:22px;margin:14px 0 8px}.cartao p{margin:0;font-size:16px;line-height:1.55;color:var(--cinza)}
.cartao:hover h2,.cartao:hover h3{color:var(--destaque)}
.primeiro{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:36px;align-items:center;padding-bottom:40px;border-bottom:1px solid var(--linha)}
.primeiro h2{font-size:clamp(26px,3.4vw,38px);margin-top:0}.primeiro p{font-size:18px}
.meta{font-size:14px;color:var(--cinza);margin:0 0 8px}.cartao .meta{margin-top:12px;font-size:14px}
.cartao .meta+h2,.cartao .meta+h3{margin-top:4px}
article{max-width:740px;margin:auto;padding:44px 20px 40px}
article h1{font-size:clamp(32px,5.2vw,48px);margin:0 0 16px}article .resumo{font-size:21px;line-height:1.5;color:var(--cinza);margin:0 0 20px}
article h2{font-size:28px;margin:48px 0 12px}article h3{font-size:21px;margin:32px 0 8px}
article blockquote{margin:32px 0;padding:0;font:500 24px/1.4 var(--titulo)}article blockquote p{margin:0}
article li{margin:6px 0}.curta{background:var(--claro);padding:20px 24px;border-radius:8px;margin:28px 0}.curta p{margin:0}
.video{position:relative;display:block;margin:28px 0;border-radius:8px;overflow:hidden;background:#000;text-decoration:none}
.video img,.video iframe{width:100%;aspect-ratio:16/9;object-fit:cover;border:0;display:block}
.video span{display:block;text-align:center;background:var(--botao);color:var(--botao_tinta);font-weight:700;font-size:16px;line-height:1.3;padding:13px 18px}
details{border-top:1px solid var(--linha);padding:4px 0}details:last-of-type{border-bottom:1px solid var(--linha)}
summary{cursor:pointer;font-weight:700;padding:12px 0}.transcricao{margin-top:40px;font-size:16px}
.rolar{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:16px}th,td{text-align:left;padding:10px 12px;border-bottom:1px solid var(--linha);vertical-align:top}
.aviso{font-size:15px;color:var(--cinza);border-top:1px solid var(--linha);padding-top:16px;margin-top:40px}
.convite{background:var(--topo);color:var(--topo_tinta)}.convite div{max-width:740px;margin:auto;padding:44px 20px}
.convite h2{font-size:30px;margin:0 0 10px}.convite p{margin:0 0 22px;opacity:.85}
.autor{display:grid;grid-template-columns:88px minmax(0,1fr);gap:20px;align-items:center;max-width:740px;margin:auto;padding:8px 20px 48px}
.autor img{width:88px;height:88px;border-radius:50%;object-fit:cover;object-position:50% 12%}.autor p{margin:0;font-size:16px;line-height:1.55}
.leia{border-top:1px solid var(--linha)}.leia>h2{margin:0 0 24px;font-size:28px}
footer{border-top:1px solid var(--linha);font-size:15px;color:var(--cinza)}footer div{max-width:1160px;margin:auto;padding:26px 20px}
@media(max-width:760px){body{font-size:17px}.abre,.primeiro{grid-template-columns:minmax(0,1fr);gap:24px}.abre{padding:28px 20px 40px}.largo{padding:36px 20px 52px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
'''
# O vídeo só carrega no clique: a página abre leve e o YouTube não recebe dados de quem não assistiu.
JS_VIDEO = '''<script>document.querySelectorAll('a.video').forEach(a=>a.addEventListener('click',ev=>{
if(document.querySelector('.previa'))return;ev.preventDefault();const f=document.createElement('iframe');
f.src='https://www.youtube-nocookie.com/embed/'+a.dataset.id+'?autoplay=1';f.allow='autoplay; encrypted-media; fullscreen; picture-in-picture';
f.title=a.dataset.titulo;a.replaceChildren(f)}))</script>'''


class Site:
    def __init__(self, pasta, saida, previa=False, hoje=None):
        self.pasta, self.saida, self.previa = pasta, saida, previa
        self.cfg, todos = ler_blog(pasta)
        self.hoje = hoje or datetime.datetime.now(FUSO).date()
        ap = ler_aprovacoes(pasta)
        r = conferir(pasta, self.cfg, todos)
        self.fora = []
        self.posts = []
        for p in todos:
            motivo = ('não passou na conferência: ' + r[p.slug][0][0] if r[p.slug][0] else
                      '' if previa else
                      'sem aprovação deste texto' if not aprovado(pasta, p, ap) else
                      f'agendado para {p.data}' if p.dia > self.hoje else '')
            if motivo:
                self.fora.append((p.slug, motivo))
            else:
                self.posts.append(p)
        self.posts.sort(key=lambda p: (p.data, p.slug), reverse=True)
        self.base = self.cfg.get('url', '').rstrip('/')
        self.imagens = {}

    def img(self, caminho, raiz=''):
        """Registra a imagem para copiar e devolve o endereço relativo."""
        if not caminho:
            return ''
        nome = self.imagens.get(caminho)
        if not nome:
            nome = os.path.basename(caminho)
            if nome in self.imagens.values():
                nome = f'{len(self.imagens)}-{nome}'
            self.imagens[caminho] = nome
        return f'{raiz}img/{nome}'

    def gravar(self, nome, texto):
        cam = os.path.join(self.saida, nome)
        os.makedirs(os.path.dirname(cam) or '.', exist_ok=True)
        with open(cam, 'w', encoding='utf-8') as f:
            f.write(texto)

    def pagina(self, titulo, resumo, conteudo, caminho='', raiz='', imagem='', extra='', tipo='website'):
        c = self.cfg
        cores = {**CORES, **c.get('cores', {})}
        fontes = c.get('fontes', {})
        ft, fx = fontes.get('titulo', 'Inter'), fontes.get('texto', 'Inter')
        gf = '&'.join(f'family={f.replace(" ", "+")}:wght@400;500;700;800' for f in dict.fromkeys([ft, fx]))
        var = ''.join(f'--{k}:{v};' for k, v in cores.items()) + f"--titulo:'{ft}',sans-serif;--texto:'{fx}',sans-serif"
        cta = c.get('chamada', {})
        abs_img = f'{self.base}/{imagem[len(raiz):]}' if imagem else ''
        cabeca = f'<title>{e(titulo)}</title>\n<meta name="claude:search" content="{e(resumo)}">' if self.previa else f'<title>{e(titulo)}</title>'
        return f'''<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8">
{cabeca}
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="{e(resumo)}">
<meta name="robots" content="{'noindex,nofollow' if self.previa else 'index,follow,max-image-preview:large'}">
<link rel="canonical" href="{e(self.base + '/' + caminho)}">
<meta property="og:type" content="{tipo}"><meta property="og:locale" content="pt_BR"><meta property="og:title" content="{e(titulo)}">
<meta property="og:description" content="{e(resumo)}"><meta property="og:url" content="{e(self.base + '/' + caminho)}">
<meta property="og:image" content="{e(abs_img)}"><meta name="twitter:card" content="summary_large_image">
<link rel="alternate" type="application/rss+xml" title="{e(c['nome'])}" href="{raiz}feed.xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?{gf}&display=swap">
<style>:root{{color-scheme:light;{var}}}{CSS}</style>{extra}</head><body>
{'<div class="previa">Prévia para aprovação. Ainda não está publicada.</div>' if self.previa else ''}
<header class="topo"><div class="barra"><a class="nome" href="{raiz}index.html">{e(c['nome'])}</a>
{f'<a class="botao" href="{e(cta["link"])}">{e(cta.get("botao_curto") or cta["botao"])}</a>' if cta else ''}</div>
{conteudo}
<footer><div>{e(c.get('rodape') or c['nome'])}</div></footer>
{JS_VIDEO if tipo == 'article' else ''}</body></html>
'''

    def cartao(self, p, raiz='', nivel=2, classe=''):
        corpo = (f'<p class="meta">{data_extenso(p.dia)} · {leitura(p)} min de leitura</p>'
                 f'<h{nivel}>{e(p.titulo)}</h{nivel}><p>{e(p.resumo)}</p>')
        foto = f'<img src="{e(self.img(p.imagem, raiz))}" alt="{e(p.imagem_alt)}" loading="lazy">' if p.imagem else ''
        return f'<a class="cartao {classe}" href="{raiz}{p.slug}/index.html">{foto}<div>{corpo}</div></a>'

    def inicio(self):
        c = self.cfg
        foto = c.get('autor', {}).get('foto_capa') or c.get('autor', {}).get('foto')
        im = f'<img src="{e(self.img(foto))}" alt="{e(c.get("autor", {}).get("nome"))}">' if foto else ''
        cartoes = ''.join(self.cartao(p, classe='primeiro' if i == 0 else '') for i, p in enumerate(self.posts))
        corpo = (f'<div class="abre"><div><h1>{e(c.get("frase") or c["nome"])}</h1><p>{e(c.get("descricao"))}</p></div>{im}</div></header>'
                 f'<main class="largo"><div class="grade">{cartoes or "<p>Em breve, os primeiros textos.</p>"}</div></main>')
        ld = jsonld({'@context': 'https://schema.org', '@type': 'Blog', 'name': c['nome'], 'url': self.base + '/',
                     'description': c.get('descricao', ''), 'inLanguage': 'pt-BR'})
        self.gravar('index.html', self.pagina(c.get('titulo_google') or c['nome'], c.get('descricao', ''), corpo,
                                              imagem=self.img(foto) if foto else '', extra=ld))

    def parecidos(self, p, n=3):
        peso = lambda q: (len(set(map(str.lower, p.tags)) & set(map(str.lower, q.tags))) + (p.categoria == q.categoria), q.data)
        return sorted((q for q in self.posts if q is not p), key=peso, reverse=True)[:n]

    def post(self, p):
        c, raiz = self.cfg, '../'
        autor, cta = c.get('autor', {}), c.get('chamada', {})
        no_ar = {q.slug for q in self.posts}
        h = corpo_html(p, lambda s: f'../{s}/index.html' if s in no_ar else '../index.html', lambda i: self.img(i, raiz))
        h = re.sub(r'^<p><strong>Resposta curta:?</strong>:?', '<div class="curta"><p><strong>Resposta curta:</strong>', h)
        if h.startswith('<div class="curta">'):
            h = h.replace('</p>', '</p></div>', 1)
        capa = self.img(p.imagem, raiz)
        if p.video_id:
            topo = (f'<a class="video" data-id="{p.video_id}" data-titulo="{e(p.titulo)}" href="https://www.youtube.com/watch?v={p.video_id}">'
                    f'<img src="{e(capa)}" alt="{e(p.imagem_alt)}"><span>Assistir ao vídeo</span></a>')
        else:
            topo = f'<img src="{e(capa)}" alt="{e(p.imagem_alt)}">' if capa else ''
        aviso = p.aviso or c.get('aviso')
        corpo = (f'</header><main><article><p class="meta">{e(p.categoria)} · {data_extenso(p.dia)} · {leitura(p)} min de leitura</p>'
                 f'<h1>{e(p.titulo)}</h1><p class="resumo">{e(p.resumo)}</p>{topo}{h}'
                 + (f'<p class="aviso">{e(aviso)}</p>' if aviso else '') + '</article>')
        if autor:
            corpo += (f'<div class="autor">' + (f'<img src="{e(self.img(autor.get("foto"), raiz))}" alt="{e(autor["nome"])}">' if autor.get('foto') else '')
                      + f'<p><strong>{e(autor["nome"])}</strong><br>{e(autor.get("bio"))}</p></div>')
        if cta:
            corpo += (f'<section class="convite"><div><h2>{e(cta["titulo"])}</h2><p>{e(cta.get("texto"))}</p>'
                      f'<a class="botao" href="{e(cta["link"])}">{e(cta["botao"])}</a></div></section>')
        outros = self.parecidos(p)
        if outros:
            corpo += ('<section class="largo leia"><h2>Leia também</h2><div class="grade">'
                      + ''.join(self.cartao(q, raiz, 3) for q in outros) + '</div></section>')
        corpo += '</main>'
        url = f'{self.base}/{p.slug}/'
        img_abs = f'{self.base}/{capa[len(raiz):]}' if capa else ''
        grafo = [{'@type': 'BlogPosting', 'headline': p.titulo, 'description': p.resumo, 'datePublished': p.data,
                  'image': img_abs, 'mainEntityOfPage': url, 'inLanguage': 'pt-BR', 'keywords': ', '.join(p.tags),
                  'author': {'@type': 'Person', 'name': autor.get('nome', c['nome'])},
                  'publisher': {'@type': 'Organization', 'name': c['nome']}},
                 {'@type': 'BreadcrumbList', 'itemListElement': [
                     {'@type': 'ListItem', 'position': 1, 'name': c['nome'], 'item': self.base + '/'},
                     {'@type': 'ListItem', 'position': 2, 'name': p.titulo, 'item': url}]}]
        if p.video_id:
            grafo.append({'@type': 'VideoObject', 'name': p.titulo, 'description': p.resumo, 'thumbnailUrl': img_abs,
                          'uploadDate': p.video_data or p.data, 'embedUrl': f'https://www.youtube.com/embed/{p.video_id}'})
        if p.perguntas():
            grafo.append({'@type': 'FAQPage', 'mainEntity': [
                {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': ' '.join(puro(r).split())}}
                for q, r in p.perguntas()]})
        self.gravar(f'{p.slug}/index.html', self.pagina(
            p.titulo, p.resumo, corpo, f'{p.slug}/', raiz, capa, jsonld({'@context': 'https://schema.org', '@graph': grafo}), 'article'))

    def arquivos(self):
        """Mapa do site, feed, robots e llms.txt (o resumo que as buscas com IA leem)."""
        c, b = self.cfg, self.base
        urls = f'<url><loc>{e(b)}/</loc></url>' + ''.join(
            f'<url><loc>{e(b)}/{p.slug}/</loc><lastmod>{p.data}</lastmod></url>' for p in self.posts)
        self.gravar('sitemap.xml', f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n')
        hora = lambda p: email.utils.format_datetime(datetime.datetime.combine(p.dia, datetime.time(9), FUSO))
        itens = ''.join(f'<item><title>{e(p.titulo)}</title><link>{e(b)}/{p.slug}/</link><guid>{e(b)}/{p.slug}/</guid>'
                        f'<pubDate>{hora(p)}</pubDate><description>{e(p.resumo)}</description></item>' for p in self.posts[:20])
        self.gravar('feed.xml', f'<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>{e(c["nome"])}</title>'
                                f'<link>{e(b)}/</link><description>{e(c.get("descricao"))}</description><language>pt-BR</language>{itens}</channel></rss>\n')
        self.gravar('robots.txt', 'User-agent: *\n' + ('Disallow: /\n' if self.previa else f'Allow: /\nSitemap: {b}/sitemap.xml\n'))
        self.gravar('llms.txt', f'# {c["nome"]}\n\n> {c.get("descricao", "")}\n\n## Posts\n\n'
                    + ''.join(f'- [{p.titulo}]({b}/{p.slug}/): {p.resumo}\n' for p in self.posts))

    def montar(self):
        # Só apaga o que uma montagem anterior criou: a marca evita limpar a pasta errada.
        marca = os.path.join(self.saida, '.blog-montado')
        if os.path.isdir(self.saida) and os.listdir(self.saida):
            if not os.path.exists(marca):
                sys.exit(f'ERRO: {self.saida} já tem arquivos que não são de um blog montado; use uma pasta vazia')
            shutil.rmtree(self.saida)
        os.makedirs(self.saida, exist_ok=True)
        open(marca, 'w').close()
        self.inicio()
        for p in self.posts:
            self.post(p)
        self.arquivos()
        for origem, nome in self.imagens.items():
            os.makedirs(os.path.join(self.saida, 'img'), exist_ok=True)
            shutil.copyfile(os.path.join(self.pasta, origem), os.path.join(self.saida, 'img', nome))


def main():
    ap = argparse.ArgumentParser(description='Monta o site do blog')
    ap.add_argument('pasta')
    ap.add_argument('saida')
    ap.add_argument('--previa', action='store_true')
    a = ap.parse_args()
    s = Site(a.pasta, a.saida, a.previa)
    s.montar()
    print(f'{len(s.posts)} post(s) em {a.saida}' + (' (prévia)' if a.previa else ''))
    for slug, motivo in s.fora:
        print(f'   fora: {slug} ({motivo})')


if __name__ == '__main__':
    main()
