import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  MODES_ETUDE, construireContexteSynthese, construirePromptSynthese, signatureContexteSynthese,
  qualifierFiabiliteReponse, estRetroIncomplet,
} from "../synthesePrompt.js";
import { CLES_CHARGES_DETAILLEES } from "../chargesDetaillees.js";
import { CHAMPS_ANNUELS, LIBELLES_FAMILLES_FR } from "../completudeRetrospectif.js";
import { performCreateStudy, performUpdateScenario } from "../studyActions.js";
import { createApplication, toLegacyEntry } from "../../application/index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";
import { parseNum, computeSimulation, computeAllYears, apportInvestissement } from "../../engine/index.js";

// Sprint 18 — Synthèse IA en mode Rétrospectif : le contexte transmis porte la complétude des données annuelles
// UNIQUEMENT quand l'audit a démontré un défaut (charges absentes, année vide, trou, champ invalide, valeurs complétées
// par le moteur). Sans constat, le prompt est IDENTIQUE à celui du Sprint 17, octet pour octet.
// Aucun appel réseau : on teste le contexte et le prompt construits, pas un modèle distant.

const __dirname = dirname(fileURLToPath(import.meta.url));
const REFERENCES = JSON.parse(readFileSync(join(__dirname, "fixtures", "prompts-sprint17.json"), "utf8"));
// Sprint 24C — ADAPTATION JUSTIFIÉE (références du Sprint 17 conservées telles quelles). La sortie de trésorerie de l'année 0 devient
// l'apport (coût + frais bancaires − emprunts) au lieu de apport + notaire + travaux : seules les lignes FTDi cumulé / VAN / TRI changent
// (vérifié ligne à ligne : 4 lignes par prompt concerné, aucune autre). Nouveaux textes complets figés dans prompts-sprint24c.json.
const REF24C = JSON.parse(readFileSync(join(__dirname, "fixtures", "prompts-sprint24c.json"), "utf8"));
const REF25 = JSON.parse(readFileSync(join(__dirname, "fixtures", "prompts-sprint25.json"), "utf8"));
const REF32 = JSON.parse(readFileSync(join(__dirname, "fixtures", "prompts-sprint32.json"), "utf8"));
// Sprint correctif Plus-value — ADAPTATION JUSTIFIÉE (références antérieures conservées) : décision du fondateur, « Enrichissement patrimonial net » =
// VNR + CAF cumulée − apport à l'investissement − capital remboursé cumulé (Sprint 33 ; impôt de revente 0), au lieu de VNR(dernière année) − VNR(An.0). SEULE cette ligne du prompt change.
// La ligne attendue est recalculée ici à la main à partir des résultats du moteur (jamais recopiée d'une sortie du prompt).
const LIGNE_EPN = /^- Enrichissement patrimonial net : .*$/m;
const ligneEpn = (bien, results, isSim) => {
  const last = results.filter((r) => r.annee > 0).slice(-1)[0];
  return `- Enrichissement patrimonial net : ${fmt.eur(last.valeur_nette_revente + last.cafCumul - apportInvestissement(bien, isSim) - ((results.find((r) => r.annee === 0)?.crd || 0) - last.crd))}`;
};
// Les listes « indicateurs sensibles / non affectés » du périmètre changent aussi, par cohérence : l'EPN inclut désormais la CAF cumulée (donc sensible aux charges)
// et l'ancien libellé « Enrichissement patrimonial net (valeur nette de revente) » devient « Enrichissement net patrimonial (valeur nette de revente) » (ENP, non affecté).
const avecEpn = (refTxt, bien, results, isSim) => refTxt
  .replace(LIGNE_EPN, ligneEpn(bien, results, isSim))
  .split("DSCR ; VAN ;").join("DSCR ; Enrichissement patrimonial net (inclut la CAF cumulée) ; VAN ;")
  .split("Enrichissement patrimonial net (valeur nette de revente)").join("Enrichissement net patrimonial (valeur nette de revente)");
// ADAPTATION JUSTIFIÉE (Sprint 39) : le déficit de l'An.0 est imputé sur les premiers bénéfices ; l'IS, le résultat net, la CAF et le FTDi par année changent.
// Les références antérieures sont comparées hors lignes détaillées par année « Dotation amort. / Résultat net / Capital remboursé » (le reste du prompt est identique).
const sans39 = (txt) => txt.split("\n").filter((l) => !/^    • (Dotation amort\.|Résultat net|Capital remboursé)/.test(l) && !/^- (CAF cumulée|CAF moyenne|IS )/.test(l)).join("\n");
const sansFlux = (txt) => txt.split("\n").filter((l) => !/^- (FTDi cumulé|VAN|TRI|Enrichissement patrimonial net)/.test(l)).join("\n");
const [COPRO, PNO, GERANCE, GLI, TF] = CLES_CHARGES_DETAILLEES;
const LIB = { [COPRO]: "Charges de copropriété", [PNO]: "Assurance PNO", [GERANCE]: "Honoraires de gérance", [GLI]: "Garantie Loyers Impayés (GLI)", [TF]: "Taxe foncière" };
const LIBELLES_CHAMPS = {
  loyers_hc: "Loyers Hors Charges (HC)", charges_encaissees: "Charges encaissées", autres_produits: "Autres produits", charges_copro: "Charges de copropriété",
  travaux: "Travaux", assurance_pno: "Assurance PNO", honoraires_gerance: "Honoraires de gérance", gli: "Garantie Loyers Impayés (GLI)", taxe_fonciere: "Taxe foncière",
  dotation_amortissement: "Dotation aux amortissements", interets_emprunt: "Intérêts d'emprunt", adi: "Assurance ADI", capital_rembourse_saisi: "Capital remboursé", is: "IS payé (réel)",
};
// Double de test de fmt (le vrai fmt est injecté par l'application) : identique à celui qui a produit les références.
const fmt = { eur: (v) => (v === null || v === undefined || isNaN(v)) ? "—" : `${Math.round(v)} €`, pct: (v, d = 2) => (isNaN(v) || v === null) ? "—" : `${(v * 100).toFixed(d)} %` };
const outils = { fmt, parseNum };

const appDe = (raw) => { const s = createInMemoryStorage(); if (raw) s.setItem("sl_biens_v1", JSON.stringify(raw)); return createApplication({ etudeRepository: createEtudeRepository(s) }); };
function projection(charges) {
  const a = appDe(); const id = performCreateStudy(a, { nom: "Etude A", type_bien: "T2", mode: "simulation", annee_achat: "2025", annee_exploitation: "2025", prix_achat: "100000" }).etude.id;
  const s0 = toLegacyEntry(a.getStudy(id)).simHypotheses; // Sprint 25 — ADAPTATION JUSTIFIÉE : une nouvelle projection démarre à 0 % de revalorisation des charges ; cette invariance (références du Sprint 17) porte sur
  // la règle historique (charges suivant le taux du loyer), conservée pour les études antérieures via revalorisation_charges = "" (option A).
  performUpdateScenario(a, id, { ...s0, revalorisation_charges: "", loyer_initial: "600", ...(charges || {}) });
  const e = toLegacyEntry(a.getStudy(id)); return { entry: e, results: computeSimulation(e.bien, e.simHypotheses, e.hypotheses) };
}
const LEGACY = { id: "OLD", mode: "simulation", createdAt: "2023-05-01T00:00:00.000Z", bien: { nom: "Etude B", type_bien: "T2", prix_achat: "120000", frais_notaire: "9000", annee_achat: "2021", annee_exploitation: "2022" }, annees: {}, hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 }, simHypotheses: { /* ADAPTATION JUSTIFIÉE (Sprint 36) : composant unique 100 % sur 25 ans, base 96 000 = ancienne dotation théorique 3 840 */ base_amortissable: "96000", amort_composants: [{ id: "legacy", label: "Équivalent ancienne dotation", pct: 100, duree: 25 }], duree_projection: 5, loyer_initial: "600", revalorisation_loyer: 1.5, taux_vacance: 5, charges_pct_loyers: 30, travaux_annuels: "", dotation_amort: "", interets_annee1: "", capital_annee1: "", taux_is: "", taux_is_seuil: "" } };
const Y = (o = {}) => ({ loyers_hc: "7200", charges_encaissees: "", autres_produits: "", charges_copro: "500", travaux: "", assurance_pno: "120", honoraires_gerance: "400", gli: "", taxe_fonciere: "600", dotation_amortissement: "3000", interets_emprunt: "2300", adi: "", capital_rembourse_saisi: "2965", is: "", ...o });
const SANS_CHARGES = { charges_copro: "", travaux: "", assurance_pno: "", honoraires_gerance: "", gli: "", taxe_fonciere: "" };
const VIDE = Object.fromEntries(CHAMPS_ANNUELS.map((k) => [k, ""]));
const BIEN = { nom: "Etude C", type_bien: "T2", annee_achat: "2022", annee_exploitation: "2022", prix_achat: "100000", frais_notaire: "8000", duree_amortissement: 25, prets: [{ id: "p1", label: "Prêt 1", montant_emprunt: "80000", taux_emprunt: "3", duree_emprunt: "20", taux_adi: "0", frais_caution: "", frais_dossier: "" }] };
const RETRO = (annees) => ({ id: "RC", mode: "analyse", createdAt: "2026-01-01T00:00:00.000Z", bien: BIEN, annees, hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 } });
const IS_SAISIS = { 1: Y({ is: "150" }), 2: Y({ is: "160" }), 3: Y({ is: "170" }) };

// Prompt Rétrospectif construit AVEC les nouvelles entrées (annees, results, outils, libellesChamps)
function promptRetro(annees, { avecEntrees = true } = {}) {
  const e = toLegacyEntry(appDe([RETRO(annees)]).getStudy("RC"));
  const results = computeAllYears(e.bien, e.annees, e.hypotheses);
  const contexte = construireContexteSynthese(avecEntrees
    ? { isSimulation: false, simHypotheses: e.simHypotheses, libellesPostes: LIB, annees: e.annees, results, outils: { parseNum }, libellesChamps: LIBELLES_CHAMPS }
    : { isSimulation: false, simHypotheses: e.simHypotheses, libellesPostes: LIB });
  return { contexte, prompt: construirePromptSynthese({ contexte, bien: e.bien, results, hypotheses: e.hypotheses, profil: null, outils }) };
}
function promptProjection({ entry, results }) {
  const contexte = construireContexteSynthese({ isSimulation: true, simHypotheses: entry.simHypotheses, libellesPostes: LIB });
  return construirePromptSynthese({ contexte, bien: entry.bien, results, hypotheses: entry.hypotheses, profil: null, outils });
}

// ── 1. Invariance : aucune régression sur ce qui n'a pas de défaut ────────────────────────────────────
test("invariance Sprint 17 : les trois prompts de PROJECTION sont identiques octet pour octet à la référence", () => {
  const pIncomplete = projection({ [COPRO]: "900", [PNO]: "", [GERANCE]: "abc", [GLI]: "0", [TF]: "" });
  const pComplete = projection({ [COPRO]: "900", [PNO]: "0", [GERANCE]: "450", [GLI]: "0", [TF]: "700" });
  assert.equal(promptProjection(pIncomplete), avecEpn(REFERENCES.projection_incomplete, pIncomplete.entry.bien, pIncomplete.results, true));
  assert.equal(promptProjection(pComplete), avecEpn(REFERENCES.projection_complete, pComplete.entry.bien, pComplete.results, true));
  const e = toLegacyEntry(appDe([LEGACY]).getStudy("OLD"));
  const legacy = promptProjection({ entry: e, results: computeSimulation(e.bien, e.simHypotheses, e.hypotheses) });
  // Sprint 25 — ADAPTATION JUSTIFIÉE : la CAF cumulée de Projection part de − apport (CAF An.0 = − apport) : seule la ligne « CAF cumulée » change
  // (14 849 € → −105 151 €, soit −120 000 € d'apport). Nouveau texte complet figé dans prompts-sprint25.json.
  const sansCaf = (txt) => sans39(sansFlux(txt)).split("\n").filter((l) => !/^- CAF cumulée/.test(l)).join("\n");
  assert.equal(sansCaf(legacy), sansCaf(REFERENCES.projection_legacy)); // Sprint 24C + 25 : hors FTDi cumulé / VAN / TRI / CAF cumulée, identique au Sprint 17
  assert.equal(sansCaf(legacy), sansCaf(REF25.projection_legacy));
  // Sprint 32 — ADAPTATION JUSTIFIÉE : l'An.0 de Projection passe par la chaîne comptable (CAF An.0 = − (notaire + travaux + agence + frais bancaires) ;
  // ici − 9 000 €) et la CAF cumulée la prolonge : la ligne « CAF cumulée » passe de −105 151 € à 14 849 €, aucune autre ligne ne change
  // (prompts-sprint32.json = texte Sprint 25 dont cette seule ligne est modifiée).
  const resLegacy = computeSimulation(e.bien, e.simHypotheses, e.hypotheses);
  assert.equal(sans39(sansFlux(legacy)), sans39(sansFlux(avecEpn(REF32.projection_legacy, e.bien, resLegacy, true))));   // Sprint 39 : FTDi cumulé / VAN / TRI dépendent aussi de l'IS   // Sprint correctif Plus-value : seule la ligne « Enrichissement patrimonial net » diffère
});

test("invariance Sprint 17 : un Rétrospectif COMPLET (charges présentes, IS et capital saisis) est identique à la référence, avec ou sans les nouvelles entrées", () => {
  for (const prompt of [promptRetro(IS_SAISIS).prompt, promptRetro(IS_SAISIS, { avecEntrees: false }).prompt]) {
    assert.equal(sansFlux(prompt), sansFlux(REFERENCES.retro_complet_is_et_capital_saisis)); // Sprint 24C : hors FTDi cumulé / VAN / TRI
    const eR = toLegacyEntry(appDe([RETRO(IS_SAISIS)]).getStudy("RC"));
    assert.equal(prompt, avecEpn(REF24C.retro_complet_is_et_capital_saisis, eR.bien, computeAllYears(eR.bien, eR.annees, eR.hypotheses), false));   // Sprint correctif Plus-value : seule la ligne EPN diffère
  }
  const { contexte } = promptRetro(IS_SAISIS);
  assert.equal(contexte.retro.aConstats, false);
  assert.equal(contexte.retro.aNotes, false);
});

test("rétro-compatibilité : sans annees/outils, retro vaut null (appelants du Sprint 17)", () => {
  assert.equal(promptRetro(IS_SAISIS, { avecEntrees: false }).contexte.retro, null);
  assert.equal(construireContexteSynthese({ isSimulation: true, simHypotheses: {}, libellesPostes: LIB }).retro, null);
});

test("un zéro explicite sur les charges (six postes à 0) est renseigné : aucun constat, prompt identique à la référence", () => {
  const zeros = Object.fromEntries(["charges_copro", "travaux", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere"].map((c) => [c, "0"]));
  const annees = { 1: Y({ ...zeros, is: "150" }), 2: Y({ is: "160" }), 3: Y({ is: "170" }) };
  const { contexte, prompt } = promptRetro(annees);
  assert.equal(contexte.retro.aConstats, false);
  assert.doesNotMatch(prompt, /LIMITES DE LECTURE|Charges non renseignées/);
});

// ── 2. Constats : le contexte transmis nomme années, champs et périmètre ───────────────────────────────
const ANNEES_DEFAUTS = { 1: Y({ is: "150" }), 2: Y({ ...SANS_CHARGES, is: "160" }), 4: Y({ loyers_hc: "5-3", is: "170" }), 5: { ...VIDE } };

test("constats : le prompt nomme les années à charges absentes, l'année vide, le trou et le champ invalide avec la valeur lue", () => {
  const { contexte, prompt } = promptRetro(ANNEES_DEFAUTS);
  assert.equal(contexte.mode, MODES_ETUDE.RETROSPECTIF);
  assert.equal(estRetroIncomplet(contexte), true);
  assert.match(prompt, /## LIMITES DE LECTURE DES DONNÉES RÉTROSPECTIVES/);
  assert.match(prompt, /Charges non renseignées \(aucun des six postes de charges saisi\) : An\. 2\./);
  assert.match(prompt, /Année sans aucune donnée saisie : An\. 5\./);
  assert.match(prompt, /Année\(s\) absente\(s\) de la séquence : An\. 3\./);
  assert.match(prompt, /An\. 4 « Loyers Hors Charges \(HC\) » : « 5-3 » lu comme 5/);
  assert.match(prompt, /Complétude des données annuelles : À COMPLÉTER/);
  assert.match(prompt, /Un montant saisi à 0 € est renseigné/);
});

test("constats : « valeur inconnue » (pas « aucune charge »), instructions de nuance et priorité aux données à compléter", () => {
  const { prompt } = promptRetro(ANNEES_DEFAUTS);
  assert.match(prompt, /cela ne signifie PAS qu'il n'y a eu aucune charge : la valeur est inconnue/);
  assert.match(prompt, /ne recalcule pas les chiffres et n'invente ni les montants manquants/);
  assert.match(prompt, /distingue les constats calculables.*les indicateurs provisoires et les limites de l'analyse/s);
  assert.match(prompt, /la note globale doit refléter le caractère partiel/);
  assert.match(prompt, /place en priorité, dans les recommandations, la saisie ou la correction des données citées/);
});

test("constats : indicateurs concernés ET non concernés nommés (pas de disqualification générique)", () => {
  const { prompt, contexte } = promptRetro({ 1: Y({ is: "150" }), 2: Y({ ...SANS_CHARGES, is: "160" }), 3: Y({ is: "170" }) });
  const concernes = prompt.split("\n").find((l) => l.startsWith("- Indicateurs concernés par ces constats"));
  const non = prompt.split("\n").find((l) => l.startsWith("- Indicateurs non concernés par ces constats"));
  assert.ok(concernes && non);
  for (const f of ["charges", "ebe", "rex", "rcai", "resultat_net", "caf", "flux", "dscr", "valorisation", "levier"]) assert.ok(concernes.includes(LIBELLES_FAMILLES_FR[f]), `concerné : ${f}`);
  for (const f of ["produits", "rendement_brut", "financement", "dotation", "capital", "vnr", "patrimoine"]) assert.ok(non.includes(LIBELLES_FAMILLES_FR[f]), `non concerné : ${f}`);
  assert.ok(!non.includes("EBE") && !concernes.includes("Produits (loyers)"));
  assert.match(non, /ne pas les disqualifier de façon générique/);
  assert.deepEqual(contexte.retro.perimetre.conditionnelles, ["is"]);
  assert.match(concernes, /IS \(seulement s'il est estimé ou si le capital remboursé est saisi\)/);
});

test("constats : seules les lignes visées sont ajoutées — AUCUNE ligne du prompt Sprint 17 n'est retirée ni modifiée, chiffres compris", () => {
  const avec = promptRetro(ANNEES_DEFAUTS).prompt.split("\n");
  const sans = promptRetro(ANNEES_DEFAUTS, { avecEntrees: false }).prompt.split("\n");
  const retirees = sans.filter((l) => !avec.includes(l));
  assert.deepEqual(retirees, [], "aucune ligne de l'ancien prompt n'est retirée");
  assert.ok(avec.length > sans.length);
  const chiffres = (ls) => ls.filter((l) => /€|%|An\.\d|DSCR|TRI|VAN|CRD|FTDi|CAF/.test(l) && !l.startsWith("- "));
  assert.deepEqual(chiffres(avec).filter((l) => /^\s*(•|An\.)/.test(l)), chiffres(sans).filter((l) => /^\s*(•|An\.)/.test(l)));
});

test("constats : le bloc est placé après les indicateurs et avant les règles de fiabilité", () => {
  const p = promptRetro(ANNEES_DEFAUTS).prompt;
  const i = p.indexOf("## INDICATEURS CUMULÉS"), l = p.indexOf("## LIMITES DE LECTURE"), r = p.indexOf("## RÈGLES DE FIABILITÉ"), m = p.indexOf("## TA MISSION");
  assert.ok(i > 0 && i < l && l < r && r < m);
});

test("Rétrospectif : aucun vocabulaire propre à la Projection, aucune affirmation d'audit ou de certification", () => {
  const p = promptRetro(ANNEES_DEFAUTS).prompt;
  assert.doesNotMatch(p, /PROJECTION|CHARGES DÉTAILLÉES INCOMPLÈTES|Postes non renseignés|cinq postes annuels|SURESTIMÉS/);
  assert.match(p, /Mode de l'étude : RÉTROSPECTIF/);
  for (const affirmation of ["données auditées", "données certifiées", "comptes certifiés", "comptes audités", "sont auditées", "ont été auditées"]) assert.ok(!p.includes(affirmation), affirmation);
  assert.match(p, /non auditées ni certifiées/);
});

// ── 3. Valeurs complétées par le moteur (provenance explicite) ──────────────────────────────────────────
test("IS non saisi (chaîne vide) : le prompt dit que le montant est une estimation théorique, sans le présenter comme une lacune de saisie", () => {
  const { contexte, prompt } = promptRetro({ 1: Y({ loyers_hc: "30000" }), 2: Y({ is: "160" }), 3: Y({ is: "170" }) });   // Sprint 39 : loyers relevés, l'IS estimé doit rester > 0 malgré le déficit de l'An.0
  assert.equal(contexte.retro.aConstats, false, "un IS estimé n'est pas une lacune");
  assert.equal(contexte.retro.aNotes, true);
  assert.match(prompt, /IS non saisi : An\. 1\. Le montant d'IS indiqué est une estimation théorique du moteur .* non un impôt payé constaté/);
  assert.doesNotMatch(prompt, /Complétude des données annuelles : À COMPLÉTER/);
  assert.doesNotMatch(prompt, /Indicateurs concernés par ces constats/);
  assert.match(prompt, /précise que ces montants ne sont pas des montants constatés/);
});

test("IS absent des données (propriété manquante) : traité comme non saisi (estimation théorique), jamais « compté pour 0 € » (Sprint 19)", () => {
  const sansIs = Y({ loyers_hc: "30000" }); delete sansIs.is;   // Sprint 39 : loyers relevés (déficit An.0 absorbé, IS estimé > 0)
  const { prompt } = promptRetro({ 1: sansIs, 2: Y({ is: "160" }) });
  assert.match(prompt, /IS non saisi : An\. 1\./);
  assert.doesNotMatch(prompt, /IS absent des données/);
});

test("IS saisi à zéro (\"0\" ou 0) : jamais signalé comme non saisi ni comme estimation", () => {
  for (const is of ["0", 0]) {
    const { prompt } = promptRetro({ 1: Y({ is }), 2: Y({ is: "160" }) });
    assert.doesNotMatch(prompt, /IS non saisi/, String(is));
  }
});

test("capital remboursé non saisi OU saisi à 0 : le prompt dit qu'il provient du tableau d'amortissement (règle documentée), pas d'un relevé", () => {
  const { prompt } = promptRetro({ 1: Y({ is: "150", capital_rembourse_saisi: "" }), 2: Y({ is: "160" }) });
  assert.match(promptRetro({ 1: Y({ is: "150", capital_rembourse_saisi: "0" }), 2: Y({ is: "160" }) }).prompt, /Capital remboursé non saisi ou saisi à 0 € : An\. 1\./, "un 0 saisi retombe aussi sur le tableau");
  assert.match(prompt, /Capital remboursé non saisi ou saisi à 0 € : An\. 1\. Selon la règle de l'application \(une saisie doit être positive pour être retenue\), la valeur utilisée provient du tableau d'amortissement des prêts, non d'un relevé de remboursement\./);
});

// ── 4. Traitement de la réponse et invalidation ────────────────────────────────────────────────────────
test("réponse : Rétrospectif incomplet → pas de qualificatif flatteur, note marquée provisoire ; Rétrospectif complet ou notes seules → inchangé", () => {
  const f = qualifierFiabiliteReponse(promptRetro(ANNEES_DEFAUTS).contexte);
  assert.deepEqual(f, { niveau: "retrospectif_incomplet", afficherQualificatifNote: false, cleCaveat: "synthese.note_caveat_retro_incomplete" });
  for (const annees of [IS_SAISIS, { 1: Y(), 2: Y({ is: "160" }) }]) {
    assert.deepEqual(qualifierFiabiliteReponse(promptRetro(annees).contexte), { niveau: "retrospectif", afficherQualificatifNote: true, cleCaveat: null });
  }
});

test("réponse : les niveaux de la Projection (Sprint 17) sont inchangés", () => {
  const sim = (charges) => construireContexteSynthese({ isSimulation: true, simHypotheses: projection(charges).entry.simHypotheses, libellesPostes: LIB });
  assert.equal(qualifierFiabiliteReponse(sim({ [COPRO]: "", [PNO]: "", [GERANCE]: "", [GLI]: "", [TF]: "" })).niveau, "projection_incomplete");
  assert.equal(qualifierFiabiliteReponse(sim({ [COPRO]: "1", [PNO]: "0", [GERANCE]: "1", [GLI]: "1", [TF]: "1" })).niveau, "projection");
});

test("signature : change quand un constat ou une note de provenance change (y compris année vide, trou, valeur lue) ; stable sinon", () => {
  const sig = (annees) => signatureContexteSynthese(promptRetro(annees).contexte);
  const base = sig(IS_SAISIS);
  assert.equal(sig({ 1: Y({ is: "150" }), 2: Y({ is: "160" }), 3: Y({ is: "170" }) }), base, "mêmes données → même signature");
  assert.notEqual(sig({ ...IS_SAISIS, 2: Y({ ...SANS_CHARGES, is: "160" }) }), base, "charges absentes");
  assert.notEqual(sig({ ...IS_SAISIS, 2: Y({ is: "160", loyers_hc: "5-3" }) }), base, "valeur mal formée");
  assert.notEqual(sig({ 1: IS_SAISIS[1], 3: IS_SAISIS[3] }), base, "trou");
  assert.notEqual(sig({ ...IS_SAISIS, 2: Y({ is: "", loyers_hc: "30000" }) }), base, "IS estimé");   // Sprint 39 : loyers relevés pour que l'IS estimé soit > 0
  assert.notEqual(sig({ ...IS_SAISIS, 2: Y({ ...SANS_CHARGES, is: "160", loyers_hc: "5-3" }) }), sig({ ...IS_SAISIS, 2: Y({ ...SANS_CHARGES, is: "160", loyers_hc: "7-3" }) }), "valeur lue différente (5-3 lu comme 5, 7-3 lu comme 7)");
});

test("garde de câblage : TabSynthese transmet annees, results, parseNum et les libellés français des champs au contexte", () => {
  const src = readFileSync(join(__dirname, "..", "..", "Return-v3_57.jsx"), "utf8");
  const d = src.indexOf("function TabSynthese("), corps = src.slice(d, d + 3500);
  assert.match(corps, /construireContexteSynthese\(\{isSimulation, simHypotheses, libellesPostes, annees, results, outils:\{parseNum\}, libellesChamps\}\)/);
  assert.match(corps, /t\(CLE_LIBELLE_CHAMP\[c\],"fr"\)/);
});
