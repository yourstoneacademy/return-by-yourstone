import sys, re, json
import os; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from playwright.sync_api import sync_playwright
import lib2
from lib2 import Sess, LEGACY, RETRO_REEL as RETRO
OUT = sys.argv[2] if len(sys.argv) > 2 else "captures"
port = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
res = []
def check(n, c): res.append((n, bool(c))); print(("OK  " if c else "KO  ") + n)
num = lambda s: float(re.sub(r"[^\d,\-−]", "", s).replace("−", "-").replace(",", "."))
with sync_playwright() as p:
    for nom, vp, entries, actif in [("desktop", None, [LEGACY], "legacy1"), ("mobile", True, [LEGACY], "legacy1"), ("retro", None, [RETRO], RETRO["id"])]:
        S = Sess(p, port, entries, actif, mobile=(vp is True)); pg = S.page
        if nom == "mobile": pass
        S.tab("Synthèse"); pg.wait_for_timeout(500)
        check(f"[{nom}] page Synthèse affichée", pg.get_by_test_id("synthese-resultats").count() == 1)
        rows = pg.get_by_test_id("synthese-table").locator("tbody tr")
        check(f"[{nom}] 5 lignes", rows.count() == 5)
        check(f"[{nom}] ordre/libellés", [r.locator("td").first.inner_text().strip() for r in rows.all()] == ["CAF cumulée", "Plus-value latente cumulée", "Enrichissement brut cumulé", "Impôt lié à la revente", "Enrichissement net généré"])
        check(f"[{nom}] aucun graphique/sélecteur/KPI", pg.get_by_test_id("synthese-resultats").locator("svg[role=img], select").count() == 0)
        v = {k: pg.get_by_test_id(f"synthese-val-{k}").inner_text() for k in ["caf", "pv", "brut", "impot", "net"]}
        print(v)
        f = {k: num(x) for k, x in v.items()}
        check(f"[{nom}] brut = CAF + PV", abs(f["brut"] - (f["caf"] + f["pv"])) <= 1)
        check(f"[{nom}] net = brut − impôt", abs(f["net"] - (f["brut"] - f["impot"])) <= 1)
        pg.screenshot(path=f"{OUT}/synthese_{nom}.png", full_page=True)
        if nom == "mobile":
            check("[mobile] pas de débordement horizontal", pg.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
        # cohérence avec Plus-value → Détail comptable (dernière colonne)
        S.tab("Plus-value"); pg.wait_for_timeout(400)
        try:
            pg.get_by_test_id("pv-view-detail").click(); pg.wait_for_timeout(500)
            last = lambda rid: pg.get_by_test_id(rid).locator("td").last.inner_text()
            pvd, imd = num(last("pv-detail-row-pv-cumulee")), abs(num(last("pv-detail-row-impot")))
            check(f"[{nom}] PV cumulée = Détail comptable ({pvd})", abs(pvd - f["pv"]) <= 1)
            check(f"[{nom}] impôt = Détail comptable ({imd})", abs(imd - f["impot"]) <= 1)
        except Exception as e:
            check(f"[{nom}] lecture du Détail comptable ({e})", False)
        errs = [l for l in S.logs if l[0] in ("error", "pageerror")]
        check(f"[{nom}] 0 erreur console", not errs)
        S.close()
    S = Sess(p, port, [LEGACY], "legacy1"); S.tab("Synthèse"); S.page.set_viewport_size({"width": 820, "height": 1180}); S.page.wait_for_timeout(300)
    check("[tablette] pas de débordement", S.page.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1")); S.page.screenshot(path=f"{OUT}/synthese_tablette.png", full_page=True); S.close()
print(sum(1 for _, c in res if c), "/", len(res))
