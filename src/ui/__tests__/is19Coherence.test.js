import { test } from "node:test";
import assert from "node:assert/strict";
import { computeAllYears, parseNum } from "../../engine/index.js";
import { evaluerAnnee, erreursChampsAnnee, notesProvenanceRetro, evaluerRetrospectif } from "../completudeRetrospectif.js";
import { construireContexteSynthese, construirePromptSynthese } from "../synthesePrompt.js";

// Sprint 19 — la provenance de l'IS (complétude, contexte transmis à la synthèse) correspond au montant réellement utilisé.
const outils = { parseNum };
const OUTILS_PROMPT = { fmt: { eur: (v) => `${Math.round(v)} €`, pct: (v) => `${(v * 100).toFixed(1)} %`, n: (v) => String(v) }, parseNum };
const hyp = { taux_is: 15, taux_is_seuil: 42500, taux_actualisation: 4, taux_revalorisation: 2 };
const bien = { prix_achat: "150000", frais_notaire: "12000", apport: "30000", annee_achat: 2020, annee_exploitation: 2021, prets: [] };
const Y = (o = {}) => ({ loyers_hc: "30000", charges_encaissees: "", autres_produits: "", charges_copro: "500", travaux: "", assurance_pno: "100", honoraires_gerance: "300", gli: "100", taxe_fonciere: "600", dotation_amortissement: "2000", interets_emprunt: "1000", adi: "0", capital_rembourse_saisi: "150", is: "", ...o });
const sansIs = () => { const d = Y(); delete d.is; return d; };

test("provenance — pour chaque cas, estimé ⇔ montant moteur = IS théorique ET is_saisi faux ; saisi ⇔ is_saisi vrai", () => {
  for (const [nom, d, estime] of [["vide", Y({ is: "" }), true], ["absent", sansIs(), true], ["null", Y({ is: null }), true], ["blanc", Y({ is: "  " }), true], ["\"0\"", Y({ is: "0" }), false], ["0", Y({ is: 0 }), false], ["150", Y({ is: "150" }), false]]) {
    const r = computeAllYears(bien, { 1: d }, hyp).find((x) => x.annee === 1);
    const e = evaluerAnnee(d, outils);
    assert.equal(e.isEstimeParMoteur, estime, nom);
    assert.equal(r.is_saisi, !estime, nom);
    assert.ok(r.isTheorique > 0, "situation de test : IS théorique strictement positif");
    if (estime) assert.equal(r.is, r.isTheorique, nom); else assert.notEqual(r.is, r.isTheorique, nom);
  }
});

test("zéro explicite — jamais signalé comme absence de saisie, ni dans les notes ni dans le prompt", () => {
  for (const is of ["0", 0]) {
    const annees = { 1: Y({ is }), 2: Y({ is: "160" }) };
    const res = computeAllYears(bien, annees, hyp);
    assert.deepEqual(notesProvenanceRetro(annees, res, outils).isEstimes, [], String(is));
    const contexte = construireContexteSynthese({ isSimulation: false, annees, results: res, outils, libellesChamps: {} });
    const prompt = construirePromptSynthese({ contexte, bien, results: res, hypotheses: hyp, profil: null, outils: OUTILS_PROMPT });
    assert.doesNotMatch(prompt, /IS non saisi/, String(is));
    assert.doesNotMatch(prompt, /compté pour 0/, String(is));
  }
});

test("estimé — la synthèse mentionne l'IS non saisi (estimation) pour \"\", absent, null et blanc", () => {
  for (const d of [Y({ is: "" }), sansIs(), Y({ is: null }), Y({ is: "  " })]) {
    const annees = { 1: d, 2: Y({ is: "160" }) };
    const res = computeAllYears(bien, annees, hyp);
    assert.deepEqual(notesProvenanceRetro(annees, res, outils).isEstimes, [1]);
    const contexte = construireContexteSynthese({ isSimulation: false, annees, results: res, outils, libellesChamps: {} });
    assert.deepEqual(contexte.retro.notes.isEstimes, [1]);
  }
});

test("invalide — champ IS listé comme invalide (formulaire et complétude), jamais comme vide ni estimé ; les valeurs ne sont pas modifiées", () => {
  for (const is of ["abc", "12abc", "-50", "null", "0 €"]) {
    const d = Y({ is }); const avant = JSON.stringify(d);
    const err = erreursChampsAnnee(d, outils);
    assert.ok("is" in err, `erreur sur le champ IS : ${is}`);
    assert.equal(err.is.brut, is);
    const e = evaluerAnnee(d, outils);
    assert.equal(e.isInvalide, true); assert.equal(e.isEstimeParMoteur, false); assert.ok(!e.vides.includes("is"));
    assert.equal(JSON.stringify(d), avant);
    assert.ok(evaluerRetrospectif({ 1: d }, outils).constats.invalides.some((i) => i.cle === "is"));
  }
  assert.ok(!("is" in erreursChampsAnnee(Y({ is: "0" }), outils)), "zéro explicite : aucune erreur");
  assert.ok(!("is" in erreursChampsAnnee(Y({ is: "" }), outils)), "non renseigné : aucune erreur");
});
