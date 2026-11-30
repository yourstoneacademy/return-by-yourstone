import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { computeSimulation } from "../index.js";
import { CAS_PROJECTION } from "./fixtures/casReference.js";

// Sprint 14 — Projection : charges courantes détaillées (cinq montants initiaux) et fallback legacy.

const { base } = CAS_PROJECTION;
const POSTES = ["charges_copro", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere"];
const INIT = { charges_copro_initiales: "1000", assurance_pno_initiale: "150", honoraires_gerance_initiales: "700", gli_initiales: "250", taxe_fonciere_initiale: "900" };
const VALEURS = { charges_copro: 1000, assurance_pno: 150, honoraires_gerance: 700, gli: 250, taxe_fonciere: 900 };
const simD = (o = {}) => ({ ...base.sim, duree_projection: 10, ...INIT, ...o });
const calc = (sim) => computeSimulation(base.bien, sim, base.hyp);
const proche = (a, b, msg, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg} : ${a} ≠ ${b}`);

// ─── B. Génération annuelle des cinq postes ─────────────────────────────────
test("TEST 5 — année 1 reprend EXACTEMENT les cinq montants initiaux", () => {
  const r1 = calc(simD())[1];
  for (const p of POSTES) assert.strictEqual(r1[p], VALEURS[p], p);
  assert.strictEqual(r1.charges_courantes, 3000);
});

test("TESTS 6, 7, 8 — année 2 applique le coefficient, année N applique coefficient^(N−1), les cinq postes évoluent avec le MÊME taux que les loyers", () => {
  for (const reval of [0, 1.5, 2.5, 4]) {
    const res = calc(simD({ revalorisation_loyer: reval, duree_projection: 20 }));
    const coef = 1 + reval / 100;
    for (const r of res.slice(1)) {
      for (const p of POSTES) proche(r[p], VALEURS[p] * Math.pow(coef, r.annee - 1), `${p} An.${r.annee} reval=${reval}`, 1e-12);
      proche(r.loyers_hc / res[1].loyers_hc, Math.pow(coef, r.annee - 1), `loyers An.${r.annee}`, 1e-12);
    }
    for (const p of POSTES) proche(res[20][p] / res[1][p], res[20].loyers_hc / res[1].loyers_hc, `rapport N/1 ${p} = rapport des loyers`, 1e-12);
  }
});

test("TEST 9 — aucun poste n'est ventilé depuis chargesPctLoyers : ignoré en scénario détaillé (mêmes résultats pour 0, 30, 90, vide, texte)", () => {
  const ref = calc(simD({ charges_pct_loyers: 0 }));
  for (const pct of [30, 90, "", "abc", undefined]) assert.deepEqual(calc(simD({ charges_pct_loyers: pct })), ref, String(pct));
  const gros = calc(simD({ charges_pct_loyers: 90 }));
  for (const p of POSTES) assert.strictEqual(gros[1][p], VALEURS[p], "pas de répartition du pourcentage");
});

test("TEST 10 — travaux reste séparé (reconduit tel quel, jamais revalorisé) et exclu des cinq postes", () => {
  const res = calc(simD({ travaux_annuels: "300", duree_projection: 8 }));
  for (const r of res.slice(1)) {
    proche(r.charges_exploit - r.charges_courantes, 300, `travaux An.${r.annee} constants`);
    assert.strictEqual(r.charges_courantes, POSTES.reduce((t, p) => t + r[p], 0), "travaux absent de la somme des cinq postes");
  }
  const sans = calc(simD({ travaux_annuels: "" }));
  for (const r of sans.slice(1)) assert.strictEqual(r.charges_exploit, r.charges_courantes);
});

// ─── C. Calcul financier ────────────────────────────────────────────────────
test("TESTS 11, 12 — somme des cinq postes = chargesCourantes ; chargesExploit = chargesCourantes + travaux (toutes années, plusieurs scénarios)", () => {
  for (const o of [{}, { revalorisation_loyer: 3 }, { travaux_annuels: "1250" }, { gli_initiales: "" }, { taxe_fonciere_initiale: "0", assurance_pno_initiale: "-40" }]) {
    const res = calc(simD({ duree_projection: 12, ...o }));
    const travaux = Number(o.travaux_annuels ?? base.sim.travaux_annuels) || 0;
    for (const r of res.slice(1)) {
      assert.strictEqual(r.charges_courantes, POSTES.filter((p) => p in r).reduce((t, p) => t + r[p], 0), `somme (${JSON.stringify(o)}) An.${r.annee}`);
      assert.strictEqual(r.charges_exploit, r.charges_courantes + travaux, `exploit (${JSON.stringify(o)}) An.${r.annee}`);
    }
  }
});

test("TEST 13 — à charges détaillées équivalentes, le résultat financier correspond à l'ancien agrégat (toutes les grandeurs, toutes les années ; exact à l'année 1, ≤ 1e-9 relatif ensuite)", () => {
  // ancien modèle : 30 % des loyers effectifs de l'année 1 (7 410 €) = 2 223 €/an, réparti arbitrairement en cinq postes
  const legacy = calc({ ...base.sim, duree_projection: 15, charges_pct_loyers: 30 });
  const detail = calc({ ...base.sim, duree_projection: 15, charges_pct_loyers: 30, charges_copro_initiales: "1000", assurance_pno_initiale: "100", honoraires_gerance_initiales: "500", gli_initiales: "200", taxe_fonciere_initiale: "423" });
  assert.equal(legacy.length, detail.length);
  const grandeurs = ["charges_exploit", "ebe", "rex", "rcai", "is", "resultat_net", "caf", "cafCumul", "cf_mensuel", "enrichissement", "dscr", "van", "tri", "tri_avec_revente", "re", "rf", "effet_levier"];
  legacy.forEach((l, i) => {
    const d = detail[i];
    for (const g of grandeurs) {
      if (typeof l[g] === "number") proche(d[g], l[g], `${g} An.${l.annee}`);
      else assert.deepEqual(d[g], l[g], `${g} An.${l.annee}`);
    }
  });
  for (const g of grandeurs) if (typeof legacy[1][g] === "number") assert.ok(Math.abs(detail[1][g] - legacy[1][g]) <= 1e-9 * Math.max(1, Math.abs(legacy[1][g])), `An.1 ${g}`);
  // revalorisation nulle : coefficient 1 à toutes les années → identité (aux arrondis près de l'écriture 0,3)
  const l0 = calc({ ...base.sim, duree_projection: 6, charges_pct_loyers: 30, revalorisation_loyer: 0 });
  const d0 = calc({ ...base.sim, duree_projection: 6, charges_pct_loyers: 30, revalorisation_loyer: 0, charges_copro_initiales: "2223" });
  l0.forEach((l, i) => proche(d0[i].charges_exploit, l.charges_exploit, `charges An.${l.annee} (reval 0)`, 1e-12));
});

test("TEST 14 — l'IS utilise les nouvelles charges : plus de charges ⇒ moins de résultat avant impôt ⇒ IS plus faible ; IS cohérent avec RCAI", () => {
  const loyers = { loyer_initial: "2500", taux_vacance: 0 };
  const peu = calc(simD({ ...loyers, charges_copro_initiales: "500", assurance_pno_initiale: "", honoraires_gerance_initiales: "", gli_initiales: "", taxe_fonciere_initiale: "" }));
  const beaucoup = calc(simD({ ...loyers, charges_copro_initiales: "9000", assurance_pno_initiale: "1500", honoraires_gerance_initiales: "", gli_initiales: "", taxe_fonciere_initiale: "" }));
  for (let a = 1; a <= 10; a++) {
    assert.ok(beaucoup[a].rcai < peu[a].rcai, `RCAI An.${a}`);
    assert.ok(beaucoup[a].is <= peu[a].is, `IS An.${a}`);
    assert.ok(Math.abs(beaucoup[a].rex - (beaucoup[a].ebe - beaucoup[a].dotation_amort)) < 1e-9, "REX = EBE − dotation");
  }
  assert.ok(peu[1].is > 0, "IS non trivial");
  assert.ok(beaucoup[1].is < peu[1].is);
});

test("TEST 15 — TRI et indicateurs cohérents avec les nouveaux flux : EBE = produits − charges, CAF = résultat net + dotation (dérivés des charges détaillées), TRI décroît quand les charges augmentent", () => {
  const faibles = calc(simD({ charges_copro_initiales: "500", assurance_pno_initiale: "", honoraires_gerance_initiales: "", gli_initiales: "", taxe_fonciere_initiale: "" }));
  const fortes = calc(simD({ charges_copro_initiales: "3000", assurance_pno_initiale: "500", honoraires_gerance_initiales: "800", gli_initiales: "", taxe_fonciere_initiale: "900" }));
  for (const res of [faibles, fortes]) {
    for (const r of res.slice(1)) {
      proche(r.ebe, r.produits - r.charges_exploit, `EBE An.${r.annee}`);
      assert.ok(Number.isFinite(r.caf) && Number.isFinite(r.cafCumul));
    }
  }
  const dernier = (res) => res[res.length - 1];
  if (dernier(faibles).tri !== null && dernier(fortes).tri !== null) assert.ok(dernier(fortes).tri <= dernier(faibles).tri, "plus de charges ⇒ TRI plus faible");
  assert.ok(fortes[5].cafCumul < faibles[5].cafCumul);
});

// ─── Données manquantes, "" ≠ 0, formats ────────────────────────────────────
test("poste non renseigné (\"\", blanc, null) : ABSENT de la ligne de résultat, compté 0 dans la somme ; 0 saisi : valeur réelle présente ; négatif et formats français conservés", () => {
  for (const vide of ["", "   ", null]) {
    const r = calc(simD({ gli_initiales: vide }))[1];
    assert.ok(!("gli" in r), `gli non renseigné (${JSON.stringify(vide)}) : absent, jamais 0`);
    assert.strictEqual(r.charges_courantes, 3000 - 250);
  }
  const zero = calc(simD({ gli_initiales: 0, taxe_fonciere_initiale: "0" }))[3];
  assert.strictEqual(zero.gli, 0);
  assert.strictEqual(zero.taxe_fonciere, 0);
  const neg = calc(simD({ assurance_pno_initiale: "-100" }))[1];
  assert.strictEqual(neg.assurance_pno, -100);
  const fr = calc(simD({ charges_copro_initiales: "1 234,50", gli_initiales: "0,5", assurance_pno_initiale: "1\u00A0100" }))[1];
  assert.strictEqual(fr.charges_copro, 1234.5);
  assert.strictEqual(fr.gli, 0.5);
  assert.strictEqual(fr.assurance_pno, 1100);
});

test("détection par PRÉSENCE : une seule clé présente (même \"\") suffit à choisir le scénario détaillé ; aucune clé ou toutes à undefined / null = fallback legacy", () => {
  const seul = calc({ ...base.sim, charges_copro_initiales: "" });
  for (const r of seul.slice(1)) { assert.strictEqual(r.charges_courantes, 0, "détaillé sans montant : aucune charge, pas de repli sur le %"); for (const p of POSTES) assert.ok(!(p in r)); }
  const legacy = calc(base.sim);
  assert.ok(legacy[1].charges_courantes > 0, "pourcentage appliqué");
  for (const sim of [{ ...base.sim, charges_copro_initiales: undefined, gli_initiales: null }, { ...base.sim }]) assert.deepEqual(calc(sim), legacy);
});

// ─── Fallback legacy : branche d'origine inchangée ──────────────────────────
test("fallback legacy — ancien scénario : aucun des cinq postes dans les lignes de résultat, charges_courantes = loyers effectifs × charges_pct_loyers, formule d'origine bit à bit", () => {
  for (const [nom, c] of Object.entries(CAS_PROJECTION)) {
    const res = computeSimulation(c.bien, c.sim, c.hyp);
    for (const r of res) for (const p of POSTES) assert.ok(!(p in r), `${nom} ${p}`);
    const pct = (Number(String(c.sim.charges_pct_loyers ?? "").replace(",", ".")) || 0) / 100;
    for (const r of res.slice(1)) assert.strictEqual(r.charges_courantes, r.loyers_hc * pct, `${nom} An.${r.annee}`);
  }
});

test("le moteur ne mute pas simHyp ; An.0 ne porte aucun des cinq postes ; aucune clé de poste inattendue", () => {
  const sim = Object.freeze({ ...simD() });
  const res = computeSimulation(base.bien, sim, base.hyp);
  assert.ok(POSTES.every((p) => !(p in res[0])));
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "computeSimulation.js"), "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(src, /taux_(pno|gli|copro|gestion|taxe)|inflation|\w+_(pct|taux|rate)\b.*(pno|gli|copro)/i);
});
