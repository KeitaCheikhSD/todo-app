# Mes tâches

To-do list Android personnelle. Les données restent sur le téléphone.

- **Tâches** : listes, priorités, échéances, rappels, sous-tâches, swipe (→ fait, ← supprimer), appui long pour réordonner
- **Routines** : tâches récurrentes (jours choisis, hebdo, mensuelles) avec série, checklist du jour dans le menu latéral
- **Vision** : objectifs court / moyen / long terme, étapes, tâches liées, rappels d'échéance et de suivi, carte mentale
- **Notes** : prise de notes avec épinglage et recherche
- **Rappel quotidien**, boutons « Fait » / « Dans 1 h » dans les notifications
- **Widget** d'écran d'accueil (tâches et routines du jour)
- **Sauvegarde** : export / import JSON dans Réglages
- **Agenda** : vues semaine / mois, synchro avec Google Agenda via le calendrier du téléphone, saisie rapide en français, import .ics et de documents via Claude
- **Vision v2** : objectifs chiffrés avec courbe, objectifs en cascade, routines liées aux objectifs
- **Bilan de la semaine** : statistiques, réflexion, envoi à Claude pour planifier la semaine suivante
- **Focus** : minuteur réglable lié à une tâche
- **Verrouillage par empreinte** et **corbeille** (30 jours)
- **Préparer demain** : rituel du soir (22 h) avec checklist, type de journée détecté via l'agenda (ENI / entreprise / week-end). Les propositions viennent des objectifs (créneaux réglés dans leur fiche), des routines et de propositions perso, avec un maximum par type de journée, une priorité aux échéances proches et aux objectifs qui stagnent, et un apprentissage selon tes réponses
- **Blocs de tâches** : durée estimée, repère concentration, blocs déplaçables dans la vue Jour, notification au début du bloc avec ▶ Focus
- **Coach Claude** : prépare une demande (analyse, plan, question) pour l'appli Claude via le partage Android, puis importe le plan proposé (aucune clé API)

## Installer
1. Ouvre la page **Releases** du repo depuis ton téléphone.
2. Télécharge `MesTaches.apk` de la dernière version.
3. Ouvre le fichier et autorise l'installation depuis ton navigateur si Android le demande.

Chaque push sur `main` recompile l'APK (onglet **Actions**) et publie une nouvelle release. Les mises à jour s'installent par-dessus l'ancienne version sans perdre tes tâches.

## Modifier l'appli
L'interface est dans `www/` (HTML, `css/app.css`, modules `js/`). Le widget natif est dans `android/app/src/main/java/com/keita/todo/TodoWidget.java`.
