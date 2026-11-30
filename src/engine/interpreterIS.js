// ─── FINANCIAL ENGINE · interpreterIS ───────────────────────────────────────
// Sprint 19 — SOURCE UNIQUE de l'interprétation de l'IS saisi en mode Rétrospectif.
// Utilisée par le moteur (computeAllYears), la prévisualisation comptable, la complétude et le contexte de synthèse :
// le montant utilisé et la provenance (saisi / estimé / invalide) ne peuvent donc pas diverger.
//
// Statuts :
//   ESTIME   — IS non renseigné : propriété absente, undefined, null, chaîne vide ou blanche (espaces / insécables).
//              → le moteur utilise l'IS théorique (formules fiscales inchangées).
//   SAISI    — nombre fini >= 0, ou chaîne de forme numérique >= 0 (zéro explicite compris : 0, "0", "00", "0,00").
//              → montant = valeur lue, jamais remplacée par l'estimation.
//   INVALIDE — toute valeur non vide qui n'est pas un nombre >= 0 valide ("abc", "12abc", "1e3", "-", "0 €", la chaîne
//              "null", un négatif, NaN, Infinity, booléen, objet…). Aucun montant, aucune estimation silencieuse :
//              le calcul Rétrospectif de l'étude n'est pas lancé (voir computeAllYears).
//
// Fonctions pures : aucune lecture de stockage, aucune mutation de l'entrée.

import { indexAnnees } from "./indexAnnees.js";

export const STATUT_IS = Object.freeze({ ESTIME: "estime", SAISI: "saisi", INVALIDE: "invalide" });

// Forme numérique valide (Sprint 18, alignée sur ce que parseNum lit sans troncature) : entier ou décimal (point ou
// virgule), signe moins en tête, « 5, » / « 5. » (saisie en cours) tolérés. Source unique, réutilisée par
// ui/completudeRetrospectif.js (statutValeur). Pour l'IS, un montant négatif est ensuite rejeté (voir interpreterIS).
export const FORME_NOMBRE_VALIDE = /^-?(\d+([.,]\d*)?|[.,]\d+)$/;

const estNonRenseigne = (v) =>
  v === undefined || v === null || (typeof v === "string" && v.replace(/[\s\u00A0]/g, "") === "");

export function interpreterIS(valeur) {
  if (estNonRenseigne(valeur)) return { statut: STATUT_IS.ESTIME, montant: null };
  if (typeof valeur === "number") {
    return Number.isFinite(valeur) && valeur >= 0
      ? { statut: STATUT_IS.SAISI, montant: valeur }
      : { statut: STATUT_IS.INVALIDE, montant: null };
  }
  if (typeof valeur !== "string") return { statut: STATUT_IS.INVALIDE, montant: null };
  const compact = valeur.replace(/[\s\u00A0]/g, "");
  if (!FORME_NOMBRE_VALIDE.test(compact)) return { statut: STATUT_IS.INVALIDE, montant: null };
  const n = parseFloat(compact.replace(",", "."));
  return Number.isFinite(n) && n >= 0
    ? { statut: STATUT_IS.SAISI, montant: n }
    : { statut: STATUT_IS.INVALIDE, montant: null };
}

// Années dont l'IS est INVALIDE : [{ annee, brut }] triées par année. `annees` : objet legacy ou Periode[].
export function anneesISInvalides(annees) {
  const idx = indexAnnees(annees);
  const out = [];
  for (const cle of Object.keys(idx)) {
    const d = idx[cle];
    if (!d || typeof d !== "object") continue;
    // Lecture directe : les périodes transmises au moteur peuvent être des vues dont les valeurs sont héritées par
    // prototype (domain/adapters/periodeLegacy.js → donneesVueMoteur) ; hasOwnProperty les ignorerait.
    const brut = d.is;
    if (interpreterIS(brut).statut === STATUT_IS.INVALIDE) out.push({ annee: Number(cle), brut });
  }
  return out.sort((a, b) => a.annee - b.annee);
}

// IS RETENU pour une année : décision unique partagée par le moteur (computeAllYears) et la prévisualisation comptable.
//   ESTIME   → { statut, is: isTheorique, saisi: false }
//   SAISI    → { statut, is: montant saisi (zéro compris), saisi: true }
//   INVALIDE → { statut, is: null, saisi: false }   (aucun montant : l'appelant doit suspendre le calcul)
export function determinerIS(valeurSaisie, isTheorique) {
  const { statut, montant } = interpreterIS(valeurSaisie);
  if (statut === STATUT_IS.SAISI) return { statut, is: montant, saisi: true };
  if (statut === STATUT_IS.ESTIME) return { statut, is: isTheorique, saisi: false };
  return { statut, is: null, saisi: false };
}
