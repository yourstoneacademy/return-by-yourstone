// ─── DOMAIN · amortComposants ───────────────────────────────────────────
// Sprint 36 — composants d'amortissement par défaut d'un scénario de Projection. Le domaine n'importe pas le moteur : ces valeurs sont donc
// dupliquées de engine/amortissements.js (COMPOSANTS_AMORT_DEFAUT) ; un test garantit qu'elles restent identiques.
export function composantsAmortDefaut() {
  return [
    { id: "gros_oeuvre", label: "Gros œuvre (structure)", pct: 40, duree: 50 },
    { id: "facades", label: "Façades / étanchéité", pct: 10, duree: 30 },
    { id: "igt", label: "Installations Générales et Techniques", pct: 20, duree: 20 },
    { id: "agencements", label: "Agencements", pct: 20, duree: 15 },
  ];
}
