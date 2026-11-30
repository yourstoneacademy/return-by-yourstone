// ─── UI · payback ───────────────────────────────────────────────────────────
// Sprint 25 — point mort de la CAF cumulée (Mode Simulation), exprimé en MOIS D'EXPLOITATION (plus d'année décimale).
// Entrée : CAF cumulée de l'année 0 à l'année N (index 0 = An.0, valeur de départ = − apport).
// Règle (décisions du fondateur) :
//   • point mort = premier moment où la CAF cumulée atteint ou dépasse 0 après avoir été négative ;
//   • aucune date : l'application ne connaît que l'ANNÉE de mise en exploitation (pas le mois), un champ de mois n'est pas ajouté ;
//     la durée est comptée en mois à partir du début de l'exploitation (début de l'An.1, moment où la CAF cumulée vaut sa valeur An.0) ;
//   • les CAF sont ANNUELLES : à l'intérieur de l'année de franchissement, la CAF est supposée répartie uniformément sur les 12 mois
//     (interpolation linéaire entre CAF cumulée de fin d'année a−1 et de fin d'année a). Limite : l'IS et certains postes annuels ne sont
//     pas réellement mensuels ; l'estimation n'est donc fiable qu'à quelques mois près ;
//   • arrondi : AU MOIS SUPÉRIEUR (premier mois complet à l'issue duquel la CAF cumulée est ≥ 0), minimum 1 ; un franchissement exactement
//     à zéro en fin d'année vaut 12 × a mois ;
//   • déjà positive (ou nulle) dès l'An.0 : « déjà atteint au début de la période », sans durée artificielle ;
//   • jamais atteinte sur l'horizon : « non atteint ».
const EPS = 1e-9;

export function calculerPayback(cafCumuls) {
  if (!Array.isArray(cafCumuls) || cafCumuls.length === 0) return null;
  const v = cafCumuls.map((x) => (Number.isFinite(Number(x)) ? Number(x) : 0));
  if (v[0] >= 0) return { statut: "deja" };
  for (let a = 1; a < v.length; a++) {
    const prev = v[a - 1], curr = v[a];
    if (prev < 0 && curr >= 0) {
      const mois = 12 * (a - 1) + 12 * (-prev / (curr - prev));
      return { statut: "atteint", annee: a, mois: Math.max(1, Math.ceil(mois - EPS)), moisExacts: mois };
    }
  }
  return { statut: "non_atteint" };
}
