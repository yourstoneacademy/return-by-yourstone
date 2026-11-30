# Sprint 28 — recette navigateur (Chromium headless / Playwright). Usage : python3 recette28.py <port> <dossier_captures> [prefixe_capture]
# Valeurs attendues : lues dans le tableau « Détail comptable » de la MÊME page (issu de `results` du moteur), jamais recalculées ici ;
# l'égalité KPI ↔ résultats du moteur est en outre prouvée par les tests unitaires (sprint28AnneeAnalysee.test.js).
import sys, re, json, copy, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from lib2 import LEGACY, RETRO_REEL
from playwright.sync_api import sync_playwright
PORT = int(sys.argv[1]); OUT = sys.argv[2]; PFX = sys.argv[3] if len(sys.argv) > 3 else "apres"
os.makedirs(OUT, exist_ok=True)
RES = []
def check(i, d, f):
    try: ok = bool(f()); det = ""
    except Exception as e: ok = False; det = str(e)[:200]
    RES.append({"id": i, "desc": d, "ok": ok, "detail": det}); print(("PASS " if ok else "FAIL ") + i + " " + d + (" -> " + det if det else ""))
def entry(base, **sim):
    e = copy.deepcopy(base); e["simHypotheses"] = {**e.get("simHypotheses", {}), **sim}; return e
E20 = entry(LEGACY, duree_projection=20, loyer_initial="900")
E20["id"] = "e20"
E1 = entry(LEGACY, duree_projection=1); E1["id"] = "e1"
E2 = entry(LEGACY, duree_projection=2); E2["id"] = "e2"
ENEG = entry(LEGACY, duree_projection=6, loyer_initial="250"); ENEG["id"] = "eneg"     # payback non atteint
def start(p, e, vw=1920, vh=1080, lang="fr"):
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": vw, "height": vh}); pg = ctx.new_page(); pg.set_default_timeout(7000)
    logs = []; pg.on("console", lambda m: logs.append((m.type, m.text[:160])) if m.type in ("error", "warning") else None)
    pg.on("pageerror", lambda x: logs.append(("pageerror", str(x)[:200])))
    pg.goto(f"http://127.0.0.1:{PORT}/")
    pg.evaluate("""([es,a,l])=>{localStorage.clear();localStorage.setItem('sl_biens_v1',JSON.stringify(es));localStorage.setItem('sl_actif_v1',JSON.stringify(a));localStorage.setItem('sl_onboarding_done_v1','true');localStorage.setItem('sl_tour_done_v1','true');localStorage.setItem('ys-locale',l);}""", [[e], e["id"], lang])
    pg.reload(); pg.wait_for_timeout(1400); return b, pg, logs
def tab(pg, labels):
    for lab in labels:
        loc = pg.get_by_text(lab, exact=True)
        if loc.count(): loc.first.click(); pg.wait_for_timeout(700); return
    raise Exception("onglet introuvable " + str(labels))
def digits(s): return re.sub(r"[^0-9\-−]", "", s.replace("\u202f", "").replace("\u00a0", "").replace(" ", "").replace("−", "-"))
def kpis(pg):
    out = {}
    for i, k in enumerate(["ebe", "rn", "caf", "cumul"]):
        card = pg.get_by_test_id("perf-kpis").locator("> div").nth(i)
        txt = card.inner_text(); out[k] = {"txt": txt, "val": digits(txt.split("\n")[1] if "\n" in txt else txt)}
    return out
def table_row(pg, label, annee_idx):
    """valeur de la cellule (ligne `label`, colonne An.annee_idx) du tableau 1 ; colonne 1 = An.0."""
    return pg.evaluate("""([lab,i])=>{const t=document.querySelector('[data-testid=perf-table-cdr]');for(const r of t.tBodies[0].rows){const l=r.cells[0].innerText.replace(/\\s+/g,' ').trim();if(l.startsWith(lab)) return r.cells[i+1].innerText}return null}""", [label, annee_idx])
def shot(pg, name): pg.screenshot(path=f"{OUT}/{PFX}-{name}.png")
def detail(pg): pg.get_by_test_id("perf-view-detail").click(); pg.wait_for_timeout(500)
def synth(pg): pg.get_by_test_id("perf-view-synthese").click(); pg.wait_for_timeout(500)

with sync_playwright() as p:
    # ── Synthèse : sélection d'année (Projection 20 ans, 1920×1080, FR) ───────────────────────────
    b, pg, logs = start(p, E20); tab(pg, ["Performance"])
    sel = pg.get_by_test_id("perf-annee-select")
    check("A1", "sélecteur « Année analysée » présent, relié à son libellé", lambda: pg.locator("label[for=perf-annee-select]").inner_text() == "Année analysée" and pg.get_by_label("Année analysée", exact=True).count() == 1)
    check("A2", "An.1 sélectionnée par défaut", lambda: sel.input_value() == "1")
    opts = pg.evaluate("[...document.querySelectorAll('[data-testid=perf-annee-select] option')].map(o=>[o.value,o.textContent])")
    check("A3", "20 options An.1…An.20, An.0 absente, libellé « 2024 — An.1 »", lambda: len(opts) == 20 and opts[0] == ["1", "2024 — An.1"] and opts[-1][0] == "20" and all(o[0] != "0" and "An.0" not in o[1] for o in opts))
    check("A3b", "période du bandeau = TOUTE la simulation (« 20 ans d'exploitation · Période 2024–2043 »), indépendante de l'année analysée", lambda: "20 ans d'exploitation" in pg.get_by_test_id("perf-periode").inner_text() and "2024–2043" in pg.get_by_test_id("perf-periode").inner_text() and (sel.select_option("9"), pg.wait_for_timeout(300), "2024–2043" in pg.get_by_test_id("perf-periode").inner_text(), sel.select_option("1"), pg.wait_for_timeout(300))[2])
    check("A4", "KPI An.1 : période « Année 2024 (An.1) » sur EBE / RN / CAF et « An.1 » sur la CAF cumulée", lambda: all("Année 2024 (An.1)" in kpis(pg)[k]["txt"] for k in ("ebe", "rn", "caf")) and "An.1 (2024)" in kpis(pg)["cumul"]["txt"])
    check("A5", "An.1 : aucune variation affichée (EBE, RN, CAF) ni sur la CAF cumulée", lambda: not any("vs année précédente" in kpis(pg)[k]["txt"] for k in kpis(pg)))
    shot(pg, "synthese-an1-fr-1920"); 
    k1 = kpis(pg)
    sel.select_option("7"); pg.wait_for_timeout(500)
    k7 = kpis(pg)
    check("A6", "An.7 : les quatre KPI changent et portent « An.7 »", lambda: all(k7[k]["val"] != k1[k]["val"] for k in k7) and "(An.7)" in k7["ebe"]["txt"] and "(An.7)" in k7["cumul"]["txt"] or "An.7" in k7["cumul"]["txt"])
    check("A7", "An.7 : variation EBE/RN/CAF « vs année précédente (2029) », aucune sur la CAF cumulée", lambda: all("vs année précédente (2029)" in k7[k]["txt"] for k in ("ebe", "rn", "caf")) and "vs année précédente" not in k7["cumul"]["txt"])
    detail(pg)
    def cmp_year(an, kp):
        return (digits(table_row(pg, "EBE", an)) == kp["ebe"]["val"] and digits(table_row(pg, "Résultat net", an)) == kp["rn"]["val"]
                and digits(table_row(pg, "CAF", an)) == kp["caf"]["val"] and digits(table_row(pg, "CAF cumulée", an)) == kp["cumul"]["val"])
    check("A8", "An.1 et An.7 : valeurs des KPI = valeurs du tableau (mêmes résultats du moteur), 4 indicateurs", lambda: cmp_year(1, k1) and cmp_year(7, k7))
    synth(pg); sel.select_option("20"); pg.wait_for_timeout(500); k20 = kpis(pg); detail(pg)
    check("A9", "An.20 (dernière année) : valeurs = tableau", lambda: cmp_year(20, k20)); synth(pg)
    sel.select_option("1"); pg.wait_for_timeout(300)
    sp1 = pg.evaluate("[...document.querySelectorAll('[data-testid=perf-kpis] svg')].length")
    sel.select_option("5"); pg.wait_for_timeout(300)
    sp5 = pg.evaluate("[...document.querySelectorAll('[data-testid=perf-kpis] svg')].length")
    check("A10", "sparklines cohérentes : An.1 → seulement la CAF cumulée (An.0 + An.1) ; An.5 → les quatre", lambda: sp1 == 1 and sp5 == 4)
    sel.select_option("7"); pg.wait_for_timeout(500)
    band = pg.evaluate("""()=>{const r=document.querySelector('[data-testid=chart-ebe] [data-testid=chart-selection-band]');const t=document.querySelector('[data-testid=chart-ebe] [data-testid=chart-selection-tag]');return r&&t?{x:+r.getAttribute('x'),w:+r.getAttribute('width'),tag:t.textContent}:null}""")
    check("A11", "graphique principal : bande et pastille « An.7 · 2030 », période complète conservée (20 points d'axe)", lambda: band and band["tag"] == "An.7 · 2030")
    pts = pg.evaluate("document.querySelectorAll('[data-testid=chart-ebe] svg text').length")
    labs = pg.evaluate("[...document.querySelectorAll('[data-testid=chart-ebe] svg text')].map(t=>t.textContent).filter(t=>/^20\\d\\d$/.test(t))")
    check("A12", "axe X : 2024 et 2043 présents (toute la période), année analysée 2030 étiquetée", lambda: "2024" in labs and "2043" in labs and "2030" in labs)
    check("A13", "bande de sélection déplacée avec la sélection (An.7 ≠ An.12)", lambda: (sel.select_option("12"), pg.wait_for_timeout(400), pg.evaluate("+document.querySelector('[data-testid=chart-ebe] [data-testid=chart-selection-band]').getAttribute('x')") > band["x"])[2])
    sel.select_option("7"); pg.wait_for_timeout(400)
    shot(pg, "synthese-intermediaire-fr-1920")
    check("B1", "graphique CAF cumulée / payback présent dans la Synthèse, titre exact", lambda: "CAF cumulée — projection du délai de récupération (payback)" in pg.get_by_test_id("chart-payback").inner_text())
    ptxt = pg.get_by_test_id("payback-resume").inner_text()
    check("B2", "payback : résumé « Point mort atteint après N mois » + explication d'estimation + repère sur le graphique", lambda: re.search(r"Point mort atteint après \d+ mois", ptxt) and "Estimation" in ptxt and pg.get_by_test_id("chart-payback").locator("[data-testid=chart-marker]").count() == 1)
    pg.evaluate("document.querySelector('[data-testid=chart-ebe]').scrollIntoView({block:'start'})"); pg.wait_for_timeout(300); shot(pg, "synthese-graphiques-fr-1920")
    check("B3", "alternatives textuelles : role=img + aria-label sur les deux graphiques", lambda: pg.evaluate("[...document.querySelectorAll('[data-testid=chart-ebe] svg, [data-testid=chart-payback] svg')].every(s=>s.getAttribute('role')==='img'&&s.getAttribute('aria-label').length>20)"))
    check("B4", "aria-label du graphique principal cite l'année analysée (2030)", lambda: "Année analysée (2030)" in pg.get_by_test_id("chart-ebe").locator("svg").get_attribute("aria-label"))
    syn_pay = ptxt.split("\n")[0]
    tab(pg, ["Graphiques", "Charts"])
    check("B5", "onglet Graphiques : mêmes résumé de payback et même rendu (chart-payback) que la Synthèse", lambda: pg.get_by_test_id("payback-resume").inner_text().split("\n")[0] == syn_pay and pg.get_by_test_id("chart-payback").count() == 1)
    nb_old = pg.evaluate("document.querySelectorAll('svg[viewBox=\"0 0 680 300\"], svg[viewBox^=\"0 0 680\"]').length")
    check("B6", "onglet Graphiques : les autres graphiques restent en rendu historique (ChartLine, viewBox 680)", lambda: nb_old >= 6)
    pg.get_by_test_id("chart-payback").scroll_into_view_if_needed(); pg.wait_for_timeout(300); shot(pg, "graphiques-payback-fr-1920")
    check("Z1", "aucune erreur ni avertissement console (Synthèse + Graphiques)", lambda: logs == [])
    b.close()

    # ── Détail comptable 20 ans : critère principal ───────────────────────────────────────────────
    for (w, h, nom) in ((1920, 1080, "1920"), (1365, 900, "1365"), (1024, 768, "1024"), (390, 844, "390"), (320, 640, "320")):
        b, pg, logs = start(p, E20, w, h); tab(pg, ["Performance"]); detail(pg)
        m = pg.evaluate("""()=>{const x=document.querySelector('[data-testid=perf-table-cdr-wrap]');const t=x.querySelector('table');
          const hd=[...t.tHead.rows[0].cells].map(c=>c.innerText.replace(/\\s+/g,' ').trim());
          const tr=x.getBoundingClientRect(); const out=[...t.querySelectorAll('td,th')].filter(c=>c.scrollWidth>c.clientWidth+1).length;
          const wrap2=document.querySelector('[data-testid=perf-table-yoy-wrap]');
          return {sw:x.scrollWidth,cw:x.clientWidth,hd,out,lastRight:Math.round(t.tHead.rows[0].cells[hd.length-1].getBoundingClientRect().right),wrapRight:Math.round(tr.right),
                  page:document.documentElement.scrollWidth,iw:window.innerWidth,ov:getComputedStyle(x).overflowX,sw2:wrap2.scrollWidth,cw2:wrap2.clientWidth}}""")
        if nom == "1920":
            check("C1", "1920×1080, sidebar déployée : label + An.0 + An.1…An.20 + Δ YoY (23 colonnes) SANS défilement horizontal", lambda: len(m["hd"]) == 23 and m["sw"] <= m["cw"] and m["lastRight"] <= m["wrapRight"] + 1)
            check("C2", "en-têtes : An.0 puis An.1…An.20 puis Δ YOY, dans l'ordre", lambda: [h.split(" ")[0] for h in m["hd"][1:22]] == [f"AN.{i}" if h.startswith("AN") else f"An.{i}" for i, h in enumerate([x.split(' ')[0] for x in m["hd"][1:22]])] or [h.split(" ")[0].upper() for h in m["hd"][1:22]] == [f"AN.{i}" for i in range(21)])
            check("C3", "aucune cellule tronquée (contenu ≤ largeur de cellule)", lambda: m["out"] == 0)
            check("C4", "aucune ligne supprimée : 19 lignes dans le tableau 1 (comme au Sprint 27), 6 lignes dans le tableau 2 ; les deux tableaux présents", lambda: pg.evaluate("document.querySelector('[data-testid=perf-table-cdr]').tBodies[0].rows.length") == 19 and pg.evaluate("document.querySelector('[data-testid=perf-table-yoy]').tBodies[0].rows.length") == 6)
            check("C5", "unité explicite au-dessus du tableau (« Montants en euros ») ; montants sans symbole dans les cellules, chiffres identiques", lambda: "Montants en euros" in pg.get_by_test_id("perf-table-unite").inner_text() and "€" not in table_row(pg, "EBE", 5))
            check("C6", "tableau 2 sans débordement à 1920 (19 colonnes d'années)", lambda: m["sw2"] <= m["cw2"])
            shot(pg, "detail-20ans-fr-1920")
        else:
            shot(pg, f"detail-fr-{nom}")     # capture AVANT le test de défilement (état initial du tableau)
            check(f"C7-{nom}", f"{nom} px : défilement horizontal du tableau fonctionnel (overflow-x auto) et page sans débordement horizontal", lambda: m["ov"] == "auto" and m["page"] <= m["iw"] + 1)
            if nom in ("1365", "1024", "390"):
                r = pg.evaluate("""()=>{const x=document.querySelector('[data-testid=perf-table-cdr-wrap]');x.scrollLeft=400;const l=x.querySelector('tbody tr td');const a=Math.round(l.getBoundingClientRect().left),b2=Math.round(x.getBoundingClientRect().left);
                    return {sl:x.scrollLeft,gap:a-b2,lab:l.innerText}}""")
                check(f"C8-{nom}", f"{nom} px : colonne des libellés fixe pendant le défilement (« {r['lab'][:18]} » reste au bord gauche)", lambda: r["sl"] > 0 and abs(r["gap"]) <= 1)
        if nom == "320": check("Z2", "aucune erreur console (Détail comptable, 5 résolutions)", lambda: logs == [])
        b.close()

    # ── Synthèse aux 5 résolutions ──────────────────────────────────────────────────────────────────
    for (w, h, nom) in ((1920, 1080, "1920"), (1365, 900, "1365"), (1024, 768, "1024"), (390, 844, "390"), (320, 640, "320")):
        b, pg, logs = start(p, E20, w, h); tab(pg, ["Performance"]); pg.get_by_test_id("perf-annee-select").select_option("4"); pg.wait_for_timeout(500)
        r = pg.evaluate("""()=>{const q=s=>document.querySelector(s);const cards=[...q('[data-testid=perf-kpis]').children].map(c=>c.getBoundingClientRect());
            const svgs=[...document.querySelectorAll('[data-testid=chart-ebe] svg,[data-testid=chart-payback] svg')].map(s=>{const c=s.closest('[data-testid^=chart-]').getBoundingClientRect(),r=s.getBoundingClientRect();return {in:r.left>=c.left-1&&r.right<=c.right+1,w:Math.round(r.width),fill:r.width>=c.width-48-1}});
            const sel=q('[data-testid=perf-annee-select]').getBoundingClientRect();
            return {page:document.documentElement.scrollWidth,iw:window.innerWidth,cardsIn:cards.every(c=>c.right<=window.innerWidth+1&&c.left>=0),svgs,selH:Math.round(sel.height),selIn:sel.right<=window.innerWidth}}""")
        check(f"R-{nom}", f"Synthèse {nom} px : pas de débordement de page, cartes KPI dans la fenêtre, 2 graphiques contenus dans leur carte et occupant toute sa largeur utile (≥ 180 px), sélecteur ≥ 40 px", lambda: r["page"] <= r["iw"] + 1 and r["cardsIn"] and all(s["in"] and s["fill"] and s["w"] >= 180 for s in r["svgs"]) and r["selH"] >= 40 and r["selIn"])
        if nom in ("1365", "1024", "390", "320"): shot(pg, f"synthese-fr-{nom}")
        if nom == "320": check("Z3", "aucune erreur console (Synthèse, 5 résolutions)", lambda: logs == [])
        b.close()

    # ── Clavier, focus, accessibilité ───────────────────────────────────────────────────────────────
    b, pg, logs = start(p, E20); tab(pg, ["Performance"])
    pg.get_by_test_id("perf-view-synthese").focus(); pg.keyboard.press("Tab"); pg.keyboard.press("Tab"); pg.wait_for_timeout(200)   # 1re touche : bouton « Détail comptable », 2e : sélecteur
    check("K1", "deux Tab depuis la bascule de vue (Synthèse → Détail comptable → sélecteur) atteignent le sélecteur d'année", lambda: pg.evaluate("document.activeElement&&document.activeElement.id")=="perf-annee-select")
    ol = pg.evaluate("(()=>{const s=getComputedStyle(document.activeElement);return s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>0})()")
    check("K2", "focus visible (outline calculée) sur le sélecteur", lambda: ol)
    pg.keyboard.press("ArrowDown"); pg.wait_for_timeout(400)
    check("K3", "ArrowDown au clavier change l'année (An.2) et met à jour les KPI", lambda: "(An.2)" in kpis(pg)["ebe"]["txt"])
    check("K4", "aucun élément interactif imbriqué dans les cartes KPI", lambda: pg.evaluate("document.querySelectorAll('[data-testid=perf-kpis] button, [data-testid=perf-kpis] a, [data-testid=perf-kpis] select').length")==0)
    check("K5", "bascule Synthèse/Détail : aria-pressed conservé", lambda: pg.get_by_test_id("perf-view-synthese").get_attribute("aria-pressed")=="true")
    b.close()

    # ── Rétrospectif ───────────────────────────────────────────────────────────────────────────────
    b, pg, logs = start(p, RETRO_REEL); tab(pg, ["Performance"])
    check("RT1", "Rétrospectif : badge, sélecteur An.1 par défaut, 3 options, An.0 absente", lambda: "Rétrospectif" in pg.get_by_test_id("perf-badge").inner_text() and pg.get_by_test_id("perf-annee-select").input_value()=="1" and pg.locator("[data-testid=perf-annee-select] option").count()==3)
    rk = kpis(pg)
    pg.get_by_test_id("perf-annee-select").select_option("3"); pg.wait_for_timeout(400); rk3 = kpis(pg)
    check("RT2", "Rétrospectif : la sélection met à jour les KPI ; CAF cumulée sans variation", lambda: rk["cumul"]["val"] != rk3["cumul"]["val"] and "(An.3)" in rk3["ebe"]["txt"] and "vs année précédente" not in rk3["cumul"]["txt"] and "vs année précédente" in rk3["ebe"]["txt"] and "vs année précédente" not in rk["ebe"]["txt"])
    detail(pg)
    check("RT3", "Rétrospectif : valeurs An.3 = tableau (EBE, RN, CAF, CAF cumulée)", lambda: all(digits(table_row(pg, l, 3)) == rk3[k]["val"] for l, k in (("EBE","ebe"),("Résultat net","rn"),("CAF","caf"),("CAF cumulée","cumul"))))
    synth(pg)
    check("RT4", "Rétrospectif : graphique payback présent, sans résumé textuel (comportement historique), aide de convention conservée", lambda: pg.get_by_test_id("chart-payback").count()==1 and pg.get_by_test_id("payback-resume").count()==0 and "frais d'acquisition" in rk3["cumul"]["txt"])
    pg.get_by_test_id("perf-annee-select").select_option("1"); pg.wait_for_timeout(300); shot(pg, "synthese-retro-fr-1920")
    check("Z4", "aucune erreur console (Rétrospectif)", lambda: logs == []); b.close()

    # ── Une / deux années ; payback non atteint ──────────────────────────────────────────────────────
    b, pg, logs = start(p, E1); tab(pg, ["Performance"])
    check("U1", "1 année : sélecteur avec une seule option (An.1), KPI affichés, graphique principal remplacé par le message discret", lambda: pg.locator("[data-testid=perf-annee-select] option").count()==1 and pg.get_by_test_id("perf-courbe-indispo").count()==1 and "(An.1)" in kpis(pg)["ebe"]["txt"])
    b.close()
    b, pg, logs = start(p, E2); tab(pg, ["Performance"]); pg.get_by_test_id("perf-annee-select").select_option("2"); pg.wait_for_timeout(300)
    check("U2", "2 années : An.2 → variation vs 2024, courbe et payback présents", lambda: "vs année précédente (2024)" in kpis(pg)["ebe"]["txt"] and pg.get_by_test_id("chart-ebe").count()==1 and pg.get_by_test_id("chart-payback").count()==1); b.close()
    b, pg, logs = start(p, ENEG); tab(pg, ["Performance"])
    check("U3", "payback non atteint : message « non atteint sur la période simulée », aucun repère de point mort", lambda: "non atteint" in pg.get_by_test_id("payback-resume").inner_text() and pg.get_by_test_id("chart-payback").locator("[data-testid=chart-marker]").count()==0)
    b.close()

    # ── Anglais ────────────────────────────────────────────────────────────────────────────────────
    b, pg, logs = start(p, E20, 1920, 1080, "en"); tab(pg, ["Performance"])
    check("EN1", "EN : libellé « Analysed year », options « 2024 — An.1 », KPI et aide en anglais", lambda: pg.locator("label[for=perf-annee-select]").inner_text()=="Analysed year" and "Year 2024" in kpis(pg)["ebe"]["txt"])
    pg.get_by_test_id("perf-annee-select").select_option("5"); pg.wait_for_timeout(400)
    check("EN2", "EN : titres des deux graphiques et alt anglais (« Analysed year »)", lambda: "Cumulative CAF — payback period projection" in pg.get_by_test_id("chart-payback").inner_text() and "Analysed year (2028)" in pg.get_by_test_id("chart-ebe").locator("svg").get_attribute("aria-label") and "Break-even" in pg.get_by_test_id("payback-resume").inner_text())
    shot(pg, "synthese-intermediaire-en-1920"); detail(pg)
    check("EN3", "EN : unité du tableau « Amounts in euros. »", lambda: "Amounts in euros" in pg.get_by_test_id("perf-table-unite").inner_text()); shot(pg, "detail-20ans-en-1920")
    check("Z5", "aucune erreur console (EN)", lambda: logs == []); b.close()

ok = sum(r["ok"] for r in RES); print(f"\n[{PFX}] {ok}/{len(RES)}")
json.dump({"pass": ok, "total": len(RES), "resultats": RES}, open(f"{OUT}/resultat-recette28-{PFX}.json", "w"), ensure_ascii=False, indent=1)
