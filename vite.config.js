import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { returnServiceWorker } from "./tools/vite-plugin-return-sw.js";

// Sprint 45 : returnServiceWorker injecte la liste de pré-cache et la révision dans dist/sw.js (build uniquement). Aucune autre configuration modifiée.
export default defineConfig({
  plugins: [react(), returnServiceWorker()],
});
