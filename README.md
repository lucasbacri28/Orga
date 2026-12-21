# Orga — Mes tâches

Application de gestion de tâches avec calendrier, installable sur téléphone (PWA) et utilisable hors connexion.

## Fonctionnalités
- Tâches avec titre, notes, date, heure, priorité et liste
- Filtres : à faire, aujourd'hui, en retard, terminées ; recherche et tri
- Calendrier mensuel avec les tâches de chaque jour
- Export / import d'une sauvegarde (.json)
- Mode sombre automatique, fonctionne hors connexion

Les tâches sont enregistrées uniquement sur l'appareil (localStorage).

## Fichiers
- `index.html`, `style.css`, `app.js` : l'application
- `manifest.webmanifest`, `sw.js`, `icons/` : installation et mode hors connexion
- `version.json` : numéro de version et nouveautés affichées après une mise à jour
- `archive/v1/` : première version (page simple)

## Mise en ligne et mises à jour automatiques
Chaque push sur `main` déclenche `.github/workflows/deploy.yml`, qui met l'app en ligne sur GitHub Pages
avec un numéro de version unique. L'app installée vérifie `version.json` à l'ouverture, au retour
au premier plan et toutes les 30 minutes : si la version a changé, elle se recharge et affiche les nouveautés.

Réglage à faire une fois : Settings → Pages → Source : **GitHub Actions**.
(Sur un compte GitHub gratuit, Pages exige un dépôt public.)

## Installation sur téléphone
- iPhone : Safari → Partager → « Sur l'écran d'accueil »
- Android : Chrome → menu ⋮ → « Installer l'application »
