import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  MODES_ETUDE, STATUTS_COMPLETUDE, MODELES_CHARGES_CONTEXTE,
  INDICATEURS_SENSIBLES_CHARGES, INDICATEURS_NON_AFFECTES,
  construireContexteSynthese, construirePromptSynthese, signatureContexteSynthese,
  extraireNoteSynthese, qualifierFiabiliteReponse, estProjectionIncomplete,
} from "../synthesePrompt.js";
import { CLES_CHARGES_DETAILLEES } from "../chargesDetaillees.js";
import { performCreateStudy, performUpdateScenario } from "../studyActions.js";
import { createApplication, toLegacyEntry } from "../../application/index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";
import { parseNum, computeSimulation, computeAllYears, apportInvestissement } from "../../engine/index.js";

// Sprint 17 — Synthèse IA : mode réel de l'étude, complétude des charges, conclusions nuancées.
// Aucun appel réseau : on vérifie le CONTEXTE et le PROMPT réellement construits avant l'appel au fournisseur,
// et le traitement d'une réponse simulée déterministe. La qualité sémantique d'un modèle distant n'est pas testée.

const [COPRO, PNO, GERANCE, GLI, TF] = CLES_CHARGES_DETAILLEES;
const LIBELLES = {
  [COPRO]: "Charges de copropriété", [PNO]: "Assurance PNO", [GERANCE]: "Honoraires de gérance",
  [GLI]: "Garantie Loyers Impayés (GLI)", [TF]: "Taxe foncière",
};
// Double de test de fmt (le vrai fmt vit dans l'application et est injecté) : déterministe, sans Intl.
const fmt = {
  eur: (v) => (v === null || v === undefined || isNaN(v)) ? "—" : `${Math.round(v)} €`,
  pct: (v, dec = 2) => (isNaN(v) || v === null) ? "—" : `${(v * 100).toFixed(dec)} %`,
};
const outils = { fmt, parseNum };

// ── Jeux de données construits par les couches réelles (Application + moteur), comme le fait App ───────
const KEY = "sl_biens_v1";
const nouvelleApplication = (raw) => {
  const storage = createInMemoryStorage();
  if (raw) storage.setItem(KEY, JSON.stringify(raw));
  return createApplication({ etudeRepository: createEtudeRepository(storage) });
};
function projection(charges, { loyer = "600" } = {}) {
  const application = nouvelleApplication();
  const id = performCreateStudy(application, { nom: "Etude A", type_bien: "T2", mode: "simulation", annee_achat: "2025", annee_exploitation: "2025", prix_achat: "100000" }).etude.id;
  const sim0 = toLegacyEntry(application.getStudy(id)).simHypotheses;
  performUpdateScenario(application, id, { ...sim0, loyer_initial: loyer, ...(charges || {}) });
  const e = toLegacyEntry(application.getStudy(id));
  return { entry: e, results: computeSimulation(e.bien, e.simHypotheses, e.hypotheses) };
}
const LEGACY = {
  id: "OLD17", mode: "simulation", createdAt: "2023-05-01T00:00:00.000Z",
  bien: { nom: "Etude B", type_bien: "T2", prix_achat: "120000", frais_notaire: "9000", annee_achat: "2021", annee_exploitation: "2022" },
  annees: {}, hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
  simHypotheses: { duree_projection: 5, loyer_initial: "600", revalorisation_loyer: 1.5, taux_vacance: 5, charges_pct_loyers: 30, travaux_annuels: "", dotation_amort: "", interets_annee1: "", capital_annee1: "", taux_is: "", taux_is_seuil: "" },
};
const RETRO = {
  id: "RETRO17", mode: "analyse", createdAt: "2023-05-01T00:00:00.000Z",
  bien: { nom: "Etude C", type_bien: "T3", annee_achat: "2022", annee_exploitation: "2022", prix_achat: "150000", frais_notaire: "11000" },
  annees: { 2022: { loyers_hc: "7200", charges_copro: "900", travaux: "300", assurance_pno: "120", honoraires_gerance: "500", gli: "200", taxe_fonciere: "650", dotation_amortissement: "4800", interets_emprunt: "2500", adi: "", capital_rembourse_saisi: "3000", is: "0", charges_encaissees: "", autres_produits: "" },
            2023: { loyers_hc: "7400", charges_copro: "950", taxe_fonciere: "680" } },
  hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
};
function etudeLegacy() { const e = toLegacyEntry(nouvelleApplication([LEGACY]).getStudy("OLD17")); return { entry: e, results: computeSimulation(e.bien, e.simHypotheses, e.hypotheses) }; }
function etudeRetro() { const e = toLegacyEntry(nouvelleApplication([RETRO]).getStudy("RETRO17")); return { entry: e, results: computeAllYears(e.bien, e.annees, e.hypotheses) }; }

const contexteDe = (isSimulation, simHypotheses) => construireContexteSynthese({ isSimulation, simHypotheses, libellesPostes: LIBELLES });
function promptDe({ entry, results }, isSimulation) {
  const contexte = contexteDe(isSimulation, entry.simHypotheses);
  return { contexte, prompt: construirePromptSynthese({ contexte, bien: entry.bien, results, hypotheses: entry.hypotheses, profil: null, outils }) };
}

// Oracle : blocs de valeurs de l'ANCIENNE construction (copiés de TabSynthese avant le Sprint 17). Le nouveau prompt
// doit les contenir mot pour mot : aucune valeur numérique ne change.
// Sprint correctif Plus-value — ADAPTATION JUSTIFIÉE : seule la ligne « Enrichissement patrimonial net » change de définition (décision du fondateur) :
// avant = VNR(dernière année) − VNR(An.0) ; maintenant = VNR + CAF cumulée − apport à l'investissement − capital remboursé cumulé (Sprint 33 ; impôt de revente = 0). Toutes les autres lignes restent identiques.
function blocsChiffresAvantSprint17({ entry, results }, isSim = true) {
  const { bien, hypotheses } = entry;
  const apportInvest = apportInvestissement(bien, isSim);
  const exploit = results.filter((r) => r.annee > 0);
  const last = exploit[exploit.length - 1];
  const tableauPerf = exploit.map((r) => `
  An.${r.annee} (${r.anneeCivile}) :
    • Produits : ${fmt.eur(r.produits)} | Charges : ${fmt.eur(r.charges_exploit)} | EBE : ${fmt.eur(r.ebe)}
    • Dotation amort. : ${fmt.eur(r.dotation_amort)} | Intérêts : ${fmt.eur(r.interets)} | IS : ${fmt.eur(r.is)}
    • Résultat net : ${fmt.eur(r.resultat_net)} | CAF : ${fmt.eur(r.caf)}
    • Capital remboursé : ${fmt.eur(r.capital_rembourse)} | CRD : ${fmt.eur(r.crd)} | FTDi : ${fmt.eur(r.ftdi)}
    • DSCR : ${r.dscr != null ? r.dscr.toFixed(2) : "—"} | Rendement brut : ${r.rendement_brut > 0 ? fmt.pct(r.rendement_brut) : "—"}`).join("\n");
  const triAvecRevente = last?.tri_avec_revente != null ? fmt.pct(last.tri_avec_revente) : "non calculable (valeur vénale manquante)";
  const triFlux = last?.tri != null ? fmt.pct(last.tri) : "non calculable";
  const indicateurs = `## INDICATEURS CUMULÉS (dernière année : ${last?.anneeCivile})
- CAF cumulée : ${fmt.eur(last?.cafCumul)}
- FTDi cumulé : ${fmt.eur(last?.ftdiCumul)}
- VAN (taux ${hypotheses.taux_actualisation}%) : ${last?.van != null ? fmt.eur(last.van) : "non calculable"}
- TRI flux d'exploitation seuls : ${triFlux}
- TRI avec revente (IS sur PV inclus, taux 25%) : ${triAvecRevente} ← indicateur le plus réaliste
- Valeur vénale estimée : ${fmt.eur(last?.valeur_venale)} (taux reval. ${hypotheses.taux_revalorisation}%/an)
- Enrichissement patrimonial net : ${last?.valeur_nette_revente != null ? fmt.eur(last.valeur_nette_revente + last.cafCumul - apportInvest - ((results.find((r) => r.annee === 0)?.crd || 0) - last.crd)) : "—"}`;
  return { tableauPerf, indicateurs, nbAnnees: exploit.length };
}

const CHARGES_PARTIELLES = { [COPRO]: "900", [PNO]: "", [GERANCE]: "abc", [GLI]: "0", [TF]: "" };
const CHARGES_COMPLETES = { [COPRO]: "900", [PNO]: "0", [GERANCE]: "450", [GLI]: "0", [TF]: "700" };
const TOUS_VIDES = { [COPRO]: "", [PNO]: "", [GERANCE]: "", [GLI]: "", [TF]: "" };

// ── T1 — Projection détaillée incomplète ───────────────────────────────────
test("T1 contexte : Projection détaillée incomplète → mode, modèle, statut et postes (libellés français) explicites", () => {
  const { entry } = projection(CHARGES_PARTIELLES);
  const c = contexteDe(true, entry.simHypotheses);
  assert.equal(c.mode, MODES_ETUDE.PROJECTION);
  assert.equal(c.charges.modele, MODELES_CHARGES_CONTEXTE.DETAILLE);
  assert.equal(c.charges.statut, STATUTS_COMPLETUDE.INCOMPLET);
  assert.deepEqual(c.charges.postesManquants, [{ cle: PNO, libelle: "Assurance PNO" }, { cle: TF, libelle: "Taxe foncière" }]);
  assert.deepEqual(c.charges.postesInvalides, [{ cle: GERANCE, libelle: "Honoraires de gérance" }]);
  assert.equal(estProjectionIncomplete(c), true);
});

test("T1 prompt : transmet Projection + INCOMPLÈTE + postes, demande de nuancer et interdit « comptes réalisés » ; jamais « données rétrospectives »", () => {
  const { prompt } = promptDe(projection(CHARGES_PARTIELLES), true);
  assert.match(prompt, /Mode de l'étude : PROJECTION \(simulation sur hypothèses\)/);
  assert.match(prompt, /Complétude des charges détaillées : INCOMPLÈTE/);
  assert.match(prompt, /Postes non renseignés : Assurance PNO, Taxe foncière/);
  assert.match(prompt, /Postes invalides \(montant non numérique\) : Honoraires de gérance/);
  assert.match(prompt, /CHARGES DÉTAILLÉES INCOMPLÈTES/);
  assert.match(prompt, /SURESTIMÉS ou incomplets/);
  assert.match(prompt, /comptés pour 0 €/);
  assert.match(prompt, /ne signifie PAS que ces charges sont nulles/);
  assert.match(prompt, /ni des comptes réalisés ni des données comptables observées/);
  assert.match(prompt, /n'écris jamais « résultats réalisés »/);
  assert.match(prompt, /ne recalcule pas les chiffres/);
  assert.match(prompt, /n'invente ni les montants manquants/);
  assert.match(prompt, /constats calculables.*indicateurs sensibles aux charges manquantes.*limites de l'analyse/s);
  assert.doesNotMatch(prompt, /données rétrospectives/i);
  assert.doesNotMatch(prompt, /DONNÉES COMPTABLES PAR ANNÉE/);
  assert.match(prompt, /DONNÉES PROJETÉES PAR ANNÉE/);
});

test("T1 : les postes absents ne sont jamais transformés en zéros dans le contexte de complétude (ni dans les données source)", () => {
  const { entry } = projection(CHARGES_PARTIELLES);
  const avant = JSON.stringify(entry.simHypotheses);
  const c = contexteDe(true, entry.simHypotheses);
  assert.equal(JSON.stringify(entry.simHypotheses), avant, "les hypothèses source ne sont pas mutées");
  for (const p of c.charges.postesManquants) assert.notEqual(entry.simHypotheses[p.cle], 0, p.cle);
  assert.equal(entry.simHypotheses[PNO], "", "la valeur source reste \"\" (jamais 0)");
  assert.equal(c.charges.nbZeroExplicite, 1, "seul le 0 saisi (GLI) est compté comme zéro explicite");
  assert.equal(c.charges.nbRenseignes, 2, "copro et GLI uniquement");
});

test("T1 : les cinq postes vides → les cinq sont nommés", () => {
  const c = contexteDe(true, projection(TOUS_VIDES).entry.simHypotheses);
  assert.deepEqual(c.charges.postesManquants.map((p) => p.cle), [...CLES_CHARGES_DETAILLEES]);
  assert.equal(c.charges.nbRenseignes, 0);
});

test("T1 : le périmètre transmis liste les indicateurs sensibles ET les indicateurs non affectés (pas de disqualification générique)", () => {
  const { prompt } = promptDe(projection(TOUS_VIDES), true);
  for (const i of INDICATEURS_SENSIBLES_CHARGES) assert.ok(prompt.includes(i), `sensible : ${i}`);
  for (const i of INDICATEURS_NON_AFFECTES) assert.ok(prompt.includes(i), `non affecté : ${i}`);
  assert.match(prompt, /ne pas les disqualifier de façon générique/);
  // la valeur de revente / plus-value n'est pas déclarée faussée par les charges manquantes
  assert.ok(INDICATEURS_NON_AFFECTES.some((i) => /Valeur vénale/.test(i)) && INDICATEURS_NON_AFFECTES.some((i) => /valeur nette de revente/.test(i)));
  assert.ok(!INDICATEURS_SENSIBLES_CHARGES.some((i) => /plus-value|Valeur vénale/i.test(i)));
  // aucun indicateur n'est à la fois sensible et non affecté
  assert.deepEqual(INDICATEURS_SENSIBLES_CHARGES.filter((i) => INDICATEURS_NON_AFFECTES.includes(i)), []);
});

// ── T2 — Zéro explicite ────────────────────────────────────────────────────
test("T2 : un poste à 0 (chaîne ou nombre) n'est pas manquant ; les autres absents restent signalés", () => {
  for (const zero of ["0", 0]) {
    const c = contexteDe(true, { ...TOUS_VIDES, [GLI]: zero, [COPRO]: "50" });
    assert.ok(!c.charges.postesManquants.some((p) => p.cle === GLI), `zéro ${typeof zero}`);
    assert.deepEqual(c.charges.postesManquants.map((p) => p.cle), [PNO, GERANCE, TF]);
    assert.equal(c.charges.nbZeroExplicite, 1);
  }
  const { prompt } = promptDe(projection({ ...TOUS_VIDES, [GLI]: "0", [COPRO]: "50" }), true);
  const ligne = prompt.split("\n").find((l) => l.startsWith("- Postes non renseignés : ") && !l.includes("Dans les chiffres"));
  assert.ok(ligne && !ligne.includes("Garantie Loyers Impayés"), ligne);
  assert.match(prompt, /dont 1 à 0 € saisi volontairement, donc renseigné et non manquant/);
});

// ── T3 — Projection détaillée complète ─────────────────────────────────────
test("T3 : Projection détaillée complète (dont deux 0) → COMPLÈTE, aucun avertissement ni bloc d'incomplétude", () => {
  const { contexte, prompt } = promptDe(projection(CHARGES_COMPLETES), true);
  assert.equal(contexte.charges.statut, STATUTS_COMPLETUDE.COMPLET);
  assert.equal(estProjectionIncomplete(contexte), false);
  assert.match(prompt, /Complétude des charges détaillées : COMPLÈTE/);
  assert.match(prompt, /PROJECTION \(simulation sur hypothèses\)/);
  assert.doesNotMatch(prompt, /CHARGES DÉTAILLÉES INCOMPLÈTES/);
  assert.doesNotMatch(prompt, /Postes non renseignés|Postes invalides|INCOMPLÈTE/);
  assert.doesNotMatch(prompt, /données rétrospectives/i);
});

// ── T4 — Projection legacy au pourcentage ──────────────────────────────────
test("T4 : Projection legacy → modèle historique, statut sans objet, AUCUN avertissement propre aux cinq postes ; prompt utilisable", () => {
  const e = etudeLegacy();
  const { contexte, prompt } = promptDe(e, true);
  assert.equal(contexte.mode, MODES_ETUDE.PROJECTION);
  assert.equal(contexte.charges.modele, MODELES_CHARGES_CONTEXTE.HISTORIQUE);
  assert.equal(contexte.charges.statut, STATUTS_COMPLETUDE.SANS_OBJET);
  assert.deepEqual(contexte.charges.postesManquants, []);
  assert.match(prompt, /Modèle de charges : historique \(charges calculées en pourcentage des loyers encaissés\)/);
  assert.match(prompt, /Complétude des charges détaillées : sans objet/);
  assert.match(prompt, /PROJECTION \(simulation sur hypothèses\)/);
  assert.doesNotMatch(prompt, /CHARGES DÉTAILLÉES INCOMPLÈTES|Postes non renseignés|INCOMPLÈTE|SURESTIMÉS/);
  assert.match(prompt, /## TA MISSION/);
  assert.ok(prompt.length > 3000);
});

test("T4 : la détection du modèle réutilise evaluerCompletudeCharges — clés null ou absentes = historique, une clé même vide = détaillé", () => {
  for (const h of [{ charges_pct_loyers: 30 }, {}, undefined, { ...Object.fromEntries(CLES_CHARGES_DETAILLEES.map((k) => [k, null])) }]) {
    assert.equal(contexteDe(true, h).charges.modele, MODELES_CHARGES_CONTEXTE.HISTORIQUE, JSON.stringify(h));
  }
  assert.equal(contexteDe(true, { [GLI]: "" }).charges.modele, MODELES_CHARGES_CONTEXTE.DETAILLE);
});

// ── T5 — Rétrospectif ──────────────────────────────────────────────────────
test("T5 : Rétrospectif → mode correct, aucune alerte de complétude de Projection, données non présentées comme auditées", () => {
  const { contexte, prompt } = promptDe(etudeRetro(), false);
  assert.equal(contexte.mode, MODES_ETUDE.RETROSPECTIF);
  assert.equal(contexte.charges.modele, MODELES_CHARGES_CONTEXTE.SAISIE_COMPTABLE);
  assert.equal(contexte.charges.statut, STATUTS_COMPLETUDE.SANS_OBJET);
  assert.match(prompt, /Mode de l'étude : RÉTROSPECTIF \(données comptables saisies par l'utilisateur\)/);
  assert.match(prompt, /DONNÉES COMPTABLES PAR ANNÉE \(2 ans\)/);
  assert.match(prompt, /données comptables rétrospectives d'un investissement immobilier, saisies par l'utilisateur/);
  assert.doesNotMatch(prompt, /CHARGES DÉTAILLÉES INCOMPLÈTES|Postes non renseignés|Postes invalides|COMPLÈTE|INCOMPLÈTE|PROJECTION|SURESTIMÉS/);
  assert.match(prompt, /non auditées ni certifiées/);
  assert.match(prompt, /non nécessairement exhaustives/);
  assert.match(prompt, /Ne prétends pas que ces données ont été vérifiées, auditées ou certifiées par un tiers/);
  for (const affirmation of ["données auditées", "données certifiées", "comptes certifiés", "comptes audités", "sont auditées", "ont été auditées", "certifiées par un expert"]) {
    assert.ok(!prompt.includes(affirmation), `affirmation interdite : ${affirmation}`);
  }
});

test("T5 : fuite impossible — même avec des hypothèses de Projection détaillées incomplètes en entrée, le Rétrospectif n'en reçoit aucune alerte", () => {
  const c = contexteDe(false, TOUS_VIDES);
  assert.equal(c.mode, MODES_ETUDE.RETROSPECTIF);
  assert.equal(c.charges.statut, STATUTS_COMPLETUDE.SANS_OBJET);
  assert.deepEqual(c.charges.postesManquants, []);
  const e = etudeRetro();
  const prompt = construirePromptSynthese({ contexte: c, bien: e.entry.bien, results: e.results, hypotheses: e.entry.hypotheses, profil: null, outils });
  assert.doesNotMatch(prompt, /CHARGES DÉTAILLÉES INCOMPLÈTES|Postes non renseignés/);
});

// ── T6 — Réponse IA contrôlée (déterministe, sans réseau) ──────────────────
const REPONSE_SIMULEE = (note) => `**1. RÉSUMÉ EXÉCUTIF**\nSynthèse simulée.\n\nNOTE: ${note}/10\nJustification simulée.`;

test("T6 : extraction de la note — comportement identique à l'ancien traitement (virgule, point, absence)", () => {
  assert.equal(extraireNoteSynthese(REPONSE_SIMULEE("8")), 8);
  assert.equal(extraireNoteSynthese("NOTE: 7,5/10"), 7.5);
  assert.equal(extraireNoteSynthese("note: 6.25/10"), 6.25);
  assert.equal(extraireNoteSynthese("Pas de note ici"), null);
  assert.equal(extraireNoteSynthese(""), null);
  assert.equal(extraireNoteSynthese(undefined), null);
});

test("T6 : une note très élevée sur une Projection aux charges incomplètes n'est PAS présentée avec un qualificatif flatteur et reste marquée provisoire", () => {
  const note = extraireNoteSynthese(REPONSE_SIMULEE("9.5"));
  assert.equal(note, 9.5);
  const f = qualifierFiabiliteReponse(contexteDe(true, projection(CHARGES_PARTIELLES).entry.simHypotheses));
  assert.equal(f.niveau, "projection_incomplete");
  assert.equal(f.afficherQualificatifNote, false, "pas de « Excellent investissement… »");
  assert.equal(f.cleCaveat, "synthese.note_caveat_incomplete");
});

test("T6 : Projection complète ou legacy → note indicative (projection) ; Rétrospectif → aucune mise en garde propre à la Projection", () => {
  for (const sim of [projection(CHARGES_COMPLETES).entry.simHypotheses, etudeLegacy().entry.simHypotheses]) {
    const f = qualifierFiabiliteReponse(contexteDe(true, sim));
    assert.equal(f.niveau, "projection");
    assert.equal(f.afficherQualificatifNote, true);
    assert.equal(f.cleCaveat, "synthese.note_caveat_projection");
  }
  const r = qualifierFiabiliteReponse(contexteDe(false, undefined));
  assert.equal(r.niveau, "retrospectif");
  assert.equal(r.cleCaveat, null);
  assert.equal(r.afficherQualificatifNote, true);
});

test("T6 (limite documentée) : la conformité sémantique d'un texte libre n'est pas testable ; on vérifie les INSTRUCTIONS construites, pas une phrase exacte du modèle", () => {
  const { prompt } = promptDe(projection(TOUS_VIDES), true);
  assert.match(prompt, /la note globale doit refléter ce caractère provisoire/);
  assert.match(prompt, /NOTE: X\/10/, "le format de note attendu par l'analyseur est conservé");
});

// ── T7 — Non-régression ────────────────────────────────────────────────────
test("T7 : les valeurs fournies au modèle sont IDENTIQUES à l'ancienne construction (tableau annuel + indicateurs cumulés), pour Projection incomplète, complète, legacy et Rétrospectif", () => {
  const cas = [
    ["Projection incomplète", projection(CHARGES_PARTIELLES), true],
    ["Projection complète", projection(CHARGES_COMPLETES), true],
    ["Projection legacy", etudeLegacy(), true],
    ["Rétrospectif", etudeRetro(), false],
  ];
  for (const [nom, etude, isSim] of cas) {
    const { prompt } = promptDe(etude, isSim);
    const ref = blocsChiffresAvantSprint17(etude, isSim);
    assert.ok(ref.nbAnnees >= 1, nom);
    assert.ok(prompt.includes(ref.tableauPerf), `${nom} : tableau annuel identique`);
    assert.ok(prompt.includes(ref.indicateurs), `${nom} : indicateurs cumulés identiques`);
  }
});

test("T7 : la construction du prompt ne mute ni results ni les hypothèses ni le bien (aucun résultat numérique modifié)", () => {
  const etude = projection(CHARGES_PARTIELLES);
  const avant = JSON.stringify({ r: etude.results, b: etude.entry.bien, h: etude.entry.hypotheses, s: etude.entry.simHypotheses });
  promptDe(etude, true);
  assert.equal(JSON.stringify({ r: etude.results, b: etude.entry.bien, h: etude.entry.hypotheses, s: etude.entry.simHypotheses }), avant);
});

test("T7 : les valeurs des résultats sont indépendantes du signal — même Projection, mêmes chiffres que la complétude change ou non", () => {
  const a = promptDe(projection(TOUS_VIDES), true).prompt;
  const b = promptDe(projection(TOUS_VIDES), true).prompt;
  assert.equal(a, b, "déterminisme : mêmes entrées → même prompt");
  assert.equal(blocsChiffresAvantSprint17(projection(TOUS_VIDES)).tableauPerf, blocsChiffresAvantSprint17(projection(TOUS_VIDES)).tableauPerf);
});

test("T7 : la signature de contexte change au passage de \"\" à 0 (aucun résultat chiffré ne change, mais la synthèse générée devient périmée) et à tout changement de mode/complétude", () => {
  const sVide = signatureContexteSynthese(contexteDe(true, { ...CHARGES_COMPLETES, [PNO]: "" }));
  const sZero = signatureContexteSynthese(contexteDe(true, { ...CHARGES_COMPLETES, [PNO]: "0" }));
  assert.notEqual(sVide, sZero);
  assert.notEqual(signatureContexteSynthese(contexteDe(true, CHARGES_COMPLETES)), signatureContexteSynthese(contexteDe(false, CHARGES_COMPLETES)));
  assert.equal(signatureContexteSynthese(contexteDe(true, CHARGES_COMPLETES)), signatureContexteSynthese(contexteDe(true, { ...CHARGES_COMPLETES })));
  assert.equal(signatureContexteSynthese(null), "");
});

// ── Gardes statiques sur le composant (le rendu React n'est pas testable sous Node) ────────────────
const __dirname = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(__dirname, "..", "..", "Return-v3_57.jsx"), "utf8");
const debut = source.indexOf("function TabSynthese(");
const fin = source.indexOf("// ─── SIGNAL « CHARGES INCOMPLÈTES »", debut);
const corps = source.slice(debut, fin);

test("T7/T8 câblage : TabSynthese reçoit le mode et les hypothèses de Projection, et utilise le module pur (plus de prompt en dur)", () => {
  assert.ok(debut > 0 && fin > debut);
  assert.match(source, /case "synthese":\s+return <TabSynthese [^>]*isSimulation=\{isSimulation\} simHypotheses=\{simHypotheses\}/);
  assert.ok(corps.includes("construireContexteSynthese(") && corps.includes("construirePromptSynthese(") && corps.includes("extraireNoteSynthese("));
  assert.ok(!/données rétrospectives/i.test(corps), "l'ancienne formulation erronée a disparu du composant");
  assert.ok(!/Tu es un expert en investissement/.test(corps), "le prompt n'est plus dupliqué dans le composant");
});

test("T7 repli fournisseur : le traitement d'erreur existant est conservé (réponse non ok, message d'erreur, bouton Réessayer, note absente)", () => {
  assert.ok(corps.includes("if(!response.ok) throw new Error("));
  assert.ok(corps.includes('tl("synthese.error_api")') && corps.includes('tl("synthese.error_suffix")') && corps.includes('tl("common.retry")'));
  assert.ok(/catch\(e\)\{\s*setError\(e\.message\)/.test(corps));
  assert.ok(corps.includes("https://api.anthropic.com/v1/messages"));
});

test("T7 : la synthèse est invalidée quand le contexte (mode / complétude) change, pas seulement quand results change", () => {
  assert.match(corps, /\[results, signatureIA\]/);
});

// ── T9 — Langue et libellés ────────────────────────────────────────────────
test("T9 : le prompt est en français quelle que soit la langue de l'interface — libellés de postes résolus en \"fr\" (Standard i18n §7/§8), documenté", () => {
  assert.match(corps, /t\(libelle,"fr"\)/);
  const { prompt } = promptDe(projection(TOUS_VIDES), true);
  for (const l of Object.values(LIBELLES)) assert.ok(prompt.includes(l), l);
  assert.doesNotMatch(prompt, /Not filled in|Incomplete charges|Projection assumptions/);
  assert.match(prompt, /Rédige une synthèse structurée en français/);
});

test("T9 : les trois nouvelles chaînes d'interface existent en fr ET en en (distinctes)", () => {
  for (const k of ["synthese.subtitle_projection", "synthese.note_caveat_projection", "synthese.note_caveat_incomplete"]) {
    const m = source.match(new RegExp(`"${k.replace(/\./g, "\\.")}":\\s*\\{\\s*fr:"([^"]+)",\\s*en:"([^"]+)"`));
    assert.ok(m, k);
    assert.ok(m[1].length > 10 && m[2].length > 10 && m[1] !== m[2], k);
  }
  assert.ok(!/réelles saisies dans Return\.", en:"Automatic analysis of your projection/.test(source), "le sous-titre Projection ne parle plus de données réelles");
});
