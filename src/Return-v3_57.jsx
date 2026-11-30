import { useState, useCallback, useMemo, useRef, useEffect, useLayoutEffect, createContext, useContext } from "react";
// ─── R-002.E — Câblage réel Application/Persistence ──────────────────────────
// Sprint R-002.E : le flux création/suppression d'Étude passe désormais
// réellement par Application -> EtudeRepository -> adapter localStorage,
// au lieu d'un accès direct à localStorage via useLocalStorage seul. Le
// reste de l'application (lecture initiale de `biens`, édition des champs
// via updateEntry, import/export, reset) reste sur le chemin legacy
// existant — coexistence temporaire documentée, voir CHANGELOG v3.58 et le
// rapport de sprint R-002.E.
import { createApplication, loadEtudeFromLegacy, toLegacyEntry } from "./application/index.js";
import { createEtudeRepository } from "./persistence/etudeRepository.js";
import { createProfilRepository } from "./persistence/profilRepository.js";
import { createSelectionRepository } from "./persistence/selectionRepository.js";
import { performCreateStudy, performRemoveStudy, performUpdateHypotheses, performUpdateScenario, performSetPeriode, performRemovePeriode, performUpdateBienChamp, performAddFinancement, performUpdateFinancement, performRemoveFinancement, performCreateRetrospectiveFromProjection } from "./ui/studyActions.js";
import { evaluerCompletudeCharges, traiterSaisiePoste, appliquerBasculeDetaillee } from "./ui/chargesDetaillees.js";
import { signalChargesResultats, cibleNavigationCta } from "./ui/signalChargesResultats.js";
import { construireContexteSynthese, construirePromptSynthese, signatureContexteSynthese, extraireNoteSynthese, qualifierFiabiliteReponse, MODES_ETUDE } from "./ui/synthesePrompt.js";
import { signalRetrospectif, cibleNavigationRetro, erreursChampsAnnee, evaluerAnnee, CHAMPS_ANNUELS, CLE_LIBELLE_CHAMP, ONGLETS_RESULTATS_RETROSPECTIF } from "./ui/completudeRetrospectif.js";
// R-002.L — Financial Engine : source de vérité unique désormais src/engine/*
// (avant ce sprint, le monolithe conservait ses propres copies de ces 6
// fonctions en plus de celles déjà extraites en R-002.B ; consolidation
// sans changement de comportement, voir rapport R-002.L).
import { imputerDeficits, TAUX_IS_NORMAL, baremeISRevente, valeurOrigineImmobilisee, amortCumulesParAnnee, fiscaliteRevente, composantsAmortDefaut, planAmortissements, normaliserComposants, parseNum, coutTotalAcquisition, detailApport, decompositionApport, apportInvestissement, resoudreDotationAnnuelle, calcTRI, buildAmortissement, computeAllYears, computeSimulation, detectAnomalies, determinerIS, calculerRetrospectif, ETAT_CALCUL, STATUT_IS } from "./engine/index.js";
import { agregatsPortefeuille, etatCalculEntree } from "./ui/portefeuilleCalcul.js";
import { anneeVoisine, anneeCibleFleche } from "./ui/navigationAnnees.js";
import { chargesAnnuellesEstimees, loyerMensuelCC } from "./ui/hypothesesSimulation.js";
import { crdDebutParAnnee, adiTotalPret } from "./engine/adiCrd.js";
import { preparerCourbePayback } from "./ui/paybackCourbe.js";
import { calculerTableauxPlusValue } from "./ui/plusValueTableaux.js";
// Sprint 40 : tableau unique de l'onglet Synthèse (logique pure : lecture des valeurs existantes + 2 opérations).
import { construireSyntheseEnrichissement } from "./ui/syntheseEnrichissement.js";
// Sprint 41 : vue Synthèse de Bien & Financement (somme des mensualités ADI incluses des prêts ; autres valeurs lues dans TabBien).
import { mensualiteCreditAdi, mensualiteCapital, tauxSaisi } from "./ui/bienFinancementSynthese.js";
// Sprint 45 : proportions d'affichage apport / capital emprunté (module pur ; aucune formule de financement, valeurs lues dans decompositionApport).
import { repartitionFinancement } from "./ui/financementRepartition.js";
// Sprint 45 : identité « Return by YourStone » (lien YourStone) et couche PWA (mises à jour, hors connexion, installation) — modules indépendants de la logique métier.
import { YourStoneLink, ReturnLogoImage } from "./ui/brand.jsx";
import { PwaNotices, PwaInstallEntry } from "./pwa/PwaLayer.jsx";
import { LIGNES_PATRIMOINE, LIGNES_DETAIL_PATRIMOINE, valeursLignesPatrimoine } from "./ui/plusValueLignes.js";
import { resumePerformance, serieCafCumulTableau, resoudreAnneeSelectionnee, anneesExploitation } from "./ui/performanceSynthese.js";
import { lireSidebarCollapsed, ecrireSidebarCollapsed, sidebarEffectiveCollapsed, sidebarTransition, SIDEBAR_WIDTH_EXPANDED, SIDEBAR_WIDTH_COLLAPSED } from "./ui/sidebarPreference.js";

const APP_VERSION = "3.57";

// ─── CHANGELOG ────────────────────────────────────────────────────────────────
const CHANGELOG = [
  {
    version:"3.57", date:"2026-08", badge:"Actuelle",
    label:"Mise en conformité Header & Sidebar YourStone v4.0 — Menu utilisateur et branding header",
    changes:[
      "Branche 3 — audit complet contre le handoff Header & Sidebar v4.0, tableau d'écarts classé Pertinent/Non applicable, arbitré avant implémentation",
      "Icône du header recolorée en rose de marque #FF1949, radius 2px, tracé blanc (écart 1) — était en carré noir radius 6 depuis le renommage, sciemment parqué au CHANGELOG v3.46",
      "Nom « Return » aligné sur la typo de référence : 14px/700/letter-spacing .3px (écart 2, était 15px/800/-0.02em)",
      "Sous-titre du logo remplacé par le format « Return · vX.Y » en rgba(255,255,255,.53) — remplace le tagline « by YourStone Academy » en #5C5A57, insuffisamment contrasté sur fond noir (écart 3)",
      "Date du header recolorée en #ffffff88 — était rgba(255,255,255,.4), ~3.8:1, sous le seuil WCAG 4.5:1 (écart 4, correctif déjà acté ailleurs dans le référentiel en v3.2 mais jamais reçu par cette app)",
      "Nouveau composant UserMenu (Header & Sidebar v4.0 §5) : l'avatar ouvre désormais un menu déroulant — Mon Profil, Guide, Feedback, Paramètres, ordre fixe — plutôt que le panneau Mon Profil directement (écart 5)",
      "Groupe Système de la sidebar réduit à Guide seul (double accès assumé avec le Menu utilisateur) ; Paramètres et Feedback en sont retirés (écart 6, conséquence de l'écart 5)",
      "Item « Déconnexion » volontairement absent du Menu utilisateur — Return est à l'Étape 1 (localStorage, CURRENT_OWNER_ID fictif), aucune session Supabase Auth réelle à clore ; classé Non applicable dans l'audit, à ajouter au passage à l'Étape 2",
      "Fichier feedback-header-sidebar_return.html produit en sortie, à ramener dans le Project référentiel",
    ],
  },
  {
    version:"3.56", date:"2026-08", badge:"",
    label:"Clôture du renommage StoneLens → Return — dette interne non visible supprimée",
    changes:[
      "Le texte visible (logo, STRINGS, Guide, Synthèse IA, export PDF, onboarding…) affichait déjà « Return » depuis les livraisons précédentes ; seule restait une dette purement interne, jamais tracée dans un CHANGELOG dédié — corrigé ici",
      "Composants renommés : StoneLensLogo → ReturnLogo, StoneLensIcon → ReturnIcon (2 sites d'appel chacun : Dashboard et vue Analyse) — aucun changement de rendu, uniquement l'identifiant du composant",
      "Commentaire d'en-tête du bloc logo corrigé (« LOGO STONESCAN » → « LOGO RETURN »)",
      "3 commentaires de code au présent (objectif d'activation du Tour, catalogue d'icônes du Guide, GUIDE_TOC) faisaient encore référence à « StoneLens » en décrivant l'app actuelle — corrigés en « Return »",
      "Les mentions « StoneLens » restantes dans le fichier sont volontairement conservées : entrées CHANGELOG historiques (v3.44 à v3.46) qui documentent des décisions prises quand l'app portait encore ce nom, et un horodatage d'audit (21/07/2026) qui cite le nom réel de la version alors scannée — les réécrire falsifierait l'historique plutôt que de nettoyer une dette",
      "Le renommage StoneLens → Return est désormais considéré clos, texte visible et code interne confondus",
    ],
  },
  {
    version:"3.55", date:"2026-08", badge:"",
    label:"Timeline (sélecteur d'année) restreinte à la facette Comptabilité",
    changes:[
      "La barre de sélection d'année n'est plus affichée que sur la facette Comptabilité — masquée sur les 10 autres facettes (Bien, Fiscal, Hypothèses, Performance, Flux, Plus-value, Indicateurs, Graphiques, Synthèse IA, Glossaire) ainsi que sur Guide/Paramètres/Feedback, qui ne dépendent pas d'une année précise",
      "Vérifié au préalable : activeAnnee n'est consommé que par TabComptabilite et son enfant BoutonCopierAnnee — aucune autre facette n'en dépendait, masquage sans risque de régression",
      "Nettoyage au passage : la logique de bascule d'onglet portée par la timeline (clic sur « Achat » → bascule vers Bien, clic sur une année → bascule vers Comptabilité) est retirée — devenue obsolète depuis que WorkspaceTabs (v3.51) gère la navigation entre facettes indépendamment de la timeline. Le chip « Achat » reste visible dans Comptabilité mais purement informatif (année de référence, non cliquable), comme c'était déjà le cas quand on s'y trouvait",
    ],
  },
  {
    version:"3.54", date:"2026-08", badge:"",
    label:"Portefeuille — passage de la grille de cartes à une vue liste compacte",
    changes:[
      "Les cartes détaillées (KPIs, tags, complétion) sont remplacées par une vue liste : chaque analyse/simulation devient une ligne unique — icône de type (Analyse/Simulation), nom du bien, adresse. Clic sur la ligne = ouverture du Workspace complet, conformément au pattern Collection → Workspace",
      "Boutons « + Nouvelle Analyse » / « + Nouvelle Simulation » réduits en petits boutons compacts en tête de vue (au lieu des grandes cartes en pointillés) — toujours au-dessus de la liste, jamais en fin",
      "Bouton de suppression conservé par ligne (icône ✕, confirmation inline inchangée) — implémenté en bouton frère du bouton d'ouverture plutôt qu'imbriqué dedans (un <button> ne peut jamais en contenir un autre, UI Style & Icônes §6)",
      "Les KPIs par bien (rendement, CAF, VAN) et les tags (type de bien, surface, années) ne sont plus affichés dans le Portefeuille — cohérent avec la demande d'une ligne minimale ; les KPIs agrégés restent consultables dans l'onglet Bureau",
      "État vide inchangé (icône + titre + texte + CTA Nouvelle analyse / Importer)",
    ],
  },
  {
    version:"3.53", date:"2026-08", badge:"",
    label:"Nouvel onglet Bureau dans la sidebar — Portefeuille réduit à la seule liste des biens",
    changes:[
      "Nouvel onglet « Bureau » ajouté au groupe Vue globale de la sidebar (Dashboard) : accueille désormais tout ce qui vivait en haut du Portefeuille — salutation, bouton Comparer mes biens, les 4 KPIs agrégés (Biens en portefeuille, Années de données, CAF cumulée totale, Rendement brut moyen) et la barre de complétion globale",
      "Onglet Portefeuille recentré : ne contient plus que la grille des biens créés (plus l'état vide dédié si aucun bien n'existe encore, inchangé)",
      "Cartes « Nouvelle Analyse » et « Nouvelle Simulation » déplacées en tête de grille (avant les biens, plus après) et renommées « + Nouvelle Analyse » / « + Nouvelle Simulation » (nouvelles clés dashboard.cta_new_analyse_top/cta_new_sim_top, distinctes des libellés existants utilisés par ailleurs dans l'état vide et les autres cartes de création, qui restent inchangés)",
      "Décision assumée, à confirmer si besoin : le bouton « Comparer mes biens » a été rattaché à Bureau (action de vue d'ensemble) plutôt qu'à Portefeuille (liste de travail) — au même titre que les KPIs, puisqu'il compare plusieurs biens entre eux plutôt que d'agir sur un bien précis",
    ],
  },
  {
    version:"3.52", date:"2026-08", badge:"",
    label:"Shell Navigation → Collection → Workspace v1.0 — écart #1 : restauration du scroll de la Collection",
    changes:[
      "Position de scroll du Portefeuille (Dashboard) restaurée au retour depuis le Workspace — plus de remontée en haut de liste à chaque aller-retour Collection ↔ Workspace, conformément à §3 du handoff (écart #1 de l'audit, RECOMMENDED)",
      "Implémentation : dashboardScrollRef (useRef) porté par App(), qui ne démonte jamais au fil des bascules Collection/Workspace contrairement à Dashboard — passé en prop scrollRef, restauré au montage via useEffect, mis à jour en continu via onScroll sur le conteneur défilant réel",
      "Aucun changement visuel ni fonctionnel par ailleurs — correctif ciblé et isolé",
    ],
  },
  {
    version:"3.51", date:"2026-08", badge:"",
    label:"Refonte Shell — Navigation → Collection → Workspace v1.0 : sidebar constante + WorkspaceTabs",
    changes:[
      "Sidebar de la vue Workspace (analyse d'un bien) remplacée par une copie conforme de celle du Dashboard : Portefeuille (retour Collection) + groupe Système (Guide, Paramètres, Feedback) + avatar Mon Profil + pied de version — la sidebar affiche désormais toujours le même menu, conformément au handoff Shell Navigation → Collection → Workspace v1.0 §2",
      "Les 11 facettes de l'analyse (Bien, Fiscal, Comptabilité/Hypothèses simulation, Hypothèses, Performance, Flux, Plus-value, Indicateurs, Graphiques, Synthèse IA, Glossaire) migrées de la sidebar vers une barre d'onglets horizontale (WorkspaceTabs) à l'intérieur du Workspace, sous le bloc « Analyse active » — le mode simulation continue de substituer Comptabilité par Hypothèses de simulation dans cette barre, exactement comme avant dans la sidebar",
      "Style des onglets : soulignés, actif = texte C.noir + soulignement C.rose 2px (décision validée) ; défilement horizontal sur mobile plutôt qu'un repli (décision validée, gap ouvert du handoff §7 traité par défaut)",
      "Bloc « Analyse active » (nom du bien + barre de complétion globale) déplacé de la sidebar vers le haut du Workspace, au-dessus de la nouvelle barre d'onglets",
      "Au passage : icônes de navigation rendues avec la syntaxe JSX correcte <item.icon/> dans la nouvelle barre d'onglets (le point observé en v3.49 sur le rendu {item.icon} dans l'ancienne sidebar ne se pose plus, ce code étant entièrement réécrit)",
      "Dashboard (Collection) inchangé — pas de fusion avec la vue Workspace pour l'instant, comme convenu",
      "À vérifier en priorité à la reprise : rendu visuel réel de la nouvelle barre d'onglets (non testable dans cet environnement), comportement du défilement horizontal sur mobile, cohérence de la timeline (sélecteur d'année) sous la nouvelle barre",
    ],
  },
  {
    version:"3.50", date:"2026-08", badge:"",
    label:"Correctif — bug PretCard (isMobile is not defined)",
    changes:[
      "Bug corrigé : PretCard (carte de saisie d'un prêt, section financement de l'onglet Bien) référençait isMobile sans déclarer le hook useIsMobile() — crash au premier rendu dès qu'un prêt est saisi. Le remplacement global des grilles de la v3.49 avait câblé les appels S.grid(N,isMobile) sur ce composant sans lui ajouter la déclaration correspondante, contrairement aux 17 autres composants concernés",
      "Vérification systématique ajoutée à cette livraison : script de contrôle scannant chaque fonction du fichier pour confirmer qu'aucune référence à isMobile ne se trouve hors de la portée où le hook est déclaré — aucune autre occurrence du même bug trouvée",
      "Aucun autre changement fonctionnel — hotfix uniquement",
    ],
  },
  {
    version:"3.49", date:"2026-08", badge:"",
    label:"Conformité Responsive Mobile Standard v1.3 — écarts #4, #5, #9",
    changes:[
      "Écart #4 — toutes les grilles multi-colonnes se replient désormais en 1 colonne sur mobile : helper S.grid(cols,mobile) enfin câblé (le paramètre existait mais n'était jamais utilisé), 22 sites corrigés au total — les 9 composants Tab concernés appellent chacun useIsMobile() en interne (TabBien, TabRegimeFiscal, TabComptabilite, TabHypotheses, TabPlusValue, TabIndicateurs, TabPerformance, TabFlux, TabSimHypotheses), plus ActivationChecklistCard, ModalNouvelleAnalyse, ModalMonProfil, ParametresContent et Dashboard",
      "Écart #5 — 4 panneaux/modales à largeur fixe adaptés : PanneauAnomalies (positionné en coin, traité selon le pattern RightPanel §8 — 100vw/pleine hauteur sans marge sur mobile), ModalNouvelleAnalyse/ModalMonProfil/ExportPDFModal (modales centrées — calc(100vw - 32px) avec padding réduit sur mobile, jamais de dépassement d'écran)",
      "Écart #9 — cibles tactiles remontées à 44×44px minimum sur mobile : IBtn (composant partagé, 5 usages : fermeture de modales, suppression de carte Dashboard, retrait de feedback) applique désormais minWidth/minHeight:44 après le style du call-site pour l'emporter même quand celui-ci réduit le padding ; flèches de navigation entre années (Comptabilité) remontées de 28×28 à 44×44 sur mobile",
      "Restent de l'audit Responsive Mobile v1.3 : #7 (safe-area-inset) — déjà partiellement couvert par le tiroir mobile et PanneauAnomalies dans cette livraison, reste à vérifier de façon exhaustive sur d'éventuels autres éléments position:fixed",
    ],
  },
  {
    version:"3.48", date:"2026-08", badge:"",
    label:"Conformité Responsive Mobile Standard v1.3 — écarts #6, #8, #10 (les 3 « gains rapides »)",
    changes:[
      "Écart #6 — 100vh remplacé par 100dvh sur les deux racines de layout (S.app et le conteneur Dashboard) : le contenu n'est plus masqué sous la barre d'adresse rétractable de Safari mobile",
      "Écart #8 — règle CSS globale (input, textarea, select { font-size:16px !important } sous 600px) injectée au point d'entrée unique AppWithLocale, seul endroit qui couvre les deux écrans (Dashboard et vue Analyse n'ont pas de racine de rendu commune) ; empêche le zoom automatique iOS Safari au focus d'un champ, sans avoir à toucher chacun des ~13 champs de saisie individuellement",
      "Écart #10 — régression de texte sous 10px introduite lors des sessions Header & Sidebar v3.3 (v3.45/v3.46) corrigée : 4 labels de Mon Profil remontés de 9px à 10px (Plan, Couleur, Icône, Langue), point de l'indicateur de sauvegarde à l'état repos remonté de 6px à 10px",
      "Restent à traiter de l'audit Responsive Mobile v1.3 : grilles multi-colonnes non repliées (#4), panneaux à largeur fixe non adaptés à 100vw (#5), cibles tactiles sous 44×44px (#9) ; safe-area-inset (#7) partiellement couvert depuis la correction du tiroir mobile (v3.47), reste à vérifier plus largement",
    ],
  },
  {
    version:"3.47", date:"2026-08", badge:"",
    label:"Conformité Responsive Mobile Standard v1.3 — écart #1 : tiroir mobile (drawer)",
    changes:[
      "Sidebar mobile : le pattern « masquée sans remplacement » est abandonné pour le tiroir overlay conforme (§4) — hamburger en première position du header, backdrop, largeur 260px, z-index 29/30, fermeture automatique au changement d'onglet — implémenté sur les deux écrans (Dashboard/Portefeuille et vue Analyse)",
      "Pattern SidebarContent extrait en composant interne (App() et Dashboard()) pour être rendu à la fois dans le tiroir mobile et l'aside desktop sans duplication de code, conformément au code de référence §4",
      "Retrait de la barre de navigation basse (bottom bar) qui ne couvrait que 5 des 11 onglets de contenu et aucun onglet système (Guide, Paramètres, Feedback) — c'était la manifestation concrète de l'écart : le tiroir couvre désormais 100% de la navigation, aucune fonctionnalité cachée sur mobile (Principe 1)",
      "Effet de bord positif : écart #2 (hook useWindowSize) résolu au passage — useIsMobile() s'appuie désormais sur un hook conforme {width, isDesktop, isMobile, isTablet} avec garde SSR, nécessaire pour fiabiliser la fermeture automatique du tiroir",
      "Point observé mais non corrigé (hors scope de ce correctif) : le rendu des icônes de navigation dans les groupes Saisie/Résultats de la sidebar utilise {item.icon} sans la syntaxe JSX <item.icon/> — à vérifier séparément, potentiel bug préexistant sans lien avec le tiroir mobile",
      "Restent à traiter de l'audit Responsive Mobile v1.3 : grilles multi-colonnes non repliées (#4), panneaux à largeur fixe non adaptés à 100vw (#5), 100vh sans fallback dvh (#6), safe-area-inset absent (#7), champs de saisie sous 16px (#8), cibles tactiles sous 44×44px (#9), régression de texte sous 10px introduite en v3.45/3.46 (#10)",
    ],
  },
  {
    version:"3.46", date:"2026-08", badge:"",
    label:"Conformité Header & Sidebar v3.3 — écarts 2/3 (audit vs handoff, gaps 12-14 sur 16 — clôture de la série sauf 1-2, parqués)",
    changes:[
      "Mon Profil — ajout de la sélection Couleur d'identité (palette de 8 couleurs, réutilise AVATAR_COLORS déjà existant) et Icône d'identité (grille de 8 icônes génériques déjà déclarées dans l'app, aucune nouvelle dépendance SVG) — champs couleur/icone ajoutés à initProfil(), vides par défaut (repli automatique sur la couleur algorithmique et les initiales)",
      "Avatar mis à jour pour honorer profil.couleur et profil.icone quand renseignés, avec repli inchangé sinon — comportement non-régressif pour tous les profils existants",
      "Sélecteur de langue retiré de Paramètres et déplacé exclusivement dans Mon Profil, conformément à la décision explicite de Header & Sidebar v3.3 §4 qui tranche la contradiction avec l'ancien emplacement (Internationalisation Standard)",
      "Écarts 1 et 2 (icône et nom de l'app dans le header) volontairement parqués — recoupement direct avec le renommage StoneLens → YourStone Return, encore en attente ; les traiter maintenant aurait signifié retravailler deux fois la même identité visuelle",
      "Les 14 écarts pertinents restants de l'audit Header & Sidebar v3.3 (3 à 16) sont clos avec cette livraison",
    ],
  },
  {
    version:"3.45", date:"2026-08", badge:"",
    label:"Conformité Header & Sidebar v3.3 — écarts 1/3 (audit vs handoff, gaps 3-11/15/16 sur 16)",
    changes:[
      "Livraison intermédiaire — 6 des 16 écarts identifiés restent à traiter (couleur/icône d'identité, sélecteur de langue vers Mon Profil, logo/nom app dans le header)",
      "Indicateur de sauvegarde refondu en pilule conforme aux 3 états (repos/enregistrement/sauvegardé) avec fond, bordure et couleurs exacts de la spec ; horodatage ajouté à l'état sauvegardé ; libellés migrés en STRINGS (namespace header.*)",
      "Correction WCAG : contraste de l'état repos ramené de ~0,32 alpha effectif à #ffffff88 fixe, conforme à la correction v3.2 du référentiel",
      "Date du jour ajoutée dans le header (fonction getToday(locale), fdate déjà existante) — absente jusqu'ici sur les deux écrans (Dashboard et vue Analyse)",
      "box-shadow du header ajouté (0 1px 4px rgba(28,25,23,.08)) ; padding aligné 0 20px (était 0 24px)",
      "Sidebar — retrait complet du mécanisme actif rose (bordure gauche 3px + fond rose10 + texte rose), remplacé par fond neutre T.raised (nouveau token C.raised) + texte/icône T.bright + radius 4px, conformément à la décision v3.3 — corrigé sur les 3 sites d'usage (groupe Système, Dashboard, vue Analyse)",
      "Mon Profil : ajout du champ Plan (badge, valeur fixe « Gratuit » tant que Stripe n'est pas branché), ajout du bouton Annuler à côté d'Enregistrer, ajout de la ligne « Plan {profil.plan} » sous le nom dans l'avatar bas de sidebar (remplace l'email, conformément au code de référence de la spec) — sur les deux écrans",
      "Restent à traiter : sélection Couleur/Icône d'identité dans Mon Profil, déplacement du sélecteur de langue de Paramètres vers Mon Profil, icône/nom de l'app dans le header (probable recoupement avec le renommage YourStone Return en attente)",
    ],
  },
  {
    version:"3.44", date:"2026-08", badge:"",
    label:"Internationalisation (i18n) — phases 19-20/N : Dashboard et Synthèse IA — clôture de la migration complète (Branche 1)",
    changes:[
      "Phase 19 — Dashboard (écran portefeuille, dit « Mes données ») migré vers STRINGS/t()/tl() dans son intégralité : sidebar (groupe Vue globale, avatar Mon Profil), en-tête (salutation, KPIs agrégés), état vide, grille de cartes biens (tags mode/achat/exploitation, confirmation de suppression inline, KPIs par bien), cartes Nouvelle analyse/Nouvelle simulation",
      "44 nouvelles clés STRINGS (namespace dashboard.*) — réutilisation de newanalyse.mode_analyse_label/mode_simulation_label pour les tags de mode sur les cartes, et de settings.import_error pour le message d'échec d'import",
      "Phase 20 — TabSynthese (Synthèse IA) migré : chrome UI uniquement (titres, résumé de contexte, bouton de génération, loader, message d'erreur, note globale et ses 4 interprétations, bouton Regénérer) — 22 nouvelles clés STRINGS (namespace synthese.*)",
      "Conformément au Standard i18n §7/§8 : buildPrompt() (le prompt envoyé à Claude) et le contenu généré par Claude (synthese, note) restent intégralement en français, quelle que soit la langue de l'interface — aucune clé créée pour ces deux éléments, décision documentée en commentaire au-dessus de TabSynthese",
      "TRI reste un sigle français littéral en dur dans le résumé de contexte de Synthèse IA, cohérent avec la décision de la phase 16 et son usage déjà établi ailleurs (TabIndicateurs, ligne légende)",
      "Migration i18n FR → FR/EN complète sur l'ensemble de l'application — les 20 phases sont closes. Restent hors périmètre par décision assumée : Validators (Validation de Formulaires Standard, migration createValidators(locale) différée séparément), l'export PDF et le contenu généré par Claude (toujours français par principe, §7/§8)",
    ],
  },
  {
    version:"3.42", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 18/N : Glossaire (Branche 1)",
    changes:[
      "Glossaire migré vers STRINGS/t()/tl() : TabGlossaire (recherche, filtres par thème, cartes de définition, compteur) et les 21 entrées du dictionnaire GLOSSAIRE",
      "GLOSSAIRE — constante de niveau module avec du texte — transformée en getGlossaire(tl), même pattern Option B (Bug #7) que TOUR_STEPS/ONBOARDING_STEPS/GUIDE_TOC. GLOSSAIRE_BY_ID et THEMES, qui en dérivaient au niveau module, sont recalculés localement (useMemo) dans Terme et TabGlossaire, les deux seuls consommateurs",
      "Composant Terme (tooltip au survol, utilisé dans toute l'app depuis les phases 12-17) mis à jour pour être locale-aware — TooltipPortal.show() accepte désormais un libellé FORMULE/FORMULA en paramètre plutôt qu'en dur",
      "90 nouvelles clés STRINGS (namespace gloss.*) — le plus gros lot à ce jour, vérifié un par un contre les références du code (aucune clé manquante)",
      "Politique de traduction par entrée, détaillée en commentaire au-dessus de getGlossaire() : EBE/REX/RCAI/IS/CAF/VNC/SCI IS (postes légaux français) → nom complet identique fr/en ; FTDi/CRD/DSCR (indicateurs maison) → nom traduit ; VAN/TRI → sigle gardé mais nom complet traduit (cohérent avec la décision de la phase 16) ; termes non-sigles (Re, Rf, rendements, plus-value latente, amortissement...) → traduits intégralement",
      "Il ne reste que deux composants pour clore la migration complète de StoneLens : Synthèse IA (où le contenu généré par Claude reste toujours en français, §7/8 du Standard i18n — vérification de conformité plutôt que migration de contenu) et Mes données",
    ],
  },
  {
    version:"3.41", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 17/N : onglet Graphiques (Branche 1)",
    changes:[
      "Cinquième et dernier onglet de résultats migré vers STRINGS/t()/tl() : TabGraphiques (10 courbes — EBE/Résultat net/CAF, ratio Charges/Produits, CAF cumulée avec payback, rendements, CRD, CAF+FTDi, DSCR, cash flow mensuel, TRI et VAN sur simulation)",
      "39 nouvelles clés STRINGS (namespace graph.*), large réutilisation de compta.label_resultat_net, perf.rendement_brut/net, perf.caf_cumulee, flux.term_crd, flux.kpi_cf_mensuel",
      "« Payback » et « Debt Service Coverage Ratio (DSCR) » restent identiques fr/en — déjà des emprunts anglais standards utilisés tels quels dans la finance française, pas des acronymes français à décider",
      "Tous les onglets de résultats sont désormais entièrement migrés : Performance, Flux, Plus-value, Indicateurs financiers, Graphiques",
      "Prochaine phase suggérée : Glossaire (dense, dictionnaire de définitions), puis Synthèse IA et Mes données pour clore la migration complète de l'application",
    ],
  },
  {
    version:"3.40", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 16/N : onglet Indicateurs financiers — décision VAN/TRI tranchée (Branche 1)",
    changes:[
      "Quatrième onglet de résultats migré vers STRINGS/t()/tl() : TabIndicateurs dans son intégralité (état vide, KPIs, VAN & TRI, rentabilités Re/Rf/effet de levier, synthèse de la dernière année, légende des seuils)",
      "57 nouvelles clés STRINGS (namespace ind.*) — le plus gros lot de clés pour un seul onglet à ce jour",
      "DÉCISION DÉFINITIVE — VAN et TRI restent des sigles français littéraux, identiques en français et en anglais, jamais traduits en NPV/IRR. Cette décision était différée depuis les phases 8, 11, 13, 14 et 15 faute d'un onglet où ces deux sigles apparaissaient réellement. Justification : cohérence totale avec les 15 phases précédentes, où tous les autres sigles comptables et financiers français (EBE, REX, RCAI, CAF, IS, TVA, VNC, IR, TEG, ADI, GLI, PNO, CRD, FTDi, BFR) ont systématiquement été conservés identiques dans les deux langues — introduire NPV/IRR aurait créé la seule exception à ce principe, pour un gain de clarté marginal face au coût de cohérence perdu",
      "Seul le texte descriptif entourant les sigles est traduit (ex. « VAN — Valeur Actuelle Nette » devient « VAN — Net Present Value »)",
      "Tous les onglets de résultats sont désormais migrés sauf Graphiques, Synthèse IA et Glossaire",
      "Prochaine phase suggérée : Graphiques (probablement léger, peu de texte), puis Glossaire (dense, dictionnaire de définitions) et Synthèse IA (où le contenu généré par Claude reste toujours en français par principe, §7/8 du Standard i18n)",
    ],
  },
  {
    version:"3.39", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 15/N : onglet Plus-value (Branche 1)",
    changes:[
      "Troisième onglet de résultats migré vers STRINGS/t()/tl() : TabPlusValue dans son intégralité (état vide, KPIs, évolution valeur vénale/CRD/VNR, enrichissement patrimonial net et global, note fiscalité)",
      "34 nouvelles clés STRINGS (namespace pv.*), réutilisation de flux.term_crd, compta.th_ligne, guide.section.bien, perf.sim_banner",
      "Simplification assumée : la phrase « L'enrichissement net mesure... » a été fondue en une seule clé plutôt que découpée autour du gras — l'élision « L' » ne se transpose pas proprement en anglais et casser la phrase pour un seul mot en gras n'apportait rien de plus",
      "VNC, IS, IR, CRD restent des sigles français identiques fr/en, cohérent avec toutes les phases précédentes",
      "Prochaine phase suggérée : Indicateurs financiers — c'est là que VAN et TRI apparaissent réellement pour la première fois, la décision différée depuis les phases 8/11/13 devra enfin être tranchée",
    ],
  },
  {
    version:"3.38", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 14/N : onglet Flux de trésorerie (Branche 1)",
    changes:[
      "Deuxième onglet de résultats migré vers STRINGS/t()/tl() : TabFlux dans son intégralité (état vide, KPIs, flux d'exploitation, flux d'investissement & FTDi, DSCR)",
      "31 nouvelles clés STRINGS (namespace flux.*), réutilisation de compta.th_ligne, compta.label_resultat_net, compta.label_dotation, guide.section.comptabilite, nav.hypotheses_sim, perf.caf_cumulee, perf.sim_banner",
      "Nuance de politique explicitement assumée : CAF, FTDi, CRD, BFR restent des acronymes, mais — contrairement à EBE/RCAI/IS (lignes comptables légales françaises, phase 12) — leurs parenthèses explicatives SONT traduites, car ce sont des indicateurs propres au modèle analytique YourStone Academy, pas des postes du plan comptable général. DSCR reste identique dans les deux langues — c'est déjà un acronyme anglais standard, y compris dans l'usage français",
      "Prochaine phase suggérée : Plus-value, puis Indicateurs financiers (où la décision VAN/TRI sera enfin tranchée)",
    ],
  },
  {
    version:"3.37", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 13/N : onglet Performance (Branche 1)",
    changes:[
      "Premier onglet de résultats migré vers STRINGS/t()/tl() : TabPerformance dans son intégralité (état vide, KPIs avec sparklines, compte de résultat simplifié en tableau, tableau de variation annuelle Δ YoY)",
      "35 nouvelles clés STRINGS (namespace perf.*), large réutilisation des clés compta.* déjà créées en phase 12 pour les libellés partagés (produits, charges, intérêts, ADI, résultat net, dotation…)",
      "EBE/REX/RCAI/CAF/IS restent des sigles littéraux non traduits, identiques à la politique déjà appliquée en phase 12 — laissés en dur dans le code plutôt que dans STRINGS puisqu'invariants par construction",
      "VAN et TRI n'apparaissent pas dans cet onglet — contrairement à ce qui était anticipé en phases 8/11, la décision définitive (garder les acronymes ou basculer vers NPV/IRR) reste différée à l'onglet Indicateurs financiers, où ces deux sigles sont réellement affichés",
      "Prochaine phase suggérée : Indicateurs financiers (VAN, TRI, TEG global — c'est là que la décision sur ces acronymes sera enfin tranchée), ou Flux de trésorerie",
    ],
  },
  {
    version:"3.36", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 12/N : onglet Comptabilité (Branche 1)",
    changes:[
      "Le plus gros onglet migré à ce jour vers STRINGS/t()/tl() : BoutonCopierAnnee et TabComptabilite dans leur intégralité (produits, charges, EBE, amortissements, REX, charges financières, RCAI, IS, résultat net, récapitulatif complet en tableau)",
      "89 nouvelles clés STRINGS (namespace compta.*), réutilisation de guide.section.fiscal, guide.section.perf, tabbien.label_travaux, tabbien.label_taxe_fonciere selon les cas",
      "Décision cohérente avec toutes les phases précédentes : EBE, REX, RCAI, ADI, GLI, PNO, IS restent des postes comptables et sigles français identiques dans les deux langues — seuls les libellés et explications autour sont traduits",
      "Tous les onglets de saisie (Bien & Financement, Régime Fiscal, Hypothèses, Comptabilité) sont désormais entièrement migrés",
      "Prochaine phase suggérée : Performance (le premier onglet de résultats — c'est là que la décision provisoire VAN/TRI/CAF des phases 8 et 11 devra être tranchée définitivement)",
    ],
  },
  {
    version:"3.35", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 11/N : onglet Hypothèses (Branche 1)",
    changes:[
      "Troisième onglet métier migré vers STRINGS/t()/tl() : TabHypotheses (VAN/taux d'actualisation, IS, revalorisation du bien) — 25 nouvelles clés (namespace hyp.*)",
      "Décision provisoire signalée explicitement : VAN/TRI/IS restent en acronymes français identiques fr/en pour l'instant, par cohérence avec la décision déjà prise en phase 8 pour les tags de la section Performance du Guide (qui affiche encore TRI/CAF en dur, non migré). Point à retrancher en un seul passage cohérent (VAN→NPV, TRI→IRR, ou statu quo assumé) une fois l'onglet Performance migré — plutôt que de trancher différemment onglet par onglet",
      "« Impôt sur les Sociétés » (titre de section) volontairement identique fr/en, comme « SCI (Société Civile Immobilière) » en phase 10 — nom de dispositif fiscal français",
      "Prochaine phase suggérée : Comptabilité (le plus gros morceau restant — formulaire de saisie annuelle complet)",
    ],
  },
  {
    version:"3.34", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 10/N : navigation principale + onglet Régime Fiscal (Branche 1)",
    changes:[
      "NAV_SAISIE et NAV_RESULTATS — repérées en phase 8 — transformées en getNavSaisie(tl)/getNavResultats(tl), même pattern Option B (Bug #7) ; App() instancie désormais ces listes avec son propre tl(). Tous les labels réutilisent des clés déjà créées (guide.section.*) — seules 2 clés nouvelles (nav.indicateurs, nav.hypotheses_sim)",
      "Deuxième onglet métier migré vers STRINGS/t()/tl() : TabRegimeFiscal (structure juridique, amortissement comptable, barème IS) — 37 nouvelles clés (namespace fiscal.*), large réutilisation de tabbien.label_prix_achat, guide.section.bien, guide.section.hypotheses, pret.suffix_ans",
      "Bug latent découvert et corrigé au passage : l'encadré du barème IS affichait « l'onglet Hypothèses️ Hypothèses » — un doublon avec un caractère de sélection de variation Unicode résiduel (probablement un artefact d'un script de retrait d'emoji antérieur, cf. v3.15). Corrigé en ne référençant le nom de l'onglet qu'une seule fois, via guide.section.hypotheses",
      "Décision assumée, cohérente avec les phases précédentes : SCI, IS, TVA, VNC, IR — sigles juridiques et fiscaux français — restent identiques en français et en anglais ; seul le texte descriptif autour est traduit",
      "Prochaine phase suggérée : Hypothèses, puis Comptabilité (le plus gros morceau restant, formulaire de saisie annuelle)",
    ],
  },
  {
    version:"3.33", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 9/N : onglet Bien & Financement (Branche 1)",
    changes:[
      "Premier onglet métier migré vers STRINGS/t()/tl() : TabBien (identité, acquisition, financement, récapitulatif) et son sous-composant PretCard (un ou plusieurs prêts, indicateurs calculés dont le TEG)",
      "71 nouvelles clés STRINGS (namespaces tabbien.* et pret.*) — réutilisation de newanalyse.label_type, newanalyse.label_annee_achat/hint_annee_achat, newanalyse.label_annee_exploit/hint_annee_exploit, et de guide.section.bien/guide.section.fiscal pour le titre de page et le renvoi croisé vers l'onglet Régime Fiscal",
      "Bug latent découvert et corrigé au passage : deux libellés (« Année d'achat » et son hint) utilisaient l'entité HTML &apos; à l'intérieur d'une chaîne JS (prop label/hint), qui ne se décode jamais dans ce contexte — le texte affiché était littéralement « Année d&apos;achat ». Corrigé en migrant vers les clés STRINGS existantes (apostrophe normale). Sans lien avec l'i18n en soi, mais impossible à laisser passer en retapant ce texte",
      "Décision assumée : « TEG (Taux Effectif Global) » reste identique en français et en anglais — terme juridique du crédit à la consommation français, même logique que les types de bien / CAF / TRI déjà tranchée en phase 2 et 8",
      "Validators.required/positiveNumber restent en français en dur (même raison que les phases précédentes)",
      "NAV_SAISIE et NAV_RESULTATS (labels de la barre de navigation principale : Bien & Financement, Régime Fiscal, Comptabilité, Hypothèses, Performance, Flux, Plus-value, Indicateurs financiers, Graphiques, Synthèse IA, Glossaire) ne sont PAS traitées cette phase — repérées en phase 8 mais volontairement différées : leur migration touche App() directement, prochaine micro-tâche naturelle",
      "Prochaine phase suggérée : NAV_SAISIE/NAV_RESULTATS (rapide), puis l'onglet Régime Fiscal",
    ],
  },
  {
    version:"3.32", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 8/N : TabGuide + GUIDE_TOC (Branche 1)",
    changes:[
      "Guide utilisateur entièrement migré vers STRINGS/t()/tl() : en-tête de page, carte CTA de renvoi vers l'onboarding, note de progression, pastilles TOC et les 11 sections accordéon (GP/GStep) avec leur contenu complet",
      "GUIDE_TOC — constante de niveau module avec du texte — transformée en getGuideToc(tl), même pattern Option B (Bug #7) que TOUR_STEPS et ONBOARDING_STEPS ; les titres de section ne sont déclarés qu'une seule fois (dans GUIDE_TOC) et réutilisés tels quels comme titre de chaque GuideSection, via un lookup toc[id], pour éviter toute duplication de chaîne",
      "45 nouvelles clés STRINGS (namespace guide.*), réutilisation de settings.tab_eyebrow, settings.relaunch_tour et checklist.title déjà créés dans des phases précédentes",
      "Décision assumée — tags de la section Performance (CAF, Rendement brut, Rendement net, TRI) volontairement non traduits à ce stade : l'onglet Performance lui-même n'est pas encore migré (onglets métier, hors scope de cette phase) ; les traduire seulement ici créerait un vocabulaire différent entre le Guide et l'onglet qu'il décrit. À revisiter à la migration de l'onglet Performance",
      "Onboarding (TourOnboarding + ActivationChecklistCard, phases 6-7) et Guide utilisateur (cette phase) — les deux mécanismes du Guide Utilisateur & Onboarding Standard sont désormais entièrement migrés",
      "Prochaine phase suggérée : les onglets métier eux-mêmes (Bien & Financement en premier, le plus naturel après le Guide qui le décrit)",
    ],
  },
  {
    version:"3.31", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 7/N : ActivationChecklistCard (Branche 1)",
    changes:[
      "ActivationChecklistCard migré vers STRINGS/t()/tl() : les 4 étapes (titres + descriptions), l'état réduit (Configuration terminée / Démarrage guidé), l'en-tête déplié, le compteur d'étapes complétées, le bouton Réduire, le libellé « Étape N », le badge « Suivant »",
      "ONBOARDING_STEPS — même situation que TOUR_STEPS en phase 6 — transformée en fonction getOnboardingSteps(tl), pattern Option B du Bug #7 du Standard i18n",
      "16 nouvelles clés STRINGS (namespace checklist.*)",
      "Les deux constantes de niveau module identifiées comme dette i18n (TOUR_STEPS et ONBOARDING_STEPS) sont maintenant toutes deux migrées — plus de constante de ce type restant dans le fichier à ma connaissance à ce stade",
      "Prochaine phase suggérée : TabGuide/GuideSection (Guide utilisateur), ou l'export PDF (qui restera volontairement en français, §7 — vérification de conformité plutôt que migration)",
    ],
  },
  {
    version:"3.30", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 6/N : TourOnboarding (Branche 1)",
    changes:[
      "TourOnboarding migré vers STRINGS/t()/tl() : les 4 étapes (Bienvenue, Concepts, Flux de travail, Prêt), le visuel inline de l'étape workflow, les boutons Suivant/Commencer/Passer l'introduction",
      "TOUR_STEPS — constante de niveau module avec du texte — transformée en fonction getTourSteps(tl), exactement le pattern Option B documenté pour le Bug #7 du Standard i18n (les constantes de niveau module n'ont pas accès à useLocale())",
      "22 nouvelles clés STRINGS (namespace tour.*)",
      "« YourStone Academy » dans le pied de la modale reste non traduit — nom de marque, jamais un texte d'interface",
      "ONBOARDING_STEPS (utilisée par ActivationChecklistCard, même fichier, section suivante) n'est PAS traitée dans cette phase — c'est une constante distincte, pour un composant différent (checklist persistante, pas le tour) ; elle suit le même pattern Bug #7 et sera migrée dans sa propre micro-tâche",
      "Prochaine phase suggérée : ActivationChecklistCard / ONBOARDING_STEPS, ou TabGuide/GuideSection",
    ],
  },
  {
    version:"3.29", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 5/N : SidebarSystemGroup (Branche 1)",
    changes:[
      "SidebarSystemGroup migré vers STRINGS/t()/tl() : labels Guide et Paramètres",
      "2 nouvelles clés STRINGS (namespace nav.*)",
      "Décision assumée, conforme au référentiel : le label \"Feedback\" reste volontairement non traduit et hors STRINGS — le Tab Feedback Standard §2 est explicite : \"Affiché tel quel, pas de traduction française\", identique dans toutes les apps YourStone",
      "Un seul point de migration a suffi : SidebarSystemGroup est déjà factorisé en composant unique partagé entre le Dashboard et la vue Analyse (ia-seed-2) — aucune duplication à traiter",
      "Prochaine phase suggérée : TabGuide / GuideSection (Guide utilisateur), ou TourOnboarding — les deux mécanismes documentés dans le Guide Utilisateur & Onboarding Standard",
    ],
  },
  {
    version:"3.28", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 4/N : ParametresContent + TabParametres (Branche 1)",
    changes:[
      "ParametresContent migré vers STRINGS/t()/tl() : statistiques, indicateur de langue déjà posé en phase 1 rebranché sur tl(), boutons export/import/historique/réinitialisation, message d'erreur d'import de fichier invalide, confirmation de réinitialisation",
      "TabParametres (wrapper sidebar) migré : eyebrow SYSTÈME, titre et sous-titre de la page",
      "17 nouvelles clés STRINGS (namespace settings.*) — réutilisation de common.cancel déjà créé en phase 2",
      "Le sélecteur de langue (posé en phase 1 avec des appels t(key,locale) directs) utilise désormais l'alias tl() du composant, cohérent avec le reste du fichier — aucun changement de comportement",
      "Prochaine phase suggérée : SidebarSystemGroup + labels de navigation (Guide/Paramètres/Feedback), ou l'onboarding/TourOnboarding",
    ],
  },
  {
    version:"3.27", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 3/N : ModalMonProfil (Branche 1)",
    changes:[
      "Deuxième modale migrée vers STRINGS/t()/tl() : ModalMonProfil (en-tête, avatar + nom affiché, formulaire prénom/nom/email, bouton Enregistrer/Enregistré)",
      "11 nouvelles clés STRINGS (namespace profil.*) — réutilisation de common.close déjà créé en phase 2, pas de duplication",
      "Même décision qu'en phase 2 pour la cohérence : labels passés à Validators.required/email (« Le nom », « L'email ») laissés en français en dur, Validators n'étant pas encore migré vers createValidators(locale)",
      "Prochaine phase suggérée : ParametresContent (textes restants hors sélecteur de langue déjà migré en phase 1)",
    ],
  },
  {
    version:"3.26", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 2/N : ModalNouvelleAnalyse (Branche 1)",
    changes:[
      "Première modale migrée vers STRINGS/t()/tl() : ModalNouvelleAnalyse (en-tête, choix de mode, encadré de pré-remplissage, tous les labels/hints du formulaire, actions Annuler/Créer)",
      "18 nouvelles clés STRINGS (namespace newanalyse.*) + 3 clés common.* (close, cancel, selected) réutilisables par les prochaines modales — toutes avec fr + en dès la création",
      "Décision assumée — types de bien non traduits : Studio/T1…T5+/Local commercial/Parking restent en français dans les deux langues. Il s'agit d'une nomenclature du marché immobilier français (comme DPE/GES), pas d'un texte d'interface générique — traiter ces codes autrement irait à l'encontre du principe déjà appliqué à l'export PDF et aux textes IA (l'immobilier documenté reste français)",
      "Message d'erreur « [nom] est requis » volontairement laissé 100% en français (label passé à Validators.required non traduit) : Validators lui-même n'est pas encore migré vers createValidators(locale) — traduire seulement le label aurait produit un message mixte fr/en, exactement le bug documenté dans le Standard i18n (RadarStone). La migration de Validators est un chantier transverse séparé, pas propre à cette modale",
      "Prochaine phase suggérée : ModalMonProfil ou ParametresContent (textes restants hors sélecteur de langue déjà fait en phase 1)",
    ],
  },
  {
    version:"3.25", date:"2026-07", badge:"",
    label:"Internationalisation (i18n) — phase 1/N : infrastructure (Branche 1)",
    changes:[
      "Écart de conformité Internationalisation (i18n) Standard identifié (aucun t()/STRINGS, formats fr-FR codés en dur partout) — voir entrée de dette v3.17 (« absence d'i18n, antérieure au standard »). Migration lancée, pas à pas, modale par modale",
      "Ajout de l'infrastructure de base conformément au Standard i18n §2 : dictionnaire STRINGS (démarré avec les seules clés déjà nécessaires au sélecteur de langue), fonction t(key, locale), fdate(iso, locale) et fnumber(n, locale, suffix) déclarées au niveau module, LocaleContext + LocaleProvider + useLocale()",
      "Persistance dédiée, volontairement hors du hook useLocalStorage générique de l'app : la clé \"ys-locale\" utilise un accès localStorage direct dans LocaleProvider plutôt que useLocalStorage(), pour ne pas déclencher l'événement ls-saved (et donc l'indicateur « Sauvegarde auto » du header) à chaque changement de langue — un choix de langue n'est pas une sauvegarde de données métier",
      "App() renommé en interne ; AppWithLocale (LocaleProvider > App) devient le nouvel export default, conformément au pattern de référence du Standard i18n §2",
      "Sélecteur de langue ajouté dans Paramètres → Paramètres de l'application (jamais dans le header), seul point d'entrée pour changer de langue",
      "Aucun texte existant migré à ce stade — zéro changement visible pour l'utilisateur au-delà du nouveau sélecteur. La migration des ~70+ chaînes en dur (par modale/onglet) suit dans les prochaines micro-tâches, dans l'ordre recommandé par le Standard i18n §9",
      "Rappel de règle qui s'appliquera dès la prochaine phase : les textes générés par Claude (Synthèse IA) et l'export PDF restent toujours en français, quelle que soit la langue de l'interface — Standard i18n §7/§8",
    ],
  },
  {
    version:"3.24", date:"2026-07", badge:"",
    label:"Système de boutons unifié — phase 7/7 : Système & Feedback (Branche 4 — clôture)",
    changes:[
      "ParametresContent migré en totalité : Revoir l'introduction, Importer, Historique des versions → BtnSecondary ; Réinitialiser + confirmation → BtnDanger ; Annuler → BtnSecondary",
      "Changement visible assumé : « Exporter toutes mes données » gardé en noir (BtnPrimary avec override, même logique que « Analyser → » phase 4) — un menu de paramètres est une liste d'actions parallèles, pas une vue avec un CTA dominant unique",
      "TabFeedback migré : CTA « Partager un retour »/« Envoyer le retour » → BtnPrimary, Annuler → BtnSecondary, suppression d'un retour (icône ✕ rouge) → IBtn. Les sélecteurs de catégorie/priorité et les pastilles de filtre restent tels quels — spec visuelle propre au Tab Feedback Standard, pas au système de boutons générique",
      "TabGlossaire (pastilles de thème) et TabSimHypotheses (formulaire pur, aucun bouton) : rien à migrer",
      "Bilan Branche 4 (phases 1 à 7) : 34 des 70 boutons d'origine migrés vers BtnPrimary/BtnSecondary/BtnDanger/IBtn. Les 36 restants sont, par nature, hors périmètre du système de boutons : navigation sidebar (Header & Sidebar §4), cartes de sélection de mode, pastilles/chips de filtre et de TOC, en-têtes d'accordéon (disclosure), liens texte discrets sans bordure (Passer/Réduire), cartes de création pointillées. Aucun de ces 36 n'a été forcé dans les 4 types pour éviter d'appauvrir un pattern visuel légitime",
    ],
  },
  {
    version:"3.23", date:"2026-07", badge:"",
    label:"Système de boutons unifié — phase 6/N : onglets de résultats (Branche 4 — robustesse)",
    changes:[
      "TabPlusValue, TabIndicateurs, TabGraphiques, TabPerformance et TabFlux : aucun bouton — onglets 100% lecture (tableaux, graphiques), rien à migrer",
      "TabSynthese migré vers BtnPrimary/BtnDanger/BtnSecondary : « Générer la synthèse IA » (noir→rose, changement visible assumé — celui-ci est le seul CTA de la vue, contrairement au cas Dashboard de la phase 4), « Regénérer »",
      "Écart cross-document repéré et neutralisé : le token BtnDanger de ce référentiel est rose (#FF1949), mais le bouton « Réessayer » vit dans un bandeau d'erreur technique rouge (#DC2626) — couleur exactement régie par la Validation de Formulaires Standard (« jamais le rose de marque »). Gardé en rouge via override plutôt qu'appliqué en rose par défaut",
      "Prochaine et dernière phase : Système & Feedback (TabParametres, ParametresContent, TabFeedback, TabGlossaire, TabSimHypotheses)",
    ],
  },
  {
    version:"3.22", date:"2026-07", badge:"",
    label:"Système de boutons unifié — phase 5/N : onglets de saisie (Branche 4 — robustesse)",
    changes:[
      "PretCard (« ✕ Supprimer »), TabBien (« + Ajouter un prêt », variante or/dashed) et l'aide au report d'année (« Charges fixes », « Tout copier », utilisée dans TabComptabilite) migrés vers BtnDanger/BtnSecondary",
      "Changement visible assumé sur PretCard : le bouton Supprimer passait d'un contour gris avec texte rose (mélange incohérent) au style BtnDanger complet (fond rose pâle, bordure rose) — pleinement conforme au token plutôt qu'à mi-chemin",
      "TabRegimeFiscal, TabComptabilite (hors aide au report) et TabHypotheses ne contiennent aucun bouton — formulaires purs (champs, sélecteurs, radios), rien à migrer",
      "Prochaine phase : onglets de résultats (TabPlusValue, TabIndicateurs, TabGraphiques, TabSynthese, TabPerformance, TabFlux)",
    ],
  },
  {
    version:"3.21", date:"2026-07", badge:"",
    label:"Système de boutons unifié — phase 4/N : Dashboard/portefeuille (Branche 4 — robustesse)",
    changes:[
      "Migrés vers BtnPrimary/BtnSecondary/BtnDanger/IBtn : CTA vide « Nouvelle analyse », label « Importer un export » (stylé via S.btnSecondary — reste un <label> pour le input file), « Comparer mes biens », suppression carte bien (icône + confirmation Supprimer/Annuler), CTA « Analyser → » de chaque carte",
      "Décision assumée sur « Analyser → » : gardé en noir (background override) plutôt que passé en rose — le référentiel impose un seul BtnPrimary rose par vue, et ce bouton se répète une fois par carte du portefeuille. Le composant est quand même utilisé pour la structure (radius/padding/police), seule la couleur reste dérogatoire",
      "Non migrées : les 2 cartes pointillées « Nouvelle analyse »/« Nouvelle simulation » (mise en page carte complexe — icône ronde + titre + sous-titre — même famille que les cartes de sélection de mode, Phase 2)",
      "Prochaine phase : onglets de saisie (TabBien, TabRegimeFiscal, TabComptabilite, TabHypotheses)",
    ],
  },
  {
    version:"3.20", date:"2026-07", badge:"",
    label:"Système de boutons unifié — phase 3/N : Sidebar & Guide (Branche 4 — robustesse)",
    changes:[
      "TourOnboarding (CTA « Suivant/Commencer ») et TabGuide (CTA « Revoir l'introduction », en variante rose via style override) migrés vers BtnPrimary/BtnSecondary",
      "Non migrés, par nature hors périmètre du système de boutons : le bouton « Passer l'introduction » et « Réduire » de la checklist d'activation (liens texte discrets, sans bordure — un 3e pattern récurrent distinct des 4 types, à date jamais forcé dans BtnSecondary pour ne pas lui rajouter une bordure qu'il ne doit pas avoir), l'en-tête accordéon de GuideSection (disclosure, pas une action), les pastilles TOC du Guide (chips de navigation), les items SidebarSystemGroup (nav, régis par Header & Sidebar §4, pas par ce référentiel)",
      "Prochaine phase : Dashboard (portefeuille) — création de bien, comparaison, import/export/reset",
    ],
  },
  {
    version:"3.19", date:"2026-07", badge:"",
    label:"Système de boutons unifié — phase 2/N : modales autonomes (Branche 4 — robustesse)",
    changes:[
      "ModalNouvelleAnalyse, ModalMonProfil, ExportPDFModal migrés vers BtnPrimary/BtnSecondary/IBtn. Les cartes de sélection de mode (Analyse/Simulation) ne sont pas concernées — motif de sélection distinct du système de boutons, pas une action",
      "Changement visible assumé : le bouton « Imprimer / Enregistrer en PDF » passe de noir (C.noir) à rose (BtnPrimary) — c'est la seule action principale de cette modale, elle suit désormais la même convention que partout ailleurs",
      "Prochaine phase : Sidebar & Guide (TourOnboarding, SidebarSystemGroup, TabGuide, ChecklistActivation)",
    ],
  },
  {
    version:"3.18", date:"2026-07", badge:"",
    label:"Système de boutons unifié — phase 1/N : composants créés (Branche 4 — robustesse)",
    changes:[
      "Ajout des 4 composants BtnPrimary/BtnSecondary/BtnDanger/IBtn + tokens S.btnPrimary/btnSecondary/btnDanger/btnIcon, conformément à UX Référentiel §4 (audit v1.1). Aucun bouton existant migré encore — zéro changement visible à ce stade, base commune posée avant la migration progressive",
      "Migration prévue tab par tab / modale par modale, chaque groupe livré et vérifié séparément pour éviter toute régression sur les 70 boutons ad-hoc du fichier",
    ],
  },
  {
    version:"3.17.1", date:"2026-07", badge:"",
    label:"Conformité Responsive Mobile Standard — breakpoint 768px → 600px",
    changes:[
      "Correctif (audit UX Référentiel v1.1, arbitré avec le fondateur) : useIsMobile() utilisait le seuil 768px (Bootstrap), explicitement écarté par le Responsive Mobile Standard §2 au profit de 600px. Changement de comportement visible assumé : la plage 600-768px de large bascule désormais en layout desktop (sidebar dans le flux) au lieu du tiroir mobile",
      "Palier isTablet/isDesktop toujours absent (useIsMobile reste un booléen simple) — non traité ce cycle, à évaluer si un besoin réel de mise en page intermédiaire (600-800px) apparaît",
    ],
  },
  {
    version:"3.17", date:"2026-07", badge:"",
    label:"Conformité Référentiel UX & Persistance v1.1 — scrollbar minimaliste globale",
    changes:[
      "Correctif (audit UX Référentiel v1.1, checklist #4, Mandatory) : le CSS de scrollbar mince (#D4CFC9, track transparent) n'était injecté que sur .sl-sidebar — les zones de contenu principal gardaient la scrollbar native du navigateur. Étendu au sélecteur universel * conformément à la spec §3, injection globale unique au montage",
      "Écarts identifiés dans le même audit, non traités ce cycle : absence de système de boutons unifié (BtnPrimary/BtnSecondary/BtnDanger/IBtn, §4 — refonte trop large pour une micro-tâche, à traiter en session robustesse dédiée), absence d'i18n (dette assumée, antérieure au standard)",
    ],
  },
  {
    version:"3.16.1", date:"2026-07", badge:"",
    label:"Traitement du backlog IA — accessibilité des modales, sidebar factorisée, correctif Ic",
    changes:[
      "Accessibilité (ia-seed-1, haute) : ModalNouvelleAnalyse, ModalMonProfil, ExportPDFModal et VueComparaison ont désormais role=\"dialog\", aria-modal, aria-labelledby et le piège de focus déjà écrit pour le Tour (useFocusTrap réutilisé, pas dupliqué)",
      "Sidebar (ia-seed-2, normale) : le groupe Système (Guide/Paramètres/Feedback), auparavant écrit deux fois à l'identique, est désormais un unique composant SidebarSystemGroup partagé entre le Dashboard et la vue Analyse",
      "Correctif Ic (ia-seed-3, bug) : le composant transmet maintenant les props additionnelles (...rest) au <svg> — aria-hidden et attributs similaires ne sont plus silencieusement perdus",
      "Entrées ia-seed-1/2/3 passées au statut implemente dans le tab Feedback ; ia-seed-4/5/6 (coachmarks, recherche Guide, mesure) restent en nouveau, non traitées ce cycle",
    ],
  },
  {
    version:"3.16", date:"2026-07", badge:"",
    label:"Conformité Guide Utilisateur & Onboarding v2.1 — Tour accessible, onglet Guide, checklist persistante",
    changes:[
      "Nouveau Tour d'accueil plein écran (4 étapes) — pilier manquant du dispositif : rôle dialog, aria-modal, aria-labelledby, piège de focus, Échap = Passer, restitution du focus, respect de prefers-reduced-motion (§1-4 du handoff)",
      "Objectif d'activation explicité : première année comptable saisie sur un bien — le Tour, la checklist et le CTA final convergent tous vers cet événement",
      "Nouvel onglet « Guide » dans le groupe Système de la sidebar (avant Paramètres), sur les deux vues (Analyse et Portefeuille) — infrastructure non masquable, conforme §7",
      "Composants GuideSection/GP/GStep/GTag + GUIDE_TOC reconstruits avec les 11 sections réelles de StoneLens (Bien, Fiscal, Hypothèses, Comptabilité, Performance, Flux, Plus-value, Indicateurs, Graphiques, Synthèse IA, Glossaire) — le contenu et la structure de YourCompass ne sont pas repris tels quels, seule la structure générique l'est (§8-9)",
      "Checklist d'activation (widget « Démarrage guidé ») : suppression du masquage définitif — se réduit désormais en bandeau compact consultable au lieu de disparaître pour toujours, conformément à la règle « ne disparaît jamais, se réduit » (§6)",
      "Bouton « Revoir l'introduction » ajouté dans le Guide et dans Paramètres — relance le Tour (clé sl_tour_done_v1, distincte de la checklist)",
      "Écarts non implémentés cette itération, remontés au référentiel : variante de rôle invité (§12, sans objet — StoneLens n'a pas de rôles multi-utilisateurs), coachmarks contextuels (§5, Recommended sans pilote), recherche dans le Guide (§9, Optional sous le seuil), mesure d'efficacité de l'onboarding (§13, Optional)",
    ],
  },
  {
    version:"3.15", date:"2026-07", badge:"",
    label:"Conformité UI Style & Icônes v1.6 — emojis, accessibilité, typographie",
    changes:[
      "Tous les emojis retirés de l'interface (catégories Feedback, badge origine IA, avertissements, export/import) — conformément à l'interdiction totale d'UI Style & Icônes v1.6 §3",
      "Ajout des icônes SVG IcDownload/IcUpload (icônes universelles cross-apps §2) en remplacement des flèches Unicode",
      "type=\"button\" ajouté sur tous les boutons (66/66) — conformité §6",
      "Accessibilité (§7, nouveau) : aria-label sur les boutons icône seule (fermeture, suppression), aria-hidden sur les icônes décoratives accompagnées de texte, anneau :focus-visible en T.bleu, correction du contraste de deux icônes en T.or nu sur fond clair",
      "Toutes les tailles de texte remontées à 10px minimum — plus aucune exception non justifiée (§4)",
    ],
  },
  {
    version:"3.14", date:"2026-07", badge:"",
    label:"Shell unique — sidebar permanente sur les deux vues (Dashboard et Analyse)",
    changes:[
      "Le tableau de bord (portefeuille) a désormais la même sidebar que la vue analyse : groupe Vue globale, groupe Système (Paramètres, Feedback), avatar en bas",
      "Paramètres devient un onglet interne partout — plus jamais une modale sur le Dashboard",
      "Suppression de ModalParametres (code mort) — un seul point d'entrée Paramètres, cohérent avec la vue analyse",
      "État de l'art UX : structure alignée sur le modèle « shell unique permanent » (type Stripe/Linear) plutôt que « deux shells distincts » (type Figma), choix retenu par le fondateur",
    ]
  },
  {
    version:"3.13", date:"2026-07", badge:"",
    label:"Avatar sidebar & séparation Profil/Paramètres (Header & Sidebar v2.0 §4)",
    changes:[
      "L'avatar de compte est désormais un bouton cliquable en bas de la sidebar (vue analyse), ouvrant un panneau compact « Mon Profil » — identité personnelle uniquement",
      "Nouvel onglet « Paramètres » dans le groupe Système de la sidebar (avant Feedback) — configuration de l'app, export/import, réinitialisation, historique des versions",
      "Suppression de l'ancien menu déroulant fusionné du topbar qui mélangeait identité et paramètres",
      "Vue tableau de bord (sans sidebar) : avatar + bouton Paramètres distincts dans son propre header, ouvrant les mêmes modales que la vue analyse",
    ]
  },
  {
    version:"3.12", date:"2026-07", badge:"",
    label:"Anticipation Étape 2 — champ statut du profil",
    changes:[
      "Champ statut (\"actif\" | \"suspendu\") ajouté à l'objet profil — sans effet visible en local, prépare la suspension de compte de l'Authentification & Gestion de Compte Standard",
      "normalizeProfil() garantit la rétrocompatibilité — les profils déjà sauvegardés héritent de statut:\"actif\" sans migration manuelle",
    ]
  },
  {
    version:"3.11", date:"2026-07", badge:"",
    label:"Anticipation Étape 2 — owner_id stable",
    changes:[
      "Constante CURRENT_OWNER_ID introduite — remplace la dépendance à profil.email pour l'identification des objets métier (feedback), prête à devenir auth.uid() à la migration Supabase",
    ]
  },
  {
    version:"3.9", date:"2025-06", badge:"",
    label:"Charte graphique & robustesse — Session YourStone",
    changes:[
      "Librairie SVG complète — tous les emojis de navigation remplacés par des icônes SVG trait 1.5px (Feather/Lucide)",
      "Sidebar conforme spec YourStone UI v1.1 — fond blanc, border-left rose actif, scrollbar mince",
      "Header 52px, AutoSaveIndicator transition 0.4s, état sauvegardé persistant",
      "Tab Feedback refondu — filtre origine, champ proposee_le, purgerSuggestionsIA, disclaimer localStorage",
      "Prompt Synthèse IA enrichi — TRI avec revente, détail prêts, profil investisseur",
      "VueComparaison — colonnes TRI avec revente et TRI flux ajoutées",
      "calcTRI hybride bracket-search + Newton-Raphson — convergence garantie sur TRI négatif ou extrême",
      "detectAnomalies — vérification cohérence dotation saisie vs dotation théorique (seuil 20%)",
      "useCompletion — scoring étendu à simhypotheses et prets[]",
      "Suppression code mort lsSave/lsLoad, collision clé localStorage résolue",
      "Tous alert()/window.confirm() remplacés par UI inline (toast, confirmation inline)",
      "Tous <div onClick> remplacés par <button type=\"button\"> — accessibilité clavier",
      "handleResetAll purge sl_feedback_v1",
    ]
  },
  {
    version:"3.6", date:"2025-05", badge:"",
    label:"Multi-prêts, anomalies & Synthèse IA",
    changes:[
      "Financement multi-prêts avec TEG Newton-Raphson",
      "Moteur d'anomalies (>20 règles) avec panneau dédié",
      "Synthèse IA via API Claude — prompt structuré 5 blocs + note /10",
      "Tab Feedback avec catégories, priorité, statuts",
      "Glossaire interactif avec tooltip portal",
      "Vue Comparaison multi-biens",
      "Export PDF via window.print()",
      "Mode Simulation avec hypothèses paramétrables",
      "Wizard d'onboarding guidé",
      "Auto-save indicator + idle timer",
    ]
  },
  {
    version:"1.9", date:"2025-05", badge:"",
    label:"UX — Sparklines & indicateurs visuels",
    changes:[
      "Sparklines SVG inline sur les KPI cards (Performance & Flux)",
      "Tableaux de résultats zébrés pour une meilleure lisibilité",
      "Tendance ↗/↘ avec montant delta sur chaque KPI",
      "Validation inline des champs (✓ / !)",
      "Correction du bug d'export (fichier téléchargeable)",
    ]
  },
  {
    version:"1.8", date:"2025-05", badge:"",
    label:"UX — Navigation & complétion",
    changes:[
      "Formatage automatique des montants à la saisie (83 500 €)",
      "Indicateurs de complétion par onglet dans la sidebar",
      "Navigation ← → entre années avec flèches",
      "Topbar simplifiée — nom du bien dans la sidebar",
      "Empty states illustrés sur tous les onglets",
      "Header portefeuille avec KPIs agrégés sur le dashboard",
    ]
  },
  {
    version:"1.7", date:"2025-04", badge:"",
    label:"Création d'analyse & année d'investissement",
    changes:[
      "Modal de création d'analyse avec sélection de l'année d'investissement",
      "Choix du type de bien à la création",
      "Placeholder Simulation (mode à venir)",
      "Badge mode (Analyse / Simulation) sur les cards dashboard",
    ]
  },
  {
    version:"1.6", date:"2025-04", badge:"",
    label:"Menu Profil restructuré",
    changes:[
      "Dropdown Profil avec sous-menus Mon profil & Mes données",
      "Panneau Mon profil : nom, email, photo",
      "Panneau Mes données : stats base, export, import, reset",
      "Suppression de l'écran de setup bloquant au démarrage",
    ]
  },
  {
    version:"1.5", date:"2025-04", badge:"",
    label:"Profil utilisateur & multi-biens",
    changes:[
      "Profil utilisateur avec prénom, nom, email, photo",
      "Avatar avec initiales colorées",
      "Dashboard multi-biens avec cards KPIs",
      "Persistence localStorage — données sauvegardées entre sessions",
      "Import / Export JSON du portefeuille complet",
    ]
  },
  {
    version:"1.0", date:"2025-03", badge:"",
    label:"Version initiale",
    changes:[
      "Shell complet : topbar, sidebar, timeline des années",
      "Onglets Bien & Financement, Régime Fiscal, Revenus, Charges, Hypothèses",
      "Moteur de calcul : EBE, REX, CAF, DSCR, VAN, TRI",
      "Onglets résultats Performance & Flux de trésorerie",
      "Tableau d'amortissement calculé",
    ]
  },
];

// Badge "Nouveauté" — affiché si c'est la première fois qu'on lance cette version
const LS_SEEN_VERSION = "sl_version_seen_v1";
const isNewVersion = () => {
  try { return localStorage.getItem(LS_SEEN_VERSION) !== APP_VERSION; } catch { return false; }
};
const markVersionSeen = () => {
  try { localStorage.setItem(LS_SEEN_VERSION, APP_VERSION); } catch {}
};


// ─── DESIGN TOKENS ───────────────────────────────────────────────────────────
// R-002.L — C (jetons de couleur) déplacé vers src/ui/tokens.js pour éviter
// une dépendance circulaire avec src/ui/charts.jsx (voir tokens.js).
import { C } from "./ui/tokens.js";
import { ChartLine, ChartBar, ChartCombo } from "./ui/charts.jsx";
import { ChartDashboard } from "./ui/chartsDashboard.jsx";
// Sprint 30 — Synthèse de l'onglet Flux de trésorerie : sélection d'année, valeurs des KPI et préparation des courbes c6 / c7 (partagée avec l'onglet Graphiques).
import { resumeFlux, preparerCourbesFlux, qualificatifDscr } from "./ui/fluxSynthese.js";
// Sprint 29 — export HTML autonome des onglets de résultats (logique pure, pont React, capture DOM).
import { estOngletExportableHtml, exportHtmlDisponible, nomFichierExportHtml, construireDocumentHtml, dateLongue } from "./ui/exportHtml.js";
import { ExportHtmlContext, useGraineExport, useModeExport, useLargeurExport, usePublierEtatExport } from "./ui/exportHtmlBridge.jsx";
import { ExportHtmlHost } from "./ui/exportHtmlDom.jsx";

// ─── STYLES ──────────────────────────────────────────────────────────────────
const S = {
  app:{ display:"flex", flexDirection:"column", height:"100dvh", fontFamily:"'Poppins','Segoe UI',Arial,sans-serif", background:C.fond, color:C.brun, fontSize:14 },
  topbar:{ background:C.noir, color:C.blanc, borderBottom:`3px solid ${C.rose}`, display:"flex", alignItems:"center", padding:"0 20px", height:52, flexShrink:0, gap:16, zIndex:10, boxShadow:"0 1px 4px rgba(28,25,23,.08)" },
  topbarBrand:{ display:"flex", alignItems:"center", gap:10, flex:1 },
  topbarLogo:{ background:C.rose, color:C.blanc, fontWeight:700, fontSize:11, letterSpacing:"0.08em", padding:"4px 10px", borderRadius:2 },
  topbarTitle:{ color:C.blanc, fontWeight:600, fontSize:15 },
  topbarSub:{ color:C.gris, fontSize:11, fontWeight:400 },
  body:{ display:"flex", flex:1, overflow:"hidden" },
  // ── Sidebar — conforme spec YourStone v1.1 ─────────────────────────────────
  // fond blanc, bordure droite E8E5E0, scrollbar mince injectée globalement
  sidebar:{ width:220, background:C.blanc, flexShrink:0, display:"flex", flexDirection:"column", borderRight:`1px solid ${C.border}`, overflowY:"auto" },
  // Sprint 26 : conteneur rétractable — largeur 220 / 60 px, transition 0.18s ease sur le conteneur, flex-shrink 0 et overflow-x hidden conservés/ajoutés
  sidebarBox:(collapsed,reduceMotion=false)=>({ ...S.sidebar, width:collapsed?SIDEBAR_WIDTH_COLLAPSED:SIDEBAR_WIDTH_EXPANDED, boxSizing:"border-box", transition:sidebarTransition(reduceMotion), overflowX:"hidden", flexShrink:0 }),
  sidebarGroup:{ padding:"16px 0 6px" },
  sidebarGroupLabel:{ fontSize:10, fontWeight:700, letterSpacing:"0.15em", textTransform:"uppercase", color:C.gris, padding:"6px 10px 4px", marginBottom:2 },
  // border-left 3px toujours réservé ; actif = rose #FF1949 + fond #FF194910
  // Décision v3.3 — l'état actif abandonne le rose (bordure gauche + fond teinté) au profit
  // d'un fond neutre T.raised + texte T.bright, sans bordure de signalement ni radius nul.
  sidebarItem:(active)=>({ display:"flex", alignItems:"center", gap:9, padding:"8px 10px", cursor:"pointer", background:active?C.raised:"none", borderRadius:4, color:active?C.noir:C.brun, fontWeight:active?600:400, fontSize:12, transition:"all 0.12s", userSelect:"none", border:"none", width:"100%", textAlign:"left", marginBottom:1, fontFamily:"'Poppins','Segoe UI',Arial,sans-serif" }),
  sidebarItemIcon:(active)=>({ color:active?C.noir:C.gris, display:"flex", alignItems:"center", flexShrink:0, lineHeight:1 }),
  // séparateur groupe Système : border-top + padding/margin spec
  sidebarDivider:{ borderTop:`1px solid ${C.border}`, paddingTop:6, marginTop:4 },
  main:{ flex:1, display:"flex", flexDirection:"column", overflow:"hidden" },
  timeline:{ background:C.blanc, borderBottom:`1px solid ${C.border}`, padding:"12px 28px", display:"flex", alignItems:"center", gap:8, flexShrink:0, overflowX:"auto" },
  timelineLabel:{ fontSize:10, fontWeight:700, letterSpacing:"0.12em", textTransform:"uppercase", color:C.gris, marginRight:8, whiteSpace:"nowrap" },
  yearChip:(state)=>{
    const base={ padding:"5px 14px", borderRadius:3, fontSize:12, fontWeight:600, cursor:"pointer", border:"1px solid", transition:"all 0.15s", whiteSpace:"nowrap" };
    if(state==="active") return{...base,background:C.noir,color:C.blanc,borderColor:C.noir};
    if(state==="filled") return{...base,background:C.fond,color:C.brun,borderColor:C.border};
    return{...base,background:"transparent",color:C.gris,borderColor:C.border,borderStyle:"dashed"};
  },
  yearYear0:{ padding:"5px 14px", borderRadius:3, fontSize:11, fontWeight:700, background:`${C.rose}18`, color:C.rose, border:`1px solid ${C.rose}`, letterSpacing:"0.06em", whiteSpace:"nowrap", cursor:"pointer" },
  addYearBtn:{ padding:"5px 12px", borderRadius:3, fontSize:11, fontWeight:600, background:"transparent", color:C.or, border:`1px dashed ${C.or}`, cursor:"pointer", whiteSpace:"nowrap" },
  content:{ flex:1, overflowY:"auto", padding:"32px 36px" },
  pageTitle:{ fontSize:11, fontWeight:700, letterSpacing:"0.14em", textTransform:"uppercase", color:C.rose, marginBottom:6 },
  pageHeading:{ fontSize:22, fontWeight:700, color:C.noir, marginBottom:4 },
  pageSub:{ fontSize:13, color:C.gris, marginBottom:32 },
  section:{ marginBottom:36 },
  sectionTitle:{ fontSize:11, fontWeight:700, letterSpacing:"0.12em", textTransform:"uppercase", color:C.gris, borderBottom:`1px solid ${C.border}`, paddingBottom:8, marginBottom:20, display:"flex", alignItems:"center", gap:8 },
  sectionAccent:(color)=>({ width:12, height:3, background:color, borderRadius:1, display:"inline-block" }),
  grid:(cols=2,mobile=false)=>({ display:"grid", gridTemplateColumns: mobile ? "1fr" : `repeat(${cols},1fr)`, gap:16 }),
  field:{ display:"flex", flexDirection:"column", gap:5 },
  label:{ fontSize:11, fontWeight:600, color:C.gris, letterSpacing:"0.04em" },
  labelRequired:{ color:C.rose, marginLeft:2 },
  input:{ border:`1px solid ${C.border}`, borderRadius:3, padding:"8px 12px", fontSize:13, color:C.noir, background:C.blanc, outline:"none", fontFamily:"'Poppins',sans-serif", transition:"border-color 0.15s", width:"100%", boxSizing:"border-box" },
  inputCalc:{ border:`1px solid ${C.border}`, borderRadius:3, padding:"8px 12px", fontSize:13, background:"#F2F0ED", color:C.gris, fontFamily:"'Poppins',sans-serif", cursor:"not-allowed" },
  inputHint:{ fontSize:10, color:C.gris, marginTop:2 },
  calcBadge:{ display:"inline-flex", alignItems:"center", gap:4, fontSize:10, fontWeight:600, color:C.bleu, background:"#DBEAFE", padding:"2px 8px", borderRadius:20, letterSpacing:"0.04em" },
  infoBox:{ background:C.blanc, border:`1px solid ${C.border}`, borderLeft:`4px solid ${C.or}`, padding:"16px 20px", borderRadius:"0 4px 4px 0", fontSize:13, color:C.brun, marginBottom:24 },
  warnBox:{ background:"#FEF3C7", border:`1px solid #FCD34D`, borderLeft:`4px solid #F59E0B`, padding:"14px 18px", borderRadius:"0 4px 4px 0", fontSize:12, color:"#78350F", marginBottom:20 },
  summaryCard:{ background:C.blanc, border:`1px solid ${C.border}`, borderRadius:4, padding:"20px 24px", display:"flex", flexDirection:"column", gap:4 },
  summaryLabel:{ fontSize:10, fontWeight:700, letterSpacing:"0.1em", textTransform:"uppercase", color:C.gris },
  summaryValue:{ fontSize:20, fontWeight:700, color:C.noir },
  summaryValueSmall:{ fontSize:13, fontWeight:500, color:C.gris },
  tag:(color)=>({ display:"inline-block", padding:"2px 10px", borderRadius:20, fontSize:10, fontWeight:600, letterSpacing:"0.04em", background:`${color}18`, color:color, border:`1px solid ${color}40` }),
  table:{ width:"100%", borderCollapse:"collapse", fontSize:13, marginBottom:8 },
  thead:{ background:C.noir, color:C.blanc },
  th:{ padding:"9px 14px", textAlign:"left", fontSize:11, fontWeight:700, letterSpacing:"0.06em", textTransform:"uppercase", color:C.blanc, whiteSpace:"nowrap" },
  thRight:{ padding:"9px 14px", textAlign:"right", fontSize:11, fontWeight:700, letterSpacing:"0.06em", textTransform:"uppercase", color:C.blanc, whiteSpace:"nowrap" },
  td:{ padding:"9px 14px", borderBottom:`1px solid ${C.border}`, color:C.brun, verticalAlign:"middle" },
  tdRight:{ padding:"9px 14px", borderBottom:`1px solid ${C.border}`, color:C.brun, textAlign:"right", verticalAlign:"middle" },
  tdLabel:{ padding:"9px 14px", borderBottom:`1px solid ${C.border}`, fontWeight:600, color:C.noir, verticalAlign:"middle" },
  tdSub:{ padding:"7px 14px 7px 28px", borderBottom:`1px solid ${C.border}`, color:C.gris, fontSize:12, verticalAlign:"middle" },
  tdSubRight:{ padding:"7px 14px 7px 28px", borderBottom:`1px solid ${C.border}`, color:C.gris, fontSize:12, textAlign:"right", verticalAlign:"middle" },
  tdTotal:{ padding:"10px 14px", borderBottom:`2px solid ${C.border}`, fontWeight:700, color:C.noir, background:C.fond, verticalAlign:"middle" },
  tdTotalRight:{ padding:"10px 14px", borderBottom:`2px solid ${C.border}`, fontWeight:700, color:C.noir, background:C.fond, textAlign:"right", verticalAlign:"middle" },
  tdYear0:{ padding:"9px 14px", borderBottom:`1px solid ${C.border}`, background:`${C.rose}08`, color:C.brun, verticalAlign:"middle" },
  tdYear0Right:{ padding:"9px 14px", borderBottom:`1px solid ${C.border}`, background:`${C.rose}08`, color:C.brun, textAlign:"right", verticalAlign:"middle" },
  // ── Système de boutons unifié — UX Référentiel §4 (audit v1.1) ─────────────
  // Source unique de vérité pour BtnPrimary/BtnSecondary/BtnDanger/IBtn.
  // Chaque composant accepte un prop style pour les variations de mise en page
  // légitimes (width:100%, textAlign...) sans dupliquer la couleur/le poids.
  btnPrimary:{ display:"inline-flex", alignItems:"center", justifyContent:"center", gap:6, background:C.rose, color:C.blanc, border:"none", borderRadius:3, padding:"8px 18px", fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"'Poppins',sans-serif", transition:"opacity 0.12s" },
  btnSecondary:{ display:"inline-flex", alignItems:"center", justifyContent:"center", gap:6, background:"transparent", color:C.brun, border:`1px solid ${C.border}`, borderRadius:3, padding:"7px 16px", fontSize:13, fontWeight:500, cursor:"pointer", fontFamily:"'Poppins',sans-serif", transition:"background 0.12s" },
  btnDanger:{ display:"inline-flex", alignItems:"center", justifyContent:"center", gap:6, background:"#FF194908", color:C.rose, border:"1px solid #FF194944", borderRadius:3, padding:"7px 16px", fontSize:13, fontWeight:600, cursor:"pointer", fontFamily:"'Poppins',sans-serif", transition:"background 0.12s" },
  btnIcon:{ display:"inline-flex", alignItems:"center", justifyContent:"center", background:"transparent", color:C.gris, border:"none", borderRadius:3, padding:"5px 6px", cursor:"pointer", fontFamily:"'Poppins',sans-serif" },
};

// ─── HELPERS ─────────────────────────────────────────────────────────────────
const fmt = {
  eur:(v)=>(v===null||v===undefined||isNaN(v))?"—":new Intl.NumberFormat("fr-FR",{style:"currency",currency:"EUR",maximumFractionDigits:0}).format(v),
  pct:(v,dec=2)=>isNaN(v)||v===null?"—":`${(v*100).toFixed(dec)} %`,
  num:(v)=>isNaN(v)?"—":new Intl.NumberFormat("fr-FR").format(Math.round(v)),
  signed:(v)=>{
    if(v===null||v===undefined||isNaN(v)) return "—";
    const abs=Math.abs(v);
    const s=new Intl.NumberFormat("fr-FR",{style:"currency",currency:"EUR",maximumFractionDigits:0}).format(abs);
    return v<0?`(${s})`:s;
  },
  color:(v,zero="noir")=>v>0?C.vert:v<0?C.rose:C[zero],
};
// Sprint 28 — variante d'AFFICHAGE de fmt.eur pour le tableau dense du Détail comptable : même nombre, même arrondi, même signe ; seul le symbole « € »
// est retiré de la cellule (l'unité est annoncée au-dessus du tableau : « Montants en euros »).
const eurSansSymbole = (v)=>fmt.eur(v).replace(/[\u00A0\u202F ]?€/g,"");
// parseNum() — déplacé vers src/engine/parseNum.js (R-002.L), importé en tête de fichier.

// ─── INTERNATIONALISATION (i18n) — Standard v1.1 ────────────────────────────
// Infrastructure de base (phase 1/N). Voir handoff Internationalisation (i18n)
// Standard §2. STRINGS démarre volontairement minimal — chaque future
// micro-tâche de migration (modale par modale) y ajoute ses propres clés,
// toujours fr + en créés simultanément, jamais l'un sans l'autre.
const STRINGS = {
  "settings.language_label": { fr:"Langue", en:"Language" },
  "settings.language_fr":    { fr:"🇫🇷 Français", en:"🇫🇷 French" },
  "settings.language_en":    { fr:"🇬🇧 Anglais", en:"🇬🇧 English" },

  // common.* — mots réutilisés dans plusieurs composants
  "common.close":    { fr:"Fermer", en:"Close" },
  "common.cancel":   { fr:"Annuler", en:"Cancel" },
  "common.retry":    { fr:"Réessayer", en:"Retry" },
  "common.selected": { fr:"✓ Sélectionné", en:"✓ Selected" },

  // newanalyse.* — ModalNouvelleAnalyse (migration i18n phase 2/N)
  "newanalyse.eyebrow":              { fr:"NOUVELLE ANALYSE", en:"NEW ANALYSIS" },
  "newanalyse.title":                { fr:"Créer une analyse", en:"Create an analysis" },
  "newanalyse.subtitle":             { fr:"Analyse rétrospective sur comptabilité réelle", en:"Retrospective analysis based on actual accounting" },
  "newanalyse.mode_analyse_label":   { fr:"Analyse", en:"Analysis" },
  "newanalyse.mode_analyse_desc":    { fr:"Données réelles de comptabilité", en:"Actual accounting data" },
  "newanalyse.mode_simulation_label":{ fr:"Simulation", en:"Simulation" },
  "newanalyse.mode_simulation_desc": { fr:"Projections sur hypothèses paramétrables", en:"Projections based on adjustable assumptions" },
  "newanalyse.prefill_title":        { fr:"Pré-remplissage automatique", en:"Automatic pre-fill" },
  "newanalyse.prefill_before":       { fr:"— les hypothèses seront initialisées depuis les données réelles de", en:"— assumptions will be initialised from the actual data of" },
  "newanalyse.prefill_after":        { fr:"(loyer moyen, ratio charges, CRD final…).", en:"(average rent, expense ratio, final outstanding loan balance…)." },
  "newanalyse.label_nom":            { fr:"Nom de l'analyse", en:"Analysis name" },
  "newanalyse.placeholder_nom":      { fr:"Ex: T1 Toulouse Rangueil 2018", en:"E.g. T1 Toulouse Rangueil 2018" },
  "newanalyse.hint_nom":             { fr:"Ce nom identifie l'analyse dans votre tableau de bord", en:"This name identifies the analysis in your dashboard" },
  "newanalyse.label_type":           { fr:"Type de bien", en:"Property type" },
  "newanalyse.label_annee_achat":    { fr:"Année d'achat", en:"Purchase year" },
  "newanalyse.hint_annee_achat":     { fr:"An. 0 — date des actes notariés", en:"Yr. 0 — date of the notarial deed" },
  "newanalyse.label_annee_exploit":  { fr:"Année de mise en exploitation", en:"First year of operation" },
  "newanalyse.hint_annee_exploit":   { fr:"An. 1 — première année de location (≥ année d'achat)", en:"Yr. 1 — first year of rental (≥ purchase year)" },
  "newanalyse.cta_create":           { fr:"Créer l'analyse →", en:"Create analysis →" },

  // profil.* — ModalMonProfil (migration i18n phase 3/N)
  "profil.eyebrow":          { fr:"MON PROFIL", en:"MY PROFILE" },
  "profil.title":            { fr:"Identité personnelle", en:"Personal identity" },
  "profil.fallback_prenom":  { fr:"Prénom", en:"First name" },
  "profil.fallback_nom":     { fr:"Nom", en:"Last name" },
  "profil.change_photo":     { fr:"Changer la photo", en:"Change photo" },
  "profil.placeholder_prenom":{ fr:"Jean", en:"John" },
  "profil.placeholder_nom":  { fr:"Dupont", en:"Smith" },
  "profil.label_email":      { fr:"Email", en:"Email" },
  "profil.placeholder_email":{ fr:"jean.dupont@email.com", en:"john.smith@email.com" },
  "profil.saved":            { fr:"✓ Enregistré", en:"✓ Saved" },
  "profil.save":             { fr:"Enregistrer", en:"Save" },
  "profil.plan_label":       { fr:"Plan", en:"Plan" },
  "profil.couleur_label":    { fr:"Couleur d'identité", en:"Identity colour" },
  "profil.icone_label":      { fr:"Icône d'identité", en:"Identity icon" },

  // settings.* — ParametresContent + TabParametres (migration i18n phase 4/N)
  "settings.app_settings_label": { fr:"Paramètres de l'application", en:"Application settings" },
  "settings.stat_biens":          { fr:"Biens analysés", en:"Properties analysed" },
  "settings.stat_annees":         { fr:"Années saisies", en:"Years entered" },
  "settings.stat_storage":        { fr:"Taille stockage", en:"Storage size" },
  "settings.stat_version":        { fr:"Version app", en:"App version" },
  "settings.import_error":        { fr:"Fichier invalide — le fichier doit être un export Return (.json).", en:"Invalid file — the file must be a Return export (.json)." },
  "settings.relaunch_tour":       { fr:"Revoir l'introduction", en:"Replay the introduction" },
  "settings.export_all":          { fr:"Exporter toutes mes données", en:"Export all my data" },
  "settings.import_file":         { fr:"Importer un fichier Return", en:"Import a Return file" },
  "settings.changelog_toggle":    { fr:"Historique des versions", en:"Version history" },
  "settings.reset_all":           { fr:"Réinitialiser toutes les données", en:"Reset all data" },
  "settings.reset_confirm_text":  { fr:"Supprimer TOUTES les données ? Cette action est irréversible.", en:"Delete ALL data? This action is irreversible." },
  "settings.reset_confirm_yes":   { fr:"Oui, tout supprimer", en:"Yes, delete everything" },
  "settings.tab_eyebrow":         { fr:"SYSTÈME", en:"SYSTEM" },
  "settings.tab_heading":         { fr:"Paramètres & données", en:"Settings & data" },
  "settings.tab_sub":             { fr:"Configuration de l'application, export/import et réinitialisation — distinct de votre identité personnelle (voir l'avatar en bas de la sidebar).", en:"Application configuration, export/import and reset — distinct from your personal identity (see the avatar at the bottom of the sidebar)." },

  // nav.* — SidebarSystemGroup (migration i18n phase 5/N). "Feedback" volontairement
  // absent d'ici — jamais traduit, voir Tab Feedback Standard §2.
  "nav.guide":      { fr:"Guide", en:"Guide" },
  "sidebar.collapse": { fr:"Réduire le menu", en:"Collapse menu" },
  "sidebar.expand":   { fr:"Déployer le menu", en:"Expand menu" },
  "nav.parametres": { fr:"Paramètres", en:"Settings" },
  "nav.indicateurs":    { fr:"Indicateurs financiers", en:"Financial indicators" },
  // Sprint 34 — nouvel onglet de résultats « Synthèse » (distinct de « Synthèse IA » / « AI Summary », id de navigation `synthese`).
  "nav.synthese_resultats": { fr:"Synthèse", en:"Summary" },
  // Sprint 40 — l'onglet Synthèse présente un tableau unique : enrichissement net généré par l'investissement (CAF cumulée + plus-value latente cumulée − impôt de revente).
  "sr.page_title":   { fr:"RÉSULTATS · SYNTHÈSE", en:"RESULTS · SUMMARY" },
  "sr.page_heading": { fr:"Enrichissement net de l'investissement", en:"Net wealth generated by the investment" },
  "sr.page_sub":     { fr:"Richesse réellement générée par l'investissement sur toute sa durée, après impôt lié à la revente.", en:"Wealth actually generated by the investment over its whole duration, after resale tax." },
  "sr.table_aria":   { fr:"Enrichissement net généré par l'investissement", en:"Net wealth generated by the investment" },
  "sr.col_ligne":    { fr:"Ligne", en:"Line" },
  "sr.col_montant":  { fr:"Montant", en:"Amount" },
  "sr.row_caf":      { fr:"CAF cumulée", en:"Cumulative CAF" },
  "sr.row_pv":       { fr:"Plus-value latente cumulée", en:"Cumulative unrealized capital gain" },
  "sr.row_brut":     { fr:"Enrichissement brut cumulé", en:"Cumulative gross wealth generated" },
  "sr.row_impot":    { fr:"Impôt lié à la revente", en:"Resale tax" },
  "sr.row_net":      { fr:"Enrichissement net généré", en:"Net wealth generated" },
  "sr.horizon":      { fr:"Valeurs à fin {annee} (An.{n}), horizon de l'étude.", en:"Values at end of {annee} (Yr.{n}), study horizon." },
  "sr.empty_title":  { fr:"Aucune donnée à synthétiser", en:"No data to summarise" },
  "sr.empty_text_before": { fr:"Renseignez le prix d'achat et le financement dans l'onglet", en:"Enter the purchase price and financing in the" },
  "sr.empty_text_after":  { fr:", puis les hypothèses de l'étude, pour afficher l'enrichissement net généré.", en:"tab, then the study assumptions, to display the net wealth generated." },
  "nav.hypotheses_sim": { fr:"Hypothèses sim.", en:"Sim. assumptions" },

  // tour.* — TourOnboarding (migration i18n phase 6/N)
  "tour.step.welcome.titre":       { fr:"Bienvenue dans Return by YourStone", en:"Welcome to Return by YourStone" },
  "tour.step.welcome.sous_titre":  { fr:"L'analyse de rentabilité pour vos SCI à l'IS", en:"Profitability analysis for your corporate-tax property companies (SCI à l'IS)" },
  "tour.step.welcome.desc":        { fr:"Return calcule cash-flow, IS théorique, VAN et TRI d'un bien détenu en SCI soumise à l'impôt sur les sociétés — sur toute la durée de détention.", en:"Return calculates cash flow, theoretical corporate tax, NPV and IRR for a property held through an SCI subject to corporate tax — over the entire holding period." },
  "tour.step.concepts.titre":      { fr:"Trois axes à renseigner", en:"Three areas to fill in" },
  "tour.step.concepts.sous_titre": { fr:"Bien, régime fiscal, hypothèses", en:"Property, tax regime, assumptions" },
  "tour.step.concepts.desc":       { fr:"Les caractéristiques du bien et du financement, la durée d'amortissement comptable, puis vos hypothèses de projection (actualisation, revalorisation) — dans cet ordre.", en:"The property and financing details, the accounting depreciation period, then your projection assumptions (discount rate, appreciation rate) — in that order." },
  "tour.step.workflow.titre":      { fr:"Le flux de travail", en:"The workflow" },
  "tour.step.workflow.sous_titre": { fr:"4 étapes jusqu'aux premiers résultats", en:"4 steps to your first results" },
  "tour.step.ready.titre":         { fr:"Vous êtes prêt !", en:"You're all set!" },
  "tour.step.ready.sous_titre":    { fr:"Commencez par votre bien", en:"Start with your property" },
  "tour.step.ready.desc":          { fr:"Renseignez le bien, son financement, puis ajoutez votre première année comptable — Performance, Flux et Plus-value se calculent automatiquement.", en:"Enter the property and its financing, then add your first accounting year — Performance, Cash flow and Capital gain are calculated automatically." },
  "tour.workflow_step1_titre": { fr:"Bien & Financement", en:"Property & Financing" },
  "tour.workflow_step1_desc":  { fr:"Prix, surface, prêts.", en:"Price, floor area, loans." },
  "tour.workflow_step2_titre": { fr:"Régime Fiscal", en:"Tax regime" },
  "tour.workflow_step2_desc":  { fr:"Durée d'amortissement.", en:"Depreciation period." },
  "tour.workflow_step3_titre": { fr:"Hypothèses", en:"Assumptions" },
  "tour.workflow_step3_desc":  { fr:"Actualisation, revalorisation.", en:"Discount rate, appreciation." },
  "tour.workflow_step4_titre": { fr:"Comptabilité", en:"Accounting" },
  "tour.workflow_step4_desc":  { fr:"Première année saisie → résultats.", en:"First year entered → results." },
  "tour.next":  { fr:"Suivant →", en:"Next →" },
  "tour.start": { fr:"Commencer →", en:"Get started →" },
  "tour.skip":  { fr:"Passer l'introduction", en:"Skip the introduction" },

  // checklist.* — ActivationChecklistCard / ONBOARDING_STEPS (migration i18n phase 7/N)
  "checklist.step.bien.titre":         { fr:"Renseignez votre bien", en:"Enter your property" },
  "checklist.step.bien.desc":          { fr:"Commencez par saisir les caractéristiques de votre bien et les paramètres de financement dans l'onglet Bien & Financement.", en:"Start by entering your property's details and financing parameters in the Property & Financing tab." },
  "checklist.step.fiscal.titre":       { fr:"Configurez le régime fiscal", en:"Set up the tax regime" },
  "checklist.step.fiscal.desc":        { fr:"Renseignez la durée d'amortissement dans l'onglet Régime Fiscal pour que Return calcule votre dotation annuelle théorique.", en:"Enter the depreciation period in the Tax Regime tab so Return can calculate your theoretical annual depreciation allowance." },
  "checklist.step.hypotheses.titre":   { fr:"Définissez vos hypothèses", en:"Define your assumptions" },
  "checklist.step.hypotheses.desc":    { fr:"Paramétrez le taux d'actualisation (VAN) et le taux de revalorisation du bien dans l'onglet Hypothèses.", en:"Set the discount rate (NPV) and the property appreciation rate in the Assumptions tab." },
  "checklist.step.comptabilite.titre": { fr:"Saisissez vos données annuelles", en:"Enter your annual data" },
  "checklist.step.comptabilite.desc":  { fr:"Ajoutez une année via la barre de navigation et saisissez loyers, charges, intérêts, capital remboursé et IS pour chaque année.", en:"Add a year via the navigation bar and enter rent, expenses, interest, principal repaid and corporate tax for each year." },
  "checklist.done_label":     { fr:"Configuration terminée", en:"Setup complete" },
  "checklist.title":          { fr:"Démarrage guidé", en:"Guided setup" },
  "checklist.steps_completed":{ fr:"étapes complétées", en:"steps completed" },
  "checklist.collapse_title": { fr:"Réduire — reste consultable", en:"Collapse — still available" },
  "checklist.collapse":       { fr:"Réduire", en:"Collapse" },
  "checklist.step_label":     { fr:"Étape", en:"Step" },
  "checklist.next_badge":     { fr:"Suivant", en:"Next" },

  // guide.* — TabGuide / GuideSection / GUIDE_TOC (migration i18n phase 8/N)
  "guide.tab_heading": { fr:"Guide d'utilisation", en:"User guide" },
  "guide.tab_sub":     { fr:"Comment Return analyse la rentabilité d'un bien détenu en SCI à l'IS, étape par étape.", en:"How Return analyses the profitability of a property held through a corporate-tax property company (SCI à l'IS), step by step." },
  "guide.cta_text":    { fr:"Revoir la présentation initiale de Return — 4 étapes, moins d'une minute.", en:"Replay Return's initial walkthrough — 4 steps, under a minute." },
  "guide.progress_note_before": { fr:"Le suivi de votre progression (", en:"Your progress tracker (" },
  "guide.progress_note_after":  { fr:") reste visible en carte flottante sur les écrans de saisie tant qu'il n'est pas terminé.", en:") stays visible as a floating card on the entry screens until it's complete." },

  "guide.section.bien":         { fr:"Bien & Financement", en:"Property & Financing" },
  "guide.section.fiscal":       { fr:"Régime Fiscal", en:"Tax Regime" },
  "guide.section.hypotheses":   { fr:"Hypothèses", en:"Assumptions" },
  "guide.section.comptabilite": { fr:"Comptabilité", en:"Accounting" },
  "guide.section.perf":         { fr:"Performance", en:"Performance" },
  "guide.section.flux":         { fr:"Flux de trésorerie", en:"Cash flow" },
  "guide.section.plusvalue":    { fr:"Plus-value", en:"Capital gain" },
  "guide.section.graphiques":   { fr:"Graphiques", en:"Charts" },
  "guide.section.synthese":     { fr:"Synthèse IA", en:"AI Summary" },
  "guide.section.glossaire":    { fr:"Glossaire", en:"Glossary" },
  "guide.section.donnees":      { fr:"Mes données", en:"My data" },

  "guide.bien.p1": { fr:"C'est le point de départ de toute analyse : identité du bien, coût d'acquisition et financement.", en:"This is the starting point of every analysis: the property's identity, acquisition cost and financing." },
  "guide.bien.step1_titre": { fr:"Identité", en:"Identity" },
  "guide.bien.step1_desc":  { fr:"Nom, type de bien, surface — sert à retrouver l'analyse depuis le Portefeuille.", en:"Name, property type, floor area — used to find the analysis again from the Portfolio." },
  "guide.bien.step2_titre": { fr:"Acquisition", en:"Acquisition" },
  "guide.bien.step2_desc":  { fr:"Prix d'achat (FAI), frais de notaire, travaux à l'acquisition — additionnés pour former le coût d'acquisition. Frais d'agence et mobilier, déjà compris dans le prix FAI, sont informatifs.", en:"Purchase price (FAI), notary fees, acquisition works — added together to form the acquisition cost. Agency fees and furniture, already included in the FAI price, are indicative." },
  "guide.bien.step3_titre": { fr:"Financement", en:"Financing" },
  "guide.bien.step3_desc":  { fr:"Un ou plusieurs prêts, chacun avec son taux, sa durée et son ADI éventuelle.", en:"One or several loans, each with its own rate, term and optional death/disability insurance (ADI)." },
  "guide.bien.p2_before": { fr:"Tant que le nom, le prix et l'année d'achat ne sont pas renseignés, la checklist «", en:"Until the name, price and purchase year are filled in, the «" },
  "guide.bien.p2_after":  { fr:"» considère cette étape comme non complétée.", en:"» checklist considers this step incomplete." },

  "guide.fiscal.p1": { fr:"Une SCI à l'IS amortit le bien comptablement — c'est cette durée qui détermine la dotation annuelle théorique.", en:"An SCI subject to corporate tax depreciates the property for accounting purposes — this period determines the theoretical annual depreciation allowance." },
  "guide.fiscal.step1_titre": { fr:"Durée d'amortissement", en:"Depreciation period" },
  "guide.fiscal.step1_desc":  { fr:"Renseignée en années — Return calcule la dotation théorique correspondante.", en:"Entered in years — Return calculates the corresponding theoretical allowance." },
  "guide.fiscal.p2": { fr:"Cette dotation vient ensuite réduire le résultat imposable dans le calcul de l'IS, onglet Comptabilité.", en:"This allowance then reduces the taxable result in the corporate tax calculation, Accounting tab." },

  "guide.hypotheses.p1": { fr:"Deux taux de projection, utilisés dans les calculs de VAN et de plus-value à la revente.", en:"Two projection rates, used in the NPV and resale capital gain calculations." },
  "guide.hypotheses.step1_titre": { fr:"Taux d'actualisation", en:"Discount rate" },
  "guide.hypotheses.step1_desc":  { fr:"Utilisé pour calculer la Valeur Actuelle Nette (VAN) des flux futurs.", en:"Used to calculate the Net Present Value (NPV) of future cash flows." },
  "guide.hypotheses.step2_titre": { fr:"Taux de revalorisation", en:"Appreciation rate" },
  "guide.hypotheses.step2_desc":  { fr:"Projection annuelle de la valeur du bien, utilisée pour la Plus-value.", en:"Annual projection of the property's value, used for the Capital gain." },

  "guide.compta.p1": { fr:"La saisie année par année — c'est elle qui alimente tous les résultats (Performance, Flux, Plus-value, Synthèse IA).", en:"Year-by-year entry — this is what feeds all the results (Performance, Cash flow, Capital gain, AI Summary)." },
  "guide.compta.step1_titre": { fr:"Ajouter une année", en:"Add a year" },
  "guide.compta.step1_desc":  { fr:"Depuis la barre de navigation en haut de l'écran, bouton + Année.", en:"From the navigation bar at the top of the screen, + Year button." },
  "guide.compta.step2_titre": { fr:"Saisir les montants", en:"Enter the amounts" },
  "guide.compta.step2_desc":  { fr:"Loyers perçus, charges, intérêts d'emprunt, capital remboursé, IS payé.", en:"Rent received, expenses, loan interest, principal repaid, corporate tax paid." },
  "guide.compta.p2": { fr:"La première année saisie est l'événement qui déclenche les premiers résultats réels.", en:"The first year entered is the event that triggers the first real results." },

  "guide.perf.p1": { fr:"Les indicateurs clés de rentabilité, calculés automatiquement dès qu'une année existe.", en:"The key profitability indicators, calculated automatically as soon as a year exists." },
  "guide.flux.p1": { fr:"Vue année par année du cash-flow réel — utile pour repérer une année où les charges dépassent les loyers.", en:"Year-by-year view of the actual cash flow — useful for spotting a year where expenses exceed rent." },
  "guide.plusvalue.p1": { fr:"Simule une revente à une année donnée, avec l'IS sur plus-value propre à une SCI à l'IS (base amortie, pas d'abattement pour durée de détention).", en:"Simulates a resale in a given year, with the capital gains corporate tax specific to an SCI subject to corporate tax (depreciated basis, no holding-period allowance)." },
  "guide.graphiques.p1": { fr:"Représentation visuelle de l'évolution du CRD, du cash-flow cumulé et de la valeur du bien sur la durée de détention.", en:"Visual representation of the outstanding loan balance, cumulative cash flow and property value over the holding period." },
  "guide.synthese.p1": { fr:"Une note structurée (atouts, vigilances, recommandations, note /10) générée à partir des données de l'étude active — données réelles saisies en Rétrospectif, hypothèses (estimations) en Projection — jamais traduite ni réécrite selon la langue de l'interface.", en:"A structured note (strengths, points of caution, recommendations, a score out of 10) generated from the active study's data — actual data entered in Retrospective mode, assumptions (estimates) in Projection mode — never translated or rewritten based on the interface language." },
  "guide.glossaire.p1": { fr:"Définitions, formules et seuils de lecture pour chaque indicateur financier — accessible avec recherche depuis son propre onglet.", en:"Definitions, formulas and reading thresholds for each financial indicator — searchable from its own tab." },
  "guide.donnees.p1": { fr:"Toutes vos données restent dans ce navigateur — l'onglet Paramètres permet de les exporter, les importer, ou tout réinitialiser.", en:"All your data stays in this browser — the Settings tab lets you export it, import it, or reset everything." },

  // tabbien.* — TabBien, onglet Bien & Financement (migration i18n phase 9/N)
  "tabbien.page_title":      { fr:"SAISIE · DONNÉES FIXES", en:"ENTRY · FIXED DATA" },
  "tabbien.page_sub_before": { fr:"Caractéristiques du bien et paramètres du financement. Le régime fiscal et les règles d'amortissement sont gérés dans l'onglet", en:"Property characteristics and financing parameters. The tax regime and depreciation rules are managed in the" },
  "tabbien.page_sub_after":  { fr:".", en:" tab." },
  "tabbien.section_identite":    { fr:"Identité du bien", en:"Property identity" },
  "tabbien.label_nom":           { fr:"Nom du bien", en:"Property name" },
  "tabbien.label_adresse":       { fr:"Adresse", en:"Address" },
  "tabbien.label_surface":       { fr:"Surface (m²)", en:"Floor area (m²)" },
  "tabbien.err_annee_exploit":   { fr:"L'année de mise en exploitation doit être postérieure ou égale à l'année d'achat", en:"The first year of operation must be later than or equal to the purchase year" },
  "tabbien.section_acquisition": { fr:"Acquisition", en:"Acquisition" },
  "tabbien.label_prix_achat":    { fr:"Prix d'achat (FAI)", en:"Purchase price (all fees included – FAI)" },
  "tabbien.label_frais_notaire": { fr:"Frais de notaire", en:"Notary fees" },
  "tabbien.hint_frais_notaire":  { fr:"~7-8% du prix d'achat", en:"~7-8% of the purchase price" },
  "tabbien.label_travaux":       { fr:"Travaux à l'acquisition", en:"Renovation works at acquisition" },
  "tabbien.hint_travaux":        { fr:"Travaux réalisés avant mise en location", en:"Renovation works completed before the property is rented out" },
  "tabbien.label_cout_total":    { fr:"Coût d'acquisition", en:"Acquisition cost" },
  "tabbien.hint_cout_total":     { fr:"Prix d'achat (FAI) + frais de notaire + travaux à l'acquisition", en:"Purchase price (FAI) + notary fees + renovation works at acquisition" },
  "tabbien.label_valeur_venale": { fr:"Valeur vénale estimée à l'acquisition", en:"Estimated market value at acquisition" },
  "tabbien.hint_valeur_venale":  { fr:"Par défaut = prix d'achat. Saisir si différent (ex: dessous de marché)", en:"Default = purchase price. Enter if different (e.g. below market)" },
  "tabbien.label_ecart":         { fr:"Écart prix / valeur vénale", en:"Price / market value gap" },
  "tabbien.hint_ecart_below":    { fr:"Acquisition en dessous du marché ✓", en:"Acquisition below market ✓" },
  "tabbien.hint_ecart_above":    { fr:"Acquisition au-dessus de la valeur estimée", en:"Acquisition above the estimated value" },
  "tabbien.label_mobilier":      { fr:"Prix du mobilier", en:"Furniture price" },
  "tabbien.hint_mobilier":       { fr:"Information indicative. Le mobilier est considéré comme déjà compris dans le prix d'achat FAI et n'a aucun impact supplémentaire sur les calculs.", en:"Indicative information. Furniture is considered already included in the purchase price (FAI) and has no additional impact on the calculations." },
  "tabbien.placeholder_mobilier":{ fr:"Ex: 3 000", en:"E.g. 3,000" },
  "tabbien.label_prix_hors_mobilier": { fr:"Prix du bien hors mobilier", en:"Property price excluding furniture" },
  "tabbien.hint_prix_hors_mobilier_suffix": { fr:"du prix d'achat", en:"of the purchase price" },
  // Sprint 44 — convention FAI : le prix saisi inclut les frais d'agence et le mobilier ; les deux champs sont INFORMATIFS (aucun impact sur les calculs).
  "tabbien.label_frais_agence":  { fr:"Frais d'agence", en:"Agency fees" },
  "tabbien.hint_frais_agence":   { fr:"Information indicative. Les frais d'agence sont déjà compris dans le prix d'achat FAI et n'ont aucun impact supplémentaire sur les calculs.", en:"Indicative information. Agency fees are already included in the purchase price (FAI) and have no additional impact on the calculations." },
  "tabbien.label_frais_bancaires": { fr:"Frais bancaires", en:"Bank fees" },
  "tabbien.apport_formule":      { fr:"Apport en fonds propres requis = coût d'acquisition + frais bancaires (caution / hypothèque + dossier) − montant total emprunté", en:"Required equity contribution = acquisition cost + bank fees (guarantee / mortgage + application) − total amount borrowed" },
  "tabbien.placeholder_frais_agence": { fr:"Ex: 5 000", en:"E.g. 5,000" },
  "tabbien.label_pct_agence":    { fr:"% frais d'agence", en:"% agency fees" },
  "tabbien.hint_prix_net_vendeur": { fr:"Prix net vendeur estimé :", en:"Estimated net seller price:" },
  "tabbien.section_financement": { fr:"Financement", en:"Financing" },
  "tabbien.badge_prets":         { fr:"prêts", en:"loans" },
  "tabbien.add_loan":            { fr:"+ Ajouter un prêt", en:"+ Add a loan" },
  "tabbien.label_total_emprunte":{ fr:"Montant total emprunté", en:"Total amount borrowed" },
  "tabbien.label_apport":        { fr:"Apport en fonds propres requis", en:"Required equity contribution" },
  "tabbien.apport_placeholder":  { fr:"— (saisir acquisition)", en:"— (enter acquisition details)" },
  "tabbien.label_taux_apport":   { fr:"Taux d'apport", en:"Down payment rate" },
  "tabbien.label_total_interets":{ fr:"Total intérêts", en:"Total interest" },
  "tabbien.warn_before": { fr:"Le total emprunté (", en:"The total borrowed (" },
  "tabbien.warn_middle": { fr:") dépasse le coût total (", en:") exceeds the total cost (" },
  "tabbien.warn_after":  { fr:"). Vérifiez les montants.", en:"). Please check the amounts." },
  // Sprint 41 — Bien & Financement : sous-vues Synthèse / Détail & paramètres (libellés financiers existants inchangés).
  // Sprint 45 — PWA : mise à jour explicite, hors connexion, installation.
  "pwa.update_available": { fr:"Une nouvelle version de Return by YourStone est disponible.", en:"A new version of Return by YourStone is available." },
  "pwa.update_note":      { fr:"Vos études restent enregistrées sur cet appareil.", en:"Your studies stay saved on this device." },
  "pwa.update_action":    { fr:"Mettre à jour", en:"Update" },
  "pwa.update_later":     { fr:"Plus tard", en:"Later" },
  "pwa.offline_ready":    { fr:"Return est prête à fonctionner hors connexion.", en:"Return is ready to work offline." },
  "pwa.offline":          { fr:"Hors connexion — vos études restent enregistrées sur cet appareil. L'analyse par IA nécessite une connexion.", en:"Offline — your studies stay saved on this device. AI analysis requires a connection." },
  "pwa.install":          { fr:"Installer l'application", en:"Install the app" },
  "pwa.install_title":    { fr:"Installer Return by YourStone", en:"Install Return by YourStone" },
  "pwa.install_ios":      { fr:"Sur iPhone et iPad, ouvrez Return dans Safari, touchez le bouton Partager (carré avec une flèche vers le haut), puis « Sur l'écran d'accueil ».", en:"On iPhone and iPad, open Return in Safari, tap the Share button (square with an up arrow), then “Add to Home Screen”." },
  "pwa.install_none":     { fr:"Ce navigateur ne propose pas l'installation directe. Sur ordinateur et Android, utilisez Chrome ou Edge (menu du navigateur › Installer) ; sur iPhone et iPad, utilisez Safari (Partager › Sur l'écran d'accueil).", en:"This browser does not offer direct installation. On desktop and Android, use Chrome or Edge (browser menu › Install); on iPhone and iPad, use Safari (Share › Add to Home Screen)." },
  "pwa.close":            { fr:"Fermer", en:"Close" },
  "synthese.error_offline": { fr:"Hors connexion : l'analyse par IA nécessite une connexion Internet. Vos données ne sont pas affectées.", en:"Offline: AI analysis requires an Internet connection. Your data is not affected." },
  "tabbien.view_group_label":   { fr:"Niveau de lecture de l'onglet Bien & Financement", en:"Property & Financing tab reading level" },
  "tabbien.view_detail":        { fr:"Détail & paramètres", en:"Details & parameters" },
  "tabbien.syn_apport":         { fr:"Apport en fonds propres requis", en:"Required equity contribution" },
  "tabbien.syn_mensualite":     { fr:"Mensualité de crédit, assurance comprise", en:"Monthly loan payment, insurance included" },
  // Sprint 44 — affectation stricte de l'apport (frais bancaires → frais liés à l'acquisition → investissement), source unique engine/apport.js.
  // Sprint 45 — répartition du financement : apport / capital emprunté (besoin de financement = coût d'acquisition + frais bancaires).
  "tabbien.syn_fin_frais":      { fr:"Le besoin de financement inclut {v} de frais bancaires, hors coût d'acquisition : apport + montant emprunté = coût d'acquisition + frais bancaires.", en:"The financing need includes {v} of bank fees, outside the acquisition cost: down payment + amount borrowed = acquisition cost + bank fees." },
  "tabbien.syn_fin_surfinancement": { fr:"Le montant emprunté dépasse le besoin de financement : la répartition en pourcentage n'est pas affichée.", en:"The amount borrowed exceeds the financing need: the percentage split is not shown." },
  "tabbien.syn_affect_title":   { fr:"Affectation de l'apport personnel", en:"Allocation of the personal down payment" },
  "tabbien.syn_affect_sub":     { fr:"Ordre d'affectation : d'abord les frais bancaires, puis les frais liés à l'acquisition, puis l'investissement dans le bien.", en:"Allocation order: bank fees first, then acquisition-related costs, then the investment in the property." },
  "tabbien.syn_affect_bancaires":     { fr:"Apport aux frais bancaires", en:"Down payment applied to bank fees" },
  "tabbien.syn_affect_acquisition":   { fr:"Apport aux frais liés à l'acquisition", en:"Down payment applied to acquisition-related costs" },
  "tabbien.syn_affect_acquisition_sub": { fr:"frais de notaire + travaux à l'acquisition", en:"notary fees + acquisition works" },
  "tabbien.syn_affect_investissement":{ fr:"Apport à l'investissement (prix d'achat FAI)", en:"Down payment applied to the investment (purchase price, FAI)" },
  "tabbien.syn_affect_total":   { fr:"Total de l'apport personnel affecté", en:"Total personal down payment allocated" },
  "tabbien.syn_affect_non_affecte": { fr:"Apport non affecté", en:"Unallocated down payment" },
  "tabbien.syn_affect_sur":     { fr:"sur {v}", en:"out of {v}" },
  "tabbien.syn_lecture_title":  { fr:"Lecture de l'opération", en:"Reading the transaction" },
  // Sprint 44 : vocabulaire aligné sur les libellés validés (coût d'acquisition, montant total emprunté, apport en fonds propres requis, assurance comprise).
  "tabbien.syn_lecture_cout":   { fr:"Le coût d'acquisition est de {v}.", en:"The acquisition cost is {v}." },
  "tabbien.syn_lecture_emprunt":{ fr:"Le montant total emprunté est de {v}.", en:"The total amount borrowed is {v}." },
  "tabbien.syn_lecture_apport": { fr:"L'apport en fonds propres requis est de {v}.", en:"The required equity contribution is {v}." },
  "tabbien.syn_lecture_mens":   { fr:"La mensualité de crédit, assurance comprise, est de {v} par mois.", en:"The monthly loan payment, insurance included, is {v} per month." },
  "tabbien.syn_lecture_vide":   { fr:"Renseignez le coût d'acquisition et au moins un prêt dans « Détail & paramètres » pour afficher la lecture de l'opération.", en:"Enter the acquisition cost and at least one loan in “Details & parameters” to display the transaction reading." },
  "tabbien.syn_cta":            { fr:"Modifier dans Détail & paramètres →", en:"Edit in Details & parameters →" },
  "tabbien.section_indicateurs_fin": { fr:"Indicateurs calculés du financement", en:"Calculated financing indicators" },
  "tabbien.section_recap": { fr:"Récapitulatif de l'opération", en:"Transaction summary" },
  "tabbien.recap_cout_total": { fr:"Coût d'acquisition", en:"Acquisition cost" },
  "tabbien.recap_apport":     { fr:"Apport en fonds propres requis", en:"Required equity contribution" },
  // Sprint 32 — décomposition de l'apport en mode Projection (An.0) : charges d'exploitation, résultat financier, investissement restant.
  "tabbien.label_charges_exploitation": { fr:"Apport à l'exploitation – Frais de l'opération", en:"Operating contribution – Transaction costs" },
  "tabbien.hint_charges_exploitation":  { fr:"Frais de notaire + travaux à l'acquisition (hors prix d'achat FAI)", en:"Notary fees + acquisition works (excluding the purchase price, FAI)" },
  "tabbien.recap_charges_exploitation": { fr:"Apport à l'exploitation – Frais de l'opération", en:"Operating contribution – Transaction costs" },
  "tabbien.recap_resultat_financier":   { fr:"Résultat financier (frais bancaires)", en:"Financial result (bank fees)" },
  "tabbien.recap_investissement":       { fr:"Apport à l'investissement – Financement du bien", en:"Investment contribution – Property financing" },
  "tabbien.recap_decomposition":        { fr:"Apport personnel = apport à l'exploitation (frais de l'opération) + frais bancaires + apport à l'investissement (financement du bien)", en:"Personal down payment = operating contribution (transaction costs) + bank fees + investment contribution (property financing)" },
  "tabbien.recap_decomposition_retro":  { fr:"Apport à l'investissement = apport personnel − frais de notaire − travaux à l'acquisition − frais bancaires (part de l'apport non absorbée par l'exploitation An.0 en Rétrospectif)", en:"Investment contribution = personal down payment − notary fees − acquisition works − bank fees (share of the down payment not absorbed by Year 0 operations in Retrospective mode)" },

  // pret.* — PretCard, sous-composant de TabBien (migration i18n phase 9/N)
  "pret.badge_pret":       { fr:"PRÊT", en:"LOAN" },
  "pret.placeholder_label":{ fr:"Prêt", en:"Loan" },
  "pret.remove":           { fr:"Supprimer", en:"Remove" },
  "pret.label_montant":    { fr:"Montant emprunté", en:"Amount borrowed" },
  "pret.label_duree":      { fr:"Durée", en:"Term" },
  "pret.suffix_ans":       { fr:"ans", en:"years" },
  "pret.label_taux":       { fr:"Taux d'intérêt annuel", en:"Annual interest rate" },
  "pret.hint_taux":        { fr:"Taux nominal", en:"Nominal rate" },
  "pret.label_adi":        { fr:"Taux d'assurance emprunteur", en:"Borrower insurance rate" },
  "pret.hint_adi":         { fr:"% du capital restant dû en début d'année", en:"% of outstanding capital at the start of each year" },
  "pret.label_caution":    { fr:"Frais de caution / hypothèque", en:"Guarantee / mortgage fees" },
  "pret.hint_an0":         { fr:"An. 0", en:"Yr. 0" },
  "pret.label_dossier":    { fr:"Frais de dossier bancaire", en:"Bank application fees" },
  "pret.section_indicateurs": { fr:"Indicateurs calculés", en:"Calculated indicators" },
  "pret.label_mensualite":     { fr:"Mensualité hors ADI", en:"Monthly payment excl. ADI" },
  "pret.suffix_mois":          { fr:"/mois", en:"/month" },
  "pret.label_mensualite_adi": { fr:"Mensualité de crédit, assurance comprise", en:"Monthly loan payment, insurance included" },
  "pret.hint_mensualite_adi":  { fr:"Mensualité + ADI mensuelle", en:"Monthly payment + monthly ADI" },
  "pret.label_frais_bancaires":{ fr:"Total frais bancaires", en:"Total bank fees" },
  "pret.hint_frais_bancaires": { fr:"Caution + dossier", en:"Guarantee + application" },
  "pret.label_cout_hors_adi":  { fr:"Coût total hors assurance", en:"Total cost excl. insurance" },
  "pret.hint_interets_sur":    { fr:"Intérêts sur", en:"Interest over" },
  "pret.label_cout_avec_adi":  { fr:"Coût total assurance incluse", en:"Total cost incl. insurance" },
  "pret.hint_interets_adi_sur":{ fr:"Intérêts + ADI sur", en:"Interest + ADI over" },
  // TEG (Taux Effectif Global) volontairement identique fr/en — terme juridique français
  // du crédit à la consommation, même décision que les types de bien / CAF / TRI.
  "pret.label_teg":       { fr:"Taux effectif estimé du financement", en:"Estimated effective rate of the financing" },
  "pret.calc_badge":      { fr:"⟳ calculé", en:"⟳ calculated" },
  "pret.teg_placeholder": { fr:"— (saisir ADI et frais)", en:"— (enter ADI and fees)" },
  "pret.hint_teg":        { fr:"Inclut taux nominal + ADI + frais bancaires", en:"Includes nominal rate + ADI + bank fees" },

  // fiscal.* — TabRegimeFiscal, onglet Régime Fiscal (migration i18n phase 10/N)
  // Termes juridiques français gardés identiques fr/en : SCI, IS, TVA, VNC, IR
  // (mêmes principes que TEG/CAF/TRI/types de bien, phases 2/8/9).
  "fiscal.page_sub": { fr:"Paramètres fiscaux propres à la SCI à l'IS : amortissement comptable et structure de la société.", en:"Tax parameters specific to a corporate-tax property company (SCI à l'IS): accounting depreciation and company structure." },
  "fiscal.info_sci": { fr:"— La SCI est soumise à l'Impôt sur les Sociétés. Les amortissements du bien sont comptablement déductibles du résultat, ce qui réduit (voire annule) l'imposition annuelle. La contrepartie est une fiscalité sur la plus-value de cession calculée sur la valeur nette comptable (VNC), potentiellement plus élevée qu'en régime IR.", en:"— The SCI is subject to corporate tax. Depreciation of the property is deductible for accounting purposes, which reduces (or even cancels out) the annual tax. In return, capital gains on disposal are taxed on the net book value (VNC), potentially higher than under the IR (personal income tax) regime." },
  "fiscal.section_structure":  { fr:"Structure juridique & fiscale", en:"Legal & tax structure" },
  "fiscal.label_forme":        { fr:"Forme juridique", en:"Legal form" },
  "fiscal.label_regime_fiscal":{ fr:"Régime fiscal", en:"Tax regime" },
  "fiscal.label_regime_tva":   { fr:"Régime TVA", en:"VAT regime" },
  "fiscal.value_tva":          { fr:"Hors champ TVA (location nue)", en:"Outside VAT scope (unfurnished rental)" },
  "fiscal.section_amortissement": { fr:"Amortissement comptable du bien", en:"Accounting depreciation of the property" },
  "fiscal.info_amort_before":  { fr:"En SCI IS, seule la", en:"In an SCI subject to corporate tax, only the" },
  "fiscal.strong_valeur_construite": { fr:"valeur construite", en:"built value" },
  "fiscal.info_amort_mid":     { fr:"est amortissable (le terrain ne l'est pas). La base amortissable est conventionnellement fixée à", en:"is depreciable (the land is not). The depreciable base is conventionally set at" },
  "fiscal.strong_80pct":       { fr:"80 % du prix d'achat", en:"80% of the purchase price" },
  "fiscal.info_amort_after":   { fr:"+ les travaux d'acquisition. La durée standard pour l'immobilier résidentiel est de 20 à 30 ans.", en:"+ renovation works at acquisition. The standard period for residential property is 20 to 30 years." },
  "fiscal.missing_before":     { fr:"— (saisir dans", en:"— (enter in" },
  "fiscal.missing_after":      { fr:")", en:" tab)" },
  "fiscal.hint_repris_before": { fr:"Repris depuis l'onglet", en:"Taken from the" },
  "fiscal.hint_repris_after":  { fr:"", en:" tab" },
  "fiscal.label_travaux":      { fr:"Travaux d'acquisition", en:"Acquisition renovation works" },
  "fiscal.label_base_amort":   { fr:"Base amortissable", en:"Depreciable base" },
  "fiscal.hint_base_amort":    { fr:"80 % du prix d'achat + travaux", en:"80% of the purchase price + renovation works" },
  "fiscal.label_duree_amort":  { fr:"Durée d'amortissement", en:"Depreciation period" },
  "fiscal.hint_duree_amort":   { fr:"20 à 30 ans pour l'immobilier résidentiel", en:"20 to 30 years for residential property" },
  "fiscal.label_dotation":     { fr:"Dotation aux amortissements / an", en:"Annual depreciation allowance" },
  "fiscal.hint_dotation_prefix": { fr:"Base amortissable /", en:"Depreciable base /" },
  "fiscal.label_taux_amort":   { fr:"Taux d'amortissement", en:"Depreciation rate" },
  "fiscal.hint_taux_amort":    { fr:"1 / durée d'amortissement", en:"1 / depreciation period" },
  "fiscal.section_bareme":     { fr:"Barème IS (rappel)", en:"Corporate tax scale (reminder)" },
  "fiscal.info_bareme_before": { fr:"Les taux IS et le seuil PME sont paramétrables dans l'onglet", en:"The corporate tax rates and the SME threshold can be set in the" },
  "fiscal.info_bareme_after":  { fr:". Les valeurs ci-dessous sont les valeurs légales de référence.", en:" tab. The values below are the legal reference values." },
  "fiscal.table_th_tranche":   { fr:"Tranche de bénéfice", en:"Profit bracket" },
  "fiscal.table_th_taux":      { fr:"Taux applicable", en:"Applicable rate" },
  "fiscal.table_th_note":      { fr:"Note", en:"Note" },
  "fiscal.row1_label": { fr:"0 € — 42 500 €", en:"€0 – €42,500" },
  "fiscal.row1_note":  { fr:"Taux réduit PME", en:"Reduced SME rate" },
  "fiscal.row2_label": { fr:"Au-delà de 42 500 €", en:"Above €42,500" },
  "fiscal.row2_note":  { fr:"Taux normal", en:"Standard rate" },
  "fiscal.row3_label": { fr:"Résultat ≤ 0", en:"Result ≤ 0" },
  "fiscal.row3_note":  { fr:"Pas d'IS, déficit reportable", en:"No corporate tax, loss carried forward" },

  // hyp.* — TabHypotheses, onglet Hypothèses (migration i18n phase 11/N)
  // VAN/TRI/IS gardés identiques fr/en pour l'instant — décision provisoire,
  // cohérente avec le choix fait pour les tags de la section Performance du
  // Guide (phase 8) : l'onglet Performance affiche encore "TRI"/"CAF" en dur.
  // À revisiter en un seul passage (VAN→NPV, TRI→IRR ou statu quo) une fois
  // l'onglet Performance lui-même migré, pour éviter un vocabulaire différent
  // d'un onglet à l'autre entre-temps.
  "hyp.page_title":   { fr:"PARAMÈTRES GLOBAUX", en:"GLOBAL SETTINGS" },
  "hyp.page_heading": { fr:"Hypothèses de calcul", en:"Calculation assumptions" },
  "hyp.page_sub":     { fr:"Paramètres utilisés pour calculer les indicateurs financiers (VAN, TRI, IS).", en:"Parameters used to calculate the financial indicators (VAN, TRI, IS)." },
  "hyp.section_van":  { fr:"VAN — Taux d'actualisation", en:"VAN — Discount rate" },
  "hyp.info_van_before": { fr:"La VAN actualise les flux futurs au taux choisi. Un taux courant pour l'immobilier résidentiel est", en:"The VAN discounts future cash flows at the chosen rate. A common rate for residential property is" },
  "hyp.strong_van_4pct": { fr:"4 %", en:"4%" },
  "hyp.info_van_after":  { fr:"(coût d'opportunité). Plus il est élevé, plus l'exigence de rentabilité est forte.", en:"(opportunity cost). The higher it is, the stronger the profitability requirement." },
  "hyp.label_taux_actualisation": { fr:"Taux d'actualisation", en:"Discount rate" },
  "hyp.hint_taux_actualisation":  { fr:"Ex: 4 % pour l'immobilier résidentiel", en:"E.g. 4% for residential property" },
  "hyp.label_facteur_1an": { fr:"Facteur à 1 an", en:"1-year factor" },
  "hyp.section_is": { fr:"Impôt sur les Sociétés", en:"Impôt sur les Sociétés" },
  "hyp.info_is": { fr:"taux réduit de 15 % sur les premiers 42 500 € de bénéfice, puis 25 % au-delà. Le résultat net comptable est généralement proche de zéro grâce aux amortissements.", en:"reduced rate of 15% on the first €42,500 of profit, then 25% beyond that. The net accounting result is generally close to zero thanks to depreciation." },
  "hyp.label_taux_is_reduit": { fr:"Taux IS réduit (PME)", en:"Reduced corporate tax rate (SME)" },
  "hyp.hint_taux_is_reduit":  { fr:"15 % sur les 1ers 42 500 €", en:"15% on the first €42,500" },
  "hyp.label_seuil_is":       { fr:"Seuil IS réduit", en:"Reduced rate threshold" },
  "hyp.label_taux_is_normal": { fr:"Taux IS normal", en:"Standard corporate tax rate" },
  "hyp.hint_taux_is_normal":  { fr:"Au-delà du seuil PME", en:"Above the SME threshold" },
  "hyp.section_reval": { fr:"Revalorisation du bien", en:"Property appreciation" },
  "hyp.info_reval_before": { fr:"Hypothèse de progression annuelle de la valeur vénale du bien. Cette valeur est utilisée pour calculer la plus-value latente et l'enrichissement. La moyenne nationale sur 20 ans en France est de", en:"Assumed annual growth of the property's market value. This figure is used to calculate the latent capital gain and wealth accumulation. The 20-year national average in France is" },
  "hyp.strong_reval_range": { fr:"2 à 3 %", en:"2 to 3%" },
  "hyp.info_reval_after":   { fr:"selon les marchés.", en:"depending on the market." },
  "hyp.label_taux_reval": { fr:"Taux de revalorisation annuel", en:"Annual appreciation rate" },
  "hyp.hint_taux_reval":  { fr:"Ex: 2.5 % pour un marché porteur", en:"E.g. 2.5% for a buoyant market" },
  "hyp.label_valeur_10ans": { fr:"Valeur dans 10 ans (pour 100 000 €)", en:"Value in 10 years (for €100,000)" },
  "hyp.hint_valeur_10ans":  { fr:"Illustration : 100 000 € capitalisés au taux saisi", en:"Illustration: €100,000 compounded at the entered rate" },

  // compta.* — BoutonCopierAnnee + TabComptabilite, onglet Comptabilité (migration i18n phase 12/N)
  // EBE, REX, RCAI, IS, ADI, GLI, PNO gardés identiques fr/en — postes comptables
  // et sigles français précis, même politique que SCI/IS/TVA/TEG (phases 9-11).
  "compta.copy_prefix": { fr:"Copier depuis An.", en:"Copy from Yr." },
  "compta.copy_fixed":  { fr:"Charges fixes", en:"Fixed expenses" },
  "compta.copy_all":    { fr:"Tout copier", en:"Copy everything" },
  "compta.copied":      { fr:"✓ Copié", en:"✓ Copied" },
  "compta.page_title_prefix": { fr:"SAISIE ·", en:"ENTRY ·" },
  "compta.page_heading": { fr:"Comptabilité annuelle", en:"Annual accounting" },
  "compta.page_sub":     { fr:"Saisissez l'ensemble des données comptables de cette année. Les résultats intermédiaires sont calculés en temps réel.", en:"Enter all the accounting data for this year. Intermediate results are calculated in real time." },
  "compta.section_produits": { fr:"Produits d'exploitation", en:"Operating income" },
  "compta.label_loyers_hc": { fr:"Loyers Hors Charges (HC)", en:"Rent excluding charges (HC)" },
  "compta.hint_loyers_hc":  { fr:"Total loyers nets encaissés", en:"Total net rent received" },
  "compta.label_charges_encaissees": { fr:"Charges encaissées", en:"Charges collected" },
  "compta.hint_charges_encaissees":  { fr:"Provisions charges remboursées par le locataire", en:"Charge provisions reimbursed by the tenant" },
  "compta.label_autres_produits": { fr:"Autres produits", en:"Other income" },
  "compta.hint_autres_produits":  { fr:"Indemnités assurance, sinistres, etc.", en:"Insurance payouts, claims, etc." },
  "compta.section_charges": { fr:"Charges d'exploitation", en:"Operating expenses" },
  "compta.pct_des_produits": { fr:"des produits", en:"of income" },
  "compta.label_charges_copro": { fr:"Charges de copropriété", en:"Condominium charges" },
  "compta.hint_charges_copro":  { fr:"Non récupérables", en:"Non-recoverable" },
  "compta.label_travaux": { fr:"Travaux", en:"Renovation works" },
  "compta.hint_travaux":  { fr:"Entretien, réparations, améliorations", en:"Maintenance, repairs, improvements" },
  "compta.label_assurance_pno": { fr:"Assurance PNO", en:"PNO insurance" },
  "compta.hint_assurance_pno":  { fr:"Propriétaire Non Occupant", en:"Non-occupant landlord insurance" },
  "compta.label_honoraires_gerance": { fr:"Honoraires de gérance", en:"Property management fees" },
  "compta.hint_honoraires_gerance":  { fr:"Frais agence / gestionnaire", en:"Agency / manager fees" },
  "compta.label_gli": { fr:"Garantie Loyers Impayés (GLI)", en:"Unpaid Rent Guarantee (GLI)" },
  "compta.hint_gli":  { fr:"Prime d'assurance loyers impayés", en:"Unpaid rent insurance premium" },
  "compta.label_taxe_fonciere": { fr:"Taxe foncière", en:"Property tax" },
  "compta.hint_taxe_fonciere":  { fr:"Part non récupérable sur le locataire", en:"Portion not recoverable from the tenant" },
  "compta.section_amortissements": { fr:"Amortissements comptables", en:"Accounting depreciation" },
  "compta.label_dotation": { fr:"Dotation aux amortissements", en:"Depreciation allowance" },
  "compta.hint_dotation_theorique_prefix": { fr:"Théorique :", en:"Theoretical:" },
  "compta.suffix_an": { fr:"/an", en:"/yr" },
  "compta.hint_dotation_missing_before": { fr:"Compléter le", en:"Complete the" },
  "compta.hint_dotation_missing_after":  { fr:"pour obtenir la valeur théorique", en:"tab to get the theoretical value" },
  "compta.label_ecart_theorique": { fr:"Écart vs théorique", en:"Gap vs theoretical" },
  "compta.hint_amort_accelere": { fr:"Amortissement accéléré", en:"Accelerated depreciation" },
  "compta.hint_amort_reduit":   { fr:"Amortissement réduit", en:"Reduced depreciation" },
  "compta.section_charges_fin": { fr:"Charges financières", en:"Financial expenses" },
  "compta.warn_interets_manquants_strong": { fr:"Intérêts manquants", en:"Missing interest" },
  "compta.warn_interets_manquants_text": { fr:"— un emprunt est renseigné mais les intérêts de cette année ne sont pas saisis. Le RCAI et la CAF ne seront pas calculables.", en:"— a loan has been entered but this year's interest hasn't been filled in. RCAI and CAF cannot be calculated." },
  "compta.info_charges_fin_before": { fr:"Saisissez les montants", en:"Enter the amounts" },
  "compta.info_charges_fin_strong": { fr:"réels de votre relevé bancaire", en:"actually shown on your bank statement" },
  "compta.info_charges_fin_after":  { fr:"pour cette année. Les intérêts diminuent chaque année au fil du remboursement du capital.", en:"for this year. Interest decreases each year as the principal is repaid." },
  "compta.label_interets": { fr:"Intérêts d'emprunt", en:"Loan interest" },
  "compta.hint_interets":  { fr:"Total des intérêts payés sur l'année (tous prêts cumulés)", en:"Total interest paid during the year (all loans combined)" },
  "compta.label_adi": { fr:"Assurance ADI", en:"ADI insurance" },
  "compta.hint_adi":  { fr:"Assurance Décès Invalidité payée sur l'année", en:"Death/disability insurance (ADI) paid during the year" },
  "compta.label_capital_rembourse": { fr:"Capital remboursé", en:"Principal repaid" },
  "compta.hint_capital_rembourse":  { fr:"Montant du capital remboursé sur l'année (depuis relevé bancaire annuel)", en:"Amount of principal repaid during the year (from the annual bank statement)" },
  "compta.label_total_charges_fin": { fr:"Total charges financières", en:"Total financial expenses" },
  "compta.hint_total_charges_fin":  { fr:"Intérêts + ADI (hors capital — non déductible)", en:"Interest + ADI (excluding principal — not deductible)" },
  "compta.section_is": { fr:"Impôt sur les Sociétés (IS)", en:"Impôt sur les Sociétés (IS)" },
  "compta.estimation_prefix": { fr:"Estimation :", en:"Estimate:" },
  "compta.saisi_badge": { fr:"✓ Saisi", en:"✓ Entered" },
  "compta.warn_is_before": { fr:"Saisissez l'IS", en:"Enter the corporate tax (IS)" },
  "compta.warn_is_strong": { fr:"réel figurant dans votre liasse fiscale", en:"actual amount shown in your tax return" },
  "compta.warn_is_after":  { fr:"Il peut différer du calcul théorique en raison de reports déficitaires, crédits d'impôt ou options fiscales.", en:"It may differ from the theoretical calculation due to loss carry-forwards, tax credits or tax elections." },
  "compta.warn_is_estimation_before": { fr:"Estimation théorique (taux", en:"Theoretical estimate (rate" },
  "compta.warn_is_estimation_mid":    { fr:"% sur", en:"% on" },
  "compta.warn_is_estimation_after":  { fr:") :", en:"):" },
  "compta.label_is_paye": { fr:"IS payé (réel)", en:"Corporate tax paid (actual)" },
  "compta.hint_is_theorique_prefix": { fr:"Estimation théorique :", en:"Theoretical estimate:" },
  "compta.hint_is_placeholder": { fr:"Montant figurant dans la liasse fiscale", en:"Amount shown in the tax return" },
  "compta.label_is_estime": { fr:"IS estimé", en:"Estimated corporate tax" },
  "compta.hint_is_zero": { fr:"RCAI ≤ 0 — pas d'IS dû", en:"RCAI ≤ 0 — no corporate tax due" },
  "perf.row_deficit_debut": { fr:"↳ Déficit reportable (début d'année)", en:"↳ Tax loss carried forward (start of year)" },
  "perf.row_deficit_genere": { fr:"↳ Déficit généré", en:"↳ Tax loss generated" },
  "perf.row_deficit_impute": { fr:"↳ Déficit imputé", en:"↳ Tax loss used" },
  "perf.row_base_taxable_is": { fr:"Base taxable IS (après imputation)", en:"Taxable base for IS (after loss relief)" },
  "perf.row_deficit_fin": { fr:"↳ Déficit reportable (fin d'année)", en:"↳ Tax loss carried forward (end of year)" },
  "compta.label_is": { fr:"IS", en:"IS" },
  "compta.value_0eur_rcai_neg": { fr:"0 € (RCAI négatif)", en:"€0 (negative RCAI)" },
  "compta.hint_is_deficit": { fr:"Aucun IS dû sur un résultat déficitaire", en:"No corporate tax due on a loss-making result" },
  "compta.label_resultat_net": { fr:"Résultat net", en:"Net result" },
  "compta.is_estime_suffix": { fr:"(IS estimé)", en:"(estimated corporate tax)" },
  "year.prev_label": { fr:"Année précédente", en:"Previous year" },
  "year.prev_title": { fr:"Année précédente (←)", en:"Previous year (←)" },
  "year.next_label": { fr:"Année suivante", en:"Next year" },
  "year.next_title": { fr:"Année suivante (→)", en:"Next year (→)" },
  "year.delete_label": { fr:"Supprimer l'année {n}", en:"Delete year {n}" },
  "year.confirm_title": { fr:"Supprimer An.{n} ?", en:"Delete year {n}?" },
  "year.confirm_delete": { fr:"Supprimer", en:"Delete" },
  "year.confirm_cancel": { fr:"Annuler", en:"Cancel" },
  "compta.is_invalide": { fr:"IS invalide : saisissez un montant positif ou zéro, ou laissez le champ vide pour une estimation. Les calculs de l'étude sont suspendus tant que cette valeur n'est pas corrigée.", en:"Invalid corporate tax: enter a positive amount or zero, or leave the field empty for an estimate. The study's calculations are suspended until this value is corrected." },
  "compta.apercu_is_invalide": { fr:"non calculé (IS invalide)", en:"not calculated (invalid corporate tax)" },
  "calculBloque.titre": { fr:"Calcul impossible : IS invalide", en:"Calculation impossible: invalid corporate tax" },
  "calculBloque.explication": { fr:"Au moins une valeur d'IS saisie n'est pas un montant valide. Aucun résultat n'est calculé tant qu'elle n'est pas corrigée (aucune estimation automatique n'est substituée à une valeur invalide). Saisissez un montant positif ou zéro, ou laissez le champ vide pour utiliser l'estimation théorique.", en:"At least one entered corporate tax value is not a valid amount. No result is calculated until it is corrected (no automatic estimate replaces an invalid value). Enter a positive amount or zero, or leave the field empty to use the theoretical estimate." },
  "calculBloque.valeur_saisie": { fr:"valeur saisie", en:"entered value" },
  "calculBloque.cta": { fr:"Corriger l'IS", en:"Fix the corporate tax" },
  "calculBloque.resultats_indisponibles": { fr:"Les résultats de cette étude sont indisponibles : ils ne sont pas calculés.", en:"This study's results are unavailable: they are not calculated." },
  "calculBloque.synthese_indisponible": { fr:"La synthèse IA est indisponible tant que l'IS n'est pas corrigé. Une synthèse précédente ne correspond plus aux données actuelles et n'est pas affichée.", en:"The AI summary is unavailable until the corporate tax is corrected. A previous summary no longer matches the current data and is not shown." },
  "calculBloque.pdf_indisponible": { fr:"L'export PDF est indisponible tant que l'IS invalide n'est pas corrigé.", en:"PDF export is unavailable until the invalid corporate tax is corrected." },
  // exporthtml.* — Sprint 29 : export HTML autonome des onglets de résultats (bouton + libellés du document généré)
  "exporthtml.bouton": { fr:"Exporter HTML", en:"Export HTML" },
  "exporthtml.en_cours": { fr:"Préparation…", en:"Preparing…" },
  "exporthtml.indispo_bloque": { fr:"L'export HTML est indisponible tant que l'IS invalide n'est pas corrigé.", en:"HTML export is unavailable until the invalid corporate tax is corrected." },
  "exporthtml.indispo_sans_resultats": { fr:"Aucun résultat exploitable à exporter pour cette étude.", en:"No usable results to export for this study." },
  "exporthtml.erreur": { fr:"L'export HTML a échoué. Réessayez ; si le problème persiste, rechargez la page.", en:"The HTML export failed. Try again; if the problem persists, reload the page." },
  "exporthtml.synthese_non_generee": { fr:"Le texte de la synthèse IA n'a pas été généré : seuls les indicateurs de contexte sont restitués dans ce document.", en:"The AI summary text has not been generated: only the context indicators are shown in this document." },
  "exporthtml.doc_imprimer": { fr:"Imprimer / Enregistrer en PDF", en:"Print / Save as PDF" },
  "exporthtml.doc_aide": { fr:"Pour obtenir votre PDF, choisissez « Enregistrer au format PDF » dans la fenêtre d'impression de votre navigateur.", en:"To get your PDF, choose “Save as PDF” in your browser's print dialog." },
  "exporthtml.doc_pied": { fr:"Document généré depuis Return by YourStone", en:"Document generated from Return by YourStone" },
  "exporthtml.doc_bien": { fr:"Bien", en:"Property" },
  "exporthtml.doc_adresse": { fr:"Adresse", en:"Address" },
  "exporthtml.doc_type": { fr:"Type", en:"Type" },
  "exporthtml.doc_surface": { fr:"Surface", en:"Area" },
  "exporthtml.doc_mode": { fr:"Mode", en:"Mode" },
  "exporthtml.doc_genere": { fr:"Généré le", en:"Generated on" },
  "exporthtml.doc_version": { fr:"Version de Return", en:"Return version" },
  "calculBloque.badge": { fr:"Calcul impossible", en:"Calculation impossible" },
  "calculBloque.badge_detail": { fr:"IS invalide", en:"Invalid corporate tax" },
  "calculBloque.pdf_bouton_aria": { fr:"Export PDF indisponible : calcul impossible, IS invalide à corriger", en:"PDF export unavailable: calculation impossible, invalid corporate tax to fix" },
  "dashboard.agregat_indisponible": { fr:"Indisponible", en:"Unavailable" },
  "dashboard.agregat_exclus_sing": { fr:"bien exclu des indicateurs financiers : calcul impossible (IS invalide). Ouvrez-le pour le corriger.", en:"property excluded from the financial indicators: calculation impossible (invalid corporate tax). Open it to fix it." },
  "dashboard.agregat_exclus_plur": { fr:"biens exclus des indicateurs financiers : calcul impossible (IS invalide). Ouvrez-les pour les corriger.", en:"properties excluded from the financial indicators: calculation impossible (invalid corporate tax). Open them to fix them." },
  "dashboard.agregat_exclus_liste": { fr:"Concerné(s) :", en:"Affected:" },
  "compare.etat_calcul": { fr:"État du calcul", en:"Calculation status" },
  "compare.calcule": { fr:"✓ Calculé", en:"✓ Calculated" },
  "compare.indisponible": { fr:"Indisponible", en:"Unavailable" },
  "compare.ouvrir_etude": { fr:"Ouvrir l'étude pour corriger", en:"Open the study to fix it" },
  "compare.annee": { fr:"An.", en:"Yr." },
  "compta.section_recap": { fr:"Récapitulatif de saisie", en:"Entry summary" },
  "compta.th_ligne": { fr:"Ligne", en:"Line" },
  "compta.th_montant": { fr:"Montant", en:"Amount" },
  "compta.short_loyers_hc": { fr:"Loyers HC", en:"Rent excl. charges" },
  "compta.short_copro": { fr:"Copropriété", en:"Condominium" },
  "compta.short_pno": { fr:"PNO", en:"PNO" },
  "compta.short_gerance": { fr:"Gérance", en:"Management" },
  "compta.short_gli": { fr:"GLI", en:"GLI" },
  "compta.row_resultat_financier": { fr:"Résultat financier", en:"Financial result" },
  "compta.note_before": { fr:"Note : L'IS et le résultat net sont calculés dans l'onglet", en:"Note: Corporate tax (IS) and the net result are calculated in the" },
  "compta.note_after":  { fr:".", en:" tab." },

  // perf.* — TabPerformance, onglet Performance (migration i18n phase 13/N)
  // EBE, REX, RCAI, CAF, IS restent des sigles littéraux non traduits (identiques
  // à la politique de la phase 12) — laissés en dur dans le code, pas dans STRINGS,
  // car invariants par nature. VAN/TRI n'apparaissent pas dans cet onglet — la
  // décision définitive de la phase 8/11 reste différée à l'onglet Indicateurs
  // financiers, où ces deux sigles sont réellement utilisés.
  "perf.empty_title": { fr:"Aucune donnée de performance", en:"No performance data" },
  "perf.empty_sim_before": { fr:"Renseignez vos hypothèses dans", en:"Fill in your assumptions in" },
  "perf.empty_sim_after":  { fr:"pour générer les projections.", en:"to generate the projections." },
  "perf.empty_real_before": { fr:"Saisissez au moins une année dans l'onglet", en:"Enter at least one year in the" },
  "perf.empty_real_mid":    { fr:"pour voir apparaître les résultats.", en:"tab to see the results appear." },
  "perf.empty_real_after":  { fr:"Les indicateurs calculés comprennent : EBE, REX, CAF, résultat net et IS.", en:"The calculated indicators include: EBE, REX, CAF, net result and corporate tax (IS)." },
  "perf.empty_cta_prefix":  { fr:"Aller dans", en:"Go to" },
  "perf.page_title":   { fr:"RÉSULTATS · COMPTE DE RÉSULTAT", en:"RESULTS · INCOME STATEMENT" },
  "perf.page_heading": { fr:"Performance opérationnelle", en:"Operating performance" },
  "perf.page_sub":     { fr:"EBE, amortissements, résultat net et capacité d'autofinancement par année. SCI à l'IS — amortissements déduits du résultat imposable.", en:"EBE, depreciation, net result and self-financing capacity (CAF) by year. SCI subject to corporate tax — depreciation deducted from taxable income." },
  "perf.sim_banner": { fr:"Données projetées — non issues d'une comptabilité réelle", en:"Projected data — not from actual accounting" },
  "perf.kpi_apres_is":     { fr:"Après IS", en:"After corporate tax (IS)" },
  "perf.kpi_caf_cumulee":  { fr:"CAF cumulée", en:"Cumulative CAF" },
  "perf.kpi_duree_prefix": { fr:"Sur", en:"Over" },
  "perf.unit_an":  { fr:"an", en:"year" },
  "perf.unit_ans": { fr:"ans", en:"years" },
  "perf.section_cdr": { fr:"Compte de résultat simplifié", en:"Simplified income statement" },
  "perf.th_yoy": { fr:"Δ YoY", en:"Δ YoY" },
  "perf.label_resultat_exploitation": { fr:"Résultat d'exploitation", en:"Operating result" },
  "perf.avant_is": { fr:"avant IS", en:"before corporate tax" },
  "perf.caf_cumulee":   { fr:"CAF cumulée", en:"Cumulative CAF" },
  "perf.rendement_brut":{ fr:"Rendement brut", en:"Gross yield" },
  "perf.rendement_net": { fr:"Rendement net", en:"Net yield" },
  "perf.section_yoy": { fr:"Variation annuelle (YoY)", en:"Annual change (YoY)" },
  "perf.th_indicateur": { fr:"Indicateur", en:"Indicator" },
  "perf.short_produits": { fr:"Produits", en:"Income" },
  "perf.short_charges":  { fr:"Charges", en:"Expenses" },
  "perf.short_rdt_brut": { fr:"Rdt brut", en:"Gross yield" },
  // Sprint 27 — onglet Performance à deux niveaux de lecture (Synthèse / Détail comptable)
  "perf.view_group_label": { fr:"Niveau de lecture de l'onglet Performance", en:"Performance tab reading level" },
  "perf.view_synthese":    { fr:"Synthèse", en:"Summary" },
  "perf.view_detail":      { fr:"Détail comptable", en:"Accounting detail" },
  "perf.badge_projection": { fr:"Projection", en:"Projection" },
  "perf.badge_retro":      { fr:"Rétrospectif", en:"Retrospective" },
  "perf.ctx_retro_note":   { fr:"Données comptables saisies — non certifiées ni auditées", en:"Accounting data entered by the user — not certified or audited" },
  "perf.ctx_exploitation": { fr:"d'exploitation", en:"of operation" },
  "perf.ctx_periode":      { fr:"Période", en:"Period" },
  "perf.kpi_annee":        { fr:"Année", en:"Year" },
  "perf.kpi_vs_prev":      { fr:"vs année précédente", en:"vs previous year" },
  "perf.help_ebe":         { fr:"Produits moins charges d'exploitation, avant amortissements, résultat financier et impôt.", en:"Income minus operating expenses, before depreciation, financial result and tax." },
  "perf.help_rn":          { fr:"Résultat après amortissements, résultat financier et IS.", en:"Result after depreciation, financial result and corporate tax (IS)." },
  "perf.help_caf":         { fr:"Capacité d'autofinancement, selon la définition actuelle du moteur.", en:"Self-financing capacity, per the engine's current definition." },
  "perf.help_caf_cumul_proj": { fr:"Cumul calculé par le moteur sur la période. En Projection, il part d'An.0 = − apport.", en:"Cumulative total computed by the engine over the period. In Projection it starts at Year 0 = − down payment." },
  "perf.help_caf_cumul_retro": { fr:"Cumul calculé par le moteur sur la période. En Rétrospectif, An.0 = frais d'acquisition : convention différente de la Projection.", en:"Cumulative total computed by the engine over the period. In Retrospective, Year 0 = acquisition costs: a different convention from Projection." },
  "perf.cafcum_periode":   { fr:"de An.0", en:"from Year 0" },
  "perf.chart_title":      { fr:"Évolution des indicateurs clés", en:"Key indicators trend" },
  "perf.chart_alt":        { fr:"Courbes EBE, résultat net et CAF de {debut} à {fin}. Année analysée ({sel}) : EBE {ebe}, résultat net {rn}, CAF {caf}. Valeurs détaillées dans la vue Détail comptable.", en:"EBE, net result and CAF curves from {debut} to {fin}. Analysed year ({sel}): EBE {ebe}, net result {rn}, CAF {caf}. Detailed values are in the Accounting detail view." },
  "perf.chart_need_two":   { fr:"Une deuxième année d'exploitation est nécessaire pour visualiser une évolution.", en:"A second operating year is needed to show a trend." },
  "perf.select_annee":     { fr:"Année analysée", en:"Analysed year" },
  "perf.select_hint":      { fr:"Les quatre indicateurs ci-dessous se lisent pour cette année.", en:"The four indicators below are shown for this year." },
  "perf.chart_subtitle":   { fr:"Toute la période — l'année analysée est repérée sur le graphique.", en:"Whole period — the analysed year is highlighted on the chart." },
  "graph.alt_c3_suffix":   { fr:"CAF cumulée de {debut} à {fin}. Dernière valeur : {val}. Valeurs détaillées dans la vue Détail comptable.", en:"Cumulative CAF from {debut} to {fin}. Last value: {val}. Detailed values are in the Accounting detail view." },
  "perf.table_unit":       { fr:"Montants en euros.", en:"Amounts in euros." },
  "perf.see_detail":       { fr:"Voir le détail comptable →", en:"View accounting detail →" },
  "perf.legend": { fr:"↗ hausse · ↘ baisse · → stable (<1%). Pour Charges : ↗ = dégradation, ↘ = amélioration.", en:"↗ increase · ↘ decrease · → stable (<1%). For Expenses: ↗ = deterioration, ↘ = improvement." },

  // flux.* — TabFlux, onglet Flux de trésorerie (migration i18n phase 14/N)
  // CAF, FTDi, CRD, BFR, DSCR gardés en acronymes — DSCR est déjà un acronyme
  // anglais standard, les autres sont propres au modèle YourStone Academy
  // (pas des lignes comptables légales strictes comme EBE/IS) : leur parenthèse
  // explicative est donc traduite, contrairement à EBE/RCAI en phase 12.
  "flux.empty_title": { fr:"Aucun flux de trésorerie disponible", en:"No cash flow data available" },
  "flux.empty_sim_before": { fr:"Les flux sont calculés automatiquement depuis vos hypothèses dans", en:"Cash flows are calculated automatically from your assumptions in" },
  "flux.empty_sim_after":  { fr:"— renseignez loyer initial, intérêts et capital An. 1.", en:"— enter the initial rent, interest and principal for Yr. 1." },
  "flux.empty_real_before": { fr:"Pour calculer le FTDi et le DSCR, renseignez dans", en:"To calculate FTDi and DSCR, enter in the" },
  "flux.empty_real_after":  { fr:"les intérêts d'emprunt annuels et la dotation aux amortissements.", en:"tab the annual loan interest and the depreciation allowance." },
  "flux.page_title":   { fr:"RÉSULTATS · TRÉSORERIE", en:"RESULTS · CASH FLOW" },
  "flux.page_heading": { fr:"Flux de trésorerie", en:"Cash flow" },
  "flux.page_sub_before": { fr:"Tableau conforme au modèle YourStone Academy — CAF, FTDi, CRD, DSCR et cash flow mensuel.", en:"Table consistent with the YourStone Academy model — CAF, FTDi, CRD, DSCR and monthly cash flow." },
  "flux.page_sub_after":  { fr:"L'An. 0 représente l'année d'acquisition (investissement initial).", en:"Yr. 0 represents the acquisition year (initial investment)." },
  "flux.kpi_caf_derniere":  { fr:"CAF dernière année", en:"CAF last year" },
  "flux.kpi_ftdi_derniere": { fr:"FTDi dernière année", en:"FTDi last year" },
  "flux.kpi_apres_capital": { fr:"Après remboursement capital", en:"After principal repayment" },
  "flux.kpi_cf_mensuel":    { fr:"Cash flow mensuel", en:"Monthly cash flow" },
  "flux.kpi_dscr_annuite_couverte":     { fr:"Annuité couverte", en:"Debt service covered" },
  "flux.kpi_dscr_couverture_partielle": { fr:"Couverture partielle", en:"Partial coverage" },
  "flux.kpi_dscr_effort_epargne":       { fr:"Effort d'épargne", en:"Savings effort required" },
  "flux.term_ft_exploitation": { fr:"Flux de trésorerie d'exploitation", en:"Operating cash flow" },
  "flux.row_bfr": { fr:"Variation du Besoin en Fonds de Roulement (BFR)", en:"Change in Working Capital Requirement (BFR)" },
  "flux.section_investissement": { fr:"Flux d'investissement & FTDi", en:"Investment cash flow & FTDi" },
  "flux.row_investissement": { fr:"Flux d'investissement (remboursement du capital)", en:"Investment cash flow (principal repayment)" },
  "flux.term_crd": { fr:"Capital restant dû (CRD)", en:"Outstanding loan balance (CRD)" },
  "flux.term_ftdi_full": { fr:"FTDi (Flux de Trésorerie Disponible après frais financiers)", en:"FTDi (available cash flow after financial expenses)" },
  "flux.term_ftdi_cumule": { fr:"FTDi cumulé", en:"Cumulative FTDi" },
  "flux.term_cf_mensuel": { fr:"Cash flow mensuel", en:"Monthly cash flow" },
  "flux.suffix_ftdi_div12": { fr:"(FTDi / 12)", en:"(FTDi / 12)" },
  "flux.section_dscr": { fr:"Ratio de couverture de l'annuité (DSCR)", en:"Debt service coverage ratio (DSCR)" },
  "flux.row_annuite": { fr:"Annuité totale (capital + intérêts + ADI)", en:"Total debt service (principal + interest + ADI)" },
  "flux.annuite_word": { fr:"Annuité", en:"Debt service" },
  "flux.row_interpretation": { fr:"Interprétation", en:"Interpretation" },
  "flux.info_dscr_intro": { fr:"= CAF / Annuité totale (capital remboursé + intérêts + ADI).", en:"= CAF / Total debt service (principal repaid + interest + ADI)." },
  "flux.info_dscr_ge1":   { fr:"l'exploitation couvre entièrement la dette.", en:"operations fully cover the debt." },
  "flux.info_dscr_mid":   { fr:"couverture partielle — effort d'épargne complémentaire nécessaire.", en:"partial coverage — additional savings effort required." },
  "flux.info_dscr_low":   { fr:"forte dépendance à l'épargne personnelle.", en:"strong reliance on personal savings." },
  // flux.* — Sprint 30 : refonte UX/UI de l'onglet Flux de trésorerie (Synthèse / Détail comptable, année analysée)
  "flux.view_group_label": { fr:"Niveau de lecture de l'onglet Flux de trésorerie", en:"Cash flow tab reading level" },
  "flux.kpi_dscr_annuel": { fr:"DSCR annuel", en:"Annual DSCR" },
  "flux.kpi_sub_caf": { fr:"Capacité d'autofinancement", en:"Self-financing capacity" },
  "flux.kpi_dscr_absent": { fr:"DSCR non disponible pour cette année", en:"DSCR not available for this year" },
  "flux.help_caf": { fr:"CAF de l'année analysée, telle que fournie par le moteur.", en:"CAF of the analysed year, as provided by the engine." },
  "flux.help_ftdi": { fr:"Flux de trésorerie disponible après remboursement du capital et frais financiers, tel que fourni par le moteur.", en:"Cash flow available after principal repayment and financial expenses, as provided by the engine." },
  "flux.help_cf": { fr:"FTDi de l'année analysée divisé par 12 : valeur fournie par le moteur.", en:"FTDi of the analysed year divided by 12: value provided by the engine." },
  "flux.help_dscr": { fr:"DSCR de l'année analysée (CAF / annuité) : valeur annuelle du moteur, jamais cumulée.", en:"DSCR of the analysed year (CAF / debt service): the engine's annual value, never cumulative." },
  "flux.chart_c6_alt": { fr:"Graphique de la CAF (courbe) et du FTDi (barres) de {debut} à {fin}. Année analysée ({sel}) : CAF {caf}, FTDi {ftdi}.", en:"Chart of CAF (line) and FTDi (bars) from {debut} to {fin}. Analysed year ({sel}): CAF {caf}, FTDi {ftdi}." },
  "flux.chart_c7_alt": { fr:"Graphique du DSCR annuel de {debut} à {fin}, seuil 1,0 et moyenne {moy}. Année analysée ({sel}) : DSCR {dscr}.", en:"Chart of the annual DSCR from {debut} to {fin}, threshold 1.0 and average {moy}. Analysed year ({sel}): DSCR {dscr}." },
  "flux.chart_dscr_indispo": { fr:"Le graphique DSCR nécessite au moins deux années avec un DSCR calculé.", en:"The DSCR chart needs at least two years with a calculated DSCR." },
  "flux.table_unit_dscr": { fr:"Montants en euros ; DSCR en multiple (x).", en:"Amounts in euros; DSCR as a multiple (x)." },

  // pv.* — TabPlusValue, onglet Plus-value (migration i18n phase 15/N)
  // VNC, IS, IR gardés en sigles français identiques (phases 9-14) ; CRD réutilise
  // flux.term_crd. Simplification assumée : le "L'" d'élision devant "enrichissement
  // net" en gras a été fondu dans une phrase unique (pv.t1_info / pv.t2_info) plutôt
  // que découpé avant/gras/après — l'élision française ne se transpose pas proprement
  // en anglais et casser la phrase pour un seul mot en gras n'apportait rien.
  "pv.empty_title": { fr:"Aucune donnée de plus-value", en:"No capital gain data" },
  "pv.empty_text_before": { fr:"Renseignez le prix d'achat et le taux de revalorisation dans", en:"Enter the purchase price and the appreciation rate in the" },
  "pv.empty_text_after":  { fr:"pour calculer l'évolution de la valeur vénale.", en:"tab to calculate the change in market value." },
  "pv.page_title":   { fr:"RÉSULTATS · PATRIMOINE", en:"RESULTS · WEALTH" },
  "pv.page_heading": { fr:"Plus-value latente & Enrichissement", en:"Latent capital gain & Wealth accumulation" },
  "pv.page_sub_before": { fr:"Évolution de la valeur vénale estimée, du capital restant dû et de l'enrichissement patrimonial net.", en:"Change in the estimated market value, outstanding loan balance and net wealth accumulation." },
  "pv.page_sub_after_prefix": { fr:"Basé sur un taux de revalorisation de", en:"Based on an appreciation rate of" },
  "pv.page_sub_after_suffix": { fr:"/ an.", en:"/ year." },
  "pv.kpi_valeur_venale": { fr:"Valeur vénale estimée", en:"Estimated market value" },
  "pv.kpi_valeur_venale_sub_prefix": { fr:"vs prix d'achat", en:"vs purchase price" },
  "pv.kpi_pv_latente": { fr:"Plus-value latente", en:"Latent capital gain" },
  "pv.kpi_pv_latente_sub": { fr:"Valeur vénale − prix d'achat", en:"Market value − purchase price" },
  // Sprint 33 — l'indicateur de l'onglet Plus-value devient « cumulé » ; la clé d'origine (glossaire) est conservée telle quelle.
  "pv.pv_latente_cumulee": { fr:"Plus-value latente cumulée", en:"Cumulative unrealized capital gain" },
  "pv.pv_latente_annuelle": { fr:"Plus-value latente annuelle", en:"Annual unrealized capital gain" },
  "pv.kpi_vnr": { fr:"Valeur nette de revente", en:"Net resale value" },
  "pv.kpi_vnr_sub": { fr:"Valeur vénale − CRD", en:"Market value − CRD" },
  "pv.kpi_enrichissement": { fr:"Enrichissement patrimonial net", en:"Net wealth enrichment" },
  "pv.kpi_enrichissement_sub": { fr:"Flux exceptionnel de revente + CAF cumulée − apport − capital remboursé", en:"Exceptional resale flow + cumulative CAF − investment contribution − principal repaid" },
  "pv.section_evolution": { fr:"Évolution de la valeur patrimoniale", en:"Change in property wealth" },
  "pv.row_ref_prix_achat": { fr:"Réf. prix d'achat", en:"Ref. purchase price" },
  "pv.row_reval_cumulee": { fr:"Revalorisation cumulée", en:"Cumulative appreciation" },
  "pv.row_capital_rembourse_cumule": { fr:"Capital remboursé cumulé", en:"Cumulative principal repaid" },
  "pv.term_vnr": { fr:"Valeur nette de revente (VNR)", en:"Net resale value (VNR)" },
  "pv.note_vnr": { fr:"Note : VNR = Valeur vénale estimée − Capital restant dû. C'est le produit net qu'obtiendrait l'investisseur en revendant le bien et soldant le crédit (avant fiscalité sur la plus-value).", en:"Note: VNR = Estimated market value − Outstanding loan balance. This is the net proceeds the investor would obtain by reselling the property and settling the loan (before capital gains tax)." },
  // Sprint correctif Plus-value — deux tableaux (libellés validés par le fondateur) ; ENP = « Enrichissement net patrimonial », EPN = « Enrichissement patrimonial net ».
  // Sprint 34 : le « Tableau 1 » autonome est supprimé ; ses deux lignes complémentaires (impôt de revente, ENP) rejoignent le tableau « Évolution de la valeur patrimoniale ».
  // Les clés t1_info / t1_note (note explicative ENP et impôt neutralisé), t1_row_impot et t1_total sont conservées (mêmes textes validés) ; t1_title et t1_row_crd (CRD en négatif, propre au tableau supprimé) ne servent plus.
  "pv.t1_info": { fr:"Flux exceptionnel de revente = Valeur nette de revente (valeur vénale − CRD) − impôt lié à la revente.", en:"Exceptional resale flow = Net resale value (market value − outstanding loan) − resale tax." },
  "pv.t1_row_impot": { fr:"− Impôt lié à la revente", en:"− Resale tax" },
  "pv.t1_total": { fr:"Flux exceptionnel de revente", en:"Exceptional resale flow" },
  "pv.enp_stock_note": { fr:"Montant net qui serait généré par la revente du bien à la date de l'année considérée. Il s'agit d'un flux potentiel de cession, et non d'un enrichissement annuel récurrent.", en:"Net amount that would be generated by selling the property at the date of the year considered. It is a potential disposal flow, not a recurring annual enrichment." },
  "pv.view_group_label": { fr:"Niveau de lecture de l'onglet Plus-value", en:"Capital gain tab reading level" },
  "pv.row_enp": { fr:"Flux exceptionnel de revente", en:"Exceptional resale flow" },
  "pv.row_base_taxable": { fr:"Base taxable", en:"Taxable base" },
  "pv.row_taux_applicable": { fr:"Taux applicable", en:"Applicable rate" },
  "pv.note_bareme_revente": { fr:"Barème de l'impôt de revente :", en:"Resale tax scale:" },
  "pv.note_bareme_jusqua": { fr:"jusqu'à", en:"up to" },
  "pv.note_bareme_au_dela": { fr:"au-delà", en:"above" },
  "pv.row_vnc": { fr:"VNC (Valeur nette comptable)", en:"Net book value (NBV)" },
  "pv.row_amort_cumules": { fr:"Amortissements cumulés", en:"Accumulated depreciation" },
  "pv.t1_note": { fr:"Impôt lié à la revente : barème IS progressif de l'onglet Régime fiscal appliqué au résultat exceptionnel de cession (valeur vénale estimée − VNC). Il est nul si ce résultat est nul ou négatif : aucune gestion de déficit, aucun report, aucune imputation sur les autres années. VNC = prix d'achat + valeur du mobilier − amortissements cumulés.", en:"Resale tax: progressive corporate tax (IS) scale of the Tax regime tab applied to the exceptional disposal result (estimated market value − NBV). It is zero if this result is zero or negative: no loss handling, no carry-forward, no offset against other years. NBV = purchase price + furniture value − cumulative depreciation." },
  // Sprint 34 : le tableau est déplacé de Plus-value vers l'onglet Synthèse. La numérotation « Tableau 2 — » et le renvoi « (tableau 1) » sont retirés (le tableau 1 autonome n'existe plus : l'ENP est une ligne du tableau « Évolution de la valeur patrimoniale » de l'onglet Plus-value). Lignes, formules et autres libellés inchangés.
  "pv.t2_title": { fr:"Enrichissement patrimonial net", en:"Net wealth enrichment" },
  "pv.t2_info": { fr:"Enrichissement réellement créé par l'investissement : Enrichissement patrimonial net = Flux exceptionnel de revente (onglet Plus-value) + CAF cumulée − Apport à l'investissement – Financement du bien − capital remboursé cumulé.", en:"Wealth actually created by the investment: Net wealth enrichment = Exceptional resale flow (Capital gain tab) + cumulative CAF − Investment contribution – Property financing − cumulative principal repaid." },
  "pv.t2_row_caf": { fr:"+ Enrichissement lié à l'exploitation (CAF cumulée)", en:"+ Operating enrichment (cumulative CAF)" },
  "pv.t2_row_apport": { fr:"− Apport à l'investissement – Financement du bien", en:"− Investment contribution – Property financing" },
  "pv.t2_row_capital": { fr:"− Capital remboursé cumulé (investissement, hors enrichissement)", en:"− Cumulative principal repaid (investment, not enrichment)" },
  "pv.t2_annuel_titre": { fr:"Enrichissement annuel généré", en:"Annual enrichment generated" },
  "pv.t2_annuel_exploitation": { fr:"Enrichissement lié à l'exploitation (CAF de l'année)", en:"Operating-generated enrichment (annual CAF)" },
  "pv.t2_annuel_revalorisation": { fr:"Enrichissement lié à la revalorisation (plus-value latente de l'année)", en:"Property appreciation enrichment (annual unrealized gain)" },
  "pv.t2_annuel_total": { fr:"Enrichissement annuel total généré", en:"Total annual enrichment generated" },
  "pv.t2_note_capital": { fr:"Le remboursement du capital emprunté n'est pas un enrichissement : c'est un investissement (de la trésorerie transformée en patrimoine immobilier). Il est exclu de l'enrichissement annuel et neutralisé dans l'enrichissement patrimonial net. En An.0, la CAF reprend les frais de l'opération déjà absorbés par l'exploitation.", en:"Repaying the loan principal is not enrichment: it is an investment (cash converted into property). It is excluded from annual enrichment and neutralised in the net wealth enrichment. In Year 0, CAF includes the transaction costs already absorbed by operations." },
  "pv.t2_total": { fr:"Enrichissement patrimonial net", en:"Net wealth enrichment" },
  "pv.t2_row_rendement": { fr:"Rendement sur apport à l'investissement", en:"Return on investment contribution" },
  "pv.t2_note": { fr:"L'apport à l'investissement est celui du Récapitulatif de l'onglet Bien & Financement. Les frais de l'opération (apport à l'exploitation) sont déjà absorbés par la CAF cumulée et ne sont donc pas déduits une seconde fois. Rendement affiché « — » si l'apport à l'investissement est nul ou négatif.", en:"The investment contribution is the one shown in the Summary of the Property & Financing tab. Transaction costs (operating contribution) are already absorbed by the cumulative CAF and are therefore not deducted twice. Return shown as “—” when the investment contribution is zero or negative." },
  "pv.warn_title": { fr:"Fiscalité de revente simplifiée", en:"Simplified resale tax" },
  "pv.warn_text_before": { fr:"En SCI IS, la plus-value de cession est calculée sur la", en:"In an SCI subject to corporate tax, the capital gain on disposal is calculated on the" },
  "pv.warn_valeur_nette_comptable": { fr:"valeur nette comptable", en:"net book value" },
  "pv.warn_text_mid": { fr:"(VNC = prix d'achat (FAI) − amortissements cumulés). L'impôt de revente est estimé avec le barème IS de l'onglet Régime fiscal, sans gestion de déficit ni de report. La valeur nette de revente et la plus-value latente sont", en:"(NBV = purchase price (FAI) − cumulative depreciation). Resale tax is estimated with the corporate tax (IS) scale of the Tax regime tab, without loss handling or carry-forward. Net resale value and unrealized capital gain are" },
  "pv.warn_avant_impot": { fr:"avant impôt sur la cession", en:"before tax on the disposal" },

  // ind.* — TabIndicateurs, onglet Indicateurs financiers (migration i18n phase 16/N)
  // ═══ DÉCISION DÉFINITIVE VAN/TRI (attendue depuis les phases 8/11/13/14/15) ═══
  // VAN et TRI restent des sigles français littéraux, identiques en français et en
  // anglais — jamais traduits en NPV/IRR. Justification : par cohérence totale avec
  // les 15 phases précédentes, où absolument tous les sigles comptables et financiers
  // français (EBE, REX, RCAI, CAF, IS, TVA, VNC, IR, TEG, ADI, GLI, PNO, CRD, FTDi,
  // BFR) ont été conservés identiques dans les deux langues. Introduire NPV/IRR ici
  // aurait cassé ce principe pour les deux seuls acronymes ayant un équivalent anglais
  // largement reconnu — une exception plus coûteuse à justifier et à maintenir que la
  // cohérence. Seul le texte descriptif autour (ex. "Valeur Actuelle Nette") est traduit.
  "ind.empty_title": { fr:"Aucun indicateur disponible", en:"No indicators available" },
  "ind.empty_text_before": { fr:"Renseignez au moins une année dans", en:"Enter at least one year in the" },
  "ind.empty_text_after":  { fr:"et les hypothèses (taux d'actualisation) pour calculer la VAN, le TRI et les rentabilités.", en:"tab and the assumptions (discount rate) to calculate the VAN, TRI and profitability ratios." },
  "ind.page_title":   { fr:"RÉSULTATS · INDICATEURS", en:"RESULTS · INDICATORS" },
  "ind.page_heading": { fr:"Indicateurs financiers", en:"Financial indicators" },
  "ind.page_sub_before": { fr:"VAN, TRI, rentabilités économique et financière, effet de levier. Taux d'actualisation utilisé :", en:"VAN, TRI, economic and financial profitability, leverage effect. Discount rate used:" },
  "ind.kpi_van_sub_prefix": { fr:"Taux actualisation", en:"Discount rate" },
  "ind.kpi_tri_ftdi": { fr:"TRI (FTDi seuls)", en:"TRI (FTDi only)" },
  "ind.kpi_tri_ftdi_sub": { fr:"Sans flux de revente", en:"Without resale cash flow" },
  "ind.kpi_tri_revente": { fr:"TRI avec revente", en:"TRI with resale" },
  "ind.kpi_tri_revente_sub": { fr:"VNR − IS sur plus-value", en:"VNR − capital gains tax (IS)" },
  "ind.kpi_rendement_brut_sub": { fr:"Loyers / Coût total", en:"Rent / Total cost" },
  "ind.kpi_effet_levier": { fr:"Effet de levier", en:"Leverage effect" },
  "ind.section_van_tri": { fr:"VAN — Valeur Actuelle Nette & TRI", en:"VAN — Net Present Value & TRI" },
  "ind.info_van_before": { fr:"= somme des flux de trésorerie actualisés au taux de", en:"= sum of the cash flows discounted at a rate of" },
  "ind.info_van_after":  { fr:"%. Une VAN positive signifie que l'investissement crée de la valeur au-delà du coût d'opportunité.", en:"%. A positive VAN means the investment creates value beyond the opportunity cost." },
  "ind.info_tri_simple": { fr:"rendement sur la base des flux d'exploitation uniquement (scénario de détention infinie).", en:"return based solely on operating cash flows (infinite holding scenario)." },
  "ind.info_tri_revente": { fr:"intègre le flux terminal de cession = Valeur vénale − CRD − IS sur plus-value SCI IS (25 % sur VNR − VNC). C'est l'indicateur le plus réaliste.", en:"includes the terminal disposal cash flow = Market value − CRD − capital gains tax (IS) for an SCI subject to corporate tax (25% on VNR − VNC). This is the most realistic indicator." },
  "ind.row_ftdi_actualise": { fr:"FTDi (flux actualisé)", en:"FTDi (discounted cash flow)" },
  "ind.row_van_cumulee": { fr:"VAN cumulée", en:"Cumulative VAN" },
  "ind.row_tri_periode": { fr:"TRI (sur la période)", en:"TRI (over the period)" },
  "ind.row_taux_actualisation_ref": { fr:"Taux d'actualisation (référence)", en:"Discount rate (reference)" },
  "ind.row_flux_terminal": { fr:"Flux terminal simulé (VNR − IS PV)", en:"Simulated terminal cash flow (VNR − capital gains tax)" },
  "ind.row_vnc": { fr:"↳ VNC (prix − amort. cumulés)", en:"↳ VNC (price − cumulative depreciation)" },
  "ind.row_pv_imposable": { fr:"↳ Plus-value imposable (VV − VNC)", en:"↳ Taxable capital gain (VV − VNC)" },
  "ind.row_is_sur_pv": { fr:"↳ IS sur plus-value (25 %)", en:"↳ Capital gains tax (IS) (25%)" },
  "ind.row_tri_revente_full": { fr:"TRI avec flux de revente", en:"TRI with resale cash flow" },
  "ind.row_tri_revente_detail": { fr:"FTDi + (VNR − IS sur PV)", en:"FTDi + (VNR − capital gains tax)" },
  "ind.row_gain_tri_revente": { fr:"Gain TRI grâce à la revente", en:"TRI gain from resale" },
  "ind.row_tri_vs_actu": { fr:"TRI (revente) vs taux d'actualisation", en:"TRI (resale) vs discount rate" },
  "ind.section_rentabilites": { fr:"Rentabilités", en:"Profitability ratios" },
  "ind.info_re": { fr:"(rentabilité économique) = EBE / Valeur vénale — mesure la performance de l'actif indépendamment du financement.", en:"(economic profitability) = EBE / Market value — measures the asset's performance independently of financing." },
  "ind.info_rf": { fr:"(rentabilité financière) = (EBE + résultat financier) / Capitaux propres — mesure le retour sur les fonds investis par l'actionnaire.", en:"(financial profitability) = (EBE + financial result) / Equity — measures the return on the funds invested by the shareholder." },
  "ind.info_effet_levier": { fr:"= Rf / Re — si > 1, la dette améliore la rentabilité des capitaux propres.", en:"= Rf / Re — if > 1, debt improves the return on equity." },
  "ind.row_rendement_brut_detail": { fr:"Produits / Coût total", en:"Income / Total cost" },
  "ind.row_rendement_net_detail": { fr:"EBE / Coût total", en:"EBE / Total cost" },
  "ind.row_re_full": { fr:"Re — Rentabilité économique", en:"Re — Economic profitability" },
  "ind.row_re_detail": { fr:"EBE / Valeur vénale", en:"EBE / Market value" },
  "ind.row_rf_full": { fr:"Rf — Rentabilité financière", en:"Rf — Financial profitability" },
  "ind.row_rf_detail": { fr:"(EBE + Rés. fin.) / CP", en:"(EBE + Fin. result) / Equity" },
  "ind.row_effet_levier_full": { fr:"Effet de levier (Rf / Re)", en:"Leverage effect (Rf / Re)" },
  "ind.section_synthese_prefix": { fr:"Synthèse — dernière année", en:"Summary — last year" },
  "ind.note_van_positive": { fr:"L'investissement crée de la valeur au taux de", en:"The investment creates value at a rate of" },
  "ind.note_van_negative": { fr:"L'investissement ne couvre pas le coût d'opportunité", en:"The investment does not cover the opportunity cost" },
  "ind.note_van_missing":  { fr:"Calculer en renseignant les flux", en:"Calculate by entering the cash flows" },
  "ind.note_tri_good": { fr:"TRI > taux actualisation — rentable", en:"TRI > discount rate — profitable" },
  "ind.note_tri_bad":  { fr:"TRI < taux actualisation — insuffisant", en:"TRI < discount rate — insufficient" },
  "ind.note_tri_missing": { fr:"Flux insuffisants pour calculer", en:"Insufficient cash flows to calculate" },
  "ind.note_rdt_excellent": { fr:"Excellent rendement (> 7 %)", en:"Excellent yield (> 7%)" },
  "ind.note_rdt_bon":       { fr:"Bon rendement (5-7 %)", en:"Good yield (5-7%)" },
  "ind.note_rdt_correct":   { fr:"Rendement correct (3-5 %)", en:"Fair yield (3-5%)" },
  "ind.note_rdt_faible":    { fr:"Rendement faible (< 3 %)", en:"Low yield (< 3%)" },
  "ind.label_re_synthese": { fr:"Rentabilité économique (Re)", en:"Economic profitability (Re)" },
  "ind.note_re": { fr:"Performance de l'actif indépendante du financement", en:"Asset performance independent of financing" },
  "ind.label_rf_synthese": { fr:"Rentabilité financière (Rf)", en:"Financial profitability (Rf)" },
  "ind.note_rf": { fr:"Retour sur les fonds propres investis", en:"Return on invested equity" },
  "ind.note_levier_positif": { fr:"Levier positif — la dette améliore la rentabilité", en:"Positive leverage — debt improves profitability" },
  "ind.note_levier_neutre":  { fr:"Levier neutre", en:"Neutral leverage" },
  "ind.note_levier_negatif": { fr:"Levier négatif — la dette pénalise la rentabilité", en:"Negative leverage — debt hurts profitability" },
  "ind.legend_title": { fr:"Seuils de référence (immobilier résidentiel France) :", en:"Reference thresholds (French residential property):" },
  "ind.legend_tri": { fr:"< taux actua. ↓  |  > taux actua. ✓", en:"< disc. rate ↓  |  > disc. rate ✓" },
  "ind.legend_van": { fr:"< 0 ↓  |  > 0 ✓  |  Dépend du taux d'actualisation", en:"< 0 ↓  |  > 0 ✓  |  Depends on the discount rate" },

  // graph.* — TabGraphiques, onglet Graphiques (migration i18n phase 17/N)
  // "Payback" et "Debt Service Coverage Ratio (DSCR)" restent identiques fr/en —
  // déjà des emprunts anglais standards dans la finance française. EBE/CAF/CRD/VAN/
  // TRI restent des sigles littéraux, cohérent avec toutes les phases précédentes.
  "graph.empty_title": { fr:"Aucune donnée à visualiser", en:"No data to visualise" },
  "graph.empty_text_before": { fr:"Saisissez au moins deux années dans", en:"Enter at least two years in the" },
  "graph.empty_text_after":  { fr:"pour afficher les courbes d'évolution.", en:"tab to display the trend charts." },
  "graph.empty2_text_before": { fr:"Il faut au moins", en:"You need at least" },
  "graph.empty2_strong": { fr:"2 années", en:"2 years" },
  "graph.empty2_text_after": { fr:"de données pour tracer des courbes.", en:"of data to draw charts." },
  "graph.page_title":   { fr:"RÉSULTATS · VISUELS", en:"RESULTS · VISUALS" },
  "graph.page_heading": { fr:"Graphiques", en:"Charts" },
  "graph.sub_sim_prefix":  { fr:"Projections sur", en:"Projections over" },
  "graph.sub_reel_prefix": { fr:"Courbes d'évolution sur", en:"Trend charts over" },
  "graph.sub_de": { fr:"de", en:"from" },
  "graph.sub_a":  { fr:"à", en:"to" },
  "graph.tag_simulation": { fr:"SIMULATION", en:"SIMULATION" },
  "graph.title_c1": { fr:"Évolution de l'EBE, Résultat Net et CAF", en:"Trend of EBE, Net result and CAF" },
  "graph.ylabel_montants": { fr:"Montants (€)", en:"Amounts (€)" },
  "graph.title_c2": { fr:"Évolution du ratio Charges / Produits avec moyenne", en:"Trend of the Expenses / Income ratio with average" },
  "graph.ylabel_ratio": { fr:"Ratio (%)", en:"Ratio (%)" },
  "graph.legend_moyenne": { fr:"Moyenne", en:"Average" },
  "graph.title_c3": { fr:"CAF cumulée — projection du délai de récupération (payback)", en:"Cumulative CAF — payback period projection" },
  "graph.payback_label": { fr:"Payback ≈", en:"Payback ≈" },
  "graph.payback_reached":   { fr:"Point mort atteint après {n} mois d'exploitation", en:"Break-even reached after {n} {unit} of operation" },
  "graph.payback_marker":    { fr:"Point mort : {n} mois", en:"Break-even: {n} {unit}" },
  "graph.payback_already":   { fr:"Déjà atteint au début de la période", en:"Already reached at the start of the period" },
  "graph.payback_never":     { fr:"Point mort non atteint sur la période simulée", en:"Break-even not reached over the simulated period" },
  "graph.payback_note":      { fr:"Estimation : CAF annuelles supposées réparties uniformément sur les 12 mois, durée arrondie au mois supérieur, comptée depuis le début de l'exploitation (CAF cumulée de départ = − apport).", en:"Estimate: annual CAF assumed evenly spread over 12 months, duration rounded up to the next month, counted from the start of operation (starting cumulative CAF = − down payment)." },
  "graph.title_c4": { fr:"Rendement brut et rendement net (hors financement)", en:"Gross and net yield (excluding financing)" },
  "graph.ylabel_rendement": { fr:"Rendement (%)", en:"Yield (%)" },
  "graph.legend_moyenne_brut": { fr:"Moyenne brut", en:"Average gross" },
  "graph.legend_moyenne_net":  { fr:"Moyenne net", en:"Average net" },
  "graph.title_crd_full": { fr:"Évolution du Capital Restant Dû", en:"Trend of the Outstanding Loan Balance" },
  "graph.title_c5_suffix": { fr:"hors année d'investissement", en:"excluding investment year" },
  "graph.legend_50pct_before": { fr:"50% du capital initial", en:"50% of the initial capital" },
  "graph.title_c6": { fr:"CAF et FTDi par année (hors année d'investissement)", en:"CAF and FTDi by year (excluding investment year)" },
  "graph.label_ftdi_annuel": { fr:"FTDi (annuel)", en:"FTDi (annual)" },
  "graph.title_c7_suffix": { fr:"hors année d'investissement", en:"excluding investment year" },
  "graph.legend_seuil_dscr": { fr:"Seuil DSCR = 1", en:"DSCR threshold = 1" },
  "graph.legend_moyenne_dscr": { fr:"Moyenne DSCR =", en:"Average DSCR =" },
  "graph.title_c8": { fr:"Cash flow mensuel (hors année d'investissement)", en:"Monthly cash flow (excluding investment year)" },
  "graph.ylabel_cf_mensuel": { fr:"Cash flow mensuel (€)", en:"Monthly cash flow (€)" },
  "graph.legend_moyenne_cf": { fr:"Moyenne =", en:"Average =" },
  "graph.title_c9_tri": { fr:"TRI avec revente et TRI flux — évolution sur la durée de projection", en:"TRI with resale and TRI cash flow only — trend over the projection period" },
  "graph.label_tri_revente_pct": { fr:"TRI avec revente ✦ (%)", en:"TRI with resale ✦ (%)" },
  "graph.label_tri_flux_pct":    { fr:"TRI flux seuls (%)", en:"TRI cash flow only (%)" },
  "graph.legend_seuil4": { fr:"Seuil 4% (acceptable)", en:"4% threshold (acceptable)" },
  "graph.legend_seuil8": { fr:"Seuil 8% (performant)", en:"8% threshold (strong)" },
  "graph.title_c10_van": { fr:"VAN — Valeur Actuelle Nette sur la durée de projection", en:"VAN — Net Present Value over the projection period" },
  "graph.label_van_taux": { fr:"VAN — taux", en:"VAN — rate" },
  "graph.legend_van_zero": { fr:"VAN = 0 (seuil de rentabilité)", en:"VAN = 0 (break-even threshold)" },

  "common.formule": { fr:"FORMULE", en:"FORMULA" },

  // gloss.* — TabGlossaire + getGlossaire(tl) (migration i18n phase 18/N)
  // Politique de traduction détaillée en tête de getGlossaire(). En résumé :
  // EBE/REX/RCAI/IS/CAF/VNC/SCI IS → nom identique fr/en (postes légaux/GAAP
  // français). FTDi/CRD/DSCR → nom traduit (indicateurs maison). VAN/TRI →
  // sigle gardé, nom complet traduit (décision phase 16). Termes non-sigles
  // (Re/Rf/Effet de levier/Rendement brut-net/Plus-value latente/Amortissement/
  // Ratio charges-produits/Cash flow mensuel) → traduits intégralement.
  "gloss.theme.compte_resultat": { fr:"Compte de résultat", en:"Income statement" },
  "gloss.theme.tresorerie":      { fr:"Trésorerie", en:"Cash flow" },
  "gloss.theme.plusvalue":       { fr:"Plus-value & Patrimoine", en:"Capital gain & Wealth" },
  "gloss.theme.fiscalite":       { fr:"Fiscalité SCI IS", en:"SCI IS tax regime" },

  "gloss.page_title":   { fr:"RÉFÉRENCE", en:"REFERENCE" },
  "gloss.page_heading": { fr:"Glossaire financier", en:"Financial glossary" },
  "gloss.page_sub_before":  { fr:"Définitions des termes utilisés dans Return. Les termes soulignés en pointillés", en:"Definitions of the terms used in Return. Terms underlined with a dotted line" },
  "gloss.page_sub_example": { fr:"comme ceci", en:"like this" },
  "gloss.page_sub_after":   { fr:"sont interactifs — survolez-les dans n'importe quel tableau pour afficher leur définition.", en:"are interactive — hover over them in any table to display their definition." },
  "gloss.search_placeholder": { fr:"Rechercher un terme...", en:"Search for a term..." },
  "gloss.filter_tous": { fr:"Tous les thèmes", en:"All themes" },
  "gloss.empty_search": { fr:"Aucun terme ne correspond à votre recherche.", en:"No term matches your search." },
  "gloss.seuils_label": { fr:"Seuils :", en:"Thresholds:" },
  "gloss.count_terme":   { fr:"terme", en:"term" },
  "gloss.count_termes":  { fr:"termes", en:"terms" },
  "gloss.count_affiche": { fr:"affiché", en:"displayed" },
  "gloss.count_affiches":{ fr:"affichés", en:"displayed" },
  "gloss.count_pour":    { fr:"pour", en:"for" },

  "gloss.ebe.def": { fr:"Différence entre les produits d'exploitation (loyers + charges encaissées) et les charges d'exploitation (copropriété, travaux, assurance, gérance, GLI, taxe foncière). Mesure la performance opérationnelle brute avant amortissements et financement.", en:"Difference between operating income (rent + charges collected) and operating expenses (condominium charges, renovation works, insurance, management, GLI, property tax). Measures gross operating performance before depreciation and financing." },
  "gloss.ebe.formule": { fr:"EBE = Produits d'exploitation − Charges d'exploitation", en:"EBE = Operating income − Operating expenses" },
  "gloss.ebe.seuil": { fr:"Un EBE positif est le minimum requis. Plus il est élevé, plus le bien génère de ressources.", en:"A positive EBE is the minimum required. The higher it is, the more resources the property generates." },

  "gloss.rex.def": { fr:"Résultat après déduction des dotations aux amortissements comptables de l'EBE. En SCI à l'IS, l'amortissement réduit le résultat imposable, ce qui est l'un des principaux avantages de ce régime.", en:"Result after deducting accounting depreciation allowances from EBE. In an SCI subject to corporate tax, depreciation reduces the taxable result, which is one of the main advantages of this regime." },
  "gloss.rex.formule": { fr:"REX = EBE − Dotation aux amortissements", en:"REX = EBE − Depreciation allowance" },

  "gloss.rcai.def": { fr:"Résultat après prise en compte des charges financières (intérêts d'emprunt et ADI). C'est la base de calcul de l'Impôt sur les Sociétés (IS).", en:"Result after taking financial expenses (loan interest and ADI) into account. This is the basis for calculating corporate tax (IS)." },
  "gloss.rcai.formule": { fr:"RCAI = REX + Résultat financier = REX − Intérêts − ADI", en:"RCAI = REX + Financial result = REX − Interest − ADI" },
  "gloss.rcai.seuil": { fr:"Si RCAI ≤ 0, aucun IS n'est dû. Le déficit est reportable.", en:"If RCAI ≤ 0, no corporate tax (IS) is due. Losses can be carried forward." },

  "gloss.is.def": { fr:"Impôt dû par la SCI sur son résultat comptable. Taux réduit de 15 % sur les premiers 42 500 € de bénéfice (PME), puis 25 % au-delà. En pratique, l'amortissement ramène souvent le RCAI à zéro.", en:"Tax owed by the SCI on its accounting profit. Reduced rate of 15% on the first €42,500 of profit (SME), then 25% beyond that. In practice, depreciation often reduces RCAI to zero." },
  "gloss.is.formule": { fr:"IS = 15 % × min(RCAI, 42 500 €) + 25 % × max(0, RCAI − 42 500 €)", en:"IS = 15% × min(RCAI, €42,500) + 25% × max(0, RCAI − €42,500)" },

  "gloss.caf.def": { fr:"Ressource interne générée par l'exploitation. Mesure la capacité réelle de l'investissement à générer de la trésorerie. C'est le résultat net auquel on réintègre l'amortissement (charge non décaissée).", en:"Internal resource generated by operations. Measures the investment's actual capacity to generate cash. It is the net result with depreciation (a non-cash expense) added back." },
  "gloss.caf.formule": { fr:"CAF = Résultat net + Dotation aux amortissements", en:"CAF = Net result + Depreciation allowance" },
  "gloss.caf.seuil": { fr:"Une CAF positive signifie que le bien génère plus de trésorerie qu'il n'en consomme.", en:"A positive CAF means the property generates more cash than it consumes." },

  "gloss.ftdi.nom": { fr:"Flux de Trésorerie Disponible après frais financiers", en:"Available Cash Flow After Financing" },
  "gloss.ftdi.def": { fr:"Trésorerie nette dégagée après remboursement du capital emprunté. Représente le flux de trésorerie réellement disponible pour l'investisseur chaque année, avant tout effort d'épargne complémentaire.", en:"Net cash generated after repayment of the borrowed principal. Represents the actual cash flow available to the investor each year, before any additional personal contribution." },
  "gloss.ftdi.formule": { fr:"FTDi = CAF − Capital remboursé", en:"FTDi = CAF − Principal repaid" },
  "gloss.ftdi.seuil": { fr:"FTDi positif : l'investissement s'autofinance. FTDi négatif : l'investisseur doit compléter de sa poche.", en:"Positive FTDi: the investment is self-financing. Negative FTDi: the investor must contribute out of pocket." },

  "gloss.dscr.def": { fr:"Ratio de couverture de l'annuité par la CAF. Mesure la capacité de la CAF à couvrir les remboursements de dette (capital + intérêts + ADI). Un indicateur clé utilisé par les banques pour évaluer la solidité d'un investissement locatif.", en:"Debt service coverage ratio. Measures the CAF's ability to cover debt repayments (principal + interest + ADI). A key indicator used by banks to assess the strength of a rental investment." },
  "gloss.dscr.formule": { fr:"DSCR = CAF / Annuité totale (capital + intérêts + ADI)", en:"DSCR = CAF / Total debt service (principal + interest + ADI)" },
  "gloss.dscr.seuil": { fr:"≥ 1.0 : annuité entièrement couverte ✓ | 0.6–1.0 : couverture partielle | < 0.6 : effort d'épargne important requis", en:"≥ 1.0: debt service fully covered ✓ | 0.6–1.0: partial coverage | < 0.6: significant savings effort required" },

  "gloss.crd.nom": { fr:"Capital Restant Dû", en:"Outstanding Loan Balance" },
  "gloss.crd.def": { fr:"Montant de capital encore dû à la banque à la fin d'une année donnée. Diminue progressivement à chaque échéance mensuelle. Utilisé pour calculer la valeur nette de revente.", en:"Amount of principal still owed to the bank at the end of a given year. Decreases progressively with each monthly repayment. Used to calculate the net resale value." },
  "gloss.crd.formule": { fr:"CRD(n) = CRD(n-1) − Capital remboursé(n)", en:"CRD(n) = CRD(n-1) − Principal repaid(n)" },

  "gloss.cf_mensuel.def": { fr:"Cash flow moyen mensuel calculé en divisant le FTDi annuel par 12. Un indicateur intuitif pour évaluer l'effort d'épargne mensuel ou le bénéfice net mensuel d'un investissement.", en:"Average monthly cash flow calculated by dividing the annual FTDi by 12. An intuitive indicator for assessing the monthly savings effort or the net monthly benefit of an investment." },
  "gloss.cf_mensuel.formule": { fr:"Cash flow mensuel = FTDi / 12", en:"Monthly cash flow = FTDi / 12" },
  "gloss.cf_mensuel.seuil": { fr:"Positif : l'investissement rapporte chaque mois. Négatif : un effort d'épargne mensuel est nécessaire.", en:"Positive: the investment pays out each month. Negative: a monthly savings effort is required." },

  "gloss.van.nom": { fr:"Valeur Actuelle Nette", en:"Net Present Value" },
  "gloss.van.def": { fr:"Somme des flux de trésorerie futurs actualisés au taux d'actualisation choisi, diminuée de l'investissement initial. Mesure la création de valeur en tenant compte de la valeur temporelle de l'argent.", en:"Sum of future cash flows discounted at the chosen discount rate, minus the initial investment. Measures the creation of wealth taking into account the time value of money." },
  "gloss.van.formule": { fr:"VAN = Σ [FTDi(n) / (1 + taux)^n] − Investissement initial", en:"VAN = Σ [FTDi(n) / (1 + rate)^n] − Initial investment" },
  "gloss.van.seuil": { fr:"VAN > 0 : l'investissement crée de la valeur au-delà du coût d'opportunité. VAN < 0 : rentabilité insuffisante.", en:"VAN > 0: the investment creates value beyond the opportunity cost. VAN < 0: insufficient return." },

  "gloss.tri.nom": { fr:"Taux de Rendement Interne", en:"Internal Rate of Return" },
  "gloss.tri.def": { fr:"Taux d'actualisation pour lequel la VAN est nulle. Return calcule deux TRI : (1) TRI FTDi seuls — basé uniquement sur les flux d'exploitation ; (2) TRI avec revente — intègre en flux terminal la valeur vénale nette du remboursement du prêt et de l'IS sur plus-value SCI IS (25 % sur VNR − VNC). Le TRI avec revente est le plus réaliste.", en:"Discount rate at which the VAN equals zero. Return calculates two TRIs: (1) TRI FTDi only — based solely on operating cash flows; (2) TRI with resale — includes as a terminal cash flow the market value net of the loan repayment and the capital gains tax (IS) for an SCI subject to corporate tax (25% on VNR − VNC). TRI with resale is the most realistic." },
  "gloss.tri.formule": { fr:"TRI avec revente : flux terminal = VNR − IS×(VNR−VNC) | VNC = prix d'achat − Σ amortissements", en:"TRI with resale: terminal cash flow = VNR − IS×(VNR−VNC) | VNC = purchase price − Σ depreciation" },
  "gloss.tri.seuil": { fr:"TRI > taux d'actualisation : investissement rentable. À comparer au rendement d'un placement alternatif.", en:"TRI > discount rate: profitable investment. Compare against the return of an alternative investment." },

  "gloss.re.nom": { fr:"Rentabilité Économique", en:"Economic Profitability" },
  "gloss.re.def": { fr:"Mesure la performance de l'actif immobilier indépendamment de son financement. Rapporte l'EBE à la valeur vénale du bien.", en:"Measures the performance of the property asset independently of how it is financed. Relates EBE to the property's market value." },
  "gloss.re.formule": { fr:"Re = EBE / Valeur vénale", en:"Re = EBE / Market value" },
  "gloss.re.seuil": { fr:"> 5 % : bon. > 7 % : excellent.", en:"> 5%: good. > 7%: excellent." },

  "gloss.rf.nom": { fr:"Rentabilité Financière", en:"Financial Profitability" },
  "gloss.rf.def": { fr:"Mesure le retour sur les fonds propres investis par l'actionnaire. Intègre l'effet du financement par la dette.", en:"Measures the return on equity invested by the shareholder. Captures the effect of debt financing." },
  "gloss.rf.formule": { fr:"Rf = (EBE + Résultat financier) / Capitaux propres", en:"Rf = (EBE + Financial result) / Equity" },

  "gloss.effet_levier.nom": { fr:"Effet de levier financier", en:"Financial leverage effect" },
  "gloss.effet_levier.def": { fr:"Rapport entre la rentabilité financière et la rentabilité économique. Mesure l'impact de la dette sur le retour sur capitaux propres. Un effet de levier > 1 signifie que la dette amplifie positivement la rentabilité.", en:"Ratio between financial profitability and economic profitability. Measures the impact of debt on the return on equity. A leverage effect > 1 means debt positively amplifies the return." },
  "gloss.effet_levier.formule": { fr:"Effet de levier = Rf / Re", en:"Leverage effect = Rf / Re" },
  "gloss.effet_levier.seuil": { fr:"> 1 : la dette améliore la rentabilité des capitaux propres. < 1 : la dette pénalise la rentabilité.", en:"> 1: debt improves the return on equity. < 1: debt hurts profitability." },

  "gloss.rendement_brut.nom": { fr:"Rendement locatif brut", en:"Gross rental yield" },
  "gloss.rendement_brut.def": { fr:"Rapport entre les produits d'exploitation annuels et le coût total d'acquisition. Un indicateur simple et rapide pour comparer des biens, sans tenir compte des charges ni du financement.", en:"Ratio between annual operating income and the total acquisition cost. A simple, quick indicator for comparing properties, without accounting for expenses or financing." },
  "gloss.rendement_brut.formule": { fr:"Rendement brut = Produits d'exploitation / Coût total d'acquisition", en:"Gross yield = Operating income / Total acquisition cost" },
  "gloss.rendement_brut.seuil": { fr:"< 4 % : faible | 4–6 % : correct | > 6 % : bon | > 8 % : excellent", en:"< 4%: low | 4–6%: fair | > 6%: good | > 8%: excellent" },

  "gloss.rendement_net.nom": { fr:"Rendement locatif net", en:"Net rental yield" },
  "gloss.rendement_net.def": { fr:"Rapport entre l'EBE annuel et le coût total d'acquisition. Plus précis que le rendement brut car il tient compte des charges d'exploitation.", en:"Ratio between the annual EBE and the total acquisition cost. More accurate than the gross yield since it accounts for operating expenses." },
  "gloss.rendement_net.formule": { fr:"Rendement net = EBE / Coût total d'acquisition", en:"Net yield = EBE / Total acquisition cost" },
  "gloss.rendement_net.seuil": { fr:"< 3 % : faible | 3–5 % : correct | > 5 % : bon", en:"< 3%: low | 3–5%: fair | > 5%: good" },

  "gloss.plus_value_latente.def": { fr:"Gain patrimonial non réalisé correspondant à la différence entre la valeur vénale actuelle estimée et le prix d'achat initial. Dite « latente » car elle ne devient effective qu'au moment de la revente.", en:"Unrealised wealth gain corresponding to the difference between the current estimated market value and the initial purchase price. It is called 'latent' because it only becomes effective at the time of sale." },
  "gloss.plus_value_latente.formule": { fr:"Plus-value latente = Valeur vénale − Prix d'achat", en:"Latent capital gain = Market value − Purchase price" },

  "gloss.vnr.nom": { fr:"Valeur Nette de Revente", en:"Net Resale Value" },
  "gloss.vnr.def": { fr:"Produit net qu'obtiendrait l'investisseur en vendant le bien et en soldant le crédit en cours. C'est la valeur patrimoniale réellement disponible à la revente (avant fiscalité sur la plus-value).", en:"Net proceeds the investor would obtain by selling the property and repaying the outstanding loan. This is the actual wealth value available upon resale (before capital gains tax)." },
  "gloss.vnr.formule": { fr:"VNR = Valeur vénale estimée − Capital restant dû (CRD)", en:"VNR = Estimated market value − Outstanding loan balance (CRD)" },

  "gloss.sci_is.def": { fr:"Structure juridique permettant de détenir un bien à plusieurs associés, soumise à l'Impôt sur les Sociétés. Avantage principal : déductibilité des amortissements comptables, réduisant fortement la fiscalité annuelle. Inconvénient : fiscalité plus lourde sur la plus-value de cession (calculée sur la VNC).", en:"Legal structure allowing a property to be held by several co-owners, subject to corporate tax. Main advantage: deductibility of accounting depreciation, greatly reducing the annual tax burden. Drawback: heavier taxation on the capital gain upon disposal (calculated on the VNC)." },

  "gloss.amortissement.terme": { fr:"Amortissement", en:"Depreciation" },
  "gloss.amortissement.nom": { fr:"Amortissement comptable", en:"Accounting depreciation" },
  "gloss.amortissement.def": { fr:"Dépréciation comptable du bien étalée sur sa durée d'utilité (20-30 ans). En SCI à l'IS, cette charge comptable est déductible du résultat imposable, réduisant ou annulant l'IS même quand l'EBE est positif.", en:"Accounting depreciation of the property spread over its useful life (20-30 years). In an SCI subject to corporate tax, this accounting expense is deductible from the taxable result, reducing or cancelling out the corporate tax even when the EBE is positive." },
  "gloss.amortissement.formule": { fr:"Dotation annuelle = Base amortissable / Durée d'amortissement", en:"Annual allowance = Depreciable base / Depreciation period" },
  "gloss.amortissement.seuil": { fr:"Base amortissable = 80 % du prix d'achat (hors terrain) + travaux d'acquisition", en:"Depreciable base = 80% of the purchase price (excluding land) + acquisition renovation works" },

  "gloss.vnc.nom": { fr:"Valeur Nette Comptable", en:"Net Book Value" },
  "gloss.vnc.def": { fr:"Valeur du bien dans les comptes après déduction des amortissements cumulés. En SCI à l'IS, la plus-value de cession est calculée sur l'écart entre le prix de vente et la VNC — pas le prix d'achat. Plus l'amortissement est élevé, plus la plus-value imposable l'est aussi.", en:"Value of the property in the accounting records after deducting cumulative depreciation. In an SCI subject to corporate tax, the capital gain on disposal is calculated on the difference between the sale price and the VNC — not the purchase price. The higher the depreciation, the higher the taxable capital gain." },
  "gloss.vnc.formule": { fr:"VNC = Prix d'achat (FAI) − Amortissements cumulés", en:"NBV = Purchase price (FAI) − Cumulative depreciation" },

  "gloss.ratio_charges.terme": { fr:"Ratio charges/produits", en:"Expenses/income ratio" },
  "gloss.ratio_charges.nom": { fr:"Ratio charges sur produits", en:"Expenses to income ratio" },
  "gloss.ratio_charges.def": { fr:"Part des charges d'exploitation dans les produits d'exploitation. Un indicateur de la maîtrise des coûts d'exploitation.", en:"Share of operating expenses in operating income. An indicator of operating cost control." },
  "gloss.ratio_charges.formule": { fr:"Ratio = Charges d'exploitation / Produits d'exploitation", en:"Ratio = Operating expenses / Operating income" },
  "gloss.ratio_charges.seuil": { fr:"< 30 % : excellent | 30–40 % : correct | > 40 % : charges élevées à surveiller", en:"< 30%: excellent | 30–40%: fair | > 40%: high expenses to monitor" },

  // dashboard.* — Dashboard / portefeuille (migration i18n phase 19/N)
  // Dernier composant hardcodé avant clôture de la migration complète (avec Synthèse IA, §7/8 — vérification de conformité, pas de migration de contenu).
  "dashboard.fallback_prenom":     { fr:"Investisseur", en:"Investor" },
  "dashboard.group_globale":       { fr:"Vue globale", en:"Overview" },
  "dashboard.nav_portefeuille":    { fr:"Portefeuille", en:"Portfolio" },
  "dashboard.nav_bureau":          { fr:"Bureau", en:"Overview" },
  "dashboard.cta_new_analyse_top": { fr:"+ Nouvelle Analyse", en:"+ New Analysis" },
  "dashboard.cta_new_sim_top":     { fr:"+ Nouvelle Simulation", en:"+ New Simulation" },
  "dashboard.fallback_mon_profil": { fr:"Mon profil", en:"My profile" },
  "dashboard.fallback_no_identity":{ fr:"Identité non renseignée", en:"Identity not provided" },
  "dashboard.eyebrow":             { fr:"TABLEAU DE BORD", en:"DASHBOARD" },
  "dashboard.greeting":            { fr:"Bonjour,", en:"Hello," },
  "dashboard.cta_compare":         { fr:"Comparer mes biens", en:"Compare my properties" },
  "dashboard.kpi_biens":           { fr:"Biens en portefeuille", en:"Properties in portfolio" },
  "dashboard.kpi_annees":          { fr:"Années de données", en:"Years of data" },
  "dashboard.kpi_caf_totale":      { fr:"CAF cumulée totale", en:"Total cumulative CAF" },
  "dashboard.kpi_rendement_moyen": { fr:"Rendement brut moyen", en:"Average gross yield" },
  "dashboard.completion_bien":     { fr:"bien", en:"property" },
  "dashboard.completion_biens":    { fr:"biens", en:"properties" },
  "dashboard.completion_complet":  { fr:"complet", en:"complete" },
  "dashboard.completion_complets": { fr:"complets", en:"complete" },
  "dashboard.empty_title":         { fr:"Votre portefeuille est vide", en:"Your portfolio is empty" },
  "dashboard.empty_text":          { fr:"Créez votre première analyse pour commencer à piloter votre investissement immobilier SCI à l'IS.", en:"Create your first analysis to start managing your SCI (corporate-tax property company) real estate investment." },
  "dashboard.cta_new_analyse":     { fr:"Nouvelle analyse", en:"New analysis" },
  "dashboard.cta_import":          { fr:"Importer un export", en:"Import an export" },
  "dashboard.card_aria_delete":    { fr:"Supprimer", en:"Delete" },
  "dashboard.card_bien_sans_nom":  { fr:"Bien sans nom", en:"Unnamed property" },
  "dashboard.card_tag_achat":      { fr:"Achat", en:"Purchase" },
  "dashboard.card_tag_exploit":    { fr:"Exploit.", en:"Operation" },
  "dashboard.confirm_delete_before":{ fr:"Supprimer «", en:"Delete «" },
  "dashboard.confirm_delete_after": { fr:"» ? Irréversible.", en:"»? This cannot be undone." },
  "dashboard.btn_delete":          { fr:"Supprimer", en:"Delete" },
  "workspace.btn_create_retro":    { fr:"Créer le rétrospectif", en:"Create the retrospective" },
  "workspace.btn_create_retro_title": { fr:"Crée une nouvelle étude rétrospective du même bien, à remplir avec les données réelles", en:"Creates a new retrospective study of the same property, to be filled with actual data" },
  "dashboard.kpi_rendement_brut":  { fr:"Rendement brut", en:"Gross yield" },
  "dashboard.kpi_caf_derniere":    { fr:"CAF dernière an.", en:"CAF last yr." },
  "dashboard.kpi_caf_cumulee":     { fr:"CAF cumulée", en:"Cumulative CAF" },
  "dashboard.kpi_van":             { fr:"VAN", en:"VAN" },
  "dashboard.no_annual_data":      { fr:"Aucune donnée annuelle — saisissez au moins une année.", en:"No annual data — enter at least one year." },
  "dashboard.annee_saisie":        { fr:"année", en:"year" },
  "dashboard.annees_saisies":      { fr:"années", en:"years" },
  "dashboard.saisie":              { fr:"saisie", en:"entered" },
  "dashboard.saisies":             { fr:"saisies", en:"entered" },
  "dashboard.cta_analyser":        { fr:"Analyser →", en:"Analyse →" },
  "dashboard.card_new_analyse_desc":{ fr:"Comptabilité réelle", en:"Actual accounting" },
  "dashboard.cta_new_sim":         { fr:"Nouvelle simulation", en:"New simulation" },
  "dashboard.card_new_sim_desc":   { fr:"Projections hypothèses", en:"Assumption-based projections" },
  "dashboard.version_prefix":      { fr:"VERSION", en:"VERSION" },

  // synthese.* — TabSynthese, chrome UI (migration i18n phase 20/N — dernière phase)
  // Le contenu généré par Claude (synthese, note) et le prompt buildPrompt() restent
  // toujours en français, quelle que soit la langue de l'interface — Standard i18n §7/§8.
  // Seul le chrome (titres, boutons, labels, messages d'état) est migré ici.
  "synthese.eyebrow":          { fr:"ANALYSE IA", en:"AI ANALYSIS" },
  "synthese.subtitle":         { fr:"Analyse automatique de votre investissement par Claude (Anthropic). La synthèse est générée à partir de vos données réelles saisies dans Return.", en:"Automatic analysis of your investment by Claude (Anthropic). The summary is generated from the real data you entered in Return." },
  "synthese.subtitle_projection": { fr:"Analyse automatique de votre projection par Claude (Anthropic). La synthèse est générée à partir des hypothèses saisies dans Return : il s'agit d'estimations, pas de résultats réalisés.", en:"Automatic analysis of your projection by Claude (Anthropic). The summary is generated from the assumptions you entered in Return: these are estimates, not actual results." },
  "synthese.note_caveat_projection": { fr:"Note indicative : elle porte sur une projection fondée sur des hypothèses, pas sur des résultats réalisés.", en:"Indicative score: it concerns a projection based on assumptions, not on actual results." },
  // retroSignal.* — Sprint 18 : complétude et lisibilité des données du mode Rétrospectif
  "retroSignal.titre":            { fr:"Données annuelles incomplètes ou à vérifier — lisez les indicateurs concernés avec prudence.", en:"Annual data incomplete or to be checked — read the affected indicators with caution." },
  "retroSignal.charges_absentes": { fr:"Charges non renseignées (comptées pour 0 €) :", en:"Charges not filled in (counted as €0):" },
  "retroSignal.annees_vides":     { fr:"Année sans aucune donnée :", en:"Year with no data at all:" },
  "retroSignal.trous":            { fr:"Année absente de la séquence (comptée comme flux nul dans la VAN et les TRI, ignorée des cumuls) :", en:"Year missing from the sequence (counted as a zero cash flow in NPV and IRR, ignored in cumulative totals):" },
  "retroSignal.invalides":        { fr:"Valeur mal formée :", en:"Malformed value:" },
  "retroSignal.lu_comme":         { fr:"lu comme", en:"read as" },
  "retroSignal.et_autres":        { fr:"et {n} autre(s)", en:"and {n} more" },
  "retroSignal.concernes":        { fr:"Indicateurs concernés :", en:"Affected indicators:" },
  "retroSignal.conditionnels":    { fr:"Concernés sous condition :", en:"Affected under conditions:" },
  "retroSignal.cond.is":          { fr:"(seulement s'il est estimé, c'est-à-dire non saisi)", en:"(only if estimated, i.e. not entered)" },
  "retroSignal.cond.capital":     { fr:"(seulement si le capital remboursé est saisi)", en:"(only if the principal repaid is entered)" },
  "retroSignal.non_concernes":    { fr:"Non concernés :", en:"Not affected:" },
  "retroSignal.limite":           { fr:"Les chiffres affichés ne sont pas modifiés : ils reflètent les données saisies, sans vérification ni certification.", en:"The figures shown are unchanged: they reflect the data entered, with no verification or certification." },
  "retroSignal.cta":              { fr:"Compléter les données", en:"Complete the data" },
  "retroSignal.cta_aria":         { fr:"Ouvrir la comptabilité pour compléter ou corriger les données annuelles", en:"Open the accounting tab to complete or correct the annual data" },
  "retroSignal.field_invalid_before": { fr:"Format non valide — lu comme", en:"Invalid format — read as" },
  "retroSignal.field_invalid_after":  { fr:"par le calcul", en:"by the calculation" },
  "retroSignal.annee_charges_absentes": { fr:"Aucune charge n'est renseignée pour cette année : l'EBE et les indicateurs qui en dépendent ne tiennent compte d'aucune charge. Saisissez 0 si l'année n'a réellement aucune charge.", en:"No charge is filled in for this year: EBITDA and the indicators that depend on it take no charge into account. Enter 0 if the year really had no charges." },
  "synthese.note_caveat_retro_incomplete": { fr:"Note provisoire : certaines données annuelles sont absentes ou mal formées ; les indicateurs concernés sont à lire avec prudence. Complétez-les pour une note plus fiable.", en:"Provisional score: some annual data are missing or malformed; the affected indicators should be read with caution. Complete them for a more reliable score." },
  "retroSignal.fam.produits": { fr:"Produits (loyers)", en:"Income (rents)" },
  "retroSignal.fam.rendement_brut": { fr:"Rendement brut", en:"Gross yield" },
  "retroSignal.fam.charges": { fr:"Charges et ratio charges/produits", en:"Charges and charges-to-income ratio" },
  "retroSignal.fam.ebe": { fr:"EBE et rendements dérivés (rendement net, rentabilité économique)", en:"EBITDA and derived yields (net yield, economic return)" },
  "retroSignal.fam.rex": { fr:"Résultat d'exploitation", en:"Operating result" },
  "retroSignal.fam.rcai": { fr:"RCAI", en:"Pre-tax current result (RCAI)" },
  "retroSignal.fam.is": { fr:"IS", en:"Corporate tax" },
  "retroSignal.fam.resultat_net": { fr:"Résultat net", en:"Net result" },
  "retroSignal.fam.caf": { fr:"CAF (annuelle et cumulée) et enrichissement", en:"Cash flow (CAF, annual and cumulative) and enrichment" },
  "retroSignal.fam.flux": { fr:"FTDi et cash-flow", en:"FTDi and cash flow" },
  "retroSignal.fam.dscr": { fr:"DSCR", en:"DSCR" },
  "retroSignal.fam.valorisation": { fr:"VAN et TRI", en:"NPV and IRR" },
  "retroSignal.fam.levier": { fr:"Rentabilité financière et effet de levier", en:"Financial return and leverage effect" },
  "retroSignal.fam.financement": { fr:"Intérêts, assurance emprunteur et annuités", en:"Interest, borrower insurance and loan payments" },
  "retroSignal.fam.dotation": { fr:"Dotation aux amortissements", en:"Depreciation allowance" },
  "retroSignal.fam.capital": { fr:"Capital remboursé et CRD", en:"Principal repaid and outstanding debt (CRD)" },
  "retroSignal.fam.vnr": { fr:"Valeur nette de revente", en:"Net resale value" },
  "retroSignal.fam.patrimoine": { fr:"Valeur vénale et plus-value latente", en:"Market value and unrealised gain" },
  "synthese.note_caveat_incomplete": { fr:"Note provisoire : des charges détaillées ne sont pas renseignées, les indicateurs sensibles aux charges peuvent être surestimés. Renseignez-les pour une note plus fiable.", en:"Provisional score: some detailed charges are not filled in, so charge-sensitive indicators may be overstated. Fill them in for a more reliable score." },
  "synthese.empty_title":      { fr:"Données insuffisantes", en:"Insufficient data" },
  "synthese.empty_text_before":{ fr:"Saisissez au moins une année complète (loyers, charges, intérêts) dans", en:"Enter at least one complete year (rent, expenses, interest) in" },
  "synthese.empty_text_after": { fr:"pour générer une synthèse.", en:"to generate a summary." },
  "synthese.ctx_bien":         { fr:"Bien", en:"Property" },
  "synthese.ctx_annees":       { fr:"Années", en:"Years" },
  "synthese.ctx_an":           { fr:"an", en:"yr" },
  "synthese.ctx_ans":          { fr:"ans", en:"yrs" },
  "synthese.ctx_dscr_moyen":   { fr:"DSCR moyen", en:"Average DSCR" },
  "synthese.cta_generer":      { fr:"Générer la synthèse IA", en:"Generate AI summary" },
  "synthese.loading":          { fr:"Claude analyse votre investissement...", en:"Claude is analysing your investment..." },
  "synthese.error_suffix":     { fr:"Vérifiez votre connexion et réessayez.", en:"Check your connection and try again." },
  "synthese.error_api":        { fr:"Erreur API", en:"API error" },
  "synthese.note_globale":     { fr:"Note globale de l'investissement", en:"Overall investment score" },
  "synthese.note_excellent":   { fr:"Excellent investissement — performance au-dessus des standards du marché.", en:"Excellent investment — performance above market standards." },
  "synthese.note_bon":         { fr:"Bon investissement — quelques points d'amélioration possibles.", en:"Good investment — a few areas for improvement." },
  "synthese.note_correct":     { fr:"Investissement correct — vigilance recommandée sur certains indicateurs.", en:"Fair investment — caution recommended on some indicators." },
  "synthese.note_a_surveiller":{ fr:"Investissement à surveiller — des ajustements seraient bénéfiques.", en:"Investment to monitor — adjustments would be beneficial." },
  "synthese.cta_regenerer":    { fr:"Regénérer", en:"Regenerate" },
  "synthese.genere_par":       { fr:"Généré par Claude (Anthropic) ·", en:"Generated by Claude (Anthropic) ·" },

  // header.* — Conformité Header & Sidebar v3.3 (écarts 3 à 9 de l'audit)
  "header.save_idle":    { fr:"Sauvegarde auto", en:"Auto-save" },
  "header.save_saving":  { fr:"Enregistrement…", en:"Saving…" },
  "header.save_saved":   { fr:"Sauvegardé", en:"Saved" },
  // chargesSignal.* — Sprint 16 : signal « charges incomplètes » sur les vues de résultats d'une Projection
  "chargesSignal.titre":        { fr:"Charges incomplètes — ces résultats peuvent être surestimés.", en:"Incomplete charges — these results may be overstated." },
  "chargesSignal.manquants":    { fr:"Non renseigné :", en:"Not filled in:" },
  "chargesSignal.invalides":    { fr:"Montant invalide :", en:"Invalid amount:" },
  "chargesSignal.explication":  { fr:"Ces postes sont comptés pour 0 € dans les calculs. Les chiffres reflètent vos hypothèses actuelles, qui sont incomplètes.", en:"These items are counted as €0 in the calculations. The figures reflect your current assumptions, which are incomplete." },
  "chargesSignal.cta":          { fr:"Renseigner les charges", en:"Fill in the charges" },
  "chargesSignal.cta_aria":     { fr:"Ouvrir les hypothèses de projection pour renseigner les charges", en:"Open the projection assumptions to fill in the charges" },
  "chargesSignal.perimetre.perf":        { fr:"Concerne ici : charges, EBE, résultat net, CAF et rendement net. Les loyers et le rendement brut ne sont pas concernés.", en:"Affects here: charges, EBITDA, net income, cash flow (CAF) and net yield. Rents and gross yield are not affected." },
  "chargesSignal.perimetre.flux":        { fr:"Concerne ici : CAF, flux de trésorerie après dette et DSCR. Les annuités et le capital remboursé ne sont pas concernés.", en:"Affects here: CAF, cash flow after debt service and DSCR. Loan payments and principal repaid are not affected." },
  "chargesSignal.perimetre.plusvalue":   { fr:"Concerne ici : CAF cumulée et enrichissement. La plus-value elle-même n'est pas concernée.", en:"Affects here: cumulative CAF and enrichment. The capital gain itself is not affected." },
  "chargesSignal.perimetre.indicateurs": { fr:"Concerne ici : TRI, VAN, rendement net, rentabilités et effet de levier. Le rendement brut n'est pas concerné.", en:"Affects here: IRR, NPV, net yield, returns and leverage effect. Gross yield is not affected." },
  "chargesSignal.perimetre.graphiques":  { fr:"Concerne ici : les courbes de CAF, de flux, de DSCR, de charges et de rendement net.", en:"Affects here: the CAF, cash-flow, DSCR, charges and net-yield curves." },
  "chargesSignal.perimetre.synthese_resultats": { fr:"Concerne ici : CAF cumulée, point mort et enrichissement. La valeur vénale, la plus-value et la valeur nette de revente ne sont pas concernées.", en:"Affects here: cumulative CAF, break-even and enrichment. Market value, capital gain and net resale value are not affected." },
  "chargesSignal.perimetre.synthese":    { fr:"Concerne ici : EBE, résultat net, CAF, TRI, VAN, DSCR, ainsi que le commentaire généré à partir de ces chiffres.", en:"Affects here: EBITDA, net income, CAF, IRR, NPV, DSCR, and the commentary generated from these figures." },
};

// Fonction t() — source de vérité, fallback fr, fallback clé brute si absente
function t(key, locale){
  const entry = STRINGS[key];
  if(!entry) return key;
  return entry[locale] || entry["fr"] || key;
}

// Date localisée — en-GB (jamais en-US), jamais utilisée par exportPDF (toujours fr-FR, §7)
function fdate(isoString, locale){
  if(!isoString) return "—";
  try{
    return new Date(isoString).toLocaleDateString(
      locale==="en" ? "en-GB" : "fr-FR",
      { day:"2-digit", month:"short", year:"numeric" }
    );
  } catch { return isoString; }
}

// Nombre localisé — devise toujours en euros, quelle que soit la langue (§6)
function fnumber(n, locale, suffix=""){
  if(n===null||n===undefined||isNaN(n)) return "—";
  return new Intl.NumberFormat(locale==="en" ? "en-GB" : "fr-FR").format(Math.round(n)) + suffix;
}

// Date du jour, longue, localisée — Header & Sidebar v3.3 §3 (écart #3 de l'audit)
function getToday(locale){
  return new Date().toLocaleDateString(
    locale==="en" ? "en-GB" : "fr-FR",
    { weekday:"long", day:"numeric", month:"long", year:"numeric" }
  );
}

// Heure courte "HH:mm", localisée — pour l'horodatage de l'indicateur de sauvegarde (écart #6)
function fheure(locale){
  return new Date().toLocaleTimeString(
    locale==="en" ? "en-GB" : "fr-FR",
    { hour:"2-digit", minute:"2-digit" }
  );
}

const LocaleContext = createContext({ locale:"fr", setLocale:()=>{} });

function LocaleProvider({ children }){
  // Lecture directe localStorage (pas useLocalStorage) — un changement de langue
  // n'est pas une sauvegarde de donnée métier, ne doit pas déclencher "ls-saved"
  // ni l'indicateur de sauvegarde auto du header.
  const [locale, setLocaleState] = useState(()=>{
    try{
      const v = localStorage.getItem("ys-locale");
      return (v==="fr"||v==="en") ? v : "fr";
    } catch { return "fr"; }
  });

  const setLocale = useCallback((lang)=>{
    setLocaleState(lang);
    try{ localStorage.setItem("ys-locale", lang); } catch {}
  },[]);

  return (
    <LocaleContext.Provider value={{ locale, setLocale }}>
      {children}
    </LocaleContext.Provider>
  );
}

function useLocale(){ return useContext(LocaleContext); }


// ─── OWNER_ID — constante fictive stable (Séquence de Développement Standard, étape 1) ──
// Ne dépend jamais d'une donnée éditable du profil (ex: email) — sera remplacée par
// auth.uid() à la migration Supabase (étape 2), sans toucher au reste du code.
const CURRENT_OWNER_ID = "stonelens-local-user";

// ─── PROFIL & BIENS — STATE INITIAL ──────────────────────────────────────────
const initProfil = () => ({
  prenom:"", nom:"", email:"", photo:"",
  statut:"actif", // "actif" | "suspendu" — sans effet en local, anticipe Authentification & Gestion de Compte Standard §9/§10
  plan:"Gratuit", // Header & Sidebar v3.3 §4 — champ obligatoire de Mon Profil ; pas de Stripe branché (étape 5 non atteinte), défaut fixe en attendant
  couleur:"", // Header & Sidebar v3.3 §4 — couleur d'identité choisie (vide = repli algorithmique déterministe, voir avatarColor())
  icone:"",   // Header & Sidebar v3.3 §4 — icône d'identité choisie (vide = repli sur les initiales)
});

// Guard §6 Profil & Paramètres handoff — normalise un profil potentiellement partiel
// (venant d'une version antérieure ou d'un import) en fusionnant avec initProfil()
const normalizeProfil = (p) => ({ ...initProfil(), ...(p||{}) });

const newBienEntry = ({nom="",type_bien="T1",mode="analyse",annee_achat="",annee_exploitation=""}={}) => ({
  id: Date.now().toString(36)+Math.random().toString(36).slice(2,6),
  mode,   // "analyse" | "simulation" (simulation = v.future)
  bien:    {...initBien, nom, type_bien,
    annee_achat:        annee_achat        || String(new Date().getFullYear()),
    annee_exploitation: annee_exploitation || String(new Date().getFullYear()),
  },
  annees:  {},
  hypotheses: {...initHypotheses},
  createdAt: new Date().toISOString(),
});

// Initiales depuis prénom + nom
const initiales = (p) => {
  const parts = [p.prenom, p.nom].filter(Boolean);
  return parts.map(s=>s[0]?.toUpperCase()||"").join("").slice(0,2) || "?";
};

// Couleur avatar déterministe depuis initiales — repli si profil.couleur est vide
const AVATAR_COLORS = [C.rose,C.or,C.bleu,"#7C3AED","#059669","#DC2626","#D97706","#0891B2"];
const avatarColor = (str) => AVATAR_COLORS[str.split("").reduce((a,c)=>a+c.charCodeAt(0),0) % AVATAR_COLORS.length];

// KPIs rapides pour dashboard card
const quickKpis = (bien, annees, hypotheses) => {
  try {
    const res = computeAllYears(bien, annees, hypotheses);
    const exploitation = res.filter(r=>r.annee>0);
    if(!exploitation.length) return null;
    const last = exploitation[exploitation.length-1];
    const px = coutTotalAcquisition(bien);
    return {
      nbAnnees:    exploitation.length,
      rendBrut:    last.rendement_brut,
      cafDerniere: last.caf,
      cafCumul:    last.cafCumul,
      van:         last.van,
    };
  } catch { return null; }
};


// ─── LOGO RETURN ──────────────────────────────────────────────────────────────
// Icône carrée rose + nom + sous-titre "Return · vX.Y" — conforme Header & Sidebar
// v4.0 §3 (checklist #4/#5/#6). Écarts 1-2-3 du même audit, sciemment parqués au
// CHANGELOG v3.46 dans l'attente du renommage StoneLens → Return, désormais clos.
function ReturnLogo({size=32, showText=true, dark=true}){
  const textColor = dark ? "#FFFFFF" : "#1C1917";
  // rgba(255,255,255,.53) sur fond noir — même valeur que le point/libellé de
  // l'indicateur de sauvegarde au repos, déjà vérifiée ~5.7:1 (correctif v3.2)
  const subColor  = dark ? "rgba(255,255,255,.53)" : "#9A9691";
  return(
    <div style={{display:"flex",alignItems:"center",gap:10,userSelect:"none"}}>
      <ReturnIcon size={size}/>
      {showText&&(
        <div style={{display:"flex",flexDirection:"column",gap:0,lineHeight:1}}>
          <div style={{display:"flex",alignItems:"baseline",gap:0}}>
            <span data-testid="brand-name" style={{fontSize:14,fontWeight:700,color:textColor,letterSpacing:".3px",fontFamily:"'Poppins',sans-serif",whiteSpace:"nowrap"}}>Return <span style={{fontWeight:400,opacity:.75}}>by</span> <YourStoneLink style={{color:textColor}}/></span>
          </div>
          <span style={{fontSize:10,color:subColor,letterSpacing:"1.5px",textTransform:"uppercase",fontFamily:"'Poppins',sans-serif",fontWeight:400,lineHeight:1,marginTop:2}}>
            v{APP_VERSION}
          </span>
        </div>
      )}
    </div>
  );
}

// Icône Return — logo Return rose du pack fourni au Sprint 45 (public/icons/return-app-rose-192.png), affiché sans retouche (carré rose de marque, radius 2px).
function ReturnIcon({size=32}){
  return <ReturnLogoImage size={size}/>;
}


// ─── HOOK useLocalStorage ─────────────────────────────────────────────────────
// Lit depuis localStorage à l'init.
// setValue supporte les fonctions updater (prev => next) comme useState.
// useRef garantit que le updater reçoit toujours la valeur la plus récente.
//
// R-002.F — ajout minimal : un 3e élément de tuple `setValueAlreadyPersisted`,
// utilisé UNIQUEMENT par les flux déjà migrés vers Application/Repository
// (ex. setHypotheses ci-dessous), qui ont déjà persisté la donnée via le
// nouveau chemin et ne doivent donc plus déclencher le write localStorage
// générique de ce hook pour la même modification (sprint R-002.F §12 :
// "le double write doit être supprimé pour le flux migré"). Ne change rien
// au comportement des 2 premiers éléments du tuple : tous les appels
// existants (`const [x, setX] = useLocalStorage(...)`) restent inchangés.
function useLocalStorage(key, initialValue, normalizer){
  const [storedValue, setStoredValue] = useState(()=>{
    try{
      const item = localStorage.getItem(key);
      const raw = item ? JSON.parse(item) : (typeof initialValue==="function" ? initialValue() : initialValue);
      return normalizer ? normalizer(raw) : raw;
    } catch(e){
      return typeof initialValue==="function" ? initialValue() : initialValue;
    }
  });

  // Ref toujours synchronisée avec la valeur courante
  const ref = useRef(storedValue);
  useEffect(()=>{ ref.current = storedValue; },[storedValue]);

  // R-002.F — drapeau consommé une seule fois : quand true, le prochain
  // passage de l'effet de persistance ci-dessous est sauté (la donnée a
  // déjà été écrite ailleurs, via Application -> Repository -> adapter).
  const skipNextPersist = useRef(false);

  // Sync localStorage dès que storedValue change — sauf si déjà persisté
  // via le nouveau chemin (voir setValueAlreadyPersisted).
  useEffect(()=>{
    if (skipNextPersist.current) { skipNextPersist.current = false; return; }
    try{
      localStorage.setItem(key, JSON.stringify(storedValue));
      window.dispatchEvent(new CustomEvent("ls-saved", {detail:{key}}));
    } catch(e){ console.warn("useLocalStorage write error:", key, e); }
  },[key, storedValue]);

  const setValue = useCallback((value)=>{
    // Toujours calculer depuis la valeur fraîche via ref.current
    const next = typeof value==="function" ? value(ref.current) : value;
    ref.current = next;
    setStoredValue(next);
  },[key]);

  // R-002.F — met à jour l'état React affiché sans ré-écrire localStorage :
  // réservé aux appelants qui ont déjà persisté `next` via Application/
  // Repository pour ce même changement (une modification -> une écriture).
  const setValueAlreadyPersisted = useCallback((value)=>{
    const next = typeof value==="function" ? value(ref.current) : value;
    ref.current = next;
    skipNextPersist.current = true;
    setStoredValue(next);
  },[key]);

  return [storedValue, setValue, setValueAlreadyPersisted];
}


// ─── INDICATEUR DE SAUVEGARDE AUTO ───────────────────────────────────────────
function AutoSaveIndicator(){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const [status,    setStatus]    = useState("idle"); // "idle" | "saving" | "saved"
  const [savedAt,   setSavedAt]   = useState(null);    // horodatage — Header & Sidebar v3.3 §3 (écart #6)
  // @keyframes spin déclaré ici pour être toujours disponible (utilisé aussi dans TabSynthese)

  useEffect(()=>{
    // Spec YourStone §7 : l'état "sauvegardé" persiste sans retour automatique
    const handler = () => {
      setStatus("saving");
      clearTimeout(window._autoSaveTimer);
      window._autoSaveTimer = setTimeout(()=>{ setStatus("saved"); setSavedAt(fheure(locale)); }, 400);
    };
    window.addEventListener("ls-saved", handler);
    return ()=>window.removeEventListener("ls-saved", handler);
  },[locale]);

  // Pilule fond/bordure/point par état — Header & Sidebar v3.3 §3 (écarts #4, #5, #7, #8)
  const byStatus = {
    idle:   { bg:"#ffffff18", border:"1px solid #ffffff22", dot:"#ffffff73", text:"#ffffff88", weight:400 },
    saving: { bg:"#FEF3C7",   border:"1px solid #D9770644", dot:"#D97706",   text:"#D97706",   weight:600 },
    saved:  { bg:"#DCFCE7",   border:"1px solid #16A34A44", dot:"#16A34A",   text:"#16A34A",   weight:600 },
  }[status];

  // Spec YourStone §checklist #7 : toujours visible, 3 états, transition all .4s
  return(
    <>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      <div style={{
        display:"flex",alignItems:"center",gap:5,
        padding:"3px 10px",borderRadius:20,
        background:byStatus.bg,border:byStatus.border,
        fontSize:10,fontWeight:byStatus.weight,letterSpacing:"0.04em",
        color:byStatus.text,
        transition:"all 0.4s",
      }}>
        {status==="idle"   && <><span style={{fontSize:10,color:byStatus.dot}}>●</span> {tl("header.save_idle")}</>}
        {status==="saving" && <><span style={{fontSize:11,color:byStatus.dot,animation:"spin 1s linear infinite",display:"inline-block"}}>⟳</span> {tl("header.save_saving")}</>}
        {status==="saved"  && <><span style={{color:byStatus.dot}}>✓</span> {tl("header.save_saved")}{savedAt?` ${savedAt}`:""}</>}
      </div>
    </>
  );
}


// ─── LIBRAIRIE D'ICÔNES SVG — charte YourStone ───────────────────────────────
// Trait fin 1.5px, style Feather/Lucide, cohérent avec IconFeedback
// Correctif (backlog IA — bug ia-seed-3) : le spread {...rest} manquait, ce qui
// rendait muets les attributs additionnels passés par les appelants (ex. aria-hidden
// sur les icônes purement décoratives du Guide et de la checklist d'activation) —
// aucun crash, mais l'attribut n'atteignait jamais le DOM.
const Ic = ({d, size=14, color="currentColor", fill="none", extra="", ...rest}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill}
    stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
    style={{display:"block",flexShrink:0}} {...rest}>
    <path d={d}/>
    {extra && <path d={extra}/>}
  </svg>
);
// Navigation Saisie
const IcBien        = (p) => <Ic {...p} d="M3 9.5L12 3l9 6.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5z" extra="M9 21V12h6v9"/>;
const IcFiscal      = (p) => <Ic {...p} d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" extra="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>;
const IcCompta      = (p) => <Ic {...p} d="M9 7H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-4M9 7V5a2 2 0 0 0 2-2h2a2 2 0 0 0 2 2v2M9 7h6" extra="M12 12v4M10 14h4"/>;
const IcHypotheses  = (p) => <Ic {...p} d="M12 2a10 10 0 1 0 0 20A10 10 0 0 0 12 2z" extra="M12 8v4l3 3"/>;
const IcSimHyp      = (p) => <Ic {...p} d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>;
// Navigation Résultats
const IcPerf        = (p) => <Ic {...p} d="M18 20V10M12 20V4M6 20v-6"/>;
const IcFlux        = (p) => <Ic {...p} d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>;
const IcPlusValue   = (p) => <Ic {...p} d="M23 6l-9.5 9.5-5-5L1 18" extra="M17 6h6v6"/>;
const IcIndicateurs = (p) => <Ic {...p} d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>;
const IcGraphiques  = (p) => <svg width={p.size||14} height={p.size||14} viewBox="0 0 24 24" fill="none" stroke={p.color||"currentColor"} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{display:"block",flexShrink:0}}><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>;
const IcSynthese    = (p) => <Ic {...p} d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>;
// Sprint 34 : icône de l'onglet « Synthèse » des résultats (camembert) — volontairement différente de la bulle de « Synthèse IA ».
const IcSyntheseResultats = (p) => <Ic {...p} d="M21.21 15.89A10 10 0 1 1 8 2.83" extra="M22 12A10 10 0 0 0 12 2v10z"/>;
const IcGlossaire   = (p) => <Ic {...p} d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" extra="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>;
// Système
const IcProfil      = (p) => <Ic {...p} d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" extra="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"/>;
const IcDonnees     = (p) => <Ic {...p} d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" extra="M17 8l-5-5-5 5M12 3v12"/>;
// Guide — cercle + point d'interrogation + point, cf. Guide Utilisateur & Onboarding §7 (I.help)
const IcGuide       = (p) => <Ic {...p} d="M21 12a9 9 0 1 1-9-9" extra="M9.1 9a3 3 0 0 1 5.82 1c0 2-3 2-3 4M12 17.5v.01"/>;
const IcChangelog   = (p) => <Ic {...p} d="M12 8v4l3 3m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0z"/>;
// Icônes universelles cross-apps — UI Style & Icônes v1.6 §2
const IcDownload    = (p) => <Ic {...p} d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" extra="M7 10l5 5 5-5M12 15V3"/>;
const IcUpload      = (p) => <Ic {...p} d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" extra="M17 8l-5-5-5 5M12 3v12"/>;
// Modal
const IcAnalyse     = (p) => <Ic {...p} d="M9 7H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-4M9 7V5a2 2 0 0 0 2-2h2a2 2 0 0 0 2 2v2M9 7h6"/>;
const IcSimulation  = (p) => <Ic {...p} d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>;
// Anomalies
const IcError       = (p) => <Ic {...p} d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" extra="M12 9v4M12 17h.01"/>;
const IcWarn        = (p) => <Ic {...p} d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" extra="M12 9v4M12 17h.01"/>;
const IcInfo        = (p) => <Ic {...p} d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z" extra="M12 8h.01M12 12v4"/>;

// Icônes d'identité sélectionnables — Header & Sidebar v3.3 §4 (écart #13). Réutilise des
// icônes génériques déjà déclarées ci-dessus, aucune nouvelle dépendance SVG.
const AVATAR_ICONS = { profil:IcProfil, bien:IcBien, compta:IcCompta, hypotheses:IcHypotheses, perf:IcPerf, flux:IcFlux, plusvalue:IcPlusValue, graphiques:IcGraphiques };


// ─── calcTRI() — déplacé vers src/engine/calcTRI.js (R-002.L) ──

// ─── buildAmortissement() — déplacé vers src/engine/buildAmortissement.js (R-002.L) ──

// ─── computeAllYears() — déplacé vers src/engine/computeAllYears.js (R-002.L) ──
// Source de vérité unique désormais src/engine (import en tête de fichier).

// ─── STATE INITIAL ────────────────────────────────────────────────────────────
const initPret = (num=1) => ({
  id: Date.now()+num,
  label: `Prêt ${num}`,
  montant_emprunt:"", duree_emprunt:"", taux_emprunt:"",
  taux_adi:"", frais_caution:"", frais_dossier:"",
});

const initBien={
  nom:"",adresse:"",surface:"",type_bien:"T1",
  annee_achat:String(new Date().getFullYear()),
  annee_exploitation:String(new Date().getFullYear()),
  prix_achat:"",frais_notaire:"",travaux_acquisition:"",
  valeur_venale_acquisition:"",
  valeur_mobilier:"",frais_agence:"",
  prets:[],
  duree_amortissement:25,
};
const initAnnee=()=>({
  loyers_hc:"",charges_encaissees:"",autres_produits:"",
  charges_copro:"",travaux:"",assurance_pno:"",
  honoraires_gerance:"",gli:"",taxe_fonciere:"",
  dotation_amortissement:"",
  interets_emprunt:"",adi:"",capital_rembourse_saisi:"",
  is:"",
});
const initHypotheses={taux_actualisation:4,taux_is:15,taux_is_seuil:42500,taux_revalorisation:2.5};

const initSimHypotheses = () => ({
  duree_projection: 20,          // années de projection
  loyer_initial: "",             // loyer HC mensuel de départ
  charges_mensuelles: "",        // Sprint 24B : charges mensuelles (indicateur loyer CC, non utilisées dans les calculs)
  revalorisation_loyer: 1.5,     // % / an
  revalorisation_charges: "0",   // Sprint 25 : % / an, indépendant du loyer (0 par défaut pour une nouvelle simulation)
  taux_vacance: 5,               // % du temps / an
  charges_pct_loyers: 30,        // % des loyers (copro + assurance + gérance + TF)
  travaux_annuels: "",           // travaux récurrents / an (optionnel)
  dotation_amort: "",            // hérité (Sprint 36 : n'alimente plus le moteur)
  base_amortissable: "",         // Sprint 36 : base amortissable saisie librement ("" = 0)
  amort_composants: composantsAmortDefaut(), // Sprint 36 : 4 composants {id,label,pct,duree}
  // Charges financières — reprises du bien
  interets_annee1: "",           // intérêts An.1 (si pas de tableau calculé)
  capital_annee1: "",            // capital remboursé An.1
  // Fiscalité
  taux_is: 15,
  taux_is_seuil: 42500,
});

// ─── NAV ─────────────────────────────────────────────────────────────────────
// Fonctions plutôt que constantes — même pattern Option B (Bug #7) que les
// autres constantes de niveau module avec du texte (TOUR_STEPS, ONBOARDING_STEPS,
// GUIDE_TOC). Les labels réutilisent les clés déjà créées pour le Guide et
// TabBien plutôt que d'en dupliquer de nouvelles.
function getNavSaisie(tl){
  return [
    {id:"bien",        label:tl("guide.section.bien"),        icon:IcBien,       color:C.or,  global:true },
    {id:"fiscal",      label:tl("guide.section.fiscal"),      icon:IcFiscal,     color:C.or,  global:true },
    {id:"comptabilite",label:tl("guide.section.comptabilite"),icon:IcCompta,     color:C.vert,global:false},
    {id:"hypotheses",  label:tl("guide.section.hypotheses"),  icon:IcHypotheses, color:C.gris,global:true },
  ];
}
function getNavResultats(tl){
  return [
    {id:"perf",        label:tl("guide.section.perf"),         icon:IcPerf,        color:C.or   },
    {id:"flux",        label:tl("guide.section.flux"),         icon:IcFlux,        color:C.bleu },
    {id:"plusvalue",   label:tl("guide.section.plusvalue"),    icon:IcPlusValue,   color:C.vert },
    // Sprint 34 : « Synthèse » (enrichissement + point mort), placée après Plus-value dont elle reprend le tableau d'enrichissement ; id distinct de « synthese » (= Synthèse IA).
    {id:"synthese_resultats", label:tl("nav.synthese_resultats"), icon:IcSyntheseResultats, color:C.vert },
    {id:"indicateurs", label:tl("nav.indicateurs"),            icon:IcIndicateurs, color:C.rose },
    {id:"graphiques",  label:tl("guide.section.graphiques"),   icon:IcGraphiques,  color:"#7C3AED"},
    {id:"synthese",    label:tl("guide.section.synthese"),     icon:IcSynthese,    color:C.gris },
    {id:"glossaire",   label:tl("guide.section.glossaire"),    icon:IcGlossaire,   color:C.or   },
    // "Feedback" jamais traduit — Tab Feedback Standard §2
    {id:"feedback",    label:"Feedback",                       icon:null,          color:"#5C5A57"},
  ];
}



// ─── GLOSSAIRE ────────────────────────────────────────────────────────────────
// Fonction plutôt que constante — même pattern Option B (Bug #7) que TOUR_STEPS,
// ONBOARDING_STEPS et GUIDE_TOC. Politique de traduction par entrée (cohérente
// avec toutes les phases précédentes) :
//  — EBE/REX/RCAI/IS/CAF/VNC/SCI IS : postes du plan comptable / dispositifs
//    légaux français — "nom" complet gardé identique fr/en (traduire "Excédent
//    Brut d'Exploitation" créerait une fausse équivalence avec une norme
//    comptable étrangère qui n'existe pas telle quelle).
//  — FTDi/CRD/DSCR : indicateurs du modèle analytique YourStone (pas des postes
//    légaux) — "nom" traduit, comme déjà décidé en phase 14 (Flux).
//  — VAN/TRI : décision de la phase 16 — le sigle reste, mais son nom complet
//    est traduit ("Valeur Actuelle Nette" → "Net Present Value").
//  — Termes qui ne sont pas des sigles (Re, Rf, Effet de levier, Rendement
//    brut/net, Plus-value latente, Amortissement, Ratio charges/produits,
//    Cash flow mensuel) : traduits intégralement, comme partout ailleurs dans
//    l'app.
function getGlossaire(tl){
  return [
  {
    id:"ebe", theme:tl("gloss.theme.compte_resultat"),
    terme:"EBE", nom:"Excédent Brut d'Exploitation",
    def:tl("gloss.ebe.def"),
    formule:tl("gloss.ebe.formule"),
    seuil:tl("gloss.ebe.seuil"),
  },
  {
    id:"rex", theme:tl("gloss.theme.compte_resultat"),
    terme:"REX", nom:"Résultat d'Exploitation",
    def:tl("gloss.rex.def"),
    formule:tl("gloss.rex.formule"),
  },
  {
    id:"rcai", theme:tl("gloss.theme.compte_resultat"),
    terme:"RCAI", nom:"Résultat Courant Avant Impôt",
    def:tl("gloss.rcai.def"),
    formule:tl("gloss.rcai.formule"),
    seuil:tl("gloss.rcai.seuil"),
  },
  {
    id:"is", theme:tl("gloss.theme.compte_resultat"),
    terme:"IS", nom:"Impôt sur les Sociétés",
    def:tl("gloss.is.def"),
    formule:tl("gloss.is.formule"),
  },
  {
    id:"caf", theme:tl("gloss.theme.tresorerie"),
    terme:"CAF", nom:"Capacité d'Autofinancement",
    def:tl("gloss.caf.def"),
    formule:tl("gloss.caf.formule"),
    seuil:tl("gloss.caf.seuil"),
  },
  {
    id:"ftdi", theme:tl("gloss.theme.tresorerie"),
    terme:"FTDi", nom:tl("gloss.ftdi.nom"),
    def:tl("gloss.ftdi.def"),
    formule:tl("gloss.ftdi.formule"),
    seuil:tl("gloss.ftdi.seuil"),
  },
  {
    id:"dscr", theme:tl("gloss.theme.tresorerie"),
    terme:"DSCR", nom:"Debt Service Coverage Ratio",
    def:tl("gloss.dscr.def"),
    formule:tl("gloss.dscr.formule"),
    seuil:tl("gloss.dscr.seuil"),
  },
  {
    id:"crd", theme:tl("gloss.theme.tresorerie"),
    terme:"CRD", nom:tl("gloss.crd.nom"),
    def:tl("gloss.crd.def"),
    formule:tl("gloss.crd.formule"),
  },
  {
    id:"cf_mensuel", theme:tl("gloss.theme.tresorerie"),
    terme:tl("flux.kpi_cf_mensuel"), nom:tl("flux.kpi_cf_mensuel"),
    def:tl("gloss.cf_mensuel.def"),
    formule:tl("gloss.cf_mensuel.formule"),
    seuil:tl("gloss.cf_mensuel.seuil"),
  },
  {
    id:"van", theme:tl("ind.page_heading"),
    terme:"VAN", nom:tl("gloss.van.nom"),
    def:tl("gloss.van.def"),
    formule:tl("gloss.van.formule"),
    seuil:tl("gloss.van.seuil"),
  },
  {
    id:"tri", theme:tl("ind.page_heading"),
    terme:"TRI", nom:tl("gloss.tri.nom"),
    def:tl("gloss.tri.def"),
    formule:tl("gloss.tri.formule"),
    seuil:tl("gloss.tri.seuil"),
  },
  {
    id:"re", theme:tl("ind.page_heading"),
    terme:"Re", nom:tl("gloss.re.nom"),
    def:tl("gloss.re.def"),
    formule:tl("gloss.re.formule"),
    seuil:tl("gloss.re.seuil"),
  },
  {
    id:"rf", theme:tl("ind.page_heading"),
    terme:"Rf", nom:tl("gloss.rf.nom"),
    def:tl("gloss.rf.def"),
    formule:tl("gloss.rf.formule"),
  },
  {
    id:"effet_levier", theme:tl("ind.page_heading"),
    terme:tl("ind.kpi_effet_levier"), nom:tl("gloss.effet_levier.nom"),
    def:tl("gloss.effet_levier.def"),
    formule:tl("gloss.effet_levier.formule"),
    seuil:tl("gloss.effet_levier.seuil"),
  },
  {
    id:"rendement_brut", theme:tl("ind.page_heading"),
    terme:tl("perf.rendement_brut"), nom:tl("gloss.rendement_brut.nom"),
    def:tl("gloss.rendement_brut.def"),
    formule:tl("gloss.rendement_brut.formule"),
    seuil:tl("gloss.rendement_brut.seuil"),
  },
  {
    id:"rendement_net", theme:tl("ind.page_heading"),
    terme:tl("perf.rendement_net"), nom:tl("gloss.rendement_net.nom"),
    def:tl("gloss.rendement_net.def"),
    formule:tl("gloss.rendement_net.formule"),
    seuil:tl("gloss.rendement_net.seuil"),
  },
  {
    id:"plus_value_latente", theme:tl("gloss.theme.plusvalue"),
    terme:tl("pv.kpi_pv_latente"), nom:tl("pv.kpi_pv_latente"),
    def:tl("gloss.plus_value_latente.def"),
    formule:tl("gloss.plus_value_latente.formule"),
  },
  {
    id:"vnr", theme:tl("gloss.theme.plusvalue"),
    terme:"VNR", nom:tl("gloss.vnr.nom"),
    def:tl("gloss.vnr.def"),
    formule:tl("gloss.vnr.formule"),
  },
  {
    id:"sci_is", theme:tl("gloss.theme.fiscalite"),
    terme:"SCI IS", nom:"Société Civile Immobilière à l'Impôt sur les Sociétés",
    def:tl("gloss.sci_is.def"),
  },
  {
    id:"amortissement", theme:tl("gloss.theme.fiscalite"),
    terme:tl("gloss.amortissement.terme"), nom:tl("gloss.amortissement.nom"),
    def:tl("gloss.amortissement.def"),
    formule:tl("gloss.amortissement.formule"),
    seuil:tl("gloss.amortissement.seuil"),
  },
  {
    id:"vnc", theme:tl("gloss.theme.fiscalite"),
    terme:"VNC", nom:tl("gloss.vnc.nom"),
    def:tl("gloss.vnc.def"),
    formule:tl("gloss.vnc.formule"),
  },
  {
    id:"ratio_charges", theme:tl("gloss.theme.compte_resultat"),
    terme:tl("gloss.ratio_charges.terme"), nom:tl("gloss.ratio_charges.nom"),
    def:tl("gloss.ratio_charges.def"),
    formule:tl("gloss.ratio_charges.formule"),
    seuil:tl("gloss.ratio_charges.seuil"),
  },
  ];
}

// ─── COMPOSANT TERME (tooltip au survol) ──────────────────────────────────────
// ─── TOOLTIP GLOBAL (un seul nœud DOM partagé) ───────────────────────────────
// Évite les hooks à l'intérieur de .map() — viole les règles des hooks React
const TooltipPortal = {
  _el: null,
  get() {
    if(!this._el) {
      this._el = document.createElement('div');
      this._el.id = 'sl-tooltip';
      Object.assign(this._el.style, {
        position:'fixed', zIndex:'9000', width:'300px',
        background:'#1C1917', border:'1px solid rgba(205,163,79,0.4)',
        borderRadius:'6px', padding:'14px 16px',
        boxShadow:'0 8px 32px rgba(0,0,0,0.35)',
        pointerEvents:'none', display:'none',
        fontFamily:"'Poppins',sans-serif",
      });
      document.body.appendChild(this._el);
    }
    return this._el;
  },
  show(entry, rect, formuleLabel="FORMULE") {
    const el = this.get();
    const left = Math.min(rect.left, window.innerWidth - 320);
    const top  = rect.bottom + 6;
    el.style.left    = left + 'px';
    el.style.top     = top  + 'px';
    el.style.display = 'block';
    el.innerHTML = `
      <div style="display:flex;align-items:baseline;gap:6px;margin-bottom:6px">
        <span style="font-size:13px;font-weight:700;color:#CDA34F">${entry.terme}</span>
        <span style="font-size:10px;color:#9A9691;font-weight:400">— ${entry.nom}</span>
      </div>
      <div style="font-size:11px;color:#D4D0CB;line-height:1.6;margin-bottom:${entry.formule||entry.seuil?'8px':'0'}">
        ${entry.def}
      </div>
      ${entry.formule ? `
        <div style="background:rgba(255,255,255,0.06);border-radius:3px;padding:6px 10px;margin-bottom:${entry.seuil?'6px':'0'}">
          <div style="font-size:9px;font-weight:700;letter-spacing:0.08em;color:#CDA34F;margin-bottom:2px">${formuleLabel}</div>
          <div style="font-size:10px;color:#D4D0CB;font-family:monospace">${entry.formule}</div>
        </div>` : ''}
      ${entry.seuil ? `
        <div style="font-size:10px;color:#9A9691;line-height:1.5;margin-top:2px;font-style:italic">${entry.seuil}</div>
      ` : ''}
    `;
  },
  hide() {
    if(this._el) this._el.style.display = 'none';
  },
};

function Terme({id, children}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const entry = useMemo(()=>{
    const glossaire = getGlossaire(tl);
    return Object.fromEntries(glossaire.map(g=>[g.id,g]))[id];
  },[id,locale]);
  if(!entry) return <span>{children}</span>;
  return(
    <span
      onMouseEnter={e=>{ TooltipPortal.show(entry, e.currentTarget.getBoundingClientRect(), tl("common.formule")); }}
      onMouseLeave={()=>{ TooltipPortal.hide(); }}
      style={{borderBottom:`1px dashed ${C.or}`,cursor:"help",color:"inherit",fontWeight:"inherit"}}>
      {children||entry.terme}
    </span>
  );
}


// ─── ONGLET GLOSSAIRE ─────────────────────────────────────────────────────────
function TabGlossaire(){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const [recherche, setRecherche] = useState("");
  const [themeActif, setThemeActif] = useState("tous");

  const GLOSSAIRE = useMemo(()=>getGlossaire(tl),[locale]);
  const THEMES = useMemo(()=>[...new Set(GLOSSAIRE.map(g=>g.theme))],[GLOSSAIRE]);

  const filtered = GLOSSAIRE.filter(g=>{
    const matchTheme = themeActif==="tous" || g.theme===themeActif;
    const matchSearch = !recherche || [g.terme,g.nom,g.def].some(tx=>tx.toLowerCase().includes(recherche.toLowerCase()));
    return matchTheme && matchSearch;
  });

  const groupes = THEMES.reduce((acc,theme)=>{
    const items = filtered.filter(g=>g.theme===theme);
    if(items.length>0) acc[theme]=items;
    return acc;
  },{});

  return(
    <div>
      <div style={S.pageTitle}>{tl("gloss.page_title")}</div>
      <div style={S.pageHeading}>{tl("gloss.page_heading")}</div>
      <p style={S.pageSub}>
        {tl("gloss.page_sub_before")}
        <span style={{borderBottom:`1px dashed ${C.or}`,padding:"0 4px",margin:"0 4px",fontSize:12}}>{tl("gloss.page_sub_example")}</span>
        {tl("gloss.page_sub_after")}
      </p>

      {/* Barre de recherche */}
      <div style={{display:"flex",gap:12,marginBottom:24,flexWrap:"wrap",alignItems:"center"}}>
        <div style={{position:"relative",flex:1,minWidth:200}}>
          <span style={{position:"absolute",left:10,top:"50%",transform:"translateY(-50%)",pointerEvents:"none",display:"flex"}}><svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke={C.gris} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg></span>
          <input
            value={recherche}
            onChange={e=>setRecherche(e.target.value)}
            placeholder={tl("gloss.search_placeholder")}
            style={{...S.input,paddingLeft:32}}
          />
        </div>
        <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
          {["tous",...THEMES].map(tItem=>(
            <button type="button" key={tItem} onClick={()=>setThemeActif(tItem)}
              style={{padding:"5px 12px",borderRadius:20,fontSize:11,fontWeight:600,cursor:"pointer",fontFamily:"'Poppins',sans-serif",
                background:themeActif===tItem?C.noir:"transparent",
                color:themeActif===tItem?C.blanc:C.gris,
                border:`1px solid ${themeActif===tItem?C.noir:C.border}`,
                transition:"all 0.15s",whiteSpace:"nowrap"}}>
              {tItem==="tous"?tl("gloss.filter_tous"):tItem}
            </button>
          ))}
        </div>
      </div>

      {/* Résultats */}
      {filtered.length===0?(
        <div style={{textAlign:"center",padding:"40px",color:C.gris}}>
          {tl("gloss.empty_search")}
        </div>
      ):(
        Object.entries(groupes).map(([theme,items])=>(
          <div key={theme} style={S.section}>
            <SectionTitle color={C.or}>{theme}</SectionTitle>
            <div style={{display:"flex",flexDirection:"column",gap:12}}>
              {items.map(entry=>(
                <div key={entry.id} style={{background:C.blanc,border:`1px solid ${C.border}`,borderRadius:6,padding:"16px 20px",borderLeft:`3px solid ${C.or}`}}>
                  <div style={{display:"flex",alignItems:"baseline",gap:8,marginBottom:8}}>
                    <span style={{fontSize:15,fontWeight:800,color:C.noir}}>{entry.terme}</span>
                    <span style={{fontSize:12,color:C.gris,fontWeight:400}}>— {entry.nom}</span>
                    <span style={{marginLeft:"auto",fontSize:10,color:C.gris,background:C.fond,padding:"1px 8px",borderRadius:10,border:`1px solid ${C.border}`,whiteSpace:"nowrap"}}>{entry.theme}</span>
                  </div>
                  <p style={{fontSize:13,color:C.brun,lineHeight:1.7,marginBottom:entry.formule||entry.seuil?10:0}}>
                    {entry.def}
                  </p>
                  {entry.formule&&(
                    <div style={{background:"#1C1917",borderRadius:4,padding:"8px 14px",marginBottom:entry.seuil?8:0}}>
                      <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.08em",color:C.or,marginBottom:3}}>{tl("common.formule")}</div>
                      <div style={{fontSize:11,color:"#D4D0CB",fontFamily:"monospace",lineHeight:1.6}}>{entry.formule}</div>
                    </div>
                  )}
                  {entry.seuil&&(
                    <div style={{background:`${C.or}10`,border:`1px solid ${C.or}30`,borderRadius:4,padding:"7px 12px",fontSize:11,color:C.brun,lineHeight:1.6}}>
                      <span style={{fontWeight:700,color:C.or,marginRight:6}}>{tl("gloss.seuils_label")}</span>{entry.seuil}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))
      )}

      {/* Compteur */}
      <div style={{fontSize:11,color:C.gris,textAlign:"center",marginTop:16}}>
        {filtered.length} {filtered.length>1?tl("gloss.count_termes"):tl("gloss.count_terme")} {filtered.length>1?tl("gloss.count_affiches"):tl("gloss.count_affiche")}
        {recherche&&` ${tl("gloss.count_pour")} "${recherche}"`}
      </div>
    </div>
  );
}


// ─── ACCESSIBILITÉ — piège de focus réutilisable (Guide & Onboarding v2.1 §4) ─
// Piège le focus dans un conteneur tant que `active` est vrai, restitue le focus
// à l'élément déclencheur à la désactivation. Échap déclenche onEscape (jamais
// géré en dehors de ce hook pour rester cohérent entre les usages).
function useFocusTrap(containerRef, active, onEscape){
  const triggerRef = useRef(null);
  useEffect(()=>{
    if(!active) return;
    triggerRef.current = document.activeElement;
    const focusables = () => containerRef.current
      ?.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') || [];
    // Focus initial sur le premier élément focusable (le CTA principal est toujours en tête du DOM du panneau)
    const raf = requestAnimationFrame(()=>{ focusables()[0]?.focus?.(); });
    function handleKey(e){
      if(e.key==="Escape"){ e.preventDefault(); onEscape?.(); return; }
      if(e.key!=="Tab") return;
      const els = Array.from(focusables());
      if(!els.length) return;
      const first = els[0], last = els[els.length-1];
      if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus(); }
      else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus(); }
    }
    document.addEventListener("keydown", handleKey);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", handleKey);
      triggerRef.current?.focus?.(); // restitution du focus à l'élément déclencheur
    };
  },[active]);
}

const prefersReducedMotion = () => {
  try{ return window.matchMedia("(prefers-reduced-motion: reduce)").matches; }catch{ return false; }
};

// ─── TOUR D'ACCUEIL — plein écran, 4 étapes (Guide & Onboarding v2.1 §1-4) ───
// Objectif d'activation retenu pour Return (§1) : la première année comptable
// saisie sur un bien — c'est le moment où loyers/charges/IS produisent enfin des
// indicateurs réels (Performance, Flux, Plus-value). Le Tour, la checklist
// (ACTIVATION_CHECKLIST plus bas) et le CTA de l'étape 4 convergent tous vers cet
// événement, jamais vers un simple accès générique aux onglets.
// Fonction plutôt que constante — TOUR_STEPS est utilisé au niveau module et n'a
// donc pas accès à useLocale(). Pattern Option B du Standard i18n (Bug #7) :
// reçoit tl en paramètre, appelé depuis le composant qui, lui, a le hook.
function getTourSteps(tl){
  return [
    {
      id:"welcome", icon:IcBien,
      titre:tl("tour.step.welcome.titre"),
      sous_titre:tl("tour.step.welcome.sous_titre"),
      desc:tl("tour.step.welcome.desc"),
    },
    {
      id:"concepts", icon:IcHypotheses,
      titre:tl("tour.step.concepts.titre"),
      sous_titre:tl("tour.step.concepts.sous_titre"),
      desc:tl("tour.step.concepts.desc"),
    },
    {
      id:"workflow", icon:IcCompta,
      titre:tl("tour.step.workflow.titre"),
      sous_titre:tl("tour.step.workflow.sous_titre"),
      desc:null,
      visual:"workflow",
    },
    {
      id:"ready", icon:IcPerf,
      titre:tl("tour.step.ready.titre"),
      sous_titre:tl("tour.step.ready.sous_titre"),
      desc:tl("tour.step.ready.desc"),
    },
  ];
}

function TourOnboarding({ onNavigate, onDone }){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const TOUR_STEPS = getTourSteps(tl);

  const [step, setStep] = useState(0);
  const panelRef = useRef(null);
  const titleId  = "sl-tour-title";
  useFocusTrap(panelRef, true, onDone); // Échap = équivalent exact de "Passer" (§4)

  const total    = TOUR_STEPS.length;
  const current  = TOUR_STEPS[step];
  const isLast   = step===total-1;
  const anim     = prefersReducedMotion() ? "none" : "ys-pop-in 0.2s cubic-bezier(.34,1.56,.64,1) both";

  return(
    <div style={{position:"fixed",inset:0,background:"#1C191799",backdropFilter:"blur(4px)",zIndex:9999,display:"flex",alignItems:"center",justifyContent:"center",padding:20,fontFamily:"'Poppins','Segoe UI',Arial,sans-serif"}}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId}
        style={{width:"100%",maxWidth:480,borderRadius:6,background:C.blanc,boxShadow:"0 24px 64px rgba(28,25,23,0.2)",overflow:"hidden",animation:anim}}>
        {/* Barre de progression + indicateurs de step */}
        <div style={{height:3,background:C.border}}>
          <div style={{width:`${((step+1)/total)*100}%`,height:"100%",background:C.rose,transition:prefersReducedMotion()?"none":"width 0.4s"}}/>
        </div>
        <div style={{display:"flex",gap:4,padding:"16px 20px 0"}}>
          {TOUR_STEPS.map((s,i)=>(
            <div key={s.id} style={{flex:1,height:3,borderRadius:2,background:i<=step?C.rose:C.border,transition:"background 0.3s"}}/>
          ))}
        </div>

        <div style={{padding:"32px 36px"}}>
          <div style={{width:40,height:40,margin:"0 auto 14px",display:"flex",alignItems:"center",justifyContent:"center",color:C.rose}}>
            <current.icon size={36} color={C.rose}/>
          </div>
          <div id={titleId} style={{fontSize:20,fontWeight:700,color:C.noir,letterSpacing:"-0.2px",textAlign:"center"}}>{current.titre}</div>
          <div style={{fontSize:13,color:C.rose,fontWeight:600,textAlign:"center",marginTop:4}}>{current.sous_titre}</div>
          {current.desc&&<div style={{fontSize:12,color:C.gris,lineHeight:1.7,textAlign:"center",marginTop:12}}>{current.desc}</div>}

          {/* Visuel JSX inline pour l'étape "workflow" — jamais d'image externe (§2) */}
          {current.visual==="workflow"&&(
            <div style={{marginTop:12,display:"flex",flexDirection:"column",gap:6}}>
              {[
                {n:1,c:C.rose,  t:tl("tour.workflow_step1_titre"), d:tl("tour.workflow_step1_desc")},
                {n:2,c:C.bleu,  t:tl("tour.workflow_step2_titre"), d:tl("tour.workflow_step2_desc")},
                {n:3,c:C.or,    t:tl("tour.workflow_step3_titre"), d:tl("tour.workflow_step3_desc")},
                {n:4,c:C.vert,  t:tl("tour.workflow_step4_titre"), d:tl("tour.workflow_step4_desc")},
              ].map(s=>(
                <div key={s.n} style={{display:"flex",gap:10,alignItems:"flex-start",padding:"8px 12px",background:`${s.c}08`,border:`1px solid ${s.c}22`,borderRadius:3}}>
                  <div style={{width:22,height:22,borderRadius:"50%",background:s.c,color:C.blanc,fontSize:11,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>{s.n}</div>
                  <div>
                    <div style={{fontSize:12,fontWeight:700,color:C.noir}}>{s.t}</div>
                    <div style={{fontSize:11,color:C.gris}}>{s.d}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <BtnPrimary
            onClick={()=>{
              if(isLast){ onDone(); onNavigate?.("bien"); }
              else setStep(s=>s+1);
            }}
            style={{width:"100%",marginTop:16,padding:"12px 0",fontSize:14}}>
            {isLast?tl("tour.start"):tl("tour.next")}
          </BtnPrimary>
          {!isLast&&(
            <button type="button" onClick={onDone}
              style={{width:"100%",marginTop:10,padding:"7px 0",background:"none",border:"none",color:"#B8B2AA",fontSize:11,cursor:"pointer",fontFamily:"'Poppins',sans-serif"}}>
              {tl("tour.skip")}
            </button>
          )}
        </div>

        <div style={{padding:"12px 36px",background:C.fond,borderTop:`1px solid ${C.border}`,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <span style={{fontSize:10,fontWeight:700,letterSpacing:"0.08em",textTransform:"uppercase",color:C.gris}}><YourStoneLink style={{color:C.gris}}>YourStone Academy</YourStoneLink></span>
          <span style={{fontSize:10,color:C.gris}}>{step+1} / {total}</span>
        </div>
      </div>
    </div>
  );
}


// ─── CHECKLIST D'ACTIVATION — persistante, jamais un simple flag (Guide & Onboarding v2.1 §6) ─
// Chaque item se coche via checkFn() sur les données réelles du bien actif — jamais
// un état posé manuellement au clic. Rendue en carte flottante sur les écrans de
// saisie (alternative explicitement permise à "en haut du Guide", §6) : elle ne
// disparaît plus jamais définitivement (ancien bouton "Masquer" retiré) — une fois
// 100% complétée, elle se réduit en bandeau compact repliable, toujours consultable.
// Fonction plutôt que constante — même pattern Option B (Bug #7) que getTourSteps.
function getOnboardingSteps(tl){
  return [
    {
      id:"bien",
      icon:IcBien,
      titre:tl("checklist.step.bien.titre"),
      desc:tl("checklist.step.bien.desc"),
      tab:"bien",
      checkFn: (bien) => !!(bien.nom && bien.prix_achat && bien.annee_achat),
    },
    {
      id:"fiscal",
      icon:IcFiscal,
      titre:tl("checklist.step.fiscal.titre"),
      desc:tl("checklist.step.fiscal.desc"),
      tab:"fiscal",
      checkFn: (bien) => !!(bien.duree_amortissement),
    },
    {
      id:"hypotheses",
      icon:IcHypotheses,
      titre:tl("checklist.step.hypotheses.titre"),
      desc:tl("checklist.step.hypotheses.desc"),
      tab:"hypotheses",
      checkFn: (_, __, hyp) => !!(hyp.taux_actualisation && hyp.taux_revalorisation),
    },
    {
      id:"comptabilite",
      icon:IcCompta,
      titre:tl("checklist.step.comptabilite.titre"),
      desc:tl("checklist.step.comptabilite.desc"),
      tab:"comptabilite",
      checkFn: (_, annees) => Object.keys(annees).length > 0,
    },
  ];
}

function ActivationChecklistCard({bien, annees, hypotheses, onNavigate}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const { isMobile, isTablet } = useWindowSize();
  const steps = getOnboardingSteps(tl).map(s=>({
    ...s,
    done: s.checkFn(bien, annees, hypotheses),
  }));
  const allDone   = steps.every(s=>s.done);
  const nextStep  = steps.find(s=>!s.done);
  const doneCount = steps.filter(s=>s.done).length;
  // Réduite par défaut une fois 100% complétée ; sinon dépliée par défaut.
  // Remplace l'ancien masquage définitif (localStorage sl_onboarding_done_v1) —
  // la checklist reste toujours consultable, jamais supprimée de l'interface (§6).
  const [collapsed, setCollapsed] = useState(allDone);
  useEffect(()=>{ if(allDone) setCollapsed(true); },[allDone]);

  if(collapsed){
    return(
      <button type="button" onClick={()=>setCollapsed(false)}
        style={{
          display:"flex", alignItems:"center", gap:8, width:"100%",
          background:allDone?`${C.vert}08`:C.blanc, border:`1px solid ${allDone?C.vert:C.border}`,
          borderRadius:4, padding:"9px 14px", marginBottom:28, cursor:"pointer",
          fontFamily:"'Poppins',sans-serif", textAlign:"left",
        }}>
        {allDone
          ? <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={C.vert} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
          : <IcPerf size={14} color={C.or} aria-hidden="true"/>
        }
        <span style={{fontSize:12,fontWeight:600,color:allDone?C.vert:C.noir}}>
          {allDone?tl("checklist.done_label"):tl("checklist.title")}
        </span>
        <span style={{fontSize:11,color:C.gris}}>{doneCount}/{steps.length}</span>
        <span style={{marginLeft:"auto",fontSize:10,color:C.gris}}>▶</span>
      </button>
    );
  }

  return(
    <div style={{
      background:C.blanc, border:`1px solid ${C.border}`,
      borderTop:`3px solid ${C.or}`, borderRadius:4,
      padding:"20px 24px", marginBottom:28,
      boxShadow:"0 2px 8px rgba(0,0,0,0.06)",
    }}>
      {/* Header */}
      {/* Sprint 22 : l'en-tête se replie (flex-wrap) au lieu de dépasser le bord droit de la carte ; la barre de progression devient flexible (60–120 px). */}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:"10px 12px",marginBottom:16}}>
        <div style={{display:"flex",alignItems:"center",gap:10,minWidth:0}}>
          <IcPerf size={16} color={C.noir} aria-hidden="true"/>
          <div>
            <div style={{fontSize:13,fontWeight:700,color:C.noir}}>{tl("checklist.title")}</div>
            <div style={{fontSize:11,color:C.gris}}>{doneCount}/{steps.length} {tl("checklist.steps_completed")}</div>
          </div>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:12,flex:"1 1 auto",justifyContent:"flex-end",minWidth:0}}>
          {/* Barre de progression */}
          <div style={{flex:"1 1 60px",minWidth:60,maxWidth:120,height:5,background:C.border,borderRadius:3}}>
            <div style={{width:`${(doneCount/steps.length)*100}%`,height:"100%",background:C.or,borderRadius:3,transition:"width 0.4s"}}/>
          </div>
          <button type="button" onClick={()=>setCollapsed(true)} title={tl("checklist.collapse_title")}
            style={{background:"transparent",border:"none",fontSize:12,color:C.gris,cursor:"pointer",fontFamily:"'Poppins',sans-serif"}}>
            {tl("checklist.collapse")}
          </button>
        </div>
      </div>

      {/* Étapes */}
      {/* Sprint 22 : tablette (600–799 px) = 2 colonnes ; 4 colonnes en dessous de ~470 px de carte dépassaient le bord droit. ≥ 800 px : inchangé. */}
      <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":isTablet?"repeat(2,minmax(0,1fr))":"repeat(4,1fr)",gap:10}}>
        {steps.map((step,i)=>{
          const isNext = step.id===nextStep?.id;
          return(
            <div key={step.id}
              onClick={()=>onNavigate(step.tab)}
              style={{
                padding:"12px 14px", borderRadius:4, cursor:"pointer",
                border:`1px solid ${step.done?C.vert:isNext?C.or:C.border}`,
                background:step.done?`${C.vert}08`:isNext?`${C.or}08`:C.fond,
                transition:"all 0.15s", position:"relative",
              }}>
              <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:6}}>
                <span style={{color:step.done?C.vert:isNext?C.or:C.gris,display:"flex",alignItems:"center"}}>
                  {step.done
                    ? <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={C.vert} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                    : <step.icon size={16} color={isNext?C.or:C.gris}/>
                  }
                </span>
                <span style={{fontSize:10,fontWeight:700,letterSpacing:"0.08em",
                  color:step.done?C.vert:isNext?C.or:C.gris,
                  textTransform:"uppercase"}}>
                  {tl("checklist.step_label")} {i+1}
                </span>
              </div>
              <div style={{fontSize:11,fontWeight:700,color:step.done?C.vert:C.noir,marginBottom:4}}>
                {step.titre}
              </div>
              <div style={{fontSize:10,color:C.gris,lineHeight:1.5}}>{step.desc}</div>
              {isNext&&(
                <div style={{position:"absolute",top:8,right:8,background:C.or,color:C.blanc,fontSize:10,fontWeight:700,padding:"1px 6px",borderRadius:10}}>
                  {tl("checklist.next_badge")}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}


// ─── GUIDE — composants génériques (Guide Utilisateur & Onboarding v2.1 §7-8) ─
// Aucune dépendance externe — uniquement les tokens C et les props passées.
// Déviation documentée : le référentiel type `icon` en emoji (autorisé pour le
// Guide, distinct de l'interdiction visant la navigation principale — §8). Ici
// Return dispose déjà d'un catalogue d'icônes SVG propre (UI Style & Icônes) ;
// GuideSection accepte donc un composant icône plutôt qu'un emoji, cohérence
// visuelle avec le reste de l'app sans rien retirer au principe sous-jacent.
function GP({c}){
  return <p style={{margin:"0 0 10px",fontSize:12,color:C.brun,lineHeight:1.65}}>{c}</p>;
}
function GStep({n,color,titre,desc}){
  return(
    <div style={{display:"flex",gap:10,alignItems:"flex-start",marginBottom:8}}>
      <div style={{width:20,height:20,borderRadius:"50%",background:color,color:C.blanc,
        fontSize:10,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,marginTop:1}} aria-hidden="true">{n}</div>
      <div style={{fontSize:12,color:C.brun,lineHeight:1.6}}>
        <strong style={{color:C.noir}}>{titre}</strong> — {desc}
      </div>
    </div>
  );
}
function GTag({c,color}){
  return(
    <span style={{display:"inline-flex",fontSize:10,fontWeight:600,color,
      background:`${color}15`,border:`1px solid ${color}33`,
      borderRadius:4,padding:"1px 7px",margin:"0 4px 4px 0"}}>{c}</span>
  );
}
function GuideSection({id,icon:Icon,titre,color,open,onToggle,sectionRef,children}){
  return(
    <div ref={sectionRef} style={{background:C.blanc,borderRadius:4,
      border:`1px solid ${C.border}`,marginBottom:8,overflow:"hidden",scrollMarginTop:16}}>
      <button type="button" onClick={onToggle} style={{width:"100%",display:"flex",
        alignItems:"center",gap:10,padding:"12px 16px",
        background:"none",border:"none",cursor:"pointer",
        textAlign:"left",fontFamily:"inherit"}}>
        <span style={{width:30,height:30,borderRadius:6,
          background:`${color}15`,border:`1px solid ${color}33`,
          display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}} aria-hidden="true">
          <Icon size={15} color={color}/>
        </span>
        <span style={{flex:1,fontWeight:700,fontSize:13,color:C.noir}}>{titre}</span>
        <span style={{color:C.gris,transform:open?"rotate(180deg)":"none",
          transition:prefersReducedMotion()?"none":"transform 0.2s",display:"flex",flexShrink:0}} aria-hidden="true">▾</span>
      </button>
      {open&&(
        <div className="ys-fade-in" style={{padding:"2px 16px 16px"}}>
          {children}
        </div>
      )}
    </div>
  );
}

// GUIDE_TOC — reconstruit avec les 11 sections réelles de Return (§9 : la
// structure de l'objet et le pattern de navigation sont génériques et réutilisés
// tels quels, le contenu de YourCompass ne l'est pas).
// Fonction plutôt que constante — même pattern Option B (Bug #7) que getTourSteps
// et getOnboardingSteps : les titres de section sont aussi réutilisés tels quels
// comme titre de chaque GuideSection, pour ne jamais dupliquer la même chaîne.
function getGuideToc(tl){
  return [
    { id:"bien",        icon:IcBien,       titre:tl("guide.section.bien"),        color:C.rose },
    { id:"fiscal",      icon:IcFiscal,     titre:tl("guide.section.fiscal"),      color:C.or   },
    { id:"hypotheses",  icon:IcHypotheses, titre:tl("guide.section.hypotheses"),  color:C.bleu },
    { id:"comptabilite",icon:IcCompta,     titre:tl("guide.section.comptabilite"),color:C.vert },
    { id:"perf",        icon:IcPerf,       titre:tl("guide.section.perf"),        color:C.rose },
    { id:"flux",        icon:IcFlux,       titre:tl("guide.section.flux"),        color:C.bleu },
    { id:"plusvalue",   icon:IcPlusValue,  titre:tl("guide.section.plusvalue"),   color:C.or   },
    { id:"graphiques",  icon:IcGraphiques, titre:tl("guide.section.graphiques"),  color:C.vert },
    { id:"synthese",    icon:IcSynthese,   titre:tl("guide.section.synthese"),    color:C.rose },
    { id:"glossaire",   icon:IcGlossaire,  titre:tl("guide.section.glossaire"),   color:C.gris },
    { id:"donnees",     icon:IcDonnees,    titre:tl("guide.section.donnees"),     color:C.bleu },
  ];
}

// ─── GUIDE — onglet permanent (Guide Utilisateur & Onboarding v2.1 §7-10) ────
// Groupe "système" de la sidebar, non masquable. État local (openGuide, refs) —
// pas remonté dans App : simplification assumée en l'absence de pont contextuel
// HelpHint (§11, non implémenté cette itération, voir changelog v3.16).
function TabGuide({ onRelaunchTour }){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const GUIDE_TOC = getGuideToc(tl);
  const toc = Object.fromEntries(GUIDE_TOC.map(s=>[s.id,s])); // évite de dupliquer les titres de section
  const [openGuide, setOpenGuide] = useState({bien:true}); // section "bien" ouverte par défaut, §16 item 20
  const guideRefs = useRef({});

  const jumpToGuideSection = (id) => {
    setOpenGuide(p=>({...p,[id]:true}));
    setTimeout(()=>{
      guideRefs.current[id]?.scrollIntoView({behavior:prefersReducedMotion()?"auto":"smooth", block:"start"});
    }, 50);
  };

  return(
    <div>
      <div style={S.pageTitle}>{tl("settings.tab_eyebrow")}</div>
      <div style={S.pageHeading}>{tl("guide.tab_heading")}</div>
      <p style={S.pageSub}>{tl("guide.tab_sub")}</p>

      <div style={{maxWidth:640}}>
        {/* CTA Onboarding — toujours présent, même une fois vu (§7, MANDATORY) */}
        <div style={{background:`${C.rose}06`,border:`1px solid ${C.rose}25`,borderRadius:6,padding:"14px 16px",marginBottom:16,display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
          <div style={{fontSize:12,color:C.brun,lineHeight:1.6}}>
            {tl("guide.cta_text")}
          </div>
          <BtnSecondary onClick={onRelaunchTour}
            style={{flexShrink:0,border:`1px solid ${C.rose}`,color:C.rose,padding:"7px 14px",fontSize:12,fontWeight:700}}>
            {tl("settings.relaunch_tour")}
          </BtnSecondary>
        </div>
        <p style={{fontSize:11,color:C.gris,marginTop:-8,marginBottom:20}}>
          {tl("guide.progress_note_before")} « {tl("checklist.title")} » {tl("guide.progress_note_after")}
        </p>

        {/* Pastilles TOC */}
        <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:20}}>
          {GUIDE_TOC.map(s=>(
            <button type="button" key={s.id} onClick={()=>jumpToGuideSection(s.id)}
              style={{display:"inline-flex",alignItems:"center",gap:5,padding:"5px 11px",borderRadius:6,fontSize:11,fontWeight:600,
                border:`1px solid ${s.color}40`,background:`${s.color}10`,color:s.color,cursor:"pointer",fontFamily:"'Poppins',sans-serif"}}>
              <s.icon size={11} color={s.color} aria-hidden="true"/>{s.titre}
            </button>
          ))}
        </div>

        {/* Sections accordéon */}
        <GuideSection id="bien" icon={IcBien} titre={toc.bien.titre} color={C.rose}
          open={!!openGuide.bien} onToggle={()=>setOpenGuide(p=>({...p,bien:!p.bien}))}
          sectionRef={el=>guideRefs.current.bien=el}>
          <GP c={tl("guide.bien.p1")}/>
          <GStep n="1" color={C.rose} titre={tl("guide.bien.step1_titre")} desc={tl("guide.bien.step1_desc")}/>
          <GStep n="2" color={C.rose} titre={tl("guide.bien.step2_titre")} desc={tl("guide.bien.step2_desc")}/>
          <GStep n="3" color={C.rose} titre={tl("guide.bien.step3_titre")} desc={tl("guide.bien.step3_desc")}/>
          <GP c={<>{tl("guide.bien.p2_before")} « {tl("checklist.title")} » {tl("guide.bien.p2_after")}</>}/>
        </GuideSection>

        <GuideSection id="fiscal" icon={IcFiscal} titre={toc.fiscal.titre} color={C.or}
          open={!!openGuide.fiscal} onToggle={()=>setOpenGuide(p=>({...p,fiscal:!p.fiscal}))}
          sectionRef={el=>guideRefs.current.fiscal=el}>
          <GP c={tl("guide.fiscal.p1")}/>
          <GStep n="1" color={C.or} titre={tl("guide.fiscal.step1_titre")} desc={tl("guide.fiscal.step1_desc")}/>
          <GP c={tl("guide.fiscal.p2")}/>
        </GuideSection>

        <GuideSection id="hypotheses" icon={IcHypotheses} titre={toc.hypotheses.titre} color={C.bleu}
          open={!!openGuide.hypotheses} onToggle={()=>setOpenGuide(p=>({...p,hypotheses:!p.hypotheses}))}
          sectionRef={el=>guideRefs.current.hypotheses=el}>
          <GP c={tl("guide.hypotheses.p1")}/>
          <GStep n="1" color={C.bleu} titre={tl("guide.hypotheses.step1_titre")} desc={tl("guide.hypotheses.step1_desc")}/>
          <GStep n="2" color={C.bleu} titre={tl("guide.hypotheses.step2_titre")} desc={tl("guide.hypotheses.step2_desc")}/>
        </GuideSection>

        <GuideSection id="comptabilite" icon={IcCompta} titre={toc.comptabilite.titre} color={C.vert}
          open={!!openGuide.comptabilite} onToggle={()=>setOpenGuide(p=>({...p,comptabilite:!p.comptabilite}))}
          sectionRef={el=>guideRefs.current.comptabilite=el}>
          <GP c={tl("guide.compta.p1")}/>
          <GStep n="1" color={C.vert} titre={tl("guide.compta.step1_titre")} desc={tl("guide.compta.step1_desc")}/>
          <GStep n="2" color={C.vert} titre={tl("guide.compta.step2_titre")} desc={tl("guide.compta.step2_desc")}/>
          <GP c={tl("guide.compta.p2")}/>
        </GuideSection>

        <GuideSection id="perf" icon={IcPerf} titre={toc.perf.titre} color={C.rose}
          open={!!openGuide.perf} onToggle={()=>setOpenGuide(p=>({...p,perf:!p.perf}))}
          sectionRef={el=>guideRefs.current.perf=el}>
          <GP c={tl("guide.perf.p1")}/>
          {/* Tags non traduits pour l'instant — voir décision en changelog */}
          <div style={{marginBottom:6}}>
            <GTag c="CAF" color={C.rose}/><GTag c="Rendement brut" color={C.rose}/><GTag c="Rendement net" color={C.rose}/><GTag c="TRI" color={C.rose}/>
          </div>
        </GuideSection>

        <GuideSection id="flux" icon={IcFlux} titre={toc.flux.titre} color={C.bleu}
          open={!!openGuide.flux} onToggle={()=>setOpenGuide(p=>({...p,flux:!p.flux}))}
          sectionRef={el=>guideRefs.current.flux=el}>
          <GP c={tl("guide.flux.p1")}/>
        </GuideSection>

        <GuideSection id="plusvalue" icon={IcPlusValue} titre={toc.plusvalue.titre} color={C.or}
          open={!!openGuide.plusvalue} onToggle={()=>setOpenGuide(p=>({...p,plusvalue:!p.plusvalue}))}
          sectionRef={el=>guideRefs.current.plusvalue=el}>
          <GP c={tl("guide.plusvalue.p1")}/>
        </GuideSection>

        <GuideSection id="graphiques" icon={IcGraphiques} titre={toc.graphiques.titre} color={C.vert}
          open={!!openGuide.graphiques} onToggle={()=>setOpenGuide(p=>({...p,graphiques:!p.graphiques}))}
          sectionRef={el=>guideRefs.current.graphiques=el}>
          <GP c={tl("guide.graphiques.p1")}/>
        </GuideSection>

        <GuideSection id="synthese" icon={IcSynthese} titre={toc.synthese.titre} color={C.rose}
          open={!!openGuide.synthese} onToggle={()=>setOpenGuide(p=>({...p,synthese:!p.synthese}))}
          sectionRef={el=>guideRefs.current.synthese=el}>
          <GP c={tl("guide.synthese.p1")}/>
        </GuideSection>

        <GuideSection id="glossaire" icon={IcGlossaire} titre={toc.glossaire.titre} color={C.gris}
          open={!!openGuide.glossaire} onToggle={()=>setOpenGuide(p=>({...p,glossaire:!p.glossaire}))}
          sectionRef={el=>guideRefs.current.glossaire=el}>
          <GP c={tl("guide.glossaire.p1")}/>
        </GuideSection>

        <GuideSection id="donnees" icon={IcDonnees} titre={toc.donnees.titre} color={C.bleu}
          open={!!openGuide.donnees} onToggle={()=>setOpenGuide(p=>({...p,donnees:!p.donnees}))}
          sectionRef={el=>guideRefs.current.donnees=el}>
          <GP c={tl("guide.donnees.p1")}/>
        </GuideSection>
      </div>
    </div>
  );
}


// ─── computeSimulation() — déplacé vers src/engine/computeSimulation.js (R-002.L) ──
// Source de vérité unique désormais src/engine (import en tête de fichier).

// ─── detectAnomalies() — déplacé vers src/engine/detectAnomalies.js (R-002.L) ──
// Source de vérité unique désormais src/engine (import en tête de fichier).

// ─── PANNEAU ANOMALIES ────────────────────────────────────────────────────────
function PanneauAnomalies({anomalies, onClose}){
  const isMobile = useIsMobile();
  const errors = anomalies.filter(a=>a.sev==="error");
  const warns  = anomalies.filter(a=>a.sev==="warn");
  const infos  = anomalies.filter(a=>a.sev==="info");

  const sevStyle = {
    error:{ bg:"#FEF2F2", border:"#FECACA", icon:({size=13,color="#DC2626"})=><IcError size={size} color={color}/>, label:"Erreur",   color:"#DC2626" },
    warn: { bg:"#FFFBEB", border:"#FDE68A", icon:({size=13,color="#D97706"})=><IcWarn aria-hidden="true" size={size} color={color}/>, label:"Attention",color:"#D97706" },
    info: { bg:"#EFF6FF", border:"#BFDBFE", icon:({size=13,color="#2563EB"})=><IcInfo  size={size} color={color}/>, label:"Info",     color:"#2563EB" },
  };

  return(
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",zIndex:1000,display:"flex",alignItems:"flex-start",justifyContent:"flex-end",padding:isMobile?0:16,fontFamily:"'Poppins',sans-serif"}}
      onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
      <div style={{background:C.blanc,borderRadius:isMobile?0:6,width:isMobile?"100vw":480,maxHeight:isMobile?"100dvh":"90vh",display:"flex",flexDirection:"column",boxShadow:"0 20px 60px rgba(0,0,0,0.25)",paddingBottom:isMobile?"env(safe-area-inset-bottom, 0px)":0}}>
        {/* Header */}
        <div style={{padding:"20px 24px 16px",borderBottom:`1px solid ${C.border}`,display:"flex",justifyContent:"space-between",alignItems:"center",flexShrink:0}}>
          <div>
            <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.1em",textTransform:"uppercase",color:C.rose,marginBottom:4}}>CONTRÔLE QUALITÉ</div>
            <div style={{fontSize:16,fontWeight:700,color:C.noir}}>Analyse des données</div>
          </div>
          <div style={{display:"flex",alignItems:"center",gap:12}}>
            <div style={{display:"flex",gap:8}}>
              {errors.length>0&&<span style={{background:"#FEF2F2",color:"#DC2626",fontSize:11,fontWeight:700,padding:"2px 8px",borderRadius:20,border:"1px solid #FECACA"}}>{errors.length} erreur{errors.length>1?"s":""}</span>}
              {warns.length>0 &&<span style={{background:"#FFFBEB",color:"#D97706",fontSize:11,fontWeight:700,padding:"2px 8px",borderRadius:20,border:"1px solid #FDE68A"}}>{warns.length} alerte{warns.length>1?"s":""}</span>}
              {infos.length>0 &&<span style={{background:"#EFF6FF",color:"#2563EB",fontSize:11,fontWeight:700,padding:"2px 8px",borderRadius:20,border:"1px solid #BFDBFE"}}>{infos.length} info{infos.length>1?"s":""}</span>}
            </div>
            <button type="button" aria-label="Fermer" onClick={onClose} style={{background:"transparent",border:"none",fontSize:18,cursor:"pointer",color:C.gris}}>✕</button>
          </div>
        </div>

        {/* Liste */}
        <div style={{overflowY:"auto",padding:"12px 0"}}>
          {anomalies.length===0?(
            <div style={{padding:"40px 24px",textAlign:"center"}}>
              <div style={{marginBottom:12}}><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#16A34A" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg></div>
              <div style={{fontSize:14,fontWeight:700,color:C.noir,marginBottom:6}}>Aucune anomalie détectée</div>
              <div style={{fontSize:12,color:C.gris}}>Vos données semblent cohérentes. Les calculs peuvent être considérés comme fiables.</div>
            </div>
          ):(
            anomalies.map((a,i)=>{
              const st=sevStyle[a.sev];
              return(
                <div key={i} style={{margin:"4px 12px",padding:"12px 14px",background:st.bg,border:`1px solid ${st.border}`,borderRadius:4,borderLeft:`3px solid ${st.color}`}}>
                  <div style={{display:"flex",alignItems:"flex-start",gap:8}}>
                    <span style={{flexShrink:0,marginTop:1,display:"flex",alignItems:"center"}}>{st.icon}</span>
                    <div style={{flex:1}}>
                      <div style={{fontSize:11,fontWeight:700,color:st.color,marginBottom:2,letterSpacing:"0.04em"}}>{st.label} — {a.cat}</div>
                      <div style={{fontSize:12,fontWeight:600,color:C.noir,marginBottom:a.hint?4:0}}>{a.msg}</div>
                      {a.hint&&<div style={{fontSize:11,color:C.gris,lineHeight:1.5}}>{a.hint}</div>}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div style={{padding:"12px 24px",borderTop:`1px solid ${C.border}`,flexShrink:0,background:C.fond}}>
          <div style={{fontSize:11,color:C.gris}}>
            Les anomalies n&apos;empêchent pas les calculs. Elles vous aident à identifier les données manquantes ou incohérentes.
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── BADGE ANOMALIES (topbar) ─────────────────────────────────────────────────
function AnomaliesBadge({anomalies, onClick}){
  const errors = anomalies.filter(a=>a.sev==="error").length;
  const warns  = anomalies.filter(a=>a.sev==="warn").length;
  if(anomalies.length===0) return(
    <button type="button" onClick={onClick} style={{display:"flex",alignItems:"center",gap:4,background:"transparent",border:`1px solid rgba(255,255,255,0.12)`,borderRadius:3,padding:"4px 10px",cursor:"pointer",color:"#4ade80",fontSize:11,fontWeight:600,fontFamily:"'Poppins',sans-serif"}}>
      ✓ Données OK
    </button>
  );
  return(
    <button type="button" onClick={onClick} style={{display:"flex",alignItems:"center",gap:6,background:errors>0?"#FEF2F2":"#FFFBEB",border:`1px solid ${errors>0?"#FECACA":"#FDE68A"}`,borderRadius:3,padding:"4px 10px",cursor:"pointer",fontFamily:"'Poppins',sans-serif"}}>
      {errors>0&&<span style={{fontSize:11,fontWeight:700,color:"#DC2626"}}>{errors} erreur{errors>1?"s":""}</span>}
      {warns>0 &&<span style={{fontSize:11,fontWeight:700,color:"#D97706"}}>{warns>0&&errors>0?" · ":""}{warns} alerte{warns>1?"s":""}</span>}
    </button>
  );
}

// ─── INDICATEUR DONNÉES MANQUANTES (inline dans résultats) ───────────────────
function MissingDataHint({label, reason}){
  return(
    <div style={{display:"inline-flex",alignItems:"center",gap:6,background:"#FFFBEB",border:"1px solid #FDE68A",borderRadius:3,padding:"3px 10px",fontSize:11,color:"#92400E"}}>
      <IcWarn aria-hidden="true" size={12} color="#92400E"/>
      <span><strong>{label}</strong> non calculable — {reason}</span>
    </div>
  );
}

// ─── COMPOSANTS ATOMIQUES ─────────────────────────────────────────────────────
// ─── VALIDATION DE FORMULAIRES — STANDARD YOURSTONE v1.0 ─────────────────────
// Module Validators — règles pures, réutilisables, retournent null (valide) ou un message d'erreur en français.
// Toutes les règles sauf `required` sont permissives sur le vide (un champ optionnel non rempli ne déclenche jamais d'erreur de format).
const Validators = {
  required: (v, label="Ce champ") => (v===undefined||v===null||String(v).trim()==="")
    ? `${label} est requis` : null,

  minLength: (min) => (v, label="Ce champ") => (v&&String(v).trim().length<min)
    ? `${label} doit contenir au moins ${min} caractères` : null,

  email: (v, label="L'email") => {
    if(!v) return null; // optionnel sauf si combiné avec required
    const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
    return ok ? null : `${label} n'est pas valide`;
  },

  phone: (v, label="Le téléphone") => {
    if(!v) return null;
    const digits = v.replace(/[\s.\-]/g,"");
    const ok = /^(0|\+33)[1-9](\d{2}){4}$/.test(digits);
    return ok ? null : `${label} doit être un numéro français valide`;
  },

  positiveNumber: (v, label="Ce champ") => {
    if(v===""||v===null||v===undefined) return null;
    const n = parseNum(v);
    return (isNaN(n)||n<0) ? `${label} doit être un nombre positif` : null;
  },

  minValue: (min) => (v, label="Ce champ") => {
    if(v===""||v===null||v===undefined) return null;
    const n = parseNum(v);
    return (isNaN(n)||n<min) ? `${label} doit être supérieur ou égal à ${min}` : null;
  },

  maxValue: (max) => (v, label="Ce champ") => {
    if(v===""||v===null||v===undefined) return null;
    const n = parseNum(v);
    return (isNaN(n)||n>max) ? `${label} doit être inférieur ou égal à ${max}` : null;
  },

  dateNotFuture: (v, label="La date") => {
    if(!v) return null;
    return (new Date(v) > new Date()) ? `${label} ne peut pas être dans le futur` : null;
  },

  dateAfter: (otherDate, otherLabel="la date de début") => (v, label="La date") => {
    if(!v||!otherDate) return null;
    return (new Date(v) <= new Date(otherDate)) ? `${label} doit être postérieure à ${otherLabel}` : null;
  },
};

// Exécute une liste de règles sur une valeur, retourne le premier message d'erreur trouvé ou null
function runRules(value, rules, label){
  for(const rule of rules){
    const msg = rule(value, label);
    if(msg) return msg;
  }
  return null;
}

// Hook useFormValidation — prend un schéma déclaratif {champ: {value, rules, label}}
// Usage : const { errors, validateAll, clearField, hasErrors } = useFormValidation({
//   nom: { value: nom, rules: [Validators.required], label: "Le nom du bien" },
// });
// onClick={() => { if (validateAll()) save(); }}
function useFormValidation(schema){
  const [errors, setErrors] = useState({});

  function validateAll(){
    const next = {};
    Object.entries(schema).forEach(([field, cfg])=>{
      const msg = runRules(cfg.value, cfg.rules, cfg.label);
      if(msg) next[field] = msg;
    });
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function clearField(field){
    setErrors(prev => { const n = {...prev}; delete n[field]; return n; });
  }

  return { errors, validateAll, clearField, hasErrors: Object.keys(errors).length > 0 };
}

function Field({label,required,hint,children,valid,error}){
  return(
    <div style={S.field}>
      <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:5}}>
        <label style={{...S.label,color:error?"#DC2626":S.label.color}}>{label}{required&&<span style={S.labelRequired}>*</span>}</label>
        {!error&&valid===true  && <span style={{fontSize:10,color:C.vert,fontWeight:700}}>✓</span>}
        {!error&&valid===false && <span style={{fontSize:10,color:C.rose,fontWeight:700}}>!</span>}
      </div>
      {children}
      {/* Erreur de validation — spec YourStone Form Validation §8 : toujours rouge #DC2626, jamais le rose de marque */}
      {error&&(
        <div style={{fontSize:10,color:"#DC2626",marginTop:4,display:"flex",alignItems:"center",gap:4}}>
          <IcWarn aria-hidden="true" size={10} color="#DC2626"/> {error}
        </div>
      )}
      {!error&&hint&&<span style={S.inputHint}>{hint}</span>}
    </div>
  );
}
// Formate un nombre en string lisible "83 500" (séparateur espace)
const fmtInputNum = (v) => {
  if(v===""||v===null||v===undefined) return "";
  const n = parseFloat(String(v).replace(/\s/g,"").replace(",","."));
  if(isNaN(n)) return String(v);
  // Garder les décimales saisies
  const str = String(v).replace(/\s/g,"");
  const hasDecimal = str.includes(".") || str.includes(",");
  if(hasDecimal) return str; // ne pas reformater pendant la saisie décimale
  return new Intl.NumberFormat("fr-FR",{maximumFractionDigits:0}).format(n);
};
// Champs monétaires — auto-formatage
const MONEY_SUFFIXES = ["€","€/an","%","%/an","m²","ans","mois"];
function Input({value,onChange,placeholder,suffix,disabled,type:inputType,error}){
  const [focused, setFocused] = useState(false);
  const [display, setDisplay] = useState("");

  // Sync display depuis value externe
  useEffect(()=>{
    if(!focused){
      const isMoney = suffix&&["€","€/an"].includes(suffix);
      setDisplay(isMoney && value!=="" ? fmtInputNum(value) : String(value??"")); 
    }
  },[value,focused,suffix]);

  const handleChange = (e) => {
    const isMoney   = suffix && ["€","€/an"].includes(suffix);
    const isNumeric = suffix && ["%","%/an","ans","mois","m²"].includes(suffix);
    let raw = e.target.value;
    if(isMoney || isNumeric){
      // Autoriser : chiffres, séparateur décimal (. ou ,), signe moins en tête, espaces
      raw = raw.replace(/[^0-9.,\-\s]/g,"");
    }
    setDisplay(isMoney ? raw : e.target.value);
    onChange(isMoney ? raw.replace(/\s/g,"") : raw);
  };

  const handleFocus = () => {
    setFocused(true);
    // Afficher valeur brute sans formatage pendant la saisie
    setDisplay(String(value??""));
  };

  const handleBlur = () => {
    setFocused(false);
    const isMoney = suffix&&["€","€/an"].includes(suffix);
    if(isMoney && value!=="") setDisplay(fmtInputNum(value));
    else setDisplay(String(value??""));
  };

  const borderColor = error ? "#DC2626" : focused ? C.or : C.border;
  return(
    <div style={{position:"relative",display:"flex",alignItems:"center"}}>
      <input
        type={inputType||"text"}
        value={focused ? String(value??"") : display}
        onChange={handleChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        placeholder={placeholder}
        disabled={disabled}
        style={{...S.input,borderColor,background:error?"#FFF5F5":S.input.background,paddingRight:suffix?36:12,transition:"border-color 0.15s"}}
      />
      {suffix&&<span style={{position:"absolute",right:10,fontSize:12,color:focused?C.or:C.gris,fontWeight:600,pointerEvents:"none",transition:"color 0.15s"}}>{suffix}</span>}
    </div>
  );
}
function CalcField({label,value,hint,color=C.bleu}){
  return(
    <div style={S.field}>
      <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:5}}>
        <label style={S.label}>{label}</label>
        <span style={{...S.calcBadge,color,background:`${color}18`}}>⟳ calculé</span>
      </div>
      <div style={S.inputCalc}>{value}</div>
      {hint&&<span style={S.inputHint}>{hint}</span>}
    </div>
  );
}
function Select({value,onChange,options}){
  return <select value={value} onChange={e=>onChange(e.target.value)} style={{...S.input,cursor:"pointer"}}>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>;
}

// ─── SYSTÈME DE BOUTONS UNIFIÉ — UX Référentiel §4 (audit v1.1) ───────────────
// Source unique de style pour toute action de l'app. Migration progressive
// tab par tab / modale par modale — voir CHANGELOG pour l'état d'avancement.
// Le prop style permet les variations de mise en page légitimes (width:100%,
// textAlign, flexDirection...) sans dupliquer la couleur ou le poids du texte.
function BtnPrimary({children, disabled, style, ...rest}){
  return <button type="button" disabled={disabled}
    style={{...S.btnPrimary, opacity:disabled?0.5:1, cursor:disabled?"not-allowed":"pointer", ...style}}
    {...rest}>{children}</button>;
}
function BtnSecondary({children, disabled, style, ...rest}){
  return <button type="button" disabled={disabled}
    style={{...S.btnSecondary, opacity:disabled?0.5:1, cursor:disabled?"not-allowed":"pointer", ...style}}
    {...rest}>{children}</button>;
}
function BtnDanger({children, disabled, style, ...rest}){
  return <button type="button" disabled={disabled}
    style={{...S.btnDanger, opacity:disabled?0.5:1, cursor:disabled?"not-allowed":"pointer", ...style}}
    {...rest}>{children}</button>;
}
function IBtn({children, title, style, ...rest}){
  const isMobile = useIsMobile();
  // Cible tactile ≥44×44px sur mobile — Responsive Mobile Standard §1 (écart #9, MANDATORY).
  // Appliqué après ...style pour l'emporter même quand un call-site réduit le padding
  // (ex. le bouton de suppression des cartes Dashboard, padding:"2px 4px").
  return <button type="button" title={title} style={{...S.btnIcon, ...style, ...(isMobile?{minWidth:44,minHeight:44}:{})}} {...rest}>{children}</button>;
}
function SectionTitle({children,color=C.or}){
  return <div style={S.sectionTitle}><span style={S.sectionAccent(color)}/>{children}</div>;
}
function NoYearSelected(){
  return(
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",height:"52vh",gap:14,textAlign:"center",padding:"0 32px"}}>
      <div style={{width:56,height:56,borderRadius:"50%",background:`${C.or}18`,border:`2px dashed ${C.or}`,display:"flex",alignItems:"center",justifyContent:"center",}}><IcHypotheses size={24} color={`${C.or}`}/></div>
      <div style={{fontSize:15,fontWeight:700,color:C.noir}}>Aucune année sélectionnée</div>
      <div style={{fontSize:13,color:C.gris,maxWidth:320,lineHeight:1.6}}>Utilisez les flèches <strong>‹ ›</strong> ou cliquez sur une année dans la barre de navigation pour commencer la saisie.</div>
      <div style={{fontSize:12,color:C.or,fontWeight:600,cursor:"default"}}>↑ Barre de navigation</div>
    </div>
  );
}
function NoData(){
  return(
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",height:"52vh",gap:14,textAlign:"center",padding:"0 32px"}}>
      <div style={{width:56,height:56,borderRadius:"50%",background:`${C.bleu}12`,border:`2px dashed ${C.bleu}`,display:"flex",alignItems:"center",justifyContent:"center",}}><IcPerf size={24} color={`${C.bleu}`}/></div>
      <div style={{fontSize:15,fontWeight:700,color:C.noir}}>Aucune donnée à afficher</div>
      <div style={{fontSize:13,color:C.gris,maxWidth:340,lineHeight:1.6}}>Renseignez les données dans les onglets <strong>Bien &amp; Financement</strong> et <strong>Comptabilité</strong>, puis ajoutez au moins une année via la barre de navigation.</div>
    </div>
  );
}


// ─── SPARKLINE SVG ────────────────────────────────────────────────────────────
function Sparkline({values, color=C.vert, width=80, height=28, showDots=true}){
  if(!values||values.length<2) return null;
  const valid = values.map(v=>typeof v==="number"&&!isNaN(v)?v:0);
  const min = valid.length>0?Math.min(...valid):0, max = valid.length>0?Math.max(...valid):1;
  const range = max - min || 1;
  const pad = 3;
  const pts = valid.map((v,i)=>[
    pad + (i/(valid.length-1))*(width-pad*2),
    pad + (1-(v-min)/range)*(height-pad*2)
  ]);
  const path = pts.map((p,i)=>(i===0?`M${p[0]},${p[1]}`:`L${p[0]},${p[1]}`)).join(" ");
  const fillPath = path + ` L${pts[pts.length-1][0]},${height} L${pts[0][0]},${height} Z`;
  const trend = valid[valid.length-1] >= valid[0];
  const lineColor = color;
  return(
    <svg width={width} height={height} style={{overflow:"visible",flexShrink:0}}>
      <path d={fillPath} fill={lineColor} fillOpacity={0.08}/>
      <path d={path} stroke={lineColor} strokeWidth={1.5} fill="none" strokeLinejoin="round" strokeLinecap="round"/>
      {showDots&&pts.map((p,i)=>i===pts.length-1?(
        <circle key={i} cx={p[0]} cy={p[1]} r={2.5} fill={lineColor}/>
      ):null)}
    </svg>
  );
}

// ─── KPI CARD AVEC SPARKLINE ──────────────────────────────────────────────────
// Sprint 27 : propriétés OPTIONNELLES (comportement par défaut strictement inchangé pour tous les usages existants) :
//   showTrend (défaut true) ; trend (nombre | null) remplace le delta automatique ; trendLabel ; period (ligne de période) ; help (aide courte) ; valueSize.
function KpiCard({label, value, color, sparkValues, subLabel, showTrend=true, trend:trendProp, trendLabel, period, help, valueSize=18}){
  const trendAuto = sparkValues&&sparkValues.length>=2
    ? sparkValues[sparkValues.length-1] - sparkValues[sparkValues.length-2]
    : null;
  const trend = !showTrend ? null : (trendProp!==undefined ? trendProp : trendAuto);
  const trendColor = trend===null?C.gris:trend>0?C.vert:trend<0?C.rose:C.gris;
  const trendIcon  = trend===null?"":trend>0?"↗":trend<0?"↘":"→";
  return(
    <div style={{...S.summaryCard,borderTop:`3px solid ${color}`,gap:0}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:6}}>
        <span style={{...S.summaryLabel,flex:1}}>{label}</span>
        {sparkValues&&<Sparkline values={sparkValues} color={color} width={64} height={24}/>}
      </div>
      <span style={{...S.summaryValue,fontSize:valueSize,color,lineHeight:1.1}}>{value}</span>
      {period&&<div style={{fontSize:11,fontWeight:600,color:C.brun,marginTop:4}}>{period}</div>}
      {(subLabel||trend!==null)&&(
        <div style={{display:"flex",alignItems:"center",gap:6,marginTop:4,flexWrap:"wrap"}}>
          {subLabel&&<span style={S.summaryValueSmall}>{subLabel}</span>}
          {trend!==null&&<span style={{fontSize:11,fontWeight:600,color:trendColor}}>{trendIcon} {fmt.eur(Math.abs(trend))}{trendLabel?<span style={{fontWeight:400,color:C.gris}}> {trendLabel}</span>:null}</span>}
        </div>
      )}
      {help&&<div style={{fontSize:10.5,color:C.gris,marginTop:8,lineHeight:1.45}}>{help}</div>}
    </div>
  );
}

// Mini badge positif/négatif
function ValBadge({v,fmt:fmtFn=fmt.eur,missingReason}){
  const color=v>0?C.vert:v<0?C.rose:C.gris;
  if((v===undefined||v===null||isNaN(v))&&missingReason){
    return(
      <span title={missingReason} style={{color:"#D97706",fontSize:10,fontWeight:600,cursor:"help",borderBottom:"1px dashed #D97706"}}>
        — ?
      </span>
    );
  }
  return <span style={{color,fontWeight:700}}>{fmtFn(v)}</span>;
}


// ─── AVATAR ───────────────────────────────────────────────────────────────────
function Avatar({profil, size=36, onClick}){
  const inits = initiales(profil);
  const bg    = profil.couleur || avatarColor(inits);
  const IconCmp = profil.icone ? AVATAR_ICONS[profil.icone] : null;
  if(profil.photo){
    return(
      <img src={profil.photo} alt="avatar" onClick={onClick}
        style={{width:size,height:size,borderRadius:"50%",objectFit:"cover",cursor:onClick?"pointer":"default",border:`2px solid ${C.rose}`,flexShrink:0}}/>
    );
  }
  const Tag = onClick ? "button" : "div";
  return(
    <Tag onClick={onClick||undefined}
      style={{width:size,height:size,borderRadius:"50%",background:bg,display:"flex",alignItems:"center",justifyContent:"center",fontSize:size*0.38,fontWeight:700,color:C.blanc,cursor:onClick?"pointer":"default",flexShrink:0,border:`2px solid ${bg}`,userSelect:"none",...(onClick?{fontFamily:"inherit"}:{})}}
      {...(onClick?{type:"button"}:{})}>
      {IconCmp ? <IconCmp size={size*0.5} color={C.blanc}/> : inits}
    </Tag>
  );
}


// ─── MODAL NOUVELLE ANALYSE ───────────────────────────────────────────────────
function ModalNouvelleAnalyse({onConfirm, onClose, bienSourcePourSim=null}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const isMobile = useIsMobile();
  const [nom,      setNom]      = useState("");
  const [typeBien, setTypeBien] = useState("T1");
  const [modeChoix,setModeChoix]= useState("analyse"); // "analyse" | "simulation"
  const curY = new Date().getFullYear();
  const [anneeAchat,   setAnneeAchat]   = useState(String(curY));
  const [anneeExploit, setAnneeExploit] = useState(String(curY));
  const [focused,      setFocused]      = useState(false);
  const types = ["Studio","T1","T2","T3","T4","T5+","Local commercial","Parking"];
  const years = Array.from({length: curY-1989}, (_,i) => String(curY-i));
  const handleAchatChange = (y) => {
    setAnneeAchat(y);
    if(parseInt(anneeExploit)<parseInt(y)) setAnneeExploit(y);
  };

  // Validation — spec YourStone Form Validation v1.0
  // Note i18n : label volontairement laissé en français en dur ici — Validators
  // n'est pas encore migré vers createValidators(locale) (Validation de Formulaires
  // Standard v1.1, variante i18n). Traduire seulement ce label produirait un message
  // mixte fr/en (cf. bug RadarStone documenté dans le Standard i18n). À revisiter
  // quand Validators sera migré, dans une micro-tâche dédiée à ce module transverse.
  const { errors, validateAll, clearField } = useFormValidation({
    nom: { value: nom, rules: [Validators.required], label: "Le nom de l'analyse" },
  });

  const handleConfirm = () => {
    if(!validateAll()) return; // bloque la sauvegarde, affiche l'erreur
    onConfirm({nom:nom.trim(), type_bien:typeBien, mode:modeChoix, annee_achat:anneeAchat, annee_exploitation:anneeExploit});
  };

  // Accessibilité (backlog IA — ia-seed-1) : piège de focus, Échap = Fermer, focus initial, restitution
  const panelRef = useRef(null);
  useFocusTrap(panelRef, true, onClose);

  return(
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.55)",zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'Poppins',sans-serif"}}
      onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="sl-modal-nouvelle-analyse-titre"
        style={{background:C.blanc,borderRadius:6,width:isMobile?"calc(100vw - 32px)":460,maxWidth:460,padding:isMobile?20:32,boxShadow:"0 20px 60px rgba(0,0,0,0.25)"}}>

        {/* En-tête */}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:24}}>
          <div>
            <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.12em",textTransform:"uppercase",color:C.rose,marginBottom:4}}>{tl("newanalyse.eyebrow")}</div>
            <div id="sl-modal-nouvelle-analyse-titre" style={{fontSize:18,fontWeight:700,color:C.noir}}>{tl("newanalyse.title")}</div>
            <div style={{fontSize:12,color:C.gris,marginTop:4}}>{tl("newanalyse.subtitle")}</div>
          </div>
          <IBtn aria-label={tl("common.close")} onClick={onClose} style={{fontSize:18,color:C.gris,padding:"0 4px"}}>✕</IBtn>
        </div>

        {/* Choix du mode */}
        <div style={{display:"flex",gap:12,marginBottom:24}}>
          {[
            {id:"analyse",    icon:IcAnalyse,    label:tl("newanalyse.mode_analyse_label"),    desc:tl("newanalyse.mode_analyse_desc"),           color:C.bleu},
            {id:"simulation", icon:IcSimulation, label:tl("newanalyse.mode_simulation_label"), desc:tl("newanalyse.mode_simulation_desc"),   color:"#7C3AED"},
          ].map(m=>(
            <button key={m.id} type="button" onClick={()=>setModeChoix(m.id)}
              style={{flex:1,border:`2px solid ${modeChoix===m.id?m.color:C.border}`,borderRadius:4,padding:"10px 14px",cursor:"pointer",
                background:modeChoix===m.id?`${m.color}08`:"transparent",transition:"all 0.15s",textAlign:"left",fontFamily:"'Poppins',sans-serif"}}>
              <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:3}}>
                <span style={{color:modeChoix===m.id?m.color:C.gris,display:"flex",alignItems:"center"}}>
                  <m.icon size={15} color={modeChoix===m.id?m.color:C.gris}/>
                </span>
                <span style={{fontSize:12,fontWeight:700,color:modeChoix===m.id?m.color:C.noir}}>{m.label}</span>
                {modeChoix===m.id&&<span style={{...S.tag(m.color),fontSize:10}}>{tl("common.selected")}</span>}
              </div>
              <div style={{fontSize:11,color:C.gris}}>{m.desc}</div>
            </button>
          ))}
        </div>

        {modeChoix==="simulation"&&bienSourcePourSim&&(
          <div style={{...S.infoBox,borderLeftColor:"#7C3AED",marginBottom:16}}>
            <strong>{tl("newanalyse.prefill_title")}</strong> {tl("newanalyse.prefill_before")} <strong>{bienSourcePourSim.bien.nom}</strong> {tl("newanalyse.prefill_after")}
          </div>
        )}

        {/* Formulaire */}
        <div style={{display:"flex",flexDirection:"column",gap:16,marginBottom:24}}>
          <div style={S.field}>
            <label style={{...S.label,color:errors.nom?"#DC2626":S.label.color}}>{tl("newanalyse.label_nom")} <span style={S.labelRequired}>*</span></label>
            <input
              value={nom}
              onChange={e=>{setNom(e.target.value);clearField("nom");}}
              onKeyDown={e=>{ if(e.key==="Enter") handleConfirm(); }}
              onFocus={()=>setFocused(true)}
              onBlur={()=>setFocused(false)}
              placeholder={tl("newanalyse.placeholder_nom")}
              autoFocus
              style={{...S.input, borderColor:errors.nom?"#DC2626":focused?C.or:C.border, background:errors.nom?"#FFF5F5":C.blanc}}
            />
            {errors.nom
              ? <div style={{fontSize:10,color:"#DC2626",marginTop:4,display:"flex",alignItems:"center",gap:4}}><IcWarn aria-hidden="true" size={10} color="#DC2626"/> {errors.nom}</div>
              : <span style={S.inputHint}>{tl("newanalyse.hint_nom")}</span>
            }
          </div>
          <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"1fr 1fr",gap:16}}>
            <div style={S.field}>
              <label style={S.label}>{tl("newanalyse.label_type")}</label>
              <select value={typeBien} onChange={e=>setTypeBien(e.target.value)}
                style={{...S.input,cursor:"pointer"}}>
                {types.map(ty=><option key={ty} value={ty}>{ty}</option>)}
              </select>
            </div>
            <div style={S.field}>
              <label style={S.label}>{tl("newanalyse.label_annee_achat")} <span style={S.labelRequired}>*</span></label>
              <select value={anneeAchat} onChange={e=>handleAchatChange(e.target.value)}
                style={{...S.input,cursor:"pointer"}}>
                {years.map(y=><option key={y} value={y}>{y}</option>)}
              </select>
              <span style={S.inputHint}>{tl("newanalyse.hint_annee_achat")}</span>
            </div>
          </div>
          <div style={S.field}>
            <label style={S.label}>{tl("newanalyse.label_annee_exploit")} <span style={S.labelRequired}>*</span></label>
            <select value={anneeExploit} onChange={e=>setAnneeExploit(e.target.value)}
              style={{...S.input,cursor:"pointer"}}>
              {years.filter(y=>parseInt(y)>=parseInt(anneeAchat)).map(y=>(
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <span style={S.inputHint}>{tl("newanalyse.hint_annee_exploit")}</span>
          </div>
        </div>

        {/* Actions */}
        <div style={{display:"flex",gap:12,justifyContent:"flex-end"}}>
          <BtnSecondary onClick={onClose} style={{padding:"9px 20px"}}>
            {tl("common.cancel")}
          </BtnSecondary>
          <BtnPrimary onClick={handleConfirm} style={{padding:"9px 24px"}}>
            {tl("newanalyse.cta_create")}
          </BtnPrimary>
        </div>
      </div>
    </div>
  );
}


// ─── CHANGELOG PANEL (utilisé depuis ParametresContent) ─────────────────────
function ChangelogPanel(){
  const [expanded, setExpanded] = useState(CHANGELOG[0].version);
  return(
    <div style={{maxHeight:340,overflowY:"auto",paddingRight:2}}>
      {CHANGELOG.map(entry=>{
        const isOpen    = expanded===entry.version;
        const isCurrent = entry.version===APP_VERSION;
        return(
          <div key={entry.version} style={{marginBottom:4,borderRadius:4,overflow:"hidden",border:`1px solid ${isCurrent?C.rose:C.border}`}}>
            {/* Header version */}
            <button type="button" onClick={()=>setExpanded(isOpen?null:entry.version)}
              style={{width:"100%",padding:"8px 12px",cursor:"pointer",background:isCurrent?`${C.rose}08`:C.fond,display:"flex",alignItems:"center",gap:8,border:"none",textAlign:"left",fontFamily:"'Poppins',sans-serif"}}>
              <span style={{fontSize:11,fontWeight:700,color:isCurrent?C.rose:C.gris,minWidth:32}}>v{entry.version}</span>
              <span style={{fontSize:11,color:C.gris,flex:1}}>{entry.label}</span>
              {isCurrent&&<span style={{fontSize:10,fontWeight:700,background:C.rose,color:C.blanc,padding:"1px 6px",borderRadius:10}}>ACTUELLE</span>}
              <span style={{fontSize:10,color:C.gris,opacity:0.5}}>{isOpen?"▲":"▼"}</span>
            </button>
            {isOpen&&(
              <div style={{padding:"8px 12px 10px",background:C.blanc,borderTop:`1px solid ${C.border}`}}>
                <div style={{fontSize:10,color:C.gris,marginBottom:6,letterSpacing:"0.06em"}}>{entry.date}</div>
                {entry.changes.map((ch,i)=>(
                  <div key={i} style={{display:"flex",gap:6,marginBottom:3,alignItems:"flex-start"}}>
                    <span style={{color:isCurrent?C.rose:C.or,fontSize:11,flexShrink:0,marginTop:1}}>·</span>
                    <span style={{fontSize:11,color:C.brun,lineHeight:1.5}}>{ch}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── MODAL MON PROFIL — identité personnelle uniquement (Header & Sidebar v2.0 §4) ──
// Ouvert depuis l'avatar en bas de la sidebar (vue analyse) ou depuis le tableau de
// bord (vue portefeuille, sans sidebar). Ne contient jamais de configuration du parc
// — voir ParametresContent pour ce registre, strictement séparé.
function ModalMonProfil({profil, onSave, onClose}){
  const { locale, setLocale } = useLocale();
  const tl = (key) => t(key, locale);
  const isMobile = useIsMobile();
  const [draft, setDraft] = useState({...profil});
  const [saved, setSaved] = useState(false);
  const fileRef = useRef();

  useEffect(()=>{ setDraft({...profil}); },[profil]);

  const setD = k => v => setDraft(prev=>({...prev,[k]:v}));

  // Validation — spec YourStone Form Validation v1.0
  // Note i18n : labels laissés en français, même raison que ModalNouvelleAnalyse
  // (Validators non encore migré vers createValidators(locale)).
  const { errors, validateAll, clearField } = useFormValidation({
    nom:   { value: draft.nom,   rules: [Validators.required],                   label: "Le nom" },
    email: { value: draft.email, rules: [Validators.required, Validators.email], label: "L'email" },
  });

  const handleSave = () => {
    if(!validateAll()) return; // bloque la sauvegarde, affiche les erreurs
    onSave(draft);
    setSaved(true);
    setTimeout(()=>setSaved(false),1500);
  };

  const handlePhoto = (e) => {
    const file=e.target.files[0]; if(!file) return;
    const reader=new FileReader();
    reader.onload=ev=>setD("photo")(ev.target.result);
    reader.readAsDataURL(file);
  };

  // Accessibilité (backlog IA — ia-seed-1)
  const panelRef = useRef(null);
  useFocusTrap(panelRef, true, onClose);

  return(
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.55)",zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'Poppins',sans-serif"}}
      onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="sl-modal-profil-titre"
        style={{background:C.blanc,borderRadius:6,width:isMobile?"calc(100vw - 32px)":380,maxWidth:380,padding:isMobile?20:28,boxShadow:"0 20px 60px rgba(0,0,0,0.25)"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:20}}>
          <div>
            <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.12em",textTransform:"uppercase",color:C.rose,marginBottom:4}}>{tl("profil.eyebrow")}</div>
            <div id="sl-modal-profil-titre" style={{fontSize:16,fontWeight:700,color:C.noir}}>{tl("profil.title")}</div>
          </div>
          <IBtn aria-label={tl("common.close")} onClick={onClose} style={{fontSize:18,color:C.gris,padding:"0 4px"}}>✕</IBtn>
        </div>

        <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:18,padding:"10px 12px",background:C.fond,borderRadius:4}}>
          <Avatar profil={draft} size={48} onClick={()=>fileRef.current.click()}/>
          <div>
            <div style={{fontSize:12,fontWeight:600,color:C.noir,marginBottom:4}}>{draft.prenom||tl("profil.fallback_prenom")} {draft.nom||tl("profil.fallback_nom")}</div>
            <BtnSecondary onClick={()=>fileRef.current.click()} style={{padding:"3px 10px",fontSize:10}}>
              {tl("profil.change_photo")}
            </BtnSecondary>
            <input ref={fileRef} type="file" accept="image/*" style={{display:"none"}} onChange={handlePhoto}/>
          </div>
          {/* Plan — champ obligatoire Header & Sidebar v3.3 §4 (écart #11). Badge, jamais éditable
              par l'utilisateur : pas de Stripe branché (étape 5 non atteinte), valeur système fixe. */}
          <div style={{marginLeft:"auto",alignSelf:"flex-start",textAlign:"right"}}>
            <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.08em",textTransform:"uppercase",color:C.gris,marginBottom:3}}>{tl("profil.plan_label")}</div>
            <span style={{fontSize:10,fontWeight:700,color:C.or,background:`${C.or}18`,border:`1px solid ${C.or}44`,borderRadius:20,padding:"2px 10px"}}>{draft.plan||"Gratuit"}</span>
          </div>
        </div>
        {/* Couleur + Icône d'identité — Header & Sidebar v3.3 §4 (écarts #12, #13).
            Vide (""") = repli automatique (couleur algorithmique, initiales). */}
        <div style={{marginBottom:16}}>
          <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.08em",textTransform:"uppercase",color:C.gris,marginBottom:6}}>{tl("profil.couleur_label")}</div>
          <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
            {AVATAR_COLORS.map(c=>(
              <button key={c} type="button" onClick={()=>setD("couleur")(draft.couleur===c?"":c)}
                aria-label={c} title={c}
                style={{
                  width:22,height:22,borderRadius:"50%",background:c,cursor:"pointer",padding:0,
                  border: draft.couleur===c ? `2px solid ${C.noir}` : "2px solid transparent",
                  boxShadow: draft.couleur===c ? "none" : "0 0 0 1px rgba(0,0,0,0.08)",
                }}/>
            ))}
          </div>
        </div>
        <div style={{marginBottom:16}}>
          <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.08em",textTransform:"uppercase",color:C.gris,marginBottom:6}}>{tl("profil.icone_label")}</div>
          <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
            {Object.entries(AVATAR_ICONS).map(([key,IconCmp])=>{
              const active = draft.icone===key;
              const swatchColor = draft.couleur || C.gris;
              return(
                <button key={key} type="button" onClick={()=>setD("icone")(active?"":key)}
                  aria-label={key} title={key}
                  style={{
                    width:26,height:26,borderRadius:6,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",
                    background: active ? swatchColor : C.fond,
                    border: active ? `1px solid ${swatchColor}` : `1px solid ${C.border}`,
                  }}>
                  <IconCmp size={13} color={active?C.blanc:C.gris}/>
                </button>
              );
            })}
          </div>
        </div>
        <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"1fr 1fr",gap:10,marginBottom:10}}>
          <div style={S.field}>
            <label style={S.label}>{tl("profil.fallback_prenom")}</label>
            <input value={draft.prenom} onChange={e=>setD("prenom")(e.target.value)} placeholder={tl("profil.placeholder_prenom")} style={{...S.input,fontSize:12,padding:"6px 10px"}}/>
          </div>
          <div style={S.field}>
            <label style={{...S.label,color:errors.nom?"#DC2626":S.label.color}}>{tl("profil.fallback_nom")}</label>
            <input value={draft.nom} onChange={e=>{setD("nom")(e.target.value);clearField("nom");}} placeholder={tl("profil.placeholder_nom")}
              style={{...S.input,fontSize:12,padding:"6px 10px",borderColor:errors.nom?"#DC2626":C.border,background:errors.nom?"#FFF5F5":C.blanc}}/>
            {errors.nom&&<div style={{fontSize:10,color:"#DC2626",marginTop:4,display:"flex",alignItems:"center",gap:4}}><IcWarn aria-hidden="true" size={10} color="#DC2626"/> {errors.nom}</div>}
          </div>
        </div>
        <div style={{...S.field,marginBottom:16}}>
          <label style={{...S.label,color:errors.email?"#DC2626":S.label.color}}>{tl("profil.label_email")}</label>
          <input value={draft.email} onChange={e=>{setD("email")(e.target.value);clearField("email");}} placeholder={tl("profil.placeholder_email")}
            style={{...S.input,fontSize:12,padding:"6px 10px",borderColor:errors.email?"#DC2626":C.border,background:errors.email?"#FFF5F5":C.blanc}}/>
          {errors.email&&<div style={{fontSize:10,color:"#DC2626",marginTop:4,display:"flex",alignItems:"center",gap:4}}><IcWarn aria-hidden="true" size={10} color="#DC2626"/> {errors.email}</div>}
        </div>
        {/* Langue — déplacé depuis Paramètres, écart #14 : la langue est un choix personnel,
            elle vit exclusivement dans Mon Profil (Header & Sidebar v3.3 §4) */}
        <div style={{marginBottom:16}}>
          <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.1em",textTransform:"uppercase",color:C.gris,marginBottom:8}}>{tl("settings.language_label")}</div>
          <div style={{display:"flex",gap:8}}>
            {[["fr","settings.language_fr"],["en","settings.language_en"]].map(([code,key])=>(
              <button key={code} type="button" onClick={()=>setLocale(code)}
                style={{
                  flex:1, padding:"7px", borderRadius:3, fontFamily:"'Poppins',sans-serif",
                  fontSize:11, fontWeight:locale===code?700:400, cursor:"pointer",
                  border:`1.5px solid ${locale===code?C.rose:C.border}`,
                  background:locale===code?`${C.rose}10`:C.blanc,
                  color:locale===code?C.rose:C.gris,
                }}>
                {tl(key)}
              </button>
            ))}
          </div>
        </div>
        {/* Annuler + Enregistrer — écart #15 : la maquette v3.3 montre les deux actions côte à côte */}
        <div style={{display:"flex",gap:10}}>
          <BtnSecondary onClick={onClose} style={{flex:1,padding:"9px",fontSize:12}}>
            {tl("common.cancel")}
          </BtnSecondary>
          <BtnPrimary onClick={handleSave} style={{flex:1,padding:"9px",fontSize:12,background:saved?C.vert:C.rose,transition:"background 0.2s"}}>
            {saved?tl("profil.saved"):tl("profil.save")}
          </BtnPrimary>
        </div>
      </div>
    </div>
  );
}

// ─── PARAMÈTRES — contenu partagé (onglet sidebar & modal Dashboard) ────────
// Configuration du parc/de l'app — jamais d'identité personnelle ici (voir ModalMonProfil).
function ParametresContent({biens, onImport, onExport, onResetAll, onRelaunchTour}){
  const isMobile = useIsMobile();
  const [confirmReset,  setConfirmReset]  = useState(false); // remplace window.confirm
  const [importErr,     setImportErr]     = useState("");    // remplace alert() fichier invalide
  const [showChangelog, setShowChangelog] = useState(false);
  const fileRef2 = useRef();
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);

  const totalAnnees = biens.reduce((s,b)=>s+Object.keys(b.annees||{}).length,0);
  const lsSize = ()=>{
    try{
      const keys = ["sl_profil_v1","sl_biens_v1","sl_actif_v1"];
      const total = keys.reduce((s,k)=>s+(localStorage.getItem(k)||"").length,0);
      return Math.round(total/1024*10)/10+"ko";
    } catch{ return "—"; }
  };

  const handleImportFile = (e) => {
    const file=e.target.files[0]; if(!file) return;
    const reader=new FileReader();
    reader.onload=ev=>{ try{ onImport(JSON.parse(ev.target.result)); setImportErr(""); }catch{ setImportErr(tl("settings.import_error")); } };
    reader.readAsText(file);
    e.target.value="";
  };

  return(
    <div>
      <div style={{marginBottom:14}}>
        <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.1em",textTransform:"uppercase",color:C.gris,marginBottom:8}}>{tl("settings.app_settings_label")}</div>
        <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"1fr 1fr",gap:8}}>
          {[
            {l:tl("settings.stat_biens"),  v:biens.length},
            {l:tl("settings.stat_annees"),  v:totalAnnees},
            {l:tl("settings.stat_storage"), v:lsSize()},
            {l:tl("settings.stat_version"),     v:APP_VERSION},
          ].map(k=>(
            <div key={k.l} style={{background:C.fond,borderRadius:3,padding:"8px 10px"}}>
              <div style={{fontSize:10,color:C.gris,textTransform:"uppercase",letterSpacing:"0.06em"}}>{k.l}</div>
              <div style={{fontSize:14,fontWeight:700,color:C.noir,marginTop:2}}>{k.v}</div>
            </div>
          ))}
        </div>
      </div>
      {/* Sélecteur de langue retiré — vit désormais exclusivement dans Mon Profil,
          conformément à Header & Sidebar v3.3 §4 (écart #14) */}
      <div style={{display:"flex",flexDirection:"column",gap:8}}>
        {onRelaunchTour&&(
          <BtnSecondary onClick={onRelaunchTour}
            style={{justifyContent:"flex-start",border:`1px solid ${C.rose}40`,color:C.rose,padding:"8px 12px",fontSize:12}}>
            <IcGuide size={14} color={C.rose} aria-hidden="true"/> {tl("settings.relaunch_tour")}
          </BtnSecondary>
        )}
        <BtnPrimary onClick={()=>{onExport();}} style={{justifyContent:"flex-start",background:C.noir,padding:"8px 12px",fontSize:12}}>
          <IcDownload size={14} color={C.blanc} aria-hidden="true"/> {tl("settings.export_all")}
        </BtnPrimary>
        <BtnSecondary onClick={()=>fileRef2?.current?.click()} style={{justifyContent:"flex-start",padding:"8px 12px",fontSize:12}}>
          <IcUpload size={14} color={C.brun} aria-hidden="true"/> {tl("settings.import_file")}
        </BtnSecondary>
        <input ref={fileRef2} type="file" accept=".json" style={{display:"none"}} onChange={handleImportFile}/>
        {importErr&&(
          <div style={{fontSize:10,color:"#DC2626",background:"#FEF2F2",border:"1px solid #FECACA",borderRadius:3,padding:"6px 10px"}}>
            {importErr}
          </div>
        )}
        <BtnSecondary onClick={()=>setShowChangelog(v=>!v)}
          style={{padding:"8px 12px",fontSize:12,justifyContent:"space-between"}}>
          <span>{tl("settings.changelog_toggle")}</span>
          <span style={{fontSize:10,color:C.gris}}>{showChangelog?"▲":"▶"}</span>
        </BtnSecondary>
        {showChangelog&&(
          <div style={{border:`1px solid ${C.border}`,borderRadius:4,padding:"10px 12px",background:C.fond}}>
            <ChangelogPanel/>
          </div>
        )}
        <BtnDanger onClick={()=>setConfirmReset(true)} style={{justifyContent:"flex-start",padding:"8px 12px",fontSize:11}}>
          {tl("settings.reset_all")}
        </BtnDanger>
        {confirmReset&&(
          <div style={{background:"#FEF2F2",border:`1px solid ${C.rose}`,borderRadius:4,padding:"12px 14px",marginTop:8}}>
            <div style={{fontSize:11,fontWeight:700,color:"#991B1B",marginBottom:8}}>{tl("settings.reset_confirm_text")}</div>
            <div style={{display:"flex",gap:8}}>
              <BtnDanger onClick={()=>{ onResetAll(); setConfirmReset(false); }}
                style={{background:C.rose,color:C.blanc,border:"none",padding:"6px 14px",fontSize:11,fontWeight:700}}>
                {tl("settings.reset_confirm_yes")}
              </BtnDanger>
              <BtnSecondary onClick={()=>setConfirmReset(false)} style={{padding:"6px 14px",fontSize:11,color:C.gris}}>
                {tl("common.cancel")}
              </BtnSecondary>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── PARAMÈTRES — onglet sidebar (vue analyse, groupe Système) ──────────────
function TabParametres({biens, onImport, onExport, onResetAll, onRelaunchTour}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  return(
    <div>
      <div style={S.pageTitle}>{tl("settings.tab_eyebrow")}</div>
      <div style={S.pageHeading}>{tl("settings.tab_heading")}</div>
      <p style={S.pageSub}>{tl("settings.tab_sub")}</p>
      <div style={{maxWidth:480}}>
        <ParametresContent biens={biens} onImport={onImport} onExport={onExport} onResetAll={onResetAll} onRelaunchTour={onRelaunchTour}/>
      </div>
    </div>
  );
}

// ─── SIDEBAR — groupe Système partagé (corrige backlog IA ia-seed-2) ────────
// Auparavant écrit deux fois à l'identique (Dashboard + vue Analyse) — risque de
// divergence si un onglet système est ajouté à un seul des deux endroits.
// Facteur en un seul composant, invoqué avec l'onglet actif et son setter.
// ─── MENU UTILISATEUR ─────────────────────────────────────────────────────────
// Header & Sidebar v4.0 §5 — regroupe les fonctions système (Mon Profil, Guide,
// Feedback, Paramètres) derrière l'avatar, ordre fixe non négociable. Corrige
// l'écart 5 de l'audit Header & Sidebar v4.0 : jusqu'ici l'avatar ouvrait
// directement Mon Profil, et Feedback/Paramètres restaient des items directs
// de la sidebar (voir SidebarSystemGroup, réduit à Guide seul juste en dessous).
// Déconnexion volontairement absente (écart 6 de l'audit, classé Non applicable) :
// Return est à l'Étape 1 (localStorage, CURRENT_OWNER_ID fictif) — aucune session
// Supabase Auth à clore. À ajouter dès le passage à l'Étape 2 (Authentification
// & Gestion de Compte Standard), sans autre changement à ce composant.
function UserMenu({ profil, onSelectProfil, onSelectGuide, onSelectFeedback, onSelectParametres, onClose, anchor=null }){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const menuRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(e){
      if (menuRef.current && !menuRef.current.contains(e.target)) onClose();
    }
    function handleKey(e){
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [onClose]);

  // Ordre fixe — Mon Profil toujours en premier, Header & Sidebar v4.0 §5
  const ITEMS = [
    { key:"profil",     label: tl("dashboard.fallback_mon_profil") || "Mon Profil", icon: null,        onClick: onSelectProfil },
    { key:"guide",      label: tl("nav.guide"),                                     icon: IcGuide,      onClick: onSelectGuide },
    // "Feedback" jamais traduit — Tab Feedback Standard §2
    { key:"feedback",   label: "Feedback",                                          icon: IconFeedback, onClick: onSelectFeedback },
    { key:"parametres", label: tl("nav.parametres"),                                icon: IcDonnees,    onClick: onSelectParametres },
  ];

  return (
    <div ref={menuRef} role="menu" style={{
      // Sprint 26 : ancré (fixed) à partir du bouton de profil → jamais rogné par overflow-x hidden de la sidebar, y compris à 60 px.
      ...(anchor ? {position:"fixed", bottom:anchor.bottom, left:anchor.left} : {position:"absolute", bottom:"calc(100% + 6px)", left:10}), width:222,
      background:C.blanc, border:`1px solid ${C.border}`, borderRadius:8,
      boxShadow:"0 12px 32px rgba(28,25,23,.18)", zIndex:110, overflow:"hidden",
      animation:"ys-popIn 0.16s ease",
    }}>
      <style>{`@keyframes ys-popIn { from{opacity:0;transform:scale(.96) translateY(4px);} to{opacity:1;transform:scale(1) translateY(0);} }`}</style>

      {/* En-tête — rappel d'identité, non cliquable */}
      <div style={{ padding:"12px 14px", display:"flex", alignItems:"center", gap:10, borderBottom:`1px solid ${C.border}` }}>
        <Avatar profil={profil} size={28}/>
        <div style={{ minWidth:0 }}>
          <div style={{ fontSize:12, fontWeight:600, color:C.brun, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>
            {profil.prenom||tl("dashboard.fallback_mon_profil")} {profil.nom||""}
          </div>
          <div style={{ fontSize:10, color:C.gris }}>{tl("profil.plan_label")} {profil.plan||"Gratuit"}</div>
        </div>
      </div>

      {ITEMS.map(item => (
        <button type="button" key={item.key} role="menuitem" onClick={item.onClick} style={{
          width:"100%", display:"flex", alignItems:"center", gap:9,
          padding:"9px 14px", background:"none", border:"none", cursor:"pointer",
          fontSize:12, color:C.brun, textAlign:"left", fontFamily:"'Poppins',sans-serif",
        }}
        onMouseEnter={e=>e.currentTarget.style.background=C.raised}
        onMouseLeave={e=>e.currentTarget.style.background="none"}>
          {item.icon
            ? <span style={{color:C.gris,display:"flex",flexShrink:0}}><item.icon size={14} color={C.gris}/></span>
            : <span style={{width:14,flexShrink:0}}/>}
          {item.label}
        </button>
      ))}
    </div>
  );
}

// ─── Sprint 26 — sidebar rétractable : composants partagés Dashboard + workspace ─────────────────────────────
// Un seul état (porté par App), une seule implémentation : le Dashboard et le workspace d'une étude rendent exactement ces composants.
function IcDoubleChevron({dir="left", size=16}){
  const d = dir==="left" ? ["M11 17l-5-5 5-5","M18 17l-5-5 5-5"] : ["M6 17l5-5-5-5","M13 17l5-5-5-5"];
  return(
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" style={{flexShrink:0}}>
      <path d={d[0]}/><path d={d[1]}/>
    </svg>
  );
}

// Bande dédiée en haut de la sidebar : double chevron + action (« Réduire le menu » / « Déployer le menu »). Jamais rendue sur mobile.
function SidebarToggleBar({collapsed, onToggle}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const label = collapsed ? tl("sidebar.expand") : tl("sidebar.collapse");
  return(
    <div data-testid="sidebar-toggle-bar" style={{height:48,flexShrink:0,display:"flex",alignItems:"center",justifyContent:collapsed?"center":"flex-start",padding:collapsed?0:"0 8px",borderBottom:`1px solid ${C.border}`}}>
      <button type="button" data-testid="sidebar-toggle" onClick={onToggle} aria-label={label} title={label} aria-expanded={!collapsed}
        style={{minWidth:44,minHeight:44,width:collapsed?44:"100%",display:"flex",alignItems:"center",justifyContent:collapsed?"center":"flex-start",gap:8,padding:collapsed?0:"0 10px",background:"none",border:"none",borderRadius:4,cursor:"pointer",color:C.gris,fontSize:12,fontFamily:"'Poppins','Segoe UI',Arial,sans-serif",whiteSpace:"nowrap"}}>
        <IcDoubleChevron dir={collapsed?"right":"left"}/>
        {!collapsed&&<span>{label}</span>}
      </button>
    </div>
  );
}

// Entrée de navigation : étendue = rendu historique ; rétractée = icône seule centrée, cible 44 × 44, nom accessible + title.
function SidebarNavButton({active, collapsed, icon:Icon, label, onClick, testid}){
  const iconEl = <span style={S.sidebarItemIcon(active)}><Icon size={14} color={active?C.noir:C.gris}/></span>;
  if(collapsed){
    return(
      <button type="button" data-testid={testid} aria-label={label} title={label} aria-current={active?"page":undefined} onClick={onClick}
        style={{...S.sidebarItem(active),width:44,height:44,padding:0,justifyContent:"center",marginLeft:"auto",marginRight:"auto",marginBottom:4}}>
        {iconEl}
      </button>
    );
  }
  return(
    <button type="button" data-testid={testid} style={S.sidebarItem(active)} onClick={onClick}>
      {iconEl}
      <span>{label}</span>
    </button>
  );
}

// Profil : avatar + nom + plan (étendu) ou avatar seul (rétracté). Ouvre le MÊME UserMenu, positionné en `fixed` à partir du bouton pour
// rester entièrement visible quel que soit l'état (le conteneur de la sidebar a overflow-x hidden et peut ne faire que 60 px).
function SidebarProfile({profil, collapsed, open, onToggle, onSelectProfil, onSelectGuide, onSelectFeedback, onSelectParametres, onClose}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const [anchor, setAnchor] = useState(null);
  const nom = `${profil.prenom||tl("dashboard.fallback_mon_profil")} ${profil.nom||""}`.trim();
  const handleClick = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAnchor(collapsed ? {left:r.right+8, bottom:window.innerHeight-r.bottom} : {left:r.left+10, bottom:window.innerHeight-r.top+6});
    onToggle();
  };
  return(
    <div style={{position:"relative"}}>
      {open&&(
        <UserMenu anchor={anchor} profil={profil} onSelectProfil={onSelectProfil} onSelectGuide={onSelectGuide}
          onSelectFeedback={onSelectFeedback} onSelectParametres={onSelectParametres} onClose={onClose}/>
      )}
      <button type="button" data-testid="sidebar-profile" onClick={handleClick} aria-expanded={open} aria-haspopup="menu" aria-label={nom} title={nom}
        style={collapsed
          ? {padding:0,minHeight:56,display:"flex",alignItems:"center",justifyContent:"center",background:"none",border:"none",borderTop:`1px solid ${C.border}`,cursor:"pointer",width:"100%"}
          : {padding:10,display:"flex",alignItems:"center",gap:10,background:"none",border:"none",borderTop:`1px solid ${C.border}`,cursor:"pointer",width:"100%",textAlign:"left",fontFamily:"'Poppins',sans-serif"}}>
        <Avatar profil={profil} size={30}/>
        {!collapsed&&(
          <div style={{minWidth:0}}>
            <div style={{fontSize:12,fontWeight:600,color:C.brun,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{profil.prenom||tl("dashboard.fallback_mon_profil")} {(profil.nom||"")[0]||""}{profil.nom?".":""}</div>
            <div style={{fontSize:10,color:C.gris}}>{tl("profil.plan_label")} {profil.plan||"Gratuit"}</div>
          </div>
        )}
      </button>
    </div>
  );
}

// Identité Return (zone basse) : icône, nom, version (étendu) ou icône seule (rétracté).
function SidebarIdentity({collapsed}){
  const { locale } = useLocale();
  const tlp = (key) => t(key, locale);
  if(collapsed){
    return(
      <div data-testid="sidebar-identity" title={`Return by YourStone v${APP_VERSION}`} style={{borderTop:`1px solid ${C.border}`,padding:"10px 0",display:"flex",flexDirection:"column",alignItems:"center"}}>
        <ReturnIcon size={20}/>
        <PwaInstallEntry tl={tlp} collapsed/>
      </div>
    );
  }
  return(
    <div data-testid="sidebar-identity" style={{borderTop:`1px solid ${C.border}`,padding:"10px"}}>
      <div style={{display:"flex",alignItems:"center",gap:8}}>
        <ReturnIcon size={20}/>
        <div>
          <div style={{fontSize:10,color:C.brun,fontWeight:600,letterSpacing:"0.04em"}}>Return by <YourStoneLink style={{color:C.brun}}/></div>
          <div style={{fontSize:10,color:C.gris,letterSpacing:"1.5px",textTransform:"uppercase"}}>v{APP_VERSION} · SCI IS</div>
          <PwaInstallEntry tl={tlp} collapsed={false}/>
        </div>
      </div>
    </div>
  );
}

// Groupe Système de la sidebar — réduit à Guide seul depuis Header & Sidebar v4.0
// §4 ("le groupe Système se réduit à Guide") : Paramètres et Feedback ont rejoint
// le Menu utilisateur ci-dessus (écart 5/6 de l'audit v4.0). Guide reste en outre
// visible ici — double accès assumé (§5, exception documentée tant qu'aucune app
// n'a de checklist d'activation mature).
function SidebarSystemGroup({ active, onSelect, collapsed=false }){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const items = [
    { id:"guide", icon:IcGuide, label:tl("nav.guide") },
  ];
  return(
    <div style={{...S.sidebarDivider, marginTop:"auto"}}>
      {items.map(item=>(
        <SidebarNavButton key={item.id} testid={`sidebar-nav-${item.id}`} active={active===item.id} collapsed={collapsed} icon={item.icon} label={item.label} onClick={()=>onSelect(item.id)}/>
      ))}
    </div>
  );
}

// ─── DASHBOARD ────────────────────────────────────────────────────────────────
function Dashboard({profil, biens, onSelectBien, onNewBien, onNewSim, onDeleteBien, onImport, onExport, onResetAll, onOpenProfil, onCompare, onRelaunchTour, scrollRef, sidebarCollapsed=false, onToggleSidebar=()=>{}}){
  const isMobile = useIsMobile();
  const collapsedEff = sidebarEffectiveCollapsed(sidebarCollapsed, isMobile);   // Sprint 26 : préférence desktop ; jamais appliquée au tiroir mobile
  const reduceMotion = useReducedMotion();                                      // Sprint 27 : transition de largeur neutralisée si « réduire les animations »
  const [sidebarOpen, setSidebarOpen] = useState(false); // tiroir mobile — Responsive Mobile Standard §4 (écart #1)
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const [dashTab,         setDashTab]         = useState("portefeuille"); // "portefeuille" | "guide" | "parametres" | "feedback"
  const [showUserMenu,    setShowUserMenu]    = useState(false); // Menu utilisateur — Header & Sidebar v4.0 §5
  useEffect(()=>{ if(isMobile) setSidebarOpen(false); },[dashTab, isMobile]);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null); // remplace window.confirm delete
  const [importErr,       setImportErr]       = useState("");   // remplace alert() fichier invalide
  // Restauration du scroll — écart #1, Shell Navigation → Collection → Workspace v1.0 §3.
  // scrollRef vit dans App() (jamais démonté au fil des allers-retours Collection ↔ Workspace) ;
  // ce composant-ci restaure sa position au montage puis la met à jour à chaque scroll.
  const scrollContainerRef = useRef(null);
  useEffect(()=>{
    if(scrollContainerRef.current && scrollRef?.current){
      scrollContainerRef.current.scrollTop = scrollRef.current;
    }
  },[]); // uniquement au montage — jamais réinitialisé après

  const handleImport = (e) => {
    const file = e.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try { onImport(JSON.parse(ev.target.result)); setImportErr(""); }
      catch { setImportErr(tl("settings.import_error")); }
    };
    reader.readAsText(file);
    e.target.value="";
  };

  const prenom = profil.prenom || tl("dashboard.fallback_prenom");

  return(
    <div style={{minHeight:"100dvh",background:C.fond,display:"flex",flexDirection:"column"}}>
      {/* Topbar — même composition que la vue analyse (Header & Sidebar v3.3 §3) : logo, indicateur de sauvegarde, date */}
      <div style={{background:C.noir,borderBottom:`3px solid ${C.rose}`,padding:isMobile?"0 12px":"0 20px",height:52,display:"flex",alignItems:"center",gap:isMobile?8:16,boxShadow:"0 1px 4px rgba(28,25,23,.08)"}}>
        {isMobile&&(
          <button type="button" onClick={()=>setSidebarOpen(p=>!p)}
            aria-label={sidebarOpen?"Fermer le menu":"Ouvrir le menu"}
            style={{background:"none",border:"none",cursor:"pointer",padding:"4px 6px",color:"rgba(255,255,255,0.8)",fontSize:18,lineHeight:1,flexShrink:0,minWidth:44,minHeight:44,display:"flex",alignItems:"center",justifyContent:"center"}}>
            {sidebarOpen?"✕":"☰"}
          </button>
        )}
        <ReturnLogo size={32} showText={true} dark={true}/>
        {/* Sprint 21 : sur mobile, la date et la version (déjà présente dans le logo) sont masquées pour que la barre tienne dans l'écran. */}
        <div style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:isMobile?8:16,minWidth:0}}>
          <AutoSaveIndicator/>
          {!isMobile&&<span style={{fontSize:11,color:"#ffffff88",fontWeight:500}}>{getToday(locale)}</span>}
          {!isMobile&&<div style={{fontSize:11,color:"#9A9691"}}>{tl("dashboard.version_prefix")} {APP_VERSION}</div>}
        </div>
      </div>

      {/* Shell : sidebar permanente + contenu — structure identique à la vue analyse */}
      <div style={{display:"flex",flex:1,minHeight:0}}>
        {(() => {
          // Sprint 26 : appelée comme une fonction (et non rendue comme un composant) pour ne pas remonter toute la sidebar à chaque rendu — le focus
          // clavier du bouton de bascule est ainsi conservé. Les parties variables sont des composants partagés (voir SidebarToggleBar…).
          const SidebarContent = () => (
            <>
              {!isMobile&&<SidebarToggleBar collapsed={collapsedEff} onToggle={onToggleSidebar}/>}
              <div style={{flex:1,overflowY:"auto"}}>
                <div style={S.sidebarGroup}>
                  {!collapsedEff&&<div style={S.sidebarGroupLabel}>{tl("dashboard.group_globale")}</div>}
                  <SidebarNavButton testid="sidebar-nav-portefeuille" active={dashTab==="portefeuille"} collapsed={collapsedEff} icon={IcBien} label={tl("dashboard.nav_portefeuille")} onClick={()=>setDashTab("portefeuille")}/>
                  <SidebarNavButton testid="sidebar-nav-bureau" active={dashTab==="bureau"} collapsed={collapsedEff} icon={IcPerf} label={tl("dashboard.nav_bureau")} onClick={()=>setDashTab("bureau")}/>
                </div>
              </div>

              {/* Groupe Système — toujours visible, toujours en bas, identique à la vue analyse */}
              <SidebarSystemGroup active={dashTab} onSelect={setDashTab} collapsed={collapsedEff}/>
              {/* Avatar de compte — ouvre le Menu utilisateur, Header & Sidebar v4.0 §5 */}
              <SidebarProfile profil={profil} collapsed={collapsedEff} open={showUserMenu} onToggle={()=>setShowUserMenu(v=>!v)}
                onSelectProfil={()=>{ onOpenProfil(); setShowUserMenu(false); }}
                onSelectGuide={()=>{ setDashTab("guide"); setShowUserMenu(false); }}
                onSelectFeedback={()=>{ setDashTab("feedback"); setShowUserMenu(false); }}
                onSelectParametres={()=>{ setDashTab("parametres"); setShowUserMenu(false); }}
                onClose={()=>setShowUserMenu(false)}/>
              {/* Zone basse persistante — identité Return */}
              <SidebarIdentity collapsed={collapsedEff}/>
            </>
          );
          return(
            <>
              {isMobile&&sidebarOpen&&(
                <>
                  <div onClick={()=>setSidebarOpen(false)}
                    style={{position:"fixed",inset:0,background:"rgba(28,25,23,0.5)",zIndex:29}}/>
                  <style>{`@keyframes ys-drawer-fade-in { from{opacity:0;transform:translateX(-8px);} to{opacity:1;transform:translateX(0);} }`}</style>
                  <aside style={{position:"fixed",top:52,left:0,bottom:0,width:260,background:C.blanc,zIndex:30,borderRight:`1px solid ${C.border}`,boxShadow:"4px 0 20px rgba(28,25,23,0.15)",animation:"ys-drawer-fade-in 0.18s ease",display:"flex",flexDirection:"column",overflowY:"auto",paddingBottom:"env(safe-area-inset-bottom, 0px)"}}>
                    {SidebarContent()}
                  </aside>
                </>
              )}
              {!isMobile&&(
                <div className="sl-sidebar" data-collapsed={collapsedEff?"true":"false"} style={S.sidebarBox(collapsedEff,reduceMotion)}>
                  {SidebarContent()}
                </div>
              )}
            </>
          );
        })()}

        <div ref={scrollContainerRef} onScroll={e=>{ if(scrollRef) scrollRef.current = e.currentTarget.scrollTop; }} style={{flex:1,overflowY:"auto"}}>
          {dashTab==="guide"&&(
            <div style={{padding:"36px 32px 60px",maxWidth:860}}>
              <TabGuide onRelaunchTour={onRelaunchTour}/>
            </div>
          )}
          {dashTab==="parametres"&&(
            <div style={{padding:"36px 32px 60px",maxWidth:860}}>
              <TabParametres biens={biens} onImport={onImport} onExport={onExport} onResetAll={onResetAll} onRelaunchTour={onRelaunchTour}/>
            </div>
          )}
          {dashTab==="feedback"&&(
            <div style={{padding:"36px 32px 60px",maxWidth:860}}>
              <TabFeedback profil={profil}/>
            </div>
          )}
          {dashTab==="bureau"&&(
      <div style={{padding:"40px 48px",maxWidth:1200,margin:"0 auto",width:"100%",boxSizing:"border-box"}}>
        {/* Bureau — vue d'ensemble : ce qui vivait en haut du Portefeuille avant le 17/08 */}
        <div style={{marginBottom:24}}>
          <div style={{fontSize:11,fontWeight:700,letterSpacing:"0.12em",textTransform:"uppercase",color:C.rose,marginBottom:6}}>{tl("dashboard.eyebrow")}</div>
          <div style={{display:"flex",alignItems:"center",gap:16,marginBottom:16}}>
            <div style={{fontSize:26,fontWeight:700,color:C.noir}}>{tl("dashboard.greeting")} {prenom} </div>
            {onCompare&&(
              <BtnSecondary onClick={onCompare} style={{padding:"6px 16px",fontSize:12,flexShrink:0}}>
                {tl("dashboard.cta_compare")}
              </BtnSecondary>
            )}
          </div>
          {biens.length>0&&(()=>{
            // KPIs agrégés du portefeuille
            // Sprint 20 : un bien dont le calcul est bloqué (IS invalide) n'est jamais compté comme un résultat valide.
            const agg = agregatsPortefeuille(biens, b=>quickKpis(b.bien,b.annees,b.hypotheses));
            const totalCafCumul  = agg.totalCafCumul;
            const avgRendBrut    = agg.avgRendBrut;
            const totalAnnees    = biens.reduce((s,b)=>s+Object.keys(b.annees||{}).length,0);
            const nonDispo = tl("dashboard.agregat_indisponible");
            return(<>
              <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"repeat(4,1fr)",gap:12,marginBottom:8}}>
                {[
                  {l:tl("dashboard.kpi_biens"),           v:biens.length,              unit:"",     c:C.bleu},
                  {l:tl("dashboard.kpi_annees"),           v:totalAnnees,              unit:"",     c:C.gris},
                  {l:tl("dashboard.kpi_caf_totale"),       v:agg.indisponible?nonDispo:fmt.eur(totalCafCumul),   unit:"",     c:agg.indisponible?C.gris:totalCafCumul>=0?C.vert:C.rose},
                  {l:tl("dashboard.kpi_rendement_moyen"),  v:agg.indisponible?nonDispo:avgRendBrut>0?fmt.pct(avgRendBrut):"—", unit:"", c:agg.indisponible?C.gris:avgRendBrut>0.06?C.vert:avgRendBrut>0.04?C.or:C.rose},
                ].map(k=>(
                  <div key={k.l} style={{background:C.blanc,border:`1px solid ${C.border}`,borderRadius:4,padding:"14px 18px",borderTop:`3px solid ${k.c}`}}>
                    <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.1em",textTransform:"uppercase",color:C.gris,marginBottom:4}}>{k.l}</div>
                    <div style={{fontSize:18,fontWeight:700,color:k.c}}>{k.v}</div>
                  </div>
                ))}
              </div>
              {agg.nbBloques>0&&(
                <div role="status" data-testid="dashboard-agregat-exclusion" style={{...S.infoBox,borderLeftColor:C.rose,background:"#FFF1F2",fontSize:12,lineHeight:1.55,marginBottom:8}}>
                  <strong>⛔ {agg.nbBloques}</strong> {agg.nbBloques>1?tl("dashboard.agregat_exclus_plur"):tl("dashboard.agregat_exclus_sing")}
                  <div style={{marginTop:4,color:C.gris}}>{tl("dashboard.agregat_exclus_liste")} {agg.bloques.map(x=>x.nom||tl("dashboard.card_bien_sans_nom")).join(", ")}</div>
                </div>
              )}
            </>);
          })()}
          {/* Score complétion global — sous les KPIs */}
          {biens.length>0&&(()=>{
            const biensComplets = biens.filter(b=>b.bien.nom&&b.bien.prix_achat&&Object.keys(b.annees||{}).length>0).length;
            const pctComplets   = Math.round((biensComplets/biens.length)*100);
            const col = pctComplets===100?C.vert:pctComplets>=50?C.or:C.rose;
            return(
              <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:8}}>
                <div style={{flex:1,height:4,borderRadius:2,background:C.border,overflow:"hidden"}}>
                  <div style={{width:`${pctComplets}%`,height:"100%",background:col,borderRadius:2,transition:"width 0.4s"}}/>
                </div>
                <div style={{fontSize:10,fontWeight:700,color:col,whiteSpace:"nowrap"}}>
                  {biensComplets}/{biens.length} {biens.length>1?tl("dashboard.completion_biens"):tl("dashboard.completion_bien")} {biensComplets>1?tl("dashboard.completion_complets"):tl("dashboard.completion_complet")}
                </div>
              </div>
            );
          })()}
          {biens.length===0&&(
            <div style={{fontSize:13,color:C.gris,padding:"20px 0"}}>{tl("dashboard.empty_text")}</div>
          )}
        </div>
      </div>
          )}
          {dashTab==="portefeuille"&&(
      <div style={{padding:"40px 48px",maxWidth:1200,margin:"0 auto",width:"100%",boxSizing:"border-box"}}>
        {/* Portefeuille — uniquement la liste des biens créés, plus les 2 cartes de création
            en tête de grille (décision du 17/08 : la vue d'ensemble/stats vit désormais dans
            l'onglet Bureau, distinct) */}
        {biens.length===0&&(
            <div style={{background:C.blanc,border:`1px solid ${C.border}`,borderRadius:6,padding:"40px 32px",textAlign:"center",maxWidth:480,margin:"0 auto"}}>
              <div style={{marginBottom:16,display:"flex",justifyContent:"center"}}><IcBien size={36} color={C.border}/></div>
              <div style={{fontSize:16,fontWeight:700,color:C.noir,marginBottom:8}}>{tl("dashboard.empty_title")}</div>
              <div style={{fontSize:13,color:C.gris,lineHeight:1.7,marginBottom:24}}>
                {tl("dashboard.empty_text")}
              </div>
              <div style={{display:"flex",gap:10,justifyContent:"center",flexWrap:"wrap"}}>
                <BtnPrimary onClick={onNewBien} style={{padding:"10px 20px",fontSize:13}}>
                  <IcCompta size={14} color={C.blanc}/> {tl("dashboard.cta_new_analyse")}
                </BtnPrimary>
                {/* <label> requis pour le input file — stylé via les tokens S.btnSecondary
                    plutôt que le composant BtnSecondary (qui rend un <button>) */}
                <label style={{...S.btnSecondary,padding:"10px 20px",fontSize:13}}>
                  <IcDonnees size={14} color={C.gris}/> {tl("dashboard.cta_import")}
                  <input type="file" accept=".json" style={{display:"none"}} onChange={handleImport}/>
                </label>
              </div>
            </div>
        )}

        {/* Boutons de création — compacts, en haut de la vue liste (décision du 18/08) */}
        {biens.length>0&&(
        <div style={{display:"flex",gap:10,marginBottom:20,flexWrap:"wrap"}}>
          <button type="button" onClick={onNewBien}
            style={{display:"flex",alignItems:"center",gap:6,padding:"7px 14px",borderRadius:4,border:`1.5px dashed ${C.or}`,background:`${C.or}08`,color:C.or,fontSize:12,fontWeight:600,cursor:"pointer",fontFamily:"'Poppins',sans-serif",minHeight:isMobile?44:undefined}}>
            <IcCompta size={13} color={C.or}/> {tl("dashboard.cta_new_analyse_top")}
          </button>
          <button type="button" onClick={onNewSim}
            style={{display:"flex",alignItems:"center",gap:6,padding:"7px 14px",borderRadius:4,border:"1.5px dashed #7C3AED",background:"#7C3AED08",color:"#7C3AED",fontSize:12,fontWeight:600,cursor:"pointer",fontFamily:"'Poppins',sans-serif",minHeight:isMobile?44:undefined}}>
            <IcSimHyp size={13} color="#7C3AED"/> {tl("dashboard.cta_new_sim_top")}
          </button>
        </div>
        )}

        {/* Vue liste — une ligne par analyse/simulation : icône de type, nom, adresse.
            Le clic ouvre le Workspace complet de l'objet (décision du 18/08). */}
        {biens.length>0&&(
        <div style={{border:`1px solid ${C.border}`,borderRadius:6,overflow:"hidden",background:C.blanc,marginBottom:32}}>
          {biens.map((entry,i)=>{
            const nom = entry.bien.nom || tl("dashboard.card_bien_sans_nom");
            const adresse = entry.bien.adresse || "";
            const isSim = entry.mode==="simulation";
            const calcEntry = etatCalculEntree(entry);
            return(
              <div key={entry.id} style={{borderBottom:i<biens.length-1?`1px solid ${C.border}`:"none"}}>
                <div style={{display:"flex",alignItems:"stretch"}}>
                  <button type="button" onClick={()=>onSelectBien(entry.id)}
                    title={isSim?tl("newanalyse.mode_simulation_label"):tl("newanalyse.mode_analyse_label")}
                    style={{flex:1,minWidth:0,display:"flex",alignItems:"center",gap:12,padding:"12px 16px",cursor:"pointer",background:"none",border:"none",textAlign:"left",fontFamily:"'Poppins',sans-serif"}}>
                    <div style={{width:32,height:32,borderRadius:6,flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center",background:isSim?"#7C3AED18":`${C.vert}18`}}>
                      {isSim ? <IcSimHyp size={15} color="#7C3AED"/> : <IcCompta size={15} color={C.vert}/>}
                    </div>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontSize:13,fontWeight:600,color:C.noir,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{nom}</div>
                      {adresse&&<div style={{fontSize:11,color:C.gris,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",marginTop:1}}>{adresse}</div>}
                      {calcEntry.etat===ETAT_CALCUL.BLOQUE&&(
                        <div data-testid="carte-calcul-bloque" style={{fontSize:11,fontWeight:600,color:C.rose,marginTop:2}}>
                          ⛔ {tl("calculBloque.badge")} · {tl("calculBloque.badge_detail")} ({calcEntry.erreurs.map(x=>`An. ${x.annee}`).join(", ")}) — {tl("compare.ouvrir_etude")}
                        </div>
                      )}
                    </div>
                  </button>
                  <div style={{display:"flex",alignItems:"center",paddingRight:12,flexShrink:0}}>
                    <IBtn aria-label={tl("dashboard.card_aria_delete")} onClick={()=>setConfirmDeleteId(entry.id)}
                      style={{color:C.gris,fontSize:14}}>✕</IBtn>
                  </div>
                </div>
                {/* Confirmation inline suppression */}
                {confirmDeleteId===entry.id&&(
                  <div style={{background:"#FEF2F2",borderTop:`1px solid ${C.rose}30`,padding:"10px 16px",display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
                    <span style={{fontSize:11,color:"#991B1B",fontWeight:600,flex:1}}>{tl("dashboard.confirm_delete_before")} {nom} {tl("dashboard.confirm_delete_after")}</span>
                    <BtnDanger onClick={()=>{onDeleteBien(entry.id);setConfirmDeleteId(null);}}
                      style={{background:C.rose,color:C.blanc,border:"none",padding:"4px 12px",fontSize:11,fontWeight:700}}>
                      {tl("dashboard.btn_delete")}
                    </BtnDanger>
                    <BtnSecondary onClick={()=>setConfirmDeleteId(null)}
                      style={{padding:"4px 10px",fontSize:11,color:C.gris}}>
                      {tl("common.cancel")}
                    </BtnSecondary>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        )}
      </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── COMPOSANT CARTE PRÊT ──────────────────────────────────────────────────────
function PretCard({pret,index,onChange,onRemove,canRemove}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const isMobile = useIsMobile();
  const sp=k=>v=>onChange(index,k,v);
  const cap=parseNum(pret.montant_emprunt);
  const taux=parseNum(pret.taux_emprunt)/100;
  const duree=parseNum(pret.duree_emprunt);
  const tauxAdi=parseNum(pret.taux_adi)/100;
  const adiAnn=tauxAdi>0?cap*tauxAdi:0;
  const adiMens=adiAnn/12;
  const fc=parseNum(pret.frais_caution),fd=parseNum(pret.frais_dossier);
  const fraisTotaux=fc+fd;
  const tm=taux/12,n=duree*12;
  // Sprint 42 : mensualité du capital = source unique (ui/bienFinancementSynthese.js) ; taux 0 % géré explicitement (capital ÷ mensualités), taux > 0 inchangé.
  const mens=mensualiteCapital(cap,tauxSaisi(pret.taux_emprunt),duree);
  const mensAdi=mens+adiMens;

  // Coût total du crédit
  // Sprint 42 : un prêt à taux 0 % n'a aucun intérêt (0 exact, sans bruit d'arrondi de capital ÷ n × n) ; taux ≠ 0 : expression inchangée.
  const coutHorsAdi  = n>0&&mens>0&&taux!==0 ? (mens*n)-cap : 0;
  // Sprint 25 : ADI cumulée sur le CAPITAL RESTANT DÛ (CRD début d'année, échéancier réel) — plus le capital initial × durée
  const adiTotal     = adiTotalPret(crdDebutParAnnee(cap,taux,duree),tauxAdi);
  const coutAvecAdi  = coutHorsAdi+adiTotal;
  const coutComplet  = coutAvecAdi+fraisTotaux; // pour le TEG

  // TEG (Taux Effectif Global) — Newton-Raphson mensuel sur flux réels
  // Flux : on reçoit cap - frais_bancaires au départ, on rembourse mensAdi chaque mois
  let teg = null;
  if(cap>0&&mens>0&&n>0){
    const netCapital = cap - fraisTotaux; // capital net reçu (déduit des frais)
    // f(r) = netCapital - sum[ mensAdi / (1+r)^k ] = 0  pour r mensuel
    let r = taux/12; // départ = taux nominal mensuel
    for(let iter=0;iter<200;iter++){
      let f=netCapital, df=0;
      for(let k=1;k<=n;k++){
        const disc=Math.pow(1+r,k);
        f -= mensAdi/disc;
        df += k*mensAdi/Math.pow(1+r,k+1);
      }
      if(Math.abs(df)<1e-14) break;
      const r2=r+f/df;
      if(Math.abs(r2-r)<1e-10){r=r2;break;}
      r=r2;
      if(r<0||r>1) break;
    }
    // Annualiser : TEG = (1+r_mensuel)^12 - 1
    if(r>0&&r<1) teg=(Math.pow(1+r,12)-1);
  }

  return(
    <div style={{background:C.blanc,border:`1px solid ${C.border}`,borderRadius:4,padding:"20px 24px",marginBottom:16,borderLeft:`4px solid ${C.bleu}`}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:16}}>
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          <span style={{background:C.bleu,color:C.blanc,borderRadius:2,padding:"2px 10px",fontSize:11,fontWeight:700}}>{tl("pret.badge_pret")} {index+1}</span>
          <input
            value={pret.label}
            onChange={e=>sp("label")(e.target.value)}
            style={{border:"none",background:"transparent",fontSize:14,fontWeight:600,color:C.noir,outline:"none",fontFamily:"'Poppins',sans-serif",minWidth:120}}
            placeholder={`${tl("pret.placeholder_label")} ${index+1}`}
          />
        </div>
        {canRemove&&(
          <BtnDanger onClick={()=>onRemove(index)} style={{padding:"4px 10px",fontSize:11}}>
            ✕ {tl("pret.remove")}
          </BtnDanger>
        )}
      </div>
      <div style={S.grid(3,isMobile)}>
        {/* Champs de saisie */}
        <Field label={tl("pret.label_montant")} required><Input value={pret.montant_emprunt} onChange={sp("montant_emprunt")} placeholder="70 000" suffix="€"/></Field>
        <Field label={tl("pret.label_duree")} required><Input value={pret.duree_emprunt} onChange={sp("duree_emprunt")} placeholder="15" suffix={tl("pret.suffix_ans")}/></Field>
        <Field label={tl("pret.label_taux")} required hint={tl("pret.hint_taux")}><Input value={pret.taux_emprunt} onChange={sp("taux_emprunt")} placeholder="1.18" suffix="%"/></Field>
        <Field label={tl("pret.label_adi")} hint={tl("pret.hint_adi")}><Input value={pret.taux_adi} onChange={sp("taux_adi")} placeholder="0.10" suffix="%/an"/></Field>
        <Field label={tl("pret.label_caution")} hint={tl("pret.hint_an0")}><Input value={pret.frais_caution} onChange={sp("frais_caution")} placeholder="900" suffix="€"/></Field>
        <Field label={tl("pret.label_dossier")} hint={tl("pret.hint_an0")}><Input value={pret.frais_dossier} onChange={sp("frais_dossier")} placeholder="300" suffix="€"/></Field>
      </div>

      {/* Champs calculés — séparateur visuel */}
      {cap>0&&mens>0&&(
        <div style={{marginTop:16,paddingTop:16,borderTop:`1px dashed ${C.border}`}}>
          <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.1em",textTransform:"uppercase",color:C.gris,marginBottom:12}}>{tl("pret.section_indicateurs")}</div>
          <div style={S.grid(3,isMobile)}>
            <CalcField label={tl("pret.label_mensualite")}        value={fmt.eur(mens)+tl("pret.suffix_mois")}/>
            <CalcField label={tl("pret.label_mensualite_adi")}     value={mensAdi>mens?fmt.eur(mensAdi)+tl("pret.suffix_mois"):"—"} hint={tl("pret.hint_mensualite_adi")} color={C.bleu}/>
            <CalcField label={tl("pret.label_frais_bancaires")}      value={fraisTotaux?fmt.eur(fraisTotaux):"—"} hint={tl("pret.hint_frais_bancaires")} color={C.bleu}/>
            <CalcField
              label={tl("pret.label_cout_hors_adi")}
              value={coutHorsAdi?fmt.eur(coutHorsAdi):"—"}
              hint={`${tl("pret.hint_interets_sur")} ${duree} ${tl("pret.suffix_ans")}`}
              color={C.or}
            />
            <CalcField
              label={tl("pret.label_cout_avec_adi")}
              value={coutAvecAdi>0?fmt.eur(coutAvecAdi):"—"}
              hint={`${tl("pret.hint_interets_adi_sur")} ${duree} ${tl("pret.suffix_ans")}`}
              color={C.or}
            />
            <div style={S.field}>
              <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:5}}>
                <label style={S.label}>{tl("pret.label_teg")}</label>
                <span style={{...S.calcBadge,color:C.rose,background:`${C.rose}18`}}>{tl("pret.calc_badge")}</span>
              </div>
              <div style={{
                ...S.inputCalc,
                color:teg!=null?C.noir:C.gris,
                fontWeight:teg!=null?600:400,
              }}>
                {teg!=null ? `${(teg*100).toFixed(3)} %` : tl("pret.teg_placeholder")}
              </div>
              <span style={S.inputHint}>{tl("pret.hint_teg")}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── ONGLET BIEN ──────────────────────────────────────────────────────────────
function TabBien({bien,setBien,isSimulation=false}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const isMobile = useIsMobile();
  // Sprint 41 : sous-vue locale, Synthèse par défaut à chaque ouverture de l'onglet (aucune persistance : pas de modèle de données modifié).
  const [vue,setVue]=useState("synthese");
  const set=k=>v=>setBien(prev=>({...prev,[k]:v}));
  const px=parseNum(bien.prix_achat),fn=parseNum(bien.frais_notaire),tr=parseNum(bien.travaux_acquisition);
  const cout=coutTotalAcquisition(bien);
  const prets=bien.prets||[];
  const totalEmprunte=prets.reduce((s,p)=>s+parseNum(p.montant_emprunt),0);
  const apport=detailApport(bien).brut;
  // Sprint 44 : décomposition et AFFECTATION de l'apport — SOURCE UNIQUE engine/apport.js (`decompositionApport`, même fonction que computeSimulation An.0) ; aucun calcul local de répartition ici.
  const dec=decompositionApport(bien);

  // Valeur vénale acquisition — initialisée avec prix achat par défaut
  const valeurVenaleAcq = bien.valeur_venale_acquisition !== "" ? bien.valeur_venale_acquisition : (bien.prix_achat||"");

  const setPret=(index,key,val)=>setBien(prev=>{
    const newPrets=[...(prev.prets||[])];
    newPrets[index]={...newPrets[index],[key]:val};
    return {...prev,prets:newPrets};
  });
  const addPret=()=>setBien(prev=>({...prev,prets:[...(prev.prets||[]),initPret((prev.prets||[]).length+1)]}));
  const removePret=(index)=>setBien(prev=>({...prev,prets:(prev.prets||[]).filter((_,i)=>i!==index)}));

  // Sprint 41 : somme des « Mensualité ADI incluse » par prêt (voir ui/bienFinancementSynthese.js) — alimente uniquement la Synthèse.
  const mensualiteTotale=mensualiteCreditAdi(prets);


  // Validation — spec YourStone Form Validation v1.0
  // Note i18n : labels laissés en français, même raison que les autres modales
  // (Validators non encore migré vers createValidators(locale)).
  const { errors, validateAll } = useFormValidation({
    nom:        { value: bien.nom,        rules: [Validators.required],                            label: "Le nom du bien" },
    prix_achat: { value: bien.prix_achat, rules: [Validators.required, Validators.positiveNumber], label: "Le prix d'achat" },
  });
  useEffect(()=>{ validateAll(); },[bien.nom, bien.prix_achat]);
  // Cohérence métier spécifique : année exploitation ≥ année achat (comparaison d'années entières, pas de dates ISO)
  const erreurAnneeExploit = (parseNum(bien.annee_exploitation)>0 && parseNum(bien.annee_achat)>0 && parseNum(bien.annee_exploitation)<parseNum(bien.annee_achat))
    ? tl("tabbien.err_annee_exploit")
    : null;

  return(
    <div>
      <div style={S.pageTitle}>{tl("tabbien.page_title")}</div>
      <div style={S.pageHeading}>{tl("guide.section.bien")}</div>
      <p style={S.pageSub}>{tl("tabbien.page_sub_before")} <strong>{tl("guide.section.fiscal")}</strong>{tl("tabbien.page_sub_after")}</p>

      {/* Sprint 41 — contrôle segmenté interne (même composant visuel que Plus-value / Performance / Flux) : pas de nouvel onglet de navigation */}
      <div role="group" aria-label={tl("tabbien.view_group_label")} data-testid="bien-view-toggle"
        style={{display:"inline-flex",gap:2,padding:3,background:C.fond,border:`1px solid ${C.border}`,borderRadius:6,marginBottom:20,maxWidth:"100%"}}>
        {[["synthese",tl("perf.view_synthese")],["detail",tl("tabbien.view_detail")]].map(([id,label])=>(
          <button key={id} type="button" data-testid={`bien-view-${id}`} aria-pressed={vue===id} onClick={()=>setVue(id)}
            style={{minHeight:40,padding:"0 18px",border:"none",cursor:"pointer",fontFamily:"'Poppins','Segoe UI',Arial,sans-serif",fontSize:13,fontWeight:vue===id?700:500,
              background:vue===id?C.noir:"transparent",color:vue===id?C.blanc:C.brun,borderRadius:4,whiteSpace:"nowrap"}}>
            {label}
          </button>
        ))}
      </div>

      {vue==="synthese"&&(()=>{
        // Valeurs LUES (aucun calcul local) : mêmes variables que le détail ; « — » tant que l'opération n'est pas renseignée.
        const aOperation=cout>0&&totalEmprunte>0;
        const vCout=cout>0?fmt.eur(cout):"—";
        const vEmprunt=totalEmprunte>0?fmt.eur(totalEmprunte):"—";
        const vApport=aOperation?fmt.eur(apport):"—";
        const vMens=mensualiteTotale>0?fmt.eur(mensualiteTotale)+tl("pret.suffix_mois"):"—";
        const phrase=(k,v)=>tl(k).replace("{v}",v);
        const rep=repartitionFinancement(dec);
        return(
        <div data-testid="bien-synthese">
          {/* Sprint 45 — répartition du financement : coût d'acquisition (montant mis en évidence) + barre segmentée apport (rose YourStone) / capital emprunté + légende avec montants et proportions.
              Valeurs lues dans decompositionApport ; proportions : ui/financementRepartition.js (aucune formule de financement ici). */}
          <div data-testid="bien-financement" style={{background:C.blanc,border:`1px solid ${C.border}`,borderTop:`3px solid ${C.rose}`,borderRadius:4,padding:isMobile?"20px 18px":"24px 28px",marginBottom:16}}>
            <div data-testid="bien-kpi-cout">
              <span style={{...S.summaryLabel,display:"block"}}>{tl("tabbien.label_cout_total")}</span>
              <span data-testid="bien-kpi-cout-valeur" style={{...S.summaryValue,fontSize:isMobile?28:36,display:"block",marginTop:4}}>{vCout}</span>
            </div>
            {(rep.mode==="exacte"||rep.mode==="avec_frais_bancaires")&&(
              <div data-testid="bien-financement-barre" role="img" aria-label={`${tl("tabbien.syn_apport")} ${rep.pctApport.toFixed(rep.decimales)} % ; ${tl("tabbien.label_total_emprunte")} ${rep.pctEmprunt.toFixed(rep.decimales)} %`}
                style={{display:"flex",height:12,borderRadius:6,overflow:"hidden",background:C.fond,margin:"18px 0 14px"}}>
                {rep.pctApport>0&&<div data-testid="bien-financement-segment-apport" style={{width:`${rep.pctApport}%`,background:C.rose}}/>}
                {rep.pctEmprunt>0&&<div data-testid="bien-financement-segment-emprunt" style={{width:`${rep.pctEmprunt}%`,background:C.bleu}}/>}
              </div>
            )}
            <div style={{display:"flex",flexDirection:isMobile?"column":"row",gap:isMobile?14:40,marginTop:(rep.mode==="exacte"||rep.mode==="avec_frais_bancaires")?0:18}}>
              <div data-testid="bien-kpi-apport" style={{flex:1,minWidth:0}}>
                <div style={{display:"flex",alignItems:"center",gap:8}}><span aria-hidden="true" style={{width:10,height:10,borderRadius:2,background:C.rose,flexShrink:0}}/><span style={S.summaryLabel}>{tl("tabbien.syn_apport")}</span></div>
                <div style={{display:"flex",alignItems:"baseline",gap:8,flexWrap:"wrap",marginTop:4}}>
                  <span data-testid="bien-kpi-apport-valeur" style={{...S.summaryValue,fontSize:22,color:aOperation&&apport<0?C.rose:C.noir}}>{vApport}</span>
                  <span data-testid="bien-financement-pct-apport" style={{fontSize:13,color:C.gris,fontVariantNumeric:"tabular-nums"}}>{aOperation?(rep.pctApport==null?"—":`${rep.pctApport.toFixed(rep.decimales)} %`):""}</span>
                </div>
              </div>
              <div data-testid="bien-kpi-emprunte" style={{flex:1,minWidth:0}}>
                <div style={{display:"flex",alignItems:"center",gap:8}}><span aria-hidden="true" style={{width:10,height:10,borderRadius:2,background:C.bleu,flexShrink:0}}/><span style={S.summaryLabel}>{tl("tabbien.label_total_emprunte")}</span></div>
                <div style={{display:"flex",alignItems:"baseline",gap:8,flexWrap:"wrap",marginTop:4}}>
                  <span data-testid="bien-kpi-emprunte-valeur" style={{...S.summaryValue,fontSize:22}}>{vEmprunt}</span>
                  <span data-testid="bien-financement-pct-emprunt" style={{fontSize:13,color:C.gris,fontVariantNumeric:"tabular-nums"}}>{aOperation?(rep.pctEmprunt==null?"—":`${rep.pctEmprunt.toFixed(rep.decimales)} %`):""}</span>
                </div>
              </div>
            </div>
            {rep.mode==="avec_frais_bancaires"&&(
              <div data-testid="bien-financement-note-frais" style={{fontSize:11,color:C.gris,marginTop:12,lineHeight:1.6}}>{tl("tabbien.syn_fin_frais").replace("{v}",fmt.eur(rep.fraisBancaires))}</div>
            )}
            {rep.mode==="surfinancement"&&(
              <div data-testid="bien-financement-note-surfinancement" style={{fontSize:11,color:C.gris,marginTop:12,lineHeight:1.6}}>{tl("tabbien.syn_fin_surfinancement")}</div>
            )}
          </div>
          <div data-testid="bien-kpi-mensualite" style={{...S.summaryCard,borderTop:`3px solid ${C.or}`}}>
            <span style={S.summaryLabel}>{tl("tabbien.syn_mensualite")}</span>
            <span data-testid="bien-kpi-mensualite-valeur" style={{...S.summaryValue,fontSize:22}}>{vMens}</span>
          </div>

          {/* Sprint 44 — affectation stricte de l'apport (frais bancaires → frais liés à l'acquisition → investissement) : montants réellement affectés, lus dans decompositionApport (aucun calcul ici).
              Sprint 45 : liste sans barre ni couleurs (la barre rose / bleue du bloc de financement reste la seule représentation graphique ; le rose y désigne l'apport) */}
          {aOperation&&(()=>{
            const lignes=[
              {id:"bancaires",      l:tl("tabbien.syn_affect_bancaires"),       v:dec.apportFraisBancaires,  sur:dec.fraisBancaires},
              {id:"acquisition",    l:tl("tabbien.syn_affect_acquisition"),     v:dec.apportFraisAcquisition,sur:dec.fraisAcquisition,  sub:tl("tabbien.syn_affect_acquisition_sub")},
              {id:"investissement", l:tl("tabbien.syn_affect_investissement"),  v:dec.apportInvestissement,  sur:dec.prixFai},
            ];
            const tot=dec.totalAffecte;
            return(
            <div data-testid="bien-affectation" style={{background:C.blanc,border:`1px solid ${C.border}`,borderRadius:4,padding:"16px 20px",marginTop:16}}>
              <div style={S.summaryLabel}>{tl("tabbien.syn_affect_title")}</div>
              <div style={{fontSize:12,color:C.gris,marginTop:4,lineHeight:1.6}}>{tl("tabbien.syn_affect_sub")}</div>
              <div style={{marginTop:8}}>
                {lignes.map(x=>(
                  <div key={x.id} data-testid={`bien-affectation-${x.id}`} style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",gap:12,padding:"9px 0",borderBottom:`1px solid ${C.border}`}}>
                    <div style={{display:"flex",alignItems:"flex-start",gap:8,minWidth:0}}>
                      <span aria-hidden="true" style={{width:6,height:6,borderRadius:"50%",background:C.border,flexShrink:0,marginTop:7}}/>
                      <div style={{minWidth:0}}>
                        <div style={{fontSize:13,color:C.noir,lineHeight:1.4}}>{x.l}</div>
                        <div style={{fontSize:11,color:C.gris,lineHeight:1.5}}>{x.sub?x.sub+" · ":""}{tl("tabbien.syn_affect_sur").replace("{v}",fmt.eur(x.sur))}</div>
                      </div>
                    </div>
                    <span data-testid={`bien-affectation-${x.id}-valeur`} style={{fontSize:15,fontWeight:700,color:C.noir,fontVariantNumeric:"tabular-nums",whiteSpace:"nowrap"}}>{fmt.eur(x.v)}</span>
                  </div>
                ))}
                {dec.apportNonAffecte>0&&(
                  <div data-testid="bien-affectation-non-affecte" style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",gap:12,padding:"9px 0",borderBottom:`1px solid ${C.border}`}}>
                    <div style={{fontSize:13,color:C.gris}}>{tl("tabbien.syn_affect_non_affecte")}</div>
                    <span data-testid="bien-affectation-non-affecte-valeur" style={{fontSize:15,fontWeight:700,color:C.gris,fontVariantNumeric:"tabular-nums",whiteSpace:"nowrap"}}>{fmt.eur(dec.apportNonAffecte)}</span>
                  </div>
                )}
                <div data-testid="bien-affectation-total" style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",gap:12,paddingTop:11}}>
                  <div style={{fontSize:13,fontWeight:700,color:C.noir}}>{tl("tabbien.syn_affect_total")}</div>
                  <span data-testid="bien-affectation-total-valeur" style={{fontSize:17,fontWeight:700,color:C.noir,fontVariantNumeric:"tabular-nums",whiteSpace:"nowrap"}}>{fmt.eur(tot)}</span>
                </div>
              </div>
            </div>);
          })()}
          <div data-testid="bien-lecture" style={{background:C.fond,border:`1px solid ${C.border}`,borderRadius:4,padding:"16px 20px",marginTop:16}}>
            <div style={S.summaryLabel}>{tl("tabbien.syn_lecture_title")}</div>
            {cout>0&&totalEmprunte>0?(
              <p style={{margin:"8px 0 0",fontSize:13,lineHeight:1.7,color:C.noir}}>
                {phrase("tabbien.syn_lecture_cout",vCout)} {phrase("tabbien.syn_lecture_emprunt",vEmprunt)} {phrase("tabbien.syn_lecture_apport",vApport)}{mensualiteTotale>0?" "+phrase("tabbien.syn_lecture_mens",fmt.eur(mensualiteTotale)):""}
              </p>
            ):(
              <p style={{margin:"8px 0 0",fontSize:13,lineHeight:1.7,color:C.gris}}>{tl("tabbien.syn_lecture_vide")}</p>
            )}
            {apport<0&&cout>0&&(
              <div style={{...S.warnBox,marginTop:12,display:"flex",alignItems:"flex-start",gap:6}}>
                <IcWarn aria-hidden="true" size={12} color="#92400E"/>
                <span>{tl("tabbien.warn_before")}{fmt.eur(totalEmprunte)}{tl("tabbien.warn_middle")}{fmt.eur(cout)}{tl("tabbien.warn_after")}</span>
              </div>
            )}
          </div>
          <div style={{marginTop:14}}>
            <button type="button" data-testid="bien-synthese-cta" onClick={()=>setVue("detail")}
              style={{background:"none",border:"none",padding:"8px 0",minHeight:40,cursor:"pointer",color:C.or,fontWeight:600,fontSize:13,fontFamily:"'Poppins','Segoe UI',Arial,sans-serif"}}>
              {tl("tabbien.syn_cta")}
            </button>
          </div>
        </div>);
      })()}

      {vue==="detail"&&(<div data-testid="bien-detail">
      {/* Identité */}
      <div style={S.section}>
        <SectionTitle color={C.or}>{tl("tabbien.section_identite")}</SectionTitle>
        <div style={S.grid(3,isMobile)}>
          <Field label={tl("tabbien.label_nom")} required error={errors.nom}><Input value={bien.nom} onChange={set("nom")} placeholder="T1 Toulouse..." error={errors.nom}/></Field>
          <Field label={tl("tabbien.label_adresse")}><Input value={bien.adresse} onChange={set("adresse")} placeholder="15 rue..."/></Field>
          <Field label={tl("newanalyse.label_type")}><Select value={bien.type_bien} onChange={set("type_bien")} options={["Studio","T1","T2","T3","T4","T5+","Local commercial","Parking"].map(v=>({value:v,label:v}))}/></Field>
          <Field label={tl("tabbien.label_surface")} required><Input value={bien.surface} onChange={set("surface")} placeholder="20.5" suffix="m²"/></Field>
          <Field label={tl("newanalyse.label_annee_achat")} required hint={tl("newanalyse.hint_annee_achat")}>
            <Input value={bien.annee_achat} onChange={set("annee_achat")} placeholder="2018"/>
          </Field>
          <Field label={tl("newanalyse.label_annee_exploit")} required hint={erreurAnneeExploit?undefined:tl("newanalyse.hint_annee_exploit")} error={erreurAnneeExploit}>
            <Input value={bien.annee_exploitation} onChange={set("annee_exploitation")} placeholder="2018" error={erreurAnneeExploit}/>
          </Field>
        </div>
      </div>

      {/* Acquisition */}
      <div style={S.section}>
        <SectionTitle color={C.rose}>{tl("tabbien.section_acquisition")}</SectionTitle>
        <div style={S.grid(3,isMobile)}>
          <Field label={tl("tabbien.label_prix_achat")} required error={errors.prix_achat}>
            <Input value={bien.prix_achat} onChange={v=>{setBien(prev=>({...prev,prix_achat:v,valeur_venale_acquisition:prev.valeur_venale_acquisition===""||prev.valeur_venale_acquisition===prev.prix_achat?v:prev.valeur_venale_acquisition}));}} placeholder="83 500" suffix="€" error={errors.prix_achat}/>
          </Field>
          <Field label={tl("tabbien.label_frais_notaire")} required hint={tl("tabbien.hint_frais_notaire")}><Input value={bien.frais_notaire} onChange={set("frais_notaire")} placeholder="6 680" suffix="€"/></Field>
          <Field label={tl("tabbien.label_travaux")} hint={tl("tabbien.hint_travaux")}><Input value={bien.travaux_acquisition} onChange={set("travaux_acquisition")} placeholder="492" suffix="€"/></Field>
          <Field label={tl("tabbien.label_mobilier")} hint={tl("tabbien.hint_mobilier")}>
            <Input value={bien.valeur_mobilier} onChange={set("valeur_mobilier")} placeholder={tl("tabbien.placeholder_mobilier")} suffix="€"/>
          </Field>
          <Field label={tl("tabbien.label_frais_agence")} hint={tl("tabbien.hint_frais_agence")}>
            <Input value={bien.frais_agence} onChange={set("frais_agence")} placeholder={tl("tabbien.placeholder_frais_agence")} suffix="€"/>
          </Field>
          <CalcField label={tl("tabbien.label_cout_total")} value={cout?fmt.eur(cout):"—"} hint={tl("tabbien.hint_cout_total")}/>
          {isSimulation&&(
            <div data-testid="bien-charges-exploitation">
              <CalcField label={tl("tabbien.label_charges_exploitation")} value={fmt.eur(dec.fraisAcquisition)} hint={tl("tabbien.hint_charges_exploitation")} color={C.rose}/>
            </div>
          )}
          <Field label={tl("tabbien.label_valeur_venale")} hint={tl("tabbien.hint_valeur_venale")}>
            <Input value={valeurVenaleAcq} onChange={set("valeur_venale_acquisition")} placeholder={bien.prix_achat||"83 500"} suffix="€"/>
          </Field>
          {px>0&&parseNum(valeurVenaleAcq)>0&&parseNum(valeurVenaleAcq)!==px&&(
            <CalcField
              label={tl("tabbien.label_ecart")}
              value={fmt.eur(parseNum(valeurVenaleAcq)-px)}
              hint={parseNum(valeurVenaleAcq)>px?tl("tabbien.hint_ecart_below"):tl("tabbien.hint_ecart_above")}
              color={parseNum(valeurVenaleAcq)>=px?C.vert:C.rose}
            />
          )}
        </div>
      </div>

      {/* Financement — multi-prêts */}
      <div style={S.section}>
        <div style={{...S.sectionTitle,justifyContent:"space-between"}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <span style={S.sectionAccent(C.bleu)}/>
            {tl("tabbien.section_financement")}
            {prets.length>1&&<span style={{...S.tag(C.bleu),fontSize:10}}>{prets.length} {tl("tabbien.badge_prets")}</span>}
          </div>
          <BtnSecondary onClick={addPret} style={{border:`1px dashed ${C.or}`,color:C.or,padding:"4px 14px",fontSize:11}}>
            {tl("tabbien.add_loan")}
          </BtnSecondary>
        </div>

        {prets.map((pret,i)=>(
          <PretCard key={pret.id} pret={pret} index={i} onChange={setPret} onRemove={removePret} canRemove={prets.length>1}/>
        ))}

      </div>

      </div>)}
    </div>
  );
}

// ─── ONGLET RÉGIME FISCAL ──────────────────────────────────────────────────────
function TabRegimeFiscal({bien,setBien}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const isMobile = useIsMobile();
  const set=k=>v=>setBien(prev=>({...prev,[k]:v}));
  const px=parseNum(bien.prix_achat),tr=parseNum(bien.travaux_acquisition);
  const ba=px*0.8+tr;
  const dot=bien.duree_amortissement?ba/parseNum(bien.duree_amortissement):0;

  return(
    <div>
      <div style={S.pageTitle}>{tl("tabbien.page_title")}</div>
      <div style={S.pageHeading}>{tl("guide.section.fiscal")}</div>
      <p style={S.pageSub}>{tl("fiscal.page_sub")}</p>

      <div style={S.infoBox}>
        <strong>SCI à l'IS</strong> {tl("fiscal.info_sci")}
      </div>

      {/* Régime */}
      <div style={S.section}>
        <SectionTitle color={C.or}>{tl("fiscal.section_structure")}</SectionTitle>
        <div style={S.grid(3,isMobile)}>
          <Field label={tl("fiscal.label_forme")}><div style={S.inputCalc}>SCI (Société Civile Immobilière)</div></Field>
          <Field label={tl("fiscal.label_regime_fiscal")}><div style={S.inputCalc}>IS — Impôt sur les Sociétés</div></Field>
          <Field label={tl("fiscal.label_regime_tva")}><div style={S.inputCalc}>{tl("fiscal.value_tva")}</div></Field>
        </div>
      </div>

      {/* Amortissement */}
      <div style={S.section}>
        <SectionTitle color={C.bleu}>{tl("fiscal.section_amortissement")}</SectionTitle>
        <div style={{...S.infoBox,borderLeftColor:C.bleu}}>
          {tl("fiscal.info_amort_before")} <strong>{tl("fiscal.strong_valeur_construite")}</strong> {tl("fiscal.info_amort_mid")} <strong>{tl("fiscal.strong_80pct")}</strong> {tl("fiscal.info_amort_after")}
        </div>
        <div style={S.grid(3,isMobile)}>
          <CalcField
            label={tl("tabbien.label_prix_achat")}
            value={px?fmt.eur(px):`${tl("fiscal.missing_before")} ${tl("guide.section.bien")}${tl("fiscal.missing_after")}`}
            hint={`${tl("fiscal.hint_repris_before")} ${tl("guide.section.bien")}${tl("fiscal.hint_repris_after")}`}
          />
          <CalcField
            label={tl("fiscal.label_travaux")}
            value={tr?fmt.eur(tr):`${tl("fiscal.missing_before")} ${tl("guide.section.bien")}${tl("fiscal.missing_after")}`}
            hint={`${tl("fiscal.hint_repris_before")} ${tl("guide.section.bien")}${tl("fiscal.hint_repris_after")}`}
          />
          <CalcField
            label={tl("fiscal.label_base_amort")}
            value={ba?fmt.eur(ba):"—"}
            hint={tl("fiscal.hint_base_amort")}
            color={C.bleu}
          />
          <Field label={tl("fiscal.label_duree_amort")} required hint={tl("fiscal.hint_duree_amort")}>
            <Input value={bien.duree_amortissement} onChange={set("duree_amortissement")} placeholder="25" suffix={tl("pret.suffix_ans")}/>
          </Field>
          <CalcField
            label={tl("fiscal.label_dotation")}
            value={dot?fmt.eur(dot):"—"}
            hint={`${tl("fiscal.hint_dotation_prefix")} ${bien.duree_amortissement||"?"} ${tl("pret.suffix_ans")}`}
            color={C.vert}
          />
          <CalcField
            label={tl("fiscal.label_taux_amort")}
            value={bien.duree_amortissement?fmt.pct(1/parseNum(bien.duree_amortissement)):"—"}
            hint={tl("fiscal.hint_taux_amort")}
          />
        </div>
      </div>

      {/* IS barème */}
      <div style={S.section}>
        <SectionTitle color={C.or}>{tl("fiscal.section_bareme")}</SectionTitle>
        <div style={{...S.infoBox,borderLeftColor:C.or}}>
          {tl("fiscal.info_bareme_before")} <strong>{tl("guide.section.hypotheses")}</strong>{tl("fiscal.info_bareme_after")}
        </div>
        <table style={S.table}>
          <thead style={S.thead}><tr><th style={S.th}>{tl("fiscal.table_th_tranche")}</th><th style={S.thRight}>{tl("fiscal.table_th_taux")}</th><th style={S.thRight}>{tl("fiscal.table_th_note")}</th></tr></thead>
          <tbody>
            <tr><td style={S.tdLabel}>{tl("fiscal.row1_label")}</td><td style={{...S.tdRight,color:C.vert,fontWeight:700}}>15 %</td><td style={S.td}>{tl("fiscal.row1_note")}</td></tr>
            <tr><td style={S.tdLabel}>{tl("fiscal.row2_label")}</td><td style={{...S.tdRight,color:C.rose,fontWeight:700}}>25 %</td><td style={S.td}>{tl("fiscal.row2_note")}</td></tr>
            <tr><td style={S.tdTotal}>{tl("fiscal.row3_label")}</td><td style={{...S.tdTotalRight,color:C.gris}}>0 %</td><td style={{...S.tdTotal,fontWeight:400}}>{tl("fiscal.row3_note")}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}




// ─── HOOK RESPONSIVE ─────────────────────────────────────────────────────────
// Seuil 600px — Responsive Mobile Standard §2 (jamais 768px, valeur Bootstrap
// arbitraire écartée par ce référentiel). Corrigé lors de l'audit UX Référentiel
// v1.1 : la zone 600-768px bascule désormais en layout desktop (sidebar dans
// le flux) au lieu de rester en mode mobile (tiroir).
// Hook unique de détection de largeur — Responsive Mobile Standard §2 (écart #2 de l'audit,
// résolu au passage : le drawer mobile de l'écart #1 a besoin d'un signal isMobile fiable).
// Garde SSR + breakpoints 600/800 non négociables, valeur initiale 1024 (rendu desktop par défaut).
function useWindowSize(){
  const [winWidth, setWidth] = useState(()=> typeof window !== "undefined" ? window.innerWidth : 1024);
  useEffect(()=>{
    const handler = () => setWidth(window.innerWidth);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  },[]);
  // Sprint 29 : lors de l'export HTML, l'onglet est rendu hors écran à largeur « bureau » fixe, indépendante de la fenêtre réelle.
  const largeurExport = useLargeurExport();
  const width = largeurExport!==null ? largeurExport : winWidth;
  return {
    width,
    isDesktop: width >= 800,
    isMobile:  width < 600,
    isTablet:  width >= 600 && width < 800,
  };
}
// Sprint 27 — préférence système « réduire les animations » (équivalent de @media (prefers-reduced-motion: reduce)) ; lue de façon synchrone au premier rendu, puis suivie.
function useReducedMotion(){
  const Q = "(prefers-reduced-motion: reduce)";
  const lire = () => { try{ return typeof window!=="undefined" && !!window.matchMedia && window.matchMedia(Q).matches; }catch{ return false; } };
  const [reduce,setReduce] = useState(lire);
  useEffect(()=>{
    if(typeof window==="undefined"||!window.matchMedia) return undefined;
    const m = window.matchMedia(Q);
    const h = (e)=>setReduce(!!e.matches);
    setReduce(m.matches);
    if(m.addEventListener) m.addEventListener("change",h); else m.addListener(h);
    return ()=>{ if(m.removeEventListener) m.removeEventListener("change",h); else m.removeListener(h); };
  },[]);
  return reduce;
}

function useIsMobile(){ 
  return useWindowSize().isMobile;
}

// ─── COPIER DEPUIS ANNÉE PRÉCÉDENTE ──────────────────────────────────────────
function BoutonCopierAnnee({activeAnnee, annees, setAnnees}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const [copied, setCopied] = useState(false);
  const prevAnnee = activeAnnee - 1;
  const prevData  = annees[prevAnnee];
  if(!prevData || activeAnnee <= 1) return null;

  // Champs à copier (hors interets/adi qui changent chaque année)
  const CHAMPS_FIXES = [
    "charges_copro","assurance_pno","honoraires_gerance","gli","taxe_fonciere",
    "dotation_amortissement",
  ];
  const CHAMPS_VARIABLES = ["loyers_hc","charges_encaissees","autres_produits","travaux"];

  const hasAnyFixed = CHAMPS_FIXES.some(k => String(prevData[k]||"").trim() !== "");

  const handleCopy = (champs) => {
    const patch = {};
    champs.forEach(k => { if(prevData[k]) patch[k] = prevData[k]; });
    setAnnees(prev => ({
      ...prev,
      [activeAnnee]: { ...(prev[activeAnnee]||initAnnee()), ...patch }
    }));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return(
    <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
      <span style={{fontSize:11,color:C.gris}}>{tl("compta.copy_prefix")}{prevAnnee} :</span>
      <BtnSecondary onClick={()=>handleCopy(CHAMPS_FIXES)} style={{padding:"3px 10px",fontSize:11}}>
        {tl("compta.copy_fixed")}
      </BtnSecondary>
      <BtnSecondary onClick={()=>handleCopy([...CHAMPS_FIXES,...CHAMPS_VARIABLES])}
        style={{border:`1px solid ${C.or}`,color:C.or,fontWeight:600,padding:"3px 10px",fontSize:11}}>
        {tl("compta.copy_all")}
      </BtnSecondary>
      {copied&&<span style={{fontSize:11,color:C.vert,fontWeight:600}}>{tl("compta.copied")}</span>}
    </div>
  );
}

// ─── ONGLET COMPTABILITÉ (fusion Revenus + Charges + Amortissements) ──────────
function TabComptabilite({annees,setAnnees,activeAnnee,anneeExploitation,bien,hypotheses}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const isMobile = useIsMobile();
  if(!activeAnnee) return <NoYearSelected/>;
  const data=annees[activeAnnee]||initAnnee();
  const set=k=>v=>setAnnees(prev=>({...prev,[activeAnnee]:{...(prev[activeAnnee]||initAnnee()),[k]:v}}));
  const anneeCivile = (anneeExploitation||0)+(activeAnnee-1);
  const anneeLabel=`An. ${activeAnnee} · ${anneeCivile}`;
  // Sprint 18 — validation locale de la FORME des montants : la valeur saisie n'est jamais modifiée (aucune
  // correction silencieuse) ; une valeur mal formée est signalée avec la valeur que le calcul en lit réellement.
  const erreursChamps = erreursChampsAnnee(data, {parseNum});
  // Sprint 19 : un IS invalide a son propre message (le calcul de l'étude est suspendu, aucune valeur « lue comme »).
  const fe = (cle) => erreursChamps[cle]
    ? (cle==="is" ? tl("compta.is_invalide") : `${tl("retroSignal.field_invalid_before")} ${fmt.eur(erreursChamps[cle].lu)} ${tl("retroSignal.field_invalid_after")}`)
    : undefined;
  const evalAnnee = evaluerAnnee(data, {parseNum});

  // ── Revenus ──
  const lhc=parseNum(data.loyers_hc);
  const ce=parseNum(data.charges_encaissees);
  const ap=parseNum(data.autres_produits);
  const totalProduits=lhc+ce+ap;

  // ── Charges ──
  const cc=parseNum(data.charges_copro);
  const tr=parseNum(data.travaux);
  const pno=parseNum(data.assurance_pno);
  const ho=parseNum(data.honoraires_gerance);
  const gl=parseNum(data.gli);
  const tf=parseNum(data.taxe_fonciere);
  const totalCharges=cc+tr+pno+ho+gl+tf;
  const ratioCharges=totalProduits>0?totalCharges/totalProduits:null;

  // ── Amortissements ──
  const px=parseNum(bien.prix_achat);
  const travauxAcq=parseNum(bien.travaux_acquisition);
  const baseAmort=px*0.8+travauxAcq;
  const dureeAmort=parseNum(bien.duree_amortissement)||25;
  const dotationTheorique=dureeAmort>0?baseAmort/dureeAmort:0;
  const dotation=parseNum(data.dotation_amortissement);

  // ── Résultats intermédiaires ──
  const ebe=totalProduits-totalCharges;
  const rex=ebe-dotation;

  return(
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:6}}>
        <div style={S.pageTitle}>{tl("compta.page_title_prefix")} {anneeLabel.toUpperCase()}</div>
        <BoutonCopierAnnee activeAnnee={activeAnnee} annees={annees} setAnnees={setAnnees}/>
      </div>
      <div style={S.pageHeading}>{tl("compta.page_heading")}</div>
      <p style={S.pageSub}>{tl("compta.page_sub")}</p>

      {/* ── PRODUITS ──────────────────────────────────────────────────── */}
      <div style={S.section}>
        <div style={{...S.sectionTitle,justifyContent:"space-between",alignItems:"center"}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <span style={S.sectionAccent(C.vert)}/>
            {tl("compta.section_produits")}
          </div>
          {totalProduits>0&&<span style={{fontSize:13,fontWeight:700,color:C.vert}}>{fmt.eur(totalProduits)}</span>}
        </div>
        <div style={S.grid(3,isMobile)}>
          <Field error={fe("loyers_hc")} label={tl("compta.label_loyers_hc")} required hint={tl("compta.hint_loyers_hc")}>
            <Input value={data.loyers_hc} onChange={set("loyers_hc")} error={!!fe("loyers_hc")} placeholder="4 278" suffix="€"/>
          </Field>
          <Field error={fe("charges_encaissees")} label={tl("compta.label_charges_encaissees")} hint={tl("compta.hint_charges_encaissees")}>
            <Input value={data.charges_encaissees} onChange={set("charges_encaissees")} error={!!fe("charges_encaissees")} placeholder="350" suffix="€"/>
          </Field>
          <Field error={fe("autres_produits")} label={tl("compta.label_autres_produits")} hint={tl("compta.hint_autres_produits")}>
            <Input value={data.autres_produits} onChange={set("autres_produits")} error={!!fe("autres_produits")} placeholder="0" suffix="€"/>
          </Field>
        </div>
      </div>

      {/* ── CHARGES ───────────────────────────────────────────────────── */}
      <div style={S.section}>
        <div style={{...S.sectionTitle,justifyContent:"space-between",alignItems:"center"}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <span style={S.sectionAccent(C.rose)}/>
            {tl("compta.section_charges")}
          </div>
          {totalCharges>0&&(
            <div style={{display:"flex",alignItems:"center",gap:12}}>
              {ratioCharges!==null&&(
                <span style={{fontSize:11,fontWeight:600,color:ratioCharges>0.4?C.rose:ratioCharges>0.3?C.or:C.vert}}>
                  {fmt.pct(ratioCharges)} {tl("compta.pct_des_produits")}
                </span>
              )}
              <span style={{fontSize:13,fontWeight:700,color:C.rose}}>{fmt.signed(-totalCharges)}</span>
            </div>
          )}
        </div>
        {evalAnnee.chargesAbsentes&&(
          <div role="status" data-testid="retro-charges-absentes-annee" style={{...S.infoBox,borderLeftColor:C.or,background:"#FFFBEB",marginBottom:12}}>
            {tl("retroSignal.annee_charges_absentes")}
          </div>
        )}
        <div style={S.grid(3,isMobile)}>
          <Field error={fe("charges_copro")} label={tl("compta.label_charges_copro")} hint={tl("compta.hint_charges_copro")}>
            <Input value={data.charges_copro} onChange={set("charges_copro")} error={!!fe("charges_copro")} placeholder="496" suffix="€"/>
          </Field>
          <Field error={fe("travaux")} label={tl("compta.label_travaux")} hint={tl("compta.hint_travaux")}>
            <Input value={data.travaux} onChange={set("travaux")} error={!!fe("travaux")} placeholder="0" suffix="€"/>
          </Field>
          <Field error={fe("assurance_pno")} label={tl("compta.label_assurance_pno")} hint={tl("compta.hint_assurance_pno")}>
            <Input value={data.assurance_pno} onChange={set("assurance_pno")} error={!!fe("assurance_pno")} placeholder="113" suffix="€"/>
          </Field>
          <Field error={fe("honoraires_gerance")} label={tl("compta.label_honoraires_gerance")} hint={tl("compta.hint_honoraires_gerance")}>
            <Input value={data.honoraires_gerance} onChange={set("honoraires_gerance")} error={!!fe("honoraires_gerance")} placeholder="644" suffix="€"/>
          </Field>
          <Field error={fe("gli")} label={tl("compta.label_gli")} hint={tl("compta.hint_gli")}>
            <Input value={data.gli} onChange={set("gli")} error={!!fe("gli")} placeholder="0" suffix="€"/>
          </Field>
          <Field error={fe("taxe_fonciere")} label={tl("compta.label_taxe_fonciere")} hint={tl("compta.hint_taxe_fonciere")}>
            <Input value={data.taxe_fonciere} onChange={set("taxe_fonciere")} error={!!fe("taxe_fonciere")} placeholder="410" suffix="€"/>
          </Field>
        </div>
      </div>

      {/* ── EBE ───────────────────────────────────────────────────────── */}
      {(totalProduits>0||totalCharges>0)&&(
        <div style={{background:ebe>=0?`${C.vert}0A`:`${C.rose}0A`,border:`1px solid ${ebe>=0?C.vert:C.rose}30`,borderRadius:4,padding:"12px 20px",marginBottom:28,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <span style={{fontSize:13,fontWeight:600,color:C.gris}}><Terme id="ebe">EBE (Excédent Brut d'Exploitation)</Terme></span>
          <span style={{fontSize:18,fontWeight:700,color:ebe>=0?C.vert:C.rose}}>{fmt.eur(ebe)}</span>
        </div>
      )}

      {/* ── AMORTISSEMENTS ────────────────────────────────────────────── */}
      <div style={S.section}>
        <div style={{...S.sectionTitle,justifyContent:"space-between",alignItems:"center"}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <span style={S.sectionAccent(C.or)}/>
            {tl("compta.section_amortissements")}
          </div>
          {dotation>0&&<span style={{fontSize:13,fontWeight:700,color:C.or}}>{fmt.signed(-dotation)}</span>}
        </div>
        <div style={S.grid(3,isMobile)}>
          <Field error={fe("dotation_amortissement")} label={tl("compta.label_dotation")} required
            hint={dotationTheorique>0?`${tl("compta.hint_dotation_theorique_prefix")} ${fmt.eur(dotationTheorique)}${tl("compta.suffix_an")}`:`${tl("compta.hint_dotation_missing_before")} ${tl("guide.section.fiscal")} ${tl("compta.hint_dotation_missing_after")}`}>
            <Input
              value={data.dotation_amortissement}
              onChange={set("dotation_amortissement")} error={!!fe("dotation_amortissement")}
              placeholder={dotationTheorique?Math.round(dotationTheorique).toString():"3 129"}
              suffix="€"
            />
          </Field>
          {dotationTheorique>0&&dotation>0&&Math.abs(dotation-dotationTheorique)>10&&(
            <CalcField
              label={tl("compta.label_ecart_theorique")}
              value={(dotation-dotationTheorique>=0?"+":"")+fmt.eur(dotation-dotationTheorique)}
              hint={dotation>dotationTheorique?tl("compta.hint_amort_accelere"):tl("compta.hint_amort_reduit")}
              color={C.or}
            />
          )}
        </div>
      </div>

      {/* ── REX ───────────────────────────────────────────────────────── */}
      {(ebe!==0||dotation>0)&&(
        <div style={{background:rex>=0?`${C.vert}0A`:`${C.rose}0A`,border:`1px solid ${rex>=0?C.vert:C.rose}30`,borderRadius:4,padding:"12px 20px",marginBottom:28,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <span style={{fontSize:13,fontWeight:600,color:C.gris}}>REX (Résultat d'Exploitation)</span>
          <span style={{fontSize:18,fontWeight:700,color:rex>=0?C.vert:C.rose}}>{fmt.eur(rex)}</span>
        </div>
      )}

      {/* ── CHARGES FINANCIÈRES ───────────────────────────────────────── */}
      <div style={S.section}>
        <div style={{...S.sectionTitle,justifyContent:"space-between",alignItems:"center"}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <span style={S.sectionAccent(C.bleu)}/>
            {tl("compta.section_charges_fin")}
          </div>
          {(parseNum(data.interets_emprunt)+parseNum(data.adi))>0&&(
            <span style={{fontSize:13,fontWeight:700,color:C.rose}}>{fmt.signed(-(parseNum(data.interets_emprunt)+parseNum(data.adi)))}</span>
          )}
        </div>
        {(bien.prets||[]).length>0&&!data.interets_emprunt&&(
          <div style={{background:"#FFFBEB",border:"1px solid #FDE68A",borderLeft:`3px solid #F59E0B`,borderRadius:"0 4px 4px 0",padding:"10px 14px",marginBottom:12,fontSize:12,color:"#78350F",display:"flex",alignItems:"flex-start",gap:6}}>
            <IcWarn aria-hidden="true" size={12} color="#78350F"/>
            <span><strong>{tl("compta.warn_interets_manquants_strong")}</strong> {tl("compta.warn_interets_manquants_text")}</span>
          </div>
        )}
        <div style={{...S.infoBox,borderLeftColor:C.bleu,marginBottom:16}}>
          {tl("compta.info_charges_fin_before")} <strong>{tl("compta.info_charges_fin_strong")}</strong> {tl("compta.info_charges_fin_after")}
        </div>
        <div style={S.grid(3,isMobile)}>
          <Field error={fe("interets_emprunt")} label={tl("compta.label_interets")} required hint={tl("compta.hint_interets")}>
            <Input value={data.interets_emprunt} onChange={set("interets_emprunt")} error={!!fe("interets_emprunt")} placeholder="721" suffix="€"/>
          </Field>
          <Field error={fe("adi")} label={tl("compta.label_adi")} hint={tl("compta.hint_adi")}>
            <Input value={data.adi} onChange={set("adi")} error={!!fe("adi")} placeholder="76" suffix="€"/>
          </Field>
          <Field error={fe("capital_rembourse_saisi")} label={tl("compta.label_capital_rembourse")} hint={tl("compta.hint_capital_rembourse")}>
            <Input value={data.capital_rembourse_saisi} onChange={set("capital_rembourse_saisi")} error={!!fe("capital_rembourse_saisi")} placeholder="4 200" suffix="€"/>
          </Field>
          <CalcField
            label={tl("compta.label_total_charges_fin")}
            value={(parseNum(data.interets_emprunt)+parseNum(data.adi))>0
              ? fmt.signed(-(parseNum(data.interets_emprunt)+parseNum(data.adi)))
              : "—"}
            hint={tl("compta.hint_total_charges_fin")}
            color={C.rose}
          />
        </div>
      </div>

      {/* ── RCAI ──────────────────────────────────────────────────────── */}
      {rex!==0&&(parseNum(data.interets_emprunt)+parseNum(data.adi))>0&&(()=>{
        const rf=-(parseNum(data.interets_emprunt)+parseNum(data.adi));
        const rcai=rex+rf;
        // IS théorique pour hint
        const tauxIs=parseNum(hypotheses.taux_is)/100;
        const seuilIs=parseNum(hypotheses.taux_is_seuil)||42500;
        // Sprint 39 : estimation sur la base taxable après imputation des déficits des années précédentes (stock lu dans les résultats du moteur, source unique).
        const resPrec=computeAllYears(bien,annees,hypotheses).filter(r=>r.annee<activeAnnee);
        const baseIs=imputerDeficits(rcai, resPrec.length?resPrec[resPrec.length-1].deficit_fin:0).base_taxable_is;
        const isTheorique=baseIs>0?(baseIs<=seuilIs?baseIs*tauxIs:seuilIs*tauxIs+(baseIs-seuilIs)*0.25):0;
        // Sprint 19 : même règle d'interprétation que le moteur (engine/interpreterIS.js) — jamais de substitution du zéro explicite.
        const isInterp=determinerIS(data.is,isTheorique);
        const isEstime=isInterp.statut===STATUT_IS.ESTIME;
        const isSaisiOk=isInterp.statut===STATUT_IS.SAISI;
        const resultatNet=isInterp.is===null?null:rcai-isInterp.is;
        return(<>
          <div style={{background:rcai>=0?`${C.vert}0A`:`${C.rose}0A`,border:`1px solid ${rcai>=0?C.vert:C.rose}30`,borderRadius:4,padding:"12px 20px",marginBottom:20,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <span style={{fontSize:13,fontWeight:600,color:C.gris}}><Terme id="rcai">RCAI (Résultat Courant Avant Impôt)</Terme></span>
            <span style={{fontSize:18,fontWeight:700,color:rcai>=0?C.vert:C.rose}}>{fmt.eur(rcai)}</span>
          </div>

          {/* ── IS SAISI ── */}
          <div style={S.section}>
            <div style={{...S.sectionTitle,justifyContent:"space-between",alignItems:"center"}}>
              <div style={{display:"flex",alignItems:"center",gap:8}}>
                <span style={S.sectionAccent(C.rose)}/>
                {tl("compta.section_is")}
              </div>
              {isEstime&&isTheorique>0&&<span style={{fontSize:11,color:C.or}}>{tl("compta.estimation_prefix")} {fmt.eur(isTheorique)}</span>}
              {isSaisiOk&&<span style={{...S.tag(C.vert),fontSize:10}}>{tl("compta.saisi_badge")}</span>}
            </div>
            <div style={{...S.warnBox,marginBottom:16}}>
              {tl("compta.warn_is_before")} <strong>{tl("compta.warn_is_strong")}</strong>.
              {" "}{tl("compta.warn_is_after")}
              {isTheorique>0&&isEstime&&<span style={{display:"block",marginTop:4}}>{tl("compta.warn_is_estimation_before")} {parseNum(hypotheses.taux_is)} {tl("compta.warn_is_estimation_mid")} {fmt.eur(Math.min(rcai,seuilIs))}{tl("compta.warn_is_estimation_after")} <strong>{fmt.eur(isTheorique)}</strong></span>}
            </div>
            <div style={S.grid(3,isMobile)}>
              <Field error={fe("is")}
                label={tl("compta.label_is_paye")}
                hint={isTheorique>0?`${tl("compta.hint_is_theorique_prefix")} ${fmt.eur(isTheorique)}`:tl("compta.hint_is_placeholder")}
              >
                <Input
                  value={data.is}
                  onChange={set("is")} error={!!fe("is")}
                  placeholder={isTheorique>0?Math.round(isTheorique).toString():"0"}
                  suffix="€"
                />
              </Field>
              {rcai>0&&isEstime&&isTheorique===0&&(
                <CalcField label={tl("compta.label_is_estime")} value="0 €" hint={tl("compta.hint_is_zero")} color={C.vert}/>
              )}
              {rcai<=0&&(
                <CalcField
                  label={tl("compta.label_is")}
                  value={tl("compta.value_0eur_rcai_neg")}
                  hint={tl("compta.hint_is_deficit")}
                  color={C.vert}
                />
              )}
            </div>
          </div>

          {/* ── Résultat net aperçu ── */}
          <div data-testid="apercu-resultat-net" data-is-statut={isInterp.statut} style={{background:resultatNet===null?`${C.or}0A`:resultatNet>=0?`${C.vert}0A`:`${C.rose}0A`,border:`1px solid ${resultatNet===null?C.or:resultatNet>=0?C.vert:C.rose}30`,borderRadius:4,padding:"12px 20px",marginBottom:28,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div>
              <span style={{fontSize:13,fontWeight:600,color:C.gris}}>{tl("compta.label_resultat_net")}</span>
              {isEstime&&isTheorique>0&&<span style={{fontSize:10,color:C.or,marginLeft:8}}>{tl("compta.is_estime_suffix")}</span>}
            </div>
            {resultatNet===null
              ? <span data-testid="apercu-resultat-net-bloque" style={{fontSize:12,fontWeight:600,color:C.or}}>— {tl("compta.apercu_is_invalide")}</span>
              : <span style={{fontSize:18,fontWeight:700,color:resultatNet>=0?C.vert:C.rose}}>{fmt.eur(resultatNet)}</span>}
          </div>
        </>);
      })()}

      {/* ── RÉCAP MINI-CdR ────────────────────────────────────────────── */}
      {totalProduits>0&&totalCharges>0&&(
        <div style={S.section}>
          <SectionTitle color={C.gris}>{tl("compta.section_recap")}</SectionTitle>
          <table style={S.table}>
            <thead style={S.thead}>
              <tr><th style={S.th}>{tl("compta.th_ligne")}</th><th style={S.thRight}>{tl("compta.th_montant")}</th></tr>
            </thead>
            <tbody>
              <tr><td style={S.tdLabel}>{tl("compta.section_produits")}</td><td style={{...S.tdRight,color:C.vert,fontWeight:700}}>{fmt.eur(totalProduits)}</td></tr>
              <tr><td style={S.tdSub}>↳ {tl("compta.short_loyers_hc")}</td><td style={S.tdSubRight}>{fmt.eur(lhc)}</td></tr>
              {ce>0&&<tr><td style={S.tdSub}>↳ {tl("compta.label_charges_encaissees")}</td><td style={S.tdSubRight}>{fmt.eur(ce)}</td></tr>}
              {ap>0&&<tr><td style={S.tdSub}>↳ {tl("compta.label_autres_produits")}</td><td style={S.tdSubRight}>{fmt.eur(ap)}</td></tr>}
              <tr><td style={S.tdLabel}>{tl("compta.section_charges")}</td><td style={{...S.tdRight,color:C.rose,fontWeight:700}}>{fmt.signed(-totalCharges)}</td></tr>
              {[{l:tl("compta.short_copro"),v:cc},{l:tl("compta.label_travaux"),v:tr},{l:tl("compta.short_pno"),v:pno},{l:tl("compta.short_gerance"),v:ho},{l:tl("compta.short_gli"),v:gl},{l:tl("compta.label_taxe_fonciere"),v:tf}].filter(r=>r.v>0).map(r=>(
                <tr key={r.l}><td style={S.tdSub}>↳ {r.l}</td><td style={S.tdSubRight}>{fmt.signed(-r.v)}</td></tr>
              ))}
              <tr><td style={S.tdTotal}>EBE</td><td style={{...S.tdTotalRight,color:ebe>=0?C.vert:C.rose}}>{fmt.eur(ebe)}</td></tr>
              <tr><td style={S.tdLabel}>{tl("compta.label_dotation")}</td><td style={{...S.tdRight,color:C.or,fontWeight:600}}>{fmt.signed(-dotation)}</td></tr>
              <tr><td style={S.tdTotal}>REX</td><td style={{...S.tdTotalRight,color:rex>=0?C.vert:C.rose}}>{fmt.eur(rex)}</td></tr>
              {(parseNum(data.interets_emprunt)+parseNum(data.adi))>0&&(()=>{
                const rf=-(parseNum(data.interets_emprunt)+parseNum(data.adi));
                const rcai=rex+rf;
                return(<>
                  <tr><td style={S.tdLabel}>{tl("compta.row_resultat_financier")}</td><td style={{...S.tdRight,color:C.rose,fontWeight:600}}>{fmt.signed(rf)}</td></tr>
                  <tr><td style={S.tdSub}>↳ {tl("compta.label_interets")}</td><td style={S.tdSubRight}>{fmt.signed(-parseNum(data.interets_emprunt))}</td></tr>
                  {parseNum(data.adi)>0&&<tr><td style={S.tdSub}>↳ ADI</td><td style={S.tdSubRight}>{fmt.signed(-parseNum(data.adi))}</td></tr>}
                  <tr><td style={S.tdTotal}>RCAI</td><td style={{...S.tdTotalRight,color:rcai>=0?C.vert:C.rose}}>{fmt.eur(rcai)}</td></tr>
                </>);
              })()}
            </tbody>
          </table>
          <div style={{fontSize:11,color:C.gris,marginTop:8}}>
            {tl("compta.note_before")} <strong>{tl("guide.section.perf")}</strong>{tl("compta.note_after")}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── ONGLET HYPOTHÈSES ────────────────────────────────────────────────────────
function TabHypotheses({hypotheses,setHypotheses}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const isMobile = useIsMobile();
  const set=k=>v=>setHypotheses(prev=>({...prev,[k]:v}));
  return(
    <div>
      <div style={S.pageTitle}>{tl("hyp.page_title")}</div>
      <div style={S.pageHeading}>{tl("hyp.page_heading")}</div>
      <p style={S.pageSub}>{tl("hyp.page_sub")}</p>
      <div style={S.section}>
        <SectionTitle color={C.bleu}>{tl("hyp.section_van")}</SectionTitle>
        <div style={S.infoBox}>{tl("hyp.info_van_before")} <strong>{tl("hyp.strong_van_4pct")}</strong> {tl("hyp.info_van_after")}</div>
        <div style={S.grid(2,isMobile)}>
          <Field label={tl("hyp.label_taux_actualisation")} required hint={tl("hyp.hint_taux_actualisation")}><Input value={hypotheses.taux_actualisation} onChange={set("taux_actualisation")} placeholder="4" suffix="%"/></Field>
          <CalcField label={tl("hyp.label_facteur_1an")} value={hypotheses.taux_actualisation?`1 / (1 + ${parseNum(hypotheses.taux_actualisation).toFixed(2)} %) = ${(1/(1+parseNum(hypotheses.taux_actualisation)/100)).toFixed(4)}`:"—"}/>
        </div>
      </div>
      <div style={S.section}>
        <SectionTitle color={C.or}>{tl("hyp.section_is")}</SectionTitle>
        <div style={S.infoBox}><strong>SCI à l'IS :</strong> {tl("hyp.info_is")}</div>
        <div style={S.grid(3,isMobile)}>
          <Field label={tl("hyp.label_taux_is_reduit")} required hint={tl("hyp.hint_taux_is_reduit")}><Input value={hypotheses.taux_is} onChange={set("taux_is")} placeholder="15" suffix="%"/></Field>
          <Field label={tl("hyp.label_seuil_is")}><Input value={hypotheses.taux_is_seuil} onChange={set("taux_is_seuil")} placeholder="42500" suffix="€"/></Field>
          <CalcField label={tl("hyp.label_taux_is_normal")} value="25 %" hint={tl("hyp.hint_taux_is_normal")} color={C.or}/>
        </div>
      </div>
      <div style={S.section}>
        <SectionTitle color={C.vert}>{tl("hyp.section_reval")}</SectionTitle>
        <div style={S.infoBox}>{tl("hyp.info_reval_before")} <strong>{tl("hyp.strong_reval_range")}</strong> {tl("hyp.info_reval_after")}</div>
        <div style={S.grid(3,isMobile)}>
          <Field label={tl("hyp.label_taux_reval")} required hint={tl("hyp.hint_taux_reval")}><Input value={hypotheses.taux_revalorisation} onChange={set("taux_revalorisation")} placeholder="2.5" suffix="%"/></Field>
          <CalcField label={tl("hyp.label_valeur_10ans")} value={hypotheses.taux_revalorisation?fmt.eur(100000*Math.pow(1+parseNum(hypotheses.taux_revalorisation)/100,10)):"—"} hint={tl("hyp.hint_valeur_10ans")} color={C.vert}/>
        </div>
      </div>
    </div>
  );
}


// ─── EXPORT PDF (RAPPORT D'ANALYSE) ──────────────────────────────────────────
function ExportPDFModal({bien, annees, hypotheses, results, profil, onClose}){
  const isMobile = useIsMobile();
  const [printing, setPrinting] = useState(false);
  const anneesSaisies = Object.keys(annees).map(Number).sort((a,b)=>a-b);
  const exploit       = results.filter(r=>r.annee>0);
  const last          = exploit[exploit.length-1];
  const anneeExp      = parseNum(bien.annee_exploitation)||parseNum(bien.annee_achat);

  const handlePrint = () => {
    setPrinting(true);
    setTimeout(()=>{ window.print(); setPrinting(false); }, 100);
  };

  // Accessibilité (backlog IA — ia-seed-1)
  const panelRef = useRef(null);
  useFocusTrap(panelRef, true, onClose);

  return(
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.55)",zIndex:1100,display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'Poppins',sans-serif"}}>
      <style>{`
        @media print {
          body > *:not(#sl-print-report) { display: none !important; }
          #sl-print-report { display: block !important; position: fixed; inset: 0; background: white; padding: 32px; font-family: 'Arial', sans-serif; font-size: 11px; color: #1C1917; }
          .print-page-break { page-break-after: always; }
          .no-print { display: none !important; }
        }
        #sl-print-report { display: none; }
      `}</style>

      {/* Rapport imprimable masqué */}
      <div id="sl-print-report">

        {/* ── PAGE 1 — COUVERTURE ──────────────────────────────────────────── */}
        <div className="print-page-break" style={{minHeight:"90vh",display:"flex",flexDirection:"column",justifyContent:"space-between"}}>
          <div>
            <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:60}}>
              <ReturnLogoImage size={36}/>
              <div>
                <div style={{fontSize:13,fontWeight:700,color:"#1C1917"}}>Return by YourStone</div>
                <div style={{fontSize:10,color:"#5C5A57",letterSpacing:"0.04em"}}>SCI IS</div>
              </div>
            </div>
            <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.15em",color:"#FF1949",textTransform:"uppercase",marginBottom:12}}>Rapport d&apos;analyse d&apos;investissement</div>
            <div style={{fontSize:30,fontWeight:800,color:"#1C1917",lineHeight:1.2,marginBottom:8}}>{bien.nom||"Bien sans nom"}</div>
            <div style={{fontSize:14,color:"#5C5A57",marginBottom:32}}>{bien.type_bien}{bien.surface?` · ${bien.surface} m²`:""}{bien.adresse?` · ${bien.adresse}`:""}</div>

            <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"1fr 1fr 1fr",gap:16,marginBottom:40}}>
              {[
                {l:"Régime fiscal", v:"SCI à l'IS"},
                {l:"Coût total acquisition", v:fmt.eur(coutTotalAcquisition(bien))},
                {l:"Années analysées", v:`${anneesSaisies.length} année${anneesSaisies.length>1?"s":""}`},
              ].map(({l,v})=>(
                <div key={l} style={{borderLeft:"3px solid #FF1949",paddingLeft:12}}>
                  <div style={{fontSize:10,color:"#5C5A57",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:4}}>{l}</div>
                  <div style={{fontSize:16,fontWeight:700,color:"#1C1917"}}>{v}</div>
                </div>
              ))}
            </div>

            {/* KPIs principaux en grand sur la couverture */}
            {last&&(
              <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"repeat(4,1fr)",gap:12,marginTop:24}}>
                {[
                  {l:"Rendement brut", v:last.rendement_brut>0?fmt.pct(last.rendement_brut):"—", c:last.rendement_brut>0.06?"#16A34A":last.rendement_brut>0.04?"#D97706":"#DC2626"},
                  {l:"CAF cumulée",    v:fmt.eur(last.cafCumul),                                  c:last.cafCumul>=0?"#16A34A":"#DC2626"},
                  {l:"TRI avec revente", v:last.tri_avec_revente!=null?fmt.pct(last.tri_avec_revente,1):"—", c:last.tri_avec_revente>=0.08?"#16A34A":last.tri_avec_revente>=0.04?"#D97706":"#DC2626"},
                  {l:"VAN",            v:last.van!=null?fmt.eur(last.van):"—",                    c:last.van>=0?"#16A34A":"#DC2626"},
                ].map(({l,v,c:col})=>(
                  <div key={l} style={{background:"#F9F8F6",borderRadius:6,padding:"16px 14px",borderTop:`4px solid ${col}`}}>
                    <div style={{fontSize:10,color:"#5C5A57",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:6}}>{l}</div>
                    <div style={{fontSize:20,fontWeight:800,color:col}}>{v}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end",fontSize:10,color:"#5C5A57",borderTop:"1px solid #E8E5E0",paddingTop:16}}>
            <div>
              <div style={{fontWeight:700,color:"#1C1917"}}>{profil.prenom} {profil.nom}</div>
              <div>{profil.email}</div>
            </div>
            <div style={{textAlign:"right"}}>
              <div>Généré le {new Date().toLocaleDateString("fr-FR",{day:"numeric",month:"long",year:"numeric"})}</div>
              <div>Return v{APP_VERSION}</div>
            </div>
          </div>
        </div>

        {/* ── PAGE 2 — ACQUISITION & FINANCEMENT ───────────────────────────── */}
        <div className="print-page-break">
          <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.1em",color:"#FF1949",textTransform:"uppercase",marginBottom:16}}>01 · Acquisition &amp; Financement</div>

          <div style={{marginBottom:24}}>
            <div style={{fontWeight:700,fontSize:12,borderBottom:"1px solid #E8E5E0",paddingBottom:4,marginBottom:10,textTransform:"uppercase",letterSpacing:"0.08em",color:"#5C5A57"}}>Acquisition</div>
            <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"1fr 1fr 1fr",gap:12}}>
              {[
                {l:"Prix d'achat",       v:fmt.eur(parseNum(bien.prix_achat))},
                {l:"Frais de notaire",   v:fmt.eur(parseNum(bien.frais_notaire))},
                {l:"Travaux acq.",       v:fmt.eur(parseNum(bien.travaux_acquisition))},
                {l:"Année d'achat",      v:bien.annee_achat},
                {l:"Mise en exploitation",v:bien.annee_exploitation},
                {l:"Durée amort.",       v:`${bien.duree_amortissement} ans`},
              ].map(({l,v})=>(
                <div key={l} style={{background:"#F9F8F6",padding:"8px 10px",borderRadius:3}}>
                  <div style={{fontSize:10,color:"#5C5A57",textTransform:"uppercase",letterSpacing:"0.06em"}}>{l}</div>
                  <div style={{fontSize:12,fontWeight:700,color:"#1C1917",marginTop:2}}>{v}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Financement — détail des prêts */}
          {(bien.prets||[]).filter(p=>parseNum(p.montant_emprunt)>0).length>0&&(
            <div>
              <div style={{fontWeight:700,fontSize:12,borderBottom:"1px solid #E8E5E0",paddingBottom:4,marginBottom:10,textTransform:"uppercase",letterSpacing:"0.08em",color:"#5C5A57"}}>Financement</div>
              <table style={{width:"100%",borderCollapse:"collapse",fontSize:10}}>
                <thead>
                  <tr style={{background:"#1C1917",color:"white"}}>
                    <th style={{padding:"6px 8px",textAlign:"left"}}>Prêt</th>
                    <th style={{padding:"6px 8px",textAlign:"right"}}>Montant</th>
                    <th style={{padding:"6px 8px",textAlign:"right"}}>Durée</th>
                    <th style={{padding:"6px 8px",textAlign:"right"}}>Taux</th>
                  </tr>
                </thead>
                <tbody>
                  {bien.prets.filter(p=>parseNum(p.montant_emprunt)>0).map((p,i)=>(
                    <tr key={i} style={{background:i%2===0?"#F9F8F6":"white"}}>
                      <td style={{padding:"5px 8px",fontWeight:600}}>{p.label||`Prêt ${i+1}`}</td>
                      <td style={{padding:"5px 8px",textAlign:"right"}}>{fmt.eur(parseNum(p.montant_emprunt))}</td>
                      <td style={{padding:"5px 8px",textAlign:"right"}}>{p.duree_emprunt} ans</td>
                      <td style={{padding:"5px 8px",textAlign:"right"}}>{p.taux_emprunt} %</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* ── PAGE 3 — PERFORMANCE ANNUELLE ────────────────────────────────── */}
        {exploit.length>0&&(
          <div className="print-page-break">
            <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.1em",color:"#FF1949",textTransform:"uppercase",marginBottom:16}}>02 · Performance annuelle</div>
            <table style={{width:"100%",borderCollapse:"collapse",fontSize:10.5}}>
              <thead>
                <tr style={{background:"#1C1917",color:"white"}}>
                  <th style={{padding:"6px 6px",textAlign:"left"}}>Année</th>
                  <th style={{padding:"6px 6px",textAlign:"right"}}>Produits</th>
                  <th style={{padding:"6px 6px",textAlign:"right"}}>Charges</th>
                  <th style={{padding:"6px 6px",textAlign:"right"}}>EBE</th>
                  <th style={{padding:"6px 6px",textAlign:"right"}}>Amort.</th>
                  <th style={{padding:"6px 6px",textAlign:"right"}}>Intérêts</th>
                  <th style={{padding:"6px 6px",textAlign:"right"}}>RCAI</th>
                  <th style={{padding:"6px 6px",textAlign:"right"}}>IS</th>
                  <th style={{padding:"6px 6px",textAlign:"right"}}>Rés. net</th>
                  <th style={{padding:"6px 6px",textAlign:"right"}}>CAF</th>
                </tr>
              </thead>
              <tbody>
                {exploit.map((r,i)=>(
                  <tr key={r.annee} style={{background:i%2===0?"#F9F8F6":"white"}}>
                    <td style={{padding:"5px 6px",fontWeight:600}}>An.{r.annee} · {anneeExp+(r.annee-1)}</td>
                    <td style={{padding:"5px 6px",textAlign:"right"}}>{fmt.eur(r.produits)}</td>
                    <td style={{padding:"5px 6px",textAlign:"right",color:"#DC2626"}}>{fmt.eur(r.charges_exploit)}</td>
                    <td style={{padding:"5px 6px",textAlign:"right",fontWeight:600,color:r.ebe>=0?"#16A34A":"#DC2626"}}>{fmt.eur(r.ebe)}</td>
                    <td style={{padding:"5px 6px",textAlign:"right",color:"#5C5A57"}}>{fmt.eur(r.dotation_amort)}</td>
                    <td style={{padding:"5px 6px",textAlign:"right",color:"#DC2626"}}>{fmt.eur(r.interets)}</td>
                    <td style={{padding:"5px 6px",textAlign:"right",fontWeight:600,color:r.rcai>=0?"#16A34A":"#DC2626"}}>{fmt.eur(r.rcai)}</td>
                    <td style={{padding:"5px 6px",textAlign:"right",color:"#DC2626"}}>{fmt.eur(r.is)}</td>
                    <td style={{padding:"5px 6px",textAlign:"right",fontWeight:600,color:r.resultat_net>=0?"#16A34A":"#DC2626"}}>{fmt.eur(r.resultat_net)}</td>
                    <td style={{padding:"5px 6px",textAlign:"right",fontWeight:700,color:r.caf>=0?"#16A34A":"#DC2626"}}>{fmt.eur(r.caf)}</td>
                  </tr>
                ))}
                <tr style={{background:"#1C1917",color:"white",fontWeight:700}}>
                  <td style={{padding:"6px 6px"}}>TOTAL</td>
                  <td style={{padding:"6px 6px",textAlign:"right"}}>{fmt.eur(exploit.reduce((s,r)=>s+r.produits,0))}</td>
                  <td style={{padding:"6px 6px",textAlign:"right"}}>{fmt.eur(exploit.reduce((s,r)=>s+r.charges_exploit,0))}</td>
                  <td style={{padding:"6px 6px",textAlign:"right"}}>{fmt.eur(exploit.reduce((s,r)=>s+r.ebe,0))}</td>
                  <td style={{padding:"6px 6px",textAlign:"right"}}>{fmt.eur(exploit.reduce((s,r)=>s+r.dotation_amort,0))}</td>
                  <td style={{padding:"6px 6px",textAlign:"right"}}>{fmt.eur(exploit.reduce((s,r)=>s+r.interets,0))}</td>
                  <td style={{padding:"6px 6px",textAlign:"right"}}>{fmt.eur(exploit.reduce((s,r)=>s+r.rcai,0))}</td>
                  <td style={{padding:"6px 6px",textAlign:"right"}}>{fmt.eur(exploit.reduce((s,r)=>s+r.is,0))}</td>
                  <td style={{padding:"6px 6px",textAlign:"right"}}>{fmt.eur(exploit.reduce((s,r)=>s+r.resultat_net,0))}</td>
                  <td style={{padding:"6px 6px",textAlign:"right"}}>{fmt.eur(last?.cafCumul||0)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* ── PAGE 4 — INDICATEURS FINANCIERS ──────────────────────────────── */}
        {last&&(
          <div className="print-page-break">
            <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.1em",color:"#FF1949",textTransform:"uppercase",marginBottom:16}}>03 · Indicateurs financiers</div>

            <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"repeat(4,1fr)",gap:10,marginBottom:24}}>
              {[
                {l:"Rendement brut",      v:last.rendement_brut>0?fmt.pct(last.rendement_brut):"—",    c:last.rendement_brut>0.06?"#16A34A":last.rendement_brut>0.04?"#D97706":"#DC2626"},
                {l:"Rendement net (EBE)", v:last.rendement_net>0?fmt.pct(last.rendement_net):"—",       c:last.rendement_net>0.05?"#16A34A":last.rendement_net>0.03?"#D97706":"#DC2626"},
                {l:"CAF cumulée",         v:fmt.eur(last.cafCumul),                                     c:last.cafCumul>=0?"#16A34A":"#DC2626"},
                {l:"FTDi cumulé",         v:fmt.eur(last.ftdiCumul),                                    c:last.ftdiCumul>=0?"#16A34A":"#DC2626"},
                {l:"DSCR dernière année", v:last.dscr!=null?last.dscr.toFixed(2)+"x":"—",              c:last.dscr>=1?"#16A34A":last.dscr>=0.6?"#D97706":"#DC2626"},
                {l:"VAN",                 v:last.van!=null?fmt.eur(last.van):"—",                      c:last.van>=0?"#16A34A":"#DC2626"},
                {l:"TRI flux seuls",      v:last.tri!=null?fmt.pct(last.tri,1):"—",                     c:last.tri>=0.08?"#16A34A":last.tri>=0.04?"#D97706":"#DC2626"},
                {l:"TRI avec revente",    v:last.tri_avec_revente!=null?fmt.pct(last.tri_avec_revente,1):"—", c:last.tri_avec_revente>=0.08?"#16A34A":last.tri_avec_revente>=0.04?"#D97706":"#DC2626"},
              ].map(({l,v,c:col})=>(
                <div key={l} style={{border:"1px solid #E8E5E0",borderRadius:3,padding:"10px 12px",borderTop:`3px solid ${col}`}}>
                  <div style={{fontSize:10,color:"#5C5A57",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:4}}>{l}</div>
                  <div style={{fontSize:14,fontWeight:700,color:col}}>{v}</div>
                </div>
              ))}
            </div>

            <div style={{background:"#EFF6FF",border:"1px solid #BFDBFE",borderRadius:4,padding:"12px 16px",fontSize:10,color:"#1E40AF",lineHeight:1.6}}>
              <strong>Note méthodologique :</strong> le TRI avec revente intègre l&apos;impôt sur les sociétés (25%) appliqué à la plus-value de cession en SCI à l&apos;IS — c&apos;est l&apos;indicateur le plus représentatif de la rentabilité réelle de l&apos;opération à terme. VAN calculée au taux d&apos;actualisation de {parseNum(hypotheses.taux_actualisation)} %.
            </div>
          </div>
        )}

        <div style={{marginTop:24,paddingTop:12,borderTop:"1px solid #E8E5E0",fontSize:10,color:"#9A9691",display:"flex",justifyContent:"space-between"}}>
          <span>Document généré par Return v{APP_VERSION} — YourStone Academy</span>
          <span>Régime fiscal : SCI à l&apos;IS · Données réelles (analyse rétrospective)</span>
        </div>
      </div>

      {/* Modal UI */}
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="sl-modal-pdf-titre"
        style={{background:C.blanc,borderRadius:6,width:isMobile?"calc(100vw - 32px)":480,maxWidth:480,padding:isMobile?20:32,boxShadow:"0 20px 60px rgba(0,0,0,0.25)"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
          <div>
            <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.1em",textTransform:"uppercase",color:C.rose,marginBottom:4}}>EXPORT</div>
            <div id="sl-modal-pdf-titre" style={{fontSize:17,fontWeight:700,color:C.noir}}>Rapport PDF</div>
          </div>
          <IBtn aria-label="Fermer" onClick={onClose} style={{fontSize:18,color:C.gris}}>✕</IBtn>
        </div>

        <div style={{background:C.fond,borderRadius:4,padding:"16px 20px",marginBottom:20}}>
          <div style={{fontSize:13,fontWeight:600,color:C.noir,marginBottom:8}}>{bien.nom||"Bien sans nom"}</div>
          <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"1fr 1fr",gap:8}}>
            {[
              {l:"Années saisies",   v:`${anneesSaisies.length} année${anneesSaisies.length>1?"s":""}`},
              {l:"Type",             v:`${bien.type_bien}${bien.surface?` · ${bien.surface} m²`:""}`},
              {l:"Acquisition",      v:bien.annee_achat||"—"},
              {l:"Exploitation",     v:bien.annee_exploitation||"—"},
            ].map(({l,v})=>(
              <div key={l}>
                <div style={{fontSize:10,color:C.gris,textTransform:"uppercase",letterSpacing:"0.06em"}}>{l}</div>
                <div style={{fontSize:12,fontWeight:600,color:C.noir,marginTop:1}}>{v}</div>
              </div>
            ))}
          </div>
        </div>

        <div style={{fontSize:12,color:C.gris,marginBottom:20,lineHeight:1.6}}>
          Rapport structuré en 4 pages : couverture avec KPIs clés, acquisition &amp; financement, performance annuelle détaillée, indicateurs financiers complets (VAN, TRI). Directement transmissible à votre comptable ou notaire.
        </div>

        <div style={{display:"flex",gap:10}}>
          <BtnSecondary onClick={onClose} style={{flex:1,padding:"10px"}}>
            Annuler
          </BtnSecondary>
          <BtnPrimary onClick={handlePrint} disabled={printing} style={{flex:2,padding:"10px"}}>
            {printing?"Préparation...":"Imprimer / Enregistrer en PDF"}
          </BtnPrimary>
        </div>
      </div>
    </div>
  );
}


// ─── VUE COMPARAISON MULTI-BIENS ─────────────────────────────────────────────
function VueComparaison({biens, hypotheses_default, onClose, onOpenBien}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const [selected, setSelected] = useState(biens.map(b=>b.id));

  const filtered = biens.filter(b=>selected.includes(b.id));
  const data = filtered.map(entry=>{
    // Sprint 20 : une étude bloquée (IS invalide) reste dans la comparaison, signalée « Calcul impossible », sans chiffres.
    const calc = etatCalculEntree(entry);
    if (calc.etat === ETAT_CALCUL.BLOQUE) return { entry, last:undefined, exploit:[], calc };
    const res = computeAllYears(entry.bien, entry.annees||{}, entry.hypotheses||hypotheses_default);
    const exploit = res.filter(r=>r.annee>0);
    const last = exploit[exploit.length-1];
    return { entry, last, exploit, calc };
  });

  const COLS = [
    {l:"Rendement brut",       fn:d=>d.last?.rendement_brut>0?fmt.pct(d.last.rendement_brut):"—",         c:d=>d.last?.rendement_brut>0.06?C.vert:d.last?.rendement_brut>0.04?C.or:C.rose},
    {l:"Rendement net",        fn:d=>d.last?.rendement_net>0?fmt.pct(d.last.rendement_net):"—",            c:d=>d.last?.rendement_net>0.05?C.vert:d.last?.rendement_net>0.03?C.or:C.rose},
    {l:"EBE (der. an.)",       fn:d=>d.last?fmt.eur(d.last.ebe):"—",                                      c:d=>d.last?.ebe>=0?C.vert:C.rose},
    {l:"CAF (der. an.)",       fn:d=>d.last?fmt.eur(d.last.caf):"—",                                      c:d=>d.last?.caf>=0?C.vert:C.rose},
    {l:"CAF cumulée",          fn:d=>d.last?fmt.eur(d.last.cafCumul):"—",                                 c:d=>d.last?.cafCumul>=0?C.vert:C.rose},
    {l:"DSCR",                 fn:d=>d.last?.dscr!=null?d.last.dscr.toFixed(2)+"x":"—",                  c:d=>d.last?.dscr>=1?C.vert:d.last?.dscr>=0.6?C.or:C.rose},
    {l:"VAN",                  fn:d=>d.last?.van!=null?fmt.eur(d.last.van):"—",                           c:d=>d.last?.van>=0?C.vert:C.rose},
    // TRI — indicateurs patrimoniaux clés
    {l:"TRI avec revente ✦",   fn:d=>d.last?.tri_avec_revente!=null?fmt.pct(d.last.tri_avec_revente,1):"—",
                               c:d=>d.last?.tri_avec_revente>=0.08?C.vert:d.last?.tri_avec_revente>=0.04?C.or:d.last?.tri_avec_revente!=null?C.rose:C.gris,
                               note:"IS plus-value 25% inclus"},
    {l:"TRI flux seuls",       fn:d=>d.last?.tri!=null?fmt.pct(d.last.tri,1):"—",
                               c:d=>d.last?.tri>=0.08?C.vert:d.last?.tri>=0.04?C.or:d.last?.tri!=null?C.rose:C.gris},
    {l:"Années saisies",       fn:d=>Object.keys(d.entry.annees||{}).length.toString(),                   c:()=>C.gris},
  ];

  // Accessibilité (backlog IA — ia-seed-1)
  const panelRef = useRef(null);
  useFocusTrap(panelRef, true, onClose);

  return(
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.55)",zIndex:1000,display:"flex",flexDirection:"column",fontFamily:"'Poppins',sans-serif"}}>
      <div style={{flex:1,overflowY:"auto",padding:24}}>
        <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="sl-modal-comparaison-titre"
          style={{background:C.blanc,borderRadius:6,maxWidth:1100,margin:"0 auto",boxShadow:"0 20px 60px rgba(0,0,0,0.25)"}}>
          {/* Header */}
          <div style={{padding:"20px 28px",borderBottom:`1px solid ${C.border}`,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div>
              <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.1em",textTransform:"uppercase",color:C.rose,marginBottom:4}}>ANALYSE COMPARATIVE</div>
              <div id="sl-modal-comparaison-titre" style={{fontSize:18,fontWeight:700,color:C.noir}}>Comparaison du portefeuille</div>
            </div>
            <button type="button" aria-label="Fermer" onClick={onClose} style={{background:"transparent",border:"none",fontSize:18,cursor:"pointer",color:C.gris}}>✕</button>
          </div>

          {/* Sélection des biens */}
          <div style={{padding:"16px 28px",borderBottom:`1px solid ${C.border}`,display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
            <span style={{fontSize:11,color:C.gris,fontWeight:600,marginRight:4}}>Comparer :</span>
            {biens.map(b=>{
              const sel = selected.includes(b.id);
              return(
                <button type="button" key={b.id} onClick={()=>setSelected(prev=>sel?prev.filter(id=>id!==b.id):[...prev,b.id])}
                  style={{padding:"4px 12px",borderRadius:20,fontSize:11,fontWeight:600,cursor:"pointer",fontFamily:"'Poppins',sans-serif",
                    background:sel?C.noir:"transparent",color:sel?C.blanc:C.gris,
                    border:`1px solid ${sel?C.noir:C.border}`,transition:"all 0.15s"}}>
                  {b.bien.nom||`Bien ${b.id.slice(-4)}`}
                </button>
              );
            })}
          </div>

          {/* Tableau comparatif */}
          <div style={{padding:"20px 28px",overflowX:"auto"}}>
            {data.length===0?(
              <div style={{textAlign:"center",padding:"32px",color:C.gris}}>Sélectionnez au moins un bien pour comparer.</div>
            ):(
              <table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}>
                <thead>
                  <tr style={{background:C.noir}}>
                    <th style={{...S.th,minWidth:160}}>Indicateur</th>
                    {data.map(({entry})=>(
                      <th key={entry.id} style={{...S.thRight,minWidth:130}}>
                        <div style={{fontWeight:700}}>{entry.bien.nom||"—"}</div>
                        <div style={{fontSize:10,fontWeight:400,opacity:0.7,marginTop:2}}>
                          {entry.bien.type_bien}{entry.bien.surface?` · ${entry.bien.surface}m²`:""}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr data-testid="compare-etat-calcul" style={{background:C.blanc}}>
                    <td style={{...S.tdLabel,paddingLeft:14}}>{tl("compare.etat_calcul")}</td>
                    {data.map((d,j)=>d.calc.etat===ETAT_CALCUL.BLOQUE?(
                      <td key={j} data-testid="compare-bloque" style={{...S.tdRight,color:C.rose,fontWeight:600,fontSize:12}}>
                        ⛔ {tl("calculBloque.badge")}
                        <div style={{fontWeight:400,fontSize:11,marginTop:2}}>{tl("calculBloque.badge_detail")} ({d.calc.erreurs.map(x=>`${tl("compare.annee")} ${x.annee} : « ${String(x.brut)} »`).join(", ")})</div>
                        {onOpenBien&&<button type="button" data-testid="compare-ouvrir-etude" onClick={()=>onOpenBien(d.entry.id)} style={{marginTop:6,padding:"3px 10px",fontSize:11,fontWeight:600,border:`1px solid ${C.rose}`,background:"white",color:C.rose,borderRadius:4,cursor:"pointer",fontFamily:"'Poppins',sans-serif"}}>{tl("compare.ouvrir_etude")}</button>}
                      </td>
                    ):(
                      <td key={j} style={{...S.tdRight,color:C.vert,fontSize:12}}>{tl("compare.calcule")}</td>
                    ))}
                  </tr>
                  {COLS.map((col,i)=>(
                    <tr key={col.l} style={{background:i%2===0?C.fond:C.blanc}}>
                      <td style={{...S.tdLabel,paddingLeft:14}}>
                        {col.l}
                        {col.note&&<div style={{fontSize:10,color:C.gris,fontStyle:"italic",marginTop:1}}>{col.note}</div>}
                      </td>
                      {data.map((d,j)=>{
                        const bloqueD = d.calc?.etat===ETAT_CALCUL.BLOQUE;
                        const val = bloqueD ? tl("compare.indisponible") : col.fn(d);
                        const color = bloqueD ? C.gris : col.c(d);
                        // Trouver meilleure valeur numérique
                        const nums = data.filter(x=>x.calc?.etat!==ETAT_CALCUL.BLOQUE).map(x=>parseFloat(col.fn(x))).filter(n=>!isNaN(n));
                        const isBest = nums.length>1 && parseFloat(val)===Math.max(...nums) && !isNaN(parseFloat(val));
                        return(
                          <td key={j} style={{...S.tdRight,color,fontWeight:isBest?700:500,position:"relative"}}>
                            {val}
                            {isBest&&nums.length>1&&<span style={{fontSize:10,color:C.vert,marginLeft:4}}>✦</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div style={{fontSize:11,color:C.gris,marginTop:12}}>
              ✦ Meilleure valeur du portefeuille pour cet indicateur.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}


// ─── DÉTAIL COMPTABLE DE L'ONGLET PLUS-VALUE ─────────────────────────────────
// Sprint 35 — second niveau de lecture de Plus-value (comme Performance et Flux de trésorerie) : MÊMES 10 lignes, dans le MÊME ordre, que le tableau
// « Évolution de la valeur patrimoniale » de la Synthèse, alimentées par les MÊMES données (`results` du moteur + `tableaux` = calculerTableauxPlusValue ;
// valeurs lues par ui/plusValueLignes.js, aucune formule). Présentation dense identique à celle des Détails comptables de Performance / Flux (mêmes styles,
// libellés sans symbole « € » + unité annoncée au-dessus, colonne des libellés fixe, An.0 distinct, repli par défilement horizontal).
// Objectif Sprint 35 : An.0 … An.19 (jusqu'à 20 colonnes) SANS défilement horizontal sur un écran desktop. Méthode : trois paliers de densité, essayés dans l'ordre
// jusqu'à ce que le tableau tienne dans la largeur RÉELLEMENT disponible (mesurée : scrollWidth ≤ clientWidth) ; le palier 0 est la densité standard de Performance/Flux.
// Si même le palier le plus dense ne tient pas (écran étroit, montants très grands), le défilement horizontal existant prend le relais — jamais de troncature.
const DENSITES_DETAIL_PV = [
  {fs:12,   fsH:10.5, padx:5, lw:200},   // palier 0 : densité standard des Détails comptables existants
  {fs:11,   fsH:10,   padx:3, lw:168},
  {fs:10.5, fsH:9.5,  padx:2, lw:150},
];
// Sprint 38 : taux du barème de revente affiché tel que configuré (0 reste « 0 % »).
const fmtTauxRevente = (p)=>`${Number.isFinite(p)?Number((Math.round(p*100)/100).toFixed(2)):0} %`;
function DetailPatrimonial({results, tableaux, tousAnnees, prixAchat, refPrixAchat, vncParAnnee, baseTaxableParAnnee, tauxParAnnee, bareme}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const isMobile = useIsMobile();
  const wrapRef = useRef(null);
  const suivi = useRef("");
  const [palier, setPalier] = useState(0);
  const [largeur, setLargeur] = useState(0);
  useLayoutEffect(()=>{
    const el = wrapRef.current;
    if(!el) return undefined;
    setLargeur(Math.round(el.clientWidth));
    if(typeof ResizeObserver==="undefined") return undefined;
    const ro = new ResizeObserver((entries)=>{ for(const e of entries) setLargeur(Math.round(e.contentRect.width)); });
    ro.observe(el);
    return ()=>ro.disconnect();
  },[]);

  const capInit = results.find(r=>r.annee===0)?.crd||0;
  // Sprint 36 : cumul de repli (Rétrospectif : dotations observées An.1…An.n) quand la ligne du moteur ne porte pas `amort_cumules` (Projection).
  let cumulRepli = 0;
  const parAnnee = tousAnnees.map(r=>{
    if(r.annee>0) cumulRepli += parseNum(r.dotation_amort)||0;
    return valeursLignesPatrimoine(r, tableaux.find(x=>x.annee===r.annee), {prixAchat, refPrixAchat, capInit, cumulAmort:cumulRepli, vnc:vncParAnnee?vncParAnnee.get(r.annee):undefined,
      baseTaxable:baseTaxableParAnnee?baseTaxableParAnnee.get(r.annee):undefined, tauxApplicable:tauxParAnnee?tauxParAnnee.get(r.annee):undefined});
  });
  const tiret = <span style={{color:C.border}}>—</span>;
  const signe = (v)=>(v>=0?"+":"")+eurSansSymbole(v);
  // Une ligne = id (ui/plusValueLignes.js) + présentation : libellé, type (label | sub | total), texte et couleur de la cellule. Mêmes règles que la Synthèse.
  const DEF = {
    "vv":          {kind:"label", label:tl("pv.kpi_valeur_venale"),                            txt:v=>eurSansSymbole(v), col:()=>C.or, w:600},
    "prix":        {kind:"sub",   label:tl("pv.row_ref_prix_achat"),                          txt:v=>eurSansSymbole(v), col:()=>C.gris},
    "pv-annuelle": {kind:"sub",   label:tl("pv.pv_latente_annuelle"),                         txt:signe, col:v=>v>0?C.vert:v<0?C.rose:C.gris, w:500},
    "pv-cumulee":  {kind:"total", label:<Terme id="plus_value_latente">{tl("pv.pv_latente_cumulee")}</Terme>, txt:signe, col:v=>v>0?C.vert:v<0?C.rose:C.gris, w:700},
    "reval":       {kind:"sub",   label:tl("pv.row_reval_cumulee"),                           txt:v=>fmt.pct(v,1), col:()=>C.gris},
    "crd":         {kind:"label", label:<Terme id="crd">{tl("flux.term_crd")}</Terme>,       txt:v=>eurSansSymbole(v), col:v=>v>0?C.brun:C.vert, w:500},
    "capital":     {kind:"sub",   label:tl("pv.row_capital_rembourse_cumule"),                txt:v=>eurSansSymbole(v), col:()=>C.bleu},
    "vnr":         {kind:"total", label:<Terme id="vnr">{tl("pv.term_vnr")}</Terme>,         txt:v=>eurSansSymbole(v), col:v=>v>=0?C.vert:C.rose, w:700},
    "impot":       {kind:"sub",   label:tl("pv.t1_row_impot"),                                txt:v=>eurSansSymbole(v), col:()=>C.gris},
    "enp":         {kind:"total", label:tl("pv.row_enp"),                                     txt:v=>eurSansSymbole(v), col:v=>v>=0?C.vert:C.rose, w:700},
    // Sprint 36 : lignes informatives insérées après la VNR (Détail uniquement)
    "dotation":     {kind:"sub", label:tl("compta.label_dotation"),                              txt:v=>eurSansSymbole(v), col:()=>C.gris},
    "amort-cumule": {kind:"sub", label:tl("pv.row_amort_cumules"),                              txt:v=>eurSansSymbole(v), col:()=>C.gris},
    // Sprint 37 (règle FAI depuis le Sprint 44) : VNC = prix d'achat (FAI) − amortissements cumulés (valeur lue, aucun calcul ici)
    "vnc":          {kind:"sub", label:<Terme id="vnc">{tl("pv.row_vnc")}</Terme>,                 txt:v=>eurSansSymbole(v), col:()=>C.gris, w:600},
    // Sprint 38 : base taxable (valeur vénale − VNC) et taux du barème réellement appliqués (valeurs lues, aucun calcul ici)
    "base-taxable":    {kind:"sub", label:tl("pv.row_base_taxable"),    txt:v=>eurSansSymbole(v), col:()=>C.gris},
    "taux-applicable": {kind:"sub", label:tl("pv.row_taux_applicable"), txt:v=>fmtTauxRevente(v.taux)+(v.haut!=null?" / "+fmtTauxRevente(v.haut):""), col:()=>C.gris},
  };
  // Signature des données affichées (nombre de colonnes + texte le plus long) : un changement de données ou de largeur relance la recherche du palier.
  const sig = tousAnnees.length+":"+parAnnee.reduce((m,o)=>Math.max(m,...LIGNES_DETAIL_PATRIMOINE.map(id=>o[id]==null?0:DEF[id].txt(o[id]).length)),0);
  const compact = !isMobile && largeur>=700;   // mobile / tablette : densité standard + défilement horizontal (comportement responsive existant des Détails comptables)
  useLayoutEffect(()=>{
    const el = wrapRef.current;
    if(!el) return;
    if(!compact){ if(palier!==0) setPalier(0); return; }
    const cle = `${largeur}|${sig}`;
    if(suivi.current!==cle){ suivi.current=cle; if(palier!==0){ setPalier(0); return; } }
    if(el.scrollWidth>el.clientWidth+1 && palier<DENSITES_DETAIL_PV.length-1) setPalier(palier+1);
  },[palier,largeur,sig,compact]);

  const D = DENSITES_DETAIL_PV[compact?palier:0];
  const PADX = isMobile ? 8 : D.padx;
  const LW = isMobile ? 112 : D.lw;
  const BG_ZEBRA = "#F6F4F1", BG_AN0 = "#FBF1F3", BG_AN0_TOT = "#F2E8EA";
  const dTh = (extra={}) => ({...S.thRight, padding:`8px ${PADX}px`, fontSize:D.fsH, letterSpacing:"0.02em", whiteSpace:"nowrap", lineHeight:1.25, ...extra});
  const dThLabel = {...S.th, padding:`8px ${PADX+4}px`, position:"sticky", left:0, zIndex:3, background:C.noir, letterSpacing:"0.04em", whiteSpace:"nowrap", width:LW, minWidth:LW, maxWidth:LW, fontSize:D.fsH};
  const dTd = (base, extra={}) => ({...base, padding:`6px ${PADX}px`, fontSize:D.fs, fontVariantNumeric:"tabular-nums", whiteSpace:"nowrap", ...extra});
  const dLabel = (base, bg, extra={}) => ({...base, padding:`6px ${PADX+4}px`, fontSize:D.fs, position:"sticky", left:0, zIndex:1, background:bg, whiteSpace:"normal", lineHeight:1.3, width:LW, minWidth:LW, maxWidth:LW, boxShadow:"1px 0 0 "+C.border, ...extra});
  return(
    <div style={S.section} data-testid="pv-detail">
      <SectionTitle color={C.or}>{tl("pv.section_evolution")}</SectionTitle>
      <div data-testid="pv-detail-unite" style={{fontSize:11,color:C.gris,margin:"-4px 0 8px"}}>{tl("perf.table_unit")}</div>
      <div ref={wrapRef} data-testid="pv-detail-wrap" style={{overflowX:"auto"}}>
        <table data-testid="pv-detail-table" data-densite={compact?palier:0} style={{...S.table,fontSize:D.fs}}>
          <thead style={S.thead}>
            <tr>
              <th style={dThLabel}>{tl("compta.th_ligne")}</th>
              {tousAnnees.map(r=>(
                <th key={r.annee} style={dTh(r.annee===0?{background:"#2a1c1e",borderLeft:`2px solid ${C.rose}66`,borderRight:`1px solid ${C.rose}33`}:{})}>An.{r.annee}<br/><span style={{fontWeight:400,fontSize:D.fsH-0.5,opacity:0.7}}>{r.anneeCivile}</span></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {LIGNES_DETAIL_PATRIMOINE.map((id,i)=>{
              const d = DEF[id];
              const total = d.kind==="total", sub = d.kind==="sub";
              const baseLabel = total?S.tdTotal:sub?S.tdSub:S.tdLabel;
              const baseRight = total?S.tdTotalRight:sub?S.tdSubRight:S.tdRight;
              const bg = total ? C.fond : (i%2===0 ? BG_ZEBRA : C.blanc);
              return(
                <tr key={id} data-testid={`pv-detail-row-${id}`} style={{background:bg}}>
                  <td style={dLabel(baseLabel,bg,sub?{paddingLeft:PADX+14}:{})}>{d.label}</td>
                  {tousAnnees.map((r,k)=>{
                    const v = parAnnee[k][id];
                    return <td key={r.annee} data-annee={r.annee} style={dTd(baseRight,{
                      ...(r.annee===0?{background:total?BG_AN0_TOT:BG_AN0}:{}),
                      color:v==null?C.border:d.col(v),
                      fontWeight:d.w!==undefined?d.w:(total?700:500),
                    })}>{v==null?tiret:d.txt(v)}</td>;
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {bareme&&(<div data-testid="pv-detail-note-bareme" style={{fontSize:11,color:C.gris,marginTop:8}}>{tl("pv.note_bareme_revente")} {fmtTauxRevente(bareme.taux*100)} {tl("pv.note_bareme_jusqua")} {fmt.eur(bareme.seuil)}, {fmtTauxRevente(TAUX_IS_NORMAL*100)} {tl("pv.note_bareme_au_dela")}.</div>)}
      <div data-testid="pv-detail-note-enp" style={{...S.infoBox,borderLeftColor:C.vert,marginTop:12}}>
        {tl("pv.t1_info")} {tl("pv.enp_stock_note")}
      </div>
      <div data-testid="pv-detail-note-impot" style={{fontSize:11,color:C.gris,marginTop:8}}>{tl("pv.t1_note")}</div>
    </div>
  );
}

// ─── TABLEAU « ENRICHISSEMENT PATRIMONIAL NET » ────────────────────────────────
// Sprint 34 — DÉPLACÉ de l'onglet Plus-value vers l'onglet Synthèse (ex-« Tableau 2 »). Le balisage ci-dessous est le bloc d'origine :
// mêmes lignes, mêmes libellés (hors numérotation « Tableau 2 — » retirée), mêmes valeurs (`tableaux` = calculerTableauxPlusValue, aucune formule ici),
// mêmes data-testid (pv-tableau-2, pv-t2-…). Aucun sélecteur propre à ce tableau.
function TableauEnrichissementPatrimonial({tableaux, tousAnnees}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const thStyle = (r) => ({
    ...S.thRight,
    background: r.annee===0 ? "#2a1c1e" : undefined,
  });
  const tdY0 = { ...S.tdRight, background:`${C.rose}06` };
  return(
    <>
      {/* ── TABLEAU 2 — ENRICHISSEMENT PATRIMONIAL NET (reprend l'ENP du tableau 1, déduit l'apport à l'investissement) ── */}
      <div style={S.section} data-testid="pv-tableau-2">
        <SectionTitle color={C.vert}>{tl("pv.t2_title")}</SectionTitle>
        <div style={{...S.infoBox,borderLeftColor:C.vert,marginBottom:16}}>
          {tl("pv.t2_info")}
        </div>
        <div style={{overflowX:"auto"}}>
          <table style={S.table}>
            <thead style={S.thead}>
              <tr>
                <th style={{...S.th,minWidth:280}}>{tl("compta.th_ligne")}</th>
                {tousAnnees.map(r=>(
                  <th key={r.annee} style={thStyle(r)}>
                    An.{r.annee}
                    <br/><span style={{fontWeight:400,fontSize:10,opacity:0.7}}>{r.anneeCivile}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr style={{background:"#FAFAF9"}} data-testid="pv-t2-enp">
                <td style={S.tdLabel}>{tl("pv.t1_total")}</td>
                {tableaux.map(x=>(
                  <td key={x.annee} style={{...(x.annee===0?tdY0:S.tdRight),color:x.enp!=null?(x.enp>=0?C.vert:C.rose):C.border,fontWeight:600}}>
                    {x.enp!=null?fmt.eur(x.enp):"—"}
                  </td>
                ))}
              </tr>
              <tr data-testid="pv-t2-caf">
                <td style={S.tdSub}>{tl("pv.t2_row_caf")}</td>
                {tableaux.map(x=>(
                  <td key={x.annee} style={{...(x.annee===0?tdY0:S.tdSubRight),color:x.caf_cumul>=0?C.vert:C.rose,fontWeight:500}}>
                    {x.caf_cumul!=null?(x.caf_cumul>=0?"+":"")+fmt.eur(x.caf_cumul):"—"}
                  </td>
                ))}
              </tr>
              <tr data-testid="pv-t2-apport">
                <td style={S.tdSub}>{tl("pv.t2_row_apport")}</td>
                {tableaux.map(x=>(
                  <td key={x.annee} style={{...(x.annee===0?tdY0:S.tdSubRight),color:C.gris}}>
                    {x.apport_investissement?fmt.signed(-x.apport_investissement):"—"}
                  </td>
                ))}
              </tr>
              <tr data-testid="pv-t2-capital">
                <td style={S.tdSub}>{tl("pv.t2_row_capital")}</td>
                {tableaux.map(x=>(
                  <td key={x.annee} style={{...(x.annee===0?tdY0:S.tdSubRight),color:C.gris}}>
                    {x.capital_rembourse_cumul?fmt.signed(-x.capital_rembourse_cumul):"—"}
                  </td>
                ))}
              </tr>
              <tr style={{background:C.noir}} data-testid="pv-t2-epn">
                <td style={{...S.tdTotal,background:C.noir,color:C.blanc,fontWeight:700}}>{tl("pv.t2_total")}</td>
                {tableaux.map(x=>(
                  <td key={x.annee} style={{...S.tdTotalRight,background:C.noir,
                    color:x.epn!=null?(x.epn>=0?"#4ade80":"#f87171"):C.border,fontWeight:700}}>
                    {x.epn!=null?(x.epn>=0?"+":"")+fmt.eur(x.epn):"—"}
                  </td>
                ))}
              </tr>
              <tr data-testid="pv-t2-rendement">
                <td style={S.tdSub}>{tl("pv.t2_row_rendement")}</td>
                {tableaux.map(x=>(
                  <td key={x.annee} style={{...(x.annee===0?tdY0:S.tdSubRight),
                    color:x.rendement_apport!=null?(x.rendement_apport>=0?C.vert:C.rose):C.border,fontWeight:500}}>
                    {x.rendement_apport!=null?fmt.pct(x.rendement_apport,1):"—"}
                  </td>
                ))}
              </tr>
              {/* ── Sprint 33 — enrichissement ANNUEL généré (exploitation + revalorisation ; jamais de remboursement de capital) ── */}
              <tr data-testid="pv-t2-annuel-titre">
                <td colSpan={tableaux.length+1} style={{...S.tdLabel,background:C.fond,color:C.vert,fontSize:11,letterSpacing:0.6,textTransform:"uppercase",fontWeight:700}}>{tl("pv.t2_annuel_titre")}</td>
              </tr>
              <tr data-testid="pv-t2-annuel-exploitation">
                <td style={S.tdSub}>{tl("pv.t2_annuel_exploitation")}</td>
                {tableaux.map(x=>(
                  <td key={x.annee} style={{...(x.annee===0?tdY0:S.tdSubRight),color:x.enrich_exploitation>0?C.vert:x.enrich_exploitation<0?C.rose:C.gris,fontWeight:500}}>
                    {x.enrich_exploitation!=null?(x.enrich_exploitation>=0?"+":"")+fmt.eur(x.enrich_exploitation):"—"}
                  </td>
                ))}
              </tr>
              <tr data-testid="pv-t2-annuel-revalorisation">
                <td style={S.tdSub}>{tl("pv.t2_annuel_revalorisation")}</td>
                {tableaux.map(x=>(
                  <td key={x.annee} style={{...(x.annee===0?tdY0:S.tdSubRight),color:x.enrich_revalorisation>0?C.vert:x.enrich_revalorisation<0?C.rose:C.gris,fontWeight:500}}>
                    {x.enrich_revalorisation!=null?(x.enrich_revalorisation>=0?"+":"")+fmt.eur(x.enrich_revalorisation):"—"}
                  </td>
                ))}
              </tr>
              <tr style={{background:C.noir}} data-testid="pv-t2-annuel-total">
                <td style={{...S.tdTotal,background:C.noir,color:C.blanc,fontWeight:700}}>{tl("pv.t2_annuel_total")}</td>
                {tableaux.map(x=>(
                  <td key={x.annee} style={{...S.tdTotalRight,background:C.noir,
                    color:x.enrich_annuel_total!=null?(x.enrich_annuel_total>=0?"#4ade80":"#f87171"):C.border,fontWeight:700}}>
                    {x.enrich_annuel_total!=null?(x.enrich_annuel_total>=0?"+":"")+fmt.eur(x.enrich_annuel_total):"—"}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <div style={{fontSize:11,color:C.gris,marginTop:8}}>{tl("pv.t2_note")}</div>
        <div style={{fontSize:11,color:C.gris,marginTop:6}} data-testid="pv-t2-note-capital">{tl("pv.t2_note_capital")}</div>
      </div>
    </>
  );
}

// Sprint 37 — SOURCE UNIQUE des tableaux Plus-value fiscalisés (onglet Plus-value ET tableau EPN de l'onglet Synthèse) : VNC = prix d'achat (FAI) (Sprint 44 : mobilier non ajouté)
// − amortissements cumulés ; impôt de revente = barème IS de Régime fiscal appliqué à (valeur vénale − VNC), nul si ce résultat est ≤ 0
// (engine/impotRevente.js, lecture seule : aucun moteur de calcul, TRI compris, n'est modifié). Retourne { tableaux, vncParAnnee }.
function construireTableauxPlusValue(results, bien, isSimulation, hypotheses, simHypotheses){
  const apportInvest = apportInvestissement(bien, isSimulation);
  const origine      = valeurOrigineImmobilisee(bien);
  const cumul        = amortCumulesParAnnee(results);
  const bareme       = baremeISRevente(hypotheses, isSimulation?simHypotheses:null);
  const fisc         = (r)=>fiscaliteRevente(r, origine, cumul.get(r.annee), bareme);
  const vncParAnnee  = new Map((results||[]).filter(r=>r&&r.annee>=0).map(r=>[r.annee, fisc(r).vnc]));
  // Sprint 38 : base taxable (= résultat exceptionnel déjà calculé) et taux du barème appliqués à chaque année — lecture seule, aucune nouvelle règle.
  const baseTaxableParAnnee = new Map((results||[]).filter(r=>r&&r.annee>=0).map(r=>[r.annee, fisc(r).resultatExceptionnel]));
  const tauxParAnnee = new Map([...baseTaxableParAnnee].map(([a,b])=>[a, b===null?null:{taux:bareme.taux*100, haut:b>bareme.seuil?TAUX_IS_NORMAL*100:null}]));
  return { tableaux: calculerTableauxPlusValue(results, apportInvest, (r)=>fisc(r).impot), vncParAnnee, baseTaxableParAnnee, tauxParAnnee, bareme, origine };
}

// ─── ONGLET SYNTHÈSE (résultats) ──────────────────────────────────────────────
// Sprint 40 — refonte : UN SEUL tableau de 5 lignes (CAF cumulée, Plus-value latente cumulée, Enrichissement brut cumulé, Impôt lié à la revente,
// Enrichissement net généré). Onglet DISTINCT de « Synthèse IA » (id de navigation `synthese_resultats`).
//   • Valeurs LUES (aucune formule recréée) : mêmes lignes que Plus-value → Détail comptable (helper unique construireTableauxPlusValue) et `cafCumul` du moteur ;
//     seules les deux lignes de total sont des opérations simples (ui/syntheseEnrichissement.js).
//   • Horizon : dernière année de l'étude, identique pour les trois valeurs. Plus de sélecteur d'année, de graphique de point mort ni de KPI (Sprint 34 retiré ici).
// L'onglet n'a plus d'état local : useGraineExport / usePublierEtatExport restent appelés (registre de l'export HTML, règle de maintenance du Sprint 29).
function TabSyntheseResultats({results, bien, isSimulation, hypotheses, simHypotheses}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  useGraineExport("synthese_resultats");
  usePublierEtatExport("synthese_resultats",{});
  if(!results||results.length<=1) return(
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",height:"52vh",gap:14,textAlign:"center",padding:"0 40px"}}>
      <div style={{width:56,height:56,borderRadius:"50%",background:`${C.vert}12`,border:`2px dashed ${C.vert}`,display:"flex",alignItems:"center",justifyContent:"center"}}><IcSyntheseResultats size={24} color={`${C.vert}`}/></div>
      <div style={{fontSize:15,fontWeight:700,color:C.noir}}>{tl("sr.empty_title")}</div>
      <div style={{fontSize:13,color:C.gris,maxWidth:380,lineHeight:1.7}}>
        {tl("sr.empty_text_before")} <strong>{tl("guide.section.bien")}</strong>{tl("sr.empty_text_after")}
      </div>
    </div>
  );

  // Même source unique et même règle fiscale que l'onglet Plus-value : valeurs identiques entre les onglets.
  const { tableaux } = construireTableauxPlusValue(results, bien, isSimulation, hypotheses, simHypotheses);
  const syn = construireSyntheseEnrichissement(tableaux);
  const montant = (v)=> v==null ? "—" : fmt.eur(v);
  const signe   = (v)=> v==null ? C.border : v>0 ? C.vert : v<0 ? C.rose : C.gris;
  const tdBase  = {fontVariantNumeric:"tabular-nums"};
  return(
    <div data-testid="synthese-resultats">
      <div style={S.pageTitle}>{tl("sr.page_title")}</div>
      <div style={S.pageHeading}>{tl("sr.page_heading")}</div>
      <p style={S.pageSub}>{tl("sr.page_sub")}</p>
      {isSimulation&&<div style={{background:"#7C3AED10",border:"1px solid #7C3AED40",borderLeft:`3px solid #7C3AED`,borderRadius:"0 4px 4px 0",padding:"8px 14px",marginBottom:16,fontSize:11,color:"#7C3AED",fontWeight:600,display:"flex",alignItems:"center",gap:6}}><IcSimHyp size={12} color="#7C3AED"/> {tl("perf.sim_banner")}</div>}

      <div style={S.section} data-testid="synthese-enrichissement">
        {syn&&<div data-testid="synthese-horizon" style={{fontSize:12,color:C.gris,marginBottom:10}}>{tl("sr.horizon").replace("{annee}",syn.anneeCivile).replace("{n}",syn.annee)}</div>}
        <div style={{overflowX:"auto"}}>
          <table style={{...S.table,maxWidth:640}} data-testid="synthese-table" aria-label={tl("sr.table_aria")}>
            <thead style={S.thead}>
              <tr><th style={S.th}>{tl("sr.col_ligne")}</th><th style={S.thRight}>{tl("sr.col_montant")}</th></tr>
            </thead>
            <tbody>
              <tr data-testid="synthese-row-caf">
                <td style={S.tdLabel}>{tl("sr.row_caf")}</td>
                <td data-testid="synthese-val-caf" style={{...S.tdRight,...tdBase,color:signe(syn&&syn.cafCumulee)}}>{montant(syn&&syn.cafCumulee)}</td>
              </tr>
              <tr data-testid="synthese-row-pv">
                <td style={S.tdLabel}>{tl("sr.row_pv")}</td>
                <td data-testid="synthese-val-pv" style={{...S.tdRight,...tdBase,color:signe(syn&&syn.plusValueLatenteCumulee)}}>{montant(syn&&syn.plusValueLatenteCumulee)}</td>
              </tr>
              <tr data-testid="synthese-row-brut" style={{background:C.fond}}>
                <td style={S.tdTotal}>{tl("sr.row_brut")}</td>
                <td data-testid="synthese-val-brut" style={{...S.tdTotalRight,...tdBase,color:signe(syn&&syn.enrichissementBrut)}}>{montant(syn&&syn.enrichissementBrut)}</td>
              </tr>
              <tr data-testid="synthese-row-impot">
                <td style={S.tdLabel}>{tl("sr.row_impot")}</td>
                <td data-testid="synthese-val-impot" style={{...S.tdRight,...tdBase,color:C.gris}}>{montant(syn&&syn.impotRevente)}</td>
              </tr>
              <tr data-testid="synthese-row-net" style={{background:C.noir}}>
                <td style={{...S.tdTotal,background:C.noir,color:C.blanc,fontSize:15}}>{tl("sr.row_net")}</td>
                <td data-testid="synthese-val-net" style={{...S.tdTotalRight,...tdBase,background:C.noir,fontSize:16,color:syn&&syn.enrichissementNet!=null?(syn.enrichissementNet>=0?"#4ade80":"#f87171"):C.border}}>{montant(syn&&syn.enrichissementNet)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}


// ─── ONGLET PLUS-VALUE LATENTE ────────────────────────────────────────────────
function TabPlusValue({results, bien, isSimulation, hypotheses, simHypotheses}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const isMobile = useIsMobile();
  // Sprint 35 : deux niveaux de lecture (Synthèse par défaut / Détail comptable), comme Performance et Flux. État LOCAL d'affichage (aucune persistance),
  // publié pour l'export HTML (règle de maintenance du Sprint 29).
  const graineExport = useGraineExport("plusvalue");
  const [vue, setVue] = useState(graineExport?graineExport.vue:"synthese");
  // Sprint 37 : année analysée de la Synthèse (même mécanisme que Performance et Flux : An.1 à An.N, An.1 par défaut ; locale à l'écran, aucune persistance).
  const [anneeSel, setAnneeSel] = useState(graineExport?graineExport.anneeSel:null);
  usePublierEtatExport("plusvalue",{vue,anneeSel});
  if(!results||results.length<=1) return(
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",height:"52vh",gap:14,textAlign:"center",padding:"0 40px"}}>
      <div style={{width:56,height:56,borderRadius:"50%",background:`${C.vert}12`,border:`2px dashed ${C.vert}`,display:"flex",alignItems:"center",justifyContent:"center",}}><IcPlusValue size={24} color={`${C.vert}`}/></div>
      <div style={{fontSize:15,fontWeight:700,color:C.noir}}>{tl("pv.empty_title")}</div>
      <div style={{fontSize:13,color:C.gris,maxWidth:380,lineHeight:1.7}}>
        {tl("pv.empty_text_before")} <strong>{tl("guide.section.bien")}</strong> {tl("pv.empty_text_after")}
      </div>
    </div>
  );

  const tousAnnees = results.filter(r=>r.annee>=0);
  const exploit    = results.filter(r=>r.annee>0);
  const an0        = results.find(r=>r.annee===0);

  const prixAchat   = parseNum(bien.prix_achat);
  const coutTotal   = coutTotalAcquisition(bien);
  const tauxReval   = parseNum(bien.taux_revalorisation||2.5);

  // Sprint correctif Plus-value : référence unique « Apport à l'investissement – Financement du bien » (Bien & Financement, engine/apport.js),
  // jamais recalculée ici. Tableaux 1 et 2 : logique pure ui/plusValueTableaux.js (le tableau 2 reprend l'ENP du tableau 1).
  // Sprint 37 : tableaux fiscalisés (VNC, impôt de revente) — helper unique partagé avec le tableau EPN de l'onglet Synthèse.
  const { tableaux, vncParAnnee, baseTaxableParAnnee, tauxParAnnee, bareme, origine } = construireTableauxPlusValue(results, bien, isSimulation, hypotheses, simHypotheses);
  // Sprint 37 : année analysée (An.0 jamais proposée, repli sur An.1) ; les quatre KPI se lisent pour cette année.
  const anneeEff     = resoudreAnneeSelectionnee(results, anneeSel);
  const ligneSel     = anneeEff===null ? null : results.find(r=>r.annee===anneeEff);
  const ligneSelT    = anneeEff===null ? null : tableaux.find(x=>x.annee===anneeEff);
  const enrichissementSel = ligneSelT ? ligneSelT.epn : null;

  return(
    <div>
      <div style={S.pageTitle}>{tl("pv.page_title")}</div>
      <div style={S.pageHeading}>{tl("pv.page_heading")}</div>
      <p style={S.pageSub}>
        {tl("pv.page_sub_before")}
        {" "}{tl("pv.page_sub_after_prefix")} <strong>{tauxReval} % {tl("pv.page_sub_after_suffix")}</strong>
      </p>
      {isSimulation&&<div style={{background:"#7C3AED10",border:"1px solid #7C3AED40",borderLeft:`3px solid #7C3AED`,borderRadius:"0 4px 4px 0",padding:"8px 14px",marginBottom:16,fontSize:11,color:"#7C3AED",fontWeight:600,display:"flex",alignItems:"center",gap:6}}><IcSimHyp size={12} color="#7C3AED"/> {tl("perf.sim_banner")}</div>}
      {/* Contrôle segmenté interne (même composant visuel que Performance et Flux) : pas de nouvel onglet de navigation */}
      <div role="group" aria-label={tl("pv.view_group_label")} data-testid="pv-view-toggle"
        style={{display:"inline-flex",gap:2,padding:3,background:C.fond,border:`1px solid ${C.border}`,borderRadius:6,marginBottom:20,maxWidth:"100%"}}>
        {[["synthese",tl("perf.view_synthese")],["detail",tl("perf.view_detail")]].map(([id,label])=>(
          <button key={id} type="button" data-testid={`pv-view-${id}`} aria-pressed={vue===id} onClick={()=>setVue(id)}
            style={{minHeight:40,padding:"0 18px",border:"none",cursor:"pointer",fontFamily:"'Poppins','Segoe UI',Arial,sans-serif",fontSize:13,fontWeight:vue===id?700:500,
              background:vue===id?C.noir:"transparent",color:vue===id?C.blanc:C.brun,borderRadius:4,whiteSpace:"nowrap"}}>
            {label}
          </button>
        ))}
      </div>

      {vue==="synthese"&&(<div data-testid="pv-synthese">
      {exploit.length>0&&ligneSel&&(
        <>
        <div data-testid="pv-annee-bloc" style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:"6px 12px",marginBottom:14}}>
          <label htmlFor="pv-annee-select" style={{fontSize:12,fontWeight:700,color:C.noir}}>{tl("perf.select_annee")}</label>
          <select id="pv-annee-select" data-testid="pv-annee-select" value={anneeEff} onChange={e=>setAnneeSel(Number(e.target.value))}
            style={{minHeight:40,padding:"0 32px 0 12px",border:`1px solid ${C.border}`,borderRadius:6,background:C.blanc,color:C.noir,fontSize:13,fontWeight:600,fontFamily:"'Poppins','Segoe UI',Arial,sans-serif",cursor:"pointer",maxWidth:"100%"}}>
            {exploit.map(o=><option key={o.annee} value={o.annee}>{`${o.anneeCivile} — An.${o.annee}`}</option>)}
          </select>
          <span style={{fontSize:11.5,color:C.gris}}>{tl("perf.select_hint")}</span>
        </div>
        <div data-testid="pv-kpis" style={{...S.grid(4,isMobile),marginBottom:32}}>
          <KpiCard
            label={tl("pv.kpi_valeur_venale")}
            value={fmt.eur(ligneSel.valeur_venale)}
            color={C.or}
            sparkValues={exploit.map(r=>r.valeur_venale)}
            subLabel={`+${fmt.eur(ligneSel.valeur_venale-prixAchat)} ${tl("pv.kpi_valeur_venale_sub_prefix")}`}
          />
          <KpiCard
            label={tl("pv.pv_latente_cumulee")}
            value={fmt.eur(ligneSel.plus_value_latente)}
            color={ligneSel.plus_value_latente>=0?C.vert:C.rose}
            sparkValues={exploit.map(r=>r.plus_value_latente)}
            subLabel={tl("pv.kpi_pv_latente_sub")}
          />
          <KpiCard
            label={tl("pv.kpi_vnr")}
            value={fmt.eur(ligneSel.valeur_nette_revente)}
            color={ligneSel.valeur_nette_revente>=0?C.vert:C.rose}
            sparkValues={exploit.map(r=>r.valeur_nette_revente)}
            subLabel={tl("pv.kpi_vnr_sub")}
          />
          <KpiCard
            label={tl("pv.kpi_enrichissement")}
            value={enrichissementSel!=null?fmt.eur(enrichissementSel):"—"}
            color={enrichissementSel>=0?C.vert:C.rose}
            sparkValues={tableaux.filter(x=>x.annee>0).map(x=>x.epn)}
            subLabel={tl("pv.kpi_enrichissement_sub")}
          />
        </div>
        </>
      )}
      </div>)}

      {vue==="detail"&&(<DetailPatrimonial results={results} tableaux={tableaux} tousAnnees={tousAnnees} prixAchat={prixAchat} refPrixAchat={origine} vncParAnnee={vncParAnnee} baseTaxableParAnnee={baseTaxableParAnnee} tauxParAnnee={tauxParAnnee} bareme={bareme}/>)}

      {/* ── NOTE SUR LA FISCALITÉ PLUS-VALUE ─────────────────────────── */}
      <div style={{...S.infoBox,borderLeftColor:C.rose,display:"flex",alignItems:"flex-start",gap:6}}>
        <IcWarn aria-hidden="true" size={13} color={C.rose}/>
        <span><strong>{tl("pv.warn_title")}</strong> — {tl("pv.warn_text_before")} <em>{tl("pv.warn_valeur_nette_comptable")}</em>
        {" "}{tl("pv.warn_text_mid")} <strong>{tl("pv.warn_avant_impot")}</strong>.</span>
      </div>
    </div>
  );
}


// ─── ONGLET INDICATEURS FINANCIERS ───────────────────────────────────────────
function TabIndicateurs({results, bien, hypotheses, isSimulation}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const isMobile = useIsMobile();
  if(!results||results.length<=1) return(
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",height:"52vh",gap:14,textAlign:"center",padding:"0 40px"}}>
      <div style={{width:56,height:56,borderRadius:"50%",background:`${C.rose}12`,border:`2px dashed ${C.rose}`,display:"flex",alignItems:"center",justifyContent:"center",}}><IcIndicateurs size={24} color={`${C.rose}`}/></div>
      <div style={{fontSize:15,fontWeight:700,color:C.noir}}>{tl("ind.empty_title")}</div>
      <div style={{fontSize:13,color:C.gris,maxWidth:380,lineHeight:1.7}}>
        {tl("ind.empty_text_before")} <strong>{tl("guide.section.comptabilite")}</strong> {tl("ind.empty_text_after")}
      </div>
    </div>
  );

  const exploit   = results.filter(r=>r.annee>0);
  const last      = exploit[exploit.length-1];
  const tauxActu  = parseNum(hypotheses.taux_actualisation)/100;
  const coutTotal = coutTotalAcquisition(bien);
  const apport    = results.find(r=>r.annee===0)?.valeur_nette_revente||0;

  const thStyle = (r) => ({ ...S.thRight, minWidth:110 });

  // Couleurs seuils
  const cRend  = v => v>0.07?C.vert:v>0.04?C.or:C.rose;
  const cVAN   = v => v>0?C.vert:C.rose;
  const cTRI   = v => v>0.08?C.vert:v>0.04?C.or:C.rose;
  const cEl    = v => v>1.5?C.vert:v>1?C.or:C.rose;

  // Helper jauges visuelles inline
  const Gauge = ({value, max, color}) => {
    if(value==null||isNaN(value)) return null;
    const pct = Math.min(Math.abs(value)/max,1)*100;
    return(
      <div style={{width:60,height:5,background:C.border,borderRadius:3,display:"inline-block",marginLeft:8,verticalAlign:"middle"}}>
        <div style={{width:`${pct}%`,height:"100%",background:color,borderRadius:3,transition:"width 0.4s"}}/>
      </div>
    );
  };

  return(
    <div>
      <div style={S.pageTitle}>{tl("ind.page_title")}</div>
      <div style={S.pageHeading}>{tl("ind.page_heading")}</div>
      <p style={S.pageSub}>
        {tl("ind.page_sub_before")} <strong>{parseNum(hypotheses.taux_actualisation)} %</strong>.
      </p>
      {isSimulation&&<div style={{background:"#7C3AED10",border:"1px solid #7C3AED40",borderLeft:`3px solid #7C3AED`,borderRadius:"0 4px 4px 0",padding:"8px 14px",marginBottom:16,fontSize:11,color:"#7C3AED",fontWeight:600,display:"flex",alignItems:"center",gap:6}}><IcSimHyp size={12} color="#7C3AED"/> {tl("perf.sim_banner")}</div>}
      {exploit.length>0&&last&&(
        <div style={{...S.grid(4,isMobile),marginBottom:32}}>
          <KpiCard
            label="VAN"
            value={last.van!=null?fmt.eur(last.van):"—"}
            color={cVAN(last.van)}
            sparkValues={exploit.map(r=>r.van)}
            subLabel={`${tl("ind.kpi_van_sub_prefix")} ${parseNum(hypotheses.taux_actualisation)} %`}
          />
          <KpiCard
            label={tl("ind.kpi_tri_ftdi")}
            value={last.tri!=null?fmt.pct(last.tri,2):"—"}
            color={last.tri!=null?cTRI(last.tri):C.gris}
            sparkValues={exploit.filter(r=>r.tri!=null).map(r=>r.tri*100)}
            subLabel={tl("ind.kpi_tri_ftdi_sub")}
          />
          <KpiCard
            label={tl("ind.kpi_tri_revente")}
            value={last.tri_avec_revente!=null?fmt.pct(last.tri_avec_revente,2):"—"}
            color={last.tri_avec_revente!=null?cTRI(last.tri_avec_revente):C.gris}
            sparkValues={exploit.filter(r=>r.tri_avec_revente!=null).map(r=>r.tri_avec_revente*100)}
            subLabel={tl("ind.kpi_tri_revente_sub")}
          />
          <KpiCard
            label={tl("perf.rendement_brut")}
            value={last.rendement_brut>0?fmt.pct(last.rendement_brut,2):"—"}
            color={cRend(last.rendement_brut)}
            sparkValues={exploit.map(r=>r.rendement_brut*100)}
            subLabel={tl("ind.kpi_rendement_brut_sub")}
          />
          <KpiCard
            label={tl("ind.kpi_effet_levier")}
            value={last.effet_levier!=null?last.effet_levier.toFixed(2)+"x":"—"}
            color={last.effet_levier!=null?cEl(last.effet_levier):C.gris}
            sparkValues={exploit.filter(r=>r.effet_levier!=null).map(r=>r.effet_levier)}
            subLabel="Rf / Re"
          />
        </div>
      )}

      {/* ── SECTION 1 : VAN & TRI ────────────────────────────────────── */}
      <div style={S.section}>
        <SectionTitle color={C.rose}>{tl("ind.section_van_tri")}</SectionTitle>
        <div style={{...S.infoBox,borderLeftColor:C.rose,marginBottom:16}}>
          <strong>VAN</strong> {tl("ind.info_van_before")} {parseNum(hypotheses.taux_actualisation)} {tl("ind.info_van_after")}
          <br/><strong>{tl("ind.kpi_tri_ftdi")}</strong> : {tl("ind.info_tri_simple")}
          <br/><strong>{tl("ind.kpi_tri_revente")}</strong> : {tl("ind.info_tri_revente")}
        </div>
        <div style={{overflowX:"auto"}}>
          <table style={S.table}>
            <thead style={S.thead}>
              <tr>
                <th style={{...S.th,minWidth:260}}>{tl("perf.th_indicateur")}</th>
                {exploit.map(r=>(
                  <th key={r.annee} style={thStyle(r)}>
                    An.{r.annee}<br/>
                    <span style={{fontWeight:400,fontSize:10,opacity:0.7}}>{r.anneeCivile}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {/* FTDi (rappel flux) */}
              <tr>
                <td style={S.tdSub}>{tl("ind.row_ftdi_actualise")}</td>
                {exploit.map(r=>(
                  <td key={r.annee} style={{...S.tdSubRight,color:r.ftdi>=0?C.vert:C.rose}}>
                    {r.ftdi!=null?fmt.eur(r.ftdi):"—"}
                  </td>
                ))}
              </tr>
              {/* VAN cumulée */}
              <tr style={{background:C.fond}}>
                <td style={S.tdTotal}><Terme id="van">{tl("ind.row_van_cumulee")}</Terme></td>
                {exploit.map(r=>(
                  <td key={r.annee} style={{...S.tdTotalRight,
                    color:r.van!=null?cVAN(r.van):C.border,fontWeight:700}}>
                    {r.van!=null?(r.van>=0?"+":"")+fmt.eur(r.van):"—"}
                  </td>
                ))}
              </tr>
              {/* TRI */}
              <tr style={{background:"#FAFAF9"}}>
                <td style={S.tdLabel}><Terme id="tri">{tl("ind.row_tri_periode")}</Terme></td>
                {exploit.map(r=>(
                  <td key={r.annee} style={{...S.tdRight,
                    color:r.tri!=null?cTRI(r.tri):C.border,fontWeight:700}}>
                    {r.tri!=null?fmt.pct(r.tri,2):"—"}
                    {r.tri!=null&&<Gauge value={r.tri} max={0.15} color={cTRI(r.tri)}/>}
                  </td>
                ))}
              </tr>
                      {/* Taux actualisation (ligne de référence) */}
              <tr>
                <td style={S.tdSub}>{tl("ind.row_taux_actualisation_ref")}</td>
                {exploit.map(r=>(
                  <td key={r.annee} style={{...S.tdSubRight,color:C.gris}}>
                    {fmt.pct(tauxActu,1)}
                  </td>
                ))}
              </tr>
              {/* Flux terminal détail */}
              <tr style={{background:"#FAFAF9"}}>
                <td style={S.tdSub}>{tl("ind.row_flux_terminal")}</td>
                {exploit.map(r=>(
                  <td key={r.annee} style={{...S.tdSubRight,
                    color:r.detail_tri?.fluxTerminal>=0?C.vert:C.rose,fontWeight:500}}>
                    {r.detail_tri?.fluxTerminal!=null?fmt.eur(r.detail_tri.fluxTerminal):"—"}
                  </td>
                ))}
              </tr>
              <tr>
                <td style={S.tdSub}>{tl("ind.row_vnc")}</td>
                {exploit.map(r=>(
                  <td key={r.annee} style={{...S.tdSubRight,color:C.gris}}>
                    {r.detail_tri?.vnc!=null?fmt.eur(r.detail_tri.vnc):"—"}
                  </td>
                ))}
              </tr>
              <tr>
                <td style={S.tdSub}>{tl("ind.row_pv_imposable")}</td>
                {exploit.map(r=>(
                  <td key={r.annee} style={{...S.tdSubRight,color:C.gris}}>
                    {r.detail_tri?.pvImposable!=null?fmt.eur(r.detail_tri.pvImposable):"—"}
                  </td>
                ))}
              </tr>
              <tr>
                <td style={S.tdSub}>{tl("ind.row_is_sur_pv")}</td>
                {exploit.map(r=>(
                  <td key={r.annee} style={{...S.tdSubRight,color:C.rose}}>
                    {r.detail_tri?.isSurPv!=null?fmt.signed(-r.detail_tri.isSurPv):"—"}
                  </td>
                ))}
              </tr>
              {/* TRI avec revente */}
              <tr style={{background:"#FAFAF9"}}>
                <td style={S.tdLabel}>
                  <Terme id="tri">{tl("ind.row_tri_revente_full")}</Terme>
                  <span style={{fontSize:10,fontWeight:400,color:C.gris,marginLeft:6}}>{tl("ind.row_tri_revente_detail")}</span>
                </td>
                {exploit.map(r=>(
                  <td key={r.annee} style={{...S.tdRight,
                    color:r.tri_avec_revente!=null?cTRI(r.tri_avec_revente):C.border,
                    fontWeight:700}}>
                    {r.tri_avec_revente!=null?fmt.pct(r.tri_avec_revente,2):"—"}
                  </td>
                ))}
              </tr>
              {/* Delta TRI revente vs TRI simple */}
              <tr>
                <td style={S.tdSub}>{tl("ind.row_gain_tri_revente")}</td>
                {exploit.map(r=>{
                  if(r.tri==null||r.tri_avec_revente==null) return <td key={r.annee} style={S.tdSubRight}><span style={{color:C.border}}>—</span></td>;
                  const delta = r.tri_avec_revente - r.tri;
                  return(
                    <td key={r.annee} style={{...S.tdSubRight,color:delta>=0?C.vert:C.rose,fontWeight:600}}>
                      {delta>=0?"+":""}{fmt.pct(delta,2)}
                    </td>
                  );
                })}
              </tr>
              {/* TRI vs taux actualisation */}
              <tr>
                <td style={S.tdSub}>{tl("ind.row_tri_vs_actu")}</td>
                {exploit.map(r=>{
                  const tri_ref = r.tri_avec_revente ?? r.tri;
                  if(tri_ref==null) return <td key={r.annee} style={S.tdSubRight}><span style={{color:C.border}}>—</span></td>;
                  const diff = tri_ref - tauxActu;
                  return(
                    <td key={r.annee} style={{...S.tdSubRight,
                      color:diff>0?C.vert:C.rose,fontWeight:600}}>
                      {diff>=0?"+":""}{fmt.pct(diff,2)}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* ── SECTION 2 : RENTABILITÉS ────────────────────────────────── */}
      <div style={S.section}>
        <SectionTitle color={C.bleu}>{tl("ind.section_rentabilites")}</SectionTitle>
        <div style={{...S.infoBox,borderLeftColor:C.bleu,marginBottom:16}}>
          <strong>Re</strong> {tl("ind.info_re")}<br/>
          <strong>Rf</strong> {tl("ind.info_rf")}<br/>
          <strong>{tl("ind.kpi_effet_levier")}</strong> {tl("ind.info_effet_levier")}
        </div>
        <div style={{overflowX:"auto"}}>
          <table style={S.table}>
            <thead style={S.thead}>
              <tr>
                <th style={{...S.th,minWidth:260}}>{tl("perf.th_indicateur")}</th>
                {exploit.map(r=>(
                  <th key={r.annee} style={thStyle(r)}>
                    An.{r.annee}<br/>
                    <span style={{fontWeight:400,fontSize:10,opacity:0.7}}>{r.anneeCivile}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {/* Rendement brut */}
              <tr style={{background:"#FAFAF9"}}>
                <td style={S.tdLabel}>
                  {tl("perf.rendement_brut")}
                  <span style={{fontSize:10,fontWeight:400,color:C.gris,marginLeft:6}}>{tl("ind.row_rendement_brut_detail")}</span>
                </td>
                {exploit.map(r=>(
                  <td key={r.annee} style={{...S.tdRight,color:cRend(r.rendement_brut),fontWeight:600}}>
                    {r.rendement_brut>0?fmt.pct(r.rendement_brut,2):"—"}
                    {r.rendement_brut>0&&<Gauge value={r.rendement_brut} max={0.12} color={cRend(r.rendement_brut)}/>}
                  </td>
                ))}
              </tr>
              {/* Rendement net */}
              <tr>
                <td style={S.tdSub}>{tl("perf.rendement_net")}
                  <span style={{fontSize:10,color:C.gris,marginLeft:6}}>{tl("ind.row_rendement_net_detail")}</span>
                </td>
                {exploit.map(r=>(
                  <td key={r.annee} style={{...S.tdSubRight,color:cRend(r.rendement_net),fontWeight:500}}>
                    {r.rendement_net!=null&&r.rendement_net!==0?fmt.pct(r.rendement_net,2):"—"}
                  </td>
                ))}
              </tr>
              {/* Re */}
              <tr style={{background:C.fond}}>
                <td style={S.tdTotal}>
                  {tl("ind.row_re_full")}
                  <span style={{fontSize:10,fontWeight:400,color:"rgba(255,255,255,0.6)",marginLeft:6}}>{tl("ind.row_re_detail")}</span>
                </td>
                {exploit.map(r=>(
                  <td key={r.annee} style={{...S.tdTotalRight,color:r.re>0?cRend(r.re):C.rose,fontWeight:700}}>
                    {r.re!=null?fmt.pct(r.re,2):"—"}
                  </td>
                ))}
              </tr>
              {/* Rf */}
              <tr style={{background:C.fond}}>
                <td style={{...S.tdTotal}}>
                  {tl("ind.row_rf_full")}
                  <span style={{fontSize:10,fontWeight:400,color:"rgba(255,255,255,0.6)",marginLeft:6}}>{tl("ind.row_rf_detail")}</span>
                </td>
                {exploit.map(r=>(
                  <td key={r.annee} style={{...S.tdTotalRight,color:r.rf>0?cRend(r.rf):C.rose,fontWeight:700}}>
                    {r.rf!=null&&r.rf!==0?fmt.pct(r.rf,2):"—"}
                  </td>
                ))}
              </tr>
              {/* Effet de levier */}
              <tr style={{background:C.noir}}>
                <td style={{...S.tdTotal,background:C.noir,color:C.blanc}}>
                  {tl("ind.row_effet_levier_full")}
                </td>
                {exploit.map(r=>{
                  const el = r.effet_levier;
                  return(
                    <td key={r.annee} style={{...S.tdTotalRight,background:C.noir,
                      color:el!=null?cEl(el):C.border,fontWeight:700}}>
                      {el!=null?el.toFixed(2)+"x":"—"}
                      {el!=null&&<span style={{fontSize:10,marginLeft:4}}>{el>1?"✓":"↓"}</span>}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* ── SECTION 3 : SYNTHÈSE INDICATEURS CLÉS ───────────────────── */}
      {last&&(
        <div style={S.section}>
          <SectionTitle color={C.or}>{tl("ind.section_synthese_prefix")} ({last.anneeCivile})</SectionTitle>
          <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"repeat(3,1fr)",gap:16}}>
            {[
              {
                label:"VAN", value:last.van!=null?fmt.eur(last.van):"—",
                color:last.van!=null?cVAN(last.van):C.gris,
                note:last.van!=null?(last.van>0?tl("ind.note_van_positive")+" "+parseNum(hypotheses.taux_actualisation)+"%":tl("ind.note_van_negative")):tl("ind.note_van_missing"),
              },
              {
                label:"TRI", value:last.tri!=null?fmt.pct(last.tri,2):"—",
                color:last.tri!=null?cTRI(last.tri):C.gris,
                note:last.tri!=null?(last.tri>tauxActu
                  ?tl("ind.note_tri_good")
                  :tl("ind.note_tri_bad")):tl("ind.note_tri_missing"),
              },
              {
                label:tl("perf.rendement_brut"), value:last.rendement_brut>0?fmt.pct(last.rendement_brut,2):"—",
                color:cRend(last.rendement_brut),
                note:last.rendement_brut>0.07?tl("ind.note_rdt_excellent")
                  :last.rendement_brut>0.05?tl("ind.note_rdt_bon")
                  :last.rendement_brut>0.03?tl("ind.note_rdt_correct")
                  :tl("ind.note_rdt_faible"),
              },
              {
                label:tl("ind.label_re_synthese"), value:last.re!=null&&last.re!==0?fmt.pct(last.re,2):"—",
                color:last.re>0?cRend(last.re):C.rose,
                note:tl("ind.note_re"),
              },
              {
                label:tl("ind.label_rf_synthese"), value:last.rf!=null&&last.rf!==0?fmt.pct(last.rf,2):"—",
                color:last.rf>0?cRend(last.rf):C.rose,
                note:tl("ind.note_rf"),
              },
              {
                label:tl("ind.kpi_effet_levier"), value:last.effet_levier!=null?last.effet_levier.toFixed(2)+"x":"—",
                color:last.effet_levier!=null?cEl(last.effet_levier):C.gris,
                note:last.effet_levier!=null?(last.effet_levier>1
                  ?tl("ind.note_levier_positif")
                  :last.effet_levier>0?tl("ind.note_levier_neutre")
                  :tl("ind.note_levier_negatif")):"",
              },
            ].map(({label,value,color,note})=>(
              <div key={label} style={{background:C.blanc,border:`1px solid ${C.border}`,borderRadius:4,padding:"16px 18px",borderTop:`3px solid ${color}`}}>
                <div style={S.summaryLabel}>{label}</div>
                <div style={{fontSize:20,fontWeight:700,color,margin:"6px 0"}}>{value}</div>
                <div style={{fontSize:11,color:C.gris,lineHeight:1.5}}>{note}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── LÉGENDES & SEUILS ────────────────────────────────────────── */}
      <div style={{...S.infoBox,borderLeftColor:C.or}}>
        <strong>{tl("ind.legend_title")}</strong>
        <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr":"1fr 1fr",gap:"4px 24px",marginTop:8,fontSize:12}}>
          {[
            {l:tl("perf.rendement_brut"),   v:"< 4 % ↓  |  4–7 % ✓  |  > 7 % ✦"},
            {l:"TRI",              v:tl("ind.legend_tri")},
            {l:"VAN",              v:tl("ind.legend_van")},
            {l:tl("ind.kpi_effet_levier"),  v:"< 1 ↓  |  1–1.5 ✓  |  > 1.5 ✦"},
          ].map(({l,v})=>(
            <div key={l} style={{padding:"3px 0"}}>
              <span style={{fontWeight:600,color:C.noir}}>{l} : </span>
              <span style={{color:C.gris}}>{v}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}


// ─── ChartLine / ChartBar / ChartCombo — déplacés vers src/ui/charts.jsx (R-002.L) ──

// ─── ONGLET GRAPHIQUES ────────────────────────────────────────────────────────
// ─── BLOC « CAF CUMULÉE — PAYBACK » (Sprint 28) ───────────────────────────────
// Partagé par l'onglet Graphiques et la vue Synthèse de Performance. Données : ui/paybackCourbe.js (logique Sprint 25 inchangée :
// calculerPayback en Projection, interpolation historique en Rétrospectif). Ici : uniquement les textes et le rendu.
function PaybackBlock({results, selectedAnnee=null}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const d = preparerCourbePayback(results);
  if(d.valeurs.length<1) return null;
  const unitMois = (n)=> locale==="en" ? (n===1?"month":"months") : "mois";
  const ps = d.paybackSim;
  const paybackTexte = !ps ? null
    : ps.statut==="atteint" ? tl("graph.payback_reached").replace("{n}",ps.mois).replace("{unit}",unitMois(ps.mois))
    : ps.statut==="deja" ? tl("graph.payback_already") : tl("graph.payback_never");
  const markers = d.repere ? [{
    x:d.repere.x, y:d.repere.y, color:C.rose,
    label: ps ? tl("graph.payback_marker").replace("{n}",d.repere.mois).replace("{unit}",unitMois(d.repere.mois))
              : `${tl("graph.payback_label")} ${d.repere.xCivil.toFixed(1)}`
  }] : [];
  const lignesSel = selectedAnnee!==null ? (results||[]).find(r=>r.annee===selectedAnnee) : null;
  const selX = lignesSel ? String(lignesSel.anneeCivile) : undefined;
  const alt = `${tl("graph.title_c3")}. ${paybackTexte?paybackTexte+". ":""}${tl("graph.alt_c3_suffix").replace("{debut}",d.labels[0]).replace("{fin}",d.labels[d.labels.length-1]).replace("{val}",fmt.eur(d.valeurs[d.valeurs.length-1].y))}`;
  return(
    <div data-testid="payback-bloc">
      {paybackTexte&&(
        <div data-testid="payback-resume" style={{fontSize:14,fontWeight:700,color:C.noir,margin:"4px 0 8px",overflowWrap:"anywhere"}}>
          {paybackTexte}
          <div style={{fontSize:11,fontWeight:400,color:C.gris,marginTop:2}}>{tl("graph.payback_note")}</div>
        </div>
      )}
      <ChartDashboard testId="chart-payback" title={tl("graph.title_c3")} ariaLabel={alt}
        series={[{label:`${tl("perf.caf_cumulee")} (€)`, color:C.vert, values:d.valeurs}]} area
        yFormat={fmtCompact(locale)} yMin={d.yMin} yMax={d.yMax} height={280}
        markers={markers} selectedX={selX} selectedLabel={lignesSel?`An.${lignesSel.annee} · ${lignesSel.anneeCivile}`:undefined}/>
    </div>
  );
}
// Format compact des graduations (k€) : affichage seulement, l'unité reste explicite ; valeurs exactes dans les tableaux.
const fmtCompact = (locale) => (v)=>{
  const a=Math.abs(v);
  const nf=new Intl.NumberFormat(locale==="en"?"en-GB":"fr-FR",{maximumFractionDigits:1});
  return a>=1000 ? `${nf.format(v/1000)} k€` : `${nf.format(v)} €`;
};

function TabGraphiques({results, bien, hypotheses}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  if(!results||results.length<=1) return(
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",height:"52vh",gap:14,textAlign:"center",padding:"0 40px"}}>
      <div style={{width:56,height:56,borderRadius:"50%",background:"#7C3AED18",border:"2px dashed #7C3AED",display:"flex",alignItems:"center",justifyContent:"center"}}><IcGraphiques size={24} color="#7C3AED"/></div>
      <div style={{fontSize:15,fontWeight:700,color:C.noir}}>{tl("graph.empty_title")}</div>
      <div style={{fontSize:13,color:C.gris,maxWidth:380,lineHeight:1.7}}>
        {tl("graph.empty_text_before")} <strong>{tl("guide.section.comptabilite")}</strong> {tl("graph.empty_text_after")}
      </div>
    </div>
  );

  const exploit  = results.filter(r=>r.annee>0);
  if(exploit.length<2) return(
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",height:"52vh",gap:14,textAlign:"center",padding:"0 40px"}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"center"}}><IcGraphiques size={28} color="#7C3AED"/></div>
      <div style={{fontSize:14,color:C.gris,maxWidth:380}}>
        {tl("graph.empty2_text_before")} <strong>{tl("graph.empty2_strong")}</strong> {tl("graph.empty2_text_after")}
      </div>
    </div>
  );

  const annees   = exploit;
  const isSimule = annees.some(r=>r.simule);
  const labels   = annees.map(r=>String(r.anneeCivile));
  const coutTotal= coutTotalAcquisition(bien);

  // ── Courbe 1 : EBE, Résultat net, CAF ──────────────────────────────────────
  const c1series = [
    { label:"EBE (€)",          color:C.or,   values:annees.map((r,i)=>({x:labels[i],y:r.ebe})) },
    { label:`${tl("compta.label_resultat_net")} (€)`, color:C.bleu, values:annees.map((r,i)=>({x:labels[i],y:r.resultat_net})) },
    { label:"CAF (€)",          color:C.vert, values:annees.map((r,i)=>({x:labels[i],y:r.caf})) },
  ];
  const c1allY = c1series.flatMap(s=>s.values.map(p=>p.y));
  const c1yMin = Math.min(0,...c1allY);
  const c1yMax = Math.max(...c1allY);

  // ── Courbe 2 : Ratio Charges / Produits avec moyenne ───────────────────────
  const ratios   = annees.map(r=>r.ratio_charges!=null?r.ratio_charges*100:null).filter(v=>v!=null);
  const moyRatio = ratios.length>0 ? ratios.reduce((a,b)=>a+b,0)/ratios.length : null;
  const c2series = [
    { label:`${tl("perf.short_charges")} / ${tl("perf.short_produits")} (%)`, color:C.rose, values:annees.map((r,i)=>({x:labels[i],y:r.ratio_charges!=null?r.ratio_charges*100:0})) },
  ];
  const c2hLines = moyRatio!=null ? [{
    y:moyRatio, color:C.bleu, dashed:true,
    label:`${moyRatio.toFixed(2)}%`, legendLabel:`${tl("graph.legend_moyenne")} (${moyRatio.toFixed(2)}%)`
  }] : [];

  // ── Courbe 4 : Rendement brut et net avec moyennes ─────────────────────────
  const rendBruts = annees.map(r=>r.rendement_brut*100);
  const rendNets  = annees.map(r=>r.rendement_net*100);
  const moyBrut   = rendBruts.reduce((a,b)=>a+b,0)/rendBruts.length;
  const moyNet    = rendNets.reduce((a,b)=>a+b,0)/rendNets.length;
  const c4series  = [
    { label:`${tl("perf.rendement_brut")} (%)`, color:C.or,   values:annees.map((r,i)=>({x:labels[i],y:r.rendement_brut*100})) },
    { label:`${tl("perf.rendement_net")} (%)`,  color:C.bleu, values:annees.map((r,i)=>({x:labels[i],y:r.rendement_net*100})) },
  ];
  const c4hLines = [
    { y:moyBrut, color:C.or,   dashed:true, label:`${moyBrut.toFixed(2)}%`, legendLabel:`${tl("graph.legend_moyenne_brut")} (${moyBrut.toFixed(2)}%)` },
    { y:moyNet,  color:C.bleu, dashed:true, label:`${moyNet.toFixed(2)}%`,  legendLabel:`${tl("graph.legend_moyenne_net")} (${moyNet.toFixed(2)}%)` },
  ];
  const c4allY = [...rendBruts,...rendNets];

  return(
    <div>
      <div style={S.pageTitle}>{tl("graph.page_title")}</div>
      <div style={S.pageHeading}>{tl("graph.page_heading")}</div>
      <p style={S.pageSub}>
        {isSimule
          ? `${tl("graph.sub_sim_prefix")} ${annees.length} ${annees.length>1?tl("perf.unit_ans"):tl("perf.unit_an")} — ${tl("graph.sub_de")} ${labels[0]} ${tl("graph.sub_a")} ${labels[labels.length-1]}.`
          : `${tl("graph.sub_reel_prefix")} ${annees.length} ${annees.length>1?tl("perf.unit_ans"):tl("perf.unit_an")} — ${tl("graph.sub_de")} ${labels[0]} ${tl("graph.sub_a")} ${labels[labels.length-1]}.`
        }
        {isSimule&&<span style={{marginLeft:8,...S.tag("#7C3AED"),fontSize:10,verticalAlign:"middle"}}>{tl("graph.tag_simulation")}</span>}
      </p>

      {/* ── Courbe 1 : EBE / Résultat net / CAF ─────────────────────── */}
      <ChartLine
        title={tl("graph.title_c1")}
        series={c1series}
        yLabel={tl("graph.ylabel_montants")}
        yFormat={v=>fmt.eur(v).replace("€","").trim()}
        yMin={c1yMin}
        yMax={c1yMax}
        height={300}
      />

      {/* ── Courbe 2 : Ratio Charges / Produits ────────────────────── */}
      <ChartLine
        title={tl("graph.title_c2")}
        series={c2series}
        yLabel={tl("graph.ylabel_ratio")}
        yFormat={v=>`${v.toFixed(0)}%`}
        yMin={0}
        yMax={Math.max(50,...c2series[0].values.map(p=>p.y))+5}
        hLines={c2hLines}
        height={260}
      />

      {/* ── Courbe 3 : CAF cumulée + payback (Sprint 28 : composant partagé avec la Synthèse de Performance, rendu modernisé) ── */}
      <PaybackBlock results={results}/>

      {/* ── Courbe 4 : Rendements brut et net ─────────────────────── */}
      <ChartLine
        title={tl("graph.title_c4")}
        series={c4series}
        yLabel={tl("graph.ylabel_rendement")}
        yFormat={v=>`${v.toFixed(1)}%`}
        yMin={0}
        yMax={Math.max(...c4allY)+1}
        hLines={c4hLines}
        height={260}
      />

      {/* ── Courbe 5 : Capital restant dû + seuil 50% ──────────────── */}
      {(()=>{
        const capitalInit = results.find(r=>r.annee===0)?.crd||0;
        const seuil50 = capitalInit*0.5;
        const crdVals = annees.map((r,i)=>({x:labels[i],y:r.crd||0}));
        const crdAllY = crdVals.map(p=>p.y);
        return(
          <ChartLine
            title={`${tl("graph.title_crd_full")} (${tl("graph.title_c5_suffix")})`}
            series={[{label:tl("flux.term_crd"),color:C.bleu,values:crdVals}]}
            yLabel="CRD (€)"
            yFormat={v=>fmt.eur(v).replace("€","").trim()}
            yMin={crdAllY.length>0?Math.min(...crdAllY)*0.9:0}
            yMax={crdAllY.length>0?Math.max(...crdAllY)*1.05:1}
            hLines={capitalInit>0?[{
              y:seuil50, color:C.rose, dashed:true,
              label:`50%`, legendLabel:`${tl("graph.legend_50pct_before")} (${fmt.eur(seuil50)})`
            }]:[]}
            height={260}
          />
        );
      })()}

      {/* ── Courbe 6 : CAF (ligne) + FTDi (barres) ─────────────────── */}
      {(()=>{
        // Sprint 30 : préparation partagée avec la Synthèse de l'onglet Flux (ui/fluxSynthese.js, extraction à l'identique ; rendu inchangé).
        const { c6 } = preparerCourbesFlux(results);
        return(
          <ChartCombo
            title={`${tl("graph.title_c6")}`}
            barSeries={[{label:tl("graph.label_ftdi_annuel"),color:"#F59E0B",values:c6.ftdiVals}]}
            lineSeries={[{label:"CAF",color:"#16A34A",dashed:true,values:c6.cafVals}]}
            yLabel={tl("graph.ylabel_montants")}
            yFormat={v=>fmt.eur(v).replace("€","").trim()}
            yMin={c6.yMin}
            yMax={c6.yMax}
            height={300}
          />
        );
      })()}

      {/* ── Courbe 7 : DSCR + seuil 1.0 + moyenne ─────────────────── */}
      {(()=>{
        const { c7 } = preparerCourbesFlux(results);   // Sprint 30 : préparation partagée (extraction à l'identique) ; < 2 points : pas de graphique
        if(!c7) return null;
        return(
          <ChartLine
            title={`Debt Service Coverage Ratio (DSCR) ${tl("graph.title_c7_suffix")}`}
            series={[{label:"DSCR",color:"#7C3AED",values:c7.valeurs}]}
            yLabel="DSCR"
            yFormat={v=>v.toFixed(2)}
            yMin={c7.yMin}
            yMax={c7.yMax}
            hLines={[
              {y:c7.seuil, color:C.rose,  dashed:true, label:"1.0", legendLabel:tl("graph.legend_seuil_dscr")},
              {y:c7.moyenne, color:C.bleu, dashed:true, label:c7.moyenneLabel, legendLabel:`${tl("graph.legend_moyenne_dscr")} ${c7.moyenneLabel}`},
            ]}
            height={260}
          />
        );
      })()}

      {/* ── Courbe 8 : Cash flow mensuel (barres) + moyenne ────────── */}
      {(()=>{
        const cfVals = annees.filter(r=>r.cf_mensuel!=null).map((r,i)=>({x:String(r.anneeCivile),y:r.cf_mensuel}));
        if(cfVals.length<1) return null;
        const cfMoy  = cfVals.reduce((s,p)=>s+p.y,0)/cfVals.length;
        const cfAllY = cfVals.map(p=>p.y);
        return(
          <ChartBar
            title={tl("graph.title_c8")}
            series={[{label:tl("flux.kpi_cf_mensuel"),color:"#0D9488",values:cfVals}]}
            yLabel={tl("graph.ylabel_cf_mensuel")}
            yFormat={v=>`${Math.round(v)}€`}
            yMin={Math.min(0,...cfAllY)*1.1}
            yMax={Math.max(0,...cfAllY)+5}
            hLines={[{
              y:cfMoy, color:C.rose, dashed:true,
              label:`${Math.round(cfMoy)}€`, legendLabel:`${tl("graph.legend_moyenne_cf")} ${Math.round(cfMoy)} €`
            }]}
            height={260}
          />
        );
      })()}

      {/* ── Courbes spécifiques simulation ─────────────────────────────── */}
      {isSimule&&(()=>{
        const triVals = annees.filter(r=>r.tri_avec_revente!=null).map(r=>({x:String(r.anneeCivile),y:r.tri_avec_revente*100}));
        const triFluxVals = annees.filter(r=>r.tri!=null).map(r=>({x:String(r.anneeCivile),y:r.tri*100}));
        const triAllY = [...triVals,...triFluxVals].map(p=>p.y).filter(v=>isFinite(v));
        const vanVals = annees.filter(r=>r.van!=null).map(r=>({x:String(r.anneeCivile),y:r.van}));
        const vanAllY = vanVals.map(p=>p.y);
        return(<>
          {triVals.length>=2&&(
            <ChartLine
              title={tl("graph.title_c9_tri")}
              series={[
                {label:tl("graph.label_tri_revente_pct"), color:C.vert, values:triVals},
                {label:tl("graph.label_tri_flux_pct"),      color:C.bleu, values:triFluxVals},
              ]}
              yLabel="TRI (%)"
              yFormat={v=>`${v.toFixed(1)}%`}
              yMin={Math.min(0,...triAllY)-0.5}
              yMax={(triAllY.length>0?Math.max(...triAllY):8)+0.5}
              hLines={[
                {y:4, color:C.or,   dashed:true, label:"4%", legendLabel:tl("graph.legend_seuil4")},
                {y:8, color:C.vert, dashed:true, label:"8%", legendLabel:tl("graph.legend_seuil8")},
              ]}
              height={300}
            />
          )}
          {vanVals.length>=2&&(
            <ChartLine
              title={tl("graph.title_c10_van")}
              series={[{label:`${tl("graph.label_van_taux")} ${parseNum(hypotheses?.taux_actualisation)||4} %`, color:"#7C3AED", values:vanVals}]}
              yLabel="VAN (€)"
              yFormat={v=>fmt.eur(v).replace("€","").trim()}
              yMin={Math.min(0,...vanAllY)}
              yMax={(vanAllY.length>0?Math.max(...vanAllY):1)*1.05}
              hLines={[{y:0, color:C.rose, dashed:true, label:"0", legendLabel:tl("graph.legend_van_zero")}]}
              height={280}
            />
          )}
        </>);
      })()}

    </div>
  );
}
// ─── FEEDBACK — constantes spec YourStone Feedback Standard v1.0 ─────────────
const APP_SOURCE    = "stonelens";          // identifiant stable de l'app
const FB_LS_KEY     = "sl_feedback_v1";     // clé localStorage — jamais dans export métier

const FB_CATEGORIES = {
  bug:          { label:"Bug",          color:"#FF1949", bg:"#FFF5F5", border:"#FECACA" },
  idee:         { label:"Idée",         color:"#CDA34F", bg:"#FEF9EE", border:"#F3E3BF" },
  amelioration: { label:"Amélioration", color:"#284EAF", bg:"#EFF6FF", border:"#BFDBFE" },
  autre:        { label:"Autre",        color:"#5C5A57", bg:C.fond,    border:C.border  },
};

const FB_STATUTS = {
  nouveau:    { label:"Nouveau",    color:"#284EAF", bg:"#EFF6FF" },
  en_cours:   { label:"En cours",   color:"#D97706", bg:"#FFFBEB" },
  implemente: { label:"Implémenté", color:"#16A34A", bg:"#F0FDF4" },
  refuse:     { label:"Non retenu", color:"#5C5A57", bg:C.fond    },
};

// Icône bulle de dialogue — spec §6, trait fin 1.6px
const IconFeedback = ({size=15,color="currentColor"}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
    <path d="M8 10.5h8M8 14h5"/>
  </svg>
);

// ─── BACKLOG TECHNIQUE — origine "ia" (Protocole de Session, Branche 5) ──────
// Scanné le 21/07/2026 : code StoneLens v3.16 + conversation d'audit Guide &
// Onboarding v2.1. Logué directement, sans validation préalable — arbitrage au
// prochain cycle de Branche 1. owner_id réel (CURRENT_OWNER_ID), jamais un
// compte technique "systeme" (spec Boucle de Suggestion Autonome §9).
const INIT_FEEDBACK_IA = [
  {
    id:"ia-seed-1", owner_id:CURRENT_OWNER_ID, app_source:APP_SOURCE, origine:"ia",
    categorie:"amelioration", priorite:"haute",
    titre:"Accessibilité des modales — étendre au-delà du Tour d'accueil",
    description:"Le Tour d'accueil (v3.16) a role=\"dialog\", aria-modal, piège de focus et Échap. Les autres modales de l'app (ModalNouvelleAnalyse, ModalMonProfil, ExportPDFModal, VueComparaison) n'ont aucun de ces attributs — repéré en cherchant role=\"dialog\"/aria-modal dans tout le fichier, aucune occurrence trouvée hors du Tour. Factoriser useFocusTrap (déjà écrit) dans un composant Modal générique réutilisé partout.",
    statut:"implemente", proposee_le:null, auteur:"Suggestion IA", date:new Date().toISOString(),
  },
  {
    id:"ia-seed-2", owner_id:CURRENT_OWNER_ID, app_source:APP_SOURCE, origine:"ia",
    categorie:"amelioration", priorite:"normale",
    titre:"Sidebar dupliquée entre Dashboard et vue Analyse",
    description:"Le groupe Système (Guide/Paramètres/Feedback) est écrit deux fois — une fois dans Dashboard, une fois dans la vue Analyse — repéré en ajoutant l'entrée Guide aux deux endroits séparément. Le Header & Sidebar Standard recommande un composant SidebarContent unique partagé (pattern déjà documenté pour le mode desktop/mobile). Risque concret : un futur ajout d'onglet système oublié dans l'un des deux.",
    statut:"implemente", proposee_le:null, auteur:"Suggestion IA", date:new Date().toISOString(),
  },
  {
    id:"ia-seed-3", owner_id:CURRENT_OWNER_ID, app_source:APP_SOURCE, origine:"ia",
    categorie:"bug", priorite:"faible",
    titre:"Le composant Ic ne transmet pas les props additionnelles au <svg>",
    description:"Ic({d,size,color,fill,extra}) ne fait pas de spread des props restantes. Des appels comme <IcPerf aria-hidden=\"true\"/> (ajoutés dans la checklist d'activation et le Guide en v3.16) sont donc silencieusement ignorés — pas de crash, mais l'attribut d'accessibilité n'atteint jamais le DOM. Corriger en ajoutant ...rest à la déstructuration et en le passant au <svg>.",
    statut:"implemente", proposee_le:null, auteur:"Suggestion IA", date:new Date().toISOString(),
  },
  {
    id:"ia-seed-4", owner_id:CURRENT_OWNER_ID, app_source:APP_SOURCE, origine:"ia",
    categorie:"idee", priorite:"faible",
    titre:"Coachmarks contextuels (Guide & Onboarding v2.1 §5) — différés faute de pilote",
    description:"Recommended, pas Mandatory. Champ candidat identifié lors de l'audit : « durée d'amortissement » (onglet Régime Fiscal), dont l'effet sur la dotation théorique n'est pas évident au premier remplissage. À activer si un retour utilisateur confirme le besoin, pas par anticipation seule.",
    statut:"nouveau", proposee_le:null, auteur:"Suggestion IA", date:new Date().toISOString(),
  },
  {
    id:"ia-seed-5", owner_id:CURRENT_OWNER_ID, app_source:APP_SOURCE, origine:"ia",
    categorie:"idee", priorite:"faible",
    titre:"Recherche dans le Guide (§9) — sous le seuil, à réévaluer",
    description:"GUIDE_TOC compte 11 sections, juste au-dessus du seuil indicatif de 8-10 où le référentiel suggère une recherche. Reporté car Optional — à reconsidérer si une 12e section est ajoutée (ex. si un module Stripe/RLS fine de l'Étape 5 s'accompagne d'un contenu Guide dédié).",
    statut:"nouveau", proposee_le:null, auteur:"Suggestion IA", date:new Date().toISOString(),
  },
  {
    id:"ia-seed-6", owner_id:CURRENT_OWNER_ID, app_source:APP_SOURCE, origine:"ia",
    categorie:"idee", priorite:"faible",
    titre:"Mesure d'efficacité de l'onboarding (§13) — instrumentation différée",
    description:"Optional. Aucun événement de progression du Tour n'est mesuré (abandon à quelle étape, délai jusqu'à la première année comptable saisie). Pas de valeur immédiate sans un canal d'analyse déjà en place ailleurs dans l'app — à ne construire que si un besoin réel de suivi apparaît.",
    statut:"nouveau", proposee_le:null, auteur:"Suggestion IA", date:new Date().toISOString(),
  },
];

function fbLoad(){
  try{
    const raw = localStorage.getItem(FB_LS_KEY);
    const list = raw?JSON.parse(raw):[];
    // Injection unique du backlog IA — jamais réinjecté si l'utilisateur l'a déjà purgé/traité
    if(!localStorage.getItem("sl_feedback_ia_seeded_v1")){
      localStorage.setItem("sl_feedback_ia_seeded_v1","1");
      const merged = [...INIT_FEEDBACK_IA, ...list];
      localStorage.setItem(FB_LS_KEY, JSON.stringify(merged));
      return merged;
    }
    return list;
  }catch{ return []; }
}
function fbSave(list){ try{ localStorage.setItem(FB_LS_KEY,JSON.stringify(list)); }catch{} }
function fbUid(){ return Date.now().toString(36)+Math.random().toString(36).slice(2,6); }
const fmtDate = iso => { try{ return new Date(iso).toLocaleDateString("fr-FR",{day:"numeric",month:"long",year:"numeric"}); }catch{ return iso; } };

// Purge les suggestions IA anciennes jamais traitées — spec Boucle de Suggestion §code
// Ne touche JAMAIS aux entrées origine: "utilisateur"
// Seuil : 60 jours sans aucune action (ni acceptée, ni refusée, ni reportée)
function purgerSuggestionsIA(feedback, seuilJours=60){
  const limite = Date.now() - seuilJours * 86400000;
  return feedback.filter(f => {
    if(f.origine !== "ia") return true;           // jamais touché aux retours clients
    if(f.statut  !== "nouveau") return true;       // déjà traité, conservé tel quel
    return new Date(f.date).getTime() > limite;    // purgé si trop ancien et jamais traité
  });
}

// ─── ONGLET FEEDBACK ──────────────────────────────────────────────────────────
function TabFeedback({profil}){
  const [feedbacks,  setFeedbacks]  = useState(()=>{
    const raw     = fbLoad();
    const purged  = purgerSuggestionsIA(raw);
    // Persister si la purge a retiré des entrées
    if(purged.length !== raw.length) fbSave(purged);
    return purged;
  });
  const [showForm,   setShowForm]   = useState(false);
  const [filterCat,  setFilterCat]  = useState("tous");
  const [filterOrig, setFilterOrig] = useState("tous"); // filtre origine — spec §checklist
  const [submitted,  setSubmitted]  = useState(false);

  // État formulaire
  const [fbCat,   setFbCat]   = useState("idee");
  const [fbTitre, setFbTitre] = useState("");
  const [fbDesc,  setFbDesc]  = useState("");
  const [fbPrio,  setFbPrio]  = useState("normale");
  const [fbErr,   setFbErr]   = useState("");   // message d'erreur visible — spec §4

  const auteur = [profil?.prenom, profil?.nom].filter(Boolean).join(" ") || "Utilisateur";

  const handleSubmit = () => {
    if(!fbTitre.trim()){ setFbErr("Le titre est requis."); return; }
    if(!fbDesc.trim()) { setFbErr("Une description aide à mieux comprendre votre besoin."); return; }
    setFbErr("");
    const entry = {
      id:          fbUid(),
      owner_id:    CURRENT_OWNER_ID,
      app_source:  APP_SOURCE,
      origine:     "utilisateur",   // champ requis spec §checklist
      categorie:   fbCat,
      titre:       fbTitre.trim(),
      description: fbDesc.trim(),
      priorite:    fbPrio,
      statut:      "nouveau",
      proposee_le: null,            // champ requis spec Boucle de Suggestion §9
      auteur,
      date:        new Date().toISOString(),
    };
    const updated = [entry, ...feedbacks];
    setFeedbacks(updated);
    fbSave(updated);
    setFbTitre(""); setFbDesc(""); setFbCat("idee"); setFbPrio("normale");
    setShowForm(false);
    setSubmitted(true);
    setTimeout(()=>setSubmitted(false), 4000);
  };

  const handleDelete = (id) => {
    const updated = feedbacks.filter(f=>f.id!==id);
    setFeedbacks(updated);
    fbSave(updated);
  };

  // Filtrage combiné catégorie + origine
  const filtered = feedbacks
    .filter(f=> filterCat==="tous"  || f.categorie===filterCat)
    .filter(f=> filterOrig==="tous" || (f.origine||"utilisateur")===filterOrig);

  const catEntries = Object.entries(FB_CATEGORIES);

  return(
    <div>
      <div style={S.pageTitle}>SYSTÈME</div>
      <div style={S.pageHeading}>Votre avis compte</div>
      <p style={S.pageSub}>Co-construisons Return ensemble</p>

      {/* ── Bandeau d'intention — spec §2, borderLeft rose de marque ──── */}
      <div style={{background:C.blanc,border:`1px solid ${C.border}`,borderLeft:`4px solid ${C.rose}`,borderRadius:"0 6px 6px 0",padding:"20px 24px",marginBottom:24}}>
        <div style={{fontSize:13,fontWeight:700,color:C.noir,marginBottom:6}}>Votre avis compte</div>
        <div style={{fontSize:13,color:C.gris,lineHeight:1.7}}>
          Return est en construction active. Si vous rencontrez un bug ou avez une idée qui la rendrait plus utile,
          dites-le ici. Chaque retour est lu et pris en compte pour les prochaines évolutions par l&apos;équipe YourStone Academy.
        </div>
      </div>

      {/* ── Confirmation soumission ───────────────────────────────────── */}
      {submitted&&(
        <div style={{background:"#F0FDF4",border:"1px solid #86EFAC",borderRadius:4,padding:"12px 20px",marginBottom:20,display:"flex",alignItems:"center",gap:10,fontSize:13,color:"#166534",fontWeight:600}}>
          <span>✓</span> Merci ! Votre retour a bien été enregistré. L&apos;équipe YourStone Academy en prendra connaissance.
        </div>
      )}

      {/* ── CTA principal — spec §2, rose de marque, libellé standard ─── */}
      {!showForm&&(
        <BtnPrimary onClick={()=>{ setShowForm(true); setFbErr(""); }}
          style={{padding:"11px 24px",fontSize:13,marginBottom:28}}>
          <IconFeedback size={14} color={C.blanc}/> Partager un retour
        </BtnPrimary>
      )}

      {/* ── Formulaire — spec §2 ──────────────────────────────────────── */}
      {showForm&&(
        <div style={{background:`${C.rose}06`,border:`1.5px solid ${C.rose}30`,borderRadius:8,padding:"16px 18px",marginBottom:28}}>
          <div style={{fontSize:11,fontWeight:700,color:C.rose,textTransform:"uppercase",letterSpacing:".08em",marginBottom:12}}>
            Nouveau retour
          </div>

          {/* Catégorie — 4 boutons visuels */}
          <div style={{display:"flex",gap:8,marginBottom:12}}>
            {catEntries.map(([key,c])=>(
              <button type="button" key={key} onClick={()=>setFbCat(key)}
                style={{flex:1,padding:"10px 6px",borderRadius:6,
                  border:`1.5px solid ${fbCat===key?c.color:C.border}`,
                  background:fbCat===key?c.bg:C.blanc,cursor:"pointer",
                  display:"flex",alignItems:"center",justifyContent:"center",
                  fontFamily:"'Poppins',sans-serif"}}>
                <span style={{fontSize:11,fontWeight:700,color:fbCat===key?c.color:C.gris}}>{c.label}</span>
              </button>
            ))}
          </div>

          {/* Titre */}
          <input value={fbTitre} onChange={e=>setFbTitre(e.target.value)}
            placeholder="Résumez votre idée ou le bug rencontré en une phrase"
            style={{width:"100%",padding:"8px 10px",marginBottom:10,borderRadius:5,
              border:`1px solid ${C.border}`,fontSize:12,fontFamily:"'Poppins',sans-serif",boxSizing:"border-box"}}/>

          {/* Description */}
          <textarea value={fbDesc} onChange={e=>setFbDesc(e.target.value)}
            rows={4} placeholder="Décrivez le contexte, ce que vous attendiez, ce qui se passe réellement…"
            style={{width:"100%",padding:"8px 10px",marginBottom:10,borderRadius:5,
              border:`1px solid ${C.border}`,fontSize:12,fontFamily:"'Poppins',sans-serif",
              resize:"vertical",lineHeight:1.6,boxSizing:"border-box"}}/>

          {/* Priorité ressentie */}
          <div style={{display:"flex",gap:8,marginBottom:10}}>
            {[["faible","Faible"],["normale","Normale"],["haute","Haute — bloquant pour moi"]].map(([v,l])=>(
              <button type="button" key={v} onClick={()=>setFbPrio(v)}
                style={{flex:1,padding:"7px 6px",borderRadius:5,
                  border:`1.5px solid ${fbPrio===v?C.rose:C.border}`,
                  background:fbPrio===v?`${C.rose}10`:C.blanc,
                  color:fbPrio===v?C.rose:C.gris,
                  cursor:"pointer",fontSize:11,fontWeight:700,fontFamily:"'Poppins',sans-serif"}}>
                {l}
              </button>
            ))}
          </div>

          {/* Erreur validation — spec §4 */}
          {fbErr&&<div style={{fontSize:10,color:"#DC2626",marginBottom:8}}>{fbErr}</div>}

          {/* Disclaimer localStorage — spec §6 */}
          <div style={{fontSize:10,color:C.gris,marginBottom:10,fontStyle:"italic"}}>
            En version actuelle, votre retour est enregistré localement. Une fois la connexion au compte
            activée, il sera transmis directement à l&apos;équipe YourStone Academy.
          </div>

          <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}>
            <BtnSecondary onClick={()=>{ setShowForm(false); setFbErr(""); }}
              style={{padding:"7px 16px",fontSize:11,color:C.gris}}>
              Annuler
            </BtnSecondary>
            <BtnPrimary onClick={handleSubmit} style={{padding:"7px 18px",fontSize:11}}>
              Envoyer le retour
            </BtnPrimary>
          </div>
        </div>
      )}

      {/* ── Filtres — catégorie + origine (spec §checklist) ──────────── */}
      <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:8,alignItems:"center"}}>
        <span style={{fontSize:10,fontWeight:700,color:C.gris,textTransform:"uppercase",letterSpacing:".08em",marginRight:4}}>Catégorie</span>
        {[{id:"tous",label:"Tous",icon:""},...catEntries.map(([id,c])=>({id,...c}))].map(cat=>{
          const cnt = cat.id==="tous" ? feedbacks.length : feedbacks.filter(f=>f.categorie===cat.id).length;
          const active = filterCat===cat.id;
          return(
            <button type="button" key={cat.id} onClick={()=>setFilterCat(cat.id)}
              style={{display:"flex",alignItems:"center",gap:4,padding:"4px 12px",borderRadius:20,fontSize:11,fontWeight:600,cursor:"pointer",fontFamily:"'Poppins',sans-serif",
                background:active?C.noir:"transparent",color:active?C.blanc:C.gris,
                border:`1px solid ${active?C.noir:C.border}`,transition:"all 0.15s"}}>
              <span>{cat.id==="tous"?"Tous":cat.label}</span>
              <span style={{background:active?"rgba(255,255,255,0.2)":C.fond,color:active?C.blanc:C.gris,borderRadius:10,padding:"0 5px",fontSize:10}}>{cnt}</span>
            </button>
          );
        })}
      </div>
      {/* Filtre origine — distinct du filtre catégorie, spec §checklist */}
      <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:20,alignItems:"center"}}>
        <span style={{fontSize:10,fontWeight:700,color:C.gris,textTransform:"uppercase",letterSpacing:".08em",marginRight:4}}>Origine</span>
        {[["tous","Tous"],["utilisateur","Moi"],["ia","Suggéré par l'IA"]].map(([v,l])=>(
          <button type="button" key={v} onClick={()=>setFilterOrig(v)}
            style={{padding:"4px 12px",borderRadius:20,fontSize:11,fontWeight:600,cursor:"pointer",fontFamily:"'Poppins',sans-serif",
              background:filterOrig===v?C.bleu:"transparent",color:filterOrig===v?C.blanc:C.gris,
              border:`1px solid ${filterOrig===v?C.bleu:C.border}`,transition:"all 0.15s"}}>
            {l}
          </button>
        ))}
      </div>

      {/* ── Liste des retours ─────────────────────────────────────────── */}
      {filtered.length===0?(
        <div style={{background:C.blanc,border:`1px solid ${C.border}`,borderRadius:6,padding:"40px 24px",textAlign:"center"}}>
          <div style={{marginBottom:12}}><IconFeedback size={28} color={C.gris}/></div>
          <div style={{fontSize:14,fontWeight:600,color:C.noir,marginBottom:6}}>
            {feedbacks.length===0?"Aucun retour pour l'instant":"Aucun retour pour ces filtres"}
          </div>
          <div style={{fontSize:13,color:C.gris}}>
            {feedbacks.length===0?"Votre premier retour sera le premier affiché ici.":"Modifiez les filtres pour voir les autres retours."}
          </div>
        </div>
      ):(
        <div style={{display:"flex",flexDirection:"column",gap:12}}>
          {filtered.map(fb=>{
            const cat    = FB_CATEGORIES[fb.categorie]||FB_CATEGORIES.autre;
            const statut = FB_STATUTS[fb.statut]||FB_STATUTS.nouveau;
            const estIA  = (fb.origine||"utilisateur")==="ia";
            return(
              <div key={fb.id} style={{background:C.blanc,border:`1px solid ${cat.border}`,borderRadius:6,padding:"16px 20px",borderLeft:`4px solid ${cat.color}`}}>
                <div style={{display:"flex",justifyContent:"space-between",gap:12}}>
                  <div style={{flex:1,minWidth:0}}>
                    {/* Badges */}
                    <div style={{display:"flex",gap:6,marginBottom:6,flexWrap:"wrap",alignItems:"center"}}>
                      <span style={{fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:3,background:cat.bg,color:cat.color,border:`1px solid ${cat.border}`}}>
                        {cat.label}
                      </span>
                      <span style={{fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:3,background:statut.bg,color:statut.color}}>
                        {statut.label}
                      </span>
                      {fb.priorite==="haute"&&(
                        <span style={{fontSize:10,fontWeight:700,color:"#DC2626"}}>● Priorité haute</span>
                      )}
                      {estIA&&(
                        <span style={{fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:3,background:"#F0F0F0",color:C.gris}}>Suggéré par l&apos;IA</span>
                      )}
                    </div>
                    <div style={{fontSize:13,fontWeight:700,color:C.noir,marginBottom:4}}>{fb.titre}</div>
                    <div style={{fontSize:12,color:C.brun,lineHeight:1.6,marginBottom:6}}>{fb.description}</div>
                    <div style={{fontSize:10,color:C.gris}}>{fb.auteur} · {fmtDate(fb.date)}</div>
                  </div>
                  {/* Bouton ✕ — spec §2, localStorage phase: suppression physique autorisée */}
                  <IBtn onClick={()=>handleDelete(fb.id)} title="Retirer"
                    style={{color:"#DC2626",fontSize:14,flexShrink:0,alignSelf:"flex-start",padding:2}}>
                    ✕
                  </IBtn>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}


// ─── ONGLET SYNTHÈSE IA ───────────────────────────────────────────────────────
function TabSynthese({results, bien, annees, hypotheses, profil, isSimulation=false, simHypotheses}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  // Sprint 17 — contexte structuré transmis au modèle : mode RÉEL de l'étude, modèle de charges, complétude et
  // postes concernés. La complétude vient de evaluerCompletudeCharges (source canonique, Sprint 15), via le module
  // pur ui/synthesePrompt.js. Le prompt reste en français quelle que soit la langue de l'interface (Standard
  // i18n §7/§8) : les libellés de postes sont donc résolus en "fr", indépendamment de `locale`.
  const libellesPostes = Object.fromEntries(POSTES_CHARGES_DETAILLEES.map(([cle,libelle])=>[cle, t(libelle,"fr")]));
  const libellesChamps = Object.fromEntries(CHAMPS_ANNUELS.map(c=>[c, t(CLE_LIBELLE_CHAMP[c],"fr")]));
  const contexteIA = construireContexteSynthese({isSimulation, simHypotheses, libellesPostes, annees, results, outils:{parseNum}, libellesChamps});
  const signatureIA = signatureContexteSynthese(contexteIA);
  const fiabilite = qualifierFiabiliteReponse(contexteIA);
  const graineExport = useGraineExport("synthese");   // Sprint 29 : copie hors écran de l'export HTML amorcée avec la synthèse affichée
  const modeExport   = useModeExport();
  const [loading,   setLoading]   = useState(false);
  const [synthese,  setSynthese]  = useState(graineExport?graineExport.synthese:null);
  const [error,     setError]     = useState(null);
  const [note,      setNote]      = useState(graineExport?graineExport.note:null);
  usePublierEtatExport("synthese",{synthese,note});   // Sprint 29 : texte et note publiés pour l'export HTML (aucun appel IA à l'export)

  // Invalider la synthèse si les données sources changent — ou si le contexte transmis au modèle change
  // (Sprint 17 : mode, complétude des charges ; un passage de "" à 0 ne modifie aucun résultat mais change
  // l'état de complétude, donc l'exactitude d'une synthèse déjà générée).
  useEffect(()=>{
    if(modeExport) return;   // Sprint 29 : la copie hors écran de l'export ne réinitialise jamais la synthèse affichée
    if(synthese){ setSynthese(null); setNote(null); setError(null); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[results, signatureIA]);

  const exploit   = results.filter(r=>r.annee>0);
  const last      = exploit[exploit.length-1];
  const hasData   = exploit.length >= 1 && last?.ebe != null;

  // Construire le prompt pour Claude (Sprint 17 : construction extraite dans ui/synthesePrompt.js, module pur
  // testable ; les valeurs numériques sont reprises à l'identique, fmt et parseNum sont injectés).
  const buildPrompt = () => construirePromptSynthese({contexte:contexteIA, bien, results, hypotheses, profil, outils:{fmt, parseNum}});

  const handleGenerate = async () => {
    if(!hasData) return;
    // Sprint 45 : l'analyse par IA est la seule fonction qui exige le réseau — message explicite hors connexion (les données de l'étude ne sont pas affectées).
    if(typeof navigator!=="undefined" && navigator.onLine===false){ setSynthese(null); setNote(null); setError(tl("synthese.error_offline")); return; }
    setLoading(true);
    setError(null);
    setSynthese(null);
    setNote(null);

    try{
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body: JSON.stringify({
          model:"claude-sonnet-4-6",
          max_tokens:1500,
          messages:[{ role:"user", content: buildPrompt() }],
        }),
      });

      if(!response.ok) throw new Error(`${tl("synthese.error_api")} : ${response.status}`);
      const data = await response.json();
      const text = data.content?.map(b=>b.text||"").join("") || "";

      // Extraire la note
      const noteExtraite = extraireNoteSynthese(text);
      if(noteExtraite!=null) setNote(noteExtraite);

      setSynthese(text);
    } catch(e){
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  // Formater le texte markdown simple en JSX
  const renderText = (text) => {
    if(!text) return null;
    return text.split("\n").map((line,i)=>{
      if(line.startsWith("**") && line.endsWith("**"))
        return <div key={i} style={{fontSize:13,fontWeight:700,color:C.noir,marginTop:i>0?16:0,marginBottom:4}}>{line.replace(/\*\*/g,"")}</div>;
      if(line.startsWith("**"))
        return <div key={i} style={{fontSize:13,fontWeight:700,color:C.noir,marginTop:i>0?14:0,marginBottom:4}}>{line.replace(/\*\*/g,"")}</div>;
      if(line.match(/^NOTE:\s*\d/i))
        return null; // affiché via le badge note
      if(line.trim()==="") return <div key={i} style={{height:6}}/>;
      return <div key={i} style={{fontSize:13,color:C.brun,lineHeight:1.7}}>{line}</div>;
    });
  };

  return(
    <div>
      <div style={S.pageTitle}>{tl("synthese.eyebrow")}</div>
      <div style={S.pageHeading}>{tl("guide.section.synthese")}</div>
      <p style={S.pageSub}>
        {tl(contexteIA.mode===MODES_ETUDE.PROJECTION?"synthese.subtitle_projection":"synthese.subtitle")}
      </p>

      {/* Message si pas de données */}
      {!hasData&&(
        <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",height:"45vh",gap:14,textAlign:"center",padding:"0 40px"}}>
          <div style={{width:56,height:56,borderRadius:"50%",background:`${C.gris}18`,border:`2px dashed ${C.gris}`,display:"flex",alignItems:"center",justifyContent:"center",}}><IcSynthese size={24} color={`${C.gris}`}/></div>
          <div style={{fontSize:15,fontWeight:700,color:C.noir}}>{tl("synthese.empty_title")}</div>
          <div style={{fontSize:13,color:C.gris,maxWidth:380,lineHeight:1.7}}>
            {tl("synthese.empty_text_before")} <strong>{tl("guide.section.comptabilite")}</strong> {tl("synthese.empty_text_after")}
          </div>
        </div>
      )}

      {hasData&&(
        <>
          {/* Résumé du contexte */}
          <div style={{background:C.fond,border:`1px solid ${C.border}`,borderRadius:4,padding:"14px 20px",marginBottom:24,display:"flex",gap:24,flexWrap:"wrap"}}>
            {[
              {l:tl("synthese.ctx_bien"),        v:bien.nom||"—"},
              {l:tl("synthese.ctx_annees"),       v:`${exploit.length} ${exploit.length>1?tl("synthese.ctx_ans"):tl("synthese.ctx_an")} (${bien.annee_exploitation||bien.annee_achat}–${last?.anneeCivile})`},
              {l:tl("perf.caf_cumulee"),          v:fmt.eur(last?.cafCumul),  c:last?.cafCumul>=0?C.vert:C.rose},
              {l:tl("synthese.ctx_dscr_moyen"),   v:exploit.filter(r=>r.dscr).length>0?(exploit.filter(r=>r.dscr).reduce((s,r)=>s+r.dscr,0)/exploit.filter(r=>r.dscr).length).toFixed(2)+"x":"—", c:C.bleu},
              {l:tl("dashboard.kpi_van"),         v:last?.van!=null?fmt.eur(last.van):"—", c:last?.van>=0?C.vert:C.rose},
              {l:"TRI",           v:last?.tri!=null?fmt.pct(last.tri):"—", c:last?.tri>0.05?C.vert:C.or},
            ].map(k=>(
              <div key={k.l}>
                <div style={{fontSize:10,fontWeight:700,letterSpacing:"0.08em",textTransform:"uppercase",color:C.gris}}>{k.l}</div>
                <div style={{fontSize:13,fontWeight:700,color:k.c||C.noir,marginTop:2}}>{k.v}</div>
              </div>
            ))}
          </div>

          {/* Sprint 29 — export HTML : mention explicite lorsque le texte de synthèse n'a pas été généré (le bouton est retiré du document) */}
          {modeExport&&!synthese&&(
            <div data-testid="synthese-export-non-generee" style={{fontSize:12,color:C.gris,fontStyle:"italic",marginBottom:20}}>{tl("exporthtml.synthese_non_generee")}</div>
          )}

          {/* Bouton génération */}
          {!synthese&&!loading&&(
            <BtnPrimary onClick={handleGenerate} style={{gap:10,padding:"12px 28px",fontSize:13,marginBottom:24}}>
              <IcSynthese size={16} color={C.blanc}/>
              {tl("synthese.cta_generer")}
            </BtnPrimary>
          )}

          {/* Loader */}
          {loading&&(
            <div style={{display:"flex",alignItems:"center",gap:12,padding:"20px 0",marginBottom:16}}>
              <div style={{width:20,height:20,borderRadius:"50%",border:`2px solid ${C.or}`,borderTopColor:"transparent",animation:"spin 0.8s linear infinite"}}/>
              <span style={{fontSize:13,color:C.gris}}>{tl("synthese.loading")}</span>
            </div>
          )}

          {/* Erreur */}
          {error&&(
            <div style={{background:"#FEF2F2",border:"1px solid #FECACA",borderRadius:4,padding:"12px 16px",marginBottom:16,fontSize:12,color:"#DC2626",display:"flex",alignItems:"center",flexWrap:"wrap",gap:6}}>
              <IcWarn aria-hidden="true" size={12} color="#DC2626"/>
              <span>{error} — {tl("synthese.error_suffix")}</span>
              <BtnDanger onClick={handleGenerate}
                style={{marginLeft:12,padding:"2px 10px",fontSize:11,background:"transparent",border:"1px solid #DC2626",color:"#DC2626"}}>
                {tl("common.retry")}
              </BtnDanger>
            </div>
          )}

          {/* Résultat */}
          {synthese&&(
            <div>
              {/* Badge note */}
              {note!=null&&(
                <div style={{display:"flex",alignItems:"center",gap:16,marginBottom:24,padding:"16px 24px",background:C.noir,borderRadius:6}}>
                  <div style={{
                    width:64,height:64,borderRadius:"50%",
                    background:note>=7?C.vert:note>=5?C.or:C.rose,
                    display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",flexShrink:0,
                  }}>
                    <span style={{fontSize:20,fontWeight:800,color:C.blanc,lineHeight:1}}>{note}</span>
                    <span style={{fontSize:10,color:"rgba(255,255,255,0.7)",fontWeight:600}}>/10</span>
                  </div>
                  <div>
                    <div style={{fontSize:12,fontWeight:700,color:C.blanc,marginBottom:3}}>{tl("synthese.note_globale")}</div>
                    {/* Sprint 17 — la note n'est jamais présentée comme plus fiable que le contexte ne le permet :
                        Projection aux charges incomplètes = pas de qualificatif flatteur, note provisoire ; Projection = note indicative. */}
                    {fiabilite.afficherQualificatifNote&&(
                      <div style={{fontSize:11,color:"#9A9691",lineHeight:1.5}}>
                        {note>=8?tl("synthese.note_excellent")
                         :note>=6?tl("synthese.note_bon")
                         :note>=5?tl("synthese.note_correct")
                         :tl("synthese.note_a_surveiller")}
                      </div>
                    )}
                    {fiabilite.cleCaveat&&(
                      <div data-testid="synthese-note-caveat" data-niveau={fiabilite.niveau} style={{fontSize:11,color:"#FCA5A5",lineHeight:1.5,marginTop:fiabilite.afficherQualificatifNote?4:0}}>
                        {tl(fiabilite.cleCaveat)}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Texte de la synthèse */}
              <div style={{background:C.blanc,border:`1px solid ${C.border}`,borderRadius:6,padding:"24px 28px",lineHeight:1.7}}>
                {renderText(synthese)}
              </div>

              {/* Regénérer */}
              <div style={{display:"flex",justifyContent:"flex-end",marginTop:16,gap:10}}>
                <div style={{fontSize:11,color:C.gris,alignSelf:"center"}}>
                  {tl("synthese.genere_par")} Return v{APP_VERSION}
                </div>
                <BtnSecondary onClick={handleGenerate} style={{padding:"6px 16px",fontSize:11}}>
                  ↺ {tl("synthese.cta_regenerer")}
                </BtnSecondary>
              </div>
            </div>
          )}
        </>
      )}

      {/* Animation spinner */}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}


// ─── SIGNAL DE COMPLÉTUDE SUR LES VUES DE RÉSULTATS DU RÉTROSPECTIF (Sprint 18) ───
// Rendu UNE SEULE FOIS par App, en tête du contenu (même emplacement que le signal de Projection, jamais les deux :
// les modes sont exclusifs). La décision vient du module pur ui/completudeRetrospectif.js. Ton : informatif, non
// alarmiste ; il distingue indicateurs concernés / sous condition / non concernés et rappelle que les chiffres affichés
// ne sont ni modifiés, ni vérifiés, ni certifiés.
// Sprint 19 — état « Calcul impossible » : remplace les vues de résultats Rétrospectif tant qu'au moins un IS est invalide.
// Aucun résultat partiel, aucun zéro ni tiret à la place des chiffres. Les données saisies ne sont pas modifiées.
function BandeauCalculBloque({invalides, onCorriger, onglet}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  return (
    <div role="alert" data-testid="calcul-bloque-is" style={{...S.infoBox,borderLeftColor:C.rose,background:"#FFF1F2",marginBottom:16}}>
      <div style={{fontSize:14,fontWeight:700,color:C.rose,marginBottom:6}}>⛔ {tl("calculBloque.titre")}</div>
      <div style={{fontSize:12,lineHeight:1.55,marginBottom:6}}>{tl("calculBloque.resultats_indisponibles")}</div>
      <div style={{fontSize:12,lineHeight:1.55,marginBottom:8}}>{tl("calculBloque.explication")}</div>
      <ul data-testid="calcul-bloque-is-annees" style={{margin:"0 0 10px 18px",padding:0,fontSize:12,lineHeight:1.6}}>
        {invalides.map(i=>(
          <li key={i.annee}><strong>An. {i.annee}</strong> · {tl("calculBloque.valeur_saisie")} : « {String(i.brut)} »</li>
        ))}
      </ul>
      {onglet==="synthese"&&<div data-testid="calcul-bloque-synthese" style={{fontSize:12,lineHeight:1.55,marginBottom:8}}>{tl("calculBloque.synthese_indisponible")}</div>}
      <div style={{fontSize:12,lineHeight:1.55,marginBottom:10,color:C.gris}}>{tl("calculBloque.pdf_indisponible")}</div>
      <button type="button" data-testid="calcul-bloque-is-cta" onClick={onCorriger} style={{padding:"6px 14px",fontSize:12,fontWeight:600,border:`1px solid ${C.rose}`,background:"white",color:C.rose,borderRadius:4,cursor:"pointer"}}>{tl("calculBloque.cta")}</button>
    </div>
  );
}

function BandeauCompletudeRetrospectif({signal, onOuvrirComptabilite}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const c = signal.constats;
  const MAX = 6;
  const liste = (arr) => arr.slice(0,MAX).map(a=>`An. ${a}`).join(", ") + (arr.length>MAX ? ` ${tl("retroSignal.et_autres").replace("{n}", String(arr.length-MAX))}` : "");
  const fam = (ids) => ids.map(f=>tl("retroSignal.fam."+f)).join(" ; ");
  const ligne = {margin:"2px 0"};
  return (
    <div role="status" data-testid="retro-signal-resultats" data-onglet={signal.onglet}
      style={{...S.infoBox,borderLeftColor:C.or,background:"#FFFBEB",marginBottom:16,display:"flex",flexWrap:"wrap",alignItems:"center",gap:"8px 16px"}}>
      <div style={{flex:"1 1 320px",minWidth:0,fontSize:12,lineHeight:1.55,overflowWrap:"anywhere"}}>
        <strong>⚠ {tl("retroSignal.titre")}</strong>
        {c.chargesAbsentes.length>0&&<div style={ligne} data-testid="retro-signal-charges"><strong>{tl("retroSignal.charges_absentes")}</strong> {liste(c.chargesAbsentes)}</div>}
        {c.anneesVides.length>0&&<div style={ligne} data-testid="retro-signal-vides"><strong>{tl("retroSignal.annees_vides")}</strong> {liste(c.anneesVides)}</div>}
        {c.trous.length>0&&<div style={ligne} data-testid="retro-signal-trous"><strong>{tl("retroSignal.trous")}</strong> {liste(c.trous)}</div>}
        {c.invalides.length>0&&(
          <div style={ligne} data-testid="retro-signal-invalides"><strong>{tl("retroSignal.invalides")}</strong>{" "}
            {c.invalides.slice(0,MAX).map(i=>`An. ${i.annee} · ${tl(CLE_LIBELLE_CHAMP[i.cle])} (« ${String(i.brut)} » ${tl("retroSignal.lu_comme")} ${fmt.eur(i.lu)})`).join(" ; ")}
            {c.invalides.length>MAX?` ${tl("retroSignal.et_autres").replace("{n}", String(c.invalides.length-MAX))}`:""}
          </div>
        )}
        <div style={{...ligne,marginTop:6}} data-testid="retro-signal-concernes"><strong>{tl("retroSignal.concernes")}</strong> {fam(signal.perimetre.concernes)}.</div>
        {signal.perimetre.conditionnelles.length>0&&(
          <div style={ligne} data-testid="retro-signal-conditionnels"><strong>{tl("retroSignal.conditionnels")}</strong> {signal.perimetre.conditionnelles.map(f=>`${tl("retroSignal.fam."+f)} ${tl(f==="is"?"retroSignal.cond.is":"retroSignal.cond.capital")}`).join(" ; ")}.</div>
        )}
        <div style={ligne} data-testid="retro-signal-non-concernes"><strong>{tl("retroSignal.non_concernes")}</strong> {fam(signal.perimetre.nonConcernes)}.</div>
        <div style={{...ligne,color:C.gris}}>{tl("retroSignal.limite")}</div>
      </div>
      <BtnSecondary onClick={onOuvrirComptabilite} data-testid="retro-signal-cta" aria-label={tl("retroSignal.cta_aria")} style={{flexShrink:0}}>
        {tl("retroSignal.cta")} →
      </BtnSecondary>
    </div>
  );
}

// ─── SIGNAL « CHARGES INCOMPLÈTES » SUR LES VUES DE RÉSULTATS (Sprint 16) ────
// Rendu UNE SEULE FOIS par App, en tête du contenu, pour les six vues de résultats d'une Projection :
// pas de bandeau répété par onglet. La décision (quand / quels postes / quel périmètre) vient du module
// pur ui/signalChargesResultats.js, qui réutilise evaluerCompletudeCharges : aucune règle recopiée ici.
// Sémantique role="status" (région d'information, non bloquante) ; ⚠ + texte : pas uniquement la couleur.
function BandeauChargesIncompletes({signal, onOuvrirHypotheses}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const libelles = cles => cles.map(k=>tl(POSTES_CHARGES_DETAILLEES.find(([c])=>c===k)[1])).join(", ");
  return (
    <div role="status" data-testid="charges-signal-resultats" data-onglet={signal.onglet}
      style={{...S.infoBox,borderLeftColor:"#DC2626",background:"#FFF5F5",marginBottom:16,display:"flex",flexWrap:"wrap",alignItems:"center",gap:"8px 16px"}}>
      <div style={{flex:"1 1 320px",minWidth:0,fontSize:12,lineHeight:1.55,overflowWrap:"anywhere"}}>
        <strong>⚠ {tl("chargesSignal.titre")}</strong>{" "}
        {signal.postesVides.length>0&&<span data-testid="charges-signal-manquants">{tl("chargesSignal.manquants")} {libelles(signal.postesVides)}. </span>}
        {signal.postesInvalides.length>0&&<span data-testid="charges-signal-invalides">{tl("chargesSignal.invalides")} {libelles(signal.postesInvalides)}. </span>}
        {tl("chargesSignal.explication")}{" "}
        <span style={{color:C.gris}}>{tl(signal.clePerimetre)}</span>
      </div>
      <BtnSecondary onClick={onOuvrirHypotheses} data-testid="charges-signal-cta" aria-label={tl("chargesSignal.cta_aria")} style={{flexShrink:0}}>
        {tl("chargesSignal.cta")} →
      </BtnSecondary>
    </div>
  );
}

// ─── ONGLET HYPOTHÈSES SIMULATION ────────────────────────────────────────────
// Sprint 14 — [clé legacy du montant initial, clé i18n du libellé métier existant (onglet comptabilité)].
const POSTES_CHARGES_DETAILLEES = [
  ["charges_copro_initiales","compta.label_charges_copro"],
  ["assurance_pno_initiale","compta.label_assurance_pno"],
  ["honoraires_gerance_initiales","compta.label_honoraires_gerance"],
  ["gli_initiales","compta.label_gli"],
  ["taxe_fonciere_initiale","compta.label_taxe_fonciere"],
];

function TabSimHypotheses({simHypotheses, setSimHypotheses, bien, focusChargesNonce=0, onFocusChargesDone}){
  const isMobile = useIsMobile();
  // Sprint 15 — correctif : `tl` était utilisé (libellés des cinq postes) sans être défini dans ce composant
  // (ReferenceError « tl is not defined » à l'ouverture de l'onglet). Même pattern que les autres onglets.
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const set = k => v => setSimHypotheses(prev=>({...prev,[k]:v}));
  const hyp = simHypotheses || initSimHypotheses();
  // Sprint 36 — amortissements par composants : les quatre composants par défaut si l'étude n'en porte pas encore ; tableau borné à l'horizon.
  const amortComposants = normaliserComposants(hyp.amort_composants);
  const majComposant = (i,cle,v)=>setSimHypotheses(prev=>{
    const base = prev || initSimHypotheses();
    const liste = normaliserComposants(base.amort_composants).map((c,j)=>j===i?{...c,[cle]:v}:c);
    return {...base, amort_composants:liste};
  });
  const planAmort = planAmortissements(hyp.base_amortissable, amortComposants, parseNum(hyp.duree_projection)||20);
  // Sprint 15 — état de complétude des cinq postes et confirmation de bascule (ancien modèle → détaillé).
  // `bascule` = saisie EN ATTENTE de confirmation ({cle, valeur}) : rien n'est écrit tant qu'elle n'est pas confirmée.
  const [bascule, setBascule] = useState(null);
  const [resetChamps, setResetChamps] = useState(0); // remonte les champs après une annulation (réaffiche la valeur persistée)
  const completude = evaluerCompletudeCharges(hyp);
  // Sprint 16 — arrivée depuis le CTA des vues de résultats : amener la section Charges à l'écran (une seule
  // fois, la demande est ensuite acquittée). Aucune écriture, aucune modification des saisies.
  const sectionChargesRef = useRef(null);
  useEffect(()=>{
    if(focusChargesNonce>0 && sectionChargesRef.current){
      sectionChargesRef.current.scrollIntoView({block:"start"});
      sectionChargesRef.current.focus({preventScroll:true});
      if(onFocusChargesDone) onFocusChargesDone();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[focusChargesNonce]);
  const setPoste = cle => v => {
    const r = traiterSaisiePoste(hyp, cle, v);
    if (r.action === "ecrire") { setSimHypotheses(prev=>({...prev,[cle]:v})); return; }
    if (r.action === "confirmer") { setBascule({cle, valeur:r.valeur}); return; }
    setBascule(null); setResetChamps(n=>n+1); // "ignorer" : valeur vide sur ancien modèle, rien à écrire
  };
  const confirmerBascule = () => {
    if (!bascule) return;
    const {cle, valeur} = bascule;
    setSimHypotheses(prev=>appliquerBasculeDetaillee(prev, cle, valeur));
    setBascule(null);
  };
  const annulerBascule = () => { setBascule(null); setResetChamps(n=>n+1); };
  const libellesPostes = cles => cles.map(k=>tl(POSTES_CHARGES_DETAILLEES.find(([c])=>c===k)[1])).join(", ");

  const loyerMensuel = parseNum(hyp.loyer_initial);   // HC
  // Sprint 24C : le loyer CC (HC + charges mensuelles) est la base des revenus locatifs de la projection (année 1 = CC × 12, avant vacance).
  const loyerCC      = loyerMensuelCC(hyp.loyer_initial, hyp.charges_mensuelles);
  const loyerAnnuel  = loyerCC.cc * 12;
  const loyerNet     = loyerAnnuel * (1 - parseNum(hyp.taux_vacance)/100);
  const loyerNetHC   = loyerMensuel * 12 * (1 - parseNum(hyp.taux_vacance)/100);   // base de l'ancien modèle « % des loyers » (abandonné)
  // Sprint 14 — charges détaillées : cinq montants annuels (année 1). Modèle détaillé ⇔ au moins une des
  // cinq hypothèses est présente (même vide) ; sinon ancienne projection (pourcentage des loyers, compatibilité).
  const chargesDetaillees = POSTES_CHARGES_DETAILLEES.some(([k])=>hyp[k]!==undefined&&hyp[k]!==null);
  const chargesDetailAnn  = POSTES_CHARGES_DETAILLEES.reduce((t,[k])=>t+parseNum(hyp[k]),0);
  const chargesCourantesAnn = chargesDetaillees ? chargesDetailAnn : loyerNetHC * parseNum(hyp.charges_pct_loyers)/100;
  const travauxRecurrentsAnn = parseNum(hyp.travaux_annuels);
  // Sprint 24B : « Charges annuelles estimées » = charges courantes + travaux récurrents annuels (comme le moteur :
  // charges_exploit = charges courantes + travaux). Les travaux sont comptés UNE fois : l'EBE ne les soustrait plus à part.
  const chargesAnn   = chargesAnnuellesEstimees(chargesCourantesAnn, travauxRecurrentsAnn);
  const ebeEstime    = loyerNet - chargesAnn;
  const prixAchat    = parseNum(bien.prix_achat);
  const coutTotal    = coutTotalAcquisition(bien);
  const rendBrut     = coutTotal>0&&loyerAnnuel>0?loyerAnnuel/coutTotal:null;
  const rendNet      = coutTotal>0&&ebeEstime>0?ebeEstime/coutTotal:null;

  return(
    <div>
      <div style={S.pageTitle}>SIMULATION · HYPOTHÈSES</div>
      <div style={S.pageHeading}>Paramètres de projection</div>
      <p style={S.pageSub}>
        Ces hypothèses alimentent le moteur de simulation. Elles remplacent la saisie comptable année par année.
        Toutes les données comptables sont <strong>calculées automatiquement</strong>.
      </p>

      {/* Durée */}
      <div style={S.section}>
        <SectionTitle color={C.or}>Durée de projection</SectionTitle>
        <div style={S.grid(3,isMobile)}>
          <Field label="Nombre d'années à projeter" required hint="Généralement 15 à 25 ans pour un investissement immobilier">
            <Input value={hyp.duree_projection} onChange={set("duree_projection")} placeholder="20" suffix="ans"/>
          </Field>
          <CalcField label="Horizon de projection"
            value={bien.annee_exploitation&&hyp.duree_projection
              ? `${bien.annee_exploitation} → ${parseNum(bien.annee_exploitation)+parseNum(hyp.duree_projection)-1}`
              : "—"}
            hint="Première à dernière année simulée"/>
        </div>
      </div>

      {/* Revenus */}
      <div style={S.section}>
        <SectionTitle color={C.vert}>Revenus locatifs</SectionTitle>
        <div style={S.grid(3,isMobile)}>
          <Field label="Loyer mensuel HC (An. 1)" required hint="HC = hors charges — première année d'exploitation">
            <Input value={hyp.loyer_initial} onChange={set("loyer_initial")} placeholder="450" suffix="€/mois"/>
          </Field>
          <Field label="Charges mensuelles" hint="Charges refacturées au locataire en plus du loyer HC : incluses dans le loyer CC, base des revenus locatifs">
            <Input value={hyp.charges_mensuelles??""} onChange={set("charges_mensuelles")} placeholder="0" suffix="€/mois"/>
          </Field>
          <CalcField label="Loyer mensuel CC" value={loyerCC.renseigne?fmt.eur(loyerCC.cc)+"/mois":"—"}
            hint="CC = charges comprises : Loyer HC + Charges mensuelles. Base des revenus locatifs de la projection (avant vacance et revalorisation)." color={C.vert}/>
          <Field label="Revalorisation annuelle du loyer" hint="Indexation annuelle des loyers uniquement — ex: 1.5 % (IRL moyen)">
            <Input value={hyp.revalorisation_loyer} onChange={set("revalorisation_loyer")} placeholder="1.5" suffix="%/an"/>
          </Field>
          <Field label="Taux de vacance locative" hint="% du temps sans locataire — ex: 5 % ≈ 18 jours/an">
            <Input value={hyp.taux_vacance} onChange={set("taux_vacance")} placeholder="5" suffix="%"/>
          </Field>
          {loyerCC.cc>0&&(
            <CalcField label="Loyer annuel brut" value={fmt.eur(loyerAnnuel)+"/an"} hint="Loyer mensuel CC × 12" color={C.vert}/>
          )}
          {loyerCC.cc>0&&(
            <CalcField label="Loyer annuel après vacance" value={fmt.eur(loyerNet)+"/an"} hint={`Après ${hyp.taux_vacance}% de vacance`} color={C.vert}/>
          )}
          {rendBrut&&(
            <CalcField label="Rendement brut estimé" value={fmt.pct(rendBrut,2)}
              hint="Loyer brut / Coût total"
              color={rendBrut>0.07?C.vert:rendBrut>0.05?C.or:C.rose}/>
          )}
        </div>
      </div>

      {/* Charges */}
      <div style={S.section} ref={sectionChargesRef} tabIndex={-1} id="charges-exploitation" data-testid="section-charges">
        <SectionTitle color={C.rose}>Charges d'exploitation</SectionTitle>
        <div data-testid="charges-modele" data-modele={completude.modele} style={{...S.infoBox,borderLeftColor:C.rose,marginBottom:16}}>
          {chargesDetaillees
            ? <><strong>Modèle détaillé actif.</strong> Saisissez le montant annuel de chaque poste pour la première année de projection (hors travaux). Chaque poste est revalorisé chaque année selon le taux de revalorisation des charges, indépendamment de la revalorisation des loyers. Un poste laissé vide est compté pour 0 € dans le calcul : saisissez 0 si le poste est réellement nul.</>
            : <><strong>Ancien modèle actif (compatibilité).</strong> Les charges sont calculées en pourcentage des loyers effectivement encaissés (après vacance). Dès que vous saisirez un des cinq montants ci-dessous et confirmerez, le modèle détaillé remplacera ce pourcentage.</>}
        </div>

        {/* Avertissement d'incomplétude — permanent (pas une notification fugace), tant que les cinq postes ne sont pas valides */}
        {completude.avertir&&(
          <div role="alert" data-testid="charges-incompletes" style={{...S.infoBox,borderLeftColor:"#DC2626",background:"#FFF5F5",marginBottom:16}}>
            <strong>⚠ Charges incomplètes — simulation non complète.</strong>{" "}
            {completude.postesVides.length>0&&<>Non renseigné : {libellesPostes(completude.postesVides)}. </>}
            {completude.postesInvalides.length>0&&<>Montant invalide (nombre positif ou 0 attendu) : {libellesPostes(completude.postesInvalides)}. </>}
            Les postes non renseignés sont comptés pour 0 € dans le calcul courant : les indicateurs (EBE, rendement, cash-flow…) peuvent être surestimés. Renseignez chaque poste, ou saisissez 0 pour un poste réellement nul — « non renseigné » et « 0 €/an » ne sont pas équivalents.
          </div>
        )}
        {completude.complet&&(
          <div data-testid="charges-renseignees" style={{...S.infoBox,borderLeftColor:C.vert,marginBottom:16}}>
            <strong>✓ Charges renseignées</strong> — les cinq postes ont une valeur explicite{completude.postesZero.length>0?` (dont ${completude.postesZero.length} à 0 €/an saisi volontairement)`:""}.
          </div>
        )}

        {/* Confirmation de bascule (ancien modèle → modèle détaillé) — inline, annulable, rien n'est écrit avant confirmation */}
        {bascule&&(
          <div role="alertdialog" aria-label="Confirmer le passage au modèle détaillé" data-testid="bascule-confirmation" style={{...S.infoBox,borderLeftColor:C.or,background:"#FFFBEB",marginBottom:16}}>
            <strong>Passer au modèle détaillé des charges ?</strong>
            <div style={{margin:"6px 0 12px"}}>
              Cette projection utilise encore le pourcentage historique des loyers. Dès confirmation, ce pourcentage ne sera <strong>plus utilisé</strong> : seuls les cinq montants détaillés compteront. Les postes laissés vides compteront pour 0 € et devront être renseignés (ou mis explicitement à 0). Annuler conserve l'ancien modèle et n'enregistre pas votre saisie.
            </div>
            <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
              <BtnPrimary onClick={confirmerBascule} data-testid="bascule-confirmer">Confirmer le passage au modèle détaillé</BtnPrimary>
              <BtnSecondary onClick={annulerBascule} data-testid="bascule-annuler">Annuler</BtnSecondary>
            </div>
          </div>
        )}

        <div style={S.grid(3,isMobile)}>
          {POSTES_CHARGES_DETAILLEES.map(([cle,libelle])=>{
            const enAttente = bascule&&bascule.cle===cle;
            const valeur = enAttente ? bascule.valeur : (hyp[cle]??"");
            const vide = completude.postesVides.includes(cle);
            const invalide = completude.postesInvalides.includes(cle);
            const zero = completude.postesZero.includes(cle);
            const hint = !chargesDetaillees ? "Montant annuel, année 1"
              : vide ? "Non renseigné — compté pour 0 € dans le calcul"
              : zero ? "Renseigné : 0 €/an (explicitement nul)"
              : "Montant annuel, année 1";
            return (
              <Field key={cle+"-"+resetChamps} label={tl(libelle)} hint={hint}
                valid={chargesDetaillees&&!invalide ? !vide : undefined}
                error={invalide?"Montant invalide : saisissez un nombre positif ou 0":undefined}>
                <Input value={valeur} onChange={setPoste(cle)} placeholder={chargesDetaillees?"Non renseigné":"0"} suffix="€/an" error={invalide}/>
              </Field>
            );
          })}
        </div>
        <div style={{...S.grid(3,isMobile),marginTop:16}}>
          <Field label="Revalorisation annuelle des charges" hint="Indexation annuelle de tous les postes de charges (cinq postes + travaux récurrents), indépendante de la revalorisation du loyer — 0 = charges constantes. Vide = suit le taux du loyer (ancien comportement)">
            <Input value={hyp.revalorisation_charges??""} onChange={set("revalorisation_charges")} placeholder="0" suffix="%/an"/>
          </Field>
          <Field label="Travaux récurrents annuels" hint="Budget travaux / entretien, année 1 (optionnel, en plus des charges ; indexé au taux de revalorisation des charges)">
            <Input value={hyp.travaux_annuels} onChange={set("travaux_annuels")} placeholder="0" suffix="€/an"/>
          </Field>
          {(chargesDetaillees?chargesAnn>0:loyerNet>0)&&(
            <CalcField label="Charges annuelles estimées" value={fmt.eur(chargesAnn)+"/an"}
              hint={(chargesDetaillees?("Somme des postes renseignés (année 1)"+(completude.avertir?" — ⚠ incomplet":"")):`${hyp.charges_pct_loyers}% de ${fmt.eur(loyerNet)}`)+(travauxRecurrentsAnn>0?` + travaux récurrents ${fmt.eur(travauxRecurrentsAnn)}`:"")} color={C.rose}/>
          )}
          {ebeEstime>0&&rendNet&&(
            <CalcField label="EBE estimé An.1" value={fmt.eur(ebeEstime)+"/an"}
              hint={"Loyers − Charges annuelles estimées (travaux récurrents inclus)"+(completude.avertir?" — ⚠ peut être surestimé (charges incomplètes)":"")} color={C.vert}/>
          )}
          {rendNet&&(
            <CalcField label="Rendement net estimé" value={fmt.pct(rendNet,2)}
              hint={"EBE / Coût total"+(completude.avertir?" — ⚠ peut être surestimé (charges incomplètes)":"")}
              color={rendNet>0.05?C.vert:rendNet>0.03?C.or:C.rose}/>
          )}
        </div>
      </div>

      {/* Amortissements par composants (Sprint 36) — remplace l'ancienne section « Amortissement comptable » (dotation saisie / théorique) */}
      <div style={S.section} data-testid="amort-section">
        <SectionTitle color={C.or}>Amortissements par composants</SectionTitle>
        <p style={{...S.pageSub,marginBottom:12,fontSize:11}}>
          Amortissement linéaire : dotation annuelle = base × pourcentage ÷ durée, constante de l'An.1 à la fin de la durée du composant. Cette dotation alimente le résultat, l'IS et la CAF de la projection.
        </p>
        <div style={S.grid(3,isMobile)}>
          <Field label="Base amortissable" hint="Saisie libre, 0 par défaut. Excluez le terrain (non amortissable) : aucun calcul automatique à partir du prix d'achat.">
            <Input value={hyp.base_amortissable??""} onChange={set("base_amortissable")} placeholder="0" suffix="€"/>
          </Field>
        </div>
        <div style={{overflowX:"auto",marginTop:12}}>
          <table data-testid="amort-composants" style={{...S.table,fontSize:12}}>
            <thead style={S.thead}><tr>
              <th style={S.th}>Composant</th>
              <th style={S.thRight}>Part</th>
              <th style={S.thRight}>Durée</th>
              <th style={S.thRight}>Dotation / an</th>
            </tr></thead>
            <tbody>
              {amortComposants.map((c,i)=>(
                <tr key={c.id} data-testid={`amort-composant-${c.id}`}>
                  <td style={S.tdLabel}>{c.label}</td>
                  <td style={{...S.tdRight,minWidth:96}}><Input value={c.pct??""} onChange={v=>majComposant(i,"pct",v)} placeholder="0" suffix="%"/></td>
                  <td style={{...S.tdRight,minWidth:96}}><Input value={c.duree??""} onChange={v=>majComposant(i,"duree",v)} placeholder="0" suffix="ans"/></td>
                  <td style={S.tdRight} data-testid={`amort-dotation-${c.id}`}>{eurSansSymbole(planAmort.lignes[i].valeurs[1]??0)}</td>
                </tr>
              ))}
              <tr style={{background:C.fond}}>
                <td style={S.tdTotal}>Total</td>
                <td style={S.tdTotalRight} data-testid="amort-total-pct">{fmt.pct(planAmort.totalPct/100,0)}</td>
                <td style={S.tdTotalRight}></td>
                <td style={S.tdTotalRight} data-testid="amort-total-dotation-an1">{eurSansSymbole(planAmort.total[1]??0)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div data-testid="amort-note-pct" style={{fontSize:11,color:C.gris,marginTop:6}}>
          Le total des parts est libre (90 % par défaut) : il n'est ni forcé à 100 %, ni normalisé, ni bloquant.
        </div>
        {/* Tableau des dotations : postes en lignes, années en colonnes, limité à l'horizon de la projection */}
        <div style={{fontSize:11,color:C.gris,margin:"16px 0 6px"}}>Dotations annuelles sur l'horizon de projection ({planAmort.horizon} an{planAmort.horizon>1?"s":""}) — € </div>
        <div style={{overflowX:"auto"}}>
          <table data-testid="amort-tableau" style={{...S.table,fontSize:12}}>
            <thead style={S.thead}><tr>
              <th style={{...S.th,position:"sticky",left:0,zIndex:2,background:C.noir}}>Composant</th>
              {planAmort.total.map((_,a)=><th key={a} style={{...S.thRight,whiteSpace:"nowrap"}}>An.{a}</th>)}
            </tr></thead>
            <tbody>
              {planAmort.lignes.map(l=>(
                <tr key={l.id} data-testid={`amort-row-${l.id}`}>
                  <td style={{...S.tdLabel,position:"sticky",left:0,zIndex:1,background:C.blanc,whiteSpace:"nowrap"}}>{l.label}</td>
                  {l.valeurs.map((v,a)=><td key={a} data-annee={a} style={{...S.tdRight,whiteSpace:"nowrap",color:v>0?C.noir:C.border}}>{v>0?eurSansSymbole(v):"0"}</td>)}
                </tr>
              ))}
              <tr data-testid="amort-row-total" style={{background:C.fond}}>
                <td style={{...S.tdTotal,position:"sticky",left:0,zIndex:1,background:C.fond,whiteSpace:"nowrap"}}>Total des dotations</td>
                {planAmort.total.map((v,a)=><td key={a} data-annee={a} style={{...S.tdTotalRight,whiteSpace:"nowrap"}}>{v>0?eurSansSymbole(v):"0"}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* IS */}
      <div style={S.section}>
        <SectionTitle color={C.bleu}>Charges financières (An. 1)</SectionTitle>
        <p style={{...S.pageSub,marginBottom:12,fontSize:11}}>
          Saisissez les montants de la première année d'emprunt. Return calcule automatiquement l'évolution sur la durée de projection via le tableau d'amortissement théorique du prêt.
        </p>
        <div style={S.grid(3,isMobile)}>
          <Field label="Intérêts d'emprunt An. 1" required hint="Montant des intérêts la première année — lisible sur votre tableau d'amortissement bancaire">
            <Input value={hyp.interets_annee1} onChange={set("interets_annee1")} placeholder="4 200" suffix="€/an"/>
          </Field>
          <Field label="Capital remboursé An. 1" required hint="Capital amorti la première année (hors intérêts)">
            <Input value={hyp.capital_annee1} onChange={set("capital_annee1")} placeholder="3 600" suffix="€/an"/>
          </Field>
          {parseNum(hyp.interets_annee1)>0&&parseNum(hyp.capital_annee1)>0&&(
            <CalcField
              label="Annuité An. 1"
              value={fmt.eur(parseNum(hyp.interets_annee1)+parseNum(hyp.capital_annee1))+"/an"}
              hint={`Soit ${fmt.eur((parseNum(hyp.interets_annee1)+parseNum(hyp.capital_annee1))/12)}/mois`}
              color={C.bleu}/>
          )}
        </div>
      </div>

      {/* Fiscalité IS */}
      <div style={S.section}>
        <SectionTitle color={C.gris}>Fiscalité IS</SectionTitle>
        <div style={S.grid(3,isMobile)}>
          <Field label="Taux IS réduit" hint="15% sur les premiers 42 500€">
            <Input value={hyp.taux_is} onChange={set("taux_is")} placeholder="15" suffix="%"/>
          </Field>
          <Field label="Seuil IS réduit">
            <Input value={hyp.taux_is_seuil} onChange={set("taux_is_seuil")} placeholder="42500" suffix="€"/>
          </Field>
          <CalcField label="Taux IS normal" value="25 %" hint="Au-delà du seuil PME" color={C.or}/>
        </div>
      </div>
    </div>
  );
}

// ─── ONGLET PERFORMANCE ───────────────────────────────────────────────────────
function TabPerformance({results, isSimulation}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const isMobile = useIsMobile();
  const graineExport = useGraineExport("perf");   // Sprint 29 : copie hors écran de l'export HTML amorcée avec la sélection affichée
  const [anneeSel, setAnneeSel] = useState(graineExport?graineExport.anneeSel:null);   // Sprint 28 : année analysée (locale à l'écran, aucune persistance) ; null = défaut (An.1)
  const [vue, setVue] = useState(graineExport?graineExport.vue:"synthese");   // Sprint 27 : « Synthèse » par défaut ; sélection locale à l'écran (aucune persistance)
  usePublierEtatExport("perf",{anneeSel,vue});   // Sprint 29 : sélection d'affichage publiée pour l'export HTML (jamais persistée)
  // Grille des KPI adaptée à la largeur RÉELLEMENT disponible (la sidebar déployée ou rétractée et la fenêtre la font varier) : 4 / 2 / 1 colonnes.
  const kpiGridRef = useRef(null);
  const [kpiCols, setKpiCols] = useState(4);
  useLayoutEffect(()=>{
    const el = kpiGridRef.current;
    if(!el || typeof ResizeObserver==="undefined") return undefined;
    const maj = (w)=>setKpiCols(w>=900?4:w>=440?2:1);
    maj(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries)=>{ for(const e of entries) maj(e.contentRect.width); });
    ro.observe(el);
    return ()=>ro.disconnect();
  },[vue]);
  // Sprint 28 : si l'étude ou ses résultats changent et que l'année choisie n'existe plus, retour automatique à An.1 (sinon 1re année disponible).
  useEffect(()=>{
    const r = resoudreAnneeSelectionnee(results, anneeSel);
    if(r!==anneeSel) setAnneeSel(r);
  },[results,anneeSel]);
  if(!results||results.length<=1) return(
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",height:"52vh",gap:14,textAlign:"center",padding:"0 40px"}}>
      <div style={{width:56,height:56,borderRadius:"50%",background:`${C.or}18`,border:`2px dashed ${C.or}`,display:"flex",alignItems:"center",justifyContent:"center",}}><IcPerf size={24} color={`${C.or}`}/></div>
      <div style={{fontSize:15,fontWeight:700,color:C.noir}}>{tl("perf.empty_title")}</div>
      <div style={{fontSize:13,color:C.gris,maxWidth:380,lineHeight:1.7}}>
        {isSimulation
          ? <>{tl("perf.empty_sim_before")} <strong>{tl("nav.hypotheses_sim")}</strong> {tl("perf.empty_sim_after")}</>
          : <>{tl("perf.empty_real_before")} <strong>{tl("guide.section.comptabilite")}</strong> {tl("perf.empty_real_mid")}<br/>{tl("perf.empty_real_after")}</>
        }
      </div>
      <div style={{...S.tag(C.or),marginTop:4,fontSize:11}}>{tl("perf.empty_cta_prefix")} {isSimulation?tl("nav.hypotheses_sim"):tl("guide.section.comptabilite")}</div>
    </div>
  );
  const annees=results.filter(r=>r.annee>=0);
  // Sprint 27 : toutes les valeurs de la Synthèse viennent directement des résultats du moteur (ui/performanceSynthese.js, aucune formule).
  const res = resumePerformance(results, anneeSel);
  const unitAns = res.nbExploitation>1 ? tl("perf.unit_ans") : tl("perf.unit_an");
  const periodeTxt = res.debutCivile===res.finCivile ? `${res.debutCivile}` : `${res.debutCivile}–${res.finCivile}`;
  const segBtn = (id, label) => (
    <button type="button" data-testid={`perf-view-${id}`} aria-pressed={vue===id} onClick={()=>setVue(id)}
      style={{minHeight:40,padding:"0 18px",border:"none",cursor:"pointer",fontFamily:"'Poppins','Segoe UI',Arial,sans-serif",fontSize:13,fontWeight:vue===id?700:500,
        background:vue===id?C.noir:"transparent",color:vue===id?C.blanc:C.brun,borderRadius:4,whiteSpace:"nowrap"}}>
      {label}
    </button>
  );
  // Sprint 28 — styles denses du Détail comptable (PRÉSENTATION uniquement : mêmes lignes, mêmes valeurs, même format fmt.eur).
  const PADX = isMobile ? 8 : 5;
  const dTh = (extra={}) => ({...S.thRight, padding:`8px ${PADX}px`, fontSize:10.5, letterSpacing:"0.02em", whiteSpace:"nowrap", lineHeight:1.25, ...extra});
  const dThLabel = {...S.th, padding:`8px ${PADX+4}px`, position:"sticky", left:0, zIndex:3, background:C.noir, letterSpacing:"0.04em", whiteSpace:"nowrap"};
  const dTd = (base, extra={}) => ({...base, padding:`6px ${PADX}px`, fontSize:12, fontVariantNumeric:"tabular-nums", whiteSpace:"nowrap", ...extra});
  const dLabel = (base, bg, extra={}) => ({...base, padding:`6px ${PADX+4}px`, fontSize:12, position:"sticky", left:0, zIndex:1, background:bg, whiteSpace:"nowrap", boxShadow:"1px 0 0 "+C.border, ...extra});
  const BG_ZEBRA = "#F6F4F1", BG_AN0 = "#FBF1F3", BG_AN0_TOT = "#F2E8EA";
  return(
    <div>
      <div style={S.pageTitle}>{tl("perf.page_title")}</div>
      <div style={S.pageHeading}>{tl("perf.page_heading")}</div>
      <p style={S.pageSub}>{tl("perf.page_sub")}</p>

      {/* Contexte de lecture : type de données, nombre d'années d'exploitation (An.0 exclu), période couverte */}
      <div data-testid="perf-contexte" style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:"6px 12px",marginBottom:16,padding:"8px 14px",borderRadius:"0 4px 4px 0",
        background:isSimulation?"#7C3AED10":`${C.or}12`,border:`1px solid ${isSimulation?"#7C3AED40":`${C.or}50`}`,borderLeft:`3px solid ${isSimulation?"#7C3AED":C.or}`}}>
        <span data-testid="perf-badge" style={{...S.tag(isSimulation?"#7C3AED":C.or),fontSize:11}}>{isSimulation?tl("perf.badge_projection"):tl("perf.badge_retro")}</span>
        <span style={{fontSize:11,fontWeight:600,color:isSimulation?"#7C3AED":C.brun}}>{isSimulation?tl("perf.sim_banner"):tl("perf.ctx_retro_note")}</span>
        <span data-testid="perf-periode" style={{fontSize:11,color:C.gris}}>{res.nbExploitation} {unitAns} {tl("perf.ctx_exploitation")} · {tl("perf.ctx_periode")} {periodeTxt}</span>
      </div>

      {/* Contrôle segmenté interne : deux niveaux de lecture (pas de nouvel onglet de navigation) */}
      <div role="group" aria-label={tl("perf.view_group_label")} data-testid="perf-view-toggle"
        style={{display:"inline-flex",gap:2,padding:3,background:C.fond,border:`1px solid ${C.border}`,borderRadius:6,marginBottom:20,maxWidth:"100%"}}>
        {segBtn("synthese", tl("perf.view_synthese"))}
        {segBtn("detail", tl("perf.view_detail"))}
      </div>

      {vue==="synthese"&&(()=>{
        const yr = (k)=>`${tl("perf.kpi_annee")} ${k.anneeCivile} (An.${k.annee})`;
        const tr = (k)=>k.delta!==null ? {trend:k.delta, trendLabel:`${tl("perf.kpi_vs_prev")} (${k.anneePrecedenteCivile})`} : {trend:null};
        const coul = (v)=>v!==null&&v<0?C.rose:C.vert;
        const kc = res.cafCumul;
        const alt = tl("perf.chart_alt").replace("{debut}",res.debutCivile).replace("{fin}",res.finCivile).replace("{sel}",res.ebe.anneeCivile)
          .replace("{ebe}",fmt.eur(res.ebe.valeur)).replace("{rn}",fmt.eur(res.resultat_net.valeur)).replace("{caf}",fmt.eur(res.caf.valeur));
        const c = res.courbe;
        const series = [
          { label:"EBE (€)",          color:C.or,   values:c.labels.map((x,i)=>({x,y:c.ebe[i]})) },
          { label:`${tl("compta.label_resultat_net")} (€)`, color:C.bleu, values:c.labels.map((x,i)=>({x,y:c.resultat_net[i]})) },
          { label:"CAF (€)",          color:C.vert, values:c.labels.map((x,i)=>({x,y:c.caf[i]})) },
        ];
        const allY = series.flatMap(sr=>sr.values.map(p=>p.y));
        return(
          <div data-testid="perf-synthese" ref={kpiGridRef}>
            <div data-testid="perf-annee-bloc" style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:"6px 12px",marginBottom:14}}>
              <label htmlFor="perf-annee-select" style={{fontSize:12,fontWeight:700,color:C.noir}}>{tl("perf.select_annee")}</label>
              <select id="perf-annee-select" data-testid="perf-annee-select" value={res.anneeSelectionnee} onChange={e=>setAnneeSel(Number(e.target.value))}
                style={{minHeight:40,padding:"0 32px 0 12px",border:`1px solid ${C.border}`,borderRadius:6,background:C.blanc,color:C.noir,fontSize:13,fontWeight:600,fontFamily:"'Poppins','Segoe UI',Arial,sans-serif",cursor:"pointer",maxWidth:"100%"}}>
                {res.options.map(o=><option key={o.annee} value={o.annee}>{`${o.anneeCivile} — An.${o.annee}`}</option>)}
              </select>
              <span style={{fontSize:11.5,color:C.gris}}>{tl("perf.select_hint")}</span>
            </div>
            <div data-testid="perf-kpis" style={{display:"grid",gridTemplateColumns:`repeat(${kpiCols},minmax(0,1fr))`,gap:16,marginBottom:24}}>
              <KpiCard label="EBE" value={fmt.eur(res.ebe.valeur)} color={coul(res.ebe.valeur)} valueSize={24}
                sparkValues={res.sparks.ebe} subLabel="Excédent Brut d'Exploitation" period={yr(res.ebe)} {...tr(res.ebe)} help={tl("perf.help_ebe")}/>
              <KpiCard label={tl("compta.label_resultat_net")} value={fmt.eur(res.resultat_net.valeur)} color={coul(res.resultat_net.valeur)} valueSize={24}
                sparkValues={res.sparks.resultat_net} subLabel={tl("perf.kpi_apres_is")} period={yr(res.resultat_net)} {...tr(res.resultat_net)} help={tl("perf.help_rn")}/>
              <KpiCard label="CAF" value={fmt.eur(res.caf.valeur)} color={coul(res.caf.valeur)} valueSize={24}
                sparkValues={res.sparks.caf} subLabel="Capacité d'autofinancement" period={yr(res.caf)} {...tr(res.caf)} help={tl("perf.help_caf")}/>
              <KpiCard label={tl("perf.kpi_caf_cumulee")} value={fmt.eur(kc.valeur)} color={coul(kc.valeur)} valueSize={24}
                sparkValues={kc.serie||undefined} showTrend={false}
                subLabel={`${tl("perf.kpi_duree_prefix")} ${res.nbJusquaSelection} ${res.nbJusquaSelection>1?tl("perf.unit_ans"):tl("perf.unit_an")}`}
                period={`${tl("perf.cafcum_periode")} (${kc.an0Civile!==null?kc.an0Civile:"—"}) → An.${kc.annee} (${kc.anneeCivile})`}
                help={isSimulation?tl("perf.help_caf_cumul_proj"):tl("perf.help_caf_cumul_retro")}/>
            </div>
            {c.possible ? (
              <>
                <div data-testid="perf-courbe">
                  <ChartDashboard testId="chart-ebe" title={tl("perf.chart_title")} subtitle={tl("perf.chart_subtitle")} ariaLabel={alt} series={series}
                    yFormat={fmtCompact(locale)} yMin={Math.min(0,...allY)} yMax={Math.max(...allY)} height={300}
                    selectedX={c.indexSelection>=0?c.labels[c.indexSelection]:undefined}
                    selectedLabel={c.indexSelection>=0?`An.${res.anneeSelectionnee} · ${c.labels[c.indexSelection]}`:undefined}/>
                </div>
                <div data-testid="perf-payback-synthese"><PaybackBlock results={results} selectedAnnee={res.anneeSelectionnee}/></div>
                <button type="button" data-testid="perf-voir-detail" onClick={()=>setVue("detail")}
                  style={{background:"none",border:"none",color:C.rose,fontWeight:600,fontSize:12,cursor:"pointer",padding:"8px 0",fontFamily:"'Poppins','Segoe UI',Arial,sans-serif"}}>{tl("perf.see_detail")}</button>
              </>
            ) : (
              <div data-testid="perf-courbe-indispo" style={{fontSize:12,color:C.gris,fontStyle:"italic",padding:"12px 0"}}>{tl("perf.chart_need_two")}</div>
            )}
          </div>
        );
      })()}

      {vue==="detail"&&(<div data-testid="perf-detail">
      {/* Tableau compte de résultat */}
      <div style={S.section}>
        <SectionTitle color={C.or}>{tl("perf.section_cdr")}</SectionTitle>
        <div data-testid="perf-table-unite" style={{fontSize:11,color:C.gris,margin:"-4px 0 8px"}}>{tl("perf.table_unit")}</div>
        <div data-testid="perf-table-cdr-wrap" style={{overflowX:"auto"}}>
          <table data-testid="perf-table-cdr" style={{...S.table,fontSize:12}}>
            <thead style={S.thead}><tr>
              <th style={dThLabel}>{tl("compta.th_ligne")}</th>
              {annees.map(r=><th key={r.annee} style={dTh(r.annee===0?{background:"#2a1c1e",borderLeft:`2px solid ${C.rose}66`,borderRight:`1px solid ${C.rose}33`}:{})}>An.{r.annee}<br/><span style={{fontWeight:400,fontSize:10,opacity:0.7}}>{r.anneeCivile}</span></th>)}
              <th style={dTh({color:"#C9C5BF",fontWeight:600,borderLeft:"1px solid #444"})}>{tl("perf.th_yoy")}</th>
            </tr></thead>
            <tbody>
              {[
                {key:"produits",          label:tl("compta.section_produits"),       bold:false, color:C.vert, indent:0},
                {key:"loyers_hc",         label:`↳ ${tl("compta.short_loyers_hc")}`,                   bold:false, color:null,   indent:1},
                {key:"charges_encaissees",label:`↳ ${tl("compta.label_charges_encaissees")}`,          bold:false, color:null,   indent:1},
                {key:"autres_produits",   label:`↳ ${tl("compta.label_autres_produits")}`,             bold:false, color:null,   indent:1},
                {key:"charges_exploit",   label:tl("compta.section_charges"),        bold:false, color:C.rose, indent:0, neg:true},
                {key:"ebe",               label:"EBE",                           bold:true,  color:null,   indent:0, separator:true, yoy:true},
                {key:"dotation_amort",    label:tl("compta.label_dotation"),   bold:false, color:C.gris, indent:0, neg:true},
                {key:"rex",               label:`${tl("perf.label_resultat_exploitation")} (REX)`, bold:false, color:null,   indent:0},
                {key:"interets",          label:`↳ ${tl("compta.label_interets")}`,         bold:false, color:C.rose, indent:1, neg:true},
                {key:"adi",               label:`↳ ${tl("compta.label_adi")}`,              bold:false, color:C.rose, indent:1, neg:true},
                {key:"resultat_financier",label:tl("compta.row_resultat_financier"),            bold:false, color:C.rose, indent:0},
                {key:"rcai",              label:`RCAI (${tl("perf.avant_is")})`,               bold:false, color:null,   indent:0},
                {key:"deficit_debut",      label:tl("perf.row_deficit_debut"),  bold:false, color:C.gris, indent:1, neutre:true},
                {key:"deficit_genere",     label:tl("perf.row_deficit_genere"), bold:false, color:C.gris, indent:1, neutre:true},
                {key:"deficit_impute",     label:tl("perf.row_deficit_impute"), bold:false, color:C.gris, indent:1, neutre:true},
                {key:"base_taxable_is",    label:tl("perf.row_base_taxable_is"),bold:false, color:null,   indent:0},
                {key:"is",                label:"IS",                            bold:false, color:C.rose, indent:0, neg:true},
                {key:"deficit_fin",        label:tl("perf.row_deficit_fin"),    bold:false, color:C.gris, indent:1, neutre:true},
                {key:"resultat_net",      label:tl("compta.label_resultat_net"),                  bold:true,  color:null,   indent:0, separator:true, yoy:true},
                {key:"dotation_amort",    label:`+ ${tl("compta.label_dotation")}`,              bold:false, color:C.gris, indent:1},
                {key:"caf",               label:"CAF",                           bold:true,  color:null,   indent:0, separator:true, yoy:true},
                {key:"cafCumul",          label:tl("perf.caf_cumulee"),                           bold:true,  color:null,   indent:0, sparkKey:"caf"},
                {key:"rendement_brut",    label:tl("perf.rendement_brut"),                bold:false, color:null,   indent:0, pct:true},
                {key:"rendement_net",     label:`${tl("perf.rendement_net")} (EBE)`,           bold:false, color:null,   indent:0, pct:true},
              ].map((row,i)=>{
                const exploit = annees.filter(r=>r.annee>0);
                const isTotal=row.separator;
                const zebra = !isTotal && i%2===0 ? {background:BG_ZEBRA} : {};
                const rowBg = isTotal ? C.fond : (i%2===0 ? BG_ZEBRA : C.blanc);
                const tdS=row.indent===1?(isTotal?S.tdTotalRight:S.tdSubRight):(isTotal?S.tdTotalRight:S.tdRight);
                const tlS=row.indent===1?(isTotal?S.tdTotal:S.tdSub):(isTotal?S.tdTotal:S.tdLabel);
                const sparkRows = ["ebe","caf","cafCumul","resultat_net"];
                const showSpark = sparkRows.includes(row.key) && exploit.length>=2;
                // Sprint 27 : la sparkline CAF cumulée = `cafCumul` du moteur (An.0 inclus), jamais reconstruite ; les autres lignes restent sur les années d'exploitation
                const sparkVals = row.key==="cafCumul" ? serieCafCumulTableau(results) : exploit.map(r=>r[row.key]||0);
                // Δ YoY — variation de la dernière année exploitation vs avant-dernière
                const yoyCell = ()=>{
                  if(!row.yoy || exploit.length<2) return <td style={dTd(S.tdRight,{color:C.gris,fontSize:10,borderLeft:`1px solid ${C.border}`})}>—</td>;
                  const last = exploit[exploit.length-1];
                  const prev = exploit[exploit.length-2];
                  const vLast = last[row.key]||0;
                  const vPrev = prev[row.key]||0;
                  if(vPrev===0) return <td style={dTd(S.tdRight,{color:C.gris,fontSize:10,borderLeft:`1px solid ${C.border}`})}>—</td>;
                  const delta = ((vLast-vPrev)/Math.abs(vPrev))*100;
                  const isPos = delta>=0;
                  const arrow = isPos?"↗":"↘";
                  const col   = isPos?C.vert:C.rose;
                  return(
                    <td style={dTd(S.tdRight,{fontWeight:700,fontSize:11,color:col,borderLeft:`1px solid ${C.border}`,...(isTotal?{background:C.fond}:{})})}>
                      {arrow} {Math.abs(delta).toFixed(1)}%
                    </td>
                  );
                };
                return(
                  <tr key={i} style={{...(isTotal?{background:C.fond}:zebra)}}>
                    <td style={dLabel(tlS,rowBg,{fontWeight:row.bold?700:row.indent===1?400:500,color:row.color||C.noir,paddingLeft:row.indent===1?PADX+18:PADX+4,fontSize:row.indent===1?11.5:12})}>
                      <div style={{display:"flex",alignItems:"center",gap:6}}>
                        <span>{row.label}</span>
                        {showSpark&&sparkVals&&<Sparkline values={sparkVals} color={row.color||C.or} width={40} height={16} showDots={false}/>}
                      </div>
                    </td>
                    {annees.map(r=>{
                      const raw=r[row.key];
                      if(row.pct){
                        const v=r[row.key];
                        const col=row.key==="ratio_charges"?(v>0.4?C.rose:v>0.3?C.or:C.vert):(v>0.05?C.vert:v>0.03?C.or:C.rose);
                        return <td key={r.annee} style={dTd(tdS,{color:col,fontWeight:600,fontSize:11,...(r.annee===0?{background:isTotal?BG_AN0_TOT:BG_AN0,borderLeft:`2px solid ${C.rose}40`}:{})})}>{r.annee===0?"—":fmt.pct(v)}</td>;
                      }
                      const v=row.neg?-(raw||0):raw;
                      const display=(raw===0||raw===undefined||raw===null)?<span style={{color:C.border}}>—</span>:row.neutre?<span style={{color:C.gris}}>{eurSansSymbole(raw)}</span>:<ValBadge v={v} fmt={eurSansSymbole}/>;
                      return <td key={r.annee} style={dTd(tdS,{fontWeight:row.bold?700:400,...(r.annee===0?{background:isTotal?BG_AN0_TOT:BG_AN0,borderLeft:`2px solid ${C.rose}40`}:{})})}>{raw!==undefined?display:"—"}</td>;
                    })}
                    {yoyCell()}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Rendements — tableau enrichi avec Δ YoY */}
      <div style={S.section}>
        <SectionTitle color={C.gris}>{tl("perf.section_yoy")}</SectionTitle>
        <div data-testid="perf-table-yoy-wrap" style={{overflowX:"auto"}}>
          <table data-testid="perf-table-yoy" style={{...S.table,fontSize:12}}>
            <thead style={S.thead}><tr>
              <th style={dThLabel}>{tl("perf.th_indicateur")}</th>
              {annees.filter(r=>r.annee>1).map(r=>(
                <th key={r.annee} style={dTh()}>An.{r.annee}<br/><span style={{fontWeight:400,fontSize:10,opacity:0.7}}>{r.anneeCivile}</span></th>
              ))}
            </tr></thead>
            <tbody>
              {[
                {key:"ebe",          label:"EBE",          positive:true},
                {key:"caf",          label:"CAF",          positive:true},
                {key:"resultat_net", label:tl("compta.label_resultat_net"), positive:true},
                {key:"produits",     label:tl("perf.short_produits"),     positive:true},
                {key:"charges_exploit", label:tl("perf.short_charges"),  positive:false},
                {key:"rendement_brut",  label:tl("perf.short_rdt_brut"),  positive:true, pct:true},
              ].map((row,ri)=>(
                <tr key={row.key} style={{background:ri%2===0?BG_ZEBRA:C.blanc}}>
                  <td style={dLabel(S.tdLabel,ri%2===0?BG_ZEBRA:C.blanc)}>{row.label}</td>
                  {annees.filter(r=>r.annee>1).map(r=>{
                    const exploit2 = annees.filter(x=>x.annee>0);
                    const idx = exploit2.findIndex(x=>x.annee===r.annee);
                    if(idx<=0) return <td key={r.annee} style={dTd(S.tdRight)}>—</td>;
                    const curr = exploit2[idx][row.key]||0;
                    const prev = exploit2[idx-1][row.key]||0;
                    if(prev===0) return <td key={r.annee} style={dTd(S.tdRight,{color:C.gris})}>—</td>;
                    const delta = ((curr-prev)/Math.abs(prev))*100;
                    const isGood = row.positive ? delta>=0 : delta<=0;
                    const col   = Math.abs(delta)<1?C.gris:isGood?C.vert:C.rose;
                    const arrow = delta>0.5?"↗":delta<-0.5?"↘":"→";
                    return(
                      <td key={r.annee} style={dTd(S.tdRight,{color:col,fontWeight:700,fontSize:11})}>
                        {arrow} {Math.abs(delta).toFixed(1)}%
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{fontSize:10,color:C.gris,marginTop:8,fontStyle:"italic"}}>
            {tl("perf.legend")}
          </div>
        </div>
      </div>
      </div>)}
    </div>
  );
}

// ─── ONGLET FLUX DE TRÉSORERIE ────────────────────────────────────────────────
function TabFlux({results, isSimulation}){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const isMobile = useIsMobile();
  // Sprint 30 : vue (Synthèse / Détail comptable) et année analysée = états LOCAUX d'affichage (aucune persistance), publiés pour l'export HTML du Sprint 29.
  const graineExport = useGraineExport("flux");   // copie hors écran de l'export HTML amorcée avec la sélection affichée
  const [anneeSel, setAnneeSel] = useState(graineExport?graineExport.anneeSel:null);   // null = défaut (An.1)
  const [vue, setVue] = useState(graineExport?graineExport.vue:"synthese");
  usePublierEtatExport("flux",{anneeSel,vue});
  // Grille des KPI adaptée à la largeur RÉELLEMENT disponible (sidebar déployée / rétractée, fenêtre) : 4 / 2 / 1 colonnes.
  const kpiGridRef = useRef(null);
  const [kpiCols, setKpiCols] = useState(4);
  useLayoutEffect(()=>{
    const el = kpiGridRef.current;
    if(!el || typeof ResizeObserver==="undefined") return undefined;
    const maj = (w)=>setKpiCols(w>=900?4:w>=440?2:1);
    maj(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries)=>{ for(const e of entries) maj(e.contentRect.width); });
    ro.observe(el);
    return ()=>ro.disconnect();
  },[vue]);
  // Si l'étude ou ses résultats changent et que l'année choisie n'existe plus : retour à An.1 (sinon 1re année d'exploitation disponible).
  useEffect(()=>{
    const r = resoudreAnneeSelectionnee(results, anneeSel);
    if(r!==anneeSel) setAnneeSel(r);
  },[results,anneeSel]);
  if(!results||results.length<=1) return(
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",height:"52vh",gap:14,textAlign:"center",padding:"0 40px"}}>
      <div style={{width:56,height:56,borderRadius:"50%",background:`${C.bleu}12`,border:`2px dashed ${C.bleu}`,display:"flex",alignItems:"center",justifyContent:"center",}}><IcFlux size={24} color={`${C.bleu}`}/></div>
      <div style={{fontSize:15,fontWeight:700,color:C.noir}}>{tl("flux.empty_title")}</div>
      <div style={{fontSize:13,color:C.gris,maxWidth:380,lineHeight:1.7}}>
        {isSimulation
          ? <>{tl("flux.empty_sim_before")} <strong>{tl("nav.hypotheses_sim")}</strong> {tl("flux.empty_sim_after")}</>
          : <>{tl("flux.empty_real_before")} <strong>{tl("guide.section.comptabilite")}</strong> {tl("flux.empty_real_after")}</>
        }
      </div>
    </div>
  );

  const tousAnnees = results.filter(r=>r.annee>=0);
  // Sprint 30 : les quatre KPI et les graphiques viennent directement de `results` (ui/fluxSynthese.js, aucune formule financière dans React).
  const res = resumeFlux(results, anneeSel);
  const unitAns = res.nbExploitation>1 ? tl("perf.unit_ans") : tl("perf.unit_an");
  const periodeTxt = res.debutCivile===res.finCivile ? `${res.debutCivile}` : `${res.debutCivile}–${res.finCivile}`;
  const segBtn = (id, label) => (
    <button type="button" data-testid={`flux-view-${id}`} aria-pressed={vue===id} onClick={()=>setVue(id)}
      style={{minHeight:40,padding:"0 18px",border:"none",cursor:"pointer",fontFamily:"'Poppins','Segoe UI',Arial,sans-serif",fontSize:13,fontWeight:vue===id?700:500,
        background:vue===id?C.noir:"transparent",color:vue===id?C.blanc:C.brun,borderRadius:4,whiteSpace:"nowrap"}}>
      {label}
    </button>
  );
  // Sprint 30 — styles denses du Détail comptable (PRÉSENTATION uniquement : mêmes lignes, mêmes valeurs ; montants sans symbole « € », unité annoncée au-dessus).
  const PADX = isMobile ? 8 : 5;
  const LW = isMobile ? 112 : 200;   // colonne des libellés (fixe au défilement) : réduite sur mobile pour laisser de la place aux données
  const dTh = (extra={}) => ({...S.thRight, padding:`8px ${PADX}px`, fontSize:10.5, letterSpacing:"0.02em", whiteSpace:"nowrap", lineHeight:1.25, ...extra});
  const dThLabel = {...S.th, padding:`8px ${PADX+4}px`, position:"sticky", left:0, zIndex:3, background:C.noir, letterSpacing:"0.04em", whiteSpace:"nowrap", width:LW, minWidth:LW, maxWidth:LW};
  const dTd = (base, extra={}) => ({...base, padding:`6px ${PADX}px`, fontSize:12, fontVariantNumeric:"tabular-nums", whiteSpace:"nowrap", ...extra});
  const dLabel = (base, bg, extra={}) => ({...base, padding:`6px ${PADX+4}px`, fontSize:12, position:"sticky", left:0, zIndex:1, background:bg, whiteSpace:"normal", lineHeight:1.3, width:LW, minWidth:LW, maxWidth:LW, boxShadow:"1px 0 0 "+C.border, ...extra});
  const BG_ZEBRA = "#F6F4F1", BG_AN0 = "#FBF1F3", BG_AN0_TOT = "#F2E8EA";
  const signeSansSymbole = (v)=>fmt.signed(v).replace(/[\u00A0\u202F ]?€/g,"");
  const tiret = <span style={{color:C.border}}>—</span>;
  const couleurSigne = (v)=>v>=0?C.vert:C.rose;
  const nbOuTiret = (v)=>(v===null||v===undefined||isNaN(v))?tiret:eurSansSymbole(v);
  const enteteAnnees = (
    <tr>
      <th style={dThLabel}>{tl("compta.th_ligne")}</th>
      {tousAnnees.map(r=>(
        <th key={r.annee} style={dTh(r.annee===0?{background:"#2a1c1e",borderLeft:`2px solid ${C.rose}66`,borderRight:`1px solid ${C.rose}33`}:{})}>An.{r.annee}<br/><span style={{fontWeight:400,fontSize:10,opacity:0.7}}>{r.anneeCivile}</span></th>
      ))}
    </tr>
  );
  // Ligne de tableau : `cell(r)` → { node, color?, weight?, style? } ; kind = label | sub | total.
  const ligneTableau = (tid, row, i) => {
    const total = row.kind==="total", sub = row.kind==="sub";
    const baseLabel = total?S.tdTotal:sub?S.tdSub:S.tdLabel;
    const baseRight = total?S.tdTotalRight:sub?S.tdSubRight:S.tdRight;
    const bg = total ? C.fond : (i%2===0 ? BG_ZEBRA : C.blanc);
    return(
      <tr key={row.id} data-testid={`${tid}-${row.id}`} style={{background:bg}}>
        <td style={dLabel(baseLabel,bg,sub?{paddingLeft:PADX+14}:{})}>{row.label}</td>
        {tousAnnees.map(r=>{
          const c = row.cell(r);
          return <td key={r.annee} style={dTd(baseRight,{
            ...(r.annee===0?{background:total?BG_AN0_TOT:BG_AN0}:{}),
            color:c.color!==undefined?c.color:baseRight.color,
            fontWeight:c.weight!==undefined?c.weight:(total?700:500),
            ...(c.style||{}),
          })}>{c.node}</td>;
        })}
      </tr>
    );
  };
  const tableau = (tid, rows) => (
    <div data-testid={`${tid}-wrap`} style={{overflowX:"auto"}}>
      <table data-testid={tid} style={{...S.table,fontSize:12}}>
        <thead style={S.thead}>{enteteAnnees}</thead>
        <tbody>{rows.map((row,i)=>ligneTableau(tid,row,i))}</tbody>
      </table>
    </div>
  );
  const dscrCouleur = (q)=>q==="couverte"?C.vert:q==="partielle"?C.or:q==="effort"?C.rose:C.border;
  const dscrTexte = (q)=>q==="couverte"?tl("flux.kpi_dscr_annuite_couverte"):q==="partielle"?tl("flux.kpi_dscr_couverture_partielle"):tl("flux.kpi_dscr_effort_epargne");

  return(
    <div>
      <div style={S.pageTitle}>{tl("flux.page_title")}</div>
      <div style={S.pageHeading}>{tl("flux.page_heading")}</div>
      <p style={S.pageSub}>
        {tl("flux.page_sub_before")}
        {" "}{tl("flux.page_sub_after")}
      </p>

      {/* Contexte de lecture : mode, nombre d'années d'exploitation (An.0 exclu), période couverte */}
      <div data-testid="flux-contexte" style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:"6px 12px",marginBottom:16,padding:"8px 14px",borderRadius:"0 4px 4px 0",
        background:isSimulation?"#7C3AED10":`${C.or}12`,border:`1px solid ${isSimulation?"#7C3AED40":`${C.or}50`}`,borderLeft:`3px solid ${isSimulation?"#7C3AED":C.or}`}}>
        <span data-testid="flux-badge" style={{...S.tag(isSimulation?"#7C3AED":C.or),fontSize:11}}>{isSimulation?tl("perf.badge_projection"):tl("perf.badge_retro")}</span>
        <span style={{fontSize:11,fontWeight:600,color:isSimulation?"#7C3AED":C.brun}}>{isSimulation?tl("perf.sim_banner"):tl("perf.ctx_retro_note")}</span>
        <span data-testid="flux-periode" style={{fontSize:11,color:C.gris}}>{res.nbExploitation} {unitAns} {tl("perf.ctx_exploitation")} · {tl("perf.ctx_periode")} {periodeTxt}</span>
      </div>

      {/* Contrôle segmenté interne : deux niveaux de lecture (pas de nouvel onglet de navigation) */}
      <div role="group" aria-label={tl("flux.view_group_label")} data-testid="flux-view-toggle"
        style={{display:"inline-flex",gap:2,padding:3,background:C.fond,border:`1px solid ${C.border}`,borderRadius:6,marginBottom:20,maxWidth:"100%"}}>
        {segBtn("synthese", tl("perf.view_synthese"))}
        {segBtn("detail", tl("perf.view_detail"))}
      </div>

      {vue==="synthese"&&(()=>{
        const yr = (k)=>`${tl("perf.kpi_annee")} ${k.anneeCivile} (An.${k.annee})`;
        const col = (v)=>v===null?C.gris:v>=0?C.vert:C.rose;
        const q = res.dscr.qualificatif;
        const dscrCol = q==="couverte"?C.vert:q==="partielle"?C.or:q==="effort"?C.rose:C.gris;
        const dscrSub = q===null?tl("flux.kpi_dscr_absent"):dscrTexte(q);
        const selCivile = res.anneeSelectionnee!==null ? String(res.caf.anneeCivile) : undefined;
        const selLabel = res.anneeSelectionnee!==null ? `An.${res.anneeSelectionnee} · ${res.caf.anneeCivile}` : undefined;
        const { c6, c7 } = preparerCourbesFlux(results);
        const eurOuTiret = (v)=>v!==null?fmt.eur(v):"—";
        const altC6 = c6 ? tl("flux.chart_c6_alt").replace("{debut}",res.debutCivile).replace("{fin}",res.finCivile).replace("{sel}",String(res.caf.anneeCivile))
          .replace("{caf}",eurOuTiret(res.caf.valeur)).replace("{ftdi}",eurOuTiret(res.ftdi.valeur)) : "";
        const altC7 = c7 ? tl("flux.chart_c7_alt").replace("{debut}",res.debutCivile).replace("{fin}",res.finCivile).replace("{sel}",String(res.dscr.anneeCivile))
          .replace("{moy}",c7.moyenneLabel).replace("{dscr}",res.dscr.valeur!==null?res.dscr.valeur.toFixed(2)+"x":"—") : "";
        const selC7 = c7 && selCivile!==undefined && c7.valeurs.some(p=>p.x===selCivile) ? selCivile : undefined;
        return(
          <div data-testid="flux-synthese" ref={kpiGridRef}>
            <div data-testid="flux-annee-bloc" style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:"6px 12px",marginBottom:14}}>
              <label htmlFor="flux-annee-select" style={{fontSize:12,fontWeight:700,color:C.noir}}>{tl("perf.select_annee")}</label>
              <select id="flux-annee-select" data-testid="flux-annee-select" value={res.anneeSelectionnee===null?"":res.anneeSelectionnee} onChange={e=>setAnneeSel(Number(e.target.value))}
                style={{minHeight:40,padding:"0 32px 0 12px",border:`1px solid ${C.border}`,borderRadius:6,background:C.blanc,color:C.noir,fontSize:13,fontWeight:600,fontFamily:"'Poppins','Segoe UI',Arial,sans-serif",cursor:"pointer"}}>
                {res.options.map(o=><option key={o.annee} value={o.annee}>{`${o.anneeCivile} — An.${o.annee}`}</option>)}
              </select>
              <span style={{fontSize:11.5,color:C.gris}}>{tl("perf.select_hint")}</span>
            </div>
            {res.anneeSelectionnee!==null&&(
              <div data-testid="flux-kpis" style={{display:"grid",gridTemplateColumns:`repeat(${kpiCols},minmax(0,1fr))`,gap:16,marginBottom:24}}>
                <KpiCard label="CAF" value={eurOuTiret(res.caf.valeur)} color={col(res.caf.valeur)} valueSize={24} showTrend={false}
                  sparkValues={res.sparks.caf||undefined} subLabel={tl("flux.kpi_sub_caf")} period={yr(res.caf)} help={tl("flux.help_caf")}/>
                <KpiCard label="FTDi" value={eurOuTiret(res.ftdi.valeur)} color={col(res.ftdi.valeur)} valueSize={24} showTrend={false}
                  sparkValues={res.sparks.ftdi||undefined} subLabel={tl("flux.kpi_apres_capital")} period={yr(res.ftdi)} help={tl("flux.help_ftdi")}/>
                <KpiCard label={tl("flux.kpi_cf_mensuel")} value={eurOuTiret(res.cf_mensuel.valeur)} color={col(res.cf_mensuel.valeur)} valueSize={24} showTrend={false}
                  sparkValues={res.sparks.cf_mensuel||undefined} subLabel="FTDi / 12" period={yr(res.cf_mensuel)} help={tl("flux.help_cf")}/>
                <KpiCard label={tl("flux.kpi_dscr_annuel")} value={res.dscr.valeur!==null?res.dscr.valeur.toFixed(2)+"x":"—"} color={dscrCol} valueSize={24} showTrend={false}
                  sparkValues={res.sparks.dscr||undefined} subLabel={dscrSub} period={yr(res.dscr)} help={tl("flux.help_dscr")}/>
              </div>
            )}
            {res.nbExploitation>=2&&c6 ? (
              <div data-testid="flux-c6">
                <ChartDashboard testId="chart-caf-ftdi" title={tl("graph.title_c6")} subtitle={tl("perf.chart_subtitle")} ariaLabel={altC6}
                  series={[{label:"CAF",color:"#16A34A",dashed:true,values:c6.cafVals}]}
                  barSeries={[{label:tl("graph.label_ftdi_annuel"),color:"#F59E0B",values:c6.ftdiVals}]}
                  yFormat={fmtCompact(locale)} yMin={c6.yMin} yMax={c6.yMax} height={300}
                  selectedX={selCivile} selectedLabel={selLabel}/>
              </div>
            ) : (
              <div data-testid="flux-c6-indispo" style={{fontSize:12,color:C.gris,fontStyle:"italic",padding:"12px 0"}}>{tl("perf.chart_need_two")}</div>
            )}
            {c7 ? (
              <div data-testid="flux-c7">
                <ChartDashboard testId="chart-dscr" title={`Debt Service Coverage Ratio (DSCR) ${tl("graph.title_c7_suffix")}`} subtitle={tl("perf.chart_subtitle")} ariaLabel={altC7}
                  series={[{label:"DSCR",color:"#7C3AED",values:c7.valeurs}]}
                  hLines={[
                    {y:c7.seuil,color:C.rose,dashed:true,label:"1.0",legendLabel:tl("graph.legend_seuil_dscr")},
                    {y:c7.moyenne,color:C.bleu,dashed:true,label:c7.moyenneLabel,legendLabel:`${tl("graph.legend_moyenne_dscr")} ${c7.moyenneLabel}`},
                  ]}
                  yFormat={v=>v.toFixed(2)} yMin={c7.yMin} yMax={c7.yMax} height={260}
                  selectedX={selC7} selectedLabel={selC7!==undefined?selLabel:undefined}/>
              </div>
            ) : (
              <div data-testid="flux-c7-indispo" style={{fontSize:12,color:C.gris,fontStyle:"italic",padding:"12px 0"}}>{tl("flux.chart_dscr_indispo")}</div>
            )}
            <button type="button" data-testid="flux-voir-detail" onClick={()=>setVue("detail")}
              style={{background:"none",border:"none",color:C.rose,fontWeight:600,fontSize:12,cursor:"pointer",padding:"8px 0",fontFamily:"'Poppins','Segoe UI',Arial,sans-serif"}}>{tl("perf.see_detail")}</button>
          </div>
        );
      })()}

      {vue==="detail"&&(<div data-testid="flux-detail">
        {/* ── SECTION 1 : FLUX D'EXPLOITATION ──────────────────────────── */}
        <div style={S.section}>
          <SectionTitle color={C.bleu}><Terme id="ftdi">{tl("flux.term_ft_exploitation")}</Terme></SectionTitle>
          <div data-testid="flux-table-unite" style={{fontSize:11,color:C.gris,margin:"-4px 0 8px"}}>{tl("perf.table_unit")}</div>
          {tableau("flux-table-exploitation",[
            {id:"resultat_net",kind:"label",label:tl("compta.label_resultat_net"),cell:r=>({node:nbOuTiret(r.resultat_net),color:couleurSigne(r.resultat_net)})},
            {id:"dotation",kind:"sub",label:`+ ${tl("compta.label_dotation")}`,cell:r=>({node:r.dotation_amort>0?eurSansSymbole(r.dotation_amort):tiret,color:C.gris})},
            {id:"caf",kind:"total",label:<Terme id="caf">CAF (Capacité d'Autofinancement)</Terme>,cell:r=>({node:r.annee===0||r.caf!=null?eurSansSymbole(r.caf):"—",color:couleurSigne(r.caf)})},
            {id:"caf_cumulee",kind:"sub",label:<Terme id="caf">{tl("perf.caf_cumulee")}</Terme>,cell:r=>({node:r.cafCumul!=null?eurSansSymbole(r.cafCumul):tiret,color:couleurSigne(r.cafCumul),weight:600})},
            {id:"bfr",kind:"sub",label:tl("flux.row_bfr"),cell:()=>({node:<span style={{color:C.border}}>0</span>})},
            {id:"ft_exploitation",kind:"total",label:<Terme id="ftdi">{tl("flux.term_ft_exploitation")}</Terme>,cell:r=>({node:r.caf!=null?eurSansSymbole(r.caf):"—",color:couleurSigne(r.caf)})},
          ])}
        </div>

        {/* ── SECTION 2 : FLUX D'INVESTISSEMENT & FTDi ─────────────────── */}
        <div style={S.section}>
          <SectionTitle color={C.rose}>{tl("flux.section_investissement")}</SectionTitle>
          <div style={{fontSize:11,color:C.gris,margin:"-4px 0 8px"}}>{tl("perf.table_unit")}</div>
          {tableau("flux-table-investissement",[
            {id:"capital",kind:"label",label:tl("flux.row_investissement"),cell:r=>({
              // Sprint 32 (patch TEMPORAIRE, libellé conservé) : en An.0 de Projection, la ligne affiche l'investissement du moteur (apport − charges d'exploitation − frais bancaires) ;
              // le Rétrospectif ne fournit pas `investissement` : son An.0 (capital emprunté) est inchangé.
              node:r.annee===0?eurSansSymbole(r.investissement!=null?r.investissement:r.capital_rembourse):r.capital_rembourse>0?signeSansSymbole(-r.capital_rembourse):tiret,color:C.bleu,weight:600})},
            {id:"crd",kind:"sub",label:<Terme id="crd">{tl("flux.term_crd")}</Terme>,cell:r=>({node:r.crd!=null?eurSansSymbole(r.crd):tiret,
              color:r.crd>0?(r.crd<r.crd_debut*0.5?C.vert:C.brun):C.vert})},
            {id:"ftdi",kind:"total",label:<Terme id="ftdi">{tl("flux.term_ftdi_full")}</Terme>,cell:r=>({node:r.ftdi!=null?eurSansSymbole(r.ftdi):"—",color:couleurSigne(r.ftdi)})},
            {id:"ftdi_cumule",kind:"sub",label:<Terme id="ftdi">{tl("flux.term_ftdi_cumule")}</Terme>,cell:r=>({node:r.ftdiCumul!=null?eurSansSymbole(r.ftdiCumul):tiret,color:couleurSigne(r.ftdiCumul),weight:600})},
            {id:"cf_mensuel",kind:"sub",label:<><Terme id="cf_mensuel">{tl("flux.term_cf_mensuel")}</Terme> {tl("flux.suffix_ftdi_div12")}</>,cell:r=>({
              node:r.cf_mensuel!=null?eurSansSymbole(r.cf_mensuel):tiret,color:r.cf_mensuel!=null?couleurSigne(r.cf_mensuel):C.border})},
          ])}
        </div>

        {/* ── SECTION 3 : DSCR ─────────────────────────────────────────── */}
        <div style={S.section}>
          <SectionTitle color={C.or}>{tl("flux.section_dscr")}</SectionTitle>
          <div style={{fontSize:11,color:C.gris,margin:"-4px 0 8px"}}>{tl("flux.table_unit_dscr")}</div>
          {tableau("flux-table-dscr",[
            {id:"caf",kind:"label",label:"CAF",cell:r=>({node:r.caf!=null?eurSansSymbole(r.caf):"—",color:couleurSigne(r.caf),weight:600})},
            {id:"annuite",kind:"sub",label:tl("flux.row_annuite"),cell:r=>({node:r.annuite>0?signeSansSymbole(-r.annuite):tiret})},
            {id:"dscr",kind:"total",label:<><Terme id="dscr">DSCR</Terme> = CAF / {tl("flux.annuite_word")}</>,cell:r=>{
              if(r.annee===0||r.dscr===null||r.dscr===undefined) return {node:"—",color:C.border};
              const q = qualificatifDscr(r.dscr);
              return {node:<>{r.dscr.toFixed(2)}x<span style={{fontSize:10,marginLeft:3}}>{q==="couverte"?"✓":q==="partielle"?"~":"↓"}</span></>,color:dscrCouleur(q)};
            }},
            {id:"interpretation",kind:"sub",label:tl("flux.row_interpretation"),cell:r=>{
              if(r.annee===0||r.dscr===null||r.dscr===undefined) return {node:null};
              const q = qualificatifDscr(r.dscr);
              return {node:dscrTexte(q),color:dscrCouleur(q),style:{fontSize:9.5,fontStyle:"italic",whiteSpace:"normal",lineHeight:1.2,padding:"6px 2px",textAlign:"center"}};
            }},
          ])}
          <div style={{...S.infoBox,marginTop:12,borderLeftColor:C.or}}>
            <strong>DSCR</strong> {tl("flux.info_dscr_intro")}
            <span style={{color:C.vert,fontWeight:600}}> ≥ 1.0 </span>: {tl("flux.info_dscr_ge1")}
            <span style={{color:C.or,fontWeight:600}}> 0.6 – 1.0 </span>: {tl("flux.info_dscr_mid")}
            <span style={{color:C.rose,fontWeight:600}}> &lt; 0.6 </span>: {tl("flux.info_dscr_low")}
          </div>
        </div>
      </div>)}
    </div>
  );
}

// ─── CALCUL COMPLÉTION PAR ONGLET ────────────────────────────────────────────
function useCompletion(bien, annees, hypotheses, simHypotheses=null){
  return useMemo(()=>{
    const pct = (filled, total) => total>0 ? Math.round((filled/total)*100) : 0;
    const has  = (v) => v!==null && v!==undefined && String(v).trim()!=="";

    // Bien & Financement
    // Les champs de financement sont dans bien.prets[] — pas directement sur bien
    const bienBaseFields = ["nom","prix_achat","frais_notaire"].filter(k=>has(bien[k]));
    const prets = (bien.prets||[]).filter(p=>parseNum(p.montant_emprunt)>0);
    const pretOk = prets.length>0 && prets.every(p=>
      has(p.montant_emprunt) && has(p.duree_emprunt) && has(p.taux_emprunt)
    );
    // Score sur 4 : 3 champs bien + 1 bloc prêt complet
    const bienScore  = pct(bienBaseFields.length + (pretOk?1:0), 4);
    const bienOk     = bienScore===100;

    // Régime Fiscal
    const fiscalScore = pct([has(bien.duree_amortissement)?1:0].filter(Boolean).length, 1);

    // Comptabilité — moyenne sur les années saisies
    const anneesSaisies = Object.keys(annees).map(Number).sort((a,b)=>a-b);
    let comptaScore = 0;
    if(anneesSaisies.length>0){
      const perAnnee = anneesSaisies.map(a=>{
        const d = annees[a]||{};
        const fields = ["loyers_hc","charges_copro","assurance_pno","taxe_fonciere","dotation_amortissement","interets_emprunt"];
        return pct(fields.filter(k=>has(d[k])).length, fields.length);
      });
      comptaScore = Math.round(perAnnee.reduce((s,v)=>s+v,0)/perAnnee.length);
    }

    // Hypothèses
    const hypFields = ["taux_actualisation","taux_is","taux_revalorisation"].filter(k=>has(hypotheses[k]));
    const hypScore  = pct(hypFields.length, 3);

    // Hypothèses simulation — champs requis (les autres ont des valeurs par défaut)
    const simScore = simHypotheses
      ? pct(["loyer_initial","interets_annee1","capital_annee1"].filter(k=>has(simHypotheses[k])).length, 3)
      : 0;

    return { bien:bienScore, fiscal:fiscalScore, comptabilite:comptaScore, hypotheses:hypScore, simhypotheses:simScore };
  },[bien,annees,hypotheses,simHypotheses]);
}

// Pastille de complétion
function CompletionDot({score}){
  if(score===0) return null;
  const color = score===100 ? C.vert : score>=50 ? C.or : C.rose;
  return(
    <div style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:4}}>
      {score===100
        ? <span style={{color:C.vert,fontSize:11}}>✓</span>
        : <div style={{width:28,height:4,borderRadius:2,background:C.border,overflow:"hidden"}}>
            <div style={{width:`${score}%`,height:"100%",background:color,borderRadius:2,transition:"width 0.3s"}}/>
          </div>
      }
    </div>
  );
}

// ─── APP ──────────────────────────────────────────────────────────────────────
function App(){
  const { locale } = useLocale();
  const tl = (key) => t(key, locale);
  const NAV_SAISIE    = getNavSaisie(tl);
  const NAV_RESULTATS = getNavResultats(tl);
  // ── États persistants — useLocalStorage (clé dédiée par état) ───────────────
  const [profil,      setProfil, setProfilAlreadyPersisted]      = useLocalStorage("sl_profil_v1", initProfil, normalizeProfil);
  const [biens,       setBiens, setBiensAlreadyPersisted] = useLocalStorage("sl_biens_v1",      []);
  const [bienActifId, setBienActifId] = useLocalStorage("sl_actif_v1",      null);

  // R-002.E — Application, instanciée une seule fois, branchée sur les vrais
  // Repositories (localStorage réel du navigateur). Étendu au Checkpoint 5
  // (R-002.M-CORRECTIF) avec profilRepository/selectionRepository, requis
  // par exportPortfolio/importPortfolio/resetAll (import/export/reset).
  const application = useMemo(() => createApplication({
    etudeRepository: createEtudeRepository(),
    profilRepository: createProfilRepository(),
    selectionRepository: createSelectionRepository(),
  }), []);

  // Modes UI (non persistants — état de session uniquement)
  // Sprint 26 — préférence « sidebar rétractée » : UN état, porté par App, partagé par le Dashboard et le workspace (lecture synchrone avant le premier rendu)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(()=>{ try{ return lireSidebarCollapsed(localStorage); }catch{ return false; } });
  const toggleSidebarCollapsed = useCallback(()=>{
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    try{ ecrireSidebarCollapsed(next, localStorage); }catch{}   // écrit uniquement au clic (pas au montage)
  },[sidebarCollapsed]);
  const [showDashboard,    setShowDashboard]    = useState(()=>!localStorage.getItem("sl_actif_v1")||localStorage.getItem("sl_actif_v1")==="null");
  const [importToast,      setImportToast]      = useState(null); // {ok, msg} — remplace alert() import
  const importToastTimer = useRef(null);
  // Position de scroll de la Collection (Dashboard) — survit au démontage/remontage du composant
  // au fil des allers-retours Collection ↔ Workspace. Shell Navigation → Collection → Workspace
  // v1.0 §3 (écart #1 de l'audit) : restaurer, ne jamais réinitialiser silencieusement.
  const dashboardScrollRef = useRef(0);

  useEffect(()=>{
    const handler = e => {
      setImportToast(e.detail);
      clearTimeout(importToastTimer.current);
      importToastTimer.current = setTimeout(()=>setImportToast(null), 4000);
    };
    window.addEventListener("sl-import-result", handler);
    return ()=>{ window.removeEventListener("sl-import-result", handler); clearTimeout(importToastTimer.current); };
  },[]);

  // Guard beforeunload — avertit uniquement pendant la fenêtre de sauvegarde (400ms)
  useEffect(()=>{
    const handler = (e) => {
      if(window._autoSaveTimer){
        e.preventDefault();
        e.returnValue = "Des modifications sont en cours de sauvegarde. Voulez-vous vraiment quitter ?";
      }
    };
    window.addEventListener("beforeunload", handler);
    return ()=>window.removeEventListener("beforeunload", handler);
  },[]);
  const [showModalAnalyse, setShowModalAnalyse] = useState(false);
  const [showProfil,          setShowProfil]          = useState(false); // ouvre ModalMonProfil
  const [showUserMenu,        setShowUserMenu]         = useState(false); // Menu utilisateur — Header & Sidebar v4.0 §5

  // État de l'analyse active (synchronisé avec biens[bienActifId])
  const [activeTab,      setActiveTab]      = useState("bien");
  const [activeAnnee,    setActiveAnnee]    = useState(null);

  // Entrée active (pointeur vers biens[])
  const bienEntry = useMemo(()=>biens.find(b=>b.id===bienActifId)||null,[biens,bienActifId]);

  // R-002.M-CORRECTIF — Checkpoint 4 : lecture via l'Étude canonique
  // (selector Étude -> ViewModel legacy), au lieu d'un accès direct aux
  // champs de `bienEntry`. Les Tab components (TabBien, TabComptabilite,
  // TabHypotheses, TabSimHypotheses, TabRegimeFiscal...) restent INCHANGÉS
  // et continuent de recevoir la forme legacy qu'ils attendent déjà —
  // seule la SOURCE de cette forme change : elle provient maintenant de
  // toLegacyEntry(etudeActive) plutôt que d'un accès brut à bienEntry.
  //
  // Repli transitoire documenté (même principe qu'au Checkpoint 2) : si la
  // conversion legacy -> Étude échoue, on relit bienEntry directement —
  // aucun calcul financier n'est fait ici dans un cas comme dans l'autre,
  // seulement de la lecture de champs, donc ce repli ne viole pas
  // l'interdiction "UI -> calcul financier".
  const etudeActive = useMemo(() => {
    if (!bienEntry) return null;
    try { return loadEtudeFromLegacy(bienEntry); } catch (e) { return null; }
  }, [bienEntry]);

  const legacyViewModel = useMemo(() => {
    if (!etudeActive) return null;
    try { return toLegacyEntry(etudeActive); } catch (e) { return null; }
  }, [etudeActive]);

  const bien      = legacyViewModel?.bien       ?? bienEntry?.bien       ?? initBien;
  const annees    = legacyViewModel?.annees     ?? bienEntry?.annees     ?? {};
  const hypotheses    = legacyViewModel?.hypotheses    ?? bienEntry?.hypotheses    ?? initHypotheses;
  const simHypotheses = legacyViewModel?.simHypotheses ?? bienEntry?.simHypotheses ?? initSimHypotheses();
  const isSimulation  = bienEntry?.mode === "simulation";

  // Badge nouveauté
  const [showNewBadge,    setShowNewBadge]    = useState(()=>isNewVersion());
  const [showAnomalies,  setShowAnomalies]  = useState(false);
  // Tour d'accueil plein écran — one-shot, distinct de la checklist d'activation
  // (celle-ci n'a plus de clé "vu" : elle se recalcule en continu, §6/§15)
  const [showTour, setShowTour] = useState(()=>{
    try{ return !localStorage.getItem("sl_tour_done_v1"); }catch{ return true; }
  });
  const relaunchTour = useCallback(()=>{
    try{ localStorage.removeItem("sl_tour_done_v1"); }catch{}
    setShowTour(true);
  },[]);
  const [showPDF,             setShowPDF]             = useState(false);
  const [focusChargesNonce,    setFocusChargesNonce]   = useState(0); // Sprint 16 — demande de scroll vers la section Charges (CTA)
  // Sprint 16 — signal « charges incomplètes » : état DÉRIVÉ des hypothèses courantes (aucun stockage).
  // Le conteneur de contenu défile en interne et conserve sa position d'un onglet à l'autre : sans remise en
  // haut, un utilisateur arrivant depuis le bas de l'onglet Hypothèses ne verrait pas le signal (constaté en
  // recette : bandeau à −568 px). On remet donc le contenu en haut à l'arrivée sur une vue qui porte le signal.
  const signalCharges = signalChargesResultats({isSimulation, activeTab, simHypotheses});
  const contenuRef = useRef(null);
  // Sprint 18 — signal de complétude du Rétrospectif : dérivé des données annuelles courantes (rien n'est stocké).
  const signalRetro = signalRetrospectif({isSimulation, activeTab, annees, outils:{parseNum}});
  // Sprint 19 : IS invalide (Rétrospectif) → calcul de l'étude suspendu ; les vues de résultats affichent « Calcul impossible ».
  const signalActif = !!signalCharges || !!signalRetro;
  useEffect(()=>{ if(signalActif && contenuRef.current) contenuRef.current.scrollTop = 0; },[activeTab, signalActif]);
  const [confirmDeleteAnnee,  setConfirmDeleteAnnee]  = useState(null);
  const [confirmPos,           setConfirmPos]           = useState({top:0,left:0});   // Sprint 24 : position (viewport) de la confirmation de suppression d'année
  const [deleteAnneeToast,    setDeleteAnneeToast]    = useState(null); // toast confirmation suppression année
  const [showComparaison,setShowComparaison]= useState(false);
  useEffect(()=>{
    if(showNewBadge){
      markVersionSeen();
      const t = setTimeout(()=>setShowNewBadge(false), 5000);
      return ()=>clearTimeout(t);
    }
  },[showNewBadge]);

  // ── Mutateurs centralisés ────────────────────────────────────────────────────
  // R-002.L — updateEntry() supprimé (Objectif 13) : plus aucun appelant réel
  // dans le projet (setBien/setAnnees/setHypotheses/setSimHypotheses sont
  // tous migrés depuis R-002.F/G/H/I/J et n'y font plus référence). Vérifié
  // par recherche exhaustive avant suppression — voir rapport de sprint.

  // R-002.I — câblage réel PARTIEL : setBien mélange 4 concepts Domain
  // (Bien / Trajectoire / Acquisition / Fiscalite.dureeAmortissement) plus
  // les financements (prets[]). Les champs scalaires sont routés vers
  // Application -> Domain -> Repository -> adapter (performUpdateBienChamp,
  // R-002.I — câblage réel PARTIEL : setBien mélange 4 concepts Domain
  // (Bien / Trajectoire / Acquisition / Fiscalite.dureeAmortissement) plus
  // les financements (prets[]). Les champs scalaires sont routés vers
  // Application -> Domain -> Repository -> adapter (performUpdateBienChamp,
  // traduction explicite bornée par concept, cf. studyActions.js).
  //
  // R-002.J — les financements (prets[]) sont maintenant migrés eux aussi :
  // diff par id (stable, cf. initPret) entre l'ancien et le nouveau tableau
  // détermine ajout/modification/suppression, routé vers
  // performAddFinancement/performUpdateFinancement/performRemoveFinancement
  // -> Application -> Domain -> Repository -> adapter. Plus aucune branche
  // "ancien chemin" dans setBien.
  //
  // Comme en R-002.H/I : TabBien/TabRegimeFiscal/PretCard restent
  // INCHANGÉS, ils continuent d'appeler `setBien(updaterFn)` exactement
  // comme avant ; seule cette fonction traduit ce qui a changé vers
  // l'opération adéquate.
  const setBien = useCallback((v) => {
    if (!bienActifId) return;
    const prevBien = bienEntry?.bien || initBien;
    const nextBien = typeof v === "function" ? v(prevBien) : v;

    const changedKeys = Object.keys({ ...prevBien, ...nextBien }).filter(
      k => JSON.stringify(nextBien[k]) !== JSON.stringify(prevBien[k])
    );
    if (changedKeys.length === 0) return; // rien n'a changé

    const pretsChanged = changedKeys.includes("prets");
    const scalarKeysChanged = changedKeys.filter(k => k !== "prets");

    if (pretsChanged && scalarKeysChanged.length > 0) {
      throw new Error(
        "setBien (R-002.I/J): modification simultanée de prets[] et d'un autre champ en un seul appel — " +
        "non pris en charge, signalement requis avant d'étendre ce flux."
      );
    }

    if (pretsChanged) {
      // R-002.J — diff par id entre prevBien.prets et nextBien.prets :
      // addPret ajoute exactement 1 id, removePret en retire exactement 1,
      // setPret(index,key,val) modifie le contenu d'exactement 1 id existant
      // (vérifié par inspection, aucun appelant réel n'en touche plusieurs
      // à la fois). Garde-fou explicite si ce n'est plus vrai (STOP plutôt
      // que deviner), même esprit que le diff de setAnnees en R-002.H.
      const prevPrets = prevBien.prets || [];
      const nextPrets = nextBien.prets || [];
      const prevIds = prevPrets.map(p => p.id);
      const nextIds = nextPrets.map(p => p.id);
      const addedIds = nextIds.filter(id => !prevIds.includes(id));
      const removedIds = prevIds.filter(id => !nextIds.includes(id));
      const changedIds = nextIds.filter(id => {
        if (!prevIds.includes(id)) return false;
        const prevItem = prevPrets.find(p => p.id === id);
        const nextItem = nextPrets.find(p => p.id === id);
        return JSON.stringify(prevItem) !== JSON.stringify(nextItem);
      });
      const totalPretChanges = addedIds.length + removedIds.length + changedIds.length;

      if (totalPretChanges === 0) return; // rien n'a changé

      if (totalPretChanges > 1) {
        throw new Error(
          `setBien (R-002.J): modification simultanée de ${totalPretChanges} financement(s) en un seul appel — ` +
          "non pris en charge, signalement requis avant d'étendre ce flux."
        );
      }

      let result;
      if (addedIds.length === 1) {
        const nouveau = nextPrets.find(p => p.id === addedIds[0]);
        result = performAddFinancement(application, bienActifId, nouveau);
      } else if (removedIds.length === 1) {
        result = performRemoveFinancement(application, bienActifId, removedIds[0]);
      } else {
        const id = changedIds[0];
        const nouveau = nextPrets.find(p => p.id === id);
        result = performUpdateFinancement(application, bienActifId, id, nouveau);
      }

      setBiensAlreadyPersisted(prev => prev.map(b => (b.id === bienActifId ? result.legacyEntry : b)));
      return;
    }

    const legacyFieldsChanged = {};
    scalarKeysChanged.forEach(k => { legacyFieldsChanged[k] = nextBien[k]; });

    const result = performUpdateBienChamp(application, bienActifId, legacyFieldsChanged);
    if (result) {
      setBiensAlreadyPersisted(prev => prev.map(b => (b.id === bienActifId ? result.legacyEntry : b)));
    }
  }, [application, bienActifId, bienEntry, setBiensAlreadyPersisted]);
  // R-002.H — câblage réel : la mutation passe par Application
  // (setStudyPeriodeObservee/removeStudyPeriodeObservee) -> Domain
  // (Periode/ObservedData, garde-fou de mode déjà en place) ->
  // EtudeRepository.save() -> adapter localStorage, au lieu d'un simple
  // updateEntry() local. Même mécanisme qu'en R-002.F/G
  // (setBiensAlreadyPersisted, pas de double write, pas de second
  // mécanisme créé).
  //
  // Traduction explicite et bornée (pas un patch générique aveugle) :
  // addAnnee, TabComptabilite.set et BoutonCopierAnnee.handleCopy ne
  // modifient jamais plus d'une année à la fois, et deleteAnnee n'en
  // retire jamais plus d'une (vérifié par inspection du code réel, §4/§5
  // du sprint) — ces 4 composants restent INCHANGÉS, ils continuent
  // d'appeler `setAnnees(updaterFn)` exactement comme avant ; seule cette
  // fonction traduit ce qui a changé vers l'opération Domain correspondante.
  // Si un futur appelant modifiait plusieurs années en un seul appel, ce
  // cas n'est pas deviné : il est explicitement bloqué (règle STOP du
  // sprint §22) plutôt que traité au mieux.
  const setAnnees = useCallback((v) => {
    if (!bienActifId) return;
    const prevAnnees = bienEntry?.annees || {};
    const nextAnnees = typeof v === "function" ? v(prevAnnees) : v;

    const prevKeys = Object.keys(prevAnnees);
    const nextKeys = Object.keys(nextAnnees);
    const removed = prevKeys.filter(k => !nextKeys.includes(k));
    const addedOrChanged = nextKeys.filter(
      k => JSON.stringify(nextAnnees[k]) !== JSON.stringify(prevAnnees[k])
    );
    const totalChanges = removed.length + addedOrChanged.length;

    if (totalChanges === 0) return; // rien n'a changé, pas d'appel Application nécessaire

    if (totalChanges > 1) {
      throw new Error(
        `setAnnees (R-002.H): modification portant sur ${totalChanges} année(s) simultanément — ` +
        `non pris en charge par la migration Application/Repository. Signalement requis avant d'étendre ce flux.`
      );
    }

    const { legacyEntry } = removed.length === 1
      ? performRemovePeriode(application, bienActifId, Number(removed[0]))
      : performSetPeriode(application, bienActifId, Number(addedOrChanged[0]), nextAnnees[addedOrChanged[0]]);

    setBiensAlreadyPersisted(prev => prev.map(b => (b.id === bienActifId ? legacyEntry : b)));
  }, [application, bienActifId, bienEntry, setBiensAlreadyPersisted]);
  // R-002.F — câblage réel : la mise à jour passe par
  // Application.updateStudyInvestissement() -> Domain (Fiscalite.parametres)
  // -> EtudeRepository.save() -> adapter localStorage, au lieu d'un simple
  // updateEntry() local. `nextHyp` est l'objet hypotheses COMPLET souhaité
  // (comme le produit déjà TabHypotheses via son propre spread) — jamais un
  // patch partiel, donc aucun champ non concerné ne peut être perdu.
  //
  // setBiensAlreadyPersisted (au lieu de setBiens) : la donnée a déjà été
  // écrite dans localStorage par Application/Repository ci-dessus — on met
  // à jour l'affichage React SANS déclencher un second write via
  // useLocalStorage. UNE modification -> UNE persistance (sprint R-002.F
  // §12 : suppression du double write pour ce flux migré).
  const setHypotheses = useCallback((v) => {
    if (!bienActifId) return;
    const prevHyp = bienEntry?.hypotheses || initHypotheses;
    const nextHyp = typeof v === "function" ? v(prevHyp) : v;
    const { legacyEntry } = performUpdateHypotheses(application, bienActifId, nextHyp);
    setBiensAlreadyPersisted(prev => prev.map(b => (b.id === bienActifId ? legacyEntry : b)));
  }, [application, bienActifId, bienEntry, setBiensAlreadyPersisted]);
  // R-002.G — câblage réel : la mise à jour passe par
  // Application.updateStudyScenario() -> Domain (Scenario, garde-fou de
  // mode déjà en place) -> EtudeRepository.save() -> adapter localStorage,
  // au lieu d'un simple updateEntry() local. Même mécanisme qu'en R-002.F
  // (setHypotheses) : `nextSim` est l'objet simHypotheses COMPLET (jamais
  // un patch partiel), et setBiensAlreadyPersisted évite le double write —
  // réutilisation du mécanisme transitoire existant, pas d'un second.
  //
  // Si l'Étude active n'est pas en mode projection, Application/Domain
  // lève explicitement (garde-fou déjà testé en R-002.C/D) — ce flux ne
  // s'applique qu'aux Études Projection, comme TabSimHypotheses lui-même.
  const setSimHypotheses = useCallback((v) => {
    if (!bienActifId) return;
    const prevSim = bienEntry?.simHypotheses || initSimHypotheses();
    const nextSim = typeof v === "function" ? v(prevSim) : v;
    const { legacyEntry } = performUpdateScenario(application, bienActifId, nextSim);
    setBiensAlreadyPersisted(prev => prev.map(b => (b.id === bienActifId ? legacyEntry : b)));
  }, [application, bienActifId, bienEntry, setBiensAlreadyPersisted]);

  // ── Gestion biens ────────────────────────────────────────────────────────────
  const handleNewBien = useCallback(()=>{ setShowModalAnalyse(true); },[]);
  const handleNewSim  = useCallback(()=>{ setShowModalAnalyse(true); },[]);

  // R-002.E, converti R-002.M-CORRECTIF (Checkpoint 3) — câblage réel :
  // l'écriture passe par Application.createStudy() -> EtudeRepository.save()
  // -> adapter localStorage (studyActions.js). setBiensAlreadyPersisted (au
  // lieu de setBiens, ancien mécanisme de double write idempotent accepté
  // en R-002.E) synchronise l'état React SANS second write localStorage —
  // legacyEntry provient de la même conversion que celle utilisée par le
  // Repository pour écrire, contenu garanti identique.
  const handleCreateAnalyse = useCallback(({nom,type_bien,mode,annee_achat,annee_exploitation})=>{
    const { legacyEntry } = performCreateStudy(application, {nom,type_bien,mode,annee_achat,annee_exploitation});
    setBiensAlreadyPersisted(prev=>[...prev,legacyEntry]);
    setBienActifId(legacyEntry.id);
    setActiveTab(mode==="simulation"?"simhypotheses":"bien");
    setActiveAnnee(null);
    setShowDashboard(false);
    setShowModalAnalyse(false);
  },[application, setBiensAlreadyPersisted]);

  // Sprint 12 — « Créer le rétrospectif » d'une Projection : passe par
  // performCreateRetrospectiveFromProjection -> Application -> Repository (aucun accès direct
  // au stockage ici). Nouvelle étude : mode rétrospectif, même Bien.id, aucune donnée saisie.
  // Même séquence d'état que handleCreateAnalyse : synchronisation sans second write, puis
  // ouverture de la nouvelle étude via la sélection existante (setBienActifId).
  const handleCreateRetro = useCallback(()=>{
    if(!bienActifId) return;
    const { legacyEntry } = performCreateRetrospectiveFromProjection(application, bienActifId);
    setBiensAlreadyPersisted(prev=>[...prev,legacyEntry]);
    setBienActifId(legacyEntry.id);
    setActiveTab("bien");
    setActiveAnnee(null);
    setShowDashboard(false);
  },[application, bienActifId, setBiensAlreadyPersisted]);

  const handleSelectBien = useCallback((id)=>{
    setBienActifId(id);
    setActiveTab("bien");
    setActiveAnnee(null);
    setShowDashboard(false);
  },[]);

  // R-002.E, converti R-002.M-CORRECTIF (Checkpoint 3) — câblage réel : la
  // suppression passe par Application.removeStudy() -> EtudeRepository.
  // remove() -> adapter localStorage. setBiensAlreadyPersisted synchronise
  // l'état React sans second write (même garantie que ci-dessus).
  const handleDeleteBien = useCallback((id)=>{
    performRemoveStudy(application, id);
    setBiensAlreadyPersisted(prev=>prev.filter(b=>b.id!==id));
    if(bienActifId===id){ setBienActifId(null); setShowDashboard(true); }
  },[application, bienActifId, setBiensAlreadyPersisted, setBienActifId]);

  const handleBackToDashboard = useCallback(()=>{
    setShowDashboard(true);
    setBienActifId(null);
  },[]);

  // ── Import / Export ──────────────────────────────────────────────────────────
  // R-002.M-CORRECTIF — Checkpoint 5 : passe par Application.exportPortfolio
  // (Étude canonique -> Repository -> legacy JSON), au lieu de lire
  // `profil`/`biens` directement depuis l'état React. Le téléchargement
  // (Blob/DOM) reste une responsabilité UI, volontairement non déplacée.
  //
  // Différence documentée (rapport R-002.M-CORRECTIF) : exportPortfolio()
  // lit via EtudeRepository.list(), qui ignore silencieusement une entrée
  // non convertible en Étude Domain (cas très improbable — donnée
  // corrompue hors du fonctionnement normal de l'app) ; l'ancien chemin
  // exportait `biens` tel quel, sans cette validation. Écart mineur,
  // asssumé plutôt que masqué.
  const handleExport = useCallback(()=>{
    const payload = application.exportPortfolio(APP_VERSION);
    const data = JSON.stringify(payload,null,2);
    const blob  = new Blob([data],{type:"application/json"});
    const url   = URL.createObjectURL(blob);
    const a     = document.createElement("a");
    a.href=url;
    a.download=`stonelens-export-${new Date().toISOString().slice(0,10)}.json`;
    a.style.display="none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(()=>URL.revokeObjectURL(url), 100);
  },[application]);

  // R-002.M-CORRECTIF — Checkpoint 5 : passe par Application.importPortfolio
  // (même contrôle de forme, même fusion par id que l'ancien chemin —
  // R-002.D). setBiensAlreadyPersisted(application.listStudiesRaw())
  // resynchronise l'état React SANS second write, en relisant le RAW
  // fraîchement écrit par le Repository (listStudiesRaw, pas listStudies :
  // évite toute divergence si une entrée importée n'est pas convertible en
  // Étude Domain — l'import legacy reste tolérant à ce cas, R-002.D).
  const handleImport = useCallback((data)=>{
    const result = application.importPortfolio(data);
    window.dispatchEvent(new CustomEvent("sl-import-result",{detail:{ok:result.ok,msg:result.msg}}));
    if(!result.ok) return;
    setBiensAlreadyPersisted(application.listStudiesRaw());
    if(data?.profil?.prenom) setProfilAlreadyPersisted(normalizeProfil(application.getProfil()));
  },[application, setBiensAlreadyPersisted, setProfilAlreadyPersisted]);

  // R-002.M-CORRECTIF — Checkpoint 5 : application.resetAll() effectue
  // réellement les 3 écritures de suppression (Étude/Profil/Sélection) via
  // les Repositories ; les *AlreadyPersisted resynchronisent l'état React
  // sans réécrire par-dessus. Les 3 clés hors périmètre de la migration
  // (feedback/tour/version) restent purgées directement, comme avant —
  // non migrées, cf. R-002.D.
  const handleResetAll = useCallback(()=>{
    application.resetAll();
    setProfilAlreadyPersisted(initProfil());
    setBiensAlreadyPersisted([]);
    setBienActifId(null);
    setShowDashboard(true);
    try{
      ["sl_feedback_v1","sl_tour_done_v1","sl_version_seen_v1"].forEach(k=>localStorage.removeItem(k));
      setShowTour(true);
    } catch{}
  },[application, setProfilAlreadyPersisted, setBiensAlreadyPersisted]);

  // ── Export bien individuel ───────────────────────────────────────────────────
  // R-002.M-CORRECTIF — Checkpoint 5 : passe par Application.exportStudy.
  const handleExportBien = useCallback(()=>{
    if(!bienEntry) return;
    const payload = application.exportStudy(bienEntry.id, APP_VERSION);
    const data = JSON.stringify(payload,null,2);
    const blob  = new Blob([data],{type:"application/json"});
    const url   = URL.createObjectURL(blob);
    const nomFichier=(bienEntry.bien.nom||"bien").replace(/[^a-z0-9]/gi,"-").toLowerCase();
    const a     = document.createElement("a");
    a.href=url;
    a.download=`stonelens-${nomFichier}-${new Date().toISOString().slice(0,10)}.json`;
    a.style.display="none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(()=>URL.revokeObjectURL(url), 100);
  },[bienEntry,application]);

  // ── Timeline ─────────────────────────────────────────────────────────────────
  const anneesSaisies = useMemo(()=>Object.keys(annees).map(Number).sort((a,b)=>a-b),[annees]);
  const anneeAchat       = parseNum(bien.annee_achat)||new Date().getFullYear();
  const anneeExploitation= parseNum(bien.annee_exploitation)||anneeAchat;

  const addAnnee = useCallback(()=>{
    const next=anneesSaisies.length>0?Math.max(...anneesSaisies)+1:1;
    setAnnees(prev=>({...prev,[next]:initAnnee()}));
    setActiveAnnee(next);
    if(activeTab==="bien"||activeTab==="hypotheses") setActiveTab("comptabilite");
  },[anneesSaisies,activeTab,setAnnees]);

  const deleteAnnee = useCallback((a)=>{
    const anneeLabel = anneeExploitation+(a-1);
    setAnnees(prev=>{ const next={...prev}; delete next[a]; return next; });
    const remaining = anneesSaisies.filter(x=>x!==a);
    setActiveAnnee(remaining.length>0 ? remaining[remaining.length-1] : 0);
    setDeleteAnneeToast(`An. ${a} (${anneeLabel}) supprimée`);
    setTimeout(()=>setDeleteAnneeToast(null), 3000);
  },[anneesSaisies,anneeExploitation,setAnnees]);

  // Sprint 24 — refs de restitution du focus (✕ déclencheur, pastille d'année, « + année ») et flèches ← → de la navigation annuelle.
  // Le gestionnaire n'existe que dans la vue Comptabilité (cleanup à la sortie), ignore les zones de saisie, les modificateurs,
  // les fenêtres modales et la confirmation de suppression (décision pure : src/ui/navigationAnnees.js).
  const deleteTriggerRefs = useRef({});
  const chipRefs = useRef({});
  const addBtnRef = useRef(null);
  useEffect(()=>{
    if(activeTab!=="comptabilite"||showDashboard) return;
    const onKey=(e)=>{
      const cible=anneeCibleFleche({
        key:e.key, ctrlKey:e.ctrlKey, altKey:e.altKey, metaKey:e.metaKey, shiftKey:e.shiftKey, defaultPrevented:e.defaultPrevented, isComposing:e.isComposing,
        cible:e.target, anneesSaisies, anneeActive:activeAnnee,
        dialogueOuvert:!!document.querySelector('[role="dialog"][aria-modal="true"]'), confirmationOuverte:confirmDeleteAnnee!==null,
      });
      if(cible!==null){ e.preventDefault(); setActiveAnnee(cible); }
    };
    document.addEventListener("keydown",onKey);
    return ()=>document.removeEventListener("keydown",onKey);
  },[activeTab,showDashboard,anneesSaisies,activeAnnee,confirmDeleteAnnee]);
  // Sprint 24 — la confirmation de suppression d'année est positionnée en « fixed » (sinon rognée par la bande des années, qui défile : elle était invisible) ;
  // elle se ferme au défilement ou au redimensionnement pour ne jamais rester désalignée de la pastille.
  useEffect(()=>{
    if(confirmDeleteAnnee===null) return;
    const fermer=()=>setConfirmDeleteAnnee(null);
    window.addEventListener("resize",fermer); window.addEventListener("scroll",fermer,true);
    return ()=>{ window.removeEventListener("resize",fermer); window.removeEventListener("scroll",fermer,true); };
  },[confirmDeleteAnnee]);

  // ── Moteur calcul ────────────────────────────────────────────────────────────
  // R-002.M-CORRECTIF — Checkpoint 2, simplifié au Checkpoint 4 : réutilise
  // `etudeActive` (déjà calculé pour les lectures ci-dessus) au lieu de
  // reconvertir bienEntry -> Étude une seconde fois. Le recalcul principal
  // passe par Application.recalculateStudy (Étude canonique -> Engine).
  //
  // Repli transitoire documenté (dette assumée, rapport R-002.M-CORRECTIF) :
  // si etudeActive est absent (aucune Étude sélectionnée, ou conversion
  // legacy -> Étude ayant échoué), on retombe sur l'appel direct au moteur
  // pour ne jamais casser l'affichage. Aucune formule n'est dupliquée : ce
  // repli appelle les mêmes fonctions Engine importées, pas une seconde
  // implémentation.
  // Sprint 20 : `calcul` = état de calcul explicite (calcule | bloque + années/valeurs d'IS invalides), issu du calcul réel
  // (recalculateStudy) — jamais déduit d'un tableau de résultats vide.
  const { results, anomalies, calcul } = useMemo(() => {
    const computeDirect = () => {
      if (isSimulation) {
        const r = computeSimulation(bien, simHypotheses, hypotheses);
        return { results: r, anomalies: detectAnomalies(bien, annees, hypotheses, r), calcul: { etat: ETAT_CALCUL.CALCULE, erreurs: [] } };
      }
      const c = calculerRetrospectif(bien, annees, hypotheses);
      return { results: c.results, anomalies: detectAnomalies(bien, annees, hypotheses, c.results), calcul: { etat: c.etat, erreurs: c.erreurs } };
    };
    if (!etudeActive) return computeDirect();
    try {
      const computed = application.recalculateStudy(etudeActive);
      return { results: computed.results, anomalies: computed.anomalies, calcul: computed.calcul };
    } catch (e) {
      return computeDirect();
    }
  }, [etudeActive, application, bien, annees, hypotheses, simHypotheses, isSimulation]);
  const isInvalides = calcul.erreurs;
  const isBloque = calcul.etat === ETAT_CALCUL.BLOQUE;

  const isMobile      = useIsMobile();
  const collapsedEff  = sidebarEffectiveCollapsed(sidebarCollapsed, isMobile);   // Sprint 26 : la préférence desktop ne réduit jamais le tiroir mobile
  const reduceMotion  = useReducedMotion();                                      // Sprint 27 : transition de largeur neutralisée si « réduire les animations »
  const [sidebarOpen, setSidebarOpen] = useState(false); // tiroir mobile — Responsive Mobile Standard §4 (écart #1)
  // Fermeture automatique du drawer au changement d'onglet — §4, comportement obligatoire
  useEffect(()=>{ if(isMobile) setSidebarOpen(false); },[activeTab, isMobile]);
  const completion    = useCompletion(bien, annees, hypotheses, isSimulation ? simHypotheses : null);
  // En mode simulation, l'onglet comptabilite est remplacé par simhypotheses
  const navSaisieEffective = isSimulation
    ? NAV_SAISIE.map(n=>n.id==="comptabilite"
        ?{...n,id:"simhypotheses",label:tl("nav.hypotheses_sim"),icon:IcSimHyp,color:"#7C3AED"}
        :n)
    : NAV_SAISIE;
  const isGlobalTab   = navSaisieEffective.find(n=>n.id===activeTab)?.global??true;
  const currentNavItem= [...NAV_SAISIE,...NAV_RESULTATS].find(n=>n.id===activeTab);

  // ── Sprint 29 — export HTML des onglets de résultats ──────────────────────────
  // Registre des sélections d'affichage locales (Performance, Synthèse IA) publiées par les onglets ; la copie hors écran
  // rendue pour l'export en est amorcée. Aucune persistance, aucun calcul : l'export restitue l'état affiché.
  const exportRegistre = useRef({});
  const exportCtxLive  = useMemo(()=>({mode:"live",registre:exportRegistre}),[]);
  const [exportJob,    setExportJob]    = useState(null);
  const [exportErreur, setExportErreur] = useState(false);
  // Changement d'onglet, d'étude ou de langue : toute demande en cours est abandonnée (jamais d'export d'un contenu périmé).
  useEffect(()=>{ setExportJob(null); setExportErreur(false); },[activeTab,bienActifId,locale]);
  const lancerExportHtml = ()=>{
    if(exportJob||!bienEntry) return;
    if(!exportHtmlDisponible({onglet:activeTab,isBloque,results}).disponible) return;
    setExportErreur(false);
    setExportJob({id:Date.now(),onglet:activeTab,graines:{...exportRegistre.current},date:new Date()});
  };
  const terminerExportHtml = (job,capture)=>{
    try{
      const navItem = NAV_RESULTATS.find(n=>n.id===job.onglet);
      const titreOnglet = navItem?navItem.label:job.onglet;
      // Onglets à deux vues (Performance, Flux de trésorerie, Plus-value — Sprint 35) : la vue affichée au moment de l'export figure en sous-titre du document.
      const vuePerf = (job.onglet==="perf"||job.onglet==="flux"||job.onglet==="plusvalue") && job.graines[job.onglet] ? job.graines[job.onglet].vue : null;
      const html = construireDocumentHtml({
        lang:locale, titreOnglet,
        sousTitre: vuePerf ? tl(vuePerf==="detail"?"perf.view_detail":"perf.view_synthese") : "",
        nomBien:bien.nom||"", adresse:bien.adresse||"", typeBien:bien.type_bien||"", surface:bien.surface?`${bien.surface} m²`:"",
        modeLibelle: isSimulation?tl("perf.badge_projection"):tl("perf.badge_retro"),
        dateTexte:dateLongue(job.date,locale), versionApp:APP_VERSION, corpsHtml:capture.html,
        libelles:{imprimer:tl("exporthtml.doc_imprimer"),aide:tl("exporthtml.doc_aide"),pied:tl("exporthtml.doc_pied"),bien:tl("exporthtml.doc_bien"),
          adresse:tl("exporthtml.doc_adresse"),type:tl("exporthtml.doc_type"),surface:tl("exporthtml.doc_surface"),mode:tl("exporthtml.doc_mode"),
          genere:tl("exporthtml.doc_genere"),version:tl("exporthtml.doc_version")},
      });
      const blob = new Blob([html],{type:"text/html;charset=utf-8"});
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement("a");
      a.href=url; a.download=nomFichierExportHtml({nomBien:bien.nom,libelleOnglet:titreOnglet,date:job.date});
      a.style.display="none";
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(()=>URL.revokeObjectURL(url),100);
    }catch(err){ setExportErreur(true); }
    setExportJob(null);
  };

  // ── Dashboard ─────────────────────────────────────────────────────────────────
  if(showDashboard){
    return(
      <>
        <Dashboard
          profil={profil}
          biens={biens}
          onSelectBien={handleSelectBien}
          onNewBien={handleNewBien}
          onNewSim={handleNewSim}
          onDeleteBien={handleDeleteBien}
          onImport={handleImport}
          onExport={handleExport}
          onResetAll={handleResetAll}
          onCompare={biens.length>=2?()=>setShowComparaison(true):null}
          onOpenProfil={()=>setShowProfil(true)}
          onRelaunchTour={relaunchTour}
          scrollRef={dashboardScrollRef}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={toggleSidebarCollapsed}
        />
        {showModalAnalyse&&<ModalNouvelleAnalyse onConfirm={handleCreateAnalyse} onClose={()=>setShowModalAnalyse(false)}/>}
        {/* Sprint 20 : le bouton « Comparer mes biens » du Bureau n'ouvrait rien (la comparaison n'était rendue que dans la vue Analyse) — correction minimale, indispensable à l'état « Calcul impossible » de la comparaison. */}
        {showComparaison&&<VueComparaison biens={biens} hypotheses_default={hypotheses} onClose={()=>setShowComparaison(false)} onOpenBien={(id)=>{ setShowComparaison(false); handleSelectBien(id); }}/>}
        {showProfil&&<ModalMonProfil profil={profil} onSave={setProfil} onClose={()=>setShowProfil(false)}/>}
        {showTour&&(
          <TourOnboarding
            onNavigate={()=>{ if(biens.length===0) handleNewBien(); }}
            onDone={()=>{ try{ localStorage.setItem("sl_tour_done_v1","1"); }catch{} setShowTour(false); }}
          />
        )}
      </>
    );
  }

  // ── Analyse ────────────────────────────────────────────────────────────────────
  // Bandeaux d'avertissement des vues de résultats — SEUL point de rendu (écran ET copie hors écran de l'export HTML, Sprint 29).
  // En export, les actions de navigation sont neutres (les boutons sont retirés du document).
  const renderBandeauxResultats=(pourExport)=>(
    <>
      {signalCharges&&(
        <BandeauChargesIncompletes signal={signalCharges}
          onOuvrirHypotheses={pourExport?()=>{}:()=>{ setActiveTab(cibleNavigationCta(signalCharges)); setFocusChargesNonce(n=>n+1); }}/>
      )}
      {signalRetro&&!isBloque&&(
        <BandeauCompletudeRetrospectif signal={signalRetro}
          onOuvrirComptabilite={pourExport?()=>{}:()=>{ const cible=cibleNavigationRetro(signalRetro); setActiveTab(cible.onglet); if(cible.annee) setActiveAnnee(cible.annee); }}/>
      )}
    </>
  );
  const renderContent=()=>{
    switch(activeTab){
      case "bien":         return <TabBien bien={bien} setBien={setBien} isSimulation={isSimulation}/>;
      case "fiscal":       return <TabRegimeFiscal bien={bien} setBien={setBien}/>;
      case "comptabilite":   return <TabComptabilite annees={annees} setAnnees={setAnnees} activeAnnee={activeAnnee} anneeExploitation={anneeExploitation} bien={bien} hypotheses={hypotheses}/>;
      case "simhypotheses":  return <TabSimHypotheses simHypotheses={simHypotheses} setSimHypotheses={setSimHypotheses} bien={bien} focusChargesNonce={focusChargesNonce} onFocusChargesDone={()=>setFocusChargesNonce(0)}/>;
      case "hypotheses":   return <TabHypotheses hypotheses={hypotheses} setHypotheses={setHypotheses}/>;
      case "perf":         return <TabPerformance results={results} isSimulation={isSimulation}/>;
      case "flux":         return <TabFlux results={results} isSimulation={isSimulation}/>;
      case "plusvalue":    return <TabPlusValue results={results} bien={bien} isSimulation={isSimulation} hypotheses={hypotheses} simHypotheses={simHypotheses}/>;
      case "synthese_resultats": return <TabSyntheseResultats results={results} bien={bien} isSimulation={isSimulation} hypotheses={hypotheses} simHypotheses={simHypotheses}/>;
      case "indicateurs":  return <TabIndicateurs results={results} bien={bien} hypotheses={hypotheses} isSimulation={isSimulation}/>;
      case "graphiques":   return <TabGraphiques results={results} bien={bien} hypotheses={hypotheses}/>;
      case "synthese":     return <TabSynthese results={results} bien={bien} annees={annees} hypotheses={hypotheses} profil={profil} isSimulation={isSimulation} simHypotheses={simHypotheses}/>;
      case "glossaire":   return <TabGlossaire/>;
      case "feedback":    return <TabFeedback profil={profil}/>;
      case "guide":       return <TabGuide onRelaunchTour={relaunchTour}/>;
      case "parametres":  return <TabParametres biens={biens} onImport={handleImport} onExport={handleExport} onResetAll={handleResetAll} onRelaunchTour={relaunchTour}/>;
      default: return null;
    }
  };

  return(
    <>
    {/* Scrollbar mince spec YourStone — pouce #D4CFC9, track transparent.
        Injection globale (UX Référentiel v1.1 §3 / checklist #4) — auparavant
        scopée à .sl-sidebar uniquement, les zones de contenu gardaient la
        scrollbar native du navigateur. */}
    <style>{`
      * { scrollbar-width: thin; scrollbar-color: #D4CFC9 transparent; }
      *::-webkit-scrollbar { width: 5px; height: 5px; }
      *::-webkit-scrollbar-track { background: transparent; }
      *::-webkit-scrollbar-thumb { background: #D4CFC9; border-radius: 10px; }
      *::-webkit-scrollbar-thumb:hover { background: #B8B2AA; }
      /* Anneau de focus clavier — UI Style & Icônes §7, T.bleu jamais T.rose */
      button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible {
        outline: 2px solid #284EAF;
        outline-offset: 2px;
      }
      button:focus:not(:focus-visible), input:focus:not(:focus-visible),
      select:focus:not(:focus-visible), textarea:focus:not(:focus-visible) { outline: none; }
    `}</style>
    <div style={S.app}>
      {/* Toast suppression année */}
      {deleteAnneeToast&&(
        <div style={{position:"fixed",top:60,right:20,zIndex:9999,background:"#F0FDF4",border:"1px solid #86EFAC",borderRadius:6,padding:"12px 18px",fontSize:12,fontWeight:600,color:"#166534",boxShadow:"0 4px 16px rgba(0,0,0,0.1)",display:"flex",alignItems:"center",gap:8}}>
          <span>✓</span>{deleteAnneeToast}
        </div>
      )}
      {/* Toast import */}
      {importToast&&(
        <div style={{position:"fixed",top:60,right:20,zIndex:9999,
          background:importToast.ok?"#F0FDF4":"#FEF2F2",
          border:`1px solid ${importToast.ok?"#86EFAC":"#FECACA"}`,
          borderRadius:6,padding:"12px 18px",fontSize:12,fontWeight:600,
          color:importToast.ok?"#166534":"#991B1B",
          boxShadow:"0 4px 16px rgba(0,0,0,0.1)",maxWidth:340,
          display:"flex",alignItems:"center",gap:8}}>
          <span>{importToast.ok?"✓":"✕"}</span>
          {importToast.msg}
        </div>
      )}
      {/* TOPBAR — épurée : logo + autosave (le profil vit désormais dans la sidebar) */}
      {/* Sprint 21 : sur mobile, la barre se replie sur plusieurs lignes (aucune action ne sort de l'écran) et la date est masquée. */}
      {/* Sprint 22 : hors mobile, la barre se replie au lieu de déborder (« Créer le rétrospectif » sortait de l'écran entre ~600 et ~850 px quand la date est longue, ex. « mercredi 28 octobre » + badge de version) ;
          rien n'est masqué, et le rendu est inchangé tant que tout tient sur une ligne (40 px + 2×6 px de marge = 52 px de contenu, comme avant). */}
      <div style={isMobile?{...S.topbar,flexWrap:"wrap",height:"auto",minHeight:52,padding:"6px 12px",gap:"6px 8px"}:{...S.topbar,flexWrap:"wrap",height:"auto",minHeight:40,padding:"6px 20px",gap:"6px 16px"}}>
        <div style={isMobile?{...S.topbarBrand,flex:"1 1 auto",minWidth:0,flexWrap:"wrap",gap:"4px 10px"}:S.topbarBrand}>
          {/* Hamburger — ouvre le tiroir mobile, première position, écart #1 */}
          {isMobile&&(
            <button type="button" onClick={()=>setSidebarOpen(p=>!p)}
              aria-label={sidebarOpen?"Fermer le menu":"Ouvrir le menu"}
              style={{background:"none",border:"none",cursor:"pointer",padding:"4px 6px",color:"rgba(255,255,255,0.8)",fontSize:18,lineHeight:1,flexShrink:0,minWidth:44,minHeight:44,display:"flex",alignItems:"center",justifyContent:"center"}}>
              {sidebarOpen?"✕":"☰"}
            </button>
          )}
          <button type="button" onClick={handleBackToDashboard}
            style={{background:"transparent",border:"none",color:"#9A9691",cursor:"pointer",padding:"0 6px 0 0",lineHeight:1,opacity:0.7,display:"flex",alignItems:"center"}}
            title="Tableau de bord" onMouseEnter={e=>e.currentTarget.style.opacity=1} onMouseLeave={e=>e.currentTarget.style.opacity=0.7}>
            <IcBien size={16} color="#9A9691"/>
          </button>
          <ReturnLogo size={32} showText={true} dark={true}/>
          {isSimulation&&<span style={{display:"flex",alignItems:"center",gap:5,background:"#7C3AED",color:C.blanc,fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:10,letterSpacing:"0.04em",marginLeft:4}}><IcSimHyp size={10} color={C.blanc}/> SIMULATION</span>}
          {showNewBadge&&<span style={{background:C.rose,color:C.blanc,fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:10,letterSpacing:"0.04em",marginLeft:4}}>v{APP_VERSION} — NOUVEAU</span>}
        </div>
        <AutoSaveIndicator/>
        {!isMobile&&<span style={{fontSize:11,color:"#ffffff88",fontWeight:500,whiteSpace:"nowrap"}}>{getToday(locale)}</span>}
        <AnomaliesBadge anomalies={anomalies} onClick={()=>setShowAnomalies(true)}/>
        {isSimulation&&bienEntry&&(
          <button type="button" onClick={handleCreateRetro} title={tl("workspace.btn_create_retro_title")}
            style={{background:"transparent",border:"1px solid #7C3AED",borderRadius:3,padding:"4px 10px",cursor:"pointer",color:"#C4B5FD",fontSize:11,fontWeight:600,fontFamily:"'Poppins',sans-serif",whiteSpace:"nowrap"}}>
            {tl("workspace.btn_create_retro")}
          </button>
        )}
        {bienEntry&&Object.keys(annees).length>0&&(
          isBloque
            ? <button type="button" disabled aria-disabled="true" data-testid="pdf-indisponible"
                title={tl("calculBloque.pdf_indisponible")} aria-label={tl("calculBloque.pdf_bouton_aria")}
                style={{background:"transparent",border:`1px dashed rgba(255,255,255,0.15)`,borderRadius:3,padding:"4px 10px",cursor:"not-allowed",opacity:0.45,color:"#9A9691",fontSize:11,fontFamily:"'Poppins',sans-serif"}}>
                PDF ⛔
              </button>
            : <button type="button" onClick={()=>setShowPDF(true)}
                style={{background:"transparent",border:`1px solid rgba(255,255,255,0.15)`,borderRadius:3,padding:"4px 10px",cursor:"pointer",color:"#9A9691",fontSize:11,fontFamily:"'Poppins',sans-serif"}}>
                PDF
              </button>
        )}
      </div>


      <div style={S.body}>
        {/* Contenu de la sidebar — extrait en composant interne pour être rendu à la fois
            dans le tiroir mobile et l'aside desktop sans duplication (§4, pattern SidebarContent) */}
        {(() => {
          // Sprint 26 : même sidebar et même préférence (état porté par App) que le Dashboard. Appelée comme une fonction : pas de remontage à chaque rendu.
          const SidebarContent = () => (
            <>
              {/* Sidebar constante — Shell Navigation → Collection → Workspace v1.0 §2 :
                  la sidebar affiche toujours le même menu, identique à celui du Dashboard.
                  Les 11 facettes de l'analyse ont migré dans une barre d'onglets à l'intérieur
                  du Workspace (voir WorkspaceTabs, rendue dans le contenu principal). */}
              {!isMobile&&<SidebarToggleBar collapsed={collapsedEff} onToggle={toggleSidebarCollapsed}/>}
              <div style={{flex:1,overflowY:"auto"}}>
                <div style={S.sidebarGroup}>
                  {!collapsedEff&&<div style={S.sidebarGroupLabel}>{tl("dashboard.group_globale")}</div>}
                  <SidebarNavButton testid="sidebar-nav-portefeuille" active={false} collapsed={collapsedEff} icon={IcBien} label={tl("dashboard.nav_portefeuille")} onClick={handleBackToDashboard}/>
                </div>
              </div>
              <SidebarSystemGroup active={activeTab} onSelect={setActiveTab} collapsed={collapsedEff}/>
              {/* Avatar de compte — ouvre le Menu utilisateur, Header & Sidebar v4.0 §5 */}
              <SidebarProfile profil={profil} collapsed={collapsedEff} open={showUserMenu} onToggle={()=>setShowUserMenu(v=>!v)}
                onSelectProfil={()=>{ setShowProfil(true); setShowUserMenu(false); }}
                onSelectGuide={()=>{ setActiveTab("guide"); setShowUserMenu(false); }}
                onSelectFeedback={()=>{ setActiveTab("feedback"); setShowUserMenu(false); }}
                onSelectParametres={()=>{ setActiveTab("parametres"); setShowUserMenu(false); }}
                onClose={()=>setShowUserMenu(false)}/>
              {/* Zone basse persistante — identité Return */}
              <SidebarIdentity collapsed={collapsedEff}/>
            </>
          );
          return(
            <>
              {/* Tiroir mobile — overlay + backdrop, écart #1. z-index 29/30, largeur 260px,
                  conforme Responsive Mobile Standard §4 */}
              {isMobile&&sidebarOpen&&(
                <>
                  <div onClick={()=>setSidebarOpen(false)}
                    style={{position:"fixed",inset:0,background:"rgba(28,25,23,0.5)",zIndex:29}}/>
                  <style>{`@keyframes ys-drawer-fade-in { from{opacity:0;transform:translateX(-8px);} to{opacity:1;transform:translateX(0);} }`}</style>
                  <aside style={{position:"fixed",top:52,left:0,bottom:0,width:260,background:C.blanc,zIndex:30,borderRight:`1px solid ${C.border}`,boxShadow:"4px 0 20px rgba(28,25,23,0.15)",animation:"ys-drawer-fade-in 0.18s ease",display:"flex",flexDirection:"column",overflowY:"auto",paddingBottom:"env(safe-area-inset-bottom, 0px)"}}>
                    {SidebarContent()}
                  </aside>
                </>
              )}
              {/* Aside desktop — sticky, inchangé */}
              {!isMobile&&(
                <div className="sl-sidebar" data-collapsed={collapsedEff?"true":"false"} style={S.sidebarBox(collapsedEff,reduceMotion)}>
                  {SidebarContent()}
                </div>
              )}
            </>
          );
        })()}

        {/* MAIN */}
        <div style={S.main}>
          {/* Analyse active — remonté depuis la sidebar (désormais constante), Shell Navigation
              → Collection → Workspace v1.0 §2/§4. Nom du bien + complétion globale. */}
          {bien.nom&&(
            <div style={{padding:"12px 20px",borderBottom:`1px solid ${C.border}`,background:C.blanc,display:"flex",alignItems:"center",gap:16,flexWrap:"wrap",flexShrink:0}}>
              <div style={{minWidth:0}}>
                <div style={{fontSize:9,fontWeight:700,letterSpacing:"0.12em",textTransform:"uppercase",color:C.gris}}>Analyse active</div>
                <div style={{fontSize:13,fontWeight:700,color:C.noir,lineHeight:1.3}}>{bien.nom}</div>
                {bien.surface&&<div style={{fontSize:10,color:C.gris,marginTop:1}}>{bien.type_bien}{bien.surface?` · ${bien.surface} m²`:""}</div>}
              </div>
              {/* Barre de progression globale de complétion */}
              {(()=>{
                const scores = Object.values(completion);
                const avg = scores.length>0 ? Math.round(scores.reduce((s,v)=>s+v,0)/scores.length) : 0;
                const col = avg===100?C.vert:avg>=60?C.or:C.rose;
                return avg<100?(
                  <div style={{marginLeft:"auto",minWidth:140,flexShrink:0}}>
                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
                      <span style={{fontSize:10,color:C.gris}}>Complétion</span>
                      <span style={{fontSize:10,fontWeight:700,color:col}}>{avg}%</span>
                    </div>
                    <div style={{height:3,borderRadius:2,background:C.border,overflow:"hidden"}}>
                      <div style={{width:`${avg}%`,height:"100%",background:col,borderRadius:2,transition:"width 0.4s"}}/>
                    </div>
                  </div>
                ):null;
              })()}
            </div>
          )}

          {/* WorkspaceTabs — les 11 facettes de l'analyse, remontées depuis la sidebar.
              Onglets soulignés : actif = texte C.noir + soulignement C.rose (décision du 15/08).
              Défilement horizontal sur mobile plutôt qu'un repli — gap ouvert du handoff (§7),
              traité ici par défaut cohérent avec la règle générale des conteneurs larges. */}
          <div style={{display:"flex",overflowX:"auto",borderBottom:`1px solid ${C.border}`,background:C.blanc,flexShrink:0,scrollbarWidth:"none"}}>
            {[...navSaisieEffective, ...NAV_RESULTATS.filter(item=>item.id!=="feedback")].map(item=>{
              const active = activeTab===item.id;
              return(
                <button type="button" key={item.id} onClick={()=>setActiveTab(item.id)}
                  style={{
                    display:"flex",alignItems:"center",gap:6,
                    padding:isMobile?"12px 14px":"10px 14px",
                    background:"none",border:"none",
                    borderBottom:active?`2px solid ${C.rose}`:"2px solid transparent",
                    color:active?C.noir:C.gris,fontWeight:active?600:400,fontSize:12,
                    cursor:"pointer",whiteSpace:"nowrap",flexShrink:0,
                    fontFamily:"'Poppins',sans-serif",transition:"all 0.12s",
                    minHeight:isMobile?44:undefined,
                  }}>
                  <item.icon size={14} color={active?C.noir:C.gris}/>
                  {item.label}
                  <CompletionDot score={completion[item.id]??0}/>
                </button>
              );
            })}
          </div>

          {/* TIMELINE — uniquement pertinente pour la facette Comptabilité (les autres facettes
              ne sont pas année par année) — masquée sur toutes les autres facettes (17/08→18/08). */}
          {activeTab==="comptabilite"&&(()=>{
            // Sprint 24 : décision de navigation unique (src/ui/navigationAnnees.js), partagée avec les flèches ← → du clavier ;
            // depuis l'état « aucune année sélectionnée », › sélectionne la première année (il sautait auparavant l'An.1).
            const anneePrec = anneeVoisine(anneesSaisies, activeAnnee, -1);
            const anneeSuiv = anneeVoisine(anneesSaisies, activeAnnee, +1);
            const canPrev   = anneePrec !== null;
            const canNext   = anneeSuiv !== null;
            const goTo = (a) => setActiveAnnee(a);
            const btnStyle = (enabled) => ({
              background:"transparent",border:`1px solid ${C.border}`,
              borderRadius:3,width:isMobile?44:28,height:isMobile?44:28,display:"flex",alignItems:"center",justifyContent:"center",
              cursor:enabled?"pointer":"not-allowed",color:enabled?C.gris:C.border,fontSize:13,
              flexShrink:0,transition:"all 0.15s",fontFamily:"'Poppins',sans-serif",
            });
            return(
              /* Sprint 22 : en mobile, la rangée passe à la ligne — 1re ligne ‹ › Achat ; 2e ligne : bande des années (défilement interne conservé) suivie de « + année ».
                 (avant : la bande était écrasée à 0–56 px, donc les pastilles étaient inaccessibles à 320–390 px). */
              <div style={{...S.timeline,gap:isMobile?"8px 6px":6,padding:"10px 20px",...(isMobile?{flexWrap:"wrap"}:{})}}>
                {/* Flèches nav */}
                <button type="button" style={btnStyle(canPrev)} disabled={!canPrev} onClick={()=>canPrev&&goTo(anneePrec)} title={tl("year.prev_title")} aria-label={tl("year.prev_label")} aria-keyshortcuts="ArrowLeft">‹</button>
                <button type="button" style={btnStyle(canNext)} disabled={!canNext} onClick={()=>canNext&&goTo(anneeSuiv)} title={tl("year.next_title")} aria-label={tl("year.next_label")} aria-keyshortcuts="ArrowRight">›</button>

                {/* An.0 — Achat, référence non navigable depuis Comptabilité */}
                <div style={{...S.yearYear0,flexShrink:0,opacity:0.35,cursor:"default"}}
                  title="L'année d'achat n'a pas de comptabilité d'exploitation">
                  Achat · {anneeAchat}
                </div>
                {isMobile&&<div aria-hidden="true" style={{flexBasis:"100%",height:0}}/>}

                {/* Chips années */}
                <div style={{display:"flex",gap:6,overflowX:"auto",flex:1,minWidth:0,scrollbarWidth:"none"}}>
                  {anneesSaisies.map(a=>{
                    const d = annees[a]||{};
                    const hasData = ["loyers_hc","charges_copro","dotation_amortissement"].some(k=>String(d[k]||"").trim()!=="");
                    const isConfirming = confirmDeleteAnnee===a;
                    return(
                      <div key={a} style={{flexShrink:0,position:"relative"}}>
                        {/* Chip principale — Sprint 24 : bouton natif (Tab, Entrée, Espace) ; aria-current signale l'année active */}
                        <button type="button" ref={el=>{ chipRefs.current[a]=el; }} aria-current={activeAnnee===a?"true":undefined}
                          style={{...S.yearChip(activeAnnee===a?"active":"filled"),display:"flex",alignItems:"center",gap:4,paddingRight:24,fontFamily:"inherit",lineHeight:"inherit",margin:0,textAlign:"left"}}
                          onClick={()=>{ if(!isConfirming) goTo(a); }}>
                          An.{a} · {anneeExploitation+(a-1)}
                          {hasData&&activeAnnee!==a&&<span style={{width:5,height:5,borderRadius:"50%",background:C.vert,flexShrink:0}}/>}
                        </button>
                        {/* Bouton ✕ — Sprint 24 : frère de la pastille (plus de bouton imbriqué), nom accessible = année supprimée */}
                        <button type="button" ref={el=>{ deleteTriggerRefs.current[a]=el; }}
                          aria-label={tl("year.delete_label").replace("{n}",a)} aria-expanded={isConfirming}
                          onClick={e=>{ e.stopPropagation(); if(isConfirming){ setConfirmDeleteAnnee(null); return; }
                            const r=e.currentTarget.getBoundingClientRect(); setConfirmPos({top:Math.round(r.bottom+6),left:Math.round(Math.max(8,Math.min(r.left-40,window.innerWidth-200)))}); setConfirmDeleteAnnee(a); }}
                          style={{position:"absolute",right:4,top:"50%",transform:"translateY(-50%)",background:"transparent",border:"none",cursor:"pointer",color:isConfirming?C.rose:C.gris,fontSize:11,lineHeight:1,padding:"0 2px",fontFamily:"'Poppins',sans-serif"}}>
                          ✕
                        </button>
                        {/* Confirmation inline sous la pastille — alertdialog nommé (même précédent que la bascule de modèle) ; focus restitué à la fermeture */}
                        {isConfirming&&(
                          <div role="alertdialog" aria-label={tl("year.confirm_title").replace("{n}",a)} style={{position:"fixed",top:confirmPos.top,left:confirmPos.left,zIndex:100,background:C.blanc,border:`1.5px solid ${C.rose}`,borderRadius:4,padding:"8px 12px",minWidth:160,boxShadow:"0 4px 16px rgba(0,0,0,0.12)"}}>
                            <div style={{fontSize:10,fontWeight:700,color:"#991B1B",marginBottom:6}}>{tl("year.confirm_title").replace("{n}",a)}</div>
                            <div style={{display:"flex",gap:6}}>
                              <button type="button" onClick={()=>{ const reste=anneesSaisies.filter(x=>x!==a); deleteAnnee(a); setConfirmDeleteAnnee(null); requestAnimationFrame(()=>{ (reste.length>0?chipRefs.current[reste[reste.length-1]]:addBtnRef.current)?.focus?.(); }); }}
                                style={{flex:1,background:C.rose,color:C.blanc,border:"none",borderRadius:3,padding:"4px 0",fontSize:10,fontWeight:700,cursor:"pointer",fontFamily:"'Poppins',sans-serif"}}>
                                {tl("year.confirm_delete")}
                              </button>
                              <button type="button" onClick={()=>{ setConfirmDeleteAnnee(null); requestAnimationFrame(()=>deleteTriggerRefs.current[a]?.focus?.()); }}
                                style={{flex:1,background:"transparent",border:`1px solid ${C.border}`,borderRadius:3,padding:"4px 0",fontSize:10,cursor:"pointer",color:C.gris,fontFamily:"'Poppins',sans-serif"}}>
                                {tl("year.confirm_cancel")}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Bouton ajout */}
                {!isSimulation&&(
                  <button type="button" ref={addBtnRef} style={{...S.addYearBtn,flexShrink:0}} onClick={addAnnee}>
                    + {anneeExploitation+(anneesSaisies.length>0?anneesSaisies[anneesSaisies.length-1]:0)}
                  </button>
                )}
              </div>
            );
          })()}

          {/* CONTENU */}
          <ExportHtmlContext.Provider value={exportCtxLive}>
          <div ref={contenuRef} style={{...S.content,paddingBottom:32}}>
            {/* Sprint 29 — action « Exporter HTML » : six onglets de résultats uniquement, en haut de la zone de résultats */}
            {estOngletExportableHtml(activeTab)&&bienEntry&&(()=>{
              const dispo = exportHtmlDisponible({onglet:activeTab,isBloque,results});
              const raison = dispo.disponible?"":tl(dispo.raison==="bloque"?"exporthtml.indispo_bloque":"exporthtml.indispo_sans_resultats");
              return(
                <div data-testid="export-html-barre" style={{display:"flex",flexWrap:"wrap",justifyContent:"flex-end",alignItems:"center",gap:"6px 12px",marginBottom:14}}>
                  {!dispo.disponible&&<span id="export-html-raison" data-testid="export-html-raison" style={{fontSize:11.5,color:C.gris,flex:"1 1 200px",textAlign:"right"}}>{raison}</span>}
                  {exportErreur&&<span role="alert" data-testid="export-html-erreur" style={{fontSize:11.5,color:"#DC2626"}}>{tl("exporthtml.erreur")}</span>}
                  <BtnSecondary data-testid="export-html-btn" disabled={!dispo.disponible||!!exportJob} aria-busy={exportJob?"true":undefined}
                    aria-describedby={!dispo.disponible?"export-html-raison":undefined} title={raison||undefined}
                    onClick={lancerExportHtml} style={{minHeight:isMobile?44:36,whiteSpace:"nowrap"}}>
                    <IcDownload size={14} color="currentColor"/>{exportJob?tl("exporthtml.en_cours"):tl("exporthtml.bouton")}
                  </BtnSecondary>
                </div>
              );
            })()}
            {!isGlobalTab&&activeAnnee!==null&&activeAnnee>0&&(
              <div style={{display:"inline-flex",alignItems:"center",gap:8,background:C.blanc,border:`1px solid ${C.border}`,borderRadius:3,padding:"5px 14px",marginBottom:24,fontSize:12,color:C.brun}}>
                <span style={{fontWeight:700,color:C.noir}}>Année {activeAnnee}</span>
                <span style={{color:C.gris}}>·</span>
                <span style={{fontWeight:600,color:C.or}}>{anneeExploitation+(activeAnnee-1)}</span>
                {currentNavItem&&<><span style={{color:C.border}}>|</span><span style={{color:currentNavItem.color}}>{currentNavItem.icon} {currentNavItem.label}</span></>}
              </div>
            )}
            {!isGlobalTab&&(activeAnnee===null||activeAnnee===0)&&activeTab==="comptabilite"&&(
              <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",height:"52vh",gap:14,textAlign:"center",padding:"0 32px"}}>
                <div style={{width:56,height:56,borderRadius:"50%",background:`${C.or}18`,border:`2px dashed ${C.or}`,display:"flex",alignItems:"center",justifyContent:"center",}}><IcGlossaire size={24} color={`${C.or}`}/></div>
                <div style={{fontSize:15,fontWeight:700,color:C.noir}}>Aucune année d&apos;exploitation sélectionnée</div>
                <div style={{fontSize:13,color:C.gris,maxWidth:360,lineHeight:1.6}}>
                  La comptabilité commence à partir de <strong>An. 1 ({anneeExploitation})</strong>.
                  Cliquez sur <strong>+ {anneeExploitation}</strong> pour créer la première année.
                </div>
              </div>
            )}
            {!isGlobalTab&&(activeAnnee===null||activeAnnee===0)&&activeTab!=="comptabilite"&&(
              <div style={{...S.infoBox,borderLeftColor:C.or}}>
                Sélectionnez une année dans la timeline ou créez-en une nouvelle avec <strong>+ Année</strong> pour saisir les données.
              </div>
            )}
            {/* Sprint 16 — signal « charges incomplètes » : état DÉRIVÉ des hypothèses courantes (aucun stockage),
                rendu une seule fois pour toutes les vues de résultats d'une Projection. Navigation = mécanisme existant (setActiveTab). */}
            {renderBandeauxResultats(false)}
            {/* Checklist d'activation — visible dès qu'un bien est actif, jamais gérée par un flag "vu" (§6/§15) */}
            {!showDashboard&&bien.nom&&(
              <ActivationChecklistCard
                bien={bien} annees={annees} hypotheses={hypotheses}
                onNavigate={(tab)=>{ setActiveTab(tab); if(!["bien","fiscal","hypotheses"].includes(tab)){ if(anneesSaisies.length>0) setActiveAnnee(anneesSaisies[0]); } }}
              />
            )}
            {isBloque&&ONGLETS_RESULTATS_RETROSPECTIF.includes(activeTab)
              ? <BandeauCalculBloque invalides={isInvalides} onglet={activeTab} onCorriger={()=>{ setActiveTab("comptabilite"); setActiveAnnee(isInvalides[0].annee); }}/>
              : renderContent()}
          </div>
          </ExportHtmlContext.Provider>
        </div>
      </div>
    </div>
    {exportJob&&(
      <ExportHtmlHost job={exportJob} onCapture={terminerExportHtml} onErreur={()=>{ setExportErreur(true); setExportJob(null); }}>
        {renderBandeauxResultats(true)}
        {renderContent()}
      </ExportHtmlHost>
    )}
    {showAnomalies&&<PanneauAnomalies anomalies={anomalies} onClose={()=>setShowAnomalies(false)}/>}
    {showPDF&&bienEntry&&!isBloque&&<ExportPDFModal bien={bien} annees={annees} hypotheses={hypotheses} results={results} profil={profil} onClose={()=>setShowPDF(false)}/>}
    {showComparaison&&<VueComparaison biens={biens} hypotheses_default={hypotheses} onClose={()=>setShowComparaison(false)} onOpenBien={(id)=>{ setShowComparaison(false); handleSelectBien(id); }}/>}
    {showProfil&&<ModalMonProfil profil={profil} onSave={setProfil} onClose={()=>setShowProfil(false)}/>}
    {showTour&&(
      <TourOnboarding
        onNavigate={(tab)=>setActiveTab(tab||"bien")}
        onDone={()=>{ try{ localStorage.setItem("sl_tour_done_v1","1"); }catch{} setShowTour(false); }}
      />
    )}
    </>
  );
}

// ─── AppWithLocale — wrapper i18n, nouvel export default ────────────────────
// Standard i18n §2 : LocaleProvider à la racine, au-dessus de App. Ne change
// rien au comportement de App() elle-même — uniquement le point d'entrée.
export default function AppWithLocale(){
  return (
    <LocaleProvider>
      {/* Règle globale unique — couvre les deux écrans (Dashboard et vue Analyse), qui n'ont
          pas de racine de rendu commune. !important nécessaire : plusieurs champs fixent déjà
          un fontSize inline plus petit (S.input:13px, ModalMonProfil:12px) que le style inline
          l'emporterait sinon sur la règle CSS. Responsive Mobile Standard §10 (écart #8) —
          empêche le zoom automatique iOS Safari au focus d'un champ. */}
      <style>{`
        @media (max-width: 599px) {
          input, textarea, select { font-size: 16px !important; }
        }
        /* Sprint 45 — lien de marque YourStone : apparence du texte environnant, focus clavier visible, soulignement au survol */
        .ys-brand-link { color: inherit; text-decoration: none; border-radius: 2px; }
        .ys-brand-link:hover { text-decoration: underline; text-underline-offset: 2px; }
        .ys-brand-link:focus-visible { outline: 2px solid #FF1949; outline-offset: 2px; }
      `}</style>
      <App/>
      <PwaNoticesHost/>
    </LocaleProvider>
  );
}

// Sprint 45 — notifications PWA (mise à jour disponible, hors connexion) : composant isolé, texte via i18n, aucune donnée métier.
function PwaNoticesHost(){
  const { locale } = useLocale();
  return <PwaNotices tl={(key)=>t(key,locale)}/>;
}
