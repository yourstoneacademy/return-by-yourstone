// ─── UI · hypothesesSimulation ──────────────────────────────────────────────
// Sprint 24B — calculs d'AFFICHAGE de l'écran « Hypothèse Simulation » (fonctions pures, testées).
// Aucun de ces montants ne modifie le moteur : le moteur (computeSimulation) inclut déjà les travaux
// récurrents dans charges_exploit ; ces helpers alignent l'affichage sur lui.
import { parseNum } from "../engine/parseNum.js";

// Charges annuelles estimées (année 1) = charges courantes + travaux récurrents annuels.
// Le poste « travaux récurrents » est annuel : aucune conversion ×12 ni ÷100. Compté UNE seule fois :
// l'EBE estimé = loyers après vacance − ce total (et non plus « − charges − travaux »).
export function chargesAnnuellesEstimees(chargesCourantesAnnuelles, travauxRecurrentsAnnuels) {
  return parseNum(chargesCourantesAnnuelles) + parseNum(travauxRecurrentsAnnuels);
}

const estRenseigne = (v) => v !== undefined && v !== null && String(v).trim() !== "";

// Loyer mensuel CC (charges comprises) = loyer HC + charges mensuelles. Indicateur de présentation :
// ne remplace JAMAIS le loyer HC dans les calculs de revenus, rendement, cash-flow ou fiscalité.
// `renseigne` = au moins un des deux champs a été saisi (sinon l'écran affiche « — », jamais NaN).
export function loyerMensuelCC(loyerHC, chargesMensuelles) {
  const hc = parseNum(loyerHC);
  const ch = parseNum(chargesMensuelles);
  return { hc, charges: ch, cc: hc + ch, renseigne: estRenseigne(loyerHC) || estRenseigne(chargesMensuelles) };
}
