# Recette technique Sprint 34 (Playwright, navigateur réel sur le build). NE REMPLACE PAS la recette manuelle du fondateur.
import json, re, copy, sys
from playwright.sync_api import sync_playwright
from lib2 import Sess, RETRO_REEL
PORT = 5173
OUT = []
def check(name, cond, detail=""):
    OUT.append((bool(cond), name, detail)); print(("  PASS " if cond else "  FAIL ") + name + (f" — {detail}" if detail and not cond else ""), flush=True); return bool(cond)
def proj(loyer, nom):
    return {"id":"p"+str(loyer),"mode":"simulation","createdAt":"2026-01-01T00:00:00.000Z",
      "bien":{"nom":nom,"type_bien":"T2","annee_achat":"2024","annee_exploitation":"2024","prix_achat":"200000","frais_notaire":"15000","travaux_acquisition":"5000","frais_agence":"8000","valeur_venale_acquisition":"205000",
              "duree_amortissement":25,"prets":[{"id":"p1","label":"Prêt 1","montant_emprunt":"180000","taux_emprunt":"3.5","duree_emprunt":"20","taux_adi":"0","frais_caution":"2000","frais_dossier":"1000"}]},
      "annees":{}, "hypotheses":{"taux_actualisation":4,"taux_is":15,"taux_is_seuil":42500,"taux_revalorisation":2},
      "simHypotheses":{"duree_projection":10,"loyer_initial":str(loyer),"revalorisation_loyer":1,"taux_vacance":0,"charges_pct_loyers":30,"travaux_annuels":"","dotation_amort":"","interets_annee1":"","capital_rembourse_annee1":""}}
def ouvre(p, entry, mobile=False, lang="fr", vp=None):
    S = Sess(p, PORT, [entry], entry["id"], mobile=mobile)
    if vp: S.page.set_viewport_size(vp)
    if lang=="en":
        S.page.evaluate("localStorage.setItem('ys-locale','en')"); S.page.reload(); S.page.wait_for_timeout(1500)
    return S
def goto_syn(S, lab="Synthèse"):
    S.tab(lab); S.page.wait_for_timeout(500)
def overflow(S): return S.page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
with sync_playwright() as p:
    # 1 — Projection, point mort atteint, desktop
    S = ouvre(p, proj(1800, "Atteint")); pg = S.page
    nav = [t.strip() for t in pg.evaluate("[...document.querySelectorAll('button,a,div')].filter(e=>e.children.length<=3&&/^(Synthèse|Synthèse IA|Plus-value)$/.test(e.textContent.trim())).map(e=>e.textContent.trim())")]
    check("navigation : « Synthèse », « Synthèse IA » et « Plus-value » présents", {"Synthèse","Synthèse IA","Plus-value"} <= set(nav), str(set(nav)))
    S.tab("Plus-value")
    ids = pg.evaluate("[...document.querySelectorAll('[data-testid^=pv-row-]')].map(e=>e.dataset.testid)")
    check("Plus-value : 10 lignes dans l'ordre", ids == ["pv-row-vv","pv-row-prix","pv-row-pv-annuelle","pv-row-pv-cumulee","pv-row-reval","pv-row-crd","pv-row-capital","pv-row-vnr","pv-row-impot","pv-row-enp"], str(ids))
    check("Plus-value : Tableau 1 et Tableau 2 absents", pg.get_by_test_id("pv-tableau-1").count()==0 and pg.get_by_test_id("pv-tableau-2").count()==0)
    txt = S.content_text(); check("Plus-value : aucune mention « Tableau 1/2 »", not re.search(r"Tableau\s*[12]", txt))
    check("Plus-value : note ENP (stock) visible", pg.get_by_test_id("pv-note-enp").count()==1 and "stock" in pg.get_by_test_id("pv-note-enp").inner_text())
    vnr = pg.get_by_test_id("pv-row-vnr").inner_text(); enp = pg.get_by_test_id("pv-row-enp").inner_text()
    nums = lambda s: re.findall(r"-?\d[\d\s  ]*", s)
    check("Plus-value : ENP = VNR (impôt neutralisé à 0), valeurs affichées identiques", [x.strip() for x in nums(vnr)] == [x.strip() for x in nums(enp)], f"{vnr!r} / {enp!r}")
    t2_pv = None
    goto_syn(S)
    check("Synthèse : page affichée", pg.get_by_test_id("synthese-resultats").count()==1)
    check("Synthèse : Tableau 2 présent (pv-tableau-2)", pg.get_by_test_id("pv-tableau-2").count()==1)
    check("Synthèse ≠ Synthèse IA (pas de bouton de génération IA)", pg.get_by_role("button", name=re.compile("Générer la synthèse IA")).count()==0)
    check("Synthèse : graphique de point mort présent (svg role=img)", pg.get_by_test_id("synthese-payback-graphique").locator("svg[role=img]").count()>=1)
    sel = pg.get_by_test_id("synthese-annee-select"); opts = sel.locator("option").all_inner_texts()
    check("Synthèse : sélecteur d'années (An.1…An.10, pas d'An.0)", len(opts)==10 and opts[0].endswith("An.1") and not any("An.0" in o for o in opts), str(opts))
    v1 = pg.get_by_test_id("synthese-annee-valeur-montant").inner_text(); band1 = pg.get_by_test_id("synthese-payback-graphique").get_by_test_id("chart-selection-band").count()
    sel.select_option("5"); pg.wait_for_timeout(400)
    v5 = pg.get_by_test_id("synthese-annee-valeur-montant").inner_text(); tag = pg.get_by_test_id("synthese-payback-graphique").get_by_test_id("chart-selection-tag").all_text_contents()
    check("Changement d'année : la valeur lue change (An.1 → An.5)", v1 != v5, f"{v1} / {v5}")
    check("Changement d'année : bande et pastille de sélection présentes sur le graphique", band1>=1 and len(tag)>=1 and "An.5" in " ".join(tag), f"band={band1} tag={tag}")
    check("Synthèse : repère de point mort atteint (marqueur)", pg.get_by_test_id("synthese-payback-graphique").get_by_test_id("chart-marker").count()>=1)
    check("Synthèse : pas de débordement horizontal (desktop)", overflow(S) <= 1, str(overflow(S)))
    # export HTML de l'onglet
    S.page.context.set_default_timeout(15000)
    with pg.expect_download() as dl: pg.get_by_test_id("export-html-btn").click()
    path = dl.value.path(); html = open(path, encoding="utf8").read()
    check("Export HTML Synthèse : fichier produit, contient le tableau 2 et le graphique", "Enrichissement patrimonial net" in html and "<svg" in html and "Point mort atteint" in html and len(html)>5000, f"{len(html)} octets")
    check("Export HTML : année sélectionnée (An.5) reprise dans l'export", "An.5 · 2028" in html)
    # Performance non régressée
    S.tab("Performance"); pg.wait_for_timeout(500)
    check("Performance > Synthèse : graphique de point mort toujours présent", pg.locator("svg[role=img]").count()>=1)
    S.tab("Synthèse IA"); check("Synthèse IA : toujours accessible", pg.get_by_role("button", name=re.compile("Générer la synthèse IA")).count()>=1)
    S.tab("Synthèse"); check("État conservé au retour sur Synthèse (année locale, pas de crash)", pg.get_by_test_id("synthese-annee-select").count()==1)
    errs=[l for l in S.logs if l[0] in ("pageerror","error")]; check("aucune erreur console (desktop, Projection)", not errs, str(errs[:3])); S.close()

    # 2 — point mort NON atteint
    S = ouvre(p, proj(250, "NonAtteint")); pg = S.page; goto_syn(S)
    check("Non atteint : graphique affiché sans marqueur de point mort", pg.get_by_test_id("synthese-payback-graphique").locator("svg[role=img]").count()>=1 and pg.get_by_test_id("synthese-payback-graphique").get_by_test_id("chart-marker").count()==0)
    check("Non atteint : texte de résumé du bloc partagé présent", len(pg.get_by_test_id("synthese-payback-graphique").inner_text())>40)
    errs=[l for l in S.logs if l[0] in ("pageerror","error")]; check("aucune erreur console (non atteint)", not errs, str(errs[:3])); S.close()

    # 3 — Rétrospectif
    S = ouvre(p, RETRO_REEL); pg = S.page; S.tab("Plus-value")
    ids = pg.evaluate("[...document.querySelectorAll('[data-testid^=pv-row-]')].map(e=>e.dataset.testid)")
    check("Rétrospectif — Plus-value : 10 lignes dans l'ordre", ids == ["pv-row-vv","pv-row-prix","pv-row-pv-annuelle","pv-row-pv-cumulee","pv-row-reval","pv-row-crd","pv-row-capital","pv-row-vnr","pv-row-impot","pv-row-enp"], str(ids))
    goto_syn(S)
    check("Rétrospectif — Synthèse : page, tableau 2, sélecteur et graphique", all(pg.get_by_test_id(i).count()==1 for i in ("synthese-resultats","pv-tableau-2","synthese-annee-select")) and pg.locator("svg[role=img]").count()>=1)
    errs=[l for l in S.logs if l[0] in ("pageerror","error")]; check("aucune erreur console (Rétrospectif)", not errs, str(errs[:3])); S.close()

    # 4 — mobile et tablette
    for nom, vp, mob in (("mobile 390×844", {"width":390,"height":844}, True), ("tablette 820×1180", {"width":820,"height":1180}, False)):
        S = ouvre(p, proj(1800, "Resp"), mobile=mob, vp=vp); pg = S.page
        try:
            if mob:
                pg.wait_for_timeout(500)
                # navigation mobile : le libellé « Synthèse » doit être atteignable (menu/barre)
                try: S.tab("Synthèse")
                except Exception:
                    pg.get_by_role("button", name=re.compile("menu|Menu|☰")).first.click(); pg.wait_for_timeout(400); S.tab("Synthèse")
            else: S.tab("Synthèse")
            pg.wait_for_timeout(600)
            check(f"{nom} : onglet Synthèse atteint par la navigation", pg.get_by_test_id("synthese-resultats").count()==1)
            check(f"{nom} : pas de débordement horizontal de la page", overflow(S) <= 1, str(overflow(S)))
            box = pg.get_by_test_id("synthese-annee-select").bounding_box(); check(f"{nom} : sélecteur d'année ≥ 40 px de haut et dans l'écran", box and box["height"]>=40 and box["x"]>=0 and box["x"]+box["width"]<=vp["width"]+1, str(box))
            pg.get_by_test_id("synthese-annee-select").select_option("3"); pg.wait_for_timeout(400)
            check(f"{nom} : changement d'année fonctionne", "An.3" in pg.get_by_test_id("synthese-annee-valeur").inner_text())
            S.tab("Plus-value"); pg.wait_for_timeout(400); check(f"{nom} : Plus-value sans débordement", overflow(S) <= 1, str(overflow(S)))
            pg.screenshot(path=f"/tmp/claude-0/-home-claude/1d05da14-e69e-5867-9494-45024744a7a1/scratchpad/s34_{'mobile' if mob else 'tablette'}.png")
        except Exception as e:
            check(f"{nom} : scénario sans exception", False, repr(e)[:300])
        errs=[l for l in S.logs if l[0] in ("pageerror","error")]; check(f"{nom} : aucune erreur console", not errs, str(errs[:3])); S.close()

    # 5 — anglais
    S = ouvre(p, proj(1800, "EN"), lang="en"); pg = S.page
    try:
        S.tab("Summary"); pg.wait_for_timeout(500)
        check("EN : onglet « Summary » distinct de « AI Summary », contenu traduit", pg.get_by_test_id("synthese-resultats").count()==1 and "RÉSULTATS" not in pg.get_by_test_id("synthese-resultats").inner_text())
        S.tab("Capital gain") if pg.get_by_text("Capital gain", exact=True).count() else None
    except Exception as e: check("EN : scénario", False, repr(e)[:300])
    S.close()
bad=[o for o in OUT if not o[0]]
print(f"\nBILAN : {len(OUT)-len(bad)}/{len(OUT)} OK"); json.dump(OUT, open("/tmp/claude-0/-home-claude/1d05da14-e69e-5867-9494-45024744a7a1/scratchpad/recette34.json","w"), ensure_ascii=False)
sys.exit(1 if bad else 0)
