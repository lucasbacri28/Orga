/* Synchronisation entre appareils (Firebase), notifications push et Siri.
   Ne fait rien tant que firebase-config.js n'est pas rempli.
   Dialogue avec app.js par window.App (lecture/remplacement des tâches) ;
   app.js appelle window.Sync.changed(tasks) après chaque modification locale. */
(function () {
  'use strict';
  const $ = i => document.getElementById(i);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const params = new URLSearchParams(location.search);
  // Mode test local avec les émulateurs Firebase : ?emu=1
  const EMU = params.has('emu') || sessionStorage.getItem('mt-emu') === '1';
  if (EMU) sessionStorage.setItem('mt-emu', '1');
  const CFG = EMU ? { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-taches', appId: 'demo' } : window.FIREBASE_CONFIG;
  const VAPID = EMU ? '' : (window.FIREBASE_VAPID || '');
  const WAS = 'mes-taches-sync';

  const S = window.Sync = { enabled: !!CFG, user: null, pushOn: false, changed() {}, registerPush() {}, state: 'off' };
  const box = $('acct');
  if (!CFG) { box.innerHTML = '<p class="small">La synchronisation entre appareils n’est pas encore configurée.</p>'; return; }

  let fb, auth, db, uid = null, unsub = null, inboxUnsub = null, ready = false, synced = new Map(), pendingCloud = null, siriKey = '';
  const col = () => db.collection('users/' + uid + '/tasks');
  const clean = t => { const { id, ...r } = t; return JSON.parse(JSON.stringify(r)); };

  /* ---------- chargement du SDK à la demande ---------- */
  let loading = null;
  function loadSdk() {
    if (loading) return loading;
    const files = ['app', 'auth', 'firestore'].concat(VAPID ? ['messaging'] : []);
    loading = files.reduce((p, f) => p.then(() => new Promise((ok, ko) => {
      const s = document.createElement('script'); s.src = 'vendor/firebase-' + f + '-compat.js'; s.onload = ok; s.onerror = ko; document.head.append(s);
    })), Promise.resolve()).then(init);
    return loading;
  }
  function init() {
    fb = window.firebase;
    fb.initializeApp(CFG);
    auth = fb.auth(); db = fb.firestore();
    if (EMU) { auth.useEmulator('http://localhost:9099', { disableWarnings: true }); db.useEmulator('localhost', 8080); }
    else db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
    auth.onAuthStateChanged(onUser);
  }

  /* ---------- compte ---------- */
  async function onUser(user) {
    S.user = user; uid = user ? user.uid : null;
    unsub?.(); unsub = null; inboxUnsub?.(); inboxUnsub = null; ready = false; synced = new Map(); siriKey = '';
    if (!user) { localStorage.removeItem(WAS); S.state = 'out'; S.pushOn = false; renderBox(); return; }
    localStorage.setItem(WAS, '1'); S.state = 'sync'; renderBox();
    try {
      await firstMerge();
      subscribe();
      const u = await db.doc('users/' + uid).get();
      siriKey = u.exists ? (u.data().siriKey || '') : '';
      if (!u.exists || u.data().email !== user.email) db.doc('users/' + uid).set({ email: user.email }, { merge: true });
      if (siriKey) watchInbox();
      S.registerPush();
    } catch (e) { console.warn('sync', e); S.state = 'err'; S.lastErr = e; }
    renderBox();
  }
  // Première connexion sur cet appareil : on envoie les tâches locales absentes du compte.
  async function firstMerge() {
    const snap = await col().get();
    const have = new Set(snap.docs.map(d => d.id));
    const local = App.tasks().filter(t => !have.has(t.id));
    for (let i = 0; i < local.length; i += 400) {
      const b = db.batch();
      local.slice(i, i + 400).forEach(t => { b.set(col().doc(t.id), clean(t)); reminderOp(b, t); });
      await b.commit();
    }
  }
  function subscribe() {
    unsub = col().onSnapshot(snap => {
      const arr = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      synced = new Map(arr.map(t => [t.id, JSON.stringify(clean(t))]));
      ready = true; S.state = snap.metadata.hasPendingWrites ? 'sync' : 'ok';
      applyCloud(arr); renderStatus();
    }, e => { console.warn('sync', e); S.state = 'err'; S.lastErr = e; renderBox(); });
  }
  // ne pas redessiner pendant un glisser-déposer : on attend qu'il soit fini
  function applyCloud(arr) {
    if (App.busy()) { pendingCloud = arr; return setTimeout(() => { if (pendingCloud) { const a = pendingCloud; pendingCloud = null; applyCloud(a); } }, 400); }
    App.replace(arr);
  }

  /* ---------- envoi des modifications locales ---------- */
  S.changed = function (tasks) {
    if (!uid || !ready) return;
    const cur = new Map(tasks.map(t => [t.id, JSON.stringify(clean(t))]));
    const ops = [];
    for (const [id, js] of cur) if (synced.get(id) !== js) { ops.push(['set', id, js]); synced.set(id, js); }
    for (const id of [...synced.keys()]) if (!cur.has(id)) { ops.push(['del', id]); synced.delete(id); }
    for (let i = 0; i < ops.length; i += 200) {
      const b = db.batch();
      ops.slice(i, i + 200).forEach(([op, id, js]) => {
        if (op === 'set') { const d = JSON.parse(js); b.set(col().doc(id), d); reminderOp(b, { ...d, id }); }
        else { b.delete(col().doc(id)); b.delete(db.doc('reminders/' + uid + '_' + id)); }
      });
      S.state = 'sync'; renderStatus();
      b.commit().catch(e => { console.warn('sync', e); S.state = 'err'; S.lastErr = e; renderBox(); });
    }
  };
  // Un document « rappel » par tâche qui en a un : la tâche planifiée GitHub l'envoie en notification.
  function reminderOp(b, t) {
    const ref = db.doc('reminders/' + uid + '_' + t.id);
    const fire = (!t.done && t.due && t.remind !== '' && t.remind != null) ? App.fireAt(t) : 0;
    if (!fire || fire < Date.now() - 10 * 60000) { b.delete(ref); return; }
    b.set(ref, { uid, tag: t.id, fireAt: fire, title: '⏰ ' + t.title, body: App.reminderText(t) });
  }

  /* ---------- notifications push (même app fermée) ---------- */
  S.registerPush = async function () {
    try {
      if (!uid || !VAPID || !('PushManager' in window) || !('Notification' in window) || Notification.permission !== 'granted') return;
      await loadSdk();
      if (!(await fb.messaging.isSupported())) return;
      const reg = await navigator.serviceWorker.ready;
      const token = await fb.messaging().getToken({ vapidKey: VAPID, serviceWorkerRegistration: reg });
      if (!token) return;
      const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      const id = [...new Uint8Array(h)].slice(0, 12).map(x => x.toString(16).padStart(2, '0')).join('');
      await db.doc('users/' + uid + '/devices/' + id).set({ token, at: Date.now(), ua: navigator.userAgent.slice(0, 120) });
      S.pushOn = true; renderStatus();
    } catch (e) { console.warn('push', e); }
  };

  /* ---------- Siri ---------- */
  function randomKey() { const a = new Uint8Array(24); crypto.getRandomValues(a); return [...a].map(x => 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x % 57]).join(''); }
  async function setupSiri() {
    if (!siriKey) {
      const k = randomKey();
      await db.doc('inboxKeys/' + k).set({ uid });
      await db.doc('users/' + uid).set({ siriKey: k }, { merge: true });
      siriKey = k; watchInbox();
    }
    renderBox(); $('siriBox')?.scrollIntoView({ block: 'nearest' });
  }
  // Quand l'app est ouverte, les tâches dictées à Siri arrivent tout de suite.
  function watchInbox() {
    inboxUnsub?.();
    inboxUnsub = db.collection('inbox/' + siriKey + '/siri').onSnapshot(snap => {
      snap.docChanges().forEach(ch => {
        if (ch.type !== 'added') return;
        const ref = ch.doc.ref;
        db.runTransaction(async tx => { const s = await tx.get(ref); if (!s.exists) return null; tx.delete(ref); return s.data(); })
          .then(d => { if (d && d.text) App.quickAdd(d.text, 'Ajoutée par Siri'); }).catch(() => {});
      });
    }, () => {});
  }
  const siriUrl = () => `https://firestore.googleapis.com/v1/projects/${CFG.projectId}/databases/(default)/documents/inbox/${siriKey}/siri?key=${CFG.apiKey}`;

  /* ---------- interface (menu ⋮ → Compte) ---------- */
  const MSG = {
    'auth/invalid-email': 'Adresse e-mail invalide.', 'auth/missing-password': 'Entrez un mot de passe.',
    'auth/weak-password': 'Mot de passe trop court (6 caractères minimum).', 'auth/email-already-in-use': 'Un compte existe déjà avec cette adresse : utilisez « Se connecter ».',
    'auth/invalid-credential': 'E-mail ou mot de passe incorrect.', 'auth/wrong-password': 'E-mail ou mot de passe incorrect.', 'auth/user-not-found': 'Aucun compte avec cette adresse.',
    'auth/too-many-requests': 'Trop d’essais. Réessayez dans quelques minutes.', 'auth/network-request-failed': 'Pas de connexion internet.',
    'permission-denied': 'Accès refusé par la base de données (règles Firestore à publier ?).'
  };
  const errText = e => e ? (MSG[e.code] || 'Erreur : ' + (e.message || e.code || e)) : '';
  function renderStatus() {
    const el = $('syncState'); if (!el) return;
    el.textContent = S.state === 'ok' ? 'Synchronisé' : S.state === 'sync' ? 'Synchronisation…' : S.state === 'err' ? 'Erreur de synchronisation' : '';
    el.className = 'sstate ' + S.state;
    const p = $('pushState'); if (p) p.textContent = S.pushOn ? 'Notifications garanties actives sur cet appareil.' : (VAPID ? 'Activez les notifications (ci-dessus) pour les recevoir même app fermée.' : '');
  }
  function renderBox(err) {
    const u = S.user;
    if (!err && S.state === 'err') err = S.lastErr;
    if (!fb && localStorage.getItem(WAS) !== '1' && !u) {
      box.innerHTML = `<p class="small">Retrouvez vos tâches sur tous vos appareils, recevez vos rappels même app fermée, et ajoutez des tâches avec Siri.</p>
        <button class="mitem" id="acctOpen" type="button">Se connecter ou créer un compte</button>`;
      $('acctOpen').onclick = () => { box.innerHTML = '<p class="small">Chargement…</p>'; loadSdk().then(() => renderLogin()).catch(e => { box.innerHTML = '<p class="small">Impossible de charger la synchronisation (pas de connexion ?).</p>'; }); };
      return;
    }
    if (!u) return renderLogin(err);
    box.innerHTML = `<div class="acct-on"><div><b>${esc(u.email)}</b><span id="syncState" class="sstate"></span></div>
       <button class="ghost" id="logout" type="button">Se déconnecter</button></div>
      <p class="small" id="pushState"></p>
      ${err ? `<p class="small err">${esc(errText(err))}</p>` : ''}
      <div id="siriBox">${siriKey ? siriHtml() : '<button class="mitem" id="siriOn" type="button">Ajouter des tâches avec Siri</button>'}</div>`;
    $('logout').onclick = () => auth.signOut();
    $('siriOn') && ($('siriOn').onclick = () => setupSiri().catch(e => renderBox(e)));
    box.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => {
      try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copié ✓'; setTimeout(() => b.textContent = 'Copier', 1500); } catch { App.toast('Copie impossible : sélectionnez le texte à la main'); }
    });
    renderStatus();
  }
  function siriHtml() {
    const body = '{"fields":{"text":{"stringValue":"TEXTE"}}}';
    return `<details class="siri" open><summary>Ajouter des tâches avec Siri</summary>
      <ol>
       <li>Ouvrez l’app <b>Raccourcis</b> sur l’iPhone, touchez <b>+</b>, nommez le raccourci <b>Ajoute une tâche</b>.</li>
       <li>Ajoutez l’action <b>Dicter le texte</b> (langue : français).</li>
       <li>Ajoutez l’action <b>Texte</b> et collez-y ceci, en remplaçant <code>TEXTE</code> par la variable <b>Texte dicté</b> :
        <div class="copyrow"><code>${esc(body)}</code><button class="pill" type="button" data-copy="${esc(body)}">Copier</button></div></li>
       <li>Ajoutez l’action <b>Obtenir le contenu de l’URL</b>, collez cette adresse :
        <div class="copyrow"><code class="url">${esc(siriUrl())}</code><button class="pill" type="button" data-copy="${esc(siriUrl())}">Copier</button></div>
        puis touchez <b>Afficher plus</b> : Méthode <b>POST</b>, En-tête <b>Content-Type</b> = <b>application/json</b>, Corps de la requête <b>Fichier</b> → variable <b>Texte</b>.</li>
       <li>Dites : « <b>Dis Siri, ajoute une tâche</b> », puis par exemple « Appeler Martin demain à 14 h ».</li>
      </ol>
      <p class="small">La tâche apparaît tout de suite si l’app est ouverte, sinon dans les 5 à 15 minutes. Gardez cette adresse pour vous : elle permet d’ajouter des tâches à votre compte.</p>
     </details>`;
  }
  function renderLogin(err) {
    // déjà affiché : ne pas effacer ce que la personne est en train de taper
    if ($('login')) { if (err) $('lg-err').textContent = errText(err); return; }
    box.innerHTML = `<form id="login" class="login" autocomplete="on">
       <label>E-mail<input id="lg-mail" type="email" autocomplete="username" required></label>
       <label>Mot de passe<input id="lg-pass" type="password" autocomplete="current-password" minlength="6" required></label>
       <p class="small err" id="lg-err">${esc(errText(err))}</p>
       <div class="g2"><button class="btn" type="submit">Se connecter</button><button class="ghost" type="button" id="lg-new">Créer un compte</button></div>
       <button class="link" type="button" id="lg-forgot">Mot de passe oublié ?</button>
     </form>`;
    const go = async fn => {
      const m = $('lg-mail').value.trim(), p = $('lg-pass').value;
      $('lg-err').textContent = '';
      try { await fn(m, p); } catch (e) { $('lg-err').textContent = errText(e); }
    };
    $('login').onsubmit = e => { e.preventDefault(); go((m, p) => auth.signInWithEmailAndPassword(m, p)); };
    $('lg-new').onclick = () => { if ($('login').reportValidity()) go((m, p) => auth.createUserWithEmailAndPassword(m, p)); };
    $('lg-forgot').onclick = () => go(async m => { if (!m) throw { code: 'auth/invalid-email' }; await auth.sendPasswordResetEmail(m); $('lg-err').textContent = 'E-mail de réinitialisation envoyé.'; });
  }

  renderBox();
  // Déjà connecté sur cet appareil : on charge la synchronisation au démarrage.
  if (localStorage.getItem(WAS) === '1') loadSdk().catch(() => { S.state = 'err'; });
})();
