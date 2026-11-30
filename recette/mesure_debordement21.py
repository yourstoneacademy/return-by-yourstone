# Sprint 21 — mesure du débordement horizontal (scrollWidth) et capture des écrans.
# Usage : python3 mesure_debordement21.py <port Vite> <avant|apres> <dossier captures> <largeur CSS> [écrans séparés par des virgules]
import json, re, copy, sys, os, datetime
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib2 import *
# Mesure du débordement horizontal : état (avant|apres), port Vite, dossier de captures.
PORT = int(sys.argv[1]); TAG = sys.argv[2]; OUTDIR = sys.argv[3]; VPS_ARG = [int(x) for x in sys.argv[4].split(",")]; ONLY = sys.argv[5].split(",") if len(sys.argv) > 5 else None
os.makedirs(OUTDIR, exist_ok=True)
VPS = VPS_ARG
JS = """() => {
  const vw = document.documentElement.clientWidth;
  const clipped = (el) => { let p = el.parentElement; while (p && p !== document.body && p !== document.documentElement) {
      const cs = getComputedStyle(p); if (cs.overflowX !== 'visible' && p.getBoundingClientRect().right <= vw + 1) return true; p = p.parentElement; } return false; };
  const off = [];
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') continue;
    const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue;
    if (r.right > vw + 1 && !clipped(el)) off.push(el);
  }
  const roots = off.filter(el => !off.includes(el.parentElement));
  const desc = (el) => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return { tag: el.tagName.toLowerCase(), testid: el.getAttribute('data-testid') || '', cls: (el.className && el.className.toString().slice(0, 40)) || '', width: Math.round(r.width), right: Math.round(r.right),
             minWidth: cs.minWidth, cssWidth: el.style.width || '', display: cs.display, text: (el.innerText || '').trim().slice(0, 40).replace(/\\n/g, ' ') }; };
  return { vw, docScroll: document.documentElement.scrollWidth, bodyScroll: document.body.scrollWidth, nOff: off.length, roots: roots.slice(0, 6).map(desc) };
}"""
def etude(eid, nom, is_val, capital=None):
    e = copy.deepcopy(RETRO_REEL); e["id"] = eid; e["bien"]["nom"] = nom
    for k in ("1", "2", "3"): e["annees"][k]["is"] = ""
    e["annees"]["1"]["is"] = is_val
    return e
A, B, C = etude("etA", "Bien A", "150"), etude("etB", "Bien B", "abc"), etude("etC", "Bien C", "")
RES = []
def go(S, vw):
    S.page.set_viewport_size({"width": vw, "height": 844}); S.page.reload(); S.page.wait_for_timeout(1400)
def snap(S, nom, vw):
    m = S.page.evaluate(JS); m["ecran"] = nom
    S.page.screenshot(path=f"{OUTDIR}/{TAG}-{nom}-{vw}.png"); m["vw"] = vw; RES.append(m)
    flag = "DÉBORDE" if m["docScroll"] > vw + 1 else "ok"
    print(f"  [{flag}] {nom} @ {vw}px : scrollWidth={m['docScroll']} (écart {m['docScroll']-vw}) hors-écran={m['nOff']}", flush=True)
    return m
def safe(f, nom):
    try: f()
    except Exception as ex: print(f"   (non atteint : {nom} — {str(ex)[:90]})", flush=True)
SCREENS = []
def screen(name, entries, actif, steps):
    SCREENS.append((name, entries, actif, steps))
def tab(S, l): S.tab(l)
def chip1(S):
    c = S.page.get_by_text(re.compile(r"^An\.1\b")).first
    try: c.click(timeout=3000)
    except Exception: c.evaluate("e=>e.click()")
    S.page.wait_for_timeout(500)
def btn(S, name):
    b = S.page.get_by_role("button", name=name, exact=True).first
    try: b.click(timeout=2000)
    except Exception:
        S.page.get_by_role("button", name=re.compile("Ouvrir le menu")).first.click(); S.page.wait_for_timeout(500)
        S.page.get_by_role("button", name=name, exact=True).first.click(timeout=4000)
    S.page.wait_for_timeout(500)
    try: S.page.get_by_role("button", name=re.compile("Fermer le menu")).first.click(timeout=800); S.page.wait_for_timeout(400)
    except Exception: pass

screen("dashboard-vide", [], None, lambda S: None)
screen("bureau", [A, B, C], None, lambda S: btn(S, "Bureau"))
screen("portefeuille", [A, B, C], None, lambda S: btn(S, "Portefeuille"))
screen("comparaison", [A, B, C], None, lambda S: (btn(S, "Bureau"), S.page.get_by_role("button", name=re.compile("compar", re.I)).first.click(timeout=4000), S.page.wait_for_timeout(700)))
for lab, slug in [("Bien", "bien"), ("Comptabilité", "comptabilite"), ("Performance", "performance"), ("Flux de trésorerie", "flux"), ("Plus-value", "plusvalue"), ("Indicateurs financiers", "indicateurs"), ("Graphiques", "graphiques"), ("Synthèse IA", "synthese")]:
    screen("etude-" + slug, [A], "etA", (lambda l: (lambda S: (tab(S, l), chip1(S) if l == "Comptabilité" else None)))(lab))
screen("etude-bloquee-performance", [B], "etB", lambda S: tab(S, "Performance"))
screen("etude-bloquee-comptabilite", [B], "etB", lambda S: (tab(S, "Comptabilité"), chip1(S)))
screen("projection-performance", [LEGACY], "legacy1", lambda S: tab(S, "Performance"))

with sync_playwright() as p:
    for vw in VPS:
        print(f"== viewport {vw}px ({TAG}) ==", flush=True)
        for name, entries, actif, steps in SCREENS:
            if ONLY and name not in ONLY: continue
            S = Sess(p, PORT, entries, actif)
            try:
                go(S, vw); safe(lambda: steps(S), name); snap(S, name, vw)
            except Exception as ex: print(f"   (échec {name}@{vw} : {str(ex)[:100]})", flush=True)
            finally: S.close()
json.dump({"tag": TAG, "date": datetime.datetime.now().isoformat(timespec="seconds"), "mesures": RES}, open(f"{OUTDIR}/mesures-{TAG}-{'_'.join(map(str,VPS))}{'-partiel' if ONLY else ''}.json", "w"), ensure_ascii=False, indent=1)
