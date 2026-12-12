# Mon espace

Application personnelle d'organisation : tableau de bord, planning, habitudes.
Elle s'installe sur l'écran d'accueil de l'iPad et de l'iPhone et fonctionne **sans connexion** et **sans compte**.

## Où sont mes données ?

- Elles sont enregistrées **sur l'appareil**, dans la mémoire de l'application. Sans synchronisation, rien n'est envoyé sur Internet.
- **Synchronisation iPad ↔ iPhone (facultative, gratuite)** : dans **Réglages → Synchronisation**, l'app range une copie de tes données dans un **dépôt GitHub privé** qui t'appartient (fichier `mon-espace.json`). Chaque appareil s'y connecte avec sa propre clé d'accès. Ensuite c'est automatique : à l'ouverture de l'app, au retour sur l'app, quelques secondes après chaque modification et toutes les 2 minutes. Si les deux appareils ont modifié des choses différentes, tout est gardé ; si c'est la même chose, la modification la plus récente gagne ; une suppression est aussi transmise. Sans réseau, l'app fonctionne normalement et se met à jour au retour de la connexion.
  - L'app refuse un dépôt **public**. La clé reste sur l'appareil : elle n'est jamais dans les sauvegardes ni dans le dépôt.
  - Restent propres à chaque appareil : le minuteur en cours et ses réglages de séance, les annonces de badges déjà vues, la date de la dernière sauvegarde.
- Sans synchronisation, pour passer des données d'un appareil à l'autre, fais **Réglages → Sauvegarder** sur le premier, puis **Réglages → Restaurer** sur le second (le fichier passe par AirDrop, Fichiers ou iCloud Drive). Le nom du fichier indique l'appareil, la date et l'heure (ex. `mon-espace-iPad-2026-12-12-13h13.json`), et la fenêtre de restauration compare la sauvegarde avec ce qu'il y a sur l'appareil avant de remplacer.
- ⚠️ **Supprimer l'icône de l'écran d'accueil efface les données de cet appareil** (avec la synchronisation, elles restent dans le dépôt et se récupèrent en reconnectant l'appareil). Sans synchronisation, fais une sauvegarde régulièrement (l'application te le rappelle chaque semaine).

## Ce que contient la version 0.13

| Module | Contenu |
|---|---|
| Aujourd'hui | Date, message d'accueil, progression du jour, tâches en retard, planning du jour, habitudes à faire, tâches flexibles, tâches à planifier, objectifs en cours, niveau et XP. Les blocs vides sont masqués automatiquement ; ordre et affichage réglables. |
| Planning | Vues jour / semaine / mois. Événements à horaire fixe et tâches flexibles dans le même planning. Sous-tâches, catégories, priorités, échéances, récurrences (quotidienne, hebdomadaire sur jours choisis, toutes les 2 semaines, mensuelle, date de fin). Placement d'une tâche flexible dans un créneau libre. Report, abandon. |
| Habitudes | Validation simple ou objectif chiffré (ml, pages, minutes…), chaque jour / jours précis / X fois par semaine. Couleur, catégorie, description, historique sur 18 semaines modifiable, séries, taux de réussite 7/30/90 jours, archivage. Jours de repos. |
| Objectifs | Trois façons de mesurer : par étapes (étapes + tâches liées), chiffré (ex. 4 / 12 livres) ou manuel (%). Date limite facultative avec indicateur de rythme (en avance, dans les temps, en retard), tâches et habitudes liées, graphique d'évolution, historique, objectifs atteints / mis de côté. |
| Statistiques | Périodes 7 jours / 30 jours / 3 mois / 12 mois avec comparaison à la période précédente (seulement si l'app était déjà utilisée). Tâches terminées, réussite des habitudes, jours actifs, XP, étapes d'objectifs. Graphique d'activité (avec tableau des chiffres), réussite par habitude, tâches prévues réalisées, tâches souvent reportées, temps par catégorie, jours de la semaine, moments de la journée, calendrier d'activité sur l'année, constats automatiques. Tout est calculé à partir de ce que tu as réellement coché. |
| Journal et bilans | Une entrée par jour : humeur, énergie, bilan, réussites, difficultés, intentions pour le lendemain (affichées le lendemain sur l'accueil, transformables en tâches), notes libres. « Ta journée en bref » d'après ce qui a été coché. Enregistrement automatique, calendrier des jours écrits, recherche, export Markdown. Bilans hebdomadaires et mensuels pré-remplis avec les chiffres réels de la période (figés au moment du bilan, actualisables), les réussites et difficultés notées dans le journal, et le rappel des priorités du bilan précédent. |
| Concentration | Deux modes : **Minuteur** (Pomodoro : concentration / pause courte / pause longue, préréglages Classique 25/5/15, Court, Long et personnalisés) ou **Chronomètre** (le temps défile jusqu'à ce qu'on appuie sur « Terminer », arrêt automatique au bout de 4 h, XP à partir de 10 min). Une plante pousse pendant la séance (adulte à 25 min en chronomètre) et rejoint le **jardin** (jour / semaine / mois) ; 6 espèces à débloquer avec le temps cumulé (2 h, 5 h, 10 h, 20 h, 40 h). Option **Rester concentré** : quitter l'app plus de 10 s pendant une séance fait faner la plante (temps compté, sans XP). Ambiances sonores générées par l'app (pluie, vagues, bruit brun) avec volume, phrases d'encouragement. Tâche ou projet lié, enchaînement automatique facultatif, son de fin, écran gardé allumé, notification si l'app est ouverte en arrière-plan. **Temps en plus** (option active par défaut) : à la fin du temps prévu, le minuteur continue (+1:00, +2:00…), tout le temps en plus est compté, et c'est toi qui appuies sur « Prendre ma pause » (arrêt automatique 3 h après le temps prévu en cas d'oubli). **Écran de concentration** : pendant la séance, seul le minuteur est affiché et aucun message de l'app n'apparaît (ils s'affichent après). Sur iPhone et iPad, option **« Ne pas déranger »** : l'app lance deux raccourcis de l'app Raccourcis (« Ne pas déranger ON » / « OFF », à créer une fois) au démarrage et à la pause. Mini-minuteur visible sur les autres pages. Le minuteur reste exact même si l'app est fermée. Historique, 7 derniers jours, temps de concentration dans les statistiques, le journal et les bilans. +10 XP par tranche de 25 min. |
| Projets et notes | Projets avec description, couleur, catégorie, date limite, état (en cours / en pause / terminé) et objectif lié. Leurs tâches gardent tout ce que permet le planning (sous-tâches, priorités, échéances, récurrences) ; sans date, elles restent rangées dans le projet. Avancement, prochaine tâche, temps de concentration, notes du projet, bloc « Projets en cours » sur l'accueil, +50 XP par projet terminé. Notes rangées en dossiers, épinglables, avec recherche, mise en forme simple (titres, listes, cases à cocher, gras, liens), liens entre notes `[[Titre]]` qui suivent les renommages, « Mentionnée dans », modèles (cours, fiche de révision, réunion…), export Markdown. |
| Examens | Matière, date, heure, lieu, catégorie, couleur, notes. **Compte à rebours** (J-9…) sur la page Examens et sur l'accueil (examens des 60 prochains jours). Avec une heure, l'examen apparaît dans le planning. **Plan de révision** : nombre de séances, durée, date de début, jours sans révision, séances par jour au plus ; aperçu des jours avant validation ; les séances deviennent des tâches du planning, réparties régulièrement jusqu'à la veille de l'examen. Mise à jour du plan (les séances faites sont gardées, les autres réparties à nouveau), alerte si des séances sont en retard ou tombent après l'examen, progression, temps passé en mode Focus, bouton « Réviser maintenant » qui lance la séance dans Concentration. |
| Fiches de révision | Paquets de fiches question / réponse (liés à un examen si on veut), **répétition espacée** : après chaque réponse (À revoir, Difficile, Bien, Facile), la fiche revient au bon moment (tout de suite, 1 j, 3 j, 8 j, 20 j…). Nouvelles fiches limitées par jour (réglable). Révision plein écran avec **barre d'avancement** (fiches apprises, fiches à revoir), **suppression d'une fiche inutile** pendant la révision (avec « Annuler »), **minuteur Focus** affichable ou masquable pendant la révision (avec pause / reprise) et bouton « Réviser mes fiches » sur l'écran de concentration ; +10 XP par paquet et par jour (à partir de 5 fiches). **Import** d'un fichier créé par Claude (`fiches.json`, avec une demande toute prête à copier), d'un CSV / TSV, ou de texte collé (« question ; réponse » par ligne) ; doublons ignorés. Ajout, modification, remise à zéro et recherche de fiches. Bloc « Fiches à réviser » sur l'accueil. L'app n'utilise aucune IA elle-même : c'est toi qui demandes les fiches à Claude. |
| Notes et moyennes | Semestres, matières (ou UE) avec coefficient ou ECTS, notes avec barème et coefficient (« 12,5 » accepté). Moyenne par matière et moyenne générale pondérées, mention, objectif réglable (semestre ou matière). Une note laissée vide est « à venir » : l'app calcule **la note qu'il te faut** dessus pour atteindre ton objectif (ou indique qu'il est déjà assuré, ou hors de portée). |
| Examen blanc | Questions tirées au hasard dans les paquets choisis (ou ceux d'un examen), 10, 20, 30 ou toutes. **QCM** (les 3 mauvais choix sont des réponses d'autres fiches) ou **réponse libre** avec auto-correction. Chrono facultatif (10, 20, 30 min). Résultat sur 20, score par paquet, liste des fiches ratées à remettre dans les révisions ou à refaire. Historique ; +10 XP à partir de 10 réponses. Ne modifie pas le calendrier des fiches. |
| Bilan par matière | Pour chaque matière (reliée par son nom aux examens, notes, paquets de fiches et tâches) : temps Focus sur 7 j / 30 j / tout, séances du plan faites, fiches sues, dernier examen blanc, moyenne, dernière révision. Alerte « À ne pas laisser de côté » quand un examen approche (30 j) sans révision depuis 7 jours. |
| Badges et défis | XP et niveaux ; on ne perd jamais d'XP ; plafond quotidien (objectifs atteints +100 XP, projets terminés +50 XP et défis réussis hors plafond). **Badges** en 12 collections à paliers (bronze, argent, or, platine, émeraude, saphir, améthyste) : tâches, habitudes, séries, concentration, jardin, journal, bilans, objectifs, projets, notes, jours actifs, niveau ; plus 6 badges spéciaux (semaine parfaite, touche-à-tout, grande séance, jardin complet, lève-tôt, retour après une pause). Tous calculés à partir de ce qui a réellement été fait, avec leur date d'obtention ; décocher ou supprimer retire le badge, comme l'XP ; les jours de repos ne cassent jamais une série. Annonce discrète de chaque nouveau badge. **Défis personnels** limités dans le temps (3 à 365 jours) : tâches (d'une catégorie ou toutes), temps de concentration, jours réussis d'une habitude (objectif proposé = jours réellement prévus), journées parfaites, jours de journal, ou défi libre coché à la main. Modèles prêts à l'emploi, progression et frise des jours, « encore possible » ou non, mettre de côté, relancer. Un défi réussi rapporte 5 XP par jour de durée (10 à 100 XP). Bloc « Défis en cours » sur l'accueil. |
| Réglages | Thème clair / sombre / automatique, palettes et couleurs personnalisées, catégories, organisation du tableau de bord, horaires de la journée, sauvegarde et restauration, synchronisation iPad ↔ iPhone par un dépôt GitHub privé. |

Règles d'équité des habitudes : un jour non prévu ou un jour de repos n'est jamais un échec ; « 3 fois par semaine » est évalué à la semaine ; la journée et la semaine en cours ne sont jamais comptées comme ratées.

Les 8 modules prévus sont tous développés.

Sur iPhone, la barre du bas affiche Accueil, Planning, Habitudes, Focus et **Plus** (Objectifs, Projets et notes, Études, Journal, Statistiques, Badges et défis, Réglages).

**Impossible dans une application web sur iPad** (limites d'Apple) : notifications de rappel programmées, son à la fin du minuteur quand l'app est fermée, widgets de l'écran d'accueil, accès au Calendrier et aux Rappels Apple.

## Mise en ligne (une seule fois)

1. Crée un compte gratuit sur github.com.
2. Crée un dépôt **public** nommé `mon-espace` (GitHub Pages gratuit exige un dépôt public : le **code** est visible, **jamais tes données**, qui restent sur ton iPad).
3. Envoie ce dossier dans le dépôt.
4. Dans le dépôt : **Settings → Pages → Source : GitHub Actions**.
5. Après 1 à 2 minutes, l'application est disponible à l'adresse `https://<ton-pseudo>.github.io/mon-espace/`.

Chaque modification envoyée sur la branche `main` est testée puis publiée automatiquement. L'application affiche « Nouvelle version disponible » au lancement suivant.

## Installation sur l'iPad / l'iPhone

1. Ouvre l'adresse dans **Safari**.
2. Bouton **Partager** (carré avec une flèche) → **Sur l'écran d'accueil** → **Ajouter**.
3. Lance l'application **depuis l'icône** (et plus depuis Safari) : c'est cette version qui garde les données et fonctionne hors connexion.

## Pour le développement

```bash
npm install
npm run dev      # serveur local, accessible depuis l'iPad sur le même Wi-Fi
npm test         # tests de la logique métier
npm run build    # version de production dans dist/
```

Organisation du code :

```
src/domain/     logique pure (dates, récurrences, habitudes, séries, XP, créneaux) — testée
src/data/       base locale (IndexedDB via Dexie), actions, sauvegardes
src/features/   un dossier par module (today, planning, habits, settings)
src/ui/         composants communs
src/theme/      thème et couleurs
scripts/        génération du mode hors connexion et des icônes
```
