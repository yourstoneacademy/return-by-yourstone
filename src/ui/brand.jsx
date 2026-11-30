// ─── UI · identité de marque ────────────────────────────────────────────────
// Sprint 45 — nom visible « Return by YourStone » ; le mot YourStone est un lien vers le site YourStone Academy (nouvel onglet, sécurisé, focus clavier visible via la
// classe .ys-brand-link définie dans la feuille de style globale d'AppWithLocale). Seuls les emplacements de branding utilisent ce composant : les mentions éditoriales
// de YourStone dans les textes restent du texte simple.
import React from "react";

export const YOURSTONE_URL = "https://www.yourstoneacademy.com";
export const APP_NAME = "Return by YourStone";
export const APP_NAME_SHORT = "Return";

export function YourStoneLink({ children = "YourStone", style, title }) {
  return (
    <a className="ys-brand-link" href={YOURSTONE_URL} target="_blank" rel="noopener noreferrer" title={title || "yourstoneacademy.com"} style={style}>
      {children}
    </a>
  );
}

// Icône de l'application : logo Return rose du pack fourni (public/icons), affiché tel quel (aucune recoloration).
export function ReturnLogoImage({ size = 32 }) {
  const base = (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.BASE_URL) || "/";
  return <img src={`${base}icons/return-app-rose-192.png`} width={size} height={size} alt="" aria-hidden="true" draggable="false" style={{ display: "block", borderRadius: 2, flexShrink: 0 }} />;
}
