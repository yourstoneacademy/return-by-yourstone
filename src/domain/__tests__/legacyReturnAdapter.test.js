import { test } from "node:test";
import assert from "node:assert/strict";
import {
  etudeFromLegacyBienEntry,
  legacyBienEntryFromEtude,
} from "../adapters/legacyReturnAdapter.js";
import { MODES } from "../etude.js";
import { validateEtude } from "../etude.js";
import { composantsAmortDefaut } from "../amortComposants.js";

// ── Échantillon 1 : Étude "analyse" (rétrospective) avec 2 années saisies
// et 2 prêts — reflète une entrée réelle de biens[] (Return-v3_57.jsx).
const legacyRetrospective = {
  id: "abc123",
  mode: "analyse",
  bien: {
    nom: "T3 Toulouse Croix-de-Pierre",
    adresse: "12 rue des Fleurs, 31000 Toulouse",
    surface: "62",
    type_bien: "T3",
    annee_achat: "2022",
    annee_exploitation: "2022",
    prix_achat: "185000",
    frais_notaire: "14800",
    travaux_acquisition: "8000",
    valeur_venale_acquisition: "190000",
    valeur_mobilier: "3000",
    frais_agence: "5000",
    prets: [
      { id: 1723000001, label: "Prêt 1", montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0.3", frais_caution: "1200", frais_dossier: "500" },
      { id: 1723000002, label: "Prêt travaux", montant_emprunt: "8000", duree_emprunt: "5", taux_emprunt: "4", taux_adi: "0", frais_caution: "0", frais_dossier: "100" },
    ],
    duree_amortissement: 25,
  },
  annees: {
    1: { loyers_hc: "9600", charges_encaissees: "600", autres_produits: "", charges_copro: "800", travaux: "", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900", dotation_amortissement: "5200", interets_emprunt: "5100", adi: "450", capital_rembourse_saisi: "", is: "" },
    2: { loyers_hc: "9800", charges_encaissees: "600", autres_produits: "", charges_copro: "820", travaux: "1200", assurance_pno: "150", honoraires_gerance: "710", gli: "250", taxe_fonciere: "920", dotation_amortissement: "5200", interets_emprunt: "4950", adi: "450", capital_rembourse_saisi: "7100", is: "0" },
  },
  hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
  createdAt: "2026-01-15T10:00:00.000Z",
};

// ── Échantillon 2 : Étude "simulation" (projection) avec simHypotheses déjà édité.
const legacyProjection = {
  id: "def456",
  mode: "simulation",
  bien: {
    nom: "Simulation T2 Blagnac",
    adresse: "",
    surface: "45",
    type_bien: "T2",
    annee_achat: "2026",
    annee_exploitation: "2026",
    prix_achat: "160000",
    frais_notaire: "12800",
    travaux_acquisition: "0",
    valeur_venale_acquisition: "",
    valeur_mobilier: "",
    frais_agence: "",
    prets: [{ id: 1723000003, label: "Prêt 1", montant_emprunt: "160000", duree_emprunt: "25", taux_emprunt: "3.8", taux_adi: "0.25", frais_caution: "1000", frais_dossier: "400" }],
    duree_amortissement: 25,
  },
  annees: {},
  hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
  simHypotheses: {
    duree_projection: 15,
    loyer_initial: "650",
    charges_mensuelles: "", // Sprint 24B : nouvelle clé (indicateur loyer CC)
    revalorisation_charges: "", // Sprint 25 : nouvelle clé (\"\" = études antérieures)
    revalorisation_loyer: 1.2,
    taux_vacance: 4,
    charges_pct_loyers: 28,
    travaux_annuels: "300",
    dotation_amort: "",
    base_amortissable: "", amort_composants: composantsAmortDefaut(), // Sprint 36 (ADAPTATION JUSTIFIÉE : nouvelles clés par défaut)
    interets_annee1: "",
    capital_annee1: "",
    taux_is: "",
    taux_is_seuil: "",
  },
  createdAt: "2026-02-01T09:00:00.000Z",
};

// ── Échantillon 3 : Étude "simulation" JAMAIS éditée (pas de simHypotheses
// persisté du tout — cas newBienEntry() brut, avant toute saisie).
const legacyProjectionSansSimHyp = {
  id: "ghi789",
  mode: "simulation",
  bien: {
    nom: "Nouvelle simulation",
    adresse: "",
    surface: "",
    type_bien: "T1",
    annee_achat: "2026",
    annee_exploitation: "2026",
    prix_achat: "",
    frais_notaire: "",
    travaux_acquisition: "",
    valeur_venale_acquisition: "",
    valeur_mobilier: "",
    frais_agence: "",
    prets: [],
    duree_amortissement: 25,
  },
  annees: {},
  hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
  createdAt: "2026-03-01T09:00:00.000Z",
};

test("adapter — legacy 'analyse' -> Étude 'retrospective'", () => {
  const etude = etudeFromLegacyBienEntry(legacyRetrospective);
  assert.equal(etude.mode, MODES.RETROSPECTIVE);
  assert.equal(etude.id, "abc123");
  assert.deepEqual(validateEtude(etude), []);
  assert.equal(etude.investissement.bien.nom, "T3 Toulouse Croix-de-Pierre");
  assert.equal(etude.investissement.financements.length, 2);
  assert.equal(etude.observedData.periodes.length, 2);
  assert.equal(etude.observedData.periodes[0].annee, 1);
  assert.equal(etude.observedData.periodes[1].annee, 2);
  assert.equal(etude.scenario, null);
});

test("adapter — legacy 'simulation' -> Étude 'projection'", () => {
  const etude = etudeFromLegacyBienEntry(legacyProjection);
  assert.equal(etude.mode, MODES.PROJECTION);
  assert.deepEqual(validateEtude(etude), []);
  assert.equal(etude.scenario.dureeProjection, 15);
  assert.equal(etude.scenario.loyerInitial, "650");
  assert.equal(etude.observedData, null);
});

test("adapter — mode legacy inconnu lève une erreur explicite", () => {
  assert.throws(
    () => etudeFromLegacyBienEntry({ id: "x", mode: "autre", bien: {}, annees: {}, hypotheses: {} }),
    /mode legacy inconnu/
  );
});

test("adapter — round-trip rétrospective préserve les champs métier", () => {
  const etude = etudeFromLegacyBienEntry(legacyRetrospective);
  const back = legacyBienEntryFromEtude(etude);

  assert.equal(back.id, legacyRetrospective.id);
  assert.equal(back.mode, legacyRetrospective.mode);
  assert.deepEqual(back.bien, { ...legacyRetrospective.bien, id: `bien-legacy-${legacyRetrospective.id}` }); // Sprint 11 : id canonique ajouté, reste identique
  assert.deepEqual(back.hypotheses, legacyRetrospective.hypotheses);
  assert.deepEqual(back.annees, legacyRetrospective.annees);
  assert.equal(back.createdAt, legacyRetrospective.createdAt);
});

test("adapter — round-trip projection (simHypotheses déjà édité) préserve les champs métier", () => {
  const etude = etudeFromLegacyBienEntry(legacyProjection);
  const back = legacyBienEntryFromEtude(etude);

  assert.deepEqual(back.bien, { ...legacyProjection.bien, id: `bien-legacy-${legacyProjection.id}` }); // Sprint 11 : id canonique ajouté, reste identique
  assert.deepEqual(back.hypotheses, legacyProjection.hypotheses);
  assert.deepEqual(back.simHypotheses, legacyProjection.simHypotheses);
  assert.deepEqual(back.annees, {});
});

test("adapter — round-trip projection SANS simHypotheses reconstruit les défauts legacy (initSimHypotheses)", () => {
  const etude = etudeFromLegacyBienEntry(legacyProjectionSansSimHyp);
  const back = legacyBienEntryFromEtude(etude);

  // Le legacy brut n'avait pas de clé simHypotheses ; l'aller-retour en
  // reconstruit une avec les mêmes valeurs que initSimHypotheses() —
  // fonctionnellement identique à ce que App() lirait
  // (bienEntry?.simHypotheses || initSimHypotheses()), mais pas
  // byte-identique à l'entrée brute. Documenté ici plutôt que caché.
  assert.deepEqual(back.simHypotheses, {
    duree_projection: 20,
    loyer_initial: "",
    charges_mensuelles: "", // Sprint 24B
    revalorisation_charges: "0", // Sprint 25 : une NOUVELLE simulation démarre à 0 % (défaut initSimHypotheses)
    revalorisation_loyer: 1.5,
    taux_vacance: 5,
    charges_pct_loyers: 30,
    travaux_annuels: "",
    dotation_amort: "",
    base_amortissable: "", amort_composants: composantsAmortDefaut(), // Sprint 36 (ADAPTATION JUSTIFIÉE : nouvelles clés par défaut)
    interets_annee1: "",
    capital_annee1: "",
    taux_is: "",
    taux_is_seuil: "",
  });
  assert.deepEqual(back.bien, { ...legacyProjectionSansSimHyp.bien, id: `bien-legacy-${legacyProjectionSansSimHyp.id}` }); // Sprint 11 : id canonique ajouté, reste identique
});

test("adapter — conserve une copie brute de l'entrée source (filet anti-perte de données)", () => {
  const etude = etudeFromLegacyBienEntry(legacyRetrospective);
  assert.deepEqual(etude.metadata._legacy, legacyRetrospective);
  // copie profonde, pas une référence partagée
  assert.notEqual(etude.metadata._legacy, legacyRetrospective);
  assert.notEqual(etude.metadata._legacy.bien, legacyRetrospective.bien);
});

test("adapter — donnée manquante reste '' (pas 0) après aller-retour", () => {
  const etude = etudeFromLegacyBienEntry(legacyRetrospective);
  const p1 = etude.observedData.periodes.find((p) => p.annee === 1);
  assert.equal(p1.donnees.autres_produits, "");
  const back = legacyBienEntryFromEtude(etude);
  assert.equal(back.annees[1].autres_produits, "");
});
