import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { buildAmortissement, computeSimulation, computeAllYears, detectAnomalies, crdDebutParAnnee, adiAnneePret, adiTotalPret } from "../index.js";
import { mensualiteCapital, tauxSaisi } from "../mensualitePret.js";
import { SCENARIOS, SIM, HYP, ANNEES } from "./fixtures/scenariosSprint43.js";

// Sprint 43 — le taux 0 % est une valeur VALIDE dans le moteur : remboursement linéaire du capital, intérêts nuls, CRD jusqu'à 0, flux et indicateurs cohérents.
const dir = dirname(fileURLToPath(import.meta.url));
const REF = JSON.parse(readFileSync(join(dir, "fixtures", "reference_sprint43.json"), "utf8"));   // sorties du moteur Sprint 43 (taux 0 % corrigé, avant la règle FAI)
const clone = (o) => JSON.parse(JSON.stringify(o));
const pret = (cap, duree, taux, adi = "0", id = "p1") => ({ id, label: id, montant_emprunt: cap, duree_emprunt: duree, taux_emprunt: taux, taux_adi: adi, frais_caution: "0", frais_dossier: "0" });
const avec = (prets) => ({ ...clone(SCENARIOS.sans_pret), prets });
const proj = (bien, duree = 25) => computeSimulation(clone(bien), { ...SIM, duree_projection: duree }, { ...HYP });
const near = (a, b, tol = 1e-6, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);

test("Test 1 — cas de référence 40 000 € / 10 ans / 0 % / ADI 0 : mensualité, intérêts, remboursement annuel et CRD An.0 → An.10 de l'énoncé", () => {
  near(mensualiteCapital(40000, 0, 10), 333.3333333333333, 1e-9); assert.equal(mensualiteCapital(40000, 0, 10).toFixed(2), "333.33");
  const t = buildAmortissement(40000, 0, 10);
  assert.equal(t.length, 10);
  const crdAttendus = [40000, 36000, 32000, 28000, 24000, 20000, 16000, 12000, 8000, 4000, 0];   // An.0 … An.10
  t.forEach((r, i) => {
    assert.equal(r.annee, i + 1); assert.equal(r.interets, 0, "intérêts nuls"); near(r.capital_rembourse, 4000, 1e-6, "capital annuel"); near(r.annuite, 4000, 1e-6, "annuité");
    near(r.crd_debut, crdAttendus[i], 1e-6, `CRD An.${i}`); near(r.crd_fin, crdAttendus[i + 1], 1e-6, `CRD An.${i + 1}`);
  });
  near(t.reduce((s, r) => s + r.capital_rembourse, 0), 40000, 1e-6, "capital remboursé sur 10 ans"); assert.equal(t.reduce((s, r) => s + r.interets, 0), 0, "intérêts cumulés");
  assert.ok(t[9].crd_fin >= 0 && t[9].crd_fin < 1e-6, "CRD nul à l'échéance (conventions d'arrondi existantes)");
  assert.ok(t.every((r) => r.crd_fin >= 0 && r.crd_debut >= 0), "CRD jamais négatif");
});

test("Test 1 (projection) — les résultats annuels de la projection suivent le même échéancier : capital, intérêts, CRD, annuité, DSCR, aucun remboursement après l'échéance", () => {
  const r = proj(avec([pret("40000", "10", "0")]), 14);
  assert.equal(r[0].crd, 40000, "CRD An.0 = capital emprunté");
  for (let a = 1; a <= 10; a++) {
    near(r[a].capital_rembourse, 4000, 1e-6, `capital An.${a}`); assert.equal(r[a].interets, 0, `intérêts An.${a}`);
    near(r[a].crd, 40000 - 4000 * a, 1e-6, `CRD An.${a}`); near(r[a].annuite, 4000, 1e-6, `annuité An.${a}`);
    assert.ok(Number.isFinite(r[a].dscr) && r[a].dscr > 0, `DSCR défini An.${a}`);
  }
  for (let a = 11; a <= 14; a++) { assert.equal(r[a].capital_rembourse, 0, `rien après l'échéance An.${a}`); assert.equal(r[a].crd, 0); assert.equal(r[a].annuite, 0); assert.equal(r[a].interets, 0); }
  assert.ok(r.every((x) => x.crd >= 0));
  near(r.slice(1, 11).reduce((s, x) => s + x.capital_rembourse, 0), 40000, 1e-6, "40 000 € remboursés au total");
});

test("Test 1 (cohérence) — un prêt à 0 % donne les mêmes résultats qu'un prêt à un taux infinitésimal sur TOUS les champs de la projection (CAF, DSCR, flux, IS, TRI…)", () => {
  for (const adi of ["0", "0.3"]) {
    const A = proj(avec([pret("40000", "10", "0", adi)])), B = proj(avec([pret("40000", "10", "0.000000001", adi)]));
    assert.equal(A.length, B.length);
    A.forEach((ra, i) => { for (const k of Object.keys(ra)) { const a = ra[k], b = B[i][k];
      if (typeof a === "number" && typeof b === "number") assert.ok(Math.abs(a - b) <= 0.01, `adi ${adi} An.${i} ${k}: ${a} vs ${b}`);
      else if (a === null || typeof a !== "object") assert.equal(String(a), String(b), `adi ${adi} An.${i} ${k}`); } });
  }
});

test("Test 2 — 0 % avec ADI : amortissement du capital strictement indépendant de l'ADI ; ADI = taux ADI × CRD de début d'année, jamais confondue avec des intérêts", () => {
  const sans = proj(avec([pret("40000", "10", "0", "0")])), avecAdi = proj(avec([pret("40000", "10", "0", "0.3")]));
  for (let a = 1; a <= 12; a++) {
    assert.equal(avecAdi[a].capital_rembourse, sans[a].capital_rembourse, `capital An.${a}`); assert.equal(avecAdi[a].crd, sans[a].crd, `CRD An.${a}`); assert.equal(avecAdi[a].interets, 0, "l'ADI n'est pas un intérêt");
  }
  assert.ok(avecAdi[1].adi > 0 && Math.abs(avecAdi[1].adi - 40000 * 0.003) < 1e-6, "ADI An.1 = 40 000 × 0,3 % = 120 €");
  near(avecAdi[2].adi, 36000 * 0.003, 1e-6, "ADI An.2 sur CRD 36 000"); assert.equal(avecAdi[11].adi, 0, "ADI nulle après l'échéance");
  const crd = crdDebutParAnnee(40000, 0, 10);
  near(adiTotalPret(crd, 0.003), 660, 1e-9, "ADI cumulée inchangée (660 €)"); near(adiAnneePret(crd, 0.003, 1), 120, 1e-9);
  near(mensualiteCapital(40000, 0, 10) + 40000 * 0.003 / 12, 343.3333333333333, 1e-9);
});

test("Test 3 — taux positifs : sorties du moteur IDENTIQUES au caractère près à celles du moteur Sprint 43 (projection ET rétrospectif, 14 scénarios dont 3,5 %, 0 %, deux prêts, ADI, frais)", () => {
  for (const [nom, bien] of Object.entries(SCENARIOS)) {
    assert.equal(JSON.stringify(computeSimulation(clone(bien), { ...SIM }, { ...HYP })), REF[nom].projection, `projection ${nom}`);
    assert.equal(JSON.stringify(computeAllYears(clone(bien), clone(ANNEES), { ...HYP })), REF[nom].retro, `rétrospectif ${nom}`);
  }
  // CRD et intérêts d'un prêt à 3,5 % : valeurs d'ordre de grandeur connues (150 000 € / 20 ans)
  // 150 000 € à 3,5 % sur 20 ans : intérêts de l'An.1 recalculés indépendamment (solde en forme fermée, somme de solde × taux mensuel sur 12 mois)
  const t = buildAmortissement(150000, 0.035, 20), tm = 0.035 / 12, M = mensualiteCapital(150000, 0.035, 20);
  const solde = (k) => 150000 * Math.pow(1 + tm, k) - M * (Math.pow(1 + tm, k) - 1) / tm;
  let int1 = 0; for (let k = 0; k < 12; k++) int1 += solde(k) * tm;
  near(t[0].interets, int1, 1e-6, "intérêts An.1"); near(t[0].crd_fin, solde(12), 1e-6, "CRD fin An.1"); near(t[19].crd_fin, 0, 0.02);
});

test("Test 4 — multi-prêts (3,5 % + 0 %) : agrégation de l'échéancier, du capital remboursé, des intérêts, du CRD et des annuités", () => {
  const p1 = pret("150000", "20", "3.5", "0.3", "p1"), p0 = pret("40000", "10", "0", "0", "p0");
  const M = proj(avec([p1, p0])), S1 = proj(avec([p1])), S0 = proj(avec([p0]));
  for (let a = 1; a <= 12; a++) {
    near(M[a].capital_rembourse, S1[a].capital_rembourse + S0[a].capital_rembourse, 1e-6, `capital An.${a}`);
    near(M[a].crd, S1[a].crd + S0[a].crd, 1e-6, `CRD agrégé An.${a}`); near(M[a].annuite, S1[a].annuite + S0[a].annuite, 1e-6, `annuité An.${a}`);
    near(M[a].interets, S1[a].interets, 1e-9, `intérêts An.${a} : le prêt à 0 % n'en ajoute pas`);
  }
  near(mensualiteCapital(150000, 0.035, 20) + mensualiteCapital(40000, 0, 10) + 150000 * 0.003 / 12, 869.9395769746376 + 333.3333333333333 + 37.5, 1e-9);
});

test("Test 5 — projection et rétrospectif : le prêt à 0 % reçoit le même échéancier (annuité, CRD de l'échéancier) ; rétrospectif non confondu avec un taux absent", () => {
  const bien = avec([pret("40000", "10", "0")]);
  const P = proj(bien, 5), R = computeAllYears(clone(bien), clone(ANNEES), { ...HYP });
  for (let a = 1; a <= 5; a++) near(R[a].annuite, P[a].annuite, 1e-9, `annuité An.${a} (rétro = projection)`);
  for (let a = 1; a <= 5; a++) assert.equal(R[a].annuite, 4000.0000000000005);
  const abs = computeAllYears(clone(avec([pret("40000", "10", "")])), clone(ANNEES), { ...HYP });
  for (let a = 1; a <= 5; a++) assert.equal(abs[a].annuite, 0, "taux absent : aucun échéancier, comme avant");
  assert.equal(JSON.stringify(computeAllYears(clone(avec([pret("40000", "10", "")])), clone(ANNEES), { ...HYP })), REF.taux_absent_sans_adi.retro);
});

test("Test 6 — durée et échéance : première, intermédiaires, dernière année, après échéance ; CRD jamais négatif ; durées non rondes", () => {
  const t = buildAmortissement(40000, 0, 10);
  assert.equal(t[0].annee, 1); near(t[0].crd_debut, 40000); near(t[4].crd_fin, 20000, 1e-6); assert.equal(t[t.length - 1].annee, 10);
  assert.equal(t.find((r) => r.annee === 11), undefined, "aucune ligne après la durée");
  assert.equal(buildAmortissement(40000, 0, 1).length, 1); near(buildAmortissement(40000, 0, 1)[0].capital_rembourse, 40000, 1e-6);
  for (const d of [1, 2, 3, 7, 10, 15, 25, 30]) { const x = buildAmortissement(123456, 0, d); assert.equal(x.length, d, `durée ${d}`); assert.ok(x.every((r) => r.crd_fin >= 0 && r.interets === 0)); near(x.reduce((s, r) => s + r.capital_rembourse, 0), 123456, 1e-6); }
  // même convention que les taux positifs pour une durée non entière (années entières, arrêt dès CRD < 0,01)
  assert.equal(buildAmortissement(40000, 0, 7.5).length, buildAmortissement(40000, 0.02, 7.5).length);
});

test("Test 7 — taux absent / invalide ≠ taux 0 % : pas d'échéancier (comme avant) ; capital ou durée absents ou nuls ; tauxSaisi distingue « 0 » de « vide »", () => {
  for (const t of [null, undefined, NaN]) assert.deepEqual(buildAmortissement(40000, t, 10), [], String(t));
  assert.deepEqual(buildAmortissement(0, 0, 10), []); assert.deepEqual(buildAmortissement(undefined, 0, 10), []); assert.deepEqual(buildAmortissement(40000, 0, 0), []); assert.deepEqual(buildAmortissement(40000, 0, undefined), []);
  assert.equal(tauxSaisi(""), null); assert.equal(tauxSaisi("  "), null); assert.equal(tauxSaisi("abc"), null); assert.equal(tauxSaisi(undefined), null); assert.equal(tauxSaisi(null), null);
  assert.equal(tauxSaisi("0"), 0); assert.equal(tauxSaisi("0,0"), 0); assert.equal(tauxSaisi(0), 0); assert.equal(tauxSaisi("3,5"), 0.035);
  const abs = proj(avec([pret("40000", "10", "")]), 12); assert.ok(abs.slice(1).every((x) => x.capital_rembourse === 0 && x.crd === 0 && x.annuite === 0), "taux absent : aucun remboursement inventé");
  for (const nom of ["taux_absent_sans_adi", "taux_absent_avec_adi", "taux_non_numerique", "positif_plus_taux_absent", "capital_absent", "duree_absente", "duree_nulle", "sans_pret"])
    assert.equal(JSON.stringify(computeSimulation(clone(SCENARIOS[nom]), { ...SIM }, { ...HYP })), REF[nom].projection, nom);
  const tout = [...proj(avec([pret("40000", "10", "0")])), ...proj(avec([pret("", "10", "0")])), ...proj(avec([pret("40000", "", "0")])), ...proj(avec([pret("40000", "0", "0")]))];
  assert.ok(JSON.stringify(tout).indexOf("NaN") < 0 && tout.every((x) => Object.values(x).every((v) => typeof v !== "number" || Number.isFinite(v))), "jamais NaN / Infinity");
});

test("ADI et repli — crdDebutParAnnee : 0 % lit l'échéancier réel ; taux absent conserve le repli linéaire historique (ADI inchangée)", () => {
  assert.deepEqual(crdDebutParAnnee(40000, 0, 10).map(Math.round), [40000, 36000, 32000, 28000, 24000, 20000, 16000, 12000, 8000, 4000]);
  assert.deepEqual(crdDebutParAnnee(40000, null, 10).map(Math.round), [40000, 36000, 32000, 28000, 24000, 20000, 16000, 12000, 8000, 4000], "taux absent : repli linéaire historique");
  assert.deepEqual(crdDebutParAnnee(40000, 0, 0), []); assert.deepEqual(crdDebutParAnnee(0, 0, 10), []);
});

test("Alertes — un prêt à 0 % explicite n'est plus signalé « taux manquant » ; un taux absent l'est toujours (libellés inchangés)", () => {
  const al = (taux) => detectAnomalies({ ...clone(SCENARIOS.sans_pret), prets: [pret("40000", "10", taux)] }, {}, { ...HYP }, []).filter((x) => /taux d'intérêt manquant/.test(x.titre || x.title || x.message || JSON.stringify(x)));
  assert.equal(al("0").length, 0, "0 % valide"); assert.equal(al("0,0").length, 0);
  assert.equal(al("").length, 1, "taux vide signalé"); assert.equal(al("abc").length, 1, "taux non numérique signalé");
  assert.equal(al("3.5").length, 0);
});

test("Périmètre — formule des taux ≠ 0 inchangée dans le texte source ; aucun autre fichier du moteur touché par la mensualité", () => {
  const m = readFileSync(join(dir, "..", "mensualitePret.js"), "utf8"), b = readFileSync(join(dir, "..", "buildAmortissement.js"), "utf8");
  assert.ok(m.includes("(capital * tm) / (1 - Math.pow(1 + tm, -n))"));
  assert.ok(b.includes("const i = crd * tm, c = M - i;") && b.includes("if (crd < 0.01) break;") && b.includes("rows.push({ annee: a, interets: int, capital_rembourse: cap, annuite: int + cap, crd_debut: debut, crd_fin: crd });"), "boucle d'amortissement inchangée");
  for (const f of ["calcTRI.js", "impotRevente.js", "amortissements.js", "deficitsReportables.js", "coutAcquisition.js", "apport.js"]) assert.doesNotMatch(readFileSync(join(dir, "..", f), "utf8"), /tauxSaisi|mensualiteCapital/, f);
});
