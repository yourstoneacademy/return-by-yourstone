# Captures — Sprint 29 (export HTML des onglets de résultats)

Toutes les images sont de **vraies captures Chromium** (headless, Playwright). « avant » = archive du Sprint 28 inchangée ; « apres » = Sprint 29.
Étude : « Ancien T2 », Projection sur 20 ans (fixture des recettes) ; cas bloqué : Rétrospectif avec IS « abc ».

| Fichier | Contenu |
|---|---|
| `avant-perf-fr-1920.png` / `apres-perf-fr-1920.png` | Performance, FR, 1920 × 1080 : apparition du bouton « Exporter HTML » en haut de la zone de résultats |
| `avant-perf-fr-390.png` / `apres-perf-fr-390.png` | idem mobile 390 × 844 (bouton 44 px de haut) |
| `avant-perf-fr-320.png` / `apres-perf-fr-320.png` | idem 320 × 640 |
| `avant-perf-en-1365.png` / `apres-perf-en-1365.png` | idem en anglais, 1365 × 900 (« Export HTML ») |
| `avant-flux-fr-1024.png` / `apres-flux-fr-1024.png` | Flux de trésorerie, 1024 × 768 |
| `apres-bouton-desactive-calcul-bloque-fr-1920.png` | calcul bloqué : bouton désactivé + explication (le bouton PDF reste « PDF ⛔ ») |
| `apres-bouton-*.png` | captures produites par `recette29.py` (mêmes écrans, autres tailles) |
| `apres-document-*-ecran.png` | fichiers exportés, ouverts hors application (file://) dans une fenêtre de 1280 px |
| `apres-pdf-*.png` | pages des PDF A4 paysage obtenus en imprimant ces fichiers (Chromium) |

Relues à l'œil : `apres-perf-fr-1920`, `apres-perf-fr-390`, `apres-bouton-desactive-calcul-bloque-fr-1920`, et pour les documents : Performance (écran et PDF),
Détail comptable (PDF, 6 pages), Flux (PDF), Graphiques (planche), Plus-value / Indicateurs (planche, résolution réduite). Les autres captures n'ont pas toutes été relues une à une.
Les exemples complets (7 fichiers HTML + 7 PDF) sont dans `../exemples/`.
