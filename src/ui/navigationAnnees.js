// ─── UI · navigationAnnees ──────────────────────────────────────────────────
// Sprint 24 — navigation entre années de la vue Comptabilité : décisions PURES (aucun React, aucun accès global au DOM, aucun stockage),
// partagées par les boutons ‹ › et par les flèches ← → du clavier, donc testables hors navigateur.

// Année voisine dans la liste ordonnée des années saisies, ou null s'il n'y en a pas (borne atteinte, liste vide).
// Sans année sélectionnée (null / 0 / valeur absente de la liste) : « suivante » = PREMIÈRE année (le texte d'aide invite à utiliser ‹ ›
// pour commencer la saisie) ; « précédente » = rien.
export function anneeVoisine(anneesSaisies, anneeActive, sens) {
  const liste = Array.isArray(anneesSaisies) ? anneesSaisies : [];
  if (liste.length === 0 || (sens !== -1 && sens !== 1)) return null;
  const i = liste.indexOf(anneeActive);
  if (i === -1) return sens === 1 ? liste[0] : null;
  const j = i + sens;
  return j >= 0 && j < liste.length ? liste[j] : null;
}

// Contrôles dont les flèches ← → ont déjà un sens natif (curseur, liste, curseur de réglage, onglets…) : on n'y intercepte jamais ces touches.
const BALISES_SAISIE = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const ROLES_FLECHES = new Set(["textbox", "searchbox", "combobox", "spinbutton", "slider", "scrollbar", "tab", "tablist", "radio", "radiogroup", "listbox", "option", "menu", "menubar", "menuitem", "tree", "treeitem", "grid", "gridcell"]);
const SELECTEUR_ANCETRES = '[contenteditable=""], [contenteditable="true"], [role="tablist"], [role="listbox"], [role="menu"], [role="menubar"], [role="tree"], [role="grid"], [role="radiogroup"], [role="slider"], [role="textbox"], [role="combobox"]';

export function cibleGardeLesFleches(cible) {
  if (!cible || typeof cible !== "object") return false;
  if (BALISES_SAISIE.has(String(cible.tagName || "").toUpperCase())) return true;
  if (cible.isContentEditable === true) return true;
  const role = typeof cible.getAttribute === "function" ? cible.getAttribute("role") : null;
  if (role && ROLES_FLECHES.has(String(role).toLowerCase())) return true;
  if (typeof cible.closest === "function" && cible.closest(SELECTEUR_ANCETRES)) return true;
  return false;
}

// Année à sélectionner pour un appui de touche, ou null (= ne rien faire, ne pas empêcher le comportement par défaut).
export function anneeCibleFleche({ key, ctrlKey, altKey, metaKey, shiftKey, defaultPrevented, isComposing, cible, anneesSaisies, anneeActive, dialogueOuvert, confirmationOuverte }) {
  if (key !== "ArrowLeft" && key !== "ArrowRight") return null;
  if (ctrlKey || altKey || metaKey || shiftKey || defaultPrevented || isComposing) return null;   // raccourcis navigateur / système, saisie IME
  if (dialogueOuvert || confirmationOuverte) return null;                                           // une fenêtre modale ou la confirmation de suppression a la main
  if (cibleGardeLesFleches(cible)) return null;
  return anneeVoisine(anneesSaisies, anneeActive, key === "ArrowRight" ? 1 : -1);
}
