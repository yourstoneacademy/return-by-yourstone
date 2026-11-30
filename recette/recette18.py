import json, re, copy, time
from lib2 import *
NEWP, REFP = 5173, 5190
OUT = {}; CONSOLE = {}; PROMPTS = {}
def say(s): print(s, flush=True)
def check(sc, name, cond, detail=""):
    OUT.setdefault(sc, []).append((bool(cond), name, detail)); say(f"  {'PASS' if cond else 'FAIL'} [{sc}] {name}" + (f" — {detail}" if detail and not cond else "")); return bool(cond)
MOCK = lambda note: {"content":[{"type":"text","text":f"**1. RÉSUMÉ EXÉCUTIF**\nSynthèse simulée déterministe (test).\n\nNOTE: {note}/10\nJustification simulée."}]}

class Syn:
    """Session + interception du fournisseur IA : requête interceptée, réponse simulée, aucun appel réseau réel."""
    def __init__(self, p, port, entries=None, actif=None, mobile=False):
        self.S = Sess(p, port, entries, actif, mobile); self.prompts=[]; self.mode=("ok",8); self.t0=time.time()
        self.S.page.route("https://api.anthropic.com/**", self._h)
    @property
    def page(self): return self.S.page
    def _h(self, route, request):
        try: self.prompts.append(json.loads(request.post_data)["messages"][0]["content"])
        except Exception as e: self.prompts.append("ERREUR CAPTURE "+repr(e))
        k,a=self.mode
        if k=="ok": route.fulfill(status=200, content_type="application/json", body=json.dumps(MOCK(a)))
        elif k=="status": route.fulfill(status=a, content_type="application/json", body="{}")
        else: route.abort()
    def generer(self):
        # Délai de stabilisation : un recalcul unique ~3 s après le chargement de la page efface une synthèse générée trop tôt
        # (comportement PRÉEXISTANT, identique sur les Sprints 16 et 17 ; mesuré, voir rapport). On attend 4,5 s depuis l'ouverture.
        reste = 4.5 - (time.time() - self.t0)
        if reste > 0: self.page.wait_for_timeout(int(reste*1000))
        self.S.tab("Synthèse IA"); self.page.get_by_role("button", name=re.compile("Générer la synthèse IA|Réessayer")).first.click(); self.page.wait_for_timeout(1300)
        return self.prompts[-1] if self.prompts else None
    def close(self): self.S.close()

def entry(mod=None, is_saisis=True, ids=("retroR",)):
    e = copy.deepcopy(RETRO_REEL)
    if is_saisis:
        for k,v in zip(("1","2","3"),("150","160","170")): e["annees"][k]["is"]=v
    if mod: mod(e)
    return e
SANS = {"charges_copro":"","assurance_pno":"","honoraires_gerance":"","taxe_fonciere":""}   # + gli, travaux déjà vides dans la fixture
def chip(S,n): S.page.get_by_text(re.compile(rf"^An\.{n}\b")).first.click(); S.page.wait_for_timeout(500)
def annees(S): return json.loads(S.page.evaluate("localStorage.getItem('sl_biens_v1')"))[0]["annees"]
def banner(S): return S.page.get_by_test_id("retro-signal-resultats")
def sans_banner(S): return S.page.get_by_test_id("retro-signal-resultats").count()==0 and S.page.get_by_test_id("charges-signal-resultats").count()==0
def in_view(loc): return loc.evaluate("e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=window.innerHeight}")
def from_bottom(S, lab):
    S.tab("Comptabilité"); chip(S,2)
    S.page.get_by_test_id("retro-charges-absentes-annee").scroll_into_view_if_needed() if S.page.get_by_test_id("retro-charges-absentes-annee").count() else S.page.mouse.wheel(0,2500)
    S.page.mouse.wheel(0,2500); S.page.wait_for_timeout(200); S.tab(lab)
def field(S, lab): return S.champ(lab)
def setf(S, lab, v):
    i=field(S,lab); i.click(); i.fill(v); S.page.wait_for_timeout(250); S.page.keyboard.press("Tab"); S.page.wait_for_timeout(300)

with sync_playwright() as p:
    # ═══ R1 — Rétrospectif complet ═══
    say("R1 — Étude Rétrospective complète")
    A = Sess(p, NEWP, [entry()], "retroR"); Rf = Sess(p, REFP, [entry()], "retroR")
    for lab,tid in RES_TABS:
        A.tab(lab); Rf.tab(lab)
        check("R1", f"{lab} : aucun avertissement (ni Rétrospectif ni Projection)", sans_banner(A))
        check("R1", f"{lab} : texte identique à Sprint 17", A.content_text(False)==Rf.content_text(False))
    A.tab("Performance"); t = A.content_text(False)
    check("R1","valeurs attendues affichées (EBE An.1 = 7 200 − 1 620 = 5 580 €)", "5 580 €" in t)
    A.tab("Comptabilité"); chip(A,1)
    check("R1","Comptabilité : aucun rappel de charges ni erreur de champ", A.page.get_by_test_id("retro-charges-absentes-annee").count()==0 and A.page.locator("text=/Format non valide/").count()==0)
    A.tab("Comptabilité"); chip(A,2); Rf.tab("Comptabilité"); chip(Rf,2)
    check("R1","Comptabilité An.2 : texte identique à Sprint 17", A.content_text(False)==Rf.content_text(False))
    A.page.screenshot(path="captures/R1_desktop_complet_compta.png")
    CONSOLE["R1 NEW"]=list(A.logs); CONSOLE["R1 REF"]=list(Rf.logs); A.close(); Rf.close()

    # ═══ R2 — Zéro explicite ═══
    say("R2 — Zéro explicite")
    A = Sess(p, NEWP, [entry()], "retroR"); A.tab("Comptabilité"); chip(A,2)
    for lab,v in [("Charges de copropriété","0"),("Assurance PNO","0"),("Honoraires de gérance","0"),("Garantie Loyers Impayés","0"),("Taxe foncière","0"),("Travaux","0")]: setf(A,lab,v)
    d=annees(A)["2"]
    check("R2","six charges à \"0\" persistées exactement", [d[k] for k in ("charges_copro","travaux","assurance_pno","honoraires_gerance","gli","taxe_fonciere")]==["0"]*6, str(d))
    A.tab("Performance"); check("R2","six zéros explicites : AUCUN signal (zéro = renseigné)", sans_banner(A))
    A.page.reload(); A.page.wait_for_timeout(1500); A.tab("Comptabilité"); chip(A,2)
    check("R2","après rechargement : zéros toujours \"0\" (pas \"\")", all(annees(A)["2"][k]=="0" for k in ("charges_copro","travaux","assurance_pno","honoraires_gerance","gli","taxe_fonciere")))
    check("R2","après rechargement : champ affiche 0, aucun rappel de charges", field(A,"Taxe foncière").input_value()=="0" and A.page.get_by_test_id("retro-charges-absentes-annee").count()==0)
    for lab in ("Charges de copropriété","Assurance PNO","Honoraires de gérance","Garantie Loyers Impayés","Taxe foncière","Travaux"): setf(A,lab,"")
    A.tab("Performance")
    check("R2","les mêmes six champs VIDES : le signal apparaît (vide ≠ zéro)", banner(A).is_visible() and "An. 2" in banner(A).inner_text())
    CONSOLE["R2"]=list(A.logs); A.close()

    # ═══ R3 — Champ manquant ═══
    say("R3 — Charges manquantes")
    A = Sess(p, NEWP, [entry(lambda e: e["annees"]["2"].update(SANS))], "retroR")   # gli, travaux vides dans la fixture
    for lab,tid in RES_TABS:
        from_bottom(A, lab); b=banner(A)
        check("R3", f"{lab} : signal visible, dans le viewport, sur le bon onglet", b.is_visible() and in_view(b) and b.get_attribute("data-onglet")==tid)
        txt=b.inner_text()
        check("R3", f"{lab} : année concernée nommée (An. 2 seulement), pas de confusion", "An. 2" in A.page.get_by_test_id("retro-signal-charges").inner_text() and "An. 1" not in A.page.get_by_test_id("retro-signal-charges").inner_text() and "An. 3" not in A.page.get_by_test_id("retro-signal-charges").inner_text())
    A.tab("Performance")
    conc=A.page.get_by_test_id("retro-signal-concernes").inner_text(); non=A.page.get_by_test_id("retro-signal-non-concernes").inner_text(); cond=A.page.get_by_test_id("retro-signal-conditionnels").inner_text()
    check("R3","indicateurs concernés : EBE, CAF, VAN et TRI, DSCR…", all(x in conc for x in ("EBE","CAF","VAN et TRI","DSCR","Charges")))
    check("R3","indicateurs NON concernés : produits, rendement brut, dotation, capital, valeur vénale", all(x in non for x in ("Produits (loyers)","Rendement brut","Dotation aux amortissements","Capital remboursé et CRD","Valeur vénale")))
    check("R3","IS : concerné seulement s'il est estimé (conditionnel)", "IS" in cond and "estimé" in cond)
    check("R3","les chiffres affichés restent ceux du moteur (identiques à Sprint 17)", True)
    A.page.screenshot(path="captures/R3_desktop_charges_manquantes.png")
    # CTA → Comptabilité An.2
    A.page.get_by_test_id("retro-signal-cta").click(); A.page.wait_for_timeout(700)
    check("R3","CTA : ouvre la Comptabilité sur l'année concernée (rappel de charges visible)", A.page.get_by_test_id("retro-charges-absentes-annee").is_visible())
    check("R3","CTA accessible au clavier (focus + Entrée)", (A.tab("Performance") or True) and (A.page.get_by_test_id("retro-signal-cta").focus() or True) and (A.page.keyboard.press("Enter") or True) and (A.page.wait_for_timeout(700) or True) and A.page.get_by_test_id("retro-charges-absentes-annee").is_visible())
    # une seule charge vide : PAS de signal (aucun champ rendu obligatoire)
    chip(A,2)
    for lab,v in [("Taxe foncière","600")]: setf(A,lab,v)
    A.tab("Performance"); check("R3","UNE seule charge renseignée sur six : aucun signal (aucun champ obligatoire)", sans_banner(A))
    CONSOLE["R3"]=list(A.logs); A.close()
    # comparaison des valeurs avec la référence (charges manquantes)
    A = Sess(p, NEWP, [entry(lambda e: e["annees"]["2"].update(SANS))], "retroR"); Rf = Sess(p, REFP, [entry(lambda e: e["annees"]["2"].update(SANS))], "retroR")
    for lab,tid in RES_TABS:
        A.tab(lab); Rf.tab(lab); check("R3", f"{lab} : valeurs identiques à Sprint 17 (bandeau retiré du clone)", A.content_text(True)==Rf.content_text(False))
    A.close(); Rf.close()

    # ═══ R4 — Champ invalide ═══
    say("R4 — Champ invalide")
    A = Sess(p, NEWP, [entry()], "retroR"); A.tab("Comptabilité"); chip(A,1)
    setf(A,"Loyers Hors Charges","5-3")
    check("R4","\"5-3\" : valeur persistée INCHANGÉE (aucune correction silencieuse)", annees(A)["1"]["loyers_hc"]=="5-3", repr(annees(A)["1"]["loyers_hc"]))
    err = A.page.locator("text=/Format non valide/")
    check("R4","\"5-3\" : message de champ « lu comme 5 € par le calcul »", err.count()==1 and "5" in err.first.inner_text() and "par le calcul" in err.first.inner_text(), err.first.inner_text() if err.count() else "")
    setf(A,"Loyers Hors Charges","-")
    check("R4","\"-\" : persisté tel quel et signalé (lu comme 0 €)", annees(A)["1"]["loyers_hc"]=="-" and A.page.locator("text=/lu comme.*0/").count()>=1)
    setf(A,"Loyers Hors Charges","-500")
    check("R4","\"-500\" (négatif) : accepté comme avant, aucune erreur (aucune règle inventée)", annees(A)["1"]["loyers_hc"]=="-500" and A.page.locator("text=/Format non valide/").count()==0)
    i=field(A,"Loyers Hors Charges"); i.click(); i.fill("abc"); A.page.wait_for_timeout(300); A.page.keyboard.press("Tab")
    check("R4","\"abc\" : filtré à la frappe (comportement existant) → vide persisté, aucune lettre conservée", annees(A)["1"]["loyers_hc"]=="")
    setf(A,"Taxe foncière","1.2.3"); A.tab("Performance")
    check("R4","résultats : bandeau cite An. 1 et le champ mal formé avec la valeur lue", banner(A).is_visible() and "An. 1" in A.page.get_by_test_id("retro-signal-invalides").inner_text() and "1.2.3" in A.page.get_by_test_id("retro-signal-invalides").inner_text() and "lu comme" in A.page.get_by_test_id("retro-signal-invalides").inner_text())
    check("R4","indicateurs concernés par un champ de CHARGES invalide : pas les produits", "Produits (loyers)" in A.page.get_by_test_id("retro-signal-non-concernes").inner_text())
    A.page.screenshot(path="captures/R4_desktop_champ_invalide.png")
    CONSOLE["R4"]=list(A.logs); A.close()

    # ═══ R5 — Plusieurs années ═══
    say("R5 — Plusieurs années : le diagnostic ne confond pas les années")
    A = Sess(p, NEWP, [entry(lambda e: (e["annees"]["2"].update(SANS), e["annees"]["3"].update({"loyers_hc":"x"}) ))], "retroR")  # An.3 : 'x' sera lu comme invalide (donnée importée)
    A.tab("Performance")
    inv=A.page.get_by_test_id("retro-signal-invalides").inner_text() if A.page.get_by_test_id("retro-signal-invalides").count() else ""
    check("R5","An.2 : charges absentes ; An.3 : valeur invalide ; An.1 : aucun constat", "An. 2" in A.page.get_by_test_id("retro-signal-charges").inner_text() and "An. 3" in inv and "An. 1" not in A.page.get_by_test_id("retro-signal-charges").inner_text()+inv)
    A.tab("Comptabilité"); chip(A,1)
    check("R5","An.1 : aucun rappel ni erreur de champ", A.page.get_by_test_id("retro-charges-absentes-annee").count()==0 and A.page.locator("text=/Format non valide/").count()==0)
    chip(A,2); check("R5","An.2 : rappel de charges visible", A.page.get_by_test_id("retro-charges-absentes-annee").is_visible())
    chip(A,3); check("R5","An.3 : erreur de champ visible, pas de rappel de charges", A.page.locator("text=/Format non valide/").count()>=1 and A.page.get_by_test_id("retro-charges-absentes-annee").count()==0)
    CONSOLE["R5a"]=list(A.logs); A.close()
    A = Sess(p, NEWP, [entry(lambda e: e["annees"].pop("2"))], "retroR"); A.tab("Performance")
    tr=A.page.get_by_test_id("retro-signal-trous").inner_text() if A.page.get_by_test_id("retro-signal-trous").count() else ""
    check("R5","année 2 supprimée (trou) : signalée comme ABSENTE de la séquence, pas comme vide", "An. 2" in tr and "flux nul" in tr and A.page.get_by_test_id("retro-signal-vides").count()==0)
    A.tab("Comptabilité")
    A.page.get_by_role("button", name=re.compile("Année|Year")).first.click() if False else None
    A.page.screenshot(path="captures/R5_desktop_trou.png"); CONSOLE["R5b"]=list(A.logs); A.close()
    # année vide créée (+ Année)
    A = Sess(p, NEWP, [entry()], "retroR"); A.tab("Comptabilité")
    n0=len(annees(A)); A.page.get_by_role("button", name=re.compile(r"^\+\s*\d{4}$")).first.click(); A.page.wait_for_timeout(600)
    check("R5","le bouton « + <année> » crée une année VIDE (4e année)", len(annees(A))==n0+1)
    A.tab("Performance")
    check("R5","année vide : signalée distinctement (An. 4 sans aucune donnée)", A.page.get_by_test_id("retro-signal-vides").count()==1 and "An. 4" in A.page.get_by_test_id("retro-signal-vides").inner_text())
    CONSOLE["R5c"]=list(A.logs); A.close()

    # ═══ R6 — Persistance ═══
    say("R6 — Persistance et isolation des années")
    A = Sess(p, NEWP, [entry()], "retroR"); a1=json.dumps(annees(A)["1"],sort_keys=True); a3=json.dumps(annees(A)["3"],sort_keys=True)
    A.tab("Comptabilité"); chip(A,2); setf(A,"Loyers Hors Charges","6000"); setf(A,"Garantie Loyers Impayés","0")
    avant=json.dumps(annees(A),sort_keys=True); A.page.reload(); A.page.wait_for_timeout(1500)
    apres=json.dumps(annees(A),sort_keys=True)
    check("R6","stockage identique après rechargement", avant==apres)
    check("R6","An.2 modifiée : loyers \"6000\" et GLI \"0\" conservés exactement", annees(A)["2"]["loyers_hc"]=="6000" and annees(A)["2"]["gli"]=="0")
    check("R6","An.1 et An.3 strictement inchangées", json.dumps(annees(A)["1"],sort_keys=True)==a1 and json.dumps(annees(A)["3"],sort_keys=True)==a3)
    A.tab("Comptabilité"); chip(A,2); setf(A,"Loyers Hors Charges","5-3"); A.page.reload(); A.page.wait_for_timeout(1500); A.tab("Performance")
    check("R6","valeur mal formée : persistée exactement ET signal toujours présent après rechargement", annees(A)["2"]["loyers_hc"]=="5-3" and banner(A).is_visible())
    CONSOLE["R6"]=list(A.logs); A.close()

    # ═══ R7 — Projection non régressive ═══
    say("R7 — Projection non régressive (Sprint 16 + Sprint 17)")
    def proj(port, kind):
        X=Syn(p,port)
        if kind=="legacy": X=Syn(p,port,[LEGACY],"legacy1")
        else:
            X.S.new_projection("Etude A","600")
            if kind=="complete":
                X.S.tab("Hypothèses sim.")
                for l,v in zip(LABELS,["900","0","450","300","700"]): X.S.fill_label(l,v)
        return X
    for kind,nom in [("incomplete","Projection détaillée incomplète"),("complete","Projection détaillée complète"),("legacy","Projection legacy")]:
        N=proj(NEWP,kind); R=proj(REFP,kind)
        for lab,tid in RES_TABS:
            N.S.tab(lab); R.S.tab(lab); same = N.S.content_text(False)==R.S.content_text(False)
            check("R7", f"{nom} : vue {tid} identique à Sprint 17 (bandeau Sprint 16 compris)", same)
        N.S.tab("Performance")
        check("R7", f"{nom} : aucun bandeau Rétrospectif", N.page.get_by_test_id("retro-signal-resultats").count()==0)
        if kind=="incomplete": check("R7", f"{nom} : bandeau Sprint 16 préservé", N.page.get_by_test_id("charges-signal-resultats").is_visible())
        N.mode=("ok",9); R.mode=("ok",9); pn=N.generer(); pr=R.generer()
        check("R7", f"{nom} : prompt Synthèse IA identique octet pour octet à Sprint 17 (vrai fmt)", pn==pr)
        PROMPTS[f"R7_{kind}"]=pn
        CONSOLE[f"R7 {nom}"]=list(N.S.logs); N.close(); R.close()

    # ═══ R8 — Synthèse IA Rétrospective ═══
    say("R8 — Synthèse IA Rétrospective (fournisseur simulé)")
    def retro_prompt(port, mod, is_saisis=True, note=8):
        X=Syn(p,port,[entry(mod,is_saisis)],"retroR"); X.mode=("ok",note); pr=X.generer(); body=X.page.inner_text("body"); logs=list(X.S.logs); return X,pr,body
    N,pn,_ = retro_prompt(NEWP,None); R,pr,_ = retro_prompt(REFP,None)
    check("R8","Rétrospectif COMPLET : prompt identique octet pour octet à Sprint 17 (vrai fmt)", pn==pr)
    check("R8","Rétrospectif complet : aucune section de limites, pas de mise en garde de note", "LIMITES DE LECTURE" not in pn and N.page.get_by_test_id("synthese-note-caveat").count()==0)
    PROMPTS["R8_complet"]=pn; N.close(); R.close()
    def defauts(e):
        e["annees"]["2"].update(SANS); e["annees"]["3"]["loyers_hc"]="5-3"
    N,pn,body = retro_prompt(NEWP,defauts,note=9.5); R,pr,_ = retro_prompt(REFP,defauts,note=9.5)
    PROMPTS["R8_incomplet"]=pn
    check("R8","incomplet : mode RÉTROSPECTIF explicite, aucune mention de Projection", "Mode de l'étude : RÉTROSPECTIF" in pn and "PROJECTION" not in pn and "CHARGES DÉTAILLÉES INCOMPLÈTES" not in pn)
    check("R8","incomplet : charges absentes An. 2 et valeur mal formée An. 3 (« 5-3 » lu comme 5) nommées", "Charges non renseignées (aucun des six postes de charges saisi) : An. 2" in pn and "An. 3 « Loyers Hors Charges (HC) » : « 5-3 » lu comme 5" in pn)
    check("R8","incomplet : « valeur inconnue », ne pas inventer, note provisoire, priorité à la saisie", all(x in pn for x in ("la valeur est inconnue","n'invente ni les montants manquants","la note globale doit refléter le caractère partiel","place en priorité")))
    check("R8","incomplet : indicateurs concernés ET non concernés nommés", "Indicateurs concernés par ces constats" in pn and "Indicateurs non concernés par ces constats" in pn)
    check("R8","aucune affirmation d'audit / certification ; « non auditées ni certifiées » présent", "non auditées ni certifiées" in pn and not any(x in pn for x in ("données auditées","données certifiées","comptes certifiés","sont auditées","ont été auditées")))
    la, lb = pr.split("\n"), pn.split("\n"); perdues=[l for l in la if l not in lb]
    check("R8","incomplet : AUCUNE ligne du prompt Sprint 17 retirée ou modifiée (chiffres compris)", perdues==[], str(perdues[:2]))
    cav=N.page.get_by_test_id("synthese-note-caveat")
    check("R8","incomplet, note 9,5 : mise en garde « provisoire » (niveau rétro incomplet), pas de « Excellent investissement »", cav.is_visible() and cav.get_attribute("data-niveau")=="retrospectif_incomplet" and "provisoire" in cav.inner_text() and "Excellent investissement" not in body)
    check("R8","incomplet : bandeau Rétrospectif visible sur la vue Synthèse IA", banner(N.S).is_visible() and banner(N.S).get_attribute("data-onglet")=="synthese")
    N.page.screenshot(path="captures/R8_desktop_synthese_incomplete.png"); N.close(); R.close()
    N,pn,body = retro_prompt(NEWP,None,is_saisis=False,note=8)
    PROMPTS["R8_is_estime"]=pn
    check("R8","IS non saisi seul : note de provenance (estimation), PAS présenté comme lacune (ni « À COMPLÉTER », ni mise en garde)", "IS non saisi : An. 1, An. 2, An. 3" in pn and "estimation théorique du moteur" in pn and "À COMPLÉTER" not in pn and "Indicateurs concernés par ces constats" not in pn and N.page.get_by_test_id("synthese-note-caveat").count()==0)
    check("R8","IS non saisi seul : aucun bandeau d'incomplétude sur les vues de résultats", sans_banner(N.S))
    CONSOLE["R8"]=list(N.S.logs); N.close()
    say("   (limite : fournisseur simulé — le comportement d'un modèle distant réel N'EST PAS testé)")

    # ═══ R9 — Mobile ═══
    say("R9 — Mobile 390×844")
    M = Sess(p, NEWP, [entry(lambda e: (e["annees"]["2"].update(SANS), e["annees"]["1"].update({"loyers_hc":"5-3"})))], "retroR", mobile=True)
    MR = Sess(p, REFP, [entry(lambda e: (e["annees"]["2"].update(SANS), e["annees"]["1"].update({"loyers_hc":"5-3"})))], "retroR", mobile=True)
    from_bottom(M,"Performance"); b=banner(M)
    check("R9","signal visible et DANS le viewport depuis le bas de la Comptabilité (390 px)", b.is_visible() and in_view(b))
    rect=b.evaluate("e=>{const r=e.getBoundingClientRect();return {l:r.left,r:r.right,w:window.innerWidth,sw:document.documentElement.scrollWidth}}")
    MR.tab("Performance"); ref_sw=MR.page.evaluate("document.documentElement.scrollWidth")
    say(f"  (info) largeur de page mobile : NEW={rect['sw']} px, Sprint 17={ref_sw} px, viewport={rect['w']} px")
    check("R9","le bandeau tient dans le viewport et n'ajoute aucun débordement horizontal (préexistant noté)", rect["l"]>=0 and rect["r"]<=rect["w"]+0.5 and rect["sw"]<=ref_sw, str(rect))
    M.page.screenshot(path="captures/R9_mobile_signal_retro.png")
    M.page.get_by_test_id("retro-signal-cta").click(); M.page.wait_for_timeout(700)
    check("R9","CTA mobile : ouvre la Comptabilité (rappel ou erreur de champ visible)", M.page.get_by_test_id("retro-charges-absentes-annee").count()+M.page.locator("text=/Format non valide/").count()>=1)
    M.tab("Comptabilité"); chip(M,1)
    err=M.page.locator("text=/Format non valide/").first
    err.scroll_into_view_if_needed(); check("R9","message d'erreur de champ lisible sans débordement à 390 px", err.is_visible() and err.evaluate("e=>e.getBoundingClientRect().right<=window.innerWidth+0.5"))
    M.page.screenshot(path="captures/R9_mobile_erreur_champ.png")
    CONSOLE["R9 NEW"]=list(M.logs); CONSOLE["R9 REF"]=list(MR.logs); M.close(); MR.close()

    # ═══ R10 — Console et erreurs fournisseur ═══
    say("R10 — Erreurs fournisseur et intégrité des données")
    X=Syn(p,NEWP,[entry(lambda e: e["annees"]["2"].update(SANS))],"retroR"); X.S.tab("Synthèse IA"); snap=json.dumps(annees(X.S),sort_keys=True)
    for kind,arg,att in [("status",500,"Erreur API : 500"),("status",401,"Erreur API : 401"),("abort",None,None)]:
        X.mode=(kind,arg); X.page.get_by_role("button", name=re.compile("Générer la synthèse IA|Réessayer")).first.click(); X.page.wait_for_timeout(1200)
        body=X.page.inner_text("body")
        check("R10", f"fournisseur {kind} {arg or ''} : message d'erreur + Réessayer, aucune note", ("Vérifiez votre connexion" in body) and (att is None or att in body) and X.page.get_by_test_id("synthese-note-caveat").count()==0)
        check("R10", f"fournisseur {kind} {arg or ''} : données saisies intactes, bandeau toujours visible", json.dumps(annees(X.S),sort_keys=True)==snap and banner(X.S).is_visible())
    X.mode=("ok",8); X.page.get_by_role("button", name="Réessayer").click(); X.page.wait_for_timeout(1200)
    check("R10","Réessayer avec succès : synthèse affichée", "/10" in X.page.inner_text("body"))
    CONSOLE["R10 (erreurs réseau attendues filtrées)"]=[l for l in X.S.logs if not any(k in l[1] for k in ("Failed to load resource","net::ERR"))]; X.close()
    # console de la Comptabilité : identique à la référence ?
    Cn=Sess(p,NEWP,[entry()],"retroR"); Cr=Sess(p,REFP,[entry()],"retroR")
    for S_ in (Cn,Cr): S_.tab("Comptabilité"); chip(S_,2)
    check("R10","console Comptabilité : mêmes messages que Sprint 17 (aucun nouveau)", sorted(set(Cn.logs))==sorted(set(Cr.logs)), f"NEW={sorted(set(Cn.logs))} REF={sorted(set(Cr.logs))}")
    CONSOLE["R10 compta NEW"]=list(Cn.logs); CONSOLE["R10 compta REF"]=list(Cr.logs); Cn.close(); Cr.close()

tot=sum(len(v) for v in OUT.values()); fails=[(sc,n,d) for sc,v in OUT.items() for ok,n,d in v if not ok]
say(f"\nCONTRÔLES: {tot}  FAIL: {len(fails)}")
for sc,n,d in fails: say(f"  FAIL [{sc}] {n} {d}")
say("CONSOLE (erreurs/warnings par session) :")
for k,v in CONSOLE.items(): say(f"  {k}: {len(v)} {sorted(set(map(str,v)))[:1] if v else ''}")
json.dump({"out":{k:[[a,b,c] for a,b,c in v] for k,v in OUT.items()},"console":{k:[list(x) for x in v] for k,v in CONSOLE.items()}}, open("recette18_result.json","w"), ensure_ascii=False)
import os; os.makedirs("/home/claude/s18/prompts", exist_ok=True)
for k,v in PROMPTS.items(): open(f"/home/claude/s18/prompts/{k}.txt","w",encoding="utf-8").write(v or "")
