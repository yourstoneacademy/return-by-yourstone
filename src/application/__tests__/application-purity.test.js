import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const applicationRoot = join(__dirname, "..");

const FORBIDDEN_PATTERNS = [
  [/from\s+["']react["']/i, "import React"],
  [/\breact-dom\b/i, "import ReactDOM"],
  [/\blocalStorage\b/, "localStorage"],
  [/\bsessionStorage\b/, "sessionStorage"],
  [/\bsupabase\b/i, "Supabase"],
  [/\banthropic\b/i, "Anthropic / appel IA"],
  [/\bdocument\./, "accès direct au DOM (document.*)"],
  [/\bwindow\./, "accès direct au navigateur (window.*)"],
  [/\buseState\b|\buseEffect\b|\buseMemo\b|\buseCallback\b/, "hook React"],
  [/<\/[A-Za-z][\w.]*>|<[A-Za-z][\w.]*(\s[^\n<>]*)?\/?>/, "syntaxe JSX"],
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

test("l'Application ne dépend ni de React, ni du stockage, ni du DOM, ni de l'IA, ni de JSX", () => {
  const files = collectSourceFiles(applicationRoot);
  assert.ok(files.length >= 6);

  const offenses = [];
  for (const file of files) {
    const content = stripComments(readFileSync(file, "utf8"));
    for (const [pattern, label] of FORBIDDEN_PATTERNS) {
      if (pattern.test(content)) offenses.push(`${file} : ${label}`);
    }
  }
  assert.deepEqual(offenses, []);
});

test("l'Application ne contient aucune formule financière (pas de Math.pow / accumulation d'intérêts dupliquée)", () => {
  // Heuristique : les formules financières du moteur utilisent Math.pow
  // (actualisation, capitalisation) — leur absence en Application est un
  // signal (pas une preuve absolue) que rien n'a été recopié depuis
  // l'Engine plutôt que d'y être appelé.
  const files = collectSourceFiles(applicationRoot);
  const offenses = [];
  for (const file of files) {
    const content = stripComments(readFileSync(file, "utf8"));
    if (/Math\.pow/.test(content)) offenses.push(file);
  }
  assert.deepEqual(offenses, []);
});
