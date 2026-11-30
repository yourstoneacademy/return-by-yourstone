import json, re, copy, sys, os, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib2 import *
from mesure22 import etude
# Recette ciblée Sprint 24 — navigation clavier entre années (Comptabilité) et contrôles associés.
# Usage : python3 recette24.py <port Vite> <fr|en> <largeur CSS> [sortie.json]   (Chromium headless, Playwright pour Python)
# Chaque contrôle est étiqueté PASS ou FAIL ; ce qui n'est pas exécuté est listé en NOT TESTED à la fin.
PORT = int(sys.argv[1]); LANG = sys.argv[2]; VW = int(sys.argv[3]); OUTJSON = sys.argv[4] if len(sys.argv) > 4 else None
OUT = []; CONSOLE = []
def say(s): print(s, flush=True)
def check(cid, name, cond, detail=""):
    OUT.append({"id": cid, "statut": "PASS" if cond else "FAIL", "controle": name, "detail": str(detail)[:240]})
    say(f"  {'PASS' if cond else 'FAIL'} [{cid}] {name}" + (f" — {str(detail)[:170]}" if (detail and not cond) else "")); return bool(cond)
INIT_JS = """(() => { const set = new Set(); const add = document.addEventListener.bind(document); const rm = document.removeEventListener.bind(document);
  document.addEventListener = (t, l, o) => { if (t === 'keydown') set.add(l); return add(t, l, o); };
  document.removeEventListener = (t, l, o) => { if (t === 'keydown') set.delete(l); return rm(t, l, o); };
  window.__kd = () => set.size; })();"""
class TSess(Sess):
    def __init__(self, p, port, entries, actif, vw, lang, touch=False):
        self.port = port; self.logs = []; self.b = p.chromium.launch()
        self.ctx = self.b.new_context(viewport={"width": vw, "height": 844}, has_touch=touch); self.page = self.ctx.new_page(); self.page.set_default_timeout(6000)
        self.page.add_init_script(INIT_JS)
        self.page.on("console", lambda m: self.logs.append((m.type, m.text[:200])) if m.type in ("error", "warning") else None)
        self.page.on("pageerror", lambda e: self.logs.append(("pageerror", str(e)[:200])))
        self.page.goto(f"http://127.0.0.1:{port}/")
        self.page.evaluate("""([es,a,l])=>{localStorage.clear();localStorage.setItem('sl_biens_v1',JSON.stringify(es));if(a)localStorage.setItem('sl_actif_v1',JSON.stringify(a));localStorage.setItem('sl_onboarding_done_v1','true');localStorage.setItem('sl_tour_done_v1','true');localStorage.setItem('ys-locale',l);}""", [entries or [], actif, lang])
        self.page.reload(); self.page.wait_for_timeout(1500)
L = {"fr": {"compta": "Comptabilité", "perf": "Performance", "prev": "Année précédente", "next": "Année suivante", "suppr_an": r"Supprimer l'année|Supprimer An", "annuler": "Annuler", "supprimer": r"^Supprimer$", "pdf": "PDF"},
     "en": {"compta": "Accounting", "perf": "Performance", "prev": "Previous year", "next": "Next year", "suppr_an": r"Delete year|Delete Yr", "annuler": "Cancel", "pdf": "PDF"}}[LANG]
ADD = "xpath=//button[starts-with(normalize-space(.),'+')]"
JS_CHIPS = """() => { const add = [...document.querySelectorAll('button')].find(b => /^\\+\\s*\\d{4}$/.test(b.innerText.trim())); const strip = add.previousElementSibling;
  return [...strip.children].map(c => { const e = c.firstElementChild; const cs = getComputedStyle(e); return cs.backgroundColor + '|' + cs.borderTopColor + '|' + cs.fontWeight; }); }"""
def sel_idx(S):
    keys = S.page.evaluate(JS_CHIPS)
    for i, k in enumerate(keys):
        if keys.count(k) == 1 and len(keys) > 1: return i
    return None
def row(S): return S.page.locator(ADD).locator("xpath=..")
def prev_btn(S): return row(S).locator("> button").nth(0)
def next_btn(S): return row(S).locator("> button").nth(1)
def chip(S, n): return S.page.get_by_text(re.compile(r"^An\.%d · \d{4}" % n)).first
def blur(S): S.page.evaluate("document.activeElement && document.activeElement.blur && document.activeElement.blur()")
def press(S, key): blur(S); S.page.keyboard.press(key); S.page.wait_for_timeout(200)
def active_desc(S): return S.page.evaluate("(()=>{const e=document.activeElement;return e?(e.tagName.toLowerCase()+'|'+(e.getAttribute('aria-label')||'')+'|'+(e.innerText||'').trim().slice(0,16)):'none'})()")
def kd(S): return S.page.evaluate("window.__kd()")

def run(p):
    say(f"== Sprint 24 — {LANG} @ {VW}px ==")
    S = TSess(p, PORT, [etude("etA", "Bien A")], "etA", VW, LANG); S.tab(L["compta"]); S.page.wait_for_timeout(600)
    n = len(S.page.evaluate(JS_CHIPS))
    # ── B0 : état initial sans année sélectionnée (le texte d'aide invite à utiliser ‹ ›) ──
    check("K01", "état initial : aucune année sélectionnée, ‹ désactivé et › activé", sel_idx(S) is None and prev_btn(S).is_disabled() and not next_btn(S).is_disabled())
    next_btn(S).click(); S.page.wait_for_timeout(250)
    check("K02", "état initial : le bouton › sélectionne la PREMIÈRE année (An.1), sans la sauter", sel_idx(S) == 0, f"année sélectionnée (index) : {sel_idx(S)}")
    S.close()
    S = TSess(p, PORT, [etude("etA", "Bien A")], "etA", VW, LANG); S.tab(L["compta"]); S.page.wait_for_timeout(600)
    press(S, "ArrowRight")
    check("K03", "état initial : la flèche → sélectionne la première année", sel_idx(S) == 0, sel_idx(S))
    press(S, "ArrowLeft")
    check("K04", "état initial / An.1 : la flèche ← n'a aucun effet (borne basse)", sel_idx(S) == 0, sel_idx(S))
    # ── B1 : flèches annoncées par les info-bulles ──
    chip(S, 1).click(); S.page.wait_for_timeout(200)
    t_prev = prev_btn(S).get_attribute("title") or ""; t_next = next_btn(S).get_attribute("title") or ""
    check("K05", "les info-bulles annoncent (←) et (→)", "(←)" in t_prev and "(→)" in t_next, f"{t_prev} | {t_next}")
    press(S, "ArrowRight"); a = sel_idx(S); press(S, "ArrowRight"); b = sel_idx(S)
    check("K06", "→ (focus hors saisie) : année suivante sélectionnée, une seule à la fois", a == 1 and b == 2, f"{a},{b}")
    press(S, "ArrowRight")
    check("K07", "→ sur la dernière année : aucune navigation hors limites ; › désactivé", sel_idx(S) == n - 1 and next_btn(S).is_disabled(), sel_idx(S))
    press(S, "ArrowLeft"); c = sel_idx(S); press(S, "ArrowLeft"); d = sel_idx(S); press(S, "ArrowLeft")
    check("K08", "← : année précédente ; sur la première année : aucune navigation hors limites ; ‹ désactivé", c == n - 2 and d == 0 and sel_idx(S) == 0 and prev_btn(S).is_disabled(), f"{c},{d},{sel_idx(S)}")
    # ── B2 : zones de saisie ──
    chip(S, 2).click(); S.page.wait_for_timeout(200); before = sel_idx(S)
    inp = S.page.locator("input:visible").first; inp.click(); inp.fill("1234"); S.page.wait_for_timeout(150)
    inp.evaluate("e=>{e.setSelectionRange(4,4)}")
    S.page.keyboard.press("ArrowLeft"); S.page.keyboard.press("ArrowLeft"); S.page.keyboard.press("ArrowRight"); S.page.wait_for_timeout(200)
    pos = inp.evaluate("e=>e.selectionStart")
    check("K09", "focus dans un champ de saisie : ← → déplacent le curseur et ne changent PAS d'année ; valeur intacte", sel_idx(S) == before and pos == 3 and inp.input_value() == "1234", f"année {before}→{sel_idx(S)}, curseur {pos}, valeur {inp.input_value()}")
    # ── B3 : modificateurs ──
    blur(S); idx0 = sel_idx(S)
    for combo in ("Control+ArrowRight", "Alt+ArrowRight", "Meta+ArrowRight", "Shift+ArrowRight", "Control+ArrowLeft", "Meta+ArrowLeft"):
        S.page.keyboard.press(combo); S.page.wait_for_timeout(120)
    check("K10", "Ctrl/Alt/Meta/Maj + flèche : aucune navigation annuelle", sel_idx(S) == idx0, f"{idx0}→{sel_idx(S)}")
    # ── B4 : autres onglets, dialogue ouvert, confirmation ouverte ──
    S.tab(L["perf"]); S.page.wait_for_timeout(300); n_perf = kd(S); press(S, "ArrowRight"); S.tab(L["compta"]); S.page.wait_for_timeout(300); n_compta = kd(S)
    check("K11", "autre onglet (Performance) : ← → n'ont aucun effet sur la sélection d'année", sel_idx(S) == idx0, f"{idx0}→{sel_idx(S)}")
    check("K12", "un seul écouteur clavier supplémentaire est actif dans Comptabilité (aucun hors Comptabilité)", n_compta == n_perf + 1, f"écouteurs keydown : Performance={n_perf}, Comptabilité={n_compta}")
    for _ in range(6): S.tab(L["perf"]); S.tab(L["compta"])
    S.page.wait_for_timeout(300)
    check("K13", "aucune fuite d'écouteurs après 6 allers-retours d'onglets", kd(S) == n_compta, f"{n_compta}→{kd(S)}")
    before = sel_idx(S); blur(S); S.page.keyboard.press("ArrowRight"); S.page.wait_for_timeout(200); after = sel_idx(S)
    check("K14", "après les allers-retours : une pression = exactement un pas (pas de double déclenchement)", after == min(before + 1, n - 1), f"{before}→{after}")
    chip(S, 1).click(); S.page.wait_for_timeout(200)
    S.page.get_by_role("button", name=L["pdf"], exact=True).click(); S.page.wait_for_timeout(500)
    dlg = S.page.get_by_role("dialog").count(); S.page.keyboard.press("ArrowRight"); S.page.wait_for_timeout(200); S.page.keyboard.press("Escape"); S.page.wait_for_timeout(400)
    check("K15", "dialogue ouvert (export PDF) : → n'a aucun effet sur la sélection d'année", dlg == 1 and sel_idx(S) == 0, f"dialogues={dlg}, année={sel_idx(S)}")
    # ── B5 : boutons existants (souris) ──
    chip(S, 1).click(); S.page.wait_for_timeout(150); next_btn(S).click(); S.page.wait_for_timeout(150); i1 = sel_idx(S); next_btn(S).click(); S.page.wait_for_timeout(150); prev_btn(S).click(); S.page.wait_for_timeout(150); i2 = sel_idx(S)
    check("K16", "boutons ‹ › (souris) : comportement existant conservé", i1 == 1 and i2 == 1, f"{i1},{i2}")
    chip(S, 3).click(); S.page.wait_for_timeout(150)
    check("K17", "clic souris sur une pastille d'année : sélection conservée", sel_idx(S) == 2, sel_idx(S))
    # ── B6 : nom accessible et libellés FR/EN ──
    pn = S.page.get_by_role("button", name=re.compile(L["prev"])).count(); nn = S.page.get_by_role("button", name=re.compile(L["next"])).count()
    check("K18", f"‹ › ont un nom accessible « {L['prev']} » / « {L['next']} » (et non le seul glyphe)", pn == 1 and nn == 1, f"précédent={pn}, suivant={nn}")
    check("K19", "info-bulles dans la langue de l'interface, avec la mention (←) (→)", (L["prev"] in (prev_btn(S).get_attribute("title") or "")) and "(←)" in (prev_btn(S).get_attribute("title") or "") and (L["next"] in (next_btn(S).get_attribute("title") or "")), f"{prev_btn(S).get_attribute('title')} | {next_btn(S).get_attribute('title')}")
    # ── B7 : pastilles d'année au clavier ──
    chip(S, 2).click(); S.page.wait_for_timeout(150); next_btn(S).focus(); seen = []   # année intermédiaire : ‹ et › sont tous deux activés
    for _ in range(12):
        S.page.keyboard.press("Tab"); seen.append(active_desc(S))
    chips_focus = [x for x in seen if x.startswith("button|") and re.search(r"An\.\d", x)]
    check("K20", "Tab atteint chaque pastille d'année (bouton natif) : %d attendues" % n, len(set(chips_focus)) >= n, f"pastilles focalisées : {len(set(chips_focus))} ; séquence : {seen[:6]}")
    chip(S, 1).focus() if S.page.evaluate("1") else None
    S.page.evaluate("() => { const b=[...document.querySelectorAll('button')].find(x=>/^An\\.2 · /.test((x.innerText||'').trim())); if(b) b.focus(); }")
    S.page.keyboard.press("Enter"); S.page.wait_for_timeout(200); e1 = sel_idx(S)
    S.page.evaluate("() => { const b=[...document.querySelectorAll('button')].find(x=>/^An\\.1 · /.test((x.innerText||'').trim())); if(b) b.focus(); }")
    S.page.keyboard.press("Space"); S.page.wait_for_timeout(200); e2 = sel_idx(S)
    check("K21", "pastille focalisée : Entrée puis Espace sélectionnent l'année", e1 == 1 and e2 == 0, f"{e1},{e2}")
    cur = S.page.evaluate("[...document.querySelectorAll('[aria-current]')].map(e=>(e.innerText||'').trim().slice(0,12))")
    check("K22", "la pastille de l'année active expose aria-current", len(cur) == 1 and cur[0].startswith("An.1"), cur)
    # ── B8 : suppression d'année (confirmation inline) ──
    xb = S.page.get_by_role("button", name=re.compile(L["suppr_an"]))
    check("K23", "boutons ✕ : nom accessible précisant l'année supprimée (et non le seul glyphe ✕)", xb.count() == n, f"{xb.count()} bouton(s) nommé(s)")
    X = S.page.locator("button:has-text('✕')")                      # sélecteur valable avant et après correction (le glyphe reste affiché)
    X.first.focus(); focus_x = active_desc(S); S.page.keyboard.press("Enter"); S.page.wait_for_timeout(300)
    ad = S.page.get_by_role("alertdialog").count()
    check("K24", "la confirmation de suppression est exposée comme alertdialog nommé (précédent : bascule de modèle)", ad == 1, f"alertdialog={ad}")
    vis = S.page.evaluate("""() => { const bs=[...document.querySelectorAll('button')].filter(b=>/^(Supprimer|Delete|Annuler|Cancel)$/.test((b.innerText||'').trim()));
        return bs.map(b=>{const r=b.getBoundingClientRect(); const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
          return {libre: t===b, dansEcran: r.top>=0 && r.left>=0 && r.bottom<=innerHeight && r.right<=innerWidth}; }); }""")
    check("K32", "confirmation de suppression VISIBLE : Supprimer et Annuler ne sont ni rognés ni recouverts, et sont dans l'écran", len(vis) == 2 and all(v["libre"] and v["dansEcran"] for v in vis), vis)
    txt_pop = S.page.locator("button:has-text('✕')").first.locator("xpath=ancestor::div[1]/..").inner_text() if S.page.locator("button:has-text('✕')").count() else ""
    ok_lang = (re.search(r"Cancel", txt_pop) is not None and re.search(r"Annuler", txt_pop) is None) if LANG == "en" else (re.search(r"Annuler", txt_pop) is not None)
    check("K31", "confirmation de suppression : libellés visibles dans la langue de l'interface", ok_lang, txt_pop.replace("\n", " | ")[:120])
    before = sel_idx(S); blur(S); S.page.keyboard.press("ArrowRight"); S.page.wait_for_timeout(200)
    check("K25", "confirmation ouverte : ← → n'ont aucun effet", sel_idx(S) == before, f"{before}→{sel_idx(S)}")
    S.page.get_by_role("button", name=re.compile(r"^(Annuler|Cancel)$")).first.click(); S.page.wait_for_timeout(300)
    fa = active_desc(S)
    check("K26", "Annuler : le focus est restitué au bouton ✕ déclencheur (pas perdu sur <body>)", fa.startswith("button") and ("✕" in fa or re.search(L["suppr_an"], fa) is not None), f"focus : {fa}")
    X.last.click(); S.page.wait_for_timeout(300)
    S.page.get_by_role("button", name=re.compile(r"^(Supprimer|Delete)$")).first.click(); S.page.wait_for_timeout(500)     # « Supprimer » / « Delete »
    n2 = len(S.page.evaluate(JS_CHIPS)); fd = active_desc(S)
    check("K27", "suppression confirmée : une année en moins", n2 == n - 1, f"{n}→{n2}")
    check("K28", "suppression confirmée : le focus reste sur un contrôle de la page (pas perdu sur <body>)", not fd.startswith("body") and fd != "none", f"focus : {fd}")
    X.first.click(); S.page.wait_for_timeout(300); opened = S.page.get_by_role("alertdialog").count()
    S.page.mouse.move(700, 500); S.page.mouse.wheel(0, 300); S.page.wait_for_timeout(400)
    check("K33", "défilement de la page : la confirmation se ferme (comportement introduit par la correction de visibilité)", opened == 1 and S.page.get_by_role("alertdialog").count() == 0, f"ouverte={opened}, après défilement={S.page.get_by_role('alertdialog').count()}")
    CONS = list(S.logs); S.close()
    # ── B9 : toucher (mobile) ──
    if VW <= 768:
        S = TSess(p, PORT, [etude("etA", "Bien A")], "etA", VW, LANG, touch=True); S.tab(L["compta"]); S.page.wait_for_timeout(600)
        chip(S, 1).tap(); S.page.wait_for_timeout(200); next_btn(S).tap(); S.page.wait_for_timeout(200); t1 = sel_idx(S); prev_btn(S).tap(); S.page.wait_for_timeout(200); t2 = sel_idx(S)
        check("K29", "toucher (tap) : pastille et boutons ‹ › fonctionnent", t1 == 1 and t2 == 0, f"{t1},{t2}")
        CONS += list(S.logs); S.close()
    ign = ("Functions are not valid as a React child", "beforeunload")
    errs = [l for l in CONS if l[0] in ("error", "pageerror") and not any(x in l[1] for x in ign)]
    check("K30", "aucune erreur console hors avertissement React préexistant", not errs, errs[:2])

with sync_playwright() as p: run(p)
ok = sum(1 for c in OUT if c["statut"] == "PASS"); tot = len(OUT)
say(f"\nRÉSULTAT : {ok}/{tot} contrôles PASS ; {tot - ok} FAIL")
if OUTJSON: json.dump({"date": datetime.datetime.now().isoformat(timespec="seconds"), "port": PORT, "langue": LANG, "viewport": VW, "pass": ok, "total": tot, "controles": OUT}, open(OUTJSON, "w"), ensure_ascii=False, indent=1)
