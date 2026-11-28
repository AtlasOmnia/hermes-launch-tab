import './stubs/register.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createQuickLayout,LAYOUT_KEY} from '../src/sections.mjs';
const {QuickPane}=await import('../src/pane.mjs');
const k=id=>JSON.stringify(['local',id]);
const CAP=10000;
// One stored document shared by several windows; each window's storage can fail on its own.
function shared(raw){let value=raw;return {read:()=>structuredClone(value),view(){const v={fail:false,get:(_k,f)=>structuredClone(value??f),set(key,x){assert.equal(key,LAYOUT_KEY);if(!v.fail)value=structuredClone(x);}};return v;}};}
// lists: {folderId:[profile names in BOTS order]} in BOTS folder order.
function win(lists,store=shared().view()){
 let current=lists,sections=[];const opens=[];
 const make=()=>({status:'ready',hiddenCount:0,rows:Object.values(current).flat().map(n=>({key:k(n),scope:{connectionId:'local',profile:n},name:n})),sections:Object.entries(current).map(([id,names])=>({key:'section:'+id,name:id,rowKeys:names.map(k)}))});
 const layout=createQuickLayout({storage:store,onChange(){sections=layout.project(make());}});
 sections=layout.project(make());
 const model={subscribe:()=>()=>{},getSnapshot:()=>({available:true,title:'Quick chat',bots:Object.fromEntries(make().rows.map(r=>[r.key,{...r,enabled:true}])),roster:{...make(),sections},layout:layout.snapshot()}),resetLayout:()=>layout.reset(),undoLayout:()=>layout.undo(),open:()=>{if(!layout.consumeClick())opens.push('open');},toggleSection:id=>layout.toggle(id)};
 return {layout,store,opens,model,
  ids:(f='z')=>sections.find(s=>s.key==='section:'+f)?.rowKeys.map(x=>JSON.parse(x)[1]),
  folders:()=>sections.map(s=>s.key.slice(8)),
  collapsed:f=>sections.find(s=>s.key==='section:'+f)?.collapsed,
  show(next){current=next;sections=layout.project(make());},
  render:()=>QuickPane({model})};
}
const drag=(w,from,to,after=false,kind='bot')=>{const id=x=>kind==='bot'?k(x):'section:'+x;w.layout.begin(kind,id(from));const r=w.layout.drop(kind,id(to),after);w.layout.end();return r;};
const moved=(list,from,to,after)=>{const out=list.filter(x=>x!==from);out.splice(out.indexOf(to)+(after?1:0),0,from);return out;};
const alt=(list,id,delta)=>{const i=list.indexOf(id),out=[...list];out.splice(i,1);out.splice(i+delta,0,id);return out;};
// Exact-drop oracle: the folder after the gesture equals the shown folder with that row taken out and put at the target.
function dropExact(w,f,from,to,after=false){const expected=moved(w.ids(f),from,to,after);drag(w,from,to,after);assert.deepEqual(w.ids(f),expected);}
function altExact(w,f,id,delta){const expected=alt(w.ids(f),id,delta);w.layout.keyboard('bot',k(id),delta);assert.deepEqual(w.ids(f),expected);}
const flat=x=>x&&typeof x==='object'?[x,...(Array.isArray(x.props?.children)?x.props.children:[x.props?.children]).flatMap(flat)]:[];
const text=x=>typeof x==='string'||typeof x==='number'?String(x):x?(Array.isArray(x.props?.children)?x.props.children:[x.props?.children]).map(text).join(' '):'';
const slotsOf=(doc,f='z')=>Object.values(doc.positions['section:'+f]??{});
function mulberry(seed){return n=>{seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)%n;};}

// ---- X1: new-to-LAUNCH bots stay on top only while BOTS lists them first; moves land exactly where dropped.
// R12 (SPEC-ORDER-V2 rule 3) supersedes X1: a bot new to a folder goes on top and then stays there; moves stay exact.
test('R10 X1 review rows (R12 rule 3): a new bot stays on top whatever BOTS does next, and moves land exactly',()=>{
 // Row 1: new bot n, then the user chats with b.
 const w1=win({z:['a','b','c','d','e']});dropExact(w1,'z','e','a');
 w1.show({z:['n','a','b','c','d','e']});assert.deepEqual(w1.ids(),['n','e','a','b','c','d'],'n is BOTS-first: on top');
 w1.show({z:['b','n','a','c','d','e']});assert.deepEqual(w1.ids(),['n','e','a','b','c','d'],'activity moves nothing');
 dropExact(w1,'z','d','c');assert.deepEqual(w1.ids(),['n','e','a','b','d','c']);
 // Row 2: an older bot m is moved into the folder in BOTS.
 const w2=win({z:['a','b','c','d','e']});dropExact(w2,'z','e','a');
 w2.show({z:['a','b','c','d','e','m']});assert.deepEqual(w2.ids(),['m','e','a','b','c','d']);
 dropExact(w2,'z','b','a');assert.deepEqual(w2.ids(),['m','e','b','a','c','d']);
 // Row 3: a hidden bot p is unhidden in the middle of BOTS order.
 const w3=win({z:['a','b','c','d','e']});dropExact(w3,'z','e','a');
 w3.show({z:['a','b','p','c','d','e']});assert.deepEqual(w3.ids(),['p','e','a','b','c','d'],'never seen in this folder: new');
 dropExact(w3,'z','d','c');assert.deepEqual(w3.ids(),['p','e','a','b','d','c']);
 // Row 4: pinned c first in BOTS; new bot n second; Alt+Up on d.
 const w4=win({z:['c','a','b','d','e']});dropExact(w4,'z','e','a',true);assert.deepEqual(w4.ids(),['c','a','e','b','d']);
 w4.show({z:['c','n','a','b','d','e']});assert.deepEqual(w4.ids(),['n','c','a','e','b','d']);
 altExact(w4,'z','d',-1);assert.deepEqual(w4.ids(),['n','c','a','e','d','b']);
});
test('R10 X1 decision (R12 rule 3): on top, and still on top after BOTS changes (also after reload and when n itself regains first), moves exact either way',()=>{
 const s=shared(),w=win({z:['a','b','c','d','e']},s.view());dropExact(w,'z','e','a');
 w.show({z:['n','a','b','c','d','e']});assert.deepEqual(w.ids(),['n','e','a','b','c','d']);
 assert.deepEqual(win({z:['n','a','b','c','d','e']},s.view()).ids(),['n','e','a','b','c','d'],'reload agrees');
 dropExact(w,'z','d','c');assert.deepEqual(w.ids(),['n','e','a','b','d','c'],'move while n on top keeps n on top');
 // Two new bots that BOTS lists ahead of every known bot both stay on top, in BOTS order.
 const t=win({z:['a','b','c']});dropExact(t,'z','c','a');t.show({z:['n2','n1','a','b','c']});assert.deepEqual(t.ids(),['n2','n1','c','a','b']);
 t.show({z:['a','n2','n1','b','c']});assert.deepEqual(t.ids(),['n2','n1','c','a','b']);dropExact(t,'z','b','n2');
 // Every other bot gets newer activity: the new bot follows BOTS like any unmoved bot.
 const q=win({z:['a','b','c','d','e']});dropExact(q,'z','e','a');q.show({z:['a','b','c','d','e','n']});assert.deepEqual(q.ids(),['n','e','a','b','c','d']);dropExact(q,'z','n','b');
});
test('R10 X1 seeded random with the BOTS list changing between moves: zero wrong, every gesture type exercised',()=>{
 const random=mulberry(0x10adf00d),counts={dropAbove:0,dropBelow:0,altUp:0,altDown:0,newTop:0,newInside:0,leave:0,back:0,activity:0,reload:0};let wrong=0,reloadDiffers=0,moves=0,created=0;
 for(let sequence=0;sequence<240;sequence++){
  const s=shared();let bots=Array.from({length:3+random(8)},(_,i)=>'b'+i),away=[];let w=win({z:bots},s.view());
  for(let step=0;step<60;step++){
   const event=random(10);
   if(event===0){bots=['n'+created++,...bots];counts.newTop++;}
   else if(event===1){bots.splice(random(bots.length+1),0,'n'+created++);counts.newInside++;}
   else if(event===2&&bots.length>2){away.push(...bots.splice(random(bots.length),1));counts.leave++;}
   else if(event===3&&away.length){bots.splice(random(bots.length+1),0,away.splice(random(away.length),1)[0]);counts.back++;}
   else if(event===4){const [b]=bots.splice(random(bots.length),1);bots.unshift(b);counts.activity++;}
   else if(event===5){w=win({z:bots},s.view());counts.reload++;}
   w.show({z:[...bots]});
   const shown=w.ids(),count=shown.length,from=random(count);let expected;
   if(random(3)===0){const delta=random(2)?1:-1,to=from+delta;if(to<0||to>=count)continue;expected=alt(shown,shown[from],delta);w.layout.keyboard('bot',k(shown[from]),delta);counts[delta<0?'altUp':'altDown']++;}
   else{let to=random(count-1);if(to>=from)to++;const after=Boolean(random(2));expected=moved(shown,shown[from],shown[to],after);drag(w,shown[from],shown[to],after);counts[after?'dropBelow':'dropAbove']++;}
   moves++;if(JSON.stringify(w.ids())!==JSON.stringify(expected))wrong++;
   if(JSON.stringify(win({z:[...bots]},s.view()).ids())!==JSON.stringify(w.ids()))reloadDiffers++;
  }
 }
 console.log('R10_RANDOM_CHANGING '+JSON.stringify({seed:'0x10adf00d',sequences:240,moves,wrong,reloadDiffers,...counts}));
 assert.equal(wrong,0);assert.equal(reloadDiffers,0);
 for(const key of ['dropAbove','dropBelow','altUp','altDown'])assert.ok(counts[key]>1000,key+' exercised');
});

// ---- X2: replayed unsaved state is normalized, so a Reset elsewhere cannot jam a failing window.
test('R10 X2 failing window + Reset in another window keeps responding and never reports false success',()=>{
 const s=shared(),va=s.view(),a=win({z:['a','b','c','d','e'],y:['f','g','h']},va);
 dropExact(a,'z','e','a');va.fail=true;dropExact(a,'y','h','f');assert.match(a.layout.snapshot().message,/not saved/i);
 const b=win({z:['a','b','c','d','e'],y:['f','g','h']},s.view());b.layout.reset();
 a.layout.toggle('section:y');assert.equal(a.collapsed('y'),true,'collapse still works');
 altExact(a,'y','h',1);assert.match(a.layout.snapshot().announcement,/h moved to position 2 of 3/i);
 dropExact(a,'y','f','g',true);
 va.fail=false;a.layout.toggle('section:y');assert.equal(a.layout.snapshot().message,'','save landed, message cleared');
 const reload=win({z:['a','b','c','d','e'],y:['f','g','h']},s.view());
 assert.deepEqual(reload.ids('y'),a.ids('y'),'reload agrees with the window');
 assert.deepEqual(reload.ids('z'),['a','b','c','d','e'],'the Reset in B is honoured for the part A did not change');
});

// ---- X3: no shared row numbers; a hand-placed pair never swaps with activity.
test('R10 X3 bots: absent held bot keeps its slot; pair order independent of BOTS activity',()=>{
 const s=shared(),w=win({z:['a','b','c','d','e']},s.view());dropExact(w,'z','a','b',true);
 w.show({z:['b','c','d','e']});dropExact(w,'z','c','b',true);
 /* R11 Y1: absent rows are not renumbered (a shared number is ordered by name); the pair keeps the order it had. */
 assert.ok(s.read().order.local['section:z'].includes('a'),'absent bot keeps its place in the list');
 w.show({z:['a','b','c','d','e']});const pair=w.ids().filter(x=>x==='a'||x==='c');assert.deepEqual(pair,['a','c']);
 w.show({z:['c','a','b','d','e']});assert.deepEqual(w.ids().filter(x=>x==='a'||x==='c'),pair);
 w.show({z:['a','c','b','d','e']});assert.deepEqual(w.ids().filter(x=>x==='a'||x==='c'),pair);
 // Documents that already hold a tie order the pair by name, not by activity.
 const tied={version:1,folders:[],bots:{},positions:{'section:z':{y:1,x:1}},collapsed:[]};
 assert.deepEqual(win({z:['x','y','p','q']},shared(tied).view()).ids(),win({z:['y','x','p','q']},shared(tied).view()).ids());
});
test('R10 X3 folders: absent held folder keeps its slot; pair order independent of BOTS order',()=>{
 const s=shared(),one=n=>Object.fromEntries(n.map(f=>[f,[f+'-bot']]));const w=win(one(['a','b','c','d']),s.view());
 drag(w,'a','b',true,'folder');assert.deepEqual(w.folders(),['b','a','c','d']);
 w.show(one(['b','c','d']));drag(w,'c','b',true,'folder');
 /* R11 Y1: absent folder rows are not renumbered; the pair keeps the order it had. */
 assert.ok(s.read().folderOrder.local.includes('section:a'),'absent folder keeps its place in the list');
 w.show(one(['a','b','c','d']));const pair=w.folders().filter(x=>x==='a'||x==='c');assert.deepEqual(pair,['a','c']);
 w.show(one(['c','a','b','d']));assert.deepEqual(w.folders().filter(x=>x==='a'||x==='c'),pair);
});

// ---- X4: cap edges are refused visibly.
test('R10 X4 Undo that would exceed the cap is refused visibly, not announced as restored',()=>{
 // R12: the cap counts identity lists; R13 (Reset per connection): an absent folder's list on this connection fills it up to this window's first snapshot (5 + 1).
 const s=shared({version:1,order:{local:{'section:gone':Array.from({length:CAP-6},(_,i)=>'old'+i)}},folderOrder:{},collapsed:[]}),a=win({z:['a','b','c','d','e']},s.view());
 dropExact(a,'z','c','a');a.layout.reset();
 const b=win({z:['n1','n2','a','b','c','d','e']},s.view());dropExact(b,'z','e','a');dropExact(b,'z','d','e');
 const before=s.read();a.layout.undo();
 assert.doesNotMatch(a.layout.snapshot().announcement,/restored\./i);assert.match(a.layout.snapshot().announcement,/not restored|capacity/i);
 assert.match(a.layout.snapshot().message,/capacity limit/i);assert.deepEqual(s.read(),before);
 assert.match(text(a.render()),/capacity limit/i);
});
test('R10 X4 (R12: identity lists) at the cap refuses a move visibly instead of cutting silently',()=>{
 const order={old:{'section:z':Array.from({length:CAP},(_,i)=>'old'+i)}};
 const s=shared({version:1,order,folderOrder:{},collapsed:[]}),w=win({z:['a','b','c']},s.view());const before=s.read();
 drag(w,'c','a');
 assert.match(w.layout.snapshot().message,/capacity limit/i);assert.doesNotMatch(w.layout.snapshot().announcement,/moved to position/);
 assert.deepEqual(s.read(),before);
});

// ---- X5: legacy documents keep absent bots' places.
test('R10 X5 legacy document: bot absent at the first move keeps its saved place when it returns',()=>{
 const s=shared({version:1,folders:[],bots:{'section:z':['e','d','c','b','a','x']},collapsed:[]}),w=win({z:['a','b','c','d','e']},s.view());
 assert.deepEqual(w.ids(),['e','d','c','b','a']);dropExact(w,'z','a','b');assert.deepEqual(w.ids(),['e','d','c','a','b']);
 w.show({z:['x','a','b','c','d','e']});assert.deepEqual(w.ids(),['e','d','c','a','b','x']);
 w.show({z:['a','x','b','c','d','e']});assert.deepEqual(w.ids(),['e','d','c','a','b','x']);
});

test('R10 X5 legacy absent bot is held at its saved row, independent of BOTS activity',()=>{
 const s=shared({version:1,folders:[],bots:{'section:z':['e','d','c','b','a','x']},collapsed:[]}),w=win({z:['a','b','c','d','e','u']},s.view());
 assert.deepEqual(w.ids(),['e','d','c','b','a','u']);dropExact(w,'z','a','b');
 w.show({z:['x','a','b','c','d','e','u']});const held=w.ids();/* R12: x returns after a, where the old list had it (u was not in that list). */assert.deepEqual(held,['e','d','c','a','b','u','x']);
 w.show({z:['a','b','c','d','e','u','x']});assert.deepEqual(w.ids(),held);
});
test('R10 X1 a held bot missing from the known list is never shown as new',()=>{
 const s=shared({version:1,folders:[],bots:{},positions:{'section:z':{a:0,x:3}},known:{'section:z':['a','b','c','d']},collapsed:[]});
 assert.deepEqual(win({z:['x','a','b','c','d']},s.view()).ids(),['a','b','c','x','d']);
});
// ---- X6: direct coverage of the twelve faults no test noticed in review 10.
test('R10 X6 Alt+Down and drop-below move exactly',()=>{const w=win({z:['a','b','c','d']});altExact(w,'z','a',1);assert.deepEqual(w.ids(),['b','a','c','d']);dropExact(w,'z','b','d',true);assert.deepEqual(w.ids(),['a','c','d','b']);});
test('R10 X6 first click after a finished drag opens',()=>{const w=win({z:['a','b','c']});drag(w,'c','a');w.model.open();assert.deepEqual(w.opens,['open']);w.layout.begin('bot',k('a'));w.layout.end();w.model.open();assert.equal(w.opens.length,2);});
test('R10 X6 slots are capped on read so ordinary actions keep saving',()=>{
 const p=n=>Object.fromEntries(Array.from({length:n},(_,i)=>['p'+n+'-'+i,0]));
 const s=shared({version:1,folders:[],bots:{},positions:{'section:g1':p(5001),'section:g2':p(5000)},collapsed:[]}),w=win({z:['a','b']},s.view());
 w.layout.toggle('section:z');assert.equal(w.layout.snapshot().message,'');assert.equal(w.collapsed('z'),true);
 const doc=s.read();assert.ok(Object.values(doc.positions).reduce((n,v)=>n+Object.keys(v).length,0)<=CAP);
});
test('R10 X6 folder slots count toward the cap',()=>{
 const folderPositions=Object.fromEntries(Array.from({length:CAP},(_,i)=>['section:old'+i,0]));
 const s=shared({version:1,folders:[],bots:{},positions:{},folderPositions,collapsed:[]}),one=n=>Object.fromEntries(n.map(f=>[f,[f+'-bot']])),w=win(one(['a','b']),s.view());const before=s.read();
 drag(w,'b','a',false,'folder');assert.match(w.layout.snapshot().message,/capacity limit/i);assert.deepEqual(s.read(),before);
});
test('R10 X6 a move keeps known names of absent bots and of other folders',()=>{
 const w=win({z:['a','b','c','d','x'],y:['f','g','h']});dropExact(w,'z','d','a');dropExact(w,'y','h','f');
 w.show({z:['a','b','c','d'],y:['f','g','h']});dropExact(w,'z','c','a');
 w.show({z:['x','a','b','c','d'],y:['f','g','h']});assert.deepEqual(w.ids(),['d','c','a','b','x'],'x known: back in its place, not shown as new');
 w.show({z:['x','a','b','c','d'],y:['n','f','g','h']});assert.deepEqual(w.ids('y'),['n','h','f','g']);
 w.show({z:['x','a','b','c','d'],y:['g','f','h']});dropExact(w,'z','b','a');w.show({z:['x','a','b','c','d'],y:['f','g','h']});assert.deepEqual(w.ids('y'),['h','f','g'],'y layout untouched by a z move');
});
test('R10 X6 Reset clears known names; Undo restores them',()=>{
 const s=shared(),w=win({z:['a','b','c']},s.view());dropExact(w,'z','c','a');w.layout.reset();assert.deepEqual(s.read().known,{});
 w.layout.undo();w.show({z:['n','a','b','c']});assert.deepEqual(w.ids(),['n','c','a','b'],'n is new again after Undo');
});
test('R10 X6 (R12) a legacy folder list converts to this connection\'s folder list and is kept read-only',()=>{const s=shared({version:1,folders:['section:b','section:a'],bots:{},positions:{},collapsed:[]}),one=n=>Object.fromEntries(n.map(f=>[f,[f+'-bot']])),w=win(one(['a','b','c']),s.view());assert.deepEqual(w.folders(),['b','a','c']);drag(w,'c','b',false,'folder');assert.deepEqual(s.read().folderOrder.local,['section:c','section:b','section:a']);assert.deepEqual(s.read().folders,['section:b','section:a']);assert.deepEqual(w.folders(),['c','b','a']);});
test('R10 X6 after a save lands the window follows other windows again',()=>{const s=shared(),va=s.view(),a=win({z:['a','b','c']},va);va.fail=true;dropExact(a,'z','c','a');va.fail=false;a.layout.toggle('section:z');const b=win({z:['a','b','c']},s.view());dropExact(b,'z','b','c');a.show({z:['a','b','c']});assert.deepEqual(a.ids(),b.ids());});
test('R10 X6 replay keeps what this window removed, in objects and in lists',()=>{
 const s=shared(),va=s.view(),a=win({z:['a','b','c'],q:['q1'],r:['r1']},va);dropExact(a,'z','c','a');a.layout.toggle('section:q');
 va.fail=true;a.layout.reset();a.layout.toggle('section:q');va.fail=false;a.layout.toggle('section:r');
 const doc=s.read();assert.deepEqual(doc.positions,{});assert.ok(!doc.collapsed.includes('section:q'));assert.ok(doc.collapsed.includes('section:r'));
});

// ---- X8: refused move speaks the refusal; unread folder name list no longer written.
test('R10 X8 refused move replaces the previous announcement; folder moves write no unread list',()=>{
 // R12: the first snapshot fills the cap exactly (3 + 2 + 2 folders); a new bot cannot be written, so the next z move is refused.
 const order={old:{'section:gone':Array.from({length:CAP-7},(_,i)=>'old'+i)}};const w=win({z:['a','b','c'],y:['f','g']},shared({version:1,order,folderOrder:{},collapsed:[]}).view());
 dropExact(w,'y','g','f');assert.match(w.layout.snapshot().announcement,/moved/);w.show({z:['n','a','b','c'],y:['f','g']});w.layout.keyboard('bot',k('b'),1);assert.doesNotMatch(w.layout.snapshot().announcement,/moved/);assert.match(w.layout.snapshot().announcement,/capacity/);
 const s=shared(),one=n=>Object.fromEntries(n.map(f=>[f,[f+'-bot']])),f=win(one(['a','b']),s.view());drag(f,'b','a',false,'folder');assert.equal(s.read().knownFolders,undefined);
});
