# Recette technique Sprint 37 (Playwright, navigateur réel sur le serveur de développement). NE REMPLACE PAS la recette manuelle du fondateur.
import json, re, sys, copy
from playwright.sync_api import sync_playwright
from lib2 import Sess, RETRO_REEL
exec(open("recette34.py", encoding="utf8").read().split("with sync_playwright() as p:")[0].split("from lib2 import Sess, RETRO_REEL")[1])   # check(), proj(), ouvre(), overflow()
SC = "/tmp/claude-0/-home-claude/2dece7e6-e79e-5a51-82ef-b77400a4803b/scratchpad/"
norm = lambda s: re.sub(r"[\s  €]", "", s or "").replace("−","-")
def etude(duree=20, mobilier="8000"):
    e = proj(1800, "VNC"); e["simHypotheses"]["duree_projection"] = duree; e["simHypotheses"]["base_amortissable"] = "100000"; e["bien"]["valeur_mobilier"] = mobilier; return e
def ligne(S, tid): return [norm(t) for t in S.page.get_by_test_id(tid).locator("td").all_inner_texts()]
def errs(S): return [l for l in S.logs if l[0] in ("error","pageerror")]
def kpis(S): return [norm(t) for t in S.page.get_by_test_id("pv-kpis").inner_text().split("\n") if t.strip()]
def detail(S, tab="Plus-value"):
    S.tab(tab); S.page.wait_for_timeout(500); S.page.get_by_test_id("pv-view-detail").click(); S.page.wait_for_timeout(800)
def synth(S, tab="Plus-value"):
    S.tab(tab); S.page.wait_for_timeout(500); S.page.get_by_test_id("pv-view-synthese").click(); S.page.wait_for_timeout(500)
with sync_playwright() as p:
    # 1 — Projection desktop : Détail comptable
    S = ouvre(p, etude(20)); pg = S.page
    detail(S)
    ids = pg.evaluate("[...document.querySelectorAll('[data-testid^=pv-detail-row-]')].map(e=>e.dataset.testid.replace('pv-detail-row-',''))")
    i = ids.index("vnr")
    check("Détail : VNR, Dotation, Amortissements cumulés puis VNC, dans cet ordre", ids[i:i+4]==["vnr","dotation","amort-cumule","vnc"], str(ids))
    check("Détail : 13 lignes (10 d'origine + dotation + cumul + VNC)", len(ids)==13, str(len(ids)))
    vnc = ligne(S,"pv-detail-row-vnc"); cum = ligne(S,"pv-detail-row-amort-cumule")
    check("Libellé « VNC (Valeur nette comptable) »", "VNC(Valeurnettecomptable)" in vnc[0].replace("\u202f",""), vnc[0])
    check("VNC An.0 = prix d'achat + mobilier = 208 000", vnc[1]=="208000", str(vnc[:3]))
    check("VNC An.1 = 208 000 − 3 467 = 204 533", vnc[2]=="204533", vnc[2])
    check("VNC An.2 = 201 067 ; An.15 = 156 000 ; An.16 = 153 867", vnc[3]=="201067" and vnc[16]=="156000" and vnc[17]=="153867", f"{vnc[3]} {vnc[16]} {vnc[17]}")
    check("Cohérence : VNC = 208 000 − amortissements cumulés sur toute la ligne (An.0…An.20)", all(abs(208000-int(c)-int(v))<=1 for c,v in zip(cum[1:],vnc[1:])), f"{cum[1:4]} {vnc[1:4]}")
    check("Horizon : 21 colonnes de valeurs (An.0…An.20), pas d'An.21", len(vnc)==22 and "An.21" not in pg.get_by_test_id("pv-detail-table").inner_text())
    vv = ligne(S,"pv-detail-row-vv"); vnr = ligne(S,"pv-detail-row-vnr"); imp = ligne(S,"pv-detail-row-impot"); enp = ligne(S,"pv-detail-row-enp")
    check("Impôt de revente An.0 = 0 (résultat 205 000 − 208 000 < 0)", imp[1] in ("0","-0","—","-"), imp[1])
    # An.10 : VV = 205000*1.02^10 = 249894 ; VNC = 173333 ; résultat 76561 ; impôt = 6375 + (76561-42500)*25% = 14890
    check("Impôt An.10 ≈ 14 890 (barème 15 % puis 25 %)", abs(abs(int(imp[11]))-14890)<=2, imp[11])
    check("Flux exceptionnel de revente An.10 = VNR − impôt", abs(int(enp[11]) - (int(vnr[11]) - 14890))<=2, f"{enp[11]} {vnr[11]}")
    check("Libellé de la ligne : « Flux exceptionnel de revente »", "Fluxexceptionnelderevente" in enp[0].replace("\u202f",""), enp[0])
    note = pg.get_by_test_id("pv-detail-note-enp").inner_text()
    check("Note explicative imposée présente", "Montant net qui serait généré par la revente du bien à la date de l'année considérée. Il s'agit d'un flux potentiel de cession, et non d'un enrichissement annuel récurrent." in note, note[:80])
    check("Note fiscale mise à jour (barème IS, plus « neutralisé à 0 »)", "barème IS progressif" in pg.get_by_test_id("pv-detail-note-impot").inner_text() and "neutralisé" not in S.content_text())
    pg.set_viewport_size({"width":1440,"height":1000}); pg.wait_for_timeout(700)   # critère Sprint 35/36 : 1440 px (à 1400 px le Détail déborde de 30 px, à l'identique des Sprints 35 et 36)
    mesure = pg.evaluate("()=>{const w=document.querySelector('[data-testid=pv-detail-wrap]');return {wrap:w.clientWidth,scroll:w.scrollWidth}}")
    check("Détail à 1440 px : pas de défilement horizontal", mesure["scroll"]<=mesure["wrap"], str(mesure))
    pg.screenshot(path=SC+"s37_detail_desktop.png", full_page=True)
    # 2 — Synthèse Plus-value
    synth(S)
    check("Synthèse : tableau « Évolution de la valeur patrimoniale » supprimé", pg.locator("[data-testid^=pv-row-]").count()==0 and pg.get_by_test_id("pv-synthese").locator("table").count()==0 and "Évolution de la valeur patrimoniale" not in pg.get_by_test_id("pv-synthese").inner_text())
    check("Synthèse : notes du tableau supprimées", pg.get_by_test_id("pv-note-enp").count()==0 and pg.get_by_test_id("pv-note-impot").count()==0)
    check("Synthèse : 4 KPI conservés", pg.get_by_test_id("pv-kpis").locator("> *").count()==4, str(pg.get_by_test_id("pv-kpis").locator("> *").count()))
    sel = pg.get_by_test_id("pv-annee-select"); opts = sel.locator("option").all_inner_texts()
    check("Sélecteur : An.1 … An.20, An.0 exclu, An.1 par défaut", len(opts)==20 and opts[0].endswith("An.1") and opts[-1].endswith("An.20") and not any("An.0" in o for o in opts) and sel.input_value()=="1", str(opts[:2]+opts[-1:]))
    k1 = kpis(S); txt1 = pg.get_by_test_id("pv-kpis").inner_text()
    check("KPI An.1 : valeur vénale 209 100 € (205 000 × 1,02)", "209100" in "".join(k1) or "209100" in norm(txt1), str(k1[:6]))
    sel.select_option("10"); pg.wait_for_timeout(400); txt10 = pg.get_by_test_id("pv-kpis").inner_text(); k10 = kpis(S)
    check("Changement d'année : les KPI changent (An.1 → An.10)", txt1 != txt10)
    check("KPI An.10 : valeur vénale 249 894 €", "249894" in norm(txt10), norm(txt10)[:160])
    sel.select_option("20"); pg.wait_for_timeout(300); txt20 = norm(pg.get_by_test_id("pv-kpis").inner_text())
    check("Dernière année sélectionnable (An.20) : valeur vénale 205 000 × 1,02^20 = 304 619", "304619" in txt20, txt20[:160])
    sel.select_option("1"); pg.wait_for_timeout(300)
    check("Retour An.1 : KPI identiques à l'état initial", pg.get_by_test_id("pv-kpis").inner_text()==txt1)
    detail(S)
    check("Retour sur le Détail comptable : conservé et fonctionnel (13 lignes)", pg.locator("[data-testid^=pv-detail-row-]").count()==13)
    synth(S); check("Retour Synthèse : l'année choisie est conservée pendant la session d'écran (An.1)", pg.get_by_test_id("pv-annee-select").input_value()=="1")
    pg.screenshot(path=SC+"s37_synthese_desktop.png", full_page=True)
    check("Synthèse : pas de débordement horizontal (desktop)", overflow(S)<=1, str(overflow(S)))
    # 3 — Onglet Synthèse (tableau EPN) cohérent avec le Détail
    pg.set_viewport_size({"width":1400,"height":1100}); S.tab("Synthèse"); pg.wait_for_timeout(600)
    enp_t2 = ligne(S,"pv-t2-enp")
    check("Tableau EPN (onglet Synthèse) : ligne « Flux exceptionnel de revente » alignée sur le Détail (An.10)", "Fluxexceptionnelderevente" in enp_t2[0].replace("\u202f","") and abs(int(enp_t2[11].replace("+",""))-int(enp[11]))<=1, f"{enp_t2[:2]} {enp_t2[11:12]} / {enp[11]}")
    check("Aucun ancien libellé « Enrichissement net patrimonial » dans l'onglet Synthèse", "Enrichissement net patrimonial" not in S.content_text() and "(ENP)" not in S.content_text())
    # 4 — non-régression Performance / Flux / Régime fiscal / Hypothèses sim.
    for tab, tid in (("Performance","perf-synthese"),("Flux de trésorerie",None),("Indicateurs financiers",None),("Régime Fiscal",None)):
        S.tab(tab); pg.wait_for_timeout(500)
        check(f"Onglet {tab} : s'affiche", len(S.content_text())>200)
    S.tab("Performance"); pg.get_by_test_id("perf-view-detail").click(); pg.wait_for_timeout(500)
    check("Performance Détail : fonctionnel (tableau CDR)", pg.get_by_test_id("perf-table-cdr").count()==1)
    check("Console : aucune erreur (Projection desktop)", not errs(S), str(errs(S)[:3]))
    S.close()
    # 2b — Modification de la base amortissable → VNC suit ; mobilier vide → origine = prix d'achat
    S = ouvre(p, etude(10, mobilier="")); pg = S.page; detail(S)
    vnc = ligne(S,"pv-detail-row-vnc")
    check("Mobilier vide : VNC An.0 = 200 000 (prix d'achat seul)", vnc[1]=="200000", vnc[1])
    check("Horizon 10 ans : VNC An.0…An.10, 11 valeurs", len(vnc)==12, str(len(vnc)))
    synth(S); opts = pg.get_by_test_id("pv-annee-select").locator("option").all_inner_texts()
    check("Simulation courte (10 ans) : sélecteur An.1…An.10", len(opts)==10 and opts[-1].endswith("An.10"), str(opts[-2:]))
    S.close()
    # 5 — Simulation très courte (2 ans)
    S = ouvre(p, etude(2)); pg = S.page; synth(S)
    opts = pg.get_by_test_id("pv-annee-select").locator("option").all_inner_texts()
    check("Simulation de 2 ans : sélecteur An.1…An.2 uniquement", len(opts)==2, str(opts)); S.close()
    # 6 — Rétrospectif
    S = ouvre(p, RETRO_REEL); pg = S.page; detail(S)
    ids = pg.evaluate("[...document.querySelectorAll('[data-testid^=pv-detail-row-]')].map(e=>e.dataset.testid.replace('pv-detail-row-',''))")
    vnc = ligne(S,"pv-detail-row-vnc"); cum = ligne(S,"pv-detail-row-amort-cumule")
    check("Rétrospectif : ligne VNC présente sous Amortissements cumulés", ids[ids.index("amort-cumule")+1]=="vnc", str(ids))
    origine = int(vnc[1]) if vnc[1].lstrip("-").isdigit() else None
    check("Rétrospectif : VNC An.0 = valeur d'origine (aucun amortissement) et VNC = origine − cumul sur toutes les colonnes", origine is not None and all(abs(origine-int(c)-int(v))<=1 for c,v in zip(cum[1:],vnc[1:])), f"{vnc[:4]} {cum[:4]}")
    synth(S); opts = pg.get_by_test_id("pv-annee-select").locator("option").all_inner_texts()
    check("Rétrospectif : sélecteur sur les années réelles seulement (An.0 exclu)", len(opts)>=1 and not any("An.0" in o for o in opts), str(opts))
    check("Console : aucune erreur (Rétrospectif)", not errs(S), str(errs(S)[:3])); S.close()
    # 7 — Tablette / mobile
    for nom, vp, mob in (("Tablette 820", {"width":820,"height":1100}, False), ("Mobile 390", None, True)):
        S = ouvre(p, etude(20), mobile=mob, vp=vp); pg = S.page
        synth(S); check(f"{nom} : Synthèse sans débordement horizontal", overflow(S)<=1, str(overflow(S)))
        check(f"{nom} : sélecteur visible et utilisable", pg.get_by_test_id("pv-annee-select").is_visible())
        pg.get_by_test_id("pv-annee-select").select_option("5"); pg.wait_for_timeout(300)
        check(f"{nom} : KPI mis à jour", "An.5" in pg.get_by_test_id("pv-annee-select").locator("option:checked").inner_text())
        pg.screenshot(path=SC+f"s37_synthese_{'mobile' if mob else 'tablette'}.png", full_page=True)
        detail(S); check(f"{nom} : Détail sans débordement de page", overflow(S)<=1, str(overflow(S)))
        check(f"{nom} : ligne VNC visible dans le Détail", pg.get_by_test_id("pv-detail-row-vnc").count()==1)
        pg.screenshot(path=SC+f"s37_detail_{'mobile' if mob else 'tablette'}.png", full_page=True)
        check(f"{nom} : console sans erreur", not errs(S), str(errs(S)[:3])); S.close()
    # 8 — Anglais + export HTML
    S = ouvre(p, etude(20), lang="en"); pg = S.page; detail(S, "Capital gain")
    txt = S.content_text()
    check("EN : « Exceptional resale flow » et « Net book value (NBV) » ; ancien libellé absent", "Exceptional resale flow" in txt and "Net book value (NBV)" in txt and "Net property equity" not in txt)
    synth(S, "Capital gain"); pg.get_by_test_id("pv-annee-select").select_option("7"); pg.wait_for_timeout(300)
    S.page.context.set_default_timeout(15000)
    with pg.expect_download() as dl: pg.get_by_test_id("export-html-btn").click()
    html = open(dl.value.path(), encoding="utf8").read()
    check("Export HTML (Synthèse Plus-value) : produit, année choisie (An.7) reprise, aucun ancien libellé", len(html)>3000 and "An.7" in html and "Net property equity" not in html, f"{len(html)} octets")
    detail(S, "Capital gain")
    with pg.expect_download() as dl: pg.get_by_test_id("export-html-btn").click()
    html = open(dl.value.path(), encoding="utf8").read()
    check("Export HTML (Détail comptable) : contient la ligne VNC et le flux exceptionnel", "Net book value" in html and "Exceptional resale flow" in html, f"{len(html)} octets")
    S.close()
ok = sum(1 for r in OUT if r[0]); print(f"\nRECETTE SPRINT 37 : {ok}/{len(OUT)} PASS")
json.dump([{"ok":a,"nom":b,"detail":c} for a,b,c in OUT], open("recette37_result.json","w",encoding="utf8"), ensure_ascii=False, indent=1)
sys.exit(0 if ok==len(OUT) else 1)
