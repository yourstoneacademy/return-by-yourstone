import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { LIGNES_DETAIL_PATRIMOINE, valeursLignesPatrimoine } from "../plusValueLignes.js";
import { baremeISRevente, fiscaliteRevente, valeurOrigineImmobilisee } from "../../engine/impotRevente.js";

// Sprint 38 — Plus-value : Base taxable, Taux applicable, Réf. prix d'achat = prix d'achat + mobilier. Montants écrits à la main.
const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "Return-v3_57.jsx"), "utf8");

test("ordre : VNC, puis Base taxable, puis Taux applicable", () => {
  const i = LIGNES_DETAIL_PATRIMOINE.indexOf("vnc");
  assert.deepEqual(LIGNES_DETAIL_PATRIMOINE.slice(i, i + 3), ["vnc", "base-taxable", "taux-applicable"]);
});

// ADAPTATION JUSTIFIÉE (Sprint 44) : règle FAI — la référence « prix d'achat » est le prix d'achat FAI seul ; le mobilier (déjà compris dans le prix FAI) n'est plus ajouté
// (avant : 200 000 + 10 000 = 210 000). Même scénario, valeur recalculée : 200 000.
test("Réf. prix d'achat = prix d'achat FAI (mobilier non ajouté), constante An.0…An.N ; « reval » reste sur le prix d'achat", () => {
  const origine = valeurOrigineImmobilisee({ prix_achat: "200000", valeur_mobilier: "10000" });
  assert.equal(origine, 200000);
  assert.equal(valeurOrigineImmobilisee({ prix_achat: "200000" }), origine, "mobilier renseigné ou non : identique");
  for (const annee of [0, 1, 5, 19]) {
    const v = valeursLignesPatrimoine({ annee, crd: 0, valeur_venale: 250000, plus_value_latente: 50000 }, null, { prixAchat: 200000, refPrixAchat: origine, capInit: 0 });
    assert.equal(v.prix, 200000);
    if (annee > 0) assert.equal(v.reval, 50000 / 200000);
  }
});

test("Base taxable = résultat exceptionnel existant ; taux lus de la configuration, 0 % affichable", () => {
  const bareme = baremeISRevente({ taux_is: "15", taux_is_seuil: "42500" }, { taux_is: "0", taux_is_seuil: "30000" });
  assert.equal(bareme.taux, 0);
  assert.equal(bareme.seuil, 30000);
  const f = fiscaliteRevente({ valeur_venale: 250000 }, 210000, 10000, bareme);
  assert.equal(f.resultatExceptionnel, 50000);
  const v = valeursLignesPatrimoine({ annee: 3, crd: 0 }, null, { prixAchat: 1, baseTaxable: f.resultatExceptionnel, tauxApplicable: { taux: 0, haut: 25 } });
  assert.equal(v["base-taxable"], 50000);
  assert.deepEqual(v["taux-applicable"], { taux: 0, haut: 25 });
  assert.equal(valeursLignesPatrimoine({ annee: 1, crd: 0 }, null, { prixAchat: 1 })["taux-applicable"], null);
});

test("câblage UI : aucune valeur de taux codée en dur, source = baremeISRevente / fiscaliteRevente", () => {
  assert.ok(source.includes("baseTaxableParAnnee"));
  assert.ok(source.includes("bareme.taux*100"));
  assert.ok(source.includes("refPrixAchat={origine}"));
  assert.ok(!/taux-applicable[^\n]*"15 ?%"/.test(source));
});
