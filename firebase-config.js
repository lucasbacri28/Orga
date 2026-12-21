/* Configuration Firebase de l'application (valeurs publiques, pas de secret ici).
   Tant que FIREBASE_CONFIG vaut null, la synchronisation est désactivée et l'app
   fonctionne seule sur l'appareil.
   - FIREBASE_CONFIG : bloc « firebaseConfig » de la console Firebase (Paramètres du projet → Vos applications)
   - FIREBASE_VAPID  : clé publique « Certificats Web Push » (Paramètres du projet → Cloud Messaging) */
window.FIREBASE_CONFIG = null;
window.FIREBASE_VAPID = '';
