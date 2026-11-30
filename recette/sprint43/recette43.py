import sys, os, re, copy
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from playwright.sync_api import sync_playwright
from lib2 import Sess, LEGACY, RETRO_REEL
NEW = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
REF = int(sys.argv[2]) if len(sys.argv) > 2 else 5192   # archive Sprint 42 (avant correctif)
OUT = sys.argv[3] if len(sys.argv) > 3 else "recette/sprint43/captures"
res = []
def check(n, c, extra=""):
    res.append((n, bool(c))); print(("OK  " if c else "KO  ") + n + (f"  {extra}" if (extra and not c) else ""))
P = lambda cap, d, t, adi="0", i="p": {"id": i, "label": f"Prêt {i}", "montant_emprunt": cap, "duree_emprunt": d, "taux_emprunt": t, "taux_adi": adi, "frais_caution": "0", "frais_dossier": "0"}
def scenario(base, prets, sid):
    e = copy.deepcopy(base); e["id"] = sid
    e["bien"].update({"nom": sid, "prix_achat": "200000", "frais_notaire": "15000", "travaux_acquisition": "5000", "frais_agence": "8000", "valeur_venale_acquisition": "205000", "prets": prets}); return e
def norm(t):
    t = re.sub(r"Sauvegardé\s*\d\d:\d\d", "Sauvegardé HH:MM", t)   # horloge de sauvegarde : instable d'une minute à l'autre
    return re.sub(r"\s+", " ", t.replace("\u202f", " ").replace("\xa0", " ")).strip()
def num(s):
    s = norm(s).replace("(", "-").replace(")", "").replace("−", "-").replace("x", "").replace("✓", "").replace("⚠", "")
    m = re.search(r"-?\d[\d ]*(?:[.,]\d+)?", s); return float(m.group(0).replace(" ", "").replace(",", ".")) if m else None
def body(S):
    return norm(S.page.evaluate("""()=>{const c=document.querySelector('main')?document.querySelector('main').cloneNode(true):document.body.cloneNode(true);
      c.querySelectorAll('script,style,[data-testid=charges-signal-resultats]').forEach(e=>e.remove());
      c.querySelectorAll('input,select').forEach(i=>{i.insertAdjacentText('afterend',' ['+i.value+'] ')});return c.textContent;}"""))
def header_alerte(S):
    S.page.wait_for_timeout(500)
    t = norm(S.page.evaluate("document.body.innerText"))[:400]   # pastille d'alertes de l'en-tête (pas de balise <header> dans l'application)
    return "erreur" if re.search(r"\d+ erreur", t) else ("ok" if "Données OK" in t else t[:60])
def flux_detail(S):
    S.tab("Flux de trésorerie"); S.page.wait_for_timeout(500); S.page.get_by_test_id("flux-view-detail").click(); S.page.wait_for_timeout(700)
    rows = S.page.evaluate("[...document.querySelectorAll('table tr')].map(r=>[...r.children].map(c=>c.innerText.trim().replace(/\\n/g,' ')))")
    d = {}
    for r in rows:
        if r and r[0]: d[norm(r[0])] = [norm(x) for x in r[1:]]
    return d
def row(d, prefix):
    for k, v in d.items():
        if k.startswith(prefix): return v
    return None
def flux_synth(S):
    S.tab("Flux de trésorerie"); S.page.wait_for_timeout(500)
    t = norm(S.page.get_by_test_id("flux-synthese").inner_text())
    g = lambda lab: (re.search(lab + r"\s+([^\sA-Za-zÀ-ÿ][^A-Za-zÀ-ÿ]*|—)", t) or [None, None])[1]
    return {"ftdi": g("FTDI"), "cf": g("CASH FLOW MENSUEL"), "dscr": g("DSCR ANNUEL")}

with sync_playwright() as p:
    # ── A. prêt à 0 % : cas de référence, Projection ──
    e = scenario(LEGACY, [P("40000", "10", "0", i="p1")], "zero")
    R = Sess(p, REF, [e], "zero"); al_avant = header_alerte(R); avant = flux_synth(R); R.tab("Flux de trésorerie"); R.page.wait_for_timeout(400)
    R.page.screenshot(path=f"{OUT}/flux_synthese_avant_taux_zero.png"); dref = flux_detail(R); R.close()
    S = Sess(p, NEW, [e], "zero"); pg = S.page; al_apres = header_alerte(S); apres = flux_synth(S)
    S.tab("Flux de trésorerie"); pg.wait_for_timeout(400); pg.screenshot(path=f"{OUT}/flux_synthese_apres_taux_zero.png")
    print("AVANT", avant, al_avant, "| APRÈS", apres, al_apres)
    check("[A] AVANT correctif : remboursement ignoré (FTDI = CAF = 4 788 €, DSCR indisponible)", num(avant["ftdi"]) == 4788 and (avant["dscr"].strip() in ("", "—")), str(avant))
    check("[A] APRÈS : FTDI = CAF − 4 000 = 788 €, cash-flow mensuel 66 €, DSCR 1,20x", num(apres["ftdi"]) == 788 and num(apres["cf"]) == 66 and abs(num(apres["dscr"]) - 1.20) < 0.005, str(apres))
    check("[A] alerte : « 1 erreur » avant → « Données OK » après (0 % explicite n'est plus un taux manquant)", al_avant == "erreur" and al_apres == "ok", f"{al_avant} / {al_apres}")
    d = flux_detail(S); pg.screenshot(path=f"{OUT}/flux_detail_apres_taux_zero.png")
    crd = row(d, "Capital restant dû"); inv = row(d, "Flux d'investissement (remboursement"); ann = row(d, "Annuité totale"); dscr = row(d, "DSCR")
    attendu_crd = [40000, 36000, 32000, 28000, 24000, 20000, 16000, 12000, 8000, 4000, 0, 0, 0]
    check("[A] CRD An.0 → An.10 = 40 000, 36 000, …, 4 000, 0 puis 0 (jamais négatif)", [num(x) for x in crd[:13]] == attendu_crd, str(crd[:13]))
    check("[A] remboursement de capital 4 000 €/an sur 10 ans, rien ensuite", [num(x) for x in inv[1:11]] == [-4000] * 10 and inv[11] == "—" and inv[12] == "—", str(inv[:14]))
    check("[A] annuité 4 000 €/an sur 10 ans (intérêts nuls), rien après ; DSCR défini sur les 10 ans", [num(x) for x in ann[1:11]] == [-4000] * 10 and ann[11] == "—" and all(re.match(r"[\d.]+x", x) for x in dscr[1:11]) and dscr[11] == "—", f"{ann[:12]} {dscr[:12]}")
    check("[A] AVANT correctif : CRD 0 et remboursement absents du Détail comptable (anomalie reproduite)", [num(x) for x in row(dref, "Capital restant dû")[:3]] == [0, 0, 0] or set(row(dref, "Capital restant dû")[1:11]) <= {"—", "0", "0 "}, str(row(dref, "Capital restant dû")[:6]))
    errs = [l for l in S.logs if l[0] in ("error", "pageerror")]; check("[A] 0 erreur console", not errs, str(errs[:2]))
    # Bien & Financement toujours cohérent (Sprint 42)
    S.tab("Bien & Financement"); pg.wait_for_timeout(500); m = pg.get_by_test_id("bien-kpi-mensualite-valeur").inner_text()
    check("[A] Synthèse Bien & Financement : 333 €/mois, cohérente avec l'annuité du moteur (333,33 × 12 = 4 000)", num(m) == 333, m); S.close()
    # ── B. 0 % + ADI ──
    e = scenario(LEGACY, [P("40000", "10", "0", adi="0.3", i="p1")], "zadi"); S = Sess(p, NEW, [e], "zadi"); d = flux_detail(S)
    ann = row(d, "Annuité totale"); crd = row(d, "Capital restant dû"); inv = row(d, "Flux d'investissement (remboursement")
    check("[B] 0 % + ADI 0,3 % : annuité = 4 000 + ADI sur CRD (120 €, 108 €, …) ; remboursement de capital et CRD indépendants de l'ADI", [num(x) for x in ann[1:4]] == [-4120, -4108, -4096] and [num(x) for x in inv[1:11]] == [-4000] * 10 and [num(x) for x in crd[:12]] == attendu_crd[:11] + [0], f"{ann[:5]} {inv[:4]} {crd[:12]}"); S.close()
    # ── C. multi-prêts 3,5 % + 0 % : l'écart avec l'archive Sprint 42 est EXACTEMENT le prêt à 0 % ──
    pr = [P("150000", "20", "3.5", adi="0.3", i="p1"), P("40000", "10", "0", i="p2")]
    for mode, base in [("proj", LEGACY), ("retro", RETRO_REEL)]:
        e = scenario(base, pr, "multi"); dd = []
        for port in (REF, NEW):
            S = Sess(p, port, [e], "multi"); dd.append(flux_detail(S)); S.close()
        a0, a1 = row(dd[0], "Annuité totale"), row(dd[1], "Annuité totale"); c0, c1 = row(dd[0], "Capital restant dû"), row(dd[1], "Capital restant dû")
        nn = min(len(a0), len(a1), 11)   # colonnes disponibles (An.0 … An.10) : le rétrospectif n'en affiche que quelques-unes
        ecarts = [(num(a1[i]) or 0) - (num(a0[i]) or 0) for i in range(1, nn)]
        check(f"[{mode}] C. annuité agrégée : avant + (−4 000 €/an) pendant 10 ans (écart = le prêt à 0 %)", all(abs(x + 4000) <= 1 for x in ecarts), str(ecarts))
        ec_crd = [(num(c1[i]) or 0) - (num(c0[i]) or 0) for i in range(0, nn)]
        # An.0 : le CRD affiché est déjà le capital emprunté total avant correctif (écart 0) ; ensuite l'écart est le CRD du prêt à 0 %
        # Rétrospectif : le CRD affiché vient des remboursements SAISIS (règle existante pour tous les prêts, positifs ou non) → inchangé ; seule l'annuité théorique suit l'échéancier.
        att = (lambda i: 0) if mode == "retro" else (lambda i: 0 if i == 0 else 40000 - 4000 * i)
        check(f"[{mode}] C. CRD agrégé : " + ("inchangé (calculé à partir des remboursements saisis)" if mode == "retro" else "avant + CRD du prêt à 0 % (36 000, 32 000, …)"), all(abs(ec_crd[i] - att(i)) <= 1 for i in range(nn)), str(ec_crd))
        if len(a0) > 11 and len(a1) > 11:
            a11 = (num(a1[11]), num(a0[11])); check(f"[{mode}] C. après l'échéance du prêt à 0 % (An.11) : plus de remboursement de ce prêt", a11[0] == a11[1], str(a11))
    # ── D. non-régression : taux positifs, tous écrans identiques avant/après ──
    onglets = ["Bien & Financement", "Régime Fiscal", "Performance", "Plus-value", "Synthèse", "Indicateurs financiers", "Graphiques"]
    pos = [P("150000", "20", "3.5", adi="0.3", i="p1"), P("40000", "10", "2", i="p2")]
    for mode, base in [("proj", LEGACY), ("retro", RETRO_REEL)]:
        e = scenario(base, pos, "pos"); txt = []
        for port in (REF, NEW):
            S = Sess(p, port, [e], "pos"); t = {}
            for o in onglets:
                S.tab("Flux de trésorerie") if o in ("Régime Fiscal",) else None
                S.tab(o); S.page.wait_for_timeout(700); t[o] = body(S)
            S.tab("Flux de trésorerie"); S.page.wait_for_timeout(500); t["flux-synthese"] = norm(S.page.get_by_test_id("flux-synthese").inner_text()); t["flux-detail"] = flux_detail(S); t["alerte"] = header_alerte(S)
            txt.append(t); S.close()
        for o in list(txt[0].keys()):
            ok = txt[0][o] == txt[1][o]; check(f"[{mode}] D. taux positifs : « {o} » identique avant/après", ok)
            if not ok and isinstance(txt[0][o], str):
                import difflib; sm = difflib.SequenceMatcher(None, txt[0][o], txt[1][o], autojunk=False)
                print("   diff:", [(txt[0][o][max(0, i1 - 40):i2 + 40], txt[1][o][max(0, j1 - 40):j2 + 40]) for t_, i1, i2, j1, j2 in sm.get_opcodes() if t_ != "equal"][:2])
    # ── E. taux ABSENT : comportement antérieur conservé ──
    for nom, pret in {"taux vide": P("40000", "10", "", i="p1"), "taux vide + ADI": P("40000", "10", "", adi="0.3", i="p1")}.items():
        e = scenario(LEGACY, [pret], "abs"); t = []
        for port in (REF, NEW):
            S = Sess(p, port, [e], "abs"); S.tab("Flux de trésorerie"); S.page.wait_for_timeout(500); t.append((flux_synth(S), flux_detail(S), header_alerte(S))); S.close()
        check(f"[E] {nom} : Flux (synthèse + détail) identique à l'archive Sprint 42, alerte « erreur » conservée, aucun remboursement inventé", t[0] == t[1] and t[1][2] == "erreur" and set(row(t[1][1], "Capital restant dû")[1:6]) <= {"—", "0"}, str(t[1][2]))
    # ── F. saisie en direct dans Bien & Financement : 3,5 % → 0 % → champ vidé ──
    e = scenario(LEGACY, [P("40000", "10", "3.5", i="p1")], "live"); S = Sess(p, NEW, [e], "live"); pg = S.page
    def regler(val):
        S.tab("Bien & Financement"); pg.wait_for_timeout(400); pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(300)
        f = pg.locator("label", has_text=re.compile("Taux d'intérêt")).first.locator("xpath=ancestor::div[2]").locator("input"); f.click(); f.fill(val); pg.keyboard.press("Tab"); pg.wait_for_timeout(300)
    etat = {}
    for val in ["3.5", "0", ""]:
        regler(val); d = flux_detail(S); etat[val] = (num(row(d, "Annuité totale")[1]) if row(d, "Annuité totale")[1] != "—" else None, num(row(d, "Capital restant dû")[1]), header_alerte(S))
    print("live:", etat)
    check("[F] saisie en direct : 3,5 % → annuité ≈ 4 747 € ; 0 % → 4 000 € et CRD An.1 36 000 € ; champ vidé → aucun échéancier + alerte « taux manquant »",
          abs(abs(etat["3.5"][0]) - 12 * 395.6) < 12 and etat["0"][0] == -4000 and etat["0"][1] == 36000 and etat["0"][2] == "ok" and etat[""][0] is None and etat[""][2] == "erreur", str(etat))
    errs = [l for l in S.logs if l[0] in ("error", "pageerror")]; check("[F] 0 erreur console", not errs, str(errs[:2])); S.close()
    # ── G. Rétrospectif avec un prêt à 0 % ──
    e = scenario(RETRO_REEL, [P("40000", "10", "0", i="p1")], "rz"); S = Sess(p, NEW, [e], "rz"); d = flux_detail(S); S.page.screenshot(path=f"{OUT}/flux_detail_retro_taux_zero.png")
    ann = row(d, "Annuité totale"); check("[G] Rétrospectif : le prêt à 0 % alimente l'annuité théorique (4 000 €) comme en Projection", num(ann[1]) == -4000, str(ann[:5]))
    errs = [l for l in S.logs if l[0] in ("error", "pageerror")]; check("[G] 0 erreur console", not errs, str(errs[:2])); S.close()
print(sum(1 for _, c in res if c), "/", len(res))
