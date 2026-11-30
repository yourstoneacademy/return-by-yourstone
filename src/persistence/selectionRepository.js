// ─── PERSISTENCE · SelectionRepository ────────────────────────────────────────
// Sprint R-002.D §5. Cycle de vie encore différent : un simple pointeur
// (id de l'Étude actuellement ouverte, ou null), sans structure propre —
// équivalent de `sl_actif_v1` (Return-v3_57.jsx, bienActifId).

import { createLocalStorageAdapter } from "./localStorageAdapter.js";

const KEY = "sl_actif_v1";

export function createSelectionRepository(storage) {
  const adapter = createLocalStorageAdapter(storage);
  return {
    getActiveEtudeId() {
      const v = adapter.getJSON(KEY, null);
      return v ?? null;
    },
    setActiveEtudeId(id) {
      adapter.setJSON(KEY, id ?? null);
    },
    clear() {
      adapter.removeRaw(KEY);
    },
  };
}
