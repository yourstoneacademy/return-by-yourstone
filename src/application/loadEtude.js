// ─── APPLICATION · loadEtude ─────────────────────────────────────────────────
// Sprint R-002.C. Cas d'utilisation : chargement d'une Étude depuis le format
// legacy (élément de `biens[]`), et conversion inverse pour la sauvegarde.
//
// L'Application NE LIT PAS localStorage elle-même (interdit par le sprint) :
// elle reçoit l'entrée déjà lue (par l'UI ou, plus tard, un Repository
// R-002.D) et se contente d'orchestrer le Domain pour la convertir.
//
// Réutilise l'adaptateur Domain existant plutôt que de redéfinir une
// traduction parallèle (consigne explicite du sprint : "ne redéfinis pas
// inutilement les mêmes objets dans Application").

import {
  etudeFromLegacyBienEntry,
  legacyBienEntryFromEtude,
} from "../domain/adapters/legacyReturnAdapter.js";
import { validateEtude } from "../domain/index.js";

export function loadEtudeFromLegacy(legacyEntry) {
  const etude = etudeFromLegacyBienEntry(legacyEntry);
  const errors = validateEtude(etude);
  if (errors.length > 0) {
    throw new Error(`Application.loadEtudeFromLegacy: Étude invalide après chargement — ${errors.join("; ")}`);
  }
  return etude;
}

// toLegacyEntry — prépare une Étude pour la sauvegarde dans le format lu par
// Return-v3_57.jsx. N'écrit rien elle-même (pas d'accès localStorage ici) :
// c'est à l'appelant (UI ou futur Repository) d'effectuer l'écriture.
export function toLegacyEntry(etude) {
  return legacyBienEntryFromEtude(etude);
}
