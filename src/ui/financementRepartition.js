// ─── UI · financementRepartition ────────────────────────────────────────────
// Sprint 45 — présentation (PURE, sans React) de la répartition du financement dans la Synthèse de Bien & Financement : apport / capital emprunté.
// AUCUNE formule de financement n'est créée : toutes les valeurs viennent de `decompositionApport` (engine/apport.js) ; ce module ne fait que calculer des PROPORTIONS
// d'affichage entre deux montants déjà calculés et décider si la répartition peut être présentée sans être trompeuse.
//
// Identité du moteur (Sprint 24C/44) : apport requis + montant emprunté = coût d'acquisition + frais bancaires (tant que l'apport brut n'est pas négatif).
// La répartition affichée est donc celle du BESOIN DE FINANCEMENT = coût d'acquisition + frais bancaires. Quand il n'y a pas de frais bancaires, c'est exactement
// le coût d'acquisition ; sinon la différence (frais bancaires, hors coût d'acquisition) est signalée à l'écran. Rien n'est inventé pour « forcer » un partage du coût.
//
// Modes :
//   "exacte"               apport + emprunt = coût d'acquisition (frais bancaires nuls)
//   "avec_frais_bancaires" apport + emprunt = coût d'acquisition + frais bancaires (> 0) — signalé
//   "surfinancement"       apport brut négatif (emprunt > coût + frais) : aucune répartition affichée (règle de surfinancement du moteur inchangée, alerte existante conservée)
//   "indisponible"         coût ou emprunt non renseigné, ou valeurs incohérentes : aucune répartition
const nombre = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function repartitionFinancement(dec) {
  const d = dec || {};
  const cout = nombre(d.coutAcquisition), emprunt = nombre(d.montantEmprunte), apport = nombre(d.apportRequis), frais = nombre(d.fraisBancaires), brut = nombre(d.apportRequisBrut);
  const base = { cout, apport, emprunt, fraisBancaires: frais, besoin: null, pctApport: null, pctEmprunt: null, decimales: 0 };
  if (!(cout > 0) || !(emprunt > 0)) return { ...base, mode: "indisponible" };
  if (brut < 0) return { ...base, mode: "surfinancement" };
  const besoin = apport + emprunt;
  if (!(besoin > 0) || Math.abs(besoin - (cout + frais)) > 0.01) return { ...base, mode: "indisponible" };
  const pA = (apport / besoin) * 100, pE = (emprunt / besoin) * 100;
  // Une décimale seulement quand une part est très petite ou très grande (sinon « 0 % » / « 100 % » masquerait une part réelle) ; sinon entiers dont la somme fait toujours 100.
  const extreme = (p) => p > 0 && p < 100 && (p < 1 || p > 99);
  const decimales = extreme(pA) || extreme(pE) ? 1 : 0;
  let pctApport, pctEmprunt;
  if (decimales === 1) { pctApport = Math.round(pA * 10) / 10; pctEmprunt = Math.round((100 - pctApport) * 10) / 10; }
  else { pctApport = Math.round(pA); pctEmprunt = 100 - pctApport; }
  return { ...base, mode: frais > 0 ? "avec_frais_bancaires" : "exacte", besoin, pctApport, pctEmprunt, decimales };
}
