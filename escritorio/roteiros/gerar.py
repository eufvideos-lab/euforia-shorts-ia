#!/usr/bin/env python3
"""Roteiros em PDF (21/12/2026, pedido do Henrique): todo pedido de roteiros sai no Notion E em PDF.

Uso: python3 escritorio/roteiros/gerar.py roteiros.md "Saída.pdf" [--cor "#1B4D3E"] [--cor2 "#C2410C"]

O .md tem uma seção por página, separadas por uma linha só com "===". A primeira é a capa
(# título, leitura rápida, lista dos roteiros). Dentro de cada roteiro:
  # Título do roteiro            ## Bloco
  **negrito** = destaque na tela  linha começando com "✂️" ou "Fim do Corte" = marcação de corte
  linha começando com "⚠️" = aviso   | tabela | (Ficha dos cortes)
Cores: as da ficha do cliente (sem cor, usa a marca Euforia).
"""
import argparse, html, os, re, subprocess, tempfile

AQUI = os.path.dirname(os.path.abspath(__file__))


def inl(s):
    return re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", html.escape(s))


def montar(md, cor, cor2):
    secoes = []
    for i, parte in enumerate(re.split(r"\n===\s*\n", md)):
        out, tabela = [], []

        def fecha():
            if not tabela:
                return
            linhas = [[c.strip() for c in r.strip().strip("|").split("|")] for r in tabela
                      if not re.match(r"^\|?\s*:?-{2,}", r.strip())]
            h = "<table><tr>" + "".join(f"<th>{inl(c)}</th>" for c in linhas[0]) + "</tr>"
            for r in linhas[1:]:
                h += "<tr>" + "".join(f"<td>{inl(c)}</td>" for c in r) + "</tr>"
            out.append(h + "</table>")
            tabela.clear()

        for ln in parte.strip("\n").split("\n"):
            if ln.strip().startswith("|"):
                tabela.append(ln); continue
            fecha()
            if not ln.strip():
                continue
            if ln.startswith("# "): out.append(f"<h1>{inl(ln[2:])}</h1>")
            elif ln.startswith("## "): out.append(f"<h2>{inl(ln[3:])}</h2>")
            elif ln.startswith("- "): out.append(f"<p class='li'>• {inl(ln[2:])}</p>")
            elif ln.startswith("✂️") or ln.startswith("Fim do Corte"): out.append(f"<p class='corte'>{inl(ln)}</p>")
            elif ln.startswith("⚠️"): out.append(f"<p class='aviso'>{inl(ln)}</p>")
            else: out.append(f"<p>{inl(ln)}</p>")
        fecha()
        secoes.append(f"<section class='{'sec capa' if i == 0 else 'sec'}'>" + "\n".join(out) + "</section>")
    css = f"""
@page {{ size: A4; margin: 18mm; }}
body {{ font-family: Inter, 'Helvetica Neue', Arial, sans-serif; color: #1d1d1f; font-size: 12.5pt; line-height: 1.5; margin: 0; }}
.sec {{ page-break-before: always; }} .capa {{ page-break-before: auto; }}
h1 {{ font-size: 20pt; color: {cor}; border-bottom: 3px solid {cor2}; padding-bottom: 6px; margin: 0 0 8px; line-height: 1.2; }}
h2 {{ font-size: 13pt; color: {cor}; margin: 18px 0 6px; }}
p {{ margin: 0 0 7px; }} .li {{ margin-left: 8px; }}
.corte {{ color: {cor2}; font-weight: 700; font-size: 10.5pt; }}
.aviso {{ background: #FFF4EC; border-left: 4px solid {cor2}; padding: 6px 10px; font-size: 11pt; }}
table {{ border-collapse: collapse; width: 100%; font-size: 9.5pt; margin-top: 6px; }}
th, td {{ border: 1px solid #ccc; padding: 5px; text-align: left; vertical-align: top; }}
th {{ background: {cor}; color: #fff; }}
.pe {{ margin-top: 20px; font-size: 9pt; color: #777; }}
"""
    return (f"<!doctype html><html lang='pt-BR'><head><meta charset='utf-8'><style>{css}</style></head><body>"
            + "\n".join(secoes) + "<p class='pe'>Grupo Euforia</p></body></html>")


def main():
    a = argparse.ArgumentParser()
    a.add_argument("md"); a.add_argument("pdf")
    a.add_argument("--cor", default="#050505"); a.add_argument("--cor2", default="#FF6518")
    x = a.parse_args()
    doc = montar(open(x.md, encoding="utf-8").read(), x.cor, x.cor2)
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False, encoding="utf-8") as f:
        f.write(doc)
    subprocess.run(["node", os.path.join(AQUI, "..", "diagnostico", "pdf.mjs"), f.name, x.pdf], check=True)
    print(x.pdf)


if __name__ == "__main__":
    main()
