// ─── DOMAIN · champsAnnuels ─────────────────────────────────────────────────
// Contrat annuel COMMUN Projection / Rétrospectif — Sprint 13 (Model Freeze V2).
//
// Le contrat reste UNIQUE : Periode = { annee, donnees } (cf. periode.js). Ce fichier ne définit
// aucun nouveau type : il documente le vocabulaire de `donnees`, identique dans les deux modes.
// Projection et Rétrospectif utilisent EXACTEMENT la même structure ; la différence est la
// manière dont les valeurs sont construites :
//   - Projection   : valeurs SIMULÉES par le moteur à partir des hypothèses ;
//   - Rétrospectif : valeurs OBSERVÉES (données réelles saisies).
//
// Provenance (simulé vs observé) : PAS de champ `provenance` dans Periode. Le mode de l'Étude la
// détermine (observedData n'existe qu'en rétrospectif ; les périodes projetées sont calculées à
// part, jamais persistées).
//
// Contrat canonique (14 champs) :
//   PRODUITS        loyers_hc, charges_encaissees, autres_produits
//   CHARGES         charges_copro, travaux, assurance_pno, honoraires_gerance, gli, taxe_fonciere
//   AMORTISSEMENT   dotation_amortissement
//   FINANCEMENT     interets_emprunt, adi, capital_rembourse
//   FISCALITÉ       is
//
// Points de vocabulaire (Sprint 13, complétés au Sprint 14) :
//   • capital_rembourse est le nom CANONIQUE de la quantité « capital remboursé de l'année ».
//     Le nom historique capital_rembourse_saisi n'existe plus que côté legacy ; la conversion
//     est explicite et vit dans adapters/periodeLegacy.js (Legacy → Adapter → Domaine).
//   • charges_courantes_agregees n'est PAS un champ canonique : c'est une valeur DÉRIVÉE,
//     somme des cinq postes de charges courantes (cf. DERIVES ci-dessous), calculée à la volée,
//     jamais persistée comme champ du contrat.
//   • Les cinq postes charges_copro / assurance_pno / honoraires_gerance / gli / taxe_fonciere
//     sont COMMUNS aux deux modes. Sprint 14 : la Projection les produit INDIVIDUELLEMENT à partir
//     de cinq montants initiaux explicites du Scénario, revalorisés par le même coefficient que les
//     loyers (aucun taux par poste, aucune ventilation de charges_pct_loyers). Un poste dont le
//     montant initial n'est pas renseigné reste ABSENT de la Periode ; un ancien scénario (sans ces
//     hypothèses) n'en produit aucun (fallback d'ancien modèle, rien d'inventé).

import { CHAMPS_ANNUELS_RETROSPECTIFS } from "./periode.js";

export const CHAMP_CAPITAL_REMBOURSE = "capital_rembourse";

export const POSTES_CHARGES_COURANTES = Object.freeze([
  "charges_copro", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere",
]);

// Valeur dérivée (non canonique) : agrégat des cinq postes de charges courantes, HORS travaux.
export const CHAMP_CHARGES_COURANTES_AGREGEES = "charges_courantes_agregees";

// Contrat annuel canonique, dans l'ordre produits → charges → amortissement → financement → fiscalité.
export const CHAMPS_ANNUELS = Object.freeze([
  "loyers_hc", "charges_encaissees", "autres_produits",
  "charges_copro", "travaux", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere",
  "dotation_amortissement",
  "interets_emprunt", "adi", CHAMP_CAPITAL_REMBOURSE,
  "is",
]);

// @deprecated (Sprint 13) — ancien ensemble « 14 + agrégat ». L'agrégat n'est plus un champ
// canonique : ce nom est conservé comme simple alias du contrat canonique pour ne pas casser
// les imports existants.
export const CHAMPS_ANNUELS_CONVERGENTS = CHAMPS_ANNUELS;

// Historique : les 14 clés legacy (initAnnee) — CHAMPS_ANNUELS_RETROSPECTIFS (periode.js) —
// restent la liste des clés de saisie legacy ; elles ne diffèrent du contrat canonique que par
// capital_rembourse_saisi (legacy) ↔ capital_rembourse (canonique).
export const CHAMPS_ANNUELS_LEGACY = CHAMPS_ANNUELS_RETROSPECTIFS;

// ─── Statuts ────────────────────────────────────────────────────────────────
// statut : place du champ dans le CONTRAT. Les 14 champs canoniques sont tous COMMUN.
export const STATUT_CHAMP_ANNUEL = Object.freeze({ COMMUN: "COMMUN" });

// projection : ce que la Projection produit AUJOURD'HUI pour ce champ (distinct du contrat).
export const DISPONIBILITE_PROJECTION = Object.freeze({
  PRODUIT: "PRODUIT_PAR_LE_MOTEUR",          // valeur de la ligne de résultat
  DERIVE: "DERIVE_EXPLICITEMENT",            // imposée par le modèle (hypothèse reportée telle quelle)
  AGREGE: "AGREGE_NON_VENTILE",              // modélisée seulement dans l'agrégat charges_pct_loyers
  NON_MODELISE: "NON_MODELISE",              // le moteur n'émet qu'un 0 structurel de remplissage
});

const { COMMUN } = STATUT_CHAMP_ANNUEL;
const P = DISPONIBILITE_PROJECTION;

const champ = (projection, sourceProjection, sourceRetrospectif, comparable, justification) =>
  Object.freeze({ statut: COMMUN, projection, sourceProjection, sourceRetrospectif, comparable, justification });

const POSTE_JUSTIF =
  "Champ COMMUN aux deux modes, comparable poste à poste. Rétrospectif : valeur saisie. Projection (Sprint 14) : montant initial explicite du Scénario (€/an, année 1), puis × (1 + revalorisationLoyer/100)^(N-1) — même coefficient que les loyers, aucun taux par poste, aucune ventilation de charges_pct_loyers. Absent de la Periode projetée si le montant initial n'est pas renseigné ou pour un ancien scénario sans hypothèses détaillées.";
const NON_MODELISE_JUSTIF =
  "Champ COMMUN au contrat. Rétrospectif : valeur observée lorsqu'elle existe. Projection : comportement actuel du moteur conservé (0 structurel de remplissage, jamais ajouté aux produits) : non reporté dans les Periode projetées — ce 0 n'est pas une donnée économique. Aucune hypothèse de projection créée.";

// Matrice canonique : 14 champs, tous COMMUN ; `comparable` = comparable Projection ↔ Rétrospectif
// (même grandeur, même unité, valeur disponible dans les deux modes). Sprint 14 : les cinq postes de
// charges sont désormais comparables individuellement.
export const MATRICE_CANONIQUE_CHAMPS_ANNUELS = Object.freeze({
  loyers_hc: champ(P.PRODUIT, "results[a].loyers_hc", "donnees.loyers_hc (saisie)", true,
    "Rétrospectif = « Total loyers nets encaissés » ; Projection = loyers effectivement encaissés après vacance. Même grandeur, même unité (€/an)."),
  charges_encaissees: champ(P.NON_MODELISE, null, "donnees.charges_encaissees (saisie)", false, NON_MODELISE_JUSTIF),
  autres_produits: champ(P.NON_MODELISE, null, "donnees.autres_produits (saisie)", false, NON_MODELISE_JUSTIF),
  charges_copro: champ(P.PRODUIT, "results[a].charges_copro", "donnees.charges_copro (saisie)", true, POSTE_JUSTIF),
  travaux: champ(P.DERIVE, "simHypotheses.travaux_annuels (reconduit)", "donnees.travaux (saisie)", true,
    "Même grandeur (travaux de l'année, €/an). Toujours séparé des charges courantes : charges_exploit = charges courantes + travaux dans les deux moteurs."),
  assurance_pno: champ(P.PRODUIT, "results[a].assurance_pno", "donnees.assurance_pno (saisie)", true, POSTE_JUSTIF),
  honoraires_gerance: champ(P.PRODUIT, "results[a].honoraires_gerance", "donnees.honoraires_gerance (saisie)", true, POSTE_JUSTIF),
  gli: champ(P.PRODUIT, "results[a].gli", "donnees.gli (saisie)", true, POSTE_JUSTIF),
  taxe_fonciere: champ(P.PRODUIT, "results[a].taxe_fonciere", "donnees.taxe_fonciere (saisie)", true, POSTE_JUSTIF),
  dotation_amortissement: champ(P.PRODUIT, "results[a].dotation_amort", "donnees.dotation_amortissement (saisie)", true,
    "Dotation aux amortissements de l'année (€/an) : même grandeur, nom moteur Projection différent."),
  interets_emprunt: champ(P.PRODUIT, "results[a].interets", "donnees.interets_emprunt (saisie)", true,
    "Intérêts d'emprunt de l'année (€/an) : même grandeur."),
  adi: champ(P.PRODUIT, "results[a].adi", "donnees.adi (saisie)", true,
    "Assurance emprunteur de l'année (€/an) : même grandeur."),
  [CHAMP_CAPITAL_REMBOURSE]: champ(P.PRODUIT, "results[a].capital_rembourse (tableau de prêts)", "donnees.capital_rembourse (saisie > 0 ; sinon tableau de prêts)", true,
    "Nom CANONIQUE (Sprint 13). Même grandeur économique : capital remboursé dans l'année ; seule la PROVENANCE diffère (saisie en Rétrospectif, tableau de prêts en Projection). Quand la saisie est vide (ou ≤ 0), computeAllYears utilise le tableau : une saisie à 0 est traitée comme « non saisie ». Le nom historique de la saisie est converti à la frontière (adapters/periodeLegacy.js)."),
  is: champ(P.PRODUIT, "results[a].is", "donnees.is (saisie ; vide = estimation théorique)", true,
    "Impôt sur les sociétés de l'année (€/an) : même grandeur. En Rétrospectif, un champ vide signifie « estimé par le moteur », pas zéro."),
});

// ─── Valeurs dérivées (hors contrat) ─────────────────────────────────────────
// Calculées à partir des champs canoniques, jamais stockées comme champ du contrat annuel.
export const DERIVES = Object.freeze({
  [CHAMP_CHARGES_COURANTES_AGREGEES]: Object.freeze({
    formule: "charges_copro + assurance_pno + honoraires_gerance + gli + taxe_fonciere",
    postes: POSTES_CHARGES_COURANTES,
    comparable: false,
    justification: "Somme des cinq postes de charges courantes, HORS travaux (€/an), calculée à la volée (application/chargesCourantesAgregees.js), jamais stockée dans une Periode ni comparée en tant que champ : la comparaison se fait poste à poste (Sprint 14). Règle de données manquantes (N10) : au moins un poste renseigné → les postes vides comptent 0 ; les cinq vides ou absents → agrégat manquant.",
  }),
});

// Champs comparables Projection ↔ Rétrospectif : champs canoniques comparables, puis valeurs
// dérivées comparables (aucune depuis le Sprint 14 : l'agrégat n'est plus un champ de comparaison). Un champ est comparable si : il existe dans les deux modes, avec la même
// grandeur économique, la même unité, une sémantique compatible et sans transformation arbitraire.
export const CHAMPS_COMPARABLES = Object.freeze([
  ...Object.keys(MATRICE_CANONIQUE_CHAMPS_ANNUELS).filter((c) => MATRICE_CANONIQUE_CHAMPS_ANNUELS[c].comparable),
  ...Object.keys(DERIVES).filter((c) => DERIVES[c].comparable),
]);

export const estChampComparable = (nom) => CHAMPS_COMPARABLES.includes(nom);
export const estChampDerive = (nom) => Object.prototype.hasOwnProperty.call(DERIVES, nom);
