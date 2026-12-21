/* Saisie intelligente : « Appeler Martin demain 14h #Clients ! »
   → {title:'Appeler Martin', due:'AAAA-MM-JJ', time:'14:00', list:'Clients', prio:3, repeat:''}
   Utilisé par app.js (window.parseQuick) et testable avec Node (module.exports). */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
  // retire les accents en gardant la même longueur, pour que les positions restent valables
  const fold = s => s.replace(/[\u00C0-\u017F]/g, c => c.normalize('NFD')[0]).toLowerCase();

  function parseQuick(input, now) {
    now = now ? new Date(now) : new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const plus = n => { const d = new Date(today); d.setDate(d.getDate() + n); return d; };
    const nextWeekday = (wd, strict) => { let n = (wd - today.getDay() + 7) % 7; if (n === 0 && strict) n = 7; return plus(n); };
    const nextDayOfMonth = day => {
      let d = new Date(today.getFullYear(), today.getMonth(), Math.min(day, 28));
      d.setDate(day); if (d.getDate() !== day) d = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      if (d < today) { d = new Date(today.getFullYear(), today.getMonth() + 1, 1); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day, last)); }
      return d;
    };

    let text = String(input || '');
    const r = { title: '', due: '', time: '', list: '', prio: 0, repeat: '', found: [] };
    // cherche un motif sur le texte sans accents, l'enlève du texte d'origine
    const take = (re, fn) => {
      const m = re.exec(fold(text));
      if (!m) return false;
      const orig = text.slice(m.index, m.index + m[0].length);
      if (fn(m, orig) === false) return false;
      text = (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length));
      return true;
    };
    const B = '(?:^|\\s)', E = '(?=\\s|$|[,.;!?])';
    const DAYRE = DAYS.join('|');
    const MONRE = MONTHS.join('|');

    // liste
    take(/(?:^|\s)#([^\s#!,;]+)/, (m, o) => { r.list = o.trim().slice(1); r.found.push('#' + r.list); });
    // priorité
    if (take(new RegExp(B + '(!{1,3}|urgent|important)' + E), () => {})) { r.prio = 3; r.found.push('Priorité haute'); }

    // répétitions
    let due = null, time = '';
    const rep = (k, label) => { r.repeat = k; r.found.push(label); };
    take(new RegExp(B + '(?:tous les|chaque) (' + DAYRE + ')s?' + E), m => { rep('weekly', 'Chaque ' + m[1]); due = nextWeekday(DAYS.indexOf(m[1]), false); })
    || take(new RegExp(B + '(?:le )?(\\d{1,2}|1er) (?:de )?(?:chaque|tous les) mois' + E), m => { const d = parseInt(m[1]); if (d < 1 || d > 31) return false; rep('monthly', 'Le ' + d + ' de chaque mois'); due = nextDayOfMonth(d); })
    || take(new RegExp(B + 'tous les (\\d{1,2}) du mois' + E), m => { const d = +m[1]; if (d < 1 || d > 31) return false; rep('monthly', 'Le ' + d + ' de chaque mois'); due = nextDayOfMonth(d); })
    || take(new RegExp(B + '(?:tous les jours ouvres|jours ouvres|en semaine|du lundi au vendredi)' + E), () => rep('weekdays', 'Jours ouvrés'))
    || take(new RegExp(B + '(?:tous les jours|chaque jour|quotidien(?:ne)?)' + E), () => rep('daily', 'Tous les jours'))
    || take(new RegExp(B + '(?:toutes les semaines|chaque semaine|hebdo(?:madaire)?)' + E), () => rep('weekly', 'Chaque semaine'))
    || take(new RegExp(B + '(?:tous les mois|chaque mois|mensuel(?:le)?)' + E), () => rep('monthly', 'Chaque mois'))
    || take(new RegExp(B + '(?:tous les ans|chaque annee|annuel(?:le)?)' + E), () => rep('yearly', 'Chaque année'));

    // heure
    const setTime = (h, mi) => { h = +h; mi = +(mi || 0); if (h > 23 || mi > 59) return false; time = pad(h) + ':' + pad(mi); };
    take(new RegExp(B + '(?:a |vers |pour )?(\\d{1,2}) ?h ?(\\d{2})?' + E), m => setTime(m[1], m[2]))
    || take(new RegExp(B + '(?:a |vers |pour )?(\\d{1,2}):(\\d{2})' + E), m => setTime(m[1], m[2]))
    || take(new RegExp(B + '(?:a |vers )?midi' + E), () => { time = '12:00'; });

    // date
    if (!due) {
      take(new RegExp(B + '(?:aujourd\'hui|aujourd’hui|auj)' + E), () => { due = plus(0); })
      || take(new RegExp(B + 'ce soir' + E), () => { due = plus(0); if (!time) time = '18:00'; })
      || take(new RegExp(B + 'apres[- ]demain' + E), () => { due = plus(2); })
      || take(new RegExp(B + 'demain(?: matin)?' + E), (m) => { due = plus(1); if (!time && /matin/.test(m[0])) time = '09:00'; })
      || take(new RegExp(B + 'dans (\\d{1,3}) (jours?|semaines?|mois)' + E), m => {
           const n = +m[1];
           if (m[2].startsWith('jour')) due = plus(n);
           else if (m[2].startsWith('sem')) due = plus(7 * n);
           else { const d = new Date(today); d.setMonth(d.getMonth() + n); due = d; }
         })
      || take(new RegExp(B + '(?:la )?semaine prochaine' + E), () => { due = nextWeekday(1, true); })
      || take(new RegExp(B + '(?:a la |en )?fin du mois' + E), () => { due = new Date(today.getFullYear(), today.getMonth() + 1, 0); })
      || take(new RegExp(B + '(?:le |ce )?(' + DAYRE + ')( prochain)?' + E), m => { due = nextWeekday(DAYS.indexOf(m[1]), true); })
      || take(new RegExp(B + '(?:le )?(\\d{1,2}|1er) (' + MONRE + ')(?: (\\d{4}))?' + E), m => {
           const d = parseInt(m[1]), mo = MONTHS.indexOf(m[2]);
           let y = m[3] ? +m[3] : today.getFullYear();
           let dt = new Date(y, mo, d); if (dt.getMonth() !== mo) return false;
           if (!m[3] && dt < today) dt = new Date(y + 1, mo, d);
           due = dt;
         })
      || take(new RegExp(B + '(?:le )?(\\d{1,2})[/.](\\d{1,2})(?:[/.](\\d{2,4}))?' + E), m => {
           const d = +m[1], mo = +m[2] - 1; if (mo > 11) return false;
           let y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : today.getFullYear();
           let dt = new Date(y, mo, d); if (dt.getMonth() !== mo) return false;
           if (!m[3] && dt < today) dt = new Date(y + 1, mo, d);
           due = dt;
         })
      || take(new RegExp(B + 'le (\\d{1,2}|1er)' + E), m => { const d = parseInt(m[1]); if (d < 1 || d > 31) return false; due = nextDayOfMonth(d); });
    }

    // une heure sans date : aujourd'hui si l'heure n'est pas passée, sinon demain
    if (time && !due) {
      const [h, mi] = time.split(':').map(Number);
      due = (h * 60 + mi > now.getHours() * 60 + now.getMinutes()) ? plus(0) : plus(1);
    }
    if (r.repeat && !due) due = r.repeat === 'weekdays' && (today.getDay() % 6 === 0) ? nextWeekday(1, true) : plus(0);

    r.due = due ? ymd(due) : '';
    r.time = time;
    if (r.repeat === 'monthly' && due) r.repeatDay = due.getDate();

    let t = text.replace(/\s+/g, ' ').trim()
      .replace(/(^|\s)(a|à|le|pour|vers|de|,)$/i, '')
      .replace(/^(,|à|a)\s+/i, '')
      .trim();
    r.title = t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
    return r;
  }

  root.parseQuick = parseQuick;
  if (typeof module !== 'undefined') module.exports = { parseQuick };
})(typeof window !== 'undefined' ? window : globalThis);
