// ─── DOMAIN · Bien ──────────────────────────────────────────────────────────
// Sprint R-002.A — Contrats Domain / Étude.
// Aucune dépendance React, localStorage, Supabase, DOM ou composant UI.
//
// Bien = identité physique du bien immobilier étudié.
// Champs : id (Sprint 11), nom, adresse, type, surface.
//
// Correspondance avec Return-v3_57.jsx (objet `bien` legacy) :
//   nom            <- bien.nom
//   adresse        <- bien.adresse
//   type           <- bien.type_bien
//   surface        <- bien.surface
// (le reste de l'objet `bien` legacy — prix, prêts, fiscalité, années — est
// réparti dans Acquisition / Financement / Fiscalite / Trajectoire, pas ici.)

// Sprint 11 — Identité canonique du bien.
//   Bien.id  = identité DURABLE du bien physique. Peut rester identique entre
//              plusieurs études portant sur le même bien.
//   Etude.id = identité du SNAPSHOT d'analyse (une étude), distincte de Bien.id :
//              Bien.id n'est jamais un alias automatique de Etude.id.
// Le Domain ne génère aucun identifiant (aucune source d'entropie, ni stockage) :
// il accepte et conserve celui qu'on lui fournit. La génération pour une nouvelle
// étude est dans Application (createEtude.js) ; la compatibilité legacy
// (identifiant stable pour une entrée sans bien.id) est dans legacyReturnAdapter.js.
// Un id valide est une chaîne non vide (après trim) ou un nombre fini.
export function isBienIdValide(id) {
  if (typeof id === "string") return id.trim() !== "";
  return typeof id === "number" && Number.isFinite(id);
}

export function createBien({ id = "", nom = "", adresse = "", type = "", surface = "" } = {}) {
  return { id, nom, adresse, type, surface };
}
