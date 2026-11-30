// ─── APPLICATION · createEtude ──────────────────────────────────────────────
// Sprint R-002.C. Cas d'utilisation : création d'une nouvelle Étude.
//
// L'Application appelle le Domain (createEtude + validateEtude) et contrôle
// la précondition minimale avant de rendre la main — elle n'invente aucune
// nouvelle règle métier, elle orchestre celles déjà définies en R-002.A.
// Aucune dépendance React/DOM/localStorage ici.
//
// Sprint 11 — identité canonique du bien : une nouvelle Étude reçoit son
// Etude.id (fourni par l'appelant, inchangé) ET un Bien.id propre au bien,
// indépendant de Etude.id. Si l'appelant fournit déjà un investissement.bien.id
// valide (ex. nouvelle étude sur un bien existant), il est conservé tel quel.

import { createEtude as domainCreateEtude, validateEtude, isBienIdValide } from "../domain/index.js";

// generateBienId — identifiant d'un NOUVEAU bien : préfixe "bien-", horodatage,
// compteur de session (unicité garantie dans un même processus, même dans la
// même milliseconde) et suffixe aléatoire. N'est jamais dérivé de Etude.id.
// Distinct des identifiants legacy de compatibilité ("bien-legacy-…").
let _bienSeq = 0;
export function generateBienId() {
  _bienSeq += 1;
  return `bien-${Date.now().toString(36)}-${_bienSeq.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function createNewEtude(input = {}) {
  const bien = input?.investissement?.bien ?? {};
  const prepared = isBienIdValide(bien.id)
    ? input
    : { ...input, investissement: { ...(input?.investissement ?? {}), bien: { ...bien, id: generateBienId() } } };
  const etude = domainCreateEtude(prepared);
  const errors = validateEtude(etude);
  if (errors.length > 0) {
    throw new Error(`Application.createNewEtude: Étude invalide — ${errors.join("; ")}`);
  }
  return etude;
}
