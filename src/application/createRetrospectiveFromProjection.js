// ─── APPLICATION · createRetrospectiveFromProjection ────────────────────────
// Sprint 12. Cas d'utilisation : à partir d'une Projection existante, créer le
// SNAPSHOT rétrospectif du même bien.
//
//   Projection (Etude.id = P, Bien.id = B)
//        ↓
//   nouvelle Étude : mode = retrospective, Etude.id = R (nouveau), Bien.id = B (identique)
//        scenario = null · observedData.periodes = [] · investissement copié (indépendant)
//
// Seule relation structurelle entre les deux études : le MÊME Bien.id. Aucun
// projectionId / parentStudyId / lien dynamique : après création, les deux
// études sont des snapshots indépendants.
//
// Etude.id : mécanisme existant — l'identifiant est fourni par l'appelant, comme
// pour createStudy / performCreateStudy / performDuplicateStudy (generateLegacyId
// côté UI wiring). Le use case refuse un id absent, identique à celui de la
// Projection, ou déjà utilisé.
//
// Copié de la Projection (copies indépendantes) : investissement (bien, acquisition,
// financements, fiscalité) + trajectoire (années d'achat et d'exploitation du MÊME bien, lues par
// le moteur) + parametresAnalyse (tauxActualisation, tauxRevalorisation — Sprint 13 : valeurs
// exactes de la Projection). NON copié : scenario, données projetées (periodesProjetees),
// métadonnées legacy (metadata._legacy), createdAt (nouveau).
//
// Pas de React / DOM / localStorage : testable sans navigateur.

import { MODES, isBienIdValide } from "../domain/index.js";
import { createNewEtude } from "./createEtude.js";

const clone = (v) => structuredClone(v);

export function createRetrospectiveFromProjection(etudeRepository, projectionId, newEtudeId) {
  if (!etudeRepository) throw new Error("Application.createRetrospectiveFromProjection: etudeRepository requis mais non injecté.");

  const source = etudeRepository.get(projectionId);
  if (!source) {
    throw new Error(`Application.createRetrospectiveFromProjection: Étude \"${projectionId}\" introuvable.`);
  }
  if (source.mode !== MODES.PROJECTION) {
    throw new Error(`Application.createRetrospectiveFromProjection: l'étude \"${projectionId}\" n'est pas une projection (mode ${source.mode}) : seule une projection peut générer un rétrospectif.`);
  }
  const bienId = source.investissement?.bien?.id;
  if (!isBienIdValide(bienId)) {
    throw new Error(`Application.createRetrospectiveFromProjection: la projection \"${projectionId}\" n'a pas d'identité de bien (Bien.id) valide.`);
  }
  if (typeof newEtudeId !== "string" || newEtudeId.trim() === "") {
    throw new Error("Application.createRetrospectiveFromProjection: un nouvel Etude.id est requis.");
  }
  if (newEtudeId === source.id || etudeRepository.get(newEtudeId)) {
    throw new Error(`Application.createRetrospectiveFromProjection: l'Etude.id \"${newEtudeId}\" est déjà utilisé ; la rétrospective doit recevoir un nouvel Etude.id.`);
  }

  const { bien, acquisition, financements, fiscalite } = clone(source.investissement);
  const etude = createNewEtude({
    id: newEtudeId,
    mode: MODES.RETROSPECTIVE,
    metadata: { createdAt: new Date().toISOString() },
    investissement: { bien, acquisition, financements, fiscalite },
    trajectoire: clone(source.trajectoire),
    parametresAnalyse: clone(source.parametresAnalyse),
    // scenario / observedData volontairement non transmis :
    // scenario = null, observedData.periodes = [] (défauts du Domain en mode rétrospectif).
  });

  etudeRepository.save(etude);
  return etude;
}
