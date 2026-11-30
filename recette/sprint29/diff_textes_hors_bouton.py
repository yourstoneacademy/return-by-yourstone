# Sprint 29 — preuve que l'écran des six vues de résultats n'a changé QUE par le bouton « Exporter HTML ».
# Usage : python3 diff_textes_hors_bouton.py <port_sprint29> <port_sprint28>   (même racine <main> des deux côtés ; « Sauvegardé hh:mm » neutralisé)
import sys, os, copy, re
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from lib2 import RETRO_REEL
from playwright.sync_api import sync_playwright
NEW, REF = int(sys.argv[1]), int(sys.argv[2])
def etude(eid, nom, is_val):
    e = copy.deepcopy(RETRO_REEL); e["id"] = eid; e["bien"]["nom"] = nom
    for k in ("1", "2", "3"): e["annees"][k]["is"] = ""
    e["annees"]["1"]["is"] = is_val; return e
V = [etude("etA", "Bien A", "150"), etude("etC", "Bien C", "0")]
def get(p, port, lab):
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1920, "height": 1080}); pg.goto(f"http://127.0.0.1:{port}/")
    pg.evaluate("""([es,a])=>{localStorage.clear();localStorage.setItem('sl_biens_v1',JSON.stringify(es));localStorage.setItem('sl_actif_v1',JSON.stringify(a));localStorage.setItem('sl_onboarding_done_v1','true');localStorage.setItem('sl_tour_done_v1','true');localStorage.setItem('ys-locale','fr');}""", [V, "etA"])
    pg.reload(); pg.wait_for_timeout(1500); pg.get_by_text(lab, exact=True).first.click(); pg.wait_for_timeout(900)
    t = pg.evaluate("()=>{const r=document.querySelector('main')||document.body;const c=r.cloneNode(true);c.querySelectorAll('script,style').forEach(e=>e.remove());return c.textContent}")
    b.close(); return re.sub(r"\s+", " ", re.sub(r"Sauvegardé \d\d:\d\d", "", t)).strip()
with sync_playwright() as p:
    for lab in ("Performance", "Flux de trésorerie", "Plus-value", "Indicateurs financiers", "Graphiques", "Synthèse IA"):
        n = get(p, NEW, lab); r = get(p, REF, lab); n2 = re.sub(r"\s+", " ", n.replace("Exporter HTML", "")).strip()
        print(f"{lab:24s} identique hors « Exporter HTML » : {n2 == r}  (écart brut = {len(n) - len(r)} caractères)")
