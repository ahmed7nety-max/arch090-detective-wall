/* Camera and local editing extend the original wall. Cloud records override one item at a time. */
'use strict';
const $=id=>document.getElementById(id), cfg=window.WALL_CONFIG||{}, online=!!(cfg.supabaseUrl&&cfg.supabaseKey);
const W=7200,H=4800,world=$('world'),stage=$('stage'),board=$('board'),clone=o=>JSON.parse(JSON.stringify(o));
const key='arch090-v3-'+(online?cfg.supabaseUrl+':'+cfg.room:'local'), clientId=crypto.randomUUID();
let layout,items={},overrides={},pending={},elements=new Map(),view={s:1,x:0,y:0},zoomed=false,edit=false,selected=null;
let undo=[],redo=[],drag=null,moved=false,hoverZone=null,stringStart=null,stringMode=null,db=null,channel=null,flushTimer,person='';
let cursorSharing = true;
let cursorConnected = false;
let cursorPosition = { x: null, y: null };
let lastCursorUpdate = 0;
let cursorTimer;
const peerPointers = new Map();

function publishCursor() {
  if (!cursorConnected || !cursorSharing) return;
  const now = performance.now();
  const delay = 120 - (now - lastCursorUpdate);
  if (delay > 0) {
    cursorTimer ??= setTimeout(() => {
      cursorTimer = undefined;
      publishCursor();
    }, delay);
    return;
  }
  clearTimeout(cursorTimer);
  cursorTimer = undefined;
  lastCursorUpdate = now;
  channel.send({ type: 'broadcast', event: 'cursor', payload: {
    id: clientId,
    name: person || 'Guest',
    mode: edit ? 'editing' : 'viewing',
    ...cursorPosition
  }}).catch(() => {});
}

function startCursorSharing() {
  if (!cursorSharing) return;
  channel.track({ id: clientId, cursorBroadcast: true }).then(() => publishCursor()).catch(() => {});
}

function receiveCursor({ payload }) {
  if (!payload || typeof payload.id !== 'string' || payload.id.length > 64 || payload.id === clientId) return;
  if (!peerPointers.has(payload.id) && peerPointers.size >= 128) peerPointers.delete(peerPointers.keys().next().value);
  peerPointers.set(payload.id, payload);
  showPresence();
}

function moveCursor(point) {
  if (!cursorSharing) return;
  const inside = point && point.x >= 0 && point.x <= W && point.y >= 0 && point.y <= H;
  const next = inside ? { x: Math.round(point.x), y: Math.round(point.y) } : { x: null, y: null };
  if (next.x === cursorPosition.x && next.y === cursorPosition.y) return;
  cursorPosition = next;
  publishCursor();
}

function setCursorSharing(value) {
  const wasSharing = cursorSharing;
  cursorSharing = value;
  const button = $('share-cursor');
  button.setAttribute('aria-pressed', String(value));
  button.textContent = value ? 'Cursor on' : 'Cursor off';
  if (value) {
    if (wasSharing) publishCursor();
    else if (cursorConnected) startCursorSharing();
  } else {
    clearTimeout(cursorTimer);
    cursorTimer = undefined;
    cursorPosition = { x: null, y: null };
    if (cursorConnected) {
      channel.send({ type: 'broadcast', event: 'cursor', payload: { id: clientId, x: null, y: null } }).catch(() => {});
      channel.untrack().catch(() => {});
    }
  }
}

$('share-cursor').onclick = () => {
  $('cursor-name').value = person;
  $('cursor-hide').hidden = !cursorSharing;
  $('cursor-save').textContent = cursorSharing ? 'Save name' : 'Show cursor';
  $('cursor-dialog').showModal();
};
$('cursor-cancel').onclick = () => $('cursor-dialog').close();
$('cursor-hide').onclick = () => {
  $('cursor-dialog').close();
  setCursorSharing(false);
};
$('cursor-form').onsubmit = event => {
  event.preventDefault();
  person = $('cursor-name').value.trim();
  $('cursor-dialog').close();
  setCursorSharing(true);
};
stage.addEventListener('pointerleave', () => moveCursor(null));
stage.addEventListener('pointerup', event => {
  if (event.pointerType === 'touch') moveCursor(null);
});
stage.addEventListener('pointercancel', () => moveCursor(null));
addEventListener('blur', () => moveCursor(null));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) moveCursor(null);
});

let muted=true,unlocked=false;
const pageRustle = 'paper.mp3?v=page-rustle';
const clip = new Audio(pageRustle);
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const paperByZone = {
  'THE SCENE': 'audio/sheet.mp3',
  'EVIDENCE': 'audio/shuffle.mp3',
  'WITNESSES': 'audio/notebook.mp3',
  'SENSORY TRACES': 'audio/sheet.mp3',
  'THE CASE': 'audio/fold.mp3',
  'SUSPECTS': 'audio/shuffle.mp3',
  'THEORY': pageRustle,
  'VERDICT': 'audio/fold.mp3',
  'PRECEDENTS': pageRustle,
  'TIMELINE': 'audio/notebook.mp3',
  'LEADS': 'audio/crinkle.mp3',
};
let hoverAudioTimer;
let nextPaperAt = 0;
const tilt={x:0,y:0,targetX:0,targetY:0,frame:0};
const status=s=>$('status').textContent=s;
function rustle(source) {
  const now = performance.now();
  if (muted || !unlocked || !clip.paused || now < nextPaperAt) return;
  nextPaperAt = now + 950;
  if (clip.getAttribute('src') !== source) clip.src = source;
  clip.currentTime = 0;
  clip.play().catch(() => {});
}

function schedulePaper(zone) {
  if (muted) return;
  hoverAudioTimer = setTimeout(() => rustle(paperByZone[zone] || pageRustle), 140);
}
addEventListener('pointerdown',()=>{unlocked=true;},{once:true});
$('mute').onclick=()=>{muted=!muted;$('mute').textContent=muted?'Sound off':'Sound on';$('mute').setAttribute('aria-pressed',!muted);clearTimeout(hoverAudioTimer);if(muted)clip.pause();else{nextPaperAt=0;rustle(pageRustle);}};
function apply(anim=false){world.classList.toggle('anim',anim);world.style.transform=`translate(${view.x}px,${view.y}px) scale(${view.s})`; $('zoom').textContent=Math.round(view.s*100)+'%';}
function fitBox(x0,y0,x1,y1,pad){const s=Math.min(innerWidth/(x1-x0),(innerHeight-140)/(y1-y0))*pad;view={s,x:innerWidth/2-s*(x0+x1)/2,y:innerHeight/2+10-s*(y0+y1)/2};}
function overview(){fitBox(0,0,W,H,.96);zoomed=false;apply(true);clearHover();resetTilt(true);}
function zoomTo(box){fitBox(...box,.88);zoomed=true;apply(true);clearHover();resetTilt(true);}
const toWorld=(x,y)=>({x:(x-view.x)/view.s,y:(y-view.y)/view.s});
function zoomBy(k,x=innerWidth/2,y=innerHeight/2){const s=Math.max(.04,Math.min(3,view.s*k));view.x=x-(x-view.x)*s/view.s;view.y=y-(y-view.y)*s/view.s;view.s=s;zoomed=true;resetTilt(true);apply();}
$('back').onclick=overview;$('minus').onclick=()=>zoomBy(.8);$('plus').onclick=()=>zoomBy(1.25);
addEventListener('resize',()=>{if(!zoomed)overview();});
stage.addEventListener('wheel',e=>{e.preventDefault();zoomBy(Math.exp(-e.deltaY*.0015),e.clientX,e.clientY);},{passive:false});
function updateTilt(){tilt.frame=0;tilt.x+=(tilt.targetX-tilt.x)*.16;tilt.y+=(tilt.targetY-tilt.y)*.16;if(Math.abs(tilt.targetX-tilt.x)<.002)tilt.x=tilt.targetX;if(Math.abs(tilt.targetY-tilt.y)<.002)tilt.y=tilt.targetY;board.style.transform=tilt.x||tilt.y?`rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`:'';if(tilt.x!==tilt.targetX||tilt.y!==tilt.targetY)tilt.frame=requestAnimationFrame(updateTilt);}
function setTilt(x,y){if(reduced||drag||zoomed||edit)return;tilt.targetX=x;tilt.targetY=y;if(!tilt.frame)tilt.frame=requestAnimationFrame(updateTilt);}
function resetTilt(immediate=false){tilt.targetX=0;tilt.targetY=0;if(immediate){if(tilt.frame)cancelAnimationFrame(tilt.frame);tilt.frame=0;tilt.x=0;tilt.y=0;board.style.transform='';}else if(!tilt.frame)tilt.frame=requestAnimationFrame(updateTilt);}
function zoneAt(p){return Object.entries(layout.zones).find(([,b])=>p.x>=b[0]&&p.x<=b[2]&&p.y>=b[1]&&p.y<=b[3])?.[0];}
function clearHover(){clearTimeout(hoverAudioTimer);hoverZone=null;$('glow').style.opacity=0;for(const it of Object.values(items))if(it.kind!=='string')place(it);}
function hover(name){if(name===hoverZone)return;clearHover();hoverZone=name;if(!name)return;const b=layout.zones[name];Object.assign($('glow').style,{left:b[0]+'px',top:b[1]+'px',width:b[2]-b[0]+'px',height:b[3]-b[1]+'px',opacity:1});for(const it of Object.values(items))if(it.zone===name)place(it);$('hint').textContent=name+' \u00b7 Click to explore';schedulePaper(name);}
function place(it){const el=elements.get(it.id);if(!el)return;const lifted=it.zone===hoverZone&&!edit?32:0,baseZ=(it.z||12)+(edit&&it.id===selected?100:0),z=baseZ+lifted;Object.assign(el.style,{left:it.x+'px',top:it.y+'px',width:it.w+'px',height:it.h+'px',zIndex:edit&&it.id===selected?10000:(it.order||0),transform:`translateZ(${z}px) rotate(${it.r+(lifted?(it.order%2?1:-1):0)}deg) translateY(${-lifted/3}px)`});const paper=el.querySelector('.paper');if(paper)paper.style.filter=`drop-shadow(${8+baseZ*.6}px ${12+baseZ*.8}px ${5+baseZ*.5}px #160c0866)`;}
function valid(it){return it&&typeof it.id==='string'&&it.id.length<140&&(it.kind==='string'?typeof it.a==='string'&&typeof it.b==='string':[it.x,it.y,it.w,it.h,it.r].every(Number.isFinite)&&it.w>0&&it.h>0);}
function safeImage(src){return typeof src==='string'&&(/^(parts\/[^.][\w.-]+\.png|media\/[^.][\w.-]+\.jpg|data:image\/(jpeg|png|webp);base64,)/.test(src)||src.startsWith('https://'));}
function render(it){if(it.deleted){elements.get(it.id)?.remove();elements.delete(it.id);drawStrings();return;}if(it.kind==='string'){drawStrings();return;}
 let el=elements.get(it.id);if(!el){el=document.createElement('div');el.className='item';el.dataset.id=it.id;elements.set(it.id,el);board.append(el);}el.replaceChildren();
 if(it.asset&&safeImage(it.asset)){const im=document.createElement('img');im.className='paper';im.src=it.asset;im.draggable=false;im.alt='';el.append(im);}
 if(it.kind==='pin'){el.style.background='transparent';}
 (it.slots||[]).forEach((s,i)=>{const src=it.photos?.[i];if(src&&safeImage(src)){const im=document.createElement('img');im.className='photo-slot';im.src=src;box(im,s,it);el.append(im);}});
 (it.fields||[]).forEach((f,i)=>{const t=document.createElement('div');t.className='field';t.dataset.field=i;t.setAttribute('aria-label',f.label||'Note');t.textContent=it.values?.[i]||'';t.style.fontSize=(it.font||Math.max(18,Math.min(34,f.h*.7)))+'px';t.style.color=it.ink||(it.template==='label'?'#eeeeee':'#233f78');box(t,f,it);t.contentEditable=edit?'true':'false';t.spellcheck=true;t.onfocus=()=>{select(it.id);t._before=clone(items[it.id]);};t.oninput=()=>{const current=items[it.id];current.values={...current.values,[i]:t.textContent.slice(0,4000)};persist(current);};t.onblur=()=>{if(t._before&&JSON.stringify(t._before)!==JSON.stringify(items[it.id]))remember(it.id,t._before,items[it.id]);};el.append(t);});
 if(it.fix==='pin'||it.kind==='pin'){const p=document.createElement('i');p.className='pinhead';const pin=it.pin||{x:it.w/2,y:it.kind==='pin'?it.h/2:30,color:'red'};p.style.left=pin.x/(it.baseW||it.w)*100+'%';p.style.top=pin.y/(it.baseH||it.h)*100+'%';p.style.setProperty('--pin',({red:'#bb2834',blue:'#3565aa',yellow:'#e2b851',white:'#dfdfd7'})[pin.color]||'#bb2834');if(it.kind==='pin'){p.style.width='80%';p.style.height='80%';}el.append(p);}else if(it.fix==='tape'){const t=document.createElement('i');t.className='tape';el.append(t);}
 for(const kind of ['resize','rotate']){const h=document.createElement('div');h.className='handle '+kind;h.dataset.handle=kind;el.append(h);}
 el.classList.toggle('selected',it.id===selected);place(it);
}
function box(el,b,it){Object.assign(el.style,{left:b.x/(it.baseW||it.w)*100+'%',top:b.y/(it.baseH||it.h)*100+'%',width:b.w/(it.baseW||it.w)*100+'%',height:b.h/(it.baseH||it.h)*100+'%'});}
function anchor(it){const pin=it.pin||{x:(it.baseW||it.w)/2,y:30},x=pin.x/(it.baseW||it.w)*it.w-it.w/2,y=pin.y/(it.baseH||it.h)*it.h-it.h/2,a=it.r*Math.PI/180;return{x:it.x+it.w/2+x*Math.cos(a)-y*Math.sin(a),y:it.y+it.h/2+x*Math.sin(a)+y*Math.cos(a)};}
function drawStrings(){const svg=$('strings');svg.replaceChildren();for(const s of Object.values(items)){if(s.kind!=='string'||s.deleted)continue;const a=items[s.a],b=items[s.b];if(!a||!b||a.deleted||b.deleted)continue;const p=anchor(a),q=anchor(b),sag=s.color==='taut'?0:Math.min(110,Math.hypot(p.x-q.x,p.y-q.y)*.05),d=`M${p.x},${p.y} Q${(p.x+q.x)/2},${(p.y+q.y)/2+sag*2} ${q.x},${q.y}`,shadow=document.createElementNS('http://www.w3.org/2000/svg','path'),path=document.createElementNS('http://www.w3.org/2000/svg','path');shadow.setAttribute('d',d);shadow.setAttribute('class','string-shadow');shadow.setAttribute('transform','translate(10 17)');path.setAttribute('d',d);path.setAttribute('stroke',s.color==='amber'?'#d69c39':'#ad2330');if(s.color==='amber'){shadow.setAttribute('stroke-dasharray','28 18');path.setAttribute('stroke-dasharray','28 18');}path.dataset.id=s.id;path.onclick=e=>{if(edit){e.stopPropagation();select(s.id);}};svg.append(shadow,path);}}
function select(id){selected=id;document.body.classList.toggle('has-selection',!!id);for(const [k,el]of elements){el.classList.toggle('selected',k===id);place(items[k]);}if(id){const it=items[id];$('selection').textContent=it.kind==='string'?'Connection':'Evidence';$('font').value=it.font||28;$('ink').value=it.ink||'#233f78';}}
function cache(){try{localStorage.setItem(key,JSON.stringify({overrides,pending}));}catch{status('Storage full \u2014 export your wall');}}
function persist(it){overrides[it.id]=clone(it);if(online)pending[it.id]=clone(it);cache();if(online){status('Saving\u2026');if(!flushTimer)flushTimer=setTimeout(()=>{flushTimer=null;flush();},250);}else status('Saved in this browser');}
function remember(id,before,after){undo.push({id,before:before&&clone(before),after:clone(after)});if(undo.length>80)undo.shift();redo=[];}
function change(id,fn){const before=clone(items[id]);fn(items[id]);remember(id,before,items[id]);render(items[id]);drawStrings();persist(items[id]);}
function add(it){items[it.id]=it;remember(it.id,null,it);render(it);drawStrings();persist(it);select(it.id);return it;}
function history(from,to,back){if(!edit||!from.length)return;const entry=from.pop();to.push(entry);const next=back?(entry.before||{...entry.after,deleted:true}):entry.after;items[entry.id]=clone(next);render(items[entry.id]);drawStrings();persist(items[entry.id]);select(null);}
$('undo').onclick=()=>history(undo,redo,true);$('redo').onclick=()=>history(redo,undo,false);
function make(kind,p){if(kind==='pin')return add({id:crypto.randomUUID(),kind:'pin',x:p.x,y:p.y,w:50,h:50,r:0,z:55,order:200,zone:zoneAt(p),fields:[],slots:[]});const t=clone(layout.templates[kind]);return add({...t,id:crypto.randomUUID(),kind:'paper',template:kind,x:p.x-t.w/2,y:p.y-t.h/2,r:(Math.random()-.5)*18,z:26,order:Math.max(...Object.values(items).map(i=>i.order||0))+1,zone:zoneAt(p),values:{},baseW:t.w,baseH:t.h,fix:kind==='tape'?'none':'pin'});}
for(const [kind,label]of Object.entries({note:'\u25a4 Note card',index:'\u25a6 Index card',polaroid:'\u25a3 Polaroid',sticky:'\u25e9 Sticky note',clipping:'\u25a5 Clipping',label:'\u25ac Dymo label',pin:'\u25cf Pin',tape:'\u25b0 Tape'})){const b=document.createElement('button');b.textContent=label;b.dataset.tool=kind;b.draggable=true;b.ondragstart=e=>e.dataTransfer.setData('text/x-wall-piece',kind);b.onclick=()=>{if(edit)make(kind,toWorld(innerWidth/2,innerHeight/2));};$('pieces').append(b);}
function setString(mode){stringMode=stringMode===mode?null:mode;stringStart=null;$('string').classList.toggle('active',stringMode==='red');$('amber').classList.toggle('active',stringMode==='amber');$('hint').textContent=stringMode?'Select the first card, then the second card. Esc cancels.':'Drag a piece \u00b7 Type in a field \u00b7 Use the round handles to resize / rotate';}
$('string').onclick=()=>setString('red');$('amber').onclick=()=>setString('amber');
stage.onpointerdown=e=>{if(e.button!==0)return;moved=false;resetTilt(true);const node=e.target.closest('.item'),it=node&&items[node.dataset.id];if(edit&&it){select(it.id);if(stringMode){if(stringStart&&stringStart!==it.id){add({id:crypto.randomUUID(),kind:'string',a:stringStart,b:it.id,color:stringMode});setString(stringMode);}else stringStart=it.id;return;}if(e.target.closest('.field'))return;e.preventDefault();const p=toWorld(e.clientX,e.clientY);drag={id:it.id,before:clone(it),p,handle:e.target.dataset.handle};node.classList.add('dragging');}else {drag={x:e.clientX,y:e.clientY,vx:view.x,vy:view.y};}stage.setPointerCapture(e.pointerId);};
addEventListener('pointermove',e=>{if(!layout)return;const p=toWorld(e.clientX,e.clientY);moveCursor(stage.contains(e.target)||drag?p:null);if(drag){if(drag.id){const it=items[drag.id],b=drag.before,dx=p.x-drag.p.x,dy=p.y-drag.p.y;moved=Math.abs(dx)+Math.abs(dy)>3;if(drag.handle==='resize'){it.baseW=b.baseW||b.w;it.baseH=b.baseH||b.h;const ratio=Math.max(.2,Math.min(4,1+(dx+dy)/(b.w+b.h)));it.w=b.w*ratio;it.h=b.h*ratio;}else if(drag.handle==='rotate'){it.r=Math.atan2(p.y-(b.y+b.h/2),p.x-(b.x+b.w/2))*180/Math.PI+90;}else{it.x=b.x+dx;it.y=b.y+dy;it.zone=zoneAt({x:it.x+it.w/2,y:it.y+it.h/2});}place(it);drawStrings();if(online&&performance.now()-(drag.sent||0)>180){drag.sent=performance.now();persist(it);}}else{const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>4)moved=true;if(moved){view.x=drag.vx+dx;view.y=drag.vy+dy;apply();}}return;}if(!edit&&!zoomed){hover(zoneAt(p));if(e.pointerType==='mouse')setTilt(-(e.clientY/innerHeight-.5)*.32,(e.clientX/innerWidth-.5)*.32);}});
function endDrag(){if(drag?.id){const it=items[drag.id];elements.get(drag.id)?.classList.remove('dragging');if(JSON.stringify(it)!==JSON.stringify(drag.before)){remember(it.id,drag.before,it);persist(it);render(it);}}drag=null;}
addEventListener('pointerup',endDrag);addEventListener('pointercancel',endDrag);
stage.onclick=e=>{if(moved)return;if(!edit){const name=zoneAt(toWorld(e.clientX,e.clientY));if(!zoomed&&name)zoomTo(layout.zones[name]);else if(zoomed&&!e.target.closest('.item'))overview();}else if(!e.target.closest('.item')&&!e.target.closest('path'))select(null);};
stage.onpointerleave=()=>{if(!drag){clearHover();resetTilt();}};
$('font').onchange=()=>{if(selected)change(selected,it=>it.font=Math.max(12,Math.min(120,+$('font').value||28)));};$('ink').onchange=()=>{if(selected)change(selected,it=>it.ink=$('ink').value);};
$('forward').onclick=()=>{if(selected)change(selected,it=>{it.order=Math.max(...Object.values(items).map(i=>i.order||0))+1;it.z=(it.z||12)+8;});};$('backward').onclick=()=>{if(selected)change(selected,it=>{it.order=Math.min(...Object.values(items).map(i=>i.order||0))-1;it.z=Math.max(2,(it.z||12)-8);});};
$('duplicate').onclick=()=>{if(!selected)return;const it=clone(items[selected]);it.id=crypto.randomUUID();if(it.kind!=='string'){it.x+=90;it.y+=90;it.order=(it.order||0)+1;}add(it);};
$('delete').onclick=()=>{if(selected){change(selected,it=>it.deleted=true);select(null);}};
addEventListener('keydown',e=>{const typing=e.target.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName);if(e.key==='Escape'){if($('login').open)return;setString(null);select(null);if(typing)e.target.blur();else overview();}if(!edit||typing)return;if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();(e.key.toLowerCase()==='y'||e.shiftKey?$('redo'):$('undo')).click();}if(e.key==='Delete')$('delete').click();});
function setEdit(value){edit=value;document.body.classList.toggle('edit',edit);$('edit').textContent=edit?'Finish editing':'Edit wall';resetTilt(true);clearHover();select(null);for(const it of Object.values(items))render(it);drawStrings();$('hint').textContent=edit?'Drag a piece \u00b7 Type in a field \u00b7 Round handles resize / rotate':'Click a section to explore \u00b7 Scroll to zoom \u00b7 Drag to pan';publishCursor();}
$('edit').hidden=new URLSearchParams(location.search).get('edit')!=='1';
$('edit').onclick=()=>{if(edit){setEdit(false);return;}$('passwordlabel').hidden=!online;$('password').required=online;$('loginmessage').textContent=online?'Enter the team passphrase to edit the shared wall.':'Local studio: changes stay in this browser. Export to keep a copy.';$('login').showModal();};$('cancel').onclick=()=>$('login').close();
$('loginform').onsubmit=async e=>{e.preventDefault();person=$('name').value.trim()||'Investigator';if(online){if(!db){$('loginmessage').textContent='Connection unavailable. Check the configuration and reload.';return;}const {error}=await db.auth.signInWithPassword({email:cfg.editorEmail,password:$('password').value});if(error){$('loginmessage').textContent='Could not sign in: '+error.message;return;}const {data,error:accessError}=await db.from('wall_editors').select('user_id').eq('room',cfg.room);if(accessError||!data?.length){$('loginmessage').textContent='This account has not been added to wall_editors.';return;}}$('password').value='';$('login').close();setEdit(true);flush();};
function nearestSlot(p){let best=null,distance=180;for(const it of Object.values(items)){if(it.deleted||!it.slots)continue;it.slots.forEach((s,n)=>{const a=-it.r*Math.PI/180,dx=p.x-it.x-it.w/2,dy=p.y-it.y-it.h/2;const lx=(dx*Math.cos(a)-dy*Math.sin(a)+it.w/2)*(it.baseW||it.w)/it.w,ly=(dx*Math.sin(a)+dy*Math.cos(a)+it.h/2)*(it.baseH||it.h)/it.h;const d=Math.hypot(Math.max(s.x-lx,0,lx-s.x-s.w),Math.max(s.y-ly,0,ly-s.y-s.h));if(d<distance){distance=d;best={id:it.id,n};}});}return best;}
async function addPhoto(file,p,target){if(!edit||!file.type.startsWith('image/'))return;if(file.size>20*1024*1024)throw Error('Choose an image under 20 MB');const url=URL.createObjectURL(file),img=new Image();try{img.src=url;await img.decode();const k=Math.min(1,1000/Math.max(img.width,img.height)),canvas=document.createElement('canvas');canvas.width=Math.round(img.width*k);canvas.height=Math.round(img.height*k);canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);let src=canvas.toDataURL('image/jpeg',.82);if(online){if(!db)throw Error('Photo upload needs a connection');const blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',.82)),path=cfg.room+'/'+crypto.randomUUID()+'.jpg';const {error}=await db.storage.from('wall-photos').upload(path,blob,{contentType:'image/jpeg'});if(error)throw error;src=db.storage.from('wall-photos').getPublicUrl(path).data.publicUrl;}const slot=target||nearestSlot(p);if(slot)change(slot.id,it=>it.photos={...it.photos,[slot.n]:src});else{const it=make('polaroid',p);change(it.id,it=>it.photos={0:src});}}finally{URL.revokeObjectURL(url);}}
function fail(error){status(error.message||String(error));console.error(error);}
stage.ondragover=e=>{if(edit)e.preventDefault();};stage.ondrop=async e=>{if(!edit)return;e.preventDefault();const p=toWorld(e.clientX,e.clientY),kind=e.dataTransfer.getData('text/x-wall-piece');if(layout.templates[kind]||kind==='pin')make(kind,p);for(const f of e.dataTransfer.files)try{await addPhoto(f,p);}catch(err){fail(err);}};
$('photo').onclick=()=>$('file').click();$('file').onchange=async e=>{const target=selected&&items[selected].slots?.length?{id:selected,n:0}:null;for(const f of e.target.files)try{await addPhoto(f,toWorld(innerWidth/2,innerHeight/2),target);}catch(err){fail(err);}e.target.value='';};
$('export').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({version:3,items:Object.values(items)},null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='state.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('import').onclick=()=>$('importfile').click();$('importfile').onchange=async e=>{try{const data=JSON.parse(await e.target.files[0].text());if(!Array.isArray(data.items)||!data.items.every(valid))throw Error('Choose a version 3 exported wall');const uploaded=new Map();for(const it of data.items){if(online&&it.photos){for(const [n,src] of Object.entries(it.photos)){if(src.startsWith('data:image/')){if(!uploaded.has(src)){const blob=await(await fetch(src)).blob(),path=cfg.room+'/'+crypto.randomUUID()+'.jpg';const {error}=await db.storage.from('wall-photos').upload(path,blob,{contentType:'image/jpeg'});if(error)throw error;uploaded.set(src,db.storage.from('wall-photos').getPublicUrl(path).data.publicUrl);}it.photos[n]=uploaded.get(src);}}}const before=items[it.id]&&clone(items[it.id]);items[it.id]=it;remember(it.id,before,it);render(it);persist(it);}drawStrings();}catch(err){fail(err);}e.target.value='';};
let flushing=false;
async function flush(){if(!db||!edit||flushing)return;flushing=true;try{for(const [id,it]of Object.entries(pending)){const sent=JSON.stringify(it);const {error}=await db.from('wall_items').upsert({room:cfg.room,id,data:it},{onConflict:'room,id'});if(error)throw error;if(JSON.stringify(pending[id])===sent)delete pending[id];}cache();status(Object.keys(pending).length?'Changes pending':'Live \u00b7 All changes saved');}catch(e){status('Saved locally \u00b7 Sync failed: '+e.message);}finally{flushing=false;if(Object.keys(pending).length&&!flushTimer)flushTimer=setTimeout(()=>{flushTimer=null;flush();},2500);}}
function remote(it){if(!valid(it)||pending[it.id])return;items[it.id]=it;overrides[it.id]=it;if(document.activeElement?.closest('.item')?.dataset.id!==it.id)render(it);drawStrings();cache();}
async function reconcile(){const {data,error}=await db.from('wall_items').select('data').eq('room',cfg.room);if(error)throw error;for(const row of data)remote(row.data);await flush();}
function showPresence(){const presence=Object.values(channel.presenceState()).flat();
const peers=presence.map(peer=>peer.cursorBroadcast ? (peerPointers.get(peer.id)||peer) : peer);
$('people').textContent=peers.length?peers.length+' at the wall':'';$('cursors').replaceChildren();for(const p of peers){if(p.id===clientId||!Number.isFinite(p.x)||!Number.isFinite(p.y))continue;const c=document.createElement('div');c.className='cursor';c.style.left=p.x+'px';c.style.top=p.y+'px';c.textContent='\u2196 ';const label=document.createElement('span');label.textContent=String(p.name||'Guest').slice(0,30)+(p.mode==='editing'?' · Editing':'');c.append(label);$('cursors').append(c);}}
async function connect(){if(!online){status('Local studio \u00b7 Saved on this device');return;}try{await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.54.0/dist/umd/supabase.js';s.charset='utf-8';s.onload=resolve;s.onerror=()=>reject(Error('Could not load live connection'));document.head.append(s);});db=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseKey);channel=db.channel('wall:'+cfg.room,{config:{presence:{key:clientId,enabled:true}}}).on('postgres_changes',{event:'*',schema:'public',table:'wall_items',filter:'room=eq.'+cfg.room},p=>{if(p.new?.data)remote(p.new.data);}).on('presence',{event:'sync'},showPresence)
.on('presence',{event:'join'},({newPresences})=>{if(newPresences.some(peer=>peer.cursorBroadcast&&peer.id!==clientId))publishCursor();})
.on('presence',{event:'leave'},({leftPresences})=>{for(const peer of leftPresences)peerPointers.delete(peer.id);})
.on('broadcast',{event:'cursor'},receiveCursor).subscribe(async s=>{if(s==='SUBSCRIBED'){cursorConnected=true;$('share-cursor').hidden=false;startCursorSharing();try{await reconcile();status('Live \u00b7 Connected');}catch(e){status('Connection error: '+e.message);}}else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(s)){cursorConnected=false;status('Reconnecting \u00b7 Changes saved locally');}});}catch(e){status('Offline \u00b7 '+e.message);}}
addEventListener('online',()=>{if(db)reconcile().catch(fail);});addEventListener('pagehide',()=>{if(channel)db.removeChannel(channel);});
(async()=>{try{layout=await(await fetch('layout.json')).json();for(const it of [...layout.items,...layout.strings])items[it.id]=it;try{const res=await fetch('state.json');if(res.ok){const data=await res.json();if(Array.isArray(data.items)){for(const it of data.items){if(valid(it))items[it.id]=it;}}else if(Array.isArray(data)){for(const old of data){const t=clone(layout.templates[old.type==='photo'?'polaroid':'note']);const it={...t,id:String(old.id),kind:'paper',x:old.x,y:old.y,w:old.w||600,h:old.type==='photo'?650:300,baseW:t.w,baseH:t.h,r:old.r||0,values:{0:old.text||''},photos:old.src?{0:old.src}:{},z:20,order:200};items[it.id]=it;}}}}catch{}try{const saved=JSON.parse(localStorage.getItem(key)||'{}');overrides=saved.overrides||{};pending=saved.pending||{};for(const it of Object.values(overrides))if(valid(it))items[it.id]=it;}catch{status('Could not read local save');}for(const it of Object.values(items))render(it);drawStrings();overview();world.classList.remove('anim');await $('wall').decode();$('loading').hidden=true;await connect();}catch(e){$('loading').querySelector('b').textContent='The case could not open';$('loading').querySelector('small').textContent='Serve the site over HTTP and check layout.json. '+e.message;fail(e);}})();

