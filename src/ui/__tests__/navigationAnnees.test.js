import { test } from "node:test";
import assert from "node:assert/strict";
import { anneeVoisine, cibleGardeLesFleches, anneeCibleFleche } from "../navigationAnnees.js";

// Sprint 24 — navigation clavier entre années : décisions pures (aucun navigateur requis).
const ANNEES = [1, 2, 3];
const base = { key: "ArrowRight", ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, defaultPrevented: false, isComposing: false,
               cible: { tagName: "BODY", getAttribute: () => null, closest: () => null }, anneesSaisies: ANNEES, anneeActive: 2, dialogueOuvert: false, confirmationOuverte: false };
const el = (tagName, extra = {}) => ({ tagName, getAttribute: (n) => (extra.role && n === "role" ? extra.role : null), closest: () => (extra.ancetre ? {} : null), isContentEditable: !!extra.editable });

test("anneeVoisine — année suivante / précédente dans la liste ordonnée", () => {
  assert.equal(anneeVoisine(ANNEES, 2, 1), 3);
  assert.equal(anneeVoisine(ANNEES, 2, -1), 1);
  assert.equal(anneeVoisine([2022, 2024, 2030], 2024, 1), 2030, "les années ne sont pas nécessairement consécutives");
});

test("anneeVoisine — bornes : aucune navigation hors limites", () => {
  assert.equal(anneeVoisine(ANNEES, 3, 1), null);
  assert.equal(anneeVoisine(ANNEES, 1, -1), null);
  assert.equal(anneeVoisine([5], 5, 1), null); assert.equal(anneeVoisine([5], 5, -1), null);
});

test("anneeVoisine — aucune année sélectionnée : « suivante » = première année (et non la seconde), « précédente » = rien", () => {
  for (const active of [null, undefined, 0, 99]) {
    assert.equal(anneeVoisine(ANNEES, active, 1), 1, String(active));
    assert.equal(anneeVoisine(ANNEES, active, -1), null, String(active));
  }
});

test("anneeVoisine — listes vides ou invalides, sens invalide", () => {
  assert.equal(anneeVoisine([], 1, 1), null); assert.equal(anneeVoisine(undefined, 1, 1), null); assert.equal(anneeVoisine(null, null, -1), null);
  assert.equal(anneeVoisine(ANNEES, 2, 0), null); assert.equal(anneeVoisine(ANNEES, 2, 2), null);
});

test("anneeVoisine — ne modifie pas la liste d'entrée", () => {
  const l = [1, 2, 3]; const avant = JSON.stringify(l); anneeVoisine(l, 2, 1); anneeVoisine(l, null, 1);
  assert.equal(JSON.stringify(l), avant);
});

test("cibleGardeLesFleches — zones de saisie et contrôles aux flèches natives", () => {
  for (const t of ["INPUT", "TEXTAREA", "SELECT", "input"]) assert.equal(cibleGardeLesFleches(el(t)), true, t);
  assert.equal(cibleGardeLesFleches(el("DIV", { editable: true })), true, "contenteditable");
  for (const r of ["textbox", "combobox", "spinbutton", "slider", "tab", "tablist", "radio", "radiogroup", "listbox", "option", "menu", "menuitem", "tree", "grid"]) assert.equal(cibleGardeLesFleches(el("DIV", { role: r })), true, r);
  assert.equal(cibleGardeLesFleches(el("BUTTON", { ancetre: true })), true, "descendant d'un tablist / listbox / zone éditable");
});

test("cibleGardeLesFleches — boutons, corps de page et cibles absentes ne gardent pas les flèches", () => {
  assert.equal(cibleGardeLesFleches(el("BUTTON")), false); assert.equal(cibleGardeLesFleches(el("BODY")), false); assert.equal(cibleGardeLesFleches(el("A")), false);
  assert.equal(cibleGardeLesFleches(null), false); assert.equal(cibleGardeLesFleches(undefined), false); assert.equal(cibleGardeLesFleches("x"), false);
});

test("anneeCibleFleche — → et ← naviguent d'un pas ; bornes sans effet", () => {
  assert.equal(anneeCibleFleche(base), 3);
  assert.equal(anneeCibleFleche({ ...base, key: "ArrowLeft" }), 1);
  assert.equal(anneeCibleFleche({ ...base, anneeActive: 3 }), null);
  assert.equal(anneeCibleFleche({ ...base, key: "ArrowLeft", anneeActive: 1 }), null);
});

test("anneeCibleFleche — aucune année sélectionnée : → sélectionne la première, ← ne fait rien", () => {
  assert.equal(anneeCibleFleche({ ...base, anneeActive: null }), 1);
  assert.equal(anneeCibleFleche({ ...base, anneeActive: null, key: "ArrowLeft" }), null);
});

test("anneeCibleFleche — autres touches ignorées", () => {
  for (const key of ["ArrowUp", "ArrowDown", "Enter", " ", "Tab", "Escape", "a", "Home", "End", "PageUp"]) assert.equal(anneeCibleFleche({ ...base, key }), null, key);
});

test("anneeCibleFleche — modificateurs (Ctrl, Alt, Méta, Maj), saisie IME et événement déjà traité : aucun effet", () => {
  for (const m of ["ctrlKey", "altKey", "metaKey", "shiftKey", "defaultPrevented", "isComposing"]) assert.equal(anneeCibleFleche({ ...base, [m]: true }), null, m);
});

test("anneeCibleFleche — zones de saisie : aucun effet (le curseur doit pouvoir bouger)", () => {
  for (const t of ["INPUT", "TEXTAREA", "SELECT"]) assert.equal(anneeCibleFleche({ ...base, cible: el(t) }), null, t);
  assert.equal(anneeCibleFleche({ ...base, cible: el("DIV", { editable: true }) }), null);
  assert.equal(anneeCibleFleche({ ...base, cible: el("DIV", { role: "slider" }) }), null);
});

test("anneeCibleFleche — focus sur un bouton : navigation autorisée (les flèches n'y ont pas de sens natif)", () => {
  assert.equal(anneeCibleFleche({ ...base, cible: el("BUTTON") }), 3);
});

test("anneeCibleFleche — fenêtre modale ouverte ou confirmation de suppression ouverte : aucun effet", () => {
  assert.equal(anneeCibleFleche({ ...base, dialogueOuvert: true }), null);
  assert.equal(anneeCibleFleche({ ...base, confirmationOuverte: true }), null);
});

test("anneeCibleFleche — liste vide : aucun effet", () => {
  assert.equal(anneeCibleFleche({ ...base, anneesSaisies: [], anneeActive: 0 }), null);
});
