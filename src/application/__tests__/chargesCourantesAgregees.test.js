import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { postesChargesManquants, chargesCourantesAgregeesRetro, periodesRetroAvecChargesCourantes, chargesCourantesAgregees } from "../chargesCourantesAgregees.js";
import { projectionResultsToPeriodes, MATRICE_CONVERGENCE_PROJECTION } from "../projectionPeriodes.js";
import { recalculateEtude } from "../recalculateEtude.js";
import { loadEtudeFromLegacy } from "../loadEtude.js";
import { computeAllYears, computeSimulation, parseNum } from "../../engine/index.js";
import { createPeriode, POSTES_CHARGES_COURANTES, MATRICE_CANONIQUE_CHAMPS_ANNUELS, CHAMPS_COMPARABLES, CHAMPS_ANNUELS, DERIVES } from "../../domain/index.js";
import { CAS_PROJECTION } from "../../engine/__tests__/fixtures/casReference.js";

// R-002.N8 — Agrégat des charges courantes (Rétrospectif et Projection) et sémantique commune.

const gele = (o) => { Object.values(o).forEach((v) => { if (v && typeof v === "object") gele(v); }); return Object.freeze(o); };
const proche = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${msg} : ${a} ≠ ${b}`);
const { base } = CAS_PROJECTION;

// Jeu rétrospectif avec réellement les CINQ postes (copro, PNO, gestion, GLI, TF), trous d'années inclus.
const cinq = (o = {}) => ({ loyers_hc: "9600", charges_encaissees: "0", autres_produits: "0", charges_copro: "800", travaux: "1200", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900", dotation_amortissement: "5200", interets_emprunt: "5100", adi: "450", capital_rembourse_saisi: "", is: "", ...o });
const anneesCinq = { 1: cinq(), 2: cinq({ loyers_hc: "9800", charges_copro: "820", travaux: "" }), 5: cinq({ gli: "0", taxe_fonciere: "930" }) };
const toPeriodes = (annees) => Object.entries(annees).map(([k, d]) => createPeriode({ annee: Number(k), donnees: d }));

// ─── B. Agrégat Rétrospectif ────────────────────────────────────────────────
test("agrégat Rétrospectif — cinq postes présents : somme exacte des cinq postes, travaux exclus", () => {
  assert.equal(chargesCourantesAgregeesRetro(cinq()), 800 + 150 + 700 + 250 + 900);
  assert.equal(chargesCourantesAgregeesRetro(cinq({ travaux: "999999" })), 2800, "travaux n'influence pas l'agrégat");
  assert.deepEqual(postesChargesManquants(cinq()), []);
});

test("agrégat Rétrospectif — cinq postes à zéro (0, \"0\") : calculable et égal à 0 (zéro saisi ≠ non renseigné)", () => {
  const zeros = { charges_copro: "0", assurance_pno: 0, honoraires_gerance: "0", gli: 0, taxe_fonciere: "0" };
  const v = chargesCourantesAgregeesRetro(zeros);
  assert.strictEqual(v, 0);
});

test("agrégat Rétrospectif — poste absent, vide, null ou blanc : agrégat NON calculé (jamais complété par 0), poste signalé", () => {
  for (const poste of POSTES_CHARGES_COURANTES) {
    for (const valeur of [undefined, null, "", "   "]) {
      const d = cinq({ [poste]: valeur });
      if (valeur === undefined) delete d[poste];
      assert.strictEqual(chargesCourantesAgregeesRetro(d), undefined, `${poste}=${String(valeur)}`);
      assert.deepEqual(postesChargesManquants(d), [poste]);
    }
  }
  assert.deepEqual(postesChargesManquants({}), [...POSTES_CHARGES_COURANTES]);
  assert.strictEqual(chargesCourantesAgregeesRetro(undefined), undefined);
});

test("agrégat Rétrospectif — valeurs négatives conservées telles quelles (comme le moteur : pas de valeur absolue)", () => {
  const d = cinq({ charges_copro: "-120", gli: "-30,5" });
  assert.equal(chargesCourantesAgregeesRetro(d), -120 + 150 + 700 - 30.5 + 900);
  const [r] = computeAllYears(base.bien, { 1: d }, base.hyp).slice(1);
  proche(r.charges_exploit - parseNum(d.travaux), chargesCourantesAgregeesRetro(d), "cohérence moteur avec négatifs");
});

test("agrégat Rétrospectif — unités et formats : espaces, virgule décimale, espace insécable lus comme le moteur (parseNum), € / an", () => {
  const d = cinq({ charges_copro: "1 234,50", assurance_pno: "1\u00A0100", honoraires_gerance: 700.25, gli: "0,5", taxe_fonciere: "900" });
  proche(chargesCourantesAgregeesRetro(d), 1234.5 + 1100 + 700.25 + 0.5 + 900, "formats");
});

test("agrégat Rétrospectif — justifié par le moteur : agrégat + travaux = charges_exploit de computeAllYears (toutes années, trous inclus)", () => {
  const results = computeAllYears(base.bien, anneesCinq, base.hyp);
  const avec = periodesRetroAvecChargesCourantes(toPeriodes(anneesCinq));
  assert.deepEqual(avec.map((p) => p.annee), [1, 2, 5]);
  for (const p of avec) {
    const r = results.find((x) => x.annee === p.annee);
    proche(p.donnees.charges_courantes_agregees + parseNum(p.donnees.travaux), r.charges_exploit, `An.${p.annee}`);
  }
  assert.deepEqual(avec.map((p) => p.donnees.charges_courantes_agregees), [2800, 2820, 2580]);
});

test("agrégat Rétrospectif — les cinq postes et tous les champs restent disponibles individuellement ; l'entrée n'est pas mutée ni enrichie", () => {
  const entree = gele(toPeriodes(anneesCinq));
  const avant = JSON.stringify(entree);
  const sortie = periodesRetroAvecChargesCourantes(entree);
  assert.equal(JSON.stringify(entree), avant);
  assert.ok(entree.every((p) => !("charges_courantes_agregees" in p.donnees)), "donnée dérivée : jamais persistée dans les données observées");
  sortie.forEach((p, i) => {
    assert.notEqual(p, entree[i]);
    assert.notEqual(p.donnees, entree[i].donnees);
    for (const [k, v] of Object.entries(entree[i].donnees)) assert.strictEqual(p.donnees[k], v, `${k} conservé`);
  });
});

test("agrégat Rétrospectif — poste manquant : Periode inchangée (sans clé) ; valeur déjà présente jamais écrasée ; entrée non-tableau → []", () => {
  const p = periodesRetroAvecChargesCourantes([createPeriode({ annee: 1, donnees: cinq({ gli: "" }) })]);
  assert.ok(!("charges_courantes_agregees" in p[0].donnees));
  const deja = periodesRetroAvecChargesCourantes([createPeriode({ annee: 1, donnees: cinq({ charges_courantes_agregees: 42 }) })]);
  assert.strictEqual(deja[0].donnees.charges_courantes_agregees, 42);
  assert.deepEqual(periodesRetroAvecChargesCourantes(undefined), []);
});

test("garde-fou — l'agrégat n'est jamais calculé à partir de données Projection (qui n'ont pas les cinq postes)", () => {
  const results = computeSimulation(base.bien, base.sim, base.hyp);
  const periodes = projectionResultsToPeriodes(results, base.sim);
  const apres = periodesRetroAvecChargesCourantes(periodes);
  assert.deepEqual(apres, periodes, "aucune clé ajoutée ni modifiée : l'agrégat Projection reste celui du moteur");
  assert.deepEqual(postesChargesManquants(periodes[0].donnees), [...POSTES_CHARGES_COURANTES]);
});

test("Rétrospectif via recalculateEtude : étude à cinq postes — résultats inchangés, observedData sans agrégat, agrégat calculable depuis l'étude", () => {
  const etude = loadEtudeFromLegacy({ id: "r5", mode: "analyse", bien: base.bien, hypotheses: base.hyp, annees: anneesCinq });
  const out = recalculateEtude(etude);
  assert.deepEqual(out.results, computeAllYears(base.bien, anneesCinq, base.hyp));
  assert.equal(out.periodesProjetees, null);
  assert.ok(etude.observedData.periodes.every((p) => !("charges_courantes_agregees" in p.donnees)));
  const agreges = periodesRetroAvecChargesCourantes(etude.observedData.periodes);
  assert.deepEqual(agreges.map((p) => p.donnees.charges_courantes_agregees), [2800, 2820, 2580]);
});

// ─── C. Agrégat Projection ──────────────────────────────────────────────────
const proj = (sim) => { const r = computeSimulation(base.bien, sim, base.hyp); return { r, p: projectionResultsToPeriodes(r, sim) }; };

// Sprint 14 : la Projection produit les cinq postes ; l'agrégat est une valeur DÉRIVÉE de ces postes.
const INIT5 = { charges_copro_initiales: "1000", assurance_pno_initiale: "150", honoraires_gerance_initiales: "700", gli_initiales: "250", taxe_fonciere_initiale: "900" };
const POSTES5 = ["charges_copro", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere"];

test("agrégat dérivé Projection — année 1 : somme des cinq montants initiaux (3 000 = 1000 + 150 + 700 + 250 + 900) = charges_courantes du moteur ; aucun agrégat dans la Periode", () => {
  const { r, p } = proj({ ...base.sim, ...INIT5 });
  assert.strictEqual(chargesCourantesAgregees(p[0].donnees), 3000);
  assert.strictEqual(chargesCourantesAgregees(p[0].donnees), r[1].charges_courantes);
  assert.ok(!("charges_courantes_agregees" in p[0].donnees));
});

test("agrégat dérivé Projection — propagation année 2 et année N : revalorisation des loyers (même coefficient), règle actuelle remplacée par les montants détaillés", () => {
  const { p } = proj({ ...base.sim, ...INIT5, duree_projection: 20, revalorisation_loyer: 2 });
  assert.equal(p.length, 20);
  for (const x of [p[1], p[19]]) {
    proche(x.donnees.loyers_hc, 650 * 12 * Math.pow(1.02, x.annee - 1) * 0.95, `loyers An.${x.annee}`);
    proche(chargesCourantesAgregees(x.donnees), 3000 * Math.pow(1.02, x.annee - 1), `charges An.${x.annee}`);
  }
  proche(chargesCourantesAgregees(p[19].donnees) / chargesCourantesAgregees(p[0].donnees), Math.pow(1.02, 19), "facteur commun avec les loyers");
});

test("agrégat dérivé Projection — pas de double comptage avec travaux : agrégat + travaux = charges_exploit (scénario détaillé et ancien scénario via results)", () => {
  const { r, p } = proj({ ...base.sim, ...INIT5 });
  for (const x of p) proche(chargesCourantesAgregees(x.donnees) + parseNum(x.donnees.travaux), r[x.annee].charges_exploit, `détaillé An.${x.annee}`);
  for (const [nom, c] of Object.entries(CAS_PROJECTION)) {
    const res = computeSimulation(c.bien, c.sim, c.hyp);
    const travaux = parseNum(c.sim.travaux_annuels ?? 0);
    for (const row of res.slice(1)) proche(row.charges_courantes + travaux, row.charges_exploit, `${nom} An.${row.annee}`);
  }
});

// Racine src
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const code = (f) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const fichiers = (d) => readdirSync(d).flatMap((e) => { const f = join(d, e); return statSync(f).isDirectory() ? (e === "__tests__" || e === "fixtures" ? [] : fichiers(f)) : f.endsWith(".js") ? [f] : []; });

test("aucun taux individuel de charge dans Projection (Domain, moteur, Application) ; le Scénario porte cinq montants initiaux, jamais de taux par poste ; un ancien scénario ne produit aucun poste", () => {
  const interdits = [/taux_(pno|gli|copro|gerance|gestion|taxe_fonciere|taxe)\b/i, /(pno|gli|copro|gerance|gestion|taxeFonciere)_?(pct|taux|rate)/i, /inflation/i];
  for (const d of ["domain", "engine", "application"]) {
    for (const f of fichiers(join(racine, d))) for (const re of interdits) assert.doesNotMatch(code(f), re, `${f} ${re}`);
  }
  const scenario = code(join(racine, "domain", "scenario.js"));
  for (const nom of ["chargesCoproInitiales", "assurancePnoInitiale", "honorairesGeranceInitiales", "gliInitiales", "taxeFonciereInitiale"]) assert.ok(scenario.includes(nom), `scenario.js porte ${nom}`);
  const ancien = computeSimulation(base.bien, base.sim, base.hyp);
  for (const row of ancien) for (const p of POSTES5) assert.ok(!(p in row), `${p} : ancien scénario`);
});

test("garde-fou — charges_courantes_agregees n'est PLUS stocké dans les Periode projetées (ni détaillé, ni ancien scénario) ; valeur dérivée déclarée dans DERIVES, non comparable, hors contrat", () => {
  for (const [nom, c] of Object.entries(CAS_PROJECTION)) {
    for (const sim of [c.sim, { ...c.sim, ...INIT5 }]) {
      const r = computeSimulation(c.bien, sim, c.hyp);
      for (const p of projectionResultsToPeriodes(r, sim)) assert.ok(!("charges_courantes_agregees" in p.donnees), `${nom} An.${p.annee}`);
    }
  }
  assert.ok(!("charges_courantes_agregees" in MATRICE_CANONIQUE_CHAMPS_ANNUELS), "pas un champ canonique");
  assert.ok(!CHAMPS_ANNUELS.includes("charges_courantes_agregees"));
  assert.ok("charges_courantes_agregees" in DERIVES);
  assert.equal(DERIVES.charges_courantes_agregees.comparable, false);
  assert.ok(!CHAMPS_COMPARABLES.includes("charges_courantes_agregees"), "plus de comparaison sur l'agrégat");
});

test("cohérence des deux matrices : disponibilité Projection (Domain) et statut Projection (Application) ne se contredisent pas", () => {
  const equiv = {
    PRODUIT_PAR_LE_MOTEUR: ["DISPONIBLE_DIRECT"],
    DERIVE_EXPLICITEMENT: ["DISPONIBLE_DERIVE_EXPLICITEMENT"],
    AGREGE_NON_VENTILE: ["AGREGE_DANS_MECANISME_EXISTANT"],
    NON_MODELISE: ["ABSENT_DU_MODELE_PROJECTION"],
  };
  for (const [champ, m] of Object.entries(MATRICE_CONVERGENCE_PROJECTION)) {
    const dom = MATRICE_CANONIQUE_CHAMPS_ANNUELS[champ];
    assert.equal(dom.statut, "COMMUN", champ);
    assert.ok(equiv[dom.projection].includes(m.statut), `${champ} : ${dom.projection} vs ${m.statut}`);
  }
});

// ─── D. Sémantique ──────────────────────────────────────────────────────────
test("sémantique loyers_hc — Rétrospectif : loyers encaissés alimentent les produits ; Projection : loyers effectifs après vacance alimentent les produits ; mêmes règles EBE", () => {
  const [, retro] = computeAllYears(base.bien, { 1: cinq({ loyers_hc: "9000", charges_encaissees: "0", autres_produits: "0" }) }, base.hyp);
  assert.strictEqual(retro.produits, retro.loyers_hc);
  assert.strictEqual(retro.loyers_hc, 9000);
  const r = computeSimulation(base.bien, { ...base.sim, taux_vacance: 10 }, base.hyp);
  proche(r[1].loyers_hc, 650 * 12 * 0.9, "loyers après vacance");
  assert.strictEqual(r[1].produits, r[1].loyers_hc);
  for (const row of [retro, r[1]]) proche(row.ebe, row.produits - row.charges_exploit, "EBE = produits − charges d'exploitation");
});

// Capital : même bien, mêmes prêts → Projection et Rétrospectif sans saisie lisent le même tableau.
const annees5 = (capital) => Object.fromEntries([1, 2, 3, 4, 5].map((a) => [a, cinq({ capital_rembourse_saisi: capital })]));

test("sémantique capital — valeur saisie utilisée lorsqu'elle existe (> 0)", () => {
  const r = computeAllYears(base.bien, { 1: cinq({ capital_rembourse_saisi: "7100" }), 2: cinq({ capital_rembourse_saisi: 4200.5 }) }, base.hyp);
  assert.strictEqual(r.find((x) => x.annee === 1).capital_rembourse, 7100);
  assert.strictEqual(r.find((x) => x.annee === 2).capital_rembourse, 4200.5);
});

test("sémantique capital — sans saisie (vide, undefined, \"0\", 0, négatif) : tableau de prêts, identique au capital de la Projection pour le même bien", () => {
  const sim = { ...base.sim, duree_projection: 5 };
  const projCapital = computeSimulation(base.bien, sim, base.hyp).slice(1).map((r) => r.capital_rembourse);
  assert.ok(projCapital.every((c) => c > 0));
  for (const saisie of ["", undefined, "0", 0, "-50", "abc"]) {
    const retro = computeAllYears(base.bien, annees5(saisie), base.hyp).slice(1).map((r) => r.capital_rembourse);
    assert.deepEqual(retro, projCapital, `saisie=${String(saisie)}`);
  }
  // une saisie à 0 n'est PAS une valeur saisie : traitée comme vide (nuance documentée)
  assert.match(MATRICE_CANONIQUE_CHAMPS_ANNUELS.capital_rembourse.justification, /0 est traitée comme « non saisie »/);
});

test("sémantique — valeurs vides et zéro conservées dans Periode (distinction entre vide, 0 et \"0\") et sans effet sur la grandeur « capital » commune", () => {
  const p = createPeriode({ annee: 1, donnees: { capital_rembourse_saisi: "", is: "", loyers_hc: 0, adi: "0" } });
  assert.strictEqual(p.donnees.capital_rembourse_saisi, "");
  assert.strictEqual(p.donnees.is, "");
  assert.strictEqual(p.donnees.loyers_hc, 0);
  assert.strictEqual(p.donnees.adi, "0");
});

// ─── R-002.N10 — Règle CAS A / CAS B de l'agrégat (option videEgalZero, utilisée par le comparateur) ──
const AGREGAT = (d) => chargesCourantesAgregeesRetro(d, { videEgalZero: true });

test("N10 TEST 1 — les cinq postes absents (aucune clé, objet vide, donnees absent) : agrégat manquant, jamais 0", () => {
  assert.strictEqual(AGREGAT({}), undefined);
  assert.strictEqual(AGREGAT({ loyers_hc: "9600", travaux: "300" }), undefined, "seuls d'autres champs renseignés");
  assert.strictEqual(AGREGAT(undefined), undefined);
  assert.strictEqual(AGREGAT(null), undefined);
});

test("N10 TEST 2 — les cinq postes = \"\" (ou null / undefined) : agrégat manquant", () => {
  assert.strictEqual(AGREGAT(Object.fromEntries(POSTES_CHARGES_COURANTES.map((p) => [p, ""]))), undefined);
  assert.strictEqual(AGREGAT({ charges_copro: "", assurance_pno: null, honoraires_gerance: undefined, gli: "", taxe_fonciere: null }), undefined);
});

test("N10 TEST 3 — les cinq postes = chaînes d'espaces (espaces, tabulation, insécable) : agrégat manquant, pas « renseigné »", () => {
  assert.strictEqual(AGREGAT({ charges_copro: " ", assurance_pno: "   ", honoraires_gerance: "\t", gli: "\u00A0", taxe_fonciere: " \n " }), undefined);
  assert.deepEqual(postesChargesManquants({ charges_copro: " ", assurance_pno: "   ", honoraires_gerance: "\t", gli: "\u00A0", taxe_fonciere: " \n " }), [...POSTES_CHARGES_COURANTES]);
});

test("N10 TEST 4 — un seul poste = 0 (numérique), les quatre autres vides : agrégat = 0 et donnée RENSEIGNÉE (pas manquante)", () => {
  for (const poste of POSTES_CHARGES_COURANTES) {
    const d = Object.fromEntries(POSTES_CHARGES_COURANTES.map((p) => [p, p === poste ? 0 : ""]));
    assert.strictEqual(AGREGAT(d), 0, poste);
    assert.ok(!postesChargesManquants(d).includes(poste), `${poste} = 0 est renseigné`);
  }
});

test("N10 TEST 5 — un seul poste = \"0\", les quatre autres vides : agrégat = 0 (pas manquant)", () => {
  for (const poste of POSTES_CHARGES_COURANTES) {
    const d = { [poste]: "0" };
    assert.strictEqual(AGREGAT(d), 0, poste);
  }
});

test("N10 TEST 6 — un seul poste renseigné à 100, les quatre autres vides : agrégat = 100", () => {
  for (const poste of POSTES_CHARGES_COURANTES) {
    assert.strictEqual(AGREGAT({ [poste]: "100" }), 100, poste);
    assert.strictEqual(AGREGAT({ ...Object.fromEntries(POSTES_CHARGES_COURANTES.map((p) => [p, ""])), [poste]: 100 }), 100, `${poste} numérique`);
  }
});

test("N10 TEST 7 — plusieurs postes renseignés + postes vides : somme correcte (exemple du sprint : 100 + 50 + 200 = 350)", () => {
  assert.strictEqual(AGREGAT({ charges_copro: "100", assurance_pno: "", honoraires_gerance: "50", gli: "", taxe_fonciere: "200" }), 350);
  assert.strictEqual(AGREGAT({ charges_copro: "100", assurance_pno: "  ", honoraires_gerance: 50, gli: null, taxe_fonciere: "200" }), 350);
  assert.strictEqual(AGREGAT({ charges_copro: "-20", assurance_pno: "70", honoraires_gerance: undefined, gli: "", taxe_fonciere: "0" }), 50, "négatifs conservés tels quels");
  assert.strictEqual(AGREGAT({ charges_copro: "800", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900", travaux: "9999" }), 2800, "cinq postes + travaux ignoré");
});

test("N10 TEST 8 — formats français existants (\"1 234,50\", insécable, virgule) : parsing conforme à parseNum", () => {
  assert.strictEqual(AGREGAT({ charges_copro: "1 234,50" }), parseNum("1 234,50"));
  assert.strictEqual(AGREGAT({ charges_copro: "1 234,50" }), 1234.5);
  assert.strictEqual(AGREGAT({ charges_copro: "1\u00A0234,50", gli: "0,5", taxe_fonciere: "" }), 1235);
  assert.strictEqual(AGREGAT({ assurance_pno: "abc" }), 0, "valeur non numérique renseignée : 0 comme parseNum (poste renseigné)");
});

test("N10 — le défaut N8 reste strict (API inchangée) : un poste vide ⇒ undefined, y compris quand les cinq sont vides ; cinq renseignés ⇒ somme identique", () => {
  assert.strictEqual(chargesCourantesAgregeesRetro({ charges_copro: "100" }), undefined);
  assert.strictEqual(chargesCourantesAgregeesRetro({}), undefined);
  const cinq = { charges_copro: "800", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900" };
  assert.strictEqual(chargesCourantesAgregeesRetro(cinq), 2800);
  assert.strictEqual(chargesCourantesAgregeesRetro(cinq), AGREGAT(cinq));
});

test("N10 — la règle ne s'étend à aucun autre champ : l'agrégat ne lit que les cinq postes, parseNum n'est pas modifié", () => {
  assert.strictEqual(AGREGAT({ loyers_hc: "9600", travaux: "300", is: "500", adi: "10", capital_rembourse_saisi: "7100" }), undefined);
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "chargesCourantesAgregees.js"), "utf8");
  for (const interdit of ["loyers_hc", "travaux", "dotation", "interets", "adi", "capital_rembourse", "\"is\""]) assert.ok(!src.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "").includes(interdit), interdit);
});
