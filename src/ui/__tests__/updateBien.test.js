import { test } from "node:test";
import assert from "node:assert/strict";
import { translateBienFieldsPatch, performUpdateBienChamp, performCreateStudy } from "../studyActions.js";
import { createApplication } from "../../application/index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";

function buildApp(seedBiens) {
  const storage = createInMemoryStorage(seedBiens ? { sl_biens_v1: JSON.stringify(seedBiens) } : undefined);
  const etudeRepository = createEtudeRepository(storage);
  const application = createApplication({ etudeRepository });
  return { application, storage, etudeRepository };
}

// ── A. Mapping legacy -> Domain ─────────────────────────────────────────────
test("A. translateBienFieldsPatch — champs Bien (nom/adresse/type_bien/surface)", () => {
  const { concept, domainPatch } = translateBienFieldsPatch({ nom: "T3 Toulouse", adresse: "12 rue X", type_bien: "T3", surface: "62" });
  assert.equal(concept, "bien");
  assert.deepEqual(domainPatch, { nom: "T3 Toulouse", adresse: "12 rue X", type: "T3", surface: "62" });
});

test("A. translateBienFieldsPatch — champs Trajectoire (annee_achat/annee_exploitation)", () => {
  const { concept, domainPatch } = translateBienFieldsPatch({ annee_achat: "2022", annee_exploitation: "2023" });
  assert.equal(concept, "trajectoire");
  assert.deepEqual(domainPatch, { anneeAchat: "2022", anneeExploitation: "2023" });
});

test("A. translateBienFieldsPatch — champs Acquisition (6 champs)", () => {
  const { concept, domainPatch } = translateBienFieldsPatch({
    prix_achat: "185000", frais_notaire: "14800", travaux_acquisition: "8000",
    valeur_venale_acquisition: "190000", valeur_mobilier: "3000", frais_agence: "5000",
  });
  assert.equal(concept, "acquisition");
  assert.deepEqual(domainPatch, {
    prixAchat: "185000", fraisNotaire: "14800", travauxAcquisition: "8000",
    valeurVenaleAcquisition: "190000", valeurMobilier: "3000", fraisAgence: "5000",
  });
});

test("A. translateBienFieldsPatch — champ Fiscalite (duree_amortissement)", () => {
  const { concept, domainPatch } = translateBienFieldsPatch({ duree_amortissement: "20" });
  assert.equal(concept, "fiscalite");
  assert.deepEqual(domainPatch, { dureeAmortissement: "20" });
});

test("A. translateBienFieldsPatch — champ inconnu (ex. 'prets') lève explicitement, jamais absorbé", () => {
  assert.throws(() => translateBienFieldsPatch({ prets: [] }), /non cartographié/);
});

test("A. translateBienFieldsPatch — champs de concepts différents en un seul appel lève explicitement", () => {
  assert.throws(() => translateBienFieldsPatch({ nom: "X", prix_achat: "100000" }), /plusieurs concepts Domain/);
});

test("A. translateBienFieldsPatch — objet vide -> concept null, patch vide", () => {
  assert.deepEqual(translateBienFieldsPatch({}), { concept: null, domainPatch: {} });
});

// ── B. Mapping Domain -> legacy / compatibilité ─────────────────────────────
test("B. performUpdateBienChamp (bien) — round trip vers le storage legacy", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performUpdateBienChamp(application, etude.id, { nom: "T3 Toulouse", type_bien: "T3" });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].bien.nom, "T3 Toulouse");
  assert.equal(raw[0].bien.type_bien, "T3");
});

test("B. performUpdateBienChamp (trajectoire) — écrit bien.annee_achat/annee_exploitation dans le storage legacy", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performUpdateBienChamp(application, etude.id, { annee_achat: "2020", annee_exploitation: "2021" });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].bien.annee_achat, "2020");
  assert.equal(raw[0].bien.annee_exploitation, "2021");
});

test("B. performUpdateBienChamp (acquisition) — round trip", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performUpdateBienChamp(application, etude.id, { prix_achat: "185000", frais_notaire: "14800" });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].bien.prix_achat, "185000");
  assert.equal(raw[0].bien.frais_notaire, "14800");
});

test("B. performUpdateBienChamp (fiscalite) — round trip", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performUpdateBienChamp(application, etude.id, { duree_amortissement: "20" });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].bien.duree_amortissement, "20");
});

// ── C. Conservation des champs non concernés ────────────────────────────────
test("C. modifier nom/adresse ne touche pas acquisition/fiscalite/prets/hypotheses/annees", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "T3 Toulouse", type_bien: "T3", annee_achat: "2022", annee_exploitation: "2022" });
  performUpdateBienChamp(application, etude.id, { prix_achat: "185000" });
  const before = JSON.parse(storage.getItem("sl_biens_v1"))[0];

  performUpdateBienChamp(application, etude.id, { nom: "Nouveau nom" });

  const after = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.equal(after.bien.prix_achat, "185000"); // acquisition non touchée
  assert.equal(after.bien.duree_amortissement, before.bien.duree_amortissement);
  assert.deepEqual(after.bien.prets, before.bien.prets);
  assert.deepEqual(after.hypotheses, before.hypotheses);
  assert.deepEqual(after.annees, before.annees);
});

test("C. un champ inconnu déjà présent sur bien survit à une mise à jour (garanti par le Repository, R-002.D)", () => {
  const seed = [{
    id: "abc123", mode: "analyse",
    bien: { nom: "X", note_perso: "vue dégagée", adresse: "", surface: "", type_bien: "T1", annee_achat: "2022", annee_exploitation: "2022", prix_achat: "", frais_notaire: "", travaux_acquisition: "", valeur_venale_acquisition: "", valeur_mobilier: "", frais_agence: "", prets: [], duree_amortissement: 25 },
    annees: {}, hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
    createdAt: "2026-01-01T00:00:00.000Z",
  }];
  const { application, storage } = buildApp(seed);
  performUpdateBienChamp(application, "abc123", { nom: "Nouveau nom" });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].bien.note_perso, "vue dégagée");
});

// ── D. 0 et chaîne vide ──────────────────────────────────────────────────────
test("D. une valeur 0 explicite reste 0", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performUpdateBienChamp(application, etude.id, { duree_amortissement: 0 });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].bien.duree_amortissement, 0);
});

test("D. une chaîne vide reste '' distincte de 0", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performUpdateBienChamp(application, etude.id, { adresse: "" });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].bien.adresse, "");
  assert.notEqual(raw[0].bien.adresse, 0);
});

// ── E. missing != zero ──────────────────────────────────────────────────────
test("E. valeur absente non transformée en 0 (champ non touché reste tel quel)", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" }); // prix_achat="" par défaut
  performUpdateBienChamp(application, etude.id, { nom: "Y" });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].bien.prix_achat, "");
});

// ── F. conservation de l'id ──────────────────────────────────────────────────
test("F. l'id de l'Étude ne change jamais", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performUpdateBienChamp(application, etude.id, { nom: "Y" });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].id, etude.id);
});

// ── G/H/I. conservation du mode / Projection / Rétrospectif ────────────────
test("G. mode rétrospectif conservé après modification Bien", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  performUpdateBienChamp(application, etude.id, { nom: "Y" });
  assert.equal(JSON.parse(storage.getItem("sl_biens_v1"))[0].mode, "analyse");
});

test("H. fonctionne sur une Étude Projection (Bien/Acquisition/Fiscalite ne sont pas mode-gardés)", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "simulation" });
  performUpdateBienChamp(application, etude.id, { prix_achat: "160000" });
  performUpdateBienChamp(application, etude.id, { duree_amortissement: "20" });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.equal(raw.mode, "simulation");
  assert.equal(raw.bien.prix_achat, "160000");
  assert.equal(raw.bien.duree_amortissement, "20");
});

test("I. fonctionne sur une Étude Rétrospective", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X", mode: "analyse" });
  performUpdateBienChamp(application, etude.id, { prix_achat: "185000" });
  assert.equal(JSON.parse(storage.getItem("sl_biens_v1"))[0].bien.prix_achat, "185000");
});

// ── J. Persistence réelle ────────────────────────────────────────────────────
test("J. le chemin réel atteint le storage brut, indépendamment de l'Application/Repository", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performUpdateBienChamp(application, etude.id, { nom: "T3 Toulouse" });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw[0].bien.nom, "T3 Toulouse");
});

test("J. reload/relecture via une nouvelle instance de repository — valeurs conservées", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performUpdateBienChamp(application, etude.id, { nom: "T3 Toulouse" });
  performUpdateBienChamp(application, etude.id, { prix_achat: "185000" });
  const repoApresReload = createEtudeRepository(storage);
  const relu = repoApresReload.get(etude.id);
  assert.equal(relu.investissement.bien.nom, "T3 Toulouse");
  assert.equal(relu.investissement.acquisition.prixAchat, "185000");
});

// ── K. Exactement une écriture ──────────────────────────────────────────────
test("K. performUpdateBienChamp écrit sl_biens_v1 exactement une fois", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  let writeCount = 0;
  const originalSetItem = storage.setItem.bind(storage);
  storage.setItem = (key, value) => { if (key === "sl_biens_v1") writeCount += 1; return originalSetItem(key, value); };

  performUpdateBienChamp(application, etude.id, { nom: "T3 Toulouse" });

  assert.equal(writeCount, 1);
});

// ── M. Financements : volontairement non migrés ce sprint ─────────────────
test("M. translateBienFieldsPatch rejette explicitement 'prets' — les financements restent hors de ce flux", () => {
  assert.throws(() => translateBienFieldsPatch({ prets: [{ id: 1 }] }), /non cartographié/);
});

// ── N. Acquisition — règle couplée prix_achat/valeur_venale_acquisition ────
test("N. la règle couplée prix_achat/valeur_venale (déjà gérée côté TabBien) est fidèlement transmise si les deux champs changent ensemble", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  // Reproduit exactement ce que fait le handler TabBien quand valeur_venale suit le prix :
  performUpdateBienChamp(application, etude.id, { prix_achat: "200000", valeur_venale_acquisition: "200000" });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.equal(raw.bien.prix_achat, "200000");
  assert.equal(raw.bien.valeur_venale_acquisition, "200000");
});

test("N. si seul prix_achat change (valeur_venale personnalisée non suivie), seul prix_achat est transmis", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  performUpdateBienChamp(application, etude.id, { valeur_venale_acquisition: "250000" }); // personnalisée
  performUpdateBienChamp(application, etude.id, { prix_achat: "200000" }); // ne suit plus, TabBien n'envoie que ce champ
  const raw = JSON.parse(storage.getItem("sl_biens_v1"))[0];
  assert.equal(raw.bien.prix_achat, "200000");
  assert.equal(raw.bien.valeur_venale_acquisition, "250000"); // inchangée
});

// ── O. Non-régression E/F/G/H ───────────────────────────────────────────────
test("O. non-régression : création/suppression d'étude (R-002.E) toujours fonctionnelles", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "X" });
  application.removeStudy(etude.id);
  assert.equal(JSON.parse(storage.getItem("sl_biens_v1")).length, 0);
});
