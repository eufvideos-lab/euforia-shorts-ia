"""Medidor do PC para a Sala do Claude (Fábrica ao vivo).

Deixe rodando no PC do Henrique: a cada 10 segundos manda CPU, memória e os
programas que mais pesam (ffmpeg, Claude, Premiere...) para a Fábrica ao vivo.
Só números e nomes de programa; nada de arquivo, tela ou conversa.

Instalar uma vez:  pip install psutil
Rodar:             python medidor_pc.py      (ou clique duplo em medidor_pc.bat)
A senha vem da variável SHORTS_IA_TOKEN ou do arquivo .token na raiz do repositório.
"""
import json, os, socket, subprocess, sys, time

try:
    import psutil
except ImportError:
    print('Falta o psutil. Rode: pip install psutil')
    sys.exit(1)

BASE = os.environ.get('SHORTS_IA_N8N', 'https://n8n.grupoeuforia.tech/webhook').rstrip('/')
DESTINO = os.environ.get('SALA_CLAUDE_URL', BASE + '/shorts-ia-sala-claude')
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TOKEN = os.environ.get('SHORTS_IA_TOKEN') or (open(os.path.join(RAIZ, '.token')).read().strip() if os.path.exists(os.path.join(RAIZ, '.token')) else '')
ONDE = os.environ.get('SALA_PC_NOME', 'PC ' + socket.gethostname()[:16])
APELIDO = {'ffmpeg': 'ffmpeg', 'claude': 'Claude', 'python': 'Python', 'node': 'Node', 'adobe premiere pro': 'Premiere',
           'resolve': 'DaVinci', 'afterfx': 'After Effects', 'chrome': 'Chrome', 'msedge': 'Edge', 'obs64': 'OBS',
           'capcut': 'CapCut', 'photoshop': 'Photoshop', 'code': 'VS Code', 'euforia studio': 'Euforia Studio'}


def apelido(n):
    b = n.lower().replace('.exe', '')
    for k, v in APELIDO.items():
        if b.startswith(k):
            return v
    return None


def leitura():
    soma = {}
    for p in psutil.process_iter(['name', 'cpu_percent']):
        a = apelido(p.info.get('name') or '')
        if a:
            soma[a] = soma.get(a, 0) + (p.info.get('cpu_percent') or 0) / (psutil.cpu_count() or 1)
    top = sorted(soma.items(), key=lambda x: -x[1])[:4]
    return {'tipo': 'pc', 'sessao': 'pc', 'onde': ONDE, 'cpu': psutil.cpu_percent(interval=None),
            'ram': psutil.virtual_memory().percent, 'proc': ' '.join(f'{k}:{round(v)}' for k, v in top),
            'ts': int(time.time() * 1000)}


def enviar(ev):
    import urllib.request
    req = urllib.request.Request(DESTINO, data=json.dumps({'eventos': [ev]}).encode(), method='POST',
                                 headers={'Content-Type': 'application/json', 'x-token': TOKEN})
    urllib.request.urlopen(req, timeout=8).read()


if __name__ == '__main__':
    if not TOKEN:
        print('Sem senha: defina SHORTS_IA_TOKEN ou crie o arquivo .token na raiz do repositório.')
        sys.exit(1)
    psutil.cpu_percent(interval=None)
    for p in psutil.process_iter(['cpu_percent']):
        pass
    print(f'Medidor ligado ({ONDE}). Feche esta janela para parar.')
    while True:
        time.sleep(10)
        try:
            ev = leitura()
            enviar(ev)
            print(time.strftime('%H:%M:%S'), f"CPU {ev['cpu']:.0f}%  memória {ev['ram']:.0f}%  {ev['proc']}", flush=True)
        except Exception as e:
            print('falhou o envio, tento de novo:', str(e)[:80], flush=True)
