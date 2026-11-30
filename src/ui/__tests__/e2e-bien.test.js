import { test } from "node:test";
import assert from "node:assert/strict";
import { performCreateStudy, performUpdateBienChamp } from "../studyActions.js";
import { createApplication } from "../../application/index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";

test("E2E R-002.I — cycle de vie complet d'édition du Bien via le vrai chemin Application -> Repository -> adapter", () => {
  const browserStorage = createInMemoryStorage();
  let application = createApplication({ etudeRepository: createEtudeRepository(browserStorage) });

  // 1. Créer une étude
  const { etude } = performCreateStudy(application, { nom: "Nouvelle étude", type_bien: "T1", mode: "analyse" });

  // 2. Onglet Bien — identité (comme TabBien.set("nom")/set("adresse")/...)
  performUpdateBienChamp(application, etude.id, { nom: "T3 Toulouse Croix-de-Pierre" });
  performUpdateBienChamp(application, etude.id, { adresse: "12 rue des Fleurs, 31000 Toulouse" });
  performUpdateBienChamp(application, etude.id, { type_bien: "T3" });
  performUpdateBienChamp(application, etude.id, { surface: "62" });

  // 3. Onglet Bien — dates (Trajectoire)
  performUpdateBienChamp(application, etude.id, { annee_achat: "2022" });
  performUpdateBienChamp(application, etude.id, { annee_exploitation: "2022" });

  // 4. Onglet Bien — Acquisition, y compris la règle couplée prix/valeur vénale
  performUpdateBienChamp(application, etude.id, { prix_achat: "185000", valeur_venale_acquisition: "185000" });
  performUpdateBienChamp(application, etude.id, { frais_notaire: "14800" });
  performUpdateBienChamp(application, etude.id, { travaux_acquisition: "8000" });

  // 5. Onglet Régime Fiscal — durée d'amortissement
  performUpdateBienChamp(application, etude.id, { duree_amortissement: "20" });

  // 6. Vérifier la persistance immédiate (storage brut)
  let raw = JSON.parse(browserStorage.getItem("sl_biens_v1"))[0];
  assert.equal(raw.bien.nom, "T3 Toulouse Croix-de-Pierre");
  assert.equal(raw.bien.adresse, "12 rue des Fleurs, 31000 Toulouse");
  assert.equal(raw.bien.type_bien, "T3");
  assert.equal(raw.bien.surface, "62");
  assert.equal(raw.bien.annee_achat, "2022");
  assert.equal(raw.bien.annee_exploitation, "2022");
  assert.equal(raw.bien.prix_achat, "185000");
  assert.equal(raw.bien.valeur_venale_acquisition, "185000");
  assert.equal(raw.bien.frais_notaire, "14800");
  assert.equal(raw.bien.travaux_acquisition, "8000");
  assert.equal(raw.bien.duree_amortissement, "20");

  // 7. Recharger (nouvelle instance, simule un rechargement de page)
  application = createApplication({ etudeRepository: createEtudeRepository(browserStorage) });
  let relu = application.getStudy(etude.id);

  // 8. Vérifier que tout est retrouvé correctement, dans le Domain
  assert.equal(relu.investissement.bien.nom, "T3 Toulouse Croix-de-Pierre");
  assert.equal(relu.investissement.bien.type, "T3");
  assert.equal(relu.trajectoire.anneeAchat, "2022");
  assert.equal(relu.trajectoire.anneeExploitation, "2022");
  assert.equal(relu.investissement.acquisition.prixAchat, "185000");
  assert.equal(relu.investissement.acquisition.fraisNotaire, "14800");
  assert.equal(relu.investissement.fiscalite.dureeAmortissement, "20");

  // 9. Modifier encore une fois après rechargement — vérifie que le flux reste fonctionnel dans la durée
  performUpdateBienChamp(application, etude.id, { nom: "Nom mis à jour après reload" });
  raw = JSON.parse(browserStorage.getItem("sl_biens_v1"))[0];
  assert.equal(raw.bien.nom, "Nom mis à jour après reload");
  // Les autres champs restent intacts
  assert.equal(raw.bien.prix_achat, "185000");
  assert.equal(raw.bien.duree_amortissement, "20");

  // 10. Mode toujours rétrospectif, jamais converti
  assert.equal(raw.mode, "analyse");

  // 11. Financements (prets) restent gérés par l'ancien chemin — hors périmètre
  // de ce flux migré, mais ne doivent pas avoir été perdus/altérés par les
  // opérations ci-dessus (tableau vide par défaut, jamais touché).
  assert.deepEqual(raw.bien.prets, []);
});

test("E2E — isolation entre deux études pendant un cycle d'édition Bien", () => {
  const browserStorage = createInMemoryStorage();
  const application = createApplication({ etudeRepository: createEtudeRepository(browserStorage) });

  const { etude: a } = performCreateStudy(application, { nom: "Étude A" });
  const { etude: b } = performCreateStudy(application, { nom: "Étude B" });

  performUpdateBienChamp(application, a.id, { prix_achat: "100000" });
  performUpdateBienChamp(application, b.id, { prix_achat: "200000" });
  performUpdateBienChamp(application, a.id, { duree_amortissement: "15" });

  const raw = JSON.parse(browserStorage.getItem("sl_biens_v1"));
  const entryA = raw.find((e) => e.id === a.id);
  const entryB = raw.find((e) => e.id === b.id);

  assert.equal(entryA.bien.prix_achat, "100000");
  assert.equal(entryA.bien.duree_amortissement, "15");
  assert.equal(entryB.bien.prix_achat, "200000");
  assert.equal(entryB.bien.duree_amortissement, 25); // valeur par défaut, jamais touchée
});
