# Sprint 28 — largeur naturelle du tableau 1 (An.0 + 20 ans + Δ YoY) selon l'ordre de grandeur des montants. Usage : python3 mesure_densite.py <port> <sortie.json>
import sys, os, json, copy
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from lib2 import LEGACY
from playwright.sync_api import sync_playwright
PORT=int(sys.argv[1]); OUT=sys.argv[2]
def mk(nom,prix,loyer):
    e=copy.deepcopy(LEGACY); e["id"]=nom; e["bien"]["prix_achat"]=prix; e["simHypotheses"].update({"duree_projection":20,"loyer_initial":loyer}); return e
DS=[("petits montants (loyer 600 €/mois)",mk("a","100000","600")),("montants élevés (650 k€, loyer 4 200 €/mois)",mk("b","650000","4200")),("montants très élevés (2 M€, loyer 12 000 €/mois)",mk("c","2000000","12000"))]
R=[]
with sync_playwright() as p:
    for nom,e in DS:
        b=p.chromium.launch(); pg=b.new_context(viewport={"width":1920,"height":1080}).new_page(); pg.set_default_timeout(7000)
        pg.goto(f"http://127.0.0.1:{PORT}/")
        pg.evaluate("""([es,a])=>{localStorage.clear();localStorage.setItem('sl_biens_v1',JSON.stringify(es));localStorage.setItem('sl_actif_v1',JSON.stringify(a));localStorage.setItem('sl_onboarding_done_v1','true');localStorage.setItem('sl_tour_done_v1','true');}""",[[e],e["id"]])
        pg.reload(); pg.wait_for_timeout(1400); pg.get_by_text("Performance",exact=True).first.click(); pg.wait_for_timeout(700)
        pg.get_by_test_id("perf-view-detail").click(); pg.wait_for_timeout(600)
        r=pg.evaluate("""()=>{const w=document.querySelector('[data-testid=perf-table-cdr-wrap]');const t=w.querySelector('table');const old=t.style.width;t.style.width='auto';const nat=Math.round(t.getBoundingClientRect().width);t.style.width=old;
           const cells=[...t.tBodies[0].rows[5].cells].map(c=>c.innerText);return {largeur_naturelle:nat,largeur_disponible:w.clientWidth,exemple_ligne_EBE:cells.slice(0,4).concat(['…'],cells.slice(-3))}}""")
        r["jeu"]=nom; r["tient_sans_defilement"]=r["largeur_naturelle"]<=r["largeur_disponible"]; R.append(r); b.close(); print(r)
json.dump(R,open(OUT,"w"),ensure_ascii=False,indent=1)
