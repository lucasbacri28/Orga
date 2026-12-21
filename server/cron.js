/* Lancé toutes les 5 minutes par .github/workflows/rappels.yml.
   1. Envoie les rappels arrivés à échéance en notification push (Firebase Cloud Messaging).
   2. Transforme les textes dictés à Siri en tâches.
   Variables : FIREBASE_SERVICE_ACCOUNT (secret GitHub, JSON du compte de service),
               TZ (fuseau horaire pour interpréter « demain 14h »), DRY_RUN=1 pour ne rien envoyer. */
'use strict';
const admin = require('firebase-admin');
const { parseQuick } = require('../parse.js');

const sa = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!sa && !process.env.FIRESTORE_EMULATOR_HOST) {
  console.log('FIREBASE_SERVICE_ACCOUNT absent : rien à faire (synchronisation pas encore configurée).');
  process.exit(0);
}
admin.initializeApp(sa ? { credential: admin.credential.cert(JSON.parse(sa)) } : { projectId: process.env.GCLOUD_PROJECT || 'demo-taches' });
const db = admin.firestore();
const DRY = process.env.DRY_RUN === '1';

const pad = n => String(n).padStart(2, '0');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const dueAt = t => { const [y, m, d] = t.due.split('-').map(Number); const [h, mi] = (t.time || '09:00').split(':').map(Number); return new Date(y, m - 1, d, h, mi).getTime(); };
const longDate = s => { const [y, m, d] = s.split('-').map(Number); const r = new Date(y, m - 1, d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); return r.charAt(0).toUpperCase() + r.slice(1); };

async function sendTo(userId, msg) {
  const devs = await db.collection('users/' + userId + '/devices').get();
  if (devs.empty) return 0;
  if (DRY) { console.log('[essai] notification', userId, msg.title, '→', devs.size, 'appareil(s)'); return devs.size; }
  const res = await admin.messaging().sendEach(devs.docs.map(d => ({
    token: d.data().token,
    webpush: { headers: { Urgency: 'high', TTL: '86400' }, data: { title: msg.title, body: msg.body, tag: msg.tag || '' } }
  })));
  // retirer les appareils qui n'existent plus (app désinstallée, notifications coupées)
  await Promise.all(res.responses.map((r, i) => {
    const c = r.error && r.error.code;
    if (c === 'messaging/registration-token-not-registered' || c === 'messaging/invalid-registration-token' || c === 'messaging/invalid-argument')
      return devs.docs[i].ref.delete();
  }));
  return res.successCount;
}

async function reminders() {
  const now = Date.now();
  const snap = await db.collection('reminders').where('fireAt', '<=', now).limit(300).get();
  let sent = 0;
  for (const d of snap.docs) {
    const r = d.data();
    // on « prend » le rappel avant de l'envoyer, pour ne jamais l'envoyer deux fois
    const mine = await db.runTransaction(async tx => { const s = await tx.get(d.ref); if (!s.exists) return false; tx.delete(d.ref); return true; });
    if (!mine) continue;
    if (r.fireAt < now - 12 * 3600e3) continue; // trop ancien
    sent += await sendTo(r.uid, { title: r.title, body: r.body, tag: r.tag });
  }
  console.log(`Rappels : ${snap.size} à échéance, ${sent} notification(s) envoyée(s).`);
}

async function siri() {
  const snap = await db.collectionGroup('siri').limit(200).get();
  let added = 0;
  for (const d of snap.docs) {
    const key = d.ref.parent.parent.id;
    const k = await db.doc('inboxKeys/' + key).get();
    const data = await db.runTransaction(async tx => { const s = await tx.get(d.ref); if (!s.exists) return null; tx.delete(d.ref); return s.data(); });
    if (!data || !k.exists) continue;
    const userId = k.data().uid;
    const r = parseQuick(String(data.text || '').slice(0, 300));
    if (!r.title) continue;
    const id = uid();
    const t = { title: r.title, notes: '', done: false, doing: false, prio: r.prio || 2, due: r.due, time: r.time, list: r.list,
      created: Date.now(), doneAt: 0, remind: r.due ? '0' : '', notifiedAt: 0, repeat: r.repeat, repeatDay: r.repeatDay || 0, order: Date.now(), spawned: '' };
    const b = db.batch();
    b.set(db.doc(`users/${userId}/tasks/${id}`), t);
    if (t.due && dueAt(t) > Date.now()) b.set(db.doc(`reminders/${userId}_${id}`), { uid: userId, tag: id, fireAt: dueAt(t), title: '⏰ ' + t.title, body: 'Échéance : ' + longDate(t.due) + (t.time ? ' à ' + t.time : '') });
    await b.commit();
    added++;
    console.log('Siri → tâche :', JSON.stringify({ title: t.title, due: t.due, time: t.time, list: t.list }));
  }
  console.log(`Siri : ${added} tâche(s) ajoutée(s).`);
}

(async () => {
  await reminders();
  await siri();
})().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
