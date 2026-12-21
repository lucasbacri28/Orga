# Orga — Mes tâches

Application de gestion de tâches avec calendrier, installable sur téléphone (PWA) et utilisable hors connexion.

## Fonctionnalités
- Tâches avec titre, notes, date, heure, priorité, liste, statut, répétition et rappel
- Saisie intelligente (« Appeler Martin demain 14h #Clients ! ») et dictée vocale
- Tâches récurrentes : tous les jours, jours ouvrés, chaque semaine, chaque mois, chaque année
- Filtres : à faire, aujourd'hui, en retard, terminées ; recherche ; tri par échéance ou ordre manuel
- Gestes : glisser à gauche = reporter à demain, à droite = terminer ; appui long = déplacer
- Calendrier mois et semaine (par heure), Kanban (À faire / En cours / Fait), glisser-déposer
- Rappels, notifications, résumé du matin, export vers le calendrier du téléphone (.ics)
- Compte (facultatif) : synchronisation entre appareils, rappels en notification même app fermée, ajout de tâches avec Siri
- Export / import d'une sauvegarde (.json)
- Mode sombre automatique, fonctionne hors connexion

Les tâches sont enregistrées uniquement sur l'appareil (localStorage).

## Fichiers
- `index.html`, `style.css`, `app.js` : l'application
- `parse.js` : saisie intelligente (testable avec Node)
- `sync.js`, `firebase-config.js`, `firestore.rules`, `vendor/` : synchronisation Firebase
- `server/` et `.github/workflows/rappels.yml` : envoi des rappels et traitement Siri toutes les 5 minutes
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
