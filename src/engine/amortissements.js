// ─── FINANCIAL ENGINE · amortissements ──────────────────────────────────────
// Sprint 36 — amortissement linéaire PAR COMPOSANTS d'une Projection. Source unique de la dotation annuelle (remplace l'ancienne
// approximation « 80 % du prix + travaux ÷ durée » et la dotation saisie, sur arbitrage du fondateur).
//   dotation annuelle d'un composant = base × pourcentage / durée, constante de An.1 à An.durée, nulle ensuite et à An.0.
// Règles : base saisie librement (0 par défaut, aucun lien avec le prix d'achat, terrain exclu par l'utilisateur) ; pourcentages jamais
// normalisés ni plafonnés (total < = > 100 % accepté, jamais bloquant) ; pas de prorata, pas de dégressif, pas de valeur résiduelle.
// Fonctions pures : aucune dépendance au reste du moteur hormis parseNum.
import { parseNum } from "./parseNum.js";

export const COMPOSANTS_AMORT_DEFAUT = [
  { id: "gros_oeuvre", label: "Gros œuvre (structure)", pct: 40, duree: 50 },
  { id: "facades", label: "Façades / étanchéité", pct: 10, duree: 30 },
  { id: "igt", label: "Installations Générales et Techniques", pct: 20, duree: 20 },
  { id: "agencements", label: "Agencements", pct: 20, duree: 15 },
];

export function composantsAmortDefaut() {
  return COMPOSANTS_AMORT_DEFAUT.map((c) => ({ ...c }));
}

// Liste absente / invalide → les quatre composants par défaut. Une liste fournie est conservée telle quelle (valeurs saisies non touchées).
export function normaliserComposants(liste) {
  return Array.isArray(liste) && liste.length > 0 ? liste : composantsAmortDefaut();
}

// Dotation d'UN composant pour l'année `annee` (entier ≥ 0). Durée ou base non positive → 0.
export function dotationComposant(base, composant, annee) {
  const b = parseNum(base);
  const pct = parseNum(composant && composant.pct);
  const duree = parseNum(composant && composant.duree);
  if (!(annee >= 1) || !(b > 0) || !(duree > 0)) return 0;
  if (annee > duree) return 0;
  return (b * pct) / 100 / duree;
}

export function dotationTotaleAnnee(base, composants, annee) {
  return normaliserComposants(composants).reduce((t, c) => t + dotationComposant(base, c, annee), 0);
}

// Plan d'amortissement An.0…An.horizon (l'affichage est borné à l'horizon : aucune année artificielle au-delà).
// Retourne { horizon, lignes:[{id,label,valeurs[0..N]}], total[0..N], cumul[0..N], totalPct } ; cumul exclut An.0 (An.0 = 0).
export function planAmortissements(base, composants, horizon) {
  const n = Math.max(0, Math.floor(Number(horizon) || 0));
  const comps = normaliserComposants(composants);
  const lignes = comps.map((c) => ({
    id: c.id,
    label: c.label,
    valeurs: Array.from({ length: n + 1 }, (_, a) => dotationComposant(base, c, a)),
  }));
  const total = Array.from({ length: n + 1 }, (_, a) => lignes.reduce((t, l) => t + l.valeurs[a], 0));
  const cumul = [];
  let s = 0;
  for (let a = 0; a <= n; a++) {
    if (a > 0) s += total[a];
    cumul.push(s);
  }
  const totalPct = comps.reduce((t, c) => t + parseNum(c.pct), 0);
  return { horizon: n, lignes, total, cumul, totalPct };
}
