// ─── ADAPTER · periodeLegacy ────────────────────────────────────────────────
// Sprint 13. Frontière explicite Legacy ↔ Domaine canonique pour `Periode.donnees`.
//
// Une seule différence de NOM entre le legacy (initAnnee / annees) et le contrat annuel
// canonique : la quantité « capital remboursé de l'année » s'appelle
//     legacy    : capital_rembourse_saisi   (nom historique, issu de la saisie)
//     canonique : capital_rembourse          (même grandeur économique)
// Seule la PROVENANCE diffère (saisie / tableau de prêts) — pas la grandeur. Les valeurs
// sont reportées EXACTEMENT ("", 0, "0", undefined, null conservés) ; aucune autre clé n'est
// touchée (champs inconnus conservés). Fonctions pures, sans mutation.
//
// Cas limite sans perte : si les DEUX clés sont déjà présentes, rien n'est renommé (aucune
// des deux valeurs n'est écrasée).

export const CAPITAL_CANONIQUE = "capital_rembourse";
export const CAPITAL_LEGACY = "capital_rembourse_saisi";

const a = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** Legacy → canonique : capital_rembourse_saisi devient capital_rembourse. */
export function donneesFromLegacy(donnees) {
  if (!donnees || typeof donnees !== "object" || Array.isArray(donnees)) return donnees;
  if (!a(donnees, CAPITAL_LEGACY) || a(donnees, CAPITAL_CANONIQUE)) return { ...donnees };
  const { [CAPITAL_LEGACY]: capital, ...reste } = donnees;
  return { ...reste, [CAPITAL_CANONIQUE]: capital };
}

/** Canonique → legacy : capital_rembourse est réécrit sous le nom historique. */
export function donneesToLegacy(donnees) {
  if (!donnees || typeof donnees !== "object" || Array.isArray(donnees)) return donnees;
  if (!a(donnees, CAPITAL_CANONIQUE) || a(donnees, CAPITAL_LEGACY)) return { ...donnees };
  const { [CAPITAL_CANONIQUE]: capital, ...reste } = donnees;
  return { ...reste, [CAPITAL_LEGACY]: capital };
}

/**
 * Canonique → entrée MOTEUR (computeAllYears / detectAnomalies lisent encore le nom
 * historique ; le moteur est gelé). VUE sans copie : un objet dont le prototype est la
 * donnée du Domaine (toutes les valeurs, y compris non énumérables, restent lues telles
 * quelles) et qui expose capital_rembourse_saisi = capital_rembourse. La donnée source
 * n'est jamais mutée. Si la période n'a pas capital_rembourse, elle est retournée telle quelle.
 */
export function donneesVueMoteur(donnees) {
  if (!donnees || typeof donnees !== "object" || !a(donnees, CAPITAL_CANONIQUE) || a(donnees, CAPITAL_LEGACY)) return donnees;
  return Object.create(donnees, { [CAPITAL_LEGACY]: { value: donnees[CAPITAL_CANONIQUE], enumerable: true } });
}

/** Periode[] du Domaine → Periode[] pour le moteur ; la MÊME référence si rien à adapter. */
export function periodesVueMoteur(periodes) {
  if (!Array.isArray(periodes)) return periodes;
  if (!periodes.some((p) => p && p.donnees && a(p.donnees, CAPITAL_CANONIQUE) && !a(p.donnees, CAPITAL_LEGACY))) return periodes;
  return periodes.map((p) => (p && p.donnees ? { annee: p.annee, donnees: donneesVueMoteur(p.donnees) } : p));
}
