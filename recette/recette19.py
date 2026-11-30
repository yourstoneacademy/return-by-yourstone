import json, re, copy
from lib2 import *
# Recette navigateur — Sprint 19 (IS Rétrospectif). Chromium headless, Playwright pour Python.
# Prérequis : npx vite --port 5173 --host 127.0.0.1 (projet courant). Hors npm test, aucune dépendance ajoutée.
NEWP, REFP = 5173, 5190   # REFP : livraison du Sprint 18 (comparaison de non-régression, optionnelle)
OUT = {}; CONSOLE = {}
def say(s): print(s, flush=True)
def check(sc, name, cond, detail=""):
    OUT.setdefault(sc, []).append((bool(cond), name, detail)); say(f"  {'PASS' if cond else 'FAIL'} [{sc}] {name}" + (f" — {detail}" if detail and not cond else "")); return bool(cond)

def entry(is_vals=("", "", ""), mode=None):
    e = copy.deepcopy(RETRO_REEL)
    for k, v in zip(("1", "2", "3"), is_vals): e["annees"][k]["is"] = v
    if mode: e["mode"] = mode
    return e
def stored_annees(S): return json.loads(S.page.evaluate("localStorage.getItem('sl_biens_v1')"))[0]["annees"]
def chip(S, n): S.page.get_by_text(re.compile(rf"^An\.{n}\b")).first.click(); S.page.wait_for_timeout(500)
def apercu(S):
    loc = S.page.get_by_test_id("apercu-resultat-net")
    return (loc.get_attribute("data-is-statut"), loc.inner_text()) if loc.count() else (None, "")
def set_is(S, val):
    i = S.champ("IS payé (réel)"); i.click(); i.fill(val); S.page.wait_for_timeout(300); S.page.keyboard.press("Tab"); S.page.wait_for_timeout(500)
def bloque(S): return S.page.get_by_test_id("calcul-bloque-is")

def run(p):
    # ── R1 : statuts affichés par la prévisualisation selon la valeur saisie ─────────────────────────────
    say("R1 — prévisualisation : statut selon la valeur saisie")
    A = Sess(p, NEWP, [entry()], "retroR"); A.tab("Comptabilité"); chip(A, 1)
    st, txt = apercu(A)
    check("R1", "IS vide → statut estimé, estimation affichée", st == "estime" and "IS estimé" in txt, f"{st} | {txt}")
    net_est = txt
    set_is(A, "0"); st0, txt0 = apercu(A)
    check("R1", "IS \"0\" → statut saisi (jamais estimé), badge « Saisi » présent", st0 == "saisi" and A.page.get_by_text("✓ Saisi").count() > 0, f"{st0} | {txt0}")
    check("R1", "IS \"0\" → le résultat net diffère de celui avec estimation (aucune substitution du zéro)", txt0 != net_est and "estimé" not in txt0, f"{txt0} vs {net_est}")
    set_is(A, "150"); st1, txt1 = apercu(A)
    check("R1", "IS \"150\" → statut saisi, résultat net différent", st1 == "saisi" and txt1 != txt0, f"{st1} | {txt1}")
    set_is(A, "   "); st2, txt2 = apercu(A)
    check("R1", "IS blanc (espaces) → estimé, même résultat net que le champ vide", st2 == "estime" and txt2 == net_est, f"{st2} | {txt2}")
    check("R1", "aucun bandeau « Calcul impossible » pour des valeurs valides", bloque(A).count() == 0)
    CONSOLE["R1"] = list(A.logs); A.close()

    # ── R2 : cohérence prévisualisation / résultats (zéro explicite) ─────────────────────────────────────
    say("R2 — cohérence prévisualisation / vue Performance pour un IS à zéro")
    A = Sess(p, NEWP, [entry(("0", "", ""))], "retroR"); A.tab("Comptabilité"); chip(A, 1)
    _, t_prev = apercu(A); m = re.search(r"Résultat net\s*([-−]?[\d\s\u202f\u00a0]+)\s*€", t_prev.replace("\n", " "))
    A.tab("Performance"); perf = A.content_text()
    val_prev = re.sub(r"[\s\u202f\u00a0]", "", m.group(1)).replace("−", "-") if m else None
    check("R2", "valeur du résultat net extraite de la prévisualisation", bool(val_prev), t_prev)
    check("R2", "résultat net de la prévisualisation retrouvé dans la vue Performance (IS = 0)", bool(val_prev) and val_prev in re.sub(r"[\s\u202f\u00a0]", "", perf), f"prévisualisation={val_prev}")
    check("R2", "la vue Performance contient bien des libellés de résultat (CAF) quand le calcul n'est pas bloqué", bool(re.search(r"\bCAF\b", perf)))
    check("R2", "aucun bandeau « Calcul impossible »", bloque(A).count() == 0)
    CONSOLE["R2"] = list(A.logs); A.close()

    # ── R3 : IS invalide → blocage, messages, données intactes ───────────────────────────────────────────
    say("R3 — IS invalide : blocage du calcul et signalement")
    for bad in ["abc", "-50", "null", "12abc"]:
        A = Sess(p, NEWP, [entry((bad, "", ""))], "retroR"); A.tab("Comptabilité"); chip(A, 1)
        st, txt = apercu(A)
        check("R3", f"« {bad} » : prévisualisation sans résultat net chiffré", st == "invalide" and "non calculé" in txt, f"{st} | {txt}")
        check("R3", f"« {bad} » : message d'erreur sur le champ IS", A.page.get_by_text(re.compile("IS invalide : saisissez un montant")).count() > 0)
        A.tab("Performance")
        b = bloque(A)
        check("R3", f"« {bad} » : état « Calcul impossible » sur Performance, année 1 et valeur saisie nommées", b.count() == 1 and "An. 1" in b.inner_text() and bad in b.inner_text(), b.inner_text()[:120] if b.count() else "absent")
        check("R3", f"« {bad} » : aucun libellé de résultat chiffré (CAF, DSCR) affiché à la place", not re.search(r"\bCAF\b|\bDSCR\b", A.content_text()), A.content_text()[:160])
        for lab, tid in RES_TABS:
            A.tab(lab); check("R3", f"« {bad} » : vue {lab} → Calcul impossible", bloque(A).count() == 1)
        A.tab("Synthèse IA")
        check("R3", f"« {bad} » : aucun bouton de génération de synthèse IA", A.page.get_by_role("button", name=re.compile("Générer la synthèse IA")).count() == 0)
        check("R3", f"« {bad} » : la valeur saisie n'est pas modifiée dans les données", stored_annees(A)["1"]["is"] == bad, str(stored_annees(A)["1"]["is"]))
        CONSOLE[f"R3-{bad}"] = list(A.logs); A.close()

    # ── R4 : correction → déblocage ──────────────────────────────────────────────────────────────────────
    say("R4 — correction de la valeur : déblocage")
    A = Sess(p, NEWP, [entry(("abc", "", ""))], "retroR"); A.tab("Performance")
    check("R4", "départ : calcul bloqué", bloque(A).count() == 1)
    A.page.get_by_test_id("calcul-bloque-is-cta").click(); A.page.wait_for_timeout(700)
    check("R4", "le bouton « Corriger l'IS » ouvre la saisie de l'année concernée", A.page.get_by_text("IS payé (réel)").count() > 0)
    set_is(A, "")
    A.tab("Performance")
    check("R4", "valeur corrigée (vide) → état bloqué levé", bloque(A).count() == 0)
    check("R4", "valeur corrigée → les résultats sont affichés", len(A.content_text()) > 500)
    CONSOLE["R4"] = list(A.logs); A.close()

    # ── R5 : Projection inchangée ─────────────────────────────────────────────────────────────────────────
    say("R5 — Projection non concernée")
    S = Sess(p, NEWP, [LEGACY], "legacy1"); S.tab("Performance")
    check("R5", "étude Projection : aucun « Calcul impossible »", bloque(S).count() == 0)
    check("R5", "étude Projection : résultats affichés", len(S.content_text()) > 500)
    CONSOLE["R5"] = list(S.logs); S.close()

def non_regression(p):
    say("R6 — non-régression : IS valides saisis (150 / 160 / 170) — textes des vues identiques à la livraison Sprint 18")
    ent = entry(("150", "160", "170"))
    N = Sess(p, NEWP, [ent], "retroR"); R = Sess(p, REFP, [ent], "retroR")
    for lab, _ in RES_TABS[:-1]:
        N.tab(lab); R.tab(lab)
        check("R6", f"vue {lab} : texte identique Sprint 18 / Sprint 19", N.content_text() == R.content_text())
    ent2 = entry(("0", "", "150"))
    N2 = Sess(p, NEWP, [ent2], "retroR")
    N2.tab("Performance"); check("R6", "IS (0, vide, 150) : aucun blocage, résultats affichés", bloque(N2).count() == 0 and bool(re.search(r"\bCAF\b", N2.content_text())))
    CONSOLE["R6"] = list(N.logs) + list(N2.logs)
    for x in (N, R, N2): x.close()

with sync_playwright() as p:
    run(p)
    try: non_regression(p)
    except Exception as ex: say(f"  (R6 non exécuté : {str(ex)[:160]})")
tot = sum(len(v) for v in OUT.values()); ok = sum(1 for v in OUT.values() for c in v if c[0])
errs = {k: [l for l in v if l[0] in ("error", "pageerror")] for k, v in CONSOLE.items()}
say(f"\nRÉSULTAT : {ok}/{tot} contrôles réussis")
say("Erreurs console / pageerror : " + (json.dumps({k: v for k, v in errs.items() if v}, ensure_ascii=False)[:600] or "aucune"))
json.dump({"ok": ok, "total": tot, "details": {k: [(c[0], c[1], c[2]) for c in v] for k, v in OUT.items()}, "console_errors": {k: v for k, v in errs.items() if v}}, open("resultat-recette-sprint19.json", "w"), ensure_ascii=False, indent=1)
