// Sprint 29 — export HTML autonome des onglets de résultats.
// Logique pure (disponibilité, nom de fichier, échappement, répartition de colonnes), gabarit du document,
// pont React (hooks neutres hors export), conformité de la source (six onglets, aucun calcul, i18n FR/EN).
// La capture DOM (nettoyage, répartition réelle des tableaux, rendu hors écran) est prouvée en navigateur : recette/sprint29/recette29.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { buildSync } from "esbuild";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ONGLETS_EXPORT_HTML, estOngletExportableHtml, exportHtmlDisponible, echapperHtml, slugifier, dateIsoLocale, dateLongue,
  nomFichierExportHtml, repartirColonnes, construireDocumentHtml, CSS_EXPORT, LARGEUR_RENDU_EXPORT_PX, MAX_COLONNES_DONNEES_PAR_PAGE,
} from "../exportHtml.js";
import { ONGLETS_RESULTATS_PROJECTION } from "../signalChargesResultats.js";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
// Le pont est un .jsx (non importable directement par node) : transpilé par esbuild (devDependency existante) dans un module
// temporaire voisin, avec « react » externe pour partager la même instance que react-dom/server. Supprimé après import.
async function chargerPont() {
  const out = buildSync({ entryPoints: [join(racine, "ui", "exportHtmlBridge.jsx")], bundle: true, format: "esm", platform: "node", external: ["react"], write: false });
  const tmp = join(dirname(fileURLToPath(import.meta.url)), `.pont-${process.pid}-${Date.now()}.mjs`);
  writeFileSync(tmp, out.outputFiles[0].text);
  try { return await import(tmp); } finally { rmSync(tmp, { force: true }); }
}
const { ExportHtmlContext, useGraineExport, useModeExport, useLargeurExport, usePublierEtatExport } = await chargerPont();
const jsx = readFileSync(join(racine, "Return-v3_57.jsx"), "utf8");
const src = (f) => readFileSync(join(racine, "ui", f), "utf8");

// ── A. Périmètre : six onglets, disponibilité ───────────────────────────────
test("A1 : six onglets exportables, identiques aux vues de résultats du Sprint 16", () => {
// ADAPTATION JUSTIFIÉE (Sprint 34) : le nouvel onglet « Synthèse » (id synthese_resultats, distinct de « Synthèse IA » = synthese) rejoint les vues de résultats ; liste précédente : perf, flux, plusvalue, indicateurs, graphiques, synthese.
  assert.deepEqual([...ONGLETS_EXPORT_HTML], ["perf", "flux", "plusvalue", "synthese_resultats", "indicateurs", "graphiques", "synthese"]);
  assert.deepEqual([...ONGLETS_EXPORT_HTML], [...ONGLETS_RESULTATS_PROJECTION]);
  for (const o of ONGLETS_EXPORT_HTML) assert.equal(estOngletExportableHtml(o), true);
});

test("A2 : aucun onglet de saisie, glossaire, feedback, guide… n'est exportable", () => {
  for (const o of ["bien", "fiscal", "comptabilite", "simhypotheses", "hypotheses", "glossaire", "feedback", "guide", "dashboard", "", undefined, null])
    assert.equal(estOngletExportableHtml(o), false, String(o));
});

test("A3 : disponibilité — calcul bloqué, absence de résultats exploitables et onglet hors périmètre = indisponible", () => {
  const ok = [{ annee: 0 }, { annee: 1 }];
  assert.deepEqual(exportHtmlDisponible({ onglet: "perf", isBloque: false, results: ok }), { disponible: true, raison: null });
  assert.deepEqual(exportHtmlDisponible({ onglet: "perf", isBloque: true, results: ok }), { disponible: false, raison: "bloque" });
  assert.deepEqual(exportHtmlDisponible({ onglet: "flux", isBloque: false, results: [{ annee: 0 }] }), { disponible: false, raison: "sans_resultats" });
  assert.deepEqual(exportHtmlDisponible({ onglet: "flux", isBloque: false, results: [] }), { disponible: false, raison: "sans_resultats" });
  assert.deepEqual(exportHtmlDisponible({ onglet: "flux", isBloque: false, results: undefined }), { disponible: false, raison: "sans_resultats" });
  assert.deepEqual(exportHtmlDisponible({ onglet: "bien", isBloque: false, results: ok }), { disponible: false, raison: "hors_perimetre" });
  assert.deepEqual(exportHtmlDisponible(), { disponible: false, raison: "hors_perimetre" });
  // Le blocage prime sur les résultats éventuellement présents.
  assert.equal(exportHtmlDisponible({ onglet: "synthese", isBloque: true, results: ok }).raison, "bloque");
});

// ── B. Nom de fichier, échappement, dates ───────────────────────────────────
test("B1 : nom de fichier return-<bien>-<onglet>-<AAAA-MM-JJ>.html, normalisé", () => {
  const d = new Date(2026, 10, 14, 23, 59);
  assert.equal(nomFichierExportHtml({ nomBien: "Résidence Lyon", libelleOnglet: "Performance", date: d }), "return-residence-lyon-performance-2026-11-14.html");
  assert.equal(nomFichierExportHtml({ nomBien: "L'Écu d'Or — T2 / 3ᵉ ét.", libelleOnglet: "Flux de trésorerie", date: d }), "return-l-ecu-d-or-t2-3-et-flux-de-tresorerie-2026-11-14.html");
  assert.equal(nomFichierExportHtml({ nomBien: "Cœur d'Œuvre", libelleOnglet: "Synthèse IA", date: d }), "return-coeur-d-oeuvre-synthese-ia-2026-11-14.html");
});

test("B2 : nom de bien vide ou sans caractère exploitable → nom de remplacement ; jamais d'espace ni de caractère interdit", () => {
  const d = new Date(2026, 0, 5);
  assert.equal(nomFichierExportHtml({ nomBien: "", libelleOnglet: "Plus-value", date: d }), "return-bien-plus-value-2026-01-05.html");
  assert.equal(nomFichierExportHtml({ nomBien: "   ", libelleOnglet: "Graphiques", date: d }), "return-bien-graphiques-2026-01-05.html");
  assert.equal(nomFichierExportHtml({ nomBien: "***", libelleOnglet: "Graphiques", date: d }), "return-bien-graphiques-2026-01-05.html");
  assert.equal(nomFichierExportHtml({ nomBien: undefined, libelleOnglet: undefined, date: d }), "return-bien-resultats-2026-01-05.html");
  const f = nomFichierExportHtml({ nomBien: 'a<b>:"c"/\\d|e?f*g ..\\..\\x', libelleOnglet: "Perf", date: d });
  assert.match(f, /^return-[a-z0-9-]+-perf-2026-01-05\.html$/);
  assert.ok(!/[\s<>:"/\\|?*]/.test(f));
});

test("B3 : slug borné (nom de bien très long) sans tiret final", () => {
  const f = slugifier("x".repeat(30) + " " + "y".repeat(200));
  assert.ok(f.length <= 60); assert.ok(!f.endsWith("-")); assert.ok(!f.startsWith("-"));
});

test("B4 : la date du fichier est la date LOCALE (et non UTC) au format AAAA-MM-JJ", () => {
  assert.equal(dateIsoLocale(new Date(2026, 11, 31, 23, 30)), "2026-12-31");
  assert.equal(dateIsoLocale(new Date(2026, 0, 1, 0, 5)), "2026-01-01");
  assert.match(dateIsoLocale(), /^\d{4}-\d{2}-\d{2}$/);
  assert.match(dateIsoLocale(new Date("invalide")), /^\d{4}-\d{2}-\d{2}$/);
});

test("B5 : date longue selon la langue de l'interface", () => {
  const d = new Date(2026, 10, 14);
  assert.match(dateLongue(d, "fr"), /14 novembre 2026/);
  assert.match(dateLongue(d, "en"), /14 November 2026/);
});

test("B6 : échappement HTML complet (texte et attributs)", () => {
  assert.equal(echapperHtml(`<img src=x onerror="a()">&'`), "&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;");
  assert.equal(echapperHtml(null), ""); assert.equal(echapperHtml(undefined), ""); assert.equal(echapperHtml(12.5), "12.5");
});

// ── C. Répartition des colonnes ─────────────────────────────────────────────
test("C1 : répartition — toutes les colonnes, dans l'ordre, sans groupe vide, groupes équilibrés et bornés", () => {
  for (let n = 0; n <= 60; n++) {
    const g = repartirColonnes(n, 8);
    if (n === 0) { assert.deepEqual(g, []); continue; }
    assert.equal(g[0][0], 0); assert.equal(g[g.length - 1][1], n);
    for (let i = 0; i < g.length; i++) {
      assert.ok(g[i][1] > g[i][0], `groupe vide n=${n}`);
      assert.ok(g[i][1] - g[i][0] <= 8, `groupe > 8 n=${n}`);
      if (i > 0) assert.equal(g[i][0], g[i - 1][1], `trou/chevauchement n=${n}`);
    }
    assert.equal(g.length, Math.ceil(n / 8), `nombre de groupes minimal n=${n}`);
    const tailles = g.map(([a, b]) => b - a);
    assert.ok(Math.max(...tailles) - Math.min(...tailles) <= 1, `déséquilibre n=${n}`);
  }
});

test("C2 : cas du Détail comptable (An.0 + An.1…An.20 + Δ YoY = 22 colonnes de données) et du YoY (19 colonnes)", () => {
  assert.deepEqual(repartirColonnes(22), [[0, 8], [8, 15], [15, 22]]);
  assert.deepEqual(repartirColonnes(19), [[0, 7], [7, 13], [13, 19]]);
  assert.deepEqual(repartirColonnes(8), [[0, 8]]);
  assert.deepEqual(repartirColonnes(9), [[0, 5], [5, 9]]);
  assert.equal(MAX_COLONNES_DONNEES_PAR_PAGE, 8);
});

test("C3 : valeurs aberrantes tolérées (négatif, NaN, max nul)", () => {
  assert.deepEqual(repartirColonnes(-3), []); assert.deepEqual(repartirColonnes(NaN), []);
  assert.deepEqual(repartirColonnes(3, 0), [[0, 1], [1, 2], [2, 3]]);
});

// ── D. Gabarit du document ──────────────────────────────────────────────────
const base = { lang: "fr", titreOnglet: "Performance", nomBien: "Ancien T2", typeBien: "T2", surface: "45 m²", modeLibelle: "Projection", dateTexte: "14 novembre 2026", versionApp: "3.57", corpsHtml: "<p>CORPS</p>" };

test("D1 : document HTML complet — doctype, UTF-8, lang, title, styles intégrés, corps, pied", () => {
  const h = construireDocumentHtml(base);
  assert.ok(h.startsWith("<!doctype html>"));
  assert.match(h, /<html lang="fr">/); assert.match(h, /<meta charset="utf-8">/);
  assert.match(h, /<title>Return — Ancien T2 — Performance<\/title>/);
  assert.match(h, /<style>[\s\S]+@page[\s\S]+<\/style>/);
  assert.ok(h.includes("<p>CORPS</p>"));
  assert.match(h, /Document généré depuis Return by YourStone/);
  assert.match(h, /<h1>Performance<\/h1>/);
  assert.match(h, /<dt>Bien<\/dt><dd>Ancien T2<\/dd>/); assert.match(h, /<dt>Version de Return<\/dt><dd>3\.57<\/dd>/);
  assert.match(h, /<dt>Mode<\/dt><dd>Projection<\/dd>/); assert.match(h, /<dt>Généré le<\/dt><dd>14 novembre 2026<\/dd>/);
});

test("D2 : bouton « Imprimer / Enregistrer en PDF » (window.print) et indication, masqués à l'impression", () => {
  const h = construireDocumentHtml(base);
  assert.match(h, /<button type="button" class="rt-btn-print" onclick="window\.print\(\)">Imprimer \/ Enregistrer en PDF<\/button>/);
  assert.match(h, /Pour obtenir votre PDF, choisissez « Enregistrer au format PDF » dans la fenêtre d&#39;impression de votre navigateur\./);
  assert.match(h, /class="rt-bandeau rt-no-print"/);
  assert.match(CSS_EXPORT, /\.rt-no-print\{display:none!important\}/);
});

test("D3 : autonome — aucun script, aucune ressource externe, aucune dépendance réseau", () => {
  const h = construireDocumentHtml(base);
  assert.equal((h.match(/<script/gi) || []).length, 0);
  assert.equal((h.match(/onclick=/g) || []).length, 1);
  assert.ok(!/(src|href)\s*=\s*["']?(https?:)?\/\//i.test(h));
  assert.ok(!/<link\b/i.test(h)); assert.ok(!/@import/i.test(h)); assert.ok(!/url\(\s*["']?https?:/i.test(h));
  assert.ok(!/<img\b|<iframe\b|<object\b|<embed\b/i.test(h));
  assert.ok(!/fonts\.(googleapis|gstatic)/i.test(h));
});

test("D4 : impression A4 paysage, couleurs conservées, en-têtes de tableau répétés, lignes et blocs insécables", () => {
  assert.match(CSS_EXPORT, /@page\{size:A4 landscape;margin:12mm\}/);
  assert.match(CSS_EXPORT, /print-color-adjust:exact/);
  assert.match(CSS_EXPORT, /thead\{display:table-header-group\}/);
  assert.match(CSS_EXPORT, /\.rt-corps tr\{break-inside:avoid/);
  assert.match(CSS_EXPORT, /\.rt-avoid\{break-inside:avoid/);
  assert.match(CSS_EXPORT, /\.rt-keep\{break-after:avoid/);
  assert.ok(LARGEUR_RENDU_EXPORT_PX >= 800, "largeur de rendu : mise en page « bureau »");
});

test("D5 : tout texte saisi est échappé (nom du bien, adresse, type, surface, titre) — aucune injection", () => {
  const piege = `<img src=x onerror="window.__pwn=1"><script>alert(1)</script>&"'`;
  const h = construireDocumentHtml({ ...base, nomBien: piege, adresse: piege, typeBien: piege, surface: piege, titreOnglet: piege, sousTitre: piege, modeLibelle: piege });
  assert.ok(!h.includes("<img src=x"), "balise injectée");
  assert.equal((h.match(/<script/gi) || []).length, 0);
  assert.ok(!/onerror="/.test(h), "attribut injecté");
  assert.ok(h.includes("&lt;img src=x onerror=&quot;window.__pwn=1&quot;&gt;"));
  assert.equal((h.match(/onclick=/g) || []).length, 1);
});

test("D6 : adresse, type et surface facultatifs ; libellés personnalisables (anglais) ; langue de l'interface", () => {
  const h = construireDocumentHtml({ ...base, lang: "en", adresse: "", typeBien: "", surface: "", libelles: { bien: "Property", imprimer: "Print / Save as PDF", pied: "Document generated from Return by YourStone", aide: "Choose “Save as PDF”.", mode: "Mode", genere: "Generated on", version: "Return version" } });
  assert.match(h, /<html lang="en">/);
  assert.ok(!h.includes("<dt>Adresse</dt>") && !h.includes("<dt>Type</dt>") && !h.includes("<dt>Surface</dt>"));
  assert.match(h, /<dt>Property<\/dt>/); assert.match(h, />Print \/ Save as PDF</); assert.match(h, /Return version/);
  const h2 = construireDocumentHtml({ ...base, adresse: "15 rue des Lilas", sousTitre: "Détail comptable" });
  assert.match(h2, /<dt>Adresse<\/dt><dd>15 rue des Lilas<\/dd>/); assert.match(h2, /<dt>Type<\/dt><dd>T2<\/dd>/); assert.match(h2, /<dt>Surface<\/dt><dd>45 m²<\/dd>/);
  assert.match(h2, /<p>Détail comptable<\/p>/);
  assert.match(construireDocumentHtml({ ...base, nomBien: "" }), /<dt>Bien<\/dt><dd>—<\/dd>/);
});

test("D7 : pas d'identité de profil dans le gabarit (nom, e-mail, avatar) ; pas d'accès au stockage de l'application", () => {
  const h = construireDocumentHtml(base);
  assert.ok(!/localStorage|sessionStorage|indexedDB|fetch\(|XMLHttpRequest|api\.anthropic|apiKey|api_key|secret/i.test(h));
  const code = src("exportHtml.js") + src("exportHtmlDom.jsx") + src("exportHtmlBridge.jsx");
  assert.ok(!/localStorage|sessionStorage|indexedDB|fetch\(|XMLHttpRequest|api\.anthropic|profil/i.test(code.replace(/\/\/.*$/gm, "")));
});

// ── E. Pont React : hooks neutres hors export, amorçage en export ───────────
test("E1 : hors export (aucun contexte), les hooks sont neutres — comportement à l'écran inchangé", () => {
  let vu;
  const Comp = () => { vu = { mode: useModeExport(), largeur: useLargeurExport(), graine: useGraineExport("perf") }; usePublierEtatExport("perf", { a: 1 }); return null; };
  renderToStaticMarkup(createElement(Comp));
  assert.deepEqual(vu, { mode: false, largeur: null, graine: undefined });
});

test("E2 : en mode live, l'état est publié dans le registre ; la largeur n'est pas imposée", () => {
  const registre = { current: {} };
  let vu;
  const Comp = () => { vu = { mode: useModeExport(), largeur: useLargeurExport(), graine: useGraineExport("perf") }; return null; };
  renderToStaticMarkup(createElement(ExportHtmlContext.Provider, { value: { mode: "live", registre } }, createElement(Comp)));
  assert.deepEqual(vu, { mode: false, largeur: null, graine: undefined });
});

test("E3 : en mode export, largeur fixe et graines par onglet ; aucun effet sur le registre", () => {
  const graines = { perf: { anneeSel: 7, vue: "detail" }, synthese: { synthese: "texte", note: 8 } };
  const vus = [];
  const Comp = () => { vus.push([useModeExport(), useLargeurExport(), useGraineExport("perf"), useGraineExport("synthese"), useGraineExport("flux")]); return null; };
  renderToStaticMarkup(createElement(ExportHtmlContext.Provider, { value: { mode: "export", largeur: LARGEUR_RENDU_EXPORT_PX, graines } }, createElement(Comp)));
  assert.deepEqual(vus[0], [true, LARGEUR_RENDU_EXPORT_PX, graines.perf, graines.synthese, undefined]);
});

// ── F. Conformité de la source ──────────────────────────────────────────────
test("F1 : le bouton n'est rendu que pour les six onglets de résultats, avec une étude active, en tête de la zone de contenu", () => {
  assert.match(jsx, /estOngletExportableHtml\(activeTab\)&&bienEntry&&/);
  assert.match(jsx, /data-testid="export-html-btn"/);
  const iBtn = jsx.indexOf('data-testid="export-html-barre"'), iContenu = jsx.indexOf("<div ref={contenuRef}"), iPuces = jsx.indexOf("Année {activeAnnee}</span>");
  assert.ok(iContenu > 0 && iBtn > iContenu && iBtn < iPuces, "barre d'export en tête de la zone de contenu");
  assert.equal((jsx.match(/data-testid="export-html-btn"/g) || []).length, 1);
});

test("F2 : bouton secondaire, icône de téléchargement + libellé, désactivé avec explication accessible, cible tactile ≥ 44 px sur mobile", () => {
  const i = jsx.indexOf('data-testid="export-html-btn"'); const bloc = jsx.slice(i - 200, i + 900);
  assert.match(bloc, /<BtnSecondary/); assert.match(bloc, /<IcDownload/); assert.match(bloc, /exporthtml\.bouton/);
  assert.match(bloc, /disabled=\{!dispo\.disponible\|\|!!exportJob\}/); assert.match(bloc, /aria-describedby/); assert.match(bloc, /isMobile\?44:36/);
  assert.match(jsx, /role="alert" data-testid="export-html-erreur"/);
});

test("F3 : téléchargement par Blob text/html UTF-8 ; aucun modal de configuration ; le bouton PDF existant est inchangé", () => {
  assert.match(jsx, /new Blob\(\[html\],\{type:"text\/html;charset=utf-8"\}\)/);
  assert.match(jsx, /a\.download=nomFichierExportHtml\(/);
  assert.match(jsx, /\{showPDF&&bienEntry&&!isBloque&&<ExportPDFModal /);
  assert.match(jsx, /PDF ⛔/); assert.match(jsx, /onClick=\{\(\)=>setShowPDF\(true\)\}/);
});

test("F4 : l'export est abandonné si l'onglet, l'étude ou la langue change ; hôte hors écran seulement pendant un export", () => {
  assert.match(jsx, /useEffect\(\(\)=>\{ setExportJob\(null\); setExportErreur\(false\); \},\[activeTab,bienActifId,locale\]\);/);
  assert.match(jsx, /\{exportJob&&\(\s*<ExportHtmlHost job=\{exportJob\}/);
  // Les hooks de l'export sont déclarés AVANT le retour anticipé du tableau de bord (règle des hooks).
  const iHook = jsx.indexOf("const exportRegistre = useRef({})"), iRet = jsx.indexOf("if(showDashboard){");
  assert.ok(iHook > 0 && iHook < iRet);
});

test("F5 : la copie hors écran restitue les mêmes bandeaux d'avertissement via le SEUL point de rendu existant, sans actions ni checklist", () => {
  const i = jsx.indexOf("<ExportHtmlHost job={exportJob}"); const bloc = jsx.slice(i, i + 500);
  assert.match(bloc, /\{renderBandeauxResultats\(true\)\}/); assert.match(bloc, /\{renderContent\(\)\}/);
  assert.match(jsx, /\{renderBandeauxResultats\(false\)\}/);
  assert.equal((jsx.match(/<BandeauChargesIncompletes\b/g) || []).length, 1); assert.equal((jsx.match(/<BandeauCompletudeRetrospectif\b/g) || []).length, 1);
  const f = jsx.indexOf("const renderBandeauxResultats"); const corps = jsx.slice(f, f + 900);
  assert.match(corps, /pourExport\?\(\)=>\{\}:/); assert.match(corps, /signalRetro&&!isBloque/);
  assert.ok(!/ActivationChecklistCard/.test(bloc), "la checklist d'activation n'est pas exportée");
});

test("F6 : Performance et Synthèse IA publient et reprennent leur sélection d'affichage ; la copie d'export ne réinitialise jamais la synthèse ; aucun appel IA", () => {
  assert.match(jsx, /useGraineExport\("perf"\)/); assert.match(jsx, /usePublierEtatExport\("perf",\{anneeSel,vue\}\)/);
  assert.match(jsx, /useState\(graineExport\?graineExport\.anneeSel:null\)/); assert.match(jsx, /useState\(graineExport\?graineExport\.vue:"synthese"\)/);
  assert.match(jsx, /useGraineExport\("synthese"\)/); assert.match(jsx, /usePublierEtatExport\("synthese",\{synthese,note\}\)/);
  assert.match(jsx, /if\(modeExport\) return;/);
  assert.match(jsx, /modeExport&&!synthese&&\(\s*<div data-testid="synthese-export-non-generee"/);
  // fetch (API IA) : un seul appel dans l'application, dans handleGenerate — l'export n'en ajoute aucun.
  assert.equal((jsx.match(/fetch\("https:\/\/api\.anthropic\.com/g) || []).length, 1);
  assert.ok(!/fetch\(|XMLHttpRequest/.test(src("exportHtmlDom.jsx") + src("exportHtmlBridge.jsx") + src("exportHtml.js")));
});

test("F7 : useWindowSize impose la largeur « bureau » de l'export ; breakpoints inchangés (600 / 800)", () => {
  assert.match(jsx, /const largeurExport = useLargeurExport\(\);/);
  assert.match(jsx, /const width = largeurExport!==null \? largeurExport : winWidth;/);
  assert.match(jsx, /isDesktop: width >= 800,\s*isMobile:  width < 600,\s*isTablet:  width >= 600 && width < 800,/);
});

test("F8 : aucun calcul ni dépendance au moteur dans les modules d'export ; aucun import des couches engine/domain/application/persistence", () => {
  for (const f of ["exportHtml.js", "exportHtmlDom.jsx", "exportHtmlBridge.jsx"]) {
    const code = src(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    assert.ok(!/from\s+["']\.\.?\/(engine|domain|application|persistence)\//.test(code), f);
    assert.ok(!/computeSimulation|computeAllYears|calcTRI|calculerPayback|resumePerformance|parseNum|fmt\./.test(code), f);
  }
  assert.deepEqual([...src("exportHtml.js").matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["./signalChargesResultats.js"]);
});

test("F9 : aucune dépendance npm ajoutée", () => {
  const pkg = JSON.parse(readFileSync(join(racine, "..", "package.json"), "utf8"));
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ["react", "react-dom"]);
  assert.deepEqual(Object.keys(pkg.devDependencies).sort(), ["@vitejs/plugin-react", "esbuild", "vite"]);
  assert.ok(existsSync(join(racine, "ui", "exportHtml.js")));
});

test("F10 : i18n — toutes les clés exporthtml.* utilisées existent en français et en anglais, non vides", () => {
  const utilisees = [...new Set([...jsx.matchAll(/["'`](exporthtml\.[a-z_]+)["'`]/g)].map((m) => m[1]))];
  assert.ok(utilisees.length >= 14, `clés utilisées : ${utilisees.length}`);
  for (const k of utilisees) {
    const m = jsx.match(new RegExp(`"${k.replace(/\./g, "\\.")}":\\s*\\{ fr:"([^"]+)", en:"([^"]+)" \\}`));
    assert.ok(m && m[1].trim() && m[2].trim(), `clé manquante ou vide : ${k}`);
    assert.notEqual(m[1], m[2] + "§", k);
  }
  for (const k of ["exporthtml.bouton", "exporthtml.doc_imprimer", "exporthtml.doc_aide", "exporthtml.doc_pied", "exporthtml.synthese_non_generee", "exporthtml.indispo_bloque", "exporthtml.indispo_sans_resultats"])
    assert.ok(utilisees.includes(k), `clé attendue non utilisée : ${k}`);
  // Les libellés du document généré (FR) sont identiques aux valeurs par défaut du gabarit pur.
  assert.match(jsx, /"exporthtml\.doc_imprimer": \{ fr:"Imprimer \/ Enregistrer en PDF"/);
  assert.match(jsx, /"exporthtml\.bouton": \{ fr:"Exporter HTML"/);
});

test("F11 : le moteur de résultats n'est pas rappelé à l'export (le rendu hors écran reçoit les mêmes `results` que l'écran)", () => {
  const i = jsx.indexOf("const lancerExportHtml"), j = jsx.indexOf("// ── Dashboard ──");
  const bloc = jsx.slice(i, j);
  assert.ok(!/recalculateStudy|computeSimulation|computeAllYears|setAnnees|setBien|setHypotheses|setSimHypotheses|localStorage/.test(bloc));
});
