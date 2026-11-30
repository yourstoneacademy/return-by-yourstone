import { test } from "node:test";
import assert from "node:assert/strict";
import { createLocalStorageAdapter, createInMemoryStorage } from "../localStorageAdapter.js";

test("createLocalStorageAdapter — lève une erreur explicite sans backend disponible", () => {
  const originalLS = globalThis.localStorage;
  delete globalThis.localStorage;
  try {
    assert.throws(() => createLocalStorageAdapter(), /aucun backend de stockage/);
  } finally {
    if (originalLS !== undefined) globalThis.localStorage = originalLS;
  }
});

test("getJSON — absence de données retourne le fallback", () => {
  const adapter = createLocalStorageAdapter(createInMemoryStorage());
  assert.equal(adapter.getJSON("inconnu", "défaut"), "défaut");
  assert.deepEqual(adapter.getJSON("inconnu2", []), []);
});

test("setJSON puis getJSON — round trip", () => {
  const adapter = createLocalStorageAdapter(createInMemoryStorage());
  adapter.setJSON("k", { a: 1, b: [1, 2, 3] });
  assert.deepEqual(adapter.getJSON("k"), { a: 1, b: [1, 2, 3] });
});

test("getJSON — données corrompues (JSON invalide) retourne le fallback sans lever", () => {
  const storage = createInMemoryStorage({ k: "{not valid json" });
  const adapter = createLocalStorageAdapter(storage);
  assert.deepEqual(adapter.getJSON("k", []), []);
});

test("removeRaw — supprime la clé", () => {
  const adapter = createLocalStorageAdapter(createInMemoryStorage());
  adapter.setJSON("k", 1);
  adapter.removeRaw("k");
  assert.equal(adapter.getJSON("k", null), null);
});

test("setRaw/getRaw/removeRaw — erreurs de backend absorbées, jamais propagées (comportement legacy préservé)", () => {
  const throwingStorage = {
    getItem: () => { throw new Error("quota"); },
    setItem: () => { throw new Error("quota"); },
    removeItem: () => { throw new Error("quota"); },
  };
  const adapter = createLocalStorageAdapter(throwingStorage);
  assert.doesNotThrow(() => adapter.setRaw("k", "v"));
  assert.doesNotThrow(() => adapter.getRaw("k"));
  assert.doesNotThrow(() => adapter.removeRaw("k"));
  assert.equal(adapter.setRaw("k", "v"), false);
  assert.equal(adapter.getRaw("k"), null);
});

test("createInMemoryStorage — accepte un seed initial", () => {
  const storage = createInMemoryStorage({ existing: '{"x":1}' });
  const adapter = createLocalStorageAdapter(storage);
  assert.deepEqual(adapter.getJSON("existing"), { x: 1 });
});

test("persistance entre deux instances d'adapter partageant le même backend", () => {
  const storage = createInMemoryStorage();
  const adapter1 = createLocalStorageAdapter(storage);
  adapter1.setJSON("k", "valeur");
  const adapter2 = createLocalStorageAdapter(storage);
  assert.equal(adapter2.getJSON("k"), "valeur");
});
