import { test } from "node:test";
import assert from "node:assert/strict";
import { createInvestissement } from "../investissement.js";
import { createFinancements } from "../financement.js";
import { createPeriode } from "../periode.js";

test("Investissement sépare Bien / Acquisition / Financements[] / Fiscalité", () => {
  const inv = createInvestissement({
    bien: { nom: "Appartement Toulouse" },
    acquisition: { prixAchat: 200000 },
    financements: [{ montantInitial: 150000 }],
    fiscalite: { dureeAmortissement: 25 },
  });
  assert.ok("bien" in inv);
  assert.ok("acquisition" in inv);
  assert.ok(Array.isArray(inv.financements));
  assert.ok("fiscalite" in inv);
  assert.equal(inv.bien.nom, "Appartement Toulouse");
  assert.equal(inv.acquisition.prixAchat, 200000);
  assert.equal(inv.financements[0].montantInitial, 150000);
});

test("règle métier : plusieurs financements sont possibles", () => {
  const financements = createFinancements([
    { libelle: "Prêt 1", montantInitial: 100000 },
    { libelle: "Prêt 2", montantInitial: 50000 },
  ]);
  assert.equal(financements.length, 2);
  assert.notEqual(financements[0].id, financements[1].id);
});

test("règle métier : capital emprunté ≠ capital remboursé (champs distincts, objets distincts)", () => {
  const financements = createFinancements([{ montantInitial: 100000 }]);
  const periode = createPeriode({ annee: 1, donnees: { capital_rembourse_saisi: 4000 } });
  // Le capital emprunté vit sur le Financement, le capital remboursé sur la
  // Periode observée : jamais le même chemin, jamais le même objet.
  assert.equal(financements[0].montantInitial, 100000);
  assert.equal(periode.donnees.capital_rembourse_saisi, 4000);
  assert.notEqual(financements[0], periode);
});

test("règle métier : donnée manquante ≠ zéro", () => {
  const periode = createPeriode({ annee: 1, donnees: { loyers_hc: "" } });
  assert.equal(periode.donnees.loyers_hc, "");
  assert.notEqual(periode.donnees.loyers_hc, 0);
});

test("Financement par défaut génère un id si absent", () => {
  const [f] = createFinancements([{ libelle: "Sans id" }]);
  assert.ok(typeof f.id === "string" && f.id.length > 0);
});

test("Financement conserve l'id fourni (compat legacy pret.id numérique)", () => {
  const [f] = createFinancements([{ id: 1723456789012, libelle: "Legacy" }]);
  assert.equal(f.id, 1723456789012);
});
