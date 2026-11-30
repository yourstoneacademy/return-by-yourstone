// ─── FINANCIAL ENGINE · coutAcquisition ─────────────────────────────────────
// SOURCE UNIQUE du coût d'acquisition (Sprint 24B/24C ; règle redéfinie au Sprint 44 — décision du fondateur : convention FAI).
//
//   coût d'acquisition = prix d'achat (FAI) + frais de notaire + travaux à l'acquisition
//
// • Le prix saisi est le prix d'achat FAI (frais d'agence inclus) : c'est la référence de prix du bien dans Return.
// • Les frais d'agence et la valeur du mobilier restent saisissables mais sont INFORMATIFS : déjà compris dans le prix FAI, ils ne s'ajoutent à aucun
//   total (coût, apport, investissement, immobilisation, patrimoine, plus-value, revente). `detailCoutAcquisition` continue de les RETOURNER (information,
//   compatibilité) mais ils ne contribuent pas à `total`.
// • Les frais bancaires NE font PAS partie du coût d'acquisition : poste séparé, ajouté dans la formule de l'apport (cf. apport.js).
// Historique : avant le Sprint 44, total = prix net vendeur + frais d'agence + notaire + travaux + mobilier.
import { parseNum } from "./parseNum.js";

export function detailCoutAcquisition(bien) {
  const b = bien || {};
  const prix = parseNum(b.prix_achat);
  const fraisAgence = parseNum(b.frais_agence);
  const fraisNotaire = parseNum(b.frais_notaire);
  const travaux = parseNum(b.travaux_acquisition);
  const mobilier = parseNum(b.valeur_mobilier);
  // fraisAgence et mobilier : informatifs (compris dans le prix FAI), volontairement absents du total.
  return { prix, fraisAgence, fraisNotaire, travaux, mobilier, total: prix + fraisNotaire + travaux };
}

export function coutTotalAcquisition(bien) {
  return detailCoutAcquisition(bien).total;
}
