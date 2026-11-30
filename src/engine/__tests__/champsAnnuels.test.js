import { test } from "node:test";
import assert from "node:assert/strict";
import { computeAllYears } from "../computeAllYears.js";
import { CHAMPS_ANNUELS_RETROSPECTIFS } from "../../domain/periode.js";

// R-002.N2 — Verrou : chacun des champs annuels figés est réellement lu par
// computeAllYears (modifier sa valeur modifie le résultat de l'année).

const bien = { prix_achat: "185000", frais_notaire: "14800", travaux_acquisition: "0", annee_achat: "2022", annee_exploitation: "2022", prets: [] };
const hyp = { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 };
const base = Object.fromEntries(CHAMPS_ANNUELS_RETROSPECTIFS.map((k) => [k, ""]));
base.loyers_hc = "10000";

for (const champ of CHAMPS_ANNUELS_RETROSPECTIFS) {
  test(`computeAllYears lit le champ annuel « ${champ} »`, () => {
    const sans = computeAllYears(bien, { 1: { ...base } }, hyp);
    const avec = computeAllYears(bien, { 1: { ...base, [champ]: champ === "loyers_hc" ? "20000" : "3000" } }, hyp);
    assert.notDeepEqual(avec[1], sans[1]);
  });
}
