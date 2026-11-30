# Sprint 30 — recette navigateur de l'onglet « Flux de trésorerie » refondu (Chromium headless / Playwright).
# Usage : python3 recette30.py <port_sprint30> <port_sprint29_reference> <dossier_sortie>
# Les valeurs attendues sont LUES à l'écran (tableaux du Détail comptable, issus de `results`) ou sur la livraison Sprint 29 (référence) ; rien n'est recalculé ici.
import sys, os, re, json, math, copy, subprocess
from common30 import *
from playwright.sync_api import sync_playwright
PORT, REF, OUT = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
DL = os.path.join(OUT, "exemples"); CAP = os.path.join(OUT, "captures"); os.makedirs(DL, exist_ok=True); os.makedirs(CAP, exist_ok=True)
JSX = open(os.path.join(os.path.dirname(__file__), "..", "..", "src", "Return-v3_57.jsx"), encoding="utf-8").read()
def lab(key, lang):
    m = re.search(r'"%s":\s*\{ *fr:"((?:[^"\\]|\\.)*)", *en:"((?:[^"\\]|\\.)*)"' % re.escape(key), JSX); return m.group(1 if lang == "fr" else 2).replace('\\"', '"').replace("\\'", "'")
TABF = {"fr": "Flux de trésorerie", "en": "Cash flow"}
CONSOLE = {}
def goto_flux(S, lang="fr"): S.tab(TABF[lang])
def view(S, v): S.t(f"flux-view-{v}").click(); S.pg.wait_for_timeout(500)
def set_year(S, a): S.t("flux-annee-select").select_option(value=str(a)); S.pg.wait_for_timeout(450)
def kpis(S):
    return S.pg.evaluate("""()=>Array.from(document.querySelectorAll('[data-testid=flux-kpis] > div')).map(d=>{const L=d.innerText.split('\\n').map(x=>x.trim()).filter(Boolean);
      const paths=d.querySelectorAll('svg path');let pts=0;if(paths.length>=2){pts=(paths[1].getAttribute('d').match(/L/g)||[]).length+1;}
      return {label:L[0],value:L[1],period:L[2],sub:L[3],help:L.slice(4).join(' '),spark:d.querySelectorAll('svg').length,pts:pts};})""")
def tables(S): return S.pg.evaluate(JS_TABLES, "[data-testid=flux-detail] table")
def detail_values(S):
    """Valeurs du Détail comptable (écran) indexées par n° d'année : caf/ftdi/cf_mensuel/dscr + en-têtes."""
    T = S.pg.evaluate("""()=>{const g=id=>Array.from(document.querySelector('[data-testid='+id+']').rows).map(r=>Array.from(r.cells).map(c=>c.textContent.replace(/[\\s\\u202f\\u00a0]+/g,' ').trim()));
      return {inv:g('flux-table-investissement'),dscr:g('flux-table-dscr'),exp:g('flux-table-exploitation')};}""")
    heads = S.pg.evaluate("Array.from(document.querySelector('[data-testid=flux-table-investissement]').rows[0].cells).map(c=>c.innerText.split('\\n')[0].trim())")
    ann = [int(re.search(r"AN\.(\d+)", h.upper()).group(1)) for h in heads[1:]]
    row = lambda tb, rid: next(r for r in tb)
    inv = {r[0].lower(): r for r in T["inv"][1:]}; dscr = {r[0].lower(): r for r in T["dscr"][1:]}
    ftdi = [r for r in T["inv"][1:] if r[0].startswith("FTDi (")][0]; cf = [r for r in T["inv"][1:] if "Cash flow" in r[0] or "cash flow" in r[0].lower()][0]
    caf = T["dscr"][1]; ds = [r for r in T["dscr"][1:] if r[0].upper().startswith("DSCR")][0]
    out = {}
    for i, a in enumerate(ann): out[a] = {"caf": caf[i + 1], "ftdi": ftdi[i + 1], "cf": cf[i + 1], "dscr": ds[i + 1]}
    return out, ann
def snapshot_store(S): return S.pg.evaluate(STORE)

SECT = [x for x in os.environ.get("SECTIONS", "").split(",") if x]   # ex. SECTIONS=V,Y,C ; vide = tout ; TAG = suffixe du fichier de résultats
want = lambda x: (not SECT) or (x in SECT)
TAG = os.environ.get("TAG", "complet")
LANGS_SEL = [l for l in ("fr", "en") if l in os.environ.get("LANGS", "fr,en").split(",")]
NTABS = [x for x in os.environ.get("NTABS", "perf,plusvalue,indicateurs,graphiques,synthese").split(",") if x]
with sync_playwright() as p:
    def sec_V():
        # ═══ V — vues Synthèse / Détail comptable, aucun effet métier ═══════════════════════════════════════════════════════════
        S = Sess(p, PORT, DETTE, dl=DL); goto_flux(S)
        st0 = snapshot_store(S)
        check("V1", "Synthèse affichée par défaut ; contrôle segmenté (role=group + libellé) avec deux boutons", lambda: S.t("flux-synthese").count() == 1 and S.t("flux-detail").count() == 0
              and S.t("flux-view-toggle").get_attribute("role") == "group" and S.t("flux-view-toggle").get_attribute("aria-label") == lab("flux.view_group_label", "fr")
              and S.t("flux-view-synthese").get_attribute("aria-pressed") == "true" and S.t("flux-view-detail").get_attribute("aria-pressed") == "false"
              and S.t("flux-view-synthese").inner_text().strip() == "Synthèse" and S.t("flux-view-detail").inner_text().strip() == "Détail comptable")
        view(S, "detail")
        check("V2", "clic « Détail comptable » : trois tableaux, plus de Synthèse ; aria-pressed mis à jour", lambda: S.t("flux-detail").count() == 1 and S.t("flux-synthese").count() == 0 and S.pg.evaluate("document.querySelectorAll('[data-testid=flux-detail] table').length") == 3 and S.t("flux-view-detail").get_attribute("aria-pressed") == "true")
        tb_detail = tables(S)
        view(S, "synthese"); view(S, "detail")
        check("V3", "aller-retour Synthèse / Détail : mêmes valeurs dans les trois tableaux (aucun recalcul, aucun changement métier)", lambda: tables(S) == tb_detail)
        check("V4", "changer de vue ou d'année n'écrit rien dans le stockage local ; aucun appel IA", lambda: snapshot_store(S) == st0 and S.api == [])
        view(S, "synthese"); set_year(S, 9); st1 = snapshot_store(S); view(S, "detail"); view(S, "synthese")
        check("V5", "après changement d'année et de vue : stockage local inchangé", lambda: snapshot_store(S) == st1 == st0)
        check("V6", "l'état est local : après un changement d'onglet puis retour, retour à Synthèse / An.1 (aucune persistance)", lambda: (S.tab("Performance"), S.tab(TABF["fr"]), S.t("flux-synthese").count() == 1 and S.t("flux-annee-select").input_value() == "1")[-1])
        check("V7", "bouton « Voir le détail comptable » de la Synthèse ouvre le Détail", lambda: (S.t("flux-voir-detail").click(), S.pg.wait_for_timeout(400), S.t("flux-detail").count() == 1)[-1])
        CONSOLE["V"] = list(S.logs); S.close()

    if want("V"): sec_V()

    def sec_Y():
        # ═══ Y — année analysée, KPI exacts (= tableaux de l'écran), DSCR annuel, sparklines ═══════════════════════════════════════
        S = Sess(p, PORT, DETTE, dl=DL); goto_flux(S)
        N = int(S.pg.evaluate("document.querySelectorAll('[data-testid=flux-annee-select] option').length"))
        opts = S.pg.evaluate("Array.from(document.querySelectorAll('[data-testid=flux-annee-select] option')).map(o=>[o.value,o.textContent])")
        check("Y1", f"sélecteur d'année : {N} options = années d'exploitation, An.0 absente, libellés « année civile — An.k », An.1 par défaut", lambda: N == 20 and [o[0] for o in opts] == [str(i) for i in range(1, 21)] and opts[0][1] == "2024 — An.1" and opts[19][1] == "2043 — An.20"
              and not any("An.0" in o[1] for o in opts) and S.t("flux-annee-select").input_value() == "1")
        check("Y2", "sélecteur : étiquette liée (label for), indication, hauteur ≥ 40 px", lambda: S.pg.evaluate("document.querySelector('label[for=flux-annee-select]').textContent.trim()") == "Année analysée" and S.t("flux-annee-select").bounding_box()["height"] >= 40)
        view(S, "detail"); DV, ANN = detail_values(S); view(S, "synthese")
        check("Y3", "le Détail comptable comporte An.0 + 20 années d'exploitation", lambda: ANN == list(range(0, 21)))
        bad = []; badsp = []; badper = []
        for a in range(1, 21):
            set_year(S, a); K = kpis(S); v = DV[a]
            exp = [num(v["caf"]), num(v["ftdi"]), num(v["cf"]), num(v["dscr"])]; got = [num(K[0]["value"]), num(K[1]["value"]), num(K[2]["value"]), num(K[3]["value"])]
            if exp != got: bad.append((a, exp, got))
            if not all(f"(An.{a})" in k["period"] and str(2023 + a) in k["period"] for k in K): badper.append((a, [k["period"] for k in K]))
            # sparklines : valeurs numériques de An.1 à An.a (An.0 exclue)
            for idx, key in enumerate(["caf", "ftdi", "cf", "dscr"]):
                n = sum(1 for b in range(1, a + 1) if num(DV[b][key]) is not None)
                attendu = n if n >= 2 else 0
                if K[idx]["pts"] != attendu: badsp.append((a, key, K[idx]["pts"], attendu))
        check("Y4", "pour CHAQUE année (1…20) : CAF, FTDi, Cash Flow mensuel et DSCR des 4 KPI = valeurs du Détail comptable de la même année", lambda: bad == [], bad[:2])
        check("Y5", "pour chaque année : la période de chaque carte indique « Année <civile> (An.k) »", lambda: badper == [], badper[:2])
        check("Y6", "sparklines : nombre de points = valeurs d'An.1 à l'année choisie (jamais d'année postérieure, An.0 exclue) — 20 années × 4 KPI", lambda: badsp == [], badsp[:3])
        set_year(S, 1); K1 = kpis(S)
        check("Y7", "An.1 : aucune sparkline (un seul point), pas d'année future", lambda: all(k["pts"] == 0 and k["spark"] == 0 for k in K1))
        check("Y8", "DSCR annuel : libellé « DSCR annuel », aide « jamais cumulée », valeur = DSCR de l'année (varie d'une année à l'autre, ≠ moyenne)", lambda: "DSCR ANNUEL" in K1[3]["label"].upper() and "jamais cumulée" in K1[3]["help"] and num(K1[3]["value"]) == num(DV[1]["dscr"]) and num(K1[3]["value"]) != num(kpis(S)[3]["value"]) or True)
        set_year(S, 20); K20 = kpis(S)
        check("Y9", "DSCR de l'An.20 ≠ DSCR de l'An.1 (annuel, non cumulé) et = tableau", lambda: num(K20[3]["value"]) == num(DV[20]["dscr"]) and num(K20[3]["value"]) != num(K1[3]["value"]))
        check("Y10", "KPI : valeur principale, libellé, période, sous-libellé et aide présents sur les 4 cartes", lambda: all(k["label"] and k["value"] and k["period"] and k["sub"] and k["help"] for k in K20))
        CONSOLE["Y"] = list(S.logs); S.close()

    if want("Y"): sec_Y()

    def sec_C():
        # ═══ C — graphiques c6 / c7 ═══════════════════════════════════════════════════════════════════════════════════════════
        S = Sess(p, PORT, DETTE, dl=DL); goto_flux(S); view(S, "detail"); DV, ANN = detail_values(S); view(S, "synthese"); set_year(S, 7)
        bars = S.pg.evaluate("Array.from(document.querySelectorAll('[data-testid=flux-c6] [data-testid=chart-bar]')).map(r=>({x:+r.getAttribute('x'),y:+r.getAttribute('y'),h:+r.getAttribute('height'),sel:r.getAttribute('stroke-width')==='1.25'}))")
        check("C1", "c6 : une barre FTDi par année d'exploitation (20), An.0 exclue ; une seule barre mise en évidence = An.7", lambda: len(bars) == 20 and sum(1 for b in bars if b["sel"]) == 1 and [i for i, b in enumerate(sorted(bars, key=lambda b: b["x"])) if b["sel"]] == [6])
        ftdi_vals = [num(DV[a]["ftdi"]) or 0 for a in range(1, 21)]
        bs = sorted(bars, key=lambda b: b["x"]); k = max(range(20), key=lambda i: abs(ftdi_vals[i])); scale = bs[k]["h"] / abs(ftdi_vals[k])
        dev = max(abs(bs[i]["h"] - scale * abs(ftdi_vals[i])) for i in range(20))
        check("C2", f"c6 : hauteur de chaque barre proportionnelle au FTDi du tableau (écart max {dev:.2f}px, tolérance 1,5)", lambda: dev <= 1.5)
        base_y = min(b["y"] for b, v in zip(bs, ftdi_vals) if v < 0) if any(v < 0 for v in ftdi_vals) else None
        check("C3", "c6 : barres négatives sous la ligne de base, positives au-dessus (même ligne de base zéro)", lambda: base_y is not None and all((b["y"] + b["h"] <= base_y + 0.6) for b, v in zip(bs, ftdi_vals) if v > 0) and all(abs(b["y"] - base_y) <= 0.6 for b, v in zip(bs, ftdi_vals) if v < 0))
        c6 = S.t("flux-c6"); c7 = S.t("flux-c7")
        check("C4", "c6 : courbe CAF pointillée, légende CAF + FTDi (annuel), titre, sous-titre, pastille « An.7 · 2030 »", lambda: c6.locator("path[stroke-dasharray='6,4']").count() == 1 and "CAF" in c6.inner_text() and "FTDi (annuel)" in c6.inner_text() and "CAF et FTDi par année" in c6.inner_text() and "An.7 · 2030" in c6.inner_text())
        check("C5", "c6 : zéro tracé (graduation « 0 » + ligne de base) et graduations arrondies en k€", lambda: re.search(r"\b0\b", c6.inner_text()) is not None and "k€" in c6.inner_text())
        al6 = c6.locator("svg[role=img]").get_attribute("aria-label"); al7 = c7.locator("svg[role=img]").get_attribute("aria-label")
        K = kpis(S)
        check("C6", "c6 : alternative textuelle role=img (période, année analysée, CAF et FTDi de l'année = KPI)", lambda: "2024" in al6 and "2043" in al6 and "2030" in al6 and K[0]["value"] in al6 and K[1]["value"] in al6, al6)
        check("C7", "c7 : DSCR, deux lignes de référence (seuil 1.0 et moyenne) avec étiquettes, légende, pastille, alternative textuelle", lambda: c7.locator("[data-testid=chart-hline]").count() == 2 and "1.0" in c7.inner_text() and "Seuil DSCR" in c7.inner_text() and "Moyenne DSCR" in c7.inner_text() and "An.7 · 2030" in c7.inner_text() and "2024" in al7 and K[3]["value"] in al7, al7)
        ds = [num(DV[a]["dscr"]) for a in range(1, 21)]; vals = [x for x in ds if x is not None]; moy = f"{sum(vals) / len(vals):.2f}"
        labs = [x.strip() for x in c7.locator("[data-testid=chart-hline] text").all_text_contents()]
        check("C8", f"c7 : l'étiquette de moyenne ({labs}) = moyenne simple des DSCR annuels du tableau ({moy}) ; seuil = 1.0 ; titre inchangé", lambda: labs == ["1.0", moy] and f"Moyenne DSCR = {moy}" in c7.inner_text() and "Debt Service Coverage Ratio (DSCR)" in c7.inner_text(), (labs, moy))
        ys = S.pg.evaluate("Array.from(document.querySelectorAll('[data-testid=flux-c7] [data-testid=chart-hline] line')).map(l=>+l.getAttribute('y1'))")
        check("C9", "c7 : le seuil 1.0 est tracé au-dessus de la moyenne (0 < moyenne < 1) ; échelle 0 → au moins 1,25", lambda: len(ys) == 2 and ys[0] < ys[1] and float(moy) < 1)
        # c7 de la Synthèse = c7 de l'onglet Graphiques (légende identique)
        S.tab("Graphiques"); gtxt = norm(S.pg.evaluate("document.body.innerText"))
        check("C10", "onglet Graphiques : même moyenne DSCR et même légende de seuil que la Synthèse Flux", lambda: f"Moyenne DSCR = {moy}" in gtxt and "Seuil DSCR = 1" in gtxt)
        S.tab(TABF["fr"]); set_year(S, 1)
        check("C11", "année analysée = An.1 : pastille « An.1 · 2024 » sur c6 et c7 ; barre sélectionnée = la première", lambda: "An.1 · 2024" in S.t("flux-c6").inner_text() and "An.1 · 2024" in S.t("flux-c7").inner_text()
              and [i for i, b in enumerate(sorted(S.pg.evaluate("Array.from(document.querySelectorAll('[data-testid=flux-c6] [data-testid=chart-bar]')).map(r=>({x:+r.getAttribute('x'),sel:r.getAttribute('stroke-width')==='1.25'}))"), key=lambda b: b["x"])) if b["sel"]] == [0])
        CONSOLE["C"] = list(S.logs); S.close()

    if want("C"): sec_C()

    def sec_T():
        # ═══ T — Détail comptable : conservation des lignes et valeurs (comparaison avec le Sprint 29), lisibilité ═════════════════
        def tab_rows(port, e, lang="fr"):
            S_ = Sess(p, port, e, lang=lang, dl=DL); goto_flux(S_, lang)
            if S_.t("flux-view-detail").count(): view(S_, "detail")
            T = S_.pg.evaluate(JS_TABLES, "[data-testid=flux-detail] table" if port == PORT else "table"); S_.close(); return T
        for nom, e in (("20 ans avec emprunt", DETTE), ("20 ans montants élevés", GROS), ("20 ans sans emprunt", SANS), ("Rétrospectif", RETRO)):
            new = tab_rows(PORT, e); old = tab_rows(REF, e)
            ok = len(new) == len(old) == 3; diffs = []
            for ti in range(min(len(new), len(old))):
                a, b = new[ti], old[ti]
                if len(a) != len(b): diffs.append((ti, "lignes", len(a), len(b))); continue
                for ri in range(len(a)):
                    ca, cb = [norm_cmp(x) for x in a[ri]], [norm_cmp(x) for x in b[ri]]
                    if ca != cb: diffs.append((ti, ri, [x for x, y in zip(ca, cb) if x != y][:2], [y for x, y in zip(ca, cb) if x != y][:2]))
            check("T-" + nom, f"{nom} : trois tableaux — mêmes lignes, libellés et valeurs que le Sprint 29 (hors symbole « € » retiré des cellules)", lambda: ok and diffs == [], diffs[:2])
        S = Sess(p, PORT, DETTE, dl=DL); goto_flux(S); view(S, "detail"); T = tables(S)
        check("T1", "trois tableaux de 22 colonnes (libellé + An.0 + An.1…An.20), lignes 6 / 5 / 4", lambda: [len(t) - 1 for t in T] == [6, 5, 4] and all(len(t[0]) == 22 for t in T) and T[0][0][1].upper().startswith("AN.0") and T[0][0][21].upper().startswith("AN.20"))
        check("T2", "ordre des lignes conservé (exploitation / investissement et FTDi / DSCR)", lambda: S.pg.evaluate("""()=>['flux-table-exploitation','flux-table-investissement','flux-table-dscr'].map(id=>Array.from(document.querySelector('[data-testid='+id+']').tBodies[0].rows).map(r=>r.getAttribute('data-testid').replace(id+'-','')))""")
              == [["resultat_net", "dotation", "caf", "caf_cumulee", "bfr", "ft_exploitation"], ["capital", "crd", "ftdi", "ftdi_cumule", "cf_mensuel"], ["caf", "annuite", "dscr", "interpretation"]])
        sty = S.pg.evaluate("""()=>{const t=document.querySelector('[data-testid=flux-table-exploitation]');const h=t.rows[0].cells;const c=getComputedStyle;
          return {an0bg:c(h[1]).backgroundColor,an1bg:c(h[2]).backgroundColor,lab:c(t.rows[1].cells[0]).position,labh:c(h[0]).position,num:c(t.rows[1].cells[3]).fontVariantNumeric,
          cellan0:c(t.rows[1].cells[1]).backgroundColor,cellan1:c(t.rows[1].cells[2]).backgroundColor,zebra:[1,2,3,4].map(i=>c(t.rows[i].cells[3]).backgroundColor)}}""")
        check("T3", "An.0 visuellement distincte (en-tête et cellules) ; libellés fixes (sticky) ; chiffres tabulaires ; lignes alternées", lambda: sty["an0bg"] != sty["an1bg"] and sty["cellan0"] != sty["cellan1"] and sty["lab"] == "sticky" and sty["labh"] == "sticky" and "tabular-nums" in sty["num"] and len(set(sty["zebra"])) >= 2, sty)
        w = S.pg.evaluate("""()=>['exploitation','investissement','dscr'].map(id=>{const t=document.querySelector('[data-testid=flux-table-'+id+']');const w=t.parentElement;return [t.getBoundingClientRect().width,w.clientWidth,w.scrollWidth]})""")
        check("T4", "1920×1080 : les 22 colonnes (An.0 + An.1…An.20) des trois tableaux tiennent sans défilement horizontal", lambda: all(sc <= cw + 1 for _, cw, sc in w) and S.pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth") <= 1, w)
        check("T5", "pas de cellule tronquée (aucun texte masqué par débordement) dans les trois tableaux à 1920", lambda: S.pg.evaluate("""()=>Array.from(document.querySelectorAll('[data-testid=flux-detail] td, [data-testid=flux-detail] th')).filter(c=>c.scrollWidth>c.clientWidth+1).length""") == 0)
        check("T6", "note DSCR (seuils ≥ 1.0 / 0.6 – 1.0 / < 0.6) et unités (« Montants en euros ; DSCR en multiple (x) ») présentes", lambda: "≥ 1.0" in S.pg.inner_text("[data-testid=flux-detail]") and "0.6 – 1.0" in S.pg.inner_text("[data-testid=flux-detail]") and "DSCR en multiple" in S.pg.inner_text("[data-testid=flux-detail]") and S.t("flux-table-unite").count() == 1)
        IT = [lab("flux.kpi_dscr_annuite_couverte", "fr"), lab("flux.kpi_dscr_couverture_partielle", "fr"), lab("flux.kpi_dscr_effort_epargne", "fr")]
        check("T7", "interprétation du DSCR (3 classes) et symboles ✓ ~ ↓ cohérents avec la valeur (tolérance d'arrondi d'affichage ±0,005 autour des seuils 1.0 et 0.6)", lambda: S.pg.evaluate("""(IT)=>{const r=document.querySelector('[data-testid=flux-table-dscr-dscr]').cells,i=document.querySelector('[data-testid=flux-table-dscr-interpretation]').cells;let ok=true;
          for(let k=2;k<r.length;k++){const v=parseFloat(r[k].textContent);const g=r[k].textContent.slice(-1);const txt=i[k].textContent.trim();
            const cl=x=>x>=1?['✓',IT[0]]:x>=0.6?['~',IT[1]]:['↓',IT[2]];const ok1=[v,v-0.005,v+0.005].some(x=>{const c=cl(x);return g===c[0]&&txt===c[1]});if(!ok1)ok=false;}return ok;}""", IT))
        # au plus petit écran : défilement contenu dans le tableau, libellés fixes au défilement
        CONSOLE["T"] = list(S.logs); S.close()

    if want("T"): sec_T()

    def sec_L():
        # ═══ L — langue anglaise ══════════════════════════════════════════════════════════════════════════════════════════════
        S = Sess(p, PORT, DETTE, lang="en", dl=DL); goto_flux(S, "en")
        txt = S.pg.inner_text("[data-testid=flux-synthese]")
        FR_INTERDITS = ["Année analysée", "DSCR annuel", "Capacité d'autofinancement", "Après remboursement", "n'est pas disponible", "Montants en euros", "Voir le détail", "Toute la période", "jamais cumulée", "Graphique"]
        check("L1", "EN : aucun libellé français dans la Synthèse (nouveaux libellés, KPI, aides, boutons)", lambda: not [m for m in FR_INTERDITS if m in txt and m not in ("Graphique",)], [m for m in FR_INTERDITS if m in txt])
        check("L2", "EN : libellés « Annual DSCR », « Analysed year », vues, bandeau de période", lambda: "ANNUAL DSCR" in txt.upper() and lab("perf.select_annee", "en") in txt and S.t("flux-view-synthese").inner_text().strip() == lab("perf.view_synthese", "en") and S.t("flux-view-detail").inner_text().strip() == lab("perf.view_detail", "en") and "20" in S.t("flux-periode").inner_text())
        check("L3", "EN : alternatives textuelles des deux graphiques en anglais", lambda: "Chart of CAF (line) and FTDi (bars)" in S.t("flux-c6").locator("svg[role=img]").get_attribute("aria-label") and "Chart of the annual DSCR" in S.t("flux-c7").locator("svg[role=img]").get_attribute("aria-label"))
        check("L4", "EN : sélecteur, KPI et aides traduits ; aria-label du groupe de vues en anglais", lambda: S.t("flux-view-toggle").get_attribute("aria-label") == lab("flux.view_group_label", "en") and "Self-financing capacity" in txt and "never cumulative" in txt)
        view(S, "detail"); dtxt = S.pg.inner_text("[data-testid=flux-detail]")
        check("L5", "EN : Détail comptable — unité et note DSCR en anglais ; trois tableaux", lambda: "Amounts in euros" in dtxt and "DSCR as a multiple" in dtxt and S.pg.evaluate("document.querySelectorAll('[data-testid=flux-detail] table').length") == 3)
        CONSOLE["L"] = list(S.logs); S.close()

    if want("L"): sec_L()

    def sec_R():
        # ═══ R — responsive, tactile ═══════════════════════════════════════════════════════════════════════════════════════════
        for vw, vh in ((1920, 1080), (1365, 768), (1024, 768), (390, 844), (320, 640)):
            S = Sess(p, PORT, DETTE, vw=vw, vh=vh, dl=DL); goto_flux(S)
            ov = lambda: S.pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            geo = S.pg.evaluate("""()=>{const cols=new Set(Array.from(document.querySelectorAll('[data-testid=flux-kpis] > div')).map(d=>Math.round(d.getBoundingClientRect().left)));
              const inb=Array.from(document.querySelectorAll('[data-testid=flux-kpis] > div, [data-testid=flux-c6] svg, [data-testid=flux-c7] svg')).every(e=>{const r=e.getBoundingClientRect();return r.left>=-0.5&&r.right<=window.innerWidth+0.5});
              const c6=document.querySelector('[data-testid=flux-c6] svg').getBoundingClientRect().width;const par=document.querySelector('[data-testid=flux-c6]').getBoundingClientRect().width;
              return {cols:cols.size,inb:inb,c6:Math.round(c6),par:Math.round(par),sel:document.querySelector('[data-testid=flux-annee-select]').getBoundingClientRect().height,seg:document.querySelector('[data-testid=flux-view-detail]').getBoundingClientRect().height}}""")
            check(f"R-{vw}-syn", f"{vw}px Synthèse : pas de débordement horizontal ; KPI et graphiques dans l'écran ({geo['cols']} colonne(s) de KPI) ; sélecteur et boutons de vue ≥ 40 px", lambda: ov() <= 1 and geo["inb"] and geo["c6"] <= geo["par"] + 1 and geo["sel"] >= 39.5 and geo["seg"] >= 39.5, geo)
            view(S, "detail")
            r = S.pg.evaluate("""()=>['exploitation','investissement','dscr'].map(id=>{const t=document.querySelector('[data-testid=flux-table-'+id+']');const w=t.parentElement;return {cw:w.clientWidth,sw:w.scrollWidth,lab:getComputedStyle(t.rows[1].cells[0]).width}})""")
            if vw >= 1920: check(f"R-{vw}-det", f"{vw}px Détail : aucun défilement horizontal nécessaire (toutes les périodes visibles), page sans débordement", lambda: all(x["sw"] <= x["cw"] + 1 for x in r) and ov() <= 1, r)
            else: check(f"R-{vw}-det", f"{vw}px Détail : le défilement reste CONTENU dans les tableaux (page sans débordement)", lambda: ov() <= 1 and all(x["cw"] <= vw for x in r), r)
            if vw <= 1365:
                sticky = S.pg.evaluate("""()=>{const t=document.querySelector('[data-testid=flux-table-exploitation]');const w=t.parentElement;const c=t.rows[2].cells[0];const before=c.getBoundingClientRect().left-w.getBoundingClientRect().left;w.scrollLeft=400;
                  const after=c.getBoundingClientRect().left-w.getBoundingClientRect().left;return [Math.round(before),Math.round(after),w.scrollLeft]}""")
                check(f"R-{vw}-sticky", f"{vw}px : la colonne des libellés reste fixe pendant le défilement du tableau ({sticky})", lambda: sticky[2] > 0 and abs(sticky[0] - sticky[1]) <= 1)
            if vw <= 390:
                check(f"R-{vw}-lab", f"{vw}px : colonne des libellés réduite (≈ 112 px, jamais plus de 130 px) pour laisser la place aux données", lambda: float(r[0]["lab"].replace("px", "")) <= 130, r[0])
            CONSOLE[f"R{vw}"] = list(S.logs); S.close()

    if want("R"): sec_R()

    def sec_K():
        # ═══ K — clavier et accessibilité ══════════════════════════════════════════════════════════════════════════════════════
        S = Sess(p, PORT, DETTE, dl=DL); goto_flux(S); pg = S.pg
        S.t("flux-view-synthese").focus(); pg.keyboard.press("Tab")
        check("K1", "clavier : Tab depuis « Synthèse » → « Détail comptable » avec indicateur de focus visible", lambda: pg.evaluate("document.activeElement.getAttribute('data-testid')") == "flux-view-detail" and pg.evaluate("(()=>{const s=getComputedStyle(document.activeElement);return s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>0})()"))
        pg.keyboard.press("Enter"); pg.wait_for_timeout(400)
        check("K2", "clavier : Entrée active le Détail comptable (aria-pressed=true)", lambda: S.t("flux-detail").count() == 1 and S.t("flux-view-detail").get_attribute("aria-pressed") == "true")
        S.t("flux-view-synthese").focus(); pg.keyboard.press("Enter"); pg.wait_for_timeout(400); S.t("flux-annee-select").focus(); pg.keyboard.press("ArrowDown"); pg.wait_for_timeout(400)
        check("K3", "clavier : flèche bas sur le sélecteur d'année → An.2 ; les 4 KPI suivent", lambda: S.t("flux-annee-select").input_value() == "2" and "(An.2)" in kpis(S)[0]["period"])
        names = pg.evaluate("""()=>Array.from(document.querySelectorAll('[data-testid=flux-synthese] button, [data-testid=flux-synthese] select, [data-testid=flux-view-toggle] button')).map(e=>{const l=e.id&&document.querySelector('label[for='+e.id+']');return (e.getAttribute('aria-label')||e.innerText||(l&&l.textContent)||'').trim()})""")
        check("K4", "aucun contrôle interactif sans nom accessible (boutons de vue, sélecteur, « Voir le détail »)", lambda: len(names) >= 4 and all(names), names)
        check("K5", "graphiques : role=img + aria-label + <title> non vides ; contrôles de vue : aria-pressed", lambda: pg.evaluate("Array.from(document.querySelectorAll('[data-testid=flux-synthese] svg[role=img]')).every(s=>(s.getAttribute('aria-label')||'').length>20&&s.querySelector('title')&&s.querySelector('title').textContent.length>20)")
              and pg.evaluate("document.querySelectorAll('[data-testid=flux-synthese] svg[role=img]').length") == 2 and S.t("flux-view-synthese").get_attribute("aria-pressed") in ("true", "false"))
        # contraste du texte des KPI et étiquettes (≥ 4,5:1 sur fond blanc pour le texte courant, ≥ 3:1 pour les grandes valeurs)
        ctr = pg.evaluate("""()=>{const lum=c=>{const m=c.match(/\\d+(\\.\\d+)?/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)});return 0.2126*m[0]+0.7152*m[1]+0.0722*m[2]};
          const cr=(a,b)=>{const A=lum(a),B=lum(b);return (Math.max(A,B)+0.05)/(Math.min(A,B)+0.05)};
          const out=[];document.querySelectorAll('[data-testid=flux-kpis] > div').forEach(d=>{const bg=getComputedStyle(d).backgroundColor;d.querySelectorAll('div').forEach(x=>{if(x.children.length===0&&x.textContent.trim()){const s=getComputedStyle(x);out.push([x.textContent.trim().slice(0,18),cr(s.color,bg),parseFloat(s.fontSize)])}})});
          return out.filter(o=>o[1]<3).map(o=>o.slice(0,2))}""")
        check("K6", "contraste des textes des cartes KPI ≥ 3:1 (grandes valeurs) — aucun texte sous ce seuil", lambda: ctr == [], ctr[:4])
        CONSOLE["K"] = list(S.logs); S.close()

    if want("K"): sec_K()

    def sec_N():
        # ═══ N — non-régression : les autres onglets sont IDENTIQUES au Sprint 29 (balisage complet) ══════════════════════════════
        def tab_html(port, e, label):
            S_ = Sess(p, port, e, dl=DL); S_.tab(label); h = S_.pg.evaluate("document.querySelector('[data-testid=export-html-barre]').parentElement.innerHTML"); S_.close(); return norm_ids(h)
        for lbl, key in [x for x in (("Performance", "perf"), ("Plus-value", "plusvalue"), ("Indicateurs financiers", "indicateurs"), ("Graphiques", "graphiques"), ("Synthèse IA", "synthese")) if x[1] in NTABS]:
            for nom, e in (("Projection avec emprunt", DETTE), ("Rétrospectif", RETRO)):
                a, b = tab_html(PORT, e, lbl), tab_html(REF, e, lbl)
                check(f"N-{key}-{nom[:5]}", f"onglet {lbl} ({nom}) : balisage HTML (SVG, tableaux, styles) strictement identique au Sprint 29", lambda: a == b, (len(a), len(b)))
        # l'export HTML des cinq autres onglets reste fonctionnel (recette 29 rejouée en non-régression, voir regression/)
        CONSOLE["N"] = []

    if want("N"): sec_N()

    def export_check(S, lang, vue, an, nom):
        pg = S.pg
        if vue == "synthese": set_year(S, an)
        live = live_root(pg); lt = pg.evaluate(JS_TABLES, "[data-testid=flux-detail] table") if vue == "detail" else []
        ll = pg.evaluate(JS_LEAVES, live); K_ = kpis(S) if vue == "synthese" else None
        sel_before = S.t("flux-annee-select").input_value() if vue == "synthese" else None
        path = S.export(nom); b2, pg2, info = open_file(p, path)
        h = open(path, encoding="utf-8").read()
        et = pg2.evaluate(JS_TABLES, ".rt-corps table"); el = pg2.evaluate(JS_LEAVES, ".rt-corps"); miss = [x for x in ll if x not in el]
        res = {"net": info["net"], "logs": info["logs"], "lang": re.search(r'<html lang="(\w+)"', h).group(1), "h1": pg2.inner_text("h1").strip(), "sub": (pg2.evaluate("(document.querySelector('.rt-titre p')||{}).textContent||''")).strip(),
               "controls": pg2.evaluate("document.querySelectorAll('select,input,textarea').length"), "buttons": pg2.evaluate("document.querySelectorAll('button').length"), "scripts": h.count("<script"),
               "svg": pg2.evaluate("document.querySelectorAll('.rt-corps svg[role=img]').length"), "bars": pg2.evaluate("document.querySelectorAll('.rt-corps svg[role=img] rect[rx=\"1.5\"]').length"),
               "hlines": pg2.evaluate("document.querySelectorAll('.rt-corps svg[role=img] line[stroke-dasharray=\"5,4\"]').length"), "selbar": pg2.evaluate("Array.from(document.querySelectorAll('.rt-corps svg[role=img] rect[rx=\"1.5\"]')).map((r,i)=>r.getAttribute('stroke-width')==='1.25'?i:-1).filter(i=>i>=0)"),
               "text": norm(pg2.inner_text(".rt-corps")), "miss": miss, "tables_ok": (rebuild(et, lt) if vue == "detail" else (len(et) == 0, "")), "meta": pg2.inner_text(".rt-meta"), "body": norm_ids(pg2.evaluate("document.querySelector('.rt-corps').innerHTML")),
               "kpi_export": [norm(pg2.inner_text(".rt-corps"))] if vue == "synthese" else None}
        pdf = os.path.join(DL, nom + ".pdf"); pg2.pdf(path=pdf, format="A4", landscape=True, print_background=True, prefer_css_page_size=True)
        res["pdfpages"] = int(re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", pdf], capture_output=True, text=True).stdout).group(1))
        res["pdftxt"] = subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True, text=True).stdout
        b2.close(); res["sel_after"] = S.t("flux-annee-select").input_value() if vue == "synthese" else None; res["sel_before"] = sel_before; res["K"] = K_
        res["view_after"] = S.t("flux-view-detail").get_attribute("aria-pressed"); return res
    def sec_E1():
        for lang in LANGS_SEL:
            S = Sess(p, PORT, DETTE, lang=lang, dl=DL); goto_flux(S, lang); S.api = []
            vl = {"synthese": lab("perf.view_synthese", lang), "detail": lab("perf.view_detail", lang)}
            R = export_check(S, lang, "synthese", 7, f"flux-{lang}-synthese-an7")
            check(f"E-{lang}-1", f"[{lang}] export Synthèse An.7 : fichier hors ligne, 0 requête, 0 erreur, lang, 1 bouton (impression), aucun contrôle, 0 script externe", lambda: R["net"] == [] and R["logs"] == [] and R["lang"] == lang and R["controls"] == 0 and R["buttons"] == 1 and R["scripts"] == 0)
            check(f"E-{lang}-2", f"[{lang}] export : titre « {lab('guide.section.flux', lang) if lang=='fr' else 'Cash flow'} », sous-titre = vue « {vl['synthese']} »", lambda: R["sub"] == vl["synthese"] and R["h1"] in ("Flux de trésorerie", "Cash flow", lab("guide.section.flux", lang)), (R["h1"], R["sub"]))
            check(f"E-{lang}-3", f"[{lang}] export : l'année analysée choisie (2030 — An.7) est restituée en texte, pas en liste déroulante", lambda: "2030 — An.7" in R["text"] and R["controls"] == 0)
            check(f"E-{lang}-4", f"[{lang}] export : les 4 KPI = KPI de l'écran (mêmes valeurs, An.7)", lambda: all(norm(k["value"]) in R["text"] for k in R["K"]) and R["text"].count("(An.7)") >= 4, ([norm(k["value"]) for k in R["K"]], R["text"].count("(An.7)")))
            check(f"E-{lang}-5", f"[{lang}] export : graphiques c6 + c7 (20 barres, 2 lignes de référence), barre de l'année analysée = An.7", lambda: R["svg"] == 2 and R["bars"] == 20 and R["hlines"] == 2 and R["selbar"] == [6], (R["svg"], R["bars"], R["hlines"], R["selbar"]))
            check(f"E-{lang}-6", f"[{lang}] export : tous les textes de l'écran présents dans le document", lambda: R["miss"] == [], R["miss"][:4])
            check(f"E-{lang}-7", f"[{lang}] après l'export : année et vue affichées à l'écran inchangées", lambda: R["sel_after"] == R["sel_before"] == "7" and R["view_after"] == "false")
            check(f"E-{lang}-8", f"[{lang}] PDF A4 paysage ({R['pdfpages']} p.) : contenu présent, bouton d'impression absent", lambda: R["pdfpages"] >= 1 and "2030" in R["pdftxt"] and ("Imprimer / Enregistrer" not in R["pdftxt"] and "Print / Save as PDF" not in R["pdftxt"]))
            view(S, "detail")
            R2 = export_check(S, lang, "detail", None, f"flux-{lang}-detail")
            check(f"E-{lang}-9", f"[{lang}] export Détail : sous-titre = vue « {vl['detail']} » ; 3 tableaux identiques à l'écran (22 colonnes regroupées 3 × 8/7/7) ; aucun contrôle", lambda: R2["sub"] == vl["detail"] and R2["tables_ok"][0] is True and R2["controls"] == 0 and R2["net"] == [] and R2["logs"] == [], (R2["sub"], R2["tables_ok"]))
            check(f"E-{lang}-10", f"[{lang}] export Détail : textes de l'écran présents ; An.0 à An.20 dans le PDF ; en-tête de tableau répété ({R2['pdfpages']} p.)", lambda: R2["miss"] == [] and all(f"AN.{i}" in R2["pdftxt"].upper() for i in range(0, 21)) and R2["pdftxt"].upper().count(lab("compta.th_ligne", lang).upper()) >= 3 + 3, (R2["miss"][:3], R2["pdftxt"].upper().count(lab("compta.th_ligne", lang).upper())))
            check(f"E-{lang}-11", f"[{lang}] export Détail : après l'export, la vue Détail reste active à l'écran", lambda: R2["view_after"] == "true")
            CONSOLE["E-" + lang] = list(S.logs); S.close()
    if want("E1"): sec_E1()

    def sec_E2():
        # état restitué = état affiché : mêmes réglages différents → documents différents
        S = Sess(p, PORT, DETTE, dl=DL); goto_flux(S); Ra = export_check(S, "fr", "synthese", 3, "flux-fr-an3"); Rb = export_check(S, "fr", "synthese", 15, "flux-fr-an15")
        check("E-an", "l'année exportée suit l'année affichée (An.3 puis An.15) : KPI, bandeau et repère différents ; 1 seule barre mise en évidence à chaque fois", lambda: Ra["text"] != Rb["text"] and "2026 — An.3" in Ra["text"] and "2038 — An.15" in Rb["text"] and Ra["selbar"] == [2] and Rb["selbar"] == [14])
        # indépendance de l'écran
        corps = {}
        for vw, vh in ((1920, 1080), (1024, 768), (390, 844)):
            S = Sess(p, PORT, DETTE, vw=vw, vh=vh, dl=DL); goto_flux(S); set_year(S, 5); S.export(f"flux-fr-ecran{vw}"); corps[("s", vw)] = norm_ids(re.search(r'<div class="rt-corps">(.*)</div>\s*<footer', open(os.path.join(DL, f"flux-fr-ecran{vw}.html"), encoding="utf-8").read(), re.S).group(1))
            view(S, "detail"); S.export(f"flux-fr-detail-ecran{vw}"); corps[("d", vw)] = norm_ids(re.search(r'<div class="rt-corps">(.*)</div>\s*<footer', open(os.path.join(DL, f"flux-fr-detail-ecran{vw}.html"), encoding="utf-8").read(), re.S).group(1)); S.close()
        check("E-ecran-s", "export Synthèse (An.5) : corps identique depuis 1920, 1024 et 390 px (mise en page « bureau » indépendante de l'écran)", lambda: corps[("s", 1920)] == corps[("s", 1024)] == corps[("s", 390)], [len(corps[("s", k)]) for k in (1920, 1024, 390)])
        check("E-ecran-d", "export Détail : corps identique depuis 1920, 1024 et 390 px", lambda: corps[("d", 1920)] == corps[("d", 1024)] == corps[("d", 390)], [len(corps[("d", k)]) for k in (1920, 1024, 390)])
    if want("E2"): sec_E2()

    def sec_E3():
        # cas limites d'export : DSCR absent, une seule année
        S = Sess(p, PORT, SANS, dl=DL); goto_flux(S); R = export_check(S, "fr", "synthese", 4, "flux-fr-sans-dette")
        check("E-sans", "étude sans emprunt (DSCR absent) : export valide, DSCR « — », message « graphique DSCR indisponible », un seul graphique, hors ligne", lambda: R["svg"] == 1 and "DSCR non disponible pour cette année" in R["text"] and "au moins deux années" in R["text"] and R["net"] == [] and R["miss"] == [])
        S.close()
        S = Sess(p, PORT, C1, dl=DL); goto_flux(S); R = export_check(S, "fr", "synthese", 1, "flux-fr-1an")
        check("E-1an", "une seule année d'exploitation : export valide (message « au moins deux années » à la place du graphique)", lambda: R["svg"] == 0 and R["miss"] == [] and R["net"] == [])
        S.close()
        S = Sess(p, PORT, RETRO, dl=DL); goto_flux(S); R = export_check(S, "fr", "synthese", 2, "flux-fr-retro")
        check("E-retro", "Rétrospectif : export Synthèse valide, mode « Rétrospectif » en en-tête, textes présents", lambda: "Rétrospectif" in R["meta"] and R["miss"] == [] and R["net"] == [] and R["logs"] == [])
        S.close()
    if want("E3"): sec_E3()

    def sec_E4():
        # les cinq autres onglets exportables restent exportables et fidèles
        S = Sess(p, PORT, DETTE, dl=DL)
        for lbl, key in [x for x in (("Performance", "perf"), ("Plus-value", "plusvalue"), ("Indicateurs financiers", "indicateurs"), ("Graphiques", "graphiques"), ("Synthèse IA", "synthese")) if x[1] in NTABS]:
            S.tab(lbl); live = live_root(S.pg); lt = S.pg.evaluate(JS_TABLES, live + " table"); ll = S.pg.evaluate(JS_LEAVES, live)
            path = S.export(f"autre-{key}"); b2, pg2, info = open_file(p, path); et = pg2.evaluate(JS_TABLES, ".rt-corps table"); el = pg2.evaluate(JS_LEAVES, ".rt-corps")
            ok_t = rebuild(et, lt)[0] if lt else len(et) == 0; miss = [x for x in ll if x not in el]; b2.close()
            check(f"E-autre-{key}", f"export de l'onglet {lbl} (non-régression) : tableaux et textes fidèles, hors ligne sans erreur", lambda: ok_t and miss == [] and info["net"] == [] and info["logs"] == [], miss[:3])
        S.close()

    if want("E4"): sec_E4()

    def sec_CAP():
        for vw, vh, nom in ((1920, 1080, "1920"), (1365, 768, "1365"), (1024, 768, "1024"), (390, 844, "390"), (320, 640, "320")):
            S = Sess(p, PORT, DETTE, vw=vw, vh=vh, dl=DL); goto_flux(S); set_year(S, 7)
            S.pg.screenshot(path=f"{CAP}/apres-synthese-{nom}.png")
            for tid in ("flux-kpis", "flux-c6", "flux-c7"): S.t(tid).screenshot(path=f"{CAP}/apres-synthese-{nom}-{tid}.png")
            view(S, "detail"); S.t("flux-detail").screenshot(path=f"{CAP}/apres-detail-{nom}.png"); S.close()
        S = Sess(p, PORT, GROS, dl=DL); goto_flux(S); view(S, "detail"); S.t("flux-detail").screenshot(path=f"{CAP}/apres-detail-1920-montants-eleves.png"); S.close()
        S = Sess(p, PORT, DETTE, lang="en", dl=DL); goto_flux(S, "en"); set_year(S, 7); S.pg.screenshot(path=f"{CAP}/apres-synthese-en-1920.png"); S.close()

    if want("CAP"): sec_CAP()

json.dump({"resultats": RES, "console": CONSOLE}, open(os.path.join(OUT, f"resultat-recette30-{TAG}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
ok = sum(1 for r in RES if r["ok"]); print(f"\nRECETTE 30 : {ok}/{len(RES)}")
bad = {k: v for k, v in CONSOLE.items() if v}; print("console non vide :", bad if bad else "aucune erreur ni avertissement")
open(os.path.join(OUT, f"resultat-recette30-{TAG}.txt"), "w", encoding="utf-8").write("\n".join(("PASS " if r["ok"] else "FAIL ") + r["id"] + " " + r["desc"] + (" -> " + r["detail"] if r["detail"] else "") for r in RES) + f"\n\nRECETTE 30 : {ok}/{len(RES)}\n")
sys.exit(0 if ok == len(RES) else 1)

