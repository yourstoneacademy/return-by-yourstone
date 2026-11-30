// ─── DOMAIN · Fiscalite ─────────────────────────────────────────────────────
// R-002.M — Model Freeze v1.0. Régime fiscal + durée d'amortissement de
// l'Étude.
//
// Contrat gelé : regime, dureeAmortissement, parametres.tauxIS,
// parametres.seuilIS.
//
// CHANGEMENT R-002.M : `parametres.tauxActualisation` et
// `parametres.tauxRevalorisation` (présents ici depuis R-002.A comme
// adaptation documentée) sont RETIRÉS de Fiscalite et déplacés vers
// Étude.parametresAnalyse, conformément au Model Freeze v1.0 (Mission D).
// Ce ne sont pas des paramètres fiscaux — la Fiscalite ne porte plus que
// ce qui est réellement fiscal (régime, amortissement, IS).
//
// Le régime fiscal de Return est actuellement figé : "SCI à l'IS" est
// affiché en dur dans TabRegimeFiscal, aucun champ de sélection n'existe
// dans le code legacy. `regime` est donc une constante pour l'instant.
//
// Correspondance :
//   dureeAmortissement     <- bien.duree_amortissement
//   parametres.tauxIS       <- hypotheses.taux_is
//   parametres.seuilIS      <- hypotheses.taux_is_seuil

export const REGIME_SCI_IS = "SCI_IS";

export function createFiscalite({
  regime = REGIME_SCI_IS,
  dureeAmortissement = 25,
  parametres = {},
} = {}) {
  const { tauxIS = 15, seuilIS = 42500 } = parametres || {};

  return {
    regime,
    dureeAmortissement,
    parametres: { tauxIS, seuilIS },
  };
}
