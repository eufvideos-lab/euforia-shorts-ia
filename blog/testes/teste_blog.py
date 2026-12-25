#!/usr/bin/env python3
"""Testes da Máquina de Blogs, sem internet (o WordPress é um servidor falso neste computador).

    python3 blog/testes/teste_blog.py
"""
import datetime, http.server, json, os, re, shutil, subprocess, sys, tempfile, threading, unittest, urllib.parse

BLOG = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BLOG)
from conferir import conferir  # noqa: E402
from montar import Site  # noqa: E402
from post import Post, ler_blog  # noqa: E402

SLUG = 'limpar-corrente-da-bicicleta'


class FalsoWP(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def responder(self, obj, codigo=200):
        c = json.dumps(obj).encode()
        self.send_response(codigo)
        self.send_header('Content-Length', str(len(c)))
        self.end_headers()
        self.wfile.write(c)

    def do_GET(self):
        s, u = self.server, urllib.parse.urlparse(self.path)
        q, rota = dict(urllib.parse.parse_qsl(u.query)), u.path.rsplit('/', 1)[-1]
        s.pedidos.append(('GET', rota, q))
        self.responder({'categories': [{'id': 7, 'name': 'Manutenção'}], 'tags': [{'id': 3, 'name': 'corrente'}],
                        'posts': [p for p in s.posts if p['slug'] == q.get('slug')]}[rota])

    def do_POST(self):
        s, rota = self.server, self.path.split('/wp/v2/')[1]
        corpo = self.rfile.read(int(self.headers['Content-Length']))
        s.auth = self.headers.get('Authorization')
        if rota == 'media':
            s.pedidos.append(('POST', rota, corpo))
            return self.responder({'id': 55, 'source_url': 'https://exemplo.com.br/a.jpg'})
        d = json.loads(corpo)
        s.pedidos.append(('POST', rota, d))
        if rota == 'posts':
            novo = {**d, 'id': 900, 'link': 'https://exemplo.com.br/x', 'status': s.forcar or d['status']}
            s.posts.append(novo)
            return self.responder(novo)
        self.responder({'id': 40 + len(s.pedidos), **d})


class Teste(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp)
        self.pasta = os.path.join(self.tmp, 'cliente')
        shutil.copytree(os.path.join(BLOG, 'exemplo'), self.pasta)
        self.arq = os.path.join(self.pasta, 'posts', '2026-01-12-corrente.md')

    def trocar(self, de, para, arq=None):
        arq = arq or self.arq
        s = open(arq, encoding='utf-8').read()
        self.assertIn(de, s)
        open(arq, 'w', encoding='utf-8').write(s.replace(de, para, 1))

    def erros(self):
        cfg, posts = ler_blog(self.pasta)
        return ' | '.join(conferir(self.pasta, cfg, posts)[posts[0].slug][0])

    def rodar(self, *args, **env):
        r = subprocess.run([sys.executable, os.path.join(BLOG, args[0]), *args[1:]], capture_output=True, text=True,
                           env={**os.environ, 'no_proxy': '127.0.0.1', **env})
        return r.returncode, r.stdout + r.stderr

    def aprovar(self):
        c, s = self.rodar('post.py', 'aprovar', self.pasta, SLUG, '--por', 'Teste')
        self.assertEqual(c, 0, s)

    def wp(self, forcar=''):
        s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), FalsoWP)
        s.pedidos, s.posts, s.auth, s.forcar = [], [], None, forcar
        threading.Thread(target=s.serve_forever, daemon=True).start()
        self.addCleanup(s.server_close)
        self.addCleanup(s.shutdown)
        self.trocar('https://exemplo.com.br/wp-json', f'http://127.0.0.1:{s.server_port}/wp-json',
                    os.path.join(self.pasta, 'blog.json'))
        return s

    # Conferência
    def test_exemplo_passa(self):
        self.assertEqual(self.erros(), '')

    def test_numero_inventado(self):
        self.trocar('repetir isso a cada 15 dias', 'repetir isso a cada 20 dias')
        self.assertIn('número 20', self.erros())
        self.trocar('fonte: fontes', 'numeros_ok: 20\nfonte: fontes')
        self.assertEqual(self.erros(), '')

    def test_numero_decimal(self):
        self.trocar('Na dúvida, use menos.', 'A taxa era 11,3% e virou 10,5% em 2027.')
        self.trocar('fonte: fontes', 'numeros_ok: 10,5; 2027\nfonte: fontes')
        with open(os.path.join(self.pasta, 'fontes/corrente.txt'), 'a') as f:
            f.write(' a taxa é 11.3 hoje')
        self.assertEqual(self.erros(), '')

    def test_fala_inventada(self):
        self.trocar('Óleo demais também é ruim porque junta poeira.', 'Quem não usa óleo importado estraga a bicicleta inteira.')
        self.assertIn('não bate com a gravação', self.erros())

    def test_transcricao_colada(self):
        self.trocar('A corrente trabalha', open(os.path.join(self.pasta, 'fontes/corrente.txt')).read() + '\nA corrente trabalha')
        self.assertIn('transcrição colada', self.erros())

    def test_palavroes_proibidas_e_html(self):
        self.trocar('Na dúvida, use menos.', 'Na dúvida, use menos, porra. Sai barato. <script>x</script>')
        e = self.erros()
        for x in ('palavrão', 'barato', 'HTML'):
            self.assertIn(x, e)

    def test_area_regulada(self):
        cfg = os.path.join(self.pasta, 'blog.json')
        self.trocar('"area": ""', '"area": "saude"', cfg)
        self.assertIn('falta o "aviso"', self.erros())
        self.trocar('"area": "saude"', '"area": "saude", "aviso": "Conteúdo informativo."', cfg)
        self.trocar('Na dúvida, use menos.', 'O resultado é garantido.')
        self.assertIn('promessa não permitida', self.erros())

    def test_links(self):
        self.trocar('Na dúvida, use menos.', '[a](https://falsoexemplo.com.br/x) [b](post:nao-existe) [c](javascript:x)')
        e = self.erros()
        for x in ('não liberado', 'não existe', 'link estranho'):
            self.assertIn(x, e)

    def test_sem_fonte(self):
        self.trocar('fonte: fontes/corrente.txt\n', '')
        self.assertIn('falta "fonte"', self.erros())

    def test_formato_podcast(self):
        arq = os.path.join(self.tmp, 'ep.md')
        open(arq, 'w').write('---\ntitulo: "A: B"\nslug: ep\nimagem_destacada: https://i.ytimg.com/vi/AAAAAAAAAAA/maxresdefault.jpg\n---\n'
                             '[VÍDEO DO EPISÓDIO NO TOPO]\n\nTexto.\n\n<details>\n<summary>Ler a conversa</summary>\n\nOi.\n\n</details>\n\n[VÍDEO DO EPISÓDIO NO FIM]\n')
        p = Post(arq)
        self.assertEqual((p.titulo, p.partes(), p.rotulo_transcricao, p.video_no_fim, p.imagem),
                         ('A: B', ('Texto.', 'Oi.'), 'Ler a conversa', True, 'imagens/AAAAAAAAAAA.jpg'))

    # Site
    def site(self, previa=False, hoje=datetime.date(2026, 2, 1)):
        s = Site(self.pasta, os.path.join(self.tmp, 'site'), previa, hoje)
        s.montar()
        ler = lambda n: open(os.path.join(s.saida, n), encoding='utf-8').read()
        return s, ler

    def test_site_so_com_aprovado(self):
        s, ler = self.site()
        self.assertEqual(s.posts, [])
        self.aprovar()
        s, ler = self.site()
        h = ler(f'{SLUG}/index.html')
        self.assertIn('content="index,follow', h)
        self.assertNotIn('Prévia para aprovação', h)
        ld = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', h, re.S).group(1))
        self.assertEqual({x['@type'] for x in ld['@graph']}, {'BlogPosting', 'BreadcrumbList', 'VideoObject', 'FAQPage'})
        self.assertIn(SLUG, ler('sitemap.xml'))
        self.assertIn('Allow: /', ler('robots.txt'))
        # Mudou o texto depois do OK: sai do ar até novo OK.
        self.trocar('Na dúvida, use menos.', 'Na dúvida, use bem menos.')
        self.assertEqual(self.site()[0].posts, [])

    def test_site_respeita_a_data(self):
        self.aprovar()
        s, _ = self.site(hoje=datetime.date(2026, 1, 11))
        self.assertIn('agendado', s.fora[0][1])

    def test_previa_fora_do_google(self):
        _, ler = self.site(previa=True)
        self.assertIn('noindex', ler(f'{SLUG}/index.html'))
        self.assertIn('Disallow: /', ler('robots.txt'))

    def test_nao_apaga_pasta_alheia(self):
        d = os.path.join(self.tmp, 'site')
        os.makedirs(d)
        open(os.path.join(d, 'importante.txt'), 'w').close()
        with self.assertRaises(SystemExit):
            self.site()
        self.assertTrue(os.path.exists(os.path.join(d, 'importante.txt')))

    # WordPress
    def test_wp_sem_aprovacao_nao_envia(self):
        s = self.wp()
        _, saida = self.rodar('publicar.py', self.pasta)
        self.assertIn('sem aprovação', saida)
        self.assertEqual(s.pedidos, [])

    def test_wp_rascunho_e_sem_repetir(self):
        s = self.wp()
        self.aprovar()
        c, saida = self.rodar('publicar.py', self.pasta, '--simular')
        self.assertEqual((c, s.pedidos), (0, []), saida)
        c, saida = self.rodar('publicar.py', self.pasta, BLOG_WP_AUTH='u:s')
        self.assertIn('rascunho', saida)
        p = s.posts[0]
        self.assertEqual((p['status'], p['slug'], p['categories']), ('draft', SLUG, [7]))
        self.assertEqual(p['tags'][0], 3)
        self.assertEqual(len(p['tags']), 3)
        self.assertIn('wp:embed', p['content'])
        self.assertTrue(s.auth.startswith('Basic '))
        _, saida = self.rodar('publicar.py', self.pasta)
        self.assertIn('já existe', saida)
        self.assertEqual(len(s.posts), 1)

    def test_wp_agenda_no_horario_de_recife(self):
        s = self.wp()
        self.trocar('data: 2026-01-12', 'data: 2099-01-12')
        self.aprovar()
        self.rodar('publicar.py', self.pasta, '--agendar')
        self.assertEqual((s.posts[0]['status'], s.posts[0]['date_gmt']), ('future', '2099-01-12T12:00:00'))

    def test_wp_avisa_quando_o_site_muda_o_estado(self):
        self.wp(forcar='pending')
        self.aprovar()
        self.assertIn('ATENÇÃO', self.rodar('publicar.py', self.pasta)[1])

    def test_wp_categoria_inexistente(self):
        s = self.wp()
        self.trocar('categoria: Manutenção', 'categoria: Outra')
        self.aprovar()
        c, saida = self.rodar('publicar.py', self.pasta)
        self.assertEqual((c, s.posts), (1, []))
        self.assertIn('não existe no site', saida)


if __name__ == '__main__':
    unittest.main(warnings='ignore')
