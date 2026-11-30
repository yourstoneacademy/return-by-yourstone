// Sprint 25 — persistance et restauration du taux de revalorisation des charges (stockage brut, rechargement, études antérieures).
import { test } from "node:test";
import assert from "node:assert/strict";
import { performCreateStudy, performUpdateScenario } from "../studyActions.js";
import { createApplication, toLegacyEntry } from "../../application/index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";
import { computeSimulation } from "../../engine/index.js";

const appDe = (storage) => createApplication({ etudeRepository: createEtudeRepository(storage) });
const brut = (storage) => JSON.parse(storage.getItem("sl_biens_v1"));
const nouvelle = (a) => performCreateStudy(a, { nom: "P", type_bien: "T2", mode: "simulation", annee_achat: "2025", annee_exploitation: "2025", prix_achat: "100000" }).etude.id;

test("une NOUVELLE simulation démarre à 0 % de revalorisation des charges", () => {
  const s = createInMemoryStorage(); const a = appDe(s); const id = nouvelle(a);
  assert.equal(toLegacyEntry(a.getStudy(id)).simHypotheses.revalorisation_charges, "0");
});
test("saisie 2 % puis 0 % : stockée exactement (0 conservé, pas remplacé), relue après rechargement, recalculée", () => {
  const s = createInMemoryStorage(); const a = appDe(s); const id = nouvelle(a);
  const s0 = toLegacyEntry(a.getStudy(id)).simHypotheses;
  performUpdateScenario(a, id, { ...s0, loyer_initial: "600", charges_copro_initiales: "1000", revalorisation_charges: "2" });
  assert.equal(brut(s)[0].simHypotheses.revalorisation_charges, "2");
  let b = appDe(s); let e = toLegacyEntry(b.getStudy(id));
  assert.equal(e.simHypotheses.revalorisation_charges, "2");
  assert.ok(Math.abs(computeSimulation(e.bien, e.simHypotheses, e.hypotheses)[3].charges_exploit - 1040.4) < 1e-9);
  performUpdateScenario(b, id, { revalorisation_charges: "0" });
  assert.equal(brut(s)[0].simHypotheses.revalorisation_charges, "0");
  b = appDe(s); e = toLegacyEntry(b.getStudy(id));
  assert.equal(e.simHypotheses.revalorisation_charges, "0");
  assert.equal(computeSimulation(e.bien, e.simHypotheses, e.hypotheses)[3].charges_exploit, 1000);
});
test("décimale conservée telle que saisie ; champ vidé = retour au comportement historique (\"\")", () => {
  const s = createInMemoryStorage(); const a = appDe(s); const id = nouvelle(a);
  performUpdateScenario(a, id, { revalorisation_charges: "1.5" });
  assert.equal(brut(s)[0].simHypotheses.revalorisation_charges, "1.5");
  performUpdateScenario(a, id, { revalorisation_charges: "" });
  assert.equal(brut(s)[0].simHypotheses.revalorisation_charges, "");
});
test("étude antérieure (simHypotheses sans la clé) : chargée sans migration, clé \"\" = comportement historique, aucune écriture au chargement", () => {
  const s = createInMemoryStorage();
  const ancienne = { id: "OLD", mode: "simulation", createdAt: "2024-01-01T00:00:00.000Z", bien: { nom: "Ancienne", type_bien: "T2", prix_achat: "120000", annee_achat: "2021", annee_exploitation: "2022" }, annees: {},
    hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
    simHypotheses: { duree_projection: 5, loyer_initial: "600", revalorisation_loyer: 2, taux_vacance: 0, charges_pct_loyers: 30, travaux_annuels: "", dotation_amort: "", interets_annee1: "", capital_annee1: "", charges_copro_initiales: "1000", assurance_pno_initiale: "", honoraires_gerance_initiales: "", gli_initiales: "", taxe_fonciere_initiale: "" } };
  s.setItem("sl_biens_v1", JSON.stringify([ancienne]));
  const avant = s.getItem("sl_biens_v1");
  const a = appDe(s); const e = toLegacyEntry(a.getStudy("OLD"));
  assert.equal(e.simHypotheses.revalorisation_charges, "");
  assert.equal(s.getItem("sl_biens_v1"), avant);                                   // lecture seule
  assert.ok(Math.abs(computeSimulation(e.bien, e.simHypotheses, e.hypotheses)[3].charges_exploit - 1000 * 1.02 * 1.02) < 1e-9);   // postes au taux du loyer (2 %)
});
