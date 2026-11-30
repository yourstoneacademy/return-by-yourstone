import sys, os, re, copy
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from playwright.sync_api import sync_playwright
from lib2 import Sess, LEGACY
port = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
OUT = sys.argv[2] if len(sys.argv) > 2 else "recette/sprint41/captures"
PRETS = [{"id":"p1","label":"Prêt principal","montant_emprunt":"150000","duree_emprunt":"20","taux_emprunt":"3.5","taux_adi":"0.3","frais_caution":"1800","frais_dossier":"900"},
         {"id":"p2","label":"Prêt travaux","montant_emprunt":"40000","duree_emprunt":"10","taux_emprunt":"2","taux_adi":"0","frais_caution":"400","frais_dossier":"300"}]
e = copy.deepcopy(LEGACY); e["id"] = "sc41"
e["bien"].update({"nom":"Scénario 41","prix_achat":"200000","frais_notaire":"15000","travaux_acquisition":"5000","frais_agence":"8000","valeur_mobilier":"3000","valeur_venale_acquisition":"205000","surface":"42","adresse":"1 rue Test","prets":PRETS})
with sync_playwright() as p:
    for nom, vp, mobile in [("desktop", (1400, 3300), False), ("mobile", (390, 5200), True)]:
        S = Sess(p, port, [e], "sc41", mobile=mobile); pg = S.page
        pg.set_viewport_size({"width": vp[0], "height": 1000}); pg.wait_for_timeout(300)
        S.tab("Bien & Financement"); pg.wait_for_timeout(400)
        pg.set_viewport_size({"width": vp[0], "height": 1000 if nom=="desktop" else 1500}); pg.wait_for_timeout(300)
        pg.get_by_test_id("bien-synthese").scroll_into_view_if_needed()
        pg.screenshot(path=f"{OUT}/synthese_{nom}.png")
        pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(400)
        pg.set_viewport_size({"width": vp[0], "height": vp[1]}); pg.wait_for_timeout(500)
        pg.screenshot(path=f"{OUT}/detail_{nom}.png")
        S.close()
