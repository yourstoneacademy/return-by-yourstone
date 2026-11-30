// Sprint 25 — revalorisation indépendante des charges, ADI sur CRD, CAF An.0 = − apport. Jeux de valeurs : ceux du brief et de l'arbitrage.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { computeSimulation } from "../computeSimulation.js";
import { detailApport } from "../apport.js";
import { crdDebutParAnnee, adiAnneePret, adiTotalPret } from "../adiCrd.js";
import { calculerPayback } from "../../ui/payback.js";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const hyp = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };
const pret = (montant, taux = "3", duree = "20", adi = "0", caution = "0", dossier = "0") => ({ montant_emprunt: montant, duree_emprunt: duree, taux_emprunt: taux, taux_adi: adi, frais_caution: caution, frais_dossier: dossier });
const bien = (o = {}) => ({ prix_achat: "200000", frais_notaire: "0", frais_agence: "0", travaux_acquisition: "0", valeur_mobilier: "0", valeur_venale_acquisition: "200000", duree_amortissement: 25, annee_achat: "2026", annee_exploitation: "2026", prets: [], ...o });
const sim = (o = {}) => ({ duree_projection: 5, loyer_initial: "1000", charges_mensuelles: "", revalorisation_loyer: 3, taux_vacance: 0, charges_pct_loyers: 30, travaux_annuels: "",
  dotation_amort: "", interets_annee1: "", capital_annee1: "", taux_is: 15, taux_is_seuil: 42500,
  charges_copro_initiales: "1000", assurance_pno_initiale: "", honoraires_gerance_initiales: "", gli_initiales: "", taxe_fonciere_initiale: "", ...o });
const proche = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg} : ${a} ≠ ${b}`);
const charges = (r) => r.slice(1).map((x) => x.charges_exploit);

// ── 2. Revalorisation des charges ───────────────────────────────────────────────────────────────
test("charges constantes à 0 %", () => {
  const c = charges(computeSimulation(bien(), sim({ revalorisation_charges: "0" }), hyp));
  c.forEach((v) => proche(v, 1000, "charges"));
});
test("formule composée à 2 % : 1 000 ; 1 020 ; 1 040,40 ; 1 061,208", () => {
  const c = charges(computeSimulation(bien(), sim({ revalorisation_charges: "2" }), hyp));
  proche(c[0], 1000, "An.1"); proche(c[1], 1020, "An.2"); proche(c[2], 1040.4, "An.3"); proche(c[3], 1061.208, "An.4");
  proche(c[4], 1000 * Math.pow(1.02, 4), "An.5");               // le taux n'est pas appliqué une fois de trop
});
test("taux loyers et charges indépendants : le taux du loyer ne touche que les loyers, le taux des charges que les charges", () => {
  const a = computeSimulation(bien(), sim({ revalorisation_loyer: 3, revalorisation_charges: "0" }), hyp);
  const b = computeSimulation(bien(), sim({ revalorisation_loyer: 0, revalorisation_charges: "0" }), hyp);
  const c = computeSimulation(bien(), sim({ revalorisation_loyer: 0, revalorisation_charges: "2" }), hyp);
  for (let n = 1; n <= 5; n++) {
    assert.equal(a[n].charges_exploit, b[n].charges_exploit);                // loyer 3 % vs 0 % : mêmes charges
    assert.equal(b[n].produits, c[n].produits);                              // charges 0 % vs 2 % : mêmes loyers
  }
  proche(a[3].produits, 12000 * Math.pow(1.03, 2), "loyers à 3 %");
  proche(c[3].charges_exploit, 1000 * Math.pow(1.02, 2), "charges à 2 %");
});
test("tous les postes de charges sont revalorisés au taux des charges (cinq postes + travaux récurrents)", () => {
  const s = sim({ revalorisation_charges: "2", charges_copro_initiales: "1000", assurance_pno_initiale: "200", honoraires_gerance_initiales: "500", gli_initiales: "300", taxe_fonciere_initiale: "800", travaux_annuels: "600" });
  const r = computeSimulation(bien(), s, hyp);
  proche(r[1].charges_exploit, 1000 + 200 + 500 + 300 + 800 + 600, "An.1");
  proche(r[4].charges_exploit, (1000 + 200 + 500 + 300 + 800 + 600) * Math.pow(1.02, 3), "An.4");
});
test("décimales, valeur vide, invalide, négatif : jamais NaN ; vide/invalide = comportement historique (option A)", () => {
  proche(charges(computeSimulation(bien(), sim({ revalorisation_charges: "1,5" }), hyp))[1], 1015, "1,5 %");
  proche(charges(computeSimulation(bien(), sim({ revalorisation_charges: 2 }), hyp))[1], 1020, "nombre");
  proche(charges(computeSimulation(bien(), sim({ revalorisation_charges: "-1" }), hyp))[1], 990, "négatif");
  for (const v of ["", "  ", "abc", undefined, null]) {
    const r = charges(computeSimulation(bien(), sim({ revalorisation_charges: v }), hyp));
    proche(r[1], 1000 * 1.03, `historique (${JSON.stringify(v)}) : suit le taux du loyer`);
    r.forEach((x) => assert.ok(Number.isFinite(x)));
  }
});
test("option A : étude antérieure (taux des charges absent) = comportement historique — postes au taux du loyer, travaux récurrents constants", () => {
  const { revalorisation_charges: _, ...ancienne } = sim({ travaux_annuels: "600", assurance_pno_initiale: "200" });
  const r = computeSimulation(bien(), ancienne, hyp);
  proche(r[3].charges_exploit, (1000 + 200) * Math.pow(1.03, 2) + 600, "An.3 historique");
});
test("charges nulles : aucune erreur", () => {
  const r = computeSimulation(bien(), sim({ charges_copro_initiales: "0", revalorisation_charges: "2" }), hyp);
  r.slice(1).forEach((x) => assert.equal(x.charges_exploit, 0));
});

// ── 3. ADI sur capital restant dû (CRD début d'année) ───────────────────────────────────────────
test("exemple chiffré arbitré : 100 000 € à 3 % sur 20 ans, ADI 0,30 %/an — CRD début d'année", () => {
  const crd = crdDebutParAnnee(100000, 0.03, 20);
  const adi = (a) => adiAnneePret(crd, 0.003, a);
  proche(adi(1), 300, "An.1");
  assert.ok(Math.abs(adi(10) - 186.86) < 0.01);
  assert.ok(Math.abs(adi(20) - 19.64) < 0.01);
  assert.equal(adi(21), 0);                                       // prêt terminé
});
test("moteur : l'ADI décroît avec le CRD, année 1 inchangée, nulle après la fin du prêt", () => {
  const r = computeSimulation(bien({ prets: [pret("100000", "3", "20", "0.30")] }), sim({ duree_projection: 25 }), hyp);
  proche(r[1].adi, 300, "An.1");
  for (let a = 2; a <= 20; a++) assert.ok(r[a].adi < r[a - 1].adi, `An.${a}`);
  for (let a = 21; a <= 25; a++) assert.equal(r[a].adi, 0);
  proche(r[1].annuite, 100000 * 0.03 / 12 / (1 - Math.pow(1 + 0.03 / 12, -240)) * 12 + 300, "annuité An.1");
  proche(r[5].resultat_financier, -(r[5].interets + r[5].adi), "résultat financier");
});
test("CRD nul / prêt à 0 € / taux ADI 0 : ADI = 0 ; taux ADI vide ou invalide : 0", () => {
  assert.equal(computeSimulation(bien({ prets: [pret("100000", "3", "20", "0")] }), sim(), hyp)[2].adi, 0);
  assert.equal(computeSimulation(bien({ prets: [pret("0", "3", "20", "0.30")] }), sim(), hyp)[1].adi, 0);
  assert.equal(computeSimulation(bien({ prets: [pret("100000", "3", "20", "")] }), sim(), hyp)[1].adi, 0);
  assert.equal(computeSimulation(bien({ prets: [pret("100000", "3", "20", "abc")] }), sim(), hyp)[1].adi, 0);
});
test("prêts multiples : somme des ADI, chacun sur son propre CRD et son propre taux ; prêt terminé avant l'autre", () => {
  const p1 = pret("100000", "3", "20", "0.30"), p2 = pret("50000", "2", "5", "0.50");
  const r = computeSimulation(bien({ prets: [p1, p2] }), sim({ duree_projection: 8 }), hyp);
  const c1 = crdDebutParAnnee(100000, 0.03, 20), c2 = crdDebutParAnnee(50000, 0.02, 5);
  for (let a = 1; a <= 8; a++) proche(r[a].adi, adiAnneePret(c1, 0.003, a) + adiAnneePret(c2, 0.005, a), `An.${a}`);
  assert.equal(adiAnneePret(c2, 0.005, 6), 0);                    // second prêt terminé
  proche(r[6].adi, adiAnneePret(c1, 0.003, 6), "An.6 : seul le premier prêt");
});
test("prêt à taux nominal 0 % : CRD linéaire (aucun échéancier produit par le moteur) — l'ADI ne tombe pas à 0", () => {
  const crd = crdDebutParAnnee(100000, 0, 10);
  proche(crd[0], 100000, "An.1"); proche(crd[1], 90000, "An.2"); proche(crd[9], 10000, "An.10");
  proche(computeSimulation(bien({ prets: [pret("100000", "0", "10", "0.30")] }), sim(), hyp)[2].adi, 270, "An.2");
});
test("coût total assurance (formulaire Bien) = somme des ADI annuelles sur le CRD", () => {
  const crd = crdDebutParAnnee(100000, 0.03, 20);
  const total = adiTotalPret(crd, 0.003);
  assert.ok(total < 100000 * 0.003 * 20 && total > 0);            // inférieur à l'ancien calcul (capital initial × durée = 6 000)
  proche(total, [...Array(20)].reduce((s, _, i) => s + adiAnneePret(crd, 0.003, i + 1), 0), "cohérence moteur");
  assert.equal(adiTotalPret(crd, 0), 0);
});

// ── 4. CAF année 0 = − apport ────────────────────────────────────────────────────────────────────
// Sprint 32 — ADAPTATION JUSTIFIÉE : la décision Sprint 25 « CAF An.0 = CAF cumulée An.0 = − apport » est DÉPASSÉE (arbitrage du fondateur,
// Sprint 32 §3 appliqué tel quel). CAF An.0 = résultat net An.0 = − (notaire + travaux + agence + frais bancaires) ; la sortie de trésorerie
// (FTDi An.0) reste − apport. Même jeu de valeurs que le Sprint 25.
// ADAPTATION JUSTIFIÉE (Sprint 44) : règle FAI — agence (8 000) et mobilier (5 000) sont informatifs, déjà dans le prix FAI : ils ne figurent plus dans les charges d'An.0
// ni dans l'apport. Même jeu de valeurs : apport 57 000 → 44 000, CAF An.0 −22 000 → −14 000 ; investissement inchangé (prix 210 000 − emprunts 180 000 = 30 000).
test("CAF An.0 = CAF cumulée An.0 = − (notaire + travaux + frais bancaires) ; FTDi An.0 = − apport : jeu 24C règle FAI (apport 44 000)", () => {
  const b = bien({ prix_achat: "210000", frais_agence: "8000", travaux_acquisition: "12000", valeur_mobilier: "5000", prets: [pret("100000", "3", "20", "0", "600", "400"), pret("80000", "3", "20", "0", "600", "400")] });
  const r = computeSimulation(b, sim(), hyp);
  assert.equal(detailApport(b).apport, 44000);
  assert.equal(r[0].caf, -(0 + 12000 + 2000));                    // notaire 0 + travaux 12 000 + frais bancaires 2 000 = 14 000 (agence et mobilier : informatifs)
  assert.equal(r[0].cafCumul, -14000);
  assert.equal(r[0].ftdi, -44000);                                // sortie de trésorerie An.0 = − apport
  assert.equal(r[0].investissement, 44000 - 12000 - 2000);        // = 30 000 = prix FAI 210 000 − emprunts 180 000
  assert.equal(r[0].ftdi, r[0].caf - r[0].investissement);        // rapprochement : aucun double comptage
  proche(r[1].cafCumul, -14000 + r[1].caf, "CAF cumulée An.1 prolonge la CAF An.0");
});
test("frais bancaires comptés une seule fois : +1 000 € de frais ⇒ −1 000 € de CAF An.0, rien d'autre en année 0", () => {
  const b1 = bien({ prets: [pret("100000", "3", "20", "0", "0", "0")] });
  const b2 = bien({ prets: [pret("100000", "3", "20", "0", "600", "400")] });
  const r1 = computeSimulation(b1, sim(), hyp), r2 = computeSimulation(b2, sim(), hyp);
  assert.equal(r2[0].caf - r1[0].caf, -1000);
  assert.equal(r2[0].cafCumul - r1[0].cafCumul, -1000);
  assert.equal(r2[0].ftdi - r1[0].ftdi, -1000);
});
test("années suivantes : rapprochement CAF cumulée − FTDi cumulé = capital remboursé cumulé + investissement An.0 (Sprint 32 ; auparavant = capital remboursé cumulé)", () => {
  const b = bien({ prets: [pret("100000", "3", "20", "0")] });
  const r = computeSimulation(b, sim({ duree_projection: 6 }), hyp);
  assert.equal(r[0].investissement, 100000);                      // apport 100 000 (prix 200 000 − emprunt 100 000), aucune charge ni frais
  let cap = 0;
  for (let a = 1; a <= 6; a++) { cap += r[a].capital_rembourse; proche(r[a].cafCumul - r[a].ftdiCumul, cap + r[0].investissement, `rapprochement An.${a}`); }
});
test("apport nul (emprunts ≥ coût + frais) : CAF An.0 = 0 sans charges, point mort « déjà atteint » ; sans prêt et sans charges : CAF An.0 = 0, FTDi An.0 = − coût total", () => {
  const r0 = computeSimulation(bien({ prets: [pret("250000", "3", "20")] }), sim(), hyp);
  assert.equal(r0[0].caf, 0);
  assert.equal(calculerPayback(r0.map((x) => x.cafCumul)).statut, "deja");
  const sansPret = computeSimulation(bien(), sim(), hyp)[0];
  assert.equal(sansPret.caf, 0);                                  // Sprint 32 : sans notaire/travaux/agence/frais bancaires, aucune charge An.0
  assert.equal(sansPret.ftdi, -200000);                           // la sortie de trésorerie An.0 reste − apport = − coût total
  assert.equal(sansPret.investissement, 200000);
});
test("point mort sur résultats réels du moteur : durée en mois cohérente avec la CAF cumulée", () => {
  // Sprint 32 : un frais de notaire de 8 000 € rend la CAF cumulée An.0 négative (− 8 000 € ; sans charges An.0 elle vaudrait 0 et le point mort serait « déjà atteint »).
  const r = computeSimulation(bien({ prix_achat: "100000", frais_notaire: "8000", valeur_venale_acquisition: "100000", prets: [pret("80000", "3", "20")] }), sim({ duree_projection: 12, loyer_initial: "1200", revalorisation_loyer: 0, charges_copro_initiales: "1000" }), hyp);
  assert.equal(r[0].cafCumul, -8000);
  const p = calculerPayback(r.map((x) => x.cafCumul));
  assert.equal(p.statut, "atteint");
  const a = p.annee, prev = r[a - 1].cafCumul, curr = r[a].cafCumul;
  assert.ok(prev < 0 && curr >= 0);
  assert.equal(p.mois, Math.ceil(12 * (a - 1) + 12 * (-prev / (curr - prev)) - 1e-9));
});

// ── 1. Champ obsolète : supprimé de l'interface, études antérieures chargeables ───────────────────
test("champ « Charges en % des loyers (ancien modèle) » absent de l'interface ; propriété et chemin moteur conservés pour les anciennes études", () => {
  const jsx = readFileSync(join(racine, "Return-v3_57.jsx"), "utf8");
  assert.doesNotMatch(jsx, /Charges en % des loyers/);
  assert.doesNotMatch(jsx, /set\("charges_pct_loyers"\)/);
  assert.match(jsx, /Revalorisation annuelle des charges/);
  // ancienne étude (sans les cinq postes) : toujours calculable, charges en % des loyers HC, taux du loyer
  const { charges_copro_initiales: _a, assurance_pno_initiale: _b, honoraires_gerance_initiales: _c, gli_initiales: _d, taxe_fonciere_initiale: _e, revalorisation_charges: _f, ...legacy } = sim();
  const r = computeSimulation(bien(), legacy, hyp);
  proche(r[1].charges_exploit, 12000 * 0.30, "30 % des loyers HC");
  proche(r[2].charges_exploit, 12000 * 1.03 * 0.30, "suit le loyer");
});
