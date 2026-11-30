import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { computeSimulation, computeAllYears, detailApport, detailInvestissementAn0, apportInvestissement } from "../../engine/index.js";
import { calculerTableauxPlusValue, ligneTableau1, IMPOT_REVENTE_NEUTRALISE } from "../plusValueTableaux.js";

// Sprint correctif Plus-value — toutes les valeurs attendues ci-dessous sont calculées À LA MAIN (jamais recopiées d'une sortie du moteur).
const PRET = { montant_emprunt: "180000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0", frais_caution: "2000", frais_dossier: "1000" };
const bienVV = (vv, extra = {}) => ({ prix_achat: "200000", frais_notaire: "15000", travaux_acquisition: "5000", frais_agence: "8000", valeur_mobilier: "", valeur_venale_acquisition: vv, annee_achat: "2026", annee_exploitation: "2026", duree_amortissement: 25, prets: [PRET], ...extra });
const HYP = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2 };
const SIM = { duree_projection: 3, loyer_initial: "1000", revalorisation_loyer: 1, taux_vacance: 0, charges_pct_loyers: 30 };
const AN = { loyers_hc: "12000", charges_encaissees: "", autres_produits: "", charges_copro: "800", travaux: "", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900", dotation_amortissement: "5000", interets_emprunt: "6000", adi: "", capital_rembourse_saisi: "", is: "" };
const proj = (b) => computeSimulation(b, SIM, HYP);
const retro = (b) => computeAllYears(b, { 1: AN, 2: AN, 3: AN }, HYP);

// ── Bug n°1 — plus-value latente An.0 ───────────────────────────────────────────────────────────────────────────────
for (const [vv, attendu] of [["220000", 20000], ["200000", 0], ["190000", -10000]]) {
  test(`Bug 1 — prix 200 000 €, valeur vénale ${vv} € → plus-value latente An.0 = ${attendu} € (Projection ET Rétrospectif)`, () => {
    assert.equal(proj(bienVV(vv))[0].plus_value_latente, attendu);
    assert.equal(retro(bienVV(vv))[0].plus_value_latente, attendu);
  });
}
test("Bug 1 — valeur vénale d'acquisition non saisie : défaut = prix d'achat, plus-value latente An.0 = 0", () => {
  assert.equal(proj(bienVV(""))[0].plus_value_latente, 0);
  assert.equal(retro(bienVV(""))[0].plus_value_latente, 0);
});
test("Bug 1 — la plus-value latente reste = valeur vénale − prix d'achat à TOUTES les années (An.0 compris), dans les deux moteurs", () => {
  for (const r of [...proj(bienVV("220000")), ...retro(bienVV("220000"))]) assert.ok(Math.abs(r.plus_value_latente - (r.valeur_venale - 200000)) < 1e-6, `An.${r.annee}`);
});

// ── Cohérence de valorisation des deux moteurs ─────────────────────────────────────────────────────────────────────
test("Rétrospectif — VNR An.0 = valeur vénale An.0 − CRD An.0 (220 000 − 180 000 = 40 000), et non l'apport total (43 000)", () => {
  const r0 = retro(bienVV("220000"))[0];
  assert.equal(r0.valeur_nette_revente, 40000);
  assert.notEqual(r0.valeur_nette_revente, detailApport(bienVV("220000")).apport);
});
test("Rétrospectif — valeur vénale années 1 à N = valeur vénale d'acquisition × (1+2 %)^n (220 000 → 224 400 → 228 888), sans rupture avec l'An.0", () => {
  const r = retro(bienVV("220000"));
  assert.equal(r[0].valeur_venale, 220000);
  assert.ok(Math.abs(r[1].valeur_venale - 224400) < 1e-6);
  assert.ok(Math.abs(r[2].valeur_venale - 228888) < 1e-6);
  assert.ok(Math.abs(r[1].valeur_venale / r[0].valeur_venale - 1.02) < 1e-12);
});
test("Rétrospectif et Projection : mêmes valeur vénale, CRD, VNR et plus-value latente à chaque année (valeur vénale ≠ prix)", () => {
  const p = proj(bienVV("220000")), r = retro(bienVV("220000"));
  for (let i = 0; i < r.length; i++) for (const k of ["valeur_venale", "crd", "valeur_nette_revente", "plus_value_latente"]) assert.ok(Math.abs(p[i][k] - r[i][k]) < 1e-6, `An.${i} ${k}`);
});
test("VNR = valeur vénale − CRD à chaque année, dans les deux moteurs", () => {
  for (const r of [...proj(bienVV("220000")), ...retro(bienVV("220000"))]) assert.ok(Math.abs(r.valeur_nette_revente - (r.valeur_venale - r.crd)) < 1e-6, `An.${r.annee}`);
});

// ── Bug n°2 — apport à l'investissement : source unique, aucune double déduction ───────────────────────────────────
test("Apport à l'investissement — Projection (règle FAI) : 200 000 + 15 000 + 5 000 + 3 000 − 180 000 − 20 000 (frais de l'opération) − 3 000 (frais bancaires) = 20 000 € (même valeur que le moteur et le récapitulatif)", () => {
  const b = bienVV("220000");
  assert.equal(apportInvestissement(b, true), 20000);
  assert.equal(apportInvestissement(b, true), detailInvestissementAn0(b).investissement);
  assert.equal(proj(b)[0].investissement, 20000);
});
// ADAPTATION JUSTIFIÉE (Sprint 44) : règle FAI — coût d'acquisition 220 000 (agence 8 000 informative, non ajoutée), apport 43 000, charges d'An.0 = notaire + travaux dans les DEUX modes.
// L'apport à l'investissement du Rétrospectif passe de 28 000 à 20 000 (= Projection : l'asymétrie « agence » du Sprint correctif disparaît) ; CAF An.0 −31 000 → −23 000 en Projection ;
// EPN An.0 : −11 000 → −3 000 (à VV 220 000), −31 000 → −23 000 (à 200 000), −41 000 → −33 000 (à 190 000).
test("Apport à l'investissement — Rétrospectif (Sprint 44) : apport 43 000 − notaire 15 000 − travaux 5 000 − frais bancaires 3 000 = 20 000 €, identique à la Projection", () => {
  assert.equal(apportInvestissement(bienVV("220000"), false), 20000);
  assert.equal(apportInvestissement(bienVV("220000"), false), apportInvestissement(bienVV("220000"), true));
});
test("Aucune double comptabilisation : CAF An.0 − apport à l'investissement = − apport total (43 000 €), dans les deux modes (−23 000 − 20 000)", () => {
  const b = bienVV("220000");
  assert.equal(proj(b)[0].caf - apportInvestissement(b, true), -43000);
  assert.equal(retro(b)[0].caf - apportInvestissement(b, false), -43000);
});
test("Enrichissement patrimonial net An.0 identique dans les deux modes : valeur vénale − coût d'acquisition − frais bancaires (220 000 − 220 000 − 3 000 = −3 000 ; à 200 000 : −23 000)", () => {
  for (const [vv, attendu] of [["220000", -3000], ["200000", -23000], ["190000", -33000]]) {
    const b = bienVV(vv);
    assert.equal(calculerTableauxPlusValue(proj(b), apportInvestissement(b, true))[0].epn, attendu, `Projection ${vv}`);
    assert.equal(calculerTableauxPlusValue(retro(b), apportInvestissement(b, false))[0].epn, attendu, `Rétrospectif ${vv}`);
  }
});
test("Sprint 33 — EPN An.3 (Projection) = valeur vénale An.3 − emprunt + CAF cumulée − apport à l'investissement (le capital remboursé est neutralisé), calcul à la main", () => {
  const b = bienVV("220000");
  const t = calculerTableauxPlusValue(proj(b), 20000)[3];
  // VNR₃ = VV₃ − CRD₃ ; capital remboursé cumulé = 180 000 − CRD₃ ⇒ VNR₃ − capital cumulé = VV₃ − 180 000
  assert.ok(Math.abs(t.epn - (t.valeur_venale - 180000 + t.caf_cumul - 20000)) < 1e-6);
  assert.ok(Math.abs(t.capital_rembourse_cumul - (180000 - t.crd)) < 1e-6);
});

// ── Tableaux 1 et 2 ─────────────────────────────────────────────────────────────────────────────────────────────────
const ligne = (o = {}) => ({ annee: 3, anneeCivile: 2029, valeur_venale: 250000, crd: 160000, cafCumul: 22000, ...o });
test("Test chiffré §6 — valeur vénale 250 000, CRD 160 000 → VNR 90 000 ; impôt 0 → tableau 1 = 90 000 ; + CAF cumulée 22 000 = sous-total 112 000 (apport nul)", () => {
  const [t] = calculerTableauxPlusValue([ligne()], 0);
  assert.equal(t.vnr, 90000);
  assert.equal(t.impot_revente, 0);
  assert.equal(t.enp, 90000);
  assert.equal(t.epn, 112000);
});
test("Exemple du fondateur — ENP 100 000 + CAF cumulée 30 000 − apport à l'investissement 20 000 = 110 000 (l'apport n'est déduit qu'UNE fois)", () => {
  const [t] = calculerTableauxPlusValue([ligne({ valeur_venale: 300000, crd: 200000, cafCumul: 30000 })], 20000);
  assert.equal(t.enp, 100000);
  assert.equal(t.caf_cumul, 30000);
  assert.equal(t.apport_investissement, 20000);
  assert.equal(t.epn, 110000);
});
test("Test §6 avec apport : 90 000 (tableau 1) ; 112 000 − apport 20 000 = 92 000 (total final du tableau 2)", () => {
  const [t] = calculerTableauxPlusValue([ligne()], 20000);
  assert.equal(t.enp, 90000);
  assert.equal(t.epn, 92000);
});
test("Tableau 2 reprend l'ENP du tableau 1 : epn − CAF cumulée + apport + capital remboursé cumulé = enp, à chaque année (Projection ET Rétrospectif, An.0 compris)", () => {
  for (const [res, simu] of [[proj(bienVV("220000")), true], [retro(bienVV("220000")), false]]) {
    const ap = apportInvestissement(bienVV("220000"), simu);
    for (const t of calculerTableauxPlusValue(res, ap)) assert.ok(Math.abs(t.epn - t.caf_cumul + t.apport_investissement + t.capital_rembourse_cumul - t.enp) < 1e-9, `An.${t.annee}`);
  }
});
test("Tableau 1 : VNR = valeur vénale − CRD ; enp = VNR − impôt ; la ligne du tableau reprend les valeurs du moteur (aucun recalcul divergent)", () => {
  const res = proj(bienVV("220000"));
  res.forEach((r) => { const l = ligneTableau1(r); assert.ok(Math.abs(l.vnr - r.valeur_nette_revente) < 1e-6); assert.equal(l.enp, l.vnr - l.impot_revente); });
});
test("Impôt de revente neutralisé à 0 sur toutes les années, mais l'emplacement est actif : une valeur future réduit l'ENP et l'EPN", () => {
  assert.equal(IMPOT_REVENTE_NEUTRALISE, 0);
  const res = proj(bienVV("220000"));
  assert.ok(calculerTableauxPlusValue(res, 20000).every((t) => t.impot_revente === 0));
  const [t0] = calculerTableauxPlusValue([ligne()], 0, 5000);
  assert.equal(t0.enp, 85000);
  assert.equal(t0.epn, 107000);
});
test("Plusieurs années de simulation : EPN croissant (cohérence interne sur 3 ans, calculs à la main, capital remboursé neutralisé)", () => {
  const b = bienVV("220000");
  const t = calculerTableauxPlusValue(proj(b), 20000);
  assert.equal(t.length, 4);
  t.forEach((x) => assert.ok(Math.abs(x.epn - (x.valeur_venale - x.crd + x.caf_cumul - 20000 - (180000 - x.crd))) < 1e-6));
  assert.ok(t[3].epn > t[2].epn && t[2].epn > t[1].epn && t[1].epn > t[0].epn);
});
test("Rendement sur apport à l'investissement : epn / apport ; « — » (null) si l'apport est nul ou négatif (pas de division par zéro)", () => {
  assert.equal(calculerTableauxPlusValue([ligne()], 20000)[0].rendement_apport, 92000 / 20000);
  assert.equal(calculerTableauxPlusValue([ligne()], 0)[0].rendement_apport, null);
  assert.equal(calculerTableauxPlusValue([ligne()], -5000)[0].rendement_apport, null);
  assert.equal(calculerTableauxPlusValue([ligne()], undefined)[0].rendement_apport, null);
  assert.equal(calculerTableauxPlusValue([ligne({ valeur_venale: undefined })], 20000)[0].epn, null);
});
test("Les fonctions pures ne mutent pas les résultats du moteur", () => {
  const res = proj(bienVV("220000")); const avant = JSON.stringify(res);
  calculerTableauxPlusValue(res, 20000);
  assert.equal(JSON.stringify(res), avant);
});

// ── Nomenclature et gardes statiques (le rendu React n'est pas testable sous Node) ────────────────────────────────
const dirTest = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(dirTest, "..", "..", "Return-v3_57.jsx"), "utf8");
const fr = (cle) => { const m = source.match(new RegExp(`"${cle.replace(/\./g, "\\.")}":\\s*\\{\\s*fr:"((?:[^"\\\\]|\\\\.)*)"`)); return m && m[1].replace(/\\'/g, "'"); };
test("Nomenclature Bien & Financement : libellés validés par le fondateur", () => {
  assert.equal(fr("tabbien.label_charges_exploitation"), "Apport à l'exploitation – Frais de l'opération");
  assert.equal(fr("tabbien.recap_charges_exploitation"), "Apport à l'exploitation – Frais de l'opération");
  assert.equal(fr("tabbien.recap_investissement"), "Apport à l'investissement – Financement du bien");
  assert.ok(!/Investissement affecté au bien/.test(source.replace(/Investment allocated[^"]*/g, "")), "ancien libellé « Investissement affecté au bien » encore présent");
});
test("Nomenclature Plus-value : libellés validés par le fondateur", () => {
  assert.equal(fr("pv.t1_total"), "Flux exceptionnel de revente");   // ADAPTATION JUSTIFIÉE (Sprint 37) : ENP renommé
  assert.equal(fr("pv.t2_row_caf"), "+ Enrichissement lié à l'exploitation (CAF cumulée)");
  assert.equal(fr("pv.t2_row_apport"), "− Apport à l'investissement – Financement du bien");
  assert.equal(fr("pv.t2_total"), "Enrichissement patrimonial net");
});
test("Onglet Plus-value : deux tableaux dans l'ordre (1 puis 2), l'ancien tableau « Enrichissement patrimonial net » est remplacé, source unique de l'apport", () => {
  const debut = source.indexOf("function TabPlusValue("); const fin = source.indexOf("function TabIndicateurs(", debut);
  const corps = source.slice(debut, fin);
  // ADAPTATION JUSTIFIÉE (Sprint 34) : « Tableau 1 » supprimé de l'affichage (lignes impôt + ENP dans le tableau principal) ; « Tableau 2 » déplacé dans l'onglet Synthèse (TabSyntheseResultats).
  assert.ok(!corps.includes('data-testid="pv-tableau-1"') && !corps.includes('data-testid="pv-tableau-2"'));
  const synth = source.slice(source.indexOf("function TabSyntheseResultats("), debut);
  // ADAPTATION JUSTIFIÉE (Sprint 37) : les deux onglets passent par le helper unique construireTableauxPlusValue (qui porte apportInvestissement et calculerTableauxPlusValue).
  const helper = source.slice(source.indexOf("function construireTableauxPlusValue("), source.indexOf("function TabSyntheseResultats("));
  // ADAPTATION JUSTIFIÉE (Sprint 40) : la Synthèse n'affiche plus le tableau EPN ; elle lit toujours les valeurs via le helper unique construireTableauxPlusValue.
  assert.ok(!synth.includes('<TableauEnrichissementPatrimonial') && synth.includes("construireTableauxPlusValue(") && helper.includes("apportInvestissement(bien, isSimulation)") && helper.includes("calculerTableauxPlusValue("));
  assert.ok(corps.includes("construireTableauxPlusValue("));
  assert.ok(!/apportInitial/.test(corps), "l'ancienne référence « apport initial » (VNR An.0) ne doit plus servir");
  // ADAPTATION JUSTIFIÉE (Sprint 45) : le récapitulatif de Bien & Financement n'existe plus (suppression demandée par le PO). La source reste unique : les tableaux Plus-value lisent
  // apportInvestissement (vue de decompositionApport) et l'onglet Bien ne recalcule aucun apport à l'investissement.
  const bienTab = source.slice(source.indexOf("function TabBien("), source.indexOf("// ─── ONGLET RÉGIME FISCAL"));
  assert.ok(!bienTab.includes("apportInvestissement("), "plus de récapitulatif dans Bien & Financement ; aucun second calcul de l'apport à l'investissement");
  assert.ok(bienTab.includes("decompositionApport(bien)"), "l'onglet Bien lit la source unique");
});
