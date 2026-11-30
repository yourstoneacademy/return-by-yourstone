# Sprint 29 — captures réelles avant (Sprint 28, port <avant>) / après (Sprint 29, port <apres>).
# Usage : python3 captures29.py <port_avant> <port_apres> <dossier_sortie> <dossier_exemples_html>
# « avant » : mêmes écrans sur la livraison Sprint 28 (sans bouton) ; « après » : bouton « Exporter HTML » + documents exportés.
import sys, os, copy, glob, subprocess
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from lib2 import LEGACY, RETRO_REEL
from playwright.sync_api import sync_playwright
AV, AP, OUT, EX = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3], sys.argv[4]
os.makedirs(OUT, exist_ok=True)
E20 = copy.deepcopy(LEGACY); E20["simHypotheses"] = {**E20.get("simHypotheses", {}), "duree_projection": 20, "loyer_initial": "900"}; E20["id"] = "e20"
RB = copy.deepcopy(RETRO_REEL); RB["id"] = "rbloq"; RB["bien"]["nom"] = "Retro bloque"
for k in ("1", "2", "3"): RB["annees"][k]["is"] = ""
RB["annees"]["1"]["is"] = "abc"
def sess(p, port, e, vw, vh, lang="fr"):
    b = p.chromium.launch(); pg = b.new_context(viewport={"width": vw, "height": vh}).new_page(); pg.set_default_timeout(8000)
    pg.goto(f"http://127.0.0.1:{port}/")
    pg.evaluate("""([es,a,l])=>{localStorage.clear();localStorage.setItem('sl_biens_v1',JSON.stringify(es));localStorage.setItem('sl_actif_v1',JSON.stringify(a));localStorage.setItem('sl_onboarding_done_v1','true');localStorage.setItem('sl_tour_done_v1','true');localStorage.setItem('ys-locale',l);}""", [[e], e["id"], lang])
    pg.reload(); pg.wait_for_timeout(1500); return b, pg
def go(pg, label):
    loc = pg.get_by_role("button", name=label, exact=True)
    if loc.count() == 0: loc = pg.get_by_text(label, exact=True)
    try: loc.first.click(timeout=3000)
    except Exception:
        pg.get_by_role("button", name="Ouvrir le menu").first.click(); pg.wait_for_timeout(400); loc.first.click(timeout=3000)
    pg.wait_for_timeout(800)
    try: pg.get_by_role("button", name="Fermer le menu").first.click(timeout=600); pg.wait_for_timeout(300)
    except Exception: pass
with sync_playwright() as p:
    for tag, port in (("avant", AV), ("apres", AP)):
        for nom, e, vw, vh, lang, lab in (("perf-fr-1920", E20, 1920, 1080, "fr", "Performance"), ("perf-fr-390", E20, 390, 844, "fr", "Performance"),
                                           ("perf-fr-320", E20, 320, 640, "fr", "Performance"), ("perf-en-1365", E20, 1365, 900, "en", "Performance"),
                                           ("flux-fr-1024", E20, 1024, 768, "fr", "Flux de trésorerie")):
            b, pg = sess(p, port, e, vw, vh, lang)
            if lang == "en": lab = {"Performance": "Performance", "Flux de trésorerie": "Cash flow"}.get(lab, lab)
            go(pg, lab); pg.screenshot(path=f"{OUT}/{tag}-{nom}.png"); b.close()
    b, pg = sess(p, AP, RB, 1920, 1080); go(pg, "Performance"); pg.screenshot(path=f"{OUT}/apres-bouton-desactive-calcul-bloque-fr-1920.png"); b.close()
    # Documents exportés ouverts hors application (écran) + pages PDF
    b = p.chromium.launch()
    for src, nom in (("extrait-perf.html", "document-performance-synthese"), ("extrait-perf-detail.html", "document-performance-detail-comptable"), ("extrait-graphiques.html", "document-graphiques"), ("extrait-flux.html", "document-flux")):
        f = os.path.join(EX, src)
        if not os.path.exists(f): print("absent", f); continue
        pg = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); pg.goto("file://" + os.path.abspath(f)); pg.wait_for_timeout(400)
        pg.screenshot(path=f"{OUT}/apres-{nom}-ecran.png", full_page=True)
    b.close()
for pdf, nom, pages in (("extrait-perf-detail.pdf", "pdf-performance-detail-comptable", (2, 3)), ("extrait-flux.pdf", "pdf-flux", (2, 3)), ("extrait-graphiques.pdf", "pdf-graphiques", (2, 4))):
    f = os.path.join(EX, pdf)
    if os.path.exists(f):
        for pg_ in pages: subprocess.run(["pdftoppm", "-r", "80", "-f", str(pg_), "-l", str(pg_), "-png", f, f"{OUT}/apres-{nom}-p{pg_}"], stderr=subprocess.DEVNULL)
print(sorted(os.listdir(OUT)))
