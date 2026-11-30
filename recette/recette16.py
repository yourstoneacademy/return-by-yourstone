import json, sys, time
from lib2 import *
OUT={}; LOG=[]; CONSOLE={}
def say(s): print(s, flush=True); LOG.append(s)
def check(sc, name, cond, detail=""):
    OUT.setdefault(sc, []).append((bool(cond), name, detail)); say(f"  {'PASS' if cond else 'FAIL'} [{sc}] {name}" + (f" — {detail}" if detail and not cond else ""))
    return bool(cond)
def in_view(page, testid):
    return page.get_by_test_id(testid).evaluate("e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.top<window.innerHeight}")
def from_bottom(S, lab):
    """Reproduit le flux réel : l'utilisateur est en bas de l'onglet Hypothèses (section Charges), puis ouvre une vue de résultats."""
    S.tab("Hypothèses sim."); S.page.get_by_test_id("section-charges").scroll_into_view_if_needed(); S.page.wait_for_timeout(200)
    S.tab(lab)
def banner_in_view(S):
    return S.banner().evaluate("e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=window.innerHeight}")
def tab_texts(S, strip=True):
    d={}
    for lab,tid in RES_TABS:
        S.tab(lab); d[tid]=S.content_text(strip)
    return d
def fill_five(S, vals):
    for l,v in zip(LABELS, vals): S.fill_label(l, v)

with sync_playwright() as p:
    # ═══════════ R1–R4 sur le code modifié ═══════════
    S=Sess(p, NEW); S.new_projection("Projection R", "600")
    s0 = json.dumps(S.stored(), sort_keys=True); eid = S.stored()[-1]["id"]
    say("R1 — Nouvelle Projection, cinq charges vides")
    check("R1","Hypothèses : avertissement Sprint 15 présent", S.page.get_by_test_id("charges-incompletes").is_visible())
    check("R1","cinq postes vides à l'écran", all(S.champ(l).input_value()=="" for l in LABELS))
    new_inc = {}
    for lab,tid in RES_TABS:
        from_bottom(S, lab); b=S.banner()
        ok = b.is_visible()
        txt = b.inner_text() if ok else ""
        check("R1",f"{lab} : signal visible", ok)
        check("R1",f"{lab} : signal DANS LE VIEWPORT depuis le bas de l'onglet Hypothèses", ok and banner_in_view(S))
        check("R1",f"{lab} : onglet courant + cinq postes nommés + périmètre propre", ok and b.get_attribute("data-onglet")==tid and all(l in txt for l in LABELS) and PERIM[tid] in txt, txt[:160])
        check("R1",f"{lab} : « surestimés » et pas présenté comme une erreur de calcul", ok and "surestimés" in txt and "reflètent vos hypothèses actuelles" in txt)
        check("R1",f"{lab} : un seul signal (pas de bandeaux superposés)", S.page.get_by_test_id("charges-signal-resultats").count()==1)
        check("R1",f"{lab} : résultats toujours visibles (bandeau violet Simulation)", S.page.get_by_text("Données projetées").first.is_visible() if tid in ("perf","plusvalue","indicateurs","flux") else True)
        if tid in ("perf","flux","indicateurs"): S.page.screenshot(path=f"captures/R1_desktop_incomplet_{tid}.png")
    # CTA depuis chaque vue
    for lab,tid in RES_TABS:
        S.tab(lab); S.page.get_by_test_id("charges-signal-cta").click(); S.page.wait_for_timeout(600)
        check("R1",f"CTA depuis {lab} : ouvre Hypothèses (section Charges à l'écran)", S.page.get_by_test_id("charges-modele").is_visible() and in_view(S.page,"section-charges"))
    S.page.screenshot(path="captures/R1_desktop_apres_CTA.png")
    check("R1","CTA : même étude, aucune étude créée, stockage strictement inchangé", json.dumps(S.stored(),sort_keys=True)==s0 and len(S.stored())==1 and S.stored()[0]["id"]==eid)
    check("R1","CTA : saisie conservée (loyer 600)", S.champ("Loyer mensuel HC").input_value().replace(" ","")=="600")
    # clavier
    S.tab("Performance"); S.page.get_by_test_id("charges-signal-cta").focus(); S.page.keyboard.press("Enter"); S.page.wait_for_timeout(600)
    check("R1","CTA accessible au clavier (focus + Entrée)", S.page.get_by_test_id("charges-modele").is_visible())
    check("R1","CTA : aria-label explicite + role=status sur le signal", (S.tab("Performance") or True) and S.page.get_by_test_id("charges-signal-cta").get_attribute("aria-label")=="Ouvrir les hypothèses de projection pour renseigner les charges" and S.banner().get_attribute("role")=="status")
    # CTA sans perte de saisie en cours : saisir une valeur NON blurrée puis aller/retourner
    S.tab("Hypothèses sim."); S.fill_label("Charges de copropriété","900"); S.tab("Performance")
    check("R1","signal mis à jour juste après saisie (copro retirée de la liste)", "Charges de copropriété" not in S.banner().inner_text() and "Assurance PNO" in S.banner().inner_text())
    S.page.get_by_test_id("charges-signal-cta").click(); S.page.wait_for_timeout(500)
    check("R1","après CTA, la saisie 900 est conservée", S.champ("Charges de copropriété").input_value().replace(" ","")=="900")

    say("R2 — Charges partiellement renseignées (trois postes dont un à 0)")
    S.fill_label("Assurance PNO","0"); S.fill_label("Taxe foncière","700")
    for lab,tid in RES_TABS:
        S.tab(lab); txt=S.banner().inner_text()
        check("R2",f"{lab} : seuls Honoraires de gérance et GLI nommés ; ni le 0 (PNO), ni copro, ni TF", "Honoraires de gérance" in txt and "Garantie Loyers Impayés" in txt and not any(x in txt for x in ("Assurance PNO","Charges de copropriété","Taxe foncière")), txt[:200])
    S.tab("Hypothèses sim."); S.fill_label("Honoraires de gérance","450"); S.tab("Flux de trésorerie")
    txt=S.banner().inner_text()
    check("R2","mise à jour immédiate : après 4e saisie seule la GLI est nommée", "Garantie Loyers Impayés" in txt and "Honoraires de gérance" not in txt)
    S.page.screenshot(path="captures/R2_desktop_flux_un_poste.png")

    say("R3 — Charges complètes")
    S.tab("Hypothèses sim."); S.fill_label("Garantie Loyers Impayés","300")
    check("R3","Hypothèses : 'Charges renseignées' et plus d'avertissement", S.page.get_by_test_id("charges-renseignees").is_visible() and S.page.get_by_test_id("charges-incompletes").count()==0)
    for lab,tid in RES_TABS:
        S.tab(lab)
        check("R3",f"{lab} : aucun signal", S.page.get_by_test_id("charges-signal-resultats").count()==0)
    S.tab("Performance"); S.page.screenshot(path="captures/R3_desktop_complet_perf.png")
    new_complete = tab_texts(S, strip=False)
    st = S.stored()[0]["simHypotheses"]
    check("R3","valeurs persistées : 900/0/450/300/700, zéro conservé", [str(st[k]) for k in CH]==["900","0","450","300","700"], str([st[k] for k in CH]))

    say("R4 — Retour à l'incomplétude")
    S.tab("Hypothèses sim."); S.fill_label("Taxe foncière","")
    st = S.stored()[0]["simHypotheses"]
    check("R4","poste vidé : \"\" conservé (jamais 0)", st["taxe_fonciere_initiale"]=="", repr(st["taxe_fonciere_initiale"]))
    for lab,tid in RES_TABS:
        S.tab(lab); b=S.banner()
        check("R4",f"{lab} : le signal revient immédiatement et nomme Taxe foncière", b.is_visible() and "Taxe foncière" in b.inner_text() and "Assurance PNO" not in b.inner_text())
    new_incomplete_after = tab_texts(S, strip=True)
    CONSOLE["R1-R4 (NEW)"]=list(S.logs); S.close()

    # ═══════════ Références : même scénario sur le Sprint 15 (aucune modif des formules) ═══════════
    say("Comparaison avec la référence Sprint 15 (mêmes saisies)")
    Rf=Sess(p, REF); Rf.new_projection("Projection R","600")
    # état incomplet (cinq vides) → référence ; on le compare à NEW incomplet avec bandeau retiré
    S2=Sess(p, NEW); S2.new_projection("Projection R","600")
    ref_inc = tab_texts(Rf, strip=False); new_inc_t = tab_texts(S2, strip=True)
    for tid in ref_inc: check("R1",f"{tid} : résultats identiques à Sprint 15 (cinq vides), bandeau retiré du clone", ref_inc[tid]==new_inc_t[tid], f"{len(ref_inc[tid])} vs {len(new_inc_t[tid])}")
    for S_ in (Rf,S2):
        S_.tab("Hypothèses sim.")
        for l,v in zip(LABELS,["900","0","450","300","700"]): S_.fill_label(l,v)
    ref_c = tab_texts(Rf, strip=False); new_c = tab_texts(S2, strip=False)
    for tid in ref_c: check("R3",f"{tid} : résultats identiques à Sprint 15 (charges complètes)", ref_c[tid]==new_c[tid])
    CONSOLE["R3 compare REF"]=list(Rf.logs); CONSOLE["R3 compare NEW"]=list(S2.logs); Rf.close(); S2.close()

    # ═══════════ R5 legacy ═══════════
    say("R5 — Ancienne Projection legacy (pourcentage)")
    L=Sess(p, NEW, [LEGACY], "legacy1"); LR=Sess(p, REF, [LEGACY], "legacy1")
    L.tab("Hypothèses sim."); 
    check("R5","modèle historique, % ACTIF, aucun avertissement détaillé", L.page.get_by_test_id("charges-modele").get_attribute("data-modele")=="historique" and L.page.locator("label",has_text="ACTIF").count()==1 and L.page.get_by_test_id("charges-incompletes").count()==0)
    ltxt={}; rtxt={}
    for lab,tid in RES_TABS:
        L.tab(lab); LR.tab(lab)
        check("R5",f"{lab} : aucun signal de charges détaillées", L.page.get_by_test_id("charges-signal-resultats").count()==0)
        ltxt[tid]=L.content_text(False); rtxt[tid]=LR.content_text(False)
        check("R5",f"{lab} : texte identique à Sprint 15", ltxt[tid]==rtxt[tid])
    check("R5","charges an.1 legacy = 30 % de 6 840 € (2 052 €) inchangées", "2 052 €" in (L.tab("Hypothèses sim.") or L.content_text(False)))
    L.close(); LR.close()

    # ═══════════ R6 bascule ═══════════
    say("R6 — Bascule legacy → détaillé")
    B=Sess(p, NEW, [LEGACY], "legacy1"); BR=Sess(p, REF, [LEGACY], "legacy1")
    for S_ in (B,BR): S_.tab("Hypothèses sim.")
    s0=json.dumps(B.stored(),sort_keys=True)
    i=B.champ("Charges de copropriété"); i.click(); i.fill("250"); B.page.wait_for_timeout(400)
    check("R6","confirmation visible", B.page.get_by_test_id("bascule-confirmation").is_visible())
    B.page.get_by_test_id("bascule-annuler").click(); B.page.wait_for_timeout(400)
    check("R6","Annuler : modèle historique et stockage inchangés", B.page.get_by_test_id("charges-modele").get_attribute("data-modele")=="historique" and json.dumps(B.stored(),sort_keys=True)==s0)
    B.tab("Performance")
    check("R6","Annuler : aucun signal sur les vues de résultats", B.page.get_by_test_id("charges-signal-resultats").count()==0)
    B.tab("Hypothèses sim."); i=B.champ("Charges de copropriété"); i.click(); i.fill("250"); B.page.wait_for_timeout(400)
    B.page.get_by_test_id("bascule-confirmer").click(); B.page.wait_for_timeout(500)
    st=B.stored()[0]["simHypotheses"]
    check("R6","Confirmer : \"250\" exact, quatre postes \"\", % ignoré", str(st["charges_copro_initiales"])=="250" and all(st[k]=="" for k in CH[1:]) and B.page.locator("label",has_text="IGNORÉ").count()==1)
    for lab,tid in RES_TABS:
        B.tab(lab); b=B.banner()
        check("R6",f"{lab} : signal nomme les quatre postes vides, pas la copro", b.is_visible() and all(x in b.inner_text() for x in ("Assurance PNO","Honoraires de gérance","Garantie Loyers Impayés","Taxe foncière")) and "Charges de copropriété" not in b.inner_text())
    B.tab("Indicateurs financiers"); B.page.screenshot(path="captures/R6_desktop_apres_bascule_indicateurs.png")
    # références identiques après les mêmes saisies sur Sprint 15
    BR.tab("Hypothèses sim."); i=BR.champ("Charges de copropriété"); i.click(); i.fill("250"); BR.page.wait_for_timeout(400); BR.page.get_by_test_id("bascule-confirmer").click(); BR.page.wait_for_timeout(500)
    bt=tab_texts(B,True); brt=tab_texts(BR,False)
    for tid in bt: check("R6",f"{tid} : résultats identiques à Sprint 15 après bascule", bt[tid]==brt[tid])
    B.page.reload(); B.page.wait_for_timeout(1500); B.tab("Performance")
    check("R6","rechargement : signal toujours présent et modèle détaillé conservé", B.banner().is_visible())
    CONSOLE["R6 NEW"]=list(B.logs); CONSOLE["R6 REF"]=list(BR.logs); B.close(); BR.close()

    # ═══════════ R7 Rétrospectif ═══════════
    say("R7 — Rétrospectif")
    N=Sess(p, NEW, [RETRO], "retro1"); RR=Sess(p, REF, [RETRO], "retro1")
    for lab in ["Comptabilité"]+[l for l,_ in RES_TABS]:
        for S_ in (N,RR):
            S_.tab(lab)
            if lab=="Comptabilité":
                S_.page.get_by_text(re.compile(r"^An\.2022")).first.click(); S_.page.wait_for_timeout(700)
        check("R7",f"{lab} : aucun signal de Projection", N.page.get_by_test_id("charges-signal-resultats").count()==0 and N.page.get_by_test_id("charges-incompletes").count()==0)
        check("R7",f"{lab} : texte identique à Sprint 15", N.content_text(False)==RR.content_text(False))
    N.tab("Comptabilité"); N.page.get_by_text(re.compile(r"^An\.2022")).first.click(); N.page.wait_for_timeout(500)
    check("R7","Comptabilité : formulaire de saisie affiché (copro, PNO…)", N.page.get_by_text("Charges de copropriété").first.is_visible())
    N.page.screenshot(path="captures/R7_desktop_retro_comptabilite.png")
    cn=sorted(set(N.logs)); cr=sorted(set(RR.logs))
    check("R7","console Rétrospectif identique à Sprint 15 (aucun message nouveau)", cn==cr, f"NEW={cn} REF={cr}")
    CONSOLE["R7 NEW"]=list(N.logs); CONSOLE["R7 REF"]=list(RR.logs); N.close(); RR.close()

    # ═══════════ R8 responsive ═══════════
    say("R8 — Responsive mobile (390×844)")
    M=Sess(p, NEW, mobile=True)
    try:
        M.new_projection("Projection M","600")
        from_bottom(M, "Performance")
        b=M.banner()
        vis=b.is_visible()
        check("R8","mobile : signal DANS LE VIEWPORT depuis le bas de l'onglet Hypothèses", vis and banner_in_view(M))
        check("R8","mobile : signal visible sur Performance", vis)
        rect=b.evaluate("e=>{const r=e.getBoundingClientRect();return {l:r.left,r:r.right,w:window.innerWidth,sw:document.documentElement.scrollWidth}}")
        Mr=Sess(p, REF, mobile=True); Mr.new_projection("Projection M","600"); Mr.tab("Performance")
        ref_sw=Mr.page.evaluate("document.documentElement.scrollWidth"); Mr.close()
        say(f"  (info) largeur de page mobile : NEW={rect['sw']} px, Sprint 15={ref_sw} px, viewport={rect['w']} px")
        check("R8","mobile : le bandeau tient dans le viewport (390 px) et n'ajoute aucun débordement par rapport à Sprint 15", rect["l"]>=0 and rect["r"]<=rect["w"]+0.5 and rect["sw"]<=ref_sw, str(rect))
        M.page.screenshot(path="captures/R8_mobile_incomplet_perf.png")
        for lab,tid in RES_TABS[1:]:
            from_bottom(M, lab); check("R8",f"mobile : {lab} signal dans le viewport, sans débordement ajouté", banner_in_view(M) and M.page.evaluate("document.documentElement.scrollWidth")<=ref_sw and M.banner().evaluate("e=>e.getBoundingClientRect().right<=window.innerWidth+0.5"))
        M.tab("Performance"); M.page.get_by_test_id("charges-signal-cta").click(); M.page.wait_for_timeout(700)
        check("R8","mobile : CTA ouvre Hypothèses (section Charges visible)", M.page.get_by_test_id("charges-modele").is_visible() and in_view(M.page,"section-charges"))
        M.page.screenshot(path="captures/R8_mobile_apres_CTA.png")
        M.tab("Hypothèses sim.")
        for l,v in zip(LABELS,["900","0","450","300","700"]): M.fill_label(l,v)
        M.tab("Performance"); check("R8","mobile : charges complètes → plus de signal", M.page.get_by_test_id("charges-signal-resultats").count()==0)
        M.page.screenshot(path="captures/R8_mobile_complet_perf.png")
    except Exception as e:
        check("R8","parcours mobile exécuté", False, repr(e)[:300])
    CONSOLE["R8 mobile"]=list(M.logs); M.close()

tot=sum(len(v) for v in OUT.values()); fails=[(sc,n,d) for sc,v in OUT.items() for ok,n,d in v if not ok]
say(f"\nCONTRÔLES: {tot}  FAIL: {len(fails)}")
for sc,n,d in fails: say(f"  FAIL [{sc}] {n} {d}")
say("CONSOLE (par session, erreurs/warnings uniquement):")
for k,v in CONSOLE.items(): say(f"  {k}: {len(v)} {sorted(set(v))[:2] if v else ''}")
json.dump({"out":{k:[[a,b,c] for a,b,c in v] for k,v in OUT.items()},"console":{k:v for k,v in CONSOLE.items()}}, open("recette16_result.json","w"), ensure_ascii=False)
