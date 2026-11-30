// ─── APPLICATION · projectionPeriodes ───────────────────────────────────────
// Sprint R-002.N6. Représentation annuelle canonique (Periode[]) du résultat
// d'une Projection, pour converger vers le même dataset annuel que le
// Rétrospectif (Periode = { annee, donnees }, cf. domain/periode.js).
//
// Couche pure : aucune formule, aucun import du moteur, aucun accès
// stockage / React. Le moteur (computeSimulation) n'est pas modifié et ne
// connaît pas le contrat Domain ; le Domain n'importe pas le moteur. Cette
// conversion vit dans Application, entre les deux.
//
// RÈGLE : ne rien inventer. Seules les valeurs que le modèle Projection produit
// réellement (ou impose explicitement) sont reportées, telles quelles. Un
// champ rétrospectif absent du modèle Projection reste ABSENT de `donnees`
// (clé non créée) — jamais 0, jamais "", jamais une estimation.
//
// ─── Matrice de convergence des 14 champs annuels rétrospectifs ─────────────
// Vérifiée sur le code réel (R-002.N6 puis R-002.N7) : computeSimulation,
// libellés du Scénario dans Return-v3_57.jsx (TabSimHypotheses), computeAllYears.
//   DISPONIBLE_DIRECT                 valeur de la ligne de résultat (a ≥ 1),
//                                     reportée telle quelle (le nom moteur peut
//                                     différer du nom rétrospectif).
//   DISPONIBLE_DERIVE_EXPLICITEMENT   valeur imposée par le modèle et démontrée
//                                     dans le code, mais non présente telle
//                                     quelle dans la ligne de résultat.
//   AGREGE_DANS_MECANISME_EXISTANT    (plus utilisé depuis le Sprint 14 : les cinq postes de
//                                     charges sont désormais produits individuellement.
//                                     Statut conservé dans l'énumération par compatibilité.)
//   ABSENT_DU_MODELE_PROJECTION       le modèle Projection ne produit pas ce
//                                     poste : champ non renseigné.
//
// Propagation : année 1 = référence ; années suivantes = reconduction, sauf règle
// existante du modèle (loyers et CINQ postes de charges revalorisés par le MÊME coefficient
// (1 + revalorisation_loyer)^(a-1), échéancier des prêts, IS recalculé, travaux reconduits).
// Aucun taux d'évolution par poste n'existe ni n'est créé.

import { createPeriode } from "../domain/periode.js";
import { CHAMPS_ANNUELS } from "../domain/champsAnnuels.js";

export const STATUT_CONVERGENCE = Object.freeze({
  DIRECT: "DISPONIBLE_DIRECT",
  DERIVE: "DISPONIBLE_DERIVE_EXPLICITEMENT",
  AGREGE: "AGREGE_DANS_MECANISME_EXISTANT",
  ABSENT: "ABSENT_DU_MODELE_PROJECTION",
});

const { DIRECT, DERIVE, AGREGE, ABSENT } = STATUT_CONVERGENCE;

const entry = (statut, source, annee1, anneesSuivantes, justification) =>
  Object.freeze({ statut, source, annee1, anneesSuivantes, justification });

const JUSTIF_POSTE =
  "Sprint 14 : poste produit INDIVIDUELLEMENT par le moteur à partir de son montant initial (hypothèse explicite du Scénario détaillé) ; aucune ventilation de charges_pct_loyers. Absent de la Periode si le montant initial est non renseigné (\"\") et pour un ancien scénario sans hypothèses détaillées (fallback d'ancien modèle : aucune valeur inventée).";
const ANNEE1_POSTE = "montant initial du poste (hypothèse du Scénario, tel que saisi, en €/an)";
const SUIV_POSTE = "montant initial × (1 + revalorisation_loyer)^(a−1) : même coefficient que les loyers, aucun taux propre au poste";
const ABSENT_PLACEHOLDER =
  "Le moteur émet la constante littérale 0 dans la ligne de résultat, indépendante de toute hypothèse, et n'ajoute jamais ce poste aux produits (produits = loyers effectifs) : valeur de remplissage structurelle, champ NON MODÉLISÉ. Ce n'est pas un « zéro économique » (≠ non renseigné).";

export const MATRICE_CONVERGENCE_PROJECTION = Object.freeze({
  loyers_hc: entry(DIRECT, "results[a].loyers_hc",
    "loyer_initial × 12 × (1 − taux_vacance)",
    "revalorisation existante : loyer_initial × 12 × (1 + revalorisation_loyer)^(a−1) × (1 − taux_vacance)",
    "Sémantique équivalente confirmée : le champ rétrospectif est « Total loyers nets encaissés » (produits = loyers_hc + …) et la Projection exprime les loyers effectivement encaissés après vacance. Seules les valeurs diffèrent (simulé vs réel)."),
  // Sprint 24C — mise à jour de la documentation (le périmètre de la convergence/comparaison est INCHANGÉ) : le moteur alimente désormais
  // results[a].charges_encaissees = charges_mensuelles × 12 × (1 + revalorisation_loyer)^(a−1) × (1 − taux_vacance), part « charges » du
  // loyer CC, et l'INCLUT dans produits (produits = loyers_hc + charges_encaissees, convention du Rétrospectif). Ce champ n'est
  // volontairement PAS reporté dans la Periode (la comparaison Projection/Rétrospectif continue de comparer loyers HC contre loyers HC) ;
  // son report éventuel relève d'un arbitrage distinct. Il vaut 0 tant que charges_mensuelles est vide.
  charges_encaissees: entry(ABSENT, null, "non reporté dans la Periode", "non reporté dans la Periode", "Sprint 24C : valeur calculée par le moteur (part « charges » du loyer CC, incluse dans produits) mais NON reportée dans la Periode par décision de périmètre ; vaut 0 si charges_mensuelles est vide. Ce n'est pas un « zéro économique »."),
  autres_produits: entry(ABSENT, null, "non modélisé", "non modélisé", ABSENT_PLACEHOLDER),
  charges_copro: entry(DIRECT, "results[a].charges_copro", ANNEE1_POSTE, SUIV_POSTE, JUSTIF_POSTE),
  travaux: entry(DERIVE, "simHypotheses.travaux_annuels",
    "travaux_annuels (tel que saisi)",
    "reconduit à l'identique (année N = année 1, aucune évolution)",
    "charges_exploit = charges courantes + travaux_annuels : travaux_annuels est ajouté tel quel et constant chaque année. Valeur reportée telle que saisie (pas de conversion)."),
  assurance_pno: entry(DIRECT, "results[a].assurance_pno", ANNEE1_POSTE, SUIV_POSTE, JUSTIF_POSTE),
  honoraires_gerance: entry(DIRECT, "results[a].honoraires_gerance", ANNEE1_POSTE, SUIV_POSTE, JUSTIF_POSTE),
  gli: entry(DIRECT, "results[a].gli", ANNEE1_POSTE, SUIV_POSTE, JUSTIF_POSTE),
  taxe_fonciere: entry(DIRECT, "results[a].taxe_fonciere", ANNEE1_POSTE, SUIV_POSTE, JUSTIF_POSTE),
  dotation_amortissement: entry(DIRECT, "results[a].dotation_amort",
    "dotation_amort saisie, sinon base amortissable / durée d'amortissement",
    "reconduite à l'identique (constante sur la durée de projection)",
    "Dotation annuelle simulée : champ de la ligne de résultat, nom moteur différent."),
  interets_emprunt: entry(DIRECT, "results[a].interets",
    "tableau d'amortissement des prêts (repli : interets_annee1)",
    "échéancier des prêts (intérêts décroissants) ; repli : reconduit à l'identique",
    "Intérêts de l'année : champ de la ligne de résultat, nom moteur différent."),
  adi: entry(DIRECT, "results[a].adi",
    "somme (capital initial × taux ADI) des prêts",
    "reconduite à l'identique (constante)",
    "Assurance emprunteur annuelle : champ homonyme de la ligne de résultat."),
  capital_rembourse: entry(DIRECT, "results[a].capital_rembourse",
    "tableau d'amortissement des prêts (repli : capital_annee1)",
    "échéancier des prêts (capital croissant) ; repli : reconduit à l'identique",
    "Même grandeur que côté rétrospectif : quand la saisie rétrospective « capital_rembourse_saisi » (nom historique) est vide, computeAllYears utilise lui aussi le capital du tableau d'amortissement. Nuance de provenance uniquement : valeur calculée (Projection) vs saisie (Rétrospectif) ; le nom du champ rappelle l'origine de saisie."),
  is: entry(DIRECT, "results[a].is",
    "IS calculé sur le résultat simulé de l'année",
    "recalculé chaque année (barème taux réduit / normal) : suit les résultats, pas de reconduction",
    "Impôt sur les sociétés simulé : champ homonyme de la ligne de résultat."),
});

// Sprint 14 — charges_courantes_agregees n'est PLUS reporté dans les Periode projetées (ni comme champ
// canonique, ni comme valeur de compatibilité) : la Projection produit désormais les cinq postes
// individuellement. L'agrégat reste une valeur DÉRIVÉE, calculée à la volée à partir des cinq postes
// (application/chargesCourantesAgregees.js), jamais stockée dans une Periode.

// Champs DIRECT : champ rétrospectif → champ de la ligne de résultat.
const SOURCES_DIRECTES = Object.freeze(
  Object.fromEntries(
    CHAMPS_ANNUELS
      .filter((c) => MATRICE_CONVERGENCE_PROJECTION[c].statut === DIRECT)
      .map((c) => [c, MATRICE_CONVERGENCE_PROJECTION[c].source.replace("results[a].", "")])
  )
);

const has = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);

/**
 * projectionResultsToPeriodes — résultat de computeSimulation → Periode[].
 *
 * - Pure : ne mute ni `results` ni `simHypotheses`, retourne de nouveaux objets.
 * - Une Periode par année d'exploitation (annee ≥ 1), dans l'ordre des résultats.
 * - AN.0 EXCLU : la ligne annee 0 du moteur est l'investissement initial
 *   (capital_rembourse = capital emprunté, ftdi = apport, etc.), pas une année
 *   d'exploitation ; ses zéros (dotation, intérêts, IS…) sont structurels, pas
 *   simulés. Le Rétrospectif ne le représente pas non plus dans Periode[]
 *   (computeAllYears le recompose depuis le bien). An.0 reste intact dans
 *   `results`.
 * - Valeurs reportées exactement (0, "", undefined, null conservés) ; aucune
 *   clé n'est créée pour un champ absent du modèle Projection : un poste de charge au montant
 *   initial non renseigné, ou un ancien scénario sans hypothèses détaillées, n'a pas de clé.
 *   Les cinq postes sont reportés individuellement ; charges_courantes_agregees n'est JAMAIS
 *   ajouté (valeur dérivée, hors Periode).
 * - Chaque Periode est construite par createPeriode (contrat commun).
 *
 * @param {Array} results       résultat de computeSimulation
 * @param {Object} [simHypotheses] hypothèses de simulation (forme moteur) —
 *        uniquement pour le champ DERIVE `travaux` (travaux_annuels), reporté
 *        tel que saisi.
 * @returns {Array<{annee:number, donnees:Object}>}
 */
export function projectionResultsToPeriodes(results, simHypotheses) {
  if (!Array.isArray(results)) return [];
  const periodes = [];
  for (const row of results) {
    if (!row || row.annee === 0) continue;
    const donnees = {};
    for (const [champ, source] of Object.entries(SOURCES_DIRECTES)) {
      if (has(row, source)) donnees[champ] = row[source];
    }
    if (has(simHypotheses, "travaux_annuels")) donnees.travaux = simHypotheses.travaux_annuels;
    periodes.push(createPeriode({ annee: row.annee, donnees }));
  }
  return periodes;
}
