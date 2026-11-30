import json, re, copy, sys, datetime
from lib2 import *
# Recette responsive — Sprint 21. Chromium headless (Playwright pour Python). Prérequis : npx vite --port 5173 --host 127.0.0.1 (projet courant).
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
VPS = [320, 390, 768, 1365]
OUT = {}; CONSOLE = {}
def say(s): print(s, flush=True)
def check(sc, name, cond, detail=""):
    OUT.setdefault(sc, []).append((bool(cond), name, str(detail)[:200])); say(f"  {'PASS' if cond else 'FAIL'} [{sc}] {name}" + (f" — {str(detail)[:150]}" if detail and not cond else "")); return bool(cond)
def etude(eid, nom, is_val):
    e = copy.deepcopy(RETRO_REEL); e["id"] = eid; e["bien"]["nom"] = nom
    for k in ("1", "2", "3"): e["annees"][k]["is"] = ""
    e["annees"]["1"]["is"] = is_val; return e
A, B, C = etude("etA", "Bien A", "150"), etude("etB", "Bien B", "abc"), etude("etC", "Bien C", "")
def go(S, vw): S.page.set_viewport_size({"width": vw, "height": 844}); S.page.reload(); S.page.wait_for_timeout(1300)
def overflow(S): return S.page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
def inside(loc, vw):
    return loc.count() > 0 and loc.first.is_visible() and loc.first.evaluate("(e,w)=>{const r=e.getBoundingClientRect();return r.left>=-0.5&&r.right<=w+0.5}", vw)
def tab(S, l): S.tab(l)
def menu_btn(S, name):
    b = S.page.get_by_role("button", name=name, exact=True).first
    try: b.click(timeout=2000)
    except Exception:
        S.page.get_by_role("button", name=re.compile("Ouvrir le menu")).first.click(); S.page.wait_for_timeout(500)
        S.page.get_by_role("button", name=name, exact=True).first.click(timeout=4000)
    S.page.wait_for_timeout(500)
    try: S.page.get_by_role("button", name=re.compile("Fermer le menu")).first.click(timeout=800); S.page.wait_for_timeout(400)
    except Exception: pass

def run(p):
    for vw in VPS:
        say(f"== viewport CSS {vw} px ==")
        sc = f"{vw}px"
        # Tableau de bord
        S = Sess(p, PORT, [A, B, C], None); go(S, vw)
        check(sc, "Tableau de bord : aucun débordement horizontal global", overflow(S) <= 1, overflow(S))
        check(sc, "Tableau de bord : indicateur de sauvegarde dans l'écran", inside(S.page.get_by_text(re.compile("Sauvegardé")), vw))
        if vw <= 390:
            check(sc, "Tableau de bord : bouton menu (☰) accessible et dans l'écran", inside(S.page.get_by_role("button", name=re.compile("Ouvrir le menu")), vw))
        menu_btn(S, "Bureau"); check(sc, "Bureau : navigation fonctionnelle, avis d'exclusion visible", S.page.get_by_test_id("dashboard-agregat-exclusion").count() == 1 and overflow(S) <= 1)
        menu_btn(S, "Portefeuille"); check(sc, "Portefeuille : carte « Calcul impossible » visible, sans débordement", S.page.get_by_test_id("carte-calcul-bloque").count() == 1 and overflow(S) <= 1)
        menu_btn(S, "Bureau"); S.page.get_by_role("button", name=re.compile("compar", re.I)).first.click(timeout=4000); S.page.wait_for_timeout(700)
        check(sc, "Comparaison : ouverte, bien bloqué signalé, aucun débordement global", S.page.get_by_test_id("compare-bloque").count() == 1 and overflow(S) <= 1, overflow(S))
        CONSOLE[sc + "-dash"] = list(S.logs); S.close()
        # Étude valide
        S = Sess(p, PORT, [A], "etA"); go(S, vw)
        for lab in ("Performance", "Comptabilité", "Flux de trésorerie", "Plus-value", "Indicateurs financiers", "Graphiques", "Synthèse IA"):
            S.tab(lab); check(sc, f"Étude valide, onglet {lab} : aucun débordement horizontal global", overflow(S) <= 1, overflow(S))
        S.tab("Performance")
        pdf = S.page.get_by_role("button", name="PDF", exact=True)
        check(sc, "Étude : bouton PDF visible et dans l'écran", inside(pdf, vw))
        check(sc, "Étude : badge d'alertes visible et dans l'écran", inside(S.page.get_by_role("button", name=re.compile("alerte")), vw))
        check(sc, "Étude : indicateur de sauvegarde visible et dans l'écran", inside(S.page.get_by_text(re.compile("Sauvegardé")), vw))
        pdf.first.click(); S.page.wait_for_timeout(700)
        check(sc, "Étude : le bouton PDF ouvre la fenêtre d'export (comportement inchangé)", S.page.get_by_role("dialog").count() == 1)
        CONSOLE[sc + "-etude"] = list(S.logs); S.close()
        # Étude bloquée
        S = Sess(p, PORT, [B], "etB"); go(S, vw); S.tab("Performance")
        check(sc, "Étude bloquée : bandeau « Calcul impossible » visible, sans débordement", inside(S.page.get_by_test_id("calcul-bloque-is"), vw) and overflow(S) <= 1, overflow(S))
        check(sc, "Étude bloquée : bouton PDF désactivé visible dans l'écran", inside(S.page.get_by_test_id("pdf-indisponible"), vw) and S.page.get_by_test_id("pdf-indisponible").is_disabled())
        check(sc, "Étude bloquée : bouton « Corriger l'IS » visible et dans l'écran", inside(S.page.get_by_test_id("calcul-bloque-is-cta"), vw))
        S.tab("Comptabilité")
        chip = S.page.get_by_text(re.compile(r"^An\.1\b")).first
        try: chip.click(timeout=2500)
        except Exception: chip.evaluate("e=>e.click()")   # 320 px : la bande d'années défile sur elle-même, « + année » collant peut recouvrir la pastille
        S.page.wait_for_timeout(500)
        msg = S.page.get_by_text(re.compile("IS invalide : saisissez")).first; msg.scroll_into_view_if_needed()
        check(sc, "Étude bloquée : message d'erreur du champ IS visible et dans l'écran", inside(S.page.get_by_text(re.compile("IS invalide : saisissez")), vw))
        CONSOLE[sc + "-bloquee"] = list(S.logs); S.close()
        # Projection
        S = Sess(p, PORT, [LEGACY], "legacy1"); go(S, vw); S.tab("Performance")
        check(sc, "Projection : aucun débordement horizontal global", overflow(S) <= 1, overflow(S))
        check(sc, "Projection : bouton « Créer le rétrospectif » visible et dans l'écran", inside(S.page.get_by_role("button", name=re.compile("Créer le rétrospectif")), vw))
        check(sc, "Projection : badge d'alertes et indicateur de sauvegarde dans l'écran", inside(S.page.get_by_role("button", name=re.compile("alerte")), vw) and inside(S.page.get_by_text(re.compile("Sauvegardé")), vw))
        CONSOLE[sc + "-projection"] = list(S.logs); S.close()
        # Étude vide (aucune année saisie)
        vide = copy.deepcopy(RETRO_REEL); vide["id"] = "etV"; vide["annees"] = {}
        S = Sess(p, PORT, [vide], "etV"); go(S, vw)
        check(sc, "Étude sans année saisie : aucun débordement horizontal global", overflow(S) <= 1, overflow(S))
        CONSOLE[sc + "-vide"] = list(S.logs); S.close()
        # Tableau de bord vide
        S = Sess(p, PORT, [], None); go(S, vw)
        check(sc, "Tableau de bord sans bien : aucun débordement horizontal global", overflow(S) <= 1, overflow(S)); S.close()

with sync_playwright() as p: run(p)
tot = sum(len(v) for v in OUT.values()); ok = sum(1 for v in OUT.values() for c in v if c[0])
IGNORES = ("Functions are not valid as a React child", "beforeunload")   # avertissement React préexistant ; beforeunload = artefact du rechargement de page de la recette
errs = {k: [l for l in v if l[0] in ("error", "pageerror") and not any(x in l[1] for x in IGNORES)] for k, v in CONSOLE.items()}; errs = {k: v for k, v in errs.items() if v}
warn = sum(1 for v in CONSOLE.values() for l in v if "Functions are not valid as a React child" in l[1])
say(f"\nRÉSULTAT : {ok}/{tot} contrôles réussis")
say("Erreurs console hors avertissement React préexistant : " + (json.dumps(errs, ensure_ascii=False)[:500] if errs else "aucune") + f" (avertissement préexistant observé {warn} fois)")
json.dump({"date": datetime.datetime.now().isoformat(timespec="seconds"), "ok": ok, "total": tot, "details": {k: [(c[0], c[1], c[2]) for c in v] for k, v in OUT.items()}, "console_errors": errs}, open("resultat-recette-sprint21.json", "w"), ensure_ascii=False, indent=1)
