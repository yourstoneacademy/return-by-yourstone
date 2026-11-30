// ─── PWA · interface ────────────────────────────────────────────────────────
// Sprint 45 — notifications non intrusives (mise à jour, hors connexion) et entrée « Installer l'application ». Le texte est fourni par l'application (tl, FR/EN) ;
// aucun calcul ni donnée métier ici. Les mises à jour ne s'appliquent JAMAIS sans clic sur « Mettre à jour ».
import React, { useEffect, useRef, useState } from "react";
import { pwa, usePwa } from "./pwa.js";

const ROSE = "#FF1949", NOIR = "#1C1917", BLANC = "#FFFFFF", GRIS = "#9A9691", FOND = "#FAF9F7", BORD = "#E5E0DA";
const FONT = "'Poppins','Segoe UI',Arial,sans-serif";
const bouton = (primaire) => ({
  minHeight: 36, padding: "0 14px", borderRadius: 4, cursor: "pointer", fontFamily: FONT, fontSize: 12, fontWeight: 600,
  border: primaire ? "none" : `1px solid ${BORD}`, background: primaire ? ROSE : BLANC, color: primaire ? BLANC : NOIR,
});

export function PwaNotices({ tl }) {
  const s = usePwa();
  const [pretVisible, setPretVisible] = useState(false);
  useEffect(() => {
    if (!s.pretHorsConnexion) return undefined;
    setPretVisible(true);
    const t = setTimeout(() => { setPretVisible(false); pwa.fermerPretHorsConnexion(); }, 7000);
    return () => clearTimeout(t);
  }, [s.pretHorsConnexion]);
  const boite = { position: "fixed", left: 16, bottom: 16, zIndex: 1200, maxWidth: "min(420px, calc(100vw - 32px))", fontFamily: FONT, display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-start" };
  const carte = { background: NOIR, color: BLANC, borderRadius: 6, padding: "12px 14px", boxShadow: "0 6px 24px rgba(0,0,0,.25)", fontSize: 12, lineHeight: 1.5 };
  if (!s.miseAJourDisponible && !pretVisible && s.enLigne) return null;
  return (
    <div style={boite} data-testid="pwa-notices">
      {s.miseAJourDisponible && (
        <div role="status" aria-live="polite" data-testid="pwa-update" style={carte}>
          <div style={{ fontWeight: 600 }}>{tl("pwa.update_available")}</div>
          <div style={{ color: "rgba(255,255,255,.7)", marginTop: 2 }}>{tl("pwa.update_note")}</div>
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <button type="button" data-testid="pwa-update-apply" style={bouton(true)} onClick={() => pwa.appliquerMiseAJour()}>{tl("pwa.update_action")}</button>
            <button type="button" data-testid="pwa-update-later" style={{ ...bouton(false), background: "transparent", color: BLANC, borderColor: "rgba(255,255,255,.35)" }} onClick={() => pwa.reporterMiseAJour()}>{tl("pwa.update_later")}</button>
          </div>
        </div>
      )}
      {pretVisible && (
        <div role="status" aria-live="polite" data-testid="pwa-offline-ready" style={carte}>{tl("pwa.offline_ready")}</div>
      )}
      {!s.enLigne && (
        <div role="status" aria-live="polite" data-testid="pwa-offline" style={{ ...carte, background: FOND, color: NOIR, border: `1px solid ${BORD}` }}>{tl("pwa.offline")}</div>
      )}
    </div>
  );
}

function AideInstallation({ mode, tl, onClose }) {
  const fermer = useRef(null);
  useEffect(() => {
    if (fermer.current) fermer.current.focus();
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1300, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, fontFamily: FONT }} onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="pwa-install-titre" data-testid="pwa-install-help" onClick={(e) => e.stopPropagation()}
        style={{ background: BLANC, borderRadius: 6, padding: "22px 24px", maxWidth: 420, width: "100%", boxShadow: "0 12px 40px rgba(0,0,0,.3)" }}>
        <h2 id="pwa-install-titre" style={{ margin: 0, fontSize: 16, color: NOIR }}>{tl("pwa.install_title")}</h2>
        <p style={{ fontSize: 13, color: NOIR, lineHeight: 1.7, margin: "12px 0 0" }}>{tl(mode === "ios" ? "pwa.install_ios" : "pwa.install_none")}</p>
        <div style={{ marginTop: 16, display: "flex", justifyContent: "flex-end" }}>
          <button ref={fermer} type="button" style={bouton(true)} onClick={onClose}>{tl("pwa.close")}</button>
        </div>
      </div>
    </div>
  );
}

// Entrée « Installer l'application » : discrète (zone d'identité du menu latéral), jamais de prompt automatique. Natif si le navigateur le permet ; sinon explication adaptée.
export function PwaInstallEntry({ tl, collapsed }) {
  const s = usePwa();
  const [aide, setAide] = useState(false);
  if (s.modeInstallation === "installee") return null;
  const cliquer = async () => {
    if (s.modeInstallation === "native") { const r = await pwa.installer(); if (r !== "explication") return; }
    setAide(true);
  };
  return (
    <>
      <button type="button" data-testid="pwa-install" onClick={cliquer} title={tl("pwa.install")} aria-label={tl("pwa.install")}
        style={{ background: "none", border: "none", cursor: "pointer", padding: collapsed ? "6px 0" : "6px 0 0", minHeight: 32, color: ROSE, fontFamily: FONT, fontSize: 10, fontWeight: 600, letterSpacing: ".04em", textAlign: "left", width: collapsed ? "100%" : "auto" }}>
        {collapsed ? "⤓" : tl("pwa.install")}
      </button>
      {aide && <AideInstallation mode={s.modeInstallation === "ios" ? "ios" : "autre"} tl={tl} onClose={() => setAide(false)} />}
    </>
  );
}
