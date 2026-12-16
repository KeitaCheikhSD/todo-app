# Section Salle : conception

## Pourquoi
Progresser en charge (surcharge progressive) sans avoir à se souvenir de ses charges : on les note pendant la séance et l'appli les ressort la fois suivante.

## Objectifs
- Pendant la séance : voir tout de suite ce qu'on a fait la dernière fois ; séries pré-remplies (✓ en une touche, + / − d'un cran de 1, ou saisie libre).
- Minuteur de repos lancé en validant une série ; sonne et vibre même écran éteint (notification programmée). 90 s par défaut, réglable par exercice.
- Indication « ↑ tu peux monter » quand le haut de la fourchette de répétitions (8-12 par défaut) est atteint sur toutes les séries de la dernière fois. Jamais de changement automatique.
- Exercices créés par l'utilisateur (nom français, fourchette, repos, note). Modèles de séance perso ; « Refaire » une séance passée.
- Records (meilleure charge, 1RM estimé Epley) et courbe par exercice ; poids de corps avec courbe ; ligne Salle dans le bilan du dimanche.

## Non-objectifs
Pas d'images (v1), pas de suivi de présence, pas de séances proposées par l'appli. La proposition « Salle » du rituel (ENI 18h) reste telle quelle.

## Approches
- A (choisie) : section `salle` dans l'appli, données dans `state.gym` (localStorage, donc incluses dans l'export), notification programmée pour le repos, courbes SVG maison.
- B : séances dans IndexedDB — inutile pour ce volume et hors export.
- C : minuteur natif (service Android) — trop de code pour un repos de 90 s.

## Données
`state.gym = { exercises[{id,name,min,max,rest,step,note}], templates[{id,name,exIds}], sessions[{id,date,start,end,name,items[{exId,sets[{w,r,done}]}]}], active, body[{d,kg}], rest{endsAt,exId} }`

L'utilisateur a demandé de tout construire puis de valider à l'usage.
