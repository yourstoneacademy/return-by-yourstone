// ─── FINANCIAL ENGINE · computeAllYears ─────────────────────────────────────
// Sprint R-002.B — extraction verbatim depuis Return-v3_57.jsx (lignes 1957-2190).
// Moteur de calcul central du mode Rétrospectif : reçoit bien + annees +
// hypotheses (mêmes formes que le legacy), retourne un tableau de résultats
// par année (An.0 inclus). Comportement, formules et conventions inchangés :
// An.0 = investissement, An.1+ = exploitation ; missing != 0 seulement au
// niveau des données source (le moteur, comme avant l'extraction, applique
// parseNum() qui coerce "" à 0 pour les besoins du calcul — ce n'est pas un
// changement introduit par R-002.B).

import { imputerDeficits } from "./deficitsReportables.js";
import { parseNum } from "./parseNum.js";
import { coutTotalAcquisition } from "./coutAcquisition.js";
import { detailApport } from "./apport.js";
import { buildAmortissement } from "./buildAmortissement.js";
import { tauxSaisi } from "./mensualitePret.js";
import { calcTRI } from "./calcTRI.js";
import { indexAnnees } from "./indexAnnees.js";
import { determinerIS, anneesISInvalides } from "./interpreterIS.js";

// R-002.N3 — `annees` : objet legacy OU Periode[] (voir indexAnnees.js).
export function computeAllYears(bien, annees, hypotheses) {
  if (!bien) return [];
  annees = indexAnnees(annees);
  // Sprint 19 : un IS invalide bloque le calcul de l'étude entière (aucun résultat partiel, aucune estimation silencieuse).
  // Convention existante « pas de résultat » = []. Le détail (années, valeurs) est fourni par anneesISInvalides().
  if (anneesISInvalides(annees).length > 0) return [];
  hypotheses = hypotheses || {};
  const prixAchat      = parseNum(bien.prix_achat);
  const fraisNotaire   = parseNum(bien.frais_notaire);
  const travauxAcq     = parseNum(bien.travaux_acquisition);
  const dureeAmort     = parseNum(bien.duree_amortissement)||25;
  const tauxReval      = parseNum(hypotheses.taux_revalorisation)/100;
  const anneeAchat        = parseNum(bien.annee_achat)||new Date().getFullYear();
  const anneeExploitation = parseNum(bien.annee_exploitation)||anneeAchat;
  // Valeur vénale à l'acquisition (défaut = prix d'achat)
  const valeurVenaleAcq= parseNum(bien.valeur_venale_acquisition)||prixAchat;

  // Agréger tous les prêts
  const prets = (bien.prets||[]).filter(p=>parseNum(p.montant_emprunt)>0);
  const capital     = prets.reduce((s,p)=>s+parseNum(p.montant_emprunt),0);
  const fraisBanc   = prets.reduce((s,p)=>s+parseNum(p.frais_caution)+parseNum(p.frais_dossier),0);
  const adiAnnuelle = prets.reduce((s,p)=>{
    const cap=parseNum(p.montant_emprunt), tAdi=parseNum(p.taux_adi)/100;
    return s+(tAdi>0?cap*tAdi:0);
  },0);
  // Tableau d'amortissement agrégé (somme des tableaux par prêt)
  // Sprint 43 : tauxSaisi (null = taux absent, 0 = prêt à 0 % valide) à la place de parseNum()/100 qui confondait les deux.
  const tableauxPrets = prets.map(p=>buildAmortissement(
    parseNum(p.montant_emprunt), tauxSaisi(p.taux_emprunt), parseNum(p.duree_emprunt)
  ));
  const getAmort = (a) => {
    let interets=0,capital_rembourse=0,crd_fin=0,crd_debut=0,annuite=0;
    tableauxPrets.forEach(tab=>{
      const row=tab.find(r=>r.annee===a)||{interets:0,capital_rembourse:0,crd_fin:0,crd_debut:0,annuite:0};
      interets+=row.interets; capital_rembourse+=row.capital_rembourse;
      crd_fin+=row.crd_fin; crd_debut+=row.crd_debut; annuite+=row.annuite;
    });
    return {interets,capital_rembourse,crd_fin,crd_debut,annuite};
  };

  // Base amortissable SCI IS (80% prix hors terrain + travaux)
  const coutTotal      = coutTotalAcquisition(bien); // Sprint 44 : source unique (prix FAI + notaire + travaux)
  const baseAmort      = prixAchat*0.8+travauxAcq;
  // dotation = saisie manuellement par année (voir initAnnee.dotation_amortissement)
  // Sprint 24C : apport = coût total + frais bancaires (caution + dossier, payés comptant) − emprunts (source unique : apport.js)
  const apport         = detailApport(bien).apport;
  const capitauxPropres= apport;

  const tauxActu       = parseNum(hypotheses.taux_actualisation)/100;
  const tauxIs         = parseNum(hypotheses.taux_is)/100;
  const seuilIs        = parseNum(hypotheses.taux_is_seuil)||42500;

  const anneesSaisies  = Object.keys(annees).map(Number).sort((a,b)=>a-b);

  // Résultats par année — incluant An.0
  const results = [];
  // Sprint 39 : déficits reportables dès l'An.0 (RCAI de l'An.0 lu tel quel)
  const rcaiAn0 = -(fraisNotaire+travauxAcq+fraisBanc);
  const def0 = imputerDeficits(rcaiAn0, 0);
  let deficitFin = def0.deficit_fin;

  // ── AN. 0 (investissement) ─────────────────────────────────────────────────
  results.push({
    annee:0, anneeCivile:anneeAchat,
    // Compte de résultat
    produits:0, loyers_hc:0, charges_encaissees:0, autres_produits:0,
    charges_exploit:fraisNotaire+travauxAcq, // frais d'acq = charges an.0
    ebe:-(fraisNotaire+travauxAcq),
    dotation_amort:0,
    rex:-(fraisNotaire+travauxAcq),
    // Résultat financier an.0 = frais bancaires uniquement
    interets:0, adi:0, frais_banc:fraisBanc,
    resultat_financier:-fraisBanc,
    rcai:rcaiAn0,
    ...def0,
    is:0,
    resultat_net:-(fraisNotaire+travauxAcq+fraisBanc),
    caf:-(fraisNotaire+travauxAcq+fraisBanc), // dotation=0 an.0
    // Flux
    capital_rembourse:capital, // décaissement initial
    crd:capital,
    annuite:0,
    // Sprint 24C : sortie de trésorerie An.0 = apport (coût + frais bancaires − emprunts) ; notaire, travaux et frais bancaires
    // n'y sont plus ajoutés une seconde fois (ils figurent en charges de l'année 0 dans le compte de résultat ci-dessus).
    ftdi:-apport,
    dscr:null,
    cf_mensuel:null,
    // Plus-value
    // Sprint correctif Plus-value : mêmes définitions qu'en Projection — plus-value latente = valeur vénale − prix d'achat ;
    // VNR An.0 = valeur vénale − CRD (elle valait auparavant l'apport total, ce qui n'est pas une valeur nette de revente).
    valeur_venale:valeurVenaleAcq,
    plus_value_latente:valeurVenaleAcq-prixAchat,
    valeur_nette_revente:valeurVenaleAcq-capital,
    enrichissement:-(fraisNotaire+travauxAcq+fraisBanc),
    // Ratios
    rendement_brut:0, rendement_net:0,
    re:0, rf:0, effet_levier:0, van:null, tri:null,
    ratio_charges:null,
  });

  let cafCumul  = results[0].caf;
  let ftdiCumul = results[0].ftdi;
  let enrichCumul = results[0].enrichissement;

  // Flux pour TRI (commence à an.0 = -investissement total)
  const fluxTri = [results[0].ftdi];

  for(const a of anneesSaisies){
    const d = annees[a]||{};
    const amort = getAmort(a);

    // Revenus
    const loyers_hc         = parseNum(d.loyers_hc);
    const charges_encaissees= parseNum(d.charges_encaissees);
    const autres_produits   = parseNum(d.autres_produits);
    const produits          = loyers_hc+charges_encaissees+autres_produits;

    // Charges exploitation
    const charges_copro     = parseNum(d.charges_copro);
    const travaux           = parseNum(d.travaux);
    const assurance_pno     = parseNum(d.assurance_pno);
    const honoraires        = parseNum(d.honoraires_gerance);
    const gli               = parseNum(d.gli);
    const taxe_fonciere     = parseNum(d.taxe_fonciere);
    const charges_exploit   = charges_copro+travaux+assurance_pno+honoraires+gli+taxe_fonciere;
    const ratio_charges     = produits>0?charges_exploit/produits:null;

    // EBE
    const ebe = produits-charges_exploit;

    // Dotation aux amortissements — saisie manuellement par l'utilisateur
    const dotation = parseNum(d.dotation_amortissement);

    // Résultat exploitation
    const rex = ebe-dotation;

    // Résultat financier — intérêts et ADI saisis manuellement par l'utilisateur
    const interets = parseNum(d.interets_emprunt);
    const adi_annee = parseNum(d.adi);
    const resultat_financier = -(interets+adi_annee);

    // RCAI
    const rcai = rex+resultat_financier;

    // IS — saisi manuellement depuis la comptabilité réelle
    // Si non saisi, calcul théorique utilisé comme estimation
    // Sprint 39 : l'IS théorique porte sur la base taxable après imputation des déficits (l'IS saisi, lui, reste prioritaire, 0 explicite compris).
    const def = imputerDeficits(rcai, deficitFin);
    deficitFin = def.deficit_fin;
    const baseIs = def.base_taxable_is;
    const isTheorique = baseIs>0
      ? (baseIs<=seuilIs ? baseIs*tauxIs : seuilIs*tauxIs+(baseIs-seuilIs)*0.25)
      : 0;
    // Sprint 19 : règle unique determinerIS (engine/interpreterIS.js) (absent / null / vide / blanc = estimé ; 0 explicite = saisi à 0).
    const { is, saisi: is_saisi } = determinerIS(d.is, isTheorique);

    // Résultat net
    const resultat_net = rcai-is;

    // CAF = résultat net + dotation amortissement
    const caf = resultat_net+dotation;
    cafCumul += caf;

    // Flux trésorerie — capital remboursé saisi manuellement si disponible
    const capital_rembourse = parseNum(d.capital_rembourse_saisi)>0
      ? parseNum(d.capital_rembourse_saisi)
      : amort.capital_rembourse;
    const annuite_totale    = amort.annuite+adi_annee;
    // CRD : si capital saisi, calculer depuis le capital initial moins les remboursements cumulés
    const crd = parseNum(d.capital_rembourse_saisi)>0
      ? Math.max(0, capital - results.filter(r=>r.annee>0&&r.annee<=a).reduce((s,r)=>s+r.capital_rembourse,capital_rembourse))
      : amort.crd_fin;

    // DSCR = CAF / Annuité totale (capital + intérêts + ADI)
    const dscr = annuite_totale>0 ? caf/annuite_totale : null;

    // FTDi = CAF - capital remboursé (flux de trésorerie disponible après financement)
    const ftdi = caf - capital_rembourse;
    ftdiCumul += ftdi;
    const cf_mensuel = ftdi/12;

    // Flux TRI
    // Combler les trous si années non consécutives
    while(fluxTri.length<a) fluxTri.push(0);
    fluxTri.push(ftdi);

    // Plus-value latente (capitalisation depuis an.0)
    // Sprint correctif Plus-value : base = valeur vénale à l'acquisition (comme l'An.0 et la Projection), plus le prix d'achat.
    const valeur_venale = valeurVenaleAcq*Math.pow(1+tauxReval,a);
    const plus_value_latente = valeur_venale-prixAchat;
    const valeur_nette_revente = valeur_venale-crd;
    const enrichissement = caf+plus_value_latente;
    enrichCumul += enrichissement;

    // Rentabilités
    const rendement_brut = coutTotal>0?produits/coutTotal:0;
    const rendement_net  = coutTotal>0?ebe/coutTotal:0;
    const re             = valeur_venale>0?ebe/valeur_venale:0;
    const rf             = capitauxPropres>0?(ebe+resultat_financier)/capitauxPropres:0;
    const effet_levier   = re>0?rf/re:null;

    // VAN cumulée jusqu'à cette année (flux actualisés depuis an.0)
    // On actualise tous les flux jusqu'à l'année courante
    let van=0;
    for(let i=0;i<fluxTri.length;i++){
      van+=fluxTri[i]/Math.pow(1+tauxActu,i);
    }

    // ── TRI 1 : FTDi seuls (sans flux terminal) ──────────────────────────────
    const fluxCourant = fluxTri.slice(0, a+1);
    const tri = calcTRI(fluxCourant);

    // ── TRI 2 : avec flux terminal de revente ─────────────────────────────────
    // Flux terminal = valeur vénale − CRD − IS sur plus-value SCI IS
    // En SCI IS, la plus-value imposable = Prix de vente − VNC (valeur nette comptable)
    // VNC = prix d'achat − amortissements cumulés
    const amortCumules   = anneesSaisies
      .filter(x => x <= a)
      .reduce((s, x) => s + parseNum((annees[x]||{}).dotation_amortissement), 0);
    const vnc            = Math.max(0, prixAchat - amortCumules);
    const pvImposable    = Math.max(0, valeur_venale - vnc);
    // IS sur plus-value SCI IS : taux IS normal 25 % (pas d'abattement pour durée)
    const isSurPv        = pvImposable * 0.25;
    const fluxTerminal   = valeur_nette_revente - isSurPv; // produit net après remb. crédit et IS

    // TRI avec flux terminal : on remplace le dernier flux par FTDi + flux terminal
    const fluxAvecTerminal = [...fluxCourant];
    fluxAvecTerminal[fluxAvecTerminal.length - 1] = (fluxAvecTerminal[fluxAvecTerminal.length - 1]||0) + fluxTerminal;
    const tri_avec_revente = calcTRI(fluxAvecTerminal);

    // Détail pour affichage
    const detail_tri = { vnc, pvImposable, isSurPv, fluxTerminal, amortCumules };

    results.push({
      annee:a, anneeCivile:anneeExploitation+(a-1),
      produits, loyers_hc, charges_encaissees, autres_produits,
      charges_exploit, charges_copro, travaux, assurance_pno,
      honoraires, gli, taxe_fonciere, ratio_charges,
      ebe, dotation_amort:dotation, rex,
      interets, adi:adi_annee, frais_banc:0,
      resultat_financier, rcai, ...def, is, is_saisi, isTheorique, resultat_net,
      caf, cafCumul,
      capital_rembourse, crd, annuite:annuite_totale, dscr,
      ftdi, ftdiCumul, cf_mensuel,
      valeur_venale, plus_value_latente, valeur_nette_revente,
      enrichissement, enrichCumul,
      rendement_brut, rendement_net, re, rf, effet_levier,
      van, tri, tri_avec_revente, detail_tri,
    });
  }

  return results;
}
