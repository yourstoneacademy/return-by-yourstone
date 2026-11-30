# Rapport Sprint 38 — Plus-value : Base taxable, Taux applicable, Réf. prix d'achat

Base : return-app-sprint37.zip. Périmètre : onglet Plus-value, sous-onglet « Détail comptable » (seul endroit où figurent VNC et « Réf. prix d'achat »).

## Modifications
- **A. Base taxable** : nouvelle ligne juste sous la VNC. Valeur = `resultatExceptionnel` déjà calculé par `fiscaliteRevente` (valeur vénale − VNC), lue telle quelle.
- **B. Taux applicable** : nouvelle ligne sous Base taxable. Taux lus via `baremeISRevente` (les paramètres réellement utilisés par le calcul de l'impôt de revente), jamais codés en dur. Par année : « X % » si base ≤ seuil, « X % / 25 % » si base > seuil (25 % = constante `TAUX_IS_NORMAL` du moteur). Un taux 0 s'affiche « 0 % ». Une note sous le tableau rappelle le barème : « X % jusqu'à {seuil} €, 25 % au-delà ».
- **C. Réf. prix d'achat** = prix d'achat + valeur du mobilier (`valeurOrigineImmobilisee`), constante An.0…An.N, identique en Projection et Rétrospectif. La ligne « Revalorisation cumulée » continue d'utiliser le prix d'achat seul (inchangée).

## Fichiers modifiés
- src/ui/plusValueLignes.js
- src/Return-v3_57.jsx (libellés FR/EN, helper `construireTableauxPlusValue` étendu, `DetailPatrimonial`)
- src/ui/__tests__/sprint38.test.js (nouveau)
- src/ui/__tests__/sprint35.test.js, src/engine/__tests__/sprint36.test.js (assertions mises à jour : 13 → 15 lignes, signature du composant)

## Tests
- `npm test` : 1225 / 1225 OK. `vite build` : OK.
- Non exécuté : contrôle visuel dans un navigateur.

## Règles préservées
Aucun fichier de `src/engine/` modifié (diff vs sprint37) : plus-value, VNC, base taxable, impôt de revente, taux/seuils/tranches, Hypothèses simulation, Projection/Rétrospectif, TRI, autres onglets inchangés.

## Réserves
1. En **Rétrospectif**, le calcul de l'impôt de revente lit le barème dans Régime fiscal (pas de Hypothèses simulation, qui n'existe qu'en Projection). La ligne Taux applicable affiche ce que le calcul utilise réellement dans chaque mode ; je n'ai pas changé cette règle.
2. La Base taxable peut être négative (valeur vénale < VNC) : valeur existante affichée telle quelle ; l'impôt reste à 0 dans ce cas (comportement existant).
3. Le taux de 25 % au-delà du seuil est une constante du moteur, non paramétrable.
