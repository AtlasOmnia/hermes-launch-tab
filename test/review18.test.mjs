import './stubs/register.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,host} from './stubs/sdk.mjs';
const {registerQuickTab}=await import('../src/host-adapter.mjs');
const {QuickPane}=await import('../src/pane.mjs');
const {createQuickLayout,LAYOUT_KEY,HIDDEN_KEY}=await import('../src/sections.mjs');
// REVIEW18 / Verifier 12 follow-up: U-b (Undo after a BOTS arrival into a custom-ordered folder restores that folder's
// order with the arrival on top), F1-F3 (E3c and stale-Undo edge cases), F4 (a filing BOTS overruled stays dropped),
// F5 (rules no test pinned).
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
  ids:(f='z')=>sections.find(s=>s.key===sk(f))?.rowKeys.map(x=>JSON.parse(x)[1]),view:()=>JSON.stringify(sections.map(s=>[s.key,s.rowKeys,s.collapsed]))};
 return w;
}
function drag(w,from,to,after=false){w.layout.begin('bot',key(w.conn,from));w.layout.hover('bot',key(w.conn,to),after);const r=w.layout.drop('bot',key(w.conn,to),after);w.layout.end();return r;}
function onHeader(w,from,folder){w.layout.begin('bot',key(w.conn,from));w.layout.hover('folder',sk(folder));const r=w.layout.drop('folder',sk(folder));w.layout.end();return r;}
const ov=(s,c='c1')=>s.read()?.overrides?.[c];


const ub={folders:[['z',['a','b','c','d']],['q',['x','y']]],loose:['l1','l2']};
function custom(){const s=shared(),w=win(s,ub);drag(w,'d','a');drag(w,'y','x');assert.deepEqual(w.ids('z'),['d','a','b','c']);assert.deepEqual(w.ids('q'),['y','x']);return {s,w};}
// ---------------------------------------------------------------- U-b (Verifier 12 F1)
for(const [name,after] of [
 ['a new bot BOTS-filed into the folder',{folders:[['z',['a','b','c','d','n']],['q',['x','y']]],loose:['l1','l2']}],
 ['an existing bot BOTS-moved into the folder',{folders:[['z',['a','l1','b','c','d']],['q',['x','y']]],loose:['l2']}],
])for(const resets of [1,2])test(`R18 U-b Reset${resets>1?', Reset':''}, ${name}, Undo: the arrival on top, the rest of that folder back in the custom order`,()=>{
 const {s,w}=custom();for(let i=0;i<resets;i++)w.layout.reset();assert.deepEqual(w.ids('z'),['a','b','c','d']);
 w.show(after);const arrival=after.folders[0][1].find(p=>!['a','b','c','d'].includes(p));assert.deepEqual(w.ids('z'),[arrival,'a','b','c','d']);
 w.layout.undo();assert.deepEqual(w.ids('z'),[arrival,'d','a','b','c']);assert.deepEqual(w.ids('q'),['y','x'],'other folders restored');
 assert.doesNotMatch(w.layout.snapshot().announcement,/keep their newer order/);
 assert.equal(win(s,after).view(),w.view(),'a reload agrees');
});
test('R18 U-b the same with storage failing at the Undo equals a saving twin after recovery',()=>{
 const after=ub.folders.map(([id,ps])=>[id,id==='z'?[...ps,'n']:ps]),spec={...ub,folders:after};
 const run=fail=>{const {s,w}=custom();w.layout.reset();w.show(spec);w.door.fail=fail;w.layout.undo();w.door.fail=false;w.layout.toggle('section:q');w.layout.toggle('section:q');return {s,w};};
 const T=run(false),F=run(true);assert.deepEqual(F.w.ids('z'),['n','d','a','b','c']);assert.equal(F.w.view(),T.w.view());assert.deepEqual(F.s.read(),T.s.read());
});
test('R18 U-b a folder reordered in another window after the Reset keeps the newer order (unchanged), and Undo says so',()=>{
 const {s:st,w}=custom(),after={...ub,folders:[['z',['a','b','c','d','n']],['q',['x','y']]]};w.layout.reset();w.show(after);
 const B=win(st,after);assert.deepEqual(B.ids('z'),['n','a','b','c','d']);drag(B,'c','n');assert.deepEqual(B.ids('z'),['c','n','a','b','d']);
 w.again();w.layout.undo();assert.deepEqual(w.ids('z'),['c','n','a','b','d']);assert.deepEqual(w.ids('q'),['y','x']);assert.match(w.layout.snapshot().announcement,/keep their newer order/);
});
test('R18 U-b a move in this window after the Reset ends the Undo (unchanged)',()=>{
 const {w}=custom();w.layout.reset();w.show({...ub,folders:[['z',['a','b','c','d','n']],['q',['x','y']]]});drag(w,'c','n');
 assert.equal(w.layout.snapshot().canUndo,false);w.layout.undo();assert.deepEqual(w.ids('z'),['c','n','a','b','d']);
});
test('R18 U-b a bot that left the folder after the Reset does not block the restore',()=>{
 const {w}=custom();w.layout.reset();w.show({...ub,folders:[['z',['a','b','d','n']],['q',['x','y']]],loose:['l1','l2','c']});
 w.layout.undo();assert.deepEqual(w.ids('z'),['n','d','a','b']);
});

// ---------------------------------------------------------------- pane (registerQuickTab, real BOTS records)
const KEYS={sections:'hermes.plugin.hermes-bots.bot-sections-v1',v2:'hermes.plugin.hermes-bots.bot-meta-v2',v1:'hermes.plugin.hermes-bots.bot-meta'};
const ZULU='sec-zulu',ui=(name,extra)=>extra===undefined?{name}:{name,ui_meta:{'hermes-bots':extra}};
const flush=async()=>{for(let i=0;i<35;i++)await Promise.resolve();};
const flatten=x=>x&&typeof x==='object'?[x,...(Array.isArray(x.props?.children)?x.props.children:[x.props?.children]).flatMap(flatten)]:[];
test('R18 U-b pane: custom Zulu order, Reset, a new bot BOTS-filed into Zulu, Undo -> [N, custom order]; 0 RPC from layout actions',async()=>{
 const zulu=['cold1','warm3','noroute','noavatar'],values={[KEYS.sections]:JSON.stringify([{id:ZULU,name:'Zulu'}])};
 const meta=names=>Object.fromEntries(names.map((n,i)=>['local::'+n,{sectionId:ZULU,sectionName:'Zulu',created:1000-i}]));values[KEYS.v2]=JSON.stringify(meta(zulu));
 let profiles=[...zulu,'default','one'].map(n=>ui(n));
 const e=setup(),previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),rpc=[];
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>{assert.ok(Object.values(KEYS).includes(k));return values[k]??null;},setItem(){assert.fail('foreign write');},removeItem(){assert.fail('foreign delete');}}});
 const original=host.requestProfile,asset=host.request;host.requestProfile=(route,method,...a)=>{rpc.push(method);return method==='profiles.list'?Promise.resolve({profiles:structuredClone(profiles)}):original(route,method,...a);};
 host.request=(...a)=>{rpc.push(a[0]);return asset(...a);};
 registerQuickTab(e.ctx);const model=e.contributions.find(c=>c.area==='panes').render().props.model;await flush();
 const k=p=>JSON.stringify(['local',p]),rows=()=>model.getSnapshot().roster.sections.find(s=>s.key==='section:'+ZULU).rowKeys.map(x=>JSON.parse(x)[1]);
 const node=p=>flatten(QuickPane({model})).find(n=>n.props?.['data-bot-key']===k(p));
 const ev=half=>({preventDefault(){},stopPropagation(){},currentTarget:{getBoundingClientRect:()=>({top:0,height:20})},clientY:half==='below'?15:5,dataTransfer:{types:['application/x-hermes-quick-layout'],setData(){},effectAllowed:'',dropEffect:''}});
 try{
  assert.deepEqual(rows(),zulu);
  node('cold1').props.onDragStart(ev());node('noavatar').props.onDragOver(ev('below'));node('noavatar').props.onDrop(ev('below'));node('cold1').props.onDragEnd(ev());
  const customOrder=['warm3','noroute','noavatar','cold1'];assert.deepEqual(rows(),customOrder);
  const before=rpc.length;model.resetLayout();assert.deepEqual(rows(),zulu);
  profiles=[...profiles,ui('N')];values[KEYS.v2]=JSON.stringify(meta([...zulu,'N']));await model.refreshRoster();await flush();
  assert.deepEqual(rows(),['N',...zulu]);
  const mid=rpc.length;model.undoLayout();assert.deepEqual(rows(),['N',...customOrder]);
  assert.equal(rpc.length,mid,'0 RPC from Undo');assert.ok(rpc.slice(before).every(m=>m==='profiles.list'||m==='profiles.get_asset'),'only the refresh requested');
 }finally{e.dispose();host.requestProfile=original;host.request=asset;if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage;}
});

// ---------------------------------------------------------------- F1-F3 (dev-critic cases G1, G2, G7b, G8)
const older={folders:[['z',['a','b']],['q',['x']]],loose:['l1']},newer={folders:[['z',['a','b']],['q',['x']]],loose:['l1','n']};
test('R18 F1 G1: a window whose list predates bot n presses Reset, then Undo: the live filing of n (made in another window) is restored',()=>{
 const s=shared(),A=win(s,older),B=win(s,newer);onHeader(B,'n','q');assert.ok(ov(s).n);
 A.layout.reset();assert.equal(ov(s),undefined);A.layout.undo();assert.deepEqual(ov(s),{n:{to:'section:q',from:LOOSE}});
 B.show(newer);assert.deepEqual(B.ids('q'),['n','x']);
});
test('R18 F1 E3c still holds: Reset, the filed bot deleted, Undo -> not restored (the window had the bot at the Reset)',()=>{
 const s=shared(),A=win(s,newer);onHeader(A,'n','q');onHeader(A,'l1','z');A.layout.reset();A.show(older);A.layout.undo();
 assert.deepEqual(ov(s),{l1:{to:'section:z',from:LOOSE}});
});
test('R18 F2 G2: failing storage, the deleted-bot rule is decided when Undo is pressed, not re-decided at replay',()=>{
 const run=fail=>{const s=shared(),w=win(s,newer);onHeader(w,'n','q');drag(w,'b','a');w.layout.reset();w.show(older);
  w.door.fail=fail;w.layout.undo();w.show(newer);assert.deepEqual(w.ids(LOOSE),['n','l1'],'recreated n on top of Unassigned');
  drag(w,'x','x');onHeader(w,'l1','z');onHeader(w,'l1',LOOSE);w.door.fail=false;w.layout.toggle('section:q');w.layout.toggle('section:q');return {s,w};};
 const T=run(false),F=run(true);assert.deepEqual(F.w.ids(LOOSE),T.w.ids(LOOSE));assert.equal(F.w.view(),T.w.view());assert.deepEqual(F.s.read(),T.s.read());
 assert.equal(F.w.layout.snapshot().message,'');assert.deepEqual(F.w.ids('q'),['x']);
});
test('R18 F3 G8: Reset, Reset, Undo while the list is in error (no rows) is exact once the list loads',()=>{
 const {s,w}=custom(),view=w.view(),doc=JSON.stringify(s.read());
 w.show({status:'error'});w.layout.reset();w.layout.reset();w.layout.undo();w.show(ub);
 assert.equal(w.view(),view);assert.equal(JSON.stringify(s.read()),doc);
});
test('R18 F3 G7b: Reset, Reset, Undo while BOTS\' folder list is unreadable (everyone in Unassigned) is exact once readable',()=>{
 const {s,w}=custom();onHeader(w,'l1','q');const view=w.view(),doc=JSON.stringify(s.read());
 w.layout.reset();w.layout.reset();
 const raw=make(ub);raw.folderIds=[];raw.folderNames={};raw.sections=[{key:LOOSE,name:'Unassigned',rowKeys:raw.rows.map(r=>r.key)}];raw.rows.forEach(r=>r.sectionKey=LOOSE);
 w.layout.project(raw);w.layout.undo();w.show(ub);assert.equal(w.view(),view);assert.equal(JSON.stringify(s.read()),doc);
});

// ---------------------------------------------------------------- F4 (dev-critic case T1)
test('R18 F4 T1: a filing BOTS overruled a second time stays dropped (stored too), so it cannot come back',()=>{
 const f=(fz,fq,fr,loose)=>({folders:[['z',fz],['q',fq],['r',fr]],loose});
 const s=shared(),w=win(s,f(['z1'],['q1'],['r1'],['a5','l1']));
 w.show(f(['z1'],['a5','q1'],['r1'],['l1']));onHeader(w,'a5','r');assert.deepEqual(ov(s),{a5:{to:'section:r',from:'section:q'}});
 w.show(f(['z1'],['q1'],['r1'],['a5','l1']));assert.equal(ov(s),undefined,'BOTS won once');
 onHeader(w,'a5','r');assert.deepEqual(ov(s),{a5:{to:'section:r',from:LOOSE}});
 w.show(f(['z1'],['a5','q1'],['r1'],['l1']));assert.deepEqual(w.ids('q'),['a5','q1']);assert.equal(ov(s),undefined,'BOTS won again: dropped in storage too');
 w.show(f(['z1'],['q1'],['r1'],['a5','l1']));assert.deepEqual(w.ids(LOOSE),['a5','l1']);assert.deepEqual(w.ids('r'),['r1']);
 assert.equal(win(s,f(['z1'],['q1'],['r1'],['a5','l1'])).view(),w.view(),'a new window agrees');
});
test('R18 F4 failing storage still tries each first-sight snapshot once (no write per re-render)',()=>{
 const s=shared(),w=win(s,ub);w.door.fail=true;const tries=()=>w.door.writes+w.door.failed;let failed=0;
 const set=w.door.set.bind(w.door);w.door.set=(k,v)=>{failed++;return set(k,v);};
 w.show({...ub,loose:['l1','l2','n']});const n=failed;w.again();w.again();w.show({...ub,loose:['l1','l2','n']});assert.equal(failed,n,'no retry by re-rendering');
});

// ---------------------------------------------------------------- F5 (mutations M4, M8 of review 18)
test('R18 F5 a filing made after the Reset (in another window) of a bot the Undo window never listed is kept by the Undo',()=>{
 const s=shared(),A=win(s,older),B=win(s,newer);A.layout.reset();onHeader(B,'n','q');A.layout.undo();assert.deepEqual(ov(s),{n:{to:'section:q',from:LOOSE}});
});
test('R18 F5 the deleted-bot rule uses this connection\'s list, not another connection\'s',()=>{
 const s=shared(),w=win(s,{conn:'c2',...older});w.show(newer);onHeader(w,'n','q');w.layout.reset();w.layout.undo();
 assert.deepEqual(ov(s),{n:{to:'section:q',from:LOOSE}},'n is in c1\'s list; c2\'s list (first seen) lacks it');
});

// ---------------------------------------------------------------- F5: mutations of this pass that the tests above missed
test('R18 F5 U-b an arrival another window moved off the top is a user change: the newer order is kept and Undo says so',()=>{
 const {s:st,w}=custom(),after={...ub,folders:[['z',['a','b','c','d','n']],['q',['x','y']]]};w.layout.reset();w.show(after);
 const B=win(st,after);drag(B,'n','d',true);assert.deepEqual(B.ids('z'),['a','b','c','d','n']);
 w.again();w.layout.undo();assert.deepEqual(w.ids('z'),['a','b','c','d','n']);assert.match(w.layout.snapshot().announcement,/keep their newer order/);
});
test('R18 F5 U-b a bot that left the folder is not remembered there: when BOTS moves it back it goes on top',()=>{
 const {w}=custom();w.layout.reset();w.show({...ub,folders:[['z',['a','b','d','n']],['q',['x','y']]],loose:['l1','l2','c']});w.layout.undo();
 assert.deepEqual(w.ids('z'),['n','d','a','b']);w.show({...ub,folders:[['z',['a','b','c','d','n']],['q',['x','y']]]});assert.deepEqual(w.ids('z'),['c','n','d','a','b']);
});
test('R18 F5 U-b with a stale Undo the remembered slot of a hidden bot is dropped as before (it returns on top)',()=>{
 const s=shared(),base={folders:[['z',['a','b','c','d','e']],['q',['x']]]},w=win(s,base);drag(w,'d','a');assert.deepEqual(w.ids('z'),['d','a','b','c','e']);
 const hid={folders:[['z',['a','b','c','d']],['q',['x']]],hidden:[['e','z']]};w.show(hid);w.layout.reset();w.layout.reset();
 w.show({folders:[['z',['a','b','c','d','n']],['q',['x']]],hidden:[['e','z']]});w.layout.undo();assert.deepEqual(w.ids('z'),['n','d','a','b','c']);
 w.show({folders:[['z',['a','b','c','d','e','n']],['q',['x']]]});assert.deepEqual(w.ids('z'),['e','n','d','a','b','c']);
});
test('R18 F3 G8 (folder list readable, no rows loaded): Reset, Reset, Undo keeps the arrangement',()=>{
 const {s,w}=custom(),view=w.view(),doc=JSON.stringify(s.read());
 w.layout.reset();w.layout.reset();
 w.layout.project({status:'error',line:'',connectionId:'c1',rows:[],hiddenRows:[],hiddenCount:0,sections:[],folderIds:['section:z','section:q'],folderNames:{'section:z':'Z','section:q':'Q'}});
 w.layout.undo();w.show(ub);assert.equal(w.view(),view);assert.equal(JSON.stringify(s.read()),doc);
});
test('R18 F5 a filing made after the Reset of a bot this window saw deleted (then recreated elsewhere) is kept by the Undo',()=>{
 const s=shared(),A=win(s,newer),B=win(s,newer);onHeader(A,'l1','z');A.layout.reset();A.show(older);
 B.show(older);B.show(newer);onHeader(B,'n','q');A.layout.undo();assert.deepEqual(ov(s),{n:{to:'section:q',from:LOOSE}});
});

// R18 F4 note: a window still holding an older BOTS list (older BOTS folder for a filed bot) applies its BOTS view again
// when its document changes (another window files again) — pre-existing on 5354f492 and earlier, the accepted
// two-window BOTS-wins limit. The F4 arrival count does not widen it (two-window harness 236 against 251).
test('R18 F4 (limit, unchanged) the stale window applies its older BOTS view again when it acts',()=>{
 const oldL={folders:[['z',['a','n']],['q',['x']],['r',['r1']]]},newL={folders:[['z',['a']],['q',['n','x']],['r',['r1']]]};
 const s=shared(),A=win(s,oldL),B=win(s,newL);onHeader(B,'n','r');A.again();onHeader(B,'n','r');A.layout.toggle('section:z');
 assert.equal(ov(s),undefined);
});
