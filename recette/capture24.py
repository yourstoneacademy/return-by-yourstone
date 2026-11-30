import json, re, copy, sys, os, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib2 import *
from mesure22 import etude
# Sprint 24 — captures avant/après de la vue Comptabilité (navigation entre années).
# Usage : python3 capture24.py <port Vite> <avant|apres> <dossier de sortie> <largeur CSS> <fr|en>
PORT, TAG, OUT, VW, LANG = int(sys.argv[1]), sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5]; os.makedirs(OUT, exist_ok=True)
ONGLET = {"fr": "Comptabilité", "en": "Accounting"}[LANG]
ADD = "xpath=//button[starts-with(normalize-space(.),'+')]"
def start(p):
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": VW, "height": 844}); page = ctx.new_page(); page.set_default_timeout(8000)
    page.goto(f"http://127.0.0.1:{PORT}/")
    page.evaluate("""([es,a,l])=>{localStorage.clear();localStorage.setItem('sl_biens_v1',JSON.stringify(es));localStorage.setItem('sl_actif_v1',JSON.stringify(a));localStorage.setItem('sl_onboarding_done_v1','true');localStorage.setItem('sl_tour_done_v1','true');localStorage.setItem('ys-locale',l);}""", [[etude("etA", "Bien A")], "etA", LANG])
    page.reload(); page.wait_for_timeout(1500)
    page.get_by_text(re.compile(r"^\s*" + ONGLET)).first.click(); page.wait_for_timeout(700)
    return b, page
def shot(page, nom): page.screenshot(path=f"{OUT}/{TAG}-{nom}-{LANG}-{VW}.png")
with sync_playwright() as p:
    for etat in ("repos", "selection", "confirmation", "fleche-droite", "focus-clavier"):
        b, page = start(p)
        chip2 = page.get_by_text(re.compile(r"^An\.2 · \d{4}")).first
        if etat == "selection": chip2.click(); page.wait_for_timeout(300)
        elif etat == "confirmation": chip2.click(); page.wait_for_timeout(200); page.locator("button:has-text('✕')").nth(1).click(); page.wait_for_timeout(300)
        elif etat == "fleche-droite": page.evaluate("document.activeElement&&document.activeElement.blur&&document.activeElement.blur()"); page.keyboard.press("ArrowRight"); page.wait_for_timeout(300)
        elif etat == "focus-clavier":
            chip2.click(); page.wait_for_timeout(200); page.locator(ADD).locator("xpath=..").locator("> button").nth(1).focus(); page.keyboard.press("Tab"); page.wait_for_timeout(300)
        shot(page, etat); b.close()
print(f"[{TAG}] {LANG} @{VW}px : 5 captures")
