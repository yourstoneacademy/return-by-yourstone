// ─── FINANCIAL ENGINE · amortissementsComposants ────────────────────────────
// Sprint 36 — amortissement linéaire par composants (Projection).
// Règles du brief : dotation annuelle d'un composant = base × % / durée ; constante, de An.1 jusqu'à la fin de sa
// durée propre (années 1..durée) ; An.0 = 0 ; pas de prorata, pas de dégressif, pas de valeur résiduelle, pas de rattrapage.
// Le total des pourcentages n'est jamais forcé ni normalisé (90 % par défaut ; < 100, = 100 ou > 100 acceptés, aucun blocage).
// Base nulle → toutes les dotations nulles. Les valeurs non numériques ou négatives valent 0 (jamais d'erreur bloquante).
// Module pur : aucune dépendance React / DOM / localStorage.

import { parseNum } from "./parseNum.js";

export const COMPOSANTS_AMORTISSEMENT_DEFAUT = Object.freeze([
  Object.freeze({ id: "gros_oeuvre", label: "Gros œuvre (structure)", pct: 40, duree: 50 }),
  Object.freeze({ id: "facades", label: "Façades / étanchéité", pct: 10, duree: 30 }),
  Object.freeze({ id: "igt", label: "Installations Générales et Techniques", pct: 20, duree: 20 }),
  Object.freeze({ id: "agencements", label: "Agencements", pct: 20, duree: 15 }),
]);

export function configAmortissementsDefaut() {
  return { base: 0, composants: COMPOSANTS_AMORTISSEMENT_DEFAUT.map((c) => ({ ...c })) };
}

// Valeur saisie (nombre ou texte, virgule acceptée) → nombre ≥ 0 ; sinon 0.
const nombre = (v) => {
  const n = typeof v === "number" ? v : parseNum(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

// Config absente / invalide (études antérieures) → valeurs par défaut. Les saisies sont conservées TELLES QUELLES (pas de normalisation).
export function normaliserConfigAmortissements(cfg) {
  const defaut = configAmortissementsDefaut();
  if (!cfg || typeof cfg !== "object") return defaut;
  const composants = Array.isArray(cfg.composants) && cfg.composants.length
    ? cfg.composants.map((c, i) => ({ ...(defaut.composants[i] || { id: `composant_${i + 1}`, label: "", pct: 0, duree: 0 }), ...c }))
    : defaut.composants;
  return { base: cfg.base ?? 0, composants };
}

// Dotation annuelle d'un composant pour l'année `annee` (0 = An.0).
export function dotationComposant(base, pct, duree, annee) {
  const b = nombre(base), p = nombre(pct), d = nombre(duree);
  if (!(annee >= 1) || !(d > 0) || annee > d) return 0;
  return (b * p / 100) / d;
}

// Tableau complet An.0..horizon. `horizon` = durée de projection (le tableau ne dépasse jamais cet horizon).
// Retourne { base, composants:[{id,label,pct,duree,dotations[0..N]}], totaux[0..N], cumuls[0..N], totalPct }.
export function calculerAmortissements(cfg, horizon) {
  const c = normaliserConfigAmortissements(cfg);
  const n = Math.max(0, Math.floor(nombre(horizon)));
  const composants = c.composants.map((k) => ({
    id: k.id, label: k.label, pct: k.pct, duree: k.duree,
    dotations: Array.from({ length: n + 1 }, (_, a) => dotationComposant(c.base, k.pct, k.duree, a)),
  }));
  const totaux = Array.from({ length: n + 1 }, (_, a) => composants.reduce((s, k) => s + k.dotations[a], 0));
  const cumuls = [];
  totaux.forEach((t, a) => cumuls.push(a === 0 ? 0 : cumuls[a - 1] + t));
  const totalPct = c.composants.reduce((s, k) => s + nombre(k.pct), 0);
  return { base: nombre(c.base), composants, totaux, cumuls, totalPct };
}
