import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  createAcquisition, createInvestissement, createEtude, createPeriode, MODES,
  CHAMPS_ANNUELS, POSTES_CHARGES_COURANTES, MATRICE_CANONIQUE_CHAMPS_ANNUELS, CHAMPS_ANNUELS_RETROSPECTIFS,
} from "../index.js";
import {
  etudeFromLegacyBienEntry, legacyBienEntryFromEtude,
} from "../adapters/legacyReturnAdapter.js";
import { donneesFromLegacy, donneesToLegacy, donneesVueMoteur, periodesVueMoteur, CAPITAL_CANONIQUE, CAPITAL_LEGACY } from "../adapters/periodeLegacy.js";
import { bienForEngine } from "../adapters/engineInputs.js";

// Sprint 13 — Model Freeze V2 : contrat annuel commun, capital_rembourse, anneeAchat (source unique).

const gele = (o) => { Object.values(o).forEach((v) => { if (v && typeof v === "object") gele(v); }); return Object.freeze(o); };
const legacy = (id, bien = {}, annees = {}, extra = {}) => ({
  id, mode: "analyse", createdAt: "2024-01-01T00:00:00.000Z",
  bien: { nom: "T3", prix_achat: "160000", annee_achat: "2022", annee_exploitation: "2023", prets: [], ...bien },
  annees, hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 }, ...extra,
});
const CINQ = { charges_copro: "800", assurance_pno: "150", honoraires_gerance: "700", gli: "250", taxe_fonciere: "900" };

// ─── B. Contrat annuel : cinq postes communs ────────────────────────────────
test("TEST 3 — les cinq postes de charges sont déclarés COMMUNS aux deux modes dans le contrat canonique", () => {
  for (const p of POSTES_CHARGES_COURANTES) {
    assert.ok(CHAMPS_ANNUELS.includes(p), `${p} dans le contrat`);
    assert.equal(MATRICE_CANONIQUE_CHAMPS_ANNUELS[p].statut, "COMMUN", p);
  }
});

test("TEST 4 — les cinq postes peuvent exister dans une Periode Projection (même contrat { annee, donnees }) et sont conservés exactement", () => {
  const p = createPeriode({ annee: 3, donnees: { loyers_hc: 7500.5, ...CINQ, travaux: "300", capital_rembourse: 4000, is: 0 } });
  assert.deepEqual(Object.keys(p).sort(), ["annee", "donnees"]);
  for (const [k, v] of Object.entries(CINQ)) assert.strictEqual(p.donnees[k], v, k);
});

test("TEST 5 — les cinq postes existent dans une Periode Rétrospective (observedData issue du legacy) avec leurs valeurs exactes, y compris vides et zéro", () => {
  const e = etudeFromLegacyBienEntry(legacy("R", {}, { 1: { ...CINQ }, 2: { charges_copro: "", assurance_pno: 0, honoraires_gerance: "0", gli: undefined } }));
  const [p1, p2] = e.observedData.periodes;
  for (const [k, v] of Object.entries(CINQ)) assert.strictEqual(p1.donnees[k], v, k);
  assert.strictEqual(p2.donnees.charges_copro, "");
  assert.strictEqual(p2.donnees.assurance_pno, 0);
  assert.strictEqual(p2.donnees.honoraires_gerance, "0");
  assert.ok("gli" in p2.donnees && p2.donnees.gli === undefined);
  assert.ok(!("taxe_fonciere" in p2.donnees), "clé absente ≠ clé undefined");
});

// ─── D. Capital : nom canonique + adaptation legacy ─────────────────────────
test("TEST 10 — le Domaine canonique utilise capital_rembourse : contrat, périodes rétrospectives issues du legacy ; plus aucune trace du nom historique dans le Domain", () => {
  assert.ok(CHAMPS_ANNUELS.includes("capital_rembourse") && !CHAMPS_ANNUELS.includes("capital_rembourse_saisi"));
  const e = etudeFromLegacyBienEntry(legacy("R", {}, { 1: { capital_rembourse_saisi: "7100", loyers_hc: "9600" } }));
  const d = e.observedData.periodes[0].donnees;
  assert.strictEqual(d.capital_rembourse, "7100");
  assert.ok(!("capital_rembourse_saisi" in d));
  const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
  const code = (f) => readFileSync(join(racine, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  for (const f of ["champsAnnuels.js", "observedData.js", "etude.js", "investissement.js", "scenario.js"]) {
    assert.doesNotMatch(code(f), /capital_rembourse_saisi/, `${f} ne doit plus dépendre du nom historique`);
  }
  // seuls l'adaptateur (frontière) et la liste des clés historiques (periode.js) connaissent le nom legacy
  assert.match(code("adapters/periodeLegacy.js"), /capital_rembourse_saisi/);
});

test("TEST 11 — legacy capital_rembourse_saisi correctement adapté : lecture, écriture, aller-retour exact pour \"\", 0, \"0\", undefined, null, négatif, texte, saisie", () => {
  for (const v of ["", 0, "0", undefined, null, "-50", "abc", "7100", 4200.5]) {
    const entry = legacy("R", {}, { 1: { loyers_hc: "9600", capital_rembourse_saisi: v, champ_inconnu: "keep" } });
    const e = etudeFromLegacyBienEntry(entry);
    const d = e.observedData.periodes[0].donnees;
    assert.ok(Object.is(d.capital_rembourse, v), `domaine : ${String(v)}`);
    assert.ok("capital_rembourse" in d);
    const back = legacyBienEntryFromEtude(e);
    assert.ok("capital_rembourse_saisi" in back.annees[1], `legacy réécrit : ${String(v)}`);
    assert.ok(Object.is(back.annees[1].capital_rembourse_saisi, v));
    assert.ok(!("capital_rembourse" in back.annees[1]), "le nom canonique n'est pas écrit côté legacy");
    assert.equal(back.annees[1].champ_inconnu, "keep");
    assert.deepEqual(back.annees[1], entry.annees[1]);
  }
  // clé absente côté legacy : reste absente des deux côtés
  const e = etudeFromLegacyBienEntry(legacy("R", {}, { 1: { loyers_hc: "1" } }));
  assert.ok(!("capital_rembourse" in e.observedData.periodes[0].donnees));
  assert.ok(!("capital_rembourse_saisi" in legacyBienEntryFromEtude(e).annees[1]));
});

test("adaptateur periodeLegacy — fonctions pures : aucune mutation (entrées gelées), champs inconnus conservés, deux clés présentes = aucun écrasement, non-objets inchangés", () => {
  const src = gele({ capital_rembourse_saisi: "7100", is: "", extra: { a: 1 } });
  const can = donneesFromLegacy(src);
  assert.deepEqual(can, { is: "", extra: { a: 1 }, capital_rembourse: "7100" });
  assert.notEqual(can, src);
  assert.deepEqual(donneesToLegacy(gele(can)), { is: "", extra: { a: 1 }, capital_rembourse_saisi: "7100" });
  const deux = gele({ capital_rembourse_saisi: "A", capital_rembourse: "B" });
  assert.deepEqual(donneesFromLegacy(deux), { capital_rembourse_saisi: "A", capital_rembourse: "B" });
  assert.deepEqual(donneesToLegacy(deux), { capital_rembourse_saisi: "A", capital_rembourse: "B" });
  for (const v of [undefined, null, "x", 3, [1]]) { assert.deepEqual(donneesFromLegacy(v), v); assert.deepEqual(donneesToLegacy(v), v); }
  assert.equal(CAPITAL_CANONIQUE, "capital_rembourse");
  assert.equal(CAPITAL_LEGACY, "capital_rembourse_saisi");
});

test("vue moteur — le moteur (gelé) lit encore capital_rembourse_saisi : vue sans copie, valeurs exactes, propriétés non énumérables conservées, source jamais mutée, même référence si rien à adapter", () => {
  const src = gele({ loyers_hc: "9600", capital_rembourse: 0 });
  Object.defineProperty(Object.create(null), "x", { value: 1 });
  const vue = donneesVueMoteur(src);
  assert.strictEqual(vue.capital_rembourse_saisi, 0);
  assert.strictEqual(vue.loyers_hc, "9600");
  assert.deepEqual(Object.keys(src), ["loyers_hc", "capital_rembourse"], "source intacte");
  const avecNonEnum = { a: 1, capital_rembourse: "" };
  Object.defineProperty(avecNonEnum, "loyers_hc", { value: "20000", enumerable: false });
  assert.strictEqual(donneesVueMoteur(avecNonEnum).loyers_hc, "20000");
  assert.ok(Object.is(donneesVueMoteur({ capital_rembourse: undefined }).capital_rembourse_saisi, undefined));
  const sans = { loyers_hc: "1" };
  assert.strictEqual(donneesVueMoteur(sans), sans);
  const periodes = [{ annee: 1, donnees: sans }];
  assert.strictEqual(periodesVueMoteur(periodes), periodes, "même tableau si aucune période n'a capital_rembourse");
  const adaptees = periodesVueMoteur([{ annee: 1, donnees: sans }, { annee: 2, donnees: src }]);
  assert.strictEqual(adaptees[0].donnees, sans);
  assert.strictEqual(adaptees[1].donnees.capital_rembourse_saisi, 0);
});

// ─── E. Année d'achat : source unique = Trajectoire ─────────────────────────
test("TEST 13 — une seule source canonique pour anneeAchat : Trajectoire ; Acquisition ne la porte plus (factories, merge d'un patch, créations)", () => {
  assert.ok(!("anneeAchat" in createAcquisition()));
  assert.ok(!("anneeAchat" in createAcquisition({ anneeAchat: "2020", prixAchat: "1" })), "une ancienne clé passée en entrée n'est pas recopiée");
  assert.ok(!("anneeAchat" in createInvestissement({ acquisition: { anneeAchat: "2020" } }).acquisition));
  const e = createEtude({ id: "E", mode: MODES.RETROSPECTIVE, trajectoire: { anneeAchat: "2021", anneeExploitation: "2022" }, investissement: { acquisition: { anneeAchat: "1999" } } });
  assert.equal(e.trajectoire.anneeAchat, "2021");
  assert.ok(!("anneeAchat" in e.investissement.acquisition));
  assert.deepEqual(Object.keys(e.investissement.acquisition).sort(), ["fraisAgence", "fraisNotaire", "prixAchat", "travauxAcquisition", "valeurMobilier", "valeurVenaleAcquisition"]);
  const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
  const code = (f) => readFileSync(join(racine, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  assert.doesNotMatch(code("acquisition.js"), /anneeAchat/);
  assert.doesNotMatch(code("adapters/engineInputs.js"), /acquisition\.anneeAchat/);
  assert.doesNotMatch(code("adapters/legacyReturnAdapter.js"), /acquisition\.anneeAchat|anneeAchat:\s*legacyBien\.annee_achat \?\? ""/);
});

test("TEST 14 — legacy bien.annee_achat converti vers Trajectoire.anneeAchat ; réécrit depuis la Trajectoire ; aller-retour sans perte (valeur, absence, texte, nombre)", () => {
  for (const v of ["2022", 2022, "", undefined, null, "abc"]) {
    const entry = legacy("A", { annee_achat: v });
    if (v === undefined) delete entry.bien.annee_achat;
    const e = etudeFromLegacyBienEntry(entry);
    assert.ok(Object.is(e.trajectoire.anneeAchat, v === undefined ? null : v), `Trajectoire : ${String(v)}`);
    assert.ok(!("anneeAchat" in e.investissement.acquisition));
    const back = legacyBienEntryFromEtude(e);
    assert.strictEqual(back.bien.annee_achat, v === undefined || v === null ? "" : v, `legacy réécrit : ${String(v)}`);
  }
  // les autres champs du bien legacy ne sont pas perdus
  const e = etudeFromLegacyBienEntry(legacy("A", { adresse: "1 rue", surface: "40", champ_bien_inconnu: "keep" }));
  assert.equal(e.metadata._legacy.bien.champ_bien_inconnu, "keep");
});

test("TEST 15 — la trajectoire envoyée au moteur reste identique : annee_achat = Trajectoire.anneeAchat, annee_exploitation inchangé, comme avant le Sprint 13", () => {
  for (const [achat, exploitation] of [["2022", "2023"], ["2020", ""], ["", "2025"], [2019, 2019], [undefined, "2024"], ["abc", "2022"]]) {
    const entry = legacy("T", { annee_achat: achat, annee_exploitation: exploitation });
    if (achat === undefined) delete entry.bien.annee_achat;
    const e = etudeFromLegacyBienEntry(entry);
    const moteur = bienForEngine(e);
    // formule d'AVANT le Sprint 13 : trajectoire.anneeAchat ?? acquisition.anneeAchat (acquisition = même valeur legacy ?? "")
    const avant = e.trajectoire.anneeAchat ?? (achat ?? "");
    assert.ok(Object.is(moteur.annee_achat, avant), `annee_achat ${String(achat)}`);
    assert.ok(Object.is(moteur.annee_exploitation, e.trajectoire.anneeExploitation), `annee_exploitation ${String(exploitation)}`);
  }
});

test("architecture — periodeLegacy est pure (pas de React, stockage, moteur, Supabase) et le Domain ne dépend toujours pas du moteur", () => {
  const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
  const code = (f) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  assert.doesNotMatch(code(join(racine, "adapters", "periodeLegacy.js")), /react|localStorage|sessionStorage|supabase|from\s+["'][^"']*(engine|application|persistence|ui)\//i);
  const fichiers = (d) => readdirSync(d).flatMap((e) => { const f = join(d, e); return statSync(f).isDirectory() ? (e === "__tests__" ? [] : fichiers(f)) : f.endsWith(".js") ? [f] : []; });
  for (const f of fichiers(racine)) assert.doesNotMatch(code(f), /from\s+["'][^"']*(engine|application)\//, f);
  assert.ok(CHAMPS_ANNUELS_RETROSPECTIFS.includes("capital_rembourse_saisi"));
});
