// ─── APPLICATION · collection ───────────────────────────────────────────────
// Sprint R-002.C. Opérations "save / delete / reset" isolées proprement,
// telles que demandées par le sprint — au niveau de la collection en
// mémoire (équivalent de l'état `biens[]` de Return-v3_57.jsx), PAS au
// niveau du stockage : ces fonctions ne touchent jamais localStorage
// (interdit à l'Application par ce sprint). La persistance réelle reste
// Infrastructure (R-002.D) ; un futur Repository peut lire l'existant,
// appeler ces fonctions pures, puis écrire le résultat.
//
// Fonctionne indifféremment sur des entrées legacy (bienEntry) ou des
// Études du Domain, tant qu'elles exposent un champ `id` — ces fonctions
// n'inspectent rien d'autre.

export function addToCollection(collection, entry) {
  return [...collection, entry];
}

export function replaceInCollection(collection, id, entry) {
  return collection.map((e) => (e.id === id ? entry : e));
}

export function removeFromCollection(collection, id) {
  return collection.filter((e) => e.id !== id);
}

export function resetCollection() {
  return [];
}
