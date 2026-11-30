// ─── DOMAIN · Trajectoire ───────────────────────────────────────────────────
// R-002.M — Model Freeze v1.0. Repère temporel commun aux deux modes.
// An.0 = point d'investissement initial (achat).
// An.1+ = exploitation, ancrée sur anneeExploitation.
//
// Contrat gelé : anneeAchat, anneeExploitation (renommé depuis
// anneeExploitationDebut — R-002.A/R-002.L — pour converger vers le Model
// Freeze v1.0, sans changement de sens).
//
// Correspondance avec l'objet `bien` legacy :
//   anneeAchat        <- bien.annee_achat
//   anneeExploitation  <- bien.annee_exploitation

export function createTrajectoire({ anneeAchat = null, anneeExploitation = null } = {}) {
  return { anneeAchat, anneeExploitation };
}

// anneeCalendaire — retourne l'année calendaire correspondant à un index de
// période (0 = achat, n = exploitation), sans aucun calcul financier.
// Reproduit la règle déjà utilisée par computeAllYears
// (`anneeExploitation + (a - 1)`), sans la dupliquer dans le moteur —
// cette fonction n'est pas appelée par le moteur actuel (hors périmètre).
export function anneeCalendaire(trajectoire, indexPeriode) {
  const i = Number(indexPeriode);
  if (i === 0) return trajectoire.anneeAchat ?? null;
  const debut = trajectoire.anneeExploitation;
  if (debut === null || debut === undefined || debut === "") return null;
  return Number(debut) + (i - 1);
}
