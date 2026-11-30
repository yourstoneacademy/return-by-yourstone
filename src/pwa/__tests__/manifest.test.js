import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// Sprint 45 — manifest, index.html et icônes : champs obligatoires, fichiers réels, tailles exactes, usage « maskable » justifié, aucun asset Compass.
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const pub = (p) => join(racine, "public", p);
const manifest = JSON.parse(readFileSync(pub("manifest.webmanifest"), "utf8"));
const html = readFileSync(join(racine, "index.html"), "utf8");
const dimPng = (f) => { const b = readFileSync(f); assert.equal(b.slice(1, 4).toString(), "PNG", f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test("Manifest — valeurs attendues du sprint et champs d'installation obligatoires", () => {
  assert.equal(manifest.name, "Return by YourStone"); assert.equal(manifest.short_name, "Return"); assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color.toUpperCase(), "#FF1949", "rose YourStone"); assert.match(manifest.background_color, /^#[0-9A-Fa-f]{6}$/);
  assert.equal(manifest.scope, "./"); assert.ok(manifest.start_url.startsWith("./"), "start_url dans le scope"); assert.equal(manifest.id, "./");
  assert.ok(manifest.description.length > 10 && manifest.lang === "fr");
});

test("Icônes du manifest — fichiers existants, dimensions réelles = tailles déclarées, 192 et 512 présentes, types PNG", () => {
  const tailles = new Set();
  for (const ic of manifest.icons) {
    const f = pub(ic.src); assert.ok(existsSync(f), `${ic.src} existe`); assert.equal(ic.type, "image/png");
    const [w, h] = dimPng(f); assert.equal(ic.sizes, `${w}x${h}`, `${ic.src} : taille réelle ${w}x${h}`); tailles.add(`${w}x${h}:${ic.purpose}`);
  }
  assert.ok(tailles.has("192x192:any") && tailles.has("512x512:any"), "192 et 512 pour l'installation");
});

test("Maskable — un seul fichier, la composition stricte des couches Android adaptive du pack (aucune retouche) ; les icônes « any » ne sont jamais déclarées maskable", () => {
  const masks = manifest.icons.filter((i) => i.purpose.includes("maskable"));
  assert.equal(masks.length, 1); assert.equal(masks[0].src, "icons/return-maskable-432.png");
  for (const i of manifest.icons.filter((x) => !x.purpose.includes("maskable"))) assert.equal(i.purpose, "any");
  assert.match(readFileSync(pub("icons/README.txt"), "utf8"), /composition STRICTE des deux couches Android adaptive/);
});

test("Fichiers d'icônes — uniquement Return (aucun asset Compass), dimensions des favicons et de l'Apple Touch Icon, favicon.ico présent", () => {
  const fichiers = readdirSync(pub("icons"));
  assert.ok(fichiers.every((f) => /^return-/.test(f) || f === "README.txt"), fichiers.join(","));
  assert.ok(!fichiers.some((f) => /compass/i.test(f)));
  assert.deepEqual(dimPng(pub("icons/return-16.png")), [16, 16]); assert.deepEqual(dimPng(pub("icons/return-32.png")), [32, 32]); assert.deepEqual(dimPng(pub("icons/return-app-rose-180.png")), [180, 180]);
  assert.ok(existsSync(pub("favicon.ico")) && readFileSync(pub("favicon.ico")).readUInt16LE(2) === 1, "favicon.ico valide (type icône)");
});

test("index.html — titre de marque, viewport, manifest, theme-color, favicons, Apple Touch Icon et métadonnées iOS ; tous les fichiers référencés existent", () => {
  assert.match(html, /<title>Return by YourStone<\/title>/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/);
  assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(html, /<meta name="theme-color" content="#FF1949"/i);
  assert.match(html, /rel="apple-touch-icon" sizes="180x180" href="\/icons\/return-app-rose-180\.png"/);
  assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/); assert.match(html, /name="apple-mobile-web-app-title" content="Return"/);
  const refs = [...html.matchAll(/href="(\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 5);
  for (const r of refs) assert.ok(existsSync(pub(r.slice(1))), `${r} existe dans public/`);
  assert.ok(existsSync(join(racine, "public", "sw.js")) && existsSync(pub("manifest.webmanifest")));
});

test("Aucune dépendance ajoutée pour la PWA ; Service Worker sans bibliothèque externe", () => {
  const pkg = JSON.parse(readFileSync(join(racine, "package.json"), "utf8"));
  const toutes = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  assert.ok(!toutes.some((d) => /workbox|vite-plugin-pwa|pwa/i.test(d)), toutes.join(","));
  assert.doesNotMatch(readFileSync(pub("sw.js"), "utf8"), /importScripts|workbox/);
});

test("Isolation — les modules PWA ne touchent ni localStorage, ni sessionStorage, ni IndexedDB, ni les repositories / la persistance des études", () => {
  for (const f of ["pwaStore.js", "pwa.js", "PwaLayer.jsx"]) {
    const src = readFileSync(join(racine, "src", "pwa", f), "utf8").replace(/\/\/.*$/gm, "");
    assert.doesNotMatch(src, /localStorage|sessionStorage|indexedDB|persistence|repository|Repository/, f);
    assert.doesNotMatch(src, /engine\/|domain\/|application\//, `${f} : aucune logique métier`);
  }
});
