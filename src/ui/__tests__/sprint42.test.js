import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { mensualiteCapital, mensualiteUnPret, mensualiteCreditAdi, tauxSaisi } from "../bienFinancementSynthese.js";
import { crdDebutParAnnee, adiTotalPret } from "../../engine/adiCrd.js";

// Sprint 42 — correction de la mensualité d'un prêt à taux 0 %. Formule des taux ≠ 0 STRICTEMENT inchangée ; ADI inchangée.
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const source = readFileSync(join(racine, "Return-v3_57.jsx"), "utf8");
const a = source.indexOf("function TabBien("), b = source.indexOf("// ─── ONGLET RÉGIME FISCAL");
const tab = source.slice(a, b);
const card = source.slice(source.indexOf("function PretCard("), a);
const brut = (o = {}) => ({ montant_emprunt: "", duree_emprunt: "", taux_emprunt: "", taux_adi: "", ...o });
// Formule d'origine (avant Sprint 42), recopiée ici pour prouver l'identité bit à bit sur les taux ≠ 0.
const ancienne = (cap, taux, duree) => { const tm = taux / 12, n = duree * 12; return (cap && tm && n) ? (cap * tm) / (1 - Math.pow(1 + tm, -n)) : 0; };
const fini = (x) => Number.isFinite(x);

test("Cas 1 — prêt à 0 % : 40 000 € sur 10 ans, ADI 0 % → 333,33 €/mois hors ADI, ADI 0 €, 333,33 € avec ADI", () => {
  const r = mensualiteUnPret(brut({ montant_emprunt: "40000", duree_emprunt: "10", taux_emprunt: "0", taux_adi: "0" }));
  assert.equal(r.mens.toFixed(2), "333.33"); assert.equal(r.mens, 40000 / 120);
  assert.equal(r.adiMens, 0); assert.equal(r.mensAdi.toFixed(2), "333.33");
  assert.equal(mensualiteCreditAdi([brut({ montant_emprunt: "40000", duree_emprunt: "10", taux_emprunt: "0" })]).toFixed(2), "333.33");
  assert.equal(mensualiteCapital(40000, 0, 10), 40000 / 120);
});

test("Cas 2 — 0 % avec ADI : mensualité du capital correcte, ADI inchangée (capital initial × taux ADI ÷ 12), total = somme ; assurance cumulée inchangée", () => {
  const r = mensualiteUnPret(brut({ montant_emprunt: "40000", duree_emprunt: "10", taux_emprunt: "0", taux_adi: "0.3" }));
  assert.equal(r.mens.toFixed(2), "333.33");
  assert.ok(Math.abs(r.adiMens - 40000 * 0.003 / 12) < 1e-12 && Math.abs(r.adiMens - 10) < 1e-9);
  assert.ok(Math.abs(r.mensAdi - (40000 / 120 + 10)) < 1e-9);
  // même ADI avec ou sans le correctif : elle ne dépend pas de la mensualité du capital
  const sansAdi = mensualiteUnPret(brut({ montant_emprunt: "40000", duree_emprunt: "10", taux_emprunt: "0", taux_adi: "0" }));
  assert.ok(Math.abs((r.mensAdi - r.mens) - 10) < 1e-9 && sansAdi.adiMens === 0);
  // « Coût total assurance incluse » : ADI sur le CRD linéaire d'un prêt à 0 % (règle du Sprint 25, non modifiée) = 40 000 × 0,3 % × (10 − 4,5) = 660
  assert.ok(Math.abs(adiTotalPret(crdDebutParAnnee(40000, 0, 10), 0.003) - 660) < 1e-9);
});

test("Cas 3 — taux positifs : résultat IDENTIQUE bit à bit à la formule d'origine (grille capital × taux × durée, dont 3,5 %)", () => {
  let n = 0;
  for (const cap of [1000, 40000, 75500, 150000, 200000, 333333.33])
    for (const tauxPct of [0.01, 0.1, 1, 1.18, 2, 3.5, 4.2, 7, 12, 15, -1])   // -1 : taux négatif, même chemin que l'ancien code
      for (const duree of [1, 2, 5, 10, 15, 20, 25, 30]) {
        assert.equal(mensualiteCapital(cap, tauxPct / 100, duree), ancienne(cap, tauxPct / 100, duree), `${cap} ${tauxPct} ${duree}`); n++;
      }
  assert.ok(n > 500);
  assert.equal(mensualiteCapital(150000, 0.035, 20), ancienne(150000, 0.035, 20));
  assert.ok(Math.abs(mensualiteCapital(150000, 0.035, 20) - 869.94) < 0.01, "valeur de référence : 150 000 € à 3,5 % sur 20 ans ≈ 869,94 €/mois");
  // via la saisie texte (« 3,5 », « 3.5 »)
  assert.equal(mensualiteUnPret(brut({ montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3,5" })).mens, ancienne(150000, 0.035, 20));
  assert.equal(mensualiteUnPret(brut({ montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3.5" })).mens, ancienne(150000, 0.035, 20));
});

test("Cas 4 — plusieurs prêts : total = somme des (capital + ADI) individuels, prêt à taux positif + prêt à 0 %", () => {
  const p1 = brut({ montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0.3" });
  const p0 = brut({ montant_emprunt: "40000", duree_emprunt: "10", taux_emprunt: "0", taux_adi: "0" });
  const s = mensualiteUnPret(p1).mensAdi + mensualiteUnPret(p0).mensAdi;
  assert.equal(mensualiteCreditAdi([p1, p0]), s);
  assert.ok(Math.abs(s - (ancienne(150000, 0.035, 20) + 150000 * 0.003 / 12 + 40000 / 120)) < 1e-9);
  const p0adi = { ...p0, taux_adi: "0.2" };
  assert.ok(Math.abs(mensualiteCreditAdi([p1, p0adi]) - (mensualiteUnPret(p1).mensAdi + 40000 / 120 + 40000 * 0.002 / 12)) < 1e-9);
  assert.equal(mensualiteCreditAdi([p0, p0]), 2 * (40000 / 120));
});

test("Cas 5 — données incomplètes ou limites : comportement existant conservé, jamais NaN / Infinity", () => {
  const cas = [
    ["capital absent", brut({ duree_emprunt: "10", taux_emprunt: "0" }), 0], ["capital nul", brut({ montant_emprunt: "0", duree_emprunt: "10", taux_emprunt: "3" }), 0],
    ["durée absente (taux 0)", brut({ montant_emprunt: "40000", taux_emprunt: "0" }), 0], ["durée absente (taux > 0)", brut({ montant_emprunt: "40000", taux_emprunt: "3" }), 0],
    ["durée nulle", brut({ montant_emprunt: "40000", duree_emprunt: "0", taux_emprunt: "0" }), 0],
    ["taux absent (champ vide) : n'est PAS un prêt à 0 %", brut({ montant_emprunt: "40000", duree_emprunt: "10" }), 0],
    ["taux non numérique", brut({ montant_emprunt: "40000", duree_emprunt: "10", taux_emprunt: "abc" }), 0],
    ["capital négatif à 0 %", brut({ montant_emprunt: "-5000", duree_emprunt: "10", taux_emprunt: "0" }), 0],
    ["durée négative à 0 %", brut({ montant_emprunt: "40000", duree_emprunt: "-10", taux_emprunt: "0" }), 0],
  ];
  for (const [nom, p, attendu] of cas) { const r = mensualiteUnPret(p); assert.equal(r.mens, attendu, nom); assert.ok(fini(r.mens) && fini(r.adiMens) && fini(r.mensAdi), nom); }
  assert.equal(mensualiteUnPret(brut({ montant_emprunt: "40000", duree_emprunt: "10", taux_emprunt: "0" })).mens, 40000 / 120, "durée valide + taux 0 : mensualité correcte");
  assert.equal(mensualiteUnPret(brut({ montant_emprunt: "40000", duree_emprunt: "10", taux_emprunt: "0,0" })).mens, 40000 / 120);
  assert.equal(mensualiteCreditAdi([]), 0); assert.equal(mensualiteCreditAdi(undefined), 0); assert.equal(mensualiteCreditAdi([null, undefined, {}]), 0);
  for (const args of [[0, 0, 0], [NaN, 0, 10], [40000, NaN, 10], [40000, 0, NaN], [40000, undefined, 10], [40000, null, 10], [1e12, 0, 40], [0.01, 0, 1]]) assert.ok(fini(mensualiteCapital(...args)), String(args));
  assert.equal(tauxSaisi(""), null); assert.equal(tauxSaisi("  "), null); assert.equal(tauxSaisi(undefined), null); assert.equal(tauxSaisi(null), null); assert.equal(tauxSaisi("abc"), null);
  assert.equal(tauxSaisi("0"), 0); assert.equal(tauxSaisi("3,5"), 0.035); assert.equal(tauxSaisi(" 1 .5 "), 0.015);
});

test("Cohérence — une seule source : PretCard, total des intérêts et Synthèse lisent mensualiteCapital ; plus aucune copie de la formule dans le JSX", () => {
  assert.doesNotMatch(source, /1-Math\.pow\(1\+tm,-n\)/, "aucune copie de la formule d'amortissement dans le JSX");
  assert.ok(card.includes("mensualiteCapital(cap,tauxSaisi(pret.taux_emprunt),duree)"));
  // ADAPTATION JUSTIFIÉE (Sprint 45) : l'indicateur « Total intérêts » de Bien & Financement fait partie du « Récapitulatif » supprimé de Détail & paramètres : le calcul local de TabBien
  // (dernière copie de mensualiteCapital hors carte de prêt) n'existe plus. Restent : la carte de prêt et la Synthèse (somme des mensualités) lisent la source unique.
  assert.ok(tab.includes("mensualiteCreditAdi(prets)") && !tab.includes("taSaisi") && !tab.includes("totalInterets"));
  // intérêts d'un prêt à 0 % : exactement 0 (pas de bruit d'arrondi) dans la carte de prêt, taux ≠ 0 : expression inchangée
  assert.ok(card.includes("n>0&&mens>0&&taux!==0 ? (mens*n)-cap : 0"));
  assert.ok(card.includes("const adiAnn=tauxAdi>0?cap*tauxAdi:0;") && card.includes("adiTotalPret(crdDebutParAnnee(cap,taux,duree),tauxAdi)"), "règles ADI inchangées");
  // la carte de prêt n'affiche pas d'intérêt parasite à 0 % : coût hors assurance = 0 → « — »
  assert.ok(card.includes('value={coutHorsAdi?fmt.eur(coutHorsAdi):"—"}'));
});

test("Périmètre — aucun moteur, domaine, application ni persistance modifié ni lié au correctif ; le moteur garde son comportement documenté à 0 %", () => {
  const walk = (p) => readdirSync(p).flatMap((f) => { const q = join(p, f); return statSync(q).isDirectory() ? (f === "__tests__" ? [] : walk(q)) : q.endsWith(".js") ? [q] : []; });
  // ADAPTATION JUSTIFIÉE (Sprint 43) : le Sprint 43 corrige le moteur à 0 % (buildAmortissement, appelants, règle d'alerte) et héberge les deux fonctions partagées
  // dans engine/mensualitePret.js. Restent vrais : domaine / application / persistance ne les référencent pas, et le moteur ne dépend d'aucun module UI.
  for (const d of ["domain", "application", "persistence"]) for (const f of walk(join(racine, d))) assert.doesNotMatch(readFileSync(f, "utf8"), /mensualiteCapital|tauxSaisi|bienFinancementSynthese/, f);
  for (const f of walk(join(racine, "engine"))) assert.doesNotMatch(readFileSync(f, "utf8"), /bienFinancementSynthese|\.\.\/ui\//, f);
});
