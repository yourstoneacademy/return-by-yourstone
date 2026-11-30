import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const uiRoot = join(__dirname, "..");

// studyActions.js n'est pas un composant React : pas de JSX, pas de hooks,
// pas d'accès direct à localStorage (doit passer par Application).
const FORBIDDEN_PATTERNS = [
  [/from\s+["']react["']/i, "import React"],
  [/\blocalStorage\b/, "localStorage (doit passer par Application)"],
  [/\bdocument\./, "accès direct au DOM (document.*)"],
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

test("studyActions ne dépend pas de React et n'accède jamais directement à localStorage (passe par Application)", () => {
  const files = collectSourceFiles(uiRoot);
  assert.ok(files.length >= 1);
  const offenses = [];
  for (const file of files) {
    const content = stripComments(readFileSync(file, "utf8"));
    for (const [pattern, label] of FORBIDDEN_PATTERNS) {
      if (pattern.test(content)) offenses.push(`${file} : ${label}`);
    }
  }
  assert.deepEqual(offenses, []);
});
