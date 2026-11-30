import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { mensualiteUnPret, mensualiteCreditAdi } from "../bienFinancementSynthese.js";

// Sprint 41 — Bien & Financement : sous-vues Synthèse / Détail & paramètres (organisation et présentation uniquement).
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const source = readFileSync(join(racine, "Return-v3_57.jsx"), "utf8");
const a = source.indexOf("function TabBien("), b = source.indexOf("// ─── ONGLET RÉGIME FISCAL");
const tab = source.slice(a, b);
const iSyn = tab.indexOf('vue==="synthese"&&'), iDet = tab.indexOf('vue==="detail"&&');
const synth = tab.slice(iSyn, iDet), detail = tab.slice(iDet);
const card = source.slice(source.indexOf("function PretCard("), a);
const lab = (k, l = "fr") => { const m = source.match(new RegExp(`"${k.replace(/\./g, "\\.")}":\\s*\\{\\s*fr:"([^"]*)",\\s*en:"([^"]*)"`)); assert.ok(m, k); return l === "fr" ? m[1] : m[2]; };
const pmt = (cap, tauxPct, ans) => { const tm = tauxPct / 100 / 12, n = ans * 12; return (cap * tm) / (1 - Math.pow(1 + tm, -n)); };
const P1 = { montant_emprunt: "150000", duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0.3" };
const P2 = { montant_emprunt: "40000", duree_emprunt: "10", taux_emprunt: "2", taux_adi: "0" };

test("Test 1 — mensualité par prêt : annuité constante + ADI mensuelle ; la carte de prêt utilise la même source que la Synthèse", () => {
  // ADAPTATION JUSTIFIÉE (Sprint 42) : l'expression de la mensualité n'est plus copiée dans PretCard ni dans le helper : une fonction unique `mensualiteCapital` les sert
  // (mutualisation ciblée du calcul de mensualité, taux 0 % géré explicitement). Les anciennes assertions de texte source sont remplacées par l'identité de source.
  const helper = readFileSync(join(racine, "ui", "bienFinancementSynthese.js"), "utf8");
  // ADAPTATION JUSTIFIÉE (Sprint 43) : `mensualiteCapital` / `tauxSaisi` sont remontées dans le moteur (engine/mensualitePret.js) ; la formule y est lue.
  const moteur = readFileSync(join(racine, "engine", "mensualitePret.js"), "utf8");
  assert.ok(helper.includes("const adiAnn = tauxAdi > 0 ? cap * tauxAdi : 0;") && moteur.includes("(capital * tm) / (1 - Math.pow(1 + tm, -n))"));
  assert.ok(card.includes("const mens=mensualiteCapital(cap,tauxSaisi(pret.taux_emprunt),duree);") && card.includes("const adiAnn=tauxAdi>0?cap*tauxAdi:0;") && card.includes("const mensAdi=mens+adiMens;"), "PretCard : source unique, règle ADI inchangée");
  const r = mensualiteUnPret(P1);
  assert.ok(Math.abs(r.mens - pmt(150000, 3.5, 20)) < 1e-9);
  assert.ok(Math.abs(r.adiMens - 150000 * 0.003 / 12) < 1e-9);
  assert.ok(Math.abs(r.mensAdi - (r.mens + r.adiMens)) < 1e-12);
});

test("Test 2 — « Mensualité crédit + ADI » = somme des mensualités ADI incluses des prêts ; prêts vides ou absents → 0", () => {
  const s = mensualiteCreditAdi([P1, P2]);
  assert.ok(Math.abs(s - (pmt(150000, 3.5, 20) + 150000 * 0.003 / 12 + pmt(40000, 2, 10))) < 1e-9);
  assert.equal(mensualiteCreditAdi([]), 0); assert.equal(mensualiteCreditAdi(undefined), 0);
  assert.equal(mensualiteCreditAdi([{ montant_emprunt: "", duree_emprunt: "", taux_emprunt: "", taux_adi: "" }]), 0);
  assert.equal(mensualiteCreditAdi([P1]), mensualiteUnPret(P1).mensAdi, "un seul prêt : égale à sa propre mensualité ADI incluse");
  assert.ok(mensualiteCreditAdi([P1, P2, { ...P2, montant_emprunt: "10000" }]) > s, "un prêt de plus augmente la mensualité");
});

test("Test 3 — Synthèse par défaut, bascule à deux boutons, un seul des deux contenus rendu à la fois", () => {
  assert.ok(tab.includes('useState("synthese")'));
  assert.ok(tab.includes('data-testid="bien-view-toggle"') && tab.includes("data-testid={`bien-view-${id}`}") && tab.includes('aria-pressed={vue===id}'));
  assert.ok(tab.includes('[["synthese",tl("perf.view_synthese")],["detail",tl("tabbien.view_detail")]]'));
  assert.equal(lab("tabbien.view_detail"), "Détail & paramètres"); assert.equal(lab("perf.view_synthese"), "Synthèse");
  assert.ok(iSyn > 0 && iDet > iSyn);
  assert.ok(tab.includes("minHeight:40"), "cible tactile ≥ 40 px");
});

test("Test 4 — la Synthèse montre exactement les 4 indicateurs, sans saisie, sans graphique", () => {
  const ids = [...synth.matchAll(/data-testid="bien-kpi-([a-z]+)"/g)].map((m) => m[1]);
  // ADAPTATION JUSTIFIÉE (Sprint 45) : les quatre indicateurs restent présents ; le coût, l'apport et le capital emprunté forment désormais UN bloc de financement (barre apport / emprunt) ;
  // l'apport (rose YourStone, à gauche de la barre) précède le capital emprunté, la mensualité reste une carte distincte.
  assert.deepEqual(ids, ["cout", "apport", "emprunte", "mensualite"]);
  assert.doesNotMatch(synth, /<Input|<Select|<Field|<PretCard|<CalcField|<Chart|<svg|<table/);
  // ADAPTATION JUSTIFIÉE (Sprint 44) : harmonisation terminologique validée par le Product Owner (libellés cibles du Sprint 44 §9).
  assert.equal(lab("tabbien.label_cout_total"), "Coût d'acquisition");
  assert.equal(lab("tabbien.label_total_emprunte"), "Montant total emprunté");
  assert.equal(lab("tabbien.syn_apport"), "Apport en fonds propres requis");
  assert.equal(lab("tabbien.syn_mensualite"), "Mensualité de crédit, assurance comprise");
  // valeurs LUES : mêmes variables que le détail, aucune formule dans la Synthèse
  assert.ok(synth.includes("fmt.eur(cout)") && synth.includes("fmt.eur(totalEmprunte)") && synth.includes("fmt.eur(apport)") && synth.includes("fmt.eur(mensualiteTotale)"));
  assert.ok(tab.includes("const apport=detailApport(bien).brut;") && tab.includes("const cout=coutTotalAcquisition(bien);"), "sources de l'apport et du coût inchangées");
  assert.doesNotMatch(synth, /Math\.pow|reduce\(|parseNum\(/, "aucun calcul dans la Synthèse");
});

test("Test 5 — bloc de lecture : court, neutre, uniquement les valeurs affichées ; état vide géré", () => {
  assert.ok(synth.includes('data-testid="bien-lecture"'));
  for (const k of ["tabbien.syn_lecture_cout", "tabbien.syn_lecture_emprunt", "tabbien.syn_lecture_apport", "tabbien.syn_lecture_mens"]) assert.ok(lab(k).includes("{v}") && lab(k, "en").includes("{v}"), k);
  assert.ok(synth.includes("tabbien.syn_lecture_vide") && synth.includes('"—"'));
  assert.doesNotMatch(lab("tabbien.syn_lecture_cout") + lab("tabbien.syn_lecture_apport") + lab("tabbien.syn_lecture_mens"), /rendement|rentabilit|effet de levier|TRI|LTV|ratio/i, "aucune notion financière nouvelle");
});

// ADAPTATION JUSTIFIÉE (Sprint 45) : suppression demandée par le Product Owner des sections « Indicateurs calculés du financement » et « Récapitulatif de l'opération » de Détail & paramètres.
// Les saisies, les sections Identité / Acquisition / Financement et les indicateurs PAR PRÊT (cartes de prêt) sont conservés ; les indicateurs globaux sont lus dans la Synthèse.
test("Test 6 — Détail : toutes les saisies conservées ; sections Identité → Acquisition → Financement ; les deux sections redondantes sont supprimées", () => {
  for (const s of ["set(\"nom\")", "set(\"adresse\")", "set(\"type_bien\")", "set(\"surface\")", "set(\"annee_achat\")", "set(\"annee_exploitation\")",
    "prix_achat:v", "set(\"frais_notaire\")", "set(\"travaux_acquisition\")", "set(\"valeur_mobilier\")", "set(\"frais_agence\")", "set(\"valeur_venale_acquisition\")", "onClick={addPret}", "<PretCard"]) assert.ok(detail.includes(s), s);
  for (const k of ["tabbien.label_cout_total", "tabbien.label_ecart"]) assert.ok(detail.includes(`"${k}"`), k);
  const pos = ["tabbien.section_identite", "tabbien.section_acquisition", "tabbien.section_financement"].map((k) => detail.indexOf(`tl("${k}")`));
  assert.ok(pos.every((x) => x > 0) && pos.every((x, i) => i === 0 || x > pos[i - 1]), "ordre Identité → Acquisition → Financement");
  for (const k of ["tabbien.section_indicateurs_fin", "tabbien.section_recap", "tabbien.apport_formule"]) assert.ok(!detail.includes(`"${k}"`), `${k} supprimé du Détail`);
  for (const t of ["bien-section-indicateurs", "recap-decomposition", "recap-investissement", "recap-charges-exploitation", "apport-formule"]) assert.ok(!detail.includes(t), `${t} supprimé`);
  for (const k of ["pret.label_mensualite", "pret.label_mensualite_adi", "pret.label_frais_bancaires", "pret.label_cout_hors_adi", "pret.label_cout_avec_adi", "pret.label_teg"]) assert.ok(card.includes(`"${k}"`), k + " (indicateurs par prêt conservés)");
});
test("Test 7 — libellés financiers existants non renommés ; nouvelles clés FR/EN complètes", () => {
  // ADAPTATION JUSTIFIÉE (Sprint 44) : six libellés renommés sur décision validée (Apport en fonds propres requis, Coût d'acquisition, Mensualité de crédit, assurance comprise,
  // Taux effectif estimé du financement) ; « Mensualité hors ADI » et « Récapitulatif de l'opération » (non validés pour renommage) restent inchangés.
  const attendus = { "tabbien.label_apport": "Apport en fonds propres requis", "tabbien.recap_apport": "Apport en fonds propres requis", "tabbien.recap_cout_total": "Coût d'acquisition", "pret.label_mensualite": "Mensualité hors ADI", "pret.label_mensualite_adi": "Mensualité de crédit, assurance comprise", "pret.label_teg": "Taux effectif estimé du financement", "tabbien.section_recap": "Récapitulatif de l'opération" };
  for (const [k, v] of Object.entries(attendus)) assert.equal(lab(k), v, k);
  for (const k of ["tabbien.view_group_label", "tabbien.view_detail", "tabbien.syn_apport", "tabbien.syn_mensualite", "tabbien.syn_lecture_title", "tabbien.syn_lecture_cout", "tabbien.syn_lecture_emprunt", "tabbien.syn_lecture_apport", "tabbien.syn_lecture_mens", "tabbien.syn_lecture_vide", "tabbien.syn_cta", "tabbien.section_indicateurs_fin"]) assert.ok(lab(k).length > 0 && lab(k, "en").length > 0, k);
});

test("Test 8 — périmètre : aucun moteur / domaine / application / persistance ne référence le nouveau module ; calculs de TabBien et PretCard inchangés", () => {
  const walk = (p) => readdirSync(p).flatMap((f) => { const q = join(p, f); return statSync(q).isDirectory() ? (f === "__tests__" ? [] : walk(q)) : q.endsWith(".js") ? [q] : []; });
  for (const d of ["engine", "domain", "application", "persistence"]) for (const f of walk(join(racine, d))) assert.doesNotMatch(readFileSync(f, "utf8"), /bienFinancementSynthese/, f);
  for (const expr of ["const dec=decompositionApport(bien);", "const totalEmprunte=prets.reduce((s,p)=>s+parseNum(p.montant_emprunt),0);"]) assert.ok(tab.includes(expr), expr);
  assert.ok(card.includes("adiTotalPret(crdDebutParAnnee(cap,taux,duree),tauxAdi)") && card.includes("const coutComplet  = coutAvecAdi+fraisTotaux;"));
  assert.ok(tab.includes("const addPret=()=>setBien(prev=>({...prev,prets:[...(prev.prets||[]),initPret((prev.prets||[]).length+1)]}));") && tab.includes("filter((_,i)=>i!==index)"), "ajout / suppression de prêt inchangés");
  assert.ok(tab.includes("const [vue,setVue]=useState(\"synthese\")") && !/setBien\([^)]*vue/.test(tab), "la sous-vue n'est PAS stockée dans les données du bien");
});
