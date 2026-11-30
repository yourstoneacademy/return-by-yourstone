// ─── APPLICATION · updateEtude ──────────────────────────────────────────────
// Sprint R-002.C. Cas d'utilisation : modification d'une Étude existante.
//
// Règle absolue reprise du Domain (R-002.A) et rappelée explicitement par ce
// sprint : le changement de mode n'est JAMAIS effectué implicitement. Aucune
// fonction ci-dessous ne modifie `mode`. updateScenario()/setPeriodeObservee()
// refusent explicitement (erreur) toute tentative d'appel sur une Étude du
// mauvais mode, plutôt que de convertir silencieusement l'Étude — c'est ce
// contrôle de transition que le sprint demande à la couche Application
// ("contrôle les transitions d'état autorisées").
//
// Immutable : chaque fonction retourne une NOUVELLE Étude, ne mute jamais
// l'objet reçu. Aucune dépendance React/DOM/localStorage.

import {
  createInvestissement,
  createTrajectoire,
  createScenario,
  createParametresAnalyse,
  withPeriode,
  removePeriode,
  isProjection,
  isRetrospective,
  validateEtude,
} from "../domain/index.js";

function assertValid(etude, opName) {
  const errors = validateEtude(etude);
  if (errors.length > 0) {
    throw new Error(`Application.${opName}: Étude invalide — ${errors.join("; ")}`);
  }
  return etude;
}

// updateInvestissement — fusion partielle sur bien / acquisition /
// financements / fiscalité. Applicable aux deux modes (l'investissement
// n'est pas spécifique à la projection ou à la rétrospective).
export function updateInvestissement(etude, patch = {}) {
  const investissement = createInvestissement({
    bien: { ...etude.investissement.bien, ...(patch.bien || {}) },
    acquisition: { ...etude.investissement.acquisition, ...(patch.acquisition || {}) },
    financements: patch.financements !== undefined ? patch.financements : etude.investissement.financements,
    fiscalite: {
      ...etude.investissement.fiscalite,
      ...(patch.fiscalite || {}),
      parametres: {
        ...etude.investissement.fiscalite.parametres,
        ...((patch.fiscalite || {}).parametres || {}),
      },
    },
  });
  return assertValid({ ...etude, investissement }, "updateInvestissement");
}

// updateTrajectoire — applicable aux deux modes (An.0 / An.1+ est un repère
// temporel commun, cf. Domain trajectoire.js).
export function updateTrajectoire(etude, patch = {}) {
  const trajectoire = createTrajectoire({ ...etude.trajectoire, ...patch });
  return assertValid({ ...etude, trajectoire }, "updateTrajectoire");
}

// updateParametresAnalyse — R-002.M (Mission D). Applicable aux deux modes :
// tauxActualisation/tauxRevalorisation sont partagés Projection/Rétrospectif
// (le moteur lit la même source pour les deux, cf. computeSimulation et
// computeAllYears). Concept top-level de l'Étude depuis le Model Freeze v1.0
// (retiré de Fiscalite.parametres où il vivait depuis R-002.A).
export function updateParametresAnalyse(etude, patch = {}) {
  const parametresAnalyse = createParametresAnalyse({ ...etude.parametresAnalyse, ...patch });
  return assertValid({ ...etude, parametresAnalyse }, "updateParametresAnalyse");
}

// updateScenario — réservé au mode Projection. Ne transforme jamais une
// Étude Rétrospective : refuse avec une erreur explicite plutôt que
// d'inventer un scenario par défaut.
export function updateScenario(etude, patch = {}) {
  if (!isProjection(etude)) {
    throw new Error(
      "Application.updateScenario: opération réservée aux Études en mode projection (Étude reçue en mode " +
        `"${etude.mode}"). Le changement de mode n'est jamais implicite.`
    );
  }
  const scenario = createScenario({ ...etude.scenario, ...patch });
  return assertValid({ ...etude, scenario }, "updateScenario");
}

// setPeriodeObservee — réservé au mode Rétrospectif. Ajoute ou remplace une
// période observée (An.1+) sans jamais toucher à An.0 (porté par
// Acquisition/Trajectoire, cf. Domain periode.js) ni transformer les
// résultats calculés en donnée observée (l'appelant doit fournir une
// donnée réellement saisie/importée, pas un résultat du Financial Engine).
export function setPeriodeObservee(etude, periode) {
  if (!isRetrospective(etude)) {
    throw new Error(
      "Application.setPeriodeObservee: opération réservée aux Études en mode rétrospective (Étude reçue en mode " +
        `"${etude.mode}"). Le changement de mode n'est jamais implicite.`
    );
  }
  const observedData = withPeriode(etude.observedData, periode);
  return assertValid({ ...etude, observedData }, "setPeriodeObservee");
}

// removePeriodeObservee — Sprint R-002.H. Même garde-fou de mode que
// setPeriodeObservee : réservé au mode Rétrospectif, refuse explicitement
// sur une Étude Projection plutôt que de convertir silencieusement.
export function removePeriodeObservee(etude, index) {
  if (!isRetrospective(etude)) {
    throw new Error(
      "Application.removePeriodeObservee: opération réservée aux Études en mode rétrospective (Étude reçue en mode " +
        `"${etude.mode}"). Le changement de mode n'est jamais implicite.`
    );
  }
  const observedData = removePeriode(etude.observedData, index);
  return assertValid({ ...etude, observedData }, "removePeriodeObservee");
}

// ── R-002.J — Financements (Investissement.financements[]) ─────────────────
//
// Mission 7 du sprint : aucune capacité Domain manquante identifiée — le
// contrat Financement (R-002.A, id stable via createFinancement) et
// Investissement.financements[] (tableau ordonné) suffisent déjà. Ces 3
// opérations réutilisent updateInvestissement() ci-dessus (déjà testé,
// gère le remplacement complet du tableau) plutôt que de dupliquer sa
// logique — pas de nouvelle abstraction générique, juste 3 frontières
// métier explicites au-dessus de ce qui existe déjà.
//
// Applicable aux deux modes : Financement fait partie d'Investissement, qui
// n'est pas spécifique à Projection/Rétrospectif (contrairement à
// Scenario/ObservedData) — aucun garde-fou de mode ici, cohérent avec
// updateInvestissement() lui-même.

// addFinancement — ajoute un nouveau financement en fin de tableau (ordre
// legacy préservé : addPret ajoute toujours à la fin).
export function addFinancement(etude, financement) {
  const financements = [...etude.investissement.financements, financement];
  return updateInvestissement(etude, { financements });
}

// updateFinancement — modifie le financement ciblé par id, préserve les
// autres et leur ordre. Lève explicitement si l'id est introuvable : aucun
// appelant legacy réel ne peut produire ce cas (setPret(index,...) n'est
// jamais invoqué avec un index hors bornes, PretCard est toujours rendu
// depuis prets.map()) — pas de comportement legacy silencieux à reproduire
// ici, donc échec net plutôt que no-op silencieux.
export function updateFinancement(etude, id, patch) {
  const exists = etude.investissement.financements.some((f) => f.id === id);
  if (!exists) {
    throw new Error(`Application.updateFinancement: financement "${id}" introuvable.`);
  }
  const financements = etude.investissement.financements.map((f) =>
    f.id === id ? { ...f, ...patch, id } : f
  );
  return updateInvestissement(etude, { financements });
}

// removeFinancement — retire le financement ciblé par id, ne touche à
// aucun autre, ne réindexe rien. Un id introuvable ne modifie rien
// (no-op) : reproduit fidèlement le comportement legacy de
// `removePret(index)` sur un index hors bornes (`.filter` ne retire rien),
// seul cas identifiable pour cette opération (Mission 6).
export function removeFinancement(etude, id) {
  const financements = etude.investissement.financements.filter((f) => f.id !== id);
  return updateInvestissement(etude, { financements });
}

// Remarque : aucune fonction "changerMode(etude, nouveauMode)" n'est
// fournie ici. Return-v3_57.jsx ne propose aujourd'hui aucune opération de
// conversion Projection <-> Rétrospectif (une entrée est créée avec un mode
// fixé dès ModalNouvelleAnalyse et n'en change jamais) — le sprint demande
// d'orchestrer "le changement explicite de mode lorsque cette opération
// existe" ; comme elle n'existe pas dans l'application actuelle, l'ajouter
// ici serait inventer une fonctionnalité métier, ce que le sprint interdit
// explicitement.
