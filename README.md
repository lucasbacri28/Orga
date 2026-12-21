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
- `archive/v1/` : première version (page simple)

## Installation sur téléphone
L'app doit être servie en HTTPS (par ex. GitHub Pages : Settings → Pages → Deploy from a branch → `main` / root).
- iPhone : Safari → Partager → « Sur l'écran d'accueil »
- Android : Chrome → menu ⋮ → « Installer l'application »

Après une modification des fichiers, augmenter `VERSION` dans `sw.js` pour que les téléphones récupèrent la mise à jour hors connexion.
