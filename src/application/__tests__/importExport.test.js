import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildExportPayload,
  buildSingleEtudeExportPayload,
  parseImportPayload,
  mergeImportedBiens,
  shouldImportProfil,
} from "../importExport.js";
import { loadEtudeFromLegacy } from "../loadEtude.js";

const legacyEntry = {
  id: "abc123", mode: "analyse",
  bien: { nom: "T3 Toulouse", adresse: "", surface: "62", type_bien: "T3", annee_achat: "2022", annee_exploitation: "2022", prix_achat: "185000", frais_notaire: "14800", travaux_acquisition: "8000", valeur_venale_acquisition: "190000", valeur_mobilier: "", frais_agence: "", prets: [], duree_amortissement: 25 },
  annees: {}, hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
  createdAt: "2026-01-15T10:00:00.000Z",
};

test("buildExportPayload — même forme que handleExport legacy : {profil, biens, exportedAt, version}", () => {
  const etude = loadEtudeFromLegacy(legacyEntry);
  const payload = buildExportPayload({ profil: { prenom: "Cédric" }, etudes: [etude], appVersion: "3.57" });
  assert.deepEqual(Object.keys(payload).sort(), ["biens", "exportedAt", "profil", "version"]);
  assert.equal(payload.version, "3.57");
  assert.equal(payload.biens.length, 1);
  // Sprint 11 : l'export porte désormais l'identité canonique du bien (id dérivé de l'id legacy
  // pour une entrée qui n'en avait pas) ; tous les autres champs de bien sont strictement identiques.
  assert.deepEqual(payload.biens[0].bien, { ...legacyEntry.bien, id: `bien-legacy-${legacyEntry.id}` });
});

test("buildSingleEtudeExportPayload — biens ne contient qu'une seule entrée", () => {
  const etude = loadEtudeFromLegacy(legacyEntry);
  const payload = buildSingleEtudeExportPayload({ profil: {}, etude, appVersion: "3.57" });
  assert.equal(payload.biens.length, 1);
  assert.equal(payload.biens[0].id, "abc123");
});

test("parseImportPayload — rejette un format sans tableau biens (comportement preservé)", () => {
  assert.deepEqual(parseImportPayload({}), { ok: false, msg: "Format invalide." });
  assert.deepEqual(parseImportPayload(null), { ok: false, msg: "Format invalide." });
  assert.deepEqual(parseImportPayload({ biens: "pas un tableau" }), { ok: false, msg: "Format invalide." });
});

test("parseImportPayload — accepte un export valide", () => {
  const result = parseImportPayload({ biens: [legacyEntry], profil: { prenom: "X" } });
  assert.equal(result.ok, true);
  assert.equal(result.biens.length, 1);
});

test("mergeImportedBiens — une entrée importée écrase l'entrée existante de même id, les autres sont conservées", () => {
  const existing = [{ id: "a", v: 1 }, { id: "b", v: 1 }];
  const imported = [{ id: "a", v: 2 }, { id: "c", v: 1 }];
  const merged = mergeImportedBiens(existing, imported);
  assert.equal(merged.find((e) => e.id === "a").v, 2);
  assert.equal(merged.find((e) => e.id === "b").v, 1);
  assert.equal(merged.find((e) => e.id === "c").v, 1);
  assert.equal(merged.length, 3);
});

test("shouldImportProfil — reproduit `data.profil?.prenom` exactement", () => {
  assert.equal(shouldImportProfil({ prenom: "Ana" }), true);
  assert.equal(shouldImportProfil({ prenom: "" }), false);
  assert.equal(shouldImportProfil({}), false);
  assert.equal(shouldImportProfil(undefined), false);
});

test("round-trip export -> import : une Étude exportée puis réimportée reste identique", () => {
  const etude = loadEtudeFromLegacy(legacyEntry);
  const payload = buildExportPayload({ profil: {}, etudes: [etude], appVersion: "3.57" });
  const parsed = parseImportPayload(payload);
  assert.equal(parsed.ok, true);
  const merged = mergeImportedBiens([], parsed.biens);
  assert.deepEqual(merged[0].bien, { ...legacyEntry.bien, id: `bien-legacy-${legacyEntry.id}` }); // Sprint 11 : id canonique ajouté, reste identique
  assert.deepEqual(merged[0].hypotheses, legacyEntry.hypotheses);
});

test("import d'un fichier invalide (JSON valide mais forme incorrecte) échoue proprement", () => {
  const result = parseImportPayload({ foo: "bar" });
  assert.equal(result.ok, false);
});

test("import avec données partielles/valeurs vides — les champs vides restent vides, pas 0", () => {
  const entryVide = { ...legacyEntry, bien: { ...legacyEntry.bien, valeur_venale_acquisition: "" } };
  const parsed = parseImportPayload({ biens: [entryVide] });
  const merged = mergeImportedBiens([], parsed.biens);
  assert.equal(merged[0].bien.valeur_venale_acquisition, "");
});

test("import avec champs inconnus — conservés tels quels (pas de validation par entrée, comportement legacy préservé)", () => {
  const entryAvecExtra = { ...legacyEntry, champ_futur: "valeur" };
  const parsed = parseImportPayload({ biens: [entryAvecExtra] });
  const merged = mergeImportedBiens([], parsed.biens);
  assert.equal(merged[0].champ_futur, "valeur");
});
