import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { coutTotalAcquisition, detailCoutAcquisition } from "../coutAcquisition.js";
import { detailApport, decompositionApport, detailInvestissementAn0, apportInvestissement } from "../apport.js";
import { valeurOrigineImmobilisee, fiscaliteRevente, baremeISRevente } from "../impotRevente.js";
import { computeSimulation } from "../computeSimulation.js";
import { computeAllYears } from "../computeAllYears.js";
import { calculerTableauxPlusValue } from "../../ui/plusValueTableaux.js";
import { SCENARIOS, SIM, HYP, ANNEES } from "./fixtures/scenariosSprint43.js";

// Sprint 44 — acquisition FAI, affectation stricte de l'apport, harmonisation. Valeurs attendues calculées À LA MAIN (jamais recopiées d'une sortie du moteur).
const dir = dirname(fileURLToPath(import.meta.url));
const jsx = readFileSync(join(dir, "..", "..", "Return-v3_57.jsx"), "utf8");
const clone = (o) => JSON.parse(JSON.stringify(o));
const pret = (cap, caution = "0", dossier = "0", id = "p") => ({ id, label: id, montant_emprunt: cap, duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0", frais_caution: caution, frais_dossier: dossier });
const bien = (o = {}) => ({ prix_achat: "150000", frais_notaire: "10000", travaux_acquisition: "5000", frais_agence: "", valeur_mobilier: "", valeur_venale_acquisition: "150000", annee_achat: "2026", annee_exploitation: "2026", duree_amortissement: 25, prets: [], ...o });
// Génère un bien dont l'apport requis vaut exactement `apport` : emprunt = coût + frais bancaires − apport (frais bancaires 3 000 via un prêt).
const bienAvecApport = (apport, { prix = "150000", notaire = "10000", travaux = "5000", frais = 3000 } = {}) => {
  const cout = Number(prix) + Number(notaire) + Number(travaux);
  return bien({ prix_achat: prix, frais_notaire: notaire, travaux_acquisition: travaux, prets: [pret(String(cout + frais - apport), String(frais), "0")] });
};
const dec = (b) => decompositionApport(b);
const quatre = (d) => [d.apportFraisBancaires, d.apportFraisAcquisition, d.apportInvestissement, d.totalAffecte];

test("12.1 — coût d'acquisition = prix FAI + notaire + travaux ; agence et mobilier renseignés ou vides : résultat identique ; jamais NaN / Infinity", () => {
  assert.equal(coutTotalAcquisition(bien()), 165000);
  assert.deepEqual(detailCoutAcquisition(bien({ frais_agence: "7000", valeur_mobilier: "4000" })), { prix: 150000, fraisAgence: 7000, fraisNotaire: 10000, travaux: 5000, mobilier: 4000, total: 165000 });
  assert.equal(coutTotalAcquisition(bien({ frais_agence: "7000", valeur_mobilier: "4000" })), coutTotalAcquisition(bien()));
  assert.equal(coutTotalAcquisition(bien({ frais_agence: "abc", valeur_mobilier: "1 000,5" })), 165000);
  for (const b of [undefined, null, {}, bien({ prix_achat: "", frais_notaire: "", travaux_acquisition: "" }), bien({ prix_achat: "abc" })]) {
    const c = coutTotalAcquisition(b); assert.ok(Number.isFinite(c), String(c));
    const d = dec(b); for (const v of Object.values(d)) assert.ok(Number.isFinite(v), JSON.stringify(d));
  }
  assert.equal(coutTotalAcquisition({}), 0);
});

test("12.3 — exemple de référence : FAI 150 000, notaire 10 000, travaux 5 000, frais bancaires 3 000, emprunts 158 000 → coût 165 000, apport 10 000 = 3 000 + 7 000 + 0", () => {
  const b = bien({ prets: [pret("158000", "2000", "1000")] });
  const d = dec(b);
  assert.equal(d.coutAcquisition, 165000); assert.equal(d.fraisBancaires, 3000); assert.equal(d.montantEmprunte, 158000);
  assert.equal(d.apportRequisBrut, 10000); assert.equal(d.apportRequis, 10000);
  assert.equal(d.apportFraisBancaires, 3000); assert.equal(d.apportFraisAcquisition, 7000); assert.equal(d.apportInvestissement, 0);
  assert.equal(d.apportNonAffecte, 0); assert.equal(d.totalAffecte, 10000);
  assert.equal(d.fraisNotaire, 10000); assert.equal(d.travaux, 5000); assert.equal(d.fraisAcquisition, 15000); assert.equal(d.prixFai, 150000);
  assert.deepEqual(detailApport(b), { cout: 165000, fraisBancaires: 3000, emprunts: 158000, brut: 10000, apport: 10000 });
  // postes : 3 000 + 15 000 + 150 000 = 168 000 de coût ; apport affecté 10 000 (tableau de l'énoncé)
  assert.equal(d.fraisBancaires + d.fraisAcquisition + d.prixFai, 168000);
});

test("12.2 — affectation stricte : les 10 cas obligatoires (F = 3 000, N + T = 15 000, P = 150 000)", () => {
  const cas = [
    ["1 apport inférieur aux frais bancaires (2 000)",         bienAvecApport(2000),   [2000, 0, 0, 2000]],
    ["2 apport égal aux frais bancaires (3 000)",              bienAvecApport(3000),   [3000, 0, 0, 3000]],
    ["3 apport couvrant frais bancaires + partie des frais (10 000)", bienAvecApport(10000), [3000, 7000, 0, 10000]],
    ["4 apport couvrant exactement frais bancaires + acquisition (18 000)", bienAvecApport(18000), [3000, 15000, 0, 18000]],
    ["5 apport couvrant les trois postes (48 000)",            bienAvecApport(48000),  [3000, 15000, 30000, 48000]],
    ["7 apport nul",                                           bienAvecApport(0),      [0, 0, 0, 0]],
  ];
  for (const [nom, b, att] of cas) assert.deepEqual(quatre(dec(b)), att, nom);
  // 6 apport supérieur au total des trois postes (prêt de 1 € seulement : apport = 165 000 + 3 000 − 1 = 167 999 ≤ F + N + T + P = 168 000) — limite haute atteignable
  const haut = dec(bien({ prets: [pret("1", "3000", "0")] }));
  assert.deepEqual(quatre(haut), [3000, 15000, 149999, 167999]); assert.equal(haut.apportNonAffecte, 0);
  // sans prêt : apport = coût + 0 frais ; avec un « prêt négatif » le solde non affecté reste DISTINCT, jamais forcé dans un poste
  const sansPret = dec(bien()); assert.deepEqual(quatre(sansPret), [0, 15000, 150000, 165000]);
  const surplus = dec(bien({ prets: [pret("-10000", "0", "0")] }));
  assert.equal(surplus.apportRequis, 165000);   // un prêt ≤ 0 est ignoré (prêts actifs : montant > 0)
  // 8 emprunt supérieur au coût total : apport brut négatif, plafonné à 0 pour l'affectation, alertes existantes inchangées
  const sur = dec(bienAvecApport(-20000)); assert.equal(sur.apportRequisBrut, -20000); assert.equal(sur.apportRequis, 0); assert.deepEqual(quatre(sur), [0, 0, 0, 0]); assert.equal(sur.apportNonAffecte, 0);
  // 9 plusieurs prêts : les frais bancaires de TOUS les prêts actifs sont servis en premier
  const multi = dec(bien({ prets: [pret("100000", "600", "400", "p1"), pret("60000", "900", "1100", "p2"), pret("0", "999", "999", "p3")] }));   // frais 3 000 ; emprunts 160 000 ; apport 8 000
  assert.equal(multi.fraisBancaires, 3000); assert.equal(multi.apportRequis, 8000); assert.deepEqual(quatre(multi), [3000, 5000, 0, 8000]);
  // 10 frais bancaires nuls : la priorité 1 est à 0, tout l'apport va aux frais d'acquisition puis à l'investissement
  const sansFrais = dec(bien({ prets: [pret("150000", "0", "0")] })); assert.equal(sansFrais.fraisBancaires, 0); assert.deepEqual(quatre(sansFrais), [0, 15000, 0, 15000]);
  const sansFrais2 = dec(bien({ prets: [pret("100000", "", "")] })); assert.deepEqual(quatre(sansFrais2), [0, 15000, 50000, 65000]);
});

test("12.2 — ordre de priorité TOUJOURS respecté et invariants : grille d'apports, de frais et de prix (propriétés vérifiées sur 648 situations)", () => {
  let n = 0;
  for (const prix of ["0", "80000", "150000"]) for (const notaire of ["0", "6000", "12000"]) for (const travaux of ["0", "5000"]) for (const frais of [0, 1500, 4200])
    for (const apport of [0, 1, 1000, 1500, 4200, 5000, 10000, 15000, 20000, 60000, 120000, 200000]) {
      const b = bienAvecApport(apport, { prix, notaire, travaux, frais });
      const d = dec(b), F = d.fraisBancaires, NT = d.fraisAcquisition, P = d.prixFai, A = d.apportRequis;
      // formules du sprint
      const AF = Math.min(A, F), S1 = Math.max(A - AF, 0), AA = Math.min(S1, NT), S2 = Math.max(S1 - AA, 0), AI = Math.min(S2, P), AN = Math.max(S2 - AI, 0);
      assert.deepEqual([d.apportFraisBancaires, d.apportFraisAcquisition, d.apportInvestissement, d.apportNonAffecte], [AF, AA, AI, AN]);
      // priorité : un poste n'est servi que si les précédents sont intégralement couverts
      if (d.apportFraisAcquisition > 0) assert.equal(d.apportFraisBancaires, F);
      if (d.apportInvestissement > 0) assert.ok(d.apportFraisBancaires === F && d.apportFraisAcquisition === NT);
      // bornes et cohérence avec l'apport requis
      assert.ok(d.apportFraisBancaires <= F && d.apportFraisAcquisition <= NT && d.apportInvestissement <= P);
      assert.ok(Math.abs(d.totalAffecte + d.apportNonAffecte - A) < 1e-9, "total affecté + non affecté = apport requis");
      assert.equal(d.totalAffecte, d.apportFraisBancaires + d.apportFraisAcquisition + d.apportInvestissement);
      assert.ok(d.apportNonAffecte === 0, "avec des emprunts ≥ 0 : A ≤ F + N + T + P, jamais de solde non affecté");
      // flux comptable de l'An.0 : égal à l'apport à l'investissement tant que les emprunts ne dépassent pas le prix
      assert.ok(Math.abs(d.fluxInvestissement - (A - NT - F)) < 1e-9);
      if (d.fluxInvestissement >= 0) assert.ok(Math.abs(d.fluxInvestissement - d.apportInvestissement) < 1e-9); else assert.equal(d.apportInvestissement, 0);
      n++;
    }
  assert.equal(n, 648);
});

test("Source unique — decompositionApport est lue par detailInvestissementAn0, apportInvestissement, computeSimulation (An.0) et l'écran ; plus de déduction séparée des frais d'agence", () => {
  const b = bienAvecApport(10000);
  const d = dec(b), v = detailInvestissementAn0(b);
  assert.deepEqual(v, { fraisNotaire: 10000, travaux: 5000, chargesExploitation: 15000, fraisBancaires: 3000, apport: 10000, brut: 10000, investissement: d.fluxInvestissement });
  assert.equal(apportInvestissement(b, true), d.fluxInvestissement); assert.equal(apportInvestissement(b, false), d.fluxInvestissement);
  assert.equal(d.fluxInvestissement, 10000 - 15000 - 3000);
  const r0 = computeSimulation(b, { ...SIM, duree_projection: 3 }, { ...HYP })[0];
  assert.equal(r0.investissement, d.fluxInvestissement); assert.equal(r0.charges_exploit, d.fraisAcquisition); assert.equal(r0.frais_banc, d.fraisBancaires);
  assert.ok(jsx.includes("const dec=decompositionApport(bien);") && !jsx.includes("detailInvestissementAn0"), "l'écran lit la source unique");
  const apportSrc = readFileSync(join(dir, "..", "apport.js"), "utf8");
  assert.doesNotMatch(apportSrc.replace(/\/\/.*$/gm, ""), /frais_agence|fraisAgence|valeur_mobilier/, "ni agence ni mobilier dans le calcul de l'apport");
});

test("12.4 — indépendance agence / mobilier : projection ET rétrospectif, apport, affectation, valeur d'origine, VNC, impôt de revente, plus-value strictement identiques", () => {
  for (const nom of ["taux_positif_adi", "deux_prets_positifs", "taux_zero_adi", "positif_plus_zero"]) {
    const base = clone(SCENARIOS[nom]);
    const avec = { ...clone(base), frais_agence: "9500", valeur_mobilier: "6000" };
    const sim = (b) => computeSimulation(clone(b), { ...SIM }, { ...HYP });
    const ret = (b) => computeAllYears(clone(b), clone(ANNEES), { ...HYP });
    assert.equal(JSON.stringify(sim(avec)), JSON.stringify(sim(base)), `projection ${nom}`);
    assert.equal(JSON.stringify(ret(avec)), JSON.stringify(ret(base)), `rétrospectif ${nom}`);
    assert.deepEqual(dec(avec), dec(base), `décomposition ${nom}`);
    assert.deepEqual(detailApport(avec), detailApport(base));
    assert.equal(valeurOrigineImmobilisee(avec), valeurOrigineImmobilisee(base));
    for (const projection of [true, false]) {
      const res = projection ? sim(avec) : ret(avec), res0 = projection ? sim(base) : ret(base);
      const bareme = baremeISRevente(HYP, projection ? SIM : null);
      const cumul = (r) => r.reduce((m, x) => m + (x.annee > 0 ? x.dotation_amort : 0), 0);
      const fis = (r, b) => r.map((x) => fiscaliteRevente(x, valeurOrigineImmobilisee(b), cumul(r.filter((y) => y.annee <= x.annee)), bareme));
      assert.deepEqual(fis(res, avec), fis(res0, base));
      assert.deepEqual(calculerTableauxPlusValue(res, apportInvestissement(avec, projection)), calculerTableauxPlusValue(res0, apportInvestissement(base, projection)));
    }
  }
});

test("Valeur d'origine immobilisée, VNC, plus-value : prix d'achat FAI seul (mobilier non ajouté) ; plus-value latente = valeur vénale − prix FAI", () => {
  assert.equal(valeurOrigineImmobilisee({ prix_achat: "200000", valeur_mobilier: "10000", frais_agence: "8000" }), 200000);
  const f = fiscaliteRevente({ valeur_venale: 250000 }, valeurOrigineImmobilisee({ prix_achat: "200000", valeur_mobilier: "10000" }), 30000, { taux: 0.15, seuil: 42500 });
  assert.equal(f.vnc, 170000); assert.equal(f.resultatExceptionnel, 80000);
  assert.equal(f.impot, 42500 * 0.15 + (80000 - 42500) * 0.25);
  const r = computeSimulation(bien({ prix_achat: "200000", valeur_venale_acquisition: "230000" }), { ...SIM, duree_projection: 2 }, { ...HYP });
  assert.equal(r[0].plus_value_latente, 30000);
  // VNC interne du TRI (prix FAI − amortissements cumulés) cohérente avec la valeur d'origine immobilisée : même base
  const withMob = computeSimulation(bien({ prix_achat: "200000", valeur_mobilier: "9000", valeur_venale_acquisition: "230000" }), { ...SIM, duree_projection: 2 }, { ...HYP });
  assert.equal(JSON.stringify(withMob), JSON.stringify(r));
});

test("12.5 — Projection et Rétrospectif : An.0 identique (charges, résultat financier, CAF, CAF cumulée, flux), apport et décomposition communs", () => {
  for (const nom of ["taux_positif_adi", "deux_prets_positifs", "positif_plus_zero"]) {
    const b = { ...clone(SCENARIOS[nom]), frais_agence: "8000", valeur_mobilier: "5000" }, d = dec(b);
    const p0 = computeSimulation(clone(b), { ...SIM }, { ...HYP })[0], r0 = computeAllYears(clone(b), clone(ANNEES), { ...HYP })[0];
    assert.equal(p0.charges_exploit, d.fraisAcquisition); assert.equal(r0.charges_exploit, d.fraisAcquisition);
    assert.equal(p0.resultat_financier, -d.fraisBancaires); assert.equal(r0.resultat_financier, -d.fraisBancaires);
    assert.equal(p0.rcai, -(d.fraisAcquisition + d.fraisBancaires)); assert.equal(r0.rcai, p0.rcai);
    assert.equal(p0.caf, r0.caf); assert.equal(p0.cafCumul, r0.caf);
    assert.equal(p0.ftdi, -d.apportRequis); assert.equal(r0.ftdi, -d.apportRequis); assert.equal(p0.ftdi, r0.ftdi);
    assert.equal(p0.frais_banc, d.fraisBancaires); assert.equal(r0.frais_banc, d.fraisBancaires);
    assert.equal(p0.capital_rembourse, d.montantEmprunte); assert.equal(r0.capital_rembourse, d.montantEmprunte);
    assert.equal(p0.ftdi, p0.caf - d.fluxInvestissement, "identité An.0 : aucun double comptage (le flux d'investissement n'est pas recompté dans la CAF)");
    assert.equal(apportInvestissement(b, true), apportInvestissement(b, false), "plus d'asymétrie Projection / Rétrospectif");
  }
});

test("An.0 — l'affectation pédagogique n'ajoute rien au compte de résultat, à la CAF ni aux flux : CAF An.0 = −(notaire + travaux + frais bancaires) quel que soit l'apport", () => {
  for (const apport of [0, 2000, 10000, 18000, 48000]) {
    const b = bienAvecApport(apport), p0 = computeSimulation(b, { ...SIM, duree_projection: 2 }, { ...HYP })[0];
    assert.equal(p0.caf, -(15000 + 3000)); assert.equal(p0.cafCumul, p0.caf); assert.equal(p0.ftdi, -apport === 0 ? 0 : -apport);
    assert.equal(p0.ftdi, p0.caf - p0.investissement);
  }
  // financement supérieur au prix (cas courant « 110 % ») : l'affectation plafonne l'investissement à 0 ; le flux comptable reste algébrique (sans double comptage)
  const b = bien({ prets: [pret("165000", "3000", "0")] }), d = dec(b);
  assert.equal(d.apportRequis, 3000); assert.deepEqual(quatre(d), [3000, 0, 0, 3000]);
  assert.equal(d.fluxInvestissement, 3000 - 15000 - 3000);
  const p0 = computeSimulation(b, { ...SIM, duree_projection: 2 }, { ...HYP })[0]; assert.equal(p0.ftdi, p0.caf - p0.investissement);
});

test("Persistance — aucune clé ajoutée aux études : frais d'agence et mobilier restent saisissables et sauvegardés ; pas de nouvelle donnée de scénario", () => {
  assert.ok(jsx.includes('valeur_mobilier:"",frais_agence:""'), "champs conservés dans le modèle d'étude");
  const b = bien({ frais_agence: "7000", valeur_mobilier: "4000", prets: [pret("100000", "1000", "500")] });
  const aller = JSON.parse(JSON.stringify(b));
  assert.deepEqual(dec(aller), dec(b));
  assert.deepEqual(Object.keys(aller).sort(), Object.keys(b).sort());
  assert.ok(jsx.includes('<Input value={bien.frais_agence} onChange={set("frais_agence")}') && jsx.includes('<Input value={bien.valeur_mobilier} onChange={set("valeur_mobilier")}'), "les deux champs restent renseignables");
});

const lab = (k) => { const m = jsx.match(new RegExp(`"${k.replace(/\./g, "\\.")}":\\s*\\{\\s*fr:"((?:[^"\\\\]|\\\\.)*)",\\s*en:"((?:[^"\\\\]|\\\\.)*)"`)); assert.ok(m, k); return { fr: m[1].replace(/\\'/g, "'"), en: m[2].replace(/\\'/g, "'") }; };

test("Harmonisation — les dix libellés cibles et les deux textes d'aide exacts du sprint ; FR et EN renseignés", () => {
  const attendus = {
    "tabbien.label_prix_achat": "Prix d'achat (FAI)", "tabbien.label_frais_agence": "Frais d'agence", "tabbien.label_mobilier": "Prix du mobilier", "tabbien.label_frais_notaire": "Frais de notaire",
    "tabbien.label_cout_total": "Coût d'acquisition", "tabbien.label_total_emprunte": "Montant total emprunté", "tabbien.label_apport": "Apport en fonds propres requis",
    "pret.label_adi": "Taux d'assurance emprunteur", "pret.label_mensualite_adi": "Mensualité de crédit, assurance comprise", "pret.label_teg": "Taux effectif estimé du financement",
  };
  for (const [k, v] of Object.entries(attendus)) { assert.equal(lab(k).fr, v, k); assert.ok(lab(k).en.length > 0, k + " EN"); }
  assert.equal(lab("tabbien.hint_frais_agence").fr, "Information indicative. Les frais d'agence sont déjà compris dans le prix d'achat FAI et n'ont aucun impact supplémentaire sur les calculs.");
  assert.equal(lab("tabbien.hint_mobilier").fr, "Information indicative. Le mobilier est considéré comme déjà compris dans le prix d'achat FAI et n'a aucun impact supplémentaire sur les calculs.");
  for (const k of ["tabbien.hint_cout_total", "tabbien.hint_charges_exploitation", "tabbien.apport_formule", "guide.bien.step2_desc", "pv.warn_text_mid", "gloss.vnc.formule"]) {
    assert.doesNotMatch(lab(k).fr, /prix net vendeur|\+ frais d'agence|frais d'agence \(hors|\+ mobilier|valeur du mobilier\)/i, `${k} : plus aucune addition d'agence / mobilier`);
    assert.doesNotMatch(lab(k).en, /net seller price|\+ agency fees|\+ furniture/i, `${k} EN`);
  }
  assert.doesNotMatch(lab("tabbien.hint_cout_total").fr, /agence|mobilier/i);
  // termes NON validés pour renommage : inchangés
  assert.equal(lab("tabbien.label_frais_bancaires").fr, "Frais bancaires"); assert.equal(lab("pret.label_mensualite").fr, "Mensualité hors ADI"); assert.equal(lab("tabbien.section_recap").fr, "Récapitulatif de l'opération");
  assert.equal(lab("tabbien.label_travaux").fr, "Travaux à l'acquisition"); assert.equal(lab("tabbien.label_valeur_venale").fr.length > 0, true);
});

test("Synthèse — bloc d'affectation : quatre lignes dans l'ordre, montants affectés lus dans decompositionApport, trois postes toujours visibles (même à 0), solde non affecté distinct, aucun calcul React", () => {
  const a = jsx.indexOf('data-testid="bien-affectation"'), z = jsx.indexOf('data-testid="bien-lecture"');
  assert.ok(a > 0 && z > a);
  const bloc = jsx.slice(jsx.lastIndexOf("{aOperation&&(()=>{", a), z);
  const ids = [...bloc.matchAll(/id:"([a-z]+)",\s+l:tl\("tabbien\.syn_affect_[a-z]+"\)/g)].map((m) => m[1]);
  assert.deepEqual(ids, ["bancaires", "acquisition", "investissement"], "ordre strict des trois priorités");
  for (const e of ["dec.apportFraisBancaires", "dec.apportFraisAcquisition", "dec.apportInvestissement", "dec.totalAffecte", "dec.apportNonAffecte", "dec.fraisBancaires", "dec.fraisAcquisition", "dec.prixFai"]) assert.ok(bloc.includes(e), e);
  assert.doesNotMatch(bloc, /Math\.(min|max)|\.reduce\(|parseNum\(/, "aucune répartition recalculée dans le composant");
  assert.ok(bloc.includes('data-testid={`bien-affectation-${x.id}`}') && !/x\.v>0&&<div key=\{x\.id\} data-testid/.test(bloc), "les lignes à 0 ne sont pas masquées (seule la barre ignore les segments nuls)");
  assert.ok(bloc.includes("dec.apportNonAffecte>0&&"), "solde non affecté : ligne distincte, uniquement s'il existe");
  assert.equal(lab("tabbien.syn_affect_bancaires").fr, "Apport aux frais bancaires");
  assert.equal(lab("tabbien.syn_affect_acquisition").fr, "Apport aux frais liés à l'acquisition");
  assert.equal(lab("tabbien.syn_affect_investissement").fr, "Apport à l'investissement (prix d'achat FAI)");
  assert.equal(lab("tabbien.syn_affect_total").fr, "Total de l'apport personnel affecté");
  for (const k of ["tabbien.syn_affect_title", "tabbien.syn_affect_sub", "tabbien.syn_affect_non_affecte", "tabbien.syn_affect_sur", "tabbien.syn_affect_acquisition_sub"]) assert.ok(lab(k).fr.length > 0 && lab(k).en.length > 0, k);
  // Sprint 41 conservé : les quatre indicateurs, le bloc de lecture, la bascule et le Détail
  assert.deepEqual([...jsx.slice(jsx.indexOf('vue==="synthese"&&'), jsx.indexOf('vue==="detail"&&')).matchAll(/data-testid="bien-kpi-([a-z]+)"/g)].map((m) => m[1]), ["cout", "apport", "emprunte", "mensualite"]);   // ADAPTATION JUSTIFIÉE (Sprint 45) : bloc de financement — l'apport (rose, à gauche de la barre) précède le capital emprunté
});
