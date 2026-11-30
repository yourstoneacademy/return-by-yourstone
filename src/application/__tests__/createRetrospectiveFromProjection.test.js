import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createApplication, createRetrospectiveFromProjection, comparerEtudes } from "../index.js";
import { createInMemoryStorage } from "../../persistence/localStorageAdapter.js";
import { createEtudeRepository } from "../../persistence/etudeRepository.js";
import { MODES, isBienIdValide, validateEtude } from "../../domain/index.js";
import {
  performCreateStudy, performCreateRetrospectiveFromProjection, performUpdateBienChamp, performUpdateHypotheses,
  performUpdateScenario, performAddFinancement, performSetPeriode, performDuplicateStudy, performRemoveStudy,
} from "../../ui/studyActions.js";

// Sprint 12 — Projection → Rétrospectif : use case, indépendance des snapshots, persistance, comparateur, UI wiring.

const KEY = "sl_biens_v1";
const gele = (o) => { Object.values(o).forEach((v) => { if (v && typeof v === "object") gele(v); }); return Object.freeze(o); };
const build = (raw) => {
  const storage = createInMemoryStorage();
  if (raw) storage.setItem(KEY, JSON.stringify(raw));
  const etudeRepository = createEtudeRepository(storage);
  return { storage, etudeRepository, application: createApplication({ etudeRepository }) };
};
const rawOf = (storage) => JSON.parse(storage.getItem(KEY) || "[]");

// Projection complète : bien, acquisition, 2 financements, fiscalité, scénario.
function projectionComplete(application) {
  const p = performCreateStudy(application, { nom: "T3 Blagnac", type_bien: "T3", mode: "simulation", annee_achat: "2024", annee_exploitation: "2025" }).etude;
  performUpdateBienChamp(application, p.id, { adresse: "12 rue X", surface: "62" });
  performUpdateBienChamp(application, p.id, { prix_achat: "160000", frais_notaire: "12800", valeur_venale_acquisition: "165000", travaux_acquisition: "4000" });
  performAddFinancement(application, p.id, { montant_emprunt: "150000", duree_emprunt: "25", taux_emprunt: "3.8", taux_adi: "0.25", frais_caution: "1000", frais_dossier: "400" });
  performAddFinancement(application, p.id, { montant_emprunt: "8000", duree_emprunt: "5", taux_emprunt: "4", taux_adi: "0", frais_caution: "0", frais_dossier: "100" });
  performUpdateHypotheses(application, p.id, { taux_actualisation: 5, taux_is: 17, taux_is_seuil: 40000, taux_revalorisation: 3 });
  performUpdateScenario(application, p.id, { duree_projection: 8, loyer_initial: "650", taux_vacance: 5, charges_pct_loyers: 30, travaux_annuels: "300" });
  return application.getStudy(p.id);
}
const creerRetro = (application, projectionId) => performCreateRetrospectiveFromProjection(application, projectionId).etude;

// ─── Cas 1 à 4 : création nominale ──────────────────────────────────────────
test("Cas 1 — création nominale : nouvelle étude, mode rétrospectif, nouvel Etude.id, MÊME Bien.id, validée et persistée", () => {
  const { application, storage } = build();
  const p = projectionComplete(application);
  const r = creerRetro(application, p.id);
  assert.equal(r.mode, MODES.RETROSPECTIVE);
  assert.equal(r.mode, "retrospective");
  assert.notEqual(r.id, p.id);
  assert.strictEqual(r.investissement.bien.id, p.investissement.bien.id);
  assert.ok(isBienIdValide(r.investissement.bien.id));
  assert.deepEqual(validateEtude(r), []);
  const raw = rawOf(storage);
  assert.equal(raw.length, 2);
  const rawR = raw.find((e) => e.id === r.id);
  assert.equal(rawR.mode, "analyse");
  assert.equal(rawR.bien.id, p.investissement.bien.id);
});

test("Cas 1 bis — Etude.id : nouveau, jamais celui de la Projection, jamais égal au Bien.id ; un id absent / réutilisé / déjà existant est refusé", () => {
  const { application, etudeRepository } = build();
  const p = projectionComplete(application);
  const r = creerRetro(application, p.id);
  assert.notEqual(r.id, r.investissement.bien.id);
  for (const mauvais of [undefined, null, "", "   ", 42, p.id, r.id]) {
    assert.throws(() => application.createRetrospectiveFromProjection(p.id, { id: mauvais }), /Etude\.id/, String(mauvais));
  }
  assert.throws(() => application.createRetrospectiveFromProjection(p.id), /Etude\.id/);
  assert.equal(etudeRepository.list().length, 2, "aucune étude créée par les appels refusés");
});

test("Cas 2 — scenario supprimé : retrospective.scenario === null (le scénario projeté n'est pas transformé)", () => {
  const { application } = build();
  const p = projectionComplete(application);
  assert.ok(p.scenario && p.scenario.loyerInitial !== undefined, "la Projection a bien un scénario");
  const r = creerRetro(application, p.id);
  assert.strictEqual(r.scenario, null);
  assert.ok(!JSON.stringify(r).includes("dureeProjection"));
});

test("Cas 3 — données réelles initiales vides : observedData.periodes.length === 0", () => {
  const { application } = build();
  const r = creerRetro(application, projectionComplete(application).id);
  assert.ok(r.observedData && Array.isArray(r.observedData.periodes));
  assert.equal(r.observedData.periodes.length, 0);
});

test("Cas 4 — données projetées NON copiées : les périodes projetées ne deviennent pas des périodes observées (même après rechargement)", () => {
  const { application, storage } = build();
  const p = projectionComplete(application);
  const periodesProjetees = application.recalculateStudy(p.id).periodesProjetees;
  assert.ok(periodesProjetees.length > 0);
  const r = creerRetro(application, p.id);
  assert.deepEqual(r.observedData.periodes, []);
  const rechargee = createApplication({ etudeRepository: createEtudeRepository(storage) }).getStudy(r.id);
  assert.deepEqual(rechargee.observedData.periodes, []);
  assert.equal(application.recalculateStudy(r.id).periodesProjetees, null, "une rétrospective n'a pas de périodes projetées");
  const rawR = rawOf(storage).find((e) => e.id === r.id);
  assert.deepEqual(rawR.annees, {});
  assert.ok(!("simHypotheses" in rawR) || rawR.simHypotheses === undefined);
});

// ─── Copie : valeurs équivalentes, références indépendantes ─────────────────
test("Copie — Bien, Acquisition, Financements, Fiscalité (+ trajectoire) : valeurs équivalentes, références DISTINCTES", () => {
  const { application } = build();
  const p = projectionComplete(application);
  const r = creerRetro(application, p.id);
  const pi = p.investissement, ri = r.investissement;
  for (const part of ["bien", "acquisition", "financements", "fiscalite"]) {
    assert.notStrictEqual(ri[part], pi[part], `${part} partagé par référence`);
    assert.deepEqual(ri[part], pi[part], `${part} : valeurs équivalentes`);
  }
  assert.equal(ri.financements.length, 2);
  ri.financements.forEach((f, i) => assert.notStrictEqual(f, pi.financements[i], `financement ${i} partagé`));
  assert.notStrictEqual(ri.fiscalite.parametres, pi.fiscalite.parametres);
  assert.notStrictEqual(r.trajectoire, p.trajectoire);
  assert.deepEqual(r.trajectoire, p.trajectoire, "années d'achat / d'exploitation du même bien");
  assert.strictEqual(ri.bien.id, pi.bien.id, "Bien.id strictement égal en valeur");
  assert.equal(ri.bien.nom, "T3 Blagnac");
  assert.equal(ri.acquisition.prixAchat, "160000");
});

// ─── Cas 5 à 8 : indépendance ───────────────────────────────────────────────
test("Cas 5 — indépendance Bien : modifier le Bien de la rétrospective ne modifie pas celui de la Projection (identité préservée avant modification volontaire)", () => {
  const { application } = build();
  const p = projectionComplete(application);
  const r = creerRetro(application, p.id);
  assert.strictEqual(r.investissement.bien.id, p.investissement.bien.id);
  const avant = JSON.stringify(application.getStudy(p.id));
  performUpdateBienChamp(application, r.id, { nom: "Renommé en rétro", adresse: "Autre adresse", surface: "99", type_bien: "T5" });
  assert.equal(JSON.stringify(application.getStudy(p.id)), avant, "Projection inchangée");
  assert.equal(application.getStudy(r.id).investissement.bien.nom, "Renommé en rétro");
  assert.strictEqual(application.getStudy(r.id).investissement.bien.id, p.investissement.bien.id, "modifier nom / adresse ne change pas Bien.id");
});

test("Cas 5 bis — sens inverse : modifier la Projection (bien, scénario, hypothèses) ne modifie pas la Rétrospective", () => {
  const { application } = build();
  const p = projectionComplete(application);
  const r = creerRetro(application, p.id);
  const avant = JSON.stringify(application.getStudy(r.id));
  performUpdateBienChamp(application, p.id, { nom: "Projection renommée" });
  performUpdateBienChamp(application, p.id, { prix_achat: "999999" });
  performUpdateScenario(application, p.id, { loyer_initial: "1200" });
  performUpdateHypotheses(application, p.id, { taux_actualisation: 9 });
  performAddFinancement(application, p.id, { montant_emprunt: "1", duree_emprunt: "1", taux_emprunt: "1", taux_adi: "0", frais_caution: "0", frais_dossier: "0" });
  assert.equal(JSON.stringify(application.getStudy(r.id)), avant, "Rétrospective inchangée");
});

test("Cas 6 — indépendance Acquisition (dans les deux sens)", () => {
  const { application } = build();
  const p = projectionComplete(application);
  const r = creerRetro(application, p.id);
  const acqP = JSON.stringify(application.getStudy(p.id).investissement.acquisition);
  performUpdateBienChamp(application, r.id, { prix_achat: "111111", frais_notaire: "1", travaux_acquisition: "2", valeur_venale_acquisition: "3" });
  assert.equal(JSON.stringify(application.getStudy(p.id).investissement.acquisition), acqP);
  const acqR = JSON.stringify(application.getStudy(r.id).investissement.acquisition);
  performUpdateBienChamp(application, p.id, { prix_achat: "222222" });
  assert.equal(JSON.stringify(application.getStudy(r.id).investissement.acquisition), acqR);
});

test("Cas 7 — indépendance Financements : ajout, modification, suppression d'un côté ne touchent pas l'autre", () => {
  const { application } = build();
  const p = projectionComplete(application);
  const r = creerRetro(application, p.id);
  const finP = JSON.stringify(application.getStudy(p.id).investissement.financements);
  performAddFinancement(application, r.id, { montant_emprunt: "5000", duree_emprunt: "3", taux_emprunt: "2", taux_adi: "0", frais_caution: "0", frais_dossier: "0" });
  assert.equal(application.getStudy(r.id).investissement.financements.length, 3);
  assert.equal(JSON.stringify(application.getStudy(p.id).investissement.financements), finP);
  const finR = JSON.stringify(application.getStudy(r.id).investissement.financements);
  const premier = application.getStudy(p.id).investissement.financements[0];
  application.updateStudyFinancement(p.id, premier.id, { montantInitial: "1" });
  application.removeStudyFinancement(p.id, application.getStudy(p.id).investissement.financements[1].id);
  assert.equal(JSON.stringify(application.getStudy(r.id).investissement.financements), finR);
});

test("Cas 8 — indépendance Fiscalité (taux IS, seuil, durée d'amortissement) dans les deux sens", () => {
  const { application } = build();
  const p = projectionComplete(application);
  const r = creerRetro(application, p.id);
  const fisP = JSON.stringify(application.getStudy(p.id).investissement.fiscalite);
  performUpdateHypotheses(application, r.id, { taux_is: 25, taux_is_seuil: 1 });
  assert.equal(JSON.stringify(application.getStudy(p.id).investissement.fiscalite), fisP);
  const fisR = JSON.stringify(application.getStudy(r.id).investissement.fiscalite);
  performUpdateHypotheses(application, p.id, { taux_is: 31, taux_is_seuil: 2 });
  assert.equal(JSON.stringify(application.getStudy(r.id).investissement.fiscalite), fisR);
});

// ─── Cas 9 et 10 : refus ────────────────────────────────────────────────────
test("Cas 9 — Projection inexistante : échec explicite, aucune rétrospective partielle créée, rien d'écrit", () => {
  const { application, storage } = build();
  const p = projectionComplete(application);
  const avant = storage.getItem(KEY);
  assert.throws(() => performCreateRetrospectiveFromProjection(application, "inexistant"), /introuvable/);
  assert.throws(() => performCreateRetrospectiveFromProjection(application, undefined), /introuvable/);
  assert.throws(() => performCreateRetrospectiveFromProjection(application, ""), /introuvable/);
  assert.equal(storage.getItem(KEY), avant);
  assert.equal(application.listStudies().length, 1);
  assert.ok(p);
});

test("Cas 10 — étude source déjà rétrospective : refus, aucune transformation d'une rétrospective en seconde rétrospective", () => {
  const { application, storage } = build();
  const retro = performCreateStudy(application, { nom: "Déjà rétro", mode: "analyse" }).etude;
  const avant = storage.getItem(KEY);
  assert.throws(() => performCreateRetrospectiveFromProjection(application, retro.id), /n'est pas une projection/);
  assert.equal(storage.getItem(KEY), avant);
  assert.equal(application.listStudies().length, 1);
});

test("Projection sans Bien.id valide : refus explicite, aucune identité inventée", () => {
  const { application, etudeRepository } = build();
  const p = projectionComplete(application);
  const sansId = { ...p, id: "P-sans-id", investissement: { ...p.investissement, bien: { ...p.investissement.bien, id: "" } } };
  const faux = { get: (id) => (id === "P-sans-id" ? sansId : etudeRepository.get(id)), save: () => { throw new Error("ne doit pas sauvegarder"); } };
  assert.throws(() => createRetrospectiveFromProjection(faux, "P-sans-id", "nouvel-id"), /Bien\.id/);
});

// ─── Non-mutation ───────────────────────────────────────────────────────────
test("Non-mutation — la création ne modifie pas la Projection source (Bien, Acquisition, Financements, Fiscalité, Trajectoire, scénario, métadonnées) ni son entrée stockée", () => {
  const { application, storage } = build();
  const p = projectionComplete(application);
  const avantEtude = JSON.stringify(application.getStudy(p.id));
  const avantRaw = JSON.stringify(rawOf(storage).find((e) => e.id === p.id));
  const parties = (e) => ["bien", "acquisition", "financements", "fiscalite"].map((k) => JSON.stringify(e.investissement[k])).concat(JSON.stringify(e.trajectoire), JSON.stringify(e.scenario), JSON.stringify(e.metadata));
  const avantParties = parties(application.getStudy(p.id));
  creerRetro(application, p.id);
  assert.equal(JSON.stringify(application.getStudy(p.id)), avantEtude);
  assert.deepEqual(parties(application.getStudy(p.id)), avantParties);
  assert.equal(JSON.stringify(rawOf(storage).find((e) => e.id === p.id)), avantRaw, "entrée de la Projection strictement identique dans sl_biens_v1");
});

test("Non-mutation — builder appelé avec un dépôt dont l'Étude est profondément gelée : aucune écriture sur la source", () => {
  const { application, etudeRepository } = build();
  const p = projectionComplete(application);
  const figee = gele(structuredClone(application.getStudy(p.id)));
  const saved = [];
  const depot = { get: (id) => (id === p.id ? figee : null), save: (e) => saved.push(e) };
  assert.doesNotThrow(() => createRetrospectiveFromProjection(depot, p.id, "R-nouveau"));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].id, "R-nouveau");
  assert.ok(etudeRepository);
});

test("Métadonnées — la rétrospective a ses propres métadonnées (createdAt neuf), sans copie de la copie brute legacy de la Projection", () => {
  const { application } = build();
  const p = projectionComplete(application);
  const r = creerRetro(application, p.id);
  assert.ok(r.metadata.createdAt);
  assert.ok(!("_legacy" in r.metadata), "metadata._legacy de la Projection n'est pas recopié");
});

test("Indépendance en mémoire — dépôt qui renvoie TOUJOURS la même instance de la Projection : aucune référence partagée (y compris imbriquée), muter la rétrospective ne touche pas la source", () => {
  const { application } = build();
  const p = projectionComplete(application);
  const source = structuredClone(application.getStudy(p.id));
  const reference = JSON.stringify(source);
  let sauvee = null;
  const depot = { get: (id) => (id === p.id ? source : null), save: (e) => { sauvee = e; } };
  const r = createRetrospectiveFromProjection(depot, p.id, "R-mem");
  assert.strictEqual(sauvee, r);
  const si = source.investissement, ri = r.investissement;
  const nonPartages = [
    [ri.bien, si.bien], [ri.acquisition, si.acquisition], [ri.financements, si.financements], [ri.fiscalite, si.fiscalite],
    [ri.fiscalite.parametres, si.fiscalite.parametres], [r.trajectoire, source.trajectoire], [ri.financements[0], si.financements[0]], [ri.financements[1], si.financements[1]],
  ];
  nonPartages.forEach(([a, b], i) => assert.notStrictEqual(a, b, `objet partagé par référence (#${i})`));
  // mutation volontaire de chaque partie de la rétrospective : la source ne bouge pas
  ri.bien.nom = "MUTÉ"; ri.acquisition.prixAchat = "MUTÉ"; ri.financements[0].montantInitial = "MUTÉ"; ri.financements.push({ id: "x" });
  ri.fiscalite.parametres.tauxIS = "MUTÉ"; r.trajectoire.anneeAchat = "MUTÉ";
  assert.equal(JSON.stringify(source), reference, "Projection source intacte après mutation de la rétrospective");
});

// ─── Persistance ────────────────────────────────────────────────────────────
test("Persistance — Projection P1 / Bien B1 et Rétrospective R1 / Bien B1 coexistent : deux entrées distinctes de sl_biens_v1, indexées par Etude.id", () => {
  const { application, storage, etudeRepository } = build();
  const p = projectionComplete(application);
  const r = creerRetro(application, p.id);
  const raw = rawOf(storage);
  assert.equal(raw.length, 2);
  assert.deepEqual(raw.map((e) => e.id).sort(), [p.id, r.id].sort());
  assert.equal(raw[0].bien.id, raw[1].bien.id);
  assert.notEqual(raw[0].id, raw[1].id);
  assert.ok(storage.getItem(KEY) !== null);
  assert.equal(etudeRepository.list().length, 2);
  // modifier une étude met à jour SON entrée (upsert par Etude.id), pas celle de l'autre
  performUpdateBienChamp(application, r.id, { nom: "R modifiée" });
  assert.equal(rawOf(storage).length, 2);
  assert.equal(rawOf(storage).find((e) => e.id === p.id).bien.nom, "T3 Blagnac");
  // supprimer la rétrospective ne supprime pas la projection (même Bien.id, Etude.id distinct)
  performRemoveStudy(application, r.id);
  assert.deepEqual(rawOf(storage).map((e) => e.id), [p.id]);
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "persistence", "etudeRepository.js"), "utf8");
  assert.match(src, /findIndex\(\(e\) => e && e\.id === rebuilt\.id\)/, "upsert toujours par Etude.id");
});

test("Persistance — rechargement : la rétrospective conserve Bien.id, mode, scenario null, observedData vide ; recréer plusieurs rétrospectifs de la même projection est possible (Etude.id distincts)", () => {
  const { application, storage } = build();
  const p = projectionComplete(application);
  const r1 = creerRetro(application, p.id), r2 = creerRetro(application, p.id);
  assert.notEqual(r1.id, r2.id);
  const app2 = createApplication({ etudeRepository: createEtudeRepository(storage) });
  for (const r of [r1, r2]) {
    const l = app2.getStudy(r.id);
    assert.equal(l.investissement.bien.id, p.investissement.bien.id);
    assert.equal(l.mode, "retrospective");
    assert.strictEqual(l.scenario, null);
    assert.deepEqual(l.observedData.periodes, []);
  }
  assert.equal(app2.listStudies().length, 3);
});

// ─── Comparateur : garde-fou Bien.id ────────────────────────────────────────
const saisirAnnee = (application, id, annee, donnees) => performSetPeriode(application, id, annee, donnees);

test("Comparateur Cas A / E — même Bien.id (deux études, Etude.id différents) : comparaison autorisée", () => {
  const { application } = build();
  const p = projectionComplete(application);
  const r = creerRetro(application, p.id);
  assert.notEqual(p.id, r.id);
  saisirAnnee(application, r.id, 1, { loyers_hc: "7000", charges_copro: "800", assurance_pno: "150", honoraires_gerance: "300", gli: "100", taxe_fonciere: "600", travaux: "250", dotation_amortissement: "5000", interets_emprunt: "6000", adi: "400", capital_rembourse_saisi: "", is: "0" });
  const sortie = comparerEtudes(application.getStudy(p.id), application.getStudy(r.id));
  assert.ok(sortie.length >= 1);
  assert.equal(sortie[0].annee, 1);
  assert.equal(sortie[0].comparaisons.find((c) => c.champ === "loyers_hc").statut, "COMPARABLE");
});

test("Comparateur Cas B — Bien.id différents : comparaison refusée (message explicite) ; rien n'est calculé ni écrit", () => {
  const { application, storage } = build();
  const p = projectionComplete(application);
  const autre = performCreateStudy(application, { nom: "Autre bien", mode: "analyse" }).etude;
  assert.notEqual(p.investissement.bien.id, autre.investissement.bien.id);
  const avant = storage.getItem(KEY);
  assert.throws(() => comparerEtudes(application.getStudy(p.id), application.getStudy(autre.id)), /biens différents/);
  assert.equal(storage.getItem(KEY), avant);
});

test("Comparateur Cas C — Bien.id manquant côté Projection : refus explicite (identité non inventée)", () => {
  const { application } = build();
  const p = projectionComplete(application);
  const r = creerRetro(application, p.id);
  for (const vide of ["", "   ", undefined, null]) {
    const projSansId = { ...application.getStudy(p.id), investissement: { ...p.investissement, bien: { ...p.investissement.bien, id: vide } } };
    assert.throws(() => comparerEtudes(projSansId, application.getStudy(r.id)), /absente ou invalide côté projection/, String(vide));
  }
  const projSansBien = { ...application.getStudy(p.id), investissement: { ...p.investissement, bien: undefined } };
  assert.throws(() => comparerEtudes(projSansBien, application.getStudy(r.id)), /côté projection/);
});

test("Comparateur Cas D — Bien.id manquant côté Rétrospective : refus explicite", () => {
  const { application } = build();
  const p = projectionComplete(application);
  const r = creerRetro(application, p.id);
  for (const vide of ["", "  ", undefined, null]) {
    const retroSansId = { ...application.getStudy(r.id), investissement: { ...application.getStudy(r.id).investissement, bien: { ...r.investissement.bien, id: vide } } };
    assert.throws(() => comparerEtudes(application.getStudy(p.id), retroSansId), /absente ou invalide côté rétrospectif/, String(vide));
  }
});

test("Comparateur — ordre des contrôles : mauvais mode refusé en premier (messages N9 inchangés) ; Bien.id numérique valide accepté, mais 5 ≠ \"5\"", () => {
  const { application } = build();
  const p = projectionComplete(application);
  const r = creerRetro(application, p.id);
  assert.throws(() => comparerEtudes(application.getStudy(r.id), application.getStudy(p.id)), /mode projection/);
  assert.throws(() => comparerEtudes(application.getStudy(p.id), application.getStudy(p.id)), /mode rétrospectif/);
  const avec = (e, id) => ({ ...e, investissement: { ...e.investissement, bien: { ...e.investissement.bien, id } } });
  assert.doesNotThrow(() => comparerEtudes(avec(application.getStudy(p.id), 5), avec(application.getStudy(r.id), 5)));
  assert.throws(() => comparerEtudes(avec(application.getStudy(p.id), 5), avec(application.getStudy(r.id), "5")), /biens différents/);
});

// ─── Intégration du parcours complet ────────────────────────────────────────
test("Parcours complet — Projection persistée → rétrospectif créé → persisté → rechargé → Bien.id vérifié → comparerEtudes() valide ; puis Bien A + Bien B → refusé", () => {
  const { application, storage } = build();
  const p = projectionComplete(application);
  const r = creerRetro(application, p.id);

  const app2 = createApplication({ etudeRepository: createEtudeRepository(storage) }); // rechargement complet
  const pL = app2.getStudy(p.id), rL = app2.getStudy(r.id);
  assert.strictEqual(rL.investissement.bien.id, pL.investissement.bien.id);
  assert.notEqual(rL.id, pL.id);

  // saisie des données réelles dans la rétrospective, puis comparaison
  performSetPeriode(app2, rL.id, 1, { loyers_hc: "7000", charges_copro: "800", assurance_pno: "150", honoraires_gerance: "300", gli: "100", taxe_fonciere: "600", travaux: "300", dotation_amortissement: "5100", interets_emprunt: "6000", adi: "400", capital_rembourse_saisi: "", is: "0" });
  performSetPeriode(app2, rL.id, 3, { loyers_hc: "7200", is: "0" });
  const sortie = comparerEtudes(app2.getStudy(p.id), app2.getStudy(r.id));
  assert.deepEqual(sortie.map((x) => x.annee), [1, 2, 3, 4, 5, 6, 7, 8], "union des années : 1 et 3 saisies, le reste seulement en Projection");
  assert.equal(sortie.find((x) => x.annee === 1).comparaisons.find((c) => c.champ === "loyers_hc").statut, "COMPARABLE");
  assert.equal(sortie.find((x) => x.annee === 2).comparaisons.find((c) => c.champ === "loyers_hc").statut, "ANNEE_ABSENTE_RETROSPECTIF");

  // Bien A + Bien B → refus
  const autre = performCreateStudy(app2, { nom: "Bien B", mode: "analyse" }).etude;
  assert.throws(() => comparerEtudes(app2.getStudy(p.id), app2.getStudy(autre.id)), /biens différents/);
  // et une duplication de la projection (même Bien.id) reste comparable à la rétrospective
  const { etude: copie } = performDuplicateStudy(app2, p.id);
  assert.doesNotThrow(() => comparerEtudes(app2.getStudy(copie.id), app2.getStudy(r.id)));
});

// ─── UI wiring ──────────────────────────────────────────────────────────────
test("UI action — performCreateRetrospectiveFromProjection : Etude + entrée legacy synchronisable (mode analyse, même bien.id, annees vide), via Application uniquement", () => {
  const { application, storage } = build();
  const p = projectionComplete(application);
  const { etude, legacyEntry } = performCreateRetrospectiveFromProjection(application, p.id);
  assert.equal(legacyEntry.id, etude.id);
  assert.equal(legacyEntry.mode, "analyse");
  assert.equal(legacyEntry.bien.id, p.investissement.bien.id);
  assert.deepEqual(legacyEntry.annees, {});
  assert.equal(legacyEntry.bien.nom, "T3 Blagnac");
  assert.deepEqual(legacyEntry.bien.prets.map((x) => x.montant_emprunt), ["150000", "8000"]);
  assert.equal(rawOf(storage).find((e) => e.id === etude.id).bien.id, legacyEntry.bien.id);
  assert.equal(legacyEntry.simHypotheses, undefined);
});

test("UI action — l'identifiant est généré par le mécanisme existant (generateLegacyId) : 200 créations, aucun doublon d'Etude.id", () => {
  const { application } = build();
  const p = projectionComplete(application);
  const ids = new Set(Array.from({ length: 200 }, () => creerRetro(application, p.id).id));
  assert.equal(ids.size, 200);
  assert.ok(!ids.has(p.id));
});

const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const brut = (f) => readFileSync(join(racine, f), "utf8");
const code = (f) => brut(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

test("UI source — le bouton n'apparaît que pour une Projection ouverte et appelle l'action (pas le repository, pas localStorage, pas de nouvelle route)", () => {
  const jsx = brut("Return-v3_57.jsx");
  assert.match(jsx, /\{isSimulation&&bienEntry&&\(\s*<button type="button" onClick=\{handleCreateRetro\}/);
  assert.match(jsx, /performCreateRetrospectiveFromProjection\(application, bienActifId\)/);
  const handler = jsx.slice(jsx.indexOf("const handleCreateRetro"), jsx.indexOf("const handleSelectBien"));
  assert.doesNotMatch(handler, /localStorage|etudeRepository|createEtude|new Etude/);
  assert.match(handler, /setBienActifId\(legacyEntry\.id\)/, "ouverture via la sélection existante");
  assert.equal((jsx.match(/handleCreateRetro/g) || []).length, 2, "défini une fois, utilisé une fois (le bouton d'en-tête)");
  assert.match(jsx, /"workspace\.btn_create_retro":\s*\{ fr:"Créer le rétrospectif"/);
});

// ─── Architecture ───────────────────────────────────────────────────────────
test("architecture — use case sans React / DOM / stockage / Supabase / Suite ; aucun identifiant relationnel ; Domain ↛ Application", () => {
  const uc = code("application/createRetrospectiveFromProjection.js");
  assert.doesNotMatch(uc, /react|localStorage|sessionStorage|document\.|window\.|supabase|yourstone[-_ ]?suite/i);
  for (const f of ["application/createRetrospectiveFromProjection.js", "application/createApplication.js", "ui/studyActions.js", "domain/etude.js", "domain/bien.js", "application/comparerEtudes.js"]) {
    assert.doesNotMatch(code(f), /projectionId\s*[:=]|retrospectiveId|studyGroupId|investmentId|parentStudyId/, f);
  }
  assert.doesNotMatch(code("domain/etude.js"), /createRetrospectiveFromProjection/);
  assert.doesNotMatch(uc, /from\s+["'][^"']*(\/ui\/|\/engine\/|persistence)/, "Application ne dépend ni de l'UI, ni du moteur, ni de la persistance concrète");
});

test("architecture — moteurs, recalcul, périodes projetées, entrées moteur et contrat Periode non touchés par le Sprint 12", () => {
  for (const f of ["engine/computeSimulation.js", "engine/computeAllYears.js", "application/recalculateEtude.js", "application/projectionPeriodes.js", "domain/adapters/engineInputs.js", "domain/periode.js", "domain/champsAnnuels.js"]) {
    assert.doesNotMatch(code(f), /createRetrospectiveFromProjection|bien-commun|retrospectiveId/, f);
  }
});
