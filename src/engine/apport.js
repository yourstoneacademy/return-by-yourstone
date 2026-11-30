// ─── FINANCIAL ENGINE · apport ──────────────────────────────────────────────
// Sprint 24C — SOURCE UNIQUE de l'apport et des frais bancaires.
//   apport en fonds propres requis = coût d'acquisition + frais bancaires − montant total emprunté
// (Sprint 44 : coût d'acquisition = prix FAI + notaire + travaux, cf. coutAcquisition.js)
// Frais bancaires = frais de caution / hypothèque + frais de dossier, de TOUS les prêts d'un montant > 0.
// Convention (confirmée par le fondateur, déjà celle du moteur Rétrospectif) : ces frais sont PAYÉS COMPTANT par
// l'investisseur, ils ne sont pas financés par l'emprunt ; ils s'ajoutent donc au besoin d'apport.
// Le coût d'acquisition et l'apport sont deux agrégats distincts : les frais bancaires ne sont pas dans le coût.
// `brut` peut être négatif (emprunts > coût + frais) : l'écran l'affiche avec une alerte ; les moteurs
// utilisent `apport` = max(0, brut), convention préexistante conservée.
import { parseNum } from "./parseNum.js";
import { coutTotalAcquisition } from "./coutAcquisition.js";

const pretsActifs = (bien) => ((bien && bien.prets) || []).filter((p) => parseNum(p.montant_emprunt) > 0);

export function capitalEmprunteTotal(bien) {
  return pretsActifs(bien).reduce((s, p) => s + parseNum(p.montant_emprunt), 0);
}

export function fraisBancairesTotal(bien) {
  return pretsActifs(bien).reduce((s, p) => s + parseNum(p.frais_caution) + parseNum(p.frais_dossier), 0);
}

export function detailApport(bien) {
  const cout = coutTotalAcquisition(bien);
  const fraisBancaires = fraisBancairesTotal(bien);
  const emprunts = capitalEmprunteTotal(bien);
  const brut = cout + fraisBancaires - emprunts;
  return { cout, fraisBancaires, emprunts, brut, apport: Math.max(0, brut) };
}

// ─── Sprint 44 — AFFECTATION STRICTE DE L'APPORT : SOURCE UNIQUE ─────────────────────────────────────────────────────────────────────────────
// Ordre de priorité validé par le Product Owner (jamais modifié selon la nature des prêts ni l'affichage) :
//   A = apport requis plafonné à 0 (max(0, brut)) ; F = frais bancaires ; N = frais de notaire ; T = travaux à l'acquisition ; P = prix d'achat FAI.
//   Priorité 1  AF = min(A, F)          S1 = max(A − AF, 0)      apport aux frais bancaires
//   Priorité 2  AA = min(S1, N + T)     S2 = max(S1 − AA, 0)     apport aux frais liés à l'acquisition (notaire + travaux)
//   Priorité 3  AI = min(S2, P)         AN = max(S2 − AI, 0)     apport à l'investissement (prix FAI) ; solde non affecté éventuel (AN), jamais forcé dans un poste
//   Total affecté = AF + AA + AI (= A tant que AN = 0, ce qui est toujours le cas avec des emprunts ≥ 0 : A ≤ F + N + T + P).
// Les capacités de chaque poste sont bornées à 0 (une saisie négative n'ouvre pas de capacité d'affectation).
//
// `fluxInvestissement` = A − (N + T) − F, NON plafonné : identité comptable de l'An.0 (CAF An.0 = −(N + T + F) ; FTDi An.0 = −A ⇒ FTDi An.0 = CAF An.0 −
// fluxInvestissement). Il vaut AI tant que les emprunts ne dépassent pas le prix (E ≤ P) ; sinon il est négatif (une partie des frais est alors financée
// par l'emprunt : l'affectation pédagogique n'en tient pas compte, l'An.0 comptable oui). Il est LU par le moteur (An.0) et par les tableaux patrimoniaux
// pour qu'aucun frais ne soit compté deux fois ; ce n'est pas un second calcul de l'apport : c'est la même décomposition.
export function decompositionApport(bien) {
  const b = bien || {};
  const { cout, fraisBancaires, emprunts, brut, apport } = detailApport(b);
  const prixFai = parseNum(b.prix_achat);
  const fraisNotaire = parseNum(b.frais_notaire);
  const travaux = parseNum(b.travaux_acquisition);
  const pos = (x) => (x > 0 ? x : 0);
  const A = apport;
  const apportFraisBancaires = Math.min(A, pos(fraisBancaires));
  const s1 = Math.max(A - apportFraisBancaires, 0);
  const apportFraisAcquisition = Math.min(s1, pos(fraisNotaire + travaux));
  const s2 = Math.max(s1 - apportFraisAcquisition, 0);
  const apportInvestissementPrix = Math.min(s2, pos(prixFai));
  const apportNonAffecte = Math.max(s2 - apportInvestissementPrix, 0);
  return {
    coutAcquisition: cout,
    montantEmprunte: emprunts,
    apportRequisBrut: brut,
    apportRequis: A,
    fraisBancaires, fraisNotaire, travaux, fraisAcquisition: fraisNotaire + travaux, prixFai,
    apportFraisBancaires,
    apportFraisAcquisition,
    apportInvestissement: apportInvestissementPrix,
    apportNonAffecte,
    totalAffecte: apportFraisBancaires + apportFraisAcquisition + apportInvestissementPrix,
    fluxInvestissement: A - (fraisNotaire + travaux) - fraisBancaires,
  };
}

// Décomposition de l'apport pour l'An.0 comptable (Projection) — vue de compatibilité sur `decompositionApport` (Sprint 32, adaptée Sprint 44) :
//   charges d'exploitation = frais de notaire + travaux à l'acquisition   (Sprint 44 : les frais d'agence, compris dans le prix FAI, n'y figurent plus)
//   résultat financier     = − total des frais bancaires (la valeur `fraisBancaires` ci-dessous est positive)
//   investissement         = apport − charges d'exploitation − frais bancaires  (= fluxInvestissement, non plafonné)
export function detailInvestissementAn0(bien) {
  const d = decompositionApport(bien);
  return {
    fraisNotaire: d.fraisNotaire, travaux: d.travaux,
    chargesExploitation: d.fraisAcquisition,
    fraisBancaires: d.fraisBancaires,
    apport: d.apportRequis, brut: d.apportRequisBrut,
    investissement: d.fluxInvestissement,
  };
}

// « Apport à l'investissement – Financement du bien » (Récapitulatif de Bien & Financement, référence des tableaux Plus-value) — lecture de
// `decompositionApport(...).fluxInvestissement` : apport − notaire − travaux − frais bancaires, identique en Projection et en Rétrospectif depuis le Sprint 44
// (les frais d'agence n'entrent plus dans le calcul : l'asymétrie Projection / Rétrospectif du Sprint correctif Plus-value disparaît). Le paramètre
// `isSimulation` est conservé pour compatibilité d'appel ; il n'a plus d'effet. Dans les deux modes : CAF An.0 − apport à l'investissement = − apport.
export function apportInvestissement(bien, isSimulation) { // eslint-disable-line no-unused-vars
  return decompositionApport(bien).fluxInvestissement;
}
