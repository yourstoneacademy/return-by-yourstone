import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { imputerDeficits, computeSimulation, computeAllYears } from "../index.js";
import { CAS_PROJECTION } from "./fixtures/casReference.js";

// Sprint 39 — déficits reportables (Performance / Détail comptable). Montants écrits à la main.
const proche = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m} : ${a} ≠ ${b}`);

test("§5 — exemple du brief : An.0 … An.4", () => {
  const attendu = [
    // rcai, début, généré, imputé, base, fin
    [-10000, 0, 10000, 0, 0, 10000],
    [-3000, 10000, 3000, 0, 0, 13000],
    [5000, 13000, 0, 5000, 0, 8000],
    [6000, 8000, 0, 6000, 0, 2000],
    [5000, 2000, 0, 2000, 3000, 0],
  ];
  let fin = 0;
  for (const [rcai, debut, genere, impute, base, finAttendue] of attendu) {
    const d = imputerDeficits(rcai, fin);
    assert.deepEqual([d.deficit_debut, d.deficit_genere, d.deficit_impute, d.base_taxable_is, d.deficit_fin], [debut, genere, impute, base, finAttendue]);
    fin = d.deficit_fin;
  }
});

test("Projection — déficit dès l'An.0, base taxable nulle tant qu'un déficit subsiste, IS sur le surplus avec les paramètres existants", () => {
  const c = CAS_PROJECTION.base;
  const r = computeSimulation(c.bien, c.sim, c.hyp);
  assert.ok(r[0].rcai < 0);
  assert.equal(r[0].deficit_debut, 0);
  assert.equal(r[0].deficit_genere, -r[0].rcai);
  assert.equal(r[0].deficit_fin, -r[0].rcai);
  assert.equal(r[0].is, 0);
  let stock = r[0].deficit_fin;
  const taux = Number(c.sim.taux_is || c.hyp.taux_is) / 100, seuil = Number(c.sim.taux_is_seuil || c.hyp.taux_is_seuil) || 42500;
  for (const x of r.slice(1)) {
    proche(x.deficit_debut, stock, `An.${x.annee} début`);
    const imputeAttendu = x.rcai > 0 ? Math.min(x.rcai, stock) : 0;
    proche(x.deficit_impute, imputeAttendu, `An.${x.annee} imputé`);
    proche(x.base_taxable_is, x.rcai > 0 ? x.rcai - imputeAttendu : 0, `An.${x.annee} base`);
    if (x.deficit_fin > 0) assert.equal(x.base_taxable_is, 0);
    const isAttendu = x.base_taxable_is <= seuil ? x.base_taxable_is * taux : seuil * taux + (x.base_taxable_is - seuil) * 0.25;
    proche(x.is, isAttendu, `An.${x.annee} IS`);
    proche(x.resultat_net, x.rcai - x.is, `An.${x.annee} résultat net (pas de double déduction)`);
    proche(x.caf, x.resultat_net + x.dotation_amort, `An.${x.annee} CAF`);
    stock = x.deficit_fin;
  }
});

const BIEN = { nom: "E", type_bien: "T2", prix_achat: "100000", frais_notaire: "8000", annee_achat: "2022", annee_exploitation: "2022", duree_amortissement: 25, prets: [] };
const HYP = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };
const AN = (loyers, extra = {}) => ({ loyers_hc: loyers, charges_encaissees: "", autres_produits: "", charges_copro: "", travaux: "", assurance_pno: "", honoraires_gerance: "", gli: "", taxe_fonciere: "", dotation_amortissement: "", interets_emprunt: "", adi: "", ...extra });

test("Rétrospectif — IS estimé calculé sur la base taxable après imputation (An.0 = −8 000 € de déficit)", () => {
  const r = computeAllYears(BIEN, { 1: AN("5000"), 2: AN("5000"), 3: AN("5000") }, HYP);
  assert.equal(r[0].rcai, -8000); assert.equal(r[0].deficit_fin, 8000);
  assert.deepEqual([r[1].deficit_debut, r[1].deficit_impute, r[1].base_taxable_is, r[1].deficit_fin, r[1].is], [8000, 5000, 0, 3000, 0]);
  assert.deepEqual([r[2].deficit_debut, r[2].deficit_impute, r[2].base_taxable_is, r[2].deficit_fin], [3000, 3000, 2000, 0]);
  proche(r[2].is, 300, "IS An.2 = 15 % × 2 000"); assert.equal(r[2].is_saisi, false);
  proche(r[3].is, 750, "IS An.3 = 15 % × 5 000");
  proche(r[2].resultat_net, 5000 - 300, "résultat net An.2");
});

test("Rétrospectif — l'IS réel saisi est préservé, y compris 0 € explicite ; le stock de déficits suit le RCAI", () => {
  const r = computeAllYears(BIEN, { 1: AN("5000", { is: "0" }), 2: AN("20000", { is: "400" }), 3: AN("20000", { is: "" }) }, HYP);
  assert.equal(r[1].is, 0); assert.equal(r[1].is_saisi, true);
  assert.equal(r[2].is, 400); assert.equal(r[2].is_saisi, true);
  assert.equal(r[3].is_saisi, false); proche(r[3].is, 3000, "IS estimé An.3 : 15 % × 20 000 (déficit épuisé en An.2)");
  assert.equal(r[2].deficit_fin, 0);
});

test("Paramètres : un taux IS réduit configuré à 0 donne un IS de 0 sur le surplus (Projection)", () => {
  const c = CAS_PROJECTION.base;
  const r = computeSimulation(c.bien, { ...c.sim, taux_is: "0" }, c.hyp);
  assert.ok(r.slice(1).every((x) => x.base_taxable_is > 42500 ? true : x.is === 0));
});

const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const jsx = readFileSync(join(racine, "Return-v3_57.jsx"), "utf8");
test("Performance / Détail comptable : lignes déficit début, généré, imputé, base taxable IS, IS, déficit fin", () => {
  const cles = ["deficit_debut", "deficit_genere", "deficit_impute", "base_taxable_is", "is", "deficit_fin"].map((k) => jsx.indexOf(`{key:"${k}"`));
  assert.ok(cles.every((i) => i > 0));
  assert.deepEqual([...cles].sort((a, b) => a - b), cles, "ordre du brief");
  assert.ok(jsx.indexOf('{key:"rcai"') < cles[0]);
});
