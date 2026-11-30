import sys, os, re, json, copy
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from playwright.sync_api import sync_playwright
from lib2 import Sess, LEGACY, RETRO_REEL
NEW = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
REF = int(sys.argv[2]) if len(sys.argv) > 2 else 5190
OUT = sys.argv[3] if len(sys.argv) > 3 else "recette/sprint41/captures"
res = []
def check(n, c, extra=""):
    res.append((n, bool(c))); print(("OK  " if c else "KO  ") + n + (f"  {extra}" if (extra and not c) else ""))

PRETS = [
 {"id":"p1","label":"Prêt principal","montant_emprunt":"150000","duree_emprunt":"20","taux_emprunt":"3.5","taux_adi":"0.3","frais_caution":"1800","frais_dossier":"900"},
 {"id":"p2","label":"Prêt travaux","montant_emprunt":"40000","duree_emprunt":"10","taux_emprunt":"2","taux_adi":"0","frais_caution":"400","frais_dossier":"300"}]
def scenario(base):
    e = copy.deepcopy(base); e["id"] = "sc41"
    e["bien"].update({"nom":"Scénario 41","prix_achat":"200000","frais_notaire":"15000","travaux_acquisition":"5000","frais_agence":"8000","valeur_mobilier":"3000","valeur_venale_acquisition":"205000","surface":"42","adresse":"1 rue Test","prets":copy.deepcopy(PRETS)})
    return e
num = lambda s: float(re.sub(r"[^\d,\-−]", "", s).replace("−", "-").replace(",", ".")) if re.search(r"\d", s) else None
def norm(t): return re.sub(r"\s+", " ", t.replace("\u202f", " ").replace("\xa0", " ")).strip()
def open_bien(S):
    S.tab("Bien & Financement"); S.page.wait_for_timeout(500)
def body(S):
    return norm(S.page.evaluate("""()=>{const c=document.querySelector('main')?document.querySelector('main').cloneNode(true):document.body.cloneNode(true);
      c.querySelectorAll('script,style,[data-testid=charges-signal-resultats]').forEach(e=>e.remove());
      c.querySelectorAll('input,select').forEach(i=>{i.insertAdjacentText('afterend',' ['+i.value+'] ')});return c.textContent;}"""))

with sync_playwright() as p:
    for mode, base in [("proj", LEGACY), ("retro", RETRO_REEL)]:
        e = scenario(base)
        # ── Référence (Sprint 40) : lecture de l'ancien écran ──
        R = Sess(p, REF, [e], "sc41"); open_bien(R); rp = R.page
        ref_text = body(R)
        ref_mens = [num(x) for x in rp.evaluate("""()=>[...document.querySelectorAll('label')].filter(l=>l.textContent.includes('Mensualité ADI incluse')).map(l=>l.closest('div').parentElement.querySelector('div[style*=\"font\"]')?l.closest('div').parentElement.innerText:'')""")]
        ref_cards = rp.evaluate("[...document.querySelectorAll('div')].filter(d=>/Mensualité ADI incluse/.test(d.innerText)&&d.children.length>=1&&d.innerText.length<80).map(d=>d.innerText)")
        ref_inputs = rp.evaluate("[...document.querySelectorAll('input,select')].map(i=>i.value)")
        ref_cout = rp.get_by_text("Coût total d'acquisition", exact=True).first.locator("xpath=ancestor::div[2]").inner_text()
        ref_box = norm(rp.evaluate("document.body.innerText"))
        R.close()
        # ── Nouvelle version ──
        S = Sess(p, NEW, [e], "sc41"); pg = S.page; open_bien(S)
        check(f"[{mode}] Synthèse affichée par défaut", pg.get_by_test_id("bien-synthese").count() == 1 and pg.get_by_test_id("bien-detail").count() == 0)
        check(f"[{mode}] 4 indicateurs présents", all(pg.get_by_test_id(f"bien-kpi-{k}").count() == 1 for k in ["cout", "emprunte", "apport", "mensualite"]))
        v = {k: pg.get_by_test_id(f"bien-kpi-{k}-valeur").inner_text() for k in ["cout", "emprunte", "apport", "mensualite"]}; print(v)
        check(f"[{mode}] pas de champ de saisie dans la Synthèse", pg.get_by_test_id("bien-synthese").locator("input,select").count() == 0)
        check(f"[{mode}] bloc de lecture", "coût total" in pg.get_by_test_id("bien-lecture").inner_text())
        pg.screenshot(path=f"{OUT}/synthese_{mode}_desktop.png", full_page=True)
        pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(400)
        check(f"[{mode}] Détail affiché après clic", pg.get_by_test_id("bien-detail").count() == 1 and pg.get_by_test_id("bien-synthese").count() == 0)
        # valeurs de la Synthèse = sources affichées dans le détail
        det_cout = pg.get_by_text("Coût total d'acquisition", exact=True).first.locator("xpath=ancestor::div[2]").inner_text()
        check(f"[{mode}] coût Synthèse = coût Détail = coût ancien écran", num(v["cout"]) == num(det_cout) == num(ref_cout), f"{v['cout']} / {det_cout} / {ref_cout}")
        box = pg.get_by_test_id("bien-section-indicateurs").inner_text()
        m_emp = re.search(r"Total emprunté\s*([\d\s\u202f\xa0]+)€", box, re.I); m_app = re.search(r"Apport calculé\s*(-?[\d\s\u202f\xa0\-−]+)€", box, re.I)
        check(f"[{mode}] total emprunté Synthèse = bloc du détail", m_emp and num(m_emp.group(1)) == num(v["emprunte"]), box[:120])
        check(f"[{mode}] apport Synthèse = bloc du détail", m_app and num(m_app.group(1)) == num(v["apport"]), box[:160])
        cards = pg.evaluate("[...document.querySelectorAll('label')].filter(l=>l.textContent.includes('Mensualité ADI incluse')).map(l=>l.closest('div').parentElement.innerText)")
        mens_det = [num(re.sub(r".*?(\d[\d\s\u202f\xa0]*)€.*", r"\1", c.replace("\n", " "))) for c in cards]
        # la mensualité ADI incluse n'est affichée par prêt que si ADI>0 : pour p2 (ADI 0) on ajoute la mensualité hors ADI
        cards_h = pg.evaluate("[...document.querySelectorAll('label')].filter(l=>l.textContent.trim()==='Mensualité hors ADI').map(l=>l.closest('div').parentElement.innerText)")
        hors = [num(re.sub(r".*?(\d[\d\s\u202f\xa0]*)€.*", r"\1", c.replace("\n", " "))) for c in cards_h]
        adi_ok = [num(re.sub(r".*?(\d[\d\s\u202f\xa0]*)€.*", r"\1", c.replace("\n", " "))) if "—" not in c else None for c in cards]
        somme = sum((adi_ok[i] if adi_ok[i] is not None else hors[i]) for i in range(len(hors)))
        check(f"[{mode}] mensualité Synthèse = somme des mensualités ADI incluses des prêts affichées (±2 € d'arrondi)", abs(num(v["mensualite"]) - somme) <= 2, f"{v['mensualite']} vs {somme} ({hors},{adi_ok})")
        # toutes les saisies conservées : mêmes valeurs d'inputs, même texte (hors nouveaux libellés)
        new_inputs = pg.evaluate("[...document.querySelectorAll('input,select')].map(i=>i.value)")
        check(f"[{mode}] mêmes champs de saisie qu'avant ({len(new_inputs)})", new_inputs == ref_inputs, f"{len(new_inputs)} vs {len(ref_inputs)}")
        nt = body(S)
        nt_clean = nt.replace("SynthèseDétail & paramètres", "", 1).replace("Indicateurs calculés du financement", "", 1)
        check(f"[{mode}] texte du Détail identique à l'ancien écran (hors bascule et titre de la section 4)", nt_clean == ref_text, "")
        if nt_clean != ref_text:
            import difflib; sm = difflib.SequenceMatcher(None, ref_text, nt_clean)
            print([ (ref_text[i1-20:i2+20], nt_clean[j1-20:j2+20]) for t,i1,i2,j1,j2 in sm.get_opcodes() if t!="equal"][:4])
        pg.screenshot(path=f"{OUT}/detail_{mode}_desktop.png", full_page=True)
        # ajout d'un prêt + modification des paramètres → la Synthèse suit
        stored0 = S.stored()[0]["bien"]
        pg.get_by_role("button", name=re.compile("Ajouter un prêt|\\+ Ajouter")).first.click(); pg.wait_for_timeout(400)
        check(f"[{mode}] ajout d'un 3e prêt", len(S.stored()[0]["bien"]["prets"]) == 3 and pg.locator("label", has_text="Mensualité hors ADI").count() == 2)
        S.fill_label("Taux d'intérêt annuel", "4") if False else None
        champs = pg.locator("label", has_text=re.compile("Montant emprunté")).all()
        inp = pg.locator("label", has_text=re.compile("Montant emprunté")).nth(2).locator("xpath=ancestor::div[2]").locator("input")
        inp.click(); inp.fill("20000"); pg.keyboard.press("Tab"); pg.wait_for_timeout(250)
        for lab, val in [("Durée", "10"), ("Taux d'intérêt", "3")]:
            f = pg.locator("label", has_text=re.compile(lab)).nth(2).locator("xpath=ancestor::div[2]").locator("input"); f.click(); f.fill(val); pg.keyboard.press("Tab"); pg.wait_for_timeout(250)
        pg.get_by_test_id("bien-view-synthese").click(); pg.wait_for_timeout(400)
        v2 = {k: pg.get_by_test_id(f"bien-kpi-{k}-valeur").inner_text() for k in ["cout", "emprunte", "apport", "mensualite"]}; print(v2)
        check(f"[{mode}] Synthèse mise à jour (emprunté 210 000 €, mensualité en hausse, coût inchangé)", num(v2["emprunte"]) == 210000 and num(v2["mensualite"]) > num(v["mensualite"]) and v2["cout"] == v["cout"] and num(v2["apport"]) == num(v["apport"]) - 20000, str(v2))
        # sauvegarde / restauration + retour par défaut sur Synthèse
        pg.wait_for_timeout(700); st = S.stored()[0]["bien"]
        pg.reload(); pg.wait_for_timeout(1500); open_bien(S)
        check(f"[{mode}] après rechargement : Synthèse par défaut et valeurs restaurées", pg.get_by_test_id("bien-synthese").count() == 1 and pg.get_by_test_id("bien-kpi-emprunte-valeur").inner_text() == v2["emprunte"] and len(S.stored()[0]["bien"]["prets"]) == 3)
        errs = [l for l in S.logs if l[0] in ("error", "pageerror")]
        check(f"[{mode}] 0 erreur console", not errs, str(errs[:2]))
        S.close()
    # ── Responsive ──
    e = scenario(LEGACY)
    for nom, vp, mobile in [("tablette", (820, 1180), False), ("mobile", (390, 844), True)]:
        S = Sess(p, NEW, [e], "sc41", mobile=mobile); pg = S.page
        if nom == "tablette": pg.set_viewport_size({"width": vp[0], "height": vp[1]}); pg.wait_for_timeout(300)
        open_bien(S)
        check(f"[{nom}] Synthèse sans débordement horizontal", pg.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
        pg.screenshot(path=f"{OUT}/synthese_{nom}.png", full_page=True)
        pg.get_by_test_id("bien-view-detail").click(); pg.wait_for_timeout(400)
        check(f"[{nom}] Détail sans débordement horizontal", pg.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"))
        check(f"[{nom}] cibles tactiles de la bascule ≥ 40 px", pg.get_by_test_id("bien-view-synthese").evaluate("e=>e.getBoundingClientRect().height")>=39)
        pg.screenshot(path=f"{OUT}/detail_{nom}.png", full_page=True)
        S.close()
    # ── Autres onglets inchangés (texte identique avant/après) ──
    e = scenario(LEGACY)
    for label in ["Régime Fiscal", "Performance", "Flux de trésorerie", "Plus-value", "Synthèse", "Indicateurs financiers"]:
        txt = []
        for port in (REF, NEW):
            S = Sess(p, port, [e], "sc41"); S.tab("Flux de trésorerie"); S.tab(label); txt.append(body(S)); S.close()   # on part d'un autre onglet : « Régime Fiscal » est aussi un lien du sous-titre de Bien & Financement
        check(f"[non-régression] onglet « {label} » identique avant/après", txt[0] == txt[1])
print(sum(1 for _, c in res if c), "/", len(res))
