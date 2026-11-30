import { test } from "node:test";
import assert from "node:assert/strict";
import { loadEtudeFromLegacy, toLegacyEntry } from "../loadEtude.js";
import { MODES } from "../../domain/index.js";

const legacyRetrospective = {
  id: "abc123",
  mode: "analyse",
  bien: {
    nom: "T3 Toulouse", adresse: "", surface: "62", type_bien: "T3",
    annee_achat: "2022", annee_exploitation: "2022",
    prix_achat: "185000", frais_notaire: "14800", travaux_acquisition: "8000",
    valeur_venale_acquisition: "190000", valeur_mobilier: "3000", frais_agence: "5000",
    prets: [{ id: 1, label: "Prêt 1", montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0.3", frais_caution: "1200", frais_dossier: "500" }],
    duree_amortissement: 25,
  },
  annees: { 1: { loyers_hc: "9600", charges_encaissees: "600", autres_produits: "", charges_copro: "800", travaux: "", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900", dotation_amortissement: "5200", interets_emprunt: "5100", adi: "450", capital_rembourse_saisi: "", is: "" } },
  hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
  createdAt: "2026-01-15T10:00:00.000Z",
};

test("loadEtudeFromLegacy — charge une Étude rétrospective valide", () => {
  const etude = loadEtudeFromLegacy(legacyRetrospective);
  assert.equal(etude.mode, MODES.RETROSPECTIVE);
  assert.equal(etude.investissement.bien.nom, "T3 Toulouse");
});

test("loadEtudeFromLegacy — mode legacy inconnu lève une erreur explicite (précondition non satisfaite)", () => {
  assert.throws(() => loadEtudeFromLegacy({ id: "x", mode: "autre", bien: {}, annees: {}, hypotheses: {} }));
});

test("toLegacyEntry — round-trip Application préserve les champs métier", () => {
  const etude = loadEtudeFromLegacy(legacyRetrospective);
  const back = toLegacyEntry(etude);
  assert.deepEqual(back.bien, { ...legacyRetrospective.bien, id: `bien-legacy-${legacyRetrospective.id}` }); // Sprint 11 : id canonique ajouté, reste identique
  assert.deepEqual(back.annees, legacyRetrospective.annees);
  assert.deepEqual(back.hypotheses, legacyRetrospective.hypotheses);
});
