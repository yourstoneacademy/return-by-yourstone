// ─── DOMAIN · Étude ─────────────────────────────────────────────────────────
// Sprint R-002.A, aligné Model Freeze v1.0 en R-002.M. Objet central du
// modèle métier de Return.
//
// Décisions métier appliquées ici (cf. sprint) :
//   - Une Étude possède exactement un mode : "projection" ou "retrospective".
//   - Projection et Rétrospective sont deux snapshots distincts : une Étude
//     ne porte donc jamais scenario ET observedData en même temps.
//   - Une Projection ne devient jamais silencieusement une Rétrospective :
//     `mode` n'est fixé qu'à la création par createEtude() et n'est modifié
//     nulle part ailleurs dans ce module.
//   - Le résultat calculé n'est pas la source de vérité persistée : Étude ne
//     porte pas de champ "resultats" — ils sont produits par le Financial
//     Engine (R-002.B) à partir de l'Étude, jamais stockés dedans.
//
// R-002.M (Mission D) : ajout de `parametresAnalyse` (tauxActualisation,
// tauxRevalorisation) au niveau Étude, conformément au Model Freeze v1.0 —
// retiré de Fiscalite.parametres où il vivait depuis R-002.A.
//
// Correspondance avec `bienEntry` legacy (élément de `biens[]`) :
//   id       <- entry.id
//   mode     <- entry.mode ("analyse" -> "retrospective", "simulation" ->
//               "projection" ; voir adapters/legacyReturnAdapter.js)
//   metadata.createdAt <- entry.createdAt

import { createInvestissement } from "./investissement.js";
import { isBienIdValide } from "./bien.js";
import { createScenario } from "./scenario.js";
import { createObservedData } from "./observedData.js";
import { createTrajectoire } from "./trajectoire.js";
import { createParametresAnalyse } from "./parametresAnalyse.js";

export const MODES = Object.freeze({
  PROJECTION: "projection",
  RETROSPECTIVE: "retrospective",
});

export function isProjection(etude) {
  return etude?.mode === MODES.PROJECTION;
}

export function isRetrospective(etude) {
  return etude?.mode === MODES.RETROSPECTIVE;
}

export function createEtude({
  id,
  mode,
  metadata = {},
  investissement = {},
  scenario = null,
  observedData = null,
  trajectoire = {},
  parametresAnalyse = {},
} = {}) {
  if (!id) {
    throw new Error("Etude: 'id' est obligatoire.");
  }
  if (mode !== MODES.PROJECTION && mode !== MODES.RETROSPECTIVE) {
    throw new Error(
      `Etude: mode invalide "${mode}" — attendu "${MODES.PROJECTION}" ou "${MODES.RETROSPECTIVE}".`
    );
  }

  return {
    id,
    mode,
    metadata: { createdAt: metadata?.createdAt ?? null, ...metadata },
    investissement: createInvestissement(investissement),
    trajectoire: createTrajectoire(trajectoire),
    parametresAnalyse: createParametresAnalyse(parametresAnalyse),
    // Une seule des deux branches est jamais peuplée — jamais les deux,
    // jamais aucune : cf. validateEtude() pour le contrôle explicite.
    scenario: mode === MODES.PROJECTION ? createScenario(scenario || {}) : null,
    observedData: mode === MODES.RETROSPECTIVE ? createObservedData(observedData || {}) : null,
  };
}

// validateEtude — contrôle de cohérence minimal du contrat (pas de
// validation de formulaire UI : useFormValidation/Validators restent hors
// périmètre de ce sprint). Ne lève jamais ; retourne un tableau d'erreurs
// (vide = valide). Accepte volontairement tout objet en forme d'Étude, pas
// seulement ceux construits par createEtude(), pour pouvoir être utilisée
// sur des données reconstruites par un repository (R-002.D).
export function validateEtude(etude) {
  const errors = [];

  if (!etude || typeof etude !== "object") {
    return ["Étude manquante ou invalide"];
  }
  if (!etude.id) errors.push("id manquant");
  if (!isProjection(etude) && !isRetrospective(etude)) {
    errors.push(`mode invalide ("${etude.mode}")`);
    return errors; // pas de sens de vérifier scenario/observedData sans mode valide
  }
  if (isProjection(etude) && etude.scenario === null) {
    errors.push("scenario manquant pour une étude en mode projection");
  }
  if (isRetrospective(etude) && etude.observedData === null) {
    errors.push("observedData manquant pour une étude en mode rétrospective");
  }
  if (isProjection(etude) && etude.observedData !== null) {
    errors.push(
      "une étude en mode projection ne doit pas porter de observedData (règle : pas de transformation silencieuse en rétrospective)"
    );
  }
  if (isRetrospective(etude) && etude.scenario !== null) {
    errors.push("une étude en mode rétrospective ne doit pas porter de scenario");
  }
  if (!etude.investissement) errors.push("investissement manquant");
  else if (!isBienIdValide(etude.investissement.bien?.id)) errors.push("investissement.bien.id manquant");
  if (!etude.trajectoire) errors.push("trajectoire manquante");

  return errors;
}
