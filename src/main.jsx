import React from "react";
import ReactDOM from "react-dom/client";
import AppWithLocale from "./Return-v3_57.jsx";
import { demarrerPwa } from "./pwa/pwa.js";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <AppWithLocale />
  </React.StrictMode>
);

// Sprint 45 : enregistrement du Service Worker (production uniquement, après le chargement) — voir src/pwa/pwaStore.js.
demarrerPwa();
