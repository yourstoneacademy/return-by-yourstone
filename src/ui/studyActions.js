// ─── UI WIRING · studyActions ───────────────────────────────────────────────
// Sprint R-002.E, mis à jour R-002.M pour le Model Freeze v1.0. Point de
// passage réel entre les gestionnaires d'événements de Return-v3_57.jsx et
// la couche Application (R-002.C/D). Aucun JSX, aucune dépendance React,
// aucun accès direct à localStorage ici — ces fonctions sont pures
// (reçoivent `application` en paramètre) et donc testables indépendamment
// de React.
//
// Chemin réel emprunté : Return-v3_57.jsx (handler) -> studyActions (ici)
// -> Application -> Étude canonique -> EtudeRepository -> adapter
// localStorage -> localStorage.

import { MODES, createEtude } from "../domain/index.js";
import { toLegacyEntry } from "../application/index.js";
import { donneesFromLegacy } from "../domain/adapters/periodeLegacy.js";

// generateLegacyId — reproduit EXACTEMENT le générateur d'id de
// newBienEntry() (Return-v3_57.jsx) : même format, même source d'entropie.
export function generateLegacyId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// performCreateStudy — équivalent fonctionnel de l'ancien
// `newBienEntry(...) + setBiens(prev=>[...prev,entry])`, mais l'écriture
// passe réellement par Application.createStudy() -> EtudeRepository.save()
// -> adapter localStorage.
export function performCreateStudy(application, { nom = "", type_bien = "T1", mode = "analyse", annee_achat = "", annee_exploitation = "" } = {}) {
  const currentYear = String(new Date().getFullYear());
  const anneeAchatFinal = annee_achat || currentYear;
  const anneeExploitationFinal = annee_exploitation || currentYear;
  const domainMode = mode === "simulation" ? MODES.PROJECTION : MODES.RETROSPECTIVE;

  const etude = application.createStudy({
    id: generateLegacyId(),
    mode: domainMode,
    metadata: { createdAt: new Date().toISOString() },
    investissement: {
      bien: { nom, type: type_bien, adresse: "", surface: "" },
      // Sprint 13 : l'année d'achat n'est portée que par la Trajectoire (source de vérité unique).
      financements: [],
      fiscalite: {},
    },
    trajectoire: { anneeAchat: anneeAchatFinal, anneeExploitation: anneeExploitationFinal },
  });

  return { etude, legacyEntry: toLegacyEntry(etude) };
}

// performRemoveStudy — équivalent fonctionnel de l'ancien
// `setBiens(prev=>prev.filter(b=>b.id!==id))`.
export function performRemoveStudy(application, id) {
  application.removeStudy(id);
}

// ── R-002.F, mis à jour R-002.M — flux de mise à jour : hypothèses ─────────
//
// Depuis le Model Freeze v1.0 (Mission D), les 4 champs legacy
// `hypotheses` se répartissent sur DEUX concepts Domain :
//   taux_actualisation, taux_revalorisation -> Étude.parametresAnalyse
//   taux_is, taux_is_seuil                  -> Investissement.Fiscalite.parametres
// Traduction toujours explicite et à plat (pas de deep-patch générique) ;
// le dispatch vers les deux concepts se fait dans
// Application.updateStudyHypotheses (une seule persistance, cf.
// createApplication.js).
const HYPOTHESES_LEGACY_TO_DOMAIN = {
  taux_actualisation: "tauxActualisation",
  taux_is: "tauxIS",
  taux_is_seuil: "seuilIS",
  taux_revalorisation: "tauxRevalorisation",
};

export function translateHypothesesPatch(legacyHypotheses) {
  const domainPatch = {};
  for (const [legacyKey, value] of Object.entries(legacyHypotheses || {})) {
    const domainKey = HYPOTHESES_LEGACY_TO_DOMAIN[legacyKey];
    // Clé legacy inconnue : volontairement ignorée, jamais absorbée
    // silencieusement.
    if (domainKey) domainPatch[domainKey] = value;
  }
  return domainPatch;
}

// performUpdateHypotheses — équivalent fonctionnel de l'ancien
// `updateEntry(e=>({...e,hypotheses:v}))`, mais la mise à jour passe
// réellement par Application.updateStudyHypotheses() -> Domain
// (parametresAnalyse + Fiscalite.parametres, UNE seule persistance) ->
// EtudeRepository.save() -> adapter localStorage.
//
// `legacyHypotheses` est l'objet hypotheses COMPLET souhaité après
// modification (comme le produit déjà TabHypotheses) — jamais un patch
// partiel.
export function performUpdateHypotheses(application, id, legacyHypotheses) {
  const domainPatch = translateHypothesesPatch(legacyHypotheses);
  const etude = application.updateStudyHypotheses(id, domainPatch);
  return { etude, legacyEntry: toLegacyEntry(etude) };
}

// ── R-002.G, mis à jour R-002.M — flux de mise à jour : scénario ───────────
//
// Depuis le Model Freeze v1.0, Scenario est ENTIÈREMENT PLAT (les anciens
// sous-objets parametresFinancementAn1/parametresFiscaux — R-002.A — sont
// abandonnés) : une seule table de traduction à plat suffit désormais, plus
// simple qu'avant.
const SCENARIO_LEGACY_TO_DOMAIN = {
  duree_projection: "dureeProjection",
  loyer_initial: "loyerInitial",
  charges_mensuelles: "chargesMensuelles",
  revalorisation_charges: "revalorisationCharges",
  revalorisation_loyer: "revalorisationLoyer",
  taux_vacance: "tauxVacance",
  charges_pct_loyers: "chargesPctLoyers",
  travaux_annuels: "travauxAnnuels",
  dotation_amort: "dotationAmort",
  base_amortissable: "baseAmortissable",
  amort_composants: "amortComposants",
  interets_annee1: "interetsAnnee1",
  capital_annee1: "capitalAnnee1",
  taux_is: "tauxIS",
  taux_is_seuil: "seuilIS",
  // Sprint 14 : cinq montants initiaux de charges détaillées (clés legacy nouvelles).
  charges_copro_initiales: "chargesCoproInitiales",
  assurance_pno_initiale: "assurancePnoInitiale",
  honoraires_gerance_initiales: "honorairesGeranceInitiales",
  gli_initiales: "gliInitiales",
  taxe_fonciere_initiale: "taxeFonciereInitiale",
};

export function translateScenarioPatch(legacySimHypotheses) {
  const domainPatch = {};
  for (const [legacyKey, value] of Object.entries(legacySimHypotheses || {})) {
    const domainKey = SCENARIO_LEGACY_TO_DOMAIN[legacyKey];
    // Clé legacy inconnue : volontairement ignorée, pas absorbée dans
    // Scenario. Aucune clé de ce type n'existe aujourd'hui dans
    // initSimHypotheses().
    if (domainKey) domainPatch[domainKey] = value;
  }
  return domainPatch;
}

// performUpdateScenario — équivalent fonctionnel de l'ancien
// `updateEntry(e=>({...e,simHypotheses:v}))`, mais la mise à jour passe
// réellement par Application.updateStudyScenario() -> Domain (Scenario,
// garde-fou de mode déjà en place) -> EtudeRepository.save() -> adapter
// localStorage.
export function performUpdateScenario(application, id, legacySimHypotheses) {
  const domainPatch = translateScenarioPatch(legacySimHypotheses);
  const etude = application.updateStudyScenario(id, domainPatch);
  return { etude, legacyEntry: toLegacyEntry(etude) };
}

// ── R-002.H — flux de mise à jour : trajectoire comptable / périodes ───────
//
// Periode.donnees utilise les mêmes clés snake_case que le legacy `annees[a]`, à UNE exception
// (Sprint 13) : le capital remboursé est canoniquement `capital_rembourse` côté Domain alors que
// le legacy (UI / initAnnee) l'appelle `capital_rembourse_saisi`. La saisie legacy est donc
// convertie ici, à la frontière (donneesFromLegacy), avant d'entrer dans le Domain ; la lecture
// repasse par toLegacyEntry qui réécrit le nom historique.
// Depuis R-002.M, le paramètre d'identité de la période est `annee` (pas
// `index`, cf. Model Freeze v1.0 — Periode.annee).
export function performSetPeriode(application, id, annee, donnees) {
  const etude = application.setStudyPeriodeObservee(id, { annee, donnees: donneesFromLegacy(donnees) });
  return { etude, legacyEntry: toLegacyEntry(etude) };
}

export function performRemovePeriode(application, id, annee) {
  const etude = application.removeStudyPeriodeObservee(id, annee);
  return { etude, legacyEntry: toLegacyEntry(etude) };
}

// ── R-002.I, mis à jour R-002.M — découpage métier de setBien ──────────────
//
// Traduction EXPLICITE champ par champ (pas de deep-patch générique) :
// chaque clé legacy connue est mappée vers EXACTEMENT un concept Domain +
// un nom de champ Domain canonique (Model Freeze v1.0). `prets[]` n'est
// PAS dans cette table : les financements sont traités séparément
// (performAddFinancement/performUpdateFinancement/performRemoveFinancement,
// R-002.J).
const BIEN_FIELD_MAP = {
  nom:                       { concept: "bien",         domainKey: "nom" },
  adresse:                   { concept: "bien",         domainKey: "adresse" },
  type_bien:                 { concept: "bien",         domainKey: "type" },
  surface:                   { concept: "bien",         domainKey: "surface" },
  annee_achat:                { concept: "trajectoire",  domainKey: "anneeAchat" },
  annee_exploitation:         { concept: "trajectoire",  domainKey: "anneeExploitation" },
  prix_achat:                 { concept: "acquisition",  domainKey: "prixAchat" },
  frais_notaire:               { concept: "acquisition",  domainKey: "fraisNotaire" },
  travaux_acquisition:         { concept: "acquisition",  domainKey: "travauxAcquisition" },
  valeur_venale_acquisition:   { concept: "acquisition",  domainKey: "valeurVenaleAcquisition" },
  valeur_mobilier:             { concept: "acquisition",  domainKey: "valeurMobilier" },
  frais_agence:                { concept: "acquisition",  domainKey: "fraisAgence" },
  duree_amortissement:         { concept: "fiscalite",    domainKey: "dureeAmortissement" },
};

// translateBienFieldsPatch — traduit un ensemble de champs legacy modifiés
// (tous supposés appartenir au MÊME concept Domain — vérifié ici, pas
// supposé) vers un patch Domain nommé. Lève explicitement (STOP) si un
// champ n'est pas cartographié, ou si plusieurs concepts sont touchés en
// un seul appel (aucun appelant réel actuel ne fait ça).
export function translateBienFieldsPatch(legacyFieldsChanged) {
  const concepts = new Set();
  const domainPatch = {};
  for (const [legacyKey, value] of Object.entries(legacyFieldsChanged || {})) {
    const mapping = BIEN_FIELD_MAP[legacyKey];
    if (!mapping) {
      throw new Error(
        `translateBienFieldsPatch (R-002.I): champ legacy "${legacyKey}" non cartographié — ` +
        `non pris en charge par la migration Application/Repository (financements exclus, voir performUpdateBienChamp).`
      );
    }
    concepts.add(mapping.concept);
    domainPatch[mapping.domainKey] = value;
  }
  if (concepts.size > 1) {
    throw new Error(
      `translateBienFieldsPatch (R-002.I): modification simultanée de plusieurs concepts Domain ` +
      `(${[...concepts].join(", ")}) en un seul appel — non pris en charge, signalement requis.`
    );
  }
  return { concept: concepts.size === 1 ? [...concepts][0] : null, domainPatch };
}

// performUpdateBienChamp — point d'entrée unique pour les champs SCALAIRES
// de `bien` (hors `prets[]`). Route vers l'opération Application
// correspondant au concept Domain concerné.
export function performUpdateBienChamp(application, id, legacyFieldsChanged) {
  const { concept, domainPatch } = translateBienFieldsPatch(legacyFieldsChanged);
  if (!concept) return null; // rien n'a changé

  let etude;
  if (concept === "bien") {
    etude = application.updateStudyInvestissement(id, { bien: domainPatch });
  } else if (concept === "acquisition") {
    etude = application.updateStudyInvestissement(id, { acquisition: domainPatch });
  } else if (concept === "fiscalite") {
    etude = application.updateStudyInvestissement(id, { fiscalite: domainPatch });
  } else if (concept === "trajectoire") {
    etude = application.updateStudyTrajectoire(id, domainPatch);
  }
  return { etude, legacyEntry: toLegacyEntry(etude) };
}

// ── R-002.J — flux de mise à jour : Financements ────────────────────────────
//
// Financement.* n'utilise PAS les mêmes noms de champs que `pret.*` legacy
// — une traduction explicite est nécessaire (Model Freeze v1.0 :
// libelle, pas label).
const FINANCEMENT_LEGACY_TO_DOMAIN = {
  id: "id",
  label: "libelle",
  montant_emprunt: "montantInitial",
  duree_emprunt: "duree",
  taux_emprunt: "taux",
  taux_adi: "adi",
  frais_caution: "fraisGarantie",
  frais_dossier: "fraisDossier",
};

export function translateFinancementPatch(legacyPret) {
  const domainPatch = {};
  for (const [legacyKey, value] of Object.entries(legacyPret || {})) {
    const domainKey = FINANCEMENT_LEGACY_TO_DOMAIN[legacyKey];
    if (domainKey) domainPatch[domainKey] = value;
  }
  return domainPatch;
}

// performAddFinancement — équivalent fonctionnel de l'ancien `addPret()`.
export function performAddFinancement(application, id, pret) {
  const domainFinancement = translateFinancementPatch(pret);
  const etude = application.addStudyFinancement(id, domainFinancement);
  return { etude, legacyEntry: toLegacyEntry(etude) };
}

// performUpdateFinancement — équivalent fonctionnel de l'ancien
// `setPret(index,key,val)`, ciblé par id (stable) plutôt que par index.
export function performUpdateFinancement(application, id, financementId, pret) {
  const domainPatch = translateFinancementPatch(pret);
  const etude = application.updateStudyFinancement(id, financementId, domainPatch);
  return { etude, legacyEntry: toLegacyEntry(etude) };
}

// performRemoveFinancement — équivalent fonctionnel de l'ancien
// `removePret(index)`, ciblé par id.
export function performRemoveFinancement(application, id, financementId) {
  const etude = application.removeStudyFinancement(id, financementId);
  return { etude, legacyEntry: toLegacyEntry(etude) };
}

// ── EX-S1 — Mes Études : duplication ────────────────────────────────────────
//
// Fonctionnalité absente jusqu'ici (recherché, aucune trace dans le
// monolithe — "duplicate"/"dupliquer" n'existaient nulle part). Nécessaire
// à la page "Mes Études" (action secondaire par étude, gelée par le
// sprint). Clone l'Investissement/Trajectoire/ParametresAnalyse/Scenario/
// ObservedData de l'Étude source à l'identique, avec un nouvel id (même
// génération que la création, R-002.E) et un nom préfixé "Copie de ".
//
// Ne réutilise PAS Application.createStudy() (construit une Étude VIDE
// depuis des paramètres minimaux) : la duplication doit copier TOUTES les
// données existantes, ce qui nécessite une construction Domain complète
// suivie d'une persistance directe (Application.saveStudy, passthrough
// minimal justifié — voir createApplication.js).
export function performDuplicateStudy(application, id) {
  const source = application.getStudy(id);
  if (!source) {
    throw new Error(`performDuplicateStudy: Étude "${id}" introuvable.`);
  }
  const clone = createEtude({
    id: generateLegacyId(),
    mode: source.mode,
    metadata: { createdAt: new Date().toISOString() },
    investissement: {
      // Sprint 11 : la copie est un snapshot alternatif du MÊME bien → Bien.id CONSERVÉ
      // (explicite ici ; seul Etude.id est nouveau). Ne jamais régénérer l'identité du bien.
      bien: { ...source.investissement.bien, id: source.investissement.bien.id, nom: `Copie de ${source.investissement.bien.nom}` },
      acquisition: source.investissement.acquisition,
      financements: source.investissement.financements,
      fiscalite: source.investissement.fiscalite,
    },
    trajectoire: source.trajectoire,
    parametresAnalyse: source.parametresAnalyse,
    scenario: source.scenario,
    observedData: source.observedData,
  });
  const etude = application.saveStudy(clone);
  return { etude, legacyEntry: toLegacyEntry(etude) };
}

// performCreateRetrospectiveFromProjection — Sprint 12. Point d'entrée UI « Créer le
// rétrospectif » d'une Projection : le nouvel Etude.id est généré ici (même mécanisme
// que performCreateStudy / performDuplicateStudy), la création passe par
// Application.createRetrospectiveFromProjection() -> EtudeRepository. Aucun accès direct
// au repository ni à localStorage depuis React. Retourne l'Étude et son entrée legacy
// (pour synchroniser l'état React sans second write, comme performCreateStudy).
export function performCreateRetrospectiveFromProjection(application, projectionId) {
  const etude = application.createRetrospectiveFromProjection(projectionId, { id: generateLegacyId() });
  return { etude, legacyEntry: toLegacyEntry(etude) };
}
