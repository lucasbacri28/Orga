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
const fmtDue=(s,time)=>{
 if(!s)return '';
 const diff=Math.round((parse(s)-parse(today()))/864e5);
 let r=diff===0?"Aujourd'hui":diff===1?'Demain':diff===-1?'Hier':diff<0?'En retard de '+(-diff)+' j':diff<7?cap(parse(s).toLocaleDateString('fr-FR',{weekday:'long'})):parse(s).toLocaleDateString('fr-FR',{day:'numeric',month:'short'});
 return time?r+' · '+time:r;
};

/* ---------- données ---------- */
const KEY='mes-taches-app-v1';
let tasks=[];
try{tasks=JSON.parse(localStorage.getItem(KEY))||[]}catch{tasks=[]}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(tasks))}catch{toast('Impossible d’enregistrer sur cet appareil')}};

let view='tasks',filter='open',list='',editId=null;
let month=today().slice(0,7), selDay=today();

function upsert(t){const i=tasks.findIndex(x=>x.id===t.id);i<0?tasks.push(t):tasks[i]=t;save();render()}
function remove(ids){const gone=tasks.filter(x=>ids.includes(x.id));tasks=tasks.filter(x=>!ids.includes(x.id));save();render();
 toast(gone.length>1?gone.length+' tâches supprimées':'Tâche supprimée',()=>{tasks.push(...gone);save();render()})}

/* ---------- toast ---------- */
let undoFn=null,tt;
function toast(msg,fn){undoFn=fn||null;$('tmsg').textContent=msg;$('undo').hidden=!fn;$('toast').classList.add('on');clearTimeout(tt);tt=setTimeout(()=>$('toast').classList.remove('on'),5000)}
$('undo').onclick=()=>{undoFn?.();undoFn=null;$('toast').classList.remove('on')};

/* ---------- rendu ---------- */
const isLate=x=>!x.done&&x.due&&x.due<today();
const sorters={
 smart:(a,b)=>a.done-b.done||(a.due||'9999').localeCompare(b.due||'9999')||(a.time||'99').localeCompare(b.time||'99')||b.prio-a.prio||a.created-b.created,
 due:(a,b)=>(a.due||'9999').localeCompare(b.due||'9999')||(a.time||'99').localeCompare(b.time||'99'),
 prio:(a,b)=>b.prio-a.prio||(a.due||'9999').localeCompare(b.due||'9999'),
 new:(a,b)=>b.created-a.created,
 az:(a,b)=>a.title.localeCompare(b.title,'fr')
};

function row(x,showDate=true){
 const late=isLate(x);
 return `<li class="t ${x.done?'done':''} ${late?'late':x.prio==3&&!x.done?'p3':''}" data-id="${esc(x.id)}">
  <button class="chk" data-a="tog" aria-label="${x.done?'Marquer à faire':'Marquer terminée'}"><i></i></button>
  <button class="body" data-a="ed"><div class="tt">${esc(x.title)}</div>
   <div class="meta">${x.prio==3?'<span class="h">Priorité haute</span>':''}
    ${showDate&&x.due?`<span class="${late?'r':''}">${esc(fmtDue(x.due,x.time))}</span>`:(!showDate&&x.time?`<span>${esc(x.time)}</span>`:'')}
    ${x.list?`<span>#${esc(x.list)}</span>`:''}</div>
   ${x.notes?`<div class="note">${esc(x.notes)}</div>`:''}
  </button></li>`;
}

function render(){
 const t=today(),open=tasks.filter(x=>!x.done),done=tasks.length-open.length;
 const p=tasks.length?Math.round(done/tasks.length*100):0;
 $('pbar').style.width=p+'%';$('ptxt').textContent=p+' %';
 $('today').textContent=cap(new Date().toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'}));

 const lists=[...new Set(tasks.map(x=>x.list).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
 if(list&&!lists.includes(list))list='';
 $('lists').innerHTML=lists.map(l=>`<option value="${esc(l)}">`).join('');

 if(view==='tasks'){
  const st=[['open','À faire',open.length],['today',"Aujourd'hui",open.filter(x=>x.due&&x.due<=t).length],['late','En retard',open.filter(isLate).length],['done','Terminées',done]];
  $('stats').innerHTML=st.map(([k,l,n])=>`<button type="button" data-f="${k}" aria-pressed="${filter===k}" class="${k==='late'&&n?'late':''}"><b>${n}</b><span>${l}</span></button>`).join('');
  $('chips').innerHTML=[['','Toutes'],...lists.map(l=>[l,l])].map(([k,l])=>`<button type="button" data-l="${esc(k)}" aria-pressed="${list===k}">${esc(l)}</button>`).join('');
  $('chips').hidden=!lists.length;
  const q=$('q').value.trim().toLowerCase();
  let r=tasks.filter(x=>(!list||x.list===list)&&(!q||(x.title+' '+(x.notes||'')+' '+(x.list||'')).toLowerCase().includes(q))&&(
   filter==='open'?!x.done:filter==='today'?!x.done&&x.due&&x.due<=t:filter==='late'?isLate(x):x.done));
  r=filter==='done'?r.sort((a,b)=>b.doneAt-a.doneAt):r.sort(sorters[$('sort').value]);
  const msg={open:['Rien à faire','Appuyez sur + pour ajouter une tâche.'],today:["Rien pour aujourd'hui",'Profitez-en !'],late:['Aucun retard','Tout est à jour.'],done:['Aucune tâche terminée','Cochez une tâche quand elle est faite.']}[filter];
  $('list').innerHTML=r.length?r.map(x=>row(x)).join(''):`<li class="empty"><b>${q?'Aucun résultat':!tasks.length?'Bienvenue !':msg[0]}</b>${q?'Essayez un autre mot.':!tasks.length?'Appuyez sur + pour créer votre première tâche, ou ouvrez le menu ⋮ pour charger des exemples.':msg[1]}</li>`;
  $('clear').hidden=!done;
 }else renderCal();
}

function renderCal(){
 const [y,m]=month.split('-').map(Number), first=new Date(y,m-1,1), t=today();
 $('mtitle').textContent=first.toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
 const start=new Date(first);start.setDate(1-((first.getDay()+6)%7)); // lundi
 const byDay={};tasks.forEach(x=>{if(x.due)(byDay[x.due]??=[]).push(x)});
 let h=['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].map(d=>`<div class="dow">${d}</div>`).join('');
 for(let i=0;i<42;i++){
  const d=new Date(start);d.setDate(start.getDate()+i);const k=ymd(d),items=byDay[k]||[];
  if(i===35&&d.getMonth()!==m-1)break;
  const dots=items.slice(0,3).map(x=>`<i class="${x.done?'d':isLate(x)?'r':''}"></i>`).join('');
  h+=`<button type="button" data-d="${k}" class="${d.getMonth()!==m-1?'out':''} ${k===t?'td':''} ${k===selDay?'sel':''}" aria-label="${d.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'})}, ${items.length} tâche${items.length>1?'s':''}">${d.getDate()}<span class="dots">${dots}</span></button>`;
 }
 $('cal').innerHTML=h;
 $('dtitle').textContent=selDay===t?"Aujourd'hui":parse(selDay).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});
 const items=(byDay[selDay]||[]).sort(sorters.smart);
 $('dlist').innerHTML=items.length?items.map(x=>row(x,false)).join(''):'<li class="empty"><b>Journée libre</b>Aucune tâche prévue ce jour-là.</li>';
}

/* ---------- navigation ---------- */
function show(v){
 view=v;
 document.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===v));
 $('v-tasks').hidden=v!=='tasks';$('v-cal').hidden=v!=='cal';
 $('htitle').textContent=v==='cal'?'Calendrier':'Mes tâches';
 try{localStorage.setItem(KEY+'-view',v)}catch{}
 render();scrollTo(0,0);
}
document.querySelector('.tabs').onclick=e=>{const b=e.target.closest('button');if(b)show(b.dataset.v)};
$('stats').onclick=e=>{const b=e.target.closest('button');if(b){filter=b.dataset.f;render()}};
$('chips').onclick=e=>{const b=e.target.closest('button');if(b){list=b.dataset.l;render()}};
$('q').oninput=render;$('sort').onchange=render;
$('clear').onclick=()=>remove(tasks.filter(x=>x.done).map(x=>x.id));

const shiftM=n=>{const [y,m]=month.split('-').map(Number);const d=new Date(y,m-1+n,1);month=ymd(d).slice(0,7);renderCal()};
$('prevM').onclick=()=>shiftM(-1);$('nextM').onclick=()=>shiftM(1);
$('goToday').onclick=()=>{selDay=today();month=selDay.slice(0,7);renderCal()};
$('cal').onclick=e=>{const b=e.target.closest('button[data-d]');if(!b)return;selDay=b.dataset.d;if(selDay.slice(0,7)!==month)month=selDay.slice(0,7);renderCal()};
let sx=null;$('cal').addEventListener('touchstart',e=>sx=e.touches[0].clientX,{passive:true});
$('cal').addEventListener('touchend',e=>{if(sx==null)return;const dx=e.changedTouches[0].clientX-sx;if(Math.abs(dx)>50)shiftM(dx<0?1:-1);sx=null});

function onListClick(e){
 const b=e.target.closest('[data-a]'),li=e.target.closest('li[data-id]');if(!b||!li)return;
 const x=tasks.find(t=>t.id===li.dataset.id);if(!x)return;
 if(b.dataset.a==='tog')upsert({...x,done:!x.done,doneAt:x.done?0:Date.now()});
 else openSheet(x);
}
$('list').onclick=onListClick;$('dlist').onclick=onListClick;

/* ---------- fiche tâche ---------- */
const sheet=$('sheet');
function openSheet(x,day){
 editId=x?.id||null;
 $('ftitle').textContent=x?'Modifier la tâche':'Nouvelle tâche';
 $('f-ok').textContent=x?'Enregistrer':'Ajouter';
 $('f-del').hidden=!x;
 $('f-title').value=x?.title||'';$('f-notes').value=x?.notes||'';
 $('f-due').value=x?x.due||'':day||'';$('f-time').value=x?.time||'';
 $('f-prio').value=x?.prio||2;$('f-list').value=x?.list||(list||'');
 sheet.showModal();
 if(!x)setTimeout(()=>$('f-title').focus(),50);
}
$('fab').onclick=()=>openSheet(null,view==='cal'?selDay:'');
$('f-cancel').onclick=()=>sheet.close();
$('f-del').onclick=()=>{const id=editId;sheet.close();remove([id])};
sheet.addEventListener('click',e=>{if(e.target===sheet)sheet.close()});
$('form').addEventListener('submit',e=>{
 e.preventDefault();
 const title=$('f-title').value.trim();if(!title)return;
 const old=tasks.find(x=>x.id===editId);
 upsert({...(old||{id:uid(),done:false,created:Date.now(),doneAt:0}),
  title,notes:$('f-notes').value.trim(),due:$('f-due').value||'',time:$('f-time').value||'',prio:+$('f-prio').value,list:$('f-list').value.trim()});
 sheet.close();
 if(!old)toast('Tâche ajoutée');
});

/* ---------- menu ---------- */
const menu=$('menu');
$('menuBtn').onclick=()=>menu.showModal();
$('menuClose').onclick=()=>menu.close();
menu.addEventListener('click',e=>{if(e.target===menu)menu.close()});
$('export').onclick=()=>{
 const blob=new Blob([JSON.stringify({app:'mes-taches',version:1,exported:new Date().toISOString(),tasks},null,2)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='mes-taches-'+today()+'.json';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
};
$('import').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;
 try{
  const d=JSON.parse(await f.text()),arr=Array.isArray(d)?d:d.tasks;
  if(!Array.isArray(arr))throw 0;
  const clean=arr.filter(x=>x&&typeof x.title==='string').map(x=>({id:String(x.id||uid()),title:x.title.slice(0,200),notes:String(x.notes||'').slice(0,2000),done:!!x.done,prio:[1,2,3].includes(+x.prio)?+x.prio:2,due:/^\d{4}-\d{2}-\d{2}$/.test(x.due)?x.due:'',time:/^\d{2}:\d{2}$/.test(x.time)?x.time:'',list:String(x.list||'').slice(0,40),created:+x.created||Date.now(),doneAt:+x.doneAt||0}));
  const ids=new Set(clean.map(x=>x.id));tasks=[...tasks.filter(x=>!ids.has(x.id)),...clean];save();render();
  menu.close();toast(clean.length+' tâche'+(clean.length>1?'s':'')+' importée'+(clean.length>1?'s':''));
 }catch{toast('Fichier de sauvegarde illisible')}
 e.target.value='';
};
$('demo').onclick=()=>{
 const t=today();
 [['Préparer le dossier de clôture annuelle',3,t,'10:00','Clients','Vérifier les justificatifs manquants'],
  ['Relancer le client pour les relevés bancaires',2,addDays(t,-1),'','Clients',''],
  ['Réunion d’équipe hebdomadaire',2,addDays(t,1),'09:30','Équipe','Salle 2'],
  ['Déclaration de TVA mensuelle',3,addDays(t,3),'','Fiscal',''],
  ['Mettre à jour le tableau de suivi',1,addDays(t,6),'','Équipe',''],
  ['Faire les courses',1,addDays(t,2),'18:30','Perso','']]
 .forEach(([title,prio,due,time,l,notes],i)=>tasks.push({id:uid(),title,notes,done:false,prio,due,time,list:l,created:Date.now()+i,doneAt:0}));
 save();menu.close();render();toast('Exemples ajoutés');
};

/* ---------- installation ---------- */
let deferred=null;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;$('install').hidden=false});
$('install').onclick=async()=>{if(!deferred)return;deferred.prompt();await deferred.userChoice;deferred=null;$('install').hidden=true;menu.close()};
const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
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
 if(!pending||sheet.open||menu.open)return;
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
document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();checkUpdate()}});

let v0='tasks';try{v0=localStorage.getItem(KEY+'-view')||'tasks'}catch{}
show(v0==='cal'?'cal':'tasks');
}
