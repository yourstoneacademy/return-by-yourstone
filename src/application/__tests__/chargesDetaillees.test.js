import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createApplication, comparerEtudes } from "../index.js";
import { recalculateEtude } from "../recalculateEtude.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";
import { POSTES_CHARGES_COURANTES } from "../../domain/index.js";
import {
  performCreateStudy, performUpdateScenario, performUpdateBienChamp, performUpdateHypotheses, performSetPeriode,
  performCreateRetrospectiveFromProjection, performAddFinancement,
} from "../../ui/studyActions.js";

// Sprint 14 — flux Application / Persistence / UI wiring pour les charges détaillées.

const KEY = "sl_biens_v1";
const CLES = ["charges_copro_initiales", "assurance_pno_initiale", "honoraires_gerance_initiales", "gli_initiales", "taxe_fonciere_initiale"];
const build = (raw) => {
  const storage = createInMemoryStorage();
  if (raw) storage.setItem(KEY, JSON.stringify(raw));
  const etudeRepository = createEtudeRepository(storage);
  return { storage, application: createApplication({ etudeRepository }) };
};
const rawOf = (storage) => JSON.parse(storage.getItem(KEY) || "[]");
const legacyAncienne = (id = "OLD1") => ({
  id, mode: "simulation", createdAt: "2023-05-01T00:00:00.000Z",
  bien: { nom: "Ancien", adresse: "1 rue A", type_bien: "T2", surface: "40", prix_achat: "120000", frais_notaire: "9000", annee_achat: "2021", annee_exploitation: "2022", prets: [{ id: 7, label: "P1", montant_emprunt: "100000", duree_emprunt: "20", taux_emprunt: "3", taux_adi: "0.3", frais_caution: "500", frais_dossier: "300", champ_pret_inconnu: "keep" }], champ_bien_inconnu: "keep" },
  annees: {}, hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
  simHypotheses: { duree_projection: 10, loyer_initial: "650", revalorisation_loyer: 1.5, taux_vacance: 5, charges_pct_loyers: 30, travaux_annuels: "300", dotation_amort: "", interets_annee1: "", capital_annee1: "", taux_is: "", taux_is_seuil: "" },
  champ_entree_inconnu: { a: 1 },
});
function nouvelleProjection(application) {
  const p = performCreateStudy(application, { nom: "T3 Blagnac", type_bien: "T3", mode: "simulation", annee_achat: "2024", annee_exploitation: "2025" }).etude;
  performUpdateBienChamp(application, p.id, { prix_achat: "160000", frais_notaire: "12800" });
  performAddFinancement(application, p.id, { montant_emprunt: "150000", duree_emprunt: "25", taux_emprunt: "3.8", taux_adi: "0.25", frais_caution: "1000", frais_dossier: "400" });
  performUpdateScenario(application, p.id, { duree_projection: 6, loyer_initial: "900", taux_vacance: 5, revalorisation_loyer: 2, travaux_annuels: "300" });
  return p.id;
}

test("nouvelle Projection : possède les cinq hypothèses (\"\" = non renseigné), persistées dans simHypotheses ; aucun montant inventé ; recalcul sans charge tant que rien n'est saisi", () => {
  const { application, storage } = build();
  const id = nouvelleProjection(application);
  const e = application.getStudy(id);
  for (const c of ["chargesCoproInitiales", "assurancePnoInitiale", "honorairesGeranceInitiales", "gliInitiales", "taxeFonciereInitiale"]) assert.strictEqual(e.scenario[c], "", c);
  const raw = rawOf(storage)[0].simHypotheses;
  for (const k of CLES) assert.strictEqual(raw[k], "", `${k} stocké`);
  const out = application.recalculateStudy(id);
  for (const r of out.results.slice(1)) assert.strictEqual(r.charges_courantes, 0, "nouvelle projection : le pourcentage global n'alimente plus les charges");
  for (const p of out.periodesProjetees) for (const k of POSTES_CHARGES_COURANTES) assert.ok(!(k in p.donnees), `${k} absent tant que non renseigné`);
});

test("saisie UI des cinq montants (performUpdateScenario avec les clés legacy) : stockée exactement, relue, recalculée ; Periode projetées avec les cinq postes revalorisés comme les loyers", () => {
  const { application, storage } = build();
  const id = nouvelleProjection(application);
  // Sprint 25 — ADAPTATION JUSTIFIÉE : une NOUVELLE projection démarre à 0 % de revalorisation des charges. Ce test vérifie la règle historique
  // (postes revalorisés comme les loyers) : elle s'applique quand le taux des charges n'est pas renseigné ("" = études antérieures, option A).
  performUpdateScenario(application, id, { charges_copro_initiales: "1000", assurance_pno_initiale: "150", honoraires_gerance_initiales: "700", gli_initiales: "", taxe_fonciere_initiale: "0", revalorisation_charges: "" });
  const raw = rawOf(storage)[0].simHypotheses;
  assert.deepEqual(CLES.map((k) => raw[k]), ["1000", "150", "700", "", "0"]);
  const rechargee = createApplication({ etudeRepository: createEtudeRepository(storage) });
  const e = rechargee.getStudy(id);
  assert.strictEqual(e.scenario.gliInitiales, "", "\"\" conservé après rechargement");
  assert.strictEqual(e.scenario.taxeFonciereInitiale, "0", "\"0\" conservé après rechargement");
  const out = rechargee.recalculateStudy(id);
  out.periodesProjetees.forEach((p) => {
    const coef = Math.pow(1.02, p.annee - 1);
    assert.strictEqual(p.donnees.charges_copro, 1000 * coef);
    assert.ok(!("gli" in p.donnees), "GLI non renseignée : absente");
    assert.strictEqual(p.donnees.taxe_fonciere, 0);
    assert.ok(!("charges_courantes_agregees" in p.donnees));
  });
});

test("TESTS 16, 17, 18 — Periode projetée : contient les cinq postes renseignés, ne contient plus charges_courantes_agregees, aucun poste n'est créé quand il est absent (ancienne projection comprise)", () => {
  const { application } = build();
  const id = nouvelleProjection(application);
  performUpdateScenario(application, id, { charges_copro_initiales: "1000", assurance_pno_initiale: "150", honoraires_gerance_initiales: "700", gli_initiales: "250", taxe_fonciere_initiale: "900" });
  for (const p of application.recalculateStudy(id).periodesProjetees) {
    for (const k of POSTES_CHARGES_COURANTES) assert.strictEqual(typeof p.donnees[k], "number", k);
    assert.ok(!("charges_courantes_agregees" in p.donnees));
  }
  const ancienne = build([legacyAncienne()]);
  const out = ancienne.application.recalculateStudy("OLD1");
  for (const p of out.periodesProjetees) {
    for (const k of POSTES_CHARGES_COURANTES) assert.ok(!(k in p.donnees), `${k} ne doit pas être créé pour une ancienne projection`);
    assert.ok(!("charges_courantes_agregees" in p.donnees));
  }
});

test("TESTS 24–26 (flux réel) — ancienne Projection chargée sans écriture, recalculée avec le pourcentage global (résultats inchangés), enregistrée sans perte ni ajout des cinq clés", () => {
  const entry = legacyAncienne();
  const { application, storage } = build([entry]);
  const avant = storage.getItem(KEY);
  for (let i = 0; i < 3; i++) { application.getStudy("OLD1"); application.listStudies(); application.recalculateStudy("OLD1"); }
  assert.equal(storage.getItem(KEY), avant, "lire et recalculer n'écrivent rien");
  const out = application.recalculateStudy("OLD1");
  assert.ok(out.results[1].charges_courantes > 0, "fallback legacy : charges en % des loyers");
  assert.strictEqual(out.results[1].charges_courantes, out.results[1].loyers_hc * 0.3);
  performUpdateBienChamp(application, "OLD1", { nom: "Modifié" });
  performUpdateHypotheses(application, "OLD1", { taux_actualisation: 5 });
  const apres = rawOf(storage)[0];
  for (const k of CLES) assert.ok(!(k in apres.simHypotheses), `${k} n'est pas inventé à l'enregistrement`);
  for (const [k, v] of Object.entries(entry.simHypotheses)) assert.deepEqual(apres.simHypotheses[k], v, `simHypotheses.${k}`);
  assert.deepEqual(apres.champ_entree_inconnu, { a: 1 });
  assert.equal(apres.bien.champ_bien_inconnu, "keep");
  assert.equal(apres.bien.prets[0].champ_pret_inconnu, "keep");
  assert.equal(apres.bien.nom, "Modifié");
});

test("ancienne Projection : saisir un premier montant détaillé bascule en modèle détaillé (présence des hypothèses) ; les quatre autres restent non écrites ; le pourcentage global n'est plus utilisé", () => {
  const { application, storage } = build([legacyAncienne()]);
  const avant = application.recalculateStudy("OLD1").results[1].charges_courantes;
  performUpdateScenario(application, "OLD1", { gli_initiales: "250" });
  const raw = rawOf(storage)[0].simHypotheses;
  assert.deepEqual(CLES.filter((k) => k in raw), ["gli_initiales"]);
  const out = application.recalculateStudy("OLD1");
  assert.strictEqual(out.results[1].charges_courantes, 250);
  assert.notEqual(out.results[1].charges_courantes, avant);
  assert.strictEqual(out.results[1].gli, 250);
});

test("Projection → Rétrospectif (Sprints 12/13 inchangés) : les cinq hypothèses ne sont pas copiées dans la rétrospective (scenario null), même Bien.id, parametresAnalyse copié, observedData vide", () => {
  const { application, storage } = build();
  const id = nouvelleProjection(application);
  performUpdateScenario(application, id, { charges_copro_initiales: "1000", gli_initiales: "250" });
  performUpdateHypotheses(application, id, { taux_actualisation: 6, taux_revalorisation: 3 });
  const p = application.getStudy(id);
  const { etude: r, legacyEntry } = performCreateRetrospectiveFromProjection(application, id);
  assert.strictEqual(r.scenario, null);
  assert.deepEqual(r.observedData.periodes, []);
  assert.strictEqual(r.investissement.bien.id, p.investissement.bien.id);
  assert.equal(r.parametresAnalyse.tauxActualisation, 6);
  assert.equal(r.parametresAnalyse.tauxRevalorisation, 3);
  assert.deepEqual(r.trajectoire, p.trajectoire);
  const rawR = rawOf(storage).find((e) => e.id === r.id);
  for (const k of CLES) assert.ok(!(k in (rawR.simHypotheses || {})), `${k} : pas de copie de scénario dans la rétrospective`);
  assert.ok(!JSON.stringify(legacyEntry).includes("charges_copro_initiales"));
});

test("parcours complet — Projection détaillée → rétrospectif → saisie réelle des cinq postes → comparaison poste à poste (écarts, 0 réel, vide = DONNEE_MANQUANTE) sans agrégat", () => {
  const { application } = build();
  const id = nouvelleProjection(application);
  performUpdateScenario(application, id, { charges_copro_initiales: "1000", assurance_pno_initiale: "150", honoraires_gerance_initiales: "700", gli_initiales: "250", taxe_fonciere_initiale: "900" });
  const { etude: r } = performCreateRetrospectiveFromProjection(application, id);
  performSetPeriode(application, r.id, 1, { loyers_hc: "9000", charges_copro: "1100", assurance_pno: "150", honoraires_gerance: "0", gli: "", travaux: "300", dotation_amortissement: "5000", interets_emprunt: "6000", adi: "400", capital_rembourse_saisi: "", is: "0" });
  const sortie = comparerEtudes(application.getStudy(id), application.getStudy(r.id));
  const c = (champ) => sortie[0].comparaisons.find((x) => x.champ === champ);
  assert.deepEqual([c("charges_copro").projection, c("charges_copro").retrospectif, c("charges_copro").ecartAbsolu, c("charges_copro").statut], [1000, 1100, 100, "COMPARABLE"]);
  assert.deepEqual([c("assurance_pno").ecartAbsolu, c("assurance_pno").ecartRelatif], [0, 0]);
  assert.deepEqual([c("honoraires_gerance").retrospectif, c("honoraires_gerance").ecartAbsolu, c("honoraires_gerance").ecartRelatif, c("honoraires_gerance").statut], [0, -700, -1, "COMPARABLE"], "0 réel");
  assert.deepEqual([c("gli").statut, c("gli").retrospectif, c("gli").projection], ["DONNEE_MANQUANTE", null, 250], "vide = manquant");
  assert.deepEqual([c("taxe_fonciere").statut, c("taxe_fonciere").retrospectif], ["DONNEE_MANQUANTE", null]);
  assert.ok(!JSON.stringify(sortie).includes("charges_courantes_agregees"));
  assert.deepEqual(sortie.map((x) => x.annee), [1, 2, 3, 4, 5, 6]);
});

// ─── UI source (monolithe) ──────────────────────────────────────────────────
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const jsx = readFileSync(join(racine, "Return-v3_57.jsx"), "utf8");

test("UI — les cinq champs sont saisissables dans la zone d'hypothèses Projection avec les libellés métier existants ; [adapté Sprint 25] le champ chargesPct est supprimé de l'interface", () => {
  const debut = jsx.indexOf("const POSTES_CHARGES_DETAILLEES");
  const zone = jsx.slice(debut, jsx.indexOf("{/* Amortissements par composants (Sprint 36)", debut) /* ADAPTATION JUSTIFIÉE (Sprint 36) : la section « Amortissement » suivant les charges est remplacée par « Amortissements par composants » */);
  assert.ok(zone.length > 1500, "zone TabSimHypotheses trouvée");
  for (const k of CLES) assert.ok(zone.includes(`"${k}"`), `${k} dans TabSimHypotheses`);
  for (const l of ["compta.label_charges_copro", "compta.label_assurance_pno", "compta.label_honoraires_gerance", "compta.label_gli", "compta.label_taxe_fonciere"]) assert.ok(zone.includes(l), l);
  // Sprint 25 — ADAPTATION JUSTIFIÉE (demande du fondateur) : le champ « Charges en % des loyers (ancien modèle) » est SUPPRIMÉ de l'interface
  // (les études antérieures restent chargeables : propriété et branche moteur conservées, pas de migration).
  assert.doesNotMatch(zone, /Charges en % des loyers/);
  assert.doesNotMatch(zone, /set\("charges_pct_loyers"\)/);
  assert.doesNotMatch(zone, /localStorage|etudeRepository|toLegacyEntry/);
  // table de traduction du scénario côté UI wiring
  const actions = readFileSync(join(racine, "ui", "studyActions.js"), "utf8");
  for (const k of CLES) assert.ok(actions.includes(k), `${k} dans la table de traduction`);
});

test("UI — l'onglet Rétrospectif (comptabilité) n'est pas modifié par le sprint : ses libellés et champs de saisie restent ceux d'origine", () => {
  const compta = jsx.slice(jsx.indexOf("function TabComptabilite"), jsx.indexOf("function TabHypotheses("));
  assert.ok(compta.length > 1000);
  for (const k of ["charges_copro", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere", "capital_rembourse_saisi"]) assert.ok(compta.includes(k), `${k} (saisie rétrospective inchangée)`);
  assert.ok(!compta.includes("charges_copro_initiales"));
});

test("architecture — Sprint 14 sans Supabase / Suite / React hors UI ; fonction de calcul de l'agrégat conservée comme utilitaire (pas de champ)", () => {
  const code = (f) => readFileSync(join(racine, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  for (const f of ["engine/computeSimulation.js", "domain/scenario.js", "domain/adapters/engineInputs.js", "application/projectionPeriodes.js", "application/comparerEtudes.js"]) {
    assert.doesNotMatch(code(f), /supabase|yourstone[-_ ]?suite|from\s+["']react["']|localStorage/i, f);
  }
  assert.match(code("application/chargesCourantesAgregees.js"), /export function chargesCourantesAgregees\b/);
  assert.doesNotMatch(code("application/projectionPeriodes.js"), /charges_courantes_agregees|CHAMP_CHARGES_COURANTES_AGREGEES/);
  assert.doesNotMatch(code("application/comparerEtudes.js"), /charges_courantes_agregees|chargesCourantesAgregees/);
});
