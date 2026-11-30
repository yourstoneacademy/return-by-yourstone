// ─── PERSISTENCE · index ─────────────────────────────────────────────────────
// Sprint R-002.D — point d'entrée unique de la couche Persistence.
// Trois Repositories justifiés par des cycles de vie réellement différents
// (§5) : Étude (collection), Profil (singleton), Sélection (pointeur actif).
// Pas d'usine générique de repositories (§3, explicitement interdit).

export { createLocalStorageAdapter, createInMemoryStorage } from "./localStorageAdapter.js";
export { createEtudeRepository } from "./etudeRepository.js";
export { createProfilRepository } from "./profilRepository.js";
export { createSelectionRepository } from "./selectionRepository.js";
