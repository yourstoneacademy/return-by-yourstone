// ─── DOMAIN · Scenario ──────────────────────────────────────────────────────
// R-002.M — Model Freeze v1.0. Hypothèses de projection (mode "projection").
//
// Contrat gelé (aplati, sans sous-objets imbriqués) : dureeProjection,
// loyerInitial, revalorisationLoyer, tauxVacance, chargesPctLoyers,
// travauxAnnuels, dotationAmort, interetsAnnee1, capitalAnnee1, tauxIS,
// seuilIS.
//
// CHANGEMENT R-002.M : les anciens sous-objets `parametresFinancementAn1`
// ({interets, capital}) et `parametresFiscaux` ({tauxIS, seuilIS})
// (R-002.A) sont ABANDONNÉS — leurs 4 champs deviennent des propriétés
// PLATES du Scenario (interetsAnnee1, capitalAnnee1, tauxIS, seuilIS),
// conformément au Model Freeze v1.0. Renommages : duree->dureeProjection,
// vacance->tauxVacance, charges->chargesPctLoyers, travaux->travauxAnnuels,
// dotationAmortissement->dotationAmort.
//
// ADAPTATION DOCUMENTÉE (inchangée depuis R-002.A) : le Model Freeze ne
// liste pas de champ "revalorisation de valeur" dans Scenario — confirmé :
// computeSimulation réutilise Étude.parametresAnalyse.tauxRevalorisation
// (partagé avec le mode rétrospectif), pas un champ scénario dédié.
//
// interetsAnnee1/capitalAnnee1 restent des mécanismes de repli
// legacy/scénario (Mission 2 du Model Freeze), utilisés par le moteur
// actuel quand aucun Financement structuré n'est renseigné sur
// l'Investissement (computeSimulation.getAmortSim, branche "fallback").
// tauxIS/seuilIS restent des surcharges optionnelles de
// Fiscalite.parametres pour cette projection uniquement (legacy :
// `simHyp.taux_is || hypotheses.taux_is`).
//
// Sprint 14 — CHARGES DÉTAILLÉES (cinq montants initiaux, Scenario toujours PLAT).
// Cinq hypothèses explicites, MONTANT ANNUEL de la PREMIÈRE année de projection, en €/an, hors travaux :
//   chargesCoproInitiales, assurancePnoInitiale, honorairesGeranceInitiales, gliInitiales,
//   taxeFonciereInitiale.
//   - "" = non renseigné ; 0 = explicitement nul ; nombre / chaîne numérique = montant valide.
//     La donnée saisie n'est JAMAIS transformée ("" reste "", 0 reste 0) ; le moteur convertit
//     pour ses calculs.
//   - Propagation : année N = montant initial × (1 + revalorisationLoyer/100)^(N-1) — le MÊME
//     coefficient que les loyers ; aucun taux d'évolution par poste.
//   - Aucune ventilation de chargesPctLoyers : les cinq montants sont des hypothèses explicites.
//   - Valeur par défaut d'un NOUVEAU scénario : "" (modèle détaillé, rien de renseigné).
//   - null = ancien scénario (legacy) qui ne connaît pas ces hypothèses : le moteur applique alors
//     le FALLBACK LEGACY chargesPctLoyers (cf. computeSimulation). Détection par PRÉSENCE des
//     nouvelles hypothèses (null vs "" / valeur), pas de numéro de version.
// chargesPctLoyers reste une hypothèse de COMPATIBILITÉ (anciennes projections) : elle n'alimente
// plus les cinq postes dès qu'un scénario est détaillé.
//
// Correspondance avec `simHypotheses` legacy (initSimHypotheses()) :
//   dureeProjection       <- duree_projection
//   loyerInitial          <- loyer_initial
//   revalorisationCharges <- revalorisation_charges (Sprint 25 : "" = études antérieures, charges suivant le taux du loyer ; nombre (0 compris) = taux propre aux charges)
//   chargesMensuelles     <- charges_mensuelles   (Sprint 24B : indicateur loyer CC, "" par défaut, hors calculs)
//   revalorisationLoyer   <- revalorisation_loyer
//   tauxVacance           <- taux_vacance
//   chargesPctLoyers      <- charges_pct_loyers
//   travauxAnnuels        <- travaux_annuels
//   dotationAmort         <- dotation_amort (hérité : n'alimente plus le moteur depuis le Sprint 36)
//   baseAmortissable      <- base_amortissable (Sprint 36 : base saisie librement, "" = 0)
//   amortComposants       <- amort_composants  (Sprint 36 : [{id,label,pct,duree}], 4 composants par défaut)
//   interetsAnnee1        <- interets_annee1
//   capitalAnnee1         <- capital_annee1
//   tauxIS                <- taux_is
//   seuilIS                <- taux_is_seuil
//   (Sprint 14, nouvelles clés, présentes seulement pour un scénario détaillé :)
//   chargesCoproInitiales      <- charges_copro_initiales
//   assurancePnoInitiale       <- assurance_pno_initiale
//   honorairesGeranceInitiales <- honoraires_gerance_initiales
//   gliInitiales               <- gli_initiales
//   taxeFonciereInitiale       <- taxe_fonciere_initiale

// R-002.M-CORRECTIF — Checkpoint 7 (Revente v1.1) : ajout du contrat de
// données Scenario.revente = { mode, prixRevente, tauxRevalorisation }.
// Modes : "prix_saisi" (prix de revente explicite) | "revalorisation"
// (revente simulée via un taux). AUCUNE formule n'est implémentée ici — le
// contrat de données et l'orchestration (Domain/Application) seulement,
// conformément à la consigne explicite du sprint. Le Financial Engine
// (computeSimulation) n'utilise PAS encore ce champ : la formule de calcul
// d'un flux de revente à partir de `revente` n'est spécifiée nulle part
// dans le code ou le référentiel actuel — GAP SIGNALÉ dans le rapport
// R-002.M-CORRECTIF, non inventé ici. Le moteur continue, comme avant, à
// dériver `valeur_venale`/`plus_value_latente`/`tri_avec_revente` à partir
// de Étude.parametresAnalyse.tauxRevalorisation (mécanisme existant,
// inchangé) — `revente` est un contrat orthogonal, pas encore consommé.
//
// Aucun champ legacy `simHypotheses` ne correspond à `revente` (recherché,
// absent) : ne round-trip pas encore vers/depuis le legacy tant qu'aucune
// UI ni Engine ne le consomme — évite d'inventer un mapping sans donnée
// source réelle (principe "ne pas déduire sans le code réel").
//
// "Ne pas confondre" (rappel du sprint) : valeur vénale du bien (résultat
// calculé existant, Financial Engine) ≠ prix de revente du scénario
// (nouvelle donnée d'ENTRÉE, hypothèse utilisateur pour une revente
// simulée) — deux concepts distincts, ce contrat ne remplace pas l'autre.
import { composantsAmortDefaut } from "./amortComposants.js";

export const REVENTE_MODES = Object.freeze({
  PRIX_SAISI: "prix_saisi",
  REVALORISATION: "revalorisation",
});

export function createRevente({
  mode = REVENTE_MODES.REVALORISATION,
  prixRevente = "",
  tauxRevalorisation = "",
} = {}) {
  return { mode, prixRevente, tauxRevalorisation };
}

export function createScenario({
  dureeProjection = 20,
  loyerInitial = "",
  chargesMensuelles = "",
  revalorisationCharges = "0",
  revalorisationLoyer = 1.5,
  tauxVacance = 5,
  chargesPctLoyers = 30,
  travauxAnnuels = "",
  dotationAmort = "",
  baseAmortissable = "",
  amortComposants = composantsAmortDefaut(),
  interetsAnnee1 = "",
  capitalAnnee1 = "",
  tauxIS = "",
  seuilIS = "",
  chargesCoproInitiales = "",
  assurancePnoInitiale = "",
  honorairesGeranceInitiales = "",
  gliInitiales = "",
  taxeFonciereInitiale = "",
  revente = {},
} = {}) {
  return {
    dureeProjection,
    loyerInitial,
    chargesMensuelles,
    revalorisationCharges,
    revalorisationLoyer,
    tauxVacance,
    chargesPctLoyers,
    travauxAnnuels,
    dotationAmort,
    baseAmortissable,
    amortComposants,
    interetsAnnee1,
    capitalAnnee1,
    tauxIS,
    seuilIS,
    chargesCoproInitiales,
    assurancePnoInitiale,
    honorairesGeranceInitiales,
    gliInitiales,
    taxeFonciereInitiale,
    revente: createRevente(revente),
  };
}
