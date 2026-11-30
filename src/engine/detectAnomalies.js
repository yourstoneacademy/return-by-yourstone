// ─── FINANCIAL ENGINE · detectAnomalies ─────────────────────────────────────
// Sprint R-002.B — extraction depuis Return-v3_57.jsx (lignes 3323-3403).
//
// ADAPTATION DOCUMENTÉE (point à arbitrer si besoin, non décidé
// unilatéralement) : le detectAnomalies legacy appelle `fmt.eur(...)` —
// formateur de présentation défini plus haut dans le monolithe
// (Intl.NumberFormat fr-FR / EUR) — pour construire le TEXTE de certains
// messages et hints (ex. "Total emprunté (150 000 €) supérieur..."). Cela
// mélange déjà, dans le code actuel, donnée et présentation à l'intérieur
// du champ `msg`/`hint` d'une anomalie.
//
// Contrainte du sprint : le moteur ne doit dépendre ni de CSS, ni de
// composants UI, ni d'i18n de présentation — mais aussi : "toute différence
// de résultat métier doit être considérée comme un problème", et ces
// messages sont le résultat métier retourné par cette fonction (ils sont
// affichés tels quels par PanneauAnomalies). Reformuler les messages pour
// séparer proprement donnée/texte serait un changement de comportement
// (texte différent) et une décision produit hors périmètre R-002.B.
//
// Décision retenue pour cette extraction : dupliquer localement un
// formateur minimal, fonctionnellement identique à `fmt.eur` (même
// Intl.NumberFormat), *interne à ce module*, sans importer quoi que ce
// soit de Return-v3_57.jsx ni de React/DOM. Ce n'est ni un composant UI, ni
// du CSS : Intl.NumberFormat est une API JS standard. Comportement des
// messages inchangé à l'octet près (voir tests de non-régression).

import { tauxSaisi } from "./mensualitePret.js";
import { parseNum } from "./parseNum.js";
import { coutTotalAcquisition } from "./coutAcquisition.js";
import { indexAnnees } from "./indexAnnees.js";

// Dupliqué depuis `fmt.eur` (Return-v3_57.jsx, objet `fmt`, ligne ~718) —
// voir note ci-dessus. Ne pas confondre avec un helper de présentation UI :
// il ne sert ici qu'à produire le texte exact des anomalies, comme avant.
const formatEur = (v) =>
  (v === null || v === undefined || isNaN(v))
    ? "—"
    : new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);

// R-002.N4 — `annees` : objet legacy OU Periode[] (voir indexAnnees.js).
// Algorithme, règles, seuils et messages strictement inchangés.
export function detectAnomalies(bien, annees, hypotheses, results) {
  if(!bien) return [];
  annees     = indexAnnees(annees);
  hypotheses = hypotheses || {};
  results    = results    || [];
  const anomalies = [];
  const add = (sev, cat, msg, hint="") => anomalies.push({sev, cat, msg, hint});

  const prixAchat    = parseNum(bien.prix_achat);
  const montantEmp   = (bien.prets||[]).reduce((s,p)=>s+parseNum(p.montant_emprunt),0);
  const coutTotal    = coutTotalAcquisition(bien); // Sprint 24B : source unique
  const anneesSaisies= Object.keys(annees).map(Number).sort((a,b)=>a-b);

  // ── Données manquantes critiques ─────────────────────────────────────────
  if(!bien.nom)        add("warn","Bien","Nom du bien non renseigné","Identifiez le bien pour le retrouver facilement dans votre tableau de bord.");
  if(!prixAchat)       add("error","Bien","Prix d'achat manquant","Sans prix d'achat, les rendements et la plus-value ne peuvent pas être calculés.");
  if(!bien.frais_notaire) add("warn","Bien","Frais de notaire non renseignés","Nécessaires pour calculer le coût total d'acquisition.");
  if((bien.prets||[]).length===0) add("warn","Financement","Aucun prêt renseigné","Si le bien est financé à crédit, ajoutez les paramètres de l'emprunt.");
  if(!parseNum(hypotheses.taux_actualisation)) add("warn","Hypothèses","Taux d'actualisation manquant","Nécessaire pour calculer la VAN. Valeur suggérée : 4 %.");
  if(!parseNum(hypotheses.taux_revalorisation)) add("warn","Hypothèses","Taux de revalorisation manquant","Nécessaire pour estimer la plus-value latente. Valeur suggérée : 2.5 %.");

  // ── Cohérence financement ─────────────────────────────────────────────────
  if(coutTotal>0 && montantEmp>coutTotal)
    add("error","Financement",`Total emprunté (${formatEur(montantEmp)}) supérieur au coût total (${formatEur(coutTotal)})`,
      "Vérifiez le montant des prêts — l'emprunt ne peut pas dépasser le coût d'acquisition.");

  (bien.prets||[]).forEach((p,i)=>{
    const cap=parseNum(p.montant_emprunt), taux=parseNum(p.taux_emprunt), dur=parseNum(p.duree_emprunt);
    // Sprint 43 : un taux explicitement saisi à 0 % est valide ; seule l'absence de taux (champ vide / non numérique) est signalée. Libellé inchangé.
    if(cap>0 && tauxSaisi(p.taux_emprunt)===null)  add("error","Financement",`Prêt ${i+1} : taux d'intérêt manquant`,"Un taux à 0 % fausse tous les calculs de charges financières.");
    if(cap>0 && !dur)   add("error","Financement",`Prêt ${i+1} : durée manquante`,"La durée est nécessaire pour calculer les mensualités et le tableau d'amortissement.");
    if(taux>15)         add("warn","Financement",`Prêt ${i+1} : taux élevé (${taux} %)`,`Un taux de ${taux} % est inhabituellement élevé. Vérifiez si c'est bien un taux annuel nominal.`);
  });

  // ── Anomalies par année ───────────────────────────────────────────────────
  anneesSaisies.forEach(a=>{
    const d = annees[a]||{};
    const lhc=parseNum(d.loyers_hc), charges=parseNum(d.charges_copro)+parseNum(d.assurance_pno)+parseNum(d.taxe_fonciere)+parseNum(d.honoraires_gerance)+parseNum(d.gli)+parseNum(d.travaux);
    const interets=parseNum(d.interets_emprunt), dot=parseNum(d.dotation_amortissement);
    const ebe=lhc+parseNum(d.charges_encaissees)+parseNum(d.autres_produits)-charges;
    const anneeLabel=`An. ${a}`;

    if(!lhc && a>0)
      add("warn","Comptabilité",`${anneeLabel} : loyers HC non renseignés`,"Les loyers sont la principale source de revenus. Sans cette donnée, l'EBE et le rendement ne sont pas calculables.");
    if(montantEmp>0 && !interets && a>0)
      add("warn","Comptabilité",`${anneeLabel} : intérêts d'emprunt non renseignés`,"Avec un emprunt actif, les intérêts sont indispensables pour calculer le RCAI et la CAF.");
    if(!dot && a>0 && prixAchat>0)
      add("info","Comptabilité",`${anneeLabel} : dotation aux amortissements non renseignée`,"En SCI IS, l'amortissement réduit le résultat imposable. Vérifiez votre comptabilité.");

    // Cohérence dotation saisie vs dotation théorique (tolérance 20% pour mobilier/composants)
    const dureeAmort = parseNum(bien.duree_amortissement);
    if(dot>0 && prixAchat>0 && dureeAmort>0){
      const dotTheo = prixAchat / dureeAmort;
      if(Math.abs(dot - dotTheo) / dotTheo > 0.20)
        add("warn","Comptabilité",
          `${anneeLabel} : dotation saisie (${formatEur(dot)}) éloignée de la dotation théorique (${formatEur(Math.round(dotTheo))})`,
          `Dotation théorique = ${formatEur(Math.round(prixAchat))} ÷ ${dureeAmort} ans. Un écart >20 % peut signaler une erreur de saisie ou des composants amortis séparément (mobilier, travaux). À vérifier avec votre comptable.`);
    }
    if(charges>0 && lhc>0 && charges/lhc>0.6)
      add("warn","Comptabilité",`${anneeLabel} : ratio charges/loyers élevé (${Math.round(charges/lhc*100)} %)`,`Des charges représentant ${Math.round(charges/lhc*100)} % des loyers HC peuvent indiquer une sous-location ou des charges exceptionnelles.`);
    if(interets>0 && montantEmp>0 && interets>montantEmp*0.15)
      add("error","Comptabilité",`${anneeLabel} : intérêts anormalement élevés (${formatEur(interets)})`,`Les intérêts représentent ${Math.round(interets/montantEmp*100)} % du capital emprunté — vérifiez le montant saisi.`);
    if(lhc>0 && ebe<0 && Math.abs(ebe)>lhc*0.5)
      add("warn","Comptabilité",`${anneeLabel} : EBE très négatif (${formatEur(ebe)})`,`L'exploitation génère une perte significative. Vérifiez vos charges d'exploitation.`);
  });

  // ── Cohérence inter-années ────────────────────────────────────────────────
  if(anneesSaisies.length>=2){
    for(let i=1;i<anneesSaisies.length;i++){
      const prev=annees[anneesSaisies[i-1]]||{}, curr=annees[anneesSaisies[i]]||{};
      const lhcPrev=parseNum(prev.loyers_hc), lhcCurr=parseNum(curr.loyers_hc);
      if(lhcPrev>0 && lhcCurr>0 && lhcCurr<lhcPrev*0.5)
        add("warn","Comptabilité",
          `An. ${anneesSaisies[i]} : baisse des loyers de ${Math.round((1-lhcCurr/lhcPrev)*100)} % vs An. ${anneesSaisies[i-1]}`,
          `Les loyers passent de ${formatEur(lhcPrev)} à ${formatEur(lhcCurr)}. Vacance locative ? Changement de locataire ?`);
    }
  }

  // Trier par sévérité : error > warn > info
  const order = {error:0, warn:1, info:2};
  return anomalies.sort((a,b)=>order[a.sev]-order[b.sev]);
}
