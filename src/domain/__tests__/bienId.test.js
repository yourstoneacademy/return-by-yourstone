import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createBien, createInvestissement, createEtude, validateEtude, isBienIdValide, MODES } from "../index.js";
import { etudeFromLegacyBienEntry, legacyBienEntryFromEtude, legacyBienIdFromEntryId, LEGACY_BIEN_ID_PREFIX } from "../adapters/legacyReturnAdapter.js";

// Sprint 11 — Identité canonique du bien : Bien.id ≠ Etude.id.

const gele = (o) => { Object.values(o).forEach((v) => { if (v && typeof v === "object") gele(v); }); return Object.freeze(o); };
const legacy = (id, bien = {}, extra = {}) => ({ id, mode: "analyse", bien: { nom: "T3", adresse: "12 rue X", type_bien: "T3", surface: "62", prix_achat: "160000", prets: [], ...bien }, annees: { 1: { loyers_hc: "9600" } }, hypotheses: { taux_actualisation: 4 }, createdAt: "2024-01-01T00:00:00.000Z", ...extra });

// ─── 1 à 3. Contrat Domain ──────────────────────────────────────────────────
test("TEST 1 — createBien() accepte et conserve un id ; le contrat reste { id, nom, adresse, type, surface } (rien d'autre)", () => {
  const b = createBien({ id: "bien-abc123", nom: "T3", adresse: "12 rue X", type: "T3", surface: "62" });
  assert.deepEqual(b, { id: "bien-abc123", nom: "T3", adresse: "12 rue X", type: "T3", surface: "62" });
  assert.deepEqual(Object.keys(createBien()).sort(), ["adresse", "id", "nom", "surface", "type"]);
  assert.strictEqual(createBien({ id: "x" }).id, "x");
  assert.strictEqual(createBien().id, "", "le Domain ne génère aucun identifiant");
});

test("TEST 2 — createInvestissement() conserve bien.id", () => {
  assert.equal(createInvestissement({ bien: { id: "bien-abc123", nom: "T3" } }).bien.id, "bien-abc123");
});

test("TEST 3 — createEtude() conserve investissement.bien.id, distinct de Etude.id", () => {
  const e = createEtude({ id: "etude-projection-1", mode: MODES.PROJECTION, investissement: { bien: { id: "bien-abc123" } } });
  assert.equal(e.investissement.bien.id, "bien-abc123");
  assert.equal(e.id, "etude-projection-1");
  assert.notEqual(e.id, e.investissement.bien.id);
});

test("validation — une Étude sans Bien.id valide est signalée ; id de type chaîne non vide ou nombre fini accepté", () => {
  const sans = createEtude({ id: "e1", mode: MODES.RETROSPECTIVE });
  assert.ok(validateEtude(sans).includes("investissement.bien.id manquant"));
  for (const bad of ["", "   ", null, undefined, {}, [], NaN, Infinity, true]) assert.ok(!isBienIdValide(bad), String(bad));
  for (const ok of ["bien-1", " x ", 7, 0]) assert.ok(isBienIdValide(ok), String(ok));
  assert.deepEqual(validateEtude(createEtude({ id: "e2", mode: MODES.RETROSPECTIVE, investissement: { bien: { id: "b" } } })), []);
  // aucune validation excessive des autres champs du Bien
  assert.deepEqual(validateEtude(createEtude({ id: "e3", mode: MODES.PROJECTION, investissement: { bien: { id: "b", nom: "", adresse: "", surface: "" } } })), []);
});

// ─── 9 à 12. Adaptateur legacy ──────────────────────────────────────────────
test("TEST 9 — legacy → Domain : un bien.id existant valide est conservé EXACTEMENT (jamais remplacé)", () => {
  for (const id of ["bien-xyz", "  espace  ", 42, "bien-legacy-autre"]) {
    const e = etudeFromLegacyBienEntry(legacy("A", { id }));
    assert.strictEqual(e.investissement.bien.id, id, String(id));
  }
  assert.strictEqual(etudeFromLegacyBienEntry(legacy("A", { id: "A" })).investissement.bien.id, "A", "même un id égal à l'id legacy est conservé tel quel");
});

test("TEST 10 — legacy sans bien.id (ou invalide) : identifiant stable dérivé de l'identité legacy, distinct de Etude.id", () => {
  for (const bad of [undefined, "", "  ", null, {}, NaN]) {
    const e = etudeFromLegacyBienEntry(legacy("A1", { id: bad }));
    assert.strictEqual(e.investissement.bien.id, "bien-legacy-A1", String(bad));
    assert.notEqual(e.investissement.bien.id, e.id);
  }
  assert.equal(legacyBienIdFromEntryId("zz"), `${LEGACY_BIEN_ID_PREFIX}zz`);
});

test("TEST 11 — deux lectures successives de la même entrée legacy : même Bien.id (aucune régénération)", () => {
  const entry = legacy("A1");
  const ids = Array.from({ length: 50 }, () => etudeFromLegacyBienEntry(entry).investissement.bien.id);
  assert.equal(new Set(ids).size, 1);
  assert.equal(ids[0], etudeFromLegacyBienEntry(JSON.parse(JSON.stringify(entry))).investissement.bien.id, "même résultat sur une copie");
});

test("TEST 12 — Domain → legacy : bien.id est réécrit dans entry.bien.id ; un id existant n'est jamais remplacé par un id dérivé", () => {
  const avec = legacyBienEntryFromEtude(etudeFromLegacyBienEntry(legacy("A", { id: "bien-xyz" })));
  assert.strictEqual(avec.bien.id, "bien-xyz");
  const sans = legacyBienEntryFromEtude(etudeFromLegacyBienEntry(legacy("A")));
  assert.strictEqual(sans.bien.id, "bien-legacy-A");
  // un Domain sans id valide n'écrit pas la clé (ne peut pas écraser un id stocké)
  const sansId = legacyBienEntryFromEtude(createEtude({ id: "E", mode: MODES.RETROSPECTIVE }));
  assert.ok(!("id" in sansId.bien));
});

test("TEST 14 — une ancienne entrée sans bien.id ne perd AUCUNE autre donnée (bien, annees, hypotheses, createdAt, copie brute)", () => {
  const entry = legacy("A", {}, { champ_inconnu: { a: 1 }, annees: { 1: { loyers_hc: "9600", champ_annuel_inconnu: "x" }, 3: { loyers_hc: "10000" } } });
  const e = etudeFromLegacyBienEntry(entry);
  const back = legacyBienEntryFromEtude(e);
  // Chaque champ d'origine de bien est conservé à l'identique (l'adaptateur complète seulement des
  // défauts pour les champs absents, comme avant le Sprint 11) ; seul id est ajouté.
  for (const [k, v] of Object.entries(entry.bien)) assert.deepEqual(back.bien[k], v, `bien.${k}`);
  assert.equal(back.bien.id, "bien-legacy-A");
  assert.deepEqual(back.annees, entry.annees);
  for (const [k, v] of Object.entries(entry.hypotheses)) assert.deepEqual(back.hypotheses[k], v, `hypotheses.${k}`);
  assert.equal(back.createdAt, entry.createdAt);
  assert.deepEqual(e.metadata._legacy, entry, "copie brute intacte, bien.id non injecté dans la copie source");
  assert.ok(!("id" in e.metadata._legacy.bien));
});

test("TEST 15 — deux anciennes entrées legacy distinctes ne sont JAMAIS fusionnées, même avec même nom / adresse / prix / surface", () => {
  const a = legacy("A", { nom: "Même", adresse: "Même rue", prix_achat: "100", surface: "50" });
  const b = legacy("B", { nom: "Même", adresse: "Même rue", prix_achat: "100", surface: "50" });
  const ea = etudeFromLegacyBienEntry(a), eb = etudeFromLegacyBienEntry(b);
  assert.notEqual(ea.investissement.bien.id, eb.investissement.bien.id);
  assert.deepEqual([ea.investissement.bien.id, eb.investissement.bien.id], ["bien-legacy-A", "bien-legacy-B"]);
  assert.notEqual(ea.id, eb.id);
});

test("Domain — aucune mutation de l'entrée legacy ni de l'Étude (objets gelés)", () => {
  const entry = gele(legacy("A"));
  const e = etudeFromLegacyBienEntry(entry);
  assert.doesNotThrow(() => legacyBienEntryFromEtude(gele(e)));
  assert.ok(!("id" in entry.bien));
});

// ─── Architecture ───────────────────────────────────────────────────────────
const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const code = (f) => readFileSync(join(racine, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

test("architecture — le Domain ne génère aucun identifiant (ni Math.random, ni Date.now, ni crypto) pour le bien ; pas de logique legacy hors adaptateur", () => {
  assert.doesNotMatch(code("bien.js"), /Math\.random|Date\.now|crypto|localStorage|react/i);
  assert.doesNotMatch(code("etude.js"), /bien-legacy|LEGACY_BIEN/);
  assert.match(code("adapters/legacyReturnAdapter.js"), /bien-legacy-/);
  const sources = ["bien.js", "etude.js", "investissement.js", "adapters/legacyReturnAdapter.js"].map(code).join("\n");
  assert.doesNotMatch(sources, /from\s+["'][^"']*(engine|application|persistence|ui)\//);
  assert.doesNotMatch(sources, /supabase/i);
});
