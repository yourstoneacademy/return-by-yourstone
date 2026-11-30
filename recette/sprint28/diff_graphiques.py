# Sprint 28 — non-régression de l'onglet Graphiques : différences de texte Sprint 27 (réf.) ↔ Sprint 28. Usage : python3 diff_graphiques.py <port_s28> <port_s27> <sortie.txt>
import sys, os, difflib, re, copy
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from lib2 import LEGACY
from playwright.sync_api import sync_playwright
A,B,OUT=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]
E=copy.deepcopy(LEGACY); E["simHypotheses"]["duree_projection"]=20
def texte(p,port):
    b=p.chromium.launch(); pg=b.new_context(viewport={"width":1920,"height":1080}).new_page(); pg.goto(f"http://127.0.0.1:{port}/")
    pg.evaluate("""([es,a])=>{localStorage.clear();localStorage.setItem('sl_biens_v1',JSON.stringify(es));localStorage.setItem('sl_actif_v1',JSON.stringify(a));localStorage.setItem('sl_onboarding_done_v1','true');localStorage.setItem('sl_tour_done_v1','true');localStorage.setItem('ys-locale','fr');}""",[[E],E["id"]])
    pg.reload(); pg.wait_for_timeout(1400); pg.get_by_text("Graphiques",exact=True).first.click(); pg.wait_for_timeout(1000)
    t=pg.evaluate("document.body.innerText"); b.close()
    return [re.sub(r"\d{2}:\d{2}","hh:mm",l.strip()) for l in t.split("\n") if l.strip()]
with sync_playwright() as p:
    n=texte(p,A); r=texte(p,B)
d=[l for l in difflib.unified_diff(r,n,"sprint27","sprint28",lineterm="",n=0) if not l.startswith("@@")]
open(OUT,"w",encoding="utf8").write("\n".join(d)); print(len(d),"lignes de différence"); print("\n".join(d)[:1800])
