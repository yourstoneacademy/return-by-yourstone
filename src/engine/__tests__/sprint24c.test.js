// Sprint 24C — frais d'agence (prix net vendeur), apport, flux de l'année 0, loyer CC = base des revenus de Projection,
// et séparation stricte années projetées / années réelles. Jeux de valeurs : ceux du brief (données de test, pas des défauts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { coutTotalAcquisition, detailCoutAcquisition } from "../coutAcquisition.js";
import { detailApport, fraisBancairesTotal, capitalEmprunteTotal } from "../apport.js";
import { computeSimulation } from "../computeSimulation.js";
import { computeAllYears } from "../computeAllYears.js";

const hyp = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };
const pret = (montant, caution = "0", dossier = "0") => ({ montant_emprunt: montant, duree_emprunt: "20", taux_emprunt: "3", taux_adi: "0", frais_caution: caution, frais_dossier: dossier });
const bien = (o = {}) => ({ prix_achat: "210000", frais_notaire: "0", frais_agence: "8000", travaux_acquisition: "12000", valeur_mobilier: "5000",
  valeur_venale_acquisition: "210000", duree_amortissement: 25, annee_achat: "2026", annee_exploitation: "2026", prets: [], ...o });
const sim = (o = {}) => ({ duree_projection: 4, loyer_initial: "900", charges_mensuelles: "100", revalorisation_loyer: 0, taux_vacance: 5, charges_pct_loyers: 30,
  travaux_annuels: "600", dotation_amort: "", interets_annee1: "", capital_annee1: "", taux_is: 15, taux_is_seuil: 42500,
  charges_copro_initiales: "1500", assurance_pno_initiale: "300", honoraires_gerance_initiales: "1200", gli_initiales: "400", taxe_fonciere_initiale: "600", ...o });
const proche = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg} : ${a} ≠ ${b}`);
// Deux prêts cumulant 180 000 € et 2 000 € de frais bancaires (caution/hypothèque + dossier).
const deuxPrets = [pret("100000", "600", "400"), pret("80000", "600", "400")];

// ADAPTATION JUSTIFIÉE (Sprint 44) : règle FAI — coût d'acquisition = prix d'achat FAI + notaire + travaux ; agence et mobilier, déjà dans le prix FAI, sont informatifs
// (retournés, jamais additionnés). Les valeurs ci-dessous sont celles du même jeu du brief recalculées sous la règle FAI : 235 000 → 222 000 (−8 000 agence −5 000 mobilier
// = −13 000), apport 57 000 → 44 000, etc. Le comportement testé (une seule fois, jamais NaN, frais bancaires hors coût, apport = coût + frais − emprunts) est conservé.
// ── C. Coût d'acquisition : prix d'achat FAI + notaire + travaux ─────────────────────────────────
test("C. jeu du brief (règle FAI) : 210 000 + travaux 12 000 = 222 000 ; agence 8 000 et mobilier 5 000 informatifs, non ajoutés", () => {
  assert.equal(coutTotalAcquisition(bien()), 222000);
  assert.deepEqual(detailCoutAcquisition(bien()), { prix: 210000, fraisAgence: 8000, fraisNotaire: 0, travaux: 12000, mobilier: 5000, total: 222000 });
});
test("C. chaque composante une seule fois, avec notaire", () => {
  assert.equal(coutTotalAcquisition(bien({ frais_notaire: "16 800" })), 238800);
});
test("C. zéros, vides, absents, décimaux, invalides pour agence, travaux, mobilier : jamais NaN ; agence et mobilier sans effet", () => {
  assert.equal(coutTotalAcquisition(bien({ frais_agence: "0", travaux_acquisition: "0", valeur_mobilier: "0" })), 210000);
  assert.equal(coutTotalAcquisition(bien({ frais_agence: "", travaux_acquisition: "", valeur_mobilier: "" })), 210000);
  assert.equal(coutTotalAcquisition({ prix_achat: "100000" }), 100000);
  assert.equal(coutTotalAcquisition(bien({ frais_agence: "8000,50" })), 222000);
  assert.equal(coutTotalAcquisition(bien({ frais_agence: "abc" })), 222000);
  assert.ok(Number.isFinite(coutTotalAcquisition(undefined)));
});
test("C. les frais bancaires ne font PAS partie du coût d'acquisition (agrégats distincts)", () => {
  assert.equal(coutTotalAcquisition(bien({ prets: deuxPrets })), 222000);
});

// ── F. Apport = coût + frais bancaires − emprunts ────────────────────────────────────────────────
test("F. jeu du brief : coût 222 000 + frais bancaires 2 000 − emprunts 180 000 = 44 000", () => {
  const d = detailApport(bien({ prets: deuxPrets }));
  assert.deepEqual(d, { cout: 222000, fraisBancaires: 2000, emprunts: 180000, brut: 44000, apport: 44000 });
});
test("F. inventaire des frais bancaires : caution/hypothèque + dossier de TOUS les prêts, une seule fois ; prêts à 0 € ignorés", () => {
  assert.equal(fraisBancairesTotal(bien({ prets: deuxPrets })), 2000);
  assert.equal(fraisBancairesTotal(bien({ prets: [pret("100000", "900", "300"), pret("0", "500", "500")] })), 1200);
  assert.equal(capitalEmprunteTotal(bien({ prets: deuxPrets })), 180000);
  assert.equal(fraisBancairesTotal(bien({ prets: [] })), 0);
  assert.equal(fraisBancairesTotal(bien({ prets: [pret("100000", "", "abc")] })), 0);
});
test("F. frais bancaires nuls : apport = coût − emprunts ; sans prêt : apport = coût", () => {
  assert.equal(detailApport(bien({ prets: [pret("180000")] })).apport, 42000);
  assert.equal(detailApport(bien()).apport, 222000);
});
test("F. emprunts > coût + frais : brut négatif (alerte à l'écran), apport moteur plafonné à 0 (convention existante)", () => {
  const d = detailApport(bien({ prets: [pret("300000", "1000", "1000")] }));
  assert.equal(d.brut, 222000 + 2000 - 300000);
  assert.equal(d.apport, 0);
});
test("F. l'apport se met à jour quand un composant change", () => {
  const b = bien({ prets: deuxPrets });
  assert.equal(detailApport({ ...b, frais_agence: "10000" }).apport, 44000);   // Sprint 44 : l'agence (informative) ne modifie plus l'apport
  assert.equal(detailApport({ ...b, prets: [pret("100000", "600", "400"), pret("80000", "1600", "400")] }).apport, 45000);
  assert.equal(detailApport({ ...b, valeur_mobilier: "0" }).apport, 44000);    // idem pour le mobilier
  assert.equal(detailApport({ ...b, frais_notaire: "1000" }).apport, 45000);   // le notaire, lui, modifie l'apport
});

// ── Flux de l'année 0 : aucune seconde prise en compte ───────────────────────────────────────────
test("Année 0 Projection : sortie de trésorerie = apport = −44 000 (coût FAI + frais bancaires − emprunts), chaque poste une fois", () => {
  const b = bien({ prets: deuxPrets });
  const r = computeSimulation(b, sim(), hyp);
  assert.equal(r[0].ftdi, -44000);
  assert.equal(r[0].ftdiCumul, -44000);
  assert.equal(r[0].ftdi, -(210000 + 0 + 12000 + 2000 - 180000));   // agence et mobilier : informatifs, absents du calcul
});
test("Année 0 Rétrospectif : même sortie de trésorerie ; le compte de résultat An.0 garde notaire, travaux et frais bancaires en charges (une fois)", () => {
  const b = bien({ frais_notaire: "10000", prets: deuxPrets });
  const r = computeAllYears(b, {}, hyp)[0];
  assert.equal(r.ftdi, -(210000 + 10000 + 12000 + 2000 - 180000));   // Sprint 44 : agence 8 000 et mobilier 5 000 n'entrent plus dans la sortie de trésorerie
  assert.equal(r.charges_exploit, 10000 + 12000);   // notaire + travaux (inchangé)
  assert.equal(r.resultat_financier, -2000);        // frais bancaires (inchangé)
  assert.equal(r.rcai, -(10000 + 12000 + 2000));    // agence et mobilier : aucune charge d'exploitation ajoutée (règles comptables non modifiées)
});
test("Année 0 : plus de double comptage — ftdi An.0 ne dépend que du coût, des frais bancaires et des emprunts", () => {
  const b1 = bien({ frais_notaire: "10000", prets: deuxPrets });
  const b2 = bien({ frais_notaire: "10000", prets: deuxPrets, frais_agence: "9000" });
  // Sprint 44 : l'agence (informative) ne change plus la trésorerie de l'An.0 ; un poste réel (notaire) le fait, une seule fois.
  assert.equal(computeSimulation(b2, sim(), hyp)[0].ftdi - computeSimulation(b1, sim(), hyp)[0].ftdi, 0);
  assert.equal(computeAllYears(b2, {}, hyp)[0].ftdi - computeAllYears(b1, {}, hyp)[0].ftdi, 0);
  const b3 = bien({ frais_notaire: "11000", prets: deuxPrets });
  assert.equal(computeSimulation(b3, sim(), hyp)[0].ftdi - computeSimulation(b1, sim(), hyp)[0].ftdi, -1000);   // +1 000 € de notaire = −1 000 € de trésorerie
  assert.equal(computeAllYears(b3, {}, hyp)[0].ftdi - computeAllYears(b1, {}, hyp)[0].ftdi, -1000);
});

// ── D/E. Loyer CC = base des revenus de Projection ───────────────────────────────────────────────
test("E. jeu du brief : HC 900 + charges 100 = CC 1 000 ; 12 000 € bruts, vacance 5 % → 11 400 € en année 1", () => {
  const r = computeSimulation(bien(), sim(), hyp);
  proche(r[1].produits, 11400, "produits An.1");
  proche(r[1].loyers_hc, 900 * 12 * 0.95, "loyers HC");
  proche(r[1].charges_encaissees, 100 * 12 * 0.95, "charges encaissées");
  proche(r[1].produits, r[1].loyers_hc + r[1].charges_encaissees, "produits = loyers HC + charges encaissées (convention du Rétrospectif)");
});
test("E. revalorisation : le CC complet est revalorisé, puis la vacance s'applique (années projetées)", () => {
  const r = computeSimulation(bien(), sim({ revalorisation_loyer: 2, taux_vacance: 5 }), hyp);
  proche(r[1].produits, 12000 * 0.95, "An.1");
  proche(r[2].produits, 12000 * 1.02 * 0.95, "An.2");
  proche(r[4].produits, 12000 * Math.pow(1.02, 3) * 0.95, "An.4");
});
test("E. aucun double comptage des charges : charges d'exploitation indépendantes des charges mensuelles ; EBE = produits − charges", () => {
  const avec = computeSimulation(bien(), sim(), hyp), sans = computeSimulation(bien(), sim({ charges_mensuelles: "" }), hyp);
  for (let a = 1; a <= 4; a++) {
    assert.equal(avec[a].charges_exploit, sans[a].charges_exploit);
    proche(avec[a].ebe, avec[a].produits - avec[a].charges_exploit, `EBE An.${a}`);
    proche(avec[a].ebe - sans[a].ebe, 100 * 12 * 0.95, `écart d'EBE An.${a}`);
  }
});
test("E. sans charges mensuelles (vide, 0, absente) : résultats strictement identiques à une projection sur le seul loyer HC", () => {
  const ref = computeSimulation(bien(), sim({ charges_mensuelles: "" }), hyp);
  assert.deepEqual(computeSimulation(bien(), sim({ charges_mensuelles: "0" }), hyp), ref);
  const { charges_mensuelles: _, ...sansCle } = sim();
  assert.deepEqual(computeSimulation(bien(), sansCle, hyp), ref);
  proche(ref[1].produits, 900 * 12 * 0.95, "base HC");
});
test("E. décimaux, HC vide avec charges seules, zéros : aucun NaN", () => {
  proche(computeSimulation(bien(), sim({ loyer_initial: "850,50", charges_mensuelles: "49,50", taux_vacance: 0 }), hyp)[1].produits, 900 * 12, "décimaux");
  proche(computeSimulation(bien(), sim({ loyer_initial: "", taux_vacance: 0 }), hyp)[1].produits, 1200, "charges seules");
  for (const r of computeSimulation(bien(), sim({ loyer_initial: "0", charges_mensuelles: "0" }), hyp)) assert.ok(Number.isFinite(r.produits ?? 0));
});
test("E. changements successifs de loyer, charges, vacance et revalorisation : toujours (HC + charges) × 12 × coefficients", () => {
  for (const [hc, ch, vac, rev] of [["900", "100", 5, 0], ["1000", "150", 8, 1.5], ["700", "0", 0, 2], ["950", "120", 10, 3]]) {
    const r = computeSimulation(bien(), sim({ loyer_initial: hc, charges_mensuelles: ch, taux_vacance: vac, revalorisation_loyer: rev }), hyp);
    for (let a = 1; a <= 4; a++) proche(r[a].produits, (Number(hc) + Number(ch)) * 12 * Math.pow(1 + rev / 100, a - 1) * (1 - vac / 100), `${hc}/${ch}/${vac}/${rev} An.${a}`);
  }
});
test("E. rendement brut du moteur = produits (CC après vacance) / coût total corrigé", () => {
  const r = computeSimulation(bien(), sim(), hyp);
  proche(r[1].rendement_brut, 11400 / 222000, "rendement brut");   // Sprint 44 : coût d'acquisition FAI = 222 000
});

// ── E. Années réelles ≠ années projetées ─────────────────────────────────────────────────────────
const anneeReelle = (loyers) => ({ loyers_hc: loyers, charges_encaissees: "600", autres_produits: "", charges_copro: "800", travaux: "", assurance_pno: "150", honoraires_gerance: "", gli: "", taxe_fonciere: "500", dotation_amortissement: "0", interets_emprunt: "0", adi: "0", capital_rembourse_saisi: "0", is: "0" });
test("E. années RÉELLES saisies : jamais recalculées avec la vacance ni la revalorisation (valeurs restituées telles que saisies)", () => {
  const annees = { 1: anneeReelle("9600"), 2: anneeReelle("9600"), 3: anneeReelle("10100") };
  const r = computeAllYears(bien(), annees, hyp);
  assert.equal(r[1].loyers_hc, 9600);
  assert.equal(r[2].loyers_hc, 9600);                       // pas de revalorisation entre l'année 1 et l'année 2
  assert.equal(r[3].loyers_hc, 10100);
  assert.equal(r[1].charges_encaissees, 600);
  assert.equal(r[1].produits, 9600 + 600);                  // pas de vacance appliquée
});
test("E. côte à côte : mêmes montants de départ, traitement différent (projeté = vacance + revalorisation ; réel = saisi)", () => {
  const projete = computeSimulation(bien(), sim({ loyer_initial: "800", charges_mensuelles: "50", revalorisation_loyer: 2, taux_vacance: 5 }), hyp);
  const reel = computeAllYears(bien(), { 1: anneeReelle("9600"), 2: anneeReelle("9600") }, hyp);
  proche(projete[2].produits, 850 * 12 * 1.02 * 0.95, "projeté An.2");
  assert.equal(reel[2].loyers_hc, 9600);
  assert.notEqual(projete[2].loyers_hc, reel[2].loyers_hc);
});
test("E. le moteur Rétrospectif ne connaît ni la vacance, ni la revalorisation du loyer, ni les charges mensuelles de projection", () => {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "computeAllYears.js"), "utf8").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(src, /taux_vacance|revalorisation_loyer|charges_mensuelles|loyer_initial/);
});
