// ─── APPLICATION · createApplication ────────────────────────────────────────
// Sprint R-002.D §7. "L'Application doit dépendre du CONTRAT de persistance,
// pas de l'implémentation localStorage." createApplication({ repository })
// est l'exemple conceptuel donné par le sprint — adapté ici à l'architecture
// réellement obtenue en R-002.C : les Repositories (Étude/Profil/Sélection)
// sont injectés, jamais importés en dur depuis src/persistence à l'intérieur
// de cette fonction. Le module src/persistence n'est référencé nulle part
// dans ce fichier — seule la forme (list/get/save/remove/...) est requise,
// ce qui permettra de brancher un futur repository Supabase sans toucher à
// ce fichier (§22 : "le changement d'infrastructure ne doit pas devenir un
// changement d'architecture UI").
//
// createApplication ne contient aucune formule financière et ne recopie pas
// le Financial Engine : elle importe recalculateEtude (R-002.C), qui
// lui-même appelle src/engine, seule référence pour les calculs.

import { createNewEtude } from "./createEtude.js";
import { createRetrospectiveFromProjection } from "./createRetrospectiveFromProjection.js";
import { loadEtudeFromLegacy, toLegacyEntry } from "./loadEtude.js";
import {
  updateInvestissement,
  updateTrajectoire,
  updateParametresAnalyse,
  updateScenario,
  setPeriodeObservee,
  removePeriodeObservee,
  addFinancement,
  updateFinancement,
  removeFinancement,
} from "./updateEtude.js";
import { recalculateEtude } from "./recalculateEtude.js";
import { prepareEtudeForUI } from "./prepareForUI.js";
import {
  buildExportPayload,
  buildSingleEtudeExportPayload,
  parseImportPayload,
  mergeImportedBiens,
  shouldImportProfil,
} from "./importExport.js";

// createApplication({ etudeRepository, profilRepository, selectionRepository })
// -> objet de cas d'usage liés aux repositories fournis. Chaque repository
// est optionnel indépendamment : un appelant qui n'a besoin que des Études
// peut n'injecter que `etudeRepository`.
export function createApplication({ etudeRepository, profilRepository, selectionRepository } = {}) {
  function requireEtudeRepository(opName) {
    if (!etudeRepository) throw new Error(`Application.${opName}: etudeRepository requis mais non injecté.`);
    return etudeRepository;
  }

  return {
    // ── Études ──────────────────────────────────────────────────────────
    listStudies() {
      return requireEtudeRepository("listStudies").list();
    },

    // listStudiesRaw — R-002.M-CORRECTIF (Checkpoint 5). Accès brut
    // (legacy), nécessaire pour resynchroniser l'état React après un
    // import sans risquer une divergence avec le stockage : l'import
    // legacy tolère des entrées non convertibles en Étude Domain (cf.
    // R-002.D, mergeImportedBiens), donc listStudies() (qui ignore
    // silencieusement les entrées non convertibles) pourrait sinon
    // afficher un état différent de ce qui est réellement persisté.
    listStudiesRaw() {
      return requireEtudeRepository("listStudiesRaw").listRaw();
    },

    getStudy(id) {
      return requireEtudeRepository("getStudy").get(id);
    },

    createStudy(input) {
      const repo = requireEtudeRepository("createStudy");
      const etude = createNewEtude(input);
      repo.save(etude);
      return etude;
    },

    updateStudyInvestissement(id, patch) {
      const repo = requireEtudeRepository("updateStudyInvestissement");
      const current = repo.get(id);
      if (!current) throw new Error(`Application.updateStudyInvestissement: Étude "${id}" introuvable.`);
      const updated = updateInvestissement(current, patch);
      repo.save(updated);
      return updated;
    },

    updateStudyTrajectoire(id, patch) {
      const repo = requireEtudeRepository("updateStudyTrajectoire");
      const current = repo.get(id);
      if (!current) throw new Error(`Application.updateStudyTrajectoire: Étude "${id}" introuvable.`);
      const updated = updateTrajectoire(current, patch);
      repo.save(updated);
      return updated;
    },

    // updateStudyParametresAnalyse — R-002.M (Mission D). Étude.parametresAnalyse
    // (tauxActualisation/tauxRevalorisation), Model Freeze v1.0.
    updateStudyParametresAnalyse(id, patch) {
      const repo = requireEtudeRepository("updateStudyParametresAnalyse");
      const current = repo.get(id);
      if (!current) throw new Error(`Application.updateStudyParametresAnalyse: Étude "${id}" introuvable.`);
      const updated = updateParametresAnalyse(current, patch);
      repo.save(updated);
      return updated;
    },

    // updateStudyHypotheses — R-002.M. Opération composée NOMMÉE (pas un
    // updateEtude(path,value) générique, explicitement interdit) : le
    // legacy TabHypotheses édite en une seule fois 4 champs qui vivent
    // maintenant sur DEUX concepts Domain différents depuis le Model
    // Freeze v1.0 (tauxActualisation/tauxRevalorisation ->
    // parametresAnalyse ; tauxIS/seuilIS -> Fiscalite.parametres). Cette
    // fonction applique les deux changements Domain puis persiste UNE
    // SEULE FOIS (repo.save appelé une fois), conformément à "UNE
    // modification -> UNE persistance" (R-002.F).
    updateStudyHypotheses(id, { tauxActualisation, tauxRevalorisation, tauxIS, seuilIS } = {}) {
      const repo = requireEtudeRepository("updateStudyHypotheses");
      const current = repo.get(id);
      if (!current) throw new Error(`Application.updateStudyHypotheses: Étude "${id}" introuvable.`);
      const withParametresAnalyse = updateParametresAnalyse(current, { tauxActualisation, tauxRevalorisation });
      const updated = updateInvestissement(withParametresAnalyse, { fiscalite: { parametres: { tauxIS, seuilIS } } });
      repo.save(updated);
      return updated;
    },

    updateStudyScenario(id, patch) {
      const repo = requireEtudeRepository("updateStudyScenario");
      const current = repo.get(id);
      if (!current) throw new Error(`Application.updateStudyScenario: Étude "${id}" introuvable.`);
      const updated = updateScenario(current, patch);
      repo.save(updated);
      return updated;
    },

    setStudyPeriodeObservee(id, periode) {
      const repo = requireEtudeRepository("setStudyPeriodeObservee");
      const current = repo.get(id);
      if (!current) throw new Error(`Application.setStudyPeriodeObservee: Étude "${id}" introuvable.`);
      const updated = setPeriodeObservee(current, periode);
      repo.save(updated);
      return updated;
    },

    // removeStudyPeriodeObservee — Sprint R-002.H, symétrique de
    // setStudyPeriodeObservee.
    removeStudyPeriodeObservee(id, index) {
      const repo = requireEtudeRepository("removeStudyPeriodeObservee");
      const current = repo.get(id);
      if (!current) throw new Error(`Application.removeStudyPeriodeObservee: Étude "${id}" introuvable.`);
      const updated = removePeriodeObservee(current, index);
      repo.save(updated);
      return updated;
    },

    // ── R-002.J — Financements ──────────────────────────────────────────
    addStudyFinancement(id, financement) {
      const repo = requireEtudeRepository("addStudyFinancement");
      const current = repo.get(id);
      if (!current) throw new Error(`Application.addStudyFinancement: Étude "${id}" introuvable.`);
      const updated = addFinancement(current, financement);
      repo.save(updated);
      return updated;
    },

    updateStudyFinancement(id, financementId, patch) {
      const repo = requireEtudeRepository("updateStudyFinancement");
      const current = repo.get(id);
      if (!current) throw new Error(`Application.updateStudyFinancement: Étude "${id}" introuvable.`);
      const updated = updateFinancement(current, financementId, patch);
      repo.save(updated);
      return updated;
    },

    removeStudyFinancement(id, financementId) {
      const repo = requireEtudeRepository("removeStudyFinancement");
      const current = repo.get(id);
      if (!current) throw new Error(`Application.removeStudyFinancement: Étude "${id}" introuvable.`);
      const updated = removeFinancement(current, financementId);
      repo.save(updated);
      return updated;
    },

    removeStudy(id) {
      requireEtudeRepository("removeStudy").remove(id);
    },

    // Sprint 12 — crée le snapshot rétrospectif d'une Projection existante (même Bien.id,
    // nouvel Etude.id fourni par l'appelant, scenario null, aucune donnée observée).
    createRetrospectiveFromProjection(projectionId, { id } = {}) {
      return createRetrospectiveFromProjection(requireEtudeRepository("createRetrospectiveFromProjection"), projectionId, id);
    },

    // saveStudy — EX-S1 (Mes Études, duplication). Passthrough minimal et
    // justifié : persiste une Étude déjà entièrement construite (ex. un
    // clone) sans passer par un use case de mutation spécifique. Réutilisé
    // par studyActions.performDuplicateStudy plutôt que d'accéder au
    // Repository directement depuis l'UI (règle d'architecture).
    saveStudy(etude) {
      requireEtudeRepository("saveStudy").save(etude);
      return etude;
    },

    // recalculateStudy — pas de dépendance repository (le calcul n'est
    // jamais écrit comme source de vérité, cf. R-002.A/B/C) ; accepte soit
    // un id (relu via le repository), soit une Étude déjà en main.
    recalculateStudy(idOrEtude) {
      const etude = typeof idOrEtude === "string" ? requireEtudeRepository("recalculateStudy").get(idOrEtude) : idOrEtude;
      if (!etude) throw new Error("Application.recalculateStudy: Étude introuvable.");
      return recalculateEtude(etude);
    },

    prepareStudyForUI(idOrEtude) {
      const computed = this.recalculateStudy(idOrEtude);
      return prepareEtudeForUI(computed);
    },

    // ── Profil ──────────────────────────────────────────────────────────
    getProfil() {
      if (!profilRepository) throw new Error("Application.getProfil: profilRepository requis mais non injecté.");
      return profilRepository.get();
    },
    saveProfil(profil) {
      if (!profilRepository) throw new Error("Application.saveProfil: profilRepository requis mais non injecté.");
      profilRepository.save(profil);
    },

    // ── Sélection (étude active) ───────────────────────────────────────
    getActiveStudyId() {
      if (!selectionRepository) throw new Error("Application.getActiveStudyId: selectionRepository requis mais non injecté.");
      return selectionRepository.getActiveEtudeId();
    },
    setActiveStudyId(id) {
      if (!selectionRepository) throw new Error("Application.setActiveStudyId: selectionRepository requis mais non injecté.");
      selectionRepository.setActiveEtudeId(id);
    },

    // ── Reset ───────────────────────────────────────────────────────────
    // Portée volontairement limitée aux données migrées par R-002.D
    // (Étude/Profil/Sélection). Return-v3_57.jsx conserve la responsabilité
    // de purger sl_feedback_v1/sl_tour_done_v1/sl_version_seen_v1 tant que
    // ces flux ne sont pas eux-mêmes migrés (voir rapport final, "flux
    // legacy restants") — ne pas y toucher ici serait sortir du périmètre
    // de ce Repository.
    resetAll() {
      requireEtudeRepository("resetAll").clear();
      if (profilRepository) profilRepository.reset();
      if (selectionRepository) selectionRepository.clear();
    },

    // ── Import / Export ────────────────────────────────────────────────
    exportPortfolio(appVersion) {
      const repo = requireEtudeRepository("exportPortfolio");
      const profil = profilRepository ? profilRepository.get() : undefined;
      return buildExportPayload({ profil, etudes: repo.list(), appVersion });
    },

    exportStudy(id, appVersion) {
      const repo = requireEtudeRepository("exportStudy");
      const etude = repo.get(id);
      if (!etude) throw new Error(`Application.exportStudy: Étude "${id}" introuvable.`);
      const profil = profilRepository ? profilRepository.get() : undefined;
      return buildSingleEtudeExportPayload({ profil, etude, appVersion });
    },

    // importPortfolio — reproduit handleImport à l'identique : format
    // rejeté si data.biens n'est pas un tableau ; fusion par id (import
    // écrase l'existant de même id, le reste est conservé) ; profil importé
    // seulement si data.profil.prenom est renseigné.
    importPortfolio(data) {
      const repo = requireEtudeRepository("importPortfolio");
      const parsed = parseImportPayload(data);
      if (!parsed.ok) return { ok: false, msg: parsed.msg };

      const existingRaw = repo.listRaw();
      const merged = mergeImportedBiens(existingRaw, parsed.biens);
      repo.replaceAllRaw(merged);

      if (profilRepository && shouldImportProfil(parsed.profil)) {
        profilRepository.save(parsed.profil);
      }

      return { ok: true, msg: `Import réussi — ${parsed.biens.length} bien(s) importé(s).` };
    },
  };
}
