// Sprint 32 — Correction du traitement de l'investissement initial et des flux de l'An.0 (Projection).
// Plan de tests de la spécification (§10), cas 1 à 10. Valeurs de l'exemple de référence (§5) calculées à la main, jamais recopiées d'une sortie du moteur.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { computeSimulation } from "../computeSimulation.js";
import { computeAllYears } from "../computeAllYears.js";
import { detailApport, detailInvestissementAn0 } from "../apport.js";
import { calculerPayback } from "../../ui/payback.js";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const hyp = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2 };
const pret = (montant, frais = ["2000", "1000"]) => ({ montant_emprunt: montant, duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0", frais_caution: frais[0], frais_dossier: frais[1] });
// Exemple §5 : prix 200 000, notaire 15 000, travaux 5 000, agence 8 000, frais bancaires 3 000, emprunt 180 000.
// ADAPTATION JUSTIFIÉE (Sprint 44) : règle FAI — le prix saisi est le prix d'achat FAI (agence incluse) ; les frais d'agence (8 000) et le mobilier sont INFORMATIFS, jamais ajoutés.
// Coût d'acquisition 228 000 → 220 000, apport 51 000 → 43 000, charges d'exploitation An.0 28 000 → 20 000 (notaire + travaux), CAF An.0 −31 000 → −23 000.
// L'investissement (prix − emprunt = 20 000) est inchangé : c'est la preuve que l'identité comptable de l'An.0 est conservée (FTDi An.0 = CAF An.0 − investissement).
const bienS5 = (o = {}) => ({ prix_achat: "200000", frais_notaire: "15000", travaux_acquisition: "5000", frais_agence: "8000", valeur_mobilier: "", valeur_venale_acquisition: "200000", duree_amortissement: 25, annee_achat: "2026", annee_exploitation: "2026", prets: [pret("180000")], ...o });
const sim = (o = {}) => ({ duree_projection: 10, loyer_initial: "1000", charges_mensuelles: "", revalorisation_loyer: 1, taux_vacance: 0, charges_pct_loyers: 30, travaux_annuels: "", dotation_amort: "", interets_annee1: "", capital_annee1: "", taux_is: 15, taux_is_seuil: 42500,
  charges_copro_initiales: "1000", assurance_pno_initiale: "", honoraires_gerance_initiales: "", gli_initiales: "", taxe_fonciere_initiale: "", ...o });
const an0 = (b, s = sim()) => computeSimulation(b, s, hyp)[0];

// ── Cas 1 — exemple nominal ─────────────────────────────────────────────────────────────────────────
test("Cas 1 — exemple §5 (règle FAI) : charges 20 000, frais bancaires 3 000, apport 43 000, investissement 20 000", () => {
  const b = bienS5();
  const d = detailInvestissementAn0(b);
  assert.equal(d.chargesExploitation, 15000 + 5000);          // 20 000 : notaire + travaux, sans frais d'agence
  assert.equal(d.fraisBancaires, 3000);
  assert.equal(d.apport, 43000);
  assert.equal(d.investissement, 43000 - 20000 - 3000);       // 20 000
  assert.equal(d.chargesExploitation + d.fraisBancaires + d.investissement, d.apport);   // la somme des trois affectations retrouve l'apport
});
test("Cas 1 — Performance An.0 : charges −20 000, résultat financier −3 000, RCAI −23 000, IS 0, CAF −23 000 ; ligne de flux 20 000", () => {
  const r = an0(bienS5());
  assert.equal(r.produits, 0);
  assert.equal(r.charges_exploit, 20000);                     // affichée −20 000 par le tableau (ligne « neg »)
  assert.equal(r.ebe, -20000);
  assert.equal(r.dotation_amort, 0);
  assert.equal(r.rex, -20000);
  assert.equal(r.resultat_financier, -3000);
  assert.equal(r.rcai, -23000);
  assert.equal(r.is, 0);
  assert.equal(r.resultat_net, -23000);
  assert.equal(r.caf, -23000);
  assert.equal(r.cafCumul, -23000);
  assert.equal(r.investissement, 20000);                      // ligne « Flux d'investissement » du tableau des flux en An.0
  assert.equal(r.ftdi, -43000);                               // sortie de trésorerie An.0 = − apport
  assert.equal(r.ftdi, r.caf - r.investissement);             // −23 000 − 20 000 : aucun double comptage
  assert.equal(r.capital_rembourse, 180000);                  // capital emprunté An.0 inchangé (autres lecteurs : comparaison, CRD…)
  assert.equal(r.crd, 180000);
});

// ── Cas 2 à 5 — absences ────────────────────────────────────────────────────────────────────────────
test("Cas 2 — sans frais bancaires : résultat financier nul (pas de −0), investissement = apport − charges", () => {
  const b = bienS5({ prets: [pret("180000", ["", ""])] });
  const r = an0(b);
  assert.equal(r.resultat_financier, 0);
  assert.ok(Object.is(r.resultat_financier, 0), "pas de « −0 »");
  assert.equal(r.rcai, -20000);
  assert.equal(r.investissement, detailApport(b).apport - 20000);   // 40 000 − 20 000 = 20 000
  assert.equal(r.investissement, 20000);
});
test("Cas 3 — sans travaux à l'acquisition : charges = notaire seul", () => {
  const b = bienS5({ travaux_acquisition: "" });
  const r = an0(b);
  assert.equal(r.charges_exploit, 15000);
  assert.equal(detailApport(b).apport, 38000);                 // 200 000 + 15 000 + 3 000 − 180 000
  assert.equal(r.investissement, 38000 - 15000 - 3000);        // 20 000 : le prix (200 000) − emprunt (180 000) ne dépend pas des charges
});
test("Cas 4 — frais d'agence vides ou renseignés (informatifs, Sprint 44) : charges = notaire + travaux dans les deux cas, An.0 strictement identique", () => {
  const r = an0(bienS5({ frais_agence: "" }));
  assert.equal(r.charges_exploit, 15000 + 5000);
  assert.equal(r.investissement, 20000);
  assert.deepEqual(an0(bienS5({ frais_agence: "8000" })), r);
});
test("Cas 5 — sans charges d'exploitation : investissement = apport − frais bancaires seuls", () => {
  const b = bienS5({ frais_notaire: "", travaux_acquisition: "", frais_agence: "" });
  const r = an0(b);
  assert.equal(r.charges_exploit, 0);
  assert.equal(r.ebe, 0);
  assert.equal(r.resultat_financier, -3000);
  assert.equal(r.rcai, -3000);
  assert.equal(r.investissement, detailApport(b).apport - 3000);   // apport 23 000 − 3 000 = 20 000
  assert.equal(r.investissement, 20000);
});

// ── Cas 6 — charges et frais supérieurs à l'apport : résultat mathématique, sans plafonnement ──────
test("Cas 6 — charges + frais > apport : investissement négatif conservé (aucun plafonnement), rapprochement intact", () => {
  const b = bienS5({ prets: [pret("195000")] });               // apport = 220 000 + 3 000 − 195 000 = 28 000 > charges + frais (23 000) : investissement 5 000
  assert.equal(detailApport(b).apport, 28000);
  assert.equal(an0(b).investissement, 5000);
  const b2 = bienS5({ prets: [pret("215000")] });              // apport = 8 000 < charges + frais (23 000)
  const r2 = an0(b2);
  assert.equal(detailApport(b2).apport, 8000);
  assert.equal(r2.investissement, 8000 - 20000 - 3000);        // −15 000 : résultat mathématique, signalé, non masqué (flux comptable de l'An.0, non plafonné)
  assert.ok(r2.investissement < 0);
  assert.equal(r2.ftdi, r2.caf - r2.investissement);
});
test("Cas 6 bis — financement supérieur au coût + frais (apport plafonné à 0 par la convention existante) : rapprochement intact", () => {
  const b = bienS5({ prets: [pret("240000")] });               // brut = 223 000 − 240 000 < 0 → apport 0 (convention préexistante)
  const r = an0(b);
  assert.equal(detailApport(b).apport, 0);
  assert.equal(r.ftdi, 0);                                     // aucune sortie de trésorerie An.0 (inchangé)
  assert.equal(r.ftdi, r.caf - r.investissement);              // identité conservée : −23 000 − (−23 000)
});

// ── Cas 7 — cohérence des écrans : une seule source de calcul ────────────────────────────────────────
test("Cas 7 — l'investissement du récapitulatif (apport.js) et celui du moteur (ligne du tableau des flux) sont strictement identiques", () => {
  for (const b of [bienS5(), bienS5({ frais_agence: "" }), bienS5({ prets: [pret("215000")] }), bienS5({ valeur_mobilier: "4000" })]) {
    assert.strictEqual(an0(b).investissement, detailInvestissementAn0(b).investissement);
    assert.strictEqual(an0(b).charges_exploit, detailInvestissementAn0(b).chargesExploitation);
    assert.strictEqual(-an0(b).resultat_financier || 0, detailInvestissementAn0(b).fraisBancaires);
  }
});
test("Cas 7 — mobilier (informatif, Sprint 44) : ni charge d'exploitation ni investissement supplémentaire ; la somme des trois affectations retrouve l'apport", () => {
  const b = bienS5({ valeur_mobilier: "4000" });
  const d = detailInvestissementAn0(b);
  assert.equal(d.chargesExploitation, 20000);                  // le mobilier n'est PAS une charge d'exploitation
  assert.equal(d.investissement, 20000);                       // prix FAI 200 000 − emprunt 180 000 : le mobilier (déjà dans le prix) n'y change rien
  assert.deepEqual(d, detailInvestissementAn0(bienS5()));
  assert.equal(d.chargesExploitation + d.fraisBancaires + d.investissement, d.apport);
});
test("Cas 7 — les écrans n'ont aucun calcul local : onglet Bien et tableau des flux lisent la source unique / le moteur", () => {
  const jsx = readFileSync(join(racine, "Return-v3_57.jsx"), "utf8");
  assert.match(jsx, /decompositionApport\(bien\)/);                                      // TabBien : source unique (Sprint 44 : decompositionApport ; detailInvestissementAn0 en est la vue de compatibilité)
  assert.match(jsx, /r\.investissement!=null\?r\.investissement:r\.capital_rembourse/);   // tableau des flux : valeur du moteur, repli Rétrospectif
  assert.doesNotMatch(jsx, /frais_notaire\)\s*\+\s*parseNum\(bien\.travaux_acquisition\)\s*\+\s*parseNum\(bien\.frais_agence/);   // pas de somme locale des trois postes
  assert.match(jsx, /isSimulation&&\(\s*<div data-testid="bien-charges-exploitation"/);   // Acquisition : poste distinct, Projection uniquement
  // ADAPTATION JUSTIFIÉE (Sprint 45) : le « Récapitulatif de l'opération » (cartes recap-*) est supprimé de Détail & paramètres sur décision du Product Owner ; la décomposition de l'An.0
  // reste lue dans la source unique (engine/apport.js) par le moteur, le tableau des flux et la Synthèse. Le test vérifie la suppression ET la non-réintroduction d'un calcul local.
  for (const t of ["recap-charges-exploitation", "recap-resultat-financier", "recap-investissement"]) assert.ok(!jsx.includes(`t:"${t}"`), `${t} supprimé`);
  assert.ok(!jsx.includes("apportInvestissement(bien,isSimulation)") || jsx.indexOf("apportInvestissement(bien,isSimulation)") > jsx.indexOf("function TabPlusValue("), "plus de lecture de l'apport à l'investissement dans TabBien");
});

// ── Cas 8 — non-régression années 1 à N ──────────────────────────────────────────────────────────────
test("Cas 8 — années 1 à N : toutes les grandeurs identiques sauf la CAF cumulée (décalage constant = CAF An.0) ; FTDi, VAN, TRI identiques", () => {
  const b = bienS5();
  const r = computeSimulation(b, sim(), hyp);
  // Comparaison : même bien sans notaire ni frais bancaires (l'agence, informative depuis le Sprint 44, ne compte plus). Les TRAVAUX sont conservés : ils font partie de la base amortissable (80 % du prix + travaux),
  // donc de la dotation des années 1 à N (règle d'amortissement inchangée, hors périmètre).
  const sansAn0 = computeSimulation({ ...b, frais_notaire: "", frais_agence: "", prets: [pret("180000", ["", ""])] }, sim(), hyp);
  // Années 1 à N : notaire, agence et frais bancaires n'entrent pas dans les années d'exploitation (prêt et base amortissable inchangés).
  for (let a = 1; a <= 10; a++) {
    for (const k of ["produits", "charges_exploit", "ebe", "dotation_amort", "rex", "interets", "adi", "resultat_financier", "rcai", "capital_rembourse", "crd", "annuite", "valeur_venale"]) {   // ADAPTATION JUSTIFIÉE (Sprint 39) : is, résultat net, CAF, DSCR écartés — le déficit de l'An.0 (notaire, agence, frais bancaires) est désormais imputé sur les premiers bénéfices
      assert.strictEqual(r[a][k], sansAn0[a][k], `An.${a} ${k}`);
    }
  }
  // CAF cumulée : prolonge la CAF An.0 (somme réelle) — arithmétique indépendante du moteur
  let cumul = -23000;
  for (let a = 1; a <= 10; a++) { cumul += r[a].caf; assert.ok(Math.abs(r[a].cafCumul - cumul) < 1e-6, `CAF cumulée An.${a}`); }
});
test("Cas 8 — le FTDi cumulé, la VAN et le TRI (flux de trésorerie) ne changent pas : ils partent toujours de − apport", () => {
  const r = computeSimulation(bienS5(), sim(), hyp);
  assert.equal(r[0].ftdiCumul, -43000);
  let cum = -43000;
  for (let a = 1; a <= 10; a++) { cum += r[a].ftdi; assert.ok(Math.abs(r[a].ftdiCumul - cum) < 1e-6, `FTDi cumulé An.${a}`); }
  let van = 0; for (let i = 0; i <= 10; i++) van += (i === 0 ? -43000 : r[i].ftdi) / Math.pow(1.04, i);
  assert.ok(Math.abs(r[10].van - van) < 1e-6);
});
test("Cas 8 — IS : barème unique pour l'An.0 et les années d'exploitation (RCAI An.0 ≤ 0 ⇒ IS 0 ; années bénéficiaires inchangées)", () => {
  const r = computeSimulation(bienS5(), sim({ loyer_initial: "6000", charges_copro_initiales: "0" }), hyp);
  assert.equal(r[0].is, 0);
  const ann = r.slice(1).find((x) => x.rcai > 0);
  assert.ok(ann, "une année bénéficiaire existe dans ce jeu");
  // ADAPTATION JUSTIFIÉE (Sprint 39) : le barème s'applique à la base taxable après imputation des déficits (RCAI − déficit imputé).
  const base = ann.base_taxable_is;
  const attendu = base <= 42500 ? base * 0.15 : 42500 * 0.15 + (base - 42500) * 0.25;
  assert.ok(Math.abs(ann.is - attendu) < 1e-6);
});

// ── Cas 9 — Rétrospectif inchangé ────────────────────────────────────────────────────────────────────
test("Cas 9 — Rétrospectif : An.0 = notaire + travaux, frais bancaires, capital emprunté en flux, aucune clé `investissement` ; identique à la Projection sur les charges (Sprint 44)", () => {
  const r = computeAllYears(bienS5(), {}, hyp)[0];
  assert.equal(r.charges_exploit, 15000 + 5000);               // Sprint 44 : même règle qu'en Projection (l'agence n'est comptée dans aucun des deux modes)
  assert.equal(r.charges_exploit, an0(bienS5()).charges_exploit);
  assert.equal(r.resultat_financier, -3000);
  assert.equal(r.caf, -(15000 + 5000 + 3000));
  assert.equal(r.capital_rembourse, 180000);
  assert.equal(r.ftdi, -43000);
  assert.ok(!("investissement" in r), "le Rétrospectif ne reçoit pas la clé du Sprint 32");
});

// ── Cas 10 — persistance et rechargement ─────────────────────────────────────────────────────────────
test("Cas 10 — sauvegarde / rechargement : mêmes valeurs après aller-retour JSON des données (aucune nouvelle clé persistée)", () => {
  const b = bienS5(), s = sim();
  const avant = computeSimulation(b, s, hyp);
  const apres = computeSimulation(JSON.parse(JSON.stringify(b)), JSON.parse(JSON.stringify(s)), hyp);
  assert.deepEqual(JSON.parse(JSON.stringify(apres)), JSON.parse(JSON.stringify(avant)));
  // Les trois postes se déduisent de champs existants du bien : aucune clé de scénario ajoutée (règle des « 4 endroits » sans objet).
  const src = readFileSync(join(racine, "engine", "apport.js"), "utf8");
  assert.doesNotMatch(src, /simHyp|scenario/i);
});

// ── Conséquence assumée de l'arbitrage (§3 appliqué tel quel) : le point mort part de la CAF An.0 ───────
test("Point mort : part de la CAF cumulée An.0 (− 23 000 € sur l'exemple FAI) ; sans aucune charge ni frais en An.0, « déjà atteint »", () => {
  const r = computeSimulation(bienS5(), sim(), hyp);
  assert.equal(r[0].cafCumul, -23000);
  const p = calculerPayback(r.map((x) => x.cafCumul));
  assert.ok(p.statut === "atteint" || p.statut === "non_atteint");
  const vide = computeSimulation(bienS5({ frais_notaire: "", travaux_acquisition: "", frais_agence: "", prets: [pret("180000", ["", ""])] }), sim(), hyp);
  assert.equal(calculerPayback(vide.map((x) => x.cafCumul)).statut, "deja");
});
