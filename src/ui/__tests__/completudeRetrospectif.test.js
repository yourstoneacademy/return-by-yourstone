import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  GROUPES_CHAMPS, CHAMPS_ANNUELS, CLE_LIBELLE_CHAMP, STATUT_VALEUR, FAMILLES_INDICATEURS, IDS_FAMILLES, LIBELLES_FAMILLES_FR, TYPES_PERIMETRE,
  ONGLETS_RESULTATS_RETROSPECTIF, estVide, statutValeur, evaluerAnnee, evaluerRetrospectif, erreursChampsAnnee,
  agregerPerimetre, typesPerimetreConstats, typePerimetreChamp, signalRetrospectif, cibleNavigationRetro, notesProvenanceRetro,
} from "../completudeRetrospectif.js";
import { performSetPeriode, performRemovePeriode } from "../studyActions.js";
import { createApplication, toLegacyEntry } from "../../application/index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";
import { parseNum, computeAllYears, detectAnomalies } from "../../engine/index.js";
import { CHAMPS_ANNUELS_RETROSPECTIFS } from "../../domain/periode.js";

// Sprint 18 — complétude et fiabilité de lecture du mode Rétrospectif.
// Les clés d'année d'une étude Rétrospectif sont des INDEX d'exploitation (An.1, An.2, …) : toutes les fixtures
// ci-dessous les respectent (les fixtures des sprints 16-17 utilisaient des années civiles, non représentatives).

const outils = { parseNum };
const Y = (o = {}) => ({
  loyers_hc: "7200", charges_encaissees: "", autres_produits: "", charges_copro: "500", travaux: "", assurance_pno: "120",
  honoraires_gerance: "400", gli: "", taxe_fonciere: "600", dotation_amortissement: "3000", interets_emprunt: "2300",
  adi: "", capital_rembourse_saisi: "2965", is: "", ...o,
});
const SANS_CHARGES = { charges_copro: "", travaux: "", assurance_pno: "", honoraires_gerance: "", gli: "", taxe_fonciere: "" };
const VIDE = Object.fromEntries(CHAMPS_ANNUELS.map((k) => [k, ""]));
// ADAPTATION JUSTIFIÉE (Sprint 39) : frais de notaire à 0 — sans déficit d'An.0, l'IS estimé reste positif dès An.1 et ces tests continuent de mesurer la dépendance de l'IS aux charges / à la dotation (le report de déficit est vérifié par sprint39.test.js).
const BIEN = { nom: "Etude", type_bien: "T2", prix_achat: "100000", frais_notaire: "0", annee_achat: "2022", annee_exploitation: "2022", duree_amortissement: 25,
  prets: [{ id: "p1", label: "Prêt 1", montant_emprunt: "80000", taux_emprunt: "3", duree_emprunt: "20", taux_adi: "0", frais_caution: "", frais_dossier: "" }] };
const HYP = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };
const calc = (annees) => computeAllYears(BIEN, annees, HYP);

// ── 1. Statut d'une valeur : vide / valide (zéro compris) / invalide ───────
test("estVide : \"\", blanc, null, undefined = non renseigné ; 0, \"0\" = renseignés (jamais confondus)", () => {
  for (const v of ["", "   ", "\t", null, undefined]) assert.equal(estVide(v), true, JSON.stringify(v));
  for (const v of [0, "0", "0,0", "12", -1, "-5"]) assert.equal(estVide(v), false, JSON.stringify(v));
});

test("statutValeur : formes valides (zéro, négatif, décimal virgule/point, espaces, saisie décimale en cours)", () => {
  for (const v of ["0", 0, "12", 12, "1 200", "1\u00A0200", "1\u202F200", "1,5", "1.5", "-500", -500, "5,", "5.", ",5", ".5", "0,00", 12.5]) {
    assert.equal(statutValeur(v), STATUT_VALEUR.VALIDE, JSON.stringify(v));
  }
});

test("statutValeur : formes invalides que parseNum tronque, lit comme 0 ou laisse passer en infini", () => {
  for (const v of ["-", "--5", "5-3", "1.2.3", "1,2,3", "abc", "12abc", "1e3", "Infinity", "-Infinity", "NaN", Infinity, -Infinity, NaN, "+5", {}, [], true]) {
    assert.equal(statutValeur(v), STATUT_VALEUR.INVALIDE, String(v));
  }
});

test("statutValeur : vide pour les valeurs non renseignées", () => {
  for (const v of ["", " ", null, undefined]) assert.equal(statutValeur(v), STATUT_VALEUR.VIDE);
});

test("groupes de champs : les 14 champs du domaine, sans doublon ni oubli (source unique : CHAMPS_ANNUELS_RETROSPECTIFS)", () => {
  assert.deepEqual([...CHAMPS_ANNUELS].sort(), [...CHAMPS_ANNUELS_RETROSPECTIFS].sort());
  assert.equal(new Set(CHAMPS_ANNUELS).size, CHAMPS_ANNUELS.length);
  assert.equal(CHAMPS_ANNUELS.length, 14);
  assert.equal(GROUPES_CHAMPS.charges.length, 6);
  for (const c of CHAMPS_ANNUELS) assert.ok(CLE_LIBELLE_CHAMP[c], `clé i18n du champ ${c}`);
});

// ── 2. Évaluation d'une année ──────────────────────────────────────────────
test("année : aucune charge renseignée (six champs vides) alors que d'autres données existent → chargesAbsentes", () => {
  const e = evaluerAnnee(Y(SANS_CHARGES), outils);
  assert.equal(e.chargesAbsentes, true);
  assert.equal(e.anneeVide, false);
});

test("année : un zéro explicite sur chaque charge est RENSEIGNÉ → jamais chargesAbsentes", () => {
  const zeros = Object.fromEntries(GROUPES_CHAMPS.charges.map((c) => [c, "0"]));
  const e = evaluerAnnee(Y(zeros), outils);
  assert.equal(e.chargesAbsentes, false);
  assert.deepEqual(GROUPES_CHAMPS.charges.filter((c) => !e.zeros.includes(c)), []);
  for (const v of [0, "0,00"]) assert.equal(evaluerAnnee(Y({ ...SANS_CHARGES, gli: v }), outils).chargesAbsentes, false);
});

test("année : une seule charge renseignée (les cinq autres vides) n'est PAS un constat — aucun champ n'est rendu obligatoire", () => {
  const e = evaluerAnnee(Y({ ...SANS_CHARGES, taxe_fonciere: "600" }), outils);
  assert.equal(e.chargesAbsentes, false);
  assert.equal(evaluerAnnee(Y({ gli: "" }), outils).chargesAbsentes, false, "GLI vide isolé (usage courant) : pas de constat");
});

test("année : tout vide (initAnnee) → anneeVide, et ce n'est pas « charges absentes » (cas distinct)", () => {
  const e = evaluerAnnee({ ...VIDE }, outils);
  assert.equal(e.anneeVide, true);
  assert.equal(e.chargesAbsentes, false);
  assert.equal(evaluerAnnee({}, outils).anneeVide, true);
  assert.equal(evaluerAnnee(undefined, outils).anneeVide, true);
});

test("année : champs invalides listés avec la valeur que le calcul en LIT (parseNum) ; la donnée n'est jamais modifiée", () => {
  const d = Y({ loyers_hc: "5-3", capital_rembourse_saisi: "1.2.3", gli: "-" });
  const avant = JSON.stringify(d);
  const e = evaluerAnnee(d, outils);
  assert.deepEqual(e.invalides.map((i) => [i.cle, i.brut, i.lu]), [["loyers_hc", "5-3", 5], ["gli", "-", 0], ["capital_rembourse_saisi", "1.2.3", 1.2]].sort((a, b) => CHAMPS_ANNUELS.indexOf(a[0]) - CHAMPS_ANNUELS.indexOf(b[0])));
  assert.equal(JSON.stringify(d), avant, "aucune mutation, aucune correction silencieuse");
  assert.deepEqual(erreursChampsAnnee(d, outils), { loyers_hc: { brut: "5-3", lu: 5 }, gli: { brut: "-", lu: 0 }, capital_rembourse_saisi: { brut: "1.2.3", lu: 1.2 } });
});

test("année : champ invalide ≠ champ vide ≠ zéro (trois états distincts)", () => {
  const e = evaluerAnnee(Y({ gli: "abc", travaux: "", honoraires_gerance: "0" }), outils);
  assert.ok(e.invalides.some((i) => i.cle === "gli"));
  assert.ok(e.vides.includes("travaux") && !e.invalides.some((i) => i.cle === "travaux"));
  assert.ok(e.zeros.includes("honoraires_gerance") && !e.vides.includes("honoraires_gerance"));
});

test("année : une charge INVALIDE n'est pas « absente » (elle est signalée comme invalide, pas comme manquante)", () => {
  assert.equal(evaluerAnnee(Y({ ...SANS_CHARGES, gli: "abc" }), outils).chargesAbsentes, false);
});

test("provenance (Sprint 19, règle unique interpreterIS) : IS \"\" / absent / null / blanc = estimé ; 0 explicite et montants = saisi ; mal formé ou négatif = invalide ; capital saisi > 0", () => {
  const sans = Y(); delete sans.is;
  for (const d of [Y({ is: "" }), sans, Y({ is: null }), Y({ is: "  " }), Y({ is: "\u00A0" })]) {
    const e = evaluerAnnee(d, outils);
    assert.equal(e.isEstimeParMoteur, true); assert.equal(e.isStatut, "estime"); assert.equal(e.isInvalide, false);
  }
  for (const is of ["0", 0, "00", "0,00", "150", "150,5"]) {
    const e = evaluerAnnee(Y({ is }), outils);
    assert.equal(e.isEstimeParMoteur, false, String(is)); assert.equal(e.isStatut, "saisi", String(is)); assert.equal(e.isInvalide, false);
  }
  for (const is of ["abc", "12abc", "1e3", "-", "0 €", "null", "-50", -50, NaN, Infinity, true]) {
    const e = evaluerAnnee(Y({ is }), outils);
    assert.equal(e.isEstimeParMoteur, false, String(is)); assert.equal(e.isStatut, "invalide", String(is)); assert.equal(e.isInvalide, true);
    assert.ok(e.invalides.some((i) => i.cle === "is"), "l'IS invalide est listé dans les champs invalides : " + String(is));
  }
  assert.equal(evaluerAnnee(Y({ capital_rembourse_saisi: "2965" }), outils).capitalSaisiPositif, true);
  for (const c of ["", "0", "-5"]) assert.equal(evaluerAnnee(Y({ capital_rembourse_saisi: c }), outils).capitalSaisiPositif, false, c);
});

// ── 3. Séquence d'années : trous ───────────────────────────────────────────
test("trous : An.2 absente entre An.1 et An.3 ; première année saisie An.2 = An.1 absente ; séquence continue = aucun", () => {
  assert.deepEqual(evaluerRetrospectif({ 1: Y(), 3: Y() }, outils).constats.trous, [2]);
  assert.deepEqual(evaluerRetrospectif({ 2: Y(), 3: Y() }, outils).constats.trous, [1]);
  assert.deepEqual(evaluerRetrospectif({ 1: Y(), 2: Y(), 3: Y() }, outils).constats.trous, []);
  assert.deepEqual(evaluerRetrospectif({ 1: Y(), 4: Y() }, outils).constats.trous, [2, 3]);
  assert.deepEqual(evaluerRetrospectif({}, outils).constats.trous, []);
  assert.deepEqual(evaluerRetrospectif(undefined, outils).constats.trous, []);
  assert.deepEqual(evaluerRetrospectif({ 1: Y() }, outils).constats.trous, []);
});

test("évaluation globale : combine charges absentes, années vides, trous et champs invalides ; clés non numériques ignorées", () => {
  const ev = evaluerRetrospectif({ 1: Y(), 2: Y(SANS_CHARGES), 4: Y({ loyers_hc: "5-3" }), 5: { ...VIDE }, xyz: Y() }, outils);
  assert.deepEqual(ev.constats.chargesAbsentes, [2]);
  assert.deepEqual(ev.constats.anneesVides, [5]);
  assert.deepEqual(ev.constats.trous, [3]);
  assert.deepEqual(ev.constats.invalides.map((i) => [i.annee, i.cle]), [[4, "loyers_hc"]]);
  assert.equal(ev.aDesConstats, true);
  assert.equal(evaluerRetrospectif({ 1: Y(), 2: Y(), 3: Y() }, outils).aDesConstats, false);
});

// ── 4. Signal sur les vues de résultats ────────────────────────────────────
const sig = (annees, { isSimulation = false, activeTab = "perf" } = {}) => signalRetrospectif({ isSimulation, activeTab, annees, outils });

test("signal : Rétrospectif complet (zéros explicites compris) → aucun signal sur aucune vue", () => {
  const zeros = Object.fromEntries(GROUPES_CHAMPS.charges.map((c) => [c, "0"]));
  for (const tab of ONGLETS_RESULTATS_RETROSPECTIF) assert.equal(sig({ 1: Y(zeros), 2: Y(), 3: Y() }, { activeTab: tab }), null, tab);
});

test("signal : charges absentes → signal sur les six vues, avec années, types de périmètre et cible de navigation", () => {
  for (const tab of ONGLETS_RESULTATS_RETROSPECTIF) {
    const s = sig({ 1: Y(), 2: Y(SANS_CHARGES), 3: Y() }, { activeTab: tab });
    assert.ok(s, tab);
    assert.equal(s.onglet, tab);
    assert.deepEqual(s.constats.chargesAbsentes, [2]);
    assert.deepEqual(s.types, ["charges"]);
    assert.deepEqual(cibleNavigationRetro(s), { onglet: "comptabilite", annee: 2 });
  }
// ADAPTATION JUSTIFIÉE (Sprint 34) : le nouvel onglet « Synthèse » (id synthese_resultats, distinct de « Synthèse IA » = synthese) rejoint les vues de résultats ; liste précédente : perf, flux, plusvalue, indicateurs, graphiques, synthese.
  assert.deepEqual([...ONGLETS_RESULTATS_RETROSPECTIF], ["perf", "flux", "plusvalue", "synthese_resultats", "indicateurs", "graphiques", "synthese"]);
});

test("signal : jamais en Projection, jamais sur une vue hors résultats, pas de fuite entre modes", () => {
  const defaut = { 1: Y(SANS_CHARGES) };
  assert.equal(sig(defaut, { isSimulation: true }), null);
  for (const tab of ["comptabilite", "bien", "fiscal", "hypotheses", "simhypotheses", "glossaire", "inconnu"]) assert.equal(sig(defaut, { activeTab: tab }), null, tab);
  assert.equal(cibleNavigationRetro(null), null);
});

test("signal : cible = première année concernée ; plusieurs types combinés ; périmètre agrégé", () => {
  const s = sig({ 1: Y(), 2: Y(), 3: Y({ loyers_hc: "5-3" }), 5: Y(SANS_CHARGES) });
  assert.equal(s.anneeCible, 3);
  assert.deepEqual(s.constats.trous, [4]);
  assert.deepEqual(s.types, ["charges", "produits", "trou"]);
  assert.ok(s.perimetre.concernes.includes("produits") && s.perimetre.concernes.includes("rendement_brut"));
  assert.ok(!s.perimetre.nonConcernes.includes("produits"));
});

test("signal : année vide seule (et trou sans année vide) produisent bien un signal ; type de périmètre dédié", () => {
  assert.deepEqual(sig({ 1: Y(), 2: { ...VIDE } }).types, ["annee_vide"]);
  assert.deepEqual(sig({ 1: Y(), 3: Y() }).types, ["trou"]);
  assert.equal(sig({ 1: Y(), 3: Y() }).anneeCible, 1);
});

test("signal : la donnée source n'est jamais mutée par l'évaluation", () => {
  const annees = { 1: Y(), 2: Y({ ...SANS_CHARGES, loyers_hc: "5-3" }) };
  const avant = JSON.stringify(annees);
  sig(annees); evaluerRetrospectif(annees, outils); notesProvenanceRetro(annees, calc(annees), outils);
  assert.equal(JSON.stringify(annees), avant);
});

// ── 5. Carte des indicateurs affectés : DÉRIVÉE du moteur réel par perturbation ──────────────────────────
const eq = (a, b) => a === b || (typeof a === "number" && typeof b === "number" && Math.abs(a - b) < 1e-9) || (a == null && b == null);
const toutesCles = Object.values(FAMILLES_INDICATEURS).flat();
const clesChangees = (ref, alt, an) => {
  const r = ref.find((x) => x.annee === an), a = alt.find((x) => x.annee === an);
  return toutesCles.filter((k) => !eq(r[k], a[k]));
};
const famillesDe = (cles) => IDS_FAMILLES.filter((f) => FAMILLES_INDICATEURS[f].some((k) => cles.includes(k)));

test("familles : disjointes, chaque clé existe dans une ligne de résultat du moteur", () => {
  const vues = toutesCles;
  assert.equal(new Set(vues).size, vues.length, "aucune clé dans deux familles");
  const ligne = calc({ 1: Y() }).find((r) => r.annee === 1);
  for (const k of vues) assert.ok(k in ligne, `clé absente du moteur : ${k}`);
  assert.deepEqual(Object.keys(LIBELLES_FAMILLES_FR).sort(), [...IDS_FAMILLES].sort());
});

const BASE3 = () => ({ 1: Y(), 2: Y(), 3: Y() });
const PERTURBATIONS = {
  charges: { alt: () => ({ ...BASE3(), 2: Y(SANS_CHARGES) }), an: 2 },
  produits: { alt: () => ({ ...BASE3(), 2: Y({ loyers_hc: "5000" }) }), an: 2 },
  dotation: { alt: () => ({ ...BASE3(), 2: Y({ dotation_amortissement: "1000" }) }), an: 2 },
  interets: { alt: () => ({ ...BASE3(), 2: Y({ interets_emprunt: "500" }) }), an: 2 },
  adi: { alt: () => ({ ...BASE3(), 2: Y({ adi: "300" }) }), an: 2, perimetre: "interets" }, // l'ADI relève du périmètre « intérêts » (typePerimetreChamp)
  capital: { alt: () => ({ ...BASE3(), 2: Y({ capital_rembourse_saisi: "1000" }) }), an: 2 },
  is: { alt: () => ({ ...BASE3(), 2: Y({ is: "200" }) }), an: 2 },
  trou: { alt: () => ({ 1: Y(), 3: Y() }), an: 3 },
  annee_vide: { alt: () => ({ ...BASE3(), 2: { ...VIDE } }), an: 2 },
};
for (const [type, { alt, an, perimetre }] of Object.entries(PERTURBATIONS)) {
  test(`périmètre « ${type} » : familles affectées / non affectées conformes à la dépendance RÉELLE du moteur`, () => {
    const changees = clesChangees(calc(BASE3()), calc(alt()), an);
    const touchees = famillesDe(changees);
    const { affectes, conditionnelles } = TYPES_PERIMETRE[perimetre || type];
    for (const f of affectes) assert.ok(touchees.includes(f), `famille « ${f} » déclarée affectée mais aucune de ses clés ne change (${type})`);
    for (const f of touchees) assert.ok(affectes.includes(f) || conditionnelles.includes(f), `famille « ${f} » change mais n'est pas déclarée (${type}) : ${changees.join(",")}`);
    const nonConcernees = IDS_FAMILLES.filter((f) => !affectes.includes(f) && !conditionnelles.includes(f));
    for (const f of nonConcernees) assert.deepEqual(FAMILLES_INDICATEURS[f].filter((k) => changees.includes(k)), [], `famille « ${f} » déclarée non concernée mais change (${type})`);
  });
}

test("condition « IS » : un défaut de charges ne modifie l'IS que s'il est ESTIMÉ (non saisi), pas s'il est saisi", () => {
  const saisi = (o = {}) => Y({ is: "150", ...o });
  const refS = calc({ 1: saisi(), 2: saisi(), 3: saisi() }), altS = calc({ 1: saisi(), 2: saisi(SANS_CHARGES), 3: saisi() });
  assert.ok(!clesChangees(refS, altS, 2).includes("is"), "IS saisi : inchangé");
  assert.ok(clesChangees(calc(BASE3()), calc({ ...BASE3(), 2: Y(SANS_CHARGES) }), 2).includes("is"), "IS estimé : change");
  assert.ok(TYPES_PERIMETRE.charges.conditionnelles.includes("is"));
});

test("condition « capital / valeur nette de revente » : un trou ne les modifie que si le capital remboursé est SAISI", () => {
  const sans = (o) => ({ ...Y({ capital_rembourse_saisi: "" }), ...o });
  const refT = calc({ 1: sans(), 2: sans(), 3: sans() }), altT = calc({ 1: sans(), 3: sans() });
  const c = clesChangees(refT, altT, 3);
  assert.ok(!c.includes("crd") && !c.includes("valeur_nette_revente"), "capital issu du tableau : CRD et VNR inchangés");
  const c2 = clesChangees(calc(BASE3()), calc({ 1: Y(), 3: Y() }), 3);
  assert.ok(c2.includes("crd") && c2.includes("valeur_nette_revente"), "capital saisi : CRD et VNR changent");
  assert.deepEqual([...TYPES_PERIMETRE.trou.conditionnelles], ["capital", "vnr"]);
});

test("agrégation : concerné si UN constat l'affecte ; conditionnel jamais déjà concerné ; non concerné = aucun constat ne l'affecte", () => {
  const seul = agregerPerimetre(["charges"]);
  assert.deepEqual(seul.conditionnelles, ["is"]);
  assert.ok(seul.nonConcernes.includes("produits") && seul.nonConcernes.includes("rendement_brut") && seul.nonConcernes.includes("patrimoine"));
  const duo = agregerPerimetre(["charges", "produits"]);
  assert.ok(duo.concernes.includes("produits") && !duo.nonConcernes.includes("produits"));
  const avecIs = agregerPerimetre(["charges", "is"]);
  assert.ok(avecIs.concernes.includes("is") && !avecIs.conditionnelles.includes("is"), "IS concerné par un constat : plus conditionnel");
  const tout = agregerPerimetre(Object.keys(TYPES_PERIMETRE));
  assert.deepEqual(tout.nonConcernes, ["patrimoine"].filter((f) => !tout.concernes.includes(f)));
  const sansConstat = agregerPerimetre([]);
  assert.deepEqual(sansConstat.concernes, []); assert.deepEqual(sansConstat.nonConcernes, [...IDS_FAMILLES]);
  for (const f of IDS_FAMILLES) assert.ok([...seul.concernes, ...seul.conditionnelles, ...seul.nonConcernes].filter((x) => x === f).length === 1, `famille ${f} classée une seule fois`);
});

test("type de périmètre d'un champ : produits, charges, dotation, intérêts/ADI, capital, IS", () => {
  assert.equal(typePerimetreChamp("loyers_hc"), "produits");
  assert.equal(typePerimetreChamp("autres_produits"), "produits");
  assert.equal(typePerimetreChamp("travaux"), "charges");
  assert.equal(typePerimetreChamp("dotation_amortissement"), "dotation");
  assert.equal(typePerimetreChamp("interets_emprunt"), "interets");
  assert.equal(typePerimetreChamp("adi"), "interets");
  assert.equal(typePerimetreChamp("capital_rembourse_saisi"), "capital");
  assert.equal(typePerimetreChamp("is"), "is");
  assert.deepEqual(typesPerimetreConstats({ chargesAbsentes: [], anneesVides: [], trous: [], invalides: [] }), []);
});

// ── 6. Flux réel Application / Persistence : les valeurs sont conservées EXACTEMENT ───────────────────────
const KEY = "sl_biens_v1";
const RETRO_ENTRY = (annees) => ({ id: "R18", mode: "analyse", createdAt: "2026-01-01T00:00:00.000Z", bien: BIEN, annees, hypotheses: HYP });
const nouvelleApp = (raw) => { const st = createInMemoryStorage(); if (raw) st.setItem(KEY, JSON.stringify(raw)); return { st, app: createApplication({ etudeRepository: createEtudeRepository(st) }) }; };
const rechargee = (st) => createApplication({ etudeRepository: createEtudeRepository(st) });
const anneesDe = (app) => toLegacyEntry(app.getStudy("R18")).annees;

test("persistance : \"\", \"0\", \"5-3\", \"-\" sont conservés exactement (aucune normalisation) après sauvegarde et rechargement", () => {
  const { st, app } = nouvelleApp([RETRO_ENTRY({ 1: Y(), 2: Y(), 3: Y() })]);
  performSetPeriode(app, "R18", 2, Y({ gli: "", travaux: "0", loyers_hc: "5-3", honoraires_gerance: "-" }));
  const d = anneesDe(rechargee(st))[2];
  assert.strictEqual(d.gli, ""); assert.strictEqual(d.travaux, "0"); assert.strictEqual(d.loyers_hc, "5-3"); assert.strictEqual(d.honoraires_gerance, "-");
  const e = evaluerAnnee(d, outils);
  assert.deepEqual(e.invalides.map((i) => i.cle), ["loyers_hc", "honoraires_gerance"]);
  assert.ok(e.vides.includes("gli") && e.zeros.includes("travaux"));
});

test("persistance : l'évaluation rechargée est identique à l'évaluation avant sauvegarde (même constat)", () => {
  const annees = { 1: Y(), 2: Y(SANS_CHARGES), 3: Y({ loyers_hc: "5-3" }) };
  const { st } = nouvelleApp([RETRO_ENTRY(annees)]);
  const avant = evaluerRetrospectif(annees, outils).constats;
  const apres = evaluerRetrospectif(anneesDe(rechargee(st)), outils).constats;
  assert.deepEqual(apres, avant);
});

test("persistance : supprimer l'année du milieu crée un trou détecté, sans modifier les autres années", () => {
  const { st, app } = nouvelleApp([RETRO_ENTRY({ 1: Y(), 2: Y({ loyers_hc: "6000" }), 3: Y() })]);
  const an1 = JSON.stringify(anneesDe(app)[1]), an3 = JSON.stringify(anneesDe(app)[3]);
  performRemovePeriode(app, "R18", 2);
  const a = anneesDe(rechargee(st));
  assert.deepEqual(Object.keys(a).map(Number).sort(), [1, 3]);
  assert.equal(JSON.stringify(a[1]), an1); assert.equal(JSON.stringify(a[3]), an3);
  assert.deepEqual(evaluerRetrospectif(a, outils).constats.trous, [2]);
});

test("persistance : une édition ne touche QUE l'année éditée (isolation entre années)", () => {
  const { st, app } = nouvelleApp([RETRO_ENTRY({ 1: Y(), 2: Y(), 3: Y() })]);
  const avant1 = JSON.stringify(anneesDe(app)[1]), avant3 = JSON.stringify(anneesDe(app)[3]);
  performSetPeriode(app, "R18", 2, Y(SANS_CHARGES));
  const a = anneesDe(rechargee(st));
  assert.equal(JSON.stringify(a[1]), avant1); assert.equal(JSON.stringify(a[3]), avant3);
  assert.deepEqual(evaluerRetrospectif(a, outils).constats.chargesAbsentes, [2]);
});

test("notes de provenance : IS estimé (chaîne vide, valeur > 0), IS absent, capital issu du tableau — lues sur données et résultats du moteur", () => {
  const annees = { 1: Y({ is: "" }), 2: Y({ is: "160", capital_rembourse_saisi: "" }), 3: Y({ is: "170" }) };
  const n = notesProvenanceRetro(annees, calc(annees), outils);
  assert.deepEqual(n.isEstimes, [1]);
  assert.ok(!("isAbsents" in n), "Sprint 19 : « IS absent compté 0 » n'existe plus (absent = estimé)");
  assert.deepEqual(n.capitalDepuisTableau, [2]);
  const sansIs = Y(); delete sansIs.is;
  assert.deepEqual(notesProvenanceRetro({ 1: sansIs }, calc({ 1: sansIs }), outils).isEstimes, [1], "IS absent : estimé");
  const zeroExplicite = { 1: Y({ is: "0" }), 2: Y({ is: 0 }) };
  assert.deepEqual(notesProvenanceRetro(zeroExplicite, calc(zeroExplicite), outils).isEstimes, [], "zéro explicite : jamais signalé comme estimé");
  const complet = { 1: Y({ is: "150" }), 2: Y({ is: "160" }) };
  assert.deepEqual(notesProvenanceRetro(complet, calc(complet), outils), { isEstimes: [], capitalDepuisTableau: [] });
});

test("legacy : une étude Rétrospectif aux champs manquants (sans `is`, sans `adi`, `null`) s'ouvre SANS perte et sans valeur inventée", () => {
  const partiel = { loyers_hc: "7200", charges_copro: "500", dotation_amortissement: "3000", interets_emprunt: null };   // is, adi, … absents
  const { st, app } = nouvelleApp([RETRO_ENTRY({ 1: partiel, 2: Y() })]);
  const lu = anneesDe(rechargee(st))[1];
  assert.deepEqual(lu, partiel, "valeurs et clés strictement identiques après ouverture");
  assert.ok(!("is" in lu) && !("adi" in lu), "les clés absentes ne sont pas créées");
  assert.strictEqual(lu.interets_emprunt, null, "null conservé (pas converti en \"\" ni en 0)");
  const e = evaluerAnnee(lu, outils);
  assert.equal(e.isEstimeParMoteur, true, "Sprint 19 : IS absent = estimé");
  assert.ok(e.vides.includes("adi") && e.vides.includes("interets_emprunt"));
  assert.doesNotThrow(() => calc({ 1: lu, 2: Y() }));
});

test("aucune valeur financière ne change du seul fait de l'évaluation de complétude (mêmes résultats avant / après, mêmes entrées)", () => {
  const annees = { 1: Y(), 2: Y({ ...SANS_CHARGES, loyers_hc: "5-3" }), 4: { ...VIDE } };
  const avant = JSON.stringify(calc(annees));
  evaluerRetrospectif(annees, outils); signalRetrospectif({ isSimulation: false, activeTab: "perf", annees, outils });
  assert.equal(JSON.stringify(calc(annees)), avant);
  assert.equal(JSON.stringify(annees), JSON.stringify({ 1: Y(), 2: Y({ ...SANS_CHARGES, loyers_hc: "5-3" }), 4: { ...VIDE } }));
});

// ── 7. CARACTÉRISATION du moteur et des contrôles existants (comportements DOCUMENTÉS, non corrigés ni cautionnés) ─
// Ces tests figent l'existant pour que tout changement futur soit visible. Chacun correspond à un point d'audit du
// Sprint 18 renvoyé à arbitrage : aucun n'est une approbation de ce comportement.
const ligne1 = (annees) => calc(annees).find((r) => r.annee === 1);

test("caractérisation moteur — parseNum tronque silencieusement les valeurs mal formées et laisse passer l'infini (AUDIT : non corrigé)", () => {
  assert.equal(parseNum("5-3"), 5); assert.equal(parseNum("1.2.3"), 1.2); assert.equal(parseNum("12abc"), 12);
  assert.equal(parseNum("-"), 0); assert.equal(parseNum("abc"), 0); assert.equal(parseNum("1e3"), 1000);
  assert.equal(parseNum("Infinity"), Infinity);
});

test("moteur — IS (Sprint 19, remplace la caractérisation Sprint 18) : \"\" / absent / null / blanc = estimation théorique ; zéro explicite = saisi ; invalide = calcul bloqué", () => {
  const is = (v) => { const d = Y(); if (v === undefined) delete d.is; else d.is = v; return ligne1({ 1: d }); };
  const theorique = is("").isTheorique;
  assert.ok(theorique > 0, "situation de test : IS théorique strictement positif");
  for (const v of ["", undefined, null, "  "]) {
    assert.equal(is(v).is, theorique, String(v)); assert.equal(is(v).is_saisi, false, String(v));
  }
  for (const v of ["0", 0, "00", "0,00"]) { assert.equal(is(v).is, 0, String(v)); assert.equal(is(v).is_saisi, true, String(v)); }
  assert.equal(is("150").is, 150); assert.equal(is("150").is_saisi, true);
  for (const v of ["abc", "-50", "null"]) assert.deepEqual(calc({ 1: { ...Y(), is: v } }), [], "IS invalide : aucun résultat calculé : " + v);
});

test("caractérisation moteur — capital remboursé : une saisie ≤ 0 retombe sur le tableau de prêts (règle documentée du domaine)", () => {
  const tableau = ligne1({ 1: Y({ capital_rembourse_saisi: "" }) }).capital_rembourse;
  assert.ok(tableau > 0);
  assert.equal(ligne1({ 1: Y({ capital_rembourse_saisi: "0" }) }).capital_rembourse, tableau);
  assert.equal(ligne1({ 1: Y({ capital_rembourse_saisi: "-5" }) }).capital_rembourse, tableau);
  assert.equal(ligne1({ 1: Y({ capital_rembourse_saisi: "5-3" }) }).capital_rembourse, 5, "valeur mal formée lue comme 5");
});

test("caractérisation moteur — année absente : flux nul dans VAN/TRI, ignorée des cumuls (AUDIT : trou non signalé avant le Sprint 18)", () => {
  const plein = calc({ 1: Y(), 2: Y(), 3: Y() }).find((r) => r.annee === 3), trou = calc({ 1: Y(), 3: Y() }).find((r) => r.annee === 3);
  assert.notEqual(plein.van, trou.van);
  assert.ok(Math.abs(plein.cafCumul - trou.cafCumul) > 1);
});

test("caractérisation contrôles existants — detectAnomalies confond zéro explicite et absence pour loyers / intérêts / dotation (AUDIT : non corrigé)", () => {
  const msgs = (o) => detectAnomalies(BIEN, { 1: Y(o) }, HYP, []).filter((a) => a.cat === "Comptabilité").map((a) => a.msg);
  assert.equal(msgs({ loyers_hc: "0" }).length, msgs({ loyers_hc: "" }).length, "loyers \"0\" traité comme non renseigné");
  assert.ok(msgs({ loyers_hc: "0" }).length > 0);
  assert.deepEqual(msgs({ ...SANS_CHARGES }), msgs({}), "aucune anomalie n'existe pour des charges toutes vides");
  assert.deepEqual(detectAnomalies(BIEN, { 1: Y(), 3: Y() }, HYP, []).filter((a) => /trou|manquante|séquence/i.test(a.msg)), [], "aucune anomalie pour une année absente");
});

// ── 8. Gardes statiques sur le composant (le rendu React n'est pas testable sous Node) ───────────────────────
const __dirname = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(__dirname, "..", "..", "Return-v3_57.jsx"), "utf8");
const bloc = (debutMarque, finMarque) => { const d = source.indexOf(debutMarque); const f = source.indexOf(finMarque, d + 10); assert.ok(d > 0 && f > d, debutMarque); return source.slice(d, f); };
const compta = bloc("function TabComptabilite(", "\nfunction ");

test("formulaire : les 14 champs annuels portent la validation de forme (Field error + Input error) ; saisie jamais modifiée", () => {
  for (const cle of CHAMPS_ANNUELS) {
    assert.equal((compta.match(new RegExp(`error=\\{fe\\("${cle}"\\)\\}`, "g")) || []).length, 1, `Field ${cle}`);
    assert.equal((compta.match(new RegExp(`error=\\{!!fe\\("${cle}"\\)\\}`, "g")) || []).length, 1, `Input ${cle}`);
    assert.equal((compta.match(new RegExp(`onChange=\\{set\\("${cle}"\\)\\}`, "g")) || []).length, 1, `onChange inchangé ${cle}`);
  }
  assert.match(compta, /erreursChampsAnnee\(data,\s*\{parseNum\}\)/);
  assert.ok(compta.includes('data-testid="retro-charges-absentes-annee"'));
});

test("câblage : un seul point de rendu du bandeau Rétrospectif ; navigation via setActiveTab + setActiveAnnee existants ; scroll remis en haut", () => {
  assert.equal((source.match(/<BandeauCompletudeRetrospectif\b/g) || []).length, 1);
  assert.ok(source.includes("cibleNavigationRetro(signalRetro)"));
  assert.match(source, /setActiveTab\(cible\.onglet\); if\(cible\.annee\) setActiveAnnee\(cible\.annee\)/);
  assert.match(source, /const signalActif = !!signalCharges \|\| !!signalRetro;/);
  assert.ok(!/\{signalRetro&&[\s\S]{0,40}signalCharges/.test(source), "les deux signaux ne sont pas imbriqués");
});

test("i18n : toutes les clés retroSignal.* et la mise en garde de note existent en fr ET en en ; libellés de familles = ceux du prompt", () => {
  const cles = ["titre", "charges_absentes", "annees_vides", "trous", "invalides", "lu_comme", "et_autres", "concernes", "conditionnels", "cond.is", "cond.capital", "non_concernes", "limite", "cta", "cta_aria", "field_invalid_before", "field_invalid_after", "annee_charges_absentes"].map((k) => `retroSignal.${k}`).concat(["synthese.note_caveat_retro_incomplete"]);
  for (const k of cles) {
    const m = source.match(new RegExp(`"${k.replace(/\./g, "\\.")}":\\s*\\{\\s*fr:"([^"]+)",\\s*en:"([^"]+)"`));
    assert.ok(m, `clé absente : ${k}`);
    assert.ok(m[1].length > 2 && m[2].length > 2 && m[1] !== m[2], `fr/en distincts : ${k}`);
  }
  for (const f of IDS_FAMILLES) {
    const m = source.match(new RegExp(`"retroSignal\\.fam\\.${f}":\\s*\\{\\s*fr:"([^"]+)",\\s*en:"([^"]+)"`));
    assert.ok(m, `famille ${f}`);
    assert.equal(m[1], LIBELLES_FAMILLES_FR[f], `libellé français de ${f} identique dans l'interface et dans le prompt`);
  }
});

test("régression « tl is not defined » : BandeauCompletudeRetrospectif définit tl", () => {
  const corps = source.slice(source.indexOf("function BandeauCompletudeRetrospectif("), source.indexOf("function BandeauCompletudeRetrospectif(") + 1500);
  assert.ok(/const\s+tl\s*=/.test(corps) && /useLocale\(\)/.test(corps));
});
