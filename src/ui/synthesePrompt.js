// ─── UI · synthesePrompt ────────────────────────────────────────────────────
// Sprint 17 — fiabilisation de la Synthèse IA : mode d'étude, charges incomplètes, conclusions nuancées.
//
// Module PUR de la couche UI (aucun React, DOM, stockage ni réseau ; AUCUNE formule financière). Il porte :
//   • le CONTEXTE structuré transmis au modèle (mode réel de l'étude, modèle de charges, complétude, postes) ;
//   • la CONSTRUCTION du prompt (extraite de TabSynthese, où elle était enfouie dans une closure React) ;
//   • l'extraction de la NOTE et la QUALIFICATION de fiabilité de la réponse (traitement de la réponse) ;
//   • une signature de contexte (invalidation d'une synthèse devenue périmée).
//
// Règles :
//   • La complétude des cinq charges détaillées vient de evaluerCompletudeCharges (Sprint 15, source
//     canonique) : aucune seconde règle n'est recopiée ici. Un zéro explicite est « renseigné », jamais manquant.
//   • Les valeurs numériques du prompt sont reprises À L'IDENTIQUE de l'ancienne construction (mêmes champs,
//     mêmes formats) : seules les sections de cadrage, de fiabilité et d'incomplétude sont nouvelles.
//   • fmt et parseNum sont INJECTÉS (définis dans l'application) : pas de duplication de mise en forme.
//   • Le prompt reste en français quelle que soit la langue de l'interface (Standard i18n §7/§8) : les
//     libellés de postes sont fournis par l'appelant, déjà résolus en français.
//   • Aucun calcul : le modèle ne doit ni recalculer les chiffres ni inventer les postes manquants.

import { evaluerCompletudeCharges, MODELES_CHARGES } from "./chargesDetaillees.js";
import { coutTotalAcquisition } from "../engine/coutAcquisition.js";
import { apportInvestissement } from "../engine/apport.js";
import { calculerTableauxPlusValue } from "./plusValueTableaux.js";
import { evaluerRetrospectif, typesPerimetreConstats, agregerPerimetre, notesProvenanceRetro, LIBELLES_FAMILLES_FR } from "./completudeRetrospectif.js";

export const MODES_ETUDE = Object.freeze({ PROJECTION: "projection", RETROSPECTIF: "retrospectif" });
export const STATUTS_COMPLETUDE = Object.freeze({ COMPLET: "complet", INCOMPLET: "incomplet", SANS_OBJET: "sans_objet" });
export const MODELES_CHARGES_CONTEXTE = Object.freeze({ DETAILLE: "detaille", HISTORIQUE: "historique", SAISIE_COMPTABLE: "saisie_comptable" });

// Indicateurs du prompt, classés d'après la dépendance RÉELLE aux charges d'exploitation tracée dans le moteur
// (computeSimulation / computeAllYears, inchangés) : charges → EBE → IS → résultat net → CAF → FTDi → DSCR → VAN / TRI.
// Non affectés directement : produits, rendement brut, dotation, intérêts, capital, CRD, valeur vénale,
// valeur nette de revente (valeur_venale − crd). Sprint correctif Plus-value : l'« enrichissement patrimonial net » du prompt (ENP + CAF cumulée − apport à
// l'investissement) INCLUT désormais la CAF cumulée : il dépend des charges et figure parmi les indicateurs sensibles.
export const INDICATEURS_SENSIBLES_CHARGES = Object.freeze([
  "Charges", "EBE", "IS", "Résultat net", "CAF et CAF cumulée", "FTDi et FTDi cumulé", "DSCR",
  "Enrichissement patrimonial net (inclut la CAF cumulée)",
  "VAN", "TRI des flux d'exploitation seuls", "TRI avec revente (via ses flux d'exploitation ; la valeur de revente, elle, n'est pas concernée)",
]);
export const INDICATEURS_NON_AFFECTES = Object.freeze([
  "Produits (loyers)", "Rendement brut", "Dotation aux amortissements", "Intérêts", "Capital remboursé", "CRD",
  "Valeur vénale estimée", "Enrichissement net patrimonial (valeur nette de revente)",
]);

const libelleDe = (libellesPostes, cle) => (libellesPostes && libellesPostes[cle]) || cle;

// ── Contexte structuré ─────────────────────────────────────────────────────
// Entrées : isSimulation (mode connu par App), simHypotheses (état courant des hypothèses de Projection),
// libellesPostes ({clé: libellé français}).
// Sortie : { mode, charges } où `charges` décrit le modèle et la complétude (jamais de valeurs inventées).
//   Rétrospectif → charges.modele = saisie_comptable, statut = sans_objet : aucune alerte propre aux cinq
//   hypothèses de la Projection n'est transposée.
//   Sprint 18 — Rétrospectif : si `annees` (et `outils.parseNum`) sont fournis, le contexte porte aussi l'état de
//   complétude des données ANNUELLES (`retro`) : années aux charges absentes, années vides, trous de séquence, champs
//   invalides, et valeurs que le moteur complète lui-même (IS estimé, capital issu du tableau de prêts). Sans ces
//   entrées, `retro` vaut null et le prompt reste identique à celui du Sprint 17.
export function construireContexteSynthese({ isSimulation, simHypotheses, libellesPostes, annees, results, outils, libellesChamps }) {
  if (!isSimulation) {
    const base = {
      mode: MODES_ETUDE.RETROSPECTIF,
      charges: { modele: MODELES_CHARGES_CONTEXTE.SAISIE_COMPTABLE, statut: STATUTS_COMPLETUDE.SANS_OBJET, postesManquants: [], postesInvalides: [], nbRenseignes: 0, nbZeroExplicite: 0 },
      retro: null,
    };
    if (annees && outils && outils.parseNum) {
      const ev = evaluerRetrospectif(annees, outils);
      const types = ev.aDesConstats ? typesPerimetreConstats(ev.constats) : [];
      const notes = notesProvenanceRetro(annees, results, outils);
      const aNotes = notes.isEstimes.length + notes.capitalDepuisTableau.length > 0;
      base.retro = {
        constats: ev.constats, aConstats: ev.aDesConstats, types, perimetre: agregerPerimetre(types), notes, aNotes,
        libellesChamps: libellesChamps || {},
      };
    }
    return base;
  }
  const c = evaluerCompletudeCharges(simHypotheses);
  if (c.modele !== MODELES_CHARGES.DETAILLE) {
    return {
      mode: MODES_ETUDE.PROJECTION,
      retro: null,
      charges: { modele: MODELES_CHARGES_CONTEXTE.HISTORIQUE, statut: STATUTS_COMPLETUDE.SANS_OBJET, postesManquants: [], postesInvalides: [], nbRenseignes: 0, nbZeroExplicite: 0 },
    };
  }
  const nomme = (cle) => ({ cle, libelle: libelleDe(libellesPostes, cle) });
  return {
    mode: MODES_ETUDE.PROJECTION,
    retro: null,
    charges: {
      modele: MODELES_CHARGES_CONTEXTE.DETAILLE,
      statut: c.complet ? STATUTS_COMPLETUDE.COMPLET : STATUTS_COMPLETUDE.INCOMPLET,
      postesManquants: c.postesVides.map(nomme),
      postesInvalides: c.postesInvalides.map(nomme),
      nbRenseignes: c.postesRenseignes.length,
      nbZeroExplicite: c.postesZero.length,
    },
  };
}

export const estProjectionIncomplete = (contexte) =>
  !!contexte && contexte.mode === MODES_ETUDE.PROJECTION && contexte.charges.statut === STATUTS_COMPLETUDE.INCOMPLET;

// Rétrospectif dont les données annuelles présentent au moins un constat (charges absentes, année vide, trou, champ invalide).
// Les seules notes de provenance (IS estimé, capital issu du tableau) ne suffisent PAS : ce ne sont pas des lacunes.
export const estRetroIncomplet = (contexte) =>
  !!contexte && contexte.mode === MODES_ETUDE.RETROSPECTIF && !!contexte.retro && contexte.retro.aConstats;

// Signature stable du contexte : change dès que le mode, le modèle, la complétude ou la liste des postes change
// (y compris le passage de "" à 0, qui ne modifie aucun résultat chiffré mais change l'état de complétude).
export function signatureContexteSynthese(contexte) {
  if (!contexte) return "";
  const { mode, charges: ch } = contexte;
  const base = [mode, ch.modele, ch.statut, ch.postesManquants.map((p) => p.cle).join(","), ch.postesInvalides.map((p) => p.cle).join(","), ch.nbZeroExplicite].join("|");
  const r = contexte.retro;
  if (!r) return base;
  const c = r.constats;
  return [base, c.chargesAbsentes.join(","), c.anneesVides.join(","), c.trous.join(","), c.invalides.map((i) => `${i.annee}:${i.cle}:${i.lu}`).join(","),
    r.notes.isEstimes.join(","), r.notes.capitalDepuisTableau.join(",")].join("|");
}

// ── Blocs de texte ─────────────────────────────────────────────────────────
function introduction(contexte) {
  if (contexte.mode === MODES_ETUDE.PROJECTION) {
    return "Voici une PROJECTION (simulation) d'un investissement immobilier, construite avec Return by YourStone Academy à partir d'hypothèses saisies par l'utilisateur. Les chiffres ci-dessous sont des estimations issues de ces hypothèses : ce ne sont ni des comptes réalisés ni des données comptables observées.";
  }
  return "Voici les données comptables rétrospectives d'un investissement immobilier, saisies par l'utilisateur dans Return by YourStone Academy pour les périodes concernées. Elles n'ont pas été auditées ni certifiées par un tiers et ne sont pas nécessairement exhaustives.";
}

function blocCadre(contexte) {
  const { mode, charges: ch } = contexte;
  const lignes = ["## CADRE DE L'ANALYSE"];
  if (mode === MODES_ETUDE.PROJECTION) {
    lignes.push("- Mode de l'étude : PROJECTION (simulation sur hypothèses)");
    lignes.push("- Nature des chiffres : estimations issues d'hypothèses ; aucun résultat réalisé ni donnée comptable observée");
    if (ch.modele === MODELES_CHARGES_CONTEXTE.HISTORIQUE) {
      lignes.push("- Modèle de charges : historique (charges calculées en pourcentage des loyers encaissés)");
      lignes.push("- Complétude des charges détaillées : sans objet (le modèle détaillé n'est pas utilisé dans cette étude)");
    } else {
      lignes.push("- Modèle de charges : détaillé (cinq postes annuels : charges de copropriété, assurance PNO, honoraires de gérance, GLI, taxe foncière)");
      lignes.push(`- Complétude des charges détaillées : ${ch.statut === STATUTS_COMPLETUDE.COMPLET ? "COMPLÈTE (les cinq postes ont une valeur explicite, zéro compris)" : "INCOMPLÈTE"}`);
      if (ch.postesManquants.length > 0) lignes.push(`- Postes non renseignés : ${ch.postesManquants.map((p) => p.libelle).join(", ")}`);
      if (ch.postesInvalides.length > 0) lignes.push(`- Postes invalides (montant non numérique) : ${ch.postesInvalides.map((p) => p.libelle).join(", ")}`);
      lignes.push(`- Postes renseignés explicitement : ${ch.nbRenseignes} sur 5${ch.nbZeroExplicite > 0 ? ` (dont ${ch.nbZeroExplicite} à 0 € saisi volontairement, donc renseigné et non manquant)` : ""}`);
    }
  } else {
    lignes.push("- Mode de l'étude : RÉTROSPECTIF (données comptables saisies par l'utilisateur)");
    lignes.push("- Nature des chiffres : données saisies pour les périodes concernées, non auditées ni certifiées, non nécessairement exhaustives");
    lignes.push("- Charges : montants saisis dans la comptabilité des périodes (aucune hypothèse de charges de Projection)");
    if (estRetroIncomplet(contexte)) lignes.push("- Complétude des données annuelles : À COMPLÉTER (années concernées et champs détaillés dans la section « LIMITES DE LECTURE DES DONNÉES RÉTROSPECTIVES »)");
  }
  return lignes.join("\n");
}

function blocChargesIncompletes(contexte) {
  const ch = contexte.charges;
  const manquants = ch.postesManquants.map((p) => p.libelle).join(", ");
  const invalides = ch.postesInvalides.map((p) => p.libelle).join(", ");
  const l = ["## ⚠ CHARGES DÉTAILLÉES INCOMPLÈTES (PROJECTION)"];
  if (manquants) l.push(`- Postes non renseignés : ${manquants}. Dans les chiffres ci-dessus, ils sont comptés pour 0 € ; cela ne signifie PAS que ces charges sont nulles : la valeur est inconnue.`);
  if (invalides) l.push(`- Postes invalides (montant non numérique) : ${invalides}. Ils sont comptés pour 0 € dans les chiffres ci-dessus ; leur valeur réelle est inconnue.`);
  l.push("- Un poste saisi explicitement à 0 € est renseigné : il n'est pas manquant.");
  l.push("- Conséquence : les indicateurs sensibles aux charges d'exploitation peuvent être SURESTIMÉS ou incomplets tant que ces postes ne sont pas renseignés.");
  l.push(`- Indicateurs sensibles aux charges (à présenter comme provisoires) : ${INDICATEURS_SENSIBLES_CHARGES.join(" ; ")}.`);
  l.push(`- Indicateurs non affectés directement par ces postes manquants (ne pas les disqualifier de façon générique) : ${INDICATEURS_NON_AFFECTES.join(" ; ")}.`);
  l.push("- Consignes : (1) distingue clairement trois catégories dans ta synthèse : les constats calculables à partir des chiffres fournis, les indicateurs sensibles aux charges manquantes (provisoires), et les limites de l'analyse ; (2) ne recalcule pas les chiffres et n'invente ni les montants manquants ni leur ordre de grandeur ; (3) la note globale doit refléter ce caractère provisoire ; (4) place en priorité, dans les recommandations, la saisie des postes manquants.");
  return l.join("\n");
}

const anneesTxt = (liste) => liste.map((a) => `An. ${a}`).join(", ");
const familles = (ids) => ids.map((f) => LIBELLES_FAMILLES_FR[f]).join(" ; ");

function blocLimitesRetro(contexte) {
  const r = contexte.retro;
  const c = r.constats, n = r.notes;
  const lab = (cle) => (r.libellesChamps && r.libellesChamps[cle]) || cle;
  const l = ["## LIMITES DE LECTURE DES DONNÉES RÉTROSPECTIVES"];
  if (c.chargesAbsentes.length > 0) l.push(`- Charges non renseignées (aucun des six postes de charges saisi) : ${anneesTxt(c.chargesAbsentes)}. Dans les chiffres ci-dessus elles sont comptées pour 0 € ; cela ne signifie PAS qu'il n'y a eu aucune charge : la valeur est inconnue.`);
  if (c.anneesVides.length > 0) l.push(`- Année sans aucune donnée saisie : ${anneesTxt(c.anneesVides)}.`);
  if (c.trous.length > 0) l.push(`- Année(s) absente(s) de la séquence : ${anneesTxt(c.trous)}. La VAN et les TRI la comptent comme un flux de 0 € ; les cumuls (CAF, FTDi) l'ignorent.`);
  if (c.invalides.length > 0) l.push(`- Valeurs mal formées, lues par le calcul comme indiqué : ${c.invalides.map((i) => `An. ${i.annee} « ${lab(i.cle)} » : « ${String(i.brut)} » lu comme ${i.lu}`).join(" ; ")}.`);
  if (c.chargesAbsentes.length + c.anneesVides.length + c.trous.length + c.invalides.length > 0) l.push("- Un montant saisi à 0 € est renseigné : il n'est pas manquant.");
  if (n.isEstimes.length > 0) l.push(`- IS non saisi : ${anneesTxt(n.isEstimes)}. Le montant d'IS indiqué est une estimation théorique du moteur (taux et seuil des hypothèses), non un impôt payé constaté.`);
  if (n.capitalDepuisTableau.length > 0) l.push(`- Capital remboursé non saisi ou saisi à 0 € : ${anneesTxt(n.capitalDepuisTableau)}. Selon la règle de l'application (une saisie doit être positive pour être retenue), la valeur utilisée provient du tableau d'amortissement des prêts, non d'un relevé de remboursement.`);
  if (r.aConstats) {
    l.push(`- Indicateurs concernés par ces constats (à présenter comme provisoires pour les années citées) : ${familles(r.perimetre.concernes)}${r.perimetre.conditionnelles.length > 0 ? ` ; ${familles(r.perimetre.conditionnelles)} (seulement s'il est estimé ou si le capital remboursé est saisi)` : ""}.`);
    l.push(`- Indicateurs non concernés par ces constats (ne pas les disqualifier de façon générique) : ${familles(r.perimetre.nonConcernes)}.`);
    l.push("- Consignes : (1) ne présente ni les années citées comme complètes, ni leurs indicateurs concernés comme fiables ; (2) ne recalcule pas les chiffres et n'invente ni les montants manquants ni leur ordre de grandeur ; (3) distingue les constats calculables à partir des chiffres fournis, les indicateurs provisoires et les limites de l'analyse ; (4) la note globale doit refléter le caractère partiel de ces données ; (5) place en priorité, dans les recommandations, la saisie ou la correction des données citées.");
  } else {
    l.push("- Consignes : précise que ces montants ne sont pas des montants constatés ; ne recalcule pas les chiffres fournis.");
  }
  return l.join("\n");
}

function blocFiabilite(contexte) {
  if (contexte.mode === MODES_ETUDE.PROJECTION) {
    return [
      "## RÈGLES DE FIABILITÉ",
      "- Qualifie systématiquement les chiffres de projections ou d'estimations issues d'hypothèses ; n'écris jamais « résultats réalisés », « comptes constatés » ou équivalent.",
      "- Ne présente pas les hypothèses comme des certitudes.",
      "- N'invente aucune donnée, cause ou résultat absent du contexte, et ne recalcule pas les chiffres fournis.",
    ].join("\n");
  }
  return [
    "## RÈGLES DE FIABILITÉ",
    "- Décris les chiffres comme des données comptables rétrospectives saisies par l'utilisateur pour les périodes concernées.",
    "- Ne prétends pas que ces données ont été vérifiées, auditées ou certifiées par un tiers, ni qu'elles sont nécessairement exhaustives.",
    "- N'invente aucune donnée, cause ou résultat absent du contexte, et ne recalcule pas les chiffres fournis.",
  ].join("\n");
}

// ── Prompt ─────────────────────────────────────────────────────────────────
// Entrées : contexte (construireContexteSynthese), bien, results (sortie du moteur, telle que passée à
// TabSynthese), hypotheses, profil, outils = { fmt, parseNum } injectés par l'application.
// Les sections de valeurs (informations du bien, financement, tableau par année, indicateurs cumulés) sont
// reprises à l'identique de l'ancienne construction : aucune valeur n'est ajoutée, retirée ni recalculée.
export function construirePromptSynthese({ contexte, bien, results, hypotheses, profil, outils }) {
  const { fmt, parseNum } = outils;
  const exploit = results.filter((r) => r.annee > 0);
  const last = exploit[exploit.length - 1];
  const coutTotal = coutTotalAcquisition(bien); // Sprint 44 : source unique (prix d'achat FAI + notaire + travaux)
  const anneeExp = bien.annee_exploitation || bien.annee_achat;

  const tableauPerf = exploit.map((r) => `
  An.${r.annee} (${r.anneeCivile}) :
    • Produits : ${fmt.eur(r.produits)} | Charges : ${fmt.eur(r.charges_exploit)} | EBE : ${fmt.eur(r.ebe)}
    • Dotation amort. : ${fmt.eur(r.dotation_amort)} | Intérêts : ${fmt.eur(r.interets)} | IS : ${fmt.eur(r.is)}
    • Résultat net : ${fmt.eur(r.resultat_net)} | CAF : ${fmt.eur(r.caf)}
    • Capital remboursé : ${fmt.eur(r.capital_rembourse)} | CRD : ${fmt.eur(r.crd)} | FTDi : ${fmt.eur(r.ftdi)}
    • DSCR : ${r.dscr != null ? r.dscr.toFixed(2) : "—"} | Rendement brut : ${r.rendement_brut > 0 ? fmt.pct(r.rendement_brut) : "—"}`).join("\n");

  const prets = (bien.prets || []).filter((p) => parseNum(p.montant_emprunt) > 0);
  const financement = prets.length > 0
    ? prets.map((p, i) => `  Prêt ${i + 1} : ${fmt.eur(parseNum(p.montant_emprunt))} sur ${p.duree_emprunt} ans à ${p.taux_emprunt}%`).join("\n")
    : "  Aucun financement renseigné";

  const triAvecRevente = last?.tri_avec_revente != null ? fmt.pct(last.tri_avec_revente) : "non calculable (valeur vénale manquante)";
  const triFlux = last?.tri != null ? fmt.pct(last.tri) : "non calculable";
  const nomInvestisseur = [profil?.prenom, profil?.nom].filter(Boolean).join(" ") || "Non renseigné";
  const projection = contexte.mode === MODES_ETUDE.PROJECTION;
  // Sprint correctif Plus-value : enrichissement patrimonial net = ENP + CAF cumulée − apport à l'investissement − capital remboursé cumulé (mêmes fonctions que l'onglet Plus-value).
  const tabPv = calculerTableauxPlusValue(results, apportInvestissement(bien, projection));
  const epnDernier = tabPv.length ? tabPv[tabPv.length - 1].epn : null;
  const incomplete = estProjectionIncomplete(contexte);

  const titreTableau = projection
    ? `## DONNÉES PROJETÉES PAR ANNÉE (${exploit.length} an${exploit.length > 1 ? "s" : ""}) — estimations issues d'hypothèses`
    : `## DONNÉES COMPTABLES PAR ANNÉE (${exploit.length} an${exploit.length > 1 ? "s" : ""})`;
  const phraseResume = projection
    ? "**1. RÉSUMÉ EXÉCUTIF** (3-4 phrases) : vue d'ensemble de la performance projetée, si le scénario simulé est solide au regard des hypothèses retenues."
    : "**1. RÉSUMÉ EXÉCUTIF** (3-4 phrases) : vue d'ensemble de la performance, si l'investissement tient ses promesses.";

  const sections = [
    `Tu es un expert en investissement immobilier locatif et analyse financière, spécialisé en SCI à l'IS (Société Civile Immobilière à l'Impôt sur les Sociétés).`,
    introduction(contexte),
    blocCadre(contexte),
    `## INVESTISSEUR
- Nom : ${nomInvestisseur}`,
    `## INFORMATIONS DU BIEN
- Nom : ${bien.nom || "Non renseigné"}
- Type : ${bien.type_bien || "—"} | Surface : ${bien.surface ? bien.surface + " m²" : "—"}
- Année d'achat : ${bien.annee_achat} | Première exploitation : ${anneeExp}
- Prix d'achat : ${fmt.eur(parseNum(bien.prix_achat))} | Frais notaire : ${fmt.eur(parseNum(bien.frais_notaire))}
- Coût total acquisition : ${fmt.eur(coutTotal)}
- Durée amortissement : ${bien.duree_amortissement} ans`,
    `## FINANCEMENT
${financement}`,
    `${titreTableau}
${tableauPerf}`,
    `## INDICATEURS CUMULÉS (dernière année : ${last?.anneeCivile})
- CAF cumulée : ${fmt.eur(last?.cafCumul)}
- FTDi cumulé : ${fmt.eur(last?.ftdiCumul)}
- VAN (taux ${hypotheses.taux_actualisation}%) : ${last?.van != null ? fmt.eur(last.van) : "non calculable"}
- TRI flux d'exploitation seuls : ${triFlux}
- TRI avec revente (IS sur PV inclus, taux 25%) : ${triAvecRevente} ← indicateur le plus réaliste
- Valeur vénale estimée : ${fmt.eur(last?.valeur_venale)} (taux reval. ${hypotheses.taux_revalorisation}%/an)
- Enrichissement patrimonial net : ${epnDernier != null ? fmt.eur(epnDernier) : "—"}`,
  ];
  if (incomplete) sections.push(blocChargesIncompletes(contexte));
  if (contexte.mode === MODES_ETUDE.RETROSPECTIF && contexte.retro && (contexte.retro.aConstats || contexte.retro.aNotes)) sections.push(blocLimitesRetro(contexte));
  sections.push(blocFiabilite(contexte));
  sections.push(`## TA MISSION
Rédige une synthèse structurée en français, professionnelle mais accessible, en 5 blocs :

${phraseResume}

**2. PERFORMANCE OPÉRATIONNELLE** : analyse de l'EBE, des charges, de la CAF. Tendances, points forts, points de vigilance. Cite les chiffres clés.

**3. SITUATION FINANCIÈRE** : analyse du financement, DSCR, FTDi, effort d'épargne mensuel. Est-ce que l'investissement s'autofinance ?

**4. CRÉATION DE VALEUR PATRIMONIALE** : plus-value latente, enrichissement, VAN, TRI avec revente (c'est le TRI le plus réaliste car il intègre l'IS sur plus-value SCI IS à 25%). Le temps joue-t-il en faveur de l'investisseur ?

**5. RECOMMANDATIONS** : 2-3 points d'action concrets et prioritaires pour améliorer la performance ou sécuriser l'investissement.

Termine par une **NOTE GLOBALE /10** sur une ligne séparée au format exact : NOTE: X/10
Avec une justification de 1 phrase.

Sois précis, cite les chiffres, compare aux seuils de référence du marché immobilier français.`);
  return sections.join("\n\n");
}

// ── Réponse du modèle ──────────────────────────────────────────────────────
// Extraction de la note : même expression que l'ancien traitement (comportement inchangé).
export function extraireNoteSynthese(texte) {
  const m = (texte || "").match(/NOTE:\s*(\d+(?:[.,]\d+)?)\/10/i);
  return m ? parseFloat(m[1].replace(",", ".")) : null;
}

// Qualification de fiabilité de la réponse, selon le contexte réellement transmis : la réponse libre d'un
// modèle ne peut pas être garantie sémantiquement par du code ; on s'assure au moins que l'interface ne la
// présente pas comme plus fiable que le contexte ne le permet.
//   niveau : "retrospectif" | "projection" | "projection_incomplete"
//   afficherQualificatifNote : false si la note ne doit pas être accompagnée d'un qualificatif flatteur
//                              (« Excellent investissement… ») : cas d'une Projection aux charges incomplètes.
//   cleCaveat : clé i18n du rappel affiché sous la note (null en Rétrospectif).
export function qualifierFiabiliteReponse(contexte) {
  if (estProjectionIncomplete(contexte)) {
    return { niveau: "projection_incomplete", afficherQualificatifNote: false, cleCaveat: "synthese.note_caveat_incomplete" };
  }
  if (contexte && contexte.mode === MODES_ETUDE.PROJECTION) {
    return { niveau: "projection", afficherQualificatifNote: true, cleCaveat: "synthese.note_caveat_projection" };
  }
  if (estRetroIncomplet(contexte)) {
    return { niveau: "retrospectif_incomplet", afficherQualificatifNote: false, cleCaveat: "synthese.note_caveat_retro_incomplete" };
  }
  return { niveau: "retrospectif", afficherQualificatifNote: true, cleCaveat: null };
}
