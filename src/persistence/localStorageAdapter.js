// ─── PERSISTENCE · localStorageAdapter ──────────────────────────────────────
// Sprint R-002.D §6. Encapsule les détails du stockage local : clés,
// sérialisation JSON, absence de données, erreurs de lecture/écriture.
//
// Le backend de stockage est INJECTÉ (paramètre `storage`), jamais lu
// directement sur `window`/`document` à l'intérieur de ce module — c'est ce
// qui permet aux Repository qui l'utilisent d'être testés indépendamment de
// React/du navigateur (§13, §15 : "Repository : aucun import React/UI").
// En production, l'appelant (composition root / futur R-002.E) passera
// `window.localStorage` ; les tests passent `createInMemoryStorage()`.
//
// Comportement legacy préservé (cf. useLocalStorage, Return-v3_57.jsx
// lignes ~1767-1798) : toute erreur de lecture/écriture est absorbée
// (try/catch), jamais propagée à l'appelant — un backend de stockage
// indisponible ne doit pas faire planter l'application.

export function createLocalStorageAdapter(storage) {
  const backend = storage || (typeof globalThis !== "undefined" ? globalThis.localStorage : undefined);
  if (!backend) {
    throw new Error(
      "createLocalStorageAdapter: aucun backend de stockage fourni et aucun localStorage global disponible."
    );
  }

  return {
    getRaw(key) {
      try { return backend.getItem(key); } catch { return null; }
    },
    setRaw(key, value) {
      try { backend.setItem(key, value); return true; } catch { return false; }
    },
    removeRaw(key) {
      try { backend.removeItem(key); return true; } catch { return false; }
    },
    // getJSON — désérialise ; retourne `fallback` si la clé est absente OU
    // si le contenu est corrompu (JSON invalide) — jamais d'exception.
    getJSON(key, fallback = null) {
      try {
        const raw = backend.getItem(key);
        if (raw === null || raw === undefined) return fallback;
        return JSON.parse(raw);
      } catch { return fallback; }
    },
    setJSON(key, value) {
      try { backend.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
    },
  };
}

// createInMemoryStorage — implémente la même interface que Web Storage
// (getItem/setItem/removeItem) sans dépendre du navigateur. Utilisée par
// les tests (§13 : "tests indépendants de React"), et utilisable comme
// repli explicite en environnement sans localStorage.
export function createInMemoryStorage(seed) {
  const map = new Map(seed ? Object.entries(seed) : []);
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}
