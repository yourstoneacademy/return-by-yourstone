import { test } from "node:test";
import assert from "node:assert/strict";
import { performSetPeriode, performRemovePeriode, performCreateStudy } from "../studyActions.js";
import { createApplication } from "../../application/index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";

function buildApp(seedBiens) {
  const storage = createInMemoryStorage(seedBiens ? { sl_biens_v1: JSON.stringify(seedBiens) } : undefined);
  const etudeRepository = createEtudeRepository(storage);
  const application = createApplication({ etudeRepository });
  return { application, storage, etudeRepository };
}

const initAnnee = () => ({
  loyers_hc: "", charges_encaissees: "", autres_produits: "",
  charges_copro: "", travaux: "", assurance_pno: "",
  honoraires_gerance: "", gli: "", taxe_fonciere: "",
  dotation_amortissement: "", interets_emprunt: "", adi: "", capital_rembourse_saisi: "",
  is: "",
});

// ── A. Mapping ──────────────────────────────────────────────────────────────
test("A. performSetPeriode — création : numéro correct, données initiales conservées", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "T3 Toulouse", mode: "analyse" });

  const donnees = initAnnee();
  performSetPeriode(application, etude.id, 1, donnees);

  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.deepEqual(raw[0].annees["1"], donnees);
});

test("A. performSetPeriode — 0 conservé, \"\" conservé, absence non transformée en 0", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });

  performSetPeriode(application, etude.id, 1, { ...initAnnee(), loyers_hc: "9600", capital_rembourse_saisi: 0, autres_produits: "" });

  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].annees["1"].capital_rembourse_saisi, 0);
  assert.equal(raw[0].annees["1"].autres_produits, "");
  assert.notEqual(raw[0].annees["1"].autres_produits, 0);
});

test("A. performSetPeriode — mise à jour d'un champ conserve les autres champs de la même année", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  performSetPeriode(application, etude.id, 1, { ...initAnnee(), loyers_hc: "9600", charges_copro: "800" });

  performSetPeriode(application, etude.id, 1, { ...initAnnee(), loyers_hc: "9600", charges_copro: "800", travaux: "1200" });

  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].annees["1"].loyers_hc, "9600");
  assert.equal(raw[0].annees["1"].charges_copro, "800");
  assert.equal(raw[0].annees["1"].travaux, "1200");
});

// ── B. Multi-années ──────────────────────────────────────────────────────────
test("B. An.1 + An.2 + An.3 coexistent, modification d'An.2 ne touche pas An.1/An.3", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  performSetPeriode(application, etude.id, 1, { ...initAnnee(), loyers_hc: "9000" });
  performSetPeriode(application, etude.id, 2, { ...initAnnee(), loyers_hc: "9200" });
  performSetPeriode(application, etude.id, 3, { ...initAnnee(), loyers_hc: "9400" });

  performSetPeriode(application, etude.id, 2, { ...initAnnee(), loyers_hc: "9999" });

  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].annees["1"].loyers_hc, "9000");
  assert.equal(raw[0].annees["2"].loyers_hc, "9999");
  assert.equal(raw[0].annees["3"].loyers_hc, "9400");
});

test("B. ajout au numéro suivant (max+1)", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  performSetPeriode(application, etude.id, 1, initAnnee());
  performSetPeriode(application, etude.id, 2, initAnnee());
  const anneesSaisies = [1, 2];
  const next = anneesSaisies.length > 0 ? Math.max(...anneesSaisies) + 1 : 1;
  assert.equal(next, 3);
  performSetPeriode(application, etude.id, next, initAnnee());
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.deepEqual(Object.keys(raw[0].annees).map(Number).sort(), [1, 2, 3]);
});

// ── C. Copie ─────────────────────────────────────────────────────────────────
test("C. copie des champs fixes uniquement", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  const an1 = { ...initAnnee(), charges_copro: "800", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900", dotation_amortissement: "5200", loyers_hc: "9600" };
  performSetPeriode(application, etude.id, 1, an1);
  performSetPeriode(application, etude.id, 2, initAnnee());

  // Reproduit exactement BoutonCopierAnnee.handleCopy(CHAMPS_FIXES) : ne copie que les champs truthy
  const CHAMPS_FIXES = ["charges_copro", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere", "dotation_amortissement"];
  const patch = {};
  CHAMPS_FIXES.forEach((k) => { if (an1[k]) patch[k] = an1[k]; });
  const an2Avant = initAnnee();
  performSetPeriode(application, etude.id, 2, { ...an2Avant, ...patch });

  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].annees["2"].charges_copro, "800");
  assert.equal(raw[0].annees["2"].dotation_amortissement, "5200");
  assert.equal(raw[0].annees["2"].loyers_hc, ""); // champ variable, pas copié par "copier fixes"
});

test("C. champs exclus (interets_emprunt, adi) jamais copiés", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  const an1 = { ...initAnnee(), interets_emprunt: "5100", adi: "450" };
  performSetPeriode(application, etude.id, 1, an1);

  const CHAMPS_FIXES = ["charges_copro", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere", "dotation_amortissement"];
  const CHAMPS_VARIABLES = ["loyers_hc", "charges_encaissees", "autres_produits", "travaux"];
  const patch = {};
  [...CHAMPS_FIXES, ...CHAMPS_VARIABLES].forEach((k) => { if (an1[k]) patch[k] = an1[k]; });
  performSetPeriode(application, etude.id, 2, { ...initAnnee(), ...patch });

  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].annees["2"].interets_emprunt, "");
  assert.equal(raw[0].annees["2"].adi, "");
});

test("C. seule la période active (cible de la copie) est modifiée", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  performSetPeriode(application, etude.id, 1, { ...initAnnee(), charges_copro: "800" });
  performSetPeriode(application, etude.id, 2, initAnnee());
  const before1 = JSON.parse(storage.getItem("sl_biens_v1"))[0].annees["1"];

  performSetPeriode(application, etude.id, 2, { ...initAnnee(), charges_copro: "800" });

  const after1 = JSON.parse(storage.getItem("sl_biens_v1"))[0].annees["1"];
  assert.deepEqual(after1, before1);
});

// ── D. Suppression ───────────────────────────────────────────────────────────
test("D. période ciblée supprimée, autres inchangées, aucune réindexation", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  performSetPeriode(application, etude.id, 1, { ...initAnnee(), loyers_hc: "9000" });
  performSetPeriode(application, etude.id, 2, { ...initAnnee(), loyers_hc: "9200" });
  performSetPeriode(application, etude.id, 4, { ...initAnnee(), loyers_hc: "9400" });

  performRemovePeriode(application, etude.id, 2);

  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.deepEqual(Object.keys(raw[0].annees).map(Number).sort(), [1, 4]); // pas [1,2] : 4 reste 4
  assert.equal(raw[0].annees["1"].loyers_hc, "9000");
  assert.equal(raw[0].annees["4"].loyers_hc, "9400");
});

test("D. suppression de la dernière période restante -> plus aucune année", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  performSetPeriode(application, etude.id, 1, initAnnee());
  performRemovePeriode(application, etude.id, 1);
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.deepEqual(raw[0].annees, {});
});

// ── E. Persistence ───────────────────────────────────────────────────────────
test("E. reload/relecture après mutation — valeurs conservées", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  performSetPeriode(application, etude.id, 1, { ...initAnnee(), loyers_hc: "9600" });

  const repoApresReload = createEtudeRepository(storage);
  const relu = repoApresReload.get(etude.id);
  assert.equal(relu.observedData.periodes[0].donnees.loyers_hc, "9600");
});

// ── F. Une seule écriture ────────────────────────────────────────────────────
test("F. performSetPeriode écrit sl_biens_v1 exactement une fois", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  let writeCount = 0;
  const originalSetItem = storage.setItem.bind(storage);
  storage.setItem = (key, value) => { if (key === "sl_biens_v1") writeCount += 1; return originalSetItem(key, value); };

  performSetPeriode(application, etude.id, 1, initAnnee());

  assert.equal(writeCount, 1);
});

test("F. performRemovePeriode écrit sl_biens_v1 exactement une fois", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  performSetPeriode(application, etude.id, 1, initAnnee());
  let writeCount = 0;
  const originalSetItem = storage.setItem.bind(storage);
  storage.setItem = (key, value) => { if (key === "sl_biens_v1") writeCount += 1; return originalSetItem(key, value); };

  performRemovePeriode(application, etude.id, 1);

  assert.equal(writeCount, 1);
});

// ── G. Isolation entre études ────────────────────────────────────────────────
test("G. mutation d'une Étude A ne modifie pas une Étude B", () => {
  const { application, storage } = buildApp();
  const { etude: a } = performCreateStudy(application, { nom: "Étude A", mode: "analyse" });
  const { etude: b } = performCreateStudy(application, { nom: "Étude B", mode: "analyse" });
  performSetPeriode(application, b.id, 1, { ...initAnnee(), loyers_hc: "5000" });

  performSetPeriode(application, a.id, 1, { ...initAnnee(), loyers_hc: "9600" });

  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw.find((e) => e.id === a.id).annees["1"].loyers_hc, "9600");
  assert.equal(raw.find((e) => e.id === b.id).annees["1"].loyers_hc, "5000");
});

// ── H. Non-régression (voir aussi npm test global) ──────────────────────────
test("H. non-régression : création/suppression d'étude (R-002.E) toujours fonctionnelles", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  application.removeStudy(etude.id);
  assert.equal(JSON.parse(storage.getItem("sl_biens_v1")).length, 0);
});

test("garde-fou de mode : performSetPeriode refuse sur une Étude projection", () => {
  const { application } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "simulation" });
  assert.throws(() => performSetPeriode(application, etude.id, 1, initAnnee()), /réservée aux Études en mode rétrospective/);
});
