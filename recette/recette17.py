import json, re, difflib
from lib2 import *
NEWP, REFP = 5173, 5190
OUT = {}; CONSOLE = {}
def say(s): print(s, flush=True)
def check(sc, name, cond, detail=""):
    OUT.setdefault(sc, []).append((bool(cond), name, detail)); say(f"  {'PASS' if cond else 'FAIL'} [{sc}] {name}" + (f" — {detail}" if detail and not cond else "")); return bool(cond)
MOCK = lambda note: {"content":[{"type":"text","text":f"**1. RÉSUMÉ EXÉCUTIF**\nSynthèse simulée déterministe (test).\n\nNOTE: {note}/10\nJustification simulée."}]}
CHARGES_OK = ["900","0","450","300","700"]

class Syn:
    """Session + interception du fournisseur IA (aucun appel réseau réel : requête interceptée, réponse simulée)."""
    def __init__(self, p, port, entries=None, actif=None, mobile=False, locale=None):
        self.S = Sess(p, port, entries, actif, mobile)
        self.prompts = []; self.mode = ("ok", 8)
        self.S.page.route("https://api.anthropic.com/**", self._handler)
        if locale:
            self.S.page.evaluate("l=>localStorage.setItem('ys-locale',l)", locale); self.S.page.reload(); self.S.page.wait_for_timeout(1200)
    @property
    def page(self): return self.S.page
    def _handler(self, route, request):
        try: self.prompts.append(json.loads(request.post_data)["messages"][0]["content"])
        except Exception as e: self.prompts.append("ERREUR CAPTURE "+repr(e))
        kind, arg = self.mode
        if kind=="ok": route.fulfill(status=200, content_type="application/json", body=json.dumps(MOCK(arg)))
        elif kind=="status": route.fulfill(status=arg, content_type="application/json", body="{}")
        else: route.abort()
    def generer(self, label="Synthèse IA"):
        self.S.tab(label)
        self.page.get_by_role("button", name=re.compile("Générer la synthèse IA|Generate AI summary")).click(); self.page.wait_for_timeout(1300)
        return self.prompts[-1] if self.prompts else None
    def close(self): self.S.close()

with sync_playwright() as p:
    # ═══ B1 : Projection incomplète (NEW) ═══
    say("B1 — Projection détaillée incomplète (cinq postes vides)")
    A = Syn(p, NEWP); A.S.new_projection("Etude A", "600")
    for lab in ["Performance","Flux de trésorerie","Plus-value","Indicateurs financiers","Graphiques"]:
        A.S.tab(lab); A.S.tab("Synthèse IA")
        b = A.S.banner()
        check("B1", f"depuis {lab} : accès à la Synthèse OK, bandeau Sprint 16 visible et dans le viewport", b.is_visible() and b.get_attribute("data-onglet")=="synthese" and b.evaluate("e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=window.innerHeight}") and A.page.get_by_role("button", name=re.compile("Générer la synthèse IA")).is_visible())
    sub = A.page.inner_text("body")
    check("B1","sous-titre Projection : estimations, plus « données réelles »", "estimations, pas de résultats réalisés" in sub and "données réelles saisies dans Return" not in sub)
    A.mode=("ok",9.5); pr = A.generer()
    check("B1","un appel intercepté", len(A.prompts)==1)
    check("B1","prompt : mode PROJECTION explicite", pr and "Mode de l'étude : PROJECTION (simulation sur hypothèses)" in pr)
    check("B1","prompt : modèle détaillé INCOMPLET + cinq postes nommés", pr and "Complétude des charges détaillées : INCOMPLÈTE" in pr and all(l in pr for l in LABELS))
    check("B1","prompt : surestimation, comptés pour 0 €, ne pas recalculer, ne pas inventer", pr and all(x in pr for x in ("SURESTIMÉS ou incomplets","comptés pour 0 €","ne recalcule pas les chiffres","n'invente ni les montants manquants")))
    check("B1","prompt : plus aucune formulation « données rétrospectives » / « DONNÉES COMPTABLES »", pr and "données rétrospectives" not in pr.lower() and "DONNÉES COMPTABLES PAR ANNÉE" not in pr)
    check("B1","prompt : trois catégories (calculable / sensible / limites)", pr and re.search(r"constats calculables.*indicateurs sensibles aux charges manquantes.*limites de l'analyse", pr, re.S))
    body = A.page.inner_text("body")
    cav = A.page.get_by_test_id("synthese-note-caveat")
    check("B1","note 9,5/10 : badge + mise en garde « provisoire », niveau projection_incomplete", "9.5" in body and cav.is_visible() and cav.get_attribute("data-niveau")=="projection_incomplete" and "provisoire" in cav.inner_text())
    check("B1","note 9,5/10 : AUCUN qualificatif flatteur (« Excellent investissement »)", "Excellent investissement" not in body)
    check("B1","bandeau Sprint 16 toujours visible après génération", A.S.banner().is_visible())
    A.page.screenshot(path="captures/B1_desktop_note_provisoire.png")
    # partiel : copro 900, PNO 0
    A.S.tab("Hypothèses sim."); A.S.fill_label("Charges de copropriété","900"); A.S.fill_label("Assurance PNO","0")
    A.mode=("ok",8); pr2 = A.generer()
    ligne = next((l for l in pr2.split("\n") if l.startswith("- Postes non renseignés : ") and "Dans les chiffres" not in l), "")
    check("B1","partiel : le 0 (PNO) et la copro ne sont PAS manquants ; les trois autres le restent", "Assurance PNO" not in ligne and "Charges de copropriété" not in ligne and all(x in ligne for x in ("Honoraires de gérance","Garantie Loyers Impayés","Taxe foncière")), ligne)
    check("B1","partiel : « 1 à 0 € saisi volontairement »", "dont 1 à 0 € saisi volontairement" in pr2)
    CONSOLE["B1"] = list(A.S.logs); A.close()

    # ═══ B2 : Projection complète ═══
    say("B2 — Projection détaillée complète (dont deux 0)")
    C = Syn(p, NEWP); C.S.new_projection("Etude A", "600")
    C.S.tab("Hypothèses sim.")
    for l,v in zip(LABELS, ["900","0","450","0","700"]): C.S.fill_label(l, v)
    C.S.tab("Synthèse IA"); check("B2","aucun bandeau d'incomplétude sur la Synthèse", C.S.page.get_by_test_id("charges-signal-resultats").count()==0)
    C.mode=("ok",8); pr = C.generer()
    check("B2","prompt : PROJECTION + charges COMPLÈTES", "Mode de l'étude : PROJECTION" in pr and "Complétude des charges détaillées : COMPLÈTE" in pr)
    check("B2","prompt : aucun bloc / mot d'incomplétude", "CHARGES DÉTAILLÉES INCOMPLÈTES" not in pr and "Postes non renseignés" not in pr and "INCOMPLÈTE" not in pr)
    cav = C.page.get_by_test_id("synthese-note-caveat"); body = C.page.inner_text("body")
    check("B2","note 8/10 : mise en garde « indicative » (projection) ET qualificatif conservé", cav.get_attribute("data-niveau")=="projection" and "indicative" in cav.inner_text() and "Excellent investissement" in body)
    CONSOLE["B2"] = list(C.S.logs); C.close()

    # ═══ B3 : legacy ═══
    say("B3 — Projection legacy (pourcentage)")
    L = Syn(p, NEWP, [LEGACY], "legacy1"); L.mode=("ok",7); pr = L.generer()
    check("B3","aucun bandeau d'incomplétude", L.S.page.get_by_test_id("charges-signal-resultats").count()==0)
    check("B3","prompt : PROJECTION + modèle historique + complétude sans objet", "Mode de l'étude : PROJECTION" in pr and "Modèle de charges : historique" in pr and "Complétude des charges détaillées : sans objet" in pr)
    check("B3","prompt : aucun avertissement propre aux cinq postes", "CHARGES DÉTAILLÉES INCOMPLÈTES" not in pr and "Postes non renseignés" not in pr and "SURESTIMÉS" not in pr)
    check("B3","parcours historique utilisable (note affichée)", "/10" in L.page.inner_text("body") and L.page.get_by_test_id("synthese-note-caveat").get_attribute("data-niveau")=="projection")
    CONSOLE["B3"] = list(L.S.logs); L.close()

    # ═══ B4 : Rétrospectif ═══
    say("B4 — Rétrospectif")
    R = Syn(p, NEWP, [RETRO], "retro1"); R.S.tab("Synthèse IA")
    check("B4","sous-titre inchangé (données réelles) et aucun bandeau", "données réelles saisies dans Return" in R.page.inner_text("body") and R.S.page.get_by_test_id("charges-signal-resultats").count()==0)
    R.mode=("ok",8); pr = R.generer()
    check("B4","prompt : RÉTROSPECTIF, données non auditées / non exhaustives", "Mode de l'étude : RÉTROSPECTIF" in pr and "non auditées ni certifiées" in pr and "non nécessairement exhaustives" in pr)
    check("B4","prompt : aucune alerte de complétude de Projection", all(x not in pr for x in ("CHARGES DÉTAILLÉES INCOMPLÈTES","Postes non renseignés","INCOMPLÈTE","PROJECTION")))
    check("B4","note affichée SANS mise en garde de projection, qualificatif conservé", R.page.get_by_test_id("synthese-note-caveat").count()==0 and "Excellent investissement" in R.page.inner_text("body"))
    CONSOLE["B4"] = list(R.S.logs); R.close()

    # ═══ B5/B6 : non-régression NEW vs Sprint 16 (texte des vues + chiffres du prompt) ═══
    say("B5/B6 — Non-régression : référence Sprint 16 vs Sprint 17")
    def collect(port, kind):
        if kind=="proj_inc": X=Syn(p,port); X.S.new_projection("Etude A","600")
        elif kind=="proj_ok":
            X=Syn(p,port); X.S.new_projection("Etude A","600"); X.S.tab("Hypothèses sim.")
            for l,v in zip(LABELS,CHARGES_OK): X.S.fill_label(l,v)
        elif kind=="legacy": X=Syn(p,port,[LEGACY],"legacy1")
        else: X=Syn(p,port,[RETRO],"retro1")
        texts={}
        for lab,tid in RES_TABS[:-1]:
            X.S.tab(lab); texts[tid]=X.S.content_text(True)
        X.S.tab("Synthèse IA"); texts["synthese_avant_gen"]=X.S.content_text(True)
        X.mode=("ok",8); pr=X.generer(); logs=list(X.S.logs); X.close()
        return texts, pr, logs
    for kind,nom in [("proj_inc","Projection incomplète"),("proj_ok","Projection complète"),("legacy","Projection legacy"),("retro","Rétrospectif")]:
        tn,pn,ln = collect(NEWP,kind); tr,pr_,lr = collect(REFP,kind)
        for tid in ("perf","flux","plusvalue","indicateurs","graphiques"):
            check("B6", f"{nom} : vue {tid} — texte identique à Sprint 16", tn[tid]==tr[tid])
        # Synthèse avant génération : seul le sous-titre peut différer (Projection)
        a,b = tr["synthese_avant_gen"], tn["synthese_avant_gen"]
        if kind=="retro": check("B6", f"{nom} : Synthèse (avant génération) identique à Sprint 16", a==b)
        else:
            OLD="Analyse automatique de votre investissement par Claude (Anthropic). La synthèse est générée à partir de vos données réelles saisies dans Return."
            NEW="Analyse automatique de votre projection par Claude (Anthropic). La synthèse est générée à partir des hypothèses saisies dans Return : il s'agit d'estimations, pas de résultats réalisés."
            check("B6", f"{nom} : Synthèse (avant génération) — identique à Sprint 16 au remplacement exact du sous-titre près", OLD in a and a.replace(OLD,NEW)==b, f"OLD présent={OLD in a}")
        # chiffres du prompt : aucune ligne de chiffres perdue, lignes retirées = formulations erronées uniquement
        la, lb = pr_.split("\n"), pn.split("\n")
        chiffre=lambda l: bool(re.search(r"€|%|An\.\d|DSCR|TRI|VAN|CRD|FTDi|CAF", l))
        retirees=[l for l in la if l not in lb]
        perdues=[l for l in la if chiffre(l) and l not in lb]
        attendues = {"Voici les données rétrospectives d'un investissement immobilier analysé avec Return by YourStone Academy.","## DONNÉES COMPTABLES PAR ANNÉE (20 ans)","**1. RÉSUMÉ EXÉCUTIF** (3-4 phrases) : vue d'ensemble de la performance, si l'investissement tient ses promesses."}
        check("B5", f"{nom} : aucune ligne de chiffres du prompt n'est perdue", len(perdues)==0, str(perdues[:3]))
        check("B5", f"{nom} : seules les formulations visées sont retirées du prompt", set(retirees) <= attendues|{"## DONNÉES COMPTABLES PAR ANNÉE (2 ans)"}, str([r[:80] for r in retirees if r not in attendues]))
        CONSOLE[f"B5 {nom} NEW"]=ln; CONSOLE[f"B5 {nom} REF"]=lr

    # ═══ B7 : erreurs / repli fournisseur ═══
    say("B7 — Erreurs du fournisseur IA (mécanismes de repli existants)")
    E = Syn(p, NEWP, [LEGACY], "legacy1"); E.S.tab("Synthèse IA")
    for kind,arg,att in [("status",500,"Erreur API : 500"),("status",401,"Erreur API : 401"),("abort",None,None)]:
        E.mode=(kind,arg)
        E.page.get_by_role("button", name=re.compile("Générer la synthèse IA|Réessayer|Retry")).first.click(); E.page.wait_for_timeout(1200)
        body=E.page.inner_text("body")
        check("B7", f"{kind} {arg or ''} : message d'erreur + bouton Réessayer, aucune note/mise en garde affichée", ("Vérifiez votre connexion" in body) and (att is None or att in body) and E.page.get_by_role("button", name="Réessayer").count()==1 and E.page.get_by_test_id("synthese-note-caveat").count()==0)
    E.mode=("ok",8); E.page.get_by_role("button", name="Réessayer").click(); E.page.wait_for_timeout(1200)
    check("B7","Réessayer après erreur → synthèse affichée", "/10" in E.page.inner_text("body") and "Vérifiez votre connexion" not in E.page.inner_text("body"))
    CONSOLE["B7 (erreurs réseau attendues)"]=[l for l in E.S.logs if not any(k in l[1] for k in ("Failed to load resource","net::ERR","Erreur"))]; E.close()

    # ═══ B8 : anglais ═══
    say("B8 — Interface en anglais : prompt reste en français (Standard i18n §7/§8), libellés d'interface en anglais")
    G = Syn(p, NEWP, locale="en"); G.S.new_projection("Etude A","600") if False else None
    G.close()
    G = Syn(p, NEWP); G.S.new_projection("Etude A","600")
    G.page.evaluate("localStorage.setItem('ys-locale','en')"); G.page.reload(); G.page.wait_for_timeout(1500)
    G.page.get_by_text("AI Summary", exact=False).first.click() if G.page.get_by_text("AI Summary", exact=False).count() else None
    try:
        G.S.tab("AI Summary")
    except Exception:
        pass
    body=G.page.inner_text("body")
    en_ui = "Automatic analysis of your projection" in body
    check("B8","interface anglaise : sous-titre Projection en anglais", en_ui, body[:200].replace("\n"," "))
    if en_ui:
        G.mode=("ok",9)
        G.page.get_by_role("button", name=re.compile("Generate AI summary")).click(); G.page.wait_for_timeout(1300)
        pr=G.prompts[-1] if G.prompts else ""
        body=G.page.inner_text("body")
        check("B8","prompt toujours en français (libellés de postes en français, pas en anglais)", "Complétude des charges détaillées : INCOMPLÈTE" in pr and "Assurance PNO" in pr and "Fill in" not in pr and "Rédige une synthèse structurée en français" in pr)
        check("B8","mise en garde de la note en anglais", "Provisional score" in body)
    CONSOLE["B8"]=list(G.S.logs); G.close()

    # ═══ B9 : mobile ═══
    say("B9 — Mobile 390×844")
    M = Syn(p, NEWP, mobile=True); M.S.new_projection("Etude A","600")
    M.mode=("ok",9); pr=M.generer()
    b=M.S.banner(); cav=M.page.get_by_test_id("synthese-note-caveat")
    check("B9","mobile : bandeau Sprint 16 présent sur la Synthèse et mise en garde de note visible, sans débordement ajouté", b.is_visible() and cav.is_visible() and cav.evaluate("e=>e.getBoundingClientRect().right<=window.innerWidth+0.5"))
    cav.scroll_into_view_if_needed(); M.page.screenshot(path="captures/B9_mobile_note_provisoire.png")
    CONSOLE["B9"]=list(M.S.logs); M.close()

tot=sum(len(v) for v in OUT.values()); fails=[(sc,n,d) for sc,v in OUT.items() for ok,n,d in v if not ok]
say(f"\nCONTRÔLES: {tot}  FAIL: {len(fails)}")
for sc,n,d in fails: say(f"  FAIL [{sc}] {n} {d}")
say("CONSOLE (erreurs/warnings par session):")
for k,v in CONSOLE.items(): say(f"  {k}: {len(v)} {sorted(set(map(str,v)))[:1] if v else ''}")
json.dump({"out":{k:[[a,b,c] for a,b,c in v] for k,v in OUT.items()},"console":{k:[list(x) for x in v] for k,v in CONSOLE.items()}}, open("recette17_result.json","w"), ensure_ascii=False)
