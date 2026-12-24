#!/usr/bin/env python3
"""Envia posts aprovados para o WordPress do cliente.

    python3 blog/publicar.py <pasta do cliente> --simular            mostra o que faria, sem gravar nada
    python3 blog/publicar.py <pasta do cliente>                      cria como RASCUNHO no WordPress
    python3 blog/publicar.py <pasta do cliente> --agendar            deixa agendado para a data do post (publica já se
                                                                     a data passou)
    ... --slug <slug>                                                só um post

- Só entra post aprovado (blog/post.py aprovar) e que passa na conferência.
- Nunca altera post que já existe no site: se o endereço (slug) já está em uso, pula e avisa.
- blog.json: "destino": {"tipo": "wordpress", "api": "https://site.com.br/wp-json/wp/v2", "hora": "09:00"}.
- Senha nunca entra em arquivo nem em conversa: a senha de aplicativo do WordPress fica no cofre de segredos de rede
  do ambiente, que põe a autorização sozinho no pedido. Fora dele, vale a variável BLOG_WP_AUTH ("usuario:senha").
"""
import argparse, base64, datetime, json, mimetypes, os, re, sys, urllib.error, urllib.parse, urllib.request

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
from post import aprovado, ler_aprovacoes, ler_blog  # noqa: E402
from conferir import conferir  # noqa: E402
from montar import FUSO, corpo_html, e  # noqa: E402


class WordPress:
    def __init__(self, api):
        if not (api.startswith('https://') or re.match(r'http://(127\.0\.0\.1|localhost)[:/]', api)):
            sys.exit('ERRO: o endereço do WordPress precisa ser https')
        self.api = api.rstrip('/')

    def pedir(self, metodo, rota, dados=None, corpo=None, cabecalhos=None, **query):
        url = f'{self.api}/{rota}' + ('?' + urllib.parse.urlencode(query) if query else '')
        # Alguns servidores de hospedagem barram o nome padrão do Python.
        h = {'User-Agent': 'EuforiaBlog/1.0', 'Accept': 'application/json', **(cabecalhos or {})}
        if os.environ.get('BLOG_WP_AUTH'):
            h['Authorization'] = 'Basic ' + base64.b64encode(os.environ['BLOG_WP_AUTH'].encode()).decode()
        if dados is not None:
            corpo, h['Content-Type'] = json.dumps(dados).encode(), 'application/json'
        try:
            with urllib.request.urlopen(urllib.request.Request(url, corpo, h, method=metodo), timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as x:
            texto = x.read().decode('utf-8', 'replace')[:300]
            sys.exit(f'ERRO: o WordPress respondeu {x.code} em {metodo} {rota}: {texto}')
        except urllib.error.URLError as x:
            sys.exit(f'ERRO: não consegui falar com o WordPress: {x.reason}')

    def termo(self, tipo, nome, criar):
        """Id da categoria ou tag com esse nome exato."""
        import html
        for t in self.pedir('GET', tipo, search=nome, per_page=100):
            if html.unescape(t['name']).strip().lower() == nome.strip().lower():
                return t['id']
        if not criar:
            sys.exit(f'ERRO: a categoria "{nome}" não existe no site; crie lá ou corrija o post')
        return self.pedir('POST', tipo, {'name': nome})['id']

    def existe(self, slug):
        # Com status=any o WordPress mostra também rascunho e agendado (exige login).
        achados = self.pedir('GET', 'posts', slug=slug, status='any', _fields='id,link,status')
        return achados[0] if achados else None

    def imagem(self, caminho, alt):
        nome = os.path.basename(caminho)
        tipo = mimetypes.guess_type(nome)[0] or 'image/jpeg'
        seguro = re.sub(r'[^\w.-]', '-', nome, flags=re.A)
        m = self.pedir('POST', 'media', corpo=open(caminho, 'rb').read(),
                       cabecalhos={'Content-Type': tipo, 'Content-Disposition': f'attachment; filename="{seguro}"'})
        if alt:
            self.pedir('POST', f'media/{m["id"]}', {'alt_text': alt})
        return m


def conteudo(p, cfg, wp, pasta):
    """HTML do post: vídeo no topo, texto, transcrição fechada e aviso."""
    base = cfg.get('url', '').rstrip('/')
    enviadas = {}

    def img(c):
        if c not in enviadas:
            enviadas[c] = wp.imagem(os.path.join(pasta, c), '')['source_url']
        return enviadas[c]
    h = corpo_html(p, lambda s: f'{base}/{s}/', img)
    if p.video_id:
        u = f'https://www.youtube.com/watch?v={p.video_id}'
        video = (f'<!-- wp:embed {{"url":"{u}","type":"video","providerNameSlug":"youtube","responsive":true}} -->\n'
                 f'<figure class="wp-block-embed is-type-video is-provider-youtube"><div class="wp-block-embed__wrapper">\n{u}\n'
                 f'</div></figure>\n<!-- /wp:embed -->')
        h = f'{video}\n\n{h}' + (f'\n\n{video}' if p.video_no_fim else '')
    aviso = p.aviso or cfg.get('aviso')
    return h + (f'\n<p><em>{e(aviso)}</em></p>' if aviso else '')


def quando(p, dest, agendar, agora):
    """(status, campos de data) para o WordPress."""
    if not agendar:
        return 'draft', {}
    hh, mm = map(int, dest.get('hora', '09:00').split(':'))
    d = datetime.datetime.combine(p.dia, datetime.time(hh, mm), FUSO)
    utc = d.astimezone(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S')
    return ('future', {'date_gmt': utc}) if d > agora else ('publish', {})


def main():
    ap = argparse.ArgumentParser(description='Envia posts aprovados para o WordPress')
    ap.add_argument('pasta')
    ap.add_argument('--slug')
    ap.add_argument('--agendar', action='store_true')
    ap.add_argument('--simular', action='store_true')
    a = ap.parse_args()
    cfg, posts = ler_blog(a.pasta)
    dest = cfg.get('destino', {})
    if dest.get('tipo') != 'wordpress' or not dest.get('api'):
        sys.exit('ERRO: o blog.json deste cliente não tem destino WordPress')
    if a.slug and a.slug not in {p.slug for p in posts}:
        sys.exit(f'ERRO: não achei o post "{a.slug}"')
    r, apr = conferir(a.pasta, cfg, posts), ler_aprovacoes(a.pasta)
    agora = datetime.datetime.now(FUSO)
    wp = WordPress(dest['api'])
    for p in sorted(posts, key=lambda p: p.data):
        if a.slug and p.slug != a.slug:
            continue
        if r[p.slug][0]:
            print(f'pulei    {p.slug}: {r[p.slug][0][0]}')
            continue
        if not aprovado(a.pasta, p, apr):
            print(f'pulei    {p.slug}: sem aprovação deste texto')
            continue
        status, datas = quando(p, dest, a.agendar, agora)
        rotulo = {'draft': 'rascunho', 'future': f'agendado para {p.data} {dest.get("hora", "09:00")}', 'publish': 'publicado'}[status]
        if a.simular:
            print(f'faria    {p.slug}: {rotulo}')
            continue
        ja = wp.existe(p.slug)
        if ja:
            print(f'pulei    {p.slug}: já existe no site ({ja["status"]}) {ja.get("link", "")}')
            continue
        dados = {'title': p.titulo, 'slug': p.slug, 'excerpt': p.resumo, 'status': status, **datas,
                 'categories': [wp.termo('categories', p.categoria, dest.get('criar_categoria', False))],
                 'tags': [wp.termo('tags', t, True) for t in p.tags]}
        dados['content'] = conteudo(p, cfg, wp, a.pasta)
        if p.imagem:
            dados['featured_media'] = wp.imagem(os.path.join(a.pasta, p.imagem), p.imagem_alt)['id']
        novo = wp.pedir('POST', 'posts', dados)
        # O WordPress pode aceitar o post e mudar o estado (ex.: usuário sem permissão vira "pending").
        ok = novo.get('status') == status
        print(f'{"ok      " if ok else "ATENÇÃO "} {p.slug}: {rotulo if ok else "ficou como " + str(novo.get("status"))} {novo.get("link", "")}')


if __name__ == '__main__':
    main()
