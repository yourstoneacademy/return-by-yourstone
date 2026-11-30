import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  CHAMP_CHARGES_COURANTES_AGREGEES, CHAMP_CAPITAL_REMBOURSE, POSTES_CHARGES_COURANTES, CHAMPS_ANNUELS, CHAMPS_ANNUELS_CONVERGENTS, CHAMPS_ANNUELS_LEGACY,
  STATUT_CHAMP_ANNUEL, DISPONIBILITE_PROJECTION, MATRICE_CANONIQUE_CHAMPS_ANNUELS, DERIVES, CHAMPS_COMPARABLES, estChampComparable, estChampDerive,
  CHAMPS_ANNUELS_RETROSPECTIFS, createPeriode,
} from "../index.js";
import { etudeFromLegacyBienEntry } from "../adapters/legacyReturnAdapter.js";
import { validateEtude } from "../etude.js";

// R-002.N8 — Contrat annuel commun : matrice canonique, champs comparables, provenance.

const gele = (o) => { Object.values(o).forEach((v) => { if (v && typeof v === "object") gele(v); }); return Object.freeze(o); };
const parStatut = (s) => Object.keys(MATRICE_CANONIQUE_CHAMPS_ANNUELS).filter((c) => MATRICE_CANONIQUE_CHAMPS_ANNUELS[c].statut === s);

// ─── Contrat annuel canonique (Sprint 13) ───────────────────────────────────
test("contrat canonique — 14 champs communs ; les 14 clés historiques legacy sont inchangées ; capital_rembourse remplace capital_rembourse_saisi (seule différence)", () => {
  assert.equal(CHAMPS_ANNUELS.length, 14);
  assert.equal(CHAMPS_ANNUELS_RETROSPECTIFS.length, 14);
  assert.deepEqual([...CHAMPS_ANNUELS_LEGACY], [...CHAMPS_ANNUELS_RETROSPECTIFS]);
  assert.ok(CHAMPS_ANNUELS_RETROSPECTIFS.includes("capital_rembourse_saisi"), "la liste historique garde le nom legacy");
  assert.deepEqual([...CHAMPS_ANNUELS], CHAMPS_ANNUELS_RETROSPECTIFS.map((k) => (k === "capital_rembourse_saisi" ? "capital_rembourse" : k)).sort((a, b) => CHAMPS_ANNUELS.indexOf(a) - CHAMPS_ANNUELS.indexOf(b)));
  assert.equal(CHAMP_CAPITAL_REMBOURSE, "capital_rembourse");
  assert.ok(CHAMPS_ANNUELS.includes("capital_rembourse") && !CHAMPS_ANNUELS.includes("capital_rembourse_saisi"));
  assert.ok(Object.isFrozen(CHAMPS_ANNUELS));
});

test("contrat canonique — charges_courantes_agregees n'est PAS un champ canonique (ni dans CHAMPS_ANNUELS, ni dans la matrice) ; l'alias CHAMPS_ANNUELS_CONVERGENTS = contrat canonique", () => {
  assert.equal(CHAMP_CHARGES_COURANTES_AGREGEES, "charges_courantes_agregees");
  assert.ok(!CHAMPS_ANNUELS.includes(CHAMP_CHARGES_COURANTES_AGREGEES));
  assert.ok(!(CHAMP_CHARGES_COURANTES_AGREGEES in MATRICE_CANONIQUE_CHAMPS_ANNUELS));
  assert.strictEqual(CHAMPS_ANNUELS_CONVERGENTS, CHAMPS_ANNUELS);
  assert.ok(!CHAMPS_ANNUELS_RETROSPECTIFS.includes(CHAMP_CHARGES_COURANTES_AGREGEES));
});

test("matrice canonique — couvre exactement les 14 champs, tous COMMUN, avec disponibilité Projection, sources, comparable et justification", () => {
  assert.deepEqual(Object.keys(MATRICE_CANONIQUE_CHAMPS_ANNUELS), [...CHAMPS_ANNUELS]);
  assert.deepEqual(Object.values(STATUT_CHAMP_ANNUEL), ["COMMUN"]);
  const dispo = new Set(Object.values(DISPONIBILITE_PROJECTION));
  assert.equal(dispo.size, 4);
  for (const [nom, m] of Object.entries(MATRICE_CANONIQUE_CHAMPS_ANNUELS)) {
    assert.equal(m.statut, "COMMUN", nom);
    assert.ok(dispo.has(m.projection), nom);
    assert.equal(typeof m.comparable, "boolean", nom);
    assert.ok(m.justification.length > 20, nom);
    assert.ok(m.sourceRetrospectif, `${nom} : source rétrospective`);
    if (m.projection === "NON_MODELISE" || m.projection === "AGREGE_NON_VENTILE") assert.equal(m.sourceProjection, null, nom);
    else assert.ok(m.sourceProjection, `${nom} : source Projection`);
  }
  assert.ok(Object.isFrozen(MATRICE_CANONIQUE_CHAMPS_ANNUELS));
});

test("les cinq postes de charges sont COMMUNS aux deux modes ET produits individuellement par la Projection (Sprint 14) : source results[a].<poste>, comparables poste à poste", () => {
  assert.deepEqual([...POSTES_CHARGES_COURANTES], ["charges_copro", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere"]);
  for (const p of POSTES_CHARGES_COURANTES) {
    const m = MATRICE_CANONIQUE_CHAMPS_ANNUELS[p];
    assert.equal(m.statut, "COMMUN", p);
    assert.equal(m.projection, "PRODUIT_PAR_LE_MOTEUR", p);
    assert.equal(m.sourceProjection, `results[a].${p}`, p);
    assert.ok(m.sourceRetrospectif.includes(p));
    assert.equal(m.comparable, true, `${p} : comparé individuellement`);
    assert.match(m.justification, /montant initial/);
    assert.match(m.justification, /aucun taux par poste/);
  }
});

test("classement Projection exact : 11 produits par le moteur (dont les 5 postes), travaux dérivé, 0 agrégé, 2 produits non modélisés", () => {
  const par = (d) => CHAMPS_ANNUELS.filter((c) => MATRICE_CANONIQUE_CHAMPS_ANNUELS[c].projection === d);
  assert.deepEqual(par("PRODUIT_PAR_LE_MOTEUR"), ["loyers_hc", "charges_copro", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere", "dotation_amortissement", "interets_emprunt", "adi", "capital_rembourse", "is"]);
  assert.deepEqual(par("DERIVE_EXPLICITEMENT"), ["travaux"]);
  assert.deepEqual(par("AGREGE_NON_VENTILE"), [], "plus aucun poste agrégé non ventilé");
  assert.deepEqual(par("NON_MODELISE"), ["charges_encaissees", "autres_produits"]);
});

test("charges_encaissees / autres_produits : COMMUNS au contrat ; Projection = comportement actuel conservé (0 structurel, non reporté), jamais un zéro économique", () => {
  for (const c of ["charges_encaissees", "autres_produits"]) {
    const m = MATRICE_CANONIQUE_CHAMPS_ANNUELS[c];
    assert.equal(m.statut, "COMMUN");
    assert.equal(m.projection, "NON_MODELISE");
    assert.equal(m.sourceProjection, null);
    assert.ok(m.sourceRetrospectif);
    assert.match(m.justification, /n'est pas une donnée économique/);
    assert.match(m.justification, /Aucune hypothèse de projection créée/);
    assert.equal(m.comparable, false);
  }
});

test("travaux est un champ COMMUN séparé des charges courantes (jamais inclus dans l'agrégat dérivé)", () => {
  assert.equal(MATRICE_CANONIQUE_CHAMPS_ANNUELS.travaux.statut, "COMMUN");
  assert.ok(!POSTES_CHARGES_COURANTES.includes("travaux"));
  assert.ok(!DERIVES.charges_courantes_agregees.postes.includes("travaux"));
});

// ─── Valeur dérivée ─────────────────────────────────────────────────────────
test("charges_courantes_agregees — valeur DÉRIVÉE des cinq postes (formule documentée, hors travaux), jamais un champ du contrat ni un champ de comparaison", () => {
  const d = DERIVES.charges_courantes_agregees;
  assert.equal(d.formule, "charges_copro + assurance_pno + honoraires_gerance + gli + taxe_fonciere");
  assert.deepEqual([...d.postes], [...POSTES_CHARGES_COURANTES]);
  assert.equal(d.comparable, false, "Sprint 14 : plus de comparaison sur l'agrégat, la comparaison est poste à poste");
  assert.match(d.justification, /au moins un poste renseigné/);
  assert.match(d.justification, /jamais stockée dans une Periode/);
  assert.ok(estChampDerive("charges_courantes_agregees"));
  assert.ok(!estChampDerive("loyers_hc"));
  assert.ok(Object.isFrozen(DERIVES));
});

// ─── Champs comparables ─────────────────────────────────────────────────────
test("champs comparables — 12 champs communs (loyers, cinq postes, travaux, dotation, intérêts, ADI, capital, IS) ; ni l'agrégat, ni les non modélisés ; nom canonique du capital", () => {
  assert.deepEqual([...CHAMPS_COMPARABLES], ["loyers_hc", "charges_copro", "travaux", "assurance_pno", "honoraires_gerance", "gli", "taxe_fonciere", "dotation_amortissement", "interets_emprunt", "adi", "capital_rembourse", "is"]);
  assert.ok(Object.isFrozen(CHAMPS_COMPARABLES));
  for (const c of CHAMPS_COMPARABLES) assert.ok(estChampComparable(c), c);
  for (const c of ["charges_courantes_agregees", "charges_encaissees", "autres_produits", "capital_rembourse_saisi", "champ_inconnu"]) assert.ok(!estChampComparable(c), c);
});

test("champs comparables — loyers_hc et capital_rembourse confirmés comparables ; capital sans second champ parallèle ni nom legacy dans le contrat", () => {
  assert.ok(estChampComparable("loyers_hc"));
  assert.ok(estChampComparable("capital_rembourse"));
  assert.ok(!("capital_rembourse_saisi" in MATRICE_CANONIQUE_CHAMPS_ANNUELS), "le nom legacy n'est plus dans le contrat canonique");
  assert.match(MATRICE_CANONIQUE_CHAMPS_ANNUELS.capital_rembourse.justification, /PROVENANCE/);
  assert.match(MATRICE_CANONIQUE_CHAMPS_ANNUELS.capital_rembourse.justification, /Nom CANONIQUE/);
});

// ─── Contrat Periode commun ─────────────────────────────────────────────────
const donneesProjection = { loyers_hc: 7410, charges_courantes_agregees: 2223, travaux: "300", dotation_amortissement: 5120, interets_emprunt: 6012.34, adi: 400, capital_rembourse_saisi: 3911.3, is: 0 };
const donneesRetro = { loyers_hc: "9600", charges_encaissees: "600", autres_produits: "", charges_copro: "800", assurance_pno: "150", honoraires_gerance: "700", gli: "0", taxe_fonciere: "900", travaux: "", dotation_amortissement: "5200", interets_emprunt: "5100", adi: "450", capital_rembourse_saisi: "", is: "", charges_courantes_agregees: 2550 };

test("contrat — une Periode Projection valide et une Periode Rétrospective valide ont la MÊME structure { annee, donnees }", () => {
  const p = createPeriode({ annee: 1, donnees: donneesProjection });
  const r = createPeriode({ annee: 2025, donnees: donneesRetro });
  assert.deepEqual(Object.keys(p).sort(), ["annee", "donnees"]);
  assert.deepEqual(Object.keys(r).sort(), ["annee", "donnees"]);
});

test("contrat — coexistence champs communs et spécifiques ; champs inconnus et historiques conservés exactement", () => {
  const r = createPeriode({ annee: 2025, donnees: { ...donneesRetro, champ_inconnu: { x: 1 } } });
  for (const c of CHAMPS_ANNUELS_RETROSPECTIFS) assert.ok(c in r.donnees, `champ historique perdu : ${c}`);
  assert.strictEqual(r.donnees.gli, "0");
  assert.strictEqual(r.donnees.capital_rembourse_saisi, "");
  assert.deepEqual(r.donnees.champ_inconnu, { x: 1 });
  assert.strictEqual(r.donnees.charges_courantes_agregees, 2550);
  // Une Periode Projection ne porte pas les champs spécifiques Rétrospectif, sans fausse symétrie
  const p = createPeriode({ annee: 1, donnees: donneesProjection });
  for (const c of [...POSTES_CHARGES_COURANTES, "charges_encaissees", "autres_produits"]) assert.ok(!(c in p.donnees), c);
});

test("contrat — createPeriode ne mute pas ses entrées et ne crée aucun champ (ni provenance, ni agrégat)", () => {
  const donnees = gele({ ...donneesRetro });
  const p = createPeriode({ annee: 2025, donnees });
  assert.deepEqual(p.donnees, donneesRetro);
  assert.notEqual(p.donnees, donnees);
  assert.ok(!("provenance" in p) && !("source" in p) && !("provenance" in p.donnees));
  const sans = createPeriode({ annee: 3, donnees: { loyers_hc: "1" } });
  assert.deepEqual(Object.keys(sans.donnees), ["loyers_hc"], "aucune clé ajoutée (pas d'agrégat fabriqué)");
});

// ─── Provenance : le mode de l'Étude suffit ─────────────────────────────────
test("provenance — le mode de l'Étude détermine déjà simulé / observé : projection sans observedData, rétrospectif avec", () => {
  const bien = { prets: [] };
  const retro = etudeFromLegacyBienEntry({ id: "r", mode: "analyse", bien, annees: { 1: { loyers_hc: "1" } }, hypotheses: {} });
  const proj = etudeFromLegacyBienEntry({ id: "p", mode: "simulation", bien, annees: {}, hypotheses: {}, simHypotheses: {} });
  assert.equal(retro.mode, "retrospective");
  assert.ok(retro.observedData.periodes.length === 1);
  assert.equal(proj.mode, "projection");
  assert.equal(proj.observedData, null);
  // règle du Domain : une projection ne peut pas porter d'observedData
  assert.ok(validateEtude({ ...proj, observedData: { periodes: [] } }).some((e) => /observedData/.test(e)));
});

// ─── Architecture ───────────────────────────────────────────────────────────
const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const code = (f) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const fichiers = (d) => readdirSync(d).flatMap((e) => { const f = join(d, e); return statSync(f).isDirectory() ? (e === "__tests__" ? [] : fichiers(f)) : f.endsWith(".js") ? [f] : []; });

test("architecture — champsAnnuels.js : pur, sans logique ni dépendance hors periode.js ; Domain ↛ Engine / Application / React / Supabase", () => {
  const c = code(join(racine, "champsAnnuels.js"));
  assert.deepEqual([...c.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]), ["./periode.js"]);
  for (const f of fichiers(racine)) {
    const src = code(f);
    assert.doesNotMatch(src, /from\s+["'][^"']*(engine|application)\//, f);
    assert.doesNotMatch(src, /from\s+["']react["']|supabase/i, f);
  }
});
