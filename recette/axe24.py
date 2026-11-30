import json, re, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib2 import *
from mesure22 import etude
# Sprint 24 — contrôle d'accessibilité automatisé COMPLÉMENTAIRE (axe-core, injecté depuis un paquet npm téléchargé hors projet ; aucune dépendance ajoutée).
# Usage : python3 axe24.py <port Vite> <étiquette> <chemin axe.min.js> <sortie.json> [fr|en]
PORT, TAG, AXE, OUT = int(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4]; LANG = sys.argv[5] if len(sys.argv) > 5 else "fr"
ONGLET = {"fr": "Comptabilité", "en": "Accounting"}[LANG]
res = {}
with sync_playwright() as p:
    for etat in ("repos", "selection", "confirmation"):
        b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 1365, "height": 844}); page = ctx.new_page(); page.set_default_timeout(8000)
        page.goto(f"http://127.0.0.1:{PORT}/")
        page.evaluate("""([es,a,l])=>{localStorage.clear();localStorage.setItem('sl_biens_v1',JSON.stringify(es));localStorage.setItem('sl_actif_v1',JSON.stringify(a));localStorage.setItem('sl_onboarding_done_v1','true');localStorage.setItem('sl_tour_done_v1','true');localStorage.setItem('ys-locale',l);}""", [[etude("etA", "Bien A")], "etA", LANG])
        page.reload(); page.wait_for_timeout(1500); page.get_by_text(re.compile(r"^\s*" + ONGLET)).first.click(); page.wait_for_timeout(600)
        if etat in ("selection", "confirmation"): page.get_by_text(re.compile(r"^An\.2 · \d{4}")).first.click(); page.wait_for_timeout(300)
        if etat == "confirmation": page.locator("button:has-text('✕')").nth(1).click(); page.wait_for_timeout(300)
        page.add_script_tag(path=AXE)
        r = page.evaluate("""async () => { const bande = [...document.querySelectorAll('button')].find(b => /^\\+\\s*\\d{4}$/.test(b.innerText.trim())).parentElement;
            const out = await axe.run(bande, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','best-practice'] } });
            return { violations: out.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, aide: v.help })), passes: out.passes.length, incomplete: out.incomplete.map(v => v.id) }; }""")
        res[etat] = r; b.close()
json.dump({"etiquette": TAG, "langue": LANG, "portee": "rangée de navigation entre années (‹ › pastilles ✕ + année)", "axe-core": "4.10.2", "resultats": res}, open(OUT, "w"), ensure_ascii=False, indent=1)
for etat, r in res.items(): print(TAG, LANG, etat, "violations :", [(v["id"], v["nodes"]) for v in r["violations"]] or "aucune", "| règles réussies :", r["passes"])
