// Singleton PWA de l'application (navigateur) : crée le store avec l'environnement réel. Le Service Worker n'est enregistré qu'en production (build) ;
// en développement (vite dev) aucun cache n'est installé, pour ne jamais servir de fichiers périmés pendant le développement.
import { useSyncExternalStore } from "react";
import { creerStorePwa } from "./pwaStore.js";

const production = typeof import.meta !== "undefined" && !!(import.meta.env && import.meta.env.PROD);
const base = (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.BASE_URL) || "/";

export const pwa = creerStorePwa({ window, navigator, production, swUrl: `${base}sw.js`, scope: base });
export const demarrerPwa = () => pwa.demarrer();
export function usePwa() { return useSyncExternalStore(pwa.subscribe, pwa.getSnapshot, pwa.getSnapshot); }
