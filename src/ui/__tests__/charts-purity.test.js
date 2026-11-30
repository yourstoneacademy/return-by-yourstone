import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const uiDir = join(__dirname, "..");

// Objectif 10 du sprint R-002.L : "un composant UI ne doit pas appeler
// Application ou le Repository directement" — vérifié ici pour les
// composants effectivement extraits (charts.jsx) et leur seule dépendance
// (tokens.js). Un composant purement présentationnel ne doit connaître ni
// Application, ni Persistence, ni le Financial Engine, ni localStorage.
const FORBIDDEN_PATTERNS = [
  [/from\s+["'].*\/application/i, "import Application"],
  [/from\s+["'].*\/persistence/i, "import Persistence"],
  [/from\s+["'].*\/engine/i, "import Financial Engine"],
  [/\blocalStorage\b/, "localStorage"],
  [/\bcreateApplication\b/, "createApplication"],
];

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

test("charts.jsx et tokens.js (composants UI extraits) ne dépendent ni d'Application, ni de Persistence, ni du Financial Engine, ni de localStorage", () => {
  const files = ["charts.jsx", "tokens.js"].map((f) => join(uiDir, f));
  const offenses = [];
  for (const file of files) {
    const content = stripComments(readFileSync(file, "utf8"));
    for (const [pattern, label] of FORBIDDEN_PATTERNS) {
      if (pattern.test(content)) offenses.push(`${file} : ${label}`);
    }
  }
  assert.deepEqual(offenses, []);
});

test("tokens.js n'a aucune dépendance (ni React, ni ailleurs) — juste des valeurs", () => {
  const content = readFileSync(join(uiDir, "tokens.js"), "utf8");
  assert.equal(/^import /m.test(content), false);
});
