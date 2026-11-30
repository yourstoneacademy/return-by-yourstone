import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { computeSimulation, computeAllYears, apportInvestissement } from "../../engine/index.js";
import { calculerTableauxPlusValue } from "../plusValueTableaux.js";

// Sprint 33 — plus-value latente annuelle et enrichissement annuel généré.
// Valeurs attendues calculées À LA MAIN (jamais recopiées d'une sortie du moteur).
const PRET = { montant_emprunt: "180000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0", frais_caution: "2000", frais_dossier: "1000" };
const bienVV = (vv, extra = {}) => ({ prix_achat: "200000", frais_notaire: "15000", travaux_acquisition: "5000", frais_agence: "8000", valeur_mobilier: "", valeur_venale_acquisition: vv, annee_achat: "2026", annee_exploitation: "2026", duree_amortissement: 25, prets: [PRET], ...extra });
const HYP = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2 };
const SIM = { duree_projection: 4, loyer_initial: "1000", revalorisation_loyer: 1, taux_vacance: 0, charges_pct_loyers: 30 };
const AN = { loyers_hc: "12000", charges_encaissees: "", autres_produits: "", charges_copro: "800", travaux: "", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900", dotation_amortissement: "5000", interets_emprunt: "6000", adi: "", capital_rembourse_saisi: "", is: "" };
const proj = (b) => computeSimulation(b, SIM, HYP);
const retro = (b) => computeAllYears(b, { 1: AN, 2: AN, 3: AN, 4: AN }, HYP);
const tabP = (b) => calculerTableauxPlusValue(proj(b), apportInvestissement(b, true));
const tabR = (b) => calculerTableauxPlusValue(retro(b), apportInvestissement(b, false));
// Résultats synthétiques minimaux (valeur vénale, CRD, CAF annuelle) pour les cas chiffrés du brief.
const L = (annee, vv, caf, extra = {}) => ({ annee, valeur_venale: vv, crd: 150000, plus_value_latente: vv - 200000, caf, cafCumul: caf, ...extra });

// ── Tests 1 à 3 — plus-value latente An.0 ──────────────────────────────────────────────────────────────────────────
for (const [n, vv, att] of [[1, "220000", 20000], [2, "200000", 0], [3, "190000", -10000]]) {
  test(`Test ${n} — prix 200 000 €, valeur vénale d'acquisition ${vv} € → plus-value latente An.0 = ${att} € (Projection ET Rétrospectif)`, () => {
    assert.equal(tabP(bienVV(vv))[0].pv_annuelle, att);
    assert.equal(tabR(bienVV(vv))[0].pv_annuelle, att);
    assert.equal(tabP(bienVV(vv))[0].pv_cumulee, att);
  });
}

// ── Tests 4 et 5 — revalorisation annuelle ─────────────────────────────────────────────────────────────────────────
test("Test 4 — valeur vénale An.0 220 000 → An.1 224 400 : plus-value latente annuelle An.1 = +4 400 €", () => {
  const t = calculerTableauxPlusValue([L(0, 220000, 0), L(1, 224400, 0)], 0);
  assert.equal(t[1].pv_annuelle, 4400);
});
test("Test 5 — valeur vénale An.1 224 400 → An.2 215 000 : plus-value latente annuelle An.2 = −9 400 € (dévalorisation acceptée)", () => {
  const t = calculerTableauxPlusValue([L(0, 220000, 0), L(1, 224400, 0), L(2, 215000, 0)], 0);
  assert.equal(t[2].pv_annuelle, -9400);
});
test("Exemple du brief (prix 200 000 €, +2 %/an) : plus-values annuelles +20 000, +4 400, +4 488, +4 578 (moteur Projection ET Rétrospectif)", () => {
  for (const t of [tabP(bienVV("220000")), tabR(bienVV("220000"))]) {
    assert.equal(t[0].pv_annuelle, 20000);
    assert.ok(Math.abs(t[1].pv_annuelle - 4400) < 1e-6);
    assert.ok(Math.abs(t[2].pv_annuelle - 4488) < 1e-6);
    assert.ok(Math.abs(t[3].pv_annuelle - 4577.76) < 1e-6);   // 228 888 × 2 % ; affiché +4 578 €
  }
});

// ── Tests 6 à 8 — enrichissement annuel total généré ───────────────────────────────────────────────────────────────
const avec = (cafAn, vvPrev, vv, extra = {}) => calculerTableauxPlusValue([L(0, vvPrev, 0), L(1, vv, cafAn, extra)], 0)[1];
test("Test 6 — CAF annuelle +2 000 € et plus-value latente annuelle +4 400 € → enrichissement annuel total généré = +6 400 €", () => {
  const t = avec(2000, 220000, 224400);
  assert.equal(t.enrich_exploitation, 2000);
  assert.equal(t.enrich_revalorisation, 4400);
  assert.equal(t.enrich_annuel_total, 6400);
});
test("Test 7 — CAF annuelle −1 000 € et plus-value latente annuelle +4 400 € → +3 400 € (CAF négative acceptée)", () => {
  assert.equal(avec(-1000, 220000, 224400).enrich_annuel_total, 3400);
});
test("Test 8 — capital remboursé 5 000 € sur l'année : enrichissement annuel total = +6 400 € (le remboursement du capital n'est pas inclus)", () => {
  const sans = avec(2000, 220000, 224400);
  const avecCap = avec(2000, 220000, 224400, { capital_rembourse: 5000, crd: 145000 });
  assert.equal(avecCap.enrich_annuel_total, 6400);
  assert.equal(avecCap.enrich_annuel_total, sans.enrich_annuel_total);
});
test("Somme nulle possible, valeurs négatives conservées : CAF −4 400 + PV +4 400 = 0 ; CAF −1 000 + PV −9 400 = −10 400", () => {
  assert.equal(avec(-4400, 220000, 224400).enrich_annuel_total, 0);
  assert.equal(avec(-1000, 224400, 215000).enrich_annuel_total, -10400);
});
test("Remboursement du capital exclu sur les moteurs : la durée du prêt change le capital remboursé, pas l'enrichissement annuel (= CAF + plus-value annuelle)", () => {
  const b1 = bienVV("220000"), b2 = bienVV("220000", { prets: [{ ...PRET, duree_emprunt: "10" }] });
  for (const b of [b1, b2]) {
    const res = proj(b);
    tabP(b).forEach((t, i) => assert.equal(t.enrich_annuel_total, res[i].caf + t.pv_annuelle, `An.${i}`));
  }
  assert.notEqual(proj(b1)[1].capital_rembourse, proj(b2)[1].capital_rembourse);   // le capital remboursé diffère…
  // …mais la plus-value annuelle et la CAF d'exploitation hors financement n'en dépendent pas : mêmes plus-values annuelles
  tabP(b1).forEach((t, i) => assert.equal(t.pv_annuelle, tabP(b2)[i].pv_annuelle));
});

// ── Sources : valeurs du moteur, aucun recalcul ────────────────────────────────────────────────────────────────────
// ADAPTATION JUSTIFIÉE (Sprint 44) : règle FAI — les frais d'agence (8 000) et le mobilier sont informatifs, déjà compris dans le prix FAI. L'An.0 de la Projection ne comptabilise plus
// l'agence : CAF An.0 −31 000 → −23 000 (= Rétrospectif) ; l'asymétrie Projection / Rétrospectif sur l'agence disparaît ; l'EPN n'a plus d'ajustement « agence » ni « mobilier ».
test("L'enrichissement lié à l'exploitation est exactement la CAF annuelle du moteur (An.0 compris : −23 000 € dans les deux modes — Sprint 44, agence informative)", () => {
  const b = bienVV("220000");
  const rp = proj(b), rr = retro(b);
  tabP(b).forEach((t, i) => assert.equal(t.enrich_exploitation, rp[i].caf));
  tabR(b).forEach((t, i) => assert.equal(t.enrich_exploitation, rr[i].caf));
  assert.equal(tabP(b)[0].enrich_exploitation, -23000);
  assert.equal(tabR(b)[0].enrich_exploitation, -23000);
  // An.0 : −23 000 + 20 000 = −3 000 dans les deux modes (Sprint 44 : plus d'asymétrie sur les frais d'agence)
  assert.equal(tabP(b)[0].enrich_annuel_total, -3000);
  assert.equal(tabR(b)[0].enrich_annuel_total, -3000);
});

// ── Test 9 — cohérence cumulée ─────────────────────────────────────────────────────────────────────────────────────
test("Test 9 — plus-value latente cumulée = somme des plus-values latentes annuelles depuis An.0 (valeurs vénales du moteur), à chaque année, Projection ET Rétrospectif", () => {
  for (const vv of ["220000", "200000", "190000"]) for (const t of [tabP(bienVV(vv)), tabR(bienVV(vv))]) {
    let somme = 0;
    t.forEach((x) => { somme += x.pv_annuelle; assert.ok(Math.abs(somme - x.pv_cumulee) < 1e-6, `${vv} An.${x.annee}`); assert.ok(Math.abs(x.pv_cumulee - (x.valeur_venale - 200000)) < 1e-6); });
  }
});
test("Cohérence des deux tableaux (principe du fondateur) : EPN_n = somme des enrichissements annuels totaux (An.0…n) en Projection sans mobilier — le capital remboursé n'est pas un enrichissement", () => {
  const t = tabP(bienVV("220000"));
  let somme = 0;
  t.forEach((x) => { somme += x.enrich_annuel_total; assert.ok(Math.abs(x.epn - somme) < 1e-6, `An.${x.annee}`); });
});
test("Mobilier informatif (Sprint 44) : EPN_n = somme des enrichissements annuels, sans ajustement ; résultats identiques avec ou sans mobilier, Projection", () => {
  const b = bienVV("220000", { valeur_mobilier: "10000" });
  let somme = 0;
  tabP(b).forEach((x) => { somme += x.enrich_annuel_total; assert.ok(Math.abs(x.epn - somme) < 1e-6, `An.${x.annee}`); });
  assert.deepEqual(tabP(b), tabP(bienVV("220000")));   // le mobilier (déjà compris dans le prix FAI) ne modifie aucun résultat
});
test("Rétrospectif (Sprint 44) : EPN_n = somme des enrichissements annuels, comme en Projection — l'asymétrie « frais d'agence » n'existe plus", () => {
  let somme = 0;
  tabR(bienVV("220000")).forEach((x) => { somme += x.enrich_annuel_total; assert.ok(Math.abs(x.epn - somme) < 1e-6, `An.${x.annee}`); });
});
test("EPN neutralise le capital remboursé : EPN_n = VV_n − emprunt + CAF cumulée − apport à l'investissement ; capital cumulé = baisse du CRD (jamais le capital emprunté d'An.0)", () => {
  for (const [res, ap] of [[proj(bienVV("220000")), 20000], [retro(bienVV("220000")), 20000]]) {   // Sprint 44 : même apport à l'investissement dans les deux modes (28 000 en Rétrospectif avant : agence)
    calculerTableauxPlusValue(res, ap).forEach((x) => {
      assert.ok(Math.abs(x.capital_rembourse_cumul - (180000 - x.crd)) < 1e-6);
      assert.ok(Math.abs(x.epn - (x.valeur_venale - 180000 + x.caf_cumul - ap)) < 1e-6, `An.${x.annee}`);
    });
  }
  assert.equal(tabP(bienVV("220000"))[0].capital_rembourse_cumul, 0);
});
test("Exemple du correctif précédent conservé quand il n'y a pas de remboursement de capital : 100 000 + 30 000 − 20 000 = 110 000 €", () => {
  const [t] = calculerTableauxPlusValue([{ annee: 3, valeur_venale: 300000, crd: 200000, cafCumul: 30000, caf: 0 }], 20000);
  assert.equal(t.epn, 110000);
});
test("Non-mutation et An.n sans année précédente : pv annuelle « — » (null) plutôt qu'une valeur inventée", () => {
  const res = proj(bienVV("220000")); const avant = JSON.stringify(res);
  calculerTableauxPlusValue(res, 20000);
  assert.equal(JSON.stringify(res), avant);
  assert.equal(calculerTableauxPlusValue([L(2, 215000, 0)], 0)[0].pv_annuelle, null);
});

// ── Test 10 — régression, nomenclature FR/EN, structure de l'onglet ───────────────────────────────────────────────
const dirTest = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(dirTest, "..", "..", "Return-v3_57.jsx"), "utf8");
const lab = (cle) => { const m = source.match(new RegExp(`"${cle.replace(/\./g, "\\.")}":\\s*\\{\\s*fr:"((?:[^"\\\\]|\\\\.)*)",\\s*en:"((?:[^"\\\\]|\\\\.)*)"`)); return m && { fr: m[1].replace(/\\'/g, "'"), en: m[2].replace(/\\'/g, "'") }; };
test("Test 10 — nomenclature FR/EN de l'onglet Plus-value (libellés du brief)", () => {
  assert.deepEqual(lab("pv.pv_latente_cumulee"), { fr: "Plus-value latente cumulée", en: "Cumulative unrealized capital gain" });
  assert.equal(lab("pv.pv_latente_annuelle").fr, "Plus-value latente annuelle");
  assert.ok(lab("pv.t2_annuel_exploitation").fr.startsWith("Enrichissement lié à l'exploitation") && lab("pv.t2_annuel_exploitation").en.startsWith("Operating-generated enrichment"));
  assert.ok(lab("pv.t2_annuel_revalorisation").fr.startsWith("Enrichissement lié à la revalorisation") && lab("pv.t2_annuel_revalorisation").en.startsWith("Property appreciation enrichment"));
  assert.deepEqual(lab("pv.t2_annuel_total"), { fr: "Enrichissement annuel total généré", en: "Total annual enrichment generated" });
  for (const k of ["pv.t2_row_capital", "pv.t2_annuel_titre", "pv.t2_note_capital"]) assert.ok(lab(k) && lab(k).fr && lab(k).en, k);
});
test("Test 10 — le libellé d'origine du glossaire (« Plus-value latente ») n'est pas modifié ; les formules et l'ancien indicateur restent inchangés (valeur vénale − prix d'achat)", () => {
  assert.deepEqual(lab("pv.kpi_pv_latente"), { fr: "Plus-value latente", en: "Latent capital gain" });
  assert.equal(lab("pv.kpi_pv_latente_sub").fr, "Valeur vénale − prix d'achat");
  const debut = source.indexOf("function TabPlusValue("); const corps = source.slice(debut, source.indexOf("function TabIndicateurs(", debut));
  assert.ok(!corps.includes('tl("pv.kpi_pv_latente")'), "l'onglet utilise désormais le libellé « cumulée »");
  assert.ok(corps.includes('tl("pv.pv_latente_cumulee")'));
  // ADAPTATION JUSTIFIÉE (Sprint 37) : le tableau de la Synthèse est supprimé ; la plus-value latente cumulée est lue du moteur (ligne de l'année analysée) par le KPI, et par le Détail via `pv-cumulee`.
  assert.ok(/ligneSel\.plus_value_latente>=0/.test(corps), "le KPI lit toujours plus_value_latente du moteur (année analysée)");
  assert.ok(/"pv-cumulee":\s+nn\(r\.plus_value_latente\)/.test(readFileSync(join(dirTest, "..", "plusValueLignes.js"), "utf8")), "le Détail lit r.plus_value_latente du moteur");
});
test("Test 10 — onglet Plus-value : ligne annuelle dans le premier tableau, bloc annuel dans le tableau 2, aucun nouveau KPI ni graphique", () => {
  // ADAPTATION JUSTIFIÉE (Sprint 34) : le tableau 2 est déplacé dans le composant TableauEnrichissementPatrimonial (onglet Synthèse) ; la tranche couvre ce composant + TabSyntheseResultats + TabPlusValue.
  const debut = source.indexOf("function TableauEnrichissementPatrimonial("); const corps = source.slice(debut, source.indexOf("function TabIndicateurs(", debut));
  // ADAPTATION JUSTIFIÉE (Sprint 37) : la ligne annuelle n'est plus dans le tableau de la Synthèse (supprimé) mais dans le Détail comptable (`pv-detail-row-pv-annuelle`, généré par LIGNES_DETAIL_PATRIMOINE).
  assert.ok(/"pv-annuelle":\s+\{kind:/.test(source));
  for (const id of ["pv-t2-annuel-titre", "pv-t2-annuel-exploitation", "pv-t2-annuel-revalorisation", "pv-t2-annuel-total", "pv-t2-capital", "pv-t2-note-capital"]) assert.ok(corps.includes(`data-testid="${id}"`), id);
  assert.equal((corps.match(/<KPICard|<KpiCard/g) || []).length, 4, "toujours 4 KPI");
  assert.ok(!/recharts|<LineChart|<BarChart/.test(corps), "aucun graphique ajouté");
});
