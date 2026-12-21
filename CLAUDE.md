# Orga — consignes de travail

Application « Mes tâches » : PWA statique (index.html, style.css, app.js, sw.js), sans build.
Elle est mise en ligne par `.github/workflows/deploy.yml` à chaque push sur `main`.
Les téléphones qui l'ont installée détectent la nouvelle version (version.json) et se rechargent seuls.

## Cycle d'une modification demandée par l'utilisateur
1. Faire la modification localement (ne pas pousser sur `main` tout de suite).
2. La tester dans Chromium (format iPhone) et montrer des captures d'écran à l'utilisateur.
3. Attendre qu'il valide explicitement (« je valide », « ok c'est bon »…). S'il demande des retouches, recommencer.
4. Une fois validé :
   - remplacer `notes` dans `version.json` par 1 à 3 phrases courtes en français décrivant les nouveautés
     (la première est affichée sur le téléphone après la mise à jour) ;
   - committer et pousser sur `main` : la mise en ligne et la mise à jour des téléphones sont automatiques.
5. Ne jamais modifier à la main `__VERSION__` dans app.js, sw.js et version.json : l'action GitHub le remplace.

## Synchronisation (Firebase)
- `firebase-config.js` : configuration publique ; tant qu'elle vaut null, la synchro est désactivée.
- `sync.js` : compte (e-mail), synchro Firestore `users/{uid}/tasks`, rappels `reminders/`, Siri `inbox/{clé}/siri`.
- `firestore.rules` : règles à coller dans la console Firebase après chaque modification.
- `server/cron.js` + `.github/workflows/rappels.yml` : toutes les 5 min, notifications push et tâches Siri
  (secret GitHub `FIREBASE_SERVICE_ACCOUNT`, ne jamais le demander dans la conversation).
- `vendor/` : SDK Firebase copié depuis npm (pas de CDN).
- Tests : émulateurs Firebase (`firebase emulators:exec --only auth,firestore`) et l'app ouverte avec `?emu=1`.

## À respecter
- Les tâches sont dans localStorage sous la clé `mes-taches-app-v1` : ne pas changer cette clé
  ni le format des tâches sans migrer les données existantes.
- Si un fichier est ajouté, l'ajouter aussi à `FILES` dans sw.js et à la commande `cp` du workflow.
- Interface en français.
