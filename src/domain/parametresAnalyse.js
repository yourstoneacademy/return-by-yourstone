// ─── DOMAIN · ParametresAnalyse ─────────────────────────────────────────────
// R-002.M — Model Freeze v1.0. Nouveau concept explicite (Mission D) :
// jusqu'à R-002.L, tauxActualisation et tauxRevalorisation vivaient dans
// Fiscalite.parametres (adaptation documentée de R-002.A, arbitrée
// provisoire). Le Model Freeze v1.0 les place au bon niveau : Étude
// directement, sous `parametresAnalyse` — car ce ne sont pas des
// paramètres fiscaux, mais des hypothèses d'ANALYSE partagées par les deux
// modes (VAN pour le taux d'actualisation ; valeur vénale/plus-value pour
// le taux de revalorisation, y compris en mode simulation — le moteur
// actuel lit déjà la même source pour les deux modes).
//
// Correspondance avec `hypotheses` legacy (top-level de bienEntry) :
//   tauxActualisation  <- hypotheses.taux_actualisation
//   tauxRevalorisation <- hypotheses.taux_revalorisation

export function createParametresAnalyse({
  tauxActualisation = 4,
  tauxRevalorisation = 2.5,
} = {}) {
  return { tauxActualisation, tauxRevalorisation };
}
