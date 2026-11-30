import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const engineRoot = join(__dirname, "..");

const FORBIDDEN_PATTERNS = [
  [/from\s+["']react["']/i, "import React"],
  [/\breact-dom\b/i, "import ReactDOM"],
  [/\blocalStorage\b/, "localStorage"],
  [/\bsessionStorage\b/, "sessionStorage"],
  [/\bsupabase\b/i, "Supabase"],
  [/\banthropic\b/i, "Anthropic / appel IA"],
  [/\bdocument\./, "accès direct au DOM (document.*)"],
  [/\bwindow\./, "accès direct au navigateur (window.*)"],
  // Heuristique JSX stricte : tag sur une seule ligne, refermé par > ou />,
  // ou tag fermant </Nom>. `[^\n<>]` (pas de saut de ligne) évite les faux
  // positifs sur des comparaisons multi-lignes comme `a<b` ... `x>y` plus
  // loin dans le fichier (le moteur contient beaucoup de `<`/`>` numériques).
  [/<\/[A-Za-z][\w.]*>|<[A-Za-z][\w.]*(\s[^\n<>]*)?\/?>/, "syntaxe JSX"],
  [/\buseState\b|\buseEffect\b|\buseMemo\b/, "hook React"],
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

test("le Financial Engine ne dépend ni de React, ni du stockage, ni du DOM, ni de l'IA", () => {
  const files = collectSourceFiles(engineRoot);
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
