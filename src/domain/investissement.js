// ─── DOMAIN · Investissement ────────────────────────────────────────────────
// Sprint R-002.A. Regroupe Bien, Acquisition, Financements[] et Fiscalité —
// critère d'acceptation explicite du sprint ("Bien, Acquisition,
// Financements[] et Fiscalité séparés").

import { createBien } from "./bien.js";
import { createAcquisition } from "./acquisition.js";
import { createFinancements } from "./financement.js";
import { createFiscalite } from "./fiscalite.js";

export function createInvestissement({
  bien = {},
  acquisition = {},
  financements = [],
  fiscalite = {},
} = {}) {
  return {
    bien: createBien(bien),
    acquisition: createAcquisition(acquisition),
    financements: createFinancements(financements),
    fiscalite: createFiscalite(fiscalite),
  };
}
