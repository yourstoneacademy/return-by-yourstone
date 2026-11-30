import { test } from "node:test";
import assert from "node:assert/strict";
import { performCreateStudy, performAddFinancement, performUpdateFinancement, performRemoveFinancement } from "../studyActions.js";
import { createApplication } from "../../application/index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";

const initPret = (num = 1) => ({
  id: Date.now() + num,
  label: `Prêt ${num}`,
  montant_emprunt: "", duree_emprunt: "", taux_emprunt: "",
  taux_adi: "", frais_caution: "", frais_dossier: "",
});

test("E2E R-002.J — cycle de vie complet des financements via le vrai chemin Application -> Repository -> adapter", () => {
  const browserStorage = createInMemoryStorage();
  let application = createApplication({ etudeRepository: createEtudeRepository(browserStorage) });
  let writeCount = 0;
  const originalSetItem = browserStorage.setItem.bind(browserStorage);
  const countedSetItem = (k, v) => { if (k === "sl_biens_v1") writeCount += 1; return originalSetItem(k, v); };
  browserStorage.setItem = countedSetItem;

  // 1. Créer une étude
  const { etude } = performCreateStudy(application, { nom: "T3 Toulouse", type_bien: "T3", mode: "analyse", annee_achat: "2022", annee_exploitation: "2022" });

  // 2. Ajouter un premier financement (comme addPret)
  writeCount = 0;
  const pret1 = { ...initPret(1), montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3.5" };
  performAddFinancement(application, etude.id, pret1);
  assert.equal(writeCount, 1, "ajout : une seule écriture");

  // 3. Recharger
  application = createApplication({ etudeRepository: createEtudeRepository(browserStorage) });
  let relu = application.getStudy(etude.id);
  assert.equal(relu.investissement.financements.length, 1);
  assert.equal(relu.investissement.financements[0].montantInitial, "150000");
  const pret1Id = relu.investissement.financements[0].id;
  assert.equal(pret1Id, pret1.id, "id conservé après rechargement");

  // 4. Modifier le premier financement
  browserStorage.setItem = countedSetItem;
  writeCount = 0;
  performUpdateFinancement(application, etude.id, pret1Id, { ...pret1, taux_emprunt: "3.8" });
  assert.equal(writeCount, 1, "modification : une seule écriture");

  // 5. Recharger
  application = createApplication({ etudeRepository: createEtudeRepository(browserStorage) });
  relu = application.getStudy(etude.id);
  assert.equal(relu.investissement.financements[0].taux, "3.8");
  assert.equal(relu.investissement.financements[0].montantInitial, "150000"); // autre champ conservé

  // 6. Ajouter un second financement
  const pret2 = { ...initPret(2), montant_emprunt: "8000", duree_emprunt: "5", taux_emprunt: "4" };
  performAddFinancement(application, etude.id, pret2);

  // 7. Vérifier la persistance immédiate (storage brut)
  let raw = JSON.parse(browserStorage.getItem("sl_biens_v1"))[0];
  assert.equal(raw.bien.prets.length, 2);
  assert.equal(raw.bien.prets[0].taux_emprunt, "3.8");
  assert.equal(raw.bien.prets[1].montant_emprunt, "8000");

  // 8. Supprimer le premier financement
  browserStorage.setItem = countedSetItem;
  writeCount = 0;
  performRemoveFinancement(application, etude.id, pret1Id);
  assert.equal(writeCount, 1, "suppression : une seule écriture");

  // 9. Recharger
  application = createApplication({ etudeRepository: createEtudeRepository(browserStorage) });
  relu = application.getStudy(etude.id);

  // 10. Vérification finale
  assert.equal(relu.investissement.financements.length, 1);
  assert.equal(relu.investissement.financements[0].montantInitial, "8000"); // le second reste intact
  assert.notEqual(relu.investissement.financements[0].id, pret1Id);

  // Les autres données de l'étude restent intactes
  assert.equal(relu.investissement.bien.nom, "T3 Toulouse");
  assert.equal(relu.mode, "retrospective");
});

test("E2E — isolation entre deux études pendant un cycle complet de financements", () => {
  const browserStorage = createInMemoryStorage();
  const application = createApplication({ etudeRepository: createEtudeRepository(browserStorage) });

  const { etude: a } = performCreateStudy(application, { nom: "Étude A" });
  const { etude: b } = performCreateStudy(application, { nom: "Étude B" });

  performAddFinancement(application, a.id, { ...initPret(1), montant_emprunt: "100000" });
  performAddFinancement(application, b.id, { ...initPret(2), montant_emprunt: "200000" });

  const reluA = application.getStudy(a.id);
  performRemoveFinancement(application, b.id, reluA.investissement.financements[0].id); // id d'A, absent de B -> no-op

  const rawA = JSON.parse(browserStorage.getItem("sl_biens_v1")).find((e) => e.id === a.id);
  const rawB = JSON.parse(browserStorage.getItem("sl_biens_v1")).find((e) => e.id === b.id);
  assert.equal(rawA.bien.prets.length, 1);
  assert.equal(rawB.bien.prets.length, 1); // inchangé, l'id ciblé n'existait pas dans B
});
