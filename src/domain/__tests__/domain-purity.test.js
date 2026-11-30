import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const domainRoot = join(__dirname, ".."); // src/domain

const FORBIDDEN_PATTERNS = [
  [/from\s+["']react["']/i, "import React"],
  [/\breact-dom\b/i, "import ReactDOM"],
  [/\blocalStorage\b/, "localStorage"],
  [/\bsessionStorage\b/, "sessionStorage"],
  [/\bsupabase\b/i, "Supabase"],
  [/\bdocument\./, "accès direct au DOM (document.*)"],
  [/\bwindow\./, "accès direct au navigateur (window.*)"],
  // Heuristique JSX stricte : tag sur une seule ligne (voir engine-purity.test.js
  // pour le détail des faux positifs évités sur des comparaisons numériques).
  [/<\/[A-Za-z][\w.]*>|<[A-Za-z][\w.]*(\s[^\n<>]*)?\/?>/, "syntaxe JSX"],
];

// Retire les commentaires avant de scanner : ce test vérifie l'absence de
// DÉPENDANCE réelle (imports, appels), pas l'absence du mot dans la
// documentation — les fichiers domain expliquent volontairement, en
// commentaire, à quoi correspond chaque champ côté legacy (localStorage,
// Supabase à venir, etc.).
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function collectSourceFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const s = statSync(full);
    if (s.isDirectory()) {
      files.push(...collectSourceFiles(full));
    } else if (entry.endsWith(".js") && !entry.endsWith(".test.js")) {
      files.push(full);
    }
  }
  return files;
}

test("le Domain (contrats + adaptateur) ne dépend ni de React, ni du stockage, ni du DOM", () => {
  const files = collectSourceFiles(domainRoot);
  assert.ok(files.length >= 10, "sanity check: le scan doit trouver les fichiers du domaine");

  const offenses = [];
  for (const file of files) {
    const content = stripComments(readFileSync(file, "utf8"));
    for (const [pattern, label] of FORBIDDEN_PATTERNS) {
      if (pattern.test(content)) {
        offenses.push(`${file} contient une référence interdite : ${label}`);
      }
    }
  }
  assert.deepEqual(offenses, []);
});
