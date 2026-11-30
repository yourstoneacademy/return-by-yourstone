import { test } from "node:test";
import assert from "node:assert/strict";
import { createInMemoryStorage } from "../localStorageAdapter.js";
import { createProfilRepository } from "../profilRepository.js";

test("get() sur stockage vide retourne le profil par défaut", () => {
  const repo = createProfilRepository(createInMemoryStorage());
  const profil = repo.get();
  assert.equal(profil.prenom, "");
  assert.equal(profil.plan, "Gratuit");
  assert.equal(profil.statut, "actif");
});

test("save() puis get() — round trip", () => {
  const repo = createProfilRepository(createInMemoryStorage());
  repo.save({ prenom: "Cédric", nom: "Davezat", email: "c@ysa.fr", photo: "", statut: "actif", plan: "Pro", couleur: "#FF1949", icone: "" });
  const profil = repo.get();
  assert.equal(profil.prenom, "Cédric");
  assert.equal(profil.plan, "Pro");
});

test("get() complète un profil partiel avec les valeurs par défaut (normalizeProfil équivalent)", () => {
  const storage = createInMemoryStorage({ sl_profil_v1: JSON.stringify({ prenom: "Ana" }) });
  const repo = createProfilRepository(storage);
  const profil = repo.get();
  assert.equal(profil.prenom, "Ana");
  assert.equal(profil.plan, "Gratuit"); // complété
  assert.equal(profil.statut, "actif"); // complété
});

test("reset() supprime le profil (retour aux valeurs par défaut au prochain get)", () => {
  const repo = createProfilRepository(createInMemoryStorage());
  repo.save({ prenom: "Cédric" });
  repo.reset();
  assert.equal(repo.get().prenom, "");
});
