# Mes tâches : contexte du projet pour Claude

Ce fichier reprend tout ce qui a été décidé avec l'utilisateur lors de la première phase du projet (conversations dans l'appli Claude, de la v1.0.1 à la v1.0.17), ainsi que les raisons de ces décisions. À lire en entier avant de toucher au code.

---

## 1. L'utilisateur et ses règles de travail

- Il est francophone. On lui répond en **français**, simplement, sans jargon inutile. Il lit souvent sur téléphone, donc les réponses doivent rester courtes et aller à l'essentiel.
- Il est **étudiant en alternance** : cours à l'ENI jusqu'en **octobre 2028**, en alternance avec des semaines en entreprise.
- Compte GitHub : `KeitaCheikhSD`. Dépôt : `KeitaCheikhSD/todo-app`.
- Téléphone : **Android**. Il passera peut-être plus tard sur **iPhone via TestFlight** (compte Apple Developer à 99 $/an). **Ne rien faire côté iOS tant qu'il ne le demande pas.** Il a déjà arrêté ce chantier une fois (« Non non »).

### Règle n°1 : discuter avant de construire

C'est la règle la plus importante. Deux fois, du code a été lancé sans son accord, et il l'a reproché :

- « je voulais qu'on en discute c'était pas une commande »
- « Non non »

En pratique :

1. Quand il demande « axes d'amélioration », « comment tu mettrais ça en place », « peux-tu ajouter X » ou pose une question : **proposer, discuter, poser des questions, sans coder**.
2. Avant de construire, faire un **récapitulatif clair** de ce qui va être fait, puis demander « je lance ? ».
3. Ne coder qu'après un accord **explicite** (« oui », « vas-y », « vazy »). Une simple réponse à une question n'est pas un feu vert.
4. Il veut que l'appli **propose** et ne décide jamais à sa place.

### Ses objectifs (la « Vision » dans l'appli)

1. **Devenir AI engineer avant la fin de ses études** (échéance au 2028-10-06). C'est sa priorité.
2. **Mémoriser plus de sourates** : il en connaît 11, palier à **20** (sans date), puis il augmentera.
3. **Lire le Coran 10 à 15 minutes le soir.**
4. **La salle de sport**, moins prioritaire.

### Son emploi du temps (base du « rituel »)

- **Semaines en entreprise** : pris de 7h à 19h. Le soir, il se repose, mais des tâches peu fatigantes peuvent y trouver place.
- **Jours à l'ENI** : de 8h à 17h30, avec environ 2h de pause (30 min de repas, 30 min à 1h avec amis et famille). Il y est plus motivé et peut aller à la salle.
- **Week-ends** : il oublie souvent ses objectifs.
- Il prépare le lendemain **la veille à 22h** (habits, repas) et veut que la lecture du Coran vienne juste après. Ses oublis s'expliquaient en partie parce que cette préparation ne couvrait pas les objectifs, d'où le rituel « Préparer demain ».

---

## 2. Le projet technique

- Application **Capacitor 9** (Android), avec un front en **JavaScript pur en modules ES** dans `www/js`, **sans bundler ni framework**.
- `appId` : `com.keita.todo`, nom « Mes tâches ».
- Données : `localStorage`, clé `todo-app-v1`, avec migrations dans `store.js` (`migrate`). Les données volumineuses du Coran (traduction, audio) sont dans **IndexedDB** (base `coran`).
- Plugins : `@capacitor/local-notifications`, `app`, `preferences`, `filesystem`, `share`, `@ebarooni/capacitor-calendar`, `@capgo/capacitor-native-biometric`, plus le plugin maison **`QuranAudio`** (voir §5).
- Accès aux plugins côté JS : `window.Capacitor.Plugins.X`.

### Build et publication

- Chaque push sur `main` lance `.github/workflows/build-apk.yml` : Ubuntu, Java 21, SDK Android installé avec `sdkmanager`, platform 37, AGP 9.4.
- L'APK debug est **signé avec le keystore versionné** `android/app/todo.keystore` (mot de passe `todoapp`, alias `todo`). Grâce à ça, les mises à jour s'installent **par-dessus l'ancienne version sans perdre les données**. Ne jamais changer ce keystore.
- `versionCode` = `GITHUB_RUN_NUMBER`. Une release `v1.0.<run>` est publiée avec `MesTaches.apk`.
- Lien envoyé à l'utilisateur : `https://github.com/KeitaCheikhSD/todo-app/releases/download/v1.0.<n>/MesTaches.apk`
- Les erreurs Gradle remontent comme annotations `::error`.
- **Avant chaque commit** : `npx cap sync android` (CLI Capacitor : Node ≥ 22 ; Node 24 a été utilisé).
- Ajouter `[skip ci]` au message de commit pour ne pas produire de release (documentation, etc.).
- Messages de commit **en français**.

### Tests

- Les tests se font dans le navigateur avec **Playwright + Chrome** à 390×820 (taille téléphone), sur `cd www && python3 -m http.server 8765`.
- Hors Android, il existe des solutions de repli : le calendrier a un backend local (`state.localEvents`) quand le plugin natif est absent, et l'audio du Coran marche via `HTMLAudioElement`.
- Pour simuler une heure (par exemple 22h10 pour le rituel), on remplace `Date` dans un `add_init_script`.
- Le natif (notifications, calendrier, écoute écran éteint) ne se teste que sur le téléphone. Il faut demander un retour à l'utilisateur.

---

## 3. Carte des fichiers `www/js`

| Fichier | Rôle |
|---|---|
| `app.js` | Routeur des pages, tiroir (menu), délégation des clics |
| `store.js` | État, migrations, dates (`todayIso`, `isoDay`, `addDays`, `parseDay`), séries de routines, progression des objectifs |
| `ui.js` | `$`, `esc`, `toast`, `openSheet` et `closeSheets` (feuilles du bas), `segment`, `switchCtl`, `vibrate` |
| `native.js` | Notifications (tout annuler puis replanifier), actions des notifications, données du widget, export et import |
| `tasks.js` | Tâches : listes, swipe, réordonner, durée, « deep work », sous-tâches |
| `routines.js` | Routines récurrentes et checklists |
| `goals.js` | Vision : court, moyen et long terme, cascade, objectifs chiffrés avec sparkline, carte mentale, créneaux du rituel |
| `notes.js` | Notes |
| `coach.js` | « Coach Claude » : pont vers l'appli Claude par partage ou presse-papiers, et import d'un plan JSON |
| `calendar.js` | Agenda du téléphone ou local, saisie rapide en français, import .ics, `usableColor` |
| `agenda.js` | Vues jour (grille horaire), semaine et mois (barres continues), fiche événement, blocs déplaçables |
| `planner.js` | Créneaux libres, conflits, `applyPlan` (l'auto-planificateur minute par minute a été **supprimé**) |
| `ritual.js` | Rituel du soir « Préparer demain » (v2, piloté par la Vision) |
| `focus.js` | Mode focus (minuteur réglable) |
| `review.js` | Bilan hebdomadaire |
| `lock.js` | Verrouillage par empreinte |
| `trash.js` | Corbeille |
| `coran.js` | Interface de la section Coran |
| `qdata.js` | Données du Coran : métadonnées, texte, traduction, tafsir, audio hors connexion, mémorisation, révision espacée, khatma |
| `qplayer.js` | Moteur du lecteur audio du Coran |
| `srs.js` | Révision espacée partagée (sourates et douas) |
| `ddata.js` | Données des douas : thèmes, adhkar, doua de la semaine, révision, heure du matin, doua du jour |
| `douas.js` | Interface de la section Douas (Thèmes, Adhkar, Apprendre, fiche) |
| `alphabet.js` | Section Alphabet arabe : parcours de 14 leçons avec quiz, tableau des 28 lettres, audio d'Al-Husary |
| `gym.js` | Section Salle : séances, séries pré-remplies, repos, records, courbes, poids de corps |

Natif Android (`android/app/src/main/java/com/keita/todo/`) :

- `MainActivity.java` : enregistre `QuranAudioPlugin` et rafraîchit le widget dans `onPause`.
- `TodoWidget.java` : widget d'écran d'accueil.
- `QuranAudioPlugin.java` et `QuranAudioService.java` : écoute du Coran écran éteint.

---

## 4. Historique des fonctionnalités et décisions (avec le pourquoi)

1. **v1 : la to-do de base.** Listes, priorités, catégories, échéances, rappels. C'est l'APK que l'utilisateur installe lui-même, avec un nouveau dépôt GitHub.
2. **v2.** L'utilisateur aime une vue **pas surchargée**, il faut garder cette sobriété. Il a demandé : widget, swipe, rappel quotidien, sauvegarde et export, sous-tâches, carte mentale, réordonner, actions depuis la notification, une barre latérale avec checklist et tâches récurrentes, une **Vision court, moyen et long terme** avec rappels et échéances, et la prise de notes.
3. **IA et Coach.** Il ne voulait pas de clé API : le modèle gratuit Gemini pose problème avec l'usage de ses données, et il paie déjà Claude Pro. Décision : un **pont vers l'appli Claude** par partage ou presse-papiers. L'appli prépare un contexte ou une question, Claude répond, et un plan JSON se réimporte. Pas d'appel API depuis l'appli.
4. **Agenda.**
   - Ajout intelligent d'événements : saisie rapide en français, import .ics, billets d'avion et calendrier ENI via Claude.
   - **Synchro avec Google Agenda dans les deux sens** grâce au calendrier du téléphone. Il a accepté que les événements soient stockés dans Google Agenda.
   - La semaine commence le **lundi**.
   - Vues jour (grille horaire), semaine et mois.
   - Bug de la vue mois : les événements Android sans couleur propre renvoient `#00000000`. `usableColor()` prend alors la couleur de l'agenda. Le problème venait bien de la **vue mois**, pas des vues jour et semaine : il l'a corrigé lui-même quand on s'était trompé de cible.
5. **Vision v2 et outils.** Objectifs chiffrés, cascade, routines liées, bilan hebdomadaire, mode focus **réglable**, verrouillage par empreinte, corbeille.
6. **Relier agenda et tâches.** Après discussion, l'auto-planificateur minute par minute a été **retiré**, parce qu'il « décidait » à sa place. On garde des blocs de tâches déplaçables et des créneaux libres proposés.
7. **Rituel « Préparer demain » (v1 puis v2).**
   - Une notification à **22h** (`settings.ritual.time`).
   - Il choisit le type du lendemain : entreprise, ENI, week-end ou libre.
   - L'appli **propose** des créneaux, il accepte ou refuse, et chaque proposition acceptée crée une tâche « intention » (`auto:true`).
   - Les propositions viennent :
     - des routines (`r.ritual`) ;
     - des objectifs de la Vision (`g.ritual.slots`, avec un libellé qui peut contenir `{next}`) ;
     - de propositions perso (`settings.ritual.custom`, « ＋ Ajouter une proposition »).
   - **Garde-fou** : maximum 1 proposition un jour d'entreprise, 3 les jours ENI, week-end ou libres.
   - Le matin du week-end, les propositions démarrent à partir de 9h.
   - L'appli apprend discrètement ce qu'il accepte (`ritualStats`).
   - À l'installation, elle crée : l'objectif AI engineer, l'objectif sourates (de 11 à 20), la routine « 📖 Lire le Coran » (22h05, 12 min, révision tous les 3 jours) et une proposition Salle (ENI, 18h).
8. **Section Coran (v1.0.15).** Il a demandé pourquoi ne pas intégrer le texte et l'audio comme le font les autres applis de Coran. Ses choix :
   - le récitateur **Al-Husary** ;
   - un affichage **verset par verset**, l'arabe puis le français ;
   - le suivi de lecture **par page, de 1 à 604** (Mushaf de Médine) ;
   - il coche lui-même ses 11 sourates au premier lancement.

   La section a 4 onglets :
   - **Lire** ;
   - **Mémoriser** : boucle, masque du texte, versets difficiles ⚑, statuts à apprendre, en cours ou mémorisée, et compteur relié à l'objectif sourates ;
   - **Réviser** : révision espacée, notée facile, hésitations ou à retravailler ;
   - **Progrès** : khatma, rythme, date de fin estimée, série de jours.

   Le rituel nomme des choses précises (« Reprendre page X », « Réviser <sourate> », « Continuer <sourate> »). Lire une page coche la routine Coran du jour.
9. **Phonétique (v1.0.16).** Il a choisi la translittération de **Tanzil « telle quelle »**, à l'anglaise (« alAAalameena »), plutôt qu'une adaptation française. Bouton **Phon.** en lecture et en session ; elle est masquée quand le texte est masqué.
10. **Lecteur audio (v1.0.17).** Il trouvait l'audio « pas pensé à fond ».
    - Fenêtre Écoute :
      - plage du verset X au verset Y ;
      - répétition de chaque verset (1 à 10 ou ∞) et de la plage (1 à 5 ou ∞) ;
      - pause entre les versets (aucune, 2, 5 ou 10 s, ou **durée du verset** pour répéter) ;
      - **chaînage** (v1, v2, v1+v2, v3, v2+v3…) ;
      - vitesse de 0,75 à 1,25 ;
      - arrêt automatique (15, 30 ou 60 min, ou fin de sourate) ;
      - playlists « mes sourates connues » et « révisions du jour ».
    - Les réglages sont mémorisés et s'appliquent pendant la lecture.
    - **Écoute écran éteint** : service Android de premier plan avec commandes sur l'écran de verrouillage et dans la notification.
    - **Écarté à sa demande** : Al-Husary « Muallim », la version d'enseignement lente.
    - Les pauses sont jouées comme un **silence WAV généré**, et non avec `setTimeout`, parce qu'Android ralentit les minuteries JavaScript écran éteint.
    - L'audio **ne s'arrête plus** quand on quitte la page Coran.

11. **Section Salle (v1.0.21).** Après une discussion (brainstorming), il a dit « fais tout et je te validerai ce qui fonctionne ou pas ». Ce qu'il veut :
    - Il **ne veut pas** de suivi de présence, ni de séances proposées par l'appli.
    - **Le cœur** : savoir quel poids il a fait la dernière fois, pour une charge progressive. La progression elle-même est « un peu secondaire ».
    - **Saisie la plus rapide** : séries pré-remplies avec la dernière fois, ✓ en une touche, + et − d'un cran de **1** partout (« fais libre +1 »), ou saisie libre avec virgule. Le cran reste réglable par exercice.
    - **Minuteur de repos** lancé en validant une série : 90 s par défaut, réglable par exercice, avec −15, +15 et Passer. Une notification programmée (id 965000) sonne écran éteint.
    - **« ↑ tu peux monter »** quand toutes les séries de la dernière fois atteignent le haut de la fourchette (8-12 par défaut). L'appli ne change jamais une charge d'elle-même.
    - **Records** (meilleure charge, 1RM estimé avec la formule d'Epley), **courbe par exercice**, **poids de corps** avec courbe, modèles de séance perso, « Refaire » une séance, et une ligne Salle dans le bilan de la semaine.
    - **Pas d'images en v1**, à sa demande. Images étudiées : wger (CC BY-SA, licence claire, couverture partielle) ou Free Exercise DB (photos homogènes, droits incertains). wger était recommandé s'il les veut plus tard.
    - La proposition « Salle » du rituel (ENI, 18h) reste comme simple rappel.
    - Données : `state.gym` dans localStorage, donc incluses dans l'export. Conception : `docs/superpowers/specs/2026-12-16-salle-design.md`.

### Idées proposées et mises de côté (« pour l'instant je m'en passerai »)

Heures de prière avec notification, tests de mémorisation (premier mot, verset suivant), marque-pages et notes sur les versets, recherche dans le texte, objectif khatma en N jours (Ramadan), widget Coran. **Ne pas les construire sans qu'il les redemande.**

Axes d'amélioration proposés le 2026-12-16, en attente de son choix : feuille de route AI engineer avec étapes, temps passé par objectif (focus relié aux objectifs), type de journée deviné grâce à l'agenda ENI, rappel léger le samedi matin, écran « Aujourd'hui », widget enrichi, sauvegarde automatique (recommandée : tout est dans le téléphone). Il a choisi la Salle en premier.

---

## 5. Détails de la section Coran

- **Texte arabe** : `www/quran/ar.json` contient 114 tableaux de versets, en texte **uthmani de QuranEnc.com** (Complexe du Roi Fahd) via le paquet npm `quran-json` 3.1.2 (CC BY 4.0). Il est embarqué et **ne doit pas être modifié**.
  - Attention : ce texte suit l'encodage du Roi Fahd pour les tanwin ouverts (U+0657, U+065E, U+0656). `qdata.arabic()` les convertit à l'affichage en U+08F0 à U+08F2 pour la police Amiri Quran. On change le codage, pas le texte.
  - On avait d'abord dit à l'utilisateur que le texte venait de Tanzil, ce qui a été corrigé : il vient de QuranEnc.
- **Métadonnées** : `www/quran/meta.json` (`surahs[{n, ar, tr, fr, type, v, start}]`, plus `pages` et `juz` pour les 6236 versets), générées avec `quran-meta`.
- **Phonétique** : `www/quran/translit.json` (Tanzil, via quran-json).
- **Police** : `www/fonts/amiri-quran-arabic-400-normal.woff2` (OFL, licence dans `fonts/AmiriQuran-OFL.txt`).
- **Traduction française de Hamidullah** : **téléchargée sur le téléphone** au premier usage depuis l'API QuranEnc, puis stockée dans IndexedDB. Elle n'est pas embarquée, à cause des conditions de QuranEnc.
  - Endpoints : `GET https://quranenc.com/api/v1/translation/sura/french_hameedullah/{n}` et `.../translations/list/fr` pour la version.
  - Conditions de QuranEnc : ne pas modifier le texte, citer QuranEnc et le numéro de version, garder la dernière version (bouton « Vérifier la traduction »).
- **Audio d'Al-Husary, verset par verset** :
  - adresse principale : `https://cdn.islamic.network/quran/audio/128/ar.husary/{idGlobal}.mp3` ;
  - secours : `https://everyayah.com/data/Husary_128kbps/{SSS}{AAA}.mp3` ;
  - téléchargement hors connexion par sourate, dans IndexedDB.
- Sur le natif, le réseau passe par `CapacitorHttp`, avec `fetch` en secours.
- L'état est dans `state.quran` : `read.page`, `readLog`, `khatma`, `mem[n]{status, learned, last, interval, ease, history}`, `hard`, `prefs{loop, showFr, showTr, size, audio{…}}`, `setup`.
- **Révision espacée** : l'intervalle est multiplié par la facilité (`ease`). Une note « hésitations » donne un intervalle ×1,2, « à retravailler » le ramène à 1 jour.
- `syncMemGoal()` met à jour l'objectif chiffré dont l'unité ou le titre contient « sourate ».
- **Plugin natif `QuranAudio`** :
  - côté JS : `update({title, subtitle, playing})`, `stop()`, et l'événement `action` (play, pause, next, prev, stop) ;
  - côté Android : `foregroundServiceType="mediaPlayback"`, `MediaSessionCompat` (androidx.media 1.7.0), wakelock partiel, permissions FOREGROUND_SERVICE, FOREGROUND_SERVICE_MEDIA_PLAYBACK, WAKE_LOCK et POST_NOTIFICATIONS ;
  - le service est mis à jour directement quand il tourne déjà : relancer le service depuis l'arrière-plan est interdit sur Android 12 et plus.
- **À vérifier avec l'utilisateur** : ces points n'ont pas pu être testés depuis l'environnement de développement.
  1. Le téléchargement de la traduction depuis QuranEnc.
  2. L'audio réel (CDN islamic.network et everyayah).
  3. L'écoute écran éteint et les commandes de la notification et de l'écran de verrouillage.

---

## 6. Notes iOS (pour plus tard seulement)

TestFlight avec un compte payant. Points à prévoir : 64 notifications locales en attente au maximum, le widget à réécrire en WidgetKit (Swift), le plugin `QuranAudio` à refaire, et la permission audio en arrière-plan à déclarer.

---

## 7. Hors application, mais utile pour la suite

L'utilisateur pose aussi des questions religieuses. On lui a déjà répondu :

- L'adhan est appelé en permanence quelque part sur Terre. Ça s'explique par la rotation de la Terre, les 5 prières et la présence de mosquées sur presque toutes les longitudes. Ce n'est pas mentionné dans le Coran, mais on peut y voir un signe à méditer.
- Les versets sur les signes : 30:21-24, 16:68-69, 88:17-20, 42:32, 51:20-21, 2:23, 3:190, 36:37-40, 17:78, 11:114, 20:130, 30:17-18, 5:58, 62:9.
- Les « miracles scientifiques » sont présentés avec prudence (ils sont débattus), et les fausses histoires sont signalées comme telles (Armstrong et l'adhan, la NASA et la Lune fendue).

Ton à garder : **neutre et respectueux**. On ne tranche pas les questions religieuses, on oriente vers un imam ou un savant quand il faut un avis.

---

## 8. Section Douas (décembre 2026)

Conception : `docs/superpowers/specs/2026-12-15-douas-design.md`. Plan : `docs/superpowers/plans/2026-12-15-douas.md`.

- **Page « 🤲 Douas »** (menu, juste après Coran), avec trois onglets :
  - **Thèmes** : 11 thèmes et une fiche par doua (arabe, phonétique, traduction, récompense, source, texte arabe de la source) ;
  - **Adhkar** : matin et soir, avec un compteur. Quand la liste est finie, la routine du moment est cochée ;
  - **Apprendre** : la doua de la semaine, choisie par l'utilisateur, avec un mode masqué, puis la révision espacée.
- **Données** : `www/duas/duas.json` est **généré** par `tools/duas/build.py` à partir de `tools/duas/select.json` (notre sélection) et de `hisn_almuslim.json` (dépôt `rn0x/hisn_almuslim_json`, non versionné, à cloner en local).
  - L'arabe des douas de la Sunna est copié **mot pour mot** entre deux repères (`from`, `to`). On ne le tape jamais à la main.
  - Les douas du Coran référencent `quran: [{s, a, b}]`. Leur texte, leur phonétique et la traduction de Hamidullah viennent de la section Coran.
  - La traduction et la phonétique des douas de la Sunna sont **les nôtres**, toujours affichées avec « ⚠ Traduction à vérifier ».
  - La source est écrite en français à partir de la note du livre (tome/page). La note arabe d'origine est gardée dans `srcAr`. On n'ajoute aucun numéro de hadith de mémoire.
  - Tests du script : `python3 -I tools/duas/test_build.py <hisn_almuslim.json>`.
- **État** : `state.duas` = `{ week, mem[id]{status, last, interval, ease, history}, adhkarLog[jour]{matin, soir}, routines{matin, soir}, prefs, seeded }`.
- **Routines créées une seule fois** : « 🌅 Adhkar du matin », avec notification, et « 🌙 Adhkar du soir », sans notification et proposée par le rituel à 22h20.
  - L'heure du matin dépend du type de journée choisi la veille : entreprise 6h40, ENI 7h30, week-end et libre 9h, sans type 7h30 (`morningTime`).
- **Rituel** : la proposition `d:rev` « 🤲 Réviser <doua> » apparaît quand une révision est due.
- **Widget** : il affiche la doua du jour en dernière ligne (`widget_data.dua`). Toucher le widget ouvre l'appli, pas la fiche.
- **Tests navigateur** : `bash tests/run.sh` (Playwright, 390×820, date simulée possible). `ONLY=<nom>` lance un seul test.
- **À vérifier avec l'utilisateur sur le téléphone** :
  1. L'heure de la notification des adhkar du matin.
  2. La ligne de la doua sur le widget.
  3. La relecture des traductions « à vérifier », idéalement avec un imam.

---

## 9. Section Alphabet arabe (décembre 2026)

- **Page « 🔤 Alphabet arabe »** (menu, après Douas), deux onglets :
  - **Parcours** : 14 leçons. 7 groupes de lettres, les lettres qui se ressemblent, voyelles courtes, voyelles longues (avec alif suscrit et madda), sukûn / shadda / tanwîn, cas particuliers (hamza, ة, ى, لا, alif waṣla), lettres solaires et lunaires, et « Lire tes sourates » (verset de ses sourates connues, sans phonétique, puis « Vérifier »).
  - Chaque leçon se valide par un quiz de 8 questions (6 bonnes réponses). « Lire tes sourates » se valide après 5 versets bien lus.
  - **Tableau** : les 4 formes des 28 lettres ; toucher une ligne ouvre la fiche.
- **Données** : `www/alphabet/alphabet.json`, **généré** par `tools/alphabet/make.py`. Les mots exemples sont des références `{s, a, w}` (n° du mot) lues dans `quran/ar.json`, jamais tapées. Test : `python3 -I tools/alphabet/test_alphabet.py`.
- **Audio** : il n'existe pas de source mot par mot à licence claire accessible (Hugging Face bloqué, quran.com sans licence). On joue donc le **verset entier** d'Al-Husary (`qdata.audioSrc`), et pour 14 lettres les lettres isolées des débuts de sourate (الم, كهيعص, طه…). Le lecteur du Coran est arrêté avant.
- **État** : `state.alpha = { done{leçon}, best{leçon: %}, read }`.
- Tests navigateur : `tests/alphabet.test.cjs`.
- **À vérifier avec l'utilisateur** : les conseils de prononciation (simplifiés, à confirmer avec un enseignant) et l'audio sur le téléphone.

---

## 10. Tafsir (décembre 2026)

- Source : **« Résumé de l'Exégèse du noble Coran »** (Al-Mukhtasar fi Tafsir al-Quran), traduction française de QuranEnc, clé `french_mokhtasar`. Endpoint : `GET https://quranenc.com/api/v1/translation/sura/french_mokhtasar/{n}`. Champs `translation` (l'explication) et `footnotes` (vide en pratique). Il n'y a **pas** de bloc « enseignements » séparé.
- Ni le Mukhtasar ni Hamidullah ne figurent dans `translations/list/fr` : pas de numéro de version disponible par l'API. On affiche la source et la date de téléchargement.
- Mêmes conditions que la traduction : texte non modifié, citer QuranEnc.
- Stockage : IndexedDB `coran` passée en **version 2**, magasin `tafsir` (les magasins existants sont gardés). Téléchargé **par sourate au premier usage** (`Q.tafsirSurah`), ou tout d'un coup avec « 📘 Tout télécharger le tafsir » (Progrès › Sources).
- Affichage (choix de l'utilisateur, maquette B) :
  - bouton 📘 sur chaque verset en lecture : **fiche du bas** avec flèches ‹ › ;
  - bouton **« Tafsir »** à côté de Phon. et FR : affiche l'explication sous chaque verset (`prefs.showTf`) ;
  - session Mémoriser : bouton **« 📘 Comprendre »** (`prefs.sessionTf`) ;
  - fiche des douas du Coran : bloc repliable « 📘 Tafsir de ce passage ».
- Tests : `tests/tafsir.test.cjs` (QuranEnc simulé).
- L'environnement cloud « todo-app » autorise `quranenc.com` pour tester avec le vrai texte.
