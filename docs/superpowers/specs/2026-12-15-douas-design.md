# Section « Douas » : conception

Date : 2026-12-15. Statut : en attente de validation par l'utilisateur.

## 1. Pourquoi

L'utilisateur voit souvent des douas, puis les oublie. Certaines ont pourtant une récompense immense : Sayyid al-Istighfar, par exemple, garantit le Paradis si on meurt le jour même (Al-Bukhari 6306). Il veut :

- retrouver les douas **classées par thème** (Paradis, Protection, etc.) ;
- faire les **adhkar du matin et du soir** ;
- **ne plus oublier** les douas, c'est-à-dire à la fois **penser à les dire au bon moment** et **en apprendre par cœur**.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs**
- Une page « 🤲 Douas » dans le menu, juste après « 📖 Coran ».
- Des douas authentiques, classées par thème, avec leur référence.
- Les adhkar du matin et du soir, avec un compteur de répétitions.
- Des rappels au bon moment : le matin par notification, le soir dans le rituel de 22h, et en journée sur le widget.
- Une « doua de la semaine », choisie par l'utilisateur, qu'il apprend puis révise avec la révision espacée.

**Non-objectifs (pour cette version)**
- L'alphabet arabe et le tafsir, qui sont des chantiers séparés et viendront après.
- Les heures de prière : idée mise de côté par l'utilisateur.
- L'audio pour les douas de la Sunna, faute de source fiable. Les douas du Coran peuvent utiliser l'audio d'Al-Husary, déjà présent.
- Les recherches, favoris ou notes personnelles sur les douas.

**Anti-objectifs (ce serait un échec même si ça marchait techniquement)**
- Une doua **non authentique**, ou sans référence.
- Une traduction présentée comme officielle alors que c'est la nôtre.
- **Trop de notifications** : l'utilisateur doit garder l'impression d'une appli sobre.
- Une appli qui **choisit à sa place** la doua à apprendre.

## 3. Contraintes

- La pile est celle du projet : Capacitor 9, JavaScript pur en modules ES, sans framework. L'état est dans `localStorage` (`todo-app-v1`) et passe par une migration dans `store.js`.
- Les données sont **embarquées** dans l'appli (fichier JSON). Il n'y a pas d'appel réseau.
- **Sources** :
  - douas du Coran : le texte arabe déjà embarqué (`quran/ar.json`), la traduction de Hamidullah (téléchargée depuis QuranEnc, comme pour la lecture) et la phonétique Tanzil (`quran/translit.json`) ;
  - douas et adhkar de la Sunna : le texte arabe de la *Citadelle du musulman* (Hisn al-Muslim, d'Al-Qahtani), avec la référence du hadith. On les sélectionne et on les **vérifie une par une** ; aucun texte n'est écrit de mémoire.
- **Traduction et phonétique des douas de la Sunna** : rédigées par nous, et **toujours** affichées avec la mention « ⚠ Traduction à vérifier ». La phonétique suit le style Tanzil choisi par l'utilisateur.
- On garde **uniquement les hadiths authentiques** (sahih ou hasan). Chaque doua affiche sa source, par exemple « Al-Bukhari 6306 ».
- Le widget est natif (`TodoWidget.java`) : ajouter une doua oblige à modifier son code Android, ce qui ne se teste que sur le téléphone.

## 4. Approches envisagées

- **A. Une nouvelle page « Douas » dans le menu** (choisie par l'utilisateur). Elle a ses propres onglets, ne surcharge pas la section Coran, et l'alphabet pourra suivre le même modèle.
- B. Un 5e onglet dans la section Coran : tout serait au même endroit, mais la section deviendrait trop chargée.
- C. Les adhkar dans les Routines et les douas dans les Notes : il n'y aurait rien de nouveau à construire, mais on perdrait les thèmes, les références et la révision. C'est trop limité.

## 5. Ce que l'utilisateur verra

### Onglet « Thèmes »
Une liste de thèmes, chacun avec un emoji et un nombre de douas. *Liste proposée (notre choix, modifiable)* :

- 🌿 Paradis
- 🛡️ Protection
- 🤍 Pardon (istighfar)
- 😔 Angoisse et épreuves
- 🌙 Sommeil
- 🍽️ Repas
- 🏠 Maison et sortie
- ✈️ Voyage
- 🤒 Maladie
- 👨‍👩‍👦 Parents et famille
- 📖 Douas du Coran (« Rabbana… »)

Quand on touche une doua, sa fiche s'affiche :

```
Sayyid al-Istighfar
[arabe]
Allâhumma anta rabbî…           ← phonétique
Ô Allah, Tu es mon Seigneur…    ← traduction
⚠ Traduction à vérifier          (ou « Hamidullah · QuranEnc » pour le Coran)
Récompense : le Paradis si on meurt le jour même
Source : Al-Bukhari 6306
[ Apprendre cette doua ]
```

Une même doua peut appartenir à plusieurs thèmes. Les boutons **Phon.** et **Fr** fonctionnent comme dans la lecture du Coran.

### Onglet « Adhkar »
Deux listes : **Matin** et **Soir**. Chaque dhikr affiche son compteur (« 0 / 3 »). On touche la carte pour compter, avec une petite vibration, et la carte se replie quand le compte est atteint. Quand toute la liste est faite, la routine correspondante est cochée automatiquement.

### Onglet « Apprendre »
- **La doua de la semaine** : celle que l'utilisateur a choisie avec « Apprendre cette doua ». On peut la masquer pour la réciter, comme les versets.
- **Une fois apprise**, elle passe en révision espacée, avec les mêmes notes et le même calcul que pour les sourates (facile, hésitations ou à retravailler).
- On voit la liste des douas apprises, avec la date de la prochaine révision.
- L'appli ne propose une nouvelle doua à apprendre que si l'utilisateur en choisit une : elle **ne choisit jamais à sa place**.

## 6. Rappels

- **Adhkar du matin** : une routine « 🌅 Adhkar du matin » avec notification. L'heure dépend du type de journée choisi dans le rituel la veille (`ritualLog[jour].type`). *Heures proposées (notre choix, modifiables)* :
  - entreprise : 6h40 ;
  - ENI : 7h30 ;
  - week-end et jour libre : 9h ;
  - sans type choisi : 7h30.
- **Adhkar du soir** : une routine « 🌙 Adhkar du soir » **sans notification**. Le rituel de 22h la propose juste après la lecture du Coran.
- **Révision d'une doua** : quand une révision est due, le rituel propose « Réviser <doua> », comme il le fait pour les sourates. Le garde-fou habituel s'applique (1 proposition un jour d'entreprise, 3 sinon).
- **Widget** : il affiche une doua de situation qui change chaque jour, tirée des thèmes de la vie courante (repas, sortie, sommeil) et de la doua de la semaine. Toucher la doua ouvre sa fiche.
- **Aucune autre notification.**

## 7. Données

- Un fichier `www/duas/duas.json` décrit les thèmes, les douas et les adhkar. Chaque doua a : un identifiant, ses thèmes, l'arabe, la phonétique, la traduction, la source (livre et numéro), la récompense éventuelle et un indicateur `fromQuran`. Pour les douas du Coran, on référence la sourate et le verset, au lieu de copier le texte.
- Chaque dhikr porte en plus son nombre de répétitions et sa liste (matin, soir ou les deux).
- L'état va dans `state.duas` : `week` (la doua en cours), `mem[id]{status, last, interval, ease, history}` et `adhkarLog[jour]{matin, soir}`.
- La migration dans `store.js` crée les deux routines d'adhkar à l'installation, comme le rituel l'a fait pour le Coran.
- **Contenu** : environ 60 douas et la vingtaine d'adhkar classiques du matin et du soir. Le chiffre exact dépend de ce qui passe la vérification d'authenticité.

## 8. Laissé au développeur

- Le découpage en fichiers (par exemple `douas.js` pour l'interface et `ddata.js` pour les données), en partageant la logique de révision espacée de `qdata.js` plutôt que de la copier.
- La mise en page exacte, dans le style sobre actuel.
- Le format précis du JSON.

## 9. À vérifier avec l'utilisateur sur le téléphone

- La notification des adhkar du matin à la bonne heure selon le type de journée.
- L'affichage de la doua sur le widget.
- La relecture des traductions marquées « à vérifier », idéalement avec un imam.
