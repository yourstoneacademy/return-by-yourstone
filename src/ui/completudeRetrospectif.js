// ─── UI · completudeRetrospectif ────────────────────────────────────────────
// Sprint 18 — complétude et fiabilité de lecture des données du mode RÉTROSPECTIF.
//
// Module PUR de la couche UI (aucun React, DOM, stockage ni réseau ; AUCUNE formule financière). Il décide :
//   • le STATUT d'une valeur saisie : non renseignée / valide (zéro compris) / invalide ;
//   • la complétude PAR ANNÉE (charges absentes, année sans données, champs invalides) et les TROUS de séquence ;
//   • les indicateurs AFFECTÉS et NON AFFECTÉS pour chaque type de constat ;
//   • si, et quoi, signaler sur une vue de résultats du Rétrospectif.
//
// Principes (audit du Sprint 18) :
//   • Aucune valeur n'est inventée, convertie ni corrigée : ce module LIT les données et DÉCRIT leur état.
//   • Un zéro saisi est une valeur renseignée. "", null, undefined et une chaîne blanche sont « non renseigné »
//     (même convention que useCompletion.has et chargesDetaillees.estNonRenseigne).
//   • Aucun champ n'est rendu obligatoire : le signal « charges non renseignées » n'apparaît que si AUCUN des six
//     champs de charges n'est renseigné pour une année qui contient par ailleurs des données (un poste vide isolé est
//     une pratique de saisie courante : vide ≈ 0 ; ce n'est pas un défaut de complétude).
//   • Les négatifs restent acceptés (le champ ne les interdit pas, aucune règle métier ne le fait) ; seule la FORME
//     du nombre est contrôlée.
//   • Le moteur est inchangé : parseNum lit encore "5-3" comme 5. Ce module le DIT (valeur « lue comme »).
//   • La carte « indicateurs affectés » est dérivée de la dépendance RÉELLE du moteur (perturbation, voir tests).

import { interpreterIS, STATUT_IS, FORME_NOMBRE_VALIDE } from "../engine/interpreterIS.js";
import { CHAMPS_ANNUELS_RETROSPECTIFS } from "../domain/periode.js";
import { ONGLETS_RESULTATS_PROJECTION } from "./signalChargesResultats.js";

// Onglet de saisie comptable (cible du CTA) et vues de résultats : mêmes six vues qu'en Projection.
export const ONGLET_COMPTABILITE = "comptabilite";
export const ONGLETS_RESULTATS_RETROSPECTIF = ONGLETS_RESULTATS_PROJECTION;

// ── Champs annuels (14 clés legacy du domaine, regroupées par rôle dans le moteur) ───────────────────────
export const GROUPES_CHAMPS = Object.freeze({
  produits: Object.freeze(["loyers_hc", "charges_encaissees", "autres_produits"]),
  charges: Object.freeze(["charges_copro", "travaux", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere"]),
  dotation: Object.freeze(["dotation_amortissement"]),
  financement: Object.freeze(["interets_emprunt", "adi", "capital_rembourse_saisi"]),
  fiscalite: Object.freeze(["is"]),
});
export const CHAMPS_ANNUELS = Object.freeze([].concat(...Object.values(GROUPES_CHAMPS)));
export { CHAMPS_ANNUELS_RETROSPECTIFS };

// Clé i18n (libellé de saisie existant) de chaque champ, pour les messages de l'interface.
export const CLE_LIBELLE_CHAMP = Object.freeze({
  loyers_hc: "compta.label_loyers_hc", charges_encaissees: "compta.label_charges_encaissees", autres_produits: "compta.label_autres_produits",
  charges_copro: "compta.label_charges_copro", travaux: "compta.label_travaux", assurance_pno: "compta.label_assurance_pno",
  honoraires_gerance: "compta.label_honoraires_gerance", gli: "compta.label_gli", taxe_fonciere: "compta.label_taxe_fonciere",
  dotation_amortissement: "compta.label_dotation", interets_emprunt: "compta.label_interets", adi: "compta.label_adi",
  capital_rembourse_saisi: "compta.label_capital_rembourse", is: "compta.label_is_paye",
});

// ── Statut d'une valeur ─────────────────────────────────────────────────────
export const STATUT_VALEUR = Object.freeze({ VIDE: "vide", VALIDE: "valide", INVALIDE: "invalide" });

// Non renseigné : absent, null, ou chaîne vide / blanche (convention du code existant).
export function estVide(v) {
  return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

// Forme numérique valide, alignée sur ce que parseNum sait lire SANS troncature : entier ou décimal (point ou virgule),
// signe moins en tête autorisé (aucune règle métier n'interdit les négatifs), espaces et espaces insécables tolérés.
// « 5, » / « 5. » (saisie décimale en cours) restent valides. Invalides : "-" seul, "5-3", "1.2.3", "12abc", "abc",
// "1e3", "Infinity", NaN : parseNum les tronque, les lit comme 0 ou laisse passer un infini.
const FORME_VALIDE = FORME_NOMBRE_VALIDE; // source unique : engine/interpreterIS.js (Sprint 19)
export function statutValeur(v) {
  if (estVide(v)) return STATUT_VALEUR.VIDE;
  if (typeof v === "number") return Number.isFinite(v) ? STATUT_VALEUR.VALIDE : STATUT_VALEUR.INVALIDE;
  if (typeof v !== "string") return STATUT_VALEUR.INVALIDE;
  return FORME_VALIDE.test(v.replace(/\s/g, "")) ? STATUT_VALEUR.VALIDE : STATUT_VALEUR.INVALIDE;
}

// Sprint 19 : correspondance statut IS (moteur) → statut de valeur (complétude). ESTIME = non renseigné (VIDE).
const statutISVersValeur = (st) =>
  st === STATUT_IS.ESTIME ? STATUT_VALEUR.VIDE : st === STATUT_IS.SAISI ? STATUT_VALEUR.VALIDE : STATUT_VALEUR.INVALIDE;

// ── Évaluation d'une année ──────────────────────────────────────────────────
// donnees : objet legacy d'une année. outils : { parseNum } injecté (valeur « lue comme » par le calcul).
export function evaluerAnnee(donnees, outils) {
  const d = donnees && typeof donnees === "object" ? donnees : {};
  const { parseNum } = outils;
  const valides = [], invalides = [], vides = [], zeros = [];
  for (const cle of CHAMPS_ANNUELS) {
    // Sprint 19 : le statut de l'IS vient de la règle unique interpreterIS (un IS négatif est invalide pour l'IS).
    const s = cle === "is" ? statutISVersValeur(interpreterIS(d.is).statut) : statutValeur(d[cle]);
    if (s === STATUT_VALEUR.VIDE) vides.push(cle);
    else if (s === STATUT_VALEUR.VALIDE) { valides.push(cle); if (parseNum(d[cle]) === 0) zeros.push(cle); }
    else invalides.push({ cle, brut: d[cle], lu: parseNum(d[cle]) });
  }
  const chargesVides = GROUPES_CHAMPS.charges.every((c) => estVide(d[c]));
  const anneeVide = vides.length === CHAMPS_ANNUELS.length;
  return {
    valides, invalides, vides, zeros,
    anneeVide,
    // Aucune charge renseignée alors que l'année contient d'autres données : EBE / CAF / VAN... ne tiennent compte d'aucune charge.
    chargesAbsentes: chargesVides && !anneeVide,
    // Provenance explicite (Sprint 19 : règle unique interpreterIS, lue sur les données brutes, jamais déduite de l'apparence) :
    //   IS : non renseigné (absent / null / vide / blanc) = estimation théorique du moteur ; zéro explicite = saisi ;
    //        valeur mal formée ou négative = invalide (le calcul de l'étude est alors bloqué).
    isStatut: interpreterIS(d.is).statut,
    isEstimeParMoteur: interpreterIS(d.is).statut === STATUT_IS.ESTIME,
    isInvalide: interpreterIS(d.is).statut === STATUT_IS.INVALIDE,
    //   Capital remboursé : saisie > 0 sinon tableau de prêts (règle documentée de champsAnnuels.js).
    capitalSaisiPositif: parseNum(d.capital_rembourse_saisi) > 0,
  };
}

// ── Évaluation de l'ensemble des années ─────────────────────────────────────
// annees : objet legacy { [index]: donnees } (clés = index d'exploitation An.1, An.2…).
export function evaluerRetrospectif(annees, outils) {
  const src = annees && typeof annees === "object" ? annees : {};
  const cles = Object.keys(src).map(Number).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  const parAnnee = cles.map((annee) => ({ annee, ...evaluerAnnee(src[annee], outils) }));
  const max = cles.length > 0 ? cles[cles.length - 1] : 0;
  const presentes = new Set(cles);
  const trous = [];
  for (let i = 1; i < max; i++) if (!presentes.has(i)) trous.push(i);
  const constats = {
    chargesAbsentes: parAnnee.filter((a) => a.chargesAbsentes).map((a) => a.annee),
    anneesVides: parAnnee.filter((a) => a.anneeVide).map((a) => a.annee),
    trous,
    invalides: parAnnee.flatMap((a) => a.invalides.map((i) => ({ annee: a.annee, ...i }))),
  };
  const aDesConstats = constats.chargesAbsentes.length + constats.anneesVides.length + constats.trous.length + constats.invalides.length > 0;
  return { annees: parAnnee, constats, aDesConstats };
}

// Erreurs de saisie d'une année, par champ (formulaire) : { [cle]: { brut, lu } } pour les valeurs invalides uniquement.
export function erreursChampsAnnee(donnees, outils) {
  const out = {};
  for (const i of evaluerAnnee(donnees, outils).invalides) out[i.cle] = { brut: i.brut, lu: i.lu };
  return out;
}

// ── Indicateurs : familles, dépendances et périmètre par type de constat ────────────────────────────────
// Familles = groupes de clés de résultat du moteur (computeAllYears). La dépendance a été DÉRIVÉE par perturbation
// du moteur réel (voir tests : chaque famille « affectée » a au moins une clé qui change ; aucune clé d'une famille
// « non affectée » ne change). `is` est CONDITIONNEL : il ne change que s'il est estimé (non saisi).
export const FAMILLES_INDICATEURS = Object.freeze({
  produits: ["produits", "loyers_hc"],
  rendement_brut: ["rendement_brut"],
  charges: ["charges_exploit", "ratio_charges"],
  ebe: ["ebe", "rendement_net", "re"],
  rex: ["rex"],
  rcai: ["rcai"],
  is: ["is"],
  resultat_net: ["resultat_net"],
  caf: ["caf", "cafCumul", "enrichissement", "enrichCumul"],
  flux: ["ftdi", "ftdiCumul", "cf_mensuel"],
  dscr: ["dscr"],
  valorisation: ["van", "tri", "tri_avec_revente"],
  levier: ["rf", "effet_levier"],
  financement: ["interets", "adi", "resultat_financier", "annuite"],
  dotation: ["dotation_amort"],
  capital: ["capital_rembourse", "crd"],
  vnr: ["valeur_nette_revente"],
  patrimoine: ["valeur_venale", "plus_value_latente"],
});
export const IDS_FAMILLES = Object.freeze(Object.keys(FAMILLES_INDICATEURS));

// Libellés français des familles (le prompt IA reste en français quelle que soit la langue de l'interface) ;
// l'interface utilise les clés i18n retroSignal.fam.<id> (fr / en) — un test garantit la concordance des textes français.
export const LIBELLES_FAMILLES_FR = Object.freeze({
  produits: "Produits (loyers)", rendement_brut: "Rendement brut", charges: "Charges et ratio charges/produits",
  ebe: "EBE et rendements dérivés (rendement net, rentabilité économique)", rex: "Résultat d'exploitation", rcai: "RCAI",
  is: "IS", resultat_net: "Résultat net", caf: "CAF (annuelle et cumulée) et enrichissement",
  flux: "FTDi et cash-flow", dscr: "DSCR", valorisation: "VAN et TRI", levier: "Rentabilité financière et effet de levier",
  financement: "Intérêts, assurance emprunteur et annuités", dotation: "Dotation aux amortissements",
  capital: "Capital remboursé et CRD", vnr: "Valeur nette de revente", patrimoine: "Valeur vénale et plus-value latente",
});

// Types de constat et périmètre : affectes = familles dont au moins une clé change ; conditionnelles = changent seulement
// dans certains cas explicités ; les autres familles ne sont PAS concernées.
export const TYPES_PERIMETRE = Object.freeze({
  charges: { affectes: ["charges", "ebe", "rex", "rcai", "resultat_net", "caf", "flux", "dscr", "valorisation", "levier"], conditionnelles: ["is"] },
  produits: { affectes: ["produits", "rendement_brut", "charges", "ebe", "rex", "rcai", "resultat_net", "caf", "flux", "dscr", "valorisation", "levier"], conditionnelles: ["is"] },
  dotation: { affectes: ["dotation", "rex", "rcai", "resultat_net", "caf", "flux", "dscr", "valorisation"], conditionnelles: ["is"] },
  interets: { affectes: ["financement", "rcai", "resultat_net", "caf", "flux", "dscr", "valorisation", "levier"], conditionnelles: ["is"] },
  capital: { affectes: ["capital", "vnr", "flux", "valorisation"], conditionnelles: [] },
  is: { affectes: ["is", "resultat_net", "caf", "flux", "dscr", "valorisation"], conditionnelles: [] },
  // Année absente de la séquence : le moteur ignore l'année dans les cumuls et la compte pour un flux de 0 € dans la VAN et
  // les TRI ; CRD / valeur nette de revente ne changent que si le capital remboursé est saisi (cumul des remboursements saisis).
  trou: { affectes: ["caf", "flux", "valorisation"], conditionnelles: ["capital", "vnr"] },
  // Année créée mais sans aucune donnée : tout ce qui dépend des données saisies, sauf la valeur vénale / plus-value.
  annee_vide: { affectes: IDS_FAMILLES.filter((f) => f !== "patrimoine" && f !== "is"), conditionnelles: ["is"] },
});

// Type de périmètre d'un champ invalide.
export function typePerimetreChamp(cle) {
  if (GROUPES_CHAMPS.produits.includes(cle)) return "produits";
  if (GROUPES_CHAMPS.charges.includes(cle)) return "charges";
  if (cle === "dotation_amortissement") return "dotation";
  if (cle === "interets_emprunt" || cle === "adi") return "interets";
  if (cle === "capital_rembourse_saisi") return "capital";
  return "is";
}

// Périmètre agrégé : « concerné » = au moins un constat l'affecte ; « conditionnel » = affecté seulement sous condition
// (et jamais déjà concerné) ; « non concerné » = aucun constat ne l'affecte. Ordre = ordre des familles.
export function agregerPerimetre(types) {
  const affectes = new Set(), cond = new Set();
  for (const t of types) {
    const p = TYPES_PERIMETRE[t];
    p.affectes.forEach((f) => affectes.add(f));
    p.conditionnelles.forEach((f) => cond.add(f));
  }
  const conditionnelles = IDS_FAMILLES.filter((f) => cond.has(f) && !affectes.has(f));
  return {
    concernes: IDS_FAMILLES.filter((f) => affectes.has(f)),
    conditionnelles,
    nonConcernes: IDS_FAMILLES.filter((f) => !affectes.has(f) && !conditionnelles.includes(f)),
  };
}

export function typesPerimetreConstats(constats) {
  const types = new Set();
  if (constats.chargesAbsentes.length > 0) types.add("charges");
  if (constats.anneesVides.length > 0) types.add("annee_vide");
  if (constats.trous.length > 0) types.add("trou");
  for (const i of constats.invalides) types.add(typePerimetreChamp(i.cle));
  return Object.keys(TYPES_PERIMETRE).filter((t) => types.has(t));
}

// ── Signal sur les vues de résultats ───────────────────────────────────────
// null si : Projection (isSimulation), vue hors résultats, ou aucun constat. Sinon le détail nécessaire à l'affichage.
// Rétrospectif complet (aucune année vide ni charges absentes, aucun invalide, aucun trou) : AUCUN signal.
export function signalRetrospectif({ isSimulation, activeTab, annees, outils }) {
  if (isSimulation) return null;
  if (!ONGLETS_RESULTATS_RETROSPECTIF.includes(activeTab)) return null;
  const ev = evaluerRetrospectif(annees, outils);
  if (!ev.aDesConstats) return null;
  const types = typesPerimetreConstats(ev.constats);
  const concernees = [...ev.constats.chargesAbsentes, ...ev.constats.anneesVides, ...ev.constats.invalides.map((i) => i.annee)];
  return {
    onglet: activeTab,
    constats: ev.constats,
    types,
    perimetre: agregerPerimetre(types),
    anneeCible: concernees.length > 0 ? Math.min(...concernees) : (ev.annees.length > 0 ? ev.annees[0].annee : null),
    cibleCta: ONGLET_COMPTABILITE,
  };
}

export const cibleNavigationRetro = (signal) => (signal ? { onglet: signal.cibleCta, annee: signal.anneeCible } : null);

// ── Notes de provenance (contexte IA) ───────────────────────────────────────
// Valeurs que le moteur COMPLÈTE lui-même quand la saisie est absente. Lues sur les données brutes et sur les résultats
// du moteur (aucun calcul ici). results : sortie de computeAllYears.
export function notesProvenanceRetro(annees, results, outils) {
  const ev = evaluerRetrospectif(annees, outils);
  const ligne = (a) => (results || []).find((r) => r.annee === a);
  return {
    isEstimes: ev.annees.filter((a) => a.isEstimeParMoteur && (ligne(a.annee)?.isTheorique || 0) > 0).map((a) => a.annee),
    capitalDepuisTableau: ev.annees.filter((a) => !a.capitalSaisiPositif && (ligne(a.annee)?.capital_rembourse || 0) > 0).map((a) => a.annee),
  };
}

