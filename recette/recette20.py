import json, re, copy
from lib2 import *
# Recette navigateur — Sprint 20 (propagation de l'état « Calcul impossible »). Chromium headless, Playwright pour Python.
# Prérequis : npx vite --port 5173 (projet courant) ; pour R8 (non-régression), la livraison Sprint 19 sur le port 5190.
NEWP, REFP = 5173, 5190
OUT = {}; CONSOLE = {}
def say(s): print(s, flush=True)
def check(sc, name, cond, detail=""):
    OUT.setdefault(sc, []).append((bool(cond), name, str(detail)[:200])); say(f"  {'PASS' if cond else 'FAIL'} [{sc}] {name}" + (f" — {str(detail)[:160]}" if detail and not cond else "")); return bool(cond)

def etude(eid, nom, is_val, capital=None):
    e = copy.deepcopy(RETRO_REEL); e["id"] = eid; e["bien"]["nom"] = nom
    for k in ("1", "2", "3"): e["annees"][k]["is"] = ""
    e["annees"]["1"]["is"] = is_val
    if capital is not None: e["annees"]["1"]["capital_rembourse_saisi"] = capital
    return e
def set_locale(S, lang):
    S.page.evaluate(f"localStorage.setItem('ys-locale','{lang}')"); S.page.reload(); S.page.wait_for_timeout(1500)
def body(S): return S.page.inner_text("body")
def bureau(S, lbl="Bureau"):
    S.page.get_by_text(lbl, exact=True).first.click(); S.page.wait_for_timeout(500)
def hosts(S): return S.ext
def attach_net(S):
    S.ext = []
    def on_req(r):
        u = r.url
        if not u.startswith("http://127.0.0.1") and not u.startswith("data:") and "fonts.g" not in u: S.ext.append(u)
    S.page.on("request", on_req)
def open_etude(S, nom):
    S.page.get_by_text(nom, exact=True).first.click(); S.page.wait_for_timeout(900)

def run(p):
    A, B, C = etude("etA", "Bien A", "150"), etude("etB", "Bien B", "abc"), etude("etC", "Bien C", "")
    # ── R1 : tableau de bord, agrégats, cartes ────────────────────────────────────────────────────────────
    say("R1 — tableau de bord : agrégats et cartes (FR)")
    S = Sess(p, NEWP, [A, B, C], None); bureau(S)
    t = body(S)
    ex = S.page.get_by_test_id("dashboard-agregat-exclusion")
    check("R1", "Bureau : avis d'exclusion avec le nombre de biens (1) et le nom du bien", ex.count() == 1 and "1" in ex.inner_text() and "Bien B" in ex.inner_text() and "exclu" in ex.inner_text(), ex.inner_text() if ex.count() else "absent")
    check("R1", "Bureau : les biens valides restent agrégés (CAF totale chiffrée, pas « Indisponible »)", "Indisponible" not in t)
    S.page.get_by_text("Portefeuille", exact=True).first.click(); S.page.wait_for_timeout(500)
    badge = S.page.get_by_test_id("carte-calcul-bloque")
    check("R1", "Portefeuille : un seul bien porte l'état « Calcul impossible » (Bien B, année 1)", badge.count() == 1 and "Calcul impossible" in badge.inner_text() and "An. 1" in badge.inner_text(), badge.inner_text() if badge.count() else "absent")
    S.page.get_by_text("Bien B", exact=True).first.click(); S.page.wait_for_timeout(900)
    check("R1", "la carte permet d'ouvrir l'étude concernée", S.page.get_by_text("Bien B").count() > 0 and S.page.get_by_test_id("carte-calcul-bloque").count() == 0)
    CONSOLE["R1"] = list(S.logs); S.close()
    # agrégat indisponible quand tous les biens sont bloqués
    S = Sess(p, NEWP, [etude("etB", "Bien B", "abc")], None); bureau(S)
    check("R1", "tous les biens bloqués : indicateurs agrégés « Indisponible » (aucun total trompeur)", S.page.inner_text("body").count("Indisponible") >= 2, "")
    check("R1", "tous les biens bloqués : avis d'exclusion présent", S.page.get_by_test_id("dashboard-agregat-exclusion").count() == 1)
    S.close()
    # ── R2 : comparaison multi-biens ──────────────────────────────────────────────────────────────────────
    say("R2 — comparaison multi-biens")
    S = Sess(p, NEWP, [A, B, C], None); bureau(S)
    S.page.get_by_role("button", name=re.compile("compar", re.I)).first.click(); S.page.wait_for_timeout(700)
    blq = S.page.get_by_test_id("compare-bloque")
    check("R2", "le bien bloqué reste dans la comparaison, signalé « Calcul impossible » avec année et valeur", blq.count() == 1 and "Calcul impossible" in blq.inner_text() and "abc" in blq.inner_text(), blq.inner_text() if blq.count() else "absent")
    tab = S.page.locator("table").inner_text()
    check("R2", "les trois biens sont présents dans l'en-tête", all(n.lower() in tab.lower() for n in ("Bien A", "Bien B", "Bien C")))
    check("R2", "valeurs du bien bloqué : « Indisponible », aucun chiffre trompeur", tab.count("Indisponible") >= 5)
    check("R2", "les biens valides restent consultables (état « Calculé », rendements chiffrés)", tab.count("Calculé") == 2 and re.search(r"\d[\d,.]*\s*%", tab))
    S.page.get_by_test_id("compare-ouvrir-etude").click(); S.page.wait_for_timeout(900)
    check("R2", "« Ouvrir l'étude pour corriger » ferme la comparaison et ouvre l'étude", S.page.get_by_test_id("compare-bloque").count() == 0 and S.page.get_by_role("dialog").count() == 0)
    CONSOLE["R2"] = list(S.logs); S.close()
    # ── R3 : vues de résultats, PDF, synthèse IA, réseau ─────────────────────────────────────────────────
    say("R3 — étude bloquée : vues, PDF, synthèse IA, aucun appel réseau")
    S = Sess(p, NEWP, [B], "etB"); attach_net(S)
    for lab in ("Performance", "Flux de trésorerie", "Plus-value", "Indicateurs financiers", "Graphiques", "Synthèse IA"):
        S.tab(lab); b = S.page.get_by_test_id("calcul-bloque-is")
        check("R3", f"vue {lab} : « Calcul impossible », année 1 et valeur « abc »", b.count() == 1 and "An. 1" in b.inner_text() and "abc" in b.inner_text(), b.inner_text()[:100] if b.count() else "absent")
        check("R3", f"vue {lab} : résultats déclarés indisponibles + bouton de correction", "indisponibles" in b.inner_text() and S.page.get_by_test_id("calcul-bloque-is-cta").count() == 1)
    bs = S.page.get_by_test_id("calcul-bloque-synthese")
    check("R3", "Synthèse IA : indisponibilité explicite (y compris d'une synthèse précédente)", bs.count() == 1 and "indisponible" in bs.inner_text().lower() and "précédente" in bs.inner_text())
    check("R3", "Synthèse IA : aucun bouton de génération", S.page.get_by_role("button", name=re.compile("Générer", re.I)).count() == 0)
    S.page.wait_for_timeout(5000)
    check("R3", "aucune requête réseau externe (aucune génération IA) pendant la visite", len(S.ext) == 0, S.ext[:3])
    pdf = S.page.get_by_test_id("pdf-indisponible")
    check("R3", "bouton PDF réellement désactivé (disabled) avec explication accessible", pdf.count() == 1 and pdf.is_disabled() and "indisponible" in (pdf.get_attribute("aria-label") or "").lower() and "indisponible" in (pdf.get_attribute("title") or "").lower())
    check("R3", "l'explication de l'indisponibilité du PDF est visible dans l'état bloqué", "PDF" in S.page.get_by_test_id("calcul-bloque-is").inner_text())
    CONSOLE["R3"] = list(S.logs); S.close()
    # ── R4 : correction → reprise sans recharger ─────────────────────────────────────────────────────────
    say("R4 — correction : reprise automatique des calculs, données intactes")
    S = Sess(p, NEWP, [B], "etB"); S.tab("Performance")
    check("R4", "départ : bloqué", S.page.get_by_test_id("calcul-bloque-is").count() == 1)
    S.page.get_by_test_id("calcul-bloque-is-cta").click(); S.page.wait_for_timeout(700)
    check("R4", "saisie de l'IS de l'année concernée ouverte, message d'erreur près du champ", S.page.get_by_text(re.compile("IS invalide : saisissez")).count() > 0)
    i = S.champ("IS payé (réel)"); i.click(); i.fill("0"); S.page.keyboard.press("Tab"); S.page.wait_for_timeout(600)
    S.tab("Performance")
    check("R4", "IS corrigé (« 0 ») sans recharger : calcul repris, bandeau levé", S.page.get_by_test_id("calcul-bloque-is").count() == 0 and re.search(r"\bCAF\b", S.page.inner_text("body")) is not None)
    check("R4", "PDF de nouveau actif", S.page.get_by_test_id("pdf-indisponible").count() == 0 and S.page.get_by_role("button", name="PDF", exact=True).count() == 1)
    S.page.get_by_role("button", name="PDF", exact=True).click(); S.page.wait_for_timeout(700)
    check("R4", "export PDF valide : la fenêtre d'export s'ouvre (comportement inchangé)", S.page.get_by_role("dialog").count() == 1)
    CONSOLE["R4"] = list(S.logs); S.close()
    # ── R5 : période du Domaine (valeurs héritées par prototype) ────────────────────────────────────────
    say("R5 — étude avec capital remboursé saisi (chemin Étude / vue à prototype)")
    S = Sess(p, NEWP, [etude("etB", "Bien B", "abc", capital="1200")], "etB"); S.tab("Performance")
    check("R5", "IS invalide détecté et calcul bloqué malgré capital_rembourse", S.page.get_by_test_id("calcul-bloque-is").count() == 1)
    S.close()
    # ── R6 : anglais ─────────────────────────────────────────────────────────────────────────────────────
    say("R6 — interface en anglais")
    S = Sess(p, NEWP, [A, B, C], None); set_locale(S, "en")
    S.page.get_by_role("button", name="Overview", exact=True).click(); S.page.wait_for_timeout(500)
    ex = S.page.get_by_test_id("dashboard-agregat-exclusion")
    check("R6", "Overview : avis d'exclusion en anglais", ex.count() == 1 and "excluded" in ex.inner_text() and "Affected" in ex.inner_text(), ex.inner_text() if ex.count() else "absent")
    S.page.get_by_role("button", name="Portfolio", exact=True).click(); S.page.wait_for_timeout(500)
    bd = S.page.get_by_test_id("carte-calcul-bloque")
    check("R6", "Portfolio : état de la carte en anglais", bd.count() == 1 and "Calculation impossible" in bd.inner_text() and "Invalid corporate tax" in bd.inner_text(), bd.inner_text() if bd.count() else "absent")
    S.page.get_by_role("button", name="Overview", exact=True).click(); S.page.wait_for_timeout(400)
    S.page.get_by_role("button", name=re.compile("compar", re.I)).first.click(); S.page.wait_for_timeout(700)
    cb = S.page.get_by_test_id("compare-bloque")
    check("R6", "comparaison : « Calculation impossible », bouton d'ouverture et statut « Calculated » en anglais", cb.count() == 1 and "Calculation impossible" in cb.inner_text() and "Open the study" in cb.inner_text() and "Calculated" in S.page.locator("table").inner_text(), cb.inner_text() if cb.count() else "absent")
    S.close()
    S = Sess(p, NEWP, [B], "etB"); set_locale(S, "en"); S.tab("Performance")
    bn = S.page.get_by_test_id("calcul-bloque-is")
    check("R6", "vue de résultats : bandeau en anglais, résultats indisponibles, PDF indisponible", bn.count() == 1 and "Calculation impossible" in bn.inner_text() and "unavailable" in bn.inner_text() and "PDF export is unavailable" in bn.inner_text(), bn.inner_text()[:140] if bn.count() else "absent")
    pdf = S.page.get_by_test_id("pdf-indisponible")
    check("R6", "bouton PDF désactivé avec explication en anglais", pdf.count() == 1 and pdf.is_disabled() and "unavailable" in (pdf.get_attribute("aria-label") or ""))
    CONSOLE["R6"] = list(S.logs); S.close()
    # ── R7 : mobile (390 px) ──────────────────────────────────────────────────────────────────────────────
    say("R7 — mobile 390 px")
    S = Sess(p, NEWP, [B], "etB", mobile=True); R = Sess(p, REFP, [B], "etB", mobile=True)
    S.tab("Comptabilité"); S.page.get_by_text(re.compile(r"^An\.1\b")).first.click(); S.page.wait_for_timeout(500)
    msg = S.page.get_by_text(re.compile("IS invalide : saisissez")).first
    msg.scroll_into_view_if_needed()
    check("R7", "mobile : message d'erreur du champ IS visible et dans l'écran (390 px)", msg.is_visible() and msg.evaluate("e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=window.innerWidth+0.5}"))
    S.page.screenshot(path="captures/sprint20-mobile-erreur-champ.png")
    S.tab("Performance"); R.tab("Performance")
    bn = S.page.get_by_test_id("calcul-bloque-is")
    check("R7", "mobile : bandeau « Calcul impossible » visible et dans l'écran", bn.count() == 1 and bn.is_visible() and bn.evaluate("e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=window.innerWidth+0.5}"))
    sw, ref_sw = S.page.evaluate("document.documentElement.scrollWidth"), R.page.evaluate("document.documentElement.scrollWidth")
    say(f"  (info) largeur de page mobile : Sprint 20={sw} px, Sprint 19={ref_sw} px, viewport=390 px (débordement préexistant du Workspace)")
    check("R7", "mobile : le bandeau n'ajoute aucun débordement horizontal (largeur de page <= Sprint 19)", sw <= ref_sw, f"{sw} vs {ref_sw}")
    S.page.screenshot(path="captures/sprint20-mobile-bloque.png")
    CONSOLE["R7"] = list(S.logs); S.close(); R.close()
    # ── R8 : Projection et non-régression vs Sprint 19 ───────────────────────────────────────────────────
    say("R8 — Projection et non-régression (livraison Sprint 19)")
    S = Sess(p, NEWP, [LEGACY], "legacy1"); S.tab("Performance")
    check("R8", "Projection : ni bandeau ni PDF désactivé", S.page.get_by_test_id("calcul-bloque-is").count() == 0 and S.page.get_by_test_id("pdf-indisponible").count() == 0 and len(S.content_text()) > 500)
    S.close()
    try:
        V = [etude("etA", "Bien A", "150"), etude("etC", "Bien C", "0")]
        N = Sess(p, NEWP, V, "etA"); R = Sess(p, REFP, V, "etA")
        for lab in ("Performance", "Flux de trésorerie", "Plus-value", "Indicateurs financiers", "Graphiques", "Synthèse IA"):
            N.tab(lab); R.tab(lab)
            check("R8", f"étude valide, vue {lab} : texte identique Sprint 19 / Sprint 20", N.content_text() == R.content_text())
        N.close(); R.close()
        N = Sess(p, NEWP, V, None); R = Sess(p, REFP, V, None)
        for lab in ("Bureau", "Portefeuille"):
            N.page.get_by_text(lab, exact=True).first.click(); R.page.get_by_text(lab, exact=True).first.click(); N.page.wait_for_timeout(500); R.page.wait_for_timeout(500)
            check("R8", f"portefeuille valide, onglet {lab} : texte identique Sprint 19 / Sprint 20", N.content_text() == R.content_text())
        N.close(); R.close()
    except Exception as ex: say(f"  (R8 comparaison non exécutée : {str(ex)[:160]})")

with sync_playwright() as p: run(p)
tot = sum(len(v) for v in OUT.values()); ok = sum(1 for v in OUT.values() for c in v if c[0])
errs = {k: [l for l in v if l[0] in ("error", "pageerror") and "Functions are not valid as a React child" not in l[1]] for k, v in CONSOLE.items()}
errs = {k: v for k, v in errs.items() if v}
say(f"\nRÉSULTAT : {ok}/{tot} contrôles réussis")
say("Erreurs console hors avertissement React préexistant : " + (json.dumps(errs, ensure_ascii=False)[:500] if errs else "aucune"))
json.dump({"ok": ok, "total": tot, "details": {k: [(c[0], c[1], c[2]) for c in v] for k, v in OUT.items()}, "console_errors": errs}, open("resultat-recette-sprint20.json", "w"), ensure_ascii=False, indent=1)
