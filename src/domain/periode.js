// ─── DOMAIN · Periode ───────────────────────────────────────────────────────
// R-002.M — Model Freeze v1.0. Une période annuelle de données observées
// (rétrospective).
//
// Contrat gelé : annee, donnees. (Renommé depuis `index` — R-002.A/R-002.L
// — pour converger vers le Model Freeze v1.0 ; le champ Domain-only
// `anneeCalendaire` de R-002.A est retiré : il ne round-trip jamais vers le
// legacy (legacyBienEntryFromEtude ne l'utilise pas) et n'est utilisé nulle
// part ailleurs — sa suppression ne perd aucune donnée réelle.)
//
// Règle métier à préserver : An.0 = point d'investissement initial,
// An.1+ = exploitation. Dans le legacy, `annees` (bienEntry.annees) ne
// contient jamais l'index 0 — l'An.0 est porté par Acquisition/Trajectoire.
//
// Règle à préserver : donnée manquante ≠ zéro. `donnees` n'est JAMAIS
// nettoyé ni complété par des 0 par ce contrat.
//
// Periode.donnees reste VOLONTAIREMENT un dictionnaire plat des champs
// comptables legacy existants (Model Freeze, Mission "IMPORTANT" :
// "NE PAS créer pendant ce sprint un nouveau sous-modèle comptable" /
// "NE PAS ajouter provenance real/calculated/estimated").
//
// Correspondance avec `annees[a]` legacy (initAnnee()) : champs conservés
// tels quels dans `donnees` (pas de renommage : ce sont les champs
// consommés directement par computeAllYears, hors périmètre de ce sprint).

// R-002.N6 — Periode est le contrat annuel NEUTRE : il porte aussi bien des
// données observées (ObservedData.periodes, Rétrospectif) que des données
// simulées (Projection → application/projectionPeriodes.js). Le contrat ne dit
// pas, lui-même, si une année est réelle ou simulée : ObservedData ne contient
// que des périodes observées, la Projection les expose séparément.
//
// R-002.N2 — Gel du contenu de `donnees` en mode Rétrospectif.
// Liste EXACTE des champs annuels du Rétrospectif legacy, vérifiée sur le code
// réel (initAnnee() de Return-v3_57.jsx ; lectures de computeAllYears /
// detectAnomalies ; écritures de TabComptabilite et BoutonCopierAnnee ;
// conservation par legacyReturnAdapter). Ordre = ordre de initAnnee().
// Documentation + verrou de test uniquement : createPeriode NE valide PAS ces
// champs (aucune validation runtime, aucun renommage, aucun regroupement).
export const CHAMPS_ANNUELS_RETROSPECTIFS = Object.freeze([
  "loyers_hc", "charges_encaissees", "autres_produits",
  "charges_copro", "travaux", "assurance_pno",
  "honoraires_gerance", "gli", "taxe_fonciere",
  "dotation_amortissement",
  "interets_emprunt", "adi", "capital_rembourse_saisi",
  "is",
]);

// R-002.N1 — Contrat annuel minimal : { annee: Number, donnees: Object }.
// Choix : Periode est ADAPTÉ (pas de nouveau concept AnnualData) — il porte
// déjà exactement ce contrat et est le seul point de définition utilisé par
// ObservedData. Seule la validation est resserrée :
//   - `annee` : nombre fini, ou chaîne numérique non vide (les clés legacy de
//     `annees` sont des chaînes, cf. legacyReturnAdapter). Rejette "", null,
//     booléens, tableaux, NaN, Infinity (Number("") === 0 les aurait acceptés
//     silencieusement comme An.0).
//   - `donnees` : objet simple (défaut {} si absent). Rejette null, tableaux,
//     primitives (le spread les aurait transformés silencieusement).
// Le contenu de `donnees` n'est ni remodelé, ni nettoyé, ni complété.
function isAnneeNumerique(annee) {
  if (typeof annee === "number") return Number.isFinite(annee);
  if (typeof annee === "string") return annee.trim() !== "" && Number.isFinite(Number(annee));
  return false;
}

export function createPeriode({ annee, donnees } = {}) {
  if (!isAnneeNumerique(annee)) {
    throw new Error("Periode: 'annee' est obligatoire et doit être numérique.");
  }
  if (donnees === undefined) donnees = {};
  if (donnees === null || typeof donnees !== "object" || Array.isArray(donnees)) {
    throw new Error("Periode: 'donnees' doit être un objet.");
  }
  return { annee: Number(annee), donnees: { ...donnees } };
}

export const isAnneeAchat = (periode) => periode.annee === 0;
export const isAnneeExploitation = (periode) => periode.annee > 0;
