// ─── FINANCIAL ENGINE · computeSimulation ───────────────────────────────────
// Sprint R-002.B — extraction verbatim depuis Return-v3_57.jsx (lignes 3133-3319).
// Moteur de calcul central du mode Projection. Conserve la logique existante
// de simulation, les hypothèses de projection, et le repli manuel
// (interets_annee1/capital_annee1) quand aucun prêt structuré n'est fourni.

import { parseNum } from "./parseNum.js";
import { imputerDeficits } from "./deficitsReportables.js";
import { buildAmortissement } from "./buildAmortissement.js";
import { tauxSaisi } from "./mensualitePret.js";
import { calcTRI } from "./calcTRI.js";
import { coutTotalAcquisition } from "./coutAcquisition.js";
import { planAmortissements } from "./amortissements.js";
import { detailApport, detailInvestissementAn0 } from "./apport.js";
import { crdDebutParAnnee, adiAnneePret } from "./adiCrd.js";
import { dotationSaisieExplicite } from "./dotationAmort.js";

// Sprint 14 — cinq postes de charges courantes : résultat ← hypothèse (montant initial, année 1).
const POSTES_CHARGES_INITIALES = [
  ["charges_copro", "charges_copro_initiales"],
  ["assurance_pno", "assurance_pno_initiale"],
  ["honoraires_gerance", "honoraires_gerance_initiales"],
  ["gli", "gli_initiales"],
  ["taxe_fonciere", "taxe_fonciere_initiale"],
];
const estRenseigne = (v) => v !== undefined && v !== null && String(v).trim() !== "";

export function computeSimulation(bien, simHyp, hypotheses) {
  // Scénario détaillé ⇔ au moins une des cinq hypothèses est PRÉSENTE (même vide). Sinon : legacy.
  const chargesDetaillees = POSTES_CHARGES_INITIALES.some(([, cle]) => simHyp[cle] !== undefined && simHyp[cle] !== null);
  const prixAchat    = parseNum(bien.prix_achat);
  const fraisNotaire = parseNum(bien.frais_notaire);
  const travauxAcq   = parseNum(bien.travaux_acquisition);
  const coutTotal    = coutTotalAcquisition(bien); // Sprint 44 : source unique (prix d'achat FAI + notaire + travaux ; agence et mobilier informatifs, déjà dans le prix)
  const anneeAchat   = parseNum(bien.annee_achat) || new Date().getFullYear();
  const anneeExp     = parseNum(bien.annee_exploitation) || anneeAchat;

  // Prêts — capital initial et tableau d'amortissement
  const prets        = (bien.prets||[]).filter(p=>parseNum(p.montant_emprunt)>0);
  const capitalTotal = prets.reduce((s,p)=>s+parseNum(p.montant_emprunt),0);
  // Sprint 25 : ADI sur le CAPITAL RESTANT DÛ de chaque prêt, CRD au début de l'année (convention du fondateur) — cf. adiCrd.js.
  // Avant : capital initial × taux, constant chaque année et même après la fin du prêt.
  const adiPrets     = prets.map(p=>({ tAdi:parseNum(p.taux_adi)/100,
    // Sprint 43 : tauxSaisi (null = taux absent, 0 = prêt à 0 % valide) à la place de parseNum()/100 qui confondait les deux.
    crdDebut:crdDebutParAnnee(parseNum(p.montant_emprunt), tauxSaisi(p.taux_emprunt), parseNum(p.duree_emprunt)) }));
  const adiAnnee     = (a) => adiPrets.reduce((s,x)=>s+adiAnneePret(x.crdDebut, x.tAdi, a),0);

  // Amortissement tableau théorique (pour CRD et capital remboursé)
  const tableauxPrets = prets.map(p=>buildAmortissement(
    parseNum(p.montant_emprunt), tauxSaisi(p.taux_emprunt), parseNum(p.duree_emprunt)
  ));
  const getAmortSim = (a) => {
    // Si des prêts sont renseignés sur le bien → tableau d'amortissement calculé
    if(tableauxPrets.length>0){
      let interets=0,capital_rembourse=0,crd_fin=0,annuite=0;
      tableauxPrets.forEach(tab=>{
        const row=tab.find(r=>r.annee===a)||{interets:0,capital_rembourse:0,crd_fin:0,annuite:0};
        interets+=row.interets; capital_rembourse+=row.capital_rembourse;
        crd_fin+=row.crd_fin; annuite+=row.annuite;
      });
      return {interets,capital_rembourse,crd_fin,annuite};
    }
    // Fallback : interets_annee1 / capital_annee1 saisis manuellement
    // Modèle d'amortissement constant (annuité fixe, intérêts décroissants)
    const i0 = parseNum(simHyp.interets_annee1);
    const k0 = parseNum(simHyp.capital_annee1);
    if(i0===0 && k0===0) return {interets:0,capital_rembourse:0,crd_fin:0,annuite:0};
    const annuite0     = i0 + k0;                                    // annuité An.1 constante
    const capitalTotal = parseNum(bien.prets?.[0]?.montant_emprunt) ||
                         (k0 > 0 ? k0 * (parseNum(bien.prets?.[0]?.duree_emprunt)||20) : 0);
    const dureeEmprunt = parseNum(bien.prets?.[0]?.duree_emprunt) || 20;
    if(a > dureeEmprunt) return {interets:0, capital_rembourse:0, crd_fin:0, annuite:0};
    // CRD début d'année a = capitalTotal - somme des capitaux remboursés an.1..a-1
    // Approximation linéaire : capital remboursé = k0 constant chaque année (modèle simplifié)
    const crd_debut    = Math.max(0, capitalTotal - k0*(a-1));
    const interets     = crd_debut > 0 ? Math.min(i0, crd_debut * (i0/(capitalTotal||1))) : 0;
    const capital_rembourse = Math.min(k0, crd_debut);
    const crd_fin      = Math.max(0, crd_debut - capital_rembourse);
    return {interets, capital_rembourse, crd_fin, annuite:annuite0};
  };

  // Hypothèses sim
  const duree          = parseNum(simHyp.duree_projection) || 20;
  const loyerMensuel0  = parseNum(simHyp.loyer_initial);
  const chargesMensuelles0 = parseNum(simHyp.charges_mensuelles);   // Sprint 24C : charges mensuelles (part « charges » du loyer CC)
  const revaloLoyer    = parseNum(simHyp.revalorisation_loyer)/100;
  const tauxVacance    = parseNum(simHyp.taux_vacance)/100;
  const chargesPct     = parseNum(simHyp.charges_pct_loyers)/100;
  const travauxAnnuels = parseNum(simHyp.travaux_annuels);
  // Sprint 25 : revalorisation annuelle des CHARGES, indépendante de celle du loyer. Champ renseigné (0 compris) : tous les postes de charges
  // (cinq postes + travaux récurrents) valent année 1 × (1 + taux)^(a − 1). Champ absent/vide/non numérique (études antérieures au Sprint 25,
  // option A du fondateur) : comportement historique conservé — postes suivant le taux du loyer, travaux récurrents constants.
  const revaloChargesSaisie = dotationSaisieExplicite(simHyp.revalorisation_charges);
  const tauxCharges    = revaloChargesSaisie===null ? null : revaloChargesSaisie/100;
  const tauxReval      = parseNum(hypotheses.taux_revalorisation)/100;
  const tauxActu       = parseNum(hypotheses.taux_actualisation)/100;
  const tauxIs         = parseNum(simHyp.taux_is||hypotheses.taux_is)/100;
  const seuilIs        = parseNum(simHyp.taux_is_seuil||hypotheses.taux_is_seuil)||42500;

  // Sprint 36 : amortissement linéaire par composants (base saisie librement, 0 par défaut) — source unique de la dotation (cf. amortissements.js).
  // Remplace l'ancienne approximation (80 % du prix + travaux ÷ durée / dotation saisie), sur arbitrage du fondateur.
  const planAmort      = planAmortissements(simHyp.base_amortissable, simHyp.amort_composants, duree);

  // Sprint 24C : apport = coût total + frais bancaires (caution + dossier, payés comptant) − emprunts (source unique : apport.js)
  const apport         = detailApport(bien).apport;
  const sortieAn0      = apport > 0 ? -apport : 0;   // évite « −0 » à l'écran quand l'apport est nul
  const valeurVenaleAcq= parseNum(bien.valeur_venale_acquisition)||prixAchat;

  // IS — barème unique, partagé par l'An.0 et les années d'exploitation (Sprint 32 : aucune méthode parallèle pour l'An.0).
  const calculIs = (rcai) => {
    if(!(rcai>0)) return 0;
    return rcai<=seuilIs ? rcai*tauxIs : seuilIs*tauxIs+(rcai-seuilIs)*0.25;
  };

  // Sprint 32 — An.0 : compte de résultat alimenté par la chaîne comptable existante (source unique : apport.js).
  //   charges d'exploitation = notaire + travaux (Sprint 44 : plus de frais d'agence, compris dans le prix FAI) ; résultat financier = − frais bancaires ; produits = 0 ; dotation = 0.
  const inv0        = detailInvestissementAn0(bien);
  const chargesAn0  = inv0.chargesExploitation;
  const ebe0        = 0 - chargesAn0;
  const dotation0   = 0;
  const rex0        = ebe0 - dotation0;
  const rfin0       = 0 - inv0.fraisBancaires;   // « 0 − x » : évite « −0 » à l'écran sans frais bancaires
  const rcai0       = rex0 + rfin0;
  // Sprint 39 : déficits reportables dès l'An.0 (engine/deficitsReportables.js) ; l'IS porte sur la base taxable après imputation.
  const def0        = imputerDeficits(rcai0, 0);
  const is0         = calculIs(def0.base_taxable_is);
  const resNet0     = rcai0 - is0;
  const caf0        = resNet0 + dotation0;

  // Flux An.0 (investissement)
  const results = [{
    annee:0, anneeCivile:anneeAchat, simule:true,
    produits:0, charges_exploit:chargesAn0, ebe:ebe0,
    dotation_amort:dotation0, amort_cumules:0, rex:rex0,
    interets:0, adi:0, frais_banc:inv0.fraisBancaires, resultat_financier:rfin0,
    rcai:rcai0, ...def0, is:is0, resultat_net:resNet0,
    // Sprint 32 : CAF An.0 = résultat net + dotation (chaîne comptable commune) ; CAF cumulée An.0 = CAF An.0 (arbitrage du fondateur :
    // §3 appliqué tel quel, la CAF cumulée de toutes les années prolonge cette valeur — décision Sprint 25 « CAF An.0 = − apport » dépassée).
    caf:caf0, cafCumul:caf0,
    // Sprint 32 : fraction de l'apport restant affectée au bien (apport − charges d'exploitation − frais bancaires) ; la ligne temporaire
    // « Flux d'investissement » du tableau des flux l'affiche en An.0. `capital_rembourse` An.0 reste le capital emprunté (inchangé).
    investissement:inv0.investissement,
    capital_rembourse:capitalTotal, crd:capitalTotal,
    annuite:0, dscr:null,
    // Sprint 24C : la sortie de trésorerie de l'année 0 EST l'apport (coût + frais bancaires − emprunts). Avant : apport + notaire + travaux
    // = double comptage (notaire et travaux étaient déjà dans le coût total donc dans l'apport).
    ftdi:sortieAn0,
    ftdiCumul:sortieAn0,
    cf_mensuel:null,
    // Sprint correctif Plus-value : la plus-value latente An.0 n'est plus forcée à 0 (valeur vénale − prix d'achat, comme les années 1 à N).
    valeur_venale:valeurVenaleAcq, plus_value_latente:valeurVenaleAcq-prixAchat,
    valeur_nette_revente:valeurVenaleAcq-capitalTotal,
    rendement_brut:0, rendement_net:0, re:0, rf:0,
    van:null, tri:null, tri_avec_revente:null,
    detail_tri:null,
  }];

  let cafCumul    = results[0].cafCumul;
  let deficitFin  = results[0].deficit_fin;   // Sprint 39 : déficit reportable de fin An.0 = début An.1
  let ftdiCumul   = results[0].ftdi;
  let enrichCumul = results[0].enrichissement||0;
  const fluxTri   = [results[0].ftdi];

  for(let a=1; a<=duree; a++){
    // Revenus — Sprint 24C : la base des revenus locatifs projetés est le loyer CC (HC + charges mensuelles) × 12 en année 1.
    // Vacance et revalorisation s'appliquent à cette base, aux années PROJETÉES uniquement (ce moteur ne contient que des années
    // projetées ; les données comptables réelles relèvent de computeAllYears et ne reçoivent jamais ces coefficients).
    // Convention identique au Rétrospectif : produits = loyers HC + charges encaissées ; les charges (copropriété…) restent des
    // dépenses brutes — les charges mensuelles ne sont donc ni déduites une seconde fois ni ajoutées à un poste de charges.
    const coefRevalo = Math.pow(1+revaloLoyer, a-1);
    const coefDispo  = 1 - tauxVacance;
    const loyersHCEffectifs      = loyerMensuel0 * 12 * coefRevalo * coefDispo;
    const chargesEncaisseesAnnee = chargesMensuelles0 * 12 * coefRevalo * coefDispo;
    const loyersEffectifs = loyersHCEffectifs + chargesEncaisseesAnnee;      // = loyer CC × 12 × revalo × (1 − vacance)
    const produits    = loyersEffectifs;

    // Charges exploitation
    // Sprint 14 — deux branches, détectées par la PRÉSENCE des cinq montants initiaux dans simHyp :
    //  • scénario DÉTAILLÉ : charges courantes = somme des cinq postes (copro + PNO + gérance +
    //    GLI + TF). Chaque poste renseigné vaut montant_initial × (1 + revalorisation_loyer)^(a-1)
    //    — le MÊME coefficient que les loyers, aucun taux par poste. Un poste vide ("") est
    //    non renseigné : absent du résultat et compté 0 dans la somme. Aucune ventilation de
    //    charges_pct_loyers, qui est IGNORÉ dans cette branche.
    //  • FALLBACK LEGACY (ancien scénario sans les nouvelles hypothèses) : expression d'origine
    //    inchangée, loyers effectifs × charges_pct_loyers.
    // Dans les deux cas charges_exploit = charges courantes + travaux (travaux séparés).
    let chargesCourantes;
    const postesAnnee = {};
    // Sprint 25 : coefficient d'indexation des charges = (1 + taux_charges)^(a−1) si le taux est renseigné, sinon coefficient du loyer (historique).
    const coefCharges = tauxCharges===null ? coefRevalo : Math.pow(1+tauxCharges, a-1);
    if (chargesDetaillees) {
      chargesCourantes = 0;
      for (const [poste, cle] of POSTES_CHARGES_INITIALES) {
        if (!estRenseigne(simHyp[cle])) continue;
        const montant = parseNum(simHyp[cle]) * coefCharges;
        postesAnnee[poste] = montant;
        chargesCourantes += montant;
      }
    } else {
      chargesCourantes = loyersHCEffectifs * chargesPct; // FALLBACK LEGACY (base HC : résultats historiques inchangés ; scénario abandonné)
    }
    const travauxAnnee   = tauxCharges===null ? travauxAnnuels : travauxAnnuels * coefCharges;   // Sprint 25 : travaux récurrents indexés au taux des charges
    const chargesExploit = chargesCourantes + travauxAnnee;
    const ebe            = produits - chargesExploit;

    // Amortissement
    const dotation = planAmort.total[a];
    const rex      = ebe - dotation;

    // Charges financières (depuis tableau d'amortissement calculé)
    const amort    = getAmortSim(a);
    const interets = amort.interets;
    const capital  = amort.capital_rembourse;
    const crd      = amort.crd_fin;
    const adiAn    = adiAnnee(a);   // Sprint 25 : ADI sur CRD début d'année
    const annuite  = amort.annuite + adiAn;
    const rfin     = -(interets + adiAn);
    const rcai     = rex + rfin;

    // IS
    const def = imputerDeficits(rcai, deficitFin);   // Sprint 39
    deficitFin = def.deficit_fin;
    const is = calculIs(def.base_taxable_is);   // Sprint 32 : même barème que l'An.0 ; Sprint 39 : appliqué à la base taxable après imputation
    const resultat_net = rcai - is;
    const caf          = resultat_net + dotation;
    cafCumul += caf;

    // Flux
    const ftdi        = caf - capital;
    ftdiCumul += ftdi;
    const cf_mensuel  = ftdi/12;
    const dscr        = annuite>0 ? caf/annuite : null;

    // Trésor
    while(fluxTri.length<a) fluxTri.push(0);
    fluxTri.push(ftdi);

    // Plus-value
    const valeur_venale  = valeurVenaleAcq * Math.pow(1+tauxReval, a);
    const plus_value     = valeur_venale - prixAchat;
    const vnr            = valeur_venale - crd;

    // VAN
    let van = 0;
    for(let i=0;i<fluxTri.length;i++) van+=fluxTri[i]/Math.pow(1+tauxActu,i);

    // TRI
    const tri              = calcTRI(fluxTri.slice(0,a+1));
    // TRI avec revente
    const amortCumules     = planAmort.cumul[a];
    const vnc              = Math.max(0, prixAchat - amortCumules);
    const pvImposable      = Math.max(0, valeur_venale - vnc);
    const isSurPv          = pvImposable * 0.25;
    const fluxTerminal     = vnr - isSurPv;
    const fluxAvecTerminal = [...fluxTri.slice(0,a+1)];
    fluxAvecTerminal[fluxAvecTerminal.length-1] = (fluxAvecTerminal[fluxAvecTerminal.length-1]||0)+fluxTerminal;
    const tri_avec_revente = calcTRI(fluxAvecTerminal);

    const enrichissement = caf + plus_value;
    enrichCumul += enrichissement;

    // Rendements
    const rendement_brut = coutTotal>0 ? produits/coutTotal : 0;
    const rendement_net  = coutTotal>0 ? ebe/coutTotal      : 0;
    const re             = valeur_venale>0 ? ebe/valeur_venale : 0;
    const rf             = apport>0 ? (ebe+rfin)/apport : 0;
    const effet_levier   = re>0 ? rf/re : null;

    results.push({
      annee:a, anneeCivile:anneeExp+(a-1), simule:true,
      produits, loyers_hc:loyersHCEffectifs, charges_encaissees:chargesEncaisseesAnnee, autres_produits:0,
      charges_exploit:chargesExploit, charges_courantes:chargesCourantes, ...postesAnnee, ratio_charges:produits>0?chargesExploit/produits:null,
      ebe, dotation_amort:dotation, amort_cumules:amortCumules, rex,
      interets, adi:adiAn, resultat_financier:rfin,
      rcai, ...def, is, resultat_net,
      caf, cafCumul,
      capital_rembourse:capital, crd, annuite, dscr,
      ftdi, ftdiCumul, cf_mensuel,
      valeur_venale, plus_value_latente:plus_value,
      valeur_nette_revente:vnr, enrichissement, enrichCumul,
      rendement_brut, rendement_net, re, rf, effet_levier,
      van, tri, tri_avec_revente,
      detail_tri:{vnc,pvImposable,isSurPv,fluxTerminal,amortCumules},
    });
  }
  return results;
}
