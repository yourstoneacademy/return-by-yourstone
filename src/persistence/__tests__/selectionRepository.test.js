import { test } from "node:test";
import assert from "node:assert/strict";
import { createInMemoryStorage } from "../localStorageAdapter.js";
import { createSelectionRepository } from "../selectionRepository.js";

test("getActiveEtudeId() sur stockage vide retourne null", () => {
  const repo = createSelectionRepository(createInMemoryStorage());
  assert.equal(repo.getActiveEtudeId(), null);
});

test("setActiveEtudeId() puis getActiveEtudeId() — round trip", () => {
  const repo = createSelectionRepository(createInMemoryStorage());
  repo.setActiveEtudeId("abc123");
  assert.equal(repo.getActiveEtudeId(), "abc123");
});

test("setActiveEtudeId(null) désélectionne explicitement", () => {
  const repo = createSelectionRepository(createInMemoryStorage());
  repo.setActiveEtudeId("abc123");
  repo.setActiveEtudeId(null);
  assert.equal(repo.getActiveEtudeId(), null);
});

test("clear() retire la sélection", () => {
  const repo = createSelectionRepository(createInMemoryStorage());
  repo.setActiveEtudeId("abc123");
  repo.clear();
  assert.equal(repo.getActiveEtudeId(), null);
});
