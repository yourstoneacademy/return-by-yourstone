import { test } from "node:test";
import assert from "node:assert/strict";
import { computeAllYears } from "../computeAllYears.js";
import { CHAMPS_ANNUELS_RETROSPECTIFS } from "../../domain/periode.js";

// R-002.N3 — Non-régression : computeAllYears(bien, Periode[], hyp) doit
// produire EXACTEMENT les mêmes résultats que computeAllYears(bien, annees legacy, hyp).

const bien = {
  prix_achat: "185000", frais_notaire: "14800", travaux_acquisition: "8000",
  valeur_venale_acquisition: "190000", duree_amortissement: 25,
  annee_achat: "2022", annee_exploitation: "2022",
  prets: [
    { montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0.3", frais_caution: "1200", frais_dossier: "500" },
    { montant_emprunt: "8000", duree_emprunt: "5", taux_emprunt: "4", taux_adi: "0", frais_caution: "0", frais_dossier: "100" },
  ],
};
const hyp = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };

const complet = (i) => Object.fromEntries(CHAMPS_ANNUELS_RETROSPECTIFS.map((k, j) => [k, String(300 + i * 1000 + j * 37)]));

// Convertit un `annees` legacy en Periode[] (ordre croissant, comme ObservedData).
const toPeriodes = (annees) =>
  Object.entries(annees).map(([k, donnees]) => ({ annee: Number(k), donnees: { ...donnees } })).sort((a, b) => a.annee - b.annee);

function assertParite(annees, message) {
  const ancien = computeAllYears(bien, annees, hyp);
  const nouveau = computeAllYears(bien, toPeriodes(annees), hyp);
  assert.deepEqual(nouveau, ancien, message);
  return nouveau;
}

test("N3 — plusieurs années, 14 champs renseignés : Periode[] ≡ legacy", () => {
  const r = assertParite({ 1: complet(1), 2: complet(2), 3: complet(3) }, "3 années complètes");
  assert.equal(r.length, 4); // An.0 + 3
  assert.deepEqual(r.map((x) => x.annee), [0, 1, 2, 3]);
});

test("N3 — An.0 identique (investissement) et présent sans aucune période", () => {
  const ancien = computeAllYears(bien, {}, hyp);
  assert.deepEqual(computeAllYears(bien, [], hyp), ancien);
  assert.equal(ancien.length, 1);
  assert.equal(ancien[0].annee, 0);
  assert.deepEqual(computeAllYears(bien, undefined, hyp), ancien);
});

test("N3 — années non consécutives (trous) conservées, même ordre et mêmes cumuls", () => {
  const r = assertParite({ 1: complet(1), 4: complet(4), 7: complet(7) }, "trous");
  assert.deepEqual(r.map((x) => x.annee), [0, 1, 4, 7]);
});

test("N3 — ordre des années : Periode[] fourni en désordre → mêmes résultats que legacy trié", () => {
  const annees = { 1: complet(1), 2: complet(2), 3: complet(3) };
  const desordre = toPeriodes(annees).reverse();
  assert.deepEqual(computeAllYears(bien, desordre, hyp), computeAllYears(bien, annees, hyp));
});

test("N3 — is === \"\" et is absent (IS théorique, Sprint 19), is === \"0\" et is === 0 (zéro saisi) : parité Periode[] / legacy et comportements distincts", () => {
  const variantes = { vide: "", zeroStr: "0", zeroNum: 0, absent: undefined, saisi: "1234" };
  const res = {};
  // Année bénéficiaire (rcai > 0) pour que l'IS théorique soit non nul.
  const rentable = { ...complet(1), loyers_hc: "30000", charges_copro: "500", travaux: "", assurance_pno: "100", honoraires_gerance: "300", gli: "100", taxe_fonciere: "600", dotation_amortissement: "2000", interets_emprunt: "1000", adi: "0" };
  for (const [nom, is] of Object.entries(variantes)) {
    const annees = { 1: { ...rentable, is } };
    if (is === undefined) delete annees[1].is; // clé absente
    res[nom] = assertParite(annees, `is=${nom}`)[1].is;
  }
  assert.ok(res.vide > 0, "is vide → IS théorique estimé");
  assert.equal(res.zeroStr, 0);
  assert.equal(res.zeroNum, 0);
  assert.equal(res.absent, res.vide, "is absent → IS théorique estimé (Sprint 19 : remplace « 0 sans estimation » du Sprint 18)");
  assert.ok(res.absent > 0);
  assert.equal(res.saisi, 1234);
});

test("N3 — is: undefined explicite (clé présente) : même résultat que legacy", () => {
  assertParite({ 1: { ...complet(1), is: undefined } }, "is undefined explicite");
});

test("N3 — capital_rembourse_saisi : vide, 0, \"0\", saisi — comportement legacy inchangé", () => {
  const vals = { vide: "", zeroNum: 0, zeroStr: "0", saisi: "7100" };
  const res = {};
  for (const [nom, v] of Object.entries(vals)) {
    res[nom] = assertParite({ 1: { ...complet(1), capital_rembourse_saisi: v } }, `capital=${nom}`)[1];
  }
  assert.equal(res.saisi.capital_rembourse, 7100);
  assert.notEqual(res.vide.capital_rembourse, 7100);
});

test("N3 — les 14 champs : modifier l'un quelconque change le résultat de la même façon sur les deux chemins", () => {
  const base = { 1: Object.fromEntries(CHAMPS_ANNUELS_RETROSPECTIFS.map((k) => [k, ""])) };
  base[1].loyers_hc = "10000";
  for (const champ of CHAMPS_ANNUELS_RETROSPECTIFS) {
    const annees = { 1: { ...base[1], [champ]: champ === "loyers_hc" ? "20000" : "3000" } };
    assertParite(annees, champ);
  }
});

test("N3 — champ inconnu et valeurs vides conservés tels quels dans donnees (aucune copie/nettoyage par le moteur)", () => {
  const annees = { 1: { ...complet(1), champ_inconnu: "x", autres_produits: "" } };
  assertParite(annees, "champ inconnu");
});

test("N3 — le moteur ne mute ni les périodes ni leurs donnees", () => {
  const periodes = toPeriodes({ 1: complet(1), 3: complet(3) });
  const avant = JSON.stringify(periodes);
  computeAllYears(bien, periodes, hyp);
  assert.equal(JSON.stringify(periodes), avant);
});

test("N3 — année répétée dans Periode[] : la dernière l'emporte (comme la conversion legacy)", () => {
  const p = [{ annee: 1, donnees: complet(1) }, { annee: 1, donnees: complet(2) }];
  assert.deepEqual(computeAllYears(bien, p, hyp), computeAllYears(bien, { 1: complet(2) }, hyp));
});
