import json, re, copy, sys, os, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib2 import *
from mesure22 import JS_A, JS_B, etude
# Recette — Sprint 22 : bande des années (Comptabilité) et carte « Démarrage guidé » (Projection), 320/360/390/768/1365 px, FR et EN.
# Usage : python3 recette22.py <port Vite> [largeur CSS ...]   (Chromium headless, Playwright pour Python ; toucher simulé via has_touch)
PORT = int(sys.argv[1]); VPS = [int(x) for x in sys.argv[2:]] or [320, 360, 390, 768, 1365]
OUT = {}; CONSOLE = {}
def say(s): print(s, flush=True)
def check(sc, name, cond, detail=""):
    OUT.setdefault(sc, []).append((bool(cond), name, str(detail)[:220])); say(f"  {'PASS' if cond else 'FAIL'} [{sc}] {name}" + (f" — {str(detail)[:170]}" if (detail and not cond) else "")); return bool(cond)
class TSess(Sess):                      # session avec toucher simulé (has_touch) et largeur choisie
    def __init__(self, p, port, entries, actif, vw, lang):
        self.port = port; self.logs = []; self.b = p.chromium.launch()
        self.ctx = self.b.new_context(viewport={"width": vw, "height": 844}, has_touch=True); self.page = self.ctx.new_page(); self.page.set_default_timeout(6000)
        self.page.on("console", lambda m: self.logs.append((m.type, m.text[:160])) if m.type in ("error", "warning") else None)
        self.page.on("pageerror", lambda e: self.logs.append(("pageerror", str(e)[:200])))
        self.page.goto(f"http://127.0.0.1:{port}/")
        self.page.evaluate("""([es,a,l])=>{localStorage.clear();localStorage.setItem('sl_biens_v1',JSON.stringify(es));if(a)localStorage.setItem('sl_actif_v1',JSON.stringify(a));localStorage.setItem('sl_onboarding_done_v1','true');localStorage.setItem('sl_tour_done_v1','true');localStorage.setItem('ys-locale',l);}""", [entries or [], actif, lang])
        self.page.reload(); self.page.wait_for_timeout(1500)
LAB = {"fr": {"compta": "Comptabilité", "perf": "Performance", "collapse": "Réduire", "title": "Démarrage guidé"}, "en": {"compta": "Accounting", "perf": "Performance", "collapse": "Collapse", "title": "Guided setup"}}
JS_CHIPS = """() => { const add = [...document.querySelectorAll('button')].find(b => /^\\+\\s*\\d{4}$/.test(b.innerText.trim())); const strip = add.previousElementSibling;
  return [...strip.children].map(c => { const e = c.firstElementChild; const cs = getComputedStyle(e); return {bg: cs.backgroundColor, bd: cs.borderTopColor, w: cs.fontWeight}; }); }"""
def sel_idx(S):                          # index de la pastille « active » (style différent des autres)
    ch = S.page.evaluate(JS_CHIPS); keys = [(c["bg"], c["bd"], c["w"]) for c in ch]
    for i, k in enumerate(keys):
        if keys.count(k) == 1 and len(keys) > 1: return i
    return None
BANDE = "xpath=//button[starts-with(normalize-space(.),'+')]/preceding-sibling::div[1]"   # bande des pastilles : sœur précédente du bouton « + année » (sans dépendre d'un identifiant)
def chip_loc(S, n): return S.page.locator(BANDE).locator("> div").nth(n - 1).locator("> div").first
def reachable(S, vw, n):                # pastille n entièrement atteignable : défilée dans la vue, non recouverte, cliquable (souris réelle)
    c = chip_loc(S, n); c.scroll_into_view_if_needed(); S.page.wait_for_timeout(150)
    return c.evaluate("""(e, vw) => { const r = e.getBoundingClientRect(); const s = e.parentElement.parentElement.getBoundingClientRect();
        const x = Math.min(r.left + 20, r.right - 6), y = r.top + r.height/2; const t = document.elementFromPoint(x, y);
        return r.left >= s.left - 1 && r.right <= s.right + 1 && r.left >= -0.5 && r.right <= vw + 0.5 && !!t && e.contains(t); }""", vw)

def run(p):
    for vw in VPS:
        for lang in ("fr", "en"):
            L = LAB[lang]; sc = f"{vw}px-{lang}"; say(f"== {vw} px / {lang} ==")
            # ───────────── A : Comptabilité ─────────────
            S = TSess(p, PORT, [etude("etA", "Bien A")], "etA", vw, lang); S.tab(L["compta"]); S.page.wait_for_timeout(500)
            m = S.page.evaluate(JS_A)
            check(sc, "A · aucun débordement horizontal global", m["docScroll"] <= vw + 1, m["docScroll"])
            check(sc, "A · le bouton « + année » ne recouvre pas la bande des pastilles", not m["addIntersectsStrip"])
            check(sc, "A · bouton « + année » visible et dans l'écran", 0 <= m["add"]["l"] and m["add"]["r"] <= vw + 0.5, m["add"])
            check(sc, "A · bande d'années utilisable (largeur visible ≥ 150 px sauf desktop large)", m["stripClient"] >= 150, m["stripClient"])
            n = len(m["chips"]); ok_all = True
            for k in range(1, n + 1):
                r = reachable(S, vw, k); ok_all &= r
                if not r: check(sc, f"A · pastille An.{k} atteignable et non recouverte", False)
                else:
                    chip_loc(S, k).click(); S.page.wait_for_timeout(250)
                    if sel_idx(S) != k - 1: ok_all = False; check(sc, f"A · clic souris sur An.{k} sélectionne l'année", False, sel_idx(S))
            check(sc, f"A · les {n} pastilles sont atteignables, sans recouvrement, et sélectionnables par clic", ok_all)
            if vw <= 768:                # toucher simulé
                chip_loc(S, 1).scroll_into_view_if_needed(); chip_loc(S, 1).tap(); S.page.wait_for_timeout(250)
                t1 = sel_idx(S) == 0; chip_loc(S, n).scroll_into_view_if_needed(); chip_loc(S, n).tap(); S.page.wait_for_timeout(250)
                check(sc, "A · toucher (tap) : première et dernière pastilles sélectionnables", t1 and sel_idx(S) == n - 1)
            # clavier : les flèches ‹ › sont de vrais boutons (les raccourcis ← → annoncés dans leur info-bulle n'existent pas dans la version de base : constat préexistant, voir rapport)
            chip_loc(S, 1).scroll_into_view_if_needed(); chip_loc(S, 1).click(); S.page.wait_for_timeout(200)
            S.page.get_by_role("button", name="›", exact=True).first.focus(); S.page.keyboard.press("Enter"); S.page.wait_for_timeout(250)
            kb = sel_idx(S); check(sc, "A · clavier : Entrée sur le bouton › sélectionne l'année suivante", kb == 1, kb)
            # ajout d'une année
            addb = S.page.get_by_role("button", name=re.compile(r"^\+\s*\d{4}$")).first
            addb.focus(); S.page.keyboard.press("Enter"); S.page.wait_for_timeout(500)   # ajout par le clavier (Entrée sur « + année »)
            m2 = S.page.evaluate(JS_A)
            check(sc, "A · ajout d'une année : une pastille de plus", len(m2["chips"]) == n + 1, (n, len(m2["chips"])))
            check(sc, "A · ajout d'une année : nouvelle pastille atteignable, aucun débordement global", reachable(S, vw, n + 1) and m2["docScroll"] <= vw + 1)
            if vw == 320 and lang == "fr": S.page.screenshot(path="captures-sprint22/apres-comptabilite-ajout-annee-320.png")
            CONSOLE[sc + "-A"] = list(S.logs); S.close()
            # ───────────── B : Projection ─────────────
            S = TSess(p, PORT, [LEGACY], "legacy1", vw, lang); S.tab(L["perf"]); S.page.wait_for_timeout(500)
            b = S.page.evaluate(JS_B)
            ov = S.page.evaluate("""() => { const vw=document.documentElement.clientWidth; const o=[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();const cs=getComputedStyle(e);if(!(r.width>0&&r.right>vw+1&&cs.position!=='fixed'))return false;let p=e.parentElement;while(p&&p!==document.body){if(getComputedStyle(p).overflowX!=='visible'&&p.getBoundingClientRect().right<=vw+1)return false;p=p.parentElement;}return true;}); return o.slice(0,3).map(e=>e.tagName.toLowerCase()+':'+(e.innerText||'').trim().slice(0,24)); }""")
            check(sc, "B · aucun débordement horizontal global", b["docScroll"] <= vw + 1, f"scrollWidth={b['docScroll']} ; éléments hors écran : {ov}")
            check(sc, "B · carte « Démarrage guidé » entièrement dans la largeur utile", b["cardInViewport"], b["card"])
            check(sc, "B · aucun texte, indicateur ou bouton ne dépasse le bord de la carte", b["nPast"] == 0, b["pastCardEdges"])
            check(sc, "B · bouton « Réduire/Collapse » visible dans la carte", b["reduireVisible"])
            cols = S.page.evaluate("""() => { const t = [...document.querySelectorAll('div')].find(d => d.children.length === 0 && /^(Démarrage guidé|Guided setup)$/.test(d.innerText.trim())); let c = t.parentElement; while (getComputedStyle(c).borderTopWidth !== '3px') c = c.parentElement; return getComputedStyle(c.children[1]).gridTemplateColumns.split(' ').length; }""")
            attendu = 1 if vw < 600 else (2 if vw < 800 else 4)
            check(sc, f"B · grille des étapes : {attendu} colonne(s) attendue(s) à {vw} px", cols == attendu, cols)
            if vw == 320 and lang == "fr": S.page.screenshot(path="captures-sprint22/apres-projection-avant-reduire-320.png")
            btn = S.page.get_by_role("button", name=L["collapse"]).first
            btn.scroll_into_view_if_needed(); (btn.tap() if vw <= 768 else btn.click()); S.page.wait_for_timeout(400)
            check(sc, "B · « Réduire » replie la carte (bandeau compact)", S.page.get_by_role("button", name=re.compile(L["title"] + "|" + L["collapse"])).count() >= 1 and S.page.get_by_role("button", name=L["collapse"]).count() == 0)
            S.page.get_by_role("button", name=re.compile(L["title"])).first.click(); S.page.wait_for_timeout(400)
            check(sc, "B · le bandeau compact rouvre la carte", S.page.get_by_role("button", name=L["collapse"]).count() == 1)
            # clavier : Tab jusqu'à « Réduire », Entrée
            S.page.get_by_role("button", name=L["collapse"]).first.focus(); S.page.keyboard.press("Enter"); S.page.wait_for_timeout(400)
            check(sc, "B · clavier : Entrée sur « Réduire » replie la carte", S.page.get_by_role("button", name=L["collapse"]).count() == 0)
            S.page.get_by_role("button", name=re.compile(L["title"])).first.click(); S.page.wait_for_timeout(400)
            avant = S.content_text()
            step = S.page.get_by_text(re.compile(r"^(Renseignez votre bien|Enter your property)")).first
            step.scroll_into_view_if_needed(); (step.tap() if vw <= 768 else step.click()); S.page.wait_for_timeout(700)
            check(sc, "B · l'action d'une étape (navigation vers l'onglet) fonctionne", S.content_text() != avant)
            CONSOLE[sc + "-B"] = list(S.logs); S.close()

with sync_playwright() as p: run(p)
tot = sum(len(v) for v in OUT.values()); ok = sum(1 for v in OUT.values() for c in v if c[0])
IGN = ("Functions are not valid as a React child", "beforeunload")
errs = {k: [l for l in v if l[0] in ("error", "pageerror") and not any(x in l[1] for x in IGN)] for k, v in CONSOLE.items()}; errs = {k: v for k, v in errs.items() if v}
warn = sum(1 for v in CONSOLE.values() for l in v if "Functions are not valid as a React child" in l[1])
say(f"\nRÉSULTAT : {ok}/{tot} contrôles réussis"); say("Erreurs console hors avertissement préexistant : " + (json.dumps(errs, ensure_ascii=False)[:400] if errs else "aucune") + f" (avertissement React préexistant observé {warn} fois)")
json.dump({"date": datetime.datetime.now().isoformat(timespec="seconds"), "viewports": VPS, "ok": ok, "total": tot, "details": {k: [(c[0], c[1], c[2]) for c in v] for k, v in OUT.items()}, "console_errors": errs}, open(f"/tmp/r22-{'_'.join(map(str,VPS))}.json", "w"), ensure_ascii=False, indent=1)
