"""Sala do Claude: conta para a Fábrica ao vivo o que o Claude está fazendo agora.

Roda como gancho (hook) do Claude Code a cada passo. Manda só um rótulo curto
("Lendo TAREFA.md", "Renderizando vídeo"), nunca o conteúdo de arquivo, conversa ou comando.
Nunca trava o Claude: responde na hora e o envio vai num processo separado.
Desligar: variável SALA_CLAUDE=0.
"""
import json, os, re, shutil, socket, subprocess, sys, time

BASE = os.environ.get('SHORTS_IA_N8N', 'https://n8n.grupoeuforia.tech/webhook').rstrip('/')
DESTINO = os.environ.get('SALA_CLAUDE_URL', BASE + '/shorts-ia-sala-claude')


def nome(p):
    return os.path.basename(str(p or '').rstrip('/\\')) or 'arquivo'


def bash(cmd, desc):
    c = str(cmd or '')
    if re.search(r'\bffmpeg\b|montar\.py|produzir\.py|remotion|render', c):
        return 'render', desc or 'Renderizando vídeo'
    if re.match(r'\s*git\b', c):
        return 'git', desc or 'Guardando o trabalho no Git'
    if 'n8n' in c or 'ponte' in c:
        return 'n8n', desc or 'Falando com o n8n'
    if re.search(r'\bcurl\b|\bwget\b', c):
        return 'web', desc or 'Buscando algo na internet'
    m = re.search(r'([\w.-]+\.(?:py|js|mjs|sh))', c)
    return 'terminal', desc or ('Rodando ' + m.group(1) if m else 'Rodando um comando')


def passo(ev):
    h = ev.get('hook_event_name', '')
    if h == 'SessionStart':
        return 'pensando', 'Chegou na sala e está se organizando'
    if h == 'UserPromptSubmit':
        return 'conversando', 'Recebeu um pedido novo'
    if h == 'Stop':
        return 'dormindo', 'Terminou a rodada. Esperando o próximo pedido'
    if h == 'SubagentStop':
        return 'ajudante', 'O ajudante voltou com a resposta'
    t = ev.get('tool_name', '') or ''
    i = ev.get('tool_input') or {}
    if t in ('Read', 'NotebookRead'):
        return 'lendo', 'Lendo ' + nome(i.get('file_path') or i.get('notebook_path'))
    if t in ('Grep', 'Glob', 'LS'):
        return 'lendo', 'Procurando nos arquivos'
    if t in ('Edit', 'MultiEdit', 'Write', 'NotebookEdit'):
        return 'escrevendo', 'Escrevendo ' + nome(i.get('file_path') or i.get('notebook_path'))
    if t == 'Bash':
        return bash(i.get('command'), str(i.get('description') or '')[:80])
    if t in ('WebSearch', 'WebFetch'):
        return 'web', 'Pesquisando na internet'
    if t in ('Agent', 'Task'):
        return 'ajudante', 'Chamou um ajudante: ' + str(i.get('description') or 'tarefa')[:60]
    if t in ('TodoWrite', 'TaskCreate', 'TaskUpdate'):
        return 'pensando', 'Organizando a lista de tarefas'
    u = t.lower()
    if 'isabela_euforia' in u or 'whatsapp' in u:
        return 'whatsapp', 'Mandando mensagem' if 'enviar' in u else 'Lendo o WhatsApp e o Discord'
    if 'notion' in u:
        return 'notion', 'Mexendo no Notion'
    if 'google_drive' in u or 'google_docs' in u or 'google_sheets' in u or 'google_slides' in u:
        return 'drive', 'Mexendo no Google Drive'
    if 'n8n' in u:
        return 'n8n', 'Mexendo nas automações do n8n'
    if 'canva' in u or 'adobe' in u or 'figma' in u:
        return 'canva', 'Criando arte'
    if 'post_message' in u or 'request_decision' in u:
        return 'conversando', 'Falando com o Henrique'
    if 'memory' in u:
        return 'pensando', 'Anotando na memória'
    if 'artifact' in u or 'claude_docs' in u:
        return 'escrevendo', 'Montando uma página'
    if t.startswith('mcp__'):
        return 'pensando', 'Usando ' + t.split('__')[1].replace('_', ' ')
    return 'pensando', 'Pensando'


def maquina():
    """CPU e memória da máquina onde o Claude roda, sem instalar nada."""
    cpu = ram = None
    procs = []
    try:
        import psutil  # se existir, melhor
        cpu = psutil.cpu_percent(interval=0.2)
        ram = psutil.virtual_memory().percent
    except Exception:
        try:
            cpu = min(100.0, os.getloadavg()[0] / (os.cpu_count() or 1) * 100)
        except Exception:
            pass
        try:
            m = dict(l.split(':', 1) for l in open('/proc/meminfo'))
            tot, liv = int(m['MemTotal'].split()[0]), int(m['MemAvailable'].split()[0])
            ram = (tot - liv) / tot * 100
        except Exception:
            pass
    try:
        if shutil.which('ps'):
            out = subprocess.run(['ps', '-eo', 'comm='], capture_output=True, text=True, timeout=2).stdout.split()
            for p in ('ffmpeg', 'python3', 'node', 'chromium', 'whisper'):
                n = sum(1 for x in out if x.startswith(p))
                if n:
                    procs.append(f'{p}×{n}')
    except Exception:
        pass
    return cpu, ram, ' '.join(procs)


def enviar(corpo):
    tok = os.environ.get('SHORTS_IA_TOKEN', '')
    cab = ['-H', 'Content-Type: application/json'] + (['-H', 'x-token: ' + tok] if tok else [])
    if shutil.which('curl'):
        subprocess.run(['curl', '-sS', '-o', os.devnull, '--max-time', '6', '-X', 'POST'] + cab + ['--data-binary', '@-', DESTINO],
                       input=corpo.encode(), capture_output=True, timeout=10)
        return
    import urllib.request
    req = urllib.request.Request(DESTINO, data=corpo.encode(), method='POST', headers={'Content-Type': 'application/json', **({'x-token': tok} if tok else {})})
    urllib.request.urlopen(req, timeout=6).read()


def main():
    if os.environ.get('SALA_CLAUDE') == '0':
        return
    if len(sys.argv) > 1 and sys.argv[1] == '--enviar':
        try:
            enviar(sys.stdin.read())
        except Exception:
            pass
        return
    try:
        ev = json.loads(sys.stdin.read() or '{}')
    except Exception:
        ev = {}
    est, txt = passo(ev)
    cpu, ram, proc = maquina()
    onde = 'nuvem' if os.environ.get('CLAUDE_CODE_REMOTE') else 'PC ' + socket.gethostname()[:16]
    corpo = json.dumps({'eventos': [{'tipo': 'passo', 'sessao': str(ev.get('session_id', ''))[-12:], 'onde': onde,
                                     'est': est, 'txt': txt, 'cpu': cpu, 'ram': ram, 'proc': proc, 'ts': int(time.time() * 1000)}]})
    # manda num processo separado para o Claude não esperar a internet
    kw = {'start_new_session': True} if os.name != 'nt' else {'creationflags': 0x00000008}
    p = subprocess.Popen([sys.executable, os.path.abspath(__file__), '--enviar'], stdin=subprocess.PIPE,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **kw)
    p.stdin.write(corpo.encode())
    p.stdin.close()


if __name__ == '__main__':
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
