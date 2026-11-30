# Sprint 33 — recette navigateur (Chromium headless / Playwright). Usage : python3 recette33.py <port> <dossier_sortie>
# Les relations sont vérifiées sur les valeurs AFFICHÉES (aucun recalcul du moteur).
import sys, os, re, json
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "sprint30"))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from common30 import check, RES, Sess, JS_TABLES, norm, num
from playwright.sync_api import sync_playwright
PORT, OUT = int(sys.argv[1]), sys.argv[2]; os.makedirs(OUT, exist_ok=True)
PRET = {"id":"p1","label":"Prêt 1","montant_emprunt":"180000","duree_emprunt":"20","taux_emprunt":"3.5","taux_adi":"0","frais_caution":"2000","frais_dossier":"1000"}
def bien(vv): return {"nom":"Recette S33","type_bien":"T2","annee_achat":"2026","annee_exploitation":"2026","prix_achat":"200000","frais_notaire":"15000","travaux_acquisition":"5000","frais_agence":"8000","valeur_venale_acquisition":vv,"duree_amortissement":25,"prets":[PRET]}
def hyp(t): return {"taux_actualisation":4,"taux_is":15,"taux_is_seuil":42500,"taux_revalorisation":t}
def proj(vv,t): return {"id":"s33p","mode":"simulation","bien":bien(vv),"annees":{},"hypotheses":hyp(t),"createdAt":"2026-01-01T00:00:00.000Z",
  "simHypotheses":{"duree_projection":5,"loyer_initial":"1000","revalorisation_loyer":1,"taux_vacance":0,"charges_pct_loyers":30,"travaux_annuels":"","dotation_amort":"","interets_annee1":"","capital_annee1":"","taux_is":15,"taux_is_seuil":42500}}
AN = lambda: {"loyers_hc":"12000","charges_encaissees":"","autres_produits":"","charges_copro":"800","travaux":"","assurance_pno":"150","honoraires_gerance":"700","gli":"250","taxe_fonciere":"900","dotation_amortissement":"5000","interets_emprunt":"6000","adi":"","capital_rembourse_saisi":"","is":""}
def retro(vv,t): return {"id":"s33r","mode":"analyse","bien":bien(vv),"annees":{str(i+1):AN() for i in range(4)},"hypotheses":hyp(t),"createdAt":"2026-01-01T00:00:00.000Z"}
JSX = open(os.path.join(os.path.dirname(__file__), "..", "..", "src", "Return-v3_57.jsx"), encoding="utf-8").read()
def lab(key, lang):
    m = re.search(r'"%s":\s*\{ *fr:"((?:[^"\\]|\\.)*)", *en:"((?:[^"\\]|\\.)*)"' % re.escape(key), JSX); return m.group(1 if lang == "fr" else 2).replace("\\'", "'")
LOGS = {}
def close(a, b, tol=1.5): return a is not None and b is not None and abs(a - b) <= tol
with sync_playwright() as p:
    for tag, mk in (("proj", proj), ("retro", retro)):
        for lang in ("fr", "en"):
            for cas, vv, t in (("valorisation", "220000", 2), ("devalorisation", "190000", -3)):
                key = f"{tag}/{lang}/{cas}"
                S = Sess(p, PORT, mk(vv, t), lang=lang); pg = S.pg
                S.tab(["Plus-value", "Capital gain"])
                # tableau d'évolution (premier tableau) : lignes cumulée et annuelle
                pg.evaluate("document.querySelector('[data-testid=pv-row-pv-annuelle]').closest('table').setAttribute('data-recette','evo')")
                E = pg.evaluate(JS_TABLES, "table[data-recette=evo]")[0]
                T1 = pg.evaluate(JS_TABLES, "[data-testid=pv-tableau-1] table")[0]; T2 = pg.evaluate(JS_TABLES, "[data-testid=pv-tableau-2] table")[0]
                def ligne(T, debut):
                    nz = lambda t: t.lower().replace("−", "-").lstrip("+- –").strip()
                    for r in T:
                        if nz(r[0]).startswith(nz(debut)): return [num(x) for x in r[1:]]
                    return None
                vvv = ligne(E, lab("pv.row_valeur_venale", lang)) if False else [num(x) for x in T1[1][1:]]
                cum = ligne(E, lab("pv.pv_latente_cumulee", lang)); ann = ligne(E, lab("pv.pv_latente_annuelle", lang))
                n = len(vvv)
                check(f"{key} L1", "libellé « cumulée » (FR/EN) et ligne « annuelle » présents dans le premier tableau", lambda: cum is not None and ann is not None, (cum, ann))
                check(f"{key} L2", "An.0 : plus-value annuelle = plus-value cumulée (valeur vénale d'acquisition − prix d'achat)", lambda: close(ann[0], cum[0]) and close(cum[0], vvv[0] - 200000), (ann, cum, vvv))
                check(f"{key} L3", "An.n : plus-value annuelle = valeur vénale An.n − An.(n−1) (valeurs affichées du tableau 1)", lambda: all(close(ann[i], vvv[i] - vvv[i-1]) for i in range(1, n)), (ann, vvv))
                check(f"{key} L4", "plus-value cumulée = somme des plus-values annuelles depuis An.0, à chaque année", lambda: all(close(sum(ann[:i+1]), cum[i]) for i in range(n)), (ann, cum))
                rows2 = {r[0]: r for r in T2}
                expl = ligne(T2, lab("pv.t2_annuel_exploitation", lang)); reva = ligne(T2, lab("pv.t2_annuel_revalorisation", lang)); tot = ligne(T2, lab("pv.t2_annuel_total", lang))
                cafc = ligne(T2, lab("pv.t2_row_caf", lang)); apo = ligne(T2, lab("pv.t2_row_apport", lang)); cap = ligne(T2, lab("pv.t2_row_capital", lang)); epn = ligne(T2, lab("pv.t2_total", lang)); enp = [num(x) for x in T2[1][1:]]
                crd = [abs(num(x)) for x in T1[2][1:]]
                check(f"{key} A1", "bloc annuel présent (exploitation, revalorisation, total)", lambda: expl and reva and tot, (expl, reva, tot))
                check(f"{key} A2", "revalorisation du tableau 2 = plus-value latente annuelle du premier tableau", lambda: all(close(reva[i], ann[i]) for i in range(n)), (reva, ann))
                check(f"{key} A3", "enrichissement annuel total = exploitation + revalorisation, à chaque année (valeurs positives, négatives ou nulles)", lambda: all(close(tot[i], expl[i] + reva[i]) for i in range(n)), (expl, reva, tot))
                check(f"{key} A4", "exploitation annuelle = variation de la CAF cumulée affichée (An.n) ; An.0 = CAF cumulée An.0", lambda: close(expl[0], cafc[0]) and all(close(expl[i], cafc[i] - cafc[i-1]) for i in range(1, n)), (expl, cafc))
                check(f"{key} C1", "capital remboursé cumulé affiché = CRD An.0 − CRD An.n (tableau 1)", lambda: all(close(abs(cap[i] or 0), crd[0] - crd[i]) for i in range(n)), (cap, crd))
                check(f"{key} C2", "EPN = ENP + CAF cumulée − apport − capital remboursé cumulé, à chaque année", lambda: all(close(epn[i], enp[i] + cafc[i] + (apo[i] or 0) + (cap[i] or 0)) for i in range(n)), (enp, cafc, apo, cap, epn))
                check(f"{key} C3", "le remboursement du capital n'est PAS un enrichissement : variation de l'EPN d'une année à l'autre = enrichissement annuel total (écart = 0), le capital remboursé n'y entre pas", lambda: all(close(epn[i] - epn[i-1], tot[i]) for i in range(1, n)), (epn, tot))
                check(f"{key} N1", "note explicative sur le capital emprunté présente (FR/EN)", lambda: lab("pv.t2_note_capital", lang)[:40].lower() in norm(pg.get_by_test_id("pv-t2-note-capital").inner_text()).lower())
                if cas == "devalorisation":
                    check(f"{key} D1", "dévalorisation : plus-values annuelles An.1+ négatives affichées avec le signe − et totaux conservés", lambda: all(ann[i] < 0 for i in range(1, n)) and ann[0] == -10000, ann)
                pg.screenshot(path=os.path.join(OUT, f"s33_{tag}_{lang}_{cas}.png"), full_page=True)
                LOGS[key] = list(S.logs); S.close()
    S = Sess(p, PORT, proj("220000", 2), vw=390, vh=800); S.tab(["Plus-value"])
    check("M1", "mobile 390 px : aucun débordement horizontal de la page", lambda: S.pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
    check("M2", "mobile : tableaux dans un conteneur à défilement horizontal", lambda: S.pg.evaluate("[...document.querySelectorAll('[data-testid=pv-tableau-1],[data-testid=pv-tableau-2]')].every(s=>s.querySelector('div[style*=overflow-x]'))"))
    S.pg.screenshot(path=os.path.join(OUT, "s33_mobile.png"), full_page=True); LOGS["mobile"] = list(S.logs); S.close()
errs = {k: [l for l in v if l[0] in ("error", "pageerror")] for k, v in LOGS.items()}
check("K1", "console navigateur : aucune erreur (error / pageerror) sur toutes les sessions", lambda: all(not v for v in errs.values()), errs)
json.dump({"resultats": RES, "console": LOGS}, open(os.path.join(OUT, "resultats_recette33.json"), "w"), ensure_ascii=False, indent=1)
print(f"\n{sum(r['ok'] for r in RES)}/{len(RES)} PASS")
