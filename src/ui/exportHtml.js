// ─── UI · exportHtml ────────────────────────────────────────────────────────
// Sprint 29 — export HTML autonome des onglets de résultats.
//
// Module PUR (aucun React, DOM ni stockage ; AUCUNE formule financière). Il porte :
//   • la liste des sept onglets exportables et la règle de disponibilité du bouton ;
//   • le nom du fichier (slug, date locale) ;
//   • l'échappement HTML de tout texte saisi par l'utilisateur ;
//   • la répartition des colonnes d'un tableau large en groupes d'impression ;
//   • le gabarit du document HTML autonome (en-tête, bandeau d'impression, feuille de style écran + impression).
// La capture du contenu de l'onglet (DOM) est dans exportHtmlDom.jsx ; l'état à restituer est transmis par
// exportHtmlBridge.jsx. Aucun calcul n'est refait ici : le corps du document est le rendu réel de l'onglet.

import { ONGLETS_RESULTATS_PROJECTION } from "./signalChargesResultats.js";

// Les sept vues de résultats (mêmes identifiants que signalChargesResultats.js — source unique).
export const ONGLETS_EXPORT_HTML = ONGLETS_RESULTATS_PROJECTION;

// Largeur (px) à laquelle l'onglet est rendu hors écran pour l'export : ≈ largeur utile d'une page A4 paysage
// (297 mm − 2 × 12 mm de marge ≈ 1031 px à 96 dpi). Indépendante de l'écran de l'utilisateur (≥ 800 px = mise en page « bureau »).
export const LARGEUR_RENDU_EXPORT_PX = 1040;

// Au-delà de ce nombre de colonnes de données (hors colonne des libellés), un tableau est réparti en groupes.
export const MAX_COLONNES_DONNEES_PAR_PAGE = 8;

export function estOngletExportableHtml(onglet) {
  return ONGLETS_EXPORT_HTML.includes(onglet);
}

// Disponibilité du bouton. Aucun export « trompeur » : calcul bloqué ou aucune année d'exploitation → indisponible.
// → { disponible: true } | { disponible: false, raison: "bloque" | "sans_resultats" | "hors_perimetre" }
export function exportHtmlDisponible({ onglet, isBloque, results } = {}) {
  if (!estOngletExportableHtml(onglet)) return { disponible: false, raison: "hors_perimetre" };
  if (isBloque) return { disponible: false, raison: "bloque" };
  const exploitation = Array.isArray(results) ? results.filter((r) => r && r.annee > 0) : [];
  if (exploitation.length < 1) return { disponible: false, raison: "sans_resultats" };
  return { disponible: true, raison: null };
}

// Échappement HTML (texte ET valeur d'attribut entre guillemets).
export function echapperHtml(valeur) {
  return String(valeur == null ? "" : valeur)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Slug de nom de fichier : accents normalisés, minuscules, [a-z0-9-], pas de tirets en tête/queue ni doublés.
export function slugifier(texte, repli = "") {
  const s = String(texte == null ? "" : texte)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/œ/gi, "oe").replace(/æ/gi, "ae")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return s || repli;
}

// Date locale (et non UTC) au format AAAA-MM-JJ.
export function dateIsoLocale(date) {
  const d = date instanceof Date && !isNaN(date) ? date : new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function dateLongue(date, locale) {
  const d = date instanceof Date && !isNaN(date) ? date : new Date();
  try {
    return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(d);
  } catch {
    return dateIsoLocale(d);
  }
}

// return-<bien>-<onglet>-<AAAA-MM-JJ>.html
export function nomFichierExportHtml({ nomBien, libelleOnglet, date } = {}) {
  return `return-${slugifier(nomBien, "bien")}-${slugifier(libelleOnglet, "resultats")}-${dateIsoLocale(date)}.html`;
}

// Répartition de `nbDonnees` colonnes en groupes équilibrés de `max` colonnes au plus. → [[début, fin[, …]
// Toutes les colonnes sont conservées, dans l'ordre ; jamais de groupe vide.
export function repartirColonnes(nbDonnees, max = MAX_COLONNES_DONNEES_PAR_PAGE) {
  const n = Math.max(0, Math.floor(Number(nbDonnees) || 0));
  const m = Math.max(1, Math.floor(Number(max) || 1));
  if (n === 0) return [];
  if (n <= m) return [[0, n]];
  const k = Math.ceil(n / m);
  const base = Math.floor(n / k), reste = n % k;
  const groupes = [];
  let debut = 0;
  for (let i = 0; i < k; i++) {
    const taille = base + (i < reste ? 1 : 0);
    groupes.push([debut, debut + taille]);
    debut += taille;
  }
  return groupes;
}

// Feuille de style du document exporté : écran + impression A4 paysage. Aucune ressource externe.
export const CSS_EXPORT = `
:root{--noir:#1C1917;--brun:#3D3A36;--gris:#5C5A57;--fond:#F9F8F6;--bord:#E8E5E0;--rose:#FF1949;--or:#CDA34F}
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:#EFEDE9;color:var(--noir);font-family:"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;font-size:13px;line-height:1.5;-webkit-font-smoothing:antialiased}
.rt-corps *{font-family:inherit}
.rt-bandeau{max-width:1100px;margin:16px auto 0;padding:12px 18px;display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;background:#fff;border:1px solid var(--bord);border-radius:6px}
.rt-bandeau p{margin:0;flex:1 1 260px;font-size:12px;color:var(--gris)}
.rt-btn-print{background:var(--rose);color:#fff;border:0;border-radius:3px;padding:9px 18px;font:700 13px "Segoe UI",Roboto,Arial,sans-serif;cursor:pointer;min-height:40px}
.rt-btn-print:focus-visible{outline:3px solid var(--noir);outline-offset:2px}
.rt-page{max-width:1100px;margin:16px auto 32px;background:#fff;border:1px solid var(--bord);border-radius:6px;padding:28px 32px}
.rt-entete{display:flex;flex-wrap:wrap;justify-content:space-between;gap:16px 24px;padding-bottom:18px;margin-bottom:22px;border-bottom:2px solid var(--noir)}
.rt-marque{display:flex;align-items:center;gap:10px}
.rt-logo{width:34px;height:34px;border-radius:2px;background:var(--rose);color:#fff;display:flex;align-items:center;justify-content:center;font:800 18px "Segoe UI",Arial,sans-serif}
.rt-marque b{display:block;font-size:15px;letter-spacing:.3px}
.rt-marque span{display:block;font-size:11px;color:var(--gris)}
.rt-titre{flex:1 1 100%;order:3}
.rt-titre h1{margin:0;font-size:26px;line-height:1.2}
.rt-titre p{margin:4px 0 0;color:var(--gris);font-size:13px}
.rt-meta{margin:0;display:grid;grid-template-columns:auto auto;gap:3px 14px;font-size:12px;align-content:start}
.rt-meta dt{color:var(--gris)}
.rt-meta dd{margin:0;font-weight:600}
.rt-corps{min-width:0}
.rt-corps svg{max-width:100%;height:auto}
.rt-corps table{border-collapse:collapse}
.rt-valeur{font-weight:700;margin-left:6px}
.rt-table-bloc{margin-bottom:14px}
.rt-table-bloc+.rt-table-bloc{margin-top:6px}
.rt-pied{display:flex;justify-content:space-between;gap:12px;margin-top:26px;padding-top:12px;border-top:1px solid var(--bord);font-size:11px;color:var(--gris)}
@page{size:A4 landscape;margin:12mm}
@media print{
  body{background:#fff;font-size:12px}
  .rt-no-print{display:none!important}
  .rt-page{max-width:none;margin:0;border:0;border-radius:0;padding:0}
  .rt-avoid{break-inside:avoid;page-break-inside:avoid}
  .rt-keep{break-after:avoid;page-break-after:avoid;break-inside:avoid;page-break-inside:avoid}
  .rt-corps table{width:100%;break-inside:auto}
  .rt-corps thead{display:table-header-group}
  .rt-corps tfoot{display:table-footer-group}
  .rt-corps tr{break-inside:avoid;page-break-inside:avoid}
  .rt-corps svg{break-inside:avoid}
  .rt-entete{break-after:avoid}
}
`;

// Constructeur d'éléments HTML (texte ET attributs échappés). `contenu` = HTML déjà sûr (autre élément, texte échappé).
// Écrit sans balise littérale : ce module reste du JS pur (cf. ui-purity.test.js).
const VIDES = new Set(["meta", "br", "img"]);
function el(nom, attrs, contenu) {
  const a = Object.entries(attrs || {}).filter(([, v]) => v != null && v !== false)
    .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${echapperHtml(v)}"`)).join("");
  if (VIDES.has(nom)) return `<${nom}${a}>`;
  return `<${nom}${a}>${contenu == null ? "" : contenu}</${nom}>`;
}
const txt = echapperHtml;

// Document HTML complet et autonome. Tous les textes saisis (bien, adresse…) sont échappés ; `corpsHtml` est le rendu
// nettoyé de l'onglet (produit par exportHtmlDom.jsx à partir du DOM React, qui échappe déjà les textes).
// Le seul script du document est le gestionnaire du bouton d'impression (window.print()).
export function construireDocumentHtml({
  lang = "fr", titreOnglet = "", sousTitre = "", nomBien = "", adresse = "", typeBien = "", surface = "",
  modeLibelle = "", dateTexte = "", versionApp = "", corpsHtml = "", libelles = {},
} = {}) {
  const L = {
    imprimer: "Imprimer / Enregistrer en PDF",
    aide: "Pour obtenir votre PDF, choisissez « Enregistrer au format PDF » dans la fenêtre d'impression de votre navigateur.",
    pied: "Document généré depuis Return by YourStone",
    bien: "Bien", adresse: "Adresse", type: "Type", surface: "Surface", mode: "Mode", genere: "Généré le", version: "Version de Return",
    ...libelles,
  };
  const meta = [
    [L.bien, nomBien || "—"],
    adresse ? [L.adresse, adresse] : null,
    typeBien ? [L.type, typeBien] : null,
    surface ? [L.surface, surface] : null,
    [L.mode, modeLibelle],
    [L.genere, dateTexte],
    [L.version, versionApp],
  ].filter(Boolean).map(([k, v]) => el("dt", null, txt(k)) + el("dd", null, txt(v))).join("");
  const titreDoc = [nomBien, titreOnglet].filter(Boolean).join(" — ");
  const bandeau = el("div", { class: "rt-bandeau rt-no-print" },
    el("button", { type: "button", class: "rt-btn-print", onclick: "window.print()" }, txt(L.imprimer)) + el("p", null, txt(L.aide)));
  const entete = el("header", { class: "rt-entete" },
    el("div", { class: "rt-marque" },
      el("div", { class: "rt-logo", "aria-hidden": "true" }, "R")
      + el("div", null, el("b", null, "Return") + el("span", null, "by YourStone Academy")))
    + el("dl", { class: "rt-meta" }, meta)
    + el("div", { class: "rt-titre" }, el("h1", null, txt(titreOnglet)) + (sousTitre ? el("p", null, txt(sousTitre)) : "")));
  const pied = el("footer", { class: "rt-pied" }, el("span", null, txt(L.pied)) + el("span", null, txt(dateTexte)));
  const tete = el("meta", { charset: "utf-8" }) + el("meta", { name: "viewport", content: "width=device-width,initial-scale=1" })
    + el("title", null, txt("Return — " + titreDoc)) + el("style", null, CSS_EXPORT);
  const page = el("main", { class: "rt-page" }, entete + el("div", { class: "rt-corps" }, "\n" + corpsHtml + "\n") + pied);
  return "<!doctype html>\n" + el("html", { lang }, "\n" + el("head", null, "\n" + tete + "\n") + "\n" + el("body", null, "\n" + bandeau + "\n" + page + "\n") + "\n") + "\n";
}
