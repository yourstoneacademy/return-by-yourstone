import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { computeSimulation, computeAllYears, apportInvestissement } from "../index.js";
import { COMPOSANTS_AMORT_DEFAUT, composantsAmortDefaut, normaliserComposants, dotationComposant, dotationTotaleAnnee, planAmortissements } from "../amortissements.js";
import { composantsAmortDefaut as defautDomaine } from "../../domain/amortComposants.js";
import { createScenario } from "../../domain/scenario.js";
import { calculerTableauxPlusValue } from "../../ui/plusValueTableaux.js";
import { LIGNES_PATRIMOINE, LIGNES_DETAIL_PATRIMOINE, valeursLignesPatrimoine } from "../../ui/plusValueLignes.js";

// Sprint 36 — amortissement linéaire par composants. Les calculs de dotation sont vérifiés à la main (valeurs écrites en dur), jamais par la formule testée.
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const source = readFileSync(join(racine, "Return-v3_57.jsx"), "utf8");
const proche = (a, b, m = "") => assert.ok(Math.abs(a - b) < 1e-6, `${m} : ${a} ≠ ${b}`);

const PRET = { montant_emprunt: "180000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0", frais_caution: "2000", frais_dossier: "1000" };
const bien = { prix_achat: "200000", frais_notaire: "15000", travaux_acquisition: "5000", frais_agence: "8000", valeur_mobilier: "", valeur_venale_acquisition: "205000", annee_achat: "2024", duree_amortissement: 25, prets: [{ id: "p1", label: "Prêt 1", ...PRET }] };
const HYP = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2 };
const sim = (o = {}) => ({ duree_projection: 20, loyer_initial: "1800", revalorisation_loyer: 1, taux_vacance: 0, charges_pct_loyers: 30, ...o });

// ── Configuration ───────────────────────────────────────────────────────────
test("Config — les quatre composants par défaut (40 %/50 ans, 10 %/30 ans, 20 %/20 ans, 20 %/15 ans), total 90 %", () => {
  assert.deepEqual(COMPOSANTS_AMORT_DEFAUT.map((c) => [c.label, c.pct, c.duree]), [
    ["Gros œuvre (structure)", 40, 50], ["Façades / étanchéité", 10, 30], ["Installations Générales et Techniques", 20, 20], ["Agencements", 20, 15],
  ]);
  assert.equal(planAmortissements("100000", undefined, 5).totalPct, 90);
});
test("Config — le domaine (sans import du moteur) porte exactement les mêmes composants par défaut ; un nouveau scénario a base \"\" et 4 composants", () => {
  assert.deepEqual(defautDomaine(), composantsAmortDefaut());
  const s = createScenario();
  assert.equal(s.baseAmortissable, "");
  assert.deepEqual(s.amortComposants, composantsAmortDefaut());
  assert.notStrictEqual(createScenario().amortComposants, createScenario().amortComposants, "pas de tableau partagé entre scénarios");
});
test("Config — liste absente / vide → composants par défaut ; une liste saisie est conservée telle quelle (aucune normalisation)", () => {
  for (const v of [undefined, null, [], "x"]) assert.deepEqual(normaliserComposants(v), composantsAmortDefaut());
  const saisie = [{ id: "a", label: "A", pct: "70", duree: "10" }];
  assert.strictEqual(normaliserComposants(saisie), saisie);
});
test("Config — total des parts libre : 60 %, 100 % et 150 % acceptés, jamais forcés ni normalisés", () => {
  const un = (pct) => [{ id: "a", label: "A", pct, duree: 10 }];
  assert.equal(dotationComposant(100000, un(60)[0], 1), 6000);
  assert.equal(dotationComposant(100000, un(100)[0], 1), 10000);
  assert.equal(dotationComposant(100000, un(150)[0], 1), 15000);
  assert.equal(planAmortissements(100000, [{ id: "a", pct: 80, duree: 10 }, { id: "b", pct: 70, duree: 10 }], 3).totalPct, 150);
  assert.equal(planAmortissements(100000, [{ id: "a", pct: 80, duree: 10 }, { id: "b", pct: 70, duree: 10 }], 3).total[1], 15000);   // 8000 + 7000, non ramené à 10000
});
test("Config — base nulle / vide / absente / non numérique ⇒ toutes les dotations nulles", () => {
  for (const b of [0, "0", "", undefined, null, "abc"]) {
    const p = planAmortissements(b, undefined, 20);
    assert.ok(p.total.every((v) => v === 0) && p.cumul.every((v) => v === 0), `base ${JSON.stringify(b)}`);
  }
});

// ── Calculs (valeurs vérifiées à la main) ───────────────────────────────────
test("Calcul — base 100 000 : dotations par composant 800 / 333,33… / 1 000 / 1 333,33…", () => {
  const [go, fa, igt, ag] = composantsAmortDefaut();
  assert.equal(dotationComposant(100000, go, 1), 800);          // 100000 × 40 % ÷ 50
  proche(dotationComposant(100000, fa, 1), 1000 / 3, "façades"); // 100000 × 10 % ÷ 30
  assert.equal(dotationComposant(100000, igt, 1), 1000);        // 100000 × 20 % ÷ 20
  proche(dotationComposant(100000, ag, 1), 4000 / 3, "agencements"); // 100000 × 20 % ÷ 15
  proche(dotationTotaleAnnee(100000, undefined, 1), 800 + 1000 / 3 + 1000 + 4000 / 3, "total An.1");
});
test("Calcul — An.0 nul, début An.1, montant constant, arrêt à la durée propre de chaque composant", () => {
  const p = planAmortissements(100000, undefined, 55);
  const [go, fa, igt, ag] = p.lignes.map((l) => l.valeurs);
  for (const v of [go, fa, igt, ag]) assert.equal(v[0], 0, "An.0 = 0");
  assert.ok(ag.slice(1, 16).every((v) => Math.abs(v - 4000 / 3) < 1e-9) && ag[16] === 0 && ag[55] === 0, "Agencements : An.1–15 puis 0");
  assert.ok(igt.slice(1, 21).every((v) => v === 1000) && igt[21] === 0, "IGT : An.1–20 puis 0");
  assert.ok(fa.slice(1, 31).every((v) => Math.abs(v - 1000 / 3) < 1e-9) && fa[31] === 0, "Façades : An.1–30 puis 0");
  assert.ok(go.slice(1, 51).every((v) => v === 800) && go[51] === 0, "Gros œuvre : An.1–50 puis 0");
  // somme à la main : An.1 = 3 466,67 ; An.16 (agencements éteints) = 800 + 333,33 + 1 000 = 2 133,33 ; An.21 = 1 133,33 ; An.31 = 800 ; An.51 = 0
  proche(p.total[1], 800 + 1000 / 3 + 1000 + 4000 / 3);
  proche(p.total[16], 800 + 1000 / 3 + 1000);
  proche(p.total[21], 800 + 1000 / 3);
  proche(p.total[31], 800);
  assert.equal(p.total[51], 0);
});
test("Calcul — ligne total = somme exacte des quatre composants, chaque année", () => {
  const p = planAmortissements(173250, undefined, 30);
  p.total.forEach((t, a) => proche(t, p.lignes.reduce((s, l) => s + l.valeurs[a], 0), `An.${a}`));
});
test("Calcul — durées différentes, saisies modifiées : base 60 000, composant 50 % sur 10 ans = 3 000 / an", () => {
  const p = planAmortissements("60 000", [{ id: "x", label: "X", pct: "50", duree: "10" }], 12);
  assert.ok(p.total.slice(1, 11).every((v) => v === 3000) && p.total[11] === 0 && p.total[12] === 0 && p.total[0] === 0);
});
test("Calcul — durée nulle ou négative : composant ignoré (aucune division par zéro)", () => {
  for (const d of [0, "0", -5, "", "abc"]) assert.equal(dotationComposant(100000, { pct: 50, duree: d }, 1), 0, JSON.stringify(d));
});
test("Calcul — cumul : commence à An.1, exclut An.0 (An.0 = 0), somme exacte des dotations", () => {
  const p = planAmortissements(100000, undefined, 5);
  assert.equal(p.cumul[0], 0);
  proche(p.cumul[1], p.total[1]);
  proche(p.cumul[3], p.total[1] + p.total[2] + p.total[3]);
  proche(p.cumul[5], 5 * p.total[1], "5 ans constants");
});

// ── Horizon ─────────────────────────────────────────────────────────────────
test("Horizon — le plan est borné à l'horizon : N+1 colonnes (An.0…An.N), aucune année artificielle", () => {
  for (const n of [1, 2, 5, 12, 20]) { const p = planAmortissements(100000, undefined, n); assert.equal(p.total.length, n + 1); assert.equal(p.lignes[0].valeurs.length, n + 1); assert.equal(p.cumul.length, n + 1); }
  assert.equal(planAmortissements(100000, undefined, 0).total.length, 1);
});
test("Horizon — horizon plus court que les durées : dotations calculées uniquement sur les années de l'investissement", () => {
  const r = computeSimulation(bien, sim({ duree_projection: 5, base_amortissable: "100000" }), HYP);
  assert.equal(r.length, 6);
  assert.deepEqual(r.map((x) => x.annee), [0, 1, 2, 3, 4, 5]);
  proche(r[5].amort_cumules, 5 * r[1].dotation_amort, "cumul An.5");
});

// ── Intégration moteur ──────────────────────────────────────────────────────
test("Moteur — la dotation de la Projection = total des composants ; An.0 = 0 ; amort_cumules = cumul An.1…An.n", () => {
  const s = sim({ base_amortissable: "100000" });
  const r = computeSimulation(bien, s, HYP);
  const p = planAmortissements("100000", undefined, 20);
  r.forEach((x, a) => { proche(x.dotation_amort, p.total[a], `dotation An.${a}`); proche(x.amort_cumules, p.cumul[a], `cumul An.${a}`); });
  assert.equal(r[0].dotation_amort, 0); assert.equal(r[0].amort_cumules, 0);
});
test("Moteur — base absente ou 0 ⇒ dotation nulle, REX = EBE ; l'ancienne hypothèse dotation_amort et la durée du bien sont sans effet", () => {
  for (const s of [sim(), sim({ base_amortissable: "0" }), sim({ dotation_amort: "5000" })]) {
    const r = computeSimulation(bien, s, HYP);
    assert.ok(r.every((x) => x.dotation_amort === 0 && x.amort_cumules === 0));
    assert.ok(r.slice(1).every((x) => x.rex === x.ebe));
    assert.ok(r.slice(1).every((x) => x.caf === x.resultat_net));
  }
});
test("Moteur — chaîne comptable cohérente avec la dotation par composants (REX = EBE − dotation ; CAF = résultat net + dotation)", () => {
  const r = computeSimulation(bien, sim({ base_amortissable: "100000" }), HYP);
  for (const x of r.slice(1)) { proche(x.rex, x.ebe - x.dotation_amort, "REX"); proche(x.caf, x.resultat_net + x.dotation_amort, "CAF"); }
});
test("Non-régression — VNR, plus-value latente, valeur vénale, CRD, capital, loyers, charges, EBE, intérêts : identiques quelle que soit la base amortissable", () => {
  const a = computeSimulation(bien, sim({ base_amortissable: "0" }), HYP);
  const b = computeSimulation(bien, sim({ base_amortissable: "250000" }), HYP);
  for (const k of ["valeur_venale", "plus_value_latente", "valeur_nette_revente", "crd", "capital_rembourse", "annuite", "interets", "produits", "charges_exploit", "ebe", "loyers_hc"]) {
    a.forEach((x, i) => assert.deepEqual(x[k], b[i][k], `${k} An.${i}`));
  }
  // la base amortissable modifie bien REX, IS, résultat net et CAF (arbitrage du fondateur : la nouvelle dotation remplace l'ancienne dans le calcul)
  assert.ok(b[1].rex < a[1].rex && b[1].is <= a[1].is);
});
test("Non-régression — ENP, EPN, VNR et impôt de revente (calculerTableauxPlusValue) ne lisent ni la dotation ni les amortissements cumulés", () => {
  const r = computeSimulation(bien, sim({ base_amortissable: "100000" }), HYP);
  const modifie = r.map((x) => ({ ...x, dotation_amort: x.dotation_amort * 7 + 123, amort_cumules: x.amort_cumules * 5 + 77 }));
  const inv = apportInvestissement(bien, true);
  assert.deepEqual(calculerTableauxPlusValue(modifie, inv), calculerTableauxPlusValue(r, inv));
});
test("Rétrospectif — non modifié : la dotation observée reste celle saisie ; la base amortissable n'a aucun effet", () => {
  const an = { loyers_hc: "12000", charges_copro: "800", assurance_pno: "150", taxe_fonciere: "900", dotation_amortissement: "5200" };
  const r = computeAllYears(bien, { 1: an, 2: an }, HYP);
  assert.equal(r.find((x) => x.annee === 1).dotation_amort, 5200);
  assert.ok(!("amort_cumules" in r.find((x) => x.annee === 1)));
});

// ── Plus-value → Détail comptable ───────────────────────────────────────────
test("Plus-value Détail — ordre exact : VNR, Dotation aux amortissements, Amortissements cumulés ; Synthèse inchangée (10 lignes)", () => {
  const i = LIGNES_DETAIL_PATRIMOINE.indexOf("vnr");
  // ADAPTATION JUSTIFIÉE (Sprint 37) : la ligne « VNC » est ajoutée juste sous « Amortissements cumulés » (Détail : 13 lignes) ; l'ordre Sprint 36 est conservé.
  // ADAPTATION JUSTIFIÉE (Sprint 38) : « Base taxable » et « Taux applicable » ajoutées sous la VNC (Détail : 15 lignes).
  assert.deepEqual(LIGNES_DETAIL_PATRIMOINE.slice(i, i + 6), ["vnr", "dotation", "amort-cumule", "vnc", "base-taxable", "taux-applicable"]);
  assert.equal(LIGNES_DETAIL_PATRIMOINE.length, 15);
  assert.deepEqual(LIGNES_DETAIL_PATRIMOINE.filter((id) => !["dotation", "amort-cumule", "vnc", "base-taxable", "taux-applicable"].includes(id)), LIGNES_PATRIMOINE);
  assert.deepEqual(LIGNES_PATRIMOINE, ["vv", "prix", "pv-annuelle", "pv-cumulee", "reval", "crd", "capital", "vnr", "impot", "enp"]);
});
test("Plus-value Détail — valeurs : An.0 = 0 sur les deux lignes ; dotation de l'année ; cumul An.1…An.n ; autres lignes inchangées", () => {
  const r = computeSimulation(bien, sim({ base_amortissable: "100000" }), HYP);
  const t = calculerTableauxPlusValue(r, apportInvestissement(bien, true));
  const capInit = r[0].crd;
  const sans = computeSimulation(bien, sim({ base_amortissable: "0" }), HYP);
  const tSans = calculerTableauxPlusValue(sans, apportInvestissement(bien, true));
  r.forEach((x, i) => {
    const v = valeursLignesPatrimoine(x, t.find((y) => y.annee === x.annee), { prixAchat: 200000, capInit });
    const w = valeursLignesPatrimoine(sans[i], tSans.find((y) => y.annee === x.annee), { prixAchat: 200000, capInit });
    if (i === 0) { assert.equal(v.dotation, 0); assert.equal(v["amort-cumule"], 0); }
    proche(v.dotation, x.dotation_amort, `dotation An.${i}`);
    proche(v["amort-cumule"], i === 0 ? 0 : r.slice(1, i + 1).reduce((s, y) => s + y.dotation_amort, 0), `cumul An.${i}`);
    // VNR, PV latente, impôt de revente : identiques avec ou sans amortissement
    for (const k of ["vnr", "pv-cumulee", "pv-annuelle", "vv", "crd", "capital", "reval"]) assert.deepEqual(v[k], w[k], `${k} An.${i}`);
  });
});
test("Plus-value Détail — Rétrospectif : cumul de repli fourni par l'appelant (dotations observées), An.0 = 0", () => {
  const v = valeursLignesPatrimoine({ annee: 0, dotation_amort: 0 }, null, { prixAchat: 0, capInit: 0, cumulAmort: 99 });
  assert.equal(v["amort-cumule"], 0);
  const w = valeursLignesPatrimoine({ annee: 3, dotation_amort: 5200, crd: 0 }, null, { prixAchat: 0, capInit: 0, cumulAmort: 15600 });
  assert.equal(w.dotation, 5200); assert.equal(w["amort-cumule"], 15600);
});

// ── Structure du code ───────────────────────────────────────────────────────
test("Structure — Performance : les lignes « Dotation aux amortissements » existantes lisent r.dotation_amort (source = composants) ; aucune ligne dupliquée", () => {
  const perf = source.slice(source.indexOf('data-testid="perf-table-cdr"'));
  assert.equal((perf.slice(0, 6000).match(/key:"dotation_amort"/g) || []).length, 2, "deux lignes existantes (− avant REX, + avant CAF), inchangées");
});
test("Structure — Hypothèses sim. : section « Amortissements par composants » (base, 4 composants, tableau), ancienne saisie de dotation retirée", () => {
  const zone = source.slice(source.indexOf("function TabSimHypotheses("), source.indexOf("function TabSimHypotheses(") + 40000);
  for (const id of ["amort-section", "amort-composants", "amort-tableau", "amort-row-total", "amort-total-pct"]) assert.ok(zone.includes(id), id);
  assert.ok(!zone.includes('set("dotation_amort")'), "plus de saisie de dotation annuelle");
  assert.ok(zone.includes('set("base_amortissable")'));
  assert.ok(!/disabled|Math\.min\(100|normalis[ée]r\(/.test(zone.slice(zone.indexOf("amort-section"), zone.indexOf("amort-section") + 6000)), "aucun blocage ni plafonnement des parts");
});
test("Structure — les 4 endroits du scénario portent base_amortissable / amort_composants", () => {
  const lire = (f) => readFileSync(join(racine, f), "utf8");
  for (const f of ["domain/scenario.js", "domain/adapters/engineInputs.js", "domain/adapters/legacyReturnAdapter.js", "ui/studyActions.js"]) {
    const c = lire(f); assert.ok(/base_amortissable|baseAmortissable/.test(c) && /amort_composants|amortComposants/.test(c), f);
  }
});
