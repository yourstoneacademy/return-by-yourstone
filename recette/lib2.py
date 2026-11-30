import json, re
from playwright.sync_api import sync_playwright
NEW, REF = 5173, 5190
LEGACY = {
  "id":"legacy1","mode":"simulation",
  "bien":{"nom":"Ancien T2","type_bien":"T2","annee_achat":"2024","annee_exploitation":"2024","prix_achat":"100000"},
  "annees":{}, "hypotheses":{"taux_actualisation":4,"taux_is":15,"taux_is_seuil":42500,"taux_revalorisation":2.5},
  "simHypotheses":{"duree_projection":20,"loyer_initial":"600","revalorisation_loyer":1.5,"taux_vacance":5,"charges_pct_loyers":30,"travaux_annuels":"","dotation_amort":"","interets_annee1":"","capital_annee1":"","taux_is":15,"taux_is_seuil":42500},
  "createdAt":"2026-01-01T00:00:00.000Z"}
RETRO = {"id":"retro1","mode":"analyse",
 "bien":{"nom":"Rétro T3","type_bien":"T3","annee_achat":"2022","annee_exploitation":"2022","prix_achat":"150000","frais_notaire":"11000"},
 "annees":{"2022":{"loyers_hc":"7200","charges_copro":"900","travaux":"300","assurance_pno":"120","honoraires_gerance":"500","gli":"200","taxe_fonciere":"650","dotation_amortissement":"4800","interets_emprunt":"2500","adi":"","capital_rembourse_saisi":"3000","is":"0","charges_encaissees":"","autres_produits":""},
           "2023":{"loyers_hc":"7400","charges_copro":"950","taxe_fonciere":"680"}},
 "hypotheses":{"taux_actualisation":4,"taux_is":15,"taux_is_seuil":42500,"taux_revalorisation":2.5},
 "createdAt":"2026-01-01T00:00:00.000Z"}
RES_TABS = [("Performance","perf"),("Flux de trésorerie","flux"),("Plus-value","plusvalue"),("Indicateurs financiers","indicateurs"),("Graphiques","graphiques"),("Synthèse IA","synthese")]
PERIM = {"perf":"charges, EBE, résultat net","flux":"flux de trésorerie après dette","plusvalue":"La plus-value elle-même n'est pas concernée",
         "indicateurs":"Le rendement brut n'est pas concerné","graphiques":"courbes de CAF","synthese":"commentaire généré"}
LABELS = ["Charges de copropriété","Assurance PNO","Honoraires de gérance","Garantie Loyers Impayés (GLI)","Taxe foncière"]
CH = ["charges_copro_initiales","assurance_pno_initiale","honoraires_gerance_initiales","gli_initiales","taxe_fonciere_initiale"]

class Sess:
    def __init__(self, p, port, entries=None, actif=None, mobile=False):
        self.port=port; self.logs=[]
        self.b=p.chromium.launch()
        vp={"width":390,"height":844} if mobile else {"width":1400,"height":1100}
        self.ctx=self.b.new_context(viewport=vp); self.page=self.ctx.new_page(); self.page.set_default_timeout(6000)
        self.page.on("console", lambda m: self.logs.append((m.type,m.text[:160])) if m.type in ("error","warning") else None)
        self.page.on("pageerror", lambda e: self.logs.append(("pageerror",str(e)[:200])))
        self.page.goto(f"http://127.0.0.1:{port}/")
        self.page.evaluate("""([es,a])=>{localStorage.clear();localStorage.setItem('sl_biens_v1',JSON.stringify(es));if(a)localStorage.setItem('sl_actif_v1',JSON.stringify(a));localStorage.setItem('sl_onboarding_done_v1','true');localStorage.setItem('sl_tour_done_v1','true');}""",[entries or [],actif])
        self.page.reload(); self.page.wait_for_timeout(1500)
    def close(self): self.b.close()
    # navigation
    def tab(self, label):
        loc = self.page.get_by_text(label, exact=True)
        if loc.count() == 0:   # le libellé d'onglet peut porter un complément (indicateur d'état) : repli par préfixe
            loc = self.page.get_by_text(re.compile(r"^\s*" + re.escape(label)))
        loc.first.click(); self.page.wait_for_timeout(600)
    def new_projection(self, nom="Proj", loyer="600"):
        pg=self.page
        pg.get_by_role("button", name="Nouvelle analyse").first.click(); pg.wait_for_timeout(400)
        pg.get_by_text("Projections sur hypothèses paramétrables").click()
        pg.get_by_placeholder(re.compile(".*")).first.fill(nom)
        pg.get_by_role("button", name=re.compile("Créer l'analyse")).click(); pg.wait_for_timeout(1000)
        self.tab("Hypothèses sim.")
        if loyer: self.fill_label("Loyer mensuel HC", loyer)
    def champ(self, label):
        return self.page.locator("label", has_text=label).first.locator("xpath=ancestor::div[2]").locator("input")
    def fill_label(self, label, val):
        i=self.champ(label); i.click(); i.fill(val); self.page.wait_for_timeout(250); self.page.keyboard.press("Tab"); self.page.wait_for_timeout(250)
    def stored(self):
        return json.loads(self.page.evaluate("localStorage.getItem('sl_biens_v1')") or "[]")
    def banner(self): return self.page.get_by_test_id("charges-signal-resultats")
    def content_text(self, strip_banner=True):
        """Texte (textContent d'un CLONE du DOM : le DOM réel n'est pas touché). Le bandeau Sprint 16 est retiré
        du clone si demandé ; horodatage neutralisé ; espaces normalisés. Même méthode des deux côtés (REF / NEW)."""
        t=self.page.evaluate("""(strip)=>{const c=document.body.cloneNode(true);
            if(strip) c.querySelectorAll('[data-testid=charges-signal-resultats],[data-testid=retro-signal-resultats]').forEach(e=>e.remove());
            c.querySelectorAll('script,style').forEach(e=>e.remove()); return c.textContent;}""", strip_banner)
        t=re.sub(r"Sauvegardé \d\d:\d\d","Sauvegardé HH:MM",t).replace("\u202f"," ").replace("\xa0"," ").replace("v3.57 — NOUVEAU","")  # badge temporaire (auto-masqué), instable dans le temps
        return re.sub(r"\s+"," ",t).strip()

# ── Sprint 18 : fixture Rétrospectif réaliste (clés = index d'exploitation 1..N, comme addAnnee) ──
def _y(**o):
    d={"loyers_hc":"7200","charges_encaissees":"","autres_produits":"","charges_copro":"500","travaux":"","assurance_pno":"120","honoraires_gerance":"400","gli":"","taxe_fonciere":"600","dotation_amortissement":"3000","interets_emprunt":"2300","adi":"","capital_rembourse_saisi":"2965","is":""}
    d.update(o); return d
RETRO_REEL = {"id":"retroR","mode":"analyse","createdAt":"2026-01-01T00:00:00.000Z",
  "bien":{"nom":"Rétro réel","type_bien":"T2","annee_achat":"2022","annee_exploitation":"2022","prix_achat":"100000","frais_notaire":"8000","duree_amortissement":25,
          "prets":[{"id":"p1","label":"Prêt 1","montant_emprunt":"80000","taux_emprunt":"3","duree_emprunt":"20","taux_adi":"0","frais_caution":"","frais_dossier":""}]},
  "annees":{"1":_y(),"2":_y(),"3":_y()},
  "hypotheses":{"taux_actualisation":4,"taux_is":15,"taux_is_seuil":42500,"taux_revalorisation":2.5}}
