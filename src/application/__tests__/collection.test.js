import { test } from "node:test";
import assert from "node:assert/strict";
import { addToCollection, replaceInCollection, removeFromCollection, resetCollection } from "../collection.js";

test("addToCollection — ajoute sans muter l'original", () => {
  const original = [{ id: "a" }];
  const next = addToCollection(original, { id: "b" });
  assert.equal(original.length, 1);
  assert.equal(next.length, 2);
});

test("replaceInCollection — remplace uniquement l'entrée ciblée", () => {
  const original = [{ id: "a", v: 1 }, { id: "b", v: 1 }];
  const next = replaceInCollection(original, "a", { id: "a", v: 2 });
  assert.equal(next.find((e) => e.id === "a").v, 2);
  assert.equal(next.find((e) => e.id === "b").v, 1);
});

test("removeFromCollection — retire uniquement l'entrée ciblée (une étude ne doit pas en écraser une autre)", () => {
  const original = [{ id: "a" }, { id: "b" }];
  const next = removeFromCollection(original, "a");
  assert.deepEqual(next, [{ id: "b" }]);
});

test("resetCollection — retourne une collection vide, sans toucher au stockage (pas de dépendance localStorage ici)", () => {
  assert.deepEqual(resetCollection(), []);
});
