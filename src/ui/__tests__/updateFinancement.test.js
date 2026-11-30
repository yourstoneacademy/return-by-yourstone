import { test } from "node:test";
import assert from "node:assert/strict";
import { performAddFinancement, performUpdateFinancement, performRemoveFinancement, performCreateStudy } from "../studyActions.js";
import { toLegacyEntry } from "../../application/index.js";
import { createApplication } from "../../application/index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";
import { computeAllYears } from "../../engine/index.js";

function buildApp(seedBiens) {
  const storage = createInMemoryStorage(seedBiens ? { sl_biens_v1: JSON.stringify(seedBiens) } : undefined);
  const etudeRepository = createEtudeRepository(storage);
  const application = createApplication({ etudeRepository });
  return { application, storage, etudeRepository };
}

const initPret = (num = 1) => ({
  id: Date.now() + num,
  label: `Prêt ${num}`,
  montant_emprunt: "", duree_emprunt: "", taux_emprunt: "",
  taux_adi: "", frais_caution: "", frais_dossier: "",
});

// ── A. Mapping financement legacy -> Domain ─────────────────────────────────
test("A. un financement ajouté est correctement traduit vers le Domain (id, label, tous les champs)", () => {
  const { application } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  const pret = { id: 12345, label: "Prêt 1", montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0.3", frais_caution: "1200", frais_dossier: "500" };

  const { etude: updated } = performAddFinancement(application, etude.id, pret);

  const f = updated.investissement.financements[0];
  assert.equal(f.id, 12345);
  assert.equal(f.libelle, "Prêt 1");
  assert.equal(f.montantInitial, "150000");
  assert.equal(f.duree, "20");
  assert.equal(f.taux, "3.5");
  assert.equal(f.adi, "0.3");
  assert.equal(f.fraisGarantie, "1200");
  assert.equal(f.fraisDossier, "500");
});

// ── B. Mapping Domain -> legacy ──────────────────────────────────────────────
test("B. round trip vers le storage legacy préserve la forme exacte pret.*", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  const pret = { id: 12345, label: "Prêt 1", montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0.3", frais_caution: "1200", frais_dossier: "500" };

  performAddFinancement(application, etude.id, pret);

  const raw = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.deepEqual(raw.bien.prets[0], pret);
});

// ── C. Ajout ──────────────────────────────────────────────────────────────────
test("C. addFinancement ajoute à la fin du tableau (ordre legacy préservé)", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performAddFinancement(application, etude.id, initPret(1));
  performAddFinancement(application, etude.id, initPret(2));

  const raw = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.equal(raw.bien.prets.length, 2);
  assert.equal(raw.bien.prets[0].label, "Prêt 1");
  assert.equal(raw.bien.prets[1].label, "Prêt 2");
});

// ── D. Modification ───────────────────────────────────────────────────────────
test("D. updateFinancement modifie uniquement le financement ciblé par id", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  const p1 = initPret(1), p2 = { ...initPret(2), id: initPret(1).id + 1 };
  performAddFinancement(application, etude.id, p1);
  performAddFinancement(application, etude.id, p2);

  performUpdateFinancement(application, etude.id, p1.id, { ...p1, montant_emprunt: "150000" });

  const raw = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.equal(raw.bien.prets.find((p) => p.id === p1.id).montant_emprunt, "150000");
  assert.equal(raw.bien.prets.find((p) => p.id === p2.id).montant_emprunt, "");
});

// ── E. Suppression ────────────────────────────────────────────────────────────
test("E. removeFinancement retire uniquement le financement ciblé, aucune réindexation", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  const p1 = { ...initPret(1), id: 1 }, p2 = { ...initPret(2), id: 2 }, p3 = { ...initPret(3), id: 3 };
  performAddFinancement(application, etude.id, p1);
  performAddFinancement(application, etude.id, p2);
  performAddFinancement(application, etude.id, p3);

  performRemoveFinancement(application, etude.id, 2);

  const raw = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.deepEqual(raw.bien.prets.map((p) => p.id), [1, 3]);
});

// ── F. Plusieurs financements ────────────────────────────────────────────────
test("F. plusieurs financements coexistent correctement (multi-financements)", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  [1, 2, 3].forEach((n) => performAddFinancement(application, etude.id, { ...initPret(n), id: n }));
  const raw = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.equal(raw.bien.prets.length, 3);
});

// ── G. Financement inexistant ────────────────────────────────────────────────
test("G. updateFinancement sur un id inexistant lève explicitement (pas de comportement legacy silencieux à reproduire)", () => {
  const { application } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  assert.throws(() => performUpdateFinancement(application, etude.id, "inexistant", {}), /introuvable/);
});

test("G. removeFinancement sur un id inexistant ne modifie rien (reproduit le no-op legacy de removePret hors bornes)", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performAddFinancement(application, etude.id, { ...initPret(1), id: 1 });
  performRemoveFinancement(application, etude.id, "inexistant");
  const raw = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.equal(raw.bien.prets.length, 1);
});

// ── H. Conservation des autres financements ─────────────────────────────────
test("H. modifier un financement ne touche pas les autres champs de l'étude", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "T3 Toulouse", annee_achat: "2022", annee_exploitation: "2022" });
  performAddFinancement(application, etude.id, initPret(1));
  const before = JSON.parse(storage.getItem("sl_biens_v1"))[0];

  performUpdateFinancement(application, etude.id, before.bien.prets[0].id, { ...before.bien.prets[0], montant_emprunt: "100000" });

  const after = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.equal(after.bien.nom, before.bien.nom);
  assert.equal(after.bien.annee_achat, before.bien.annee_achat);
  assert.deepEqual(after.hypotheses, before.hypotheses);
  assert.deepEqual(after.annees, before.annees);
});

// ── I. Conservation de l'id (Étude) ──────────────────────────────────────────
test("I. l'id de l'Étude ne change jamais suite à une opération financement", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performAddFinancement(application, etude.id, initPret(1));
  assert.equal(JSON.parse(storage.getItem("sl_biens_v1"))[0].id, etude.id);
});

// ── J. Conservation des champs inconnus ─────────────────────────────────────
test("J. un champ inconnu sur un financement existant survit à une mise à jour du tableau", () => {
  const seed = [{
    id: "abc123", mode: "analyse",
    bien: { nom: "X", adresse: "", surface: "", type_bien: "T1", annee_achat: "2022", annee_exploitation: "2022", prix_achat: "", frais_notaire: "", travaux_acquisition: "", valeur_venale_acquisition: "", valeur_mobilier: "", frais_agence: "",
      prets: [{ id: 1, label: "Prêt 1", montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0.3", frais_caution: "1200", frais_dossier: "500", assureur: "MonAssurance" }],
      duree_amortissement: 25 },
    annees: {}, hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
    createdAt: "2026-01-01T00:00:00.000Z",
  }];
  const { application, storage } = buildApp(seed);
  performAddFinancement(application, "abc123", { ...initPret(2), id: 2 });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.equal(raw.bien.prets.find((p) => p.id === 1).assureur, "MonAssurance");
});

// ── K. Valeur 0 ───────────────────────────────────────────────────────────────
test("K. une valeur 0 sur un champ de financement reste 0", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performAddFinancement(application, etude.id, { ...initPret(1), taux_adi: 0 });
  assert.equal(JSON.parse(storage.getItem("sl_biens_v1"))[0].bien.prets[0].taux_adi, 0);
});

// ── L. Chaîne vide ────────────────────────────────────────────────────────────
test("L. une chaîne vide sur un champ de financement reste '' distincte de 0", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performAddFinancement(application, etude.id, initPret(1)); // montant_emprunt: ""
  const raw = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.equal(raw.bien.prets[0].montant_emprunt, "");
  assert.notEqual(raw.bien.prets[0].montant_emprunt, 0);
});

// ── M. missing != zero ───────────────────────────────────────────────────────
test("M. un champ non renseigné à la création reste vide, jamais 0", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performAddFinancement(application, etude.id, initPret(1));
  const raw = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.equal(raw.bien.prets[0].frais_dossier, "");
});

// ── N. Projection ─────────────────────────────────────────────────────────────
test("N. fonctionne sur une Étude Projection", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "simulation" });
  performAddFinancement(application, etude.id, initPret(1));
  const raw = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.equal(raw.mode, "simulation");
  assert.equal(raw.bien.prets.length, 1);
});

// ── O. Rétrospectif ───────────────────────────────────────────────────────────
test("O. fonctionne sur une Étude Rétrospective", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  performAddFinancement(application, etude.id, initPret(1));
  const raw = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.equal(raw.mode, "analyse");
  assert.equal(raw.bien.prets.length, 1);
});

// ── P. Persistence réelle ────────────────────────────────────────────────────
test("P. reload/relecture via une nouvelle instance de repository — financement conservé", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performAddFinancement(application, etude.id, { ...initPret(1), montant_emprunt: "150000" });

  const repoApresReload = createEtudeRepository(storage);
  const relu = repoApresReload.get(etude.id);
  assert.equal(relu.investissement.financements[0].montantInitial, "150000");
});

// ── Q. Exactement une écriture ───────────────────────────────────────────────
test("Q. performAddFinancement écrit sl_biens_v1 exactement une fois", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  let writeCount = 0;
  const originalSetItem = storage.setItem.bind(storage);
  storage.setItem = (key, value) => { if (key === "sl_biens_v1") writeCount += 1; return originalSetItem(key, value); };
  performAddFinancement(application, etude.id, initPret(1));
  assert.equal(writeCount, 1);
});

test("Q. performUpdateFinancement écrit sl_biens_v1 exactement une fois", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  const { etude: withPret } = performAddFinancement(application, etude.id, initPret(1));
  const pretId = withPret.investissement.financements[0].id;
  let writeCount = 0;
  const originalSetItem = storage.setItem.bind(storage);
  storage.setItem = (key, value) => { if (key === "sl_biens_v1") writeCount += 1; return originalSetItem(key, value); };
  performUpdateFinancement(application, etude.id, pretId, { montant_emprunt: "100000" });
  assert.equal(writeCount, 1);
});

test("Q. performRemoveFinancement écrit sl_biens_v1 exactement une fois", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  const { etude: withPret } = performAddFinancement(application, etude.id, initPret(1));
  const pretId = withPret.investissement.financements[0].id;
  let writeCount = 0;
  const originalSetItem = storage.setItem.bind(storage);
  storage.setItem = (key, value) => { if (key === "sl_biens_v1") writeCount += 1; return originalSetItem(key, value); };
  performRemoveFinancement(application, etude.id, pretId);
  assert.equal(writeCount, 1);
});

// ── R. Non-régression E/F/G/H/I ──────────────────────────────────────────────
test("R. non-régression : création/suppression d'étude (R-002.E) toujours fonctionnelles", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  application.removeStudy(etude.id);
  assert.equal(JSON.parse(storage.getItem("sl_biens_v1")).length, 0);
});

// ── Isolation entre études ────────────────────────────────────────────────────
test("isolation : mutation des financements d'une Étude A ne modifie pas une Étude B", () => {
  const { application, storage } = buildApp();
  const { etude: a } = performCreateStudy(application, { nom: "Étude A" });
  const { etude: b } = performCreateStudy(application, { nom: "Étude B" });
  performAddFinancement(application, b.id, { ...initPret(1), montant_emprunt: "50000" });

  performAddFinancement(application, a.id, { ...initPret(2), montant_emprunt: "150000" });

  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw.find((e) => e.id === a.id).bien.prets.length, 1);
  assert.equal(raw.find((e) => e.id === b.id).bien.prets.length, 1);
  assert.equal(raw.find((e) => e.id === b.id).bien.prets[0].montant_emprunt, "50000");
});

// ── Mission 16 : non-régression Financial Engine ────────────────────────────
test("Mission 16 — computeAllYears produit des résultats identiques que le financement vienne du flux migré ou d'une construction legacy directe", () => {
  const { application } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse", annee_achat: "2022", annee_exploitation: "2022" });
  performAddFinancement(application, etude.id, { id: 1, label: "Prêt 1", montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0.3", frais_caution: "1200", frais_dossier: "500" });

  const relu = application.getStudy(etude.id);
  const legacyEntry = toLegacyEntry(relu);

  const bienLegacyDirect = {
    nom: "X", type_bien: "T1", annee_achat: "2022", annee_exploitation: "2022",
    prix_achat: "", frais_notaire: "", travaux_acquisition: "", valeur_venale_acquisition: "", duree_amortissement: 25,
    prets: [{ id: 1, label: "Prêt 1", montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0.3", frais_caution: "1200", frais_dossier: "500" }],
  };
  const hypotheses = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };

  const resultsViaMigration = computeAllYears(legacyEntry.bien, {}, hypotheses);
  const resultsDirect = computeAllYears(bienLegacyDirect, {}, hypotheses);
  assert.deepEqual(resultsViaMigration, resultsDirect);
});
