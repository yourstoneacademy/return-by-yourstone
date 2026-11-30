// ─── UI · exportHtmlDom ─────────────────────────────────────────────────────
// Sprint 29 — capture du rendu réel d'un onglet de résultats pour l'export HTML.
//
// Principe : l'onglet est rendu une seconde fois, hors écran, à largeur fixe (voir exportHtmlBridge.jsx), avec les
// MÊMES composants et les MÊMES données que l'écran (aucun recalcul, aucune formule ici). Le DOM obtenu est cloné,
// puis rendu statique : contrôles interactifs retirés (la valeur choisie est conservée en texte), tableaux larges
// répartis en groupes de colonnes (colonne des libellés répétée), blocs à ne pas couper marqués pour l'impression.
// Le DOM React étant la source, tout texte (nom du bien, synthèse IA…) est déjà échappé à la sérialisation.
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ExportHtmlContext } from "./exportHtmlBridge.jsx";
import { LARGEUR_RENDU_EXPORT_PX, MAX_COLONNES_DONNEES_PAR_PAGE, repartirColonnes } from "./exportHtml.js";

const HAUTEUR_MAX_BLOC_PX = 640;
const HAUTEUR_MAX_TABLEAU_PX = 680; // hauteur utile d'une page A4 paysage ≈ 703 px : un groupe de colonnes plus bas reste d'un seul tenant   // au-delà, un bloc ne tient plus sur une page A4 paysage : on ne tente pas de l'« insécable »

// Attend que le rendu hors écran soit stable (effets, ResizeObserver, mesures) : aucune mutation pendant `calme` ms.
export function attendreStabilite(racine, { calme = 160, max = 3000 } = {}) {
  return new Promise((resolve) => {
    let minuteur = null;
    const fin = () => { mo.disconnect(); clearTimeout(minuteur); clearTimeout(garde); resolve(); };
    const armer = () => { clearTimeout(minuteur); minuteur = setTimeout(fin, calme); };
    const mo = new MutationObserver(armer);
    mo.observe(racine, { subtree: true, childList: true, attributes: true, characterData: true });
    const garde = setTimeout(fin, max);
    armer();
  });
}

// 1) Annotations sur le DOM d'origine (attributs `data-rt-*` non gérés par React ; supprimés au démontage de la copie).
function annoter(racine) {
  // Valeur choisie des listes déroulantes → texte statique.
  racine.querySelectorAll("select").forEach((s) => {
    const o = s.options && s.options[s.selectedIndex];
    s.setAttribute("data-rt-texte", o ? o.textContent : "");
  });
  // Groupes de boutons à bascule (aria-pressed) → libellé de l'option active.
  racine.querySelectorAll('[role="group"]').forEach((g) => {
    const actif = g.querySelector('button[aria-pressed="true"]');
    if (actif) g.setAttribute("data-rt-actif", actif.textContent.trim());
  });
  // Blocs « cartes » (bordure/ombre arrondie) dont la hauteur tient sur une page : insécables à l'impression.
  racine.querySelectorAll("div,section").forEach((d) => {
    const st = d.getAttribute("style") || "";
    if (/border-radius/.test(st) && /(border|box-shadow)/.test(st) && d.offsetHeight > 0 && d.offsetHeight <= HAUTEUR_MAX_BLOC_PX && !d.querySelector("table")) {
      d.setAttribute("data-rt-avoid", "1");
    }
  });
  // Hauteur des tableaux (avant répartition) : un groupe de colonnes qui tient sur une page n'est pas coupé.
  racine.querySelectorAll("table").forEach((t) => t.setAttribute("data-rt-h", String(t.offsetHeight)));
  // Titres / légendes qui précèdent un tableau ou un graphique : à garder avec lui.
  const cibles = Array.from(racine.querySelectorAll("table, svg[role='img']"));
  cibles.forEach((c) => {
    // Bloc de départ : carte insécable la plus externe, puis remontée tant que le bloc est le premier de son parent
    // (le titre à garder avec lui est alors le voisin précédent d'un ancêtre).
    let bloc = c;
    for (let a = c.parentElement; a && a !== racine; a = a.parentElement) if (a.getAttribute("data-rt-avoid")) bloc = a;
    while (!bloc.previousElementSibling && bloc.parentElement && bloc.parentElement !== racine) bloc = bloc.parentElement;
    let prev = bloc.previousElementSibling, n = 0;
    while (prev && n < 2 && prev.offsetHeight > 0 && prev.offsetHeight < 80 && !prev.querySelector("table")) {
      prev.setAttribute("data-rt-keep", "1");
      prev = prev.previousElementSibling; n++;
    }
  });
}

const A_SUPPRIMER = "script,style,button,input,textarea,dialog,iframe,object,embed,link,meta,noscript,template";

// 2) Nettoyage de la COPIE : rendu statique, sans contrôle interactif.
function nettoyer(clone, doc) {
  clone.querySelectorAll("[data-rt-actif]").forEach((g) => {
    const s = doc.createElement("span");
    s.className = "rt-valeur";
    s.style.marginLeft = "0";
    const etiquette = g.getAttribute("aria-label");
    s.textContent = (etiquette ? etiquette + " : " : "") + g.getAttribute("data-rt-actif");
    g.replaceWith(doc.createTextNode(" "), s);
  });
  clone.querySelectorAll("select").forEach((sel) => {
    const s = doc.createElement("span");
    s.className = "rt-valeur";
    s.textContent = sel.getAttribute("data-rt-texte") || "";
    sel.replaceWith(doc.createTextNode(" "), s);   // espace : le texte copié reste « Année analysée 2024 — An.1 »
  });
  clone.querySelectorAll(A_SUPPRIMER).forEach((n) => n.remove());
  clone.querySelectorAll("label, a").forEach((n) => {
    const s = doc.createElement("span");
    s.setAttribute("style", n.getAttribute("style") || "");
    while (n.firstChild) s.appendChild(n.firstChild);
    n.replaceWith(s);
  });
  clone.querySelectorAll("*").forEach((n) => {
    Array.from(n.attributes).forEach((a) => {
      const nom = a.name;
      if (/^on/i.test(nom) || nom === "data-testid" || nom === "tabindex" || nom === "contenteditable" || nom === "draggable"
        || nom === "for" || nom === "href" || /^aria-(pressed|expanded|controls|haspopup|selected|describedby|labelledby)$/.test(nom)) n.removeAttribute(nom);
    });
    if (n.getAttribute("data-rt-avoid")) { n.classList.add("rt-avoid"); }
    if (n.getAttribute("data-rt-keep")) { n.classList.add("rt-keep"); }
    n.removeAttribute("data-rt-avoid"); n.removeAttribute("data-rt-keep"); n.removeAttribute("data-rt-texte"); n.removeAttribute("data-rt-actif");
    if (n.style) {
      if (n.style.position === "sticky" || n.style.position === "fixed") { n.style.position = ""; n.style.left = ""; n.style.top = ""; n.style.zIndex = ""; }
      if (n.style.overflowX === "auto" || n.style.overflowX === "scroll") n.style.overflowX = "visible";
      if (n.style.overflow === "auto" || n.style.overflow === "scroll") n.style.overflow = "visible";
      n.style.cursor = "";
      if (/vh/.test(n.style.height || "")) n.style.height = "auto";
    }
    if (n.getAttribute("style") === "") n.removeAttribute("style");
  });
}

// 3) Tableaux larges → groupes de colonnes, colonne des libellés répétée. Aucune colonne ni valeur perdue.
function repartirTableaux(clone, doc, avertissements) {
  Array.from(clone.querySelectorAll("table")).forEach((table) => {
    const lignes = Array.from(table.querySelectorAll("tr"));
    if (!lignes.length) return;
    const entete = table.querySelector("thead tr") || lignes[0];
    const nbCols = entete.children.length;
    if (nbCols - 1 <= MAX_COLONNES_DONNEES_PAR_PAGE) return;
    const uniformes = lignes.every((l) => l.children.length === nbCols);
    if (!uniformes) { avertissements.push("tableau non uniforme non réparti"); return; }
    const groupes = repartirColonnes(nbCols - 1, MAX_COLONNES_DONNEES_PAR_PAGE);
    const hauteur = Number(table.getAttribute("data-rt-h")) || 0;
    const parent = table.parentNode;
    const blocs = groupes.map(([d, f]) => {
      const t = table.cloneNode(false);
      Array.from(table.children).forEach((section) => {
        if (!/^(THEAD|TBODY|TFOOT)$/.test(section.tagName)) { t.appendChild(section.cloneNode(true)); return; }
        const s = section.cloneNode(false);
        Array.from(section.children).forEach((tr) => {
          const r = tr.cloneNode(false);
          const cells = Array.from(tr.children);
          r.appendChild(cells[0].cloneNode(true));
          for (let i = 1 + d; i < 1 + f; i++) r.appendChild(cells[i].cloneNode(true));
          s.appendChild(r);
        });
        t.appendChild(s);
      });
      const bloc = doc.createElement("div");
      bloc.className = "rt-table-bloc" + (hauteur > 0 && hauteur <= HAUTEUR_MAX_TABLEAU_PX ? " rt-avoid" : "");
      bloc.appendChild(t);
      return bloc;
    });
    blocs.forEach((b) => parent.insertBefore(b, table));
    table.remove();
  });
}

// Capture : DOM hors écran → HTML nettoyé du corps du document. `avertissements` : écarts à signaler (jamais silencieux).
export function capturerCorpsExport(racine) {
  const doc = racine.ownerDocument;
  const avertissements = [];
  annoter(racine);
  const clone = racine.cloneNode(true);
  nettoyer(clone, doc);
  repartirTableaux(clone, doc, avertissements);
  clone.querySelectorAll("[data-rt-h]").forEach((n) => n.removeAttribute("data-rt-h"));
  clone.removeAttribute("style"); clone.removeAttribute("aria-hidden");
  return { html: clone.innerHTML, avertissements };
}

// Hôte : monte `children` (mêmes composants et données que l'écran) hors écran à largeur fixe, attend la stabilité du
// rendu, capture, puis rend la main. `job` change à chaque demande ; `null` = rien de monté.
export function ExportHtmlHost({ job, children, onCapture, onErreur }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!job) return undefined;
    let annule = false;
    (async () => {
      try {
        if (typeof document !== "undefined" && document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch { /* ignoré */ } }
        await attendreStabilite(ref.current);
        if (annule) return;
        const capture = capturerCorpsExport(ref.current);
        if (!annule) onCapture(job, capture);
      } catch (err) {
        if (!annule) onErreur(job, err);
      }
    })();
    return () => { annule = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job]);
  if (!job) return null;
  const ctx = { mode: "export", largeur: LARGEUR_RENDU_EXPORT_PX, graines: job.graines || {} };
  return createPortal(
    <ExportHtmlContext.Provider value={ctx}>
      <div ref={ref} data-export-html-host="1" aria-hidden="true"
        style={{ position: "fixed", left: -30000, top: 0, width: LARGEUR_RENDU_EXPORT_PX, visibility: "hidden", pointerEvents: "none", background: "#fff" }}>
        {children}
      </div>
    </ExportHtmlContext.Provider>,
    document.body
  );
}
