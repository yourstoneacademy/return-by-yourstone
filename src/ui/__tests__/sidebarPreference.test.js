// Sprint 26 — préférence « sidebar desktop rétractée » : lecture/écriture, exclusion des exports, structure (un seul état partagé, tiroir mobile inchangé).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createApplication } from "../../application/createApplication.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";
import { createProfilRepository } from "../../persistence/profilRepository.js";
import { createSelectionRepository } from "../../persistence/selectionRepository.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { SIDEBAR_COLLAPSED_KEY, SIDEBAR_WIDTH_EXPANDED, SIDEBAR_WIDTH_COLLAPSED, SIDEBAR_DRAWER_WIDTH, SIDEBAR_TRANSITION,
  lireSidebarCollapsed, ecrireSidebarCollapsed, sidebarEffectiveCollapsed, sidebarWidth } from "../sidebarPreference.js";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const jsx = readFileSync(join(racine, "Return-v3_57.jsx"), "utf8");

test("constantes de la spécification : clé ys:sidebarCollapsed, 220 / 60 px, tiroir 260 px, transition 0.18s ease", () => {
  assert.equal(SIDEBAR_COLLAPSED_KEY, "ys:sidebarCollapsed");
  assert.equal(SIDEBAR_WIDTH_EXPANDED, 220);
  assert.equal(SIDEBAR_WIDTH_COLLAPSED, 60);
  assert.equal(SIDEBAR_DRAWER_WIDTH, 260);
  assert.equal(SIDEBAR_TRANSITION, "width 0.18s ease");
  assert.equal(sidebarWidth(false), 220);
  assert.equal(sidebarWidth(true), 60);
});
test("lecture : booléen, défaut false ; absent, invalide ou stockage indisponible → false", () => {
  const s = createInMemoryStorage();
  assert.equal(lireSidebarCollapsed(s), false);                                  // absent
  s.setItem(SIDEBAR_COLLAPSED_KEY, "true"); assert.equal(lireSidebarCollapsed(s), true);
  s.setItem(SIDEBAR_COLLAPSED_KEY, "false"); assert.equal(lireSidebarCollapsed(s), false);
  for (const v of ["", "1", "yes", "TRUE", "abc", "{}", "null"]) { s.setItem(SIDEBAR_COLLAPSED_KEY, v); assert.equal(lireSidebarCollapsed(s), false, JSON.stringify(v)); }
  assert.equal(lireSidebarCollapsed(null), false);
  assert.equal(lireSidebarCollapsed(undefined), false);
  assert.equal(lireSidebarCollapsed({ getItem() { throw new Error("quota"); } }), false);
});
test("écriture : \"true\" / \"false\" ; échec de stockage silencieux", () => {
  const s = createInMemoryStorage();
  assert.equal(ecrireSidebarCollapsed(true, s), true);  assert.equal(s.getItem(SIDEBAR_COLLAPSED_KEY), "true");
  assert.equal(ecrireSidebarCollapsed(false, s), true); assert.equal(s.getItem(SIDEBAR_COLLAPSED_KEY), "false");
  assert.equal(lireSidebarCollapsed(s), false);
  assert.equal(ecrireSidebarCollapsed(true, { setItem() { throw new Error("quota"); } }), false);
  assert.equal(ecrireSidebarCollapsed(true, null), false);
});
test("mobile (< 600 px) : la préférence desktop ne réduit jamais le tiroir ; desktop/tablette : état mémorisé restauré", () => {
  assert.equal(sidebarEffectiveCollapsed(true, true), false);
  assert.equal(sidebarEffectiveCollapsed(true, false), true);
  assert.equal(sidebarEffectiveCollapsed(false, false), false);
  assert.equal(sidebarEffectiveCollapsed(undefined, false), false);
});
test("préférence indépendante des données métier : absente des exports, conservée par « Réinitialiser », présente dans le stockage seul", () => {
  const s = createInMemoryStorage();
  const app = createApplication({ etudeRepository: createEtudeRepository(s), profilRepository: createProfilRepository(s), selectionRepository: createSelectionRepository(s) });
  ecrireSidebarCollapsed(true, s);
  const exporte = JSON.stringify(app.exportPortfolio("test"));
  assert.ok(!exporte.includes("sidebarCollapsed") && !exporte.includes("ys:"), "la préférence ne doit jamais être exportée");
  app.resetAll();
  assert.equal(lireSidebarCollapsed(s), true);                                  // préférence d'affichage : non effacée par la réinitialisation des données
});
test("structure : un SEUL état, porté par App, passé au Dashboard ; lecture avant le premier rendu ; écriture au clic uniquement", () => {
  assert.equal((jsx.match(/lireSidebarCollapsed\(/g) || []).length, 1);
  assert.match(jsx, /useState\(\(\)=>\{ try\{ return lireSidebarCollapsed\(localStorage\)/);        // initialiseur synchrone
  assert.match(jsx, /sidebarCollapsed=\{sidebarCollapsed\}\s+onToggleSidebar=\{toggleSidebarCollapsed\}/);
  assert.equal((jsx.match(/ecrireSidebarCollapsed\(/g) || []).length, 1);                               // seul le toggle écrit
  assert.doesNotMatch(jsx, /ys:sidebarCollapsed/);                                                       // la clé n'existe que dans le module
});
test("structure : Dashboard et workspace rendent les MÊMES composants partagés ; bascule jamais rendue sur mobile ; tiroir 260 px inchangé", () => {
  assert.equal((jsx.match(/<SidebarToggleBar /g) || []).length, 2);
  assert.equal((jsx.match(/\{!isMobile&&<SidebarToggleBar /g) || []).length, 2);
  assert.equal((jsx.match(/<SidebarProfile /g) || []).length, 2);
  assert.equal((jsx.match(/<SidebarIdentity /g) || []).length, 2);
  // Sprint 27 — ADAPTATION JUSTIFIÉE : la signature gagne un 2e paramètre (reduceMotion, prefers-reduced-motion) ; les deux surfaces continuent d'utiliser le même conteneur partagé.
  assert.equal((jsx.match(/style=\{S\.sidebarBox\(collapsedEff,reduceMotion\)\}/g) || []).length, 2);
  assert.equal((jsx.match(/sidebarEffectiveCollapsed\(sidebarCollapsed, isMobile\)/g) || []).length, 2);
  assert.equal((jsx.match(/width:260,background:C\.blanc,zIndex:30/g) || []).length, 2);                // tiroir mobile inchangé dans les deux surfaces
  assert.doesNotMatch(jsx, /<SidebarContent\/>/);                                                        // appelée comme fonction : pas de remontage (focus conservé)
});
test("accessibilité : bouton de bascule FR/EN, nom accessible, title, aria-expanded ; entrées rétractées avec aria-label et title", () => {
  assert.match(jsx, /"sidebar\.collapse": \{ fr:"Réduire le menu", en:"Collapse menu" \}/);
  assert.match(jsx, /"sidebar\.expand":   \{ fr:"Déployer le menu", en:"Expand menu" \}/);
  assert.match(jsx, /aria-label=\{label\} title=\{label\} aria-expanded=\{!collapsed\}/);
  assert.match(jsx, /aria-label=\{label\} title=\{label\} aria-current=\{active\?"page":undefined\}/);
  assert.match(jsx, /aria-label=\{nom\} title=\{nom\}/);
});
