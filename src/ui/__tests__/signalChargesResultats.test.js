import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  ONGLETS_RESULTATS_PROJECTION, ONGLET_HYPOTHESES_PROJECTION, CLE_PERIMETRE_PAR_ONGLET,
  estOngletResultatsProjection, signalChargesResultats, cibleNavigationCta,
} from "../signalChargesResultats.js";
import { CLES_CHARGES_DETAILLEES } from "../chargesDetaillees.js";
import { performCreateStudy, performUpdateScenario } from "../studyActions.js";
import { createApplication, toLegacyEntry } from "../../application/index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";

// Sprint 16 — décision du signal « charges incomplètes » sur les vues de résultats d'une Projection.
// Logique pure testée ici ; le rendu et le CTA sont validés dans le navigateur (recette R1–R8).

const [COPRO, PNO, GERANCE, GLI, TF] = CLES_CHARGES_DETAILLEES;
const TOUS_VIDES = { [COPRO]: "", [PNO]: "", [GERANCE]: "", [GLI]: "", [TF]: "" };
const COMPLETS = { [COPRO]: "1200", [PNO]: "0", [GERANCE]: "450", [GLI]: "300", [TF]: "800" };
const decide = (simHypotheses, activeTab = "perf", isSimulation = true) => signalChargesResultats({ isSimulation, activeTab, simHypotheses });

// ── 1. Modèle détaillé incomplet / complet ─────────────────────────────────
test("détaillé incomplet : signal avec la liste exacte des postes manquants (ordre d'affichage)", () => {
  const s = decide({ ...COMPLETS, [PNO]: "", [TF]: "" });
  assert.ok(s);
  assert.deepEqual(s.postesVides, [PNO, TF]);
  assert.deepEqual(s.postesInvalides, []);
  assert.equal(s.onglet, "perf");
  assert.equal(s.cibleCta, ONGLET_HYPOTHESES_PROJECTION);
});

test("détaillé, cinq postes vides : les cinq sont nommés", () => {
  assert.deepEqual(decide(TOUS_VIDES).postesVides, [...CLES_CHARGES_DETAILLEES]);
});

test("détaillé complet : aucun signal sur aucune vue de résultats", () => {
  for (const tab of ONGLETS_RESULTATS_PROJECTION) assert.equal(decide(COMPLETS, tab), null, tab);
});

test("zéro explicite : poste renseigné — ne déclenche pas le signal à lui seul et n'est jamais listé comme manquant", () => {
  assert.equal(decide({ ...COMPLETS, [PNO]: "0" }), null);
  assert.equal(decide({ ...COMPLETS, [PNO]: 0 }), null);
  const s = decide({ ...TOUS_VIDES, [PNO]: "0", [COPRO]: "10" });
  assert.deepEqual(s.postesVides, [GERANCE, GLI, TF]);
  assert.ok(!s.postesVides.includes(PNO));
});

test("valeur vide : poste manquant ; texte invalide : listé à part (jamais « renseigné »)", () => {
  const s = decide({ ...COMPLETS, [GLI]: "", [TF]: "abc" });
  assert.deepEqual(s.postesVides, [GLI]);
  assert.deepEqual(s.postesInvalides, [TF]);
});

// ── 2. Legacy / Rétrospectif / vues hors résultats ─────────────────────────
test("modèle legacy au pourcentage (aucune clé détaillée, ou clés null) : aucun signal sur aucune vue", () => {
  for (const hyp of [{ charges_pct_loyers: 30 }, {}, undefined, { charges_pct_loyers: 30, ...Object.fromEntries(CLES_CHARGES_DETAILLEES.map((k) => [k, null])) }]) {
    for (const tab of ONGLETS_RESULTATS_PROJECTION) assert.equal(decide(hyp, tab), null, `${tab} ${JSON.stringify(hyp)}`);
  }
});

test("Rétrospectif (isSimulation false) : jamais de signal, même avec des hypothèses simulées détaillées incomplètes", () => {
  for (const tab of ONGLETS_RESULTATS_PROJECTION) {
    assert.equal(decide(TOUS_VIDES, tab, false), null, tab);
    assert.equal(decide(undefined, tab, false), null, tab);
  }
});

test("vues hors résultats (Hypothèses, Bien, Régime, Comptabilité, Glossaire…) : aucun signal — l'onglet Hypothèses garde son propre avertissement", () => {
  for (const tab of ["simhypotheses", "bien", "fiscal", "hypotheses", "comptabilite", "glossaire", "guide", "parametres", "feedback", "inconnu"]) {
    assert.equal(estOngletResultatsProjection(tab), false, tab);
    assert.equal(decide(TOUS_VIDES, tab), null, tab);
  }
});

test("les six vues de résultats sont couvertes et chacune a son texte de périmètre", () => {
// ADAPTATION JUSTIFIÉE (Sprint 34) : le nouvel onglet « Synthèse » (id synthese_resultats, distinct de « Synthèse IA » = synthese) rejoint les vues de résultats ; liste précédente : perf, flux, plusvalue, indicateurs, graphiques, synthese.
  assert.deepEqual([...ONGLETS_RESULTATS_PROJECTION], ["perf", "flux", "plusvalue", "synthese_resultats", "indicateurs", "graphiques", "synthese"]);
  for (const tab of ONGLETS_RESULTATS_PROJECTION) {
    assert.ok(CLE_PERIMETRE_PAR_ONGLET[tab], tab);
    assert.equal(decide(TOUS_VIDES, tab).clePerimetre, CLE_PERIMETRE_PAR_ONGLET[tab]);
  }
  const cles = Object.values(CLE_PERIMETRE_PAR_ONGLET);
  assert.equal(new Set(cles).size, cles.length, "un texte de périmètre distinct par vue");
});

test("l'entrée n'est pas mutée et la décision est pure (mêmes entrées → même sortie)", () => {
  const hyp = { ...TOUS_VIDES, charges_pct_loyers: 30 };
  const avant = JSON.stringify(hyp);
  assert.deepEqual(decide(hyp), decide(hyp));
  assert.equal(JSON.stringify(hyp), avant);
});

// ── 3. Navigation (décision isolable) ──────────────────────────────────────
test("CTA : l'onglet cible est toujours Hypothèses de Projection ; sans signal, pas de navigation", () => {
  assert.equal(ONGLET_HYPOTHESES_PROJECTION, "simhypotheses");
  assert.equal(cibleNavigationCta(decide(TOUS_VIDES, "flux")), "simhypotheses");
  assert.equal(cibleNavigationCta(null), null);
  assert.equal(cibleNavigationCta(decide(COMPLETS)), null);
});

// ── 4. Transitions réelles (Application + Persistence) ─────────────────────
const KEY = "sl_biens_v1";
const build = (raw) => {
  const storage = createInMemoryStorage();
  if (raw) storage.setItem(KEY, JSON.stringify(raw));
  return { storage, application: createApplication({ etudeRepository: createEtudeRepository(storage) }) };
};
const simDe = (application, id) => toLegacyEntry(application.getStudy(id)).simHypotheses;
const saisir = (application, id, cle, valeur) => performUpdateScenario(application, id, { ...simDe(application, id), [cle]: valeur });

test("transitions : incomplet → complet (signal disparaît) → incomplet quand un poste est vidé (signal revient et le nomme)", () => {
  const { application } = build();
  const id = performCreateStudy(application, { nom: "T", mode: "simulation", annee_achat: "2025", annee_exploitation: "2025" }).etude.id;
  assert.deepEqual(decide(simDe(application, id), "indicateurs").postesVides, [...CLES_CHARGES_DETAILLEES], "nouvelle Projection : cinq manquants");
  CLES_CHARGES_DETAILLEES.forEach((k, i) => saisir(application, id, k, ["1200", "0", "450", "300", "800"][i]));
  for (const tab of ONGLETS_RESULTATS_PROJECTION) assert.equal(decide(simDe(application, id), tab), null, `complet : ${tab}`);
  saisir(application, id, GLI, "");
  assert.deepEqual(decide(simDe(application, id), "flux").postesVides, [GLI], "poste vidé : revient et le nomme");
  saisir(application, id, GLI, "0");
  assert.equal(decide(simDe(application, id), "flux"), null, "0 explicite : complet");
});

test("transitions : saisie partielle (trois postes dont un 0) → seuls les deux autres sont nommés, mise à jour immédiate", () => {
  const { application } = build();
  const id = performCreateStudy(application, { nom: "T", mode: "simulation", annee_achat: "2025", annee_exploitation: "2025" }).etude.id;
  saisir(application, id, COPRO, "900");
  saisir(application, id, PNO, "0");
  saisir(application, id, TF, "700");
  assert.deepEqual(decide(simDe(application, id), "graphiques").postesVides, [GERANCE, GLI]);
});

test("legacy : aucun signal ; après bascule confirmée (quatre postes à \"\") : signal sur les quatre autres postes", () => {
  const legacy = { id: "OLD16", mode: "simulation", createdAt: "2023-05-01T00:00:00.000Z",
    bien: { nom: "Ancien", type_bien: "T2", prix_achat: "120000", frais_notaire: "9000", annee_achat: "2021", annee_exploitation: "2022" },
    annees: {}, hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
    simHypotheses: { duree_projection: 5, loyer_initial: "600", revalorisation_loyer: 1.5, taux_vacance: 5, charges_pct_loyers: 30, travaux_annuels: "", dotation_amort: "", interets_annee1: "", capital_annee1: "", taux_is: "", taux_is_seuil: "" } };
  const { application } = build([legacy]);
  for (const tab of ONGLETS_RESULTATS_PROJECTION) assert.equal(decide(simDe(application, "OLD16"), tab), null, `legacy ${tab}`);
  performUpdateScenario(application, "OLD16", { ...simDe(application, "OLD16"), ...TOUS_VIDES, [COPRO]: "250" });
  const s = decide(simDe(application, "OLD16"), "plusvalue");
  assert.deepEqual(s.postesVides, [PNO, GERANCE, GLI, TF]);
});

// ── 5. Garde statique : câblage et i18n (complément ; le DOM est couvert par la recette navigateur) ──
const __dirname = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(__dirname, "..", "..", "Return-v3_57.jsx"), "utf8");

test("i18n : chaque clé du signal existe en fr ET en en, et les clés de périmètre du module sont toutes définies", () => {
  const cles = ["chargesSignal.titre", "chargesSignal.manquants", "chargesSignal.invalides", "chargesSignal.explication", "chargesSignal.cta", "chargesSignal.cta_aria", ...Object.values(CLE_PERIMETRE_PAR_ONGLET)];
  for (const k of cles) {
    const m = source.match(new RegExp(`"${k.replace(/\./g, "\\.")}":\\s*\\{\\s*fr:"([^"]+)",\\s*en:"([^"]+)"`));
    assert.ok(m, `clé absente ou incomplète : ${k}`);
    assert.ok(m[1].length > 3 && m[2].length > 3 && m[1] !== m[2], `fr/en distincts pour ${k}`);
  }
});

test("câblage : un seul point de rendu du signal (pas de bandeau répété par onglet) et navigation via setActiveTab existant", () => {
  assert.equal((source.match(/<BandeauChargesIncompletes\b/g) || []).length, 1);
  assert.ok(source.includes("setActiveTab(cibleNavigationCta(signalCharges))"));
  assert.ok(source.includes('case "simhypotheses":'), "l'onglet cible existe dans renderContent");
});

test("non-régression Sprint 15 : le défaut « tl is not defined » ne revient pas (TabSimHypotheses et BandeauChargesIncompletes définissent tl)", () => {
  for (const nom of ["function TabSimHypotheses(", "function BandeauChargesIncompletes("]) {
    const d = source.indexOf(nom);
    assert.ok(d > 0, nom);
    const corps = source.slice(d, d + 4500);
    assert.ok(/const\s+tl\s*=/.test(corps) && /useLocale\(\)/.test(corps), `${nom} doit définir tl`);
  }
});

test("garde Sprint 16 : le conteneur de contenu est remis en haut à l'arrivée sur une vue portant le signal (bandeau constaté hors écran en recette)", () => {
  assert.ok(/const contenuRef = useRef\(null\)/.test(source));
  assert.ok(/ref=\{contenuRef\}/.test(source), "la ref est posée sur le conteneur de contenu");
  assert.ok(/contenuRef\.current\.scrollTop = 0/.test(source));
  assert.ok(/\[activeTab, signalActif\]/.test(source), "l'effet se déclenche au changement d'onglet");
});
