// ─── UI · bienFinancementSynthese ───────────────────────────────────────────
// Sprint 41 — logique PURE de la vue « Synthèse » de l'onglet Bien & Financement (aucun React, aucun DOM).
//
// Trois des quatre indicateurs de la Synthèse sont LUS tels quels dans TabBien (aucun calcul ici) :
//   • Coût total d'acquisition  = coutTotalAcquisition(bien)  (engine/acquisition)
//   • Total emprunté            = Σ montant_emprunt des prêts (même somme que l'ancien bloc « Total emprunté »)
//   • Apport personnel calculé  = detailApport(bien).brut     (engine/apport.js, source unique)
// Le quatrième, « Mensualité crédit + ADI », n'existait que PAR PRÊT (carte de prêt : « Mensualité ADI incluse »). Ce module en fait la SOMME sur les prêts
// via `mensualiteCapital` (Sprint 42 : même fonction que PretCard et le total des intérêts) + l'ADI mensuelle (capital × taux ADI ÷ 12), règle inchangée.
import { parseNum } from "../engine/index.js";
import { mensualiteCapital, tauxSaisi } from "../engine/mensualitePret.js";

// Sprint 43 : `mensualiteCapital` et `tauxSaisi` (introduites au Sprint 42) vivent désormais dans le moteur (engine/mensualitePret.js) car l'échéancier
// d'amortissement les partage ; ce module les ré-exporte pour ses consommateurs (carte de prêt, total des intérêts, Synthèse).
export { mensualiteCapital, tauxSaisi };

// Mensualité (hors ADI) et ADI mensuelle d'UN prêt. La règle ADI est celle de PretCard, inchangée (capital initial × taux ADI ÷ 12).
export function mensualiteUnPret(pret) {
  const cap = parseNum(pret && pret.montant_emprunt);
  const taux = tauxSaisi(pret && pret.taux_emprunt);
  const duree = parseNum(pret && pret.duree_emprunt);
  const tauxAdi = parseNum(pret && pret.taux_adi) / 100;
  const adiAnn = tauxAdi > 0 ? cap * tauxAdi : 0;
  const adiMens = adiAnn / 12;
  const mens = mensualiteCapital(cap, taux, duree);
  return { mens, adiMens, mensAdi: mens + adiMens };
}

// Somme des « Mensualité ADI incluse » de tous les prêts (0 si aucun prêt exploitable).
export function mensualiteCreditAdi(prets) {
  return (prets || []).reduce((s, p) => s + mensualiteUnPret(p).mensAdi, 0);
}
