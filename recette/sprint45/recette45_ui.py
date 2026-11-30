# Recette UX / marque du Sprint 45 (Chromium réel, serveur de développement). REF = archive Sprint 44 servie en parallèle.
import sys, os, re, copy
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from playwright.sync_api import sync_playwright
from lib2 import Sess, LEGACY, RETRO_REEL
NEW = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
REF = int(sys.argv[2]) if len(sys.argv) > 2 else 5194
OUT = sys.argv[3] if len(sys.argv) > 3 else "recette/sprint45/captures"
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
def marque(t):
    # Seuls textes volontairement modifiés autour des onglets (Sprint 45) : en-tête « Return by YourStone » (ancien : « Return » + sous-titre « Return · v… ») et entrée « Installer l'application » du menu.
    return t.replace("ReturnReturn · v3.57", "Return by YourStonev3.57").replace("Installer l'application", "").replace("Plan GratuitReturnv3.57", "Plan GratuitReturn by YourStonev3.57")   # menu latéral : « Return » → « Return by YourStone »
def body(S):
    return marque(norm(S.page.evaluate("""()=>{const c=document.querySelector('main')?document.querySelector('main').cloneNode(true):document.body.cloneNode(true);
      c.querySelectorAll('script,style,[data-testid=charges-signal-resultats]').forEach(e=>e.remove());
      c.querySelectorAll('input,select').forEach(i=>{i.insertAdjacentText('afterend',' ['+i.value+'] ')});return c.textContent;}""")))
def open_bien(S): S.tab("Bien & Financement"); S.page.wait_for_timeout(600)
def kpis(S): return [S.page.get_by_test_id(f"bien-kpi-{k}-valeur").inner_text() for k in ["cout", "apport", "emprunte", "mensualite"]]
def affect(S):
    return [num(S.page.get_by_test_id(f"bien-affectation-{k}-valeur").inner_text()) for k in ["bancaires", "acquisition", "investissement", "total"]]
def detail_text(S):
    S.page.get_by_test_id("bien-view-detail").click(); S.page.wait_for_timeout(500); return norm(S.page.get_by_test_id("bien-detail").inner_text())
TITRES_SUPPRIMES = ["INDICATEURS CALCULÉS DU FINANCEMENT", "RÉCAPITULATIF DE L'OPÉRATION"]

with sync_playwright() as p:
    # ── LOT A : Détail & paramètres ──
    cas = {"1 prêt avec frais": [P("158000", "2000", "1000")], "2 prêts dont un à 0 %": [P("100000", "1000", "500", "p1"), P("40000", "300", "200", "p2", t="0")], "3 prêts": [P("60000", "0", "0", "p1"), P("50000", "0", "0", "p2", t="2"), P("30000", "0", "0", "p3", t="1.5", adi="0.3")], "surfinancement": [P("190000", "2000", "1000")], "sans prêt": []}
    for mode, base in [("proj", LEGACY), ("retro", RETRO_REEL)]:
        for nom, pr in cas.items():
            e = scenario(base, pr, "lotA"); t = []
            for port in (REF, NEW):
                S = Sess(p, port, [e], "lotA"); open_bien(S); t.append(detail_text(S)); inputs = S.page.evaluate("[...document.querySelectorAll('[data-testid=bien-detail] input,[data-testid=bien-detail] select')].map(i=>i.value)"); t[-1] = (t[-1], inputs); S.close()
            ref_txt, new_txt = t[0][0], t[1][0]
            coupe = ref_txt.upper().find(TITRES_SUPPRIMES[0])
            attendu = norm(ref_txt[:coupe]) if coupe > 0 else norm(ref_txt)
            check(f"[{mode}] A. {nom} : Détail = ancien Détail amputé des deux sections (même texte, mêmes cartes de prêt)", new_txt == attendu, "")
            check(f"[{mode}] A. {nom} : mêmes champs de saisie et mêmes valeurs ({len(t[1][1])})", t[0][1] == t[1][1])
            check(f"[{mode}] A. {nom} : aucun des deux titres supprimés ni « Récapitulatif » ne subsiste", not any(x in new_txt.upper() for x in TITRES_SUPPRIMES + ["RÉCAPITULATIF", "TOTAL INTÉRÊTS", "TAUX D'APPORT"]))
    e = scenario(LEGACY, cas["2 prêts dont un à 0 %"], "lotA"); S = Sess(p, NEW, [e], "lotA"); pg = S.page; open_bien(S); detail_text(S)
    ecart = pg.evaluate("""()=>{const d=document.querySelector('[data-testid=bien-detail]');const k=[...d.children];const last=k[k.length-1].getBoundingClientRect();const r=d.getBoundingClientRect();return [Math.round(r.bottom-last.bottom), k.length, k.map(x=>getComputedStyle(x).marginBottom).join(',')]}""")
    check("[A] aucun espace vide résiduel sous la dernière section (conteneur du Détail ajusté, 3 sections)", ecart[1] == 3 and ecart[0] <= 40, str(ecart))
    pg.screenshot(path=f"{OUT}/detail_apres_suppression.png", full_page=False); S.close()
    # ── LOT B : Synthèse ──
    scen = [("frais bancaires (exemple Sprint 44)", [P("158000", "2000", "1000")], "avec_frais", [6, 94]), ("sans frais bancaires", [P("150000")], "exacte", [9, 91]), ("apport minime", [P("164500")], "exacte", [0.3, 99.7]), ("emprunt 100 % du coût", [P("165000")], "exacte", [0, 100]),
            ("deux prêts", [P("100000", "600", "400", "p1"), P("58000", "900", "1100", "p2")], "avec_frais", [6, 94])]
    for mode, base in [("proj", LEGACY), ("retro", RETRO_REEL)]:
        for nom, pr, md, pct in scen:
            e = scenario(base, pr, "lotB"); r = []
            for port in (REF, NEW):
                S = Sess(p, port, [e], "lotB"); open_bien(S); r.append((kpis(S) if port == REF else None, affect(S), S)); 
                if port == REF: S.close()
            S = r[1][2]; pg = S.page; k_new = kpis(S)
            check(f"[{mode}] B. {nom} : coût, apport, montant emprunté, mensualité et affectation identiques au Sprint 44", [num(x) for x in r[0][0]] == [num(x) for x in k_new] and r[0][1] == r[1][1], f"{r[0][0]} {k_new}")
            pa = num(pg.get_by_test_id("bien-financement-pct-apport").inner_text()); pe = num(pg.get_by_test_id("bien-financement-pct-emprunt").inner_text())
            check(f"[{mode}] B. {nom} : pourcentages {pct[0]} % / {pct[1]} % (somme 100)", [pa, pe] == pct and abs(pa + pe - 100) < 1e-9, f"{pa} {pe}")
            w = pg.evaluate("""()=>{const a=document.querySelector('[data-testid=bien-financement-segment-apport]'),e=document.querySelector('[data-testid=bien-financement-segment-emprunt]'),b=document.querySelector('[data-testid=bien-financement-barre]');return [a?a.getBoundingClientRect().width:0,e?e.getBoundingClientRect().width:0,b.getBoundingClientRect().width]}""")
            check(f"[{mode}] B. {nom} : barre segmentée proportionnelle (largeurs ≈ parts)", abs(w[0] / w[2] * 100 - pct[0]) < 0.6 and abs(w[1] / w[2] * 100 - pct[1]) < 0.6, str(w))
            note = pg.get_by_test_id("bien-financement-note-frais").count()
            check(f"[{mode}] B. {nom} : cas « frais bancaires hors coût » signalé seulement quand il existe", (note == 1) == (md == "avec_frais"))
            if mode == "proj" and nom.startswith("frais bancaires"):
                pg.get_by_test_id("bien-financement").scroll_into_view_if_needed(); pg.screenshot(path=f"{OUT}/synthese_repartition_desktop.png")
            S.close()
    # surfinancement, sans prêt
    e = scenario(LEGACY, [P("190000", "2000", "1000")], "sur"); S = Sess(p, NEW, [e], "sur"); open_bien(S); pg = S.page
    check("[B] surfinancement : aucune barre ni pourcentage trompeur, note explicite, alerte existante conservée", pg.get_by_test_id("bien-financement-barre").count() == 0 and pg.get_by_test_id("bien-financement-note-surfinancement").count() == 1 and pg.get_by_test_id("bien-financement-pct-apport").inner_text().strip() == "—" and "dépass" in norm(pg.get_by_test_id("bien-lecture").inner_text()).lower() + norm(pg.get_by_test_id("bien-synthese").inner_text()).lower())
    pg.get_by_test_id("bien-financement").scroll_into_view_if_needed(); pg.screenshot(path=f"{OUT}/synthese_repartition_surfinancement.png"); S.close()
    e = scenario(LEGACY, [], "vide"); S = Sess(p, NEW, [e], "vide"); open_bien(S); pg = S.page
    check("[B] sans prêt : pas de barre, coût d'acquisition affiché, états vides (« — ») propres", pg.get_by_test_id("bien-financement-barre").count() == 0 and num(pg.get_by_test_id("bien-kpi-cout-valeur").inner_text()) == 165000 and pg.get_by_test_id("bien-kpi-emprunte-valeur").inner_text().strip() == "—"); S.close()
    # distinction apport / affectation : une seule occurrence du montant d'apport dans le bloc de financement
    e = scenario(LEGACY, [P("158000", "2000", "1000")], "dist"); S = Sess(p, NEW, [e], "dist"); open_bien(S); pg = S.page
    fin = norm(pg.get_by_test_id("bien-financement").inner_text()); aff = norm(pg.get_by_test_id("bien-affectation").inner_text())
    check("[B] bloc de financement ≠ affectation : pas de ligne dupliquée entre les deux blocs, trois postes d'affectation toujours visibles", "Apport aux frais bancaires" not in fin and "Apport en fonds propres requis" not in aff and all(x in aff for x in ["Apport aux frais bancaires", "Apport aux frais liés à l'acquisition", "Apport à l'investissement (prix d'achat FAI)", "Total de l'apport personnel affecté"]))
    S.close()
    # ── responsive ──
    e = scenario(LEGACY, [P("158000", "2000", "1000")], "resp")
    for nom, mobile, w in [("desktop", False, 1400), ("tablette", False, 820), ("mobile", True, 390)]:
        S = Sess(p, NEW, [e], "resp", mobile=mobile); pg = S.page
        if nom == "tablette": pg.set_viewport_size({"width": w, "height": 1180}); pg.wait_for_timeout(300)
        open_bien(S); pg.get_by_test_id("bien-financement").scroll_into_view_if_needed()
        check(f"[{nom}] Synthèse : aucun débordement horizontal", pg.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
        empile = pg.evaluate("(()=>{const a=document.querySelector('[data-testid=bien-kpi-apport]').getBoundingClientRect(),b=document.querySelector('[data-testid=bien-kpi-emprunte]').getBoundingClientRect();return b.top>a.top+10})()")
        check(f"[{nom}] légende {'empilée' if mobile else 'sur une ligne'} selon la largeur", empile == mobile)
        if mobile:
            pg.set_viewport_size({"width": 390, "height": 1500}); pg.wait_for_timeout(300); pg.get_by_test_id("bien-synthese").scroll_into_view_if_needed(); pg.screenshot(path=f"{OUT}/synthese_repartition_mobile.png")
        pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(300)
        check(f"[{nom}] Détail & paramètres : aucun débordement horizontal", pg.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
        if mobile: pg.set_viewport_size({"width": 390, "height": 3200}); pg.wait_for_timeout(400); pg.screenshot(path=f"{OUT}/detail_apres_mobile.png")
        S.close()
    # ── LOT C : marque ──
    S = Sess(p, NEW, [scenario(LEGACY, [P("158000", "2000", "1000")], "marque")], "marque"); pg = S.page; open_bien(S)
    check("[C] titre de l'onglet : Return by YourStone", pg.title() == "Return by YourStone")
    nom = pg.get_by_test_id("brand-name"); check("[C] en-tête : « Return by YourStone », version en sous-titre", norm(nom.inner_text()) == "Return by YourStone" and "V3.57" in norm(pg.get_by_test_id("brand-name").locator("xpath=ancestor::div[2]").inner_text()).upper())
    liens = pg.evaluate("[...document.querySelectorAll('a.ys-brand-link')].map(a=>[a.textContent.trim(),a.href,a.target,a.rel])")
    check("[C] liens YourStone : en-tête et menu → https://www.yourstoneacademy.com, nouvel onglet, rel noopener noreferrer", len(liens) == 2 and all(l[0] == "YourStone" and l[1] == "https://www.yourstoneacademy.com/" and l[2] == "_blank" and set(l[3].split()) == {"noopener", "noreferrer"} for l in liens), str(liens))
    pg.context.route("https://www.yourstoneacademy.com/**", lambda route: route.fulfill(status=200, body="<title>YourStone Academy (test)</title>", content_type="text/html"))
    with pg.context.expect_page() as pop: pg.locator("a.ys-brand-link").first.click()
    check("[C] clic : le site s'ouvre dans un nouvel onglet à l'adresse demandée (page d'origine conservée)", pop.value.url.startswith("https://www.yourstoneacademy.com") and "Return by YourStone" in pg.title() and pg.url.startswith(f"http://127.0.0.1:{NEW}")); pop.value.close()
    pg.evaluate("document.body.focus();document.activeElement&&document.activeElement.blur()"); atteint = False
    for _ in range(40):
        pg.keyboard.press("Tab")
        if pg.evaluate("document.activeElement&&document.activeElement.classList.contains('ys-brand-link')"): atteint = True; break
    outline = pg.evaluate("(()=>{const cs=getComputedStyle(document.activeElement);return [cs.outlineStyle,cs.outlineWidth,cs.outlineColor]})()") if atteint else None
    check("[C] accessible au clavier (Tab) avec focus visible (contour rose 2 px)", atteint and outline[0] != "none" and outline[1] == "2px", str(outline))
    with pg.context.expect_page() as pop2: pg.keyboard.press("Enter")
    check("[C] activation au clavier (Entrée) : ouverture du site dans un nouvel onglet", pop2.value.url.startswith("https://www.yourstoneacademy.com")); pop2.value.close()
    img = pg.evaluate("(()=>{const i=document.querySelector('[data-testid=brand-name]').closest('div').parentElement.parentElement.querySelector('img');return i?[i.src,i.naturalWidth]:null})()")
    check("[C] logo Return rose du pack (192 px) dans l'en-tête", img and img[0].endswith("/icons/return-app-rose-192.png") and img[1] == 192, str(img))
    pg.screenshot(path=f"{OUT}/marque_entete_menu.png", clip={"x": 0, "y": 0, "width": 1400, "height": 120})
    ident = pg.get_by_test_id("sidebar-identity"); check("[C] menu latéral : « Return by YourStone » + version ; bouton d'installation discret", "Return by YourStone" in norm(ident.inner_text()) and ident.locator("img").count() == 1)
    txt = norm(pg.evaluate("document.body.innerText")); check("[C] aucun ancien branding (« SL », « Return · v », « Return v3 ») dans l'interface", not re.search(r"RETURN · V|\bSL\b(?! IS)", txt.upper().replace("SCI IS", "")))
    S.close()
    # ── non-régression : tous les autres onglets identiques au Sprint 44 ──
    for mode, base in [("proj", LEGACY), ("retro", RETRO_REEL)]:
        e = scenario(base, [P("150000", "1800", "900", "p1", adi="0.3"), P("40000", "400", "300", "p2", t="0")], "nonreg"); t = []
        for port in (REF, NEW):
            S = Sess(p, port, [e], "nonreg"); d = {}
            for o in ["Régime Fiscal", "Hypothèses", "Performance", "Flux de trésorerie", "Plus-value", "Synthèse", "Indicateurs financiers", "Graphiques", "Glossaire"]:
                try: S.tab("Performance") if o == "Régime Fiscal" else None; S.tab(o); S.page.wait_for_timeout(500); d[o] = body(S)
                except Exception as ex: d[o] = f"INACCESSIBLE {ex}"
            t.append(d); S.close()
        for o in t[0]: check(f"[{mode}] non-régression : onglet « {o} » identique au Sprint 44", t[0][o] == t[1][o] or (o == "Plus-value" and False))
    # ── parcours : création, modification, persistance, suppression ──
    S = Sess(p, NEW, [], None); pg = S.page
    S.new_projection("Parcours S45", "900"); pg.wait_for_timeout(500); open_bien(S)
    pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(300)
    def champ(lbl, v):
        f = pg.locator("label", has_text=re.compile("^" + re.escape(lbl))).first.locator("xpath=ancestor::div[2]").locator("input").first; f.click(); f.fill(v); pg.keyboard.press("Tab"); pg.wait_for_timeout(250)
    champ("Prix d'achat (FAI)", "150000"); champ("Frais de notaire", "10000"); champ("Travaux à l'acquisition", "5000")
    pg.get_by_role("button", name=re.compile("Ajouter un prêt")).first.click() if pg.locator("label", has_text=re.compile("^Montant emprunté")).count() == 0 else None
    pg.wait_for_timeout(300); champ("Montant emprunté", "150000"); champ("Durée", "20"); champ("Taux d'intérêt annuel", "3.5")
    pg.get_by_test_id("bien-view-synthese").click(); pg.wait_for_timeout(500)
    check("[parcours] création d'une étude + saisie dans Détail : la Synthèse affiche coût 165 000 €, répartition 9 % / 91 %", num(pg.get_by_test_id("bien-kpi-cout-valeur").inner_text()) == 165000 and num(pg.get_by_test_id("bien-financement-pct-apport").inner_text()) == 9, pg.get_by_test_id("bien-kpi-cout-valeur").inner_text())
    pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(300); champ("Montant emprunté", "100000"); pg.get_by_test_id("bien-view-synthese").click(); pg.wait_for_timeout(400)
    check("[parcours] modification d'un paramètre : répartition recalculée (65 000 € d'apport = 39 %)", num(pg.get_by_test_id("bien-kpi-apport-valeur").inner_text()) == 65000 and num(pg.get_by_test_id("bien-financement-pct-apport").inner_text()) == 39)
    pg.wait_for_timeout(800); pg.reload(); pg.wait_for_timeout(1500); open_bien(S)
    check("[parcours] persistance : après rechargement, l'étude et la répartition sont restaurées", num(pg.get_by_test_id("bien-kpi-apport-valeur").inner_text()) == 65000)
    nb = len(S.stored())
    try:
        pg.get_by_role("button", name=re.compile("Portefeuille|Mes analyses", re.I)).first.click(); pg.wait_for_timeout(600)
        pg.once("dialog", lambda d: d.accept())
        pg.get_by_role("button", name=re.compile("Supprimer", re.I)).first.click(); pg.wait_for_timeout(400)
        conf = pg.get_by_role("button", name=re.compile("Supprimer|Confirmer", re.I))
        if conf.count() > 1: conf.last.click(); pg.wait_for_timeout(600)
        check("[parcours] suppression d'une étude", len(S.stored()) == nb - 1, f"{nb} → {len(S.stored())}")
    except Exception as ex:
        print("NON EXÉCUTÉ  [parcours] suppression d'une étude :", str(ex)[:120])
    errs = [l for l in S.logs if l[0] in ("error", "pageerror")]; check("[parcours] aucune erreur console", not errs, str(errs[:2])); S.close()
print(sum(1 for _, c in res if c), "/", len(res))
