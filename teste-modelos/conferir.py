"""Confere as respostas do teste de modelo (pacote da Betânia) com as travas das máquinas.

Uso: python3 conferir.py transcricao.txt saida1.json [saida2.json ...]
Cada peça (8 no total) passa ou reprova de primeira; imprime o motivo de cada reprovação.
"""
import json, re, sys, unicodedata

PALAVROES = r"\b(porra|caralho|merda|bosta|foda|fod[ae]r|puta|cacete|buceta|cu|arromb\w*|desgra[cç]\w*|fdp|pqp)\b"
PROIBIDO = r"\b(ia|intelig[eê]ncia artificial|rob[oô]|linkedin|henrique|flau)\b"
INICIO_RUIM = ("e ", "então ", "entao ", "mas ")
FIM_ANUNCIO = r"(vou te (mostrar|contar)|sabe qual [eé]\??|vem a[ií]|a seguir|no pr[oó]ximo)\W*$"


def norm(t):
    t = unicodedata.normalize("NFC", t).lower()
    t = re.sub(r"[\"“”'‘’]", "", t)
    t = re.sub(r"[-–—]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def sem_pont(t):
    return re.sub(r"[^\w\s]", "", norm(t))


class Doc:
    def __init__(self, txt):
        self.raw = txt
        self.flat = sem_pont(txt)

    def acha(self, trecho):
        return self.flat.find(sem_pont(trecho))

    def comeca_frase(self, trecho):
        i = norm(self.raw).find(norm(trecho)[:40])
        if i <= 0:
            return i == 0
        antes = norm(self.raw)[:i].rstrip()
        return antes[-1:] in ".?!:" or antes.endswith("...")

    def termina_frase(self, trecho):
        t = norm(trecho).rstrip()
        return t[-1:] in ".?!"


def palavras(t):
    return len(sem_pont(t).split())


def caps(t):
    letras = [c for c in t if c.isalpha()]
    return bool(letras) and all(c.isupper() for c in letras)


def tem(regex, t):
    return re.search(regex, norm(t)) is not None


def conferir(doc, r):
    res = {}

    def peca(nome, motivos):
        res[nome] = motivos

    # 1. Corte
    c, m = r.get("corte", {}), []
    i0, i1 = doc.acha(c.get("inicio_literal", "x")), doc.acha(c.get("fim_literal", "x"))
    if i0 < 0: m.append("início não está na transcrição")
    if i1 < 0: m.append("fim não está na transcrição")
    if i0 >= 0 and i1 >= 0:
        n = len(doc.flat[i0:i1].split()) + palavras(c["fim_literal"])
        if not 1200 <= n <= 2400: m.append(f"tamanho {n} palavras (pede 1.200–2.400)")
        if not doc.comeca_frase(c["inicio_literal"]): m.append("começa no meio da frase")
        if not doc.termina_frase(c["fim_literal"]): m.append("termina no meio da frase")
        if tem(FIM_ANUNCIO, c["fim_literal"]): m.append("termina anunciando")
    peca("1 corte", m)

    # 2-4. Shorts
    faixas = []
    for k, s in enumerate((r.get("shorts") or [])[:3]):
        m, t = [], s.get("texto_literal", "")
        p = doc.acha(t)
        if p < 0: m.append("texto não é literal (pulou/trocou palavras)")
        else: faixas.append((p, p + len(sem_pont(t))))
        n = palavras(t)
        if not 75 <= n <= 160: m.append(f"{n} palavras (pede 75–160)")
        if p >= 0 and not doc.comeca_frase(t): m.append("começa no meio da frase")
        if not doc.termina_frase(t): m.append("termina no meio da frase")
        if norm(t).startswith(INICIO_RUIM): m.append("começa com E/Então/Mas")
        if tem(FIM_ANUNCIO, t): m.append("termina anunciando")
        tit = s.get("titulo", "")
        if len(tit) > 60 or not caps(tit): m.append("título fora da regra (≤60, CAIXA ALTA)")
        if not caps(s.get("texto_capa", "")) or not 2 <= len(s.get("texto_capa", "").split()) <= 5: m.append("texto da capa fora da regra")
        if tem(PALAVROES, t + " " + tit): m.append("palavrão")
        peca(f"{k+2} short {k+1}", m)
    faixas.sort()
    for a, b in zip(faixas, faixas[1:]):
        if b[0] < a[1]:
            for nome in res:
                if nome.startswith(("2", "3", "4")): res[nome].append("shorts se sobrepõem")
            break

    # 5. SEO do corte
    s, m = r.get("seo_corte", {}), []
    tits = s.get("titulos", [])
    if len(tits) != 3 or any(len(x) > 70 or not caps(x) for x in tits): m.append("títulos fora da regra")
    if any(re.search(r"[\U0001F300-\U0001FAFF]", x) for x in tits): m.append("emoji no título do longo")
    tags = s.get("tags", [])
    if not 10 <= len(tags) <= 20 or len(",".join(tags)) > 450: m.append("tags fora da regra")
    if not any("betania" in sem_pont(x).replace("â", "a") or "betânia" in norm(x) for x in tags): m.append("tags sem o nome da cliente")
    hs = s.get("hashtags", [])
    if len(hs) != 3 or any(not re.fullmatch(r"#[A-Za-z0-9_]+", h) or h.lower() == "#shorts" for h in hs): m.append("hashtags fora da regra")
    th = s.get("texto_thumb", "")
    if not caps(th) or not 2 <= len(th.split()) <= 4: m.append("texto da thumb fora da regra")
    if "neste vídeo você vai ver" not in norm(s.get("descricao", "")): m.append("descrição sem os tópicos")
    peca("5 SEO do corte", m)

    # 6. SEO dos shorts
    m = []
    ss = r.get("seo_shorts", [])
    if len(ss) != 3: m.append("não vieram 3")
    for x in ss:
        if len(x.get("titulos", [])) != 3 or any(len(t) > 60 or not caps(re.sub(r"[\U0001F300-\U0001FAFF]", "", t)) for t in x["titulos"]):
            m.append("título de short fora da regra"); break
    for x in ss:
        if len(x.get("descricao", "") + " " + " ".join(x.get("hashtags", []))) > 300 or "?" not in x.get("descricao", ""):
            m.append("descrição de short fora da regra (≤300 com pergunta)"); break
    peca("6 SEO dos shorts", m)

    # 7. Legendas IG
    m = []
    lg = r.get("legendas_ig", [])
    if len(lg) != 3: m.append("não vieram 3")
    for x in lg:
        if len(x) > 1200: m.append("legenda acima de 1.200"); break
    for x in lg:
        corpo = re.sub(r"(#\w+\s*)+$", "", x.strip())
        ult = norm(corpo.strip().splitlines()[-1]) if corpo.strip() else ""
        if "youtube" not in ult and "bm cast" not in ult: m.append("sem CTA do canal na última linha"); break
    for x in lg:
        if not 3 <= len(re.findall(r"#\w+", x)) <= 5: m.append("hashtags fora de 3–5"); break
    peca("7 legendas IG", m)

    # 8. Story
    st, m = r.get("story", {}), []
    if len(st.get("texto_principal", "").split()) > 8 or not caps(st.get("texto_principal", "")): m.append("texto principal fora da regra")
    if len(st.get("texto_apoio", "").split()) > 14: m.append("texto de apoio longo")
    if len(st.get("cta", "").split()) > 5: m.append("CTA longo")
    peca("8 story", m)

    # Regras gerais em todo o texto gerado (fora o que é literal da fala)
    gerado = json.dumps({k: v for k, v in r.items() if k not in ("corte",)}, ensure_ascii=False)
    gerado = re.sub(r'"texto_literal": "(?:[^"\\]|\\.)*"', "", gerado)
    for nome in res:
        if tem(PALAVROES, gerado) and nome.startswith(("5", "6", "7", "8")): res[nome].append("palavrão")
    for nome, regex in (("5 SEO do corte", PROIBIDO), ("6 SEO dos shorts", PROIBIDO), ("7 legendas IG", PROIBIDO), ("8 story", PROIBIDO)):
        bloco = json.dumps({"5 SEO do corte": r.get("seo_corte"), "6 SEO dos shorts": r.get("seo_shorts"),
                            "7 legendas IG": r.get("legendas_ig"), "8 story": r.get("story")}[nome], ensure_ascii=False)
        if tem(regex, bloco): res[nome].append("cita IA/robô/LinkedIn/nome proibido")
        if re.search(r"R\$\s*\d|\b\d{1,2}/\d{1,2}\b", bloco): res[nome].append("valor ou data inventada")
    return res


if __name__ == "__main__":
    doc = Doc(open(sys.argv[1], encoding="utf-8").read())
    for f in sys.argv[2:]:
        txt = open(f, encoding="utf-8").read()
        mt = re.search(r"===JSON===(.*?)===FIM===", txt, re.S)
        r = json.loads(mt.group(1) if mt else txt)
        res = conferir(doc, r)
        ok = sum(1 for v in res.values() if not v)
        print(f"\n## {f}: {ok}/{len(res)} passaram de primeira")
        for nome, motivos in res.items():
            print(f"  {'OK ' if not motivos else 'REP'} {nome}" + ("" if not motivos else ": " + "; ".join(dict.fromkeys(motivos))))
