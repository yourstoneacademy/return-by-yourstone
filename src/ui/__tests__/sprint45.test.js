import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { decompositionApport } from "../../engine/apport.js";
import { repartitionFinancement } from "../financementRepartition.js";

// Sprint 45 — UX Bien & Financement (suppression de deux sections, répartition du financement), identité « Return by YourStone ». Aucun calcul financier modifié.
const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const jsx = readFileSync(join(racine, "Return-v3_57.jsx"), "utf8");
const a = jsx.indexOf("function TabBien("), b = jsx.indexOf("// ─── ONGLET RÉGIME FISCAL");
const tab = jsx.slice(a, b);
const iSyn = tab.indexOf('vue==="synthese"&&'), iDet = tab.indexOf('vue==="detail"&&');
const synth = tab.slice(iSyn, iDet), detail = tab.slice(iDet);
const lab = (k) => { const m = jsx.match(new RegExp(`"${k.replace(/\./g, "\\.")}":\\s*\\{\\s*fr:"((?:[^"\\\\]|\\\\.)*)",\\s*en:"((?:[^"\\\\]|\\\\.)*)"`)); assert.ok(m, k); return { fr: m[1].replace(/\\'/g, "'"), en: m[2] }; };
const pret = (cap, caution = "0", dossier = "0", id = "p") => ({ id, label: id, montant_emprunt: cap, duree_emprunt: "20", taux_emprunt: "3.5", taux_adi: "0", frais_caution: caution, frais_dossier: dossier });
const bien = (o = {}) => ({ prix_achat: "150000", frais_notaire: "10000", travaux_acquisition: "5000", frais_agence: "", valeur_mobilier: "", valeur_venale_acquisition: "150000", prets: [], ...o });
const rep = (b) => repartitionFinancement(decompositionApport(b));

// ── LOT B — répartition du financement ──────────────────────────────────────────────────────────────────────────────────────────
test("Répartition — sans frais bancaires : apport + emprunt = coût d'acquisition (mode exacte), pourcentages dont la somme fait 100", () => {
  const r = rep(bien({ prets: [pret("150000")] }));   // coût 165 000 ; apport 15 000 ; emprunt 150 000
  assert.equal(r.mode, "exacte"); assert.equal(r.cout, 165000); assert.equal(r.apport, 15000); assert.equal(r.emprunt, 150000); assert.equal(r.besoin, 165000);
  assert.equal(r.apport + r.emprunt, r.cout);
  assert.deepEqual([r.pctApport, r.pctEmprunt, r.decimales], [9, 91, 0]);   // 15 000 / 165 000 = 9,09 %
});

test("Répartition — avec frais bancaires : apport + emprunt = coût + frais bancaires (mode avec_frais_bancaires, signalé) ; exemple de référence du Sprint 44", () => {
  const r = rep(bien({ prets: [pret("158000", "2000", "1000")] }));   // coût 165 000 ; frais 3 000 ; apport 10 000
  assert.equal(r.mode, "avec_frais_bancaires"); assert.equal(r.fraisBancaires, 3000); assert.equal(r.besoin, 168000);
  assert.equal(r.apport + r.emprunt, r.cout + r.fraisBancaires, "identité du moteur conservée, pas une formule nouvelle");
  assert.deepEqual([r.pctApport, r.pctEmprunt], [6, 94]);   // 10 000 / 168 000 = 5,95 %
  assert.ok(synth.includes("bien-financement-note-frais"), "le cas est signalé à l'écran");
});

test("Répartition — jamais trompeuse : surfinancement (apport brut négatif) → aucune proportion ; coût ou emprunt absents → indisponible ; jamais NaN / Infinity", () => {
  const sur = rep(bien({ prets: [pret("190000", "2000", "1000")] }));
  assert.equal(sur.mode, "surfinancement"); assert.equal(sur.pctApport, null); assert.equal(sur.pctEmprunt, null); assert.equal(sur.besoin, null);
  for (const b of [bien(), bien({ prix_achat: "", frais_notaire: "", travaux_acquisition: "", prets: [pret("100000")] }), bien({ prets: [pret("")] }), {}]) {
    const r = rep(b); assert.equal(r.mode, "indisponible"); assert.equal(r.pctApport, null);
  }
  for (const d of [undefined, null, {}, { coutAcquisition: NaN, montantEmprunte: Infinity }]) { const r = repartitionFinancement(d); for (const v of Object.values(r)) assert.ok(v === null || typeof v === "string" || Number.isFinite(v)); }
});

test("Répartition — cas limites : emprunt de 100 % du besoin, apport minime (une décimale), apport très majoritaire ; la somme des parts affichées fait toujours 100", () => {
  const tout = rep(bien({ prets: [pret("165000", "0", "0")] })); assert.equal(tout.mode, "exacte"); assert.deepEqual([tout.apport, tout.pctApport, tout.pctEmprunt], [0, 0, 100]);
  const mini = rep(bien({ prets: [pret("164500")] })); assert.equal(mini.apport, 500); assert.deepEqual([mini.pctApport, mini.pctEmprunt, mini.decimales], [0.3, 99.7, 1], "500 € sur 165 000 € = 0,3 % : pas d'« 0 % » trompeur");
  const gros = rep(bien({ prets: [pret("1000")] })); assert.equal(gros.mode, "exacte"); assert.deepEqual([gros.pctApport, gros.pctEmprunt, gros.decimales], [99.4, 0.6, 1]);
  let n = 0;
  for (const emprunt of [1, 100, 1500, 20000, 55000, 82500, 100000, 123456, 150000, 164999, 165000]) for (const frais of [0, 700, 3000]) {
    const r = rep(bien({ prets: [pret(String(emprunt), String(frais), "0")] }));
    if (r.mode === "surfinancement" || r.mode === "indisponible") continue;
    n++; assert.ok(Math.abs(r.pctApport + r.pctEmprunt - 100) < 1e-9, `${emprunt}/${frais} : ${r.pctApport}+${r.pctEmprunt}`);
    assert.ok(Math.abs(r.apport + r.emprunt - (r.cout + r.fraisBancaires)) < 0.01);
    assert.ok(Math.abs(r.pctApport - (r.apport / r.besoin) * 100) <= (r.decimales ? 0.05 : 0.5) + 1e-9, "pourcentage exact à l'arrondi près");
  }
  assert.ok(n >= 25);
});

test("Répartition — aucune formule de financement dans le module ni dans le composant : valeurs lues dans decompositionApport", () => {
  const mod = readFileSync(join(racine, "ui", "financementRepartition.js"), "utf8").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(mod, /import |parseNum|detailApport|coutTotalAcquisition|montant_emprunt|prix_achat|frais_(?!bancaires)/, "module pur, lit uniquement le résultat de decompositionApport");
  assert.ok(synth.includes("const rep=repartitionFinancement(dec);") && tab.includes("const dec=decompositionApport(bien);"));
  const bloc = synth.slice(synth.indexOf('data-testid="bien-financement"'), synth.indexOf('data-testid="bien-kpi-mensualite"'));
  assert.doesNotMatch(bloc, /Math\.(min|max|round)|\.reduce\(|parseNum\(|\*\s*100|\/\s*rep\./, "le composant ne calcule aucune proportion ni aucun montant");
});

test("Synthèse — bloc de financement : coût mis en évidence, barre segmentée apport (rose YourStone) / emprunt, légende (montant + %), mensualité conservée, sans doublon des cartes d'avant", () => {
  for (const t of ["bien-financement", "bien-financement-barre", "bien-financement-segment-apport", "bien-financement-segment-emprunt", "bien-financement-pct-apport", "bien-financement-pct-emprunt", "bien-kpi-cout-valeur", "bien-kpi-apport-valeur", "bien-kpi-emprunte-valeur", "bien-kpi-mensualite-valeur"]) assert.ok(synth.includes(`data-testid="${t}"`), t);
  assert.ok(/segment-apport"[^>]*background:C\.rose/.test(synth) && /segment-emprunt"[^>]*background:C\.bleu/.test(synth), "apport en rose YourStone, emprunt en bleu complémentaire");
  assert.ok(synth.includes('role="img"') && synth.includes("aria-label"), "barre décrite aux lecteurs d'écran");
  assert.ok(synth.includes("flexDirection:isMobile?\"column\":\"row\""), "légende empilée sur mobile");
  assert.deepEqual([...synth.matchAll(/data-testid="bien-kpi-([a-z]+)"/g)].map((m) => m[1]), ["cout", "apport", "emprunte", "mensualite"], "chaque valeur n'apparaît qu'UNE fois (plus de cartes en double)");
  assert.equal(lab("tabbien.syn_apport").fr, "Apport en fonds propres requis"); assert.equal(lab("tabbien.label_total_emprunte").fr, "Montant total emprunté"); assert.equal(lab("tabbien.label_cout_total").fr, "Coût d'acquisition");
  for (const k of ["tabbien.syn_fin_frais", "tabbien.syn_fin_surfinancement"]) assert.ok(lab(k).fr.length > 0 && lab(k).en.length > 0, k);
  assert.ok(lab("tabbien.syn_fin_frais").fr.includes("{v}"));
});

test("Distinction conservée : répartition du coût (apport / emprunt) ≠ décomposition de l'apport (frais bancaires → acquisition → investissement) ; deux blocs, deux sources de lecture, aucune répétition de ligne", () => {
  assert.ok(synth.indexOf('data-testid="bien-financement"') < synth.indexOf('data-testid="bien-affectation"') && synth.indexOf('data-testid="bien-affectation"') < synth.indexOf('data-testid="bien-lecture"'));
  const fin = synth.slice(synth.indexOf('data-testid="bien-financement"'), synth.indexOf('data-testid="bien-kpi-mensualite"'));
  assert.doesNotMatch(fin, /apportFraisBancaires|apportFraisAcquisition|apportInvestissement|bien-affectation/, "le bloc de financement ne détaille pas l'affectation");
  const iAff = synth.indexOf('data-testid="bien-affectation"');
  const aff = synth.slice(synth.lastIndexOf("{aOperation&&(()=>{", iAff), synth.indexOf('data-testid="bien-lecture"'));   // le bloc commence avant son conteneur (tableau des trois postes)
  assert.ok(aff.includes("dec.apportFraisBancaires") && aff.includes("dec.totalAffecte"), "affectation du Sprint 44 inchangée");
});

// ── LOT A — suppression ─────────────────────────────────────────────────────────────────────────────────────────────────────────
test("Détail & paramètres — « Indicateurs calculés du financement » et « Récapitulatif de l'opération » supprimés sans résidu ; saisies, prêts et paramètres conservés", () => {
  for (const k of ["tabbien.section_indicateurs_fin", "tabbien.section_recap"]) assert.ok(!detail.includes(`"${k}"`), k);
  for (const t of ["bien-section-indicateurs", "apport-formule", "recap-decomposition", "recap-investissement", "recap-charges-exploitation", "recap-resultat-financier", "Récapitulatif", "Synthèse multi-prêts"]) assert.ok(!detail.includes(t), t);
  for (const s of ["set(\"nom\")", "set(\"adresse\")", "set(\"type_bien\")", "set(\"surface\")", "set(\"annee_achat\")", "set(\"annee_exploitation\")", "prix_achat:v", "set(\"frais_notaire\")", "set(\"travaux_acquisition\")", "set(\"valeur_mobilier\")", "set(\"frais_agence\")", "set(\"valeur_venale_acquisition\")", "onClick={addPret}", "<PretCard", "onRemove={removePret}"]) assert.ok(detail.includes(s), s);
  assert.deepEqual(["tabbien.section_identite", "tabbien.section_acquisition", "tabbien.section_financement"].map((k) => (detail.match(new RegExp(`tl\\("${k}"\\)`, "g")) || []).length), [1, 1, 1]);
  // aucune structure résiduelle : le conteneur du Détail se ferme juste après la section Financement (pas de bloc vide, de séparateur ni de marge orpheline)
  assert.ok(/<PretCard[^]*?\)\)\}\s*<\/div>\s*<\/div>\)\}\s*<\/div>\s*\);\s*\}$/.test(detail.trimEnd()), "fin du Détail : section Financement puis fermeture du conteneur, rien d'autre");
  assert.doesNotMatch(detail, /<hr|borderTop:`1px solid \$\{C\.border\}`,marginTop/);
});

test("Fonctions métier et sources conservées : aucune suppression de fonction ni de paramètre utilisé ailleurs ; les indicateurs PAR PRÊT restent dans les cartes de prêt", () => {
  for (const f of ["detailApport", "decompositionApport", "apportInvestissement", "coutTotalAcquisition", "mensualiteCreditAdi"]) assert.ok(jsx.includes(f), f);
  const eng = readFileSync(join(racine, "engine", "apport.js"), "utf8"); for (const f of ["export function decompositionApport", "export function detailApport", "export function apportInvestissement", "export function detailInvestissementAn0"]) assert.ok(eng.includes(f), f);
  const card = jsx.slice(jsx.indexOf("function PretCard("), a);
  for (const k of ["pret.label_mensualite", "pret.label_mensualite_adi", "pret.label_frais_bancaires", "pret.label_cout_hors_adi", "pret.label_cout_avec_adi", "pret.label_teg"]) assert.ok(card.includes(`"${k}"`), k);
  assert.ok(synth.includes("apport<0&&cout>0") && synth.includes("tabbien.warn_before"), "alerte de surfinancement conservée dans la Synthèse");
});

// ── LOT C — identité ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const brand = readFileSync(join(racine, "ui", "brand.jsx"), "utf8");
test("Marque — lien YourStone : URL exacte, nouvel onglet, rel sécurisé, classe de focus clavier visible ; composant partagé", () => {
  assert.ok(brand.includes('export const YOURSTONE_URL = "https://www.yourstoneacademy.com";'));
  assert.ok(brand.includes('href={YOURSTONE_URL} target="_blank" rel="noopener noreferrer"'));
  assert.ok(brand.includes('className="ys-brand-link"'));
  assert.ok(jsx.includes(".ys-brand-link:focus-visible { outline: 2px solid #FF1949;"), "focus visible");
  assert.ok(jsx.includes(".ys-brand-link:hover { text-decoration: underline;"));
  assert.equal((jsx.match(/https:\/\/www\.yourstoneacademy\.com/g) || []).length, 0, "l'URL n'est définie qu'une fois (brand.jsx)");
});

test("Marque — nom visible « Return by YourStone » : en-tête (nom + lien), menu latéral, visite guidée, couverture imprimée ; nom court conservé ailleurs ; ancien logo « SL » supprimé", () => {
  assert.match(jsx, /data-testid="brand-name"[^>]*>Return <span style=\{\{fontWeight:400,opacity:\.75\}\}>by<\/span> <YourStoneLink style=\{\{color:textColor\}\}\/>/);
  assert.ok(jsx.includes('Return by <YourStoneLink style={{color:C.brun}}/>'), "menu latéral");
  assert.ok(jsx.includes('title={`Return by YourStone v${APP_VERSION}`}'), "menu replié");
  assert.ok(jsx.includes('<YourStoneLink style={{color:C.gris}}>YourStone Academy</YourStoneLink>'), "signature de la visite guidée");
  assert.ok(jsx.includes('<div style={{fontSize:13,fontWeight:700,color:"#1C1917"}}>Return by YourStone</div>') && !/>SL<\/div>/.test(jsx), "couverture imprimée : plus de « SL »");
  assert.equal(lab("tour.step.welcome.titre").fr, "Bienvenue dans Return by YourStone");
  assert.doesNotMatch(jsx, /Return · v\{APP_VERSION\}/, "ancien sous-titre redondant supprimé");
  assert.equal(lab("nav.synthese_resultats").fr, "Synthèse"); assert.equal(lab("tabbien.view_group_label").fr.includes("Bien & Financement"), true);
  const usages = (jsx.match(/<YourStoneLink/g) || []).length; assert.equal(usages, 3, "uniquement les emplacements de branding (en-tête, menu, visite guidée)");
});

test("Marque — le logo Return rose du pack est utilisé (en-tête et menu) sans retouche ; les mentions éditoriales YourStone restent du texte", () => {
  assert.ok(brand.includes("icons/return-app-rose-192.png") && /function ReturnIcon\(\{size=32\}\)\{\s*return <ReturnLogoImage size=\{size\}\/>;/.test(jsx));
  assert.doesNotMatch(jsx, /Icône Return — loupe géométrique/, "ancien dessin SVG remplacé");
  assert.equal((jsx.match(/href=\{YOURSTONE|href="https?:\/\//g) || []).length, 0, "aucun autre lien externe dans l'application");
});

// ── LOT D — intégration PWA dans l'application ─────────────────────────────────────────────────────────────────────────────────────
test("PWA dans l'application — couche de notifications isolée, bouton d'installation discret dans le menu, démarrage depuis main.jsx, IA hors connexion gérée proprement", () => {
  assert.ok(jsx.includes("<PwaNoticesHost/>") && jsx.includes("<PwaInstallEntry tl={tlp}"));
  const main = readFileSync(join(racine, "main.jsx"), "utf8"); assert.ok(main.includes("demarrerPwa();") && main.includes('from "./pwa/pwa.js"'));
  assert.ok(jsx.includes("navigator.onLine===false") && jsx.includes('setError(tl("synthese.error_offline"))'));
  for (const k of ["pwa.update_available", "pwa.update_note", "pwa.update_action", "pwa.update_later", "pwa.offline_ready", "pwa.offline", "pwa.install", "pwa.install_title", "pwa.install_ios", "pwa.install_none", "pwa.close", "synthese.error_offline"]) { assert.ok(lab(k).fr.length > 0 && lab(k).en.length > 0, k); }
  assert.equal(lab("pwa.update_available").fr, "Une nouvelle version de Return by YourStone est disponible."); assert.equal(lab("pwa.update_action").fr, "Mettre à jour");
  assert.doesNotMatch(lab("pwa.offline").fr, /toutes les fonctionnalités/i, "ne prétend pas que tout fonctionne hors ligne");
  const layer = readFileSync(join(racine, "pwa", "PwaLayer.jsx"), "utf8");
  assert.ok(layer.includes('role="status"') && layer.includes('aria-live="polite"') && layer.includes('role="dialog"') && layer.includes("Escape"));
  assert.doesNotMatch(layer, /location\.reload|appliquerMiseAJour\(\)\s*;?\s*$/m); assert.ok(layer.includes("onClick={() => pwa.appliquerMiseAJour()}"), "mise à jour sur clic uniquement");
  assert.ok(!layer.includes("installer()") || layer.includes("onClick={cliquer}"), "installation sur clic uniquement");
});

test("Affectation de l'apport (Sprint 44) — liste sans barre ni couleurs : le rose / bleu du bloc de financement reste la seule représentation graphique (pas d'accumulation de graphiques)", () => {
  const iAff = synth.indexOf('data-testid="bien-affectation"');
  const aff = synth.slice(synth.lastIndexOf("{aOperation&&(()=>{", iAff), synth.indexOf('data-testid="bien-lecture"'));
  assert.ok(!aff.includes("bien-affectation-barre") && !aff.includes("C.rose") && !aff.includes("C.vert") && !aff.includes("C.or"), "plus de barre ni de couleur de poste");
  assert.ok(aff.includes("bien-affectation-${x.id}") && aff.includes("dec.apportFraisBancaires") && aff.includes("dec.totalAffecte"), "les trois postes et le total restent affichés, lus dans la source unique");
  assert.equal((synth.match(/data-testid="bien-financement-barre"/g) || []).length, 1, "une seule barre dans la Synthèse");
});
