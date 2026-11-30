// ─── APPLICATION · comparerEtudes ───────────────────────────────────────────
// Sprint R-002.N9. Comparateur technique Projection ↔ Rétrospectif.
//
// Couche de LECTURE / COMPARAISON, pure : aucune formule financière, aucune
// mutation, ni React, ni DOM, ni stockage, ni Supabase, ni Suite. L'UI de
// comparaison n'existe pas (hors périmètre).
//
//   Étude Projection  → recalculateEtude() → periodesProjetees (Periode[])
//   Étude Rétrospective → observedData.periodes (Periode[])
//                         (+ résultats déjà calculés par recalculateEtude, pour la
//                          grandeur « capital remboursé » et le diagnostic IS)
//
// Rapprochement par Periode.annee (pas de date calendaire). Les champs comparés
// sont ceux de CHAMPS_COMPARABLES (Domain, source unique : aucune copie ici).
// Convention d'écart : ecartAbsolu = retrospectif − projection (> 0 : réel > projeté).
// ecartRelatif = (retrospectif − projection) / projection ; null si projection = 0.
//
// Periode reste { annee, donnees } : aucune provenance n'y est ajoutée. La
// provenance est portée par la sortie (sourceRetrospectif), déduite des données.
//
// Règle « donnée manquante ≠ zéro » : un champ vide/absent est DONNEE_MANQUANTE ; un 0 saisi est une
// valeur réelle. Sprint 14 : cette règle s'applique sans exception, y compris aux cinq postes de
// charges, comparés individuellement (l'ancienne règle « poste vide = 0 » ne concernait que
// l'agrégat, qui n'est plus un champ de comparaison).

import { CHAMPS_COMPARABLES, CHAMP_CAPITAL_REMBOURSE, isProjection, isRetrospective, isBienIdValide } from "../domain/index.js";
import { parseNum } from "../engine/index.js";
import { recalculateEtude } from "./recalculateEtude.js";

export const STATUT_COMPARAISON = Object.freeze({
  COMPARABLE: "COMPARABLE",
  DONNEE_MANQUANTE: "DONNEE_MANQUANTE",
  RETROSPECTIF_ESTIME: "RETROSPECTIF_ESTIME",
  ANNEE_ABSENTE_PROJECTION: "ANNEE_ABSENTE_PROJECTION",
  ANNEE_ABSENTE_RETROSPECTIF: "ANNEE_ABSENTE_RETROSPECTIF",
});

export const SOURCE_RETROSPECTIF = Object.freeze({
  OBSERVE: "OBSERVE",                              // valeur réellement saisie
  AGREGAT_POSTES_OBSERVES: "AGREGAT_POSTES_OBSERVES", // (plus produit depuis le Sprint 14 ; conservé dans l'énumération par compatibilité)
  TABLEAU_AMORTISSEMENT: "TABLEAU_AMORTISSEMENT",  // capital non saisi : tableau de prêts
  ESTIME_MOTEUR: "ESTIME_MOTEUR",                  // IS théorique calculé par le moteur (saisie vide)
  AUCUNE: "AUCUNE",                                // pas de valeur rétrospective
});

const S = STATUT_COMPARAISON;
const SRC = SOURCE_RETROSPECTIF;

const estVide = (v) => v === undefined || v === null || String(v).trim() === "";
const num = (v) => (estVide(v) ? null : parseNum(v));
const fini = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);

// ─── Valeur côté Projection ─────────────────────────────────────────────────
// Lue dans periodesProjetees telle que produite ; vide/absent → null (manquant).
// Lue dans periodesProjetees telle que produite ; vide/absent → null (manquant). Sprint 14 : les cinq
// postes de charges sont comparés individuellement comme n'importe quel autre champ ; le comparateur
// n'a besoin d'aucun agrégat (charges_courantes_agregees n'existe plus dans les Periode).
const valeurProjection = (periode, champ) => (periode ? num(periode.donnees?.[champ]) : null);

// ─── Valeur côté Rétrospectif ───────────────────────────────────────────────
// Retourne { valeur, source, etat } ; etat ∈ OK | MANQUANTE | ESTIMEE.
function valeurRetrospectif(champ, periode, resultatAnnee) {
  if (!periode) return { valeur: null, source: SRC.AUCUNE, etat: "MANQUANTE" };
  const d = periode.donnees ?? {};

  // Capital remboursé : grandeur économique FINALE du moteur (saisie > 0, sinon
  // tableau de prêts). Même grandeur que la Projection ; seule la provenance diffère.
  // Une saisie vide / 0 / négative / non numérique est « non saisie » (comportement moteur inchangé).
  if (champ === CHAMP_CAPITAL_REMBOURSE) {
    const valeur = fini(resultatAnnee?.capital_rembourse);
    if (valeur === null) return { valeur: null, source: SRC.AUCUNE, etat: "MANQUANTE" };
    const saisie = parseNum(d.capital_rembourse) > 0; // nom canonique (le legacy capital_rembourse_saisi est converti par l'adaptateur)
    return { valeur, source: saisie ? SRC.OBSERVE : SRC.TABLEAU_AMORTISSEMENT, etat: "OK" };
  }

  // IS : une saisie réelle est observée. Saisie vide ("") : le moteur calcule un IS
  // THÉORIQUE — estimation, pas une observation. Clé absente / null / blanc : le
  // moteur renvoie 0 (aucune estimation) → donnée manquante, pas un « IS observé = 0 ».
  if (champ === "is") {
    if (!estVide(d.is)) return { valeur: parseNum(d.is), source: SRC.OBSERVE, etat: "OK" };
    if (d.is === "") {
      const valeur = fini(resultatAnnee?.is);
      return valeur === null
        ? { valeur: null, source: SRC.AUCUNE, etat: "MANQUANTE" }
        : { valeur, source: SRC.ESTIME_MOTEUR, etat: "ESTIMEE" };
    }
    return { valeur: null, source: SRC.AUCUNE, etat: "MANQUANTE" };
  }

  // Cas général : valeur saisie telle quelle ; vide/absent = manquant (pas zéro).
  const valeur = num(d[champ]);
  return valeur === null
    ? { valeur: null, source: SRC.AUCUNE, etat: "MANQUANTE" }
    : { valeur, source: SRC.OBSERVE, etat: "OK" };
}

function ecarts(projection, retrospectif) {
  if (projection === null || retrospectif === null) return { ecartAbsolu: null, ecartRelatif: null };
  const ecartAbsolu = fini(retrospectif - projection);
  const ecartRelatif = projection === 0 ? null : fini((retrospectif - projection) / projection);
  return { ecartAbsolu, ecartRelatif };
}

function comparaison(champ, pPeriode, rPeriode, resultatAnnee) {
  const projection = valeurProjection(pPeriode, champ);
  const r = valeurRetrospectif(champ, rPeriode, resultatAnnee);
  const base = { champ, projection, retrospectif: r.valeur, sourceRetrospectif: r.source };

  if (!pPeriode) return { ...base, ecartAbsolu: null, ecartRelatif: null, statut: S.ANNEE_ABSENTE_PROJECTION };
  if (!rPeriode) return { ...base, ecartAbsolu: null, ecartRelatif: null, statut: S.ANNEE_ABSENTE_RETROSPECTIF };
  // IS estimé : la valeur est fournie à titre d'information mais n'est PAS un réel observé :
  // aucun écart « réel vs projeté » n'est produit.
  if (r.etat === "ESTIMEE") return { ...base, ecartAbsolu: null, ecartRelatif: null, statut: S.RETROSPECTIF_ESTIME };
  if (projection === null || r.valeur === null) return { ...base, ecartAbsolu: null, ecartRelatif: null, statut: S.DONNEE_MANQUANTE };
  return { ...base, ...ecarts(projection, r.valeur), statut: S.COMPARABLE };
}

const parAnnee = (periodes) => {
  const m = new Map();
  for (const p of Array.isArray(periodes) ? periodes : []) m.set(Number(p.annee), p); // dernière année répétée l'emporte
  return m;
};

/**
 * Compare des Periode[] projetées et observées.
 * @param {{periodesProjetees: Array, periodesObservees: Array, resultatsRetrospectif?: Array}} entrees
 *        resultatsRetrospectif : résultats DÉJÀ calculés (recalculateEtude) — pour le capital
 *        remboursé final et l'IS estimé ; rien n'est recalculé ici.
 * @returns {Array<{annee:number, comparaisons:Array}>} trié par année croissante (union des années).
 */
export function comparerPeriodes({ periodesProjetees, periodesObservees, resultatsRetrospectif } = {}) {
  const proj = parAnnee(periodesProjetees);
  const retro = parAnnee(periodesObservees);
  const resultats = new Map((Array.isArray(resultatsRetrospectif) ? resultatsRetrospectif : []).map((r) => [Number(r.annee), r]));
  const annees = [...new Set([...proj.keys(), ...retro.keys()])].sort((a, b) => a - b);
  return annees.map((annee) => ({
    annee,
    comparaisons: CHAMPS_COMPARABLES.map((champ) => comparaison(champ, proj.get(annee), retro.get(annee), resultats.get(annee))),
  }));
}

/**
 * Compare une Étude Projection à une Étude Rétrospective, par Periode.annee.
 * Refuse (Error explicite) les modes inversés, un Bien.id absent / invalide, et deux
 * biens différents (Bien.id distincts). Ne mute aucune des deux Études.
 */
export function comparerEtudes(etudeProjection, etudeRetrospective) {
  if (!etudeProjection || !isProjection(etudeProjection)) {
    throw new Error("comparerEtudes: le premier argument doit être une Étude en mode projection.");
  }
  if (!etudeRetrospective || !isRetrospective(etudeRetrospective)) {
    throw new Error("comparerEtudes: le second argument doit être une Étude en mode rétrospectif.");
  }
  // Sprint 12 — garde-fou d'identité : on ne compare jamais deux biens différents. Les deux
  // Bien.id doivent être valides et identiques. Etude.id différent n'est PAS une erreur
  // (deux snapshots du même bien). Aucune identité n'est inventée.
  const bienProjection = etudeProjection.investissement?.bien?.id;
  const bienRetrospectif = etudeRetrospective.investissement?.bien?.id;
  if (!isBienIdValide(bienProjection)) {
    throw new Error("comparerEtudes: identité du bien (Bien.id) absente ou invalide côté projection ; comparaison impossible.");
  }
  if (!isBienIdValide(bienRetrospectif)) {
    throw new Error("comparerEtudes: identité du bien (Bien.id) absente ou invalide côté rétrospectif ; comparaison impossible.");
  }
  if (bienProjection !== bienRetrospectif) {
    throw new Error("comparerEtudes: Impossible de comparer deux études portant sur des biens différents.");
  }
  const projection = recalculateEtude(etudeProjection);
  const retrospectif = recalculateEtude(etudeRetrospective);
  return comparerPeriodes({
    periodesProjetees: projection.periodesProjetees,
    periodesObservees: etudeRetrospective.observedData?.periodes ?? [],
    resultatsRetrospectif: retrospectif.results,
  });
}
