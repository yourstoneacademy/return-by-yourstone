import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { interpreterIS, determinerIS, anneesISInvalides, STATUT_IS, computeAllYears, computeSimulation, parseNum } from "../index.js";

// Sprint 19 — interprétation unique de l'IS en mode Rétrospectif.
const hyp = { taux_is: 15, taux_is_seuil: 42500, taux_actualisation: 4, taux_revalorisation: 2 };
const bien = { prix_achat: "150000", frais_notaire: "12000", apport: "30000", annee_achat: 2020, annee_exploitation: 2021, prets: [] };
// Année bénéficiaire : l'IS THÉORIQUE est strictement positif (détecte toute substitution du zéro par l'estimation).
const rentable = (o = {}) => ({ loyers_hc: "30000", charges_encaissees: "", autres_produits: "", charges_copro: "500", travaux: "", assurance_pno: "100", honoraires_gerance: "300", gli: "100", taxe_fonciere: "600", dotation_amortissement: "2000", interets_emprunt: "1000", adi: "0", capital_rembourse_saisi: "", is: "", ...o });
const sans = (o) => { const d = rentable(o); delete d.is; return d; };
const ligne = (d) => computeAllYears(bien, { 1: d }, hyp).find((r) => r.annee === 1);

const theorique = ligne(rentable({ is: "" })).isTheorique;

test("situation de test : l'IS théorique est strictement positif", () => assert.ok(theorique > 0));

// ── 7.1 Helper ─────────────────────────────────────────────────────────────
const CAS = [
  ["chaîne vide", "", STATUT_IS.ESTIME, null],
  ["undefined", undefined, STATUT_IS.ESTIME, null],
  ["null", null, STATUT_IS.ESTIME, null],
  ["espaces", "   ", STATUT_IS.ESTIME, null],
  ["espaces insécables", "\u00A0\u00A0", STATUT_IS.ESTIME, null],
  ["nombre 0", 0, STATUT_IS.SAISI, 0],
  ["chaîne \"0\"", "0", STATUT_IS.SAISI, 0],
  ["chaîne \"00\"", "00", STATUT_IS.SAISI, 0],
  ["chaîne \"0,00\"", "0,00", STATUT_IS.SAISI, 0],
  ["chaîne \"150\"", "150", STATUT_IS.SAISI, 150],
  ["chaîne \"150,5\"", "150,5", STATUT_IS.SAISI, 150.5],
  ["chaîne \"1 234\"", "1 234", STATUT_IS.SAISI, 1234],
  ["chaîne \"abc\"", "abc", STATUT_IS.INVALIDE, null],
  ["chaîne \"12abc\"", "12abc", STATUT_IS.INVALIDE, null],
  ["chaîne \"1e3\"", "1e3", STATUT_IS.INVALIDE, null],
  ["chaîne \"-\"", "-", STATUT_IS.INVALIDE, null],
  ["chaîne \"0 €\"", "0 €", STATUT_IS.INVALIDE, null],
  ["chaîne littérale \"null\"", "null", STATUT_IS.INVALIDE, null],
  ["chaîne \"-50\"", "-50", STATUT_IS.INVALIDE, null],
  ["nombre -50", -50, STATUT_IS.INVALIDE, null],
  ["NaN", NaN, STATUT_IS.INVALIDE, null],
  ["Infinity", Infinity, STATUT_IS.INVALIDE, null],
  ["booléen", true, STATUT_IS.INVALIDE, null],
  ["objet", {}, STATUT_IS.INVALIDE, null],
];
for (const [nom, v, statut, montant] of CAS) {
  test(`interpreterIS — ${nom} → ${statut}`, () => {
    const r = interpreterIS(v);
    assert.equal(r.statut, statut);
    assert.equal(r.montant, montant);
  });
}

// ── 7.2 Moteur : montant, provenance, résultat net ─────────────────────────
test("moteur — non renseigné (\"\", absent, null, blanc) : IS théorique, provenance estimé", () => {
  for (const d of [rentable({ is: "" }), sans(), rentable({ is: null }), rentable({ is: "   " })]) {
    const r = ligne(d);
    assert.equal(r.is, theorique); assert.equal(r.is_saisi, false);
    assert.equal(r.resultat_net, r.rcai - theorique);
  }
});

test("moteur — zéro explicite (\"0\", 0, \"00\", \"0,00\") : IS = 0 jamais remplacé par l'estimation, provenance saisi", () => {
  for (const is of ["0", 0, "00", "0,00"]) {
    const r = ligne(rentable({ is }));
    assert.equal(r.is, 0, String(is)); assert.equal(r.is_saisi, true, String(is));
    assert.equal(r.resultat_net, r.rcai, String(is));
    assert.notEqual(r.resultat_net, r.rcai - theorique);
  }
});

test("moteur — IS positif valide utilisé tel quel (aucune substitution)", () => {
  for (const [is, attendu] of [["150", 150], [150, 150], ["150,5", 150.5]]) {
    const r = ligne(rentable({ is }));
    assert.equal(r.is, attendu); assert.equal(r.is_saisi, true); assert.equal(r.resultat_net, r.rcai - attendu);
  }
});

test("moteur — IS invalide : aucun résultat, aucune estimation silencieuse, étude entière suspendue", () => {
  for (const is of ["abc", "12abc", "1e3", "-", "0 €", "null", "-50", -50, NaN]) {
    assert.deepEqual(computeAllYears(bien, { 1: rentable({ is }) }, hyp), [], String(is));
  }
  // une seule année invalide suspend aussi les années valides (pas de résultat partiel)
  assert.deepEqual(computeAllYears(bien, { 1: rentable({ is: "100" }), 2: rentable({ is: "abc" }), 3: rentable() }, hyp), []);
  // même résultat via la forme canonique Periode[]
  assert.deepEqual(computeAllYears(bien, [{ annee: 1, donnees: rentable({ is: "abc" }) }], hyp), []);
});

test("anneesISInvalides — liste les années et les valeurs brutes, triées", () => {
  const r = anneesISInvalides({ 3: rentable({ is: "-5" }), 1: rentable({ is: "150" }), 2: rentable({ is: "abc" }), 4: sans() });
  assert.deepEqual(r, [{ annee: 2, brut: "abc" }, { annee: 3, brut: "-5" }]);
  assert.deepEqual(anneesISInvalides({ 1: rentable() }), []);
  assert.deepEqual(anneesISInvalides(undefined), []);
});

// ── 7.3 Parité prévisualisation / moteur (la prévisualisation utilise determinerIS avec rcai et IS théorique) ──
test("parité prévisualisation / moteur — même résultat net pour IS \"\", absent, \"0\", 0, \"150\"", () => {
  const apercu = (r, isBrut) => { const x = determinerIS(isBrut, r.isTheorique); return x.is === null ? null : r.rcai - x.is; };
  for (const [nom, d] of [["vide", rentable({ is: "" })], ["absent", sans()], ["zéroStr", rentable({ is: "0" })], ["zéroNum", rentable({ is: 0 })], ["150", rentable({ is: "150" })]]) {
    const r = ligne(d);
    assert.equal(apercu(r, d.is), r.resultat_net, nom);
  }
  assert.equal(determinerIS("abc", theorique).is, null, "invalide : la prévisualisation n'affiche aucun résultat net");
});

test("garde-fou source — la prévisualisation ne contient plus la substitution « saisi > 0 ? saisi : théorique »", () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(dir, "..", "..", "Return-v3_57.jsx"), "utf8");
  assert.ok(!/isSaisi>0\?isSaisi:isTheorique/.test(src));
  assert.ok(src.includes("determinerIS(data.is,isTheorique)"));
});

// ── Non-mutation, Projection, helper pur ───────────────────────────────────
test("non-mutation — les données source sont identiques avant / après le calcul et l'interprétation", () => {
  const annees = { 1: rentable({ is: "0" }), 2: sans(), 3: rentable({ is: " 150,5 " }), 4: rentable({ is: null }) };
  const avant = JSON.stringify(annees);
  computeAllYears(bien, annees, hyp); anneesISInvalides(annees);
  for (const d of Object.values(annees)) interpreterIS(d.is);
  assert.equal(JSON.stringify(annees), avant);
  const invalides = { 1: rentable({ is: "abc" }) }; const avantInv = JSON.stringify(invalides);
  computeAllYears(bien, invalides, hyp);
  assert.equal(JSON.stringify(invalides), avantInv, "les valeurs invalides ne sont ni corrigées ni normalisées");
});

test("Projection inchangée — computeSimulation n'est pas concernée par l'interprétation de l'IS", () => {
  const sim = { duree_projection: 5, loyer_initial: "650", revalorisation_loyer: 1.5, taux_vacance: 5, charges_pct_loyers: 30, travaux_annuels: "300", dotation_amort: "", interets_annee1: "", capital_annee1: "", taux_is: "", taux_is_seuil: "" };
  const a = JSON.stringify(computeSimulation(bien, sim, hyp));
  computeAllYears(bien, { 1: rentable({ is: "abc" }) }, hyp);
  assert.equal(JSON.stringify(computeSimulation(bien, sim, hyp)), a);
});

test("helper — parseNum n'est pas modifié (comportement Sprint 18 conservé)", () => {
  assert.equal(parseNum("abc"), 0); assert.equal(parseNum("12abc"), 12); assert.equal(parseNum("1,5"), 1.5);
});
