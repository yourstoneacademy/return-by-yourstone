import { test } from "node:test";
import assert from "node:assert/strict";
import { detectAnomalies } from "../detectAnomalies.js";

test("detectAnomalies — bien absent retourne []", () => {
  assert.deepEqual(detectAnomalies(null, {}, {}, []), []);
});

test("detectAnomalies — aucune anomalie détectée sur des données complètes et cohérentes", () => {
  const bien = {
    nom: "T3 Toulouse", prix_achat: "185000", frais_notaire: "14800", duree_amortissement: 25,
    prets: [{ montant_emprunt: "150000", taux_emprunt: "3.5", duree_emprunt: "20" }],
  };
  const hypotheses = { taux_actualisation: 4, taux_revalorisation: 2.5 };
  const annees = { 1: { loyers_hc: "9600", interets_emprunt: "5100", dotation_amortissement: "7400" } };
  const anomalies = detectAnomalies(bien, annees, hypotheses, []);
  assert.deepEqual(anomalies, []);
});

test("detectAnomalies — une anomalie n'est pas automatiquement une erreur bloquante (sévérités distinctes)", () => {
  const bien = { nom: "", prix_achat: "185000", frais_notaire: "14800", prets: [{ montant_emprunt: "150000", taux_emprunt: "3.5", duree_emprunt: "20" }] };
  const hypotheses = { taux_actualisation: 4, taux_revalorisation: 2.5 };
  const anomalies = detectAnomalies(bien, {}, hypotheses, []);
  const nomManquant = anomalies.find(a => a.msg.includes("Nom du bien"));
  assert.equal(nomManquant.sev, "warn"); // pas "error"
});

test("detectAnomalies — prix d'achat manquant est une erreur bloquante", () => {
  const bien = { nom: "X", prix_achat: "", frais_notaire: "14800", prets: [] };
  const anomalies = detectAnomalies(bien, {}, {}, []);
  const prix = anomalies.find(a => a.msg.includes("Prix d'achat"));
  assert.equal(prix.sev, "error");
});

test("detectAnomalies — tri par sévérité : error avant warn avant info", () => {
  const bien = {
    nom: "", prix_achat: "", frais_notaire: "",
    prets: [{ montant_emprunt: "150000", taux_emprunt: "", duree_emprunt: "" }],
    duree_amortissement: 25,
  };
  const annees = { 1: { dotation_amortissement: "" } };
  const anomalies = detectAnomalies(bien, annees, {}, []);
  const order = { error: 0, warn: 1, info: 2 };
  for (let i = 1; i < anomalies.length; i++) {
    assert.ok(order[anomalies[i - 1].sev] <= order[anomalies[i].sev]);
  }
});

test("detectAnomalies — total emprunté > coût total : erreur avec montants formatés en euros", () => {
  const bien = { nom: "X", prix_achat: "100000", frais_notaire: "5000", prets: [{ montant_emprunt: "200000", taux_emprunt: "3", duree_emprunt: "20" }] };
  const anomalies = detectAnomalies(bien, {}, {}, []);
  const surendette = anomalies.find(a => a.cat === "Financement" && a.msg.includes("supérieur au coût total"));
  assert.ok(surendette);
  assert.match(surendette.msg, /€/);
});

test("detectAnomalies — taux de prêt élevé (>15%) déclenche une alerte, pas une erreur", () => {
  const bien = { nom: "X", prix_achat: "100000", frais_notaire: "5000", prets: [{ montant_emprunt: "50000", taux_emprunt: "18", duree_emprunt: "20" }] };
  const anomalies = detectAnomalies(bien, {}, {}, []);
  const tauxEleve = anomalies.find(a => a.msg.includes("taux élevé"));
  assert.equal(tauxEleve.sev, "warn");
});

test("detectAnomalies — baisse de loyers >50% d'une année sur l'autre détectée", () => {
  const bien = { nom: "X", prix_achat: "100000", frais_notaire: "5000", prets: [] };
  const annees = { 1: { loyers_hc: "10000" }, 2: { loyers_hc: "4000" } };
  const anomalies = detectAnomalies(bien, annees, {}, []);
  assert.ok(anomalies.some(a => a.msg.includes("baisse des loyers")));
});

test("detectAnomalies — déterminisme", () => {
  const bien = { nom: "X", prix_achat: "100000", frais_notaire: "5000", prets: [] };
  const a1 = detectAnomalies(bien, {}, {}, []);
  const a2 = detectAnomalies(bien, {}, {}, []);
  assert.deepEqual(a1, a2);
});
