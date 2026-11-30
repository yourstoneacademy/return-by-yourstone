// ─── APPLICATION · chargesCourantesAgregees ─────────────────────────────────
// Sprint 13 : rôle = CALCUL DÉRIVÉ (et compatibilité). charges_courantes_agregees n'est PAS un
// champ canonique du contrat annuel : c'est la somme des cinq postes communs aux deux modes,
// calculée à la volée à partir de Periode.donnees (observées ou projetées), jamais persistée.
// chargesCourantesAgregees(donnees) applique la règle N10 par défaut ; l'API historique
// (chargesCourantesAgregeesRetro / periodesRetroAvecChargesCourantes) est conservée telle quelle.
//
// Sprint R-002.N8 (historique). Agrégat des charges courantes côté Rétrospectif.
//
// charges_courantes_agregees = charges_copro + assurance_pno + honoraires_gerance
//                              + gli + taxe_fonciere        (€ / an, TRAVAUX EXCLUS)
//
// Justification (computeAllYears) : charges_exploit = copro + travaux + PNO +
// honoraires + GLI + TF, chaque poste lu par parseNum (même unité, signe conservé
// tel que saisi). L'agrégat est donc charges_exploit − travaux, à l'ordre de
// sommation près.
//
// Règle « ne rien inventer » : l'agrégat n'est calculé que si les 5 postes sont
// RENSEIGNÉS (ni undefined, ni null, ni vide). 0 et "0" sont des saisies
// valides. Un poste vide n'est PAS assimilé à 0 ici (alors que computeAllYears,
// lui, le compte pour 0 dans l'EBE) : c'est une décision produit à prendre, pas
// une règle à deviner. Dans ce cas la clé n'est pas créée.
//
// Couche pure : aucune mutation, pas de React ni de stockage. Calcul à la lecture :
// la valeur n'est PAS persistée dans observedData (donnée dérivée).

import { parseNum } from "../engine/index.js";
import { CHAMP_CHARGES_COURANTES_AGREGEES, POSTES_CHARGES_COURANTES } from "../domain/champsAnnuels.js";

const estRenseigne = (v) => v !== undefined && v !== null && String(v).trim() !== "";

/** Postes de charges courantes non renseignés dans `donnees` (liste vide = agrégat calculable). */
export function postesChargesManquants(donnees) {
  return POSTES_CHARGES_COURANTES.filter((p) => !estRenseigne(donnees?.[p]));
}

/**
 * Agrégat des 5 postes (nombre), ou undefined si l'agrégat est manquant.
 * - Par défaut (règle N8, inchangée) : undefined si au moins un poste n'est pas renseigné.
 * - { videEgalZero: true } (règle produit N9/N10, utilisée par le comparateur) :
 *     CAS A — au moins un poste renseigné : chaque poste vide ou absent contribue 0
 *             DANS CET AGRÉGAT UNIQUEMENT ; l'agrégat est la somme des cinq postes
 *             (parseNum). 0 et "0" sont des postes renseignés (agrégat = 0 possible).
 *     CAS B — les cinq postes tous vides / absents / blancs : agrégat MANQUANT
 *             (undefined), jamais 0.
 *   Ce n'est pas une règle générale « donnée manquante = zéro » : aucun autre champ
 *   annuel ne l'applique. Une chaîne d'espaces n'est pas un poste renseigné.
 */
export function chargesCourantesAgregeesRetro(donnees, { videEgalZero = false } = {}) {
  const manquants = postesChargesManquants(donnees);
  if (!videEgalZero && manquants.length > 0) return undefined;
  if (manquants.length === POSTES_CHARGES_COURANTES.length) return undefined; // CAS B
  return POSTES_CHARGES_COURANTES.reduce((s, p) => s + (estRenseigne(donnees?.[p]) ? parseNum(donnees[p]) : 0), 0);
}

/**
 * Periode[] rétrospectives → nouvelles Periode[] enrichies de
 * charges_courantes_agregees lorsqu'elle est calculable. Les postes individuels
 * et tous les autres champs sont conservés ; une valeur déjà présente sous la même
 * clé n'est jamais écrasée ; les entrées ne sont pas mutées.
 */
export function periodesRetroAvecChargesCourantes(periodes) {
  if (!Array.isArray(periodes)) return [];
  return periodes.map((p) => {
    const donnees = { ...p.donnees };
    if (!(CHAMP_CHARGES_COURANTES_AGREGEES in donnees)) {
      const agregat = chargesCourantesAgregeesRetro(p.donnees);
      if (agregat !== undefined) donnees[CHAMP_CHARGES_COURANTES_AGREGEES] = agregat;
    }
    return { annee: p.annee, donnees };
  });
}

/**
 * chargesCourantesAgregees — valeur DÉRIVÉE, règle N10 par défaut, applicable à toute
 * Periode.donnees (rétrospective ou projetée) :
 *   au moins un des cinq postes renseigné → somme, les postes vides comptent 0 ;
 *   les cinq postes tous vides / absents → undefined (agrégat manquant, jamais 0).
 * Les travaux ne sont jamais inclus. Aucune écriture, aucune persistance.
 */
export function chargesCourantesAgregees(donnees) {
  return chargesCourantesAgregeesRetro(donnees, { videEgalZero: true });
}
