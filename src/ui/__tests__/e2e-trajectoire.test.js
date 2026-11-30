import { test } from "node:test";
import assert from "node:assert/strict";
import { performCreateStudy, performSetPeriode, performRemovePeriode } from "../studyActions.js";
import { createApplication } from "../../application/index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";

const initAnnee = () => ({
  loyers_hc: "", charges_encaissees: "", autres_produits: "",
  charges_copro: "", travaux: "", assurance_pno: "",
  honoraires_gerance: "", gli: "", taxe_fonciere: "",
  dotation_amortissement: "", interets_emprunt: "", adi: "", capital_rembourse_saisi: "",
  is: "",
});

const CHAMPS_FIXES = ["charges_copro", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere", "dotation_amortissement"];
const CHAMPS_VARIABLES = ["loyers_hc", "charges_encaissees", "autres_produits", "travaux"];

test("E2E R-002.H — cycle de vie complet d'une Étude rétrospective via le vrai chemin Application -> Repository -> adapter", () => {
  // Simule le localStorage réel du navigateur, persistant tant que "l'onglet" reste ouvert.
  const browserStorage = createInMemoryStorage();
  let application = createApplication({ etudeRepository: createEtudeRepository(browserStorage) });

  // 1. Créer une étude rétrospective
  const { etude } = performCreateStudy(application, { nom: "T3 Toulouse Croix-de-Pierre", type_bien: "T3", mode: "analyse", annee_achat: "2022", annee_exploitation: "2022" });
  assert.equal(etude.mode, "retrospective");

  // 2. Ajouter An.1 (numéro suivant = 1, comme addAnnee sur une étude vide)
  performSetPeriode(application, etude.id, 1, initAnnee());

  // 3. Renseigner plusieurs champs d'An.1 (comme TabComptabilite.set, un champ à la fois)
  let an1 = initAnnee();
  an1 = { ...an1, loyers_hc: "9600" };
  performSetPeriode(application, etude.id, 1, an1);
  an1 = { ...an1, charges_copro: "800" };
  performSetPeriode(application, etude.id, 1, an1);
  an1 = { ...an1, dotation_amortissement: "5200" };
  performSetPeriode(application, etude.id, 1, an1);

  // 4. Ajouter An.2 (numéro suivant = max(1)+1 = 2, comme addAnnee)
  performSetPeriode(application, etude.id, 2, initAnnee());

  // 5. Modifier An.2
  let an2 = { ...initAnnee(), loyers_hc: "9800" };
  performSetPeriode(application, etude.id, 2, an2);

  // 6. Copier des champs fixes d'An.1 vers An.2 (comme BoutonCopierAnnee, filtre truthy préservé)
  const patch = {};
  [...CHAMPS_FIXES].forEach((k) => { if (an1[k]) patch[k] = an1[k]; });
  an2 = { ...an2, ...patch };
  performSetPeriode(application, etude.id, 2, an2);

  // 7. Vérifier la persistance immédiate (storage brut, indépendant de l'Application/Repository)
  let raw = JSON.parse(browserStorage.getItem("sl_biens_v1"));
  let entry = raw.find((e) => e.id === etude.id);
  assert.equal(entry.annees["1"].loyers_hc, "9600");
  assert.equal(entry.annees["1"].charges_copro, "800");
  assert.equal(entry.annees["2"].loyers_hc, "9800");
  assert.equal(entry.annees["2"].charges_copro, "800"); // copié depuis An.1
  assert.equal(entry.annees["2"].dotation_amortissement, "5200"); // copié depuis An.1
  assert.equal(entry.annees["2"].honoraires_gerance, ""); // pas dans An.1 (absent, jamais copié) — vide, pas "0"

  // 8. Recharger depuis Repository (nouvelle instance, simule un rechargement de page)
  application = createApplication({ etudeRepository: createEtudeRepository(browserStorage) });
  let relu = application.getStudy(etude.id);
  assert.equal(relu.observedData.periodes.length, 2);
  assert.equal(relu.observedData.periodes.find((p) => p.annee === 1).donnees.loyers_hc, "9600");
  assert.equal(relu.observedData.periodes.find((p) => p.annee === 2).donnees.charges_copro, "800");

  // 9. Supprimer An.2
  performRemovePeriode(application, etude.id, 2);

  // 10. Recharger à nouveau
  application = createApplication({ etudeRepository: createEtudeRepository(browserStorage) });
  relu = application.getStudy(etude.id);

  // 11. Vérifier qu'An.1 est intacte
  assert.equal(relu.observedData.periodes.length, 1);
  const an1Finale = relu.observedData.periodes.find((p) => p.annee === 1);
  assert.equal(an1Finale.donnees.loyers_hc, "9600");
  assert.equal(an1Finale.donnees.charges_copro, "800");
  assert.equal(an1Finale.donnees.dotation_amortissement, "5200");

  // 12. Vérifier qu'aucune réindexation n'a été introduite (An.1 reste index 1, pas renommée)
  assert.equal(an1Finale.annee, 1);
  assert.equal(relu.observedData.periodes.find((p) => p.annee === 2), undefined);

  // Bonus : Bien/hypothèses jamais touchés par tout ce cycle
  assert.equal(relu.investissement.bien.nom, "T3 Toulouse Croix-de-Pierre");
});

test("E2E — isolation totale entre deux études pendant un cycle de vie complet", () => {
  const browserStorage = createInMemoryStorage();
  const application = createApplication({ etudeRepository: createEtudeRepository(browserStorage) });

  const { etude: a } = performCreateStudy(application, { nom: "Étude A", mode: "analyse" });
  const { etude: b } = performCreateStudy(application, { nom: "Étude B", mode: "analyse" });

  performSetPeriode(application, a.id, 1, { ...initAnnee(), loyers_hc: "1000" });
  performSetPeriode(application, b.id, 1, { ...initAnnee(), loyers_hc: "2000" });
  performSetPeriode(application, a.id, 2, { ...initAnnee(), loyers_hc: "1100" });
  performRemovePeriode(application, b.id, 1);

  const raw = JSON.parse(browserStorage.getItem("sl_biens_v1"));
  const entryA = raw.find((e) => e.id === a.id);
  const entryB = raw.find((e) => e.id === b.id);

  assert.equal(Object.keys(entryA.annees).length, 2);
  assert.equal(entryA.annees["1"].loyers_hc, "1000");
  assert.equal(entryA.annees["2"].loyers_hc, "1100");
  assert.deepEqual(entryB.annees, {});
});
