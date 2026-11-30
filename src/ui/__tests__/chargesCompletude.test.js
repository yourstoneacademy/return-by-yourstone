import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  CLES_CHARGES_DETAILLEES, MODELES_CHARGES, estNonRenseigne, estMontantValide,
  detecterModeleCharges, evaluerCompletudeCharges, traiterSaisiePoste, appliquerBasculeDetaillee,
} from "../chargesDetaillees.js";
import { performCreateStudy, performUpdateScenario } from "../studyActions.js";
import { createApplication, toLegacyEntry } from "../../application/index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";

// Sprint 15 — sécurisation du modèle de charges détaillées : complétude visible, bascule explicite et
// annulable sans écriture, compatibilité legacy. La logique testée ici est celle que le composant
// TabSimHypotheses consomme (module pur) ; le rendu lui-même est validé par la recette navigateur.

const KEY = "sl_biens_v1";
const [COPRO, PNO, GERANCE, GLI, TF] = CLES_CHARGES_DETAILLEES;
const rawOf = (storage) => JSON.parse(storage.getItem(KEY) || "[]");
const build = (raw) => {
  const storage = createInMemoryStorage();
  if (raw) storage.setItem(KEY, JSON.stringify(raw));
  const etudeRepository = createEtudeRepository(storage);
  return { storage, application: createApplication({ etudeRepository }), etudeRepository };
};
const rebuild = (storage) => createApplication({ etudeRepository: createEtudeRepository(storage) });

const legacyAncienne = (id = "OLD15") => ({
  id, mode: "simulation", createdAt: "2023-05-01T00:00:00.000Z",
  bien: { nom: "Ancien", type_bien: "T2", prix_achat: "120000", frais_notaire: "9000", annee_achat: "2021", annee_exploitation: "2022" },
  annees: {}, hypotheses: { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 },
  simHypotheses: { duree_projection: 5, loyer_initial: "600", revalorisation_loyer: 1.5, taux_vacance: 5, charges_pct_loyers: 30, travaux_annuels: "", dotation_amort: "", interets_annee1: "", capital_annee1: "", taux_is: "", taux_is_seuil: "" },
});
const simDe = (application, id) => toLegacyEntry(application.getStudy(id)).simHypotheses;

// Reproduit le câblage UI (setPoste / confirmerBascule) sans React : lit l'état courant, décide, écrit via le
// flux réel performUpdateScenario. Retourne la décision pour que le test puisse simuler « Annuler » (= ne rien écrire).
function saisie(application, id, cle, valeur) {
  const decision = traiterSaisiePoste(simDe(application, id), cle, valeur);
  if (decision.action === "ecrire") performUpdateScenario(application, id, decision.next);
  return decision;
}
function confirmer(application, id, decision) {
  performUpdateScenario(application, id, appliquerBasculeDetaillee(simDe(application, id), decision.cle, decision.valeur));
}

// ── 1. Distinction vide / zéro / invalide ──────────────────────────────────
test("estNonRenseigne : \"\", blanc, null, undefined = non renseigné ; 0 et \"0\" = renseignés", () => {
  for (const v of ["", "   ", null, undefined]) assert.equal(estNonRenseigne(v), true, JSON.stringify(v));
  for (const v of [0, "0", "12", 12.5]) assert.equal(estNonRenseigne(v), false, JSON.stringify(v));
});

test("estMontantValide : nombres ≥ 0 (virgule et espaces tolérés comme parseNum), 0 valide ; texte, négatif, partiel invalides", () => {
  for (const v of [0, "0", "1200", "1 200", "1\u00A0200", "1200,50", "1200.5", 450, 12.5]) assert.equal(estMontantValide(v), true, JSON.stringify(v));
  for (const v of ["", "abc", "12abc", "-5", -5, "1,2,3", "1e3", NaN, Infinity, null, undefined, {}, true]) assert.equal(estMontantValide(v), false, JSON.stringify(v));
});

test("complétude : tout vide → avertir, cinq postes vides, aucun zéro compté", () => {
  const c = evaluerCompletudeCharges({ [COPRO]: "", [PNO]: "", [GERANCE]: "", [GLI]: "", [TF]: "" });
  assert.equal(c.modele, MODELES_CHARGES.DETAILLE);
  assert.deepEqual(c.postesVides, [...CLES_CHARGES_DETAILLEES]);
  assert.equal(c.complet, false);
  assert.equal(c.avertir, true);
  assert.deepEqual(c.postesZero, []);
});

test("complétude : cinq valeurs explicites dont un 0 → complet, plus d'avertissement ; le 0 est un poste renseigné", () => {
  const c = evaluerCompletudeCharges({ [COPRO]: "1200", [PNO]: "0", [GERANCE]: 450, [GLI]: "300,5", [TF]: "800" });
  assert.equal(c.complet, true);
  assert.equal(c.avertir, false);
  assert.deepEqual(c.postesVides, []);
  assert.deepEqual(c.postesZero, [PNO]);
  assert.equal(c.postesRenseignes.length, 5);
});

test("complétude : un seul poste vide (les quatre autres renseignés) → incomplet, avertissement maintenu, poste vide identifié", () => {
  const c = evaluerCompletudeCharges({ [COPRO]: "1", [PNO]: "2", [GERANCE]: "3", [GLI]: "4", [TF]: "" });
  assert.equal(c.complet, false);
  assert.equal(c.avertir, true);
  assert.deepEqual(c.postesVides, [TF]);
});

test("complétude : un texte invalide n'est PAS une valeur explicite valide (incomplet), distinct d'un poste vide", () => {
  const c = evaluerCompletudeCharges({ [COPRO]: "abc", [PNO]: "2", [GERANCE]: "3", [GLI]: "4", [TF]: "5" });
  assert.equal(c.complet, false);
  assert.equal(c.avertir, true);
  assert.deepEqual(c.postesInvalides, [COPRO]);
  assert.deepEqual(c.postesVides, []);
});

test("complétude : clés absentes mais une présente (null ailleurs) → détaillé, les absentes comptent comme non renseignées", () => {
  const c = evaluerCompletudeCharges({ [COPRO]: "250" });
  assert.equal(c.modele, MODELES_CHARGES.DETAILLE);
  assert.deepEqual(c.postesVides, [PNO, GERANCE, GLI, TF]);
  assert.equal(c.avertir, true);
});

test("ancien modèle (aucune clé / null) : modèle historique, AUCUN avertissement lié au modèle détaillé", () => {
  for (const hyp of [undefined, {}, { charges_pct_loyers: 30 }, { [COPRO]: null, [PNO]: null, [GERANCE]: null, [GLI]: null, [TF]: null }]) {
    assert.equal(detecterModeleCharges(hyp), MODELES_CHARGES.HISTORIQUE);
    const c = evaluerCompletudeCharges(hyp);
    assert.equal(c.avertir, false);
    assert.equal(c.complet, false);
  }
});

test("la détection du modèle suit exactement la règle du moteur : une seule clé présente, même vide, suffit", () => {
  assert.equal(detecterModeleCharges({ [GLI]: "" }), MODELES_CHARGES.DETAILLE);
  assert.equal(detecterModeleCharges({ [TF]: 0 }), MODELES_CHARGES.DETAILLE);
});

// ── 2. Décision de saisie / confirmation de bascule ────────────────────────
test("saisie sur ancien modèle : confirmation requise, RIEN n'est écrit (pas de next)", () => {
  const hyp = { charges_pct_loyers: 30 };
  const r = traiterSaisiePoste(hyp, COPRO, "250");
  assert.deepEqual(r, { action: "confirmer", cle: COPRO, valeur: "250" });
  assert.ok(!("next" in r));
  assert.deepEqual(hyp, { charges_pct_loyers: 30 }, "l'entrée n'est pas mutée");
});

test("saisie d'un 0 explicite sur ancien modèle : confirmation requise aussi (0 est une saisie, pas un vide)", () => {
  assert.equal(traiterSaisiePoste({ charges_pct_loyers: 30 }, PNO, "0").action, "confirmer");
  assert.equal(traiterSaisiePoste({ charges_pct_loyers: 30 }, PNO, 0).action, "confirmer");
});

test("effacer un poste sur ancien modèle (valeur vide) : rien à écrire, aucune clé créée", () => {
  assert.deepEqual(traiterSaisiePoste({ charges_pct_loyers: 30 }, COPRO, ""), { action: "ignorer" });
});

test("saisie sur modèle déjà détaillé (nouvelle Projection ou déjà détaillée) : écriture directe, JAMAIS de confirmation", () => {
  const hyp = { [COPRO]: "", [PNO]: "", [GERANCE]: "", [GLI]: "", [TF]: "", charges_pct_loyers: 30 };
  const r = traiterSaisiePoste(hyp, COPRO, "250");
  assert.equal(r.action, "ecrire");
  assert.equal(r.next[COPRO], "250");
  assert.equal(r.next[PNO], "", "les autres postes ne bougent pas");
  assert.equal(traiterSaisiePoste(hyp, COPRO, "").action, "ecrire", "vider un poste d'un modèle détaillé = écriture de \"\" (jamais 0)");
  assert.equal(traiterSaisiePoste(hyp, COPRO, "").next[COPRO], "");
});

test("clé inconnue : erreur explicite", () => {
  assert.throws(() => traiterSaisiePoste({}, "autre_cle", "1"), /clé inconnue/);
  assert.throws(() => appliquerBasculeDetaillee({}, "autre_cle", "1"), /clé inconnue/);
});

test("appliquerBasculeDetaillee : valeur saisie conservée EXACTEMENT, autres postes \"\" (jamais 0), pourcentage historique conservé dans les données, entrée non mutée", () => {
  const hyp = { charges_pct_loyers: 30, loyer_initial: "600" };
  const next = appliquerBasculeDetaillee(hyp, GLI, "1 234,5");
  assert.strictEqual(next[GLI], "1 234,5");
  for (const k of [COPRO, PNO, GERANCE, TF]) assert.strictEqual(next[k], "", k);
  assert.strictEqual(next.charges_pct_loyers, 30);
  assert.strictEqual(next.loyer_initial, "600");
  assert.deepEqual(hyp, { charges_pct_loyers: 30, loyer_initial: "600" });
});

// ── 3. Flux réel Application / Persistence ─────────────────────────────────
test("nouvelle Projection : cinq postes \"\" persistés → modèle détaillé, avertissement ; aucune confirmation pour la première saisie", () => {
  const { application, storage } = build();
  const id = performCreateStudy(application, { nom: "Neuve", type_bien: "T2", mode: "simulation", annee_achat: "2025", annee_exploitation: "2025" }).etude.id;
  const sim = simDe(application, id);
  for (const k of CLES_CHARGES_DETAILLEES) assert.strictEqual(sim[k], "", k);
  for (const k of CLES_CHARGES_DETAILLEES) assert.strictEqual(rawOf(storage)[0].simHypotheses[k], "", `${k} stocké`);
  assert.equal(evaluerCompletudeCharges(sim).avertir, true);
  const d = saisie(application, id, COPRO, "900");
  assert.equal(d.action, "ecrire", "pas de confirmation sur une nouvelle Projection");
  assert.strictEqual(simDe(application, id)[COPRO], "900");
});

test("cinq postes dont un 0 saisi : complet et 0 conservé ; en vider un : incomplet, \"\" conservé (jamais 0), rechargement identique", () => {
  const { application, storage } = build();
  const id = performCreateStudy(application, { nom: "N", mode: "simulation", annee_achat: "2025", annee_exploitation: "2025" }).etude.id;
  ["1200", "0", "450", "300", "800"].forEach((v, i) => saisie(application, id, CLES_CHARGES_DETAILLEES[i], v));
  let sim = simDe(rebuild(storage), id);
  assert.equal(evaluerCompletudeCharges(sim).complet, true);
  assert.strictEqual(sim[PNO], "0", "0 explicite conservé après rechargement");
  saisie(application, id, TF, "");
  sim = simDe(rebuild(storage), id);
  assert.strictEqual(sim[TF], "", "vide conservé (jamais converti en 0)");
  const c = evaluerCompletudeCharges(sim);
  assert.equal(c.complet, false);
  assert.equal(c.avertir, true);
  assert.deepEqual(c.postesVides, [TF]);
});

test("ANNULER : ancienne Projection, saisie → confirmation demandée, rien écrit ; stockage strictement identique, modèle historique, calcul au pourcentage inchangé", () => {
  const { application, storage } = build([legacyAncienne()]);
  const avant = storage.getItem(KEY);
  const calculAvant = application.recalculateStudy("OLD15").results.map((r) => r.charges_courantes);
  const d = saisie(application, "OLD15", COPRO, "250");
  assert.equal(d.action, "confirmer");
  // « Annuler » = aucun appel d'écriture
  assert.strictEqual(storage.getItem(KEY), avant, "aucune écriture dans le storage");
  assert.equal(detecterModeleCharges(simDe(application, "OLD15")), MODELES_CHARGES.HISTORIQUE);
  assert.deepEqual(application.recalculateStudy("OLD15").results.map((r) => r.charges_courantes), calculAvant);
  assert.ok(calculAvant.slice(1).every((c) => c > 0), "charges au pourcentage des loyers (branche legacy)");
  assert.ok(!CLES_CHARGES_DETAILLEES.some((k) => k in rawOf(storage)[0].simHypotheses), "aucune clé détaillée créée");
});

test("CONFIRMER : valeur exacte persistée, quatre autres postes \"\", modèle détaillé, % ignoré par le moteur (charges = 250 × revalorisation), % conservé en données", () => {
  const { application, storage } = build([legacyAncienne()]);
  const d = saisie(application, "OLD15", COPRO, "250");
  confirmer(application, "OLD15", d);
  const raw = rawOf(storage)[0].simHypotheses;
  assert.strictEqual(raw[COPRO], "250");
  for (const k of [PNO, GERANCE, GLI, TF]) assert.strictEqual(raw[k], "", k);
  assert.strictEqual(raw.charges_pct_loyers, 30, "compatibilité : pourcentage conservé");
  const sim = simDe(application, "OLD15");
  assert.equal(detecterModeleCharges(sim), MODELES_CHARGES.DETAILLE);
  const c = evaluerCompletudeCharges(sim);
  assert.equal(c.avertir, true);
  assert.deepEqual(c.postesVides, [PNO, GERANCE, GLI, TF]);
  const out = application.recalculateStudy("OLD15");
  out.results.slice(1).forEach((r, i) => {
    assert.ok(Math.abs(r.charges_courantes - 250 * Math.pow(1.015, i)) < 1e-9, `année ${i + 1} : 250 revalorisé, pourcentage ignoré`);
  });
});

test("saisies suivantes après confirmation : écriture directe, plus de confirmation", () => {
  const { application } = build([legacyAncienne()]);
  confirmer(application, "OLD15", saisie(application, "OLD15", COPRO, "250"));
  const d2 = saisie(application, "OLD15", PNO, "90");
  assert.equal(d2.action, "ecrire");
  assert.strictEqual(simDe(application, "OLD15")[PNO], "90");
  assert.strictEqual(simDe(application, "OLD15")[COPRO], "250");
});

test("confirmer un 0 explicite sur ancienne Projection : 0 conservé (valeur renseignée), les autres restent \"\"", () => {
  const { application, storage } = build([legacyAncienne()]);
  confirmer(application, "OLD15", saisie(application, "OLD15", TF, "0"));
  const raw = rawOf(storage)[0].simHypotheses;
  assert.strictEqual(raw[TF], "0");
  assert.strictEqual(raw[COPRO], "");
});

test("RECHARGEMENT : ancienne Projection non touchée reste historique (même après modification d'un autre champ) ; Projection basculée reste détaillée, valeurs identiques", () => {
  const { application, storage } = build([legacyAncienne("OLD_A"), legacyAncienne("OLD_B")]);
  // autre champ modifié sur A, comme le fait le composant (état complet, sans clés détaillées)
  performUpdateScenario(application, "OLD_A", { ...simDe(application, "OLD_A"), loyer_initial: "700" });
  // bascule sur B
  confirmer(application, "OLD_B", saisie(application, "OLD_B", GERANCE, "420"));
  const rechargee = rebuild(storage);
  assert.equal(detecterModeleCharges(simDe(rechargee, "OLD_A")), MODELES_CHARGES.HISTORIQUE, "A reste historique");
  assert.ok(!CLES_CHARGES_DETAILLEES.some((k) => k in rawOf(storage).find((e) => e.id === "OLD_A").simHypotheses), "aucune clé détaillée apparue sur A");
  assert.equal(detecterModeleCharges(simDe(rechargee, "OLD_B")), MODELES_CHARGES.DETAILLE, "B reste détaillée");
  assert.strictEqual(simDe(rechargee, "OLD_B")[GERANCE], "420");
  assert.strictEqual(simDe(rechargee, "OLD_B").charges_pct_loyers, 30);
  // A recalcule toujours au pourcentage
  assert.ok(rechargee.recalculateStudy("OLD_A").results[1].charges_courantes > 0);
});

test("non-régression moteur : branche legacy et branche détaillée donnent les mêmes résultats qu'avant (aucune formule modifiée)", () => {
  const { application } = build([legacyAncienne()]);
  const r = application.recalculateStudy("OLD15").results[1];
  // loyer 600×12, vacance 5 % → loyers effectifs 6840 ; charges 30 % → 2052
  assert.ok(Math.abs(r.charges_courantes - 2052) < 1e-9, `legacy : ${r.charges_courantes}`);
});

// ── 4. Garde de régression : composant UI ───────────────────────────────────
// Le test de rendu n'existe pas côté node (JSX) : ces contrôles statiques empêchent la réapparition du défaut
// détecté en recette navigateur (« tl is not defined » à l'ouverture de l'onglet Hypothèses Projection)
// et vérifient le câblage minimal du composant au module testé ci-dessus.
const __dirname = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(__dirname, "..", "..", "Return-v3_57.jsx"), "utf8");
const debut = source.indexOf("function TabSimHypotheses(");
const fin = source.indexOf("// ─── ONGLET PERFORMANCE", debut);
const corps = source.slice(debut, fin);

test("TabSimHypotheses : trouvé dans le source et délimité", () => {
  assert.ok(debut > 0 && fin > debut && corps.length > 500);
});

test("TabSimHypotheses : `tl` est défini dans le composant dès qu'il est utilisé (régression « tl is not defined »)", () => {
  assert.ok(/\btl\(/.test(corps), "le composant utilise tl()");
  assert.ok(/const\s+tl\s*=/.test(corps), "tl doit être défini localement");
  assert.ok(/useLocale\(\)/.test(corps), "locale lue via useLocale()");
});

test("TabSimHypotheses : câblé au module de complétude / bascule, sans écriture directe sur les cinq postes", () => {
  assert.ok(corps.includes("evaluerCompletudeCharges(") && corps.includes("traiterSaisiePoste(") && corps.includes("appliquerBasculeDetaillee("));
  assert.ok(!/onChange=\{set\(cle\)\}/.test(corps), "les cinq postes ne passent plus par set(cle) direct");
  assert.ok(corps.includes('data-testid="charges-incompletes"') && corps.includes('data-testid="bascule-confirmation"'));
});

test("TabSimHypotheses : le texte d'aide du pourcentage n'annonce plus qu'il reste actif « jusqu'à un montant non vide »", () => {
  assert.ok(!/Inutilisé tant qu'un montant détaillé est renseigné/.test(corps));
  // Sprint 25 — ADAPTATION JUSTIFIÉE : le champ en pourcentage (libellés IGNORÉ / ACTIF) est supprimé de l'interface.
  assert.ok(!/IGNORÉ/.test(corps) && !/Charges en % des loyers/.test(corps));
});
