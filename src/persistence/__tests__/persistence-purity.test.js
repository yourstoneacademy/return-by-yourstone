import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const persistenceRoot = join(__dirname, "..");

// §15 : "Repository : aucun import React/UI ; Repository : aucun calcul
// métier ; Adapter : aucune dépendance React". On vérifie ici l'absence de
// dépendance React/JSX/DOM et l'absence d'appel direct à `Math.pow` (signal
// d'un calcul financier recopié plutôt qu'appelé depuis src/engine).
const FORBIDDEN_PATTERNS = [
  [/from\s+["']react["']/i, "import React"],
  [/\breact-dom\b/i, "import ReactDOM"],
  [/\bdocument\./, "accès direct au DOM (document.*)"],
  [/\bwindow\.(?!localStorage)/, "accès direct au navigateur (window.*)"],
  [/\buseState\b|\buseEffect\b|\buseMemo\b|\buseCallback\b/, "hook React"],
  [/<\/[A-Za-z][\w.]*>|<[A-Za-z][\w.]*(\s[^\n<>]*)?\/?>/, "syntaxe JSX"],
  [/Math\.pow/, "formule financière recopiée (Math.pow) — le Repository ne doit rien calculer"],
];

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function collectSourceFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const s = statSync(full);
    if (s.isDirectory()) files.push(...collectSourceFiles(full));
    else if (entry.endsWith(".js") && !entry.endsWith(".test.js")) files.push(full);
  }
  return files;
}

test("la Persistence (Repository + Adapter) ne dépend ni de React, ni du DOM, et ne calcule aucune formule financière", () => {
  const files = collectSourceFiles(persistenceRoot);
  assert.ok(files.length >= 4);

  const offenses = [];
  for (const file of files) {
    const content = stripComments(readFileSync(file, "utf8"));
    for (const [pattern, label] of FORBIDDEN_PATTERNS) {
      if (pattern.test(content)) offenses.push(`${file} : ${label}`);
    }
  }
  assert.deepEqual(offenses, []);
});

test("le localStorageAdapter n'accède jamais directement à window.localStorage — le backend est toujours injecté ou lu via globalThis en repli explicite", () => {
  const content = stripComments(readFileSync(join(persistenceRoot, "localStorageAdapter.js"), "utf8"));
  // Seule occurrence tolérée : le repli explicite `globalThis.localStorage`
  // dans createLocalStorageAdapter, jamais un accès `window.localStorage`
  // en dur ailleurs dans le module.
  assert.equal(/\bwindow\.localStorage\b/.test(content), false);
});
