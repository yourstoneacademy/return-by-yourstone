import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { CHAMPS_ANNUELS_RETROSPECTIFS } from "../periode.js";
import { CHAMPS_ANNUELS } from "../champsAnnuels.js";
import { etudeFromLegacyBienEntry, legacyBienEntryFromEtude } from "../adapters/legacyReturnAdapter.js";
import { getPeriode } from "../observedData.js";

// R-002.N2 — Gel du contrat des données annuelles rétrospectives.

const __dirname = dirname(fileURLToPath(import.meta.url));
const jsxSource = readFileSync(join(__dirname, "..", "..", "Return-v3_57.jsx"), "utf8");

function champsDeInitAnnee() {
  const m = jsxSource.match(/const initAnnee=\(\)=>\(\{([\s\S]*?)\}\);/);
  assert.ok(m, "initAnnee() introuvable dans Return-v3_57.jsx");
  return [...m[1].matchAll(/([a-z_]+):/g)].map((x) => x[1]);
}

test("liste figée — exactement 14 champs, sans doublon, gelée", () => {
  assert.equal(CHAMPS_ANNUELS_RETROSPECTIFS.length, 14);
  assert.equal(new Set(CHAMPS_ANNUELS_RETROSPECTIFS).size, 14);
  assert.ok(Object.isFrozen(CHAMPS_ANNUELS_RETROSPECTIFS));
});

test("liste figée — identique (champs et ordre) aux clés de initAnnee() du legacy", () => {
  assert.deepEqual([...CHAMPS_ANNUELS_RETROSPECTIFS], champsDeInitAnnee());
});

// Valeur explicite et distincte pour CHAQUE champ.
const valeursAn1 = Object.fromEntries(CHAMPS_ANNUELS_RETROSPECTIFS.map((k, i) => [k, String(1000 + i)]));
// An.2 : valeurs "vides" legacy (chaîne vide, 0 numérique, "0") qui ne doivent pas être perdues ni nettoyées.
const valeursAn2 = Object.fromEntries(CHAMPS_ANNUELS_RETROSPECTIFS.map((k) => [k, ""]));
valeursAn2.capital_rembourse_saisi = 0;
valeursAn2.is = "0";

const legacyEntry = {
  id: "n2-conservation",
  mode: "analyse",
  bien: { nom: "Bien test", annee_achat: "2022", annee_exploitation: "2022", prets: [] },
  annees: { 1: valeursAn1, 2: valeursAn2 },
  hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
};

// Sprint 13 : la seule différence de nom entre la saisie legacy et le contrat canonique est le capital
// remboursé (legacy capital_rembourse_saisi → canonique capital_rembourse), valeur identique.
const canon = (k) => (k === "capital_rembourse_saisi" ? "capital_rembourse" : k);

test("conservation legacy → Domain — chaque champ annuel traverse etudeFromLegacyBienEntry sans perte (capital sous son nom canonique)", () => {
  const etude = etudeFromLegacyBienEntry(legacyEntry);
  const p1 = getPeriode(etude.observedData, 1);
  assert.deepEqual(Object.keys(p1.donnees).sort(), [...CHAMPS_ANNUELS].sort());
  for (const k of CHAMPS_ANNUELS_RETROSPECTIFS) {
    assert.equal(p1.donnees[canon(k)], valeursAn1[k], `champ perdu ou altéré : ${k}`);
  }
  assert.ok(!("capital_rembourse_saisi" in p1.donnees), "le nom historique n'existe plus dans le Domain");
});

test("conservation legacy → Domain — valeurs vides/zéro conservées exactement (donnée manquante ≠ zéro)", () => {
  const p2 = getPeriode(etudeFromLegacyBienEntry(legacyEntry).observedData, 2);
  assert.deepEqual(p2.donnees, Object.fromEntries(Object.entries(valeursAn2).map(([k, v]) => [canon(k), v])));
  assert.strictEqual(p2.donnees.capital_rembourse, 0);
  assert.strictEqual(p2.donnees.is, "0");
  assert.strictEqual(p2.donnees.loyers_hc, "");
});

test("conservation legacy → Domain → legacy — aller-retour identique, aucun champ supprimé", () => {
  const back = legacyBienEntryFromEtude(etudeFromLegacyBienEntry(legacyEntry));
  assert.deepEqual(back.annees, legacyEntry.annees);
});

test("conservation — un champ inconnu du contrat n'est pas supprimé silencieusement (pas de validation runtime)", () => {
  const entry = { ...legacyEntry, annees: { 1: { ...valeursAn1, champ_inconnu: "x" } } };
  const p1 = getPeriode(etudeFromLegacyBienEntry(entry).observedData, 1);
  assert.equal(p1.donnees.champ_inconnu, "x");
});
