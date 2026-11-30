import { test } from "node:test";
import assert from "node:assert/strict";
import { etatCalculRetrospectif, calculerRetrospectif, computeAllYears, ETAT_CALCUL } from "../index.js";

// Sprint 20 — état de calcul explicite (calcule | bloque), distinct d'un tableau de résultats vide.
const hyp = { taux_is: 15, taux_is_seuil: 42500, taux_actualisation: 4, taux_revalorisation: 2 };
const bien = { prix_achat: "150000", frais_notaire: "12000", apport: "30000", annee_achat: 2020, annee_exploitation: 2021, prets: [] };
const Y = (o = {}) => ({ loyers_hc: "30000", charges_copro: "500", assurance_pno: "100", honoraires_gerance: "300", gli: "100", taxe_fonciere: "600", dotation_amortissement: "2000", interets_emprunt: "1000", adi: "0", is: "", ...o });

test("état bloqué : années et valeurs d'IS fautives listées, aucun résultat, état distinct d'une étude sans données", () => {
  const c = calculerRetrospectif(bien, { 1: Y(), 2: Y({ is: "abc" }), 3: Y({ is: "-50" }) }, hyp);
  assert.equal(c.etat, ETAT_CALCUL.BLOQUE);
  assert.deepEqual(c.erreurs, [{ annee: 2, brut: "abc" }, { annee: 3, brut: "-50" }]);
  assert.deepEqual(c.results, []);
  const vide = calculerRetrospectif(bien, {}, hyp);
  assert.equal(vide.etat, ETAT_CALCUL.CALCULE, "étude sans année : pas bloquée");
  assert.deepEqual(vide.erreurs, []);
});

test("équivalence : bloqué ⇔ computeAllYears renvoie [] pour IS invalide ; calculé ⇒ mêmes résultats que computeAllYears", () => {
  for (const is of ["", "0", 0, "150", null, "  ", "abc", "-1", "12abc", "null", NaN]) {
    const annees = { 1: Y({ is }) };
    const c = calculerRetrospectif(bien, annees, hyp);
    const r = computeAllYears(bien, annees, hyp);
    assert.equal(c.etat === ETAT_CALCUL.BLOQUE, r.length === 0, String(is));
    if (c.etat === ETAT_CALCUL.CALCULE) assert.deepEqual(c.results, r, String(is));
  }
});

test("réversibilité : après correction de la saisie le calcul reprend, sans mutation des données", () => {
  const annees = { 1: Y({ is: "abc" }) };
  assert.equal(etatCalculRetrospectif(annees).etat, ETAT_CALCUL.BLOQUE);
  const corrige = { 1: { ...annees[1], is: "150" } };
  const avant = JSON.stringify(corrige);
  const c = calculerRetrospectif(bien, corrige, hyp);
  assert.equal(c.etat, ETAT_CALCUL.CALCULE);
  assert.ok(c.results.length > 0 && c.results.find((r) => r.annee === 1).is === 150);
  assert.equal(JSON.stringify(corrige), avant);
  assert.equal(annees[1].is, "abc", "la valeur invalide d'origine n'a pas été modifiée");
});

test("régression — IS lu sur une vue à prototype (période du Domaine avec capital_rembourse) : invalide détecté, zéro explicite conservé", () => {
  const vue = (donnees) => Object.create(donnees, { capital_rembourse_saisi: { value: "150", enumerable: true } });
  const periodes = (is) => [{ annee: 1, donnees: vue({ ...Y({ is }), capital_rembourse: "150" }) }];
  assert.equal(etatCalculRetrospectif(periodes("abc")).etat, ETAT_CALCUL.BLOQUE);
  assert.deepEqual(computeAllYears(bien, periodes("abc"), hyp), []);
  const r0 = computeAllYears(bien, periodes("0"), hyp).find((r) => r.annee === 1);
  assert.equal(r0.is, 0); assert.equal(r0.is_saisi, true);
  const rv = computeAllYears(bien, periodes(""), hyp).find((r) => r.annee === 1);
  assert.equal(rv.is_saisi, false); assert.ok(rv.is > 0);
});
