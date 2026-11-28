import './stubs/register.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,host} from './stubs/sdk.mjs';
const {registerQuickTab}=await import('../src/host-adapter.mjs');
const {QuickPane}=await import('../src/pane.mjs');
const {createQuickLayout,LAYOUT_KEY,HIDDEN_KEY}=await import('../src/sections.mjs');
// REVIEW19 N2: Undo restores the custom FOLDER order when BOTS added a folder between Reset and Undo (A), and
// a folder whose bot BOTS moved out and back (B). N3 placement, truthful Undo message, N4 tests.
const LOOSE='section:unassigned';
const key=(c,p)=>JSON.stringify([c,p]);
function shared(raw){let value=raw===undefined?undefined:structuredClone(raw);const s={writes:0,get:(_k,f)=>value===undefined?f:structuredClone(value),read:()=>structuredClone(value),
 door(){const d={fail:false,writes:0,get:s.get,set(k,v){assert.equal(k,LAYOUT_KEY);if(d.fail)throw Error('full');s.writes++;d.writes++;value=structuredClone(v);}};return d;}};return s;}
// spec: {conn, status, folders:[[id,[bots in BOTS order]]], loose, hidden:[[bot,folder]]}
function make({conn='c1',status='ready',folders=[],loose=[],hidden=[]}={}){
 const row=(p,sectionKey,h=false)=>({key:key(conn,p),scope:{connectionId:conn,profile:p},name:p,hasRoute:true,hidden:h,sectionKey});
 const rows=[...folders.flatMap(([id,ps])=>ps.map(p=>row(p,'section:'+id))),...loose.map(p=>row(p,LOOSE))];
 const sections=folders.filter(([,ps])=>ps.length).map(([id,ps])=>({key:'section:'+id,name:id.toUpperCase(),rowKeys:ps.map(p=>key(conn,p))}));
 if(loose.length)sections.push({key:LOOSE,name:'Unassigned',rowKeys:loose.map(p=>key(conn,p))});
 return {status,line:'',connectionId:conn,rows,hiddenRows:hidden.map(([p,f])=>row(p,f?'section:'+f:LOOSE,true)),hiddenCount:hidden.length,sections,folderIds:folders.map(([id])=>'section:'+id),folderNames:Object.fromEntries(folders.map(([id])=>['section:'+id,id.toUpperCase()]))};
}
const sk=f=>f===HIDDEN_KEY||f===LOOSE||f.startsWith('section:')?f:'section:'+f;
function win(store,spec){
 let current=make(spec),sections=[];const door=store.door();
 const layout=createQuickLayout({storage:door,onChange(){sections=layout.project(current);}});
 sections=layout.project(current);
 const w={layout,door,get conn(){return current.connectionId;},
  // show(spec): a newly fetched list; again(): a re-render with the list this window already has (any state change).
  show(next){current=make(next);sections=layout.project(current);return w;},again(){sections=layout.project(current);return w;},
  folders:()=>sections.map(s=>s.key).filter(k=>k!==LOOSE&&k!==HIDDEN_KEY).map(k=>k.slice(8)),ids:(f='z')=>sections.find(s=>s.key===sk(f))?.rowKeys.map(x=>JSON.parse(x)[1]),view:()=>JSON.stringify(sections.map(s=>[s.key,s.rowKeys,s.collapsed]))};
 return w;
}
function drag(w,from,to,after=false){w.layout.begin('bot',key(w.conn,from));w.layout.hover('bot',key(w.conn,to),after);const r=w.layout.drop('bot',key(w.conn,to),after);w.layout.end();return r;}
function onHeader(w,from,folder){w.layout.begin('bot',key(w.conn,from));w.layout.hover('folder',sk(folder));const r=w.layout.drop('folder',sk(folder));w.layout.end();return r;}
const ov=(s,c='c1')=>s.read()?.overrides?.[c];


const F=(order,extra={})=>({folders:order.map(id=>[id,{z:['z1','z2'],q:['q1'],r:['r1'],p:['p1'],s:['s1']}[id]]),loose:['l1'],...extra});
function folderMove(w,from,to,after=false){w.layout.begin('folder',sk(from));w.layout.hover('folder',sk(to),after);w.layout.drop('folder',sk(to),after);w.layout.end();}
function customFolders(){const s=shared(),w=win(s,F(['z','q','r']));folderMove(w,'r','q');assert.deepEqual(w.folders(),['z','r','q']);drag(w,'z2','z1');return {s,w};}
const restored=w=>assert.equal(w.layout.snapshot().announcement,'Launch order restored.');
// ---------------------------------------------------------------- (A) folder order
for(const resets of [1,2]){
 test(`R19 A Reset${resets>1?' ×2':''}, BOTS adds folder p after z, Undo: custom folder order back, p in its rule-v2 place (after z)`,()=>{
  const {s,w}=customFolders();for(let i=0;i<resets;i++)w.layout.reset();assert.deepEqual(w.folders(),['z','q','r']);
  w.show(F(['z','p','q','r']));assert.deepEqual(w.folders(),['z','p','q','r']);
  w.layout.undo();assert.deepEqual(w.folders(),['z','p','r','q']);assert.deepEqual(w.ids('z'),['z2','z1']);restored(w);
  assert.equal(win(s,F(['z','p','q','r'])).view(),w.view(),'a reload agrees');
 });
}
test('R19 A rule v2 at Undo: first in BOTS goes first, last goes last, and a folder with no place that keeps BOTS order with every listed folder goes on top',()=>{
 let {w}=customFolders();w.layout.reset();w.show(F(['p','z','q','r']));w.layout.undo();assert.deepEqual(w.folders(),['p','z','r','q']);restored(w);
 ({w}=customFolders());w.layout.reset();w.show(F(['z','q','r','p']));w.layout.undo();assert.deepEqual(w.folders(),['z','r','q','p']);restored(w);
 ({w}=customFolders());w.layout.reset();w.show(F(['z','q','p','r']));w.layout.undo();assert.deepEqual(w.folders(),['p','z','r','q'],'between q and r in BOTS, but the custom order has r before q: top');
 const s=shared(),v=win(s,F(['z','q']));folderMove(v,'q','z');assert.deepEqual(v.folders(),['q','z']);v.layout.reset();v.show(F(['z','p','q']));v.layout.undo();
 assert.deepEqual(v.folders(),['p','q','z'],'z before p before q in BOTS, but custom has q before z: no such place, top');
});
test('R19 A a folder that becomes visible (gets its first bot) between Reset and Undo is placed the same way',()=>{
 const s=shared(),spec=F(['z','q','r']);spec.folders.splice(1,0,['p',[]]);const w=win(s,spec);folderMove(w,'r','q');assert.deepEqual(w.folders(),['z','r','q']);
 w.layout.reset();w.show(F(['z','p','q','r']));w.layout.undo();assert.deepEqual(w.folders(),['z','p','r','q']);restored(w);
});
test('R19 A failing storage at the Undo equals a saving twin',()=>{
 const run=fail=>{const {s,w}=customFolders();w.layout.reset();w.show(F(['z','p','q','r']));w.door.fail=fail;w.layout.undo();w.door.fail=false;w.layout.toggle('section:q');w.layout.toggle('section:q');return {s,w};};
 const T=run(false),X=run(true);assert.deepEqual(X.w.folders(),['z','p','r','q']);assert.equal(X.w.view(),T.w.view());assert.deepEqual(X.s.read(),T.s.read());
});
test('R19 A a folder order another window changed after the Reset wins, and Undo says so',()=>{
 const {s,w}=customFolders();w.layout.reset();w.show(F(['z','p','q','r']));const B=win(s,F(['z','p','q','r']));folderMove(B,'q','z');assert.deepEqual(B.folders(),['q','z','p','r']);
 w.again();w.layout.undo();assert.deepEqual(w.folders(),['q','z','p','r']);assert.match(w.layout.snapshot().announcement,/keep their newer order/);
});
test('R19 A another window moving only the new folder is a newer order too',()=>{
 const {s,w}=customFolders();w.layout.reset();w.show(F(['z','p','q','r']));const B=win(s,F(['z','p','q','r']));folderMove(B,'p','r',true);assert.deepEqual(B.folders(),['z','q','r','p']);
 w.again();w.layout.undo();assert.deepEqual(w.folders(),['z','q','r','p']);assert.match(w.layout.snapshot().announcement,/keep their newer order/);
});

// ---------------------------------------------------------------- (B) a bot that left and came back
const ub={folders:[['z',['a','b','c','d']],['q',['x','y']]],loose:['l1','l2']};
function custom(){const s=shared(),w=win(s,ub);drag(w,'d','a');drag(w,'b','a');assert.deepEqual(w.ids('z'),['d','b','a','c']);return {s,w};}
const moved={folders:[['z',['a','c','d']],['q',['x','b','y']]],loose:['l1','l2']},hiddenB={folders:[['z',['a','c','d']],['q',['x','y']]],loose:['l1','l2'],hidden:[['b','z']]};
for(const [name,away] of [['moved to another folder',moved],['hidden',hiddenB],['moved to Unassigned',{folders:[['z',['a','c','d']],['q',['x','y']]],loose:['l1','b','l2']}]])
 for(const resets of [1,2])test(`R19 B Reset${resets>1?' ×2':''}, BOTS ${name} b and back, Undo: z back in the custom order with b in its place`,()=>{
  const {s,w}=custom();for(let i=0;i<resets;i++)w.layout.reset();assert.deepEqual(w.ids('z'),['a','b','c','d']);
  w.show(away);w.show(ub);assert.deepEqual(w.ids('z'),away===hiddenB?['a','b','c','d']:['b','a','c','d'],away===hiddenB?'hiding keeps the slot (R12 O14)':'b returned on top');
  w.layout.undo();assert.deepEqual(w.ids('z'),['d','b','a','c']);restored(w);assert.equal(win(s,ub).view(),w.view());
 });
test('R19 B the same with a new bot arriving too: the new bot on top, b in its place',()=>{
 const {w}=custom();w.layout.reset();w.show(moved);w.show({...ub,folders:[['z',['a','b','c','d','n']],['q',['x','y']]]});w.layout.undo();assert.deepEqual(w.ids('z'),['n','d','b','a','c']);
});
test('R19 B another window dragging b to the top (this window never saw b leave) is a newer order and Undo says so',()=>{
 const {s,w}=custom();w.layout.reset();const B=win(s,ub);drag(B,'b','a');assert.deepEqual(B.ids('z'),['b','a','c','d']);
 w.again();w.layout.undo();assert.deepEqual(w.ids('z'),['b','a','c','d']);assert.match(w.layout.snapshot().announcement,/keep their newer order/);
});
test('R19 B b came back and another window then dragged it lower: newer order kept',()=>{
 const {s,w}=custom();w.layout.reset();w.show(moved);w.show(ub);const B=win(s,ub);drag(B,'b','c',true);assert.deepEqual(B.ids('z'),['a','c','b','d']);
 w.again();w.layout.undo();assert.deepEqual(w.ids('z'),['a','c','b','d']);assert.match(w.layout.snapshot().announcement,/keep their newer order/);
});
test('R19 B while BOTS\' folder list is unreadable nothing counts as having left',()=>{
 const {s,w}=custom();w.layout.reset();
 const raw=make(ub);raw.folderIds=[];raw.folderNames={};raw.sections=[{key:LOOSE,name:'Unassigned',rowKeys:raw.rows.map(r=>r.key)}];raw.rows.forEach(r=>r.sectionKey=LOOSE);
 w.layout.project(raw);w.show(ub);const B=win(s,ub);drag(B,'c','a');w.again();w.layout.undo();assert.deepEqual(w.ids('z'),['c','a','b','d'],'B\'s newer order wins');
});

// ---------------------------------------------------------------- N3 placement and the message
for(const resets of [1,2])test(`R19 N3 Reset${resets>1?' ×2':''}: a bot LAUNCH had filed into the folder that BOTS then moves there goes back to its place, not on top`,()=>{
 const s=shared(),w=win(s,{folders:[['z',['a','b','c']],['q',['e','y']]]});drag(w,'e','b');assert.deepEqual(w.ids('z'),['a','e','b','c']);
 for(let i=0;i<resets;i++)w.layout.reset();assert.deepEqual(w.ids('q'),['e','y']);
 w.show({folders:[['z',['a','b','c','e']],['q',['y']]]});assert.deepEqual(w.ids('z'),['e','a','b','c']);
 w.layout.undo();assert.deepEqual(w.ids('z'),['a','e','b','c']);restored(w);
});
test('R19 N3 a bot hidden before the Reset that returns before Undo goes on top (Verifier U-c), in a custom-ordered folder',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a','b','c','e']]]});drag(w,'e','b');drag(w,'c','a');assert.deepEqual(w.ids('z'),['c','a','e','b']);
 w.show({folders:[['z',['a','b','c']]],hidden:[['e','z']]});assert.deepEqual(w.ids('z'),['c','a','b']);w.layout.reset();w.show({folders:[['z',['a','b','c','e']]]});assert.deepEqual(w.ids('z'),['e','a','b','c']);
 w.layout.undo();assert.deepEqual(w.ids('z'),['e','c','a','b']);restored(w);
});
test('R19 N3 a bot the old order lacked (its filing not restorable: LAUNCH folder deleted) goes on top, as on the plain path',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a','b','x']],['q',['y']]]});onHeader(w,'x','q');drag(w,'b','a');assert.deepEqual(w.ids('z'),['b','a']);assert.deepEqual(w.ids('q'),['x','y']);
 w.layout.reset();w.show({folders:[['z',['a','b','x']]],loose:['y']});w.layout.undo();assert.deepEqual(w.ids('z'),['x','b','a'],'plain path');
 const s2=shared(),v=win(s2,{folders:[['z',['a','b','x']],['q',['y']]]});onHeader(v,'x','q');drag(v,'b','a');
 v.layout.reset();v.show({folders:[['z',['a','b','x','n']]],loose:['y']});assert.deepEqual(v.ids('z'),['n','a','b','x']);
 v.layout.undo();assert.deepEqual(v.ids('z'),['n','x','b','a'],'merged path: x on top with the arrival, not at the bottom');
});
test('R19 message: an arrival into a folder (Unassigned) that did not exist before the Reset is an exact restore: "Launch order restored."',()=>{
 const noLoose={folders:ub.folders},s=shared(),w=win(s,noLoose);drag(w,'d','a');w.layout.reset();w.show({...noLoose,loose:['n']});w.layout.undo();
 assert.deepEqual(w.ids('z'),['d','a','b','c']);assert.deepEqual(w.ids(LOOSE),['n']);restored(w);
});
test('R19 message: a folder another window reordered still says "keep their newer order"',()=>{
 const {s,w}=custom();w.layout.reset();const B=win(s,ub);drag(B,'y','x');w.again();w.layout.undo();assert.deepEqual(w.ids('q'),['y','x']);assert.match(w.layout.snapshot().announcement,/keep their newer order/);
});

// ---------------------------------------------------------------- pane (registerQuickTab, real BOTS records)
const KEYS={sections:'hermes.plugin.hermes-bots.bot-sections-v1',v2:'hermes.plugin.hermes-bots.bot-meta-v2',v1:'hermes.plugin.hermes-bots.bot-meta'};
const flush=async()=>{for(let i=0;i<35;i++)await Promise.resolve();};
const flatten=x=>x&&typeof x==='object'?[x,...(Array.isArray(x.props?.children)?x.props.children:[x.props?.children]).flatMap(flatten)]:[];
test('R19 A pane: custom folder order, Reset, BOTS adds a folder with a bot, ↻, Undo -> custom folder order with the new folder in place; 0 RPC from Undo',async()=>{
 const folders=[['alpha','Alpha'],['zulu','Zulu'],['mike','Mike']],member={alpha:'a1',zulu:'z1',mike:'m1',spike:'s1'};
 const values={},setBots=list=>{values[KEYS.sections]=JSON.stringify(list.map(([id,name])=>({id,name})));values[KEYS.v2]=JSON.stringify(Object.fromEntries(list.map(([id,name])=>['local::'+member[id],{sectionId:id,sectionName:name}])));};
 setBots(folders);let profiles=['a1','z1','m1','default'].map(name=>({name}));
 const e=setup(),previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),rpc=[];
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>{assert.ok(Object.values(KEYS).includes(k));return values[k]??null;},setItem(){assert.fail('foreign write');},removeItem(){assert.fail('foreign delete');}}});
 const original=host.requestProfile,asset=host.request;host.requestProfile=(route,method,...a)=>{rpc.push(method);return method==='profiles.list'?Promise.resolve({profiles:structuredClone(profiles)}):original(route,method,...a);};
 host.request=(...a)=>{rpc.push(a[0]);return asset(...a);};
 registerQuickTab(e.ctx);const model=e.contributions.find(c=>c.area==='panes').render().props.model;await flush();
 const order=()=>model.getSnapshot().roster.sections.map(s=>s.key.slice(8)).filter(k=>k!=='unassigned');
 const header=id=>flatten(QuickPane({model})).find(n=>n.props?.['data-section-key']==='section:'+id);
 const ev=half=>({preventDefault(){},stopPropagation(){},currentTarget:{getBoundingClientRect:()=>({top:0,height:20})},clientY:half==='below'?15:5,dataTransfer:{types:['application/x-hermes-quick-layout'],setData(){},effectAllowed:'',dropEffect:''}});
 try{
  assert.deepEqual(order(),['alpha','zulu','mike']);
  header('mike').props.onDragStart(ev());header('zulu').props.onDragOver(ev('above'));header('zulu').props.onDrop(ev('above'));header('mike').props.onDragEnd(ev());
  assert.deepEqual(order(),['alpha','mike','zulu']);
  model.resetLayout();assert.deepEqual(order(),['alpha','zulu','mike']);
  setBots([['alpha','Alpha'],['spike','Spike'],['zulu','Zulu'],['mike','Mike']]);profiles=[...profiles,{name:'s1'}];await model.refreshRoster();await flush();
  assert.deepEqual(order(),['alpha','spike','zulu','mike']);
  const n=rpc.length;model.undoLayout();assert.deepEqual(order(),['alpha','spike','mike','zulu']);assert.equal(rpc.length,n,'0 RPC from Undo');
  assert.equal(model.getSnapshot().layout.announcement,'Launch order restored.');
 }finally{e.dispose();host.requestProfile=original;host.request=asset;if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage;}
});

test('R19 B a bot BOTS hides after the Reset has not left (it keeps its slot): the folder still restores, with a bot that returned from hiding on top and a filed bot in its place',()=>{
 // reviewer probe review19-ub, part A, case 357 (one event: hide)
 const s=shared(),w=win(s,{folders:[['z',['a2','a0','a1','a3']],['q',['x']]],loose:['a13']});
 drag(w,'a13','a0');assert.deepEqual(w.ids('z'),['a2','a13','a0','a1','a3']);
 w.show({folders:[['z',['a2','a0','a1']],['q',['x']]],loose:['a13'],hidden:[['a3','z']]});w.layout.reset();assert.deepEqual(w.ids('z'),['a2','a0','a1']);
 w.show({folders:[['z',['a2','a0','a1','a3']],['q',['x']]],loose:['a13']});w.show({folders:[['z',['a2','a1','a3']],['q',['x']]],loose:['a13'],hidden:[['a0','z']]});
 assert.deepEqual(w.ids('z'),['a3','a2','a1']);
 w.layout.undo();assert.deepEqual(w.ids('z'),['a3','a2','a13','a1']);restored(w);
});

test('R19 A BOTS reorders or deletes folders after the new folder arrived: still only arrivals, custom order restored',()=>{
 let {s:s1,w}=customFolders();w.layout.reset();w.show(F(['z','p','q','r']));w.show(F(['z','p','r','q']));assert.deepEqual(w.folders(),['z','p','q','r'],'LAUNCH keeps its stored order');
 w.layout.undo();assert.deepEqual(w.folders(),['z','p','r','q'],'p between z and r in BOTS now');restored(w);assert.equal(win(s1,F(['z','p','r','q'])).view(),w.view());
 ({w}=customFolders());w.layout.reset();w.show(F(['z','p','q','r']));w.show(F(['q','z','p','r']));
 w.layout.undo();assert.deepEqual(w.folders(),['p','z','r','q'],'BOTS now has q, z before p and r after it: no such place in [z, r, q], so top');restored(w);
 ({w}=customFolders());w.layout.reset();w.show(F(['z','p','q','r']));w.show(F(['p','q','r']));w.layout.undo();assert.deepEqual(w.folders(),['p','r','q']);restored(w);
});
test('R19 A a folder another window put somewhere else before this window saw it counts as an arrival (limit, by design)',()=>{
 const {s,w}=customFolders();w.layout.reset();const B=win(s,F(['z','p','q','r']));folderMove(B,'p','r',true);w.show(F(['z','p','q','r']));
 w.layout.undo();assert.deepEqual(w.folders(),['z','p','r','q']);
});

test('R19 B a bot that left and that another window then filed back on top is a newer order (probe review19-ub part B, case 4247)',()=>{
 const L={folders:[['z',['a','b','c']],['q',['x']]]},out={folders:[['z',['a','c']],['q',['x','b']]]};
 const s=shared(),w=win(s,L);drag(w,'c','a');assert.deepEqual(w.ids('z'),['c','a','b']);w.layout.reset();
 w.show(out);const B=win(s,out);onHeader(B,'b','z');assert.deepEqual(B.ids('z'),['b','a','c']);
 w.again();w.layout.undo();assert.deepEqual(w.ids('z'),['b','a','c'],'B\'s filing keeps its top place');assert.match(w.layout.snapshot().announcement,/keep their newer order/);
});
test('R19 N3 a bot another window filed back on top of the folder it had been filed in before the Reset stays on top',()=>{
 const L={folders:[['z',['a','b']],['q',['e','y']]]},s=shared(),w=win(s,L);drag(w,'e','b');assert.deepEqual(w.ids('z'),['a','e','b']);
 w.layout.reset();const B=win(s,L);onHeader(B,'e','z');assert.deepEqual(B.ids('z'),['e','a','b']);
 w.again();w.layout.undo();assert.deepEqual(w.ids('z'),['e','a','b']);
});

// ---------------------------------------------------------------- N4: faults no test noticed (review 19), limits pinned
test('R19 N4 (X10) F4: switching connection and back with the same older list does not prune a filing again',()=>{
 const oldL={folders:[['z',['a','n']],['q',['x']],['r',['r1']]]},newL={folders:[['z',['a']],['q',['n','x']],['r',['r1']]]};
 const s=shared(),A=win(s,oldL),B=win(s,newL);onHeader(B,'n','r');A.again();assert.equal(s.read().overrides?.c1,undefined,'the accepted limit, once');
 B.again();onHeader(B,'n','r');assert.deepEqual(s.read().overrides.c1,{n:{to:'section:r',from:'section:q'}});
 A.again();assert.deepEqual(s.read().overrides.c1,{n:{to:'section:r',from:'section:q'}},'same stale list re-rendered: not pruned again (R18 F4)');
 A.show({conn:'c2',folders:[['m',['m1']]]});A.show(oldL);
 assert.deepEqual(s.read().overrides.c1,{n:{to:'section:r',from:'section:q'}},'c1\'s list shape is c1\'s own');
});
test('R19 N4 (X11) several arrivals keep their stored order when the rest is restored',()=>{
 const L={folders:[['z',['a','b','c']]]},s=shared(),w=win(s,L);drag(w,'c','a');w.layout.reset();
 w.show({folders:[['z',['a','b','c','n1']]]});w.show({folders:[['z',['a','b','c','m0','n1']]]});assert.deepEqual(w.ids('z'),['m0','n1','a','b','c']);
 const B=win(s,{folders:[['z',['a','b','c','m0','n1']]]});drag(B,'n1','m0');assert.deepEqual(B.ids('z'),['n1','m0','a','b','c']);
 w.again();w.layout.undo();assert.deepEqual(w.ids('z'),['n1','m0','c','a','b'],'arrivals reordered among themselves keep that order');restored(w);
});
test('R19 N4 (N1, limit, unchanged) a drag in another window whose other bot then leaves counts as only a departure',()=>{
 const L={folders:[['z',['a4','a2','a3']],['q',['x']]]},s=shared(),w=win(s,L);drag(w,'a2','a4');drag(w,'a3','a4');assert.deepEqual(w.ids('z'),['a2','a3','a4']);
 w.layout.reset();assert.deepEqual(w.ids('z'),['a4','a2','a3']);const B=win(s,L);drag(B,'a2','a3',true);assert.deepEqual(B.ids('z'),['a4','a3','a2']);
 const out={folders:[['z',['a4','a2']],['q',['x','a3']]]};B.show(out);w.show(out);w.layout.undo();assert.deepEqual(w.ids('z'),['a2','a4'],'review 19 N1: no pair B set is reversed (a3 left)');
});
