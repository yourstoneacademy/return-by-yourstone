// ─── DOMAIN · Acquisition ───────────────────────────────────────────────────
// R-002.M — Model Freeze v1.0. Conditions d'achat du bien — indépendant de
// React/stockage.
//
// Contrat (noms canoniques exacts) :
//   prixAchat, fraisNotaire, fraisAgence, travauxAcquisition,
//   valeurMobilier, valeurVenaleAcquisition.
//
// Sprint 13 — `anneeAchat` n'est PLUS porté par Acquisition : la source de vérité unique
// de l'année d'achat est Trajectoire.anneeAchat (repère temporel commun aux deux modes).
// La duplication Acquisition/Trajectoire du Model Freeze est supprimée du domaine
// canonique. Le legacy conserve bien.annee_achat : l'adaptateur le convertit vers
// Trajectoire.anneeAchat (lecture) et l'écrit depuis Trajectoire (écriture).
//
// Correspondance avec l'objet `bien` legacy (Return-v3_57.jsx) :
//   (anneeAchat : voir Trajectoire.anneeAchat <- bien.annee_achat)
//   prixAchat                <- bien.prix_achat
//   fraisNotaire              <- bien.frais_notaire
//   fraisAgence               <- bien.frais_agence
//   travauxAcquisition        <- bien.travaux_acquisition
//   valeurMobilier             <- bien.valeur_mobilier
//   valeurVenaleAcquisition    <- bien.valeur_venale_acquisition
//     (le moteur de calcul actuel retombe sur `prixAchat` si non
//     renseignée — comportement du moteur, non reproduit ici : le domaine
//     ne calcule rien.)

export function createAcquisition({
  prixAchat = "",
  fraisNotaire = "",
  fraisAgence = "",
  travauxAcquisition = "",
  valeurMobilier = "",
  valeurVenaleAcquisition = "",
} = {}) {
  return {
    prixAchat,
    fraisNotaire,
    fraisAgence,
    travauxAcquisition,
    valeurMobilier,
    valeurVenaleAcquisition,
  };
}
