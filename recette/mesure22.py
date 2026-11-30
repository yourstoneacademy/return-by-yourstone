import json, re, copy, sys, os, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib2 import *
# Sprint 22 — mesures et captures des deux vues concernées (Comptabilité : bande des années ; Projection : carte « Démarrage guidé »).
# Usage : python3 mesure22.py <port Vite> <avant|apres> <dossier de sortie> <largeur CSS>
JS_A = """() => {
  const add = [...document.querySelectorAll('button')].find(b => /^\\+\\s*\\d{4}$/.test(b.innerText.trim()));
  if (!add) return {err:'bouton + année introuvable'};
  const strip = add.previousElementSibling, row = add.parentElement;
  const R = e => { const r = e.getBoundingClientRect(); return {l:Math.round(r.left), r:Math.round(r.right), w:Math.round(r.width), t:Math.round(r.top), b:Math.round(r.bottom)}; };
  const sr = strip.getBoundingClientRect(), ar = add.getBoundingClientRect();
  const chips = [...strip.children].map(c => c.firstElementChild || c);
  return { viewport: document.documentElement.clientWidth, docScroll: document.documentElement.scrollWidth, strip: R(strip), stripScroll: strip.scrollWidth, stripClient: strip.clientWidth, add: R(add),
           addIntersectsStrip: !(ar.right <= sr.left || ar.left >= sr.right || ar.bottom <= sr.top || ar.top >= sr.bottom),
           chips: chips.map(c => ({...R(c), txt: c.innerText.trim().split('\\n')[0]})), rowWrap: getComputedStyle(row).flexWrap };
}"""
JS_B = """() => {
  const title = [...document.querySelectorAll('div')].find(d => d.children.length === 0 && /^(Démarrage guidé|Guided setup)$/.test(d.innerText.trim()));
  if (!title) return {err:'carte introuvable'};
  let card = title.parentElement; while (card && getComputedStyle(card).borderTopWidth !== '3px') card = card.parentElement;
  const cr = card.getBoundingClientRect(), vw = document.documentElement.clientWidth;
  const past = [...card.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width>0 && (r.right > cr.right + 0.5 || r.left < cr.left - 0.5); })
                   .map(e => ({tag: e.tagName.toLowerCase(), right: Math.round(e.getBoundingClientRect().right), txt: (e.innerText||'').trim().slice(0,22)}));
  const btn = [...card.querySelectorAll('button')].find(b => /Réduire|Collapse/.test(b.innerText));
  return { viewport: vw, docScroll: document.documentElement.scrollWidth, card: {l: Math.round(cr.left), r: Math.round(cr.right), w: Math.round(cr.width)}, cardInViewport: cr.left >= 0 && cr.right <= vw + 0.5,
           pastCardEdges: past.slice(0, 8), nPast: past.length, reduireVisible: !!btn && btn.getBoundingClientRect().right <= cr.right + 0.5, steps: card.children.length };
}"""
def etude(eid, nom):
    e = copy.deepcopy(RETRO_REEL); e["id"] = eid; e["bien"]["nom"] = nom; return e
if __name__ == "__main__":
    PORT, TAG, OUT, VW = int(sys.argv[1]), sys.argv[2], sys.argv[3], int(sys.argv[4]); os.makedirs(OUT, exist_ok=True); RES = []
    with sync_playwright() as p:
        for lang in ("fr", "en"):
            for ecran, entries, actif, onglet, js in (("comptabilite", [etude("etA", "Bien A")], "etA", "Comptabilité", JS_A), ("projection", [LEGACY], "legacy1", "Performance", JS_B)):
                S = Sess(p, PORT, entries, actif); S.page.set_viewport_size({"width": VW, "height": 844})
                if lang == "en": S.page.evaluate("localStorage.setItem('ys-locale','en')")
                S.page.reload(); S.page.wait_for_timeout(1300)
                tabname = {"Comptabilité": "Accounting", "Performance": "Performance"}[onglet] if lang == "en" else onglet
                try: S.tab(tabname)
                except Exception: S.tab(onglet)
                S.page.wait_for_timeout(600)
                m = S.page.evaluate(js); m.update({"ecran": ecran, "langue": lang, "vw": VW})
                suffix = "" if lang == "fr" else "-en"
                S.page.screenshot(path=f"{OUT}/{TAG}-{ecran}{suffix}-{VW}.png"); RES.append(m); S.close()
                print(f"[{TAG}] {ecran} {lang} @{VW}px : " + (m.get('err') or json.dumps({k: m[k] for k in m if k in ('stripClient','addIntersectsStrip','cardInViewport','nPast','reduireVisible','docScroll')})), flush=True)
    json.dump({"tag": TAG, "date": datetime.datetime.now().isoformat(timespec="seconds"), "mesures": RES}, open(f"{OUT}/mesures-{TAG}-{VW}.json", "w"), ensure_ascii=False, indent=1)
