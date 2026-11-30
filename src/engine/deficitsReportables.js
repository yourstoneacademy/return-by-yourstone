// ─── FINANCIAL ENGINE · deficitsReportables ─────────────────────────────────
// Sprint 39 — report des déficits sur l'IS d'exploitation (fonction PURE, source unique Projection + Rétrospectif).
// Le RCAI est lu tel quel (jamais recalculé). Pour chaque année, à partir du stock de déficits de début d'année :
//   RCAI < 0  → déficit généré = −RCAI ; rien n'est imputé ; base taxable = 0.
//   RCAI > 0  → les déficits antérieurs sont absorbés en priorité : imputé = min(RCAI, stock) ; base taxable = RCAI − imputé.
//   fin       = début + généré − imputé (devient le début de l'année suivante).
// L'IS est ensuite calculé par le barème existant sur la BASE TAXABLE (et non plus sur le RCAI).
import { parseNum } from "./parseNum.js";

export function imputerDeficits(rcai, deficitDebut) {
  const r = typeof rcai === "number" && Number.isFinite(rcai) ? rcai : parseNum(rcai) || 0;
  const debut = Math.max(0, parseNum(deficitDebut) || 0);
  const genere = r < 0 ? -r : 0;
  const impute = r > 0 ? Math.min(r, debut) : 0;
  const baseTaxable = r > 0 ? r - impute : 0;
  return { deficit_debut: debut, deficit_genere: genere, deficit_impute: impute, base_taxable_is: baseTaxable, deficit_fin: debut + genere - impute };
}
