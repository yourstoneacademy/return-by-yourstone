// Plugin Vite (Sprint 45) : après le build, calcule la liste de pré-cache et l'empreinte de version, et les injecte dans dist/sw.js (modèle : public/sw.js).
// Aucune dépendance externe. Fonctions pures exportées pour les tests.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

const EXCLUS = [/^sw\.js$/, /\.map$/, /(^|\/)README\.txt$/];

// Liste de pré-cache : chemins relatifs au scope, sans le service worker, sans sourcemaps ni README ; l'entrée "./" est le shell (index.html servi à la racine).
export function listePrecache(fichiers) {
  const propres = fichiers.map((f) => f.split(sep).join("/").replace(/\\/g, "/")).filter((f) => !EXCLUS.some((re) => re.test(f))).sort();
  return ["./", ...propres];
}

// Empreinte de version : change dès qu'un fichier pré-caché change (chemin + contenu).
export function empreinte(entrees) {
  const h = createHash("sha256");
  for (const [chemin, contenu] of entrees) { h.update(chemin); h.update("\0"); h.update(contenu); h.update("\0"); }
  return h.digest("hex").slice(0, 12);
}

export function injecterServiceWorker(source, liste, revision) {
  if (!source.includes('"__SW_REVISION__"') || !/\/\*__SW_PRECACHE__\*\/ \[\]/.test(source)) throw new Error("Modèle de service worker invalide : repères __SW_REVISION__ / __SW_PRECACHE__ introuvables.");
  return source.replace('"__SW_REVISION__"', JSON.stringify(revision)).replace(/\/\*__SW_PRECACHE__\*\/ \[\]/, JSON.stringify(liste, null, 2));
}

function parcourir(dossier) {
  return readdirSync(dossier).flatMap((nom) => { const p = join(dossier, nom); return statSync(p).isDirectory() ? parcourir(p) : [p]; });
}

export function returnServiceWorker() {
  let outDir = "";
  return {
    name: "return-service-worker",
    apply: "build",
    configResolved(config) { outDir = resolve(config.root, config.build.outDir); },
    closeBundle() {
      const swPath = join(outDir, "sw.js");
      if (!existsSync(swPath)) throw new Error("dist/sw.js introuvable : public/sw.js doit être copié par Vite.");
      const fichiers = parcourir(outDir).map((p) => relative(outDir, p));
      const liste = listePrecache(fichiers);
      const revision = empreinte(liste.filter((p) => p !== "./").map((p) => [p, readFileSync(join(outDir, p))]));
      writeFileSync(swPath, injecterServiceWorker(readFileSync(swPath, "utf8"), liste, revision));
      // eslint-disable-next-line no-console
      console.log(`[return-sw] ${liste.length} fichiers pré-cachés — révision ${revision}`);
    },
  };
}
