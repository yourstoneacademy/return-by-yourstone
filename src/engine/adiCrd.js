// ─── FINANCIAL ENGINE · adiCrd ──────────────────────────────────────────────
// Sprint 25 — ADI (assurance décès-invalidité) calculée sur le CAPITAL RESTANT DÛ, convention arbitrée par le fondateur :
//   ADI de l'année a = taux ADI annuel × CRD du prêt au DÉBUT de l'année a   (taux saisi « % du capital/an »)
// • le CRD provient de l'échéancier réel du prêt (buildAmortissement) : il décroît avec les remboursements ;
// • prêt terminé (année > durée, CRD nul) : ADI = 0 ; plusieurs prêts : chaque prêt avec son propre CRD et son propre taux ;
// • année 1 : CRD début = capital initial, donc ADI = capital × taux (même valeur qu'avant le Sprint 25) ;
// • prêt à taux nominal 0 % (Sprint 43) : buildAmortissement produit désormais l'échéancier linéaire (capital ÷ n par mois), le CRD de début d'année
//   est lu comme pour tout autre prêt ; le repli linéaire ci-dessous ne sert plus que si le taux est ABSENT (aucun échéancier : comportement antérieur conservé) ;
// • différé et remboursement anticipé : non modélisés par l'application.
import { buildAmortissement } from "./buildAmortissement.js";

// CRD de début d'année pour les années 1..durée (tableau indexé a − 1). Au-delà : 0.
export function crdDebutParAnnee(capital, tauxAnnuel, dureeAns) {
  if (!(capital > 0) || !(dureeAns > 0)) return [];
  const tab = buildAmortissement(capital, tauxAnnuel, dureeAns);
  if (tab.length > 0) return tab.map((r) => r.crd_debut);
  return Array.from({ length: Math.floor(dureeAns) }, (_, i) => capital * (1 - i / dureeAns));   // prêt à 0 %
}

// ADI d'un prêt pour l'année a (1-based).
export function adiAnneePret(crdDebut, tauxAdiAnnuel, a) {
  if (!(tauxAdiAnnuel > 0)) return 0;
  return tauxAdiAnnuel * (crdDebut[a - 1] || 0);
}

// ADI cumulée sur toute la vie du prêt (alimente « Coût total assurance incluse » du formulaire Bien).
export function adiTotalPret(crdDebut, tauxAdiAnnuel) {
  if (!(tauxAdiAnnuel > 0)) return 0;
  return crdDebut.reduce((s, crd) => s + tauxAdiAnnuel * crd, 0);
}
