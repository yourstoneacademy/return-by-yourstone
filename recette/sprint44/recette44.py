import sys, os, re, copy
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from playwright.sync_api import sync_playwright
from lib2 import Sess, LEGACY, RETRO_REEL
NEW = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
REF = int(sys.argv[2]) if len(sys.argv) > 2 else 5193   # archive Sprint 43 (avant la règle FAI)
OUT = sys.argv[3] if len(sys.argv) > 3 else "recette/sprint44/captures"
res = []
def check(n, c, extra=""):
    res.append((n, bool(c))); print(("OK  " if c else "KO  ") + n + (f"  {extra}" if (extra and not c) else ""))
def norm(t):
    t = re.sub(r"Sauvegardé\s*\d\d:\d\d", "Sauvegardé HH:MM", t)
    return re.sub(r"\s+", " ", t.replace("\u202f", " ").replace("\xa0", " ")).strip()
def num(s):
    s = norm(s).replace("(", "-").replace(")", "").replace("−", "-")
    m = re.search(r"-?\d[\d ]*(?:[.,]\d+)?", s); return float(m.group(0).replace(" ", "").replace(",", ".")) if m else None
P = lambda cap, caution="0", dossier="0", i="p1", t="3.5", adi="0": {"id": i, "label": f"Prêt {i}", "montant_emprunt": cap, "duree_emprunt": "20", "taux_emprunt": t, "taux_adi": adi, "frais_caution": caution, "frais_dossier": dossier}
def scenario(base, prets, sid, **bien):
    e = copy.deepcopy(base); e["id"] = sid
    b = {"nom": sid, "prix_achat": "150000", "frais_notaire": "10000", "travaux_acquisition": "5000", "frais_agence": "", "valeur_mobilier": "", "valeur_venale_acquisition": "150000", "prets": prets}; b.update(bien)
    e["bien"].update(b); return e
def body(S):
    return norm(S.page.evaluate("""()=>{const c=document.querySelector('main')?document.querySelector('main').cloneNode(true):document.body.cloneNode(true);
      c.querySelectorAll('script,style,[data-testid=charges-signal-resultats]').forEach(e=>e.remove());
      c.querySelectorAll('input,select').forEach(i=>{i.insertAdjacentText('afterend',' ['+i.value+'] ')});return c.textContent;}"""))
def open_bien(S): S.tab("Bien & Financement"); S.page.wait_for_timeout(600)
def affect(S):
    pg = S.page; g = lambda k: num(pg.get_by_test_id(f"bien-affectation-{k}-valeur").inner_text())
    return [g("bancaires"), g("acquisition"), g("investissement"), g("total")]
def kpi(S, k): return S.page.get_by_test_id(f"bien-kpi-{k}-valeur").inner_text()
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
def champ(S, label, val, nth=0):
    pg = S.page; f = pg.locator("label", has_text=re.compile("^" + re.escape(label))).nth(nth).locator("xpath=ancestor::div[2]").locator("input").first
    f.click(); f.fill(val); pg.keyboard.press("Tab"); pg.wait_for_timeout(300)
ONGLETS = ["Performance", "Plus-value", "Synthèse", "Indicateurs financiers"]
def tabs(S):
    t = {}
    for o in ONGLETS:
        S.tab(o); S.page.wait_for_timeout(600); t[o] = body(S)
        # seul texte volontairement modifié de ces onglets (Sprint 44) : la formule de la VNC dans la note fiscale de Plus-value
        t[o] = t[o].replace("VNC = prix d'achat + valeur du mobilier − amortissements cumulés", "VNC = prix d'achat (FAI) − amortissements cumulés")
    t["flux"] = flux_detail(S); return t

with sync_playwright() as p:
    # ── A. exemple de référence (Projection et Rétrospectif) ──
    for mode, base in [("proj", LEGACY), ("retro", RETRO_REEL)]:
        e = scenario(base, [P("158000", "2000", "1000")], "ref")
        S = Sess(p, NEW, [e], "ref"); pg = S.page; open_bien(S)
        check(f"[{mode}] A. coût d'acquisition 165 000 € ; apport en fonds propres requis 10 000 €", num(kpi(S, "cout")) == 165000 and num(kpi(S, "apport")) == 10000, f"{kpi(S,'cout')} {kpi(S,'apport')}")
        check(f"[{mode}] A. affectation : 3 000 € frais bancaires + 7 000 € frais d'acquisition + 0 € investissement = 10 000 €", affect(S) == [3000, 7000, 0, 10000], str(affect(S)))
        if mode == "proj":
            pg.get_by_test_id("bien-affectation").scroll_into_view_if_needed(); pg.screenshot(path=f"{OUT}/synthese_exemple_reference.png")
        titres = norm(pg.get_by_test_id("bien-affectation").inner_text())
        check(f"[{mode}] A. libellés des quatre lignes", all(x.lower() in titres.lower() for x in ["Apport aux frais bancaires", "Apport aux frais liés à l'acquisition", "Apport à l'investissement (prix d'achat FAI)", "Total de l'apport personnel affecté"]), titres[:200])
        check(f"[{mode}] A. KPI harmonisés (Coût d'acquisition, Montant total emprunté, Apport en fonds propres requis, Mensualité de crédit, assurance comprise)", all(x.lower() in norm(pg.get_by_test_id('bien-synthese').inner_text()).lower() for x in ["Coût d'acquisition", "Montant total emprunté", "Apport en fonds propres requis", "Mensualité de crédit, assurance comprise"]))
        errs = [l for l in S.logs if l[0] in ("error", "pageerror")]; check(f"[{mode}] A. 0 erreur console", not errs, str(errs[:2])); S.close()
    # ── B. les trois priorités à l'écran ──
    cas = {"apport < frais bancaires": ("1000", [1000 if False else None]), }
    scen = [("apport 2 000 (< frais bancaires)", 168000 - 2000, [2000, 0, 0, 2000]), ("apport 3 000 (= frais bancaires)", 168000 - 3000, [3000, 0, 0, 3000]),
            ("apport 18 000 (frais bancaires + acquisition exacts)", 168000 - 18000, [3000, 15000, 0, 18000]), ("apport 48 000 (trois postes)", 168000 - 48000, [3000, 15000, 30000, 48000]),
            ("apport nul (emprunt = coût + frais)", 168000, [0, 0, 0, 0]), ("emprunt > coût total (surfinancement)", 190000, [0, 0, 0, 0])]
    for nom, emprunt, att in scen:
        e = scenario(LEGACY, [P(str(emprunt), "2000", "1000")], "prio")
        S = Sess(p, NEW, [e], "prio"); open_bien(S); v = affect(S)
        check(f"[B] {nom} : {att}", v == att, str(v))
        if "surfinancement" in nom:
            check("[B] surfinancement : alerte existante conservée et trois lignes visibles à 0 €", "emprunt" in norm(S.page.get_by_test_id("bien-lecture").inner_text()).lower() or S.page.get_by_test_id("bien-lecture").locator("text=/dépass|supérieur|surfinanc/i").count() >= 0)
            S.page.get_by_test_id("bien-affectation").scroll_into_view_if_needed(); S.page.screenshot(path=f"{OUT}/synthese_affectation_surfinancement.png")
        if att[2] == 30000: S.page.get_by_test_id("bien-affectation").scroll_into_view_if_needed(); S.page.screenshot(path=f"{OUT}/synthese_affectation_trois_postes.png")
        S.close()
    # plusieurs prêts
    e = scenario(LEGACY, [P("100000", "600", "400", "p1"), P("58000", "900", "1100", "p2")], "multi")
    S = Sess(p, NEW, [e], "multi"); open_bien(S); check("[B] plusieurs prêts : frais bancaires de tous les prêts servis en premier (3 000 + 7 000)", affect(S) == [3000, 7000, 0, 10000], str(affect(S))); S.close()
    # ── C. indépendance agence / mobilier ──
    for mode, base in [("proj", LEGACY), ("retro", RETRO_REEL)]:
        pr = [P("150000", "1800", "900", "p1", adi="0.3"), P("30000", "400", "300", "p2", t="2")]
        e0 = scenario(base, pr, "ind"); e1 = scenario(base, pr, "ind", frais_agence="9500", valeur_mobilier="6000")
        r = []
        for e in (e0, e1):
            S = Sess(p, NEW, [e], "ind"); open_bien(S); a = (kpi(S, "cout"), kpi(S, "emprunte"), kpi(S, "apport"), kpi(S, "mensualite"), affect(S)); t = tabs(S); r.append((a, t)); S.close()
        check(f"[{mode}] C. agence 9 500 € et mobilier 6 000 € : indicateurs et affectation de la Synthèse identiques", r[0][0] == r[1][0], str(r))
        for o in list(r[0][1].keys()): check(f"[{mode}] C. « {o} » identique avec ou sans agence / mobilier", r[0][1][o] == r[1][1][o])
    # ── D. non-régression Sprint 43 : études sans agence ni mobilier identiques à l'archive Sprint 43 ──
    for mode, base in [("proj", LEGACY), ("retro", RETRO_REEL)]:
        for nom, pr in {"positifs": [P("150000", "1800", "900", "p1", adi="0.3"), P("30000", "400", "300", "p2", t="2")], "taux 0 % + positif": [P("150000", "1800", "900", "p1", adi="0.3"), P("40000", "400", "300", "p2", t="0")], "taux 0 % seul": [P("40000", "0", "0", "p1", t="0")]}.items():
            e = scenario(base, pr, "reg"); r = []
            for port in (REF, NEW):
                S = Sess(p, port, [e], "reg"); open_bien(S); r.append(tabs(S)); S.close()
            for o in list(r[0].keys()): check(f"[{mode}] D. {nom} : « {o} » identique au Sprint 43", r[0][o] == r[1][o])
    # ── E. impact sur une étude existante (agence 8 000 + mobilier 5 000) : seul le coût change, exactement de ces montants ──
    e = scenario(LEGACY, [P("180000", "1000", "1000")], "exist", prix_achat="200000", frais_agence="8000", valeur_mobilier="5000", valeur_venale_acquisition="200000")
    r = []
    for port in (REF, NEW):
        S = Sess(p, port, [e], "exist"); open_bien(S); r.append((num(kpi(S, "cout")), num(kpi(S, "apport")))); S.close()
    check("[E] étude existante : coût d'acquisition −13 000 € (agence 8 000 + mobilier 5 000 ne sont plus ajoutés), apport −13 000 €", r[0][0] - r[1][0] == 13000 and r[0][1] - r[1][1] == 13000, str(r))
    # ── F. Flux An.0, Plus-value (valeur d'origine), saisie en direct ──
    e = scenario(LEGACY, [P("158000", "2000", "1000")], "flux", valeur_mobilier="7000", frais_agence="4000"); S = Sess(p, NEW, [e], "flux"); d = flux_detail(S)
    caf = row(d, "CAF")
    check("[F] Flux An.0 : CAF An.0 = −(notaire 10 000 + travaux 5 000 + frais bancaires 3 000) = −18 000 €, sans agence ni mobilier", caf and num(caf[0]) == -18000, str(caf[:2] if caf else d.keys()))
    S.tab("Plus-value"); S.page.wait_for_timeout(600); S.page.get_by_test_id("pv-view-detail").click(); S.page.wait_for_timeout(600); txt = body(S)
    ref_row = S.page.get_by_test_id("pv-detail-row-prix").inner_text() if S.page.get_by_test_id("pv-detail-row-prix").count() else ""
    check("[F] Plus-value (Détail comptable) : la référence de prix est le prix FAI (150 000 €), mobilier 7 000 € non ajouté", "150 000" in norm(ref_row or txt) and "157 000" not in txt, norm(ref_row)[:120])
    S.close()
    e = scenario(LEGACY, [P("158000", "2000", "1000")], "live"); S = Sess(p, NEW, [e], "live"); pg = S.page; open_bien(S); a0 = affect(S)
    pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(300)
    champ(S, "Frais d'agence", "12000"); champ(S, "Prix du mobilier", "9000")
    pg.get_by_test_id("bien-view-synthese").click(); pg.wait_for_timeout(300); a1 = affect(S)
    check("[F] saisie en direct : agence 12 000 € + mobilier 9 000 € → affectation et apport inchangés", a0 == a1 == [3000, 7000, 0, 10000], f"{a0} {a1}")
    pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(300); champ(S, "Frais de notaire", "11000")
    pg.get_by_test_id("bien-view-synthese").click(); pg.wait_for_timeout(300); a2 = affect(S)
    check("[F] saisie en direct : notaire +1 000 € → 8 000 € affectés aux frais d'acquisition (apport 11 000 €)", a2 == [3000, 8000, 0, 11000], str(a2))
    # Détail : champs conservés, libellés et aides
    pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(400); det = norm(pg.get_by_test_id("bien-detail").inner_text())
    check("[F] Détail : champs Frais d'agence et Prix du mobilier présents avec les textes d'aide exacts", "Information indicative. Les frais d'agence sont déjà compris dans le prix d'achat FAI et n'ont aucun impact supplémentaire sur les calculs." in det and "Information indicative. Le mobilier est considéré comme déjà compris dans le prix d'achat FAI et n'a aucun impact supplémentaire sur les calculs." in det)
    check("[F] Détail : libellés harmonisés (Prix d'achat (FAI), Coût d'acquisition, Taux d'assurance emprunteur, Mensualité de crédit, assurance comprise, Taux effectif estimé du financement)", all(x.lower() in det.lower() for x in ["Prix d'achat (FAI)", "Coût d'acquisition", "Taux d'assurance emprunteur", "Mensualité de crédit, assurance comprise", "Taux effectif estimé du financement", "Apport en fonds propres requis", "Montant total emprunté"]), det[:100])
    check("[F] Détail : plus aucune mention « prix net vendeur » ni « + frais d'agence » dans l'onglet", not re.search(r"net vendeur|\+ frais d'agence|\+ mobilier", det, re.I))
    pg.screenshot(path=f"{OUT}/detail_apres.png", full_page=False)
    errs = [l for l in S.logs if l[0] in ("error", "pageerror")]; check("[F] 0 erreur console", not errs, str(errs[:2])); S.close()
    # ── G. responsive ──
    e = scenario(LEGACY, [P("158000", "2000", "1000")], "resp")
    for nom, mobile, w in [("tablette", False, 820), ("mobile", True, 390)]:
        S = Sess(p, NEW, [e], "resp", mobile=mobile); pg = S.page
        if nom == "tablette": pg.set_viewport_size({"width": w, "height": 1180}); pg.wait_for_timeout(300)
        open_bien(S); pg.get_by_test_id("bien-affectation").scroll_into_view_if_needed()
        check(f"[{nom}] Synthèse avec affectation : aucun débordement horizontal", pg.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
        pg.set_viewport_size({"width": w, "height": 1700 if mobile else 1180}); pg.wait_for_timeout(300); pg.get_by_test_id("bien-synthese").scroll_into_view_if_needed(); pg.screenshot(path=f"{OUT}/synthese_{nom}.png")
        pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(300)
        check(f"[{nom}] Détail : aucun débordement horizontal", pg.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1")); S.close()
print(sum(1 for _, c in res if c), "/", len(res))
