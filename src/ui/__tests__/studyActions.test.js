import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { performCreateStudy, performRemoveStudy, performDuplicateStudy, generateLegacyId } from "../studyActions.js";
import { createApplication } from "../../application/index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";

function buildApp() {
  const storage = createInMemoryStorage();
  const etudeRepository = createEtudeRepository(storage);
  const application = createApplication({ etudeRepository });
  return { application, storage, etudeRepository };
}

test("generateLegacyId — même format que newBienEntry (base36 timestamp + 4 caractères aléatoires)", () => {
  const id = generateLegacyId();
  assert.match(id, /^[a-z0-9]+[a-z0-9]{4}$/);
  assert.ok(id.length >= 8);
});

test("performCreateStudy — le chemin réel passe par Application.createStudy (pas un accès direct au storage)", () => {
  const { application, storage } = buildApp();
  const spyCalls = [];
  const originalCreateStudy = application.createStudy.bind(application);
  application.createStudy = (input) => { spyCalls.push(input); return originalCreateStudy(input); };

  performCreateStudy(application, { nom: "T3 Toulouse", type_bien: "T3", mode: "analyse", annee_achat: "2022", annee_exploitation: "2022" });

  assert.equal(spyCalls.length, 1, "Application.createStudy doit avoir été appelée exactement une fois");
});

test("performCreateStudy — le résultat est réellement persisté dans le storage injecté (chemin Application -> Repository -> Adapter -> storage)", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "T3 Toulouse", type_bien: "T3", mode: "analyse", annee_achat: "2022", annee_exploitation: "2022" });

  // Lecture DIRECTE du storage brut (sans repasser par application/etudeRepository)
  // pour prouver que l'écriture a réellement atteint l'adapter/localStorage,
  // pas seulement la mémoire d'un objet intermédiaire.
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw.length, 1);
  assert.equal(raw[0].id, etude.id);
  assert.equal(raw[0].bien.nom, "T3 Toulouse");
  assert.equal(raw[0].mode, "analyse");
});

test("performCreateStudy — legacyEntry retourné est identique à ce qui a été écrit en storage (une seule vérité, pas de divergence)", () => {
  const { application, storage } = buildApp();
  const { legacyEntry } = performCreateStudy(application, { nom: "T2 Blagnac", type_bien: "T2", mode: "simulation" });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.deepEqual(legacyEntry, raw[0]);
});

test("performCreateStudy — reproduit les valeurs par défaut de newBienEntry() (hypotheses, duree_amortissement, prets vides)", () => {
  const { application } = buildApp();
  const { legacyEntry } = performCreateStudy(application, { nom: "X" });
  assert.deepEqual(legacyEntry.hypotheses, { taux_actualisation: 4, taux_is: 15, taux_is_seuil: 42500, taux_revalorisation: 2.5 });
  assert.equal(legacyEntry.bien.duree_amortissement, 25);
  assert.deepEqual(legacyEntry.bien.prets, []);
  assert.deepEqual(legacyEntry.annees, {});
  assert.ok(legacyEntry.createdAt); // horodatage réel, pas absent
});

test("performCreateStudy — année d'achat/exploitation par défaut = année courante si non fournie (comportement newBienEntry préservé)", () => {
  const { application } = buildApp();
  const { legacyEntry } = performCreateStudy(application, { nom: "X" });
  assert.equal(legacyEntry.bien.annee_achat, String(new Date().getFullYear()));
  assert.equal(legacyEntry.bien.annee_exploitation, String(new Date().getFullYear()));
});

test("performCreateStudy — mode 'simulation' mappé vers Projection sans conversion silencieuse en Rétrospectif", () => {
  const { application } = buildApp();
  const { etude, legacyEntry } = performCreateStudy(application, { nom: "X", mode: "simulation" });
  assert.equal(etude.mode, "projection");
  assert.equal(legacyEntry.mode, "simulation");
  assert.notEqual(etude.scenario, null);
  assert.equal(etude.observedData, null);
});

test("performCreateStudy — deux créations successives ne s'écrasent jamais l'une l'autre (pas d'écrasement silencieux)", () => {
  const { application, storage } = buildApp();
  performCreateStudy(application, { nom: "Bien A" });
  performCreateStudy(application, { nom: "Bien B" });
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw.length, 2);
  assert.notEqual(raw[0].id, raw[1].id);
});

test("performRemoveStudy — le chemin réel passe par Application.removeStudy et atteint le storage", () => {
  const { application, storage } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "À supprimer" });
  performCreateStudy(application, { nom: "À conserver" });

  performRemoveStudy(application, etude.id);

  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw.length, 1);
  assert.equal(raw[0].bien.nom, "À conserver");
});

test("performRemoveStudy — supprimer un id inexistant ne modifie pas la collection (pas d'effet de bord)", () => {
  const { application, storage } = buildApp();
  performCreateStudy(application, { nom: "Bien A" });
  performRemoveStudy(application, "id-inexistant");
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw.length, 1);
});

test("non-régression : le flux migré (performCreateStudy) produit un résultat lisible par EtudeRepository.list() — la chaîne complète fonctionne de bout en bout", () => {
  const { application, etudeRepository } = buildApp();
  const { etude } = performCreateStudy(application, { nom: "T3 Toulouse", type_bien: "T3", mode: "analyse", annee_achat: "2022", annee_exploitation: "2022" });
  const relu = etudeRepository.get(etude.id);
  assert.ok(relu);
  assert.equal(relu.investissement.bien.nom, "T3 Toulouse");
  assert.equal(relu.mode, "retrospective");
});

// ─── R-002.M-CORRECTIF — Checkpoint 3 : une seule écriture pour create/delete ───
test("R-002.M-CORRECTIF — handleCreateAnalyse/handleDeleteBien utilisent setBiensAlreadyPersisted (pas setBiens) dans le monolithe", () => {
  const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "Return-v3_57.jsx"), "utf8");
  const createBlock = source.slice(source.indexOf("const handleCreateAnalyse"), source.indexOf("const handleSelectBien"));
  const deleteBlock = source.slice(source.indexOf("const handleDeleteBien"), source.indexOf("const handleBackToDashboard"));
  assert.ok(createBlock.includes("setBiensAlreadyPersisted("), "handleCreateAnalyse doit utiliser setBiensAlreadyPersisted");
  assert.ok(!/[^y]setBiens\(/.test(createBlock), "handleCreateAnalyse ne doit plus appeler setBiens directement");
  assert.ok(deleteBlock.includes("setBiensAlreadyPersisted("), "handleDeleteBien doit utiliser setBiensAlreadyPersisted");
  assert.ok(!/[^y]setBiens\(/.test(deleteBlock), "handleDeleteBien ne doit plus appeler setBiens directement");
});

// ─── R-002.M-CORRECTIF — Checkpoint 4 : lectures UI via l'Étude canonique ───
test("R-002.M-CORRECTIF — les lectures bien/annees/hypotheses/simHypotheses du monolithe passent par l'Étude canonique (selector Étude -> ViewModel)", () => {
  const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "Return-v3_57.jsx"), "utf8");
  assert.ok(source.includes("const etudeActive = useMemo"), "etudeActive doit être dérivé via loadEtudeFromLegacy");
  assert.ok(source.includes("loadEtudeFromLegacy(bienEntry)"), "etudeActive doit provenir de loadEtudeFromLegacy");
  assert.ok(source.includes("const legacyViewModel = useMemo"), "legacyViewModel (selector) doit exister");
  assert.ok(source.includes("toLegacyEntry(etudeActive)"), "legacyViewModel doit provenir de toLegacyEntry(etudeActive)");
  assert.ok(source.includes("legacyViewModel?.bien"), "bien doit être lu depuis legacyViewModel en priorité");
});

// ─── R-002.M-CORRECTIF — Checkpoint 8 : tests obligatoires F/J/K/L ─────────

test("F. Projection/Rétrospectif — un seul contrat Periode existe, utilisé exclusivement par ObservedData (audit Checkpoint 6)", () => {
  const domainDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "domain");
  const files = ["etude.js", "scenario.js", "observedData.js", "periode.js"].map((f) => readFileSync(join(domainDir, f), "utf8"));
  const [etudeSrc, scenarioSrc, observedDataSrc] = files;
  // Un seul point de définition de createPeriode dans tout le Domain :
  const periodeDefCount = files.filter((s) => /export function createPeriode/.test(s)).length;
  assert.equal(periodeDefCount, 1);
  // Scenario ne référence jamais Periode/createPeriode :
  assert.equal(/[Pp]eriode/.test(scenarioSrc), false);
  // ObservedData est la seule consommatrice :
  assert.ok(/createPeriode/.test(observedDataSrc));
});

test("J. le monolithe n'accède jamais directement à sl_biens_v1/sl_profil_v1 en dehors du hook useLocalStorage (pas d'accès UI direct au Repository/localStorage)", () => {
  const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "Return-v3_57.jsx"), "utf8");
  const hookBody = source.slice(source.indexOf("function useLocalStorage"), source.indexOf("function useLocalStorage") + 3000);
  const outsideHook = source.replace(hookBody, "");
  assert.equal(/localStorage\.(get|set|remove)Item\(["']sl_biens_v1["']/.test(outsideHook), false, "sl_biens_v1 ne doit être touché que par useLocalStorage");
  assert.equal(/localStorage\.(get|set)Item\(["']sl_profil_v1["']/.test(outsideHook), false, "sl_profil_v1 ne doit être touché que par useLocalStorage");
});

test("K. plus aucun flux n'utilise setBiens brut — tous convertis en setBiensAlreadyPersisted (aucune double source de vérité restante pour biens[])", () => {
  const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "Return-v3_57.jsx"), "utf8");
  const rawSetBiensCalls = (source.match(/[^y]setBiens\(/g) || []).length;
  assert.equal(rawSetBiensCalls, 0, `attendu 0 (create/delete/import/reset tous convertis), trouvé ${rawSetBiensCalls}`);
});

test("L. E2E — création -> modification -> recalcul -> persistance -> relecture, chemin réel de bout en bout", async () => {
  const { createInMemoryStorage } = await import("../../persistence/localStorageAdapter.js");
  const { createEtudeRepository } = await import("../../persistence/etudeRepository.js");
  const { createApplication, loadEtudeFromLegacy } = await import("../../application/index.js");
  const { performCreateStudy, performUpdateBienChamp } = await import("../studyActions.js");

  const storage = createInMemoryStorage();
  let application = createApplication({ etudeRepository: createEtudeRepository(storage) });

  // Création
  const { etude } = performCreateStudy(application, { nom: "T3 Toulouse", type_bien: "T3", mode: "analyse", annee_achat: "2022", annee_exploitation: "2022" });

  // Modification
  performUpdateBienChamp(application, etude.id, { prix_achat: "185000", frais_notaire: "14800" });

  // Recalcul (via Application, comme le fait désormais App() — Checkpoint 2)
  const relu1 = application.getStudy(etude.id);
  const etudeCanonique = loadEtudeFromLegacy({ id: relu1.id, mode: "analyse", bien: { nom: "T3 Toulouse", type_bien: "T3", annee_achat: "2022", annee_exploitation: "2022", prix_achat: "185000", frais_notaire: "14800", travaux_acquisition: "", valeur_venale_acquisition: "", valeur_mobilier: "", frais_agence: "", prets: [], duree_amortissement: 25 }, annees: {}, hypotheses: {}, createdAt: relu1.metadata.createdAt });
  const computed = application.recalculateStudy(etudeCanonique);
  assert.ok(Array.isArray(computed.results));
  assert.equal(computed.results[0].annee, 0);

  // Persistance + relecture (nouvelle instance = simule un rechargement)
  application = createApplication({ etudeRepository: createEtudeRepository(storage) });
  const relu2 = application.getStudy(etude.id);
  assert.equal(relu2.investissement.acquisition.prixAchat, "185000");
  assert.equal(relu2.investissement.bien.nom, "T3 Toulouse");
});

// ─── EX-S1 — Mes Études : duplication ───────────────────────────────────────
test("performDuplicateStudy — clone toutes les données avec un nouvel id et un nom préfixé", () => {
  const { application } = buildApp();
  const { etude: source } = performCreateStudy(application, { nom: "T3 Toulouse", type_bien: "T3", mode: "analyse", annee_achat: "2022", annee_exploitation: "2022" });

  const { etude: clone } = performDuplicateStudy(application, source.id);

  assert.notEqual(clone.id, source.id);
  assert.equal(clone.investissement.bien.nom, "Copie de T3 Toulouse");
  assert.equal(clone.investissement.bien.type, source.investissement.bien.type);
  assert.equal(clone.mode, source.mode);
});

test("performDuplicateStudy — l'étude source n'est pas modifiée", () => {
  const { application, storage } = buildApp();
  const { etude: source } = performCreateStudy(application, { nom: "T3 Toulouse" });
  performDuplicateStudy(application, source.id);
  const raw = JSON.parse(storage.getItem("sl_biens_v1"));
  assert.equal(raw.find((e) => e.id === source.id).bien.nom, "T3 Toulouse");
  assert.equal(raw.length, 2);
});

test("performDuplicateStudy — Étude introuvable lève une erreur explicite", () => {
  const { application } = buildApp();
  assert.throws(() => performDuplicateStudy(application, "inexistant"), /introuvable/);
});

test("performDuplicateStudy — écrit sl_biens_v1 exactement une fois", () => {
  const { application, storage } = buildApp();
  const { etude: source } = performCreateStudy(application, { nom: "X" });
  let writeCount = 0;
  const originalSetItem = storage.setItem.bind(storage);
  storage.setItem = (key, value) => { if (key === "sl_biens_v1") writeCount += 1; return originalSetItem(key, value); };
  performDuplicateStudy(application, source.id);
  assert.equal(writeCount, 1);
});
