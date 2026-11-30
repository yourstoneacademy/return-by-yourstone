# Sprint 28 — captures « AVANT » (Sprint 27) pour comparaison. Usage : python3 captures_avant.py <port Sprint 27> <dossier>
import sys, os, json
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from lib2 import LEGACY
from playwright.sync_api import sync_playwright
PORT=int(sys.argv[1]); OUT=sys.argv[2]; os.makedirs(OUT,exist_ok=True)
import copy
E=copy.deepcopy(LEGACY); E["simHypotheses"]["duree_projection"]=20
M={}
def start(p,vw,vh,lang):
    b=p.chromium.launch(); pg=b.new_context(viewport={"width":vw,"height":vh}).new_page(); pg.set_default_timeout(7000)
    pg.goto(f"http://127.0.0.1:{PORT}/")
    pg.evaluate("""([es,a,l])=>{localStorage.clear();localStorage.setItem('sl_biens_v1',JSON.stringify(es));localStorage.setItem('sl_actif_v1',JSON.stringify(a));localStorage.setItem('sl_onboarding_done_v1','true');localStorage.setItem('sl_tour_done_v1','true');localStorage.setItem('ys-locale',l);}""",[[E],E["id"],lang])
    pg.reload(); pg.wait_for_timeout(1400); return b,pg
def tab(pg,labs):
    for l in labs:
        loc=pg.get_by_text(l,exact=True)
        if loc.count(): loc.first.click(); pg.wait_for_timeout(700); return
with sync_playwright() as p:
    for lang in ("fr","en"):
        b,pg=start(p,1920,1080,lang); tab(pg,["Performance"]); pg.screenshot(path=f"{OUT}/avant-synthese-{lang}-1920.png")
        pg.evaluate("document.querySelector('[data-testid=perf-courbe]').scrollIntoView()"); pg.wait_for_timeout(300); pg.screenshot(path=f"{OUT}/avant-synthese-graphique-{lang}-1920.png")
        pg.get_by_test_id("perf-view-detail").click(); pg.wait_for_timeout(500); pg.screenshot(path=f"{OUT}/avant-detail-20ans-{lang}-1920.png")
        if lang=="fr":
            M["1920"]=pg.evaluate("""()=>{const x=document.querySelector('[data-testid=perf-detail] table').parentElement;return {largeur_tableau:Math.round(x.scrollWidth),largeur_visible:x.clientWidth}}""")
            tab(pg,["Graphiques"]); pg.evaluate("window.scrollTo(0,0)"); pg.wait_for_timeout(200)
            pg.screenshot(path=f"{OUT}/avant-graphiques-fr-1920.png")
        b.close()
    for (w,h) in ((1365,900),(1024,768),(390,844),(320,640)):
        b,pg=start(p,w,h,"fr"); tab(pg,["Performance"]); pg.get_by_test_id("perf-view-detail").click(); pg.wait_for_timeout(500)
        M[str(w)]=pg.evaluate("""()=>{const x=document.querySelector('[data-testid=perf-detail] table').parentElement;return {largeur_tableau:Math.round(x.scrollWidth),largeur_visible:x.clientWidth}}""")
        pg.screenshot(path=f"{OUT}/avant-detail-fr-{w}.png"); b.close()
json.dump(M,open(f"{OUT}/mesures-avant.json","w"),indent=1); print(M)
