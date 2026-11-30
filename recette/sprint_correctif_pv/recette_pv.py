# Sprint correctif Plus-value — recette navigateur (Chromium headless / Playwright). Usage : python3 recette_pv.py <port> <dossier_sortie>
# Les valeurs attendues sont LUES à l'écran (carte du Récapitulatif de Bien & Financement, tableaux 1 et 2 de Plus-value) ;
# seules des relations arithmétiques entre valeurs affichées sont vérifiées (aucun recalcul du moteur).
import sys, os, re, json, copy
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "sprint30"))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from common30 import check, RES, Sess, JS_TABLES, norm, num
from playwright.sync_api import sync_playwright
PORT, OUT = int(sys.argv[1]), sys.argv[2]; os.makedirs(OUT, exist_ok=True)
PRET = {"id":"p1","label":"Prêt 1","montant_emprunt":"180000","duree_emprunt":"20","taux_emprunt":"3.5","taux_adi":"0","frais_caution":"2000","frais_dossier":"1000"}
BIEN = {"nom":"Recette PV","type_bien":"T2","annee_achat":"2026","annee_exploitation":"2026","prix_achat":"200000","frais_notaire":"15000","travaux_acquisition":"5000","frais_agence":"8000","valeur_venale_acquisition":"220000","duree_amortissement":25,"prets":[PRET]}
HYP = {"taux_actualisation":4,"taux_is":15,"taux_is_seuil":42500,"taux_revalorisation":2}
PROJ = {"id":"pvproj","mode":"simulation","bien":BIEN,"annees":{},"hypotheses":HYP,"createdAt":"2026-01-01T00:00:00.000Z",
        "simHypotheses":{"duree_projection":5,"loyer_initial":"1000","revalorisation_loyer":1,"taux_vacance":0,"charges_pct_loyers":30,"travaux_annuels":"","dotation_amort":"","interets_annee1":"","capital_annee1":"","taux_is":15,"taux_is_seuil":42500}}
AN = lambda: {"loyers_hc":"12000","charges_encaissees":"","autres_produits":"","charges_copro":"800","travaux":"","assurance_pno":"150","honoraires_gerance":"700","gli":"250","taxe_fonciere":"900","dotation_amortissement":"5000","interets_emprunt":"6000","adi":"","capital_rembourse_saisi":"","is":""}
RETRO = {"id":"pvretro","mode":"analyse","bien":BIEN,"annees":{"1":AN(),"2":AN(),"3":AN()},"hypotheses":HYP,"createdAt":"2026-01-01T00:00:00.000Z"}
TAB = {"fr":{"bien":"Bien & Financement","pv":"Plus-value"},"en":{"bien":"Property & Financing","pv":"Capital gain"}}
JSX = open(os.path.join(os.path.dirname(__file__), "..", "..", "src", "Return-v3_57.jsx"), encoding="utf-8").read()
def lab(key, lang):
    m = re.search(r'"%s":\s*\{ *fr:"((?:[^"\\]|\\.)*)", *en:"((?:[^"\\]|\\.)*)"' % re.escape(key), JSX); return m.group(1 if lang == "fr" else 2).replace("\\'", "'")
def row(tb, label):
    for r in tb:
        if r[0].replace("−", "-").lstrip("+-– ").strip().startswith(label.replace("−","-").lstrip("+-– ").strip()): return r
    return None
LOGS = {}
with sync_playwright() as p:
    for mode, E in (("projection", PROJ), ("retro", RETRO)):
        for lang in ("fr", "en"):
            S = Sess(p, PORT, E, lang=lang); pg = S.pg
            S.tab([TAB[lang]["bien"], "Bien & Financement", "Bien"])
            card = pg.get_by_test_id("recap-investissement")
            check(f"{mode}/{lang} B1", "carte « Apport à l'investissement – Financement du bien » présente dans le Récapitulatif (les deux modes)", lambda: card.count() == 1)
            check(f"{mode}/{lang} B2", "libellé de la carte = libellé validé", lambda: lab("tabbien.recap_investissement", lang).lower() in norm(card.inner_text()).lower())
            apport_ecran = num(card.inner_text().split("\n")[-1]) if card.count() else None
            if mode == "projection":
                ce = pg.get_by_test_id("recap-charges-exploitation")
                check(f"{mode}/{lang} B3", "carte « Apport à l'exploitation – Frais de l'opération » (libellé validé), ancien libellé absent", lambda: lab("tabbien.recap_charges_exploitation", lang).lower() in norm(ce.inner_text()).lower() and "affecté au bien" not in pg.inner_text("body").lower() and "investment allocated" not in pg.inner_text("body").lower())
            S.tab([TAB[lang]["pv"], "Plus-value", "Capital gain"])
            t1 = pg.get_by_test_id("pv-tableau-1"); t2 = pg.get_by_test_id("pv-tableau-2")
            check(f"{mode}/{lang} T0", "deux tableaux présents, tableau 1 AVANT tableau 2", lambda: t1.count() == 1 and t2.count() == 1 and pg.evaluate("()=>{const a=document.querySelector('[data-testid=pv-tableau-1]'),b=document.querySelector('[data-testid=pv-tableau-2]');return !!(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING)}"))
            T1 = pg.evaluate(JS_TABLES, "[data-testid=pv-tableau-1] table")[0]; T2 = pg.evaluate(JS_TABLES, "[data-testid=pv-tableau-2] table")[0]
            n = len(T1[0]) - 1
            vv = [num(x) for x in T1[1][1:]]; crd = [num(x) for x in T1[2][1:]]; vnr = [num(x) for x in T1[3][1:]]; imp = [num(x) for x in T1[4][1:]]; enp = [num(x) for x in T1[5][1:]]
            e2 = [num(x) for x in T2[1][1:]]; caf = [num(x) for x in T2[2][1:]]; ap = [num(x) for x in T2[3][1:]]; cap = [num(x) or 0 for x in T2[4][1:]]; epn = [num(x) for x in T2[5][1:]]; rd = T2[6][1:]   # Sprint 33 : ligne « capital remboursé cumulé » insérée avant le total
            check(f"{mode}/{lang} T1", f"tableau 1 : {n} colonnes (An.0…), VNR = valeur vénale − CRD, ENP = VNR − impôt à chaque année", lambda: n >= 4 and all(abs(vv[i] + (-crd[i]) - vnr[i]) <= 1 or abs(vv[i] - abs(crd[i]) - vnr[i]) <= 1 for i in range(n)) and all(abs(vnr[i] - (imp[i] or 0) - enp[i]) <= 1 for i in range(n)), (vv, crd, vnr, imp, enp))
            check(f"{mode}/{lang} T1b", "impôt de revente affiché à 0 sur toutes les années (ligne visible)", lambda: all((x or 0) == 0 for x in imp))
            check(f"{mode}/{lang} T2", "tableau 2 reprend l'ENP du tableau 1 (valeurs identiques, An.0 compris)", lambda: e2 == enp, (e2, enp))
            check(f"{mode}/{lang} T3", "apport déduit = carte du Récapitulatif de Bien & Financement, UNE seule fois (même valeur à chaque année)", lambda: apport_ecran is not None and all(abs(abs(a) - apport_ecran) <= 1 for a in ap), (ap, apport_ecran))
            check(f"{mode}/{lang} T4", "EPN = ENP + CAF cumulée − apport à l'investissement − capital remboursé cumulé (Sprint 33), à chaque année affichée", lambda: all(caf[i] is not None and abs(e2[i] + caf[i] + ap[i] + cap[i] - epn[i]) <= 1 for i in range(n)), (e2, caf, ap, cap, epn))
            check(f"{mode}/{lang} T5", "libellés validés (tableau 1 total, CAF, apport, total tableau 2)", lambda: all(s in norm(t) for s, t in ((lab("pv.t1_total", lang), t1.inner_text()), (lab("pv.t2_row_caf", lang).lstrip("+ "), t2.inner_text()), (lab("pv.t2_row_apport", lang).lstrip("− "), t2.inner_text()), (lab("pv.t2_total", lang), t2.inner_text()))))
            check(f"{mode}/{lang} T6", "An.0 : valeur vénale 220 000 € affichée, plus-value latente An.0 = +20 000 € (tableau d'évolution)", lambda: vv[0] == 220000 and "+20" in norm(pg.get_by_test_id("pv-tableau-1").locator("xpath=preceding::table[1]").inner_text()).replace("\u202f", " ").replace(" ", ""))
            pg.screenshot(path=os.path.join(OUT, f"pv_{mode}_{lang}.png"), full_page=True)
            LOGS[f"{mode}/{lang}"] = list(S.logs); S.close()
    # mobile
    S = Sess(p, PORT, PROJ, vw=390, vh=800); S.tab(["Plus-value"])
    check("M1", "mobile 390 px : aucun débordement horizontal de la page", lambda: S.pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
    check("M2", "mobile : les deux tableaux défilent dans leur conteneur", lambda: S.pg.evaluate("[...document.querySelectorAll('[data-testid=pv-tableau-1],[data-testid=pv-tableau-2]')].every(s=>s.querySelector('div[style*=overflow-x]'))"))
    S.pg.screenshot(path=os.path.join(OUT, "pv_mobile.png"), full_page=True); LOGS["mobile"] = list(S.logs); S.close()
errs = {k: [l for l in v if l[0] in ("error", "pageerror")] for k, v in LOGS.items()}
check("C1", "console navigateur : aucune erreur (error / pageerror) sur toutes les sessions", lambda: all(not v for v in errs.values()), errs)
json.dump({"resultats": RES, "console": {k: v for k, v in LOGS.items()}}, open(os.path.join(OUT, "resultats_recette_pv.json"), "w"), ensure_ascii=False, indent=1)
print(f"\n{sum(r['ok'] for r in RES)}/{len(RES)} PASS")
