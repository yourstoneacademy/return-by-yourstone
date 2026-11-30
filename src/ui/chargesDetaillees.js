// ─── UI · chargesDetaillees ─────────────────────────────────────────────────
// Sprint 15 — sécurisation du modèle de charges détaillées (Sprint 14).
//
// Logique PURE de la couche UI (aucun React, aucun DOM, aucun stockage, AUCUNE formule financière) :
//   • détecter le modèle actif d'une Projection (historique % vs détaillé) ;
//   • évaluer la complétude des cinq montants initiaux (vide ≠ 0 ≠ invalide) ;
//   • décider si une saisie sur un poste détaillé exige la confirmation de bascule, et calculer
//     l'état à écrire en cas de confirmation.
//
// Les règles de détection reproduisent EXACTEMENT celles du moteur (computeSimulation) : le modèle est
// « détaillé » dès qu'au moins une des cinq clés est PRÉSENTE (≠ undefined, ≠ null), même vide.
// Rien n'est calculé ici : le moteur reste l'unique source des résultats financiers.
//
// Données : une chaîne vide n'est JAMAIS convertie en zéro ; un 0 saisi reste une valeur renseignée.

// Clés legacy (simHypotheses) des cinq montants initiaux, dans l'ordre d'affichage.
export const CLES_CHARGES_DETAILLEES = Object.freeze([
  "charges_copro_initiales",
  "assurance_pno_initiale",
  "honoraires_gerance_initiales",
  "gli_initiales",
  "taxe_fonciere_initiale",
]);

export const MODELES_CHARGES = Object.freeze({ HISTORIQUE: "historique", DETAILLE: "detaille" });

// Une clé est « présente » si elle n'est ni undefined ni null (une chaîne vide est présente).
const estPresente = (v) => v !== undefined && v !== null;

// Non renseigné : absent, null, ou chaîne vide / blanche. (Même critère que le moteur : estRenseigne.)
export function estNonRenseigne(v) {
  return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

// Validation locale simple, cohérente avec les parseurs existants (parseNum retire les espaces, y compris
// insécables, et accepte la virgule décimale) : un montant valide est un nombre décimal positif ou nul,
// ex. "0", "1200", "1 200", "1200,50", "1200.5". Un texte ("abc", "12abc") ou un montant négatif n'est
// PAS valide (parseNum le lirait silencieusement comme 0 ou le tronquerait : on ne le déclare donc jamais
// « renseigné »). Un nombre JS fini ≥ 0 est valide (0 explicite compris).
export function estMontantValide(v) {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0;
  if (typeof v !== "string") return false;
  const s = v.replace(/[\s\u00A0]/g, "");
  return /^\d+([.,]\d+)?$/.test(s);
}

// Modèle actif : détaillé ⇔ au moins une des cinq clés est présente (même vide). Sinon historique (%).
export function detecterModeleCharges(simHypotheses) {
  const hyp = simHypotheses || {};
  return CLES_CHARGES_DETAILLEES.some((k) => estPresente(hyp[k])) ? MODELES_CHARGES.DETAILLE : MODELES_CHARGES.HISTORIQUE;
}

// État de complétude des cinq postes.
//   modele        : "historique" | "detaille"
//   postesVides   : clés non renseignées (vide / absent)
//   postesInvalides : clés renseignées avec un texte non numérique valide
//   postesRenseignes : clés avec une valeur explicite valide (0 compris)
//   postesZero    : sous-ensemble de postesRenseignes explicitement égaux à 0
//   complet       : modèle détaillé ET les cinq postes ont chacun une valeur explicite valide
// En modèle historique, la notion de complétude des cinq postes ne s'applique pas : `complet` est false
// et l'UI n'affiche aucun avertissement lié au modèle détaillé (cf. `avertir`).
export function evaluerCompletudeCharges(simHypotheses) {
  const hyp = simHypotheses || {};
  const modele = detecterModeleCharges(hyp);
  const postesVides = [];
  const postesInvalides = [];
  const postesRenseignes = [];
  const postesZero = [];
  for (const k of CLES_CHARGES_DETAILLEES) {
    const v = hyp[k];
    if (estNonRenseigne(v)) postesVides.push(k);
    else if (!estMontantValide(v)) postesInvalides.push(k);
    else {
      postesRenseignes.push(k);
      if (Number(String(v).replace(/[\s\u00A0]/g, "").replace(",", ".")) === 0) postesZero.push(k);
    }
  }
  const detaille = modele === MODELES_CHARGES.DETAILLE;
  const complet = detaille && postesRenseignes.length === CLES_CHARGES_DETAILLEES.length;
  return {
    modele,
    postesVides,
    postesInvalides,
    postesRenseignes,
    postesZero,
    complet,
    // Avertissement d'incomplétude : uniquement en modèle détaillé, tant que tout n'est pas valide.
    avertir: detaille && !complet,
  };
}

// Résultat d'une saisie sur un des cinq postes.
//   { action: "ecrire",    next }                : écriture directe (modèle déjà détaillé).
//   { action: "confirmer", cle, valeur }         : ancien modèle + saisie non vide → confirmation requise,
//                                                  RIEN n'est écrit tant que l'utilisateur n'a pas confirmé.
//   { action: "ignorer" }                        : ancien modèle + valeur vide → rien à écrire (aucune clé créée).
export function traiterSaisiePoste(simHypotheses, cle, valeur) {
  if (!CLES_CHARGES_DETAILLEES.includes(cle)) throw new Error(`traiterSaisiePoste : clé inconnue « ${cle} »`);
  const hyp = simHypotheses || {};
  if (detecterModeleCharges(hyp) === MODELES_CHARGES.DETAILLE) {
    return { action: "ecrire", next: { ...hyp, [cle]: valeur } };
  }
  if (estNonRenseigne(valeur)) return { action: "ignorer" };
  return { action: "confirmer", cle, valeur };
}

// État à écrire après CONFIRMATION de la bascule : la valeur saisie est conservée EXACTEMENT telle quelle
// dans le poste choisi ; les quatre autres postes passent à "" (non renseigné — jamais 0, jamais déduits de
// charges_pct_loyers). charges_pct_loyers est conservé tel quel dans les données (mécanisme legacy intact) ;
// le moteur l'ignore dès que le modèle est détaillé.
export function appliquerBasculeDetaillee(simHypotheses, cle, valeur) {
  if (!CLES_CHARGES_DETAILLEES.includes(cle)) throw new Error(`appliquerBasculeDetaillee : clé inconnue « ${cle} »`);
  const hyp = simHypotheses || {};
  const next = { ...hyp };
  for (const k of CLES_CHARGES_DETAILLEES) next[k] = "";
  next[cle] = valeur;
  return next;
}
