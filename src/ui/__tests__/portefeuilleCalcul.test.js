import { test } from "node:test";
import assert from "node:assert/strict";
import { agregatsPortefeuille, etatCalculEntree } from "../portefeuilleCalcul.js";
import { computeAllYears } from "../../engine/index.js";

// Sprint 20 — agrégats du portefeuille : un bien bloqué n'est jamais compté silencieusement.
const hyp = { taux_is: 15, taux_is_seuil: 42500, taux_actualisation: 4, taux_revalorisation: 2 };
const bien = (nom) => ({ nom, prix_achat: "150000", frais_notaire: "12000", apport: "30000", annee_achat: 2020, annee_exploitation: 2021, prets: [] });
const Y = (o = {}) => ({ loyers_hc: "30000", charges_copro: "500", assurance_pno: "100", honoraires_gerance: "300", gli: "100", taxe_fonciere: "600", dotation_amortissement: "2000", interets_emprunt: "1000", adi: "0", is: "", ...o });
const etude = (id, is) => ({ id, mode: "analyse", bien: bien(id), annees: { 1: Y({ is }) }, hypotheses: hyp });
// mêmes indicateurs que quickKpis du composant (dernier exercice) — la fonction testée ne contient aucune formule
const kpisDe = (e) => { const r = computeAllYears(e.bien, e.annees, e.hypotheses).filter((x) => x.annee > 0); const last = r[r.length - 1]; return last ? { cafCumul: last.cafCumul, rendBrut: last.rendement_brut } : null; };

test("agrégat : un bien bloqué est exclu, compté et nommé ; les biens valides restent agrégés", () => {
  const A = etude("A", "150"), B = etude("B", "abc"), C = etude("C", "");
  const agg = agregatsPortefeuille([A, B, C], kpisDe);
  assert.equal(agg.nbBloques, 1);
  assert.deepEqual(agg.bloques.map((b) => [b.id, b.erreurs[0].annee, b.erreurs[0].brut]), [["B", 1, "abc"]]);
  const sansB = agregatsPortefeuille([A, C], kpisDe);
  assert.equal(agg.totalCafCumul, sansB.totalCafCumul, "le total n'inclut pas le bien bloqué");
  assert.equal(agg.avgRendBrut, sansB.avgRendBrut);
  assert.equal(agg.indisponible, false);
  assert.ok(agg.totalCafCumul !== 0);
});

test("agrégat indisponible quand aucun bien calculé ne permet un total fiable", () => {
  const agg = agregatsPortefeuille([etude("B", "abc")], kpisDe);
  assert.equal(agg.indisponible, true); assert.equal(agg.nbBloques, 1);
  assert.equal(agregatsPortefeuille([], kpisDe).indisponible, false);
});

test("Projection (simulation) et études valides jamais comptées comme bloquées", () => {
  const sim = { id: "S", mode: "simulation", bien: bien("S"), annees: {}, hypotheses: hyp };
  assert.equal(etatCalculEntree(sim).etat, "calcule");
  assert.equal(agregatsPortefeuille([sim, etude("A", "0")], kpisDe).nbBloques, 0);
});

test("non-mutation des biens et correction : le bien redevient agrégé", () => {
  const B = etude("B", "abc"); const avant = JSON.stringify(B);
  agregatsPortefeuille([B], kpisDe); assert.equal(JSON.stringify(B), avant);
  const B2 = etude("B", "150");
  assert.equal(agregatsPortefeuille([B2], kpisDe).nbBloques, 0);
});
