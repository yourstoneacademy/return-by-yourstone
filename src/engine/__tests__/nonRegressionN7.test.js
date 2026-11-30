import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { computeSimulation, computeAllYears, detectAnomalies } from "../index.js";
import { CAS_PROJECTION, CAS_RETRO } from "./fixtures/casReference.js";

// R-002.N7 — Non-régression financière.
// referenceAvantN7.json a été généré par le moteur AVANT toute modification
// (14 cas Projection + 3 cas Rétrospectif : résultats complets et anomalies).
// computeSimulation expose désormais UNE clé additive (charges_courantes) ;
// tout le reste doit être strictement identique (comparaison via JSON : les
// doubles s'y sérialisent sans perte, donc égalité exacte).

const dir = dirname(fileURLToPath(import.meta.url));
const REF = JSON.parse(readFileSync(join(dir, "fixtures", "referenceAvantN7.json"), "utf8"));
// ADAPTATION JUSTIFIÉE (Sprint 36) : la clé additive `amort_cumules` (amortissements cumulés, informatifs) est écartée des comparaisons à des références
// antérieures ; sa valeur est vérifiée par sprint36.test.js. Toutes les autres grandeurs restent comparées à l'identique.
const sans36 = (x) => (Array.isArray(x) ? x.map((r) => { if (r && typeof r === "object" && "amort_cumules" in r) { const { amort_cumules, ...reste } = r; return reste; } return r; }) : x);
const viaJson = (x) => sans36(JSON.parse(JSON.stringify(x)));
const sansAgregat = (rows) => rows.map(({ charges_courantes, ...reste }) => reste);

// ── Sprint 24C — ADAPTATION JUSTIFIÉE (la référence historique avant N7 est conservée telle quelle) ────────────────────────
// Décision du fondateur : la sortie de trésorerie de l'année 0 est l'apport = coût total + frais bancaires − emprunts
// (avant : apport + notaire + travaux [+ frais bancaires], soit un double comptage). Conséquence : seules ces grandeurs changent,
// par rapport à la référence historique ; tout le reste doit rester strictement identique. Les nouvelles valeurs de ces grandeurs
// sont figées dans referenceSprint24C.json (comparaison complète, ci-dessous).
const CLES_AN0_24C = ["ftdi", "ftdiCumul", "valeur_nette_revente"];
const CLES_AN1_24C = ["ftdiCumul", "van", "tri", "tri_avec_revente", "rf", "effet_levier"];
const sans24C = (rows) => rows.map((row, i) => Object.fromEntries(Object.entries(row).filter(([k]) => !(i === 0 ? CLES_AN0_24C : CLES_AN1_24C).includes(k))));
const REF24C = JSON.parse(readFileSync(join(dir, "fixtures", "referenceSprint24C.json"), "utf8"));
// ── Sprint 25 — ADAPTATION JUSTIFIÉE (référence historique conservée) ────────────────────────────────────────────────────────
// Décisions du fondateur : (1) CAF An.0 = − apport et CAF cumulée An.0 = − apport ; (2) ADI de Projection calculée sur le capital restant dû
// (CRD début d'année). Conséquences, vérifiées cas par cas : CAF/CAF cumulée An.0, CAF cumulée de toutes les années, et — SEULEMENT pour les
// cas avec ADI — l'ADI à partir de l'année 2 et tout ce qui dépend du résultat financier. Les cas sans ADI ne changent que par la CAF.
// Nouvelles valeurs complètes figées dans referenceSprint25.json (Projection ; le Rétrospectif n'est pas modifié).
const CLES_AN0_25 = ["caf", "cafCumul"];
const CLES_AN1_25 = ["cafCumul"];
const CLES_ADI_25 = ["adi", "annuite", "caf", "cf_mensuel", "dscr", "effet_levier", "enrichCumul", "enrichissement", "ftdi", "ftdiCumul", "rcai", "resultat_financier", "resultat_net", "rf", "tri_avec_revente", "van", "tri", "is"];
const avecAdi = (bien) => (bien.prets || []).some((p) => Number(String(p.taux_adi || "0").replace(",", ".")) > 0);
const sans25 = (rows, adi) => sans24C(rows).map((row, i) => Object.fromEntries(Object.entries(row).filter(([k]) => !(i === 0 ? CLES_AN0_25 : [...CLES_AN1_25, ...(adi ? CLES_ADI_25 : [])]).includes(k))));
const REF25 = JSON.parse(readFileSync(join(dir, "fixtures", "referenceSprint25.json"), "utf8"));
// ── Sprint 32 — ADAPTATION JUSTIFIÉE (références Sprint 25 et historique conservées) ─────────────────────────────────────────
// Décision du fondateur : l'An.0 de Projection passe par la chaîne comptable (charges d'exploitation = notaire + travaux + agence ;
// résultat financier = − frais bancaires ; CAF An.0 = résultat net + dotation) et la CAF cumulée de TOUTES les années prolonge cette
// CAF An.0 (§3 appliqué tel quel, décision Sprint 25 « CAF An.0 = − apport » dépassée). Conséquences, vérifiées cas par cas :
//  • An.0 : charges_exploit, ebe, rex, resultat_financier, rcai, is, resultat_net, caf, cafCumul changent ; deux clés additives (frais_banc, investissement) ;
//  • An.1…N : SEULE la CAF cumulée change, d'un décalage CONSTANT égal à la variation de la CAF An.0 ; ftdi, ftdiCumul, van, tri… sont IDENTIQUES.
// Nouvelles valeurs complètes figées dans referenceSprint32.json.
const CLES_AN0_32 = ["charges_exploit", "ebe", "rex", "resultat_financier", "rcai", "is", "resultat_net", "caf", "cafCumul"];
const CLES_AJOUT_AN0_32 = ["frais_banc", "investissement"];
const REF32 = JSON.parse(readFileSync(join(dir, "fixtures", "referenceSprint32.json"), "utf8"));
// ── Sprint correctif Plus-value — ADAPTATION JUSTIFIÉE (références antérieures conservées) ──────────────────────────────────────
// Décisions du fondateur : (1) plus-value latente An.0 = valeur vénale − prix d'achat (elle était forcée à 0) ; (2) Rétrospectif : VNR An.0 = valeur vénale − CRD
// (elle valait l'apport total) et valeur vénale des années 1 à N = valeur vénale à l'acquisition × (1+t)^a (elle partait du prix d'achat).
// Vérifié cas par cas (14 cas Projection, 3 Rétrospectif) :
//  • Projection : SEULE la plus-value latente An.0 change (les cas ont une valeur vénale d'acquisition de 165 000 € pour un prix de 160 000 €) ;
//  • Rétrospectif : seules changent les grandeurs qui dérivent de la valeur vénale (liste ci-dessous) ; flux, CAF, IS, FTDi, CRD… restent IDENTIQUES.
// Nouvelles valeurs complètes figées dans referenceSprintCorrectifPV.json.
const CLES_AN0_PV = ["plus_value_latente"];
const CLES_RETRO_PV = ["valeur_venale", "plus_value_latente", "valeur_nette_revente", "enrichissement", "enrichCumul", "re", "effet_levier", "tri_avec_revente", "detail_tri"];
const REFPV = JSON.parse(readFileSync(join(dir, "fixtures", "referenceSprintCorrectifPV.json"), "utf8"));
const sansPvRetro = (rows) => rows.map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => !CLES_RETRO_PV.includes(k))));
const sans32 = (rows) => rows.map((row, i) => Object.fromEntries(Object.entries(row).filter(([k]) => !(i === 0 ? [...CLES_AN0_32, ...CLES_AJOUT_AN0_32, ...CLES_AN0_PV] : ["cafCumul"]).includes(k))));

// ── Sprint 39 — ADAPTATION JUSTIFIÉE (références antérieures conservées) ──────────────────────────────────────────────────────
// Décision du fondateur : déficits reportables dès l'An.0 ; l'IS (Projection : toujours ; Rétrospectif : IS estimé) porte sur la base taxable après imputation.
// Conséquences : cinq clés additives (deficit_debut, deficit_genere, deficit_impute, base_taxable_is, deficit_fin) et, quand un déficit antérieur absorbe un
// bénéfice, l'IS et tout ce qui en dérive (résultat net, CAF, flux, VAN, TRI, enrichissements). Les références antérieures sont donc comparées HORS ces
// grandeurs (tout le reste — produits, charges, EBE, REX, RCAI, intérêts, CRD, valeur vénale… — reste strictement identique) ; les nouvelles valeurs complètes
// sont figées dans referenceSprint39.json.
const CLES_39 = ["deficit_debut", "deficit_genere", "deficit_impute", "base_taxable_is", "deficit_fin", "is", "isTheorique", "resultat_net", "caf", "cafCumul", "ftdi", "ftdiCumul", "cf_mensuel", "dscr", "van", "tri", "tri_avec_revente", "enrichissement", "enrichCumul", "detail_tri"];
const sans39 = (rows) => rows.map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => !CLES_39.includes(k))));
const REF39 = JSON.parse(readFileSync(join(dir, "fixtures", "referenceSprint39.json"), "utf8"));

// Les grandeurs listées par le sprint (§15) — doivent exister dans les lignes de référence.
const GRANDEURS = ["loyers_hc", "charges_exploit", "ebe", "rex", "rcai", "is", "caf", "interets", "capital_rembourse", "crd", "annuite", "valeur_venale", "plus_value_latente", "tri", "tri_avec_revente"];

test("référence — les 14 cas Projection et 3 cas Rétrospectif sont bien figés", () => {
  assert.equal(Object.keys(REF.projection).length, Object.keys(CAS_PROJECTION).length);
  assert.equal(Object.keys(REF.retro).length, Object.keys(CAS_RETRO).length);
  const ligne = REF.projection.base.results[3];
  for (const g of GRANDEURS) assert.ok(g in ligne, `grandeur absente de la référence : ${g}`);
  assert.ok(!("charges_courantes" in ligne), "la référence est bien « avant N7 »");
});

for (const [nom, c] of Object.entries(CAS_PROJECTION)) {
  test(`non-régression Projection — ${nom} : toutes les grandeurs identiques à la référence avant N7`, () => {
    const apres = computeSimulation(c.bien, c.sim, c.hyp);
    // Sprint 32 : les clés propres à l'An.0 (compte de résultat, CAF) et la CAF cumulée sont écartées des comparaisons historiques (24C/25) ;
    // tout le reste reste strictement identique à la référence avant N7.
    assert.deepEqual(sans39(sans32(sans25(viaJson(sansAgregat(apres)), avecAdi(c.bien)))), sans39(sans32(sans25(REF.projection[nom].results, avecAdi(c.bien))))); // hors flux An.0, CAF et ADI (Sprint 24C + 25 + 32) ; Sprint 39 : hors déficits / IS et dérivés
    assert.deepEqual(sans39(sans32(viaJson(apres))), sans39(sans32(REF25.projection[nom].results)));                          // Sprint 32 : seules les clés ci-dessus diffèrent de la référence Sprint 25
    assert.deepEqual(sans39(viaJson(apres)), sans39(REFPV.projection[nom].results));                                          // Sprint correctif Plus-value (hors Sprint 39)
    assert.deepEqual(viaJson(apres), REF39.projection[nom].results);                                                          // Sprint 39 : nouvelle référence complète
  });

  test(`Sprint 32 — Projection ${nom} : CAF cumulée décalée d'une constante, rapprochement An.0 (ftdi = caf − investissement)`, () => {
    const apres = viaJson(computeSimulation(c.bien, c.sim, c.hyp));
    const ref25 = REF25.projection[nom].results;
    const decalage = apres[0].caf - ref25[0].caf;
    apres.forEach((row, i) => assert.ok(Math.abs((row.cafCumul - ref25[i].cafCumul) - decalage) < 1e-6, `${nom} An.${i} : décalage non constant`));
    assert.equal(apres[0].ftdi, ref25[0].ftdi);                                       // la sortie de trésorerie An.0 reste − apport
    assert.ok(Math.abs(apres[0].ftdi - (apres[0].caf - apres[0].investissement)) < 1e-9);   // aucun double comptage : ftdi An.0 = CAF An.0 − investissement
  });

  test(`non-régression anomalies Projection — ${nom}`, () => {
    const apres = computeSimulation(c.bien, c.sim, c.hyp);
    assert.deepEqual(viaJson(detectAnomalies(c.bien, {}, c.hyp, apres)), REF.projection[nom].anomalies);
  });
}

for (const [nom, c] of Object.entries(CAS_RETRO)) {
  test(`non-régression Rétrospectif — ${nom} : résultats et anomalies identiques à la référence`, () => {
    const apres = computeAllYears(c.bien, c.annees, c.hyp);
    assert.deepEqual(sans39(sansPvRetro(sans24C(viaJson(apres)))), sans39(sansPvRetro(sans24C(REF.retro[nom].results)))); // Sprint 24C : hors flux An.0 et dérivés ; Sprint correctif PV : hors grandeurs dérivées de la valeur vénale ; Sprint 39 : hors déficits / IS
    assert.deepEqual(sans39(sansPvRetro(viaJson(apres))), sans39(sansPvRetro(REF24C.retro[nom].results)));                // Sprint 24C : référence conservée, hors grandeurs dérivées de la valeur vénale
    assert.deepEqual(sans39(viaJson(apres)), sans39(REFPV.retro[nom].results));                                          // Sprint correctif Plus-value (hors Sprint 39)
    assert.deepEqual(viaJson(apres), REF39.retro[nom].results);                                                          // Sprint 39 : nouvelle référence complète
    assert.deepEqual(viaJson(detectAnomalies(c.bien, c.annees, c.hyp, apres)), REF.retro[nom].anomalies);
  });
}

test("la seule différence du moteur est la clé additive charges_courantes (An.0 sans clé, An.1+ avec)", () => {
  for (const [nom, c] of Object.entries(CAS_PROJECTION)) {
    const apres = computeSimulation(c.bien, c.sim, c.hyp);
    apres.forEach((row, i) => {
      const extra = Object.keys(row).filter((k) => !(k in REF.projection[nom].results[i]) && !["deficit_debut", "deficit_genere", "deficit_impute", "base_taxable_is", "deficit_fin"].includes(k)).sort();   // Sprint 39 : cinq clés additives écartées ici
      assert.deepEqual(extra, i === 0 ? ["amort_cumules", "frais_banc", "investissement"] : ["amort_cumules", "charges_courantes"], `${nom} An.${row.annee}`);   // Sprint 32 : deux clés additives en An.0
    });
  }
});

test("charges_exploit = charges_courantes + travaux_annuels, bit-à-bit (même expression qu'avant)", () => {
  for (const [nom, c] of Object.entries(CAS_PROJECTION)) {
    const apres = computeSimulation(c.bien, c.sim, c.hyp);
    for (const r of apres.slice(1)) {
      const travaux = Number(String(c.sim.travaux_annuels ?? "").replace(",", ".")) || 0;
      assert.strictEqual(r.charges_exploit, r.charges_courantes + travaux, `${nom} An.${r.annee}`);
    }
  }
});
