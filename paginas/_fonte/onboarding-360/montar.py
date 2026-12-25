"""Monta as duas páginas do onboarding do Ecossistema 360 (fontes, logo e dados embutidos).

Uso: python3 paginas/_fonte/onboarding-360/montar.py
"""
import base64
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SAIDA = AQUI.parent.parent
b64 = lambda nome: base64.b64encode((AQUI / nome).read_bytes()).decode()

fontes = "".join(
    f"@font-face{{font-family:{familia};font-weight:100 900;font-display:swap;"
    f"src:url(data:font/woff2;base64,{b64(arquivo)}) format('woff2')}}\n"
    for familia, arquivo in (("Archivo", "archivo.woff2"), ("Inter", "inter.woff2"))
)
logo = "data:image/svg+xml;base64," + b64("logo.svg")
logo_branca = "data:image/svg+xml;base64," + base64.b64encode(
    (AQUI / "logo.svg").read_bytes().replace(b"#050505", b"#F2EFEA")
).decode()
dados = (AQUI / "dados.js").read_text("utf-8")

for origem, destino in (
    ("guia.html", "guia-onboarding-360.html"),
    ("call.html", "apresentacao-onboarding-360.html"),
):
    html = (AQUI / origem).read_text("utf-8")
    html = html.replace("/*FONTES*/", fontes).replace("/*DADOS*/", dados).replace("%LOGO%", logo).replace("%LOGOB%", logo_branca)
    (SAIDA / destino).write_text(html, "utf-8")
    print(destino, len(html) // 1024, "KB")
