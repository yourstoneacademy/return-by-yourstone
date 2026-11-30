// ─── ADAPTER · legacyReturnAdapter ──────────────────────────────────────────
// Sprint R-002.A, mis à jour R-002.M (Mission C) pour suivre le Model
// Freeze v1.0. Frontière de traduction UNIQUE entre le format legacy de
// Return-v3_57.jsx (élément de `biens[]`, persisté sous la clé localStorage
// "sl_biens_v1") et l'Étude canonique du domaine.
//
// Le code legacy ne doit pas apprendre les noms internes du Domain :
// cet adaptateur absorbe entièrement la différence (Mission C). Aucun
// calcul financier ici, aucune dépendance React/localStorage.

import { createEtude, MODES } from "../etude.js";
import { isBienIdValide } from "../bien.js";
import { composantsAmortDefaut } from "../amortComposants.js";
import { donneesFromLegacy, donneesToLegacy } from "./periodeLegacy.js";
import { bienForEngine, hypothesesForEngine, simHypothesesForEngine } from "./engineInputs.js";

const LEGACY_MODE_TO_DOMAIN = { analyse: MODES.RETROSPECTIVE, simulation: MODES.PROJECTION };
const DOMAIN_MODE_TO_LEGACY = {
  [MODES.RETROSPECTIVE]: "analyse",
  [MODES.PROJECTION]: "simulation",
};

// ── Sprint 11 — identité canonique du bien (compatibilité legacy) ───────────
// Une entrée legacy qui possède déjà un `bien.id` valide le CONSERVE à l'identique
// (jamais remplacé). Sans `bien.id`, on dérive un identifiant STABLE de l'identité
// legacy existante (entry.id) : fonction pure de entry.id → même valeur à chaque
// lecture (get / list / import), aucune régénération, aucune entropie. Le préfixe
// "bien-legacy-" distingue ces identifiants de ceux des nouvelles études et de
// Etude.id. Aucun rapprochement de deux entrées d'après nom / adresse / prix / surface :
// deux entrées legacy distinctes reçoivent deux Bien.id distincts, jamais fusionnés.
export const LEGACY_BIEN_ID_PREFIX = "bien-legacy-";
export function legacyBienIdFromEntryId(entryId) {
  return `${LEGACY_BIEN_ID_PREFIX}${entryId}`;
}

function legacyModeToDomain(mode) {
  const domainMode = LEGACY_MODE_TO_DOMAIN[mode];
  if (!domainMode) {
    throw new Error(`legacyReturnAdapter: mode legacy inconnu "${mode}" (attendu "analyse" ou "simulation").`);
  }
  return domainMode;
}

/**
 * etudeFromLegacyBienEntry — transforme une entrée `biens[]` legacy en
 * Étude canonique du domaine (Model Freeze v1.0).
 *
 * Lossless : `metadata._legacy` conserve une copie profonde de l'entrée
 * source telle quelle, en filet de sécurité contre la perte de données non
 * encore modélisées explicitement par ce contrat.
 */
export function etudeFromLegacyBienEntry(entry) {
  if (!entry || typeof entry !== "object") {
    throw new Error("etudeFromLegacyBienEntry: entrée invalide.");
  }
  const mode = legacyModeToDomain(entry.mode);
  const legacyBien = entry.bien || {};
  const legacyHyp = entry.hypotheses || {};

  const investissement = {
    bien: {
      id: isBienIdValide(legacyBien.id) ? legacyBien.id : legacyBienIdFromEntryId(entry.id),
      nom: legacyBien.nom ?? "",
      adresse: legacyBien.adresse ?? "",
      type: legacyBien.type_bien ?? "",
      surface: legacyBien.surface ?? "",
    },
    acquisition: {
      prixAchat: legacyBien.prix_achat ?? "",
      fraisNotaire: legacyBien.frais_notaire ?? "",
      fraisAgence: legacyBien.frais_agence ?? "",
      travauxAcquisition: legacyBien.travaux_acquisition ?? "",
      valeurMobilier: legacyBien.valeur_mobilier ?? "",
      valeurVenaleAcquisition: legacyBien.valeur_venale_acquisition ?? "",
    },
    financements: (legacyBien.prets || []).map((p) => ({
      id: p.id,
      libelle: p.label ?? "",
      montantInitial: p.montant_emprunt ?? "",
      duree: p.duree_emprunt ?? "",
      taux: p.taux_emprunt ?? "",
      adi: p.taux_adi ?? "",
      fraisGarantie: p.frais_caution ?? "",
      fraisDossier: p.frais_dossier ?? "",
    })),
    fiscalite: {
      dureeAmortissement: legacyBien.duree_amortissement ?? 25,
      parametres: {
        tauxIS: legacyHyp.taux_is ?? 15,
        seuilIS: legacyHyp.taux_is_seuil ?? 42500,
      },
    },
  };

  // R-002.M (Mission D) : tauxActualisation/tauxRevalorisation quittent
  // Fiscalite.parametres pour Étude.parametresAnalyse (Model Freeze v1.0).
  const parametresAnalyse = {
    tauxActualisation: legacyHyp.taux_actualisation ?? 4,
    tauxRevalorisation: legacyHyp.taux_revalorisation ?? 2.5,
  };

  const trajectoire = {
    anneeAchat: legacyBien.annee_achat ?? null,
    anneeExploitation: legacyBien.annee_exploitation ?? null,
  };

  let scenario = null;
  let observedData = null;

  if (mode === MODES.PROJECTION) {
    // simHypotheses peut être absent du legacy tant que l'onglet Hypothèses
    // de simulation n'a jamais été édité (newBienEntry ne l'initialise pas) —
    // App() retombe alors sur initSimHypotheses(), reproduit ici via les
    // valeurs par défaut de createScenario().
    const sh = entry.simHypotheses || {};
    scenario = {
      dureeProjection: sh.duree_projection ?? 20,
      loyerInitial: sh.loyer_initial ?? "",
      chargesMensuelles: sh.charges_mensuelles ?? "",
      // Sprint 25 (option A du fondateur) : une entrée SANS simHypotheses est une nouvelle simulation (App() retombe sur initSimHypotheses) →
      // 0 % ; une entrée AVEC simHypotheses mais sans cette clé est une étude antérieure → "" = comportement historique (charges au taux du loyer).
      revalorisationCharges: entry.simHypotheses ? (sh.revalorisation_charges ?? "") : "0",
      revalorisationLoyer: sh.revalorisation_loyer ?? 1.5,
      tauxVacance: sh.taux_vacance ?? 5,
      chargesPctLoyers: sh.charges_pct_loyers ?? 30,
      travauxAnnuels: sh.travaux_annuels ?? "",
      dotationAmort: sh.dotation_amort ?? "",
      baseAmortissable: sh.base_amortissable ?? "",
      amortComposants: sh.amort_composants ?? composantsAmortDefaut(),
      interetsAnnee1: sh.interets_annee1 ?? "",
      capitalAnnee1: sh.capital_annee1 ?? "",
      // Sprint 14 : clés absentes du legacy → null (scénario legacy : fallback chargesPctLoyers) ;
      // aucune valeur détaillée n'est inventée lors d'un simple chargement.
      chargesCoproInitiales: sh.charges_copro_initiales ?? null,
      assurancePnoInitiale: sh.assurance_pno_initiale ?? null,
      honorairesGeranceInitiales: sh.honoraires_gerance_initiales ?? null,
      gliInitiales: sh.gli_initiales ?? null,
      taxeFonciereInitiale: sh.taxe_fonciere_initiale ?? null,
      tauxIS: sh.taux_is ?? "",
      seuilIS: sh.taux_is_seuil ?? "",
    };
  } else {
    const anneeExpDebut = legacyBien.annee_exploitation;
    // Sprint 13 : legacy → canonique (capital_rembourse_saisi → capital_rembourse), valeurs exactes.
    const periodes = Object.entries(entry.annees || {}).map(([key, donnees]) => ({
      annee: Number(key),
      donnees: donneesFromLegacy(donnees),
    }));
    observedData = { periodes };
  }

  return createEtude({
    id: entry.id,
    mode,
    metadata: {
      createdAt: entry.createdAt ?? null,
      _legacy: JSON.parse(JSON.stringify(entry)),
    },
    investissement,
    trajectoire,
    parametresAnalyse,
    scenario,
    observedData,
  });
}

/**
 * legacyBienEntryFromEtude — reconstruit une entrée `biens[]` legacy à
 * partir d'une Étude canonique du domaine. N'écrit rien elle-même (pas
 * d'accès stockage ici).
 */
function withBienId(bien, id) {
  return isBienIdValide(id) ? { ...bien, id } : bien;
}

export function legacyBienEntryFromEtude(etude) {
  // R-002.N5 : le mapping Domain → bien / hypotheses / simHypotheses est
  // défini UNE seule fois dans engineInputs.js (pas de copie ici).
  const result = {
    id: etude.id,
    mode: DOMAIN_MODE_TO_LEGACY[etude.mode],
    // Sprint 11 : bien.id écrit tel quel (adapter = seule frontière Domain ↔ legacy).
    // bienForEngine (entrées du moteur) reste inchangé : l'identité n'est pas une
    // entrée de calcul. Un id invalide n'est pas écrit (n'écrase jamais un id stocké).
    bien: withBienId(bienForEngine(etude), etude.investissement.bien?.id),
    annees: {},
    hypotheses: hypothesesForEngine(etude),
    createdAt: etude.metadata?.createdAt ?? undefined,
  };

  const simHypotheses = simHypothesesForEngine(etude);
  if (simHypotheses) result.simHypotheses = simHypotheses;

  if (etude.mode === MODES.RETROSPECTIVE && etude.observedData) {
    const annees = {};
    for (const p of etude.observedData.periodes) {
      annees[p.annee] = donneesToLegacy(p.donnees); // Sprint 13 : canonique → legacy (capital_rembourse → capital_rembourse_saisi)
    }
    result.annees = annees;
  }

  return result;
}
