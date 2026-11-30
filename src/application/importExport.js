// ─── APPLICATION · importExport ─────────────────────────────────────────────
// Sprint R-002.D §10. Reproduit EXACTEMENT le contrat JSON public existant
// (Return-v3_57.jsx, handleExport / handleExportBien / handleImport,
// lignes ~8646-8672). Aucune modification volontaire du format.
//
// Opère intentionnellement sur la forme legacy brute (pas sur des Étude
// Domain systématiquement validées) : l'import actuel de Return-v3_57.jsx
// ne valide que `Array.isArray(data.biens)`, jamais chaque entrée
// individuellement — reproduire cette tolérance existante nécessite de ne
// pas forcer une conversion Domain sur chaque entrée importée (voir
// EtudeRepository.listRaw/replaceAllRaw). Décision technique documentée
// dans le rapport R-002.D plutôt que silencieusement choisie.

import { toLegacyEntry } from "./loadEtude.js";

// buildExportPayload — équivalent de handleExport (portefeuille complet).
export function buildExportPayload({ profil, etudes, appVersion }) {
  return {
    profil,
    biens: etudes.map(toLegacyEntry),
    exportedAt: new Date().toISOString(),
    version: appVersion,
  };
}

// buildSingleEtudeExportPayload — équivalent de handleExportBien.
export function buildSingleEtudeExportPayload({ profil, etude, appVersion }) {
  return buildExportPayload({ profil, etudes: [etude], appVersion });
}

// parseImportPayload — même contrôle de forme que handleImport legacy :
// rejet uniquement si `data.biens` n'est pas un tableau. Comportement
// préservé à l'identique (pas de validation par entrée ajoutée ici).
export function parseImportPayload(data) {
  if (!data || typeof data !== "object" || !Array.isArray(data.biens)) {
    return { ok: false, msg: "Format invalide." };
  }
  return { ok: true, biens: data.biens, profil: data.profil };
}

// mergeImportedBiens — reproduit le merge par id de handleImport legacy :
// une entrée importée remplace l'entrée existante de même id ; les autres
// entrées existantes sont conservées telles quelles.
export function mergeImportedBiens(existingRawBiens, importedBiens) {
  const map = Object.fromEntries((existingRawBiens || []).map((b) => [b.id, b]));
  (importedBiens || []).forEach((b) => { map[b.id] = b; });
  return Object.values(map);
}

// shouldImportProfil — reproduit `if(data.profil?.prenom) setProfil(...)`.
export function shouldImportProfil(profil) {
  return Boolean(profil?.prenom);
}
