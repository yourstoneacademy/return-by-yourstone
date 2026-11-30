// ─── PERSISTENCE · ProfilRepository ───────────────────────────────────────────
// Sprint R-002.D §5. Cycle de vie réellement différent d'EtudeRepository :
// un singleton (pas une collection), sans identifiant — justifie un
// Repository séparé plutôt qu'une fausse généralisation (§5 : "si plusieurs
// types de données possèdent des cycles de vie réellement différents,
// plusieurs repositories peuvent être créés").
//
// Le Profil n'est pas un concept du Domain R-002.A (Étude/Investissement…) —
// c'est une donnée de compte/identité, hors du modèle métier Return. La
// fusion avec des valeurs par défaut reproduit exactement normalizeProfil()
// (Return-v3_57.jsx, ligne ~1667) : un profil partiel (ancienne version,
// import) est complété, jamais rejeté.

import { createLocalStorageAdapter } from "./localStorageAdapter.js";

const KEY = "sl_profil_v1";

const defaultProfil = () => ({
  prenom: "", nom: "", email: "", photo: "",
  statut: "actif", plan: "Gratuit", couleur: "", icone: "",
});

export function createProfilRepository(storage) {
  const adapter = createLocalStorageAdapter(storage);
  return {
    get() {
      const raw = adapter.getJSON(KEY, null);
      return { ...defaultProfil(), ...(raw || {}) };
    },
    save(profil) {
      adapter.setJSON(KEY, profil);
    },
    reset() {
      adapter.removeRaw(KEY);
    },
  };
}
