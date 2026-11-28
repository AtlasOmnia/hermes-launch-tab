import './stubs/register.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createQuickLayout,LAYOUT_KEY} from '../src/sections.mjs';
const CAP=10000;
// One stored document shared by several windows and connections; each window's storage can fail (write or read) on its own.
function shared(raw){let value=raw;return {read:()=>structuredClone(value),view(){const v={fail:false,readFails:false,get(_k,f){if(v.readFails)throw Error('read failed');return structuredClone(value??f);},set(key,x){assert.equal(key,LAYOUT_KEY);if(!v.fail)value=structuredClone(x);}};return v;}};}
// A window listing one connection; show(lists,conn) re-projects, optionally after switching connection.
function win(conn,lists,store=shared().view()){
 let current=lists,connection=conn,sections=[];
 const key=n=>JSON.stringify([connection,n]);
 const make=()=>({status:'ready',hiddenCount:0,rows:Object.values(current).flat().map(n=>({key:key(n),scope:{connectionId:connection,profile:n},name:n})),sections:Object.entries(current).map(([id,names])=>({key:'section:'+id,name:id,rowKeys:names.map(key)}))});
 const layout=createQuickLayout({storage:store,onChange(){sections=layout.project(make());}});
 sections=layout.project(make());
 return {layout,key,
  ids:(f='z')=>sections.find(s=>s.key==='section:'+f)?.rowKeys.map(x=>JSON.parse(x)[1]),
  folders:()=>sections.map(s=>s.key.slice(8)),
  collapsed:f=>sections.find(s=>s.key==='section:'+f)?.collapsed,
  show(next=current,conn2=connection){current=next;connection=conn2;sections=layout.project(make());}};
}
const id=(w,x,kind)=>kind==='bot'?w.key(x):'section:'+x;
const drag=(w,from,to,after=false,kind='bot')=>{w.layout.begin(kind,id(w,from,kind));const r=w.layout.drop(kind,id(w,to,kind),after);w.layout.end();return r;};
const moved=(list,from,to,after)=>{const out=list.filter(x=>x!==from);out.splice(out.indexOf(to)+(after?1:0),0,from);return out;};
const alt=(list,x,delta)=>{const i=list.indexOf(x),out=[...list];out.splice(i,1);out.splice(i+delta,0,x);return out;};
function dropExact(w,f,from,to,after=false){const expected=moved(w.ids(f),from,to,after);drag(w,from,to,after);assert.deepEqual(w.ids(f),expected);}
function folderExact(w,from,to,after=false){const named=w.folders().filter(f=>f!=='unassigned'),expected=[...moved(named,from,to,after),...w.folders().filter(f=>f==='unassigned')];drag(w,from,to,after,'folder');assert.deepEqual(w.folders(),expected);}
function mulberry(seed){return n=>{seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)%n;};}

// ---- Y1: a move on one connection never changes the hand-placed order of another.
test('R11 Y1 K1 one window switching connection: a move on connection 2 keeps connection 1 Unassigned order',()=>{
 const s=shared(),one={unassigned:['u','v','w']},two={unassigned:['p','q','r']},w=win('c1',one,s.view());
 dropExact(w,'unassigned','w','u');assert.deepEqual(w.ids('unassigned'),['w','u','v']);
 w.show(two,'c2');dropExact(w,'unassigned','r','p');
 w.show(one,'c1');assert.deepEqual(w.ids('unassigned'),['w','u','v']);
 w.show(two,'c2');dropExact(w,'unassigned','q','r');
 w.show(one,'c1');assert.deepEqual(w.ids('unassigned'),['w','u','v']);
});
test('R11 Y1 K2 two windows on different connections: neither changes the other\'s hand-placed order',()=>{
 const s=shared(),a=win('c1',{unassigned:['u','v','w']},s.view()),b=win('c2',{unassigned:['p','q','r']},s.view());
 dropExact(a,'unassigned','w','u');dropExact(b,'unassigned','r','p');a.show();assert.deepEqual(a.ids('unassigned'),['w','u','v']);
 b.show();dropExact(b,'unassigned','q','r');a.show();assert.deepEqual(a.ids('unassigned'),['w','u','v']);
 a.show();dropExact(a,'unassigned','v','w');b.show();assert.deepEqual(b.ids('unassigned'),['q','r','p']);
});
test('R11 Y1 K3 folder rows: a folder move on connection 2 keeps connection 1 folder order',()=>{
 const s=shared(),one={x:['x1'],y:['y1'],z:['z1']},two={p:['p1'],q:['q1']},w=win('c1',one,s.view());
 folderExact(w,'z','x');assert.deepEqual(w.folders(),['z','x','y']);
 w.show(two,'c2');folderExact(w,'q','p');
 w.show(one,'c1');assert.deepEqual(w.folders(),['z','x','y']);
});
test('R11 Y1 two-connection seeded random: >=12,000 moves, each exact on its own connection, 0 cross-connection changes',()=>{
 const random=mulberry(0x11c0ffee),counts={dropAbove:0,dropBelow:0,altUp:0,altDown:0,folderDrop:0,folderAlt:0,reload:0,switchWindow:0};let moves=0,wrong=0,cross=0;
 for(let sequence=0;sequence<280;sequence++){
  const s=shared(),lists=['c1','c2'].map(c=>{const n=k=>Array.from({length:k},(_,i)=>c+'-'+i);const out={};for(let f=0;f<2+random(3);f++)out[c+'f'+f]=[c+'f'+f+'-bot'];out[c+'z']=n(2+random(5)).map(x=>x+'z');out.unassigned=n(2+random(6));return out;});
  // Section ids differ per connection (as live ids do); Unassigned is the one key both share. Bot moves favour it.
  // Two windows (one per connection) plus one window that switches connection, all on one document.
  const windows=[win('c1',lists[0],s.view()),win('c2',lists[1],s.view())],roaming=win('c1',lists[0],s.view());
  for(let step=0;step<50;step++){
   const c=random(2),other=1-c;let w=windows[c];
   if(random(8)===0){roaming.show(lists[c],c?'c2':'c1');w=roaming;counts.switchWindow++;}
   if(random(10)===0){windows[c]=win(c?'c2':'c1',lists[c],s.view());w=windows[c];counts.reload++;}
   w.show(lists[c],c?'c2':'c1');windows[other].show();const oz=(other?'c2':'c1')+'z',view=()=>JSON.stringify([windows[other].folders(),windows[other].ids(oz),windows[other].ids('unassigned')]),before=view();
   const kind=random(5);let expected,shown;
   if(kind===0){shown=w.folders();const named=shown.filter(f=>f!=='unassigned'),from=random(named.length);
    if(random(3)===0){const delta=random(2)?1:-1;if(!named[from+delta])continue;expected=[...alt(named,named[from],delta),'unassigned'];w.layout.keyboard('folder','section:'+named[from],delta);counts.folderAlt++;}
    else{let to=random(named.length-1);if(to>=from)to++;const after=Boolean(random(2));expected=[...moved(named,named[from],named[to],after),'unassigned'];drag(w,named[from],named[to],after,'folder');counts.folderDrop++;}
    shown=w.folders();}
   else{const f=kind<2?(c?'c2':'c1')+'z':'unassigned',list=w.ids(f),from=random(list.length);
    if(random(3)===0){const delta=random(2)?1:-1;if(!list[from+delta])continue;expected=alt(list,list[from],delta);w.layout.keyboard('bot',w.key(list[from]),delta);counts[delta<0?'altUp':'altDown']++;}
    else{let to=random(list.length-1);if(to>=from)to++;const after=Boolean(random(2));expected=moved(list,list[from],list[to],after);drag(w,list[from],list[to],after);counts[after?'dropBelow':'dropAbove']++;}
    shown=w.ids(f);}
   moves++;if(JSON.stringify(shown)!==JSON.stringify(expected))wrong++;
   windows[other].show();if(view()!==before)cross++;
  }
 }
 console.log('R11_TWO_CONNECTIONS '+JSON.stringify({seed:'0x11c0ffee',sequences:280,moves,wrong,crossConnectionChanges:cross,...counts}));
 assert.ok(moves>=12000,'moves '+moves);assert.equal(wrong,0);assert.equal(cross,0);
 for(const key of ['dropAbove','dropBelow','altUp','altDown','folderDrop','folderAlt'])assert.ok(counts[key]>500,key+' exercised: '+JSON.stringify(counts));
});

// ---- Y2: a known-name list another window removed reads as "no list", not as an empty list.
test('R11 Y2 F5 failing window with unsaved moves in two folders + Reset elsewhere: the unsaved move stays on the chosen row',()=>{
 const s=shared(),va=s.view(),lists={z:['a','b','c','d','e'],y:['f','g','h']},a=win('local',lists,va);
 dropExact(a,'z','e','a');va.fail=true;dropExact(a,'z','d','a',true);dropExact(a,'y','h','f');
 win('local',lists,s.view()).layout.reset();
 a.layout.toggle('section:y');
 // R12: the unsaved gesture ("d below a") is re-run over the Reset elsewhere, so d stays directly below a.
 assert.deepEqual(a.ids('z'),['a','d','b','c','e']);assert.deepEqual(a.ids('y'),['h','f','g']);
 va.fail=false;a.layout.toggle('section:y');assert.deepEqual(win('local',lists,s.view()).ids('z'),['a','d','b','c','e'],'a reload agrees');
});

// ---- Y3: a header press acts on what this window shows.
test('R11 Y3 G1 header press in a window with unsaved changes toggles even if another window collapsed the folder',()=>{
 const s=shared(),va=s.view(),lists={z:['a','b','c'],y:['f','g']},a=win('local',lists,va);
 va.fail=true;dropExact(a,'z','c','a');
 const b=win('local',lists,s.view());b.layout.toggle('section:y');assert.equal(b.collapsed('y'),true);
 assert.equal(a.collapsed('y'),false,'A has not picked up B yet');
 for(const want of [true,false,true,false]){a.layout.toggle('section:y');assert.equal(a.collapsed('y'),want);}
 va.fail=false;a.layout.toggle('section:y');assert.equal(a.collapsed('y'),true);
 assert.equal(win('local',lists,s.view()).collapsed('y'),true,'reload agrees');assert.deepEqual(a.ids('z'),['c','a','b']);
});

// ---- Y4: a hand-placed bot that was away comes back at its saved row.
// R12 rule 4 (resolves Z1): bots placed while others were away keep their rows; the returning ones come back below them.
test('R11 Y4 (R12 rule 4) returning bots come back between their old neighbours, below bots placed meanwhile',()=>{
 const s=shared(),all={z:['a','b','c','d','e']},w=win('local',all,s.view());
 dropExact(w,'z','e','a');dropExact(w,'z','d','a');assert.deepEqual(w.ids(),['e','d','a','b','c']);
 w.show({z:['a','b','c']});dropExact(w,'z','c','a');dropExact(w,'z','b','a');
 assert.deepEqual(s.read().order.local['section:z'],['c','b','e','d','a']);
 w.show(all);assert.deepEqual(w.ids(),['c','b','e','d','a']);
});

// ---- Y5 (+ Y6 refusal faults): following the capacity message keeps the kept Undo.
test('R11 Y5 Reset after a capacity-refused Undo keeps that Undo, which then restores the earlier order',()=>{
 // R12: the cap counts identity lists (R13: an absent folder's list on this connection + this window's 5 + 1 = the cap).
 const s=shared({version:1,order:{local:{'section:gone':Array.from({length:CAP-6},(_,i)=>'old'+i)}},folderOrder:{},collapsed:[]}),lists={z:['a','b','c','d','e']},a=win('local',lists,s.view());
 dropExact(a,'z','c','a');a.layout.reset();
 const b=win('local',{z:['n1','n2','a','b','c','d','e']},s.view());dropExact(b,'z','e','a');dropExact(b,'z','d','e');
 a.show();a.layout.undo();
 assert.equal(a.layout.snapshot().canUndo,true,'refused Undo is kept');
 assert.match(a.layout.snapshot().message,/order not restored/);assert.doesNotMatch(a.layout.snapshot().message,/move not saved/);
 a.layout.reset();assert.equal(a.layout.snapshot().canUndo,true);
 a.layout.undo();assert.match(a.layout.snapshot().announcement,/restored\./);assert.deepEqual(a.ids(),['c','a','b','d','e']);
 assert.equal(a.layout.snapshot().canUndo,false);
});

// ---- Y6: faults no test noticed in REVIEW11.
test('R11 Y6 a folder with saved rows and no known-name list (older document) is not treated as all new',()=>{
 const raw={version:1,folders:[],bots:{},positions:{'section:z':{e:0}},collapsed:[]};
 assert.deepEqual(win('local',{z:['a','b','c','d','e']},shared(raw).view()).ids(),['e','a','b','c','d']);
 assert.deepEqual(win('local',{z:['n','a','b','c','d','e']},shared(raw).view()).ids(),['e','n','a','b','c','d']);
});
test('R11 Y6 a failed read during an action starts from what the window shows, not an empty layout',()=>{
 const s=shared(),v=s.view(),w=win('local',{z:['a','b','c','d','e']},v);
 dropExact(w,'z','e','a');v.readFails=true;dropExact(w,'z','d','a');assert.deepEqual(w.ids(),['e','d','a','b','c']);
 v.readFails=false;w.layout.toggle('section:z');assert.deepEqual(win('local',{z:['a','b','c','d','e']},s.view()).ids(),['e','d','a','b','c']);
});
test('R11 Y6 the refusal flag is cleared: a later no-op drop announces nothing, not a stale message',()=>{
 const order={old:{'section:z':Array.from({length:CAP},(_,i)=>'old'+i)}},lists={z:['a','b','c']};
 const s=shared({version:1,order,folderOrder:{},collapsed:[]}),v=s.view(),w=win('local',lists,v);
 drag(w,'c','a');assert.match(w.layout.snapshot().message,/capacity limit/i);
 s.view().set(LAYOUT_KEY,{version:1,folders:[],bots:{},positions:{},known:{},collapsed:[]});w.show();
 v.fail=true;dropExact(w,'z','c','a');assert.match(w.layout.snapshot().announcement,/moved to position 1 of 3/);assert.match(w.layout.snapshot().message,/not saved/);
 drag(w,'a','a');assert.equal(w.layout.snapshot().announcement,'');
});
test('R11 Y6 saved rows override a legacy list for bots absent at the move',()=>{
 const raw={version:1,folders:[],bots:{'section:z':['x','a','b','c']},positions:{'section:z':{x:3}},collapsed:[]};
 const s=shared(raw),w=win('local',{z:['a','b','c']},s.view());dropExact(w,'z','c','a');
 assert.equal(s.read().positions['section:z'].x,3);w.show({z:['a','b','c','x']});assert.deepEqual(w.ids(),['c','a','b','x']);
});
