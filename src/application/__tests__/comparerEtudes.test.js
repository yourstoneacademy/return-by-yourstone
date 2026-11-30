import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { comparerEtudes, comparerPeriodes, STATUT_COMPARAISON as S, SOURCE_RETROSPECTIF as SRC } from "../comparerEtudes.js";
import { chargesCourantesAgregeesRetro } from "../chargesCourantesAgregees.js";
import { recalculateEtude } from "../recalculateEtude.js";
import { loadEtudeFromLegacy } from "../loadEtude.js";
import { computeAllYears } from "../../engine/index.js";
import { CHAMPS_COMPARABLES, POSTES_CHARGES_COURANTES, createPeriode } from "../../domain/index.js";
import { CAS_PROJECTION } from "../../engine/__tests__/fixtures/casReference.js";

// R-002.N9 — Comparateur Projection ↔ Rétrospectif (lecture seule, sans UI).

const { base } = CAS_PROJECTION;
const gele = (o) => { Object.values(o).forEach((v) => { if (v && typeof v === "object") gele(v); }); return Object.freeze(o); };
const per = (annee, donnees) => ({ annee, donnees });
const cmp = (sortie, annee, champ) => sortie.find((x) => x.annee === annee).comparaisons.find((c) => c.champ === champ);

// Scénario rentable (IS > 0 chaque année) pour des écarts relatifs définis.
// Sprint 14 : scénario DÉTAILLÉ — cinq montants initiaux dont la somme (3 420 €/an) équivaut à l'ancien 20 % des loyers effectifs de l'année 1.
const SIM = { duree_projection: 5, loyer_initial: "1500", charges_pct_loyers: 20, travaux_annuels: "300", taux_vacance: 5, charges_copro_initiales: "1500", assurance_pno_initiale: "200", honoraires_gerance_initiales: "1000", gli_initiales: "300", taxe_fonciere_initiale: "420" };
const POSTES5 = ["charges_copro", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere"];
const etudeProjection = (sim = {}) => loadEtudeFromLegacy({ id: "p", mode: "simulation", bien: { ...base.bien, id: "bien-commun-test" }, annees: {}, hypotheses: base.hyp, simHypotheses: { ...base.sim, ...SIM, ...sim } });
const etudeRetro = (annees) => loadEtudeFromLegacy({ id: "r", mode: "analyse", bien: { ...base.bien, id: "bien-commun-test" }, hypotheses: base.hyp, annees });
const periodesProj = (sim) => recalculateEtude(etudeProjection(sim)).periodesProjetees;

// Données rétrospectives (forme LEGACY des annees : capital_rembourse_saisi) rigoureusement identiques à une période projetée (canonique : capital_rembourse).
const miroir = (p) => ({
  loyers_hc: p.donnees.loyers_hc, travaux: p.donnees.travaux, dotation_amortissement: p.donnees.dotation_amortissement,
  interets_emprunt: p.donnees.interets_emprunt, adi: p.donnees.adi, capital_rembourse_saisi: p.donnees.capital_rembourse, is: p.donnees.is,
  charges_copro: p.donnees.charges_copro, assurance_pno: p.donnees.assurance_pno, honoraires_gerance: p.donnees.honoraires_gerance, gli: p.donnees.gli, taxe_fonciere: p.donnees.taxe_fonciere,
});

// ─── A. Comparaison simple ──────────────────────────────────────────────────
test("A — 3 années complètes, valeurs identiques : écart 0, relatif 0, COMPARABLE sur les 12 champs", () => {
  // ADAPTATION JUSTIFIÉE (Sprint 39) : le déficit de l'An.0 absorbe les premiers bénéfices ; loyer relevé pour que l'IS reste > 0 chaque année (écart relatif défini).
  const pp = periodesProj({ duree_projection: 3, loyer_initial: "4500" });
  assert.ok(pp.every((p) => p.donnees.is > 0), "scénario sans IS nul : relatif défini");
  const retro = etudeRetro(Object.fromEntries(pp.map((p) => [p.annee, miroir(p)])));
  const sortie = comparerEtudes(etudeProjection({ duree_projection: 3, loyer_initial: "4500" }), retro);
  assert.deepEqual(sortie.map((x) => x.annee), [1, 2, 3]);
  for (const an of sortie) {
    assert.deepEqual(an.comparaisons.map((c) => c.champ), [...CHAMPS_COMPARABLES]);
    for (const c of an.comparaisons) {
      assert.equal(c.statut, S.COMPARABLE, `An.${an.annee} ${c.champ}`);
      assert.strictEqual(c.ecartAbsolu, 0, `An.${an.annee} ${c.champ}`);
      assert.strictEqual(c.ecartRelatif, 0, `An.${an.annee} ${c.champ}`);
    }
  }
});

// ─── B / C / D. Écarts ──────────────────────────────────────────────────────
test("B — réel 120 vs projeté 100 : écart absolu +20, relatif +0,20 (sens Rétrospectif − Projection, dénominateur Projection)", () => {
  const c = cmp(comparerPeriodes({ periodesProjetees: [per(1, { loyers_hc: 100 })], periodesObservees: [per(1, { loyers_hc: 120 })] }), 1, "loyers_hc");
  assert.deepEqual([c.projection, c.retrospectif, c.ecartAbsolu, c.ecartRelatif, c.statut, c.sourceRetrospectif], [100, 120, 20, 0.2, S.COMPARABLE, SRC.OBSERVE]);
});

test("C — réel 80 vs projeté 100 : écart absolu −20, relatif −0,20", () => {
  const c = cmp(comparerPeriodes({ periodesProjetees: [per(1, { loyers_hc: 100 })], periodesObservees: [per(1, { loyers_hc: 80 })] }), 1, "loyers_hc");
  assert.deepEqual([c.ecartAbsolu, c.ecartRelatif], [-20, -0.2]);
});

test("D — Projection = 0 : relatif null (jamais NaN / Infinity), absolu défini, statut COMPARABLE ; aucun nombre non fini dans toute la sortie", () => {
  const sortie = comparerPeriodes({
    periodesProjetees: [per(1, { loyers_hc: 0, travaux: 0, adi: 0 })],
    periodesObservees: [per(1, { loyers_hc: 50, travaux: 0, adi: "-10" })],
  });
  const loyers = cmp(sortie, 1, "loyers_hc");
  assert.strictEqual(loyers.ecartRelatif, null);
  assert.strictEqual(loyers.ecartAbsolu, 50);
  assert.equal(loyers.statut, S.COMPARABLE);
  assert.strictEqual(cmp(sortie, 1, "travaux").ecartRelatif, null, "0 vs 0 : pas de division");
  assert.strictEqual(cmp(sortie, 1, "travaux").ecartAbsolu, 0);
  assert.strictEqual(cmp(sortie, 1, "adi").ecartAbsolu, -10);
  const nombres = JSON.stringify(sortie, (k, v) => { if (typeof v === "number") assert.ok(Number.isFinite(v), `${k}`); return v; });
  assert.ok(!/NaN|Infinity/.test(nombres));
});

// ─── E / F / G. Années ──────────────────────────────────────────────────────
test("E — années manquantes conservées avec statut : Projection 1-4, Rétrospectif 1 et 3", () => {
  const sortie = comparerPeriodes({
    periodesProjetees: [1, 2, 3, 4].map((a) => per(a, { loyers_hc: 100 })),
    periodesObservees: [1, 3].map((a) => per(a, { loyers_hc: 110 })),
  });
  assert.deepEqual(sortie.map((x) => x.annee), [1, 2, 3, 4]);
  assert.equal(cmp(sortie, 1, "loyers_hc").statut, S.COMPARABLE);
  for (const a of [2, 4]) {
    for (const c of sortie.find((x) => x.annee === a).comparaisons) {
      assert.equal(c.statut, S.ANNEE_ABSENTE_RETROSPECTIF);
      assert.strictEqual(c.ecartAbsolu, null);
      assert.strictEqual(c.ecartRelatif, null);
      assert.strictEqual(c.retrospectif, null);
      assert.equal(c.sourceRetrospectif, SRC.AUCUNE);
    }
    assert.strictEqual(cmp(sortie, a, "loyers_hc").projection, 100, "la valeur Projection reste visible");
  }
});

test("E bis — année seulement rétrospective : ANNEE_ABSENTE_PROJECTION, valeur rétrospective conservée", () => {
  const sortie = comparerPeriodes({ periodesProjetees: [per(1, { loyers_hc: 100 })], periodesObservees: [per(1, { loyers_hc: 100 }), per(2, { loyers_hc: 90 })] });
  const c = cmp(sortie, 2, "loyers_hc");
  assert.deepEqual([c.statut, c.projection, c.retrospectif, c.ecartAbsolu], [S.ANNEE_ABSENTE_PROJECTION, null, 90, null]);
});

test("F — périodes fournies en désordre : sortie triée par année croissante, déterministe", () => {
  const a = comparerPeriodes({ periodesProjetees: [per(5, {}), per(1, {}), per(3, {})], periodesObservees: [per(4, {}), per(1, {})] });
  const b = comparerPeriodes({ periodesProjetees: [per(1, {}), per(3, {}), per(5, {})], periodesObservees: [per(1, {}), per(4, {})] });
  assert.deepEqual(a.map((x) => x.annee), [1, 3, 4, 5]);
  assert.deepEqual(a, b);
});

test("G — trous d'années (1, 4, 7) des deux côtés, via Études : pas de comblement, aucune année inventée", () => {
  const sim = { duree_projection: 7 };
  const pp = periodesProj(sim).filter((p) => [1, 4, 7].includes(p.annee));
  const retro = etudeRetro(Object.fromEntries(pp.map((p) => [p.annee, miroir(p)])));
  const sortie = comparerEtudes(etudeProjection(sim), retro);
  assert.deepEqual(sortie.map((x) => x.annee), [1, 2, 3, 4, 5, 6, 7], "union des années : 2,3,5,6 sont seulement Projection");
  for (const a of [1, 4, 7]) assert.ok(sortie.find((x) => x.annee === a).comparaisons.every((c) => c.statut === S.COMPARABLE));
  for (const a of [2, 3, 5, 6]) assert.ok(sortie.find((x) => x.annee === a).comparaisons.every((c) => c.statut === S.ANNEE_ABSENTE_RETROSPECTIF));
  // mêmes années des deux côtés : seulement 1, 4, 7
  const memes = comparerPeriodes({ periodesProjetees: [1, 4, 7].map((a) => per(a, {})), periodesObservees: [1, 4, 7].map((a) => per(a, {})) });
  assert.deepEqual(memes.map((x) => x.annee), [1, 4, 7]);
});

// ─── H. Charges courantes : cinq postes comparés individuellement (Sprint 14) ────────────────────────
test("H — cinq postes : chacun est comparé individuellement (Projection ↔ Rétrospectif), jamais via un agrégat ; travaux séparé", () => {
  const pp = periodesProj({ duree_projection: 2 });
  const retro = { ...miroir(pp[0]), charges_copro: "1600", assurance_pno: "150", honoraires_gerance: "1100", gli: "250", taxe_fonciere: "400", travaux: "99999" };
  const sortie = comparerEtudes(etudeProjection({ duree_projection: 2 }), etudeRetro({ 1: retro }));
  const attendu = { charges_copro: 1600, assurance_pno: 150, honoraires_gerance: 1100, gli: 250, taxe_fonciere: 400 };
  for (const [poste, valeur] of Object.entries(attendu)) {
    const c = cmp(sortie, 1, poste);
    assert.strictEqual(c.retrospectif, valeur, poste);
    assert.strictEqual(c.projection, pp[0].donnees[poste], poste);
    assert.strictEqual(c.ecartAbsolu, valeur - pp[0].donnees[poste], poste);
    assert.equal(c.sourceRetrospectif, SRC.OBSERVE, poste);
    assert.equal(c.statut, S.COMPARABLE, poste);
  }
  assert.strictEqual(cmp(sortie, 1, "travaux").retrospectif, 99999, "travaux compare à part");
  assert.ok(!sortie[0].comparaisons.some((c) => c.champ === "charges_courantes_agregees"), "plus d'agrégat dans la comparaison");
});

test("H bis — poste vide / absent / blanc côté Rétrospectif : DONNEE_MANQUANTE (jamais 0), valeur Projection conservée ; 0 saisi = valeur réelle comparable", () => {
  const sortie = comparerPeriodes({
    periodesProjetees: [per(1, { charges_copro: 1500, assurance_pno: 200, honoraires_gerance: 1000, gli: 300, taxe_fonciere: 420 })],
    periodesObservees: [per(1, { charges_copro: "800", assurance_pno: "", honoraires_gerance: undefined, gli: null, taxe_fonciere: "  " })],
  });
  assert.equal(cmp(sortie, 1, "charges_copro").statut, S.COMPARABLE);
  for (const poste of ["assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere"]) {
    const c = cmp(sortie, 1, poste);
    assert.deepEqual([c.statut, c.retrospectif, c.ecartAbsolu, c.ecartRelatif, c.sourceRetrospectif], [S.DONNEE_MANQUANTE, null, null, null, SRC.AUCUNE], poste);
    assert.ok(c.projection !== null, `${poste} : valeur Projection conservée`);
  }
  const zero = cmp(comparerPeriodes({ periodesProjetees: [per(1, { gli: 300 })], periodesObservees: [per(1, { gli: "0" })] }), 1, "gli");
  assert.deepEqual([zero.statut, zero.retrospectif, zero.ecartAbsolu, zero.ecartRelatif], [S.COMPARABLE, 0, -300, -1]);
  // la règle N10 « poste vide = 0 » ne vit plus que dans la fonction dérivée, jamais dans le comparateur
  assert.strictEqual(chargesCourantesAgregeesRetro({ charges_copro: "800" }), undefined, "N8 : défaut strict inchangé");
  assert.strictEqual(chargesCourantesAgregeesRetro({ charges_copro: "800" }, { videEgalZero: true }), 800);
});

test("H ter — format des nombres : mêmes formats que le moteur (\"1 234,50\"), valeurs négatives conservées, poste par poste", () => {
  const sortie = comparerPeriodes({
    periodesProjetees: [per(1, { charges_copro: 1200, assurance_pno: 100, honoraires_gerance: 700, gli: 1, taxe_fonciere: 1000, loyers_hc: "9 600,50" })],
    periodesObservees: [per(1, { charges_copro: "1 234,50", assurance_pno: "-100", honoraires_gerance: 700, gli: "0,5", taxe_fonciere: "1\u00A0100", loyers_hc: "9 700,50" })],
  });
  assert.strictEqual(cmp(sortie, 1, "charges_copro").retrospectif, 1234.5);
  assert.strictEqual(cmp(sortie, 1, "assurance_pno").ecartAbsolu, -200);
  assert.strictEqual(cmp(sortie, 1, "taxe_fonciere").retrospectif, 1100);
  assert.strictEqual(cmp(sortie, 1, "loyers_hc").ecartAbsolu, 100);
});

// ─── I / J. IS ──────────────────────────────────────────────────────────────
const anneeRentable = { loyers_hc: "30000", charges_copro: "500", assurance_pno: "100", honoraires_gerance: "300", gli: "100", taxe_fonciere: "600", dotation_amortissement: "2000", interets_emprunt: "1000", adi: "0" };

test("I — IS réellement saisi (\"500\") : COMPARABLE, source OBSERVE, valeur saisie (pas l'estimation moteur)", () => {
  const sortie = comparerEtudes(etudeProjection(), etudeRetro({ 1: { ...anneeRentable, is: "500" } }));
  const c = cmp(sortie, 1, "is");
  assert.deepEqual([c.statut, c.sourceRetrospectif, c.retrospectif], [S.COMPARABLE, SRC.OBSERVE, 500]);
  assert.strictEqual(c.ecartAbsolu, 500 - c.projection);
});

test("I bis — IS saisi à 0 (\"0\" ou 0) = vraie saisie observée 0 (≠ vide) ; IS négatif ou non numérique : valeur saisie lue comme parseNum", () => {
  for (const is of ["0", 0]) {
    const c = cmp(comparerEtudes(etudeProjection(), etudeRetro({ 1: { ...anneeRentable, is } })), 1, "is");
    assert.deepEqual([c.statut, c.sourceRetrospectif, c.retrospectif], [S.COMPARABLE, SRC.OBSERVE, 0], String(is));
  }
});

test("J — IS vide (\"\") : le moteur calcule un IS théorique → RETROSPECTIF_ESTIME, jamais « réel vs projeté » (aucun écart produit)", () => {
  const annees = { 1: { ...anneeRentable, is: "" } };
  const theorique = computeAllYears(base.bien, annees, base.hyp)[1].is;
  assert.ok(theorique > 0, "le moteur produit bien une valeur théorique non nulle");
  const sortie = comparerEtudes(etudeProjection(), etudeRetro(annees));
  const c = cmp(sortie, 1, "is");
  assert.equal(c.statut, S.RETROSPECTIF_ESTIME);
  assert.equal(c.sourceRetrospectif, SRC.ESTIME_MOTEUR);
  assert.strictEqual(c.retrospectif, theorique, "valeur estimée fournie à titre d'information");
  assert.strictEqual(c.ecartAbsolu, null);
  assert.strictEqual(c.ecartRelatif, null);
  assert.notEqual(c.statut, S.COMPARABLE);
});

test("J bis — IS absent / null / blanc : le moteur renvoie 0 (aucune estimation) → DONNEE_MANQUANTE, jamais « IS observé = 0 » ni « estimé »", () => {
  for (const mod of [(d) => { delete d.is; }, (d) => { d.is = null; }, (d) => { d.is = undefined; }, (d) => { d.is = "  "; }]) {
    const d = { ...anneeRentable }; mod(d);
    const c = cmp(comparerEtudes(etudeProjection(), etudeRetro({ 1: d })), 1, "is");
    assert.equal(c.statut, S.DONNEE_MANQUANTE);
    assert.strictEqual(c.retrospectif, null);
    assert.strictEqual(c.ecartAbsolu, null);
    assert.equal(c.sourceRetrospectif, SRC.AUCUNE);
  }
});

// ─── K / L. Capital remboursé ───────────────────────────────────────────────
test("K — capital_rembourse_saisi = 0 : non saisi, grandeur finale du tableau d'amortissement (identique à la Projection pour le même bien)", () => {
  const pp = periodesProj({ duree_projection: 3 });
  const annees = Object.fromEntries(pp.map((p) => [p.annee, { ...anneeRentable, is: "0", capital_rembourse_saisi: 0 }]));
  const sortie = comparerEtudes(etudeProjection({ duree_projection: 3 }), etudeRetro(annees));
  for (const p of pp) {
    const c = cmp(sortie, p.annee, "capital_rembourse");
    assert.equal(c.sourceRetrospectif, SRC.TABLEAU_AMORTISSEMENT);
    assert.strictEqual(c.retrospectif, p.donnees.capital_rembourse, "même grandeur économique (provenance différente)");
    assert.strictEqual(c.ecartAbsolu, 0);
    assert.equal(c.statut, S.COMPARABLE);
  }
});

test("L — valeurs spéciales (\"\", undefined, null, 0, \"0\", −50, \"abc\") : comportement moteur inchangé = tableau ; saisie > 0 : valeur saisie", () => {
  const pp = periodesProj({ duree_projection: 2 });
  for (const saisie of ["", undefined, null, 0, "0", "-50", "abc"]) {
    const d = { ...anneeRentable, is: "0" }; if (saisie !== undefined) d.capital_rembourse_saisi = saisie;
    const c = cmp(comparerEtudes(etudeProjection({ duree_projection: 2 }), etudeRetro({ 1: d })), 1, "capital_rembourse");
    assert.equal(c.sourceRetrospectif, SRC.TABLEAU_AMORTISSEMENT, `saisie=${String(saisie)}`);
    assert.strictEqual(c.retrospectif, pp[0].donnees.capital_rembourse, `saisie=${String(saisie)}`);
  }
  const c = cmp(comparerEtudes(etudeProjection({ duree_projection: 2 }), etudeRetro({ 1: { ...anneeRentable, is: "0", capital_rembourse_saisi: "7100" } })), 1, "capital_rembourse");
  assert.deepEqual([c.sourceRetrospectif, c.retrospectif], [SRC.OBSERVE, 7100]);
  assert.strictEqual(c.ecartAbsolu, 7100 - c.projection);
});

test("capital — sans résultats rétrospectifs fournis (comparerPeriodes seul) : DONNEE_MANQUANTE plutôt qu'une valeur inventée", () => {
  const c = cmp(comparerPeriodes({ periodesProjetees: [per(1, { capital_rembourse: 4000 })], periodesObservees: [per(1, { capital_rembourse: "4100" })] }), 1, "capital_rembourse");
  assert.equal(c.statut, S.DONNEE_MANQUANTE);
  assert.strictEqual(c.retrospectif, null);
});

// ─── Donnée manquante ───────────────────────────────────────────────────────
test("donnée manquante — Projection vide (travaux \"\") ou Rétrospectif vide : DONNEE_MANQUANTE, valeur disponible conservée, jamais traité comme 0", () => {
  const sortie = comparerPeriodes({
    periodesProjetees: [per(1, { travaux: "", dotation_amortissement: 5000 })],
    periodesObservees: [per(1, { travaux: "300", dotation_amortissement: "" })],
  });
  const t = cmp(sortie, 1, "travaux");
  assert.deepEqual([t.statut, t.projection, t.retrospectif, t.ecartAbsolu], [S.DONNEE_MANQUANTE, null, 300, null]);
  const d = cmp(sortie, 1, "dotation_amortissement");
  assert.deepEqual([d.statut, d.projection, d.retrospectif, d.ecartAbsolu], [S.DONNEE_MANQUANTE, 5000, null, null]);
});

// ─── M. Non-mutation ────────────────────────────────────────────────────────
test("M — aucune mutation : Études et périodes gelées, sortie neuve, entrées identiques avant/après", () => {
  const pp = periodesProj({ duree_projection: 3 });
  const proj = gele(etudeProjection({ duree_projection: 3 }));
  const retro = gele(etudeRetro(Object.fromEntries(pp.map((p) => [p.annee, miroir(p)]))));
  const avant = JSON.stringify([proj, retro]);
  assert.doesNotThrow(() => comparerEtudes(proj, retro));
  assert.equal(JSON.stringify([proj, retro]), avant);
  const periodes = gele([per(1, { loyers_hc: 1 })]), obs = gele([per(1, { loyers_hc: 2, charges_copro: "5" })]), res = gele([{ annee: 1, capital_rembourse: 1, is: 2 }]);
  assert.doesNotThrow(() => comparerPeriodes({ periodesProjetees: periodes, periodesObservees: obs, resultatsRetrospectif: res }));
  assert.ok(!("charges_courantes_agregees" in obs[0].donnees), "l'agrégat n'est jamais stocké dans les données observées");
  assert.ok(!("charges_courantes_agregees" in retro.observedData.periodes[0].donnees) || retro.observedData.periodes[0].donnees.charges_courantes_agregees === undefined);
  assert.deepEqual(Object.keys(obs[0]).sort(), ["annee", "donnees"], "Periode inchangée : aucun champ ajouté");
  assert.notEqual(comparerPeriodes({ periodesProjetees: periodes, periodesObservees: obs })[0], comparerPeriodes({ periodesProjetees: periodes, periodesObservees: obs })[0]);
});

// ─── N / O / P. Source unique, champs non comparables, non modélisés ─────────
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const code = (f) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const srcComparateur = code(join(racine, "application", "comparerEtudes.js"));

test("N — source unique : les champs comparés = CHAMPS_COMPARABLES (même ordre) ; aucune liste manuelle des autres champs dans le comparateur", () => {
  const sortie = comparerPeriodes({ periodesProjetees: [per(1, {})], periodesObservees: [per(1, {})] });
  assert.deepEqual(sortie[0].comparaisons.map((c) => c.champ), [...CHAMPS_COMPARABLES]);
  assert.match(srcComparateur, /CHAMPS_COMPARABLES/);
  for (const nom of ["loyers_hc", "travaux", "dotation_amortissement", "interets_emprunt", '"adi"']) {
    assert.ok(!srcComparateur.includes(nom), `liste dupliquée : ${nom}`);
  }
  assert.doesNotMatch(srcComparateur, /\[\s*"[a-z_]+"\s*,\s*"[a-z_]+"\s*,\s*"[a-z_]+"/, "pas de tableau littéral de champs");
});

test("O — les cinq postes sont comparés INDIVIDUELLEMENT ; charges_courantes_agregees n'est plus un champ de comparaison", () => {
  const sortie = comparerPeriodes({ periodesProjetees: [per(1, {})], periodesObservees: [per(1, { charges_copro: "1", assurance_pno: "2", honoraires_gerance: "3", gli: "4", taxe_fonciere: "5" })] });
  const champs = sortie[0].comparaisons.map((c) => c.champ);
  for (const p of POSTES_CHARGES_COURANTES) assert.ok(champs.includes(p), p);
  assert.ok(!champs.includes("charges_courantes_agregees"));
});

test("P — charges_encaissees / autres_produits (non modélisés) n'apparaissent jamais dans la comparaison, même saisis en Rétrospectif", () => {
  const sortie = comparerPeriodes({ periodesProjetees: [per(1, { charges_encaissees: 0, autres_produits: 0 })], periodesObservees: [per(1, { charges_encaissees: "600", autres_produits: "100" })] });
  const champs = sortie[0].comparaisons.map((c) => c.champ);
  for (const c of ["charges_encaissees", "autres_produits"]) assert.ok(!champs.includes(c), c);
  assert.ok(!/charges_encaissees|autres_produits/.test(srcComparateur));
});

// ─── Entrées invalides ──────────────────────────────────────────────────────
test("comparerEtudes — refuse des Études du mauvais mode (erreur explicite) ; entrées dégénérées de comparerPeriodes → []", () => {
  const p = etudeProjection(), r = etudeRetro({ 1: { loyers_hc: "1" } });
  assert.throws(() => comparerEtudes(r, p), /mode projection/);
  assert.throws(() => comparerEtudes(p, p), /mode rétrospectif/);
  assert.throws(() => comparerEtudes(null, r));
  assert.deepEqual(comparerPeriodes(), []);
  assert.deepEqual(comparerPeriodes({ periodesProjetees: [], periodesObservees: [] }), []);
});

test("comparerEtudes — non-régression des cas N7/N8 : le comparateur ne modifie pas les résultats financiers (recalculateEtude identique avant/après)", () => {
  const p = etudeProjection(), r = etudeRetro({ 1: { ...anneeRentable, is: "" }, 3: { ...anneeRentable } });
  const avant = JSON.stringify([recalculateEtude(p).results, recalculateEtude(p).anomalies, recalculateEtude(r).results, recalculateEtude(r).anomalies]);
  comparerEtudes(p, r);
  assert.equal(JSON.stringify([recalculateEtude(p).results, recalculateEtude(p).anomalies, recalculateEtude(r).results, recalculateEtude(r).anomalies]), avant);
});

// ─── Garde-fous d'architecture ──────────────────────────────────────────────
test("garde-fou — pas de formule financière : seul parseNum est importé du moteur ; pas de computeSimulation / computeAllYears / detectAnomalies / toLegacyEntry", () => {
  const imports = [...srcComparateur.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)].map((m) => [m[2], m[1].split(",").map((s) => s.trim()).filter(Boolean)]);
  const moteur = imports.filter(([from]) => /engine\//.test(from));
  assert.deepEqual(moteur, [["../engine/index.js", ["parseNum"]]]);
  assert.doesNotMatch(srcComparateur, /computeSimulation|computeAllYears|detectAnomalies|calcTRI|buildAmortissement|toLegacyEntry|legacy/i);
});

test("garde-fou — pas de React / DOM / stockage / Supabase / Suite ; Periode ne reçoit aucune provenance", () => {
  assert.doesNotMatch(srcComparateur, /react|localStorage|sessionStorage|\bdocument\.|\bwindow\.|supabase|yourstone[-_ ]?suite/i);
  assert.doesNotMatch(srcComparateur, /provenance|is_estime/);
  assert.deepEqual(Object.keys(createPeriode({ annee: 1, donnees: { is: "" } })).sort(), ["annee", "donnees"]);
  const domaine = code(join(racine, "domain", "periode.js"));
  assert.doesNotMatch(domaine, /provenance|is_estime/);
});

test("garde-fou — pas de dépendance circulaire : seul application/index.js importe comparerEtudes ; le Domain ne l'importe pas", () => {
  const fichiers = (d) => readdirSync(d).flatMap((e) => { const f = join(d, e); return statSync(f).isDirectory() ? (e === "__tests__" || e === "fixtures" ? [] : fichiers(f)) : f.endsWith(".js") ? [f] : []; });
  const importeurs = fichiers(racine).filter((f) => /comparerEtudes/.test(code(f)) && !f.endsWith("comparerEtudes.js"));
  assert.deepEqual(importeurs.map((f) => f.replace(racine, "")), ["/application/index.js"]);
});

// ─── Sprint 14 — comparaison poste par poste : données manquantes des cinq postes ──────────────────
import { sorties, CAS } from "./fixtures/casComparateur.js";

const AGR = "charges_courantes_agregees";
const retroAvec = (postes) => ({ ...anneeRentable, is: "0", ...Object.fromEntries(POSTES5.map((p) => [p, ""])), ...postes });
const projPoste = (poste) => periodesProj()[0].donnees[poste];

test("TEST E20 — les cinq postes rétrospectifs tous vides / absents / blancs : chaque poste est DONNEE_MANQUANTE (jamais 0), aucun écart, valeur Projection toujours affichée", () => {
  const vides = [
    Object.fromEntries(POSTES5.map((p) => [p, ""])),
    Object.fromEntries(POSTES5.map((p) => [p, "   "])),
    {},
    { charges_copro: null, assurance_pno: undefined, honoraires_gerance: "", gli: " ", taxe_fonciere: "\u00A0" },
  ];
  for (const postes of vides) {
    const d = { ...anneeRentable, is: "0" }; for (const p of POSTES5) delete d[p]; Object.assign(d, postes);
    const sortie = comparerEtudes(etudeProjection(), etudeRetro({ 1: d }));
    for (const poste of POSTES5) {
      const c = cmp(sortie, 1, poste);
      assert.equal(c.statut, S.DONNEE_MANQUANTE, poste);
      assert.strictEqual(c.retrospectif, null, `${poste} : jamais 0`);
      assert.strictEqual(c.ecartAbsolu, null);
      assert.strictEqual(c.ecartRelatif, null);
      assert.strictEqual(c.projection, projPoste(poste), `${poste} : Projection conservée`);
      assert.equal(c.sourceRetrospectif, SRC.AUCUNE);
    }
  }
});

test("TEST E21 — un poste rétrospectif saisi à 0 (0 ou \"0\") est une VALEUR RÉELLE : COMPARABLE, écart = −projection, relatif −1 ; Projection à 0 : relatif null", () => {
  for (const zero of [0, "0"]) {
    const c = cmp(comparerEtudes(etudeProjection(), etudeRetro({ 1: retroAvec({ gli: zero }) })), 1, "gli");
    assert.equal(c.statut, S.COMPARABLE, String(zero));
    assert.strictEqual(c.retrospectif, 0);
    assert.strictEqual(c.ecartAbsolu, -projPoste("gli"));
    assert.strictEqual(c.ecartRelatif, -1);
    assert.equal(c.sourceRetrospectif, SRC.OBSERVE);
  }
  const z = cmp(comparerPeriodes({ periodesProjetees: [per(1, { gli: 0 })], periodesObservees: [per(1, { gli: "0" })] }), 1, "gli");
  assert.deepEqual([z.statut, z.retrospectif, z.ecartAbsolu, z.ecartRelatif], [S.COMPARABLE, 0, 0, null]);
});

test("TEST E22 — aucun agrégat dans la sortie ni dans les données : la comparaison ne crée aucune clé charges_courantes_agregees et ne modifie pas observedData", () => {
  const retro = gele(etudeRetro({ 1: retroAvec({ charges_copro: "800", gli: "250" }) }));
  const sortie = comparerEtudes(gele(etudeProjection()), retro);
  assert.ok(!JSON.stringify(sortie).includes(AGR));
  assert.ok(!JSON.stringify(retro).includes(AGR));
  assert.ok(!JSON.stringify(periodesProj()).includes(AGR));
});

test("TEST E23 — le comparateur fonctionne sans aucun agrégat dans les Periode projetées (cinq postes comparés un à un)", () => {
  const pp = periodesProj({ duree_projection: 2 });
  assert.ok(pp.every((p) => !(AGR in p.donnees) && POSTES5.every((k) => typeof p.donnees[k] === "number")));
  const sortie = comparerEtudes(etudeProjection({ duree_projection: 2 }), etudeRetro({ 1: miroir(pp[0]) }));
  for (const poste of POSTES5) assert.equal(cmp(sortie, 1, poste).statut, S.COMPARABLE, poste);
});

test("un seul poste renseigné, quatre vides : le poste est comparé, les quatre autres DONNEE_MANQUANTE (la règle « vide = 0 » n'existe plus dans la comparaison)", () => {
  for (const poste of POSTES5) {
    const sortie = comparerEtudes(etudeProjection(), etudeRetro({ 1: retroAvec({ [poste]: "250" }) }));
    const c = cmp(sortie, 1, poste);
    assert.deepEqual([c.statut, c.retrospectif, c.ecartAbsolu], [S.COMPARABLE, 250, 250 - projPoste(poste)], poste);
    for (const autre of POSTES5.filter((x) => x !== poste)) assert.equal(cmp(sortie, 1, autre).statut, S.DONNEE_MANQUANTE, `${poste} / ${autre}`);
  }
});

test("la saisie des cinq postes ne change aucun autre champ comparable : sept champs identiques que les postes soient vides ou renseignés", () => {
  const pp = periodesProj({ duree_projection: 3 });
  const avec = Object.fromEntries(pp.map((p) => [p.annee, miroir(p)]));
  const sans = Object.fromEntries(pp.map((p) => [p.annee, { ...miroir(p), ...Object.fromEntries(POSTES5.map((q) => [q, ""])) }]));
  const A = comparerEtudes(etudeProjection({ duree_projection: 3 }), etudeRetro(avec));
  const B = comparerEtudes(etudeProjection({ duree_projection: 3 }), etudeRetro(sans));
  const hors = (an) => an.comparaisons.filter((c) => !POSTES5.includes(c.champ));
  for (let i = 0; i < A.length; i++) {
    assert.equal(hors(A[i]).length, CHAMPS_COMPARABLES.length - 5);
    assert.deepEqual(hors(B[i]), hors(A[i]), `An.${A[i].annee}`);
  }
});

// ─── Non-régression avant / après : référence figée du comparateur N9 (Projection d'ancien modèle, sans les cinq postes) ───
const CHAMPS_SPRINT25 = ["adi", "is"];   // Sprint 25 : ADI sur CRD début d'année (l'IS en découle : résultat financier plus faible dès l'année 2)
const AVANT = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures", "comparateurAvantN10.json"), "utf8").replaceAll('"champ":"capital_rembourse_saisi"', '"champ":"capital_rembourse"'));

test("Sprint 14 non-régression — 16 cas / 82 années : les 7 champs préexistants sont strictement identiques à la référence N9 ; l'agrégat n'est plus comparé ; les 5 postes apparaissent sans valeur Projection (ancien modèle)", () => {
  const apres = JSON.parse(JSON.stringify(sorties()));
  let identiques = 0, postesVus = 0;
  assert.deepEqual(Object.keys(apres), Object.keys(AVANT));
  for (const nom of Object.keys(AVANT)) {
    assert.deepEqual(apres[nom].map((a) => a.annee), AVANT[nom].map((a) => a.annee), `${nom} : années`);
    AVANT[nom].forEach((anAvant, i) => {
      const anApres = apres[nom][i];
      assert.equal(anApres.comparaisons.length, CHAMPS_COMPARABLES.length);
      assert.ok(!anApres.comparaisons.some((c) => c.champ === AGR));
      for (const cAvant of anAvant.comparaisons) {
        if (cAvant.champ === AGR) continue; // l'agrégat n'est plus un champ de comparaison
        // Sprint 25 — ADAPTATION JUSTIFIÉE (référence N10 conservée) : l'ADI de Projection est désormais calculée sur le capital restant dû
        // (CRD début d'année). Année 1 : strictement identique à la référence (CRD début = capital initial). Années suivantes : le statut et
        // la provenance de la comparaison sont inchangés ; les valeurs changent (et, dans les cas « miroir » où le Rétrospectif est bâti
        // depuis la Projection, les deux côtés changent ensemble).
        if (CHAMPS_SPRINT25.includes(cAvant.champ)) {
          const n = anApres.comparaisons.find((c) => c.champ === cAvant.champ);
          assert.equal(n.statut, cAvant.statut, `${nom} An.${anAvant.annee} ${cAvant.champ} (statut)`);
          assert.equal(n.sourceRetrospectif, cAvant.sourceRetrospectif);
          if (anAvant.annee === 1 && cAvant.champ !== "is")   // Sprint 39 : l'IS de l'An.1 est désormais net des déficits reportés dès l'An.0 (valeurs changent, statut/provenance inchangés)
             assert.deepEqual(n, cAvant, `${nom} An.1 ${cAvant.champ}`);
          identiques++; continue;
        }
        assert.deepEqual(anApres.comparaisons.find((c) => c.champ === cAvant.champ), cAvant, `${nom} An.${anAvant.annee} ${cAvant.champ}`);
        identiques++;
      }
      for (const poste of POSTES5) {
        const c = anApres.comparaisons.find((x) => x.champ === poste);
        assert.ok(c, `${nom} An.${anAvant.annee} ${poste}`);
        assert.strictEqual(c.projection, null, "ancien modèle : aucune valeur Projection inventée");
        assert.notEqual(c.statut, S.COMPARABLE);
        postesVus++;
      }
    });
  }
  assert.equal(identiques, 82 * 7, "toutes les comparaisons préexistantes sont inchangées");
  assert.equal(postesVus, 82 * 5);
});
