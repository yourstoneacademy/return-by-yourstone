import { test } from "node:test";
import assert from "node:assert/strict";
import { detectAnomalies } from "../detectAnomalies.js";
import { computeAllYears } from "../computeAllYears.js";
import { indexAnnees } from "../indexAnnees.js";
import { CHAMPS_ANNUELS_RETROSPECTIFS } from "../../domain/periode.js";

// R-002.N4 — Non-régression : detectAnomalies(bien, Periode[], …) ≡ detectAnomalies(bien, annees legacy, …).

const bien = {
  nom: "T3 test", prix_achat: "185000", frais_notaire: "14800", travaux_acquisition: "8000",
  duree_amortissement: 25, annee_achat: "2022", annee_exploitation: "2022",
  prets: [{ montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0.3", frais_caution: "1200", frais_dossier: "500" }],
};
const hyp = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };
const vide = () => Object.fromEntries(CHAMPS_ANNUELS_RETROSPECTIFS.map((k) => [k, ""]));
const toPeriodes = (annees) =>
  Object.entries(annees).map(([k, donnees]) => ({ annee: Number(k), donnees: { ...donnees } })).sort((a, b) => a.annee - b.annee);

function parite(b, annees, message) {
  const resultsLegacy = computeAllYears(b, annees, hyp);
  const ancien = detectAnomalies(b, annees, hyp, resultsLegacy);
  const nouveau = detectAnomalies(b, toPeriodes(annees), hyp, computeAllYears(b, toPeriodes(annees), hyp));
  assert.deepEqual(nouveau, ancien, message);
  return nouveau;
}
const cats = (anoms) => anoms.map((a) => a.msg);

test("N4 — jeu « sain » : Periode[] ≡ legacy (14 champs, plusieurs années)", () => {
  const sain = (n) => ({ ...vide(), loyers_hc: String(9000 + n * 100), charges_encaissees: "600", charges_copro: "800", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900", dotation_amortissement: "7400", interets_emprunt: "5100", adi: "450", capital_rembourse_saisi: "", is: "" });
  parite(bien, { 1: sain(1), 2: sain(2), 3: sain(3) }, "jeu sain");
});

test("N4 — toutes les règles par année sont exercées et identiques sur les deux chemins", () => {
  const annees = {
    1: vide(), // loyers/intérêts/dotation non renseignés
    2: { ...vide(), loyers_hc: "10000", dotation_amortissement: "1000", interets_emprunt: "30000", charges_copro: "8000", assurance_pno: "200", honoraires_gerance: "300", gli: "100", taxe_fonciere: "600" }, // dotation éloignée, intérêts élevés, ratio charges, EBE négatif non
    3: { ...vide(), loyers_hc: "1000", charges_copro: "5000", interets_emprunt: "1000", dotation_amortissement: "7400" }, // EBE très négatif
  };
  const anoms = parite(bien, annees, "règles par année");
  const msgs = cats(anoms).join("\n");
  for (const motif of ["loyers HC non renseignés", "intérêts d'emprunt non renseignés", "dotation aux amortissements non renseignée", "éloignée de la dotation théorique", "ratio charges/loyers élevé", "intérêts anormalement élevés", "EBE très négatif"]) {
    assert.match(msgs, new RegExp(motif.replace(/[/]/g, "\\/")), `règle non exercée : ${motif}`);
  }
});

test("N4 — règle inter-années (baisse des loyers) et années non consécutives (trous) : mêmes anomalies, mêmes libellés d'année", () => {
  const annees = { 1: { ...vide(), loyers_hc: "10000" }, 4: { ...vide(), loyers_hc: "4000" }, 9: { ...vide(), loyers_hc: "3900" } };
  const anoms = parite(bien, annees, "trous + inter-années");
  assert.ok(cats(anoms).some((m) => m.includes("An. 4 : baisse des loyers") && m.includes("vs An. 1")));
});

test("N4 — Periode[] fourni en désordre : mêmes anomalies que le legacy (années triées)", () => {
  const annees = { 1: { ...vide(), loyers_hc: "10000" }, 2: { ...vide(), loyers_hc: "4000" }, 3: vide() };
  const resultats = computeAllYears(bien, annees, hyp);
  assert.deepEqual(detectAnomalies(bien, toPeriodes(annees).reverse(), hyp, resultats), detectAnomalies(bien, annees, hyp, resultats));
});

test("N4 — valeurs distinctes \"\", \"0\", 0, undefined et clés absentes : mêmes anomalies sur les deux chemins", () => {
  const annees = {
    1: { ...vide(), loyers_hc: 0, interets_emprunt: "0", dotation_amortissement: undefined },
    2: { loyers_hc: "9000" }, // clés absentes
    3: { ...vide(), loyers_hc: undefined },
  };
  parite(bien, annees, "valeurs vides");
});

test("N4 — champ inconnu dans donnees : sans effet, identique sur les deux chemins", () => {
  parite(bien, { 1: { ...vide(), loyers_hc: "9000", champ_inconnu: "x" } }, "champ inconnu");
});

test("N4 — bien sans nom/prix/prêt (anomalies de fond) + Periode[] vide : identique à legacy {}", () => {
  const b = { prets: [] };
  assert.deepEqual(detectAnomalies(b, [], hyp, []), detectAnomalies(b, {}, hyp, []));
  assert.deepEqual(detectAnomalies(bien, undefined, hyp, []), detectAnomalies(bien, {}, hyp, []));
  assert.deepEqual(detectAnomalies(null, [], hyp, []), []);
});

test("N4 — année répétée dans Periode[] : la dernière l'emporte (comme legacy)", () => {
  const p = [{ annee: 1, donnees: { ...vide(), loyers_hc: "" } }, { annee: 1, donnees: { ...vide(), loyers_hc: "9000" } }];
  assert.deepEqual(detectAnomalies(bien, p, hyp, []), detectAnomalies(bien, { 1: { ...vide(), loyers_hc: "9000" } }, hyp, []));
});

test("N4 — detectAnomalies ne mute pas les périodes", () => {
  const p = toPeriodes({ 1: { ...vide(), loyers_hc: "10000" }, 2: vide() });
  const avant = JSON.stringify(p);
  detectAnomalies(bien, p, hyp, []);
  assert.equal(JSON.stringify(p), avant);
});

test("N4 — indexAnnees : objet legacy passé tel quel (même référence), Periode[] indexé, absent → {}", () => {
  const legacy = { 1: { a: 1 } };
  assert.equal(indexAnnees(legacy), legacy);
  assert.deepEqual(indexAnnees([{ annee: 2, donnees: { b: 2 } }]), { 2: { b: 2 } });
  assert.deepEqual(indexAnnees(undefined), {});
  assert.deepEqual(indexAnnees(null), {});
});
