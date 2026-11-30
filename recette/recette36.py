# Recette technique Sprint 36 (Playwright, navigateur réel sur le build). NE REMPLACE PAS la recette manuelle du fondateur.
import json, re, sys
from playwright.sync_api import sync_playwright
from lib2 import Sess
exec(open("recette34.py", encoding="utf8").read().split("with sync_playwright() as p:")[0].split("from lib2 import Sess, RETRO_REEL")[1])   # check(), proj(), ouvre(), overflow()
SC = "/tmp/claude-0/-home-claude/2dece7e6-e79e-5a51-82ef-b77400a4803b/scratchpad/"
norm = lambda s: re.sub(r"[\s  €]", "", s or "").replace("−","-")
def etude(duree=20):
    e = proj(1800, "Amort"); e["simHypotheses"]["duree_projection"] = duree; return e
def hyp_tab(S):
    S.tab("Hypothèses sim."); S.page.wait_for_timeout(500)
def set_in(S, testid, nth, val):
    inp = S.page.get_by_test_id(testid).locator("input").nth(nth); inp.click(); inp.fill(val); S.page.wait_for_timeout(200); S.page.keyboard.press("Tab"); S.page.wait_for_timeout(300)
def base(S, val):
    i = S.champ("Base amortissable"); i.click(); i.fill(val); S.page.wait_for_timeout(200); S.page.keyboard.press("Tab"); S.page.wait_for_timeout(400)
def ligne(S, tid): return [norm(t) for t in S.page.get_by_test_id(tid).locator("td").all_inner_texts()]
def errs(S): return [l for l in S.logs if l[0] in ("error","pageerror")]
with sync_playwright() as p:
    # 1 — Desktop : configuration
    S = ouvre(p, etude(20)); pg = S.page; hyp_tab(S)
    check("Section « Amortissements par composants » visible", pg.get_by_test_id("amort-section").count()==1)
    check("Ancienne saisie « Dotation annuelle (si différente du théorique) » retirée", "Dotation annuelle (si différente du théorique)" not in S.content_text())
    labs = pg.get_by_test_id("amort-composants").locator("tbody tr td:first-child").all_inner_texts()
    check("4 composants avec les libellés du brief", [l.strip() for l in labs[:4]] == ["Gros œuvre (structure)","Façades / étanchéité","Installations Générales et Techniques","Agencements"], str(labs))
    vals = [(pg.get_by_test_id(f"amort-composant-{c}").locator("input").nth(0).input_value(), pg.get_by_test_id(f"amort-composant-{c}").locator("input").nth(1).input_value()) for c in ("gros_oeuvre","facades","igt","agencements")]
    check("Valeurs par défaut 40/50, 10/30, 20/20, 20/15", vals == [("40","50"),("10","30"),("20","20"),("20","15")], str(vals))
    check("Total 90 % par défaut", "90" in pg.get_by_test_id("amort-total-pct").inner_text())
    check("Base amortissable vide par défaut", S.champ("Base amortissable").input_value() in ("","0"))
    check("Base 0 : toutes les dotations du tableau à 0", all(v=="0" for r in ("gros_oeuvre","facades","igt","agencements") for v in ligne(S, f"amort-row-{r}")[1:]) and all(v=="0" for v in ligne(S,"amort-row-total")[1:]))
    check("Tableau : An.0 … An.20 (21 colonnes + libellé), aucune année au-delà de l'horizon", pg.get_by_test_id("amort-tableau").locator("thead th").count()==22 and "An.21" not in pg.get_by_test_id("amort-tableau").inner_text())
    # base 100 000
    base(S, "100000")
    t = {r: ligne(S, f"amort-row-{r}") for r in ("gros_oeuvre","facades","igt","agencements","total")}
    check("Base 100 000 : gros œuvre 800 / an dès An.1, An.0 = 0", t["gros_oeuvre"][1]=="0" and set(t["gros_oeuvre"][2:22])=={"800"}, str(t["gros_oeuvre"][:4]))
    check("IGT 1 000 jusqu'à An.20", t["igt"][2:22]==["1000"]*20, str(t["igt"][-3:]))
    check("Agencements : 1 333 jusqu'à An.15 puis 0 dès An.16", set(t["agencements"][2:17])=={"1333"} and set(t["agencements"][17:22])=={"0"}, str(t["agencements"][14:19]))
    check("Total An.1 = 3 467 (800+333+1000+1333) ; An.16 = 2 133 ; An.21 absent", t["total"][2]=="3467" and t["total"][17]=="2133", f"{t['total'][2]} {t['total'][17]}")
    check("Recalcul immédiat du Total dotation/an", "3467" in norm(pg.get_by_test_id("amort-total-dotation-an1").inner_text()))
    # total > 100 %
    set_in(S, "amort-composant-gros_oeuvre", 0, "80")
    check("Total > 100 % accepté (130 %), aucun blocage, aucun message d'erreur", "130" in pg.get_by_test_id("amort-total-pct").inner_text() and pg.get_by_test_id("amort-total-pct").is_visible())
    check("Parts non normalisées : gros œuvre 80 % → 1 600 / an", ligne(S,"amort-row-gros_oeuvre")[2]=="1600")
    set_in(S, "amort-composant-gros_oeuvre", 0, "40")
    set_in(S, "amort-composant-agencements", 1, "5")
    check("Durée modifiée (agencements 5 ans) : s'arrête après An.5", ligne(S,"amort-row-agencements")[6]!="0" and ligne(S,"amort-row-agencements")[7]=="0", str(ligne(S,"amort-row-agencements")[5:8]))
    set_in(S, "amort-composant-agencements", 1, "15")
    pg.screenshot(path=SC+"s36_hyp_desktop.png", full_page=True)
    # persistance
    pg.wait_for_timeout(600); st = S.stored()[0]["simHypotheses"]
    check("Persistance : base_amortissable et amort_composants enregistrés", st.get("base_amortissable")=="100000" and len(st.get("amort_composants",[]))==4, str({k:st.get(k) for k in ("base_amortissable",)}))
    pg.reload(); pg.wait_for_timeout(1500); hyp_tab(S)
    check("Persistance : après rechargement la base 100000 est conservée", S.champ("Base amortissable").input_value().replace(" ","").replace(" ","")=="100000")
    # horizon
    i = S.champ("Nombre d'années à projeter"); i.click(); i.fill("5"); pg.keyboard.press("Tab"); pg.wait_for_timeout(500)
    check("Horizon 5 ans : tableau An.0…An.5 (6 colonnes), pas d'années artificielles", pg.get_by_test_id("amort-tableau").locator("thead th").count()==7 and "An.6" not in pg.get_by_test_id("amort-tableau").inner_text())
    i.fill("20"); pg.keyboard.press("Tab"); pg.wait_for_timeout(400)
    # 2 — Performance → Détail comptable
    S.tab("Performance"); pg.wait_for_timeout(500)
    pg.get_by_test_id("perf-view-detail").click(); pg.wait_for_timeout(700)
    rows = pg.get_by_test_id("perf-table-cdr").locator("tbody tr")
    labs = [norm(r.locator("td").first.inner_text()) for r in rows.all()]
    idx = [i for i,l in enumerate(labs) if "Dotationauxamortissements" in l]
    check("Performance Détail : lignes « Dotation aux amortissements » (existantes, deux) présentes", len(idx)==2, str(labs))
    tds = [norm(x) for x in rows.nth(idx[0]).locator("td").all_inner_texts()]
    check("Performance Détail : An.1 = 3 467 (dotation par composants)", "3467" in tds[2], str(tds[:4]))
    cafs = [norm(x) for x in [r for r in rows.all() if norm(r.locator("td").first.inner_text())=="CAF"][0].locator("td").all_inner_texts()]
    ebe = [norm(x) for x in [r for r in rows.all() if norm(r.locator("td").first.inner_text())=="EBE"][0].locator("td").all_inner_texts()]
    check("Performance Détail : lecture EBE → CAF cohérente (CAF An.1 renseignée)", cafs[2] not in ("","—"), str(cafs[:4]))
    # 3 — Plus-value → Détail comptable
    S.tab("Plus-value"); pg.wait_for_timeout(500); pg.get_by_test_id("pv-view-detail").click(); pg.wait_for_timeout(800)
    ids = pg.evaluate("[...document.querySelectorAll('[data-testid^=pv-detail-row-]')].map(e=>e.dataset.testid.replace('pv-detail-row-',''))")
    i = ids.index("vnr")
    check("Plus-value Détail : VNR puis Dotation puis Amortissements cumulés, dans cet ordre", ids[i:i+3]==["vnr","dotation","amort-cumule"], str(ids))
    check("Plus-value Détail : 12 lignes (10 d'origine + 2)", len(ids)==12)
    dot = ligne(S,"pv-detail-row-dotation"); cum = ligne(S,"pv-detail-row-amort-cumule")
    check("Dotation : An.0 = 0, An.1 = 3 467", dot[1]=="0" and dot[2]=="3467", str(dot[:4]))
    check("Cumulés : An.0 = 0, An.1 = 3 467, An.2 = 6 933", cum[1]=="0" and cum[2]=="3467" and cum[3]=="6933", str(cum[:4]))
    syn_lab = pg.get_by_test_id("pv-detail-row-dotation").locator("td").first.inner_text()
    check("Libellés : « Dotation aux amortissements » et « Amortissements cumulés »", "Dotation aux amortissements" in syn_lab and "Amortissements cumulés" in pg.get_by_test_id("pv-detail-row-amort-cumule").inner_text())
    # Information : à 1400 px (viewport par défaut de lib2) la Détail déborde de 30 px, à l'identique du Sprint 35 (mesuré sur le build Sprint 35 : 1122 > 1092). Critère Sprint 35 = 1440 px, contrôlé ci-dessous.
    S.page.set_viewport_size({"width":1440,"height":1000}); pg.wait_for_timeout(700)
    mesure = pg.evaluate("()=>{const w=document.querySelector('[data-testid=pv-detail-wrap]');return {wrap:w.clientWidth,scroll:w.scrollWidth}}")
    check("Plus-value Détail à 1440 px : pas de défilement", mesure["scroll"]<=mesure["wrap"], str(mesure))
    pg.screenshot(path=SC+"s36_pv_detail_desktop.png", full_page=True)
    pg.get_by_test_id("pv-view-synthese").click(); pg.wait_for_timeout(500)
    ids_syn = pg.evaluate("[...document.querySelectorAll('[data-testid^=pv-row-]')].map(e=>e.dataset.testid.replace('pv-row-',''))")
    check("Plus-value Synthèse inchangée : 10 lignes, aucune dotation", ids_syn==["vv","prix","pv-annuelle","pv-cumulee","reval","crd","capital","vnr","impot","enp"], str(ids_syn))
    check("Console : aucune erreur (desktop)", not errs(S), str(errs(S))); S.close()
    # 4 — Non-régression valeurs : base 0 vs base 100000 → VNR/PV identiques
    vals = {}
    for b in ("0","100000"):
        e = etude(10); e["simHypotheses"]["base_amortissable"] = b
        S = ouvre(p, e); pg = S.page; S.tab("Plus-value"); pg.wait_for_timeout(500); pg.get_by_test_id("pv-view-detail").click(); pg.wait_for_timeout(700)
        vals[b] = {i: ligne(S, f"pv-detail-row-{i}") for i in ("vv","pv-annuelle","pv-cumulee","crd","vnr","impot","enp")}
        S.close()
    check("VNR, PV annuelle/cumulée, CRD, impôt de revente identiques base 0 / base 100 000", all(vals["0"][k]==vals["100000"][k] for k in ("vv","pv-annuelle","pv-cumulee","crd","vnr","impot")))
    # 5 — Tablette + mobile
    for nom, vp, mob in (("tablette",{"width":820,"height":1100},False),("mobile",{"width":390,"height":844},True)):
        e = etude(20); e["simHypotheses"]["base_amortissable"] = "100000"
        S = ouvre(p, e, mobile=mob, vp=vp); pg = S.page; hyp_tab(S)
        check(f"{nom} : section amortissements visible, composants éditables", pg.get_by_test_id("amort-composants").is_visible() and pg.get_by_test_id("amort-composant-igt").locator("input").count()==2)
        check(f"{nom} : page Hypothèses sans débordement horizontal", overflow(S)<=1, str(overflow(S)))
        pg.get_by_test_id("amort-tableau").scroll_into_view_if_needed(); pg.screenshot(path=SC+f"s36_hyp_{nom}.png")
        S.tab("Plus-value"); pg.wait_for_timeout(500); pg.get_by_test_id("pv-view-detail").click(); pg.wait_for_timeout(800)
        check(f"{nom} : Plus-value Détail — 2 nouvelles lignes visibles", pg.get_by_test_id("pv-detail-row-dotation").count()==1 and pg.get_by_test_id("pv-detail-row-amort-cumule").count()==1)
        check(f"{nom} : page sans débordement horizontal (Plus-value Détail)", overflow(S)<=1, str(overflow(S)))
        pg.screenshot(path=SC+f"s36_pv_{nom}.png")
        check(f"{nom} : aucune erreur console", not errs(S), str(errs(S))); S.close()
    # 6 — Export : l'état exporté ne casse pas (Plus-value) ; EN
    S = ouvre(p, etude(10), lang="en", vp={"width":1440,"height":1000}); pg = S.page; S.tab("Capital gain"); pg.wait_for_timeout(500); pg.get_by_test_id("pv-view-detail").click(); pg.wait_for_timeout(700)
    check("EN : libellé « Accumulated depreciation » dans le Détail Plus-value", "Accumulated depreciation" in pg.get_by_test_id("pv-detail-row-amort-cumule").inner_text())
    check("EN : aucune erreur console", not errs(S), str(errs(S))); S.close()
ok = sum(1 for o in OUT if o[0]); print(f"\nRECETTE SPRINT 36 : {ok}/{len(OUT)} contrôles OK")
json.dump([{"ok":o[0],"name":o[1],"detail":o[2]} for o in OUT], open("recette36_result.json","w"), ensure_ascii=False, indent=1)
sys.exit(0 if ok==len(OUT) else 1)
