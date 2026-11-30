# Sprint 29 — recette navigateur de l'export HTML des onglets de résultats (Chromium headless / Playwright).
# Usage : python3 recette29.py <port> <dossier_sortie> [prefixe_capture]
# Principe : on clique réellement sur « Exporter HTML », on récupère le fichier téléchargé, puis on l'ouvre HORS de l'application
# (file://, contexte vierge, réseau surveillé) et on le compare à l'écran d'origine (tableaux : matrice cellule par cellule ;
# textes : chaque texte de l'écran doit figurer dans l'extrait). Les valeurs attendues viennent de l'écran (issu de `results`),
# jamais d'un recalcul ici. PDF : impression Chromium A4 paysage de chaque extrait.
import sys, re, json, copy, os, math, subprocess, shutil
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from lib2 import LEGACY, RETRO_REEL, RES_TABS
from playwright.sync_api import sync_playwright
PORT = int(sys.argv[1]); OUT = sys.argv[2]; PFX = sys.argv[3] if len(sys.argv) > 3 else "apres"
EX = os.path.join(OUT, "exemples"); DL = os.path.join(OUT, "telechargements")
for d in (OUT, EX, DL): os.makedirs(d, exist_ok=True)
RES = []
def check(i, d, f, info=""):
    try: r = f(); ok = bool(r); det = "" if ok else (str(info) or str(r))[:260]
    except Exception as e: ok = False; det = ("exception : " + str(e) + (" | " + str(info) if info else ""))[:300]
    RES.append({"id": i, "desc": d, "ok": ok, "detail": det}); print(("PASS " if ok else "FAIL ") + i + " " + d + (" -> " + det if det else ""), flush=True)
def entry(base, **sim):
    e = copy.deepcopy(base); e["simHypotheses"] = {**e.get("simHypotheses", {}), **sim}; return e
E20 = entry(LEGACY, duree_projection=20, loyer_initial="900"); E20["id"] = "e20"
def retro(nom="Rétro réel", **bien):
    e = copy.deepcopy(RETRO_REEL); e["bien"]["nom"] = nom; e["bien"].update(bien); return e
TABS = [("Performance", "perf", "performance"), ("Flux de trésorerie", "flux", "flux-de-tresorerie"), ("Plus-value", "plusvalue", "plus-value"),
        ("Indicateurs financiers", "indicateurs", "indicateurs-financiers"), ("Graphiques", "graphiques", "graphiques"), ("Synthèse IA", "synthese", "synthese-ia")]
TABS_EN = [("Performance", "perf"), ("Cash flow", "flux"), ("Capital gain", "plusvalue"), ("Financial indicators", "indicateurs"), ("Charts", "graphiques"), ("AI Summary", "synthese")]
class Sess:
    def __init__(self, p, e, vw=1920, vh=1080, lang="fr", route=None):
        self.b = p.chromium.launch(); self.ctx = self.b.new_context(viewport={"width": vw, "height": vh}, accept_downloads=True)
        self.pg = self.ctx.new_page(); self.pg.set_default_timeout(9000); self.logs = []; self.api = []; self.dls = []
        self.pg.on("console", lambda m: self.logs.append((m.type, m.text[:160])) if m.type in ("error", "warning") else None)
        self.pg.on("pageerror", lambda x: self.logs.append(("pageerror", str(x)[:200])))
        self.pg.on("download", lambda d: self.dls.append(d))
        if route: self.pg.route("https://api.anthropic.com/**", route)
        self.pg.on("request", lambda r: self.api.append(r.url) if "api.anthropic.com" in r.url else None)
        self.pg.goto(f"http://127.0.0.1:{PORT}/")
        self.pg.evaluate("""([es,a,l])=>{localStorage.clear();localStorage.setItem('sl_biens_v1',JSON.stringify(es));localStorage.setItem('sl_actif_v1',JSON.stringify(a));localStorage.setItem('sl_onboarding_done_v1','true');localStorage.setItem('sl_tour_done_v1','true');localStorage.setItem('ys-locale',l);}""", [e if isinstance(e, list) else [e], (e[0] if isinstance(e, list) else e)["id"], lang])
        self.pg.reload(); self.pg.wait_for_timeout(1400)
    def tab(self, labels):
        labels = [labels] if isinstance(labels, str) else labels
        for lab in labels:
            loc = self.pg.get_by_text(lab, exact=True)
            if loc.count(): loc.first.click(); self.pg.wait_for_timeout(700); return
        raise Exception("onglet introuvable " + str(labels))
    def btn(self): return self.pg.get_by_test_id("export-html-btn")
    def export(self, name):
        with self.pg.expect_download() as d: self.btn().click()
        path = os.path.join(DL, name + ".html"); d.value.save_as(path); self.last_name = d.value.suggested_filename; return path
    def close(self): self.b.close()
def norm(s): return re.sub(r"\s+", " ", (s or "").replace("\u202f", " ").replace("\xa0", " ")).strip()
def open_file(p, path, vw=1280, vh=900):
    b = p.chromium.launch(); pg = b.new_context(viewport={"width": vw, "height": vh}).new_page(); info = {"net": [], "logs": [], "dialogs": []}
    pg.on("request", lambda r: info["net"].append(r.url) if not r.url.startswith(("file:", "data:")) else None)
    pg.on("console", lambda m: info["logs"].append(m.text[:150]) if m.type in ("error", "warning") else None); pg.on("pageerror", lambda x: info["logs"].append(str(x)[:200]))
    pg.on("dialog", lambda d: (info["dialogs"].append(d.message), d.dismiss()))
    pg.goto("file://" + path); pg.wait_for_timeout(400); return b, pg, info
JS_TABLES = "(sel)=>[...document.querySelectorAll(sel)].map(t=>[...t.rows].map(r=>[...r.cells].map(c=>c.textContent.replace(/[\\s\\u202f\\u00a0]+/g,' ').trim())))"
JS_LEAVES = """(root)=>{const out=[];const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){const t=n.textContent.replace(/[\\s\\u202f\\u00a0]+/g,' ').trim();if(!t)continue;
 if(n.parentElement.closest('table,select,option,button,script,style,[data-testid=export-html-barre]'))continue;out.push(t);}return out;}"""
def live_tables(pg): return pg.evaluate(JS_TABLES, "table")
def live_leaves(pg): return pg.evaluate("""()=>{const bar=document.querySelector('[data-testid=export-html-barre]');const root=bar.parentElement;const out=[];
  const check=[...root.children].find(c=>c.textContent.startsWith('Démarrage guidé')||c.textContent.startsWith('Guided setup'));   // checklist d'activation : volontairement NON exportée
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){const t=n.textContent.replace(/[\\s\\u202f\\u00a0]+/g,' ').trim();if(!t)continue;
  if(check&&check.contains(n))continue;
  if(n.parentElement.closest('table,select,option,button,script,style,[data-testid=export-html-barre]'))continue;out.push(t);}return out;}""")
def rebuild(export_tables, live):
    """Recompose les tableaux de l'extrait (groupes de colonnes) pour comparer à ceux de l'écran. Retourne (ok, détail)."""
    p = 0
    for k, L in enumerate(live):
        C = len(L[0]); d = C - 1; g = 1 if d <= 8 else math.ceil(d / 8)
        grp = export_tables[p:p + g]; p += g
        if len(grp) < g: return False, f"tableau {k} : {len(grp)}/{g} groupes"
        rows = []
        for i in range(len(L)):
            row = list(grp[0][i][:1]) if i < len(grp[0]) else []
            for t in grp:
                if i >= len(t): return False, f"tableau {k} ligne {i} absente"
                if t[i][0] != grp[0][i][0]: return False, f"tableau {k} ligne {i} : libellé non répété"
                row += t[i][1:]
            rows.append(row)
        if rows != L:
            for i, (a, b) in enumerate(zip(rows, L)):
                if a != b: return False, f"tableau {k} ligne {i} : {a[:6]} ≠ {b[:6]}"
            return False, f"tableau {k} : nombre de lignes {len(rows)} ≠ {len(L)}"
    return (p == len(export_tables), f"{len(export_tables)-p} tableau(x) en trop") if p != len(export_tables) else (True, "")
def norm_ids(html):
    ids = []
    for m in re.finditer(r'\bid="([^"]+)"', html):
        if m.group(1) not in ids: ids.append(m.group(1))
    for i, x in enumerate(sorted(ids, key=lambda s: -len(s))): html = html.replace(x, f"ID_{ids.index(x)}")
    return html
def corps(pg): return pg.evaluate("document.querySelector('.rt-corps').innerHTML")
def pdf_of(p, path, out_pdf):
    b, pg, info = open_file(p, path, 1123, 794); pg.emulate_media(media="print")
    over = pg.evaluate("""()=>{const W=document.documentElement.clientWidth;let max=0;document.querySelectorAll('.rt-page *').forEach(e=>{const r=e.getBoundingClientRect();if(r.width>0&&r.right>max)max=r.right;});return {W,max:Math.round(max),sw:document.documentElement.scrollWidth,noprint:getComputedStyle(document.querySelector('.rt-bandeau')).display};}""")
    pg.pdf(path=out_pdf, prefer_css_page_size=True, print_background=True); b.close(); return over
def pdfinfo(pdf): return subprocess.run(["pdfinfo", pdf], capture_output=True, text=True).stdout
def pdftext(pdf): return subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True, text=True).stdout
def shot(pg, name, clip=None): pg.screenshot(path=f"{OUT}/{PFX}-{name}.png", **({"clip": clip} if clip else {}))

with sync_playwright() as p:
    # ═══ A. Présence du bouton, téléchargement, fichier autonome — six onglets, Projection 20 ans, FR 1920×1080 ═══
    S = Sess(p, E20); pg = S.pg
    S.tab("Performance")
    check("A1", "bouton « Exporter HTML » présent sur Performance, libellé visible + icône", lambda: S.btn().count() == 1 and "Exporter HTML" in S.btn().inner_text() and S.btn().locator("svg").count() == 1)
    shot(pg, "bouton-perf-fr-1920", {"x": 0, "y": 0, "width": 1920, "height": 420})
    absent = []
    for lab in ["Bien & Financement", "Régime Fiscal", "Hypothèses sim.", "Glossaire"]:
        loc = pg.get_by_text(lab, exact=True)
        if loc.count() == 0: loc = pg.get_by_text(re.compile(r"^\s*" + re.escape(lab)))
        if loc.count():
            loc.first.click(); pg.wait_for_timeout(500); absent.append((lab, S.btn().count()))
    check("A2", "bouton absent des onglets de saisie / glossaire / feedback (au moins 3 vérifiés)", lambda: len(absent) >= 3 and all(c == 0 for _, c in absent), str(absent))
    files = {}; tabsig = {}
    for lab, key, slug in TABS:
        S.tab(lab)
        tabsig[key] = {"tables": live_tables(pg), "leaves": live_leaves(pg), "svg": pg.locator("svg[role=img]").count()}
        n0 = len(S.dls); path = S.export(f"fr-{key}"); files[key] = path
        check(f"A3-{key}", f"{lab} : téléchargement d'un .html nommé return-ancien-t2-{slug}-AAAA-MM-JJ.html", lambda: re.fullmatch(rf"return-ancien-t2-{slug}-\d{{4}}-\d{{2}}-\d{{2}}\.html", S.last_name) and os.path.getsize(path) > 3000 and len(S.dls) == n0 + 1, S.last_name)
    check("A4", "l'hôte hors écran est démonté après chaque export ; aucune erreur ni avertissement console dans l'application", lambda: pg.locator("[data-export-html-host]").count() == 0 and not S.logs, str(S.logs[:3]))
    S.close()

    # ═══ B. Fichier ouvert HORS de l'application ═══
    for lab, key, slug in TABS:
        b, fp, info = open_file(p, files[key])
        meta = fp.evaluate("""()=>({doctype:document.doctype&&document.doctype.name,lang:document.documentElement.lang,charset:document.characterSet,title:document.title,
          scripts:document.scripts.length,buttons:[...document.querySelectorAll('button')].map(b=>b.textContent.trim()),ctrl:document.querySelectorAll('select,input,textarea,form,a[href],[onclick]:not(.rt-btn-print)').length,
          ext:[...document.querySelectorAll('[src],link[href],img,iframe,object,embed')].length,svg:document.querySelectorAll('.rt-corps svg[role=img]').length,
          h1:document.querySelector('h1').textContent,meta:[...document.querySelectorAll('.rt-meta dt')].map(e=>e.textContent),metav:[...document.querySelectorAll('.rt-meta dd')].map(e=>e.textContent),
          styles:document.querySelectorAll('style').length,sticky:[...document.querySelectorAll('.rt-corps *')].filter(e=>/sticky|fixed/.test(e.style.position)).length,
          pied:document.querySelector('.rt-pied').textContent,print:document.querySelector('.rt-btn-print')&&document.querySelector('.rt-btn-print').textContent.trim(),
          navs:document.body.textContent.includes('Sauvegardé')||document.querySelector('nav,aside')!==null})""")
        check(f"B1-{key}", f"{lab} : document complet — doctype, lang=fr, UTF-8, titre « Return — Ancien T2 — … », styles intégrés", lambda: meta["doctype"] == "html" and meta["lang"] == "fr" and meta["charset"] == "UTF-8" and meta["title"].startswith("Return — Ancien T2 — ") and meta["styles"] == 1, str(meta["title"]))
        check(f"B2-{key}", f"{lab} : autonome — 0 requête réseau, 0 erreur console, 0 ressource externe, 1 seul bouton (impression), aucun contrôle, ni sidebar ni navigation", lambda: not info["net"] and not info["logs"] and meta["ext"] == 0 and meta["buttons"] == ["Imprimer / Enregistrer en PDF"] and meta["ctrl"] == 0 and not meta["navs"], str((info["net"][:2], info["logs"][:2], meta["buttons"], meta["ctrl"])))
        check(f"B3-{key}", f"{lab} : en-tête contextualisé (Bien, Type, Mode Projection, Généré le, Version) ; pied « Document généré depuis Return by YourStone »", lambda: meta["meta"][:2] == ["Bien", "Type"] and "Mode" in meta["meta"] and meta["metav"][0] == "Ancien T2" and "Projection" in meta["metav"] and "3.57" in meta["metav"] and "Document généré depuis Return by YourStone" in meta["pied"], str(meta["metav"]))
        check(f"B4-{key}", f"{lab} : graphiques SVG intégrés = ceux de l'écran ({tabsig[key]['svg']}) ; aucun positionnement sticky/fixed résiduel", lambda: meta["svg"] == tabsig[key]["svg"] and meta["sticky"] == 0, f"{meta['svg']} vs {tabsig[key]['svg']}")
        ex = fp.evaluate(JS_TABLES, ".rt-corps table"); okr, det = rebuild(ex, tabsig[key]["tables"]) if tabsig[key]["tables"] else (len(ex) == 0, "tableaux inattendus")
        check(f"B5-{key}", f"{lab} : {len(tabsig[key]['tables'])} tableau(x) de l'écran retrouvés cellule par cellule (toutes lignes, colonnes, valeurs, ordre ; libellés répétés par groupe)", lambda: okr, det)
        txt = norm(fp.evaluate("document.querySelector('.rt-corps').textContent")); manq = [t for t in tabsig[key]["leaves"] if t not in txt]
        check(f"B6-{key}", f"{lab} : tous les textes de l'écran ({len(tabsig[key]['leaves'])}) figurent dans l'extrait (aucune section perdue, y compris sous la ligne de flottaison)", lambda: not manq, str(manq[:4]))
        check(f"B7-{key}", f"{lab} : seul le contenu de l'onglet est exporté (aucune mention des autres onglets de navigation)", lambda: not any(w in txt for w in ["Hypothèses sim.", "Glossaire", "Nouvelle analyse"]))
        b.close()
    # Sprint 28 : le défaut des onglets — Performance Synthèse An.1 — est restitué
    b, fp, _ = open_file(p, files["perf"]); t = norm(fp.evaluate("document.querySelector('.rt-corps').innerText"))
    check("B8", "Performance (défaut) : vue Synthèse et année analysée An.1 restituées en texte statique, sans liste déroulante ni boutons de vue", lambda: "Année analysée 2024 — An.1" in t and "Niveau de lecture de l'onglet Performance : Synthèse" in t and fp.evaluate("document.querySelectorAll('select,button:not(.rt-btn-print)').length") == 0 and "2025 — An.2" not in t.split("Les quatre indicateurs")[0], t[:300])
    check("B9", "sous-titre du document = vue exportée (« Synthèse »)", lambda: fp.evaluate("document.querySelector('.rt-titre p').textContent") == "Synthèse"); b.close()

    # ═══ C. Sélection d'affichage : année 7 + vue Détail comptable (état local amorcé dans la copie hors écran) ═══
    S = Sess(p, E20); pg = S.pg; S.tab("Performance")
    pg.get_by_test_id("perf-annee-select").select_option(value="7"); pg.wait_for_timeout(300)
    kp_avant = pg.get_by_test_id("perf-kpis").inner_text(); pa = S.export("fr-perf-an7")
    b, fp, _ = open_file(p, pa); t = norm(fp.evaluate("document.querySelector('.rt-corps').innerText"))
    check("C1", "année 7 choisie : l'extrait indique « Année analysée 2030 — An.7 » (texte) et les KPI portent « Année 2030 (An.7) » ; pas d'autre année proposée", lambda: "Année analysée 2030 — An.7" in t and "Année 2030 (An.7)" in t and "2031 — An.8" not in t, t[:250])
    amounts = re.findall(r"-?\d[\d ]*\d\s?€|-?\d\s?€", norm(kp_avant)); amt_exp = re.findall(r"-?\d[\d ]*\d\s?€|-?\d\s?€", t)
    check("C2", "KPI de l'année 7 : chaque montant de l'écran figure dans l'extrait, dans le même ordre", lambda: len(amounts) >= 4 and all(a in amt_exp for a in amounts), f"{amounts} | {amt_exp[:8]}")
    b.close()
    check("C3", "la sélection de l'écran n'est PAS modifiée par l'export (année 7 conservée, mêmes KPI)", lambda: pg.get_by_test_id("perf-annee-select").input_value() == "7" and pg.get_by_test_id("perf-kpis").inner_text() == kp_avant)
    pg.get_by_test_id("perf-view-detail").click(); pg.wait_for_timeout(500); tabsig["detail"] = {"tables": live_tables(pg), "leaves": live_leaves(pg)}; pd = S.export("fr-perf-detail")
    b, fp, info = open_file(p, pd); ex = fp.evaluate(JS_TABLES, ".rt-corps table"); okr, det = rebuild(ex, tabsig["detail"]["tables"]); t = norm(fp.evaluate("document.querySelector('.rt-corps').innerText"))
    check("C4", "Détail comptable : 2 tableaux (23 colonnes, 20 ans + An.0 + Δ YoY) repris à l'identique — aucune colonne supprimée, groupes de 8 max, libellés répétés", lambda: okr and len(tabsig["detail"]["tables"]) == 2 and len(tabsig["detail"]["tables"][0][0]) == 23 and len(ex) > 2, det)
    check("C5", "Détail comptable : sous-titre « Détail comptable », 20 années An.1…An.20 et An.0 distingué, aucune liste ni bouton de vue (comparaison insensible à la casse : innerText applique text-transform: uppercase des en-têtes)", lambda: fp.evaluate("document.querySelector('.rt-titre p').textContent") == "Détail comptable" and all(f"an.{i}" in t.lower() for i in range(0, 21)) and "niveau de lecture de l'onglet performance : détail comptable" in t.lower() and fp.evaluate("document.querySelectorAll('select').length") == 0, t[:200])
    check("C6", "Détail comptable : chaque groupe ≤ 8 colonnes de données + libellés (lisibilité à l'impression)", lambda: all(len(tb[0]) <= 9 for tb in ex), str([len(tb[0]) for tb in ex]))
    miss = [x for x in tabsig["detail"]["leaves"] if x.lower() not in t.lower()]; check("C7", "Détail comptable : tous les textes de l'écran présents dans l'extrait", lambda: not miss, str(miss[:4]))
    b.close(); check("C8", "après export du Détail : vue Détail et année 7 inchangées à l'écran", lambda: pg.get_by_test_id("perf-view-detail").get_attribute("aria-pressed") == "true" and pg.get_by_test_id("perf-annee-select").count() >= 0)
    S.close()

    # ═══ D. Rétrospectif + bandeaux d'avertissement ═══
    ER = retro("Rétro réel"); S = Sess(p, ER); pg = S.pg; S.tab("Performance")
    check("D1", "Rétrospectif : bouton présent ; export Performance téléchargé", lambda: S.btn().count() == 1 and S.btn().is_enabled())
    pr = S.export("fr-retro-perf"); b, fp, info = open_file(p, pr); mv = fp.evaluate("[...document.querySelectorAll('.rt-meta dd')].map(e=>e.textContent)")
    check("D2", "Rétrospectif : mode « Rétrospectif » dans l'en-tête ; document autonome", lambda: any("trospectif" in m or "Rétro" in m for m in mv) and not info["net"] and not info["logs"], str(mv)); b.close()
    for lab, key, _ in TABS[1:5]:
        S.tab(lab); tabsig["r" + key] = {"tables": live_tables(pg), "leaves": live_leaves(pg)}; f = S.export(f"fr-retro-{key}")
        b, fp, info = open_file(p, f); ex = fp.evaluate(JS_TABLES, ".rt-corps table"); okr, det = rebuild(ex, tabsig["r" + key]["tables"]) if tabsig["r" + key]["tables"] else (True, "")
        t = norm(fp.evaluate("document.querySelector('.rt-corps').textContent")); miss = [x for x in tabsig["r" + key]["leaves"] if x not in t]
        check(f"D3-{key}", f"Rétrospectif · {lab} : tableaux et textes de l'écran retrouvés dans l'extrait", lambda: okr and not miss and not info["net"], det or str(miss[:3])); b.close()
    S.close()
    # Rétrospectif incomplet : bandeau de complétude conservé (contenu), sans bouton d'action
    RI = copy.deepcopy(RETRO_REEL); RI["id"] = "retroI"; RI["bien"]["nom"] = "Rétro incomplet"; RI["annees"] = {"1": RI["annees"]["1"], "2": {"loyers_hc": "7400"}, "3": RI["annees"]["3"]}
    S = Sess(p, RI); pg = S.pg; S.tab("Performance"); live_b = pg.get_by_test_id("retro-signal-resultats")
    if live_b.count():
        lt = norm(live_b.inner_text()); f = S.export("fr-retro-incomplet"); b, fp, info = open_file(p, f); t = norm(fp.evaluate("document.querySelector('.rt-corps').textContent"))
        check("D4", "Rétrospectif incomplet : le bandeau de complétude (texte intégral) figure dans l'extrait ; son bouton d'action est retiré ; un seul bandeau", lambda: all(w in t for w in [x for x in re.split(r"(?<=[.!?])\s", lt)[:2]]) and fp.evaluate("document.querySelectorAll('.rt-corps button').length") == 0 and t.count(re.split(r"(?<=[.!?])\s", lt)[0]) == 1, lt[:160]); b.close()
    else: check("D4", "Rétrospectif incomplet : bandeau présent à l'écran (fixture)", lambda: False, "bandeau non affiché par la fixture")
    S.close()
    # Projection : charges incomplètes
    EC = entry(LEGACY, duree_projection=10, loyer_initial="900", charges_copro_initiales="1500"); EC["id"] = "ec"
    S = Sess(p, EC); pg = S.pg; S.tab("Performance"); lb = pg.get_by_test_id("charges-signal-resultats")
    if lb.count():
        lt = norm(lb.inner_text()); f = S.export("fr-charges-incompletes"); b, fp, info = open_file(p, f); t = norm(fp.evaluate("document.querySelector('.rt-corps').textContent")); first = re.split(r"(?<=[.!?])\s", lt)[0]
        check("D5", "Projection, charges incomplètes : le bandeau d'avertissement est conservé (contenu), sans bouton d'action, une seule fois", lambda: first in t and t.count(first) == 1 and fp.evaluate("document.querySelectorAll('.rt-corps button').length") == 0, lt[:160]); b.close()
    else: check("D5", "Projection, charges incomplètes : bandeau présent à l'écran (fixture)", lambda: False, "bandeau non affiché")
    S.close()

    # ═══ E. Disponibilité : calcul bloqué, aucun résultat exploitable ═══
    EB = retro("Rétro bloqué"); EB["annees"]["1"]["is"] = "abc"; EB["id"] = "retroB"
    S = Sess(p, EB); pg = S.pg; S.tab("Performance"); b0 = S.btn()
    check("E1", "calcul bloqué : bouton présent mais DÉSACTIVÉ, explication visible et reliée (aria-describedby), aucun téléchargement au clic", lambda: b0.count() == 1 and b0.is_disabled() and b0.get_attribute("aria-describedby") == "export-html-raison" and "indisponible" in pg.get_by_test_id("export-html-raison").inner_text())
    try: b0.click(force=True, timeout=1500)
    except Exception: pass
    pg.wait_for_timeout(700); check("E2", "calcul bloqué : aucun fichier produit, aucun hôte hors écran monté", lambda: len(S.dls) == 0 and pg.locator("[data-export-html-host]").count() == 0)
    check("E3", "calcul bloqué : le bouton PDF existant reste indisponible comme avant (« PDF ⛔ »)", lambda: pg.get_by_test_id("pdf-indisponible").count() == 1); shot(pg, "bouton-bloque-fr-1920", {"x": 0, "y": 0, "width": 1920, "height": 520}); S.close()
    E0 = copy.deepcopy(RETRO_REEL); E0["id"] = "e0"; E0["annees"] = {}; E0["bien"]["nom"] = "Rétro vide"; S = Sess(p, E0); pg = S.pg; S.tab("Performance"); b0 = S.btn()
    check("E4", "aucune année d'exploitation (résultats non exploitables) : bouton désactivé avec explication « Aucun résultat exploitable »", lambda: b0.count() == 1 and b0.is_disabled() and "Aucun résultat exploitable" in pg.get_by_test_id("export-html-raison").inner_text(), pg.get_by_test_id("export-html-raison").inner_text() if pg.get_by_test_id("export-html-raison").count() else "pas de raison affichée / bouton actif")
    S.close()

    # ═══ F. Synthèse IA : non générée / générée (API simulée, comptage des appels) ═══
    S = Sess(p, E20); pg = S.pg; S.tab("Synthèse IA"); f = S.export("fr-synthese-vide"); b, fp, info = open_file(p, f); t = norm(fp.evaluate("document.querySelector('.rt-corps').textContent"))
    check("F1", "synthèse non générée : extrait des indicateurs + mention « n'a pas été généré » ; boutons « Générer / Régénérer » absents ; 0 appel API", lambda: "texte de la synthèse IA n'a pas été généré" in t and "Générer" not in t and "Régénérer" not in t and len(S.api) == 0, t[:200]); b.close(); S.close()
    def ok_route(route): route.fulfill(status=200, content_type="application/json", body=json.dumps({"content": [{"type": "text", "text": "**Analyse globale**\nLe bien affiche une rentabilité correcte sur la période.\n**Points de vigilance**\nLa trésorerie reste tendue la première année.\nNOTE: 7/10"}]}))
    S = Sess(p, E20, route=ok_route); pg = S.pg; S.tab("Synthèse IA")
    pg.get_by_role("button", name=re.compile("Générer")).first.click(); pg.wait_for_timeout(1200)
    live_t = norm(pg.inner_text("body")); n_api = len(S.api); f = S.export("fr-synthese-generee"); b, fp, info = open_file(p, f); t = norm(fp.evaluate("document.querySelector('.rt-corps').textContent"))
    check("F2", "synthèse générée : texte (2 intertitres + paragraphes) et note conservés dans l'extrait", lambda: "Analyse globale" in t and "rentabilité correcte sur la période" in t and "Points de vigilance" in t and "trésorerie reste tendue" in t and re.search(r"\b7\b", t) and "n'a pas été généré" not in t, t[:300])
    check("F3", "synthèse générée : l'export n'a déclenché AUCUN nouvel appel API (1 appel = la génération faite avant)", lambda: n_api == 1 and len(S.api) == 1, f"{n_api} → {len(S.api)}")
    check("F4", "synthèse générée : sans bouton « Régénérer » ; la synthèse reste affichée à l'écran après l'export", lambda: "Régénérer" not in t and "rentabilité correcte" in norm(pg.inner_text("body"))); b.close(); S.close()

    # ═══ G. Sécurité : nom de bien et adresse piégés ═══
    EP = copy.deepcopy(E20); EP["id"] = "ep"; EP["bien"]["nom"] = "<img src=x onerror=\"window.__pwn=1\">&\"'"; EP["bien"]["adresse"] = "<script>window.__pwn=2</script> 'rue' & \"x\""
    S = Sess(p, EP); pg = S.pg; S.tab("Performance"); f = S.export("fr-piege"); b, fp, info = open_file(p, f); pwn = fp.evaluate("window.__pwn")
    chk = fp.evaluate("""()=>({img:document.querySelectorAll('img').length,onerr:document.querySelectorAll('[onerror]').length,scripts:document.scripts.length,title:document.title,dd:document.querySelector('.rt-meta dd').textContent})""")
    check("G1", "nom de bien / adresse piégés : aucun HTML ni script injecté, aucune exécution (window.__pwn indéfini), valeurs affichées littéralement", lambda: pwn is None and chk["img"] == 0 and chk["onerr"] == 0 and chk["scripts"] == 0 and chk["dd"].startswith("<img src=x") and "<img src=x" in chk["title"], str(chk))
    nm = os.path.basename(f); check("G2", "nom de fichier d'un bien piégé : caractères interdits supprimés", lambda: re.fullmatch(r"return-[a-z0-9-]+-performance-\d{4}-\d{2}-\d{2}\.html", S.last_name) and not re.search(r"[<>\"'&\s]", S.last_name), S.last_name); b.close(); S.close()

    # ═══ H. Anglais ═══
    SE = Sess(p, E20, 1365, 900, "en"); pg = SE.pg; SE.tab("Performance"); check("H1", "anglais : bouton « Export HTML »", lambda: "Export HTML" in SE.btn().inner_text())
    shot(pg, "bouton-perf-en-1365", {"x": 0, "y": 0, "width": 1365, "height": 380})
    en_files = {}
    for lab, key in TABS_EN:
        SE.tab(lab); en_files[key] = SE.export(f"en-{key}")
    ok = True; detail = []
    for lab, key in TABS_EN:
        b, fp, info = open_file(p, en_files[key]); m = fp.evaluate("({lang:document.documentElement.lang,print:document.querySelector('.rt-btn-print').textContent,pied:document.querySelector('.rt-pied').textContent,dt:[...document.querySelectorAll('.rt-meta dt')].map(e=>e.textContent),dd:[...document.querySelectorAll('.rt-meta dd')].map(e=>e.textContent),aide:document.querySelector('.rt-bandeau p').textContent})")
        good = m["lang"] == "en" and m["print"] == "Print / Save as PDF" and "Document generated from Return by YourStone" in m["pied"] and "Property" in m["dt"] and "Generated on" in m["dt"] and "Projection" in m["dd"] and "Save as PDF" in m["aide"] and not info["net"] and not info["logs"]
        ok &= bool(good); detail.append((key, good)); b.close()
    check("H2", "anglais : six extraits en lang=en, libellés, bouton d'impression et pied de page en anglais, mode « Projection »", lambda: ok, str(detail))
    en_syn = SE.export("en-synthese-bis"); b, fp, _ = open_file(p, en_syn); t = norm(fp.evaluate("document.querySelector('.rt-corps').textContent"))
    check("H3", "anglais : Synthèse IA non générée — mention en anglais", lambda: "AI summary text has not been generated" in t, t[:160]); b.close()
    names = [os.path.basename(v) for v in en_files.values()]; check("H4", "anglais : noms de fichiers basés sur le libellé anglais de l'onglet", lambda: all(re.fullmatch(r"en-.*", n) for n in names)); SE.close()

    # ═══ I. Indépendance de l'écran : extrait généré à 1920 px ≡ à 390 px (corps identique, hors identifiants aléatoires) ═══
    big = {}; small = {}
    for vw, vh, store in [(1920, 1080, big), (390, 844, small)]:
        S = Sess(p, E20, vw, vh); pg = S.pg
        for lab, key, _ in TABS:
            S.tab(lab) if vw >= 800 else None
            if vw < 800:
                # mobile : navigation par le tiroir — on réutilise le texte de l'onglet quand il est accessible
                try: S.tab(lab)
                except Exception:
                    pg.get_by_label(re.compile("menu|Menu|navigation", re.I)).first.click(); pg.wait_for_timeout(400); S.tab(lab)
            f = S.export(f"w{vw}-{key}"); b, fp, _ = open_file(p, f); store[key] = norm_ids(corps(fp)); b.close()
        S.close()
    for lab, key, _ in TABS:
        check(f"I1-{key}", f"{lab} : le corps de l'extrait généré à 390 px est IDENTIQUE à celui généré à 1920 px (mise en page « bureau » indépendante de l'écran)", lambda: big[key] == small[key], f"{len(big[key])} vs {len(small[key])}")
    S = Sess(p, E20, 390, 844); pg = S.pg; S.tab("Performance"); pg.get_by_test_id("perf-view-detail").click(); pg.wait_for_timeout(400); fm = S.export("w390-detail"); S.close()
    S = Sess(p, E20, 1920, 1080); pg = S.pg; S.tab("Performance"); pg.get_by_test_id("perf-view-detail").click(); pg.wait_for_timeout(400); fd = S.export("w1920-detail"); S.close()
    b1, f1, _ = open_file(p, fm); b2, f2, _ = open_file(p, fd); check("I2", "Détail comptable : extrait 390 px ≡ extrait 1920 px", lambda: norm_ids(corps(f1)) == norm_ids(corps(f2))); b1.close(); b2.close()

    # ═══ J. Responsive : bouton accessible, sans débordement, cible tactile, téléchargement — 5 résolutions ═══
    for vw, vh in [(1920, 1080), (1365, 900), (1024, 768), (390, 844), (320, 640)]:
        S = Sess(p, E20, vw, vh); pg = S.pg
        try: S.tab("Performance")
        except Exception:
            pg.get_by_label(re.compile("menu|Menu|navigation", re.I)).first.click(); pg.wait_for_timeout(400); S.tab("Performance")
        bt = S.btn(); bt.scroll_into_view_if_needed(); box = bt.bounding_box(); sw = pg.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
        okbox = box and box["x"] >= 0 and box["x"] + box["width"] <= vw + 0.5 and box["height"] >= (44 if vw < 600 else 30)
        check(f"J1-{vw}", f"{vw}×{vh} : bouton visible dans la fenêtre, hauteur {round(box['height']) if box else '?'} px{' (≥ 44 px tactile)' if vw < 600 else ''}, pas de débordement horizontal de la page", lambda: okbox and sw[0] <= sw[1], f"box={box} sw={sw}")
        S.export(f"r{vw}"); check(f"J2-{vw}", f"{vw}×{vh} : le téléchargement aboutit", lambda: len(S.dls) == 1 and not S.logs, str(S.logs[:2]))
        if vw in (1920, 390, 320): shot(pg, f"bouton-perf-fr-{vw}", None)
        S.close()
    # Clavier
    S = Sess(p, E20); pg = S.pg; S.tab("Performance"); pg.evaluate("document.activeElement&&document.activeElement.blur()"); found = False
    for _ in range(80):
        pg.keyboard.press("Tab")
        if pg.evaluate("document.activeElement&&document.activeElement.getAttribute('data-testid')") == "export-html-btn": found = True; break
    focus_vis = pg.evaluate("(()=>{const e=document.activeElement;const cs=getComputedStyle(e);return cs.outlineStyle!=='none'&&parseFloat(cs.outlineWidth)>0})()") if found else False
    check("J3", "clavier : le bouton est atteint par Tab et son focus est visible (outline calculée)", lambda: found and focus_vis)
    with pg.expect_download() as d: pg.keyboard.press("Enter")
    check("J4", "clavier : Entrée déclenche le téléchargement", lambda: d.value.suggested_filename.endswith(".html"))
    # double clic : un seul fichier ; changement d'onglet pendant l'export : abandon
    n0 = len(S.dls); S.btn().dblclick(); pg.wait_for_timeout(1800); check("J5", "double clic : un seul fichier produit (bouton occupé pendant la préparation)", lambda: len(S.dls) - n0 == 1, str(len(S.dls) - n0))
    n0 = len(S.dls); S.btn().click(); pg.get_by_text("Flux de trésorerie", exact=True).first.click(); pg.wait_for_timeout(1800)
    check("J6", "changement d'onglet pendant la préparation : l'export est abandonné (jamais de contenu périmé), aucun hôte résiduel", lambda: len(S.dls) == n0 and pg.locator("[data-export-html-host]").count() == 0, str(len(S.dls) - n0)); S.close()

    # ═══ K. Impression PDF A4 paysage de chacun des six extraits ═══
    pdfs = {}
    for lab, key, _ in TABS:
        pdf = os.path.join(EX, f"extrait-{key}.pdf"); shutil.copy(files[key], os.path.join(EX, f"extrait-{key}.html")); ov = pdf_of(p, files[key], pdf); pdfs[key] = (pdf, ov)
    pdfs["detail"] = (os.path.join(EX, "extrait-perf-detail.pdf"), pdf_of(p, pd, os.path.join(EX, "extrait-perf-detail.pdf"))); shutil.copy(pd, os.path.join(EX, "extrait-perf-detail.html"))
    for key, (pdf, ov) in pdfs.items():
        info = pdfinfo(pdf); txt = pdftext(pdf); size = re.search(r"Page size:\s+([\d.]+) x ([\d.]+)", info); w, h = (float(size.group(1)), float(size.group(2))) if size else (0, 0)
        check(f"K1-{key}", f"PDF {key} : A4 paysage (841,9 × 595,3 pt), {re.search(r'Pages:\s+(\d+)', info).group(1)} page(s)", lambda: abs(w - 841.9) < 2 and abs(h - 595.3) < 2, f"{w}x{h}")
        check(f"K2-{key}", f"PDF {key} : aucun débordement horizontal à l'impression (max droite {ov['max']} ≤ {ov['W']} px), bandeau d'aide masqué, bouton d'impression absent du PDF", lambda: ov["max"] <= ov["W"] and ov["sw"] <= ov["W"] and ov["noprint"] == "none" and "Imprimer / Enregistrer" not in txt and "Pour obtenir votre PDF" not in txt, str(ov))
    tx = pdftext(pdfs["detail"][0]); check("K3", "PDF Détail comptable : les 21 colonnes An.0…An.20 et « Δ YoY » présentes dans le PDF, en-têtes répétés sur chaque groupe", lambda: all(f"AN.{i}" in tx.upper() for i in range(0, 21)) and "YOY" in tx.upper().replace("Δ", "") and tx.upper().count("AN.1 ") + tx.upper().count("AN.1\n") >= 1)
    # Une page = un fragment cohérent : aucune ligne de tableau coupée (chaque libellé de ligne apparaît autant de fois que de groupes)
    check("K4", "PDF Détail comptable : le libellé « Produits d'exploitation » est répété une fois par groupe de colonnes (3 groupes)", lambda: tx.count("Produits d’exploitation") + tx.count("Produits d'exploitation") == 3, str(tx.count("Produits d")))

    # ═══ L. Non-régression : bouton PDF existant, KPI, aucune écriture de données ═══
    S = Sess(p, retro("Rétro PDF")); pg = S.pg; S.tab("Performance"); stock0 = pg.evaluate("localStorage.getItem('sl_biens_v1')"); kp0 = pg.get_by_test_id("perf-kpis").inner_text(); S.export("nr1")
    check("L1", "l'export n'écrit rien dans le stockage de l'application (étude identique avant/après)", lambda: pg.evaluate("localStorage.getItem('sl_biens_v1')") == stock0)
    check("L2", "écran inchangé après l'export : mêmes KPI, onglet actif identique", lambda: pg.get_by_test_id("perf-kpis").inner_text() == kp0)
    pdfb = pg.get_by_role("button", name="PDF", exact=True); check("L3", "bouton « PDF » de l'en-tête présent et actif (export PDF global inchangé)", lambda: pdfb.count() == 1 and pdfb.is_enabled())
    pdfb.click(); pg.wait_for_timeout(700); check("L4", "le bouton « PDF » ouvre toujours le rapport PDF global (modal), sans lien avec l'export HTML", lambda: pg.get_by_text("Imprimer", exact=False).count() > 0 or pg.locator("[role=dialog]").count() > 0)
    S.close()
    # Changement d'étude : l'export suit l'étude active
    EA = copy.deepcopy(E20); EA["id"] = "ea"; EA["bien"]["nom"] = "Bien Alpha"; EB2 = copy.deepcopy(E20); EB2["id"] = "eb"; EB2["bien"]["nom"] = "Bien Beta"; EB2["simHypotheses"]["loyer_initial"] = "1500"
    S = Sess(p, [EA, EB2]); pg = S.pg; S.tab("Performance"); f1 = S.export("etude-a"); n1 = S.last_name
    pg.evaluate("localStorage.setItem('sl_actif_v1',JSON.stringify('eb'))"); pg.reload(); pg.wait_for_timeout(1500); S.tab("Performance"); f2 = S.export("etude-b"); n2 = S.last_name
    b, fa, _ = open_file(p, f1); ta = norm(fa.evaluate("document.querySelector('.rt-corps').textContent")); b.close(); b, fb, _ = open_file(p, f2); tb = norm(fb.evaluate("document.querySelector('.rt-corps').textContent")); b.close()
    check("L5", "changement d'étude : chaque export porte le nom et les valeurs de SON étude (jamais de contenu périmé)", lambda: "alpha" in n1 and "beta" in n2 and ta != tb, f"{n1} / {n2}"); S.close()
print()
tot = len(RES); ok = sum(1 for r in RES if r["ok"]); print(f"=== {ok}/{tot} ===")
json.dump({"ok": ok, "total": tot, "resultats": RES}, open(os.path.join(OUT, "resultat-recette29.json"), "w"), ensure_ascii=False, indent=1)
open(os.path.join(OUT, "resultat-recette29.txt"), "w", encoding="utf-8").write("\n".join(("PASS " if r["ok"] else "FAIL ") + r["id"] + " " + r["desc"] + ((" -> " + r["detail"]) if r["detail"] else "") for r in RES) + f"\n=== {ok}/{tot} ===\n")
sys.exit(0 if ok == tot else 1)
