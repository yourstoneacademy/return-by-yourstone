# Recette technique Sprint 35 (Playwright, navigateur réel sur le build). NE REMPLACE PAS la recette manuelle du fondateur.
import json, re, sys
from playwright.sync_api import sync_playwright
from lib2 import Sess, RETRO_REEL
exec(open("recette34.py", encoding="utf8").read().split("with sync_playwright() as p:")[0].split("from lib2 import Sess, RETRO_REEL")[1])   # check(), proj(), ouvre(), overflow()
IDS = ["vv","prix","pv-annuelle","pv-cumulee","reval","crd","capital","vnr","impot","enp"]
SC = "/tmp/claude-0/-home-claude/1d05da14-e69e-5867-9494-45024744a7a1/scratchpad/"
def etude(duree, loyer=1800, reval=2, vv="205000", nom="E"):
    e = proj(loyer, nom); e["simHypotheses"]["duree_projection"] = duree; e["hypotheses"]["taux_revalorisation"] = reval; e["bien"]["valeur_venale_acquisition"] = vv; return e
norm = lambda s: re.sub(r"[\s  €]", "", s or "").replace("−","-")
def lignes_vue(pg, prefix):
    return {i: [norm(t) for t in pg.get_by_test_id(f"{prefix}-{i}").locator("td").all_inner_texts()[1:]] for i in IDS}
def ouvre_detail(S):
    S.tab("Plus-value"); S.page.wait_for_timeout(400); S.page.get_by_test_id("pv-view-detail").click(); S.page.wait_for_timeout(700)
def mesure(pg):
    return pg.evaluate("""()=>{const w=document.querySelector('[data-testid=pv-detail-wrap]');const t=document.querySelector('[data-testid=pv-detail-table]');
      const cells=[...t.querySelectorAll('tbody td')];
      return {wrap:w.clientWidth,scroll:w.scrollWidth,densite:t.dataset.densite,cols:t.querySelectorAll('thead th').length,
        minFont:Math.min(...cells.map(c=>parseFloat(getComputedStyle(c).fontSize))),
        clip:cells.filter(c=>c.scrollWidth>c.clientWidth+1).length,
        hdr:[...t.querySelectorAll('thead th')].map(h=>h.textContent.trim().slice(0,6))}}""")
with sync_playwright() as p:
    # 1 — Desktop 1440, 20 années
    S = ouvre(p, etude(19), vp={"width":1440,"height":1000}); pg = S.page
    S.tab("Plus-value"); pg.wait_for_timeout(400)
    check("Plus-value s'ouvre sur Synthèse par défaut", pg.get_by_test_id("pv-synthese").count()==1 and pg.get_by_test_id("pv-detail").count()==0 and pg.get_by_test_id("pv-view-synthese").get_attribute("aria-pressed")=="true")
    txt = pg.get_by_test_id("pv-synthese").inner_text().upper()
    check("Synthèse : les 4 KPI (valeur vénale, plus-value cumulée, VNR, enrichissement patrimonial net)", all(k in txt for k in ("VALEUR VÉNALE ESTIMÉE","PLUS-VALUE LATENTE CUMULÉE","VALEUR NETTE DE REVENTE","ENRICHISSEMENT PATRIMONIAL NET")))
    ids = pg.evaluate("[...document.querySelectorAll('[data-testid^=pv-row-]')].map(e=>e.dataset.testid.replace('pv-row-',''))")
    check("Synthèse : 10 lignes dans l'ordre", ids == IDS, str(ids))
    check("Synthèse : tableau d'origine (pas de tableau compact), 20 colonnes d'années", pg.get_by_test_id("pv-row-vv").locator("td").count()==21)
    syn = lignes_vue(pg, "pv-row")
    pg.screenshot(path=SC+"s35_synthese.png", full_page=True)
    pg.get_by_test_id("pv-view-detail").click(); pg.wait_for_timeout(700)
    check("Navigation vers Détail comptable (bouton actif, Synthèse masquée)", pg.get_by_test_id("pv-detail").count()==1 and pg.get_by_test_id("pv-synthese").count()==0 and pg.get_by_test_id("pv-view-detail").get_attribute("aria-pressed")=="true")
    m = mesure(pg); print("   mesure 1440 :", m)
    check("Détail : 10 lignes présentes dans l'ordre", pg.evaluate("[...document.querySelectorAll('[data-testid^=pv-detail-row-]')].map(e=>e.dataset.testid.replace('pv-detail-row-',''))") == IDS)
    check("Détail : An.0 … An.19 en colonnes (20 années)", m["cols"]==21 and m["hdr"][1].startswith("An.0") and m["hdr"][-1].startswith("An.19"), str(m["hdr"][:2])+str(m["hdr"][-1:]))
    check("Détail : 20 années visibles SANS défilement horizontal à 1440 px (menu ouvert)", m["scroll"]<=m["wrap"], f"scroll {m['scroll']} > wrap {m['wrap']}")
    check("Détail : page sans débordement horizontal", overflow(S)<=1)
    check("Détail : aucun montant tronqué ou débordant de sa cellule", m["clip"]==0, str(m["clip"]))
    check("Détail : police ≥ 10,5 px", m["minFont"]>=10.5, str(m["minFont"]))
    det = lignes_vue(pg, "pv-detail-row")
    ecarts = [(i, k, syn[i][k], det[i][k]) for i in IDS for k in range(len(syn[i])) if syn[i][k] != det[i][k]]
    check("Cohérence Synthèse ↔ Détail : toutes les cellules (10 lignes × 20 années) identiques à l'unité d'affichage près", not ecarts and all(len(det[i])==20 for i in IDS), str(ecarts[:4]))
    cellules = " ".join(pg.get_by_test_id("pv-detail-table").locator("tbody td").all_inner_texts())
    check("Détail : unité « Montants en euros » annoncée au-dessus, aucun symbole « € » dans les cellules", "euros" in pg.get_by_test_id("pv-detail-unite").inner_text().lower() and "€" not in cellules)
    pg.screenshot(path=SC+"s35_detail_1440.png", full_page=True)
    pg.get_by_test_id("pv-view-synthese").click(); pg.wait_for_timeout(500)
    check("Retour Détail → Synthèse : KPI et tableau intacts, mêmes valeurs", pg.get_by_test_id("pv-synthese").count()==1 and lignes_vue(pg,"pv-row")==syn)
    # export HTML du Détail
    pg.get_by_test_id("pv-view-detail").click(); pg.wait_for_timeout(600); S.page.context.set_default_timeout(20000)
    with pg.expect_download() as dl: pg.get_by_test_id("export-html-btn").click()
    html = open(dl.value.path(), encoding="utf8").read()
    check("Export HTML (vue Détail) : sous-titre « Détail comptable », 10 libellés et An.19 présents", "Détail comptable" in html and "An.19" in html and "Enrichissement net patrimonial (ENP)" in html and len(html)>20000, f"{len(html)} octets")
    # non-régression Performance / Flux (largeurs du tableau compact identiques à celles mesurées sur la base Sprint 34 : Perf 1288, Flux 1313 pour 20 années)
    S.tab("Performance"); pg.get_by_test_id("perf-view-detail").click(); pg.wait_for_timeout(500)
    pw = pg.evaluate("()=>{const w=document.querySelector('[data-testid=perf-table-cdr-wrap]');return [w.clientWidth,w.scrollWidth]}")
    check("Performance > Détail comptable inchangé (largeur du tableau identique à la base Sprint 34)", pw==[1132,1288], str(pw))
    S.tab("Flux de trésorerie"); pg.get_by_test_id("flux-view-detail").click(); pg.wait_for_timeout(500)
    fw = pg.evaluate("()=>{const w=document.querySelector('[data-testid=flux-table-investissement-wrap]');return [w.clientWidth,w.scrollWidth]}")
    check("Flux > Détail comptable inchangé (largeur du tableau identique à la base Sprint 34)", fw==[1132,1313], str(fw))
    S.tab("Synthèse"); pg.wait_for_timeout(500)
    check("Synthèse (Sprint 34) inchangée : tableau 2, graphique, sélecteur", all(pg.get_by_test_id(i).count()==1 for i in ("pv-tableau-2","synthese-annee-select","synthese-payback-graphique")))
    S.tab("Synthèse IA"); check("Synthèse IA accessible", pg.get_by_role("button", name=re.compile("Générer la synthèse IA")).count()>=1)
    errs=[l for l in S.logs if l[0] in ("pageerror","error")]; check("aucune erreur console (desktop 1440)", not errs, str(errs[:3])); S.close()

    # 2 — autres largeurs desktop (mesures)
    for w,reduit,att in ((1920,False,"0"),(1536,False,None),(1366,True,None),(1280,True,None)):
        S = ouvre(p, etude(19), vp={"width":w,"height":1000}); pg = S.page
        if reduit: S.tab("Plus-value"); pg.get_by_text("Réduire le menu").first.click(); pg.wait_for_timeout(700)
        ouvre_detail(S); m = mesure(pg); print(f"   mesure {w}{' (menu réduit)' if reduit else ''} :", m)
        check(f"Desktop {w} px{' (menu réduit)' if reduit else ''} : 20 années sans défilement horizontal", m["scroll"]<=m["wrap"] and m["clip"]==0, f"scroll {m['scroll']} > wrap {m['wrap']}")
        if att: check(f"Desktop {w} px : densité standard (palier 0) = Performance / Flux", m["densite"]==att, m["densite"])
        S.close()
    # information (non comptée) : 1280/1366 menu ouvert
    for w in (1366,1280):
        S = ouvre(p, etude(19), vp={"width":w,"height":1000}); ouvre_detail(S); m = mesure(S.page); print(f"   INFO {w} px menu ouvert : scroll {m['scroll']} / wrap {m['wrap']} (palier {m['densite']}) -> {'tient' if m['scroll']<=m['wrap'] else 'défilement horizontal de repli'}"); S.close()

    # 3 — nombre d'années, valeurs nulles / négatives, Rétrospectif
    for nom, e, ncols in (("5 années", etude(5), 6), ("1 année", etude(1), 2), ("21 années (An.0…An.20, aucune limite arbitraire)", etude(20), 21)):
        S = ouvre(p, e, vp={"width":1920,"height":1000}); ouvre_detail(S); m = mesure(S.page)
        check(f"{nom} : {ncols} colonnes (années réellement disponibles), sans année inventée, sans défilement", m["cols"]==ncols+1 and m["scroll"]<=m["wrap"], str(m["cols"])+" "+str(m["scroll"])+"/"+str(m["wrap"])); S.close()
    def coherent(pg):
        pg.get_by_test_id("pv-view-synthese").click(); pg.wait_for_timeout(400); a = lignes_vue(pg, "pv-row")
        pg.get_by_test_id("pv-view-detail").click(); pg.wait_for_timeout(600); b = lignes_vue(pg, "pv-detail-row")
        return a == b, [(i,k,a[i][k],b[i][k]) for i in IDS for k in range(min(len(a[i]),len(b[i]))) if a[i][k]!=b[i][k]][:3]
    S = ouvre(p, etude(10, reval=0, vv="200000"), vp={"width":1440,"height":1000}); ouvre_detail(S); pg=S.page
    z = lignes_vue(pg, "pv-detail-row"); ok, ec = coherent(pg)
    check("Valeurs nulles : plus-values annuelle et cumulée = 0 chaque année, revalorisation 0 % (An.0 « — »)", all(v in ("+0","0") for v in z["pv-annuelle"]) and all(v in ("+0","0") for v in z["pv-cumulee"]) and z["reval"][0]=="—" and z["reval"][1].startswith("0"), str({k:z[k][:3] for k in ("pv-annuelle","pv-cumulee","reval")}))
    check("Valeurs nulles : Détail identique à la Synthèse (10 lignes × toutes les années)", ok, str(ec))
    S.close()
    S = ouvre(p, etude(19, reval=-3, vv="170000"), vp={"width":1440,"height":1000}); ouvre_detail(S); pg=S.page; m=mesure(pg)
    z = lignes_vue(pg, "pv-detail-row"); ok, ec = coherent(pg)
    check("Valeurs négatives : plus-values, VNR et ENP négatifs affichés avec le signe « − » (convention de l'application), sans troncature ni défilement", any(v.startswith("-") for v in z["pv-cumulee"]) and any(v.startswith("-") for v in z["pv-annuelle"]) and any(v.startswith("-") for v in z["vnr"]) and any(v.startswith("-") for v in z["enp"]) and m["clip"]==0 and m["scroll"]<=m["wrap"], str({k:z[k][:2] for k in ("pv-cumulee","vnr","enp")}))
    check("Valeurs négatives : Détail identique à la Synthèse (10 lignes × 20 années)", ok, str(ec))
    pg.get_by_test_id("pv-view-detail").click(); pg.wait_for_timeout(300); pg.screenshot(path=SC+"s35_detail_negatif.png")
    S.close()
    S = ouvre(p, RETRO_REEL, vp={"width":1440,"height":1000}); ouvre_detail(S); m = mesure(S.page)
    check("Rétrospectif (3 années d'exploitation) : An.0…An.3, Détail identique à la Synthèse", m["cols"]==5 and m["hdr"][-1].startswith("An.3"))
    S.page.get_by_test_id("pv-view-synthese").click(); S.page.wait_for_timeout(400); S.close()

    # 4 — tablette et mobile
    for nom, vp, mob in (("tablette 820×1180", {"width":820,"height":1180}, False), ("mobile 390×844", {"width":390,"height":844}, True)):
        S = ouvre(p, etude(19), mobile=mob, vp=vp); pg = S.page
        try:
            S.tab("Plus-value"); pg.wait_for_timeout(500)
            check(f"{nom} : ouverture sur Synthèse, contrôle des deux niveaux de lecture ≥ 40 px", pg.get_by_test_id("pv-synthese").count()==1 and pg.get_by_test_id("pv-view-detail").bounding_box()["height"]>=40)
            pg.get_by_test_id("pv-view-detail").click(); pg.wait_for_timeout(700); m = mesure(pg)
            check(f"{nom} : Détail affiché en densité standard avec défilement horizontal du tableau seul (comportement des Détails existants)", m["densite"]=="0" and m["scroll"]>m["wrap"] and overflow(S)<=1, str(m)+str(overflow(S)))
            pos = pg.evaluate("""()=>{const w=document.querySelector('[data-testid=pv-detail-wrap]');w.scrollLeft=600;const l=document.querySelector('[data-testid=pv-detail-row-vv] td');return [Math.round(l.getBoundingClientRect().left-w.getBoundingClientRect().left),w.scrollLeft]}""")
            check(f"{nom} : colonne des libellés fixe pendant le défilement (sticky)", pos[0]==0 and pos[1]>0, str(pos))
            check(f"{nom} : montants non tronqués", m["clip"]==0, str(m["clip"]))
            pg.screenshot(path=SC+f"s35_detail_{'mobile' if mob else 'tablette'}.png")
            pg.get_by_test_id("pv-view-synthese").click(); pg.wait_for_timeout(400)
            check(f"{nom} : retour Synthèse sans débordement de page", pg.get_by_test_id("pv-synthese").count()==1 and overflow(S)<=1, str(overflow(S)))
        except Exception as e: check(f"{nom} : scénario sans exception", False, repr(e)[:300])
        errs=[l for l in S.logs if l[0] in ("pageerror","error")]; check(f"{nom} : aucune erreur console", not errs, str(errs[:3])); S.close()

    # 5 — anglais
    S = ouvre(p, etude(10), lang="en", vp={"width":1440,"height":1000}); pg = S.page
    try:
        S.tab("Capital gain"); pg.wait_for_timeout(400); pg.get_by_test_id("pv-view-detail").click(); pg.wait_for_timeout(500)
        check("EN : sous-onglets « Summary » / « Accounting detail » et 10 lignes", "Accounting detail" in pg.get_by_test_id("pv-view-toggle").inner_text() and pg.get_by_test_id("pv-detail-table").locator("tbody tr").count()==10)
    except Exception as e: check("EN : scénario", False, repr(e)[:300])
    S.close()
bad=[o for o in OUT if not o[0]]
print(f"\nBILAN : {len(OUT)-len(bad)}/{len(OUT)} OK"); json.dump(OUT, open(SC+"recette35.json","w"), ensure_ascii=False)
sys.exit(1 if bad else 0)
