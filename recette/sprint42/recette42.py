import sys, os, re, copy
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from playwright.sync_api import sync_playwright
from lib2 import Sess, LEGACY, RETRO_REEL
NEW = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
REF = int(sys.argv[2]) if len(sys.argv) > 2 else 5191   # archive Sprint 41 (avant correctif)
OUT = sys.argv[3] if len(sys.argv) > 3 else "recette/sprint42/captures"
res = []
def check(n, c, extra=""):
    res.append((n, bool(c))); print(("OK  " if c else "KO  ") + n + (f"  {extra}" if (extra and not c) else ""))
P = lambda cap, d, t, adi="0", fc="0", fd="0", i="p": {"id": i, "label": f"Prêt {i}", "montant_emprunt": cap, "duree_emprunt": d, "taux_emprunt": t, "taux_adi": adi, "frais_caution": fc, "frais_dossier": fd}
def scenario(base, prets, sid):
    e = copy.deepcopy(base); e["id"] = sid
    e["bien"].update({"nom": sid, "prix_achat": "200000", "frais_notaire": "15000", "travaux_acquisition": "5000", "frais_agence": "8000", "valeur_venale_acquisition": "205000", "prets": prets}); return e
num = lambda s: float(re.sub(r"[^\d,\-−]", "", s).replace("−", "-").replace(",", ".")) if s and re.search(r"\d", s) else None
def norm(t): return re.sub(r"\s+", " ", t.replace("\u202f", " ").replace("\xa0", " ")).strip()
def body(S):
    return norm(S.page.evaluate("""()=>{const c=document.querySelector('main')?document.querySelector('main').cloneNode(true):document.body.cloneNode(true);
      c.querySelectorAll('script,style,[data-testid=charges-signal-resultats]').forEach(e=>e.remove());
      c.querySelectorAll('input,select').forEach(i=>{i.insertAdjacentText('afterend',' ['+i.value+'] ')});return c.textContent;}"""))
def kpi(pg, k): return pg.get_by_test_id(f"bien-kpi-{k}-valeur").inner_text()
def card_vals(pg, lab):
    return pg.evaluate("""(lab)=>[...document.querySelectorAll('label')].filter(l=>l.textContent.trim().startsWith(lab)).map(l=>l.closest('div').parentElement.innerText.replace(/\\n/g,' '))""", lab)
def open_bien(S): S.tab("Bien & Financement"); S.page.wait_for_timeout(500)

with sync_playwright() as p:
    # ── A. prêt unique à 0 % ──
    for mode, base in [("proj", LEGACY), ("retro", RETRO_REEL)]:
        e = scenario(base, [P("40000", "10", "0", i="p1")], "zero")
        S = Sess(p, REF, [e], "zero"); open_bien(S); avant = kpi(S.page, "mensualite"); S.close()
        S = Sess(p, NEW, [e], "zero"); pg = S.page; open_bien(S)
        m = kpi(pg, "mensualite"); print(mode, "avant:", avant, "après:", m)
        check(f"[{mode}] A. AVANT correctif : mensualité 0 / « — » (anomalie reproduite sur l'archive Sprint 41)", num(avant) in (None, 0.0) or avant.strip() == "—", avant)
        check(f"[{mode}] A. APRÈS : Synthèse affiche 333 €/mois (333,33 arrondi à l'euro par le format monétaire existant)", num(m) == 333 and "/mois" in m, m)
        if mode == "proj": pg.screenshot(path=f"{OUT}/synthese_taux_zero.png")
        pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(400)
        hors = card_vals(pg, "Mensualité hors ADI"); adi = card_vals(pg, "Mensualité ADI incluse"); cout = card_vals(pg, "Coût total hors assurance")
        check(f"[{mode}] A. carte de prêt : mensualité hors ADI 333 €/mois", len(hors) == 1 and num(re.sub(r".*?(\d[\d\s\u202f\xa0]*)€.*", r"\1", hors[0])) == 333, str(hors))
        check(f"[{mode}] A. carte de prêt : ADI incluse « — » (ADI 0), coût hors assurance « — » (aucun intérêt, pas de « 0 € » parasite)", "—" in adi[0] and "—" in cout[0], f"{adi} {cout}")
        errs = [l for l in S.logs if l[0] in ("error", "pageerror")]
        check(f"[{mode}] A. 0 erreur console", not errs, str(errs[:2])); S.close()
    # ── B. 0 % avec ADI ──
    e = scenario(LEGACY, [P("40000", "10", "0", adi="0.3", i="p1")], "zeroadi")
    S = Sess(p, NEW, [e], "zeroadi"); pg = S.page; open_bien(S); m = kpi(pg, "mensualite")
    check("[B] 0 % + ADI 0,3 % : mensualité = 333,33 + 10,00 = 343 €/mois", num(m) == 343, m)
    pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(400)
    hors = card_vals(pg, "Mensualité hors ADI")[0]; adi = card_vals(pg, "Mensualité ADI incluse")[0]
    check("[B] carte : hors ADI 333 € ; ADI incluse 343 €", "333" in hors and "343" in adi, f"{hors} | {adi}")
    S.close()
    # ── C. plusieurs prêts : taux positif + taux 0 % ──
    for mode, base in [("proj", LEGACY), ("retro", RETRO_REEL)]:
        pr = [P("150000", "20", "3.5", adi="0.3", fc="1800", fd="900", i="p1"), P("40000", "10", "0", i="p2")]
        e = scenario(base, pr, "multi")
        S = Sess(p, REF, [e], "multi"); open_bien(S); avant = kpi(S.page, "mensualite"); S.close()
        S = Sess(p, NEW, [e], "multi"); pg = S.page; open_bien(S); m = kpi(pg, "mensualite"); print(mode, "multi avant:", avant, "après:", m)
        check(f"[{mode}] C. AVANT : seule la mensualité du prêt à taux positif comptait (907 €)", num(avant) == 907, avant)
        check(f"[{mode}] C. APRÈS : 907,44 + 333,33 = 1 240,77 → 1 241 €/mois", num(m) == 1241, m)
        if mode == "proj": pg.screenshot(path=f"{OUT}/synthese_plusieurs_prets.png")
        pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(400)
        cards = [num(re.sub(r".*?(\d[\d\s\u202f\xa0]*)€.*", r"\1", c)) for c in card_vals(pg, "Mensualité hors ADI")]
        adis = card_vals(pg, "Mensualité ADI incluse")
        indiv = (num(re.sub(r".*?(\d[\d\s\u202f\xa0]*)€.*", r"\1", adis[0])) if "—" not in adis[0] else cards[0]) + cards[1]
        check(f"[{mode}] C. Synthèse = somme des mensualités individuelles des cartes (±1 € d'arrondi)", abs(num(m) - indiv) <= 1, f"{m} vs {indiv} {cards}")
        box = pg.get_by_test_id("bien-section-indicateurs").inner_text()
        ti = re.search(r"Total intérêts\s*([\d\s\u202f\xa0]+)€", box, re.I)
        check(f"[{mode}] C. total intérêts = intérêts du seul prêt à taux positif (58 786 €), le prêt à 0 % n'en ajoute ni n'en retranche", ti and abs(num(ti.group(1)) - 58786) <= 1, box[:200])
        errs = [l for l in S.logs if l[0] in ("error", "pageerror")]; check(f"[{mode}] C. 0 erreur console", not errs, str(errs[:2])); S.close()
    # ── D. non-régression : deux prêts à taux positifs → écrans strictement identiques avant/après ──
    for mode, base in [("proj", LEGACY), ("retro", RETRO_REEL)]:
        e = scenario(base, [P("150000", "20", "3.5", adi="0.3", fc="1800", fd="900", i="p1"), P("40000", "10", "2", fc="400", fd="300", i="p2")], "pos")
        t = []
        for port in (REF, NEW):
            S = Sess(p, port, [e], "pos"); open_bien(S); S.page.wait_for_timeout(900); a = body(S); S.page.get_by_test_id("bien-view-detail").click(); S.page.wait_for_timeout(900); t.append((a, body(S))); S.close()
        check(f"[{mode}] D. taux positifs : Synthèse identique avant/après", t[0][0] == t[1][0]); check(f"[{mode}] D. taux positifs : Détail (cartes, indicateurs, TEG, récapitulatif) identique avant/après", t[0][1] == t[1][1])
    # ── E. données incomplètes dans l'interface ──
    cas = {"taux vide": P("40000", "10", ""), "durée vide": P("40000", "", "0"), "capital vide": P("", "10", "0"), "durée 0": P("40000", "0", "0")}
    for nom, pret in cas.items():
        e = scenario(LEGACY, [pret], "inc"); S = Sess(p, NEW, [e], "inc"); pg = S.page; open_bien(S)
        txt = pg.get_by_test_id("bien-synthese").inner_text()
        check(f"[E] {nom} : mensualité « — », aucun NaN / Infinity / undefined", "NaN" not in txt and "Infinity" not in txt and "undefined" not in txt and kpi(pg, "mensualite").strip() == "—", kpi(pg, "mensualite"))
        pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(300); dt = pg.get_by_test_id("bien-detail").inner_text()
        errs = [l for l in S.logs if l[0] in ("error", "pageerror")]
        check(f"[E] {nom} : Détail sans NaN / Infinity, 0 erreur console", "NaN" not in dt and "Infinity" not in dt and not errs, str(errs[:2])); S.close()
    # ── F. saisie en direct : passer le taux de 3,5 % à 0 % puis revenir ──
    e = scenario(LEGACY, [P("40000", "10", "3.5", i="p1")], "live"); S = Sess(p, NEW, [e], "live"); pg = S.page; open_bien(S); m35 = kpi(pg, "mensualite")
    pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(300)
    f = pg.locator("label", has_text=re.compile("Taux d'intérêt")).first.locator("xpath=ancestor::div[2]").locator("input")
    f.click(); f.fill("0"); pg.keyboard.press("Tab"); pg.wait_for_timeout(300)
    pg.get_by_test_id("bien-view-synthese").click(); pg.wait_for_timeout(300); m0 = kpi(pg, "mensualite")
    pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(300)
    f = pg.locator("label", has_text=re.compile("Taux d'intérêt")).first.locator("xpath=ancestor::div[2]").locator("input")
    f.click(); f.fill(""); pg.keyboard.press("Tab"); pg.wait_for_timeout(300)
    pg.get_by_test_id("bien-view-synthese").click(); pg.wait_for_timeout(300); mv = kpi(pg, "mensualite")
    print("live:", m35, m0, mv)
    check("[F] saisie en direct : 3,5 % → 396 €/mois ; 0 → 333 €/mois ; champ vidé → « — »", num(m35) == 396 and num(m0) == 333 and mv.strip() == "—", f"{m35} {m0} {mv}"); S.close()
print(sum(1 for _, c in res if c), "/", len(res))
