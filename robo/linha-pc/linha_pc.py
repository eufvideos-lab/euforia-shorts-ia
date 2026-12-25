# -*- coding: utf-8 -*-
"""
Linha do PC (agente da "Linha da diretoria").

Roda escondido no PC do Henrique e, a cada ~10 s, manda ao n8n um retrato do que o PC está fazendo:
- a sessão do Claude Code que monta os pacotes (o que ela acabou de fazer, em frases curtas);
- os programas pesados abertos (ffmpeg, whisper, scripts das máquinas) e para qual cliente;
- o robô do YouTube (fila, o que está enviando, o que acabou de agendar);
- CPU, memória, placa de vídeo e bateria.

Não manda comando, saída de comando, senha nem conteúdo de arquivo: só a descrição curta de cada passo,
o nome do cliente e o tipo de peça. Nada aqui muda o trabalho do PC; o agente só observa.
Também segura o PC acordado (sem suspender) enquanto houver trabalho rodando.

Uso:
  pythonw linha_pc.py            (roda para sempre, sem janela)
  python  linha_pc.py --teste    (monta 1 retrato, mostra na tela e não envia)
  python  linha_pc.py --uma      (monta e envia 1 retrato)
Config: %LOCALAPPDATA%\\EuforiaLinhaPC\\config.json  {"url": "...", "token": "...", ...}
"""
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
import urllib.request
from datetime import datetime, timedelta

VERSAO = "1.2.1"
WIN = os.name == "nt"
BASE = os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"), "EuforiaLinhaPC")
CONFIG = os.path.join(BASE, "config.json")
ESTADO = os.path.join(BASE, "estado-local.json")
LOG = os.path.join(BASE, "linha-pc.log")

PADRAO = {
    "url": "",
    "token": "",
    "intervalo": 10,
    "clientes": r"G:\Drives compartilhados\EUFORIA MEDIA\CLIENTES",
    "robo": r"G:\Drives compartilhados\EUFORIA MEDIA\00 - SHORTS IA (MÁQUINA)\ROBO",
    "claude": [os.path.join(os.path.expanduser("~"), ".claude", "projects")],
    "segurar_acordado": True,
    "telas": True,            # tela real: foto pequena da janela do robô no YouTube Studio (nunca a do terminal)
    "detalhe": True,          # visão detalhada: trecho, quadro real (pequeno) e onda do áudio do que está sendo cortado
    "ffmpeg": "ffmpeg",
    "ffprobe": "ffprobe",
}

try:
    import psutil  # opcional: deixa tudo mais leve
except Exception:  # noqa
    psutil = None

PROIBIDO = re.compile(r"parcel|contrat|pagament|r\$|valor|jur[ií]dic|advogad|rescis|financ|boleto|\bpix\b|d[ií]vida|"
                      r"procon|processo judicial|reclame aqui|fatura|senha|password|token|webhook|api[_ ]?key|secret", re.I)
URL = re.compile(r"https?://\S+")

# ---------------------------------------------------------------- utilidades

def log(msg):
    try:
        os.makedirs(BASE, exist_ok=True)
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(datetime.now().strftime("%d/%m %H:%M:%S ") + str(msg) + "\n")
        if os.path.getsize(LOG) > 2_000_000:
            os.replace(LOG, LOG + ".1")
    except Exception:
        pass


def sem_acento(s):
    return "".join(c for c in unicodedata.normalize("NFD", str(s or "")) if unicodedata.category(c) != "Mn").lower()


def limpo(s, n=160):
    s = URL.sub(lambda m: m.group(0) if re.match(r"https://(youtu\.be|www\.youtube\.com)/", m.group(0)) else "", str(s or ""))
    s = re.sub(r"\s+", " ", s).strip()
    if PROIBIDO.search(s):
        return ""
    return s[:n]


def agora_iso():
    return datetime.now().astimezone().isoformat(timespec="seconds")


def ler_json(caminho, padrao):
    try:
        with open(caminho, "r", encoding="utf-8-sig") as f:
            return json.load(f)
    except Exception:
        return padrao


def gravar_json(caminho, dados):
    try:
        os.makedirs(os.path.dirname(caminho), exist_ok=True)
        tmp = caminho + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(dados, f, ensure_ascii=False)
        os.replace(tmp, caminho)
    except Exception as e:
        log("gravar " + caminho + ": " + str(e))


# ---------------------------------------------------------------- estações da linha

ESTACOES = [
    # id, palavras (em texto sem acento)
    ("robo", r"robo|studio|youtube|agend|publica|upload|\bfila\b|nao listado|programa"),
    ("juiz", r"juiz|checklist|conferi|confere|revis|aprova|qualidade|ffprobe|assist"),
    ("transcricao", r"whisper|transcri|\.srt\b|audio|fala|voz"),
    ("legenda", r"legend|\.ass\b|subtitles|caption"),
    ("capa", r"thumb|capa|banner|\.png\b|\.jpg\b|screenshot|foto|imagem"),
    ("carrossel", r"carross|story|stories|instagram|\big\b|reels?\b|texto"),
    ("corte", r"ffmpeg|render|cort|short|montar|emend|recort|video|longo|edicao|edita|bruto|\.mp4\b"),
    ("cards", r"notion|card|grade|\bobs\b|slot|planilha|tabela"),
]


def estacao_de(*textos):
    t = sem_acento(" ".join(str(x or "") for x in textos))
    for eid, pad in ESTACOES:
        if re.search(pad, t):
            return eid
    return "outro"


# ---------------------------------------------------------------- clientes

class Clientes:
    def __init__(self, pasta):
        self.pasta = pasta
        self.lista = []  # (display, chaves completas, primeiro nome)
        self.lido = 0

    def carregar(self):
        if time.time() - self.lido < 1800:
            return
        self.lido = time.time()
        nomes = []
        try:
            for n in os.listdir(self.pasta):
                m = re.match(r"^\s*\d+\s*-\s*(.+?)\s*$", n)
                if m and not re.search(r"euforia|teste|modelo|_antigo|arquivo morto", sem_acento(m.group(1))):
                    nomes.append(m.group(1))
        except Exception:
            pass
        extra = ["Além do CNPJ", "Nova Acrópole", "Dr Gustavo", "AproximaCast"]
        lista = []
        for n in nomes + extra:
            disp = " ".join(p.capitalize() if p.lower() not in ("da", "de", "do", "das", "dos", "e") else p.lower()
                            for p in re.split(r"\s+", n.strip()))
            chave = sem_acento(n)
            primeiro = chave.split(" ")[0]
            lista.append((disp, chave, primeiro))
        if lista:
            self.lista = lista

    def achar(self, *textos):
        t = sem_acento(" ".join(str(x or "") for x in textos))
        if not t:
            return ""
        m = re.search(r"clientes[\\/]+\d+\s*-\s*([^\\/]+)", t)
        if m:
            alvo = m.group(1).strip()
            for disp, chave, _ in self.lista:
                if chave == alvo:
                    return disp
            return alvo.title()
        for disp, chave, _ in self.lista:
            if len(chave) >= 5 and chave in t:
                return disp
        achados = {}
        for disp, chave, primeiro in self.lista:
            if len(primeiro) >= 4 and re.search(r"\b" + re.escape(primeiro) + r"\b", t):
                achados.setdefault(primeiro, []).append(disp)
        for primeiro, ds in achados.items():
            if len(ds) == 1:
                return ds[0]
        return ""


# ---------------------------------------------------------------- sistema e processos

def processos():
    """[(nome, linha de comando, cpu%)]"""
    out = []
    if psutil:
        for p in psutil.process_iter(["name", "cmdline"]):
            try:
                cmd = subprocess.list2cmdline(p.info.get("cmdline") or [])
                out.append((p.info.get("name") or "", cmd))
            except Exception:
                pass
        return out
    if WIN:
        try:
            ps = ("Get-CimInstance Win32_Process -Filter \"Name like '%ffmpeg%' or Name like '%python%' or Name like '%node%' "
                  "or Name like '%chrome%' or Name like '%whisper%' or Name like '%claude%'\" | "
                  "Select-Object Name,CommandLine | ConvertTo-Json -Compress")
            r = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True, timeout=20,
                               creationflags=0x08000000)
            dados = json.loads(r.stdout or "[]")
            if isinstance(dados, dict):
                dados = [dados]
            for d in dados:
                out.append((d.get("Name") or "", d.get("CommandLine") or ""))
        except Exception as e:
            log("processos: " + str(e))
    else:
        try:
            r = subprocess.run(["ps", "-eo", "comm=,args="], capture_output=True, text=True, timeout=10)
            for l in r.stdout.splitlines():
                p = l.strip().split(None, 1)
                if p:
                    out.append((p[0], p[1] if len(p) > 1 else ""))
        except Exception:
            pass
    return out


_cpu_ps = {"t": 0, "v": None}


def sistema():
    s = {"cpu": None, "ram": None, "gpu": None, "gpu_temp": None, "bateria": None, "tomada": None, "ligado_h": None}
    if psutil:
        try:
            s["cpu"] = round(psutil.cpu_percent(interval=0.5))
            s["ram"] = round(psutil.virtual_memory().percent)
            s["ligado_h"] = round((time.time() - psutil.boot_time()) / 3600, 1)
            b = psutil.sensors_battery()
            if b:
                s["bateria"], s["tomada"] = round(b.percent), bool(b.power_plugged)
        except Exception:
            pass
    elif WIN and time.time() - _cpu_ps["t"] > 25:
        try:
            ps = ("$c=(Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average;"
                  "$o=Get-CimInstance Win32_OperatingSystem;"
                  "@{cpu=$c;ram=[math]::Round(100-($o.FreePhysicalMemory/$o.TotalVisibleMemorySize*100));"
                  "up=[math]::Round(((Get-Date)-$o.LastBootUpTime).TotalHours,1)} | ConvertTo-Json -Compress")
            r = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True, timeout=20,
                               creationflags=0x08000000)
            d = json.loads(r.stdout or "{}")
            _cpu_ps["v"] = {"cpu": d.get("cpu"), "ram": d.get("ram"), "ligado_h": d.get("up")}
            _cpu_ps["t"] = time.time()
        except Exception:
            pass
    if _cpu_ps["v"] and not psutil:
        s.update(_cpu_ps["v"])
    try:
        r = subprocess.run(["nvidia-smi", "--query-gpu=utilization.gpu,temperature.gpu", "--format=csv,noheader,nounits"],
                           capture_output=True, text=True, timeout=5, creationflags=0x08000000 if WIN else 0)
        if r.returncode == 0 and r.stdout.strip():
            g, t = [x.strip() for x in r.stdout.strip().splitlines()[0].split(",")[:2]]
            s["gpu"], s["gpu_temp"] = int(float(g)), int(float(t))
    except Exception:
        pass
    return s


def tipo_peca(caminho):
    t = sem_acento(caminho)
    if re.search(r"carross", t):
        return "carrossel"
    if re.search(r"story", t):
        return "story"
    if re.search(r"thumb", t):
        return "thumb"
    if re.search(r"capa", t):
        return "capa"
    if t.endswith((".png", ".jpg", ".jpeg", ".webp")):
        return "imagem"
    if re.search(r"short|reels?|corte", t):
        return "short"
    if t.endswith((".mp4", ".mov", ".mkv")):
        return "longo"
    if t.endswith((".srt", ".ass", ".vtt")):
        return "legenda"
    if t.endswith((".wav", ".mp3", ".m4a")):
        return "audio"
    return "arquivo"


def saida_ffmpeg(cmd):
    """caminho de saída de um ffmpeg (último argumento que não é opção)."""
    partes = re.findall(r'"[^"]*"|\S+', cmd)
    partes = [p.strip('"') for p in partes]
    for p in reversed(partes):
        if not p.startswith("-") and re.search(r"\.(mp4|mov|mkv|png|jpg|jpeg|webp|wav|mp3|m4a|srt|ass)$", p, re.I):
            return p
    return ""


def trabalhos(procs, clientes):
    """Programas pesados abertos agora."""
    lista = []
    robo_aberto = False
    claude_aberto = False
    for nome, cmd in procs:
        n = (nome or "").lower()
        c = cmd or ""
        cl = c.lower()
        if "euforiarobo" in cl or "euforia robô" in cl or "euforia robo" in cl:
            robo_aberto = True
            continue
        if n.startswith("claude") or "claude-code" in cl or "@anthropic-ai" in cl:
            claude_aberto = True
        if n.startswith("ffmpeg"):
            out = saida_ffmpeg(c)
            est = "legenda" if ("subtitles=" in cl or ".ass" in cl) else ("capa" if re.search(r"\.(png|jpg|jpeg|webp)$", out, re.I)
                                                                          else "transcricao" if re.search(r"\.(wav|mp3|m4a)$", out, re.I) else "corte")
            lista.append({"prog": "ffmpeg", "estacao": est, "cliente": clientes.achar(c), "peca": tipo_peca(out),
                          "arquivo": os.path.basename(out)[:80], "_saida": out, "_cmd": c})
        elif "whisper" in n or "whisper" in cl:
            lista.append({"prog": "whisper", "estacao": "transcricao", "cliente": clientes.achar(c), "peca": "transcrição",
                          "arquivo": "", "_cmd": c})
        elif n.startswith(("python", "pythonw", "node")):
            m = re.search(r"([\w\-]+)\.(py|js|mjs)\b", c)
            script = m.group(1) if m else ""
            if not script or script in ("linha_pc",) or "electron" in cl or "npm-cli" in cl or "claude" in cl or \
                    script in ("main", "index", "cli") and "remotion" not in cl:
                continue
            lista.append({"prog": script[:40], "estacao": estacao_de(script, c), "cliente": clientes.achar(c),
                          "peca": "", "arquivo": ""})
    return lista, robo_aberto, claude_aberto



# ---------------------------------------------------------------- visão detalhada (o que está sendo cortado)

def segundos(v):
    try:
        v = str(v).strip()
        if ":" in v:
            p = [float(x) for x in v.split(":")]
            while len(p) < 3:
                p.insert(0, 0.0)
            return p[0] * 3600 + p[1] * 60 + p[2]
        return float(v)
    except Exception:
        return None


def args_ffmpeg(cmd):
    """(entrada, ss, duracao) do primeiro -i de um ffmpeg."""
    partes = [p.strip('"') for p in re.findall(r'"[^"]*"|\S+', cmd or "")]
    entrada, ss, t, to = "", None, None, None
    for i, p in enumerate(partes[:-1]):
        nx = partes[i + 1]
        if p == "-i" and not entrada:
            entrada = nx
        elif p == "-ss" and ss is None:
            ss = segundos(nx)
        elif p == "-t" and t is None:
            t = segundos(nx)
        elif p == "-to" and to is None:
            to = segundos(nx)
    if t is None and to is not None:
        t = max(0.0, to - (ss or 0.0))
    return entrada, ss, t


class Detalhe:
    def __init__(self, cfg):
        self.cfg = cfg
        self.dur = {}
        self.onda = {}
        self.quadro = {}
        self.visto = {}

    def _run(self, args, timeout=20, binario=False):
        try:
            r = subprocess.run(args, capture_output=True, timeout=timeout, creationflags=0x08000000 if WIN else 0)
            return r.stdout if binario else r.stdout.decode("utf-8", "ignore")
        except Exception:
            return b"" if binario else ""

    def duracao(self, arq):
        if arq not in self.dur:
            out = self._run([self.cfg["ffprobe"], "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", arq])
            self.dur[arq] = segundos(out.strip().splitlines()[0]) if out.strip() else None
        return self.dur[arq]

    def envelope(self, arq, ini=None, dur=None, barras=120):
        """onda do áudio (0-100) em barras; só uma vez por arquivo/trecho."""
        k = (arq, ini, dur)
        if k in self.onda:
            return self.onda[k]
        args = [self.cfg["ffmpeg"], "-v", "error"]
        if ini:
            args += ["-ss", str(ini)]
        if dur:
            args += ["-t", str(min(dur, 7200))]
        args += ["-i", arq, "-vn", "-ac", "1", "-ar", "100", "-f", "s16le", "-"]
        bruto = self._run(args, timeout=60, binario=True)
        vals = []
        try:
            import array
            a = array.array("h")
            a.frombytes(bruto[: len(bruto) // 2 * 2])
            n = len(a)
            if n >= barras:
                passo = n // barras
                for i in range(barras):
                    bloco = a[i * passo:(i + 1) * passo]
                    vals.append(sum(abs(x) for x in bloco) / len(bloco) if bloco else 0)
                ref = sorted(vals)[int(len(vals) * 0.95)] or 1
                vals = [min(100, round(v * 100 / ref)) for v in vals]
        except Exception:
            vals = []
        self.onda[k] = vals
        if len(self.onda) > 30:
            self.onda.pop(next(iter(self.onda)))
        return vals

    def foto(self, arq, em):
        """1 quadro pequeno (JPEG 224 px) do vídeo no segundo 'em', no máximo a cada 15 s por arquivo."""
        k = arq
        agora = time.time()
        if k in self.quadro and agora - self.quadro[k][0] < 15:
            return self.quadro[k][1]
        if not re.search(r"\.(mp4|mov|mkv|webm|avi)$", arq, re.I):
            return ""
        img = self._run([self.cfg["ffmpeg"], "-v", "error", "-ss", str(max(0, em or 0)), "-i", arq, "-frames:v", "1",
                         "-vf", "scale=224:-2", "-q:v", "7", "-f", "image2pipe", "-vcodec", "mjpeg", "-"], timeout=15, binario=True)
        uri = ""
        if img and len(img) < 60000:
            import base64
            uri = "data:image/jpeg;base64," + base64.b64encode(img).decode()
        self.quadro[k] = (agora, uri)
        return uri

    def montar(self, trab, robo_passos, robo_fazendo):
        if not self.cfg.get("detalhe"):
            return None
        t = next((x for x in trab if x["prog"] == "ffmpeg" and x["estacao"] in ("corte", "legenda", "transcricao")), None) or \
            next((x for x in trab if x["prog"] == "whisper"), None)
        if t:
            entrada, ss, dur = args_ffmpeg(t.get("_cmd", ""))
            if t["prog"] == "whisper":
                m = re.search(r'"([^"]+\.(?:wav|mp3|m4a|mp4|mov))"|(\S+\.(?:wav|mp3|m4a|mp4|mov))', t.get("_cmd", ""), re.I)
                entrada = (m.group(1) or m.group(2)) if m else ""
            if not entrada or not os.path.exists(entrada):
                return {"tipo": t["estacao"], "cliente": t["cliente"], "saida": t.get("arquivo", "")}
            chave = (t.get("_saida") or entrada)
            desde = self.visto.setdefault(chave, time.time())
            if len(self.visto) > 50:
                self.visto.pop(next(iter(self.visto)))
            total = self.duracao(entrada)
            ini = ss or 0.0
            fim = ini + dur if dur else total
            mb = None
            try:
                if t.get("_saida") and os.path.exists(t["_saida"]):
                    mb = round(os.path.getsize(t["_saida"]) / 1048576, 1)
            except Exception:
                pass
            decorrido = time.time() - desde
            # onda do arquivo inteiro só se for curto (até 45 min); senão, só do trecho
            onda = self.envelope(entrada) if (total or 0) <= 2700 else self.envelope(entrada, ini, (fim or ini + 60) - ini)
            em = ini + ((decorrido * 2) % max(1.0, (fim or ini + 60) - ini))
            return {"tipo": t["estacao"], "cliente": t["cliente"], "fonte": os.path.basename(entrada)[:80],
                    "total": total, "ini": ini, "fim": fim, "onda_trecho": (total or 0) > 2700,
                    "saida": t.get("arquivo", ""), "mb": mb, "decorrido": round(decorrido), "onda": onda,
                    "quadro": self.foto(entrada, em), "quadro_em": round(em, 1)}
        if robo_fazendo or robo_passos:
            return {"tipo": "robo", "cliente": (robo_fazendo or {}).get("cliente", ""),
                    "titulo": (robo_fazendo or {}).get("titulo", ""), "passos": robo_passos[-18:]}
        return None

# ---------------------------------------------------------------- robô do YouTube

class Robo:
    def __init__(self, pasta):
        self.pasta = pasta
        self.pos_log = None
        self.passos = []  # passos do pedido atual (visão detalhada)

    def olhar(self):
        r = {"fila": None, "fazendo": None, "aberto": None}
        try:
            r["fila"] = len([f for f in os.listdir(os.path.join(self.pasta, "fila")) if f.endswith(".json")])
        except Exception:
            pass
        try:
            fz = [f for f in os.listdir(os.path.join(self.pasta, "fazendo")) if f.endswith(".json")]
            if fz:
                p = ler_json(os.path.join(self.pasta, "fazendo", fz[0]), {})
                r["fazendo"] = {"cliente": limpo(p.get("cliente"), 60), "tipo": p.get("tipo", ""),
                                "titulo": limpo(p.get("titulo"), 110), "visibilidade": p.get("visibilidade", ""),
                                "quando": p.get("quando", "")}
        except Exception:
            pass
        return r

    def novas_linhas(self):
        """Só o que importa do robo.log: começou (▶), terminou (✔) e erro (✖/erro). [(ts, texto, ok, erro, pedido)]"""
        caminho = os.path.join(self.pasta, "robo.log")
        out = []
        try:
            tam = os.path.getsize(caminho)
            if self.pos_log is None or tam < self.pos_log:
                self.pos_log = max(0, tam - 6000)
            if tam > self.pos_log:
                with open(caminho, "rb") as f:
                    f.seek(self.pos_log)
                    bruto = f.read(min(tam - self.pos_log, 200_000))
                self.pos_log = tam
                for l in bruto.decode("utf-8", "ignore").splitlines():
                    l = l.strip()
                    ts = agora_iso()
                    m = re.match(r"^(\d{2})/(\d{2})/(\d{4}),?\s+(\d{2}):(\d{2}):(\d{2})\s*", l)
                    if m:
                        d, mo, a, h, mi, se = m.groups()
                        try:
                            ts = datetime(int(a), int(mo), int(d), int(h), int(mi), int(se)).astimezone().isoformat(timespec="seconds")
                        except Exception:
                            pass
                        l = l[m.end():]
                    l = l.lstrip("·- ").strip()
                    if l.startswith("▶"):
                        self.passos = []
                    t = limpo(l, 90)
                    if t:
                        self.passos.append({"ts": ts, "t": t})
                        self.passos = self.passos[-18:]
                    ok = l.startswith("✔")
                    erro = l.startswith(("✖", "✘", "❌")) or bool(re.match(r"(erro|falh)", sem_acento(l)))
                    comeco = l.startswith("▶")
                    if not (ok or erro or comeco):
                        continue
                    m2 = re.search(r"([a-z0-9]+(?:-[a-z0-9]+){2,})", l)
                    ped = m2.group(1) if m2 else ""
                    out.append((ts, l, ok, erro, comeco, ped))
        except Exception:
            pass
        return out[-30:]


# ---------------------------------------------------------------- sessão do Claude Code

FERRAMENTAS = {
    "Read": None, "Grep": None, "Glob": None, "LS": None, "TodoWrite": None, "NotebookRead": None,
}


def resumo_ferramenta(nome, entrada):
    """Frase curta do passo (sem comando nem conteúdo)."""
    entrada = entrada or {}
    if nome in FERRAMENTAS:
        return None, ""
    if nome == "Bash" or nome == "PowerShell":
        d = entrada.get("description") or ""
        return limpo(d, 140) or "Rodando um script", entrada.get("command", "")
    if nome in ("Write", "Edit", "MultiEdit"):
        f = os.path.basename(entrada.get("file_path", "") or "")
        return ("Escrevendo " if nome == "Write" else "Ajustando ") + (limpo(f, 80) or "um arquivo"), entrada.get("file_path", "")
    if nome in ("Task", "Agent"):
        return limpo("Ajudante: " + (entrada.get("description") or ""), 120), ""
    if nome.startswith("mcp__"):
        partes = nome.split("__")
        serv = sem_acento(partes[1] if len(partes) > 1 else "")
        acao = partes[-1].replace("-", " ").replace("_", " ")
        if "notion" in serv:
            return "Atualizando o Notion (" + acao.replace("notion ", "") + ")", ""
        if "n8n" in serv:
            return "Mexendo no n8n (" + acao + ")", ""
        if "drive" in serv:
            return "Mexendo no Drive (" + acao + ")", ""
        if "canva" in serv:
            return "Mexendo no Canva (" + acao + ")", ""
        if "hearth" in serv or "remote" in serv:
            return None, ""
        return limpo("Usando " + partes[1] + " (" + acao + ")", 100), ""
    return limpo("Usando " + nome, 80), ""


class Sessao:
    def __init__(self, pastas):
        self.pastas = pastas if isinstance(pastas, list) else [pastas]
        self.arq = None
        self.pos = 0
        self.pendentes = {}  # id -> (ts, texto)
        self.modelo = ""
        self.fala = ""
        self.fala_ts = ""
        self.ultimo_ts = None

    def achar_arquivo(self):
        melhor, mt = None, 0
        for base in self.pastas:
            if not base or not os.path.isdir(base):
                continue
            for raiz, _, arqs in os.walk(base):
                if raiz[len(base):].count(os.sep) > 2:
                    continue
                for a in arqs:
                    if a.endswith(".jsonl"):
                        p = os.path.join(raiz, a)
                        try:
                            m = os.path.getmtime(p)
                        except Exception:
                            continue
                        if m > mt:
                            melhor, mt = p, m
        if melhor and time.time() - mt < 6 * 3600:
            return melhor
        return None

    def novidades(self, clientes):
        eventos = []
        arq = self.achar_arquivo()
        if not arq:
            return eventos
        if arq != self.arq:
            self.arq = arq
            self.pendentes = {}
            self.pos = max(0, os.path.getsize(arq) - 400_000)  # começa pelo fim (últimos passos)
        try:
            tam = os.path.getsize(arq)
            if tam < self.pos:
                self.pos = 0
            if tam == self.pos:
                return eventos
            with open(arq, "rb") as f:
                f.seek(self.pos)
                bruto = f.read(min(tam - self.pos, 3_000_000))
            corte = bruto.rfind(b"\n")
            if corte < 0:
                return eventos
            self.pos += corte + 1
            linhas = bruto[:corte].decode("utf-8", "ignore").splitlines()
        except Exception as e:
            log("sessão: " + str(e))
            return eventos
        for l in linhas:
            try:
                o = json.loads(l)
            except Exception:
                continue
            ts = o.get("timestamp") or agora_iso()
            msg = o.get("message") or {}
            conteudo = msg.get("content")
            if o.get("type") == "assistant" and isinstance(conteudo, list):
                if msg.get("model"):
                    self.modelo = msg["model"]
                for c in conteudo:
                    if c.get("type") == "tool_use":
                        texto, extra = resumo_ferramenta(c.get("name", ""), c.get("input"))
                        self.ultimo_ts = ts
                        if texto is None:
                            continue
                        cli = clientes.achar(texto, extra)
                        est = estacao_de(texto, extra, c.get("name", ""))
                        self.pendentes[c.get("id")] = (ts, texto)
                        eventos.append({"ts": ts, "fonte": "nucleo", "estacao": est, "cliente": cli, "texto": texto,
                                        "id": c.get("id", "")[-10:]})
                    elif c.get("type") == "text":
                        t = limpo((c.get("text") or "").split("\n")[0], 180)
                        if t:
                            self.fala, self.fala_ts = t, ts
                            self.ultimo_ts = ts
            elif o.get("type") == "user" and isinstance(conteudo, list):
                for c in conteudo:
                    if c.get("type") == "tool_result":
                        self.pendentes.pop(c.get("tool_use_id"), None)
                        if c.get("is_error"):
                            eventos.append({"ts": ts, "fonte": "nucleo", "estacao": "", "cliente": "", "texto": "",
                                            "erro_de": (c.get("tool_use_id") or "")[-10:]})
        return eventos

    def esperando_ha(self):
        """segundos desde o passo mais antigo sem resposta (pode ser pedido de permissão ou um comando longo)."""
        if not self.pendentes:
            return 0
        try:
            t0 = min(datetime.fromisoformat(ts.replace("Z", "+00:00")) for ts, _ in self.pendentes.values())
            return (datetime.now().astimezone() - t0).total_seconds()
        except Exception:
            return 0


def nome_modelo(m):
    # a tela nunca mostra o nome do modelo: só o "modo" do Núcleo
    m = (m or "").lower()
    for k, v in (("fable", "potência máxima"), ("opus", "potência máxima"), ("sonnet", "modo turbo"), ("haiku", "modo leve")):
        if k in m:
            return v
    return ""


# a tela é pública: nada de nomes de fornecedor, modelo ou ferramenta
DISCRETO = [
    (r"(?i)\bclaude[ -]?code\b", "Núcleo"), (r"(?i)\bclaude\b", "Núcleo"), (r"(?i)\banthropic\b", ""),
    (r"(?i)\b(opus|sonnet|haiku|fable)( ?\d+([.-]\d+)?)?\b", "Núcleo"),
    (r"(?i)\bfaster[-_ ]?whisper\b|\bwhisper\b", "transcritor"),
    (r"(?i)\bff(mpeg|probe)(\.exe)?\b", "editor"), (r"(?i)\bpythonw?(\.exe)?\b", "script"),
    (r"(?i)\bn8n\b", "servidor"), (r"(?i)\bplaywright\b|\bpuppeteer\b", "navegador"),
    (r"(?i)\bnode(\.exe|js)?\b", "script"), (r"(?i)\bnpm\b", "script"),
]


def discreto(o):
    if isinstance(o, str):
        if o.startswith("data:") or len(o) > 400:
            return o
        for a, b in DISCRETO:
            o = re.sub(a, b, o)
        return re.sub(r"Núcleo( Núcleo)+", "Núcleo", o)
    if isinstance(o, list):
        return [discreto(x) for x in o]
    if isinstance(o, dict):
        return {k: discreto(v) for k, v in o.items()}
    return o


# ---------------------------------------------------------------- segurar acordado (Windows)

def segurar_acordado(sim):
    if not WIN:
        return
    try:
        import ctypes
        ES_CONTINUOUS, ES_SYSTEM_REQUIRED = 0x80000000, 0x00000001
        ctypes.windll.kernel32.SetThreadExecutionState(ES_CONTINUOUS | (ES_SYSTEM_REQUIRED if sim else 0))
    except Exception:
        pass


# ---------------------------------------------------------------- tela real (janela do robô no Studio)

TELA_QUER = re.compile(r"youtube[^|]{0,20}studio|studio\.youtube", re.I)
TELA_NUNCA = re.compile(r"claude|anthropic|terminal|powershell|cmd\.exe|gmail|senha|password|login|entrar|monetiza|receita|revenue|analytics|ganhos|pagamento|banco|whatsapp|notion|n8n|painel do canal|dashboard|an[aá]lise", re.I)


class Telas:
    """Tira uma foto pequena (JPEG ~640 px) da janela do Chrome que está no YouTube Studio.
    Usa PrintWindow (não mexe no robô nem no Chrome) e o ffmpeg para comprimir. Só janelas cujo título
    bate com TELA_QUER e não bate com TELA_NUNCA. Nada é gravado em disco."""

    def __init__(self, cfg):
        self.cfg = cfg
        self.ult = 0
        self.cache = None

    def _janelas(self):
        import ctypes
        from ctypes import wintypes
        u = ctypes.windll.user32
        achadas = []
        CB = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)

        u.IsWindowVisible.argtypes = u.IsIconic.argtypes = u.GetWindowTextLengthW.argtypes = [wintypes.HWND]
        u.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]

        def cb(h, _):
            if u.IsWindowVisible(h) and not u.IsIconic(h):
                n = u.GetWindowTextLengthW(h)
                if n:
                    buf = ctypes.create_unicode_buffer(n + 1)
                    u.GetWindowTextW(h, buf, n + 1)
                    achadas.append((h, buf.value))
            return True
        u.EnumWindows(CB(cb), 0)
        return achadas

    def _foto(self, h):
        import ctypes
        from ctypes import wintypes
        u, g = ctypes.windll.user32, ctypes.windll.gdi32
        H = ctypes.c_void_p
        u.GetWindowDC.restype, u.GetWindowDC.argtypes = H, [H]
        u.ReleaseDC.argtypes = [H, H]
        u.GetWindowRect.argtypes = [H, ctypes.POINTER(wintypes.RECT)]
        u.PrintWindow.argtypes = [H, H, wintypes.UINT]
        g.CreateCompatibleDC.restype, g.CreateCompatibleDC.argtypes = H, [H]
        g.CreateCompatibleBitmap.restype, g.CreateCompatibleBitmap.argtypes = H, [H, ctypes.c_int, ctypes.c_int]
        g.SelectObject.restype, g.SelectObject.argtypes = H, [H, H]
        g.DeleteObject.argtypes = [H]
        g.DeleteDC.argtypes = [H]
        g.GetDIBits.argtypes = [H, H, wintypes.UINT, wintypes.UINT, ctypes.c_void_p, ctypes.c_void_p, wintypes.UINT]
        r = wintypes.RECT()
        u.GetWindowRect(h, ctypes.byref(r))
        w, a = r.right - r.left, r.bottom - r.top
        if w < 200 or a < 150 or w > 8000 or a > 8000:
            return None
        hdc = u.GetWindowDC(h)
        mdc = g.CreateCompatibleDC(hdc)
        bmp = g.CreateCompatibleBitmap(hdc, w, a)
        g.SelectObject(mdc, bmp)
        ok = u.PrintWindow(h, mdc, 2)  # PW_RENDERFULLCONTENT

        class BIH(ctypes.Structure):
            _fields_ = [("biSize", wintypes.DWORD), ("biWidth", wintypes.LONG), ("biHeight", wintypes.LONG),
                        ("biPlanes", wintypes.WORD), ("biBitCount", wintypes.WORD), ("biCompression", wintypes.DWORD),
                        ("biSizeImage", wintypes.DWORD), ("biXPelsPerMeter", wintypes.LONG), ("biYPelsPerMeter", wintypes.LONG),
                        ("biClrUsed", wintypes.DWORD), ("biClrImportant", wintypes.DWORD)]
        bi = BIH()
        bi.biSize, bi.biWidth, bi.biHeight, bi.biPlanes, bi.biBitCount = ctypes.sizeof(BIH), w, -a, 1, 32
        buf = ctypes.create_string_buffer(w * a * 4)
        linhas = g.GetDIBits(mdc, bmp, 0, a, buf, ctypes.byref(bi), 0)
        g.DeleteObject(bmp)
        g.DeleteDC(mdc)
        u.ReleaseDC(h, hdc)
        if not ok or linhas != a:
            return None
        bruto = buf.raw
        if bruto.count(b"\x00") > len(bruto) * 0.97:  # janela preta (aceleração da placa): desiste
            return None
        try:
            r2 = subprocess.run([self.cfg.get("ffmpeg", "ffmpeg"), "-v", "error", "-f", "rawvideo", "-pix_fmt", "bgra",
                                 "-s", "%dx%d" % (w, a), "-i", "-", "-vf", "scale=640:-2", "-q:v", "7", "-frames:v", "1",
                                 "-f", "image2pipe", "-vcodec", "mjpeg", "-"], input=bruto, capture_output=True, timeout=20,
                                creationflags=0x08000000)
            jpg = r2.stdout
        except Exception:
            return None
        if not jpg or len(jpg) > 95000:
            return None
        import base64
        return "data:image/jpeg;base64," + base64.b64encode(jpg).decode()

    def tirar(self, ativo):
        if not WIN or not self.cfg.get("telas", True) or not ativo:
            self.cache = None
            return None
        if time.time() - self.ult < 12 and self.cache is not None:
            return self.cache
        self.ult = time.time()
        telas = []
        try:
            for h, tit in self._janelas():
                if TELA_QUER.search(tit) and not TELA_NUNCA.search(tit):
                    img = self._foto(h)
                    if img:
                        nome = re.sub(r"\s*-\s*(Google Chrome|Chromium|Microsoft Edge)\s*$", "", tit)
                        telas.append({"tipo": "studio", "titulo": limpo(nome, 90), "img": img, "em": agora_iso()})
                    if len(telas) >= 1:
                        break
        except Exception as e:
            log("telas: " + repr(e)[:200])
        self.cache = telas
        return telas


# ---------------------------------------------------------------- o agente

class Agente:
    def __init__(self, cfg):
        self.cfg = cfg
        self.clientes = Clientes(cfg["clientes"])
        self.robo = Robo(cfg["robo"])
        self.sessao = Sessao(cfg["claude"])
        self.detalhe = Detalhe(cfg)
        self.telas = Telas(cfg)
        st = ler_json(ESTADO, {})
        self.eventos = st.get("eventos", [])[-400:]
        self.feito = st.get("feito", [])[-300:]
        self.seg_trab = st.get("seg_trab", {})  # dia -> segundos trabalhando
        self.ffmpeg_antes = {}
        self.pedido_cli = {}
        self.ultimo_envio = 0
        self.ultimo_hash = ""
        self.inicio_rodada = st.get("inicio_rodada")

    def evento(self, e):
        e.setdefault("ts", agora_iso())
        chave = e.get("id") or (e["ts"], e.get("texto"))
        if any((x.get("id") or (x.get("ts"), x.get("texto"))) == chave for x in self.eventos[-400:]):
            return
        self.eventos.append(e)
        self.eventos = self.eventos[-400:]

    def rodar_uma(self):
        self.clientes.carregar()
        procs = processos()
        sis = sistema()
        trab, robo_aberto, claude_aberto = trabalhos(procs, self.clientes)

        # ffmpeg que terminou = peça feita
        agora_ff = {t["_saida"]: t for t in trab if t.get("_saida")}
        for saida, t in self.ffmpeg_antes.items():
            if saida not in agora_ff and os.path.exists(saida) and not re.search(r"[\\/]_|tmp|temp|_v\.mp4$", saida, re.I):
                peca = {"ts": agora_iso(), "cliente": t["cliente"], "peca": t["peca"], "arquivo": os.path.basename(saida)[:80]}
                self.feito.append(peca)
                self.evento({"fonte": "pc", "estacao": t["estacao"], "cliente": t["cliente"],
                             "texto": "Pronto: " + peca["arquivo"], "feito": True})
        for saida, t in agora_ff.items():
            if saida not in self.ffmpeg_antes:
                self.evento({"fonte": "pc", "estacao": t["estacao"], "cliente": t["cliente"],
                             "texto": ("Legendando " if t["estacao"] == "legenda" else "Renderizando ") + t["arquivo"]})
        self.ffmpeg_antes = agora_ff
        self.feito = self.feito[-300:]

        # sessão do Claude
        for e in self.sessao.novidades(self.clientes):
            if e.get("erro_de"):
                for x in reversed(self.eventos):
                    if x.get("id") == e["erro_de"]:
                        x["erro"] = True
                        break
                continue
            self.evento(e)

        # robô
        rob = self.robo.olhar()
        rob["aberto"] = robo_aberto
        for ts, l, ok, erro, comeco, ped in self.robo.novas_linhas():
            cli = self.clientes.achar(l)
            if comeco and ped and cli:
                self.pedido_cli[ped] = cli
            cli = cli or self.pedido_cli.get(ped, "")
            link = (re.search(r"https://youtu\.be/\S+", l) or [None])[0] if re.search(r"https://youtu\.be/\S+", l) else ""
            if comeco:
                texto = "Robô começou: " + re.sub(r"^▶\s*", "", l).replace(ped, "").strip(" ·")
            elif ok:
                texto = "Robô terminou" + (": " + link if link else "")
            else:
                texto = "Robô: " + l
            self.evento({"ts": ts, "fonte": "robo", "estacao": "robo", "cliente": cli, "texto": limpo(texto, 150),
                         "feito": ok, "erro": erro})
            if ok and not any(f.get("ts") == ts and f.get("arquivo") == link for f in self.feito):
                self.feito.append({"ts": ts, "cliente": cli, "peca": "youtube", "arquivo": link})

        # estado geral
        ult = self.eventos[-1] if self.eventos else None
        idade_ult = 9e9
        if ult:
            try:
                idade_ult = (datetime.now().astimezone() - datetime.fromisoformat(ult["ts"].replace("Z", "+00:00"))).total_seconds()
            except Exception:
                pass
        pesado = [t for t in trab if t["prog"] in ("ffmpeg", "whisper")] or [t for t in trab]
        espera = self.sessao.esperando_ha()
        cpu = sis.get("cpu") or 0
        if pesado or (rob.get("fazendo") and robo_aberto):
            status = "trabalhando"
        elif espera > 120 and cpu < 30:
            status = "esperando"
        elif idade_ult < 180:
            status = "trabalhando"
        else:
            status = "ocioso"
        dia = datetime.now().strftime("%Y-%m-%d")
        if status == "trabalhando":
            self.seg_trab[dia] = self.seg_trab.get(dia, 0) + self.cfg["intervalo"]
            if not self.inicio_rodada:
                self.inicio_rodada = agora_iso()
        elif status == "ocioso" and idade_ult > 1800:
            self.inicio_rodada = None
        self.seg_trab = {k: v for k, v in self.seg_trab.items() if k >= (datetime.now() - timedelta(days=8)).strftime("%Y-%m-%d")}
        if self.cfg.get("segurar_acordado"):
            segurar_acordado(status in ("trabalhando", "esperando"))

        foco = None
        if pesado:
            t = pesado[0]
            foco = {"estacao": t["estacao"], "cliente": t["cliente"],
                    "texto": (("Legendando " if t["estacao"] == "legenda" else "Renderizando ") + t["arquivo"]) if t["arquivo"] else
                    ("Transcrevendo" if t["estacao"] == "transcricao" else "Rodando " + t["prog"])}
        if ult and (not foco or idade_ult < 20):
            foco = {"estacao": ult.get("estacao") or "outro", "cliente": ult.get("cliente", ""), "texto": ult.get("texto", "")}
        if rob.get("fazendo") and robo_aberto and (not foco or foco["estacao"] in ("robo", "outro")):
            fz = rob["fazendo"]
            foco = {"estacao": "robo", "cliente": fz["cliente"], "texto": "Robô enviando: " + (fz["titulo"] or fz["tipo"])}

        det = None
        try:
            det = self.detalhe.montar(trab, self.robo.passos if (rob.get("fazendo") and robo_aberto) else [], rob.get("fazendo"))
        except Exception as e:
            log("detalhe: " + repr(e)[:200])
        telas = []
        try:
            telas = self.telas.tirar(status in ("trabalhando", "esperando") or bool(rob.get("fazendo"))) or []
        except Exception as e:
            log("telas: " + repr(e)[:200])
        retrato = {
            "telas": telas,
            "versao": VERSAO, "enviado": agora_iso(), "pc": os.environ.get("COMPUTERNAME", "PC"), "status": status,
            "esperando_s": round(espera), "sistema": sis, "modo": nome_modelo(self.sessao.modelo),
            "nucleo_aberto": claude_aberto or bool(self.sessao.arq), "fala": self.sessao.fala, "fala_ts": self.sessao.fala_ts,
            "agora": foco, "trabalhos": [{k: v for k, v in t.items() if not k.startswith("_")} for t in trab][:8],
            "robo": rob, "detalhe": det, "eventos": self.eventos[-90:], "feito": self.feito[-120:],
            "seg_trabalho": self.seg_trab, "inicio_rodada": self.inicio_rodada,
        }
        retrato = discreto(retrato)
        gravar_json(ESTADO, {"eventos": self.eventos, "feito": self.feito, "seg_trab": self.seg_trab,
                             "inicio_rodada": self.inicio_rodada})
        return retrato

    def enviar(self, retrato, forcar=False):
        if not self.cfg.get("url") or not self.cfg.get("token"):
            return False
        chave = json.dumps({k: v for k, v in retrato.items() if k not in ("enviado", "sistema", "esperando_s")}, sort_keys=True)
        if not forcar and chave == self.ultimo_hash and time.time() - self.ultimo_envio < 30:
            return True
        try:
            req = urllib.request.Request(self.cfg["url"], data=json.dumps(retrato, ensure_ascii=False).encode("utf-8"),
                                         headers={"Content-Type": "application/json", "x-linha-token": self.cfg["token"],
                                                  "User-Agent": "EuforiaLinhaPC/" + VERSAO}, method="POST")
            urllib.request.urlopen(req, timeout=10).read()
            self.ultimo_hash, self.ultimo_envio = chave, time.time()
            return True
        except Exception as e:
            log("envio: " + str(e)[:200])
            return False


def carregar_config():
    cfg = dict(PADRAO)
    cfg.update(ler_json(CONFIG, {}))
    if isinstance(cfg.get("claude"), str):
        cfg["claude"] = [cfg["claude"]]
    return cfg


def main():
    cfg = carregar_config()
    ag = Agente(cfg)
    if "--teste" in sys.argv:
        ag.rodar_uma()
        time.sleep(1)
        r = ag.rodar_uma()
        print(json.dumps(r, ensure_ascii=False, indent=1)[:6000])
        return
    if "--uma" in sys.argv:
        r = ag.rodar_uma()
        print("enviado" if ag.enviar(r, True) else "não enviado (ver " + LOG + ")")
        return
    log("ligado v" + VERSAO)
    while True:
        t0 = time.time()
        try:
            ag.enviar(ag.rodar_uma())
        except Exception as e:
            log("rodada: " + repr(e)[:300])
        time.sleep(max(2, cfg["intervalo"] - (time.time() - t0)))


if __name__ == "__main__":
    main()
