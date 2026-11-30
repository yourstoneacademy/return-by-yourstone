// ─── ADAPTER · engineInputs ─────────────────────────────────────────────────
// Sprint R-002.N5. Préparation CIBLÉE des entrées du Financial Engine à partir
// d'une Étude Domain, SANS reconstruire une entrée legacy complète
// (id / mode / createdAt / annees ne sont pas produits ici).
//
// Frontière :   Domain  →  engineInputs (ici)  →  Financial Engine
//   - le moteur (src/engine) ne connaît pas les objets Domain ;
//   - le Domain ne connaît pas le moteur : cette couche est la seule à
//     traduire les noms Domain vers les formes attendues par le moteur
//     (noms de champs historiques en snake_case) ;
//   - aucune formule, aucun calcul, aucun accès stockage / React ;
//   - aucune mutation de l'Étude : tous les objets produits sont neufs, SAUF
//     `periodes`, transmis par référence (le moteur ne le mute jamais, cf.
//     tests de non-mutation) pour conserver exactement les valeurs "", 0, "0",
//     undefined.
//
// Source de vérité UNIQUE du mapping Domain → forme moteur : legacyReturnAdapter
// (Étude → entrée legacy, utilisée par l'UI / la persistance) réutilise ces
// mêmes fonctions pour `bien`, `hypotheses` et `simHypotheses`, afin qu'il
// n'existe jamais deux copies du mapping.
//
// Champs réellement consommés par le moteur (verrouillés par engineInputs.test.js) :
//   bien       : prix_achat, frais_notaire, travaux_acquisition,
//                valeur_venale_acquisition, duree_amortissement, annee_achat,
//                annee_exploitation, nom, prets[]
//   prets[]    : montant_emprunt, duree_emprunt, taux_emprunt, taux_adi,
//                frais_caution, frais_dossier
//   hypotheses : taux_actualisation, taux_revalorisation, taux_is, taux_is_seuil
//   simHyp     : 11 champs de Scenario (computeSimulation uniquement)
// Les autres champs de `bien` (adresse, surface, type_bien, valeur_mobilier,
// frais_agence, id/label des prêts) ne sont pas lus par le moteur mais restent
// mappés car le même mapping alimente la conversion legacy complète.

import { MODES } from "../etude.js";
import { periodesVueMoteur } from "./periodeLegacy.js";

export function bienForEngine(etude) {
  const { investissement, trajectoire } = etude;
  const { bien, acquisition, financements, fiscalite } = investissement;
  return {
    nom: bien.nom,
    adresse: bien.adresse,
    surface: bien.surface,
    type_bien: bien.type,
    // Sprint 13 : Trajectoire.anneeAchat est la source de vérité unique de l'année d'achat.
    annee_achat: trajectoire.anneeAchat ?? "",
    annee_exploitation: trajectoire.anneeExploitation,
    prix_achat: acquisition.prixAchat,
    frais_notaire: acquisition.fraisNotaire,
    travaux_acquisition: acquisition.travauxAcquisition,
    valeur_venale_acquisition: acquisition.valeurVenaleAcquisition,
    valeur_mobilier: acquisition.valeurMobilier,
    frais_agence: acquisition.fraisAgence,
    prets: financements.map((f) => ({
      id: f.id,
      label: f.libelle,
      montant_emprunt: f.montantInitial,
      duree_emprunt: f.duree,
      taux_emprunt: f.taux,
      taux_adi: f.adi,
      frais_caution: f.fraisGarantie,
      frais_dossier: f.fraisDossier,
    })),
    duree_amortissement: investissement.fiscalite.dureeAmortissement,
  };
}

export function hypothesesForEngine(etude) {
  const { parametresAnalyse, investissement } = etude;
  const { fiscalite } = investissement;
  return {
    taux_actualisation: parametresAnalyse.tauxActualisation,
    taux_is: fiscalite.parametres.tauxIS,
    taux_is_seuil: fiscalite.parametres.seuilIS,
    taux_revalorisation: parametresAnalyse.tauxRevalorisation,
  };
}

// Scénario de Projection → simHypotheses du moteur. null si l'Étude n'est pas
// une Projection ou n'a pas de scénario.
export function simHypothesesForEngine(etude) {
  if (etude.mode !== MODES.PROJECTION || !etude.scenario) return null;
  const s = etude.scenario;
  const sim = {
    duree_projection: s.dureeProjection,
    loyer_initial: s.loyerInitial,
    charges_mensuelles: s.chargesMensuelles,
    revalorisation_charges: s.revalorisationCharges,
    revalorisation_loyer: s.revalorisationLoyer,
    taux_vacance: s.tauxVacance,
    charges_pct_loyers: s.chargesPctLoyers,
    travaux_annuels: s.travauxAnnuels,
    dotation_amort: s.dotationAmort,
    base_amortissable: s.baseAmortissable,
    amort_composants: s.amortComposants,
    interets_annee1: s.interetsAnnee1,
    capital_annee1: s.capitalAnnee1,
    taux_is: s.tauxIS,
    taux_is_seuil: s.seuilIS,
  };
  // Sprint 14 : les cinq montants initiaux ne sont transmis QUE pour un scénario détaillé (valeur non
  // nulle, "" comprise). Un scénario legacy (null) ne reçoit aucune clé : le moteur détecte la
  // présence des nouvelles hypothèses et applique le FALLBACK LEGACY sinon. Valeurs transmises
  // telles quelles ("" reste "").
  const detail = {
    charges_copro_initiales: s.chargesCoproInitiales,
    assurance_pno_initiale: s.assurancePnoInitiale,
    honoraires_gerance_initiales: s.honorairesGeranceInitiales,
    gli_initiales: s.gliInitiales,
    taxe_fonciere_initiale: s.taxeFonciereInitiale,
  };
  for (const [k, v] of Object.entries(detail)) if (v !== null && v !== undefined) sim[k] = v;
  return sim;
}

// Entrées complètes pour recalculateEtude.
//   periodes : Periode[] pour une Étude rétrospective ; [] pour une Projection
//              (comportement historique : detectAnomalies recevait `annees = {}`).
//   simHypotheses : {} si absent (comportement historique `|| {}`).
export function engineInputsFromEtude(etude) {
  return {
    bien: bienForEngine(etude),
    hypotheses: hypothesesForEngine(etude),
    simHypotheses: simHypothesesForEngine(etude) ?? {},
    // Sprint 13 : le moteur lit encore capital_rembourse_saisi ; vue sans copie (cf. periodeLegacy).
    periodes: etude.mode === MODES.RETROSPECTIVE ? periodesVueMoteur(etude.observedData?.periodes ?? []) : [],
  };
}
