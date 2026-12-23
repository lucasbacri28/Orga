'use strict';
{
const $=i=>document.getElementById(i);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>ymd(new Date());
const parse=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const addDays=(s,n)=>{const d=parse(s);d.setDate(d.getDate()+n);return ymd(d)};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
const longDate=s=>cap(parse(s).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'}));
const fmtDue=(s,time)=>{
 if(!s)return '';
 const diff=Math.round((parse(s)-parse(today()))/864e5);
 let r=diff===0?"Aujourd'hui":diff===1?'Demain':diff===-1?'Hier':diff<0?'En retard de '+(-diff)+' j':diff<7?cap(parse(s).toLocaleDateString('fr-FR',{weekday:'long'})):parse(s).toLocaleDateString('fr-FR',{day:'numeric',month:'short'});
 return time?r+' · '+time:r;
};
const mondayOf=s=>{const d=parse(s);d.setDate(d.getDate()-((d.getDay()+6)%7));return ymd(d)};

/* ---------- données ---------- */
// Format d'une tâche (champs ajoutés au fil des versions, tous facultatifs sauf id/title) :
// {id,title,notes,done,doing,prio,due,time,list,created,doneAt,remind,notifiedAt,repeat,repeatDay,order,spawned}
const KEY='mes-taches-app-v1';
let tasks=[];
try{tasks=JSON.parse(localStorage.getItem(KEY))||[]}catch{tasks=[]}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(tasks))}catch{toast('Impossible d’enregistrer sur cet appareil')}
 window.Sync?.changed(tasks)};
let settings={summary:true,lastSummary:'',hideBanner:false,sort:'smart',calMode:'month'};
try{Object.assign(settings,JSON.parse(localStorage.getItem(KEY+'-settings'))||{})}catch{}
const saveSettings=()=>{try{localStorage.setItem(KEY+'-settings',JSON.stringify(settings))}catch{}};

// Idées : stockées à part (clé KEY+'-ideas'), sans échéance. Format : {id,text,notes,created}
let ideas=[];
try{ideas=JSON.parse(localStorage.getItem(KEY+'-ideas'))||[]}catch{ideas=[]}
const saveIdeas=()=>{try{localStorage.setItem(KEY+'-ideas',JSON.stringify(ideas))}catch{toast('Impossible d’enregistrer sur cet appareil')}};

let view='tasks',filter='open',list='',editId=null;
let month=today().slice(0,7), selDay=today(), weekStart=mondayOf(today());

/* ---------- répétitions ---------- */
const REPEAT={'':'','daily':'Tous les jours','weekdays':'Jours ouvrés','weekly':'Chaque semaine','monthly':'Chaque mois','yearly':'Chaque année'};
function nextDue(due,rep,day){
 const d=parse(due);
 if(rep==='daily')d.setDate(d.getDate()+1);
 else if(rep==='weekdays'){do d.setDate(d.getDate()+1);while(d.getDay()===0||d.getDay()===6)}
 else if(rep==='weekly')d.setDate(d.getDate()+7);
 else if(rep==='monthly'||rep==='yearly'){
  const want=day||d.getDate();
  const n=new Date(d.getFullYear()+(rep==='yearly'?1:0),d.getMonth()+(rep==='monthly'?1:0),1);
  n.setDate(Math.min(want,new Date(n.getFullYear(),n.getMonth()+1,0).getDate()));
  return ymd(n);
 }
 return ymd(d);
}
// Cocher / décocher une tâche. Une tâche répétée crée la suivante.
function setDone(x,done){
 const t={...x,done,doing:false,doneAt:done?Date.now():0};
 let msg='';
 if(done&&x.repeat&&!x.spawned){
  const base=x.due||today();
  let n=nextDue(base,x.repeat,x.repeatDay);
  while(n<today())n=nextDue(n,x.repeat,x.repeatDay);
  const next={...x,id:uid(),done:false,doing:false,doneAt:0,due:n,notifiedAt:0,created:Date.now(),order:maxOrder()+10,spawned:''};
  tasks.push(next);t.spawned=next.id;
  msg='Prochaine : '+fmtDue(n,x.time).toLowerCase();
 }
 if(!done&&x.spawned){
  const nx=tasks.find(y=>y.id===x.spawned);
  if(nx&&!nx.done)tasks=tasks.filter(y=>y.id!==x.spawned);
  t.spawned='';
 }
 upsert(t);
 return msg;
}
function complete(x){
 const msg=setDone(x,true);
 toast((msg?'Terminée. '+msg:'Tâche terminée'),()=>{const cur=tasks.find(y=>y.id===x.id);if(cur)setDone(cur,false)});
}

/* ---------- écriture ---------- */
const maxOrder=()=>tasks.reduce((m,x)=>Math.max(m,+x.order||0),0);
function upsert(t,fresh){
 // un rappel dont l'heure est déjà passée au moment de l'enregistrement ne sonne pas
 if(fresh&&t.due&&t.remind!==''&&t.remind!=null){const f=fireAt(t);if(f<=Date.now())t.notifiedAt=f}
 if(t.order==null)t.order=maxOrder()+10;
 const i=tasks.findIndex(x=>x.id===t.id);i<0?tasks.push(t):tasks[i]=t;save();render();
}
function remove(ids){const gone=tasks.filter(x=>ids.includes(x.id));tasks=tasks.filter(x=>!ids.includes(x.id));save();render();
 toast(gone.length>1?gone.length+' tâches supprimées':'Tâche supprimée',()=>{tasks.push(...gone);save();render()})}

/* ---------- toast ---------- */
let undoFn=null,tt;
function toast(msg,fn){undoFn=fn||null;$('tmsg').textContent=msg;$('undo').hidden=!fn;$('toast').classList.add('on');clearTimeout(tt);tt=setTimeout(()=>$('toast').classList.remove('on'),5000)}
$('undo').onclick=()=>{undoFn?.();undoFn=null;$('toast').classList.remove('on')};

/* ---------- rendu ---------- */
const isLate=x=>!x.done&&x.due&&x.due<today();
const ord=x=>x.order??x.created??0;
const sorters={
 smart:(a,b)=>a.done-b.done||(a.due||'9999').localeCompare(b.due||'9999')||(a.time||'99').localeCompare(b.time||'99')||b.prio-a.prio||ord(a)-ord(b),
 manual:(a,b)=>ord(a)-ord(b),
 prio:(a,b)=>b.prio-a.prio||(a.due||'9999').localeCompare(b.due||'9999'),
 new:(a,b)=>b.created-a.created,
 az:(a,b)=>a.title.localeCompare(b.title,'fr')
};
function dueGroup(x){
 if(!x.due)return 'Sans échéance';
 const t=today();
 if(x.due<t)return 'En retard';
 if(x.due===t)return "Aujourd'hui";
 if(x.due===addDays(t,1))return 'Demain';
 if(x.due<=addDays(t,7))return 'Cette semaine';
 return 'Plus tard';
}
const BELL='<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/></svg>';
const LOOP='<svg viewBox="0 0 24 24"><path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/></svg>';
const REMIND={'':'Aucun','0':"À l'heure de l'échéance",'15':'15 min avant','60':'1 h avant','1440':'La veille'};

function metaHtml(x,showDate=true){
 const late=isLate(x);
 return `<div class="meta">${x.prio==3&&!x.done?'<span class="h">Priorité haute</span>':''}
  ${x.doing&&!x.done?'<span class="doing">En cours</span>':''}
  ${showDate&&x.due?`<span class="${late?'r':''}">${esc(fmtDue(x.due,x.time))}</span>`:(!showDate&&x.time?`<span>${esc(x.time)}</span>`:'')}
  ${x.list?`<span>#${esc(x.list)}</span>`:''}
  ${x.repeat?`<span class="ico" aria-label="${esc(REPEAT[x.repeat])}">${LOOP}${esc(REPEAT[x.repeat])}</span>`:''}
  ${x.due&&x.remind!=null&&x.remind!==''&&!x.done?`<span class="ico" aria-label="Rappel : ${esc(REMIND[x.remind]||'')}">${BELL}${x.remind==='0'?'Rappel':esc(REMIND[x.remind]||'')}</span>`:''}</div>`;
}
function row(x,showDate=true){
 const late=isLate(x);
 return `<li class="t dr ${x.done?'done':''} ${late?'late':x.prio==3&&!x.done?'p3':''}" data-id="${esc(x.id)}" data-swipe="1">
  <span class="sw l">Demain →</span><span class="sw r">← Terminer</span>
  <div class="tin">
   <button class="chk" data-a="tog" aria-label="${x.done?'Marquer à faire':'Marquer terminée'}"><i></i></button>
   <button class="body" data-a="ed"><div class="tt">${esc(x.title)}</div>${metaHtml(x,showDate)}
    ${x.notes?`<div class="note">${esc(x.notes)}</div>`:''}
   </button>
  </div></li>`;
}

function render(){
 const t=today(),open=tasks.filter(x=>!x.done),done=tasks.length-open.length;
 const p=tasks.length?Math.round(done/tasks.length*100):0;
 $('pbar').style.width=p+'%';$('ptxt').textContent=p+' %';
 $('today').textContent=cap(new Date().toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'}));
 updateBadge();
 try{notifState()}catch{}

 const lists=[...new Set(tasks.map(x=>x.list).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
 if(list&&!lists.includes(list))list='';
 $('lists').innerHTML=lists.map(l=>`<option value="${esc(l)}">`).join('');

 if(view==='tasks')renderTasks(lists,open,done,t);
 else if(view==='cal')settings.calMode==='week'?renderWeek():renderMonth();
 else if(view==='ideas')renderIdeas();
 else renderKanban();
}

function renderTasks(lists,open,done,t){
 const st=[['open','À faire',open.length],['today',"Aujourd'hui",open.filter(x=>x.due&&x.due<=t).length],['late','En retard',open.filter(isLate).length],['done','Terminées',done]];
 $('stats').innerHTML=st.map(([k,l,n])=>`<button type="button" data-f="${k}" aria-pressed="${filter===k}" class="${k==='late'&&n?'late':''}"><b>${n}</b><span>${l}</span></button>`).join('');
 $('chips').innerHTML=[['','Toutes'],...lists.map(l=>[l,l])].map(([k,l])=>`<button type="button" data-l="${esc(k)}" aria-pressed="${list===k}">${esc(l)}</button>`).join('');
 $('chips').hidden=!lists.length;
 $('sort').value=settings.sort;
 const q=$('q').value.trim().toLowerCase();
 let r=tasks.filter(x=>(!list||x.list===list)&&(!q||(x.title+' '+(x.notes||'')+' '+(x.list||'')).toLowerCase().includes(q))&&(
  filter==='open'?!x.done:filter==='today'?!x.done&&x.due&&x.due<=t:filter==='late'?isLate(x):x.done));
 r=filter==='done'?r.sort((a,b)=>b.doneAt-a.doneAt):r.sort(sorters[settings.sort]||sorters.smart);
 const grouped=filter!=='done'&&settings.sort==='smart';
 let last=null;
 const msg={open:['Rien à faire','Tapez une tâche ci-dessus pour commencer.'],today:["Rien pour aujourd'hui",'Profitez-en !'],late:['Aucun retard','Tout est à jour.'],done:['Aucune tâche terminée','Cochez une tâche quand elle est faite.']}[filter];
 $('list').innerHTML=r.length?r.map(x=>{if(!grouped)return row(x);const g=dueGroup(x);const h=g!==last?`<li class="grp ${g==='En retard'?'r':''}">${g}</li>`:'';last=g;return h+row(x)}).join('')
  :`<li class="empty"><b>${q?'Aucun résultat':!tasks.length?'Bienvenue !':msg[0]}</b>${q?'Essayez un autre mot.':!tasks.length?'Tapez une tâche ci-dessus, par exemple « Appeler Martin demain 14h », ou ouvrez le menu ⋮ pour charger des exemples.':msg[1]}</li>`;
 $('clear').hidden=!done;
 $('hint').textContent=r.length&&filter!=='done'?'Glissez une tâche : ← demain · terminer →. Appui long pour la déplacer.':'';
}

/* ----- calendrier : mois ----- */
function byDay(){const m={};tasks.forEach(x=>{if(x.due)(m[x.due]??=[]).push(x)});return m}
function renderMonth(){
 $('monthView').hidden=false;$('weekView').hidden=true;
 const [y,m]=month.split('-').map(Number), first=new Date(y,m-1,1), t=today();
 $('mtitle').textContent=first.toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
 const start=new Date(first);start.setDate(1-((first.getDay()+6)%7));
 const bd=byDay();
 let h=['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].map(d=>`<div class="dow">${d}</div>`).join('');
 for(let i=0;i<42;i++){
  const d=new Date(start);d.setDate(start.getDate()+i);const k=ymd(d),items=bd[k]||[];
  if(i===35&&d.getMonth()!==m-1)break;
  const dots=items.slice(0,3).map(x=>`<i class="${x.done?'d':isLate(x)?'r':''}"></i>`).join('');
  h+=`<button type="button" data-d="${k}" data-drop="day" data-day="${k}" class="${d.getMonth()!==m-1?'out':''} ${k===t?'td':''} ${k===selDay?'sel':''}" aria-label="${longDate(k)}, ${items.length} tâche${items.length>1?'s':''}">${d.getDate()}<span class="dots">${dots}</span></button>`;
 }
 $('cal').innerHTML=h;
 $('dtitle').textContent=selDay===t?"Aujourd'hui":longDate(selDay);
 const items=(bd[selDay]||[]).sort(sorters.smart);
 $('dlist').innerHTML=items.length?items.map(x=>row(x,false)).join(''):'<li class="empty"><b>Journée libre</b>Aucune tâche prévue ce jour-là.</li>';
}

/* ----- calendrier : semaine ----- */
function renderWeek(){
 $('monthView').hidden=true;$('weekView').hidden=false;
 const days=[...Array(7)].map((_,i)=>addDays(weekStart,i)),t=today(),bd=byDay();
 const a=parse(days[0]),b=parse(days[6]);
 $('mtitle').textContent=a.getMonth()===b.getMonth()
  ?`${a.getDate()} – ${b.toLocaleDateString('fr-FR',{day:'numeric',month:'short'})}`
  :`${a.toLocaleDateString('fr-FR',{day:'numeric',month:'short'})} – ${b.toLocaleDateString('fr-FR',{day:'numeric',month:'short'})}`;
 let h0=8,h1=20;
 days.forEach(d=>(bd[d]||[]).forEach(x=>{if(x.time){const h=+x.time.slice(0,2);h0=Math.min(h0,h);h1=Math.max(h1,h)}}));
 const hours=[];for(let h=h0;h<=h1;h++)hours.push(h);
 const card=x=>`<div class="wt dr ${x.done?'done':''} ${isLate(x)?'late':x.prio==3&&!x.done?'p3':''}" data-id="${esc(x.id)}" tabindex="0" role="button">${x.time?`<b>${esc(x.time)}</b> `:''}${esc(x.title)}</div>`;
 let g=`<div class="wh corner"></div>`+days.map(d=>{const dt=parse(d);return `<div class="wh ${d===t?'td':''}" data-dayhead="${d}">${dt.toLocaleDateString('fr-FR',{weekday:'short'}).replace('.','')}<b>${dt.getDate()}</b></div>`}).join('');
 g+=`<div class="wl">Journée</div>`+days.map(d=>`<div class="wc allday ${d===t?'td':''}" data-drop="day" data-day="${d}" data-time="">${(bd[d]||[]).filter(x=>!x.time).sort(sorters.smart).map(card).join('')}</div>`).join('');
 for(const h of hours){
  g+=`<div class="wl">${pad(h)}:00</div>`+days.map(d=>`<div class="wc ${d===t?'td':''}" data-drop="day" data-day="${d}" data-time="${pad(h)}:00">${(bd[d]||[]).filter(x=>x.time&&+x.time.slice(0,2)===h).sort(sorters.smart).map(card).join('')}</div>`).join('');
 }
 $('week').innerHTML=g;
 // sur téléphone, amener le jour courant en vue
 const th=$('week').querySelector(`[data-dayhead="${t}"]`);
 const wk=$('week');
 if(th&&wk.scrollWidth>wk.clientWidth){wk.scrollLeft=0;wk.scrollLeft=Math.max(0,th.getBoundingClientRect().left-wk.getBoundingClientRect().left-52)}
}

/* ----- Kanban ----- */
const COLS=[['todo','À faire'],['doing','En cours'],['done','Fait']];
const statusOf=x=>x.done?'done':x.doing?'doing':'todo';
function renderKanban(){
 $('kanban').innerHTML=COLS.map(([k,l])=>{
  let items=tasks.filter(x=>statusOf(x)===k&&(!list||x.list===list));
  items=k==='done'?items.sort((a,b)=>b.doneAt-a.doneAt).slice(0,30):items.sort(sorters.manual);
  return `<section class="col" data-drop="status" data-status="${k}">
   <h3>${l}<span>${items.length}</span></h3>
   <ul class="cards" data-col="${k}">${items.map(x=>`<li class="kc dr ${x.done?'done':''} ${isLate(x)?'late':x.prio==3&&!x.done?'p3':''}" data-id="${esc(x.id)}" tabindex="0" role="button"><div class="tt">${esc(x.title)}</div>${metaHtml(x)}</li>`).join('')||'<li class="kempty">Déposez une tâche ici</li>'}</ul>
  </section>`}).join('');
}

/* ---------- idées ---------- */
function renderIdeas(){
 const arr=[...ideas].sort((a,b)=>b.created-a.created);
 $('ideas').innerHTML=arr.length?arr.map(x=>`<li><button class="idea" data-i="${esc(x.id)}"><div class="tt">${esc(x.text)}</div>
  ${x.notes?`<div class="note">${esc(x.notes)}</div>`:''}<div class="meta">${new Date(x.created).toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'})}</div></button></li>`).join('')
  :'<li class="empty"><b>Aucune idée pour l’instant</b>Notez-la ci-dessus : elle restera ici, sans date, jusqu’à ce que vous en fassiez une tâche.</li>';
}
function addIdea(text,source){
 text=String(text||'').trim().slice(0,300);if(!text)return false;
 const x={id:uid(),text,notes:'',created:Date.now()};
 ideas.push(x);saveIdeas();render();
 toast((source||'Idée ajoutée')+' : '+text,()=>{ideas=ideas.filter(i=>i.id!==x.id);saveIdeas();render()});
 return true;
}
const isheet=$('isheet');let ideaId=null,ideaToTask=null;
function openIdea(x){
 ideaId=x?.id||null;
 $('ititle').textContent=x?'Modifier l’idée':'Nouvelle idée';
 $('i-ok').textContent=x?'Enregistrer':'Ajouter';
 $('i-del').hidden=$('i-task').hidden=!x;
 $('i-text').value=x?.text||'';$('i-notes').value=x?.notes||'';
 isheet.showModal();
 if(!x)setTimeout(()=>$('i-text').focus(),50);
}
$('ideas').onclick=e=>{const b=e.target.closest('[data-i]');if(b)openIdea(ideas.find(x=>x.id===b.dataset.i))};
$('i-cancel').onclick=()=>isheet.close();
isheet.addEventListener('click',e=>{if(e.target===isheet)isheet.close()});
$('iform').addEventListener('submit',e=>{
 e.preventDefault();
 const text=$('i-text').value.trim();if(!text)return;
 const notes=$('i-notes').value.trim(),old=ideas.find(x=>x.id===ideaId);
 if(old)Object.assign(old,{text,notes});else ideas.push({id:uid(),text,notes,created:Date.now()});
 saveIdeas();isheet.close();render();
 if(!old)toast('Idée ajoutée');
});
$('i-del').onclick=()=>{
 const i=ideas.findIndex(x=>x.id===ideaId);if(i<0)return;
 const [x]=ideas.splice(i,1);saveIdeas();isheet.close();render();
 toast('Idée supprimée',()=>{ideas.push(x);saveIdeas();render()});
};
$('i-task').onclick=()=>{
 const x=ideas.find(i=>i.id===ideaId);if(!x)return;
 isheet.close();openSheet(null,'');
 $('f-title').value=x.text.slice(0,200);$('f-notes').value=x.notes||'';
 $('ftitle').textContent='Transformer en tâche';
 ideaToTask=x.id;
};

/* ---------- navigation ---------- */
let lastView='tasks';
$('ideasBtn').onclick=()=>show('ideas');
$('backBtn').onclick=()=>show(lastView);
const TITLES={tasks:'Mes tâches',cal:'Calendrier',kanban:'Kanban',ideas:'Idées'};
function show(v){
 if(v!=='ideas')lastView=v;
 view=v;
 document.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===v));
 for(const k in TITLES)$('v-'+k).hidden=k!==v;
 $('htitle').textContent=TITLES[v];
 document.body.dataset.view=v;
 $('qin').placeholder=PH();
 try{localStorage.setItem(KEY+'-view',v)}catch{}
 render();scrollTo(0,0);
}
document.querySelector('.tabs').onclick=e=>{const b=e.target.closest('button');if(b)show(b.dataset.v)};
$('stats').onclick=e=>{const b=e.target.closest('button');if(b){filter=b.dataset.f;render()}};
$('chips').onclick=e=>{const b=e.target.closest('button');if(b){list=b.dataset.l;render()}};
$('q').oninput=render;
$('sort').onchange=e=>{settings.sort=e.target.value;if(settings.sort==='manual')initOrder();saveSettings();render()};

document.querySelector('.seg').onclick=e=>{const b=e.target.closest('button');if(!b)return;settings.calMode=b.dataset.cm;saveSettings();
 document.querySelectorAll('.seg button').forEach(x=>x.setAttribute('aria-pressed',x===b));
 if(b.dataset.cm==='week')weekStart=mondayOf(selDay);render()};
const shift=n=>{
 if(settings.calMode==='week'){weekStart=addDays(weekStart,7*n);return render()}
 const [y,m]=month.split('-').map(Number);const d=new Date(y,m-1+n,1);month=ymd(d).slice(0,7);render();
};
$('prevM').onclick=()=>shift(-1);$('nextM').onclick=()=>shift(1);
$('goToday').onclick=()=>{selDay=today();month=selDay.slice(0,7);weekStart=mondayOf(selDay);render()};
$('cal').addEventListener('click',e=>{if(Date.now()<suppressUntil)return;const b=e.target.closest('button[data-d]');if(!b)return;selDay=b.dataset.d;if(selDay.slice(0,7)!==month)month=selDay.slice(0,7);render()});
let sx=null;$('cal').addEventListener('touchstart',e=>sx=drag?null:e.touches[0].clientX,{passive:true});
$('cal').addEventListener('touchend',e=>{if(sx==null||drag)return;const dx=e.changedTouches[0].clientX-sx;if(Math.abs(dx)>60)shift(dx<0?1:-1);sx=null});

function onItemClick(e){
 if(Date.now()<suppressUntil)return;
 const el=e.target.closest('[data-id]');if(!el)return;
 const x=tasks.find(t=>t.id===el.dataset.id);if(!x)return;
 if(e.target.closest('[data-a="tog"]')){x.done?setDone(x,false):complete(x);return}
 openSheet(x);
}
['list','dlist','week','kanban'].forEach(id=>$(id).addEventListener('click',onItemClick));
['week','kanban'].forEach(id=>$(id).addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.dataset.id)onItemClick(e)}));

/* ---------- saisie rapide ---------- */
function preview(){
 const v=$('qin').value.trim();
 if(!v||view==='ideas'){$('qprev').innerHTML='';return}
 const r=window.parseQuick(v);
 const bits=[];
 if(r.due)bits.push(fmtDue(r.due,r.time));
 if(r.repeat)bits.push(REPEAT[r.repeat]);
 if(r.list)bits.push('#'+r.list);
 if(r.prio===3)bits.push('Priorité haute');
 $('qprev').innerHTML=bits.length?`<span class="lbl">${esc(r.title||'…')}</span>`+bits.map(b=>`<span class="chip">${esc(b)}</span>`).join(''):'';
}
const PH=()=>view==='ideas'?'Notez une idée…':'Ex. : Appeler Martin demain 14h #Clients !';
function quickAdd(text,source){
 if(view==='ideas'&&(!source||source==='Ajoutée en dictée'))return addIdea(text,source&&'Idée ajoutée en dictée');
 const r=window.parseQuick(text);
 if(!r.title)return false;
 const t={id:uid(),title:r.title,notes:'',done:false,doing:false,prio:r.prio||2,
  due:r.due||(view==='cal'&&settings.calMode==='month'?selDay:''),time:r.time,list:r.list||list||'',
  created:Date.now(),doneAt:0,remind:'0',repeat:r.repeat,repeatDay:r.repeatDay||0,notifiedAt:0};
 if(!t.due)t.remind='';
 upsert(t,true);
 toast((source||'Ajoutée')+' : '+t.title+(t.due?' · '+fmtDue(t.due,t.time).toLowerCase():''),()=>{tasks=tasks.filter(x=>x.id!==t.id);save();render()});
 return true;
}
$('qin').addEventListener('input',preview);
$('quick').addEventListener('submit',e=>{e.preventDefault();if(quickAdd($('qin').value)){$('qin').value='';preview()}});

/* ---------- dictée vocale ---------- */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
let rec=null;
if(SR){
 $('mic').hidden=false;
 $('mic').onclick=()=>{
  if(rec){rec.stop();return}
  try{
   rec=new SR();rec.lang='fr-FR';rec.interimResults=true;rec.maxAlternatives=1;
   let finalText='';
   rec.onresult=e=>{let s='';for(const r of e.results){s+=r[0].transcript;if(r.isFinal)finalText=s}$('qin').value=s;preview()};
   rec.onerror=e=>{toast(e.error==='not-allowed'||e.error==='service-not-allowed'?'Micro refusé : autorisez-le dans les réglages du téléphone':'Je n’ai pas compris, réessayez')};
   rec.onend=()=>{$('mic').classList.remove('on');rec=null;$('qin').placeholder=PH();
    const v=(finalText||$('qin').value).trim();if(v&&quickAdd(v,'Ajoutée en dictée')){$('qin').value='';preview()}};
   $('mic').classList.add('on');$('qin').value='';$('qin').placeholder=view==='ideas'?'Parlez… dites votre idée':'Parlez… ex. « Appeler Martin demain à 14 h »';
   rec.start();
  }catch{rec=null;$('mic').classList.remove('on');toast('Dictée indisponible : utilisez le micro du clavier')}
 };
}

/* ---------- fiche tâche ---------- */
const sheet=$('sheet');
function openSheet(x,day){
 editId=x?.id||null;ideaToTask=null;
 $('ftitle').textContent=x?'Modifier la tâche':'Nouvelle tâche';
 $('f-ok').textContent=x?'Enregistrer':'Ajouter';
 $('f-del').hidden=!x;
 $('f-title').value=x?.title||'';$('f-notes').value=x?.notes||'';
 $('f-due').value=x?x.due||'':day||'';$('f-time').value=x?.time||'';
 $('f-prio').value=x?.prio||2;$('f-list').value=x?.list||(list||'');
 $('f-status').value=x?statusOf(x):'todo';
 $('f-repeat').value=x?.repeat||'';
 $('f-remind').value=x?(x.remind??''):'0';
 syncRemind();
 sheet.showModal();
 if(!x)setTimeout(()=>$('f-title').focus(),50);
}
$('fab').onclick=()=>view==='ideas'?openIdea(null):openSheet(null,view==='cal'&&settings.calMode==='month'?selDay:'');
$('f-cancel').onclick=()=>sheet.close();
$('f-del').onclick=()=>{const id=editId;sheet.close();remove([id])};
sheet.addEventListener('click',e=>{if(e.target===sheet)sheet.close()});
$('form').addEventListener('submit',e=>{
 e.preventDefault();
 const title=$('f-title').value.trim();if(!title)return;
 const old=tasks.find(x=>x.id===editId);
 const due=$('f-due').value||'',rep=$('f-repeat').value,st=$('f-status').value;
 const t={...(old||{id:uid(),done:false,created:Date.now(),doneAt:0}),
  title,notes:$('f-notes').value.trim(),due,time:$('f-time').value||'',prio:+$('f-prio').value,list:$('f-list').value.trim(),remind:$('f-remind').value,
  repeat:rep,repeatDay:rep==='monthly'&&due?parse(due).getDate():(old?.repeatDay||0),doing:st==='doing'};
 if(old&&(old.due!==t.due||old.time!==t.time||old.remind!==t.remind))t.notifiedAt=0;
 sheet.close();
 const wasDone=!!old?.done;
 if(st==='done'&&!wasDone){upsert({...t,done:false},true);complete(tasks.find(x=>x.id===t.id))}
 else if(st!=='done'&&wasDone){upsert(t,true);setDone(tasks.find(x=>x.id===t.id),false)}
 else upsert(t,true);
 if(!old&&ideaToTask){
  const i=ideas.findIndex(x=>x.id===ideaToTask),[idea]=i<0?[]:ideas.splice(i,1);ideaToTask=null;saveIdeas();render();
  toast('Idée transformée en tâche',()=>{tasks=tasks.filter(x=>x.id!==t.id);save();if(idea)ideas.push(idea);saveIdeas();render()});
 }
 else if(!old&&st!=='done')toast('Tâche ajoutée');
});

/* ---------- gestes : glisser pour reporter/terminer, appui long pour déplacer ---------- */
let drag=null,gest=null,suppressUntil=0;
const ghost=$('ghost');
document.addEventListener('pointerdown',e=>{
 const el=e.target.closest('.dr');
 if(!el||e.button>0||e.target.closest('input,select,textarea'))return;
 gest={el,id:el.dataset.id,x0:e.clientX,y0:e.clientY,pid:e.pointerId,type:e.pointerType,mode:null,swipe:el.dataset.swipe==='1'};
 gest.timer=setTimeout(()=>{if(gest&&!gest.mode)startDrag(gest.x0,gest.y0)},e.pointerType==='mouse'?250:380);
});
document.addEventListener('pointermove',e=>{
 if(!gest||e.pointerId!==gest.pid)return;
 const dx=e.clientX-gest.x0,dy=e.clientY-gest.y0;
 if(gest.mode==='drag')return moveDrag(e.clientX,e.clientY);
 if(gest.mode==='swipe'){
  const w=Math.max(-160,Math.min(160,dx));
  gest.inner.style.transform=`translateX(${w}px)`;
  gest.el.classList.toggle('go',Math.abs(dx)>90);
  gest.el.classList.toggle('sl',dx<0);gest.el.classList.toggle('sr',dx>0);
  return;
 }
 if(gest.type==='mouse'&&Math.hypot(dx,dy)>6){clearTimeout(gest.timer);return startDrag(e.clientX,e.clientY)}
 if(Math.abs(dy)>10&&Math.abs(dy)>Math.abs(dx)){clearTimeout(gest.timer);gest=null;return}// défilement
 if(gest.swipe&&Math.abs(dx)>12&&Math.abs(dx)>Math.abs(dy)*1.5){
  clearTimeout(gest.timer);gest.mode='swipe';gest.inner=gest.el.querySelector('.tin');gest.el.classList.add('swiping');
  try{gest.el.setPointerCapture(e.pointerId)}catch{}
 }
});
function endSwipe(g,dx){
 suppressUntil=Date.now()+350;
 g.el.classList.remove('swiping','go','sl','sr');g.inner.style.transform='';
 const x=tasks.find(t=>t.id===g.id);
 if(x&&dx<-90){
  const prev={...x};
  const base=x.due&&x.due>today()?x.due:today();
  const n=addDays(base,1);
  upsert({...x,due:n,notifiedAt:0});
  toast('Reportée à '+fmtDue(n).toLowerCase(),()=>upsert(prev));
 }else if(x&&dx>90&&!x.done)complete(x);
}
document.addEventListener('pointerup',e=>{
 if(!gest||e.pointerId!==gest.pid)return;
 clearTimeout(gest.timer);
 const g=gest;gest=null;
 if(g.mode==='swipe')endSwipe(g,e.clientX-g.x0);
 else if(g.mode==='drag')endDrag();
});
document.addEventListener('pointercancel',e=>{
 if(!gest||e.pointerId!==gest.pid)return;
 clearTimeout(gest.timer);const g=gest;gest=null;
 if(g.mode==='swipe')endSwipe(g,0);else if(g.mode==='drag')endDrag();
});
// pendant un déplacement, empêcher la page de défiler sous le doigt
document.addEventListener('touchmove',e=>{if(drag||gest?.mode==='swipe')e.preventDefault()},{passive:false});
document.addEventListener('contextmenu',e=>{if(e.target.closest('.dr'))e.preventDefault()});

function startDrag(x,y){
 if(!gest)return;
 const el=gest.el,r=el.getBoundingClientRect();
 gest.mode='drag';
 drag={id:gest.id,el,dx:x-r.left,dy:y-r.top,over:null,before:true,px:x,py:y,x0:x,y0:y,moved:false};
 try{navigator.vibrate?.(12)}catch{}
 ghost.innerHTML='';const c=el.cloneNode(true);c.style.width=r.width+'px';ghost.append(c);
 ghost.style.display='block';
 el.classList.add('dragging');document.body.classList.add('is-dragging');
 try{el.setPointerCapture(gest.pid)}catch{}
 moveDrag(x,y);
 requestAnimationFrame(autoScroll);
}
function moveDrag(x,y){
 if(!drag)return;
 drag.px=x;drag.py=y;
 ghost.style.transform=`translate(${x-drag.dx}px,${y-drag.dy}px) rotate(1.5deg)`;
 const under=document.elementFromPoint(x,y);
 document.querySelectorAll('.over,.ins-before,.ins-after').forEach(n=>n.classList.remove('over','ins-before','ins-after'));
 let tgt=null;
 let item=under?.closest('.dr');
 // entre deux tâches ou sur un titre de groupe : prendre la tâche la plus proche
 const box=under?.closest('#list,.cards');
 if(box&&(!item||item.dataset.id===drag.id)&&(box.id!=='list'||drag.el.closest('#list'))){
  let best=null,bd=1e9;
  box.querySelectorAll('.dr').forEach(n=>{if(n.dataset.id===drag.id)return;const r=n.getBoundingClientRect();const dd=Math.abs(y-(r.top+r.height/2));if(dd<bd){bd=dd;best=n}});
  if(best)item=best;
 }
 // réordonner : dans la liste principale, ou entre cartes du Kanban
 const reorderable=item&&item.dataset.id!==drag.id&&(item.closest('#list')&&drag.el.closest('#list')||item.closest('.cards'));
 if(reorderable){
  const r=item.getBoundingClientRect();drag.before=y<r.top+r.height/2;
  item.classList.add(drag.before?'ins-before':'ins-after');tgt={kind:'item',el:item};
 }else{
  const d=under?.closest('[data-drop]');
  if(d){d.classList.add('over');tgt={kind:d.dataset.drop,el:d}}
 }
 drag.over=tgt;
}
function autoScroll(){
 if(!drag)return;
 const y=drag.py,h=innerHeight;
 // ne défiler qu'une fois que le doigt a vraiment bougé, et seulement tout près des bords
 if(!drag.moved&&Math.hypot(drag.px-drag.x0,drag.py-drag.y0)>30)drag.moved=true;
 const edge=drag.moved&&(y<90||y>h-110);
 if(drag.moved){if(y<90)scrollBy(0,-8);else if(y>h-110)scrollBy(0,8)}
 const box=document.elementFromPoint(drag.px,drag.py)?.closest('.week,.kanban');
 if(box&&drag.moved){const r=box.getBoundingClientRect();
  if(drag.px<r.left+44)box.scrollLeft-=10;else if(drag.px>r.right-44)box.scrollLeft+=10;
  if(box.classList.contains('week')){if(drag.py<r.top+50)box.scrollTop-=10;else if(drag.py>r.bottom-40)box.scrollTop+=10}}
 if((box&&drag.moved)||edge)moveDrag(drag.px,drag.py);
 requestAnimationFrame(autoScroll);
}
function endDrag(){
 const d=drag;drag=null;
 ghost.style.display='none';ghost.innerHTML='';
 document.body.classList.remove('is-dragging');
 document.querySelectorAll('.over,.ins-before,.ins-after,.dragging').forEach(n=>n.classList.remove('over','ins-before','ins-after','dragging'));
 suppressUntil=Date.now()+400;
 if(!d?.over)return;
 const x=tasks.find(t=>t.id===d.id);if(!x)return;
 const o=d.over;
 if(o.kind==='item'){
  const container=o.el.parentElement;
  const col=container.dataset.col;
  const ids=[...container.querySelectorAll('[data-id]')].map(n=>n.dataset.id).filter(i=>i!==d.id);
  ids.splice(ids.indexOf(o.el.dataset.id)+(d.before?0:1),0,d.id);
  if(col&&statusOf(x)!==col)applyStatus(x,col);
  reorder(ids);
  if(view==='tasks'&&settings.sort!=='manual'){settings.sort='manual';saveSettings();toast('Tri : mon ordre')}
  save();render();
  return;
 }
 if(o.kind==='day'){
  const day=o.el.dataset.day,time=o.el.dataset.time;
  const prev={...x};
  const t={...x,due:day,notifiedAt:0};
  if(time!==undefined)t.time=time===''?'':(x.time&&x.time.slice(0,2)===time.slice(0,2)?x.time:time);
  if(t.repeat==='monthly')t.repeatDay=parse(day).getDate();
  if(t.due===x.due&&t.time===x.time)return;
  upsert(t);
  toast('Déplacée : '+fmtDue(t.due,t.time).toLowerCase(),()=>upsert(prev));
  return;
 }
 if(o.kind==='status'&&statusOf(x)!==o.el.dataset.status)applyStatus(x,o.el.dataset.status);
}
function applyStatus(x,st){
 if(st==='done'){if(!x.done)complete(x)}
 else if(x.done){setDone(x,false);if(st==='doing')upsert({...tasks.find(y=>y.id===x.id),doing:true})}
 else upsert({...x,doing:st==='doing'});
}
// L'ordre manuel : chaque tâche a une « place » (order). Réordonner redistribue
// les places des tâches affichées, sans toucher à celles qui sont masquées.
function initOrder(){
 if(tasks.every(x=>x.order!=null)&&new Set(tasks.map(x=>x.order)).size===tasks.length)return;
 [...tasks].sort(sorters.smart).forEach((x,i)=>x.order=(i+1)*10);save();
}
function reorder(ids){
 initOrder();
 const items=ids.map(i=>tasks.find(x=>x.id===i)).filter(Boolean);
 const slots=items.map(x=>x.order).sort((a,b)=>a-b);
 items.forEach((x,i)=>x.order=slots[i]);
}

/* ---------- menu ---------- */
const menu=$('menu');
$('menuBtn').onclick=()=>{notifState();menu.showModal()};
$('menuClose').onclick=()=>menu.close();
menu.addEventListener('click',e=>{if(e.target===menu)menu.close()});
$('export').onclick=()=>{
 const blob=new Blob([JSON.stringify({app:'mes-taches',version:1,exported:new Date().toISOString(),tasks,ideas},null,2)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='mes-taches-'+today()+'.json';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
};
const clean=x=>({id:String(x.id||uid()),title:String(x.title).slice(0,200),notes:String(x.notes||'').slice(0,2000),done:!!x.done,doing:!!x.doing,
 prio:[1,2,3].includes(+x.prio)?+x.prio:2,due:/^\d{4}-\d{2}-\d{2}$/.test(x.due)?x.due:'',time:/^\d{2}:\d{2}$/.test(x.time)?x.time:'',
 list:String(x.list||'').slice(0,40),created:+x.created||Date.now(),doneAt:+x.doneAt||0,
 remind:x.remind in REMIND?String(x.remind):'',notifiedAt:+x.notifiedAt||0,
 repeat:x.repeat in REPEAT?x.repeat:'',repeatDay:+x.repeatDay||0,order:x.order==null?undefined:+x.order,spawned:String(x.spawned||'')});
$('import').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;
 try{
  const d=JSON.parse(await f.text()),arr=Array.isArray(d)?d:d.tasks;
  if(!Array.isArray(arr))throw 0;
  const c=arr.filter(x=>x&&typeof x.title==='string').map(clean);
  const ids=new Set(c.map(x=>x.id));tasks=[...tasks.filter(x=>!ids.has(x.id)),...c];save();
  const ci=(Array.isArray(d.ideas)?d.ideas:[]).filter(x=>x&&typeof x.text==='string'&&x.text.trim())
   .map(x=>({id:String(x.id||uid()),text:x.text.slice(0,300),notes:String(x.notes||'').slice(0,2000),created:+x.created||Date.now()}));
  const iids=new Set(ci.map(x=>x.id));ideas=[...ideas.filter(x=>!iids.has(x.id)),...ci];saveIdeas();render();
  menu.close();toast(c.length+' tâche'+(c.length>1?'s':'')+' importée'+(c.length>1?'s':'')+(ci.length?' · '+ci.length+' idée'+(ci.length>1?'s':''):''));
 }catch{toast('Fichier de sauvegarde illisible')}
 e.target.value='';
};
$('demo').onclick=()=>{
 const t=today(),wd=parse(t).getDay();
 const day15=(()=>{const d=parse(t);if(d.getDate()>15)d.setMonth(d.getMonth()+1);d.setDate(15);return ymd(d)})();
 [['Préparer le dossier de clôture annuelle',3,t,'10:00','Clients','Vérifier les justificatifs manquants','',true],
  ['Relancer le client pour les relevés bancaires',2,addDays(t,-1),'','Clients','','',false],
  ['Réunion d’équipe hebdomadaire',2,addDays(t,(8-wd)%7||7),'09:30','Équipe','Salle 2','weekly',false],
  ['Déclaration de TVA mensuelle',3,day15,'','Fiscal','','monthly',false],
  ['Mettre à jour le tableau de suivi',1,addDays(t,2),'14:00','Équipe','','',false],
  ['Faire les courses',1,addDays(t,1),'18:30','Perso','','',false]]
 .forEach(([title,prio,due,time,l,notes,repeat,doing],i)=>tasks.push({id:uid(),title,notes,done:false,doing,prio,due,time,list:l,created:Date.now()+i,doneAt:0,remind:'0',repeat,repeatDay:repeat==='monthly'?15:0,order:maxOrder()+10}));
 tasks.forEach(x=>{if(x.due&&x.remind==='0'&&!x.notifiedAt){const f=fireAt(x);if(f<=Date.now())x.notifiedAt=f}});
 save();menu.close();render();toast('Exemples ajoutés');
};

/* ---------- rappels et notifications ---------- */
// Pas de serveur : les rappels sont vérifiés par l'app quand elle est ouverte ou en arrière-plan récent.
// Pour des alertes garanties même app fermée, l'export .ics met les échéances dans le calendrier du téléphone.
function syncRemind(){$('f-remind').disabled=!$('f-due').value}
$('f-due').addEventListener('input',syncRemind);
const dueAt=x=>{const d=parse(x.due);const [h,m]=(x.time||'09:00').split(':').map(Number);d.setHours(h,m,0,0);return d.getTime()};
function fireAt(x){return dueAt(x)-(+x.remind)*60000}
const canNotify=()=>'Notification' in window&&Notification.permission==='granted';
async function notify(title,body,tag){
 if(canNotify()){
  try{const reg=await navigator.serviceWorker?.getRegistration();
   if(reg){await reg.showNotification(title,{body,tag,icon:'icons/icon-192.png',badge:'icons/icon-192.png',data:{tag}});return}
   new Notification(title,{body,tag,icon:'icons/icon-192.png'});return}catch{}
 }
 if(!document.hidden)toast(title+' — '+body);
}
function checkReminders(){
 const now=Date.now();let changed=false;
 // avec un compte et les notifications push, c'est le serveur qui envoie les rappels
 if(window.Sync?.pushOn)return dailySummary();
 for(const x of tasks){
  if(x.done||!x.due||x.remind==null||x.remind==='')continue;
  const f=fireAt(x);
  if(f<=now&&now-f<12*3600e3&&x.notifiedAt!==f){
   x.notifiedAt=f;changed=true;
   notify('⏰ '+x.title,(dueAt(x)<now-10*60000?'Échéance dépassée : ':+x.remind===0?'C’est maintenant : ':'Échéance : ')+fmtDue(x.due,x.time),x.id);
  }
 }
 if(changed)save();
 dailySummary();
}
function dailySummary(){
 if(!settings.summary||!canNotify())return;
 const t=today(),h=new Date().getHours();
 if(settings.lastSummary===t||h<7)return;
 const open=tasks.filter(x=>!x.done),td=open.filter(x=>x.due===t).length,late=open.filter(isLate).length;
 settings.lastSummary=t;saveSettings();
 if(!td&&!late)return;
 notify('Votre journée',[td&&`${td} tâche${td>1?'s':''} aujourd'hui`,late&&`${late} en retard`].filter(Boolean).join(' · '),'resume');
}
function updateBadge(){
 const n=tasks.filter(x=>!x.done&&x.due&&x.due<=today()).length;
 try{n?navigator.setAppBadge?.(n):navigator.clearAppBadge?.()}catch{}
}
const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
function notifState(){
 const ok='Notification' in window;
 const st=!ok?'na':Notification.permission;
 $('notifBtn').textContent=st==='granted'?'Notifications activées':'Activer les notifications';
 $('notifBtn').disabled=st==='granted'||st==='na';
 $('notifInfo').textContent=st==='granted'?'Vous recevrez un rappel pour les tâches qui en ont un.'
  :st==='denied'?'Les notifications sont bloquées. Réactivez-les dans les réglages du téléphone, rubrique Notifications.'
  :st==='na'?(ios&&!standalone?'Sur iPhone, installez d’abord l’app sur l’écran d’accueil (iOS 16.4 ou plus), puis ouvrez-la depuis l’icône.':'Ce navigateur ne gère pas les notifications.')
  :'Autorisez les notifications pour recevoir vos rappels d’échéance.';
 $('summary').checked=settings.summary;
 $('nbanner').hidden=settings.hideBanner||st==='granted'||st==='denied'||!tasks.some(x=>!x.done&&x.due);
}
async function askNotif(){
 if(!('Notification' in window))return notifState();
 try{await Notification.requestPermission()}catch{}
 notifState();
 if(canNotify()){toast('Notifications activées');checkReminders();window.Sync?.registerPush()}
}
$('notifBtn').onclick=askNotif;
$('nYes').onclick=askNotif;
$('nNo').onclick=()=>{settings.hideBanner=true;saveSettings();notifState()};
$('summary').onchange=e=>{settings.summary=e.target.checked;saveSettings()};
navigator.serviceWorker?.addEventListener('message',e=>{const x=tasks.find(t=>t.id===e.data?.open);if(x)openSheet(x)});

/* ---------- export vers le calendrier du téléphone (.ics) ---------- */
const icsEsc=s=>String(s||'').replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\r?\n/g,'\\n');
const icsDate=(s,time)=>s.replace(/-/g,'')+(time?'T'+time.replace(':','')+'00':'');
const RRULE={daily:'FREQ=DAILY',weekdays:'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',weekly:'FREQ=WEEKLY',monthly:'FREQ=MONTHLY',yearly:'FREQ=YEARLY'};
function icsEvent(x){
 const allDay=!x.time;
 const L=['BEGIN:VEVENT','UID:'+x.id+'@mes-taches','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z',
  allDay?'DTSTART;VALUE=DATE:'+icsDate(x.due):'DTSTART:'+icsDate(x.due,x.time),
  allDay?'DTEND;VALUE=DATE:'+icsDate(addDays(x.due,1)):'DURATION:PT30M',
  'SUMMARY:'+icsEsc(x.title)];
 if(x.repeat&&RRULE[x.repeat])L.push('RRULE:'+RRULE[x.repeat]);
 if(x.notes)L.push('DESCRIPTION:'+icsEsc(x.notes));
 if(x.remind!=null&&x.remind!==''){
  // journée entière : rappel calculé à partir de 9 h le jour J
  const min=allDay?9*60-(+x.remind):-(+x.remind);
  L.push('BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+icsEsc(x.title),'TRIGGER:'+(min<0?'-':'')+'PT'+Math.abs(min)+'M','END:VALARM');
 }
 L.push('END:VEVENT');return L;
}
function downloadIcs(items,name){
 if(!items.length)return toast('Aucune tâche avec une date à exporter');
 const txt=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Mes taches//FR','CALSCALE:GREGORIAN',...items.flatMap(icsEvent),'END:VCALENDAR'].join('\r\n');
 const file=new File([txt],name,{type:'text/calendar'});
 const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
 toast('Ouvrez le fichier pour l’ajouter à votre calendrier');
}
$('f-ics').onclick=()=>{
 const due=$('f-due').value;if(!due)return toast('Choisissez d’abord une date');
 const old=tasks.find(x=>x.id===editId)||{id:uid()};
 downloadIcs([{...old,title:$('f-title').value.trim()||'Tâche',notes:$('f-notes').value.trim(),due,time:$('f-time').value,remind:$('f-remind').value,repeat:$('f-repeat').value}],'tache.ics');
};
// une tâche répétée n'est exportée qu'une fois (le calendrier gère la répétition)
$('icsAll').onclick=()=>downloadIcs(tasks.filter(x=>!x.done&&x.due&&x.due>=today()),'mes-echeances.ics');

/* ---------- installation ---------- */
let deferred=null;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;$('install').hidden=false});
$('install').onclick=async()=>{if(!deferred)return;deferred.prompt();await deferred.userChoice;deferred=null;$('install').hidden=true;menu.close()};
$('howto').textContent=standalone?'L’application est installée sur cet appareil.':ios?'Pour installer sur iPhone : dans Safari, touchez Partager puis « Sur l’écran d’accueil ».':'Pour installer : dans le menu du navigateur, choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ».';
if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('sw.js').catch(()=>{});

/* ---------- mises à jour automatiques ---------- */
// __VERSION__ est remplacé à chaque mise en ligne par l'action GitHub (.github/workflows/deploy.yml).
const APP_VERSION='__VERSION__';
const dev=APP_VERSION.startsWith('__');
$('ver').textContent='Version '+(dev?'de développement':APP_VERSION);
let pending=null;
async function checkUpdate(){
 if(dev||!navigator.onLine)return;
 try{
  const r=await fetch('version.json?t='+Date.now(),{cache:'no-store'});
  if(!r.ok)return;
  const d=await r.json();
  if(d.version&&d.version!==APP_VERSION){pending=d;applyUpdate()}
 }catch{}
}
async function applyUpdate(){
 // on n'interrompt pas une saisie en cours : on réessaie quand la fiche est fermée
 if(!pending||sheet.open||menu.open||drag||$('qin').value)return;
 try{sessionStorage.setItem(KEY+'-updated',JSON.stringify(pending))}catch{}
 try{const reg=await navigator.serviceWorker?.getRegistration();await reg?.update()}catch{}
 location.reload();
}
sheet.addEventListener('close',()=>setTimeout(applyUpdate,300));
menu.addEventListener('close',()=>setTimeout(applyUpdate,300));
setTimeout(checkUpdate,1500);
setInterval(checkUpdate,30*60*1000);
try{
 const u=JSON.parse(sessionStorage.getItem(KEY+'-updated'));
 if(u){sessionStorage.removeItem(KEY+'-updated');
  setTimeout(()=>toast('Application mise à jour'+(u.notes?.length?' : '+u.notes[0]:'')),600)}
}catch{}

/* rafraîchir à minuit / au retour sur l'app */
document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();checkUpdate();checkReminders()}});
setInterval(checkReminders,30000);

/* ---------- interface pour sync.js ---------- */
window.App={
 tasks:()=>tasks,
 replace(arr){tasks=arr;try{localStorage.setItem(KEY,JSON.stringify(tasks))}catch{}render()},
 busy:()=>!!drag||gest?.mode==='swipe',
 fireAt,
 reminderText:x=>'Échéance : '+longDate(x.due)+(x.time?' à '+x.time:''),
 quickAdd:(t,s)=>quickAdd(t,s),
 toast
};

/* ---------- démarrage ---------- */
document.querySelectorAll('.seg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.cm===settings.calMode));
let v0='tasks';try{v0=localStorage.getItem(KEY+'-view')||'tasks'}catch{}
show(TITLES[v0]?v0:'tasks');
setTimeout(checkReminders,1000);
// liens d'ouverture : ?t=<id> (notification), ?add=<texte> (raccourci Siri)
const params=new URLSearchParams(location.search);
const openParam=params.get('t'),addParam=params.get('add');
if(openParam||addParam)history.replaceState(null,'',location.pathname);
if(openParam){const x=tasks.find(t=>t.id===openParam);if(x)openSheet(x)}
if(addParam)quickAdd(addParam,'Ajoutée par Siri');
}
