"""Gera src/arte/redes-dados.ts: símbolos das redes sociais do pacote simple-icons (arquivos em domínio público, CC0).
As marcas pertencem às empresas; usar só para indicar o perfil ou o canal na rede.
Uso: python3 ferramentas/redes.py pasta-com-svgs   (arquivos de simple-icons@11.14.0; deezer da 9.21.0, kwai = kuaishou da 9.21.0)"""
import json
import re
import sys

# arquivo, nome, cor oficial, cor do símbolo quando está sobre a cor oficial
REDES = [
    ('youtube', 'YouTube', '#FF0000', '#FFFFFF'), ('instagram', 'Instagram', 'deg:45:#FEC053:#F2203E:#B729A8:#5342D6', '#FFFFFF'),
    ('tiktok', 'TikTok', '#000000', '#FFFFFF'), ('whatsapp', 'WhatsApp', '#25D366', '#FFFFFF'), ('facebook', 'Facebook', '#0866FF', '#FFFFFF'),
    ('linkedin', 'LinkedIn', '#0A66C2', '#FFFFFF'), ('x', 'X', '#000000', '#FFFFFF'), ('threads', 'Threads', '#000000', '#FFFFFF'),
    ('kwai', 'Kwai', '#FF4906', '#FFFFFF'), ('telegram', 'Telegram', '#26A5E4', '#FFFFFF'), ('spotify', 'Spotify', '#1DB954', '#FFFFFF'),
    ('pinterest', 'Pinterest', '#BD081C', '#FFFFFF'), ('youtubeshorts', 'YouTube Shorts', '#FF0000', '#FFFFFF'),
    ('youtubemusic', 'YouTube Music', '#FF0000', '#FFFFFF'), ('messenger', 'Messenger', '#00B2FF', '#FFFFFF'),
    ('snapchat', 'Snapchat', '#FFFC00', '#050505'), ('discord', 'Discord', '#5865F2', '#FFFFFF'), ('twitch', 'Twitch', '#9146FF', '#FFFFFF'),
    ('kick', 'Kick', '#53FC19', '#050505'), ('applepodcasts', 'Apple Podcasts', '#9933CC', '#FFFFFF'), ('applemusic', 'Apple Music', '#FA243C', '#FFFFFF'),
    ('amazonmusic', 'Amazon Music', '#46C3D0', '#FFFFFF'), ('deezer', 'Deezer', '#A238FF', '#FFFFFF'), ('soundcloud', 'SoundCloud', '#FF3300', '#FFFFFF'),
    ('google', 'Google', '#4285F4', '#FFFFFF'), ('gmail', 'Gmail', '#EA4335', '#FFFFFF'), ('googlemaps', 'Google Maps', '#4285F4', '#FFFFFF'),
    ('reddit', 'Reddit', '#FF4500', '#FFFFFF'), ('bluesky', 'Bluesky', '#0285FF', '#FFFFFF'), ('substack', 'Substack', '#FF6719', '#FFFFFF'),
    ('medium', 'Medium', '#000000', '#FFFFFF'), ('linktree', 'Linktree', '#43E55E', '#050505'), ('vimeo', 'Vimeo', '#1AB7EA', '#FFFFFF'),
    ('behance', 'Behance', '#1769FF', '#FFFFFF'), ('tumblr', 'Tumblr', '#36465D', '#FFFFFF'), ('github', 'GitHub', '#181717', '#FFFFFF'),
    ('twitter', 'Twitter (passarinho)', '#1D9BF0', '#FFFFFF'),
]
saida = []
for arq, nome, cor, simb in REDES:
    svg = open(f'{sys.argv[1]}/{arq}.svg').read()
    assert 'viewBox="0 0 24 24"' in svg, arq
    d = re.findall(r'<path d="([^"]+)"', svg)
    assert len(d) == 1, arq
    saida.append([arq, nome, cor, simb, d[0]])
with open('src/arte/redes-dados.ts', 'w') as a:
    a.write('// Gerado por ferramentas/redes.py a partir do simple-icons (CC0). [id, nome, cor oficial, cor do símbolo, desenho em 24x24].\n')
    a.write('export const REDES: [string, string, string, string, string][] = ' + json.dumps(saida, ensure_ascii=False).replace('], [', '],\n  [') + ';\n')
