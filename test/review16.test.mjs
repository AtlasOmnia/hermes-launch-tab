import './stubs/register.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,host} from './stubs/sdk.mjs';
const {registerQuickTab}=await import('../src/host-adapter.mjs');
const {QuickPane}=await import('../src/pane.mjs');
const {createQuickLayout,LAYOUT_KEY,HIDDEN_KEY}=await import('../src/sections.mjs');
// REVIEW16 follow-up: D1 (a window with an older bot list never removes a filing of a bot it has not seen deleted),
// D2 (failing storage: a drop whose bot BOTS moved during the drag keeps its place), D3 (status text never shifts the
// rows and adds no blank line), C4 (a Reset that changes nothing ends the earlier Reset's Undo: no stale Undo).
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

// ---------------------------------------------------------------- D1
const older={folders:[['z',['a','b']],['q',['x']]]},newer={folders:[['z',['a','b']],['q',['x']]],loose:['n']};
test('R16 D1 M4: a window with an older list (no bot n) re-rendering never removes n\'s filing made in another window; 0 writes by it',()=>{
 const s=shared(),A=win(s,older),B=win(s,newer);
 assert.equal(onHeader(B,'n','q'),true);assert.deepEqual(ov(s),{n:{to:'section:q',from:LOOSE}});
 const n=A.door.writes;for(let i=0;i<5;i++)A.again();
 assert.deepEqual(ov(s),{n:{to:'section:q',from:LOOSE}});assert.equal(A.door.writes,n,'the stale window writes nothing');
 A.layout.toggle('section:z');assert.deepEqual(ov(s),{n:{to:'section:q',from:LOOSE}},'an action in the stale window keeps it too');
 A.show(newer);assert.deepEqual(A.ids('q'),['n','x'],'once A sees n, it shows the filing');
});
test('R16 D1 the same with the other window filing again and again while the stale window keeps re-rendering',()=>{
 const s=shared(),A=win(s,older),B=win(s,newer);
 for(let i=0;i<4;i++){onHeader(B,'n',i%2?'z':'q');A.again();A.layout.toggle('section:q');assert.ok(ov(s)?.n,'kept, round '+i);}
});
test('R16 D1 a list that arrives without a filed bot (deleted in BOTS) still removes its filing, once, in one window (M5)',()=>{
 const s=shared(),A=win(s,newer);onHeader(A,'n','q');const n=A.door.writes;
 A.show(older);assert.equal(ov(s),undefined);assert.equal(A.door.writes,n+1);A.again();A.show(older);assert.equal(A.door.writes,n+1);
});
test('R16 D1 a freshly opened window whose list lacks a filed bot removes the filing (bot deleted while no window was open)',()=>{
 const s=shared(),A=win(s,newer);onHeader(A,'n','q');assert.ok(ov(s).n);
 win(s,older);assert.equal(ov(s),undefined);
});
test('R16 D1 delete, recreate, file again elsewhere: a window that saw the deletion but not the recreation keeps the new filing',()=>{
 const s=shared(),A=win(s,newer),B=win(s,newer);onHeader(B,'n','q');
 A.show(older);assert.equal(ov(s),undefined,'A saw n deleted');
 B.show(newer);onHeader(B,'n','z');assert.deepEqual(ov(s),{n:{to:'section:z',from:LOOSE}},'n recreated and filed again');
 for(let i=0;i<3;i++)A.again();A.layout.toggle('section:z');assert.deepEqual(ov(s),{n:{to:'section:z',from:LOOSE}});
});
test('R16 D1 the same when the new filing is identical to the removed one and the stale window then drags (rebuilds its document)',()=>{
 const s=shared(),A=win(s,newer),B=win(s,newer);onHeader(B,'n','q');
 A.show(older);assert.equal(ov(s),undefined);
 B.show(newer);onHeader(B,'n','q');assert.deepEqual(ov(s),{n:{to:'section:q',from:LOOSE}});
 A.again();assert.equal(drag(A,'b','a'),true);assert.deepEqual(A.ids('z'),['b','a']);assert.deepEqual(ov(s),{n:{to:'section:q',from:LOOSE}},'kept through the stale window\'s drag');
});
test('R16 D1 loading, failed, empty lists and an unreadable BOTS folder list remove nothing',()=>{
 const s=shared(),A=win(s,newer);onHeader(A,'n','q');
 for(const spec of [{...older,status:'loading'},{...older,status:'error'},{conn:'c1'}])A.show(spec);assert.ok(ov(s).n);
 const raw=make(older);raw.folderIds=[];raw.folderNames={};raw.sections=[{key:LOOSE,name:'Unassigned',rowKeys:raw.rows.map(r=>r.key)}];raw.rows.forEach(r=>r.sectionKey=LOOSE);
 A.layout.project(raw);assert.ok(ov(s).n,'BOTS folder list unreadable: nothing judged');
});
test('R16 D1 failing storage: the removal of a deleted bot\'s filing is kept and saved on recovery; a reload agrees',()=>{
 const s=shared(),A=win(s,newer);onHeader(A,'n','q');A.door.fail=true;A.show(older);assert.ok(ov(s).n,'not saved yet');
 A.door.fail=false;A.layout.toggle('section:z');assert.equal(ov(s),undefined);assert.equal(win(s,older).view(),A.view());
});

// ---------------------------------------------------------------- D2
// M7: storage failing, BOTS moves the dragged bot to Unassigned during its drag; dropped below l1.
const before={folders:[['z',['work','b']]],loose:['l1','l2']},during={folders:[['z',['b']]],loose:['work','l1','l2']};
function d2(fail,mode,viaLoading){
 const s=shared(),w=win(s,before);w.door.fail=fail;
 // viaLoading: the refresh first republishes the new rows as 'loading', then 'ready' (as the reviewer's harness does).
 w.layout.begin('bot',key('c1','work'));if(viaLoading)w.show({...during,status:'loading'});w.show(during);assert.equal(w.layout.snapshot().drag?.section,LOOSE);
 if(mode==='row'){w.layout.hover('bot',key('c1','l1'),true);assert.equal(w.layout.drop('bot',key('c1','l1'),true),true);}
 else{w.layout.hover('folder','section:z');assert.equal(w.layout.drop('folder','section:z'),true);}
 w.layout.end();return {s,w};
}
for(const viaLoading of [false,true])for(const mode of ['row','header'])test('R16 D2 failing storage: a drop ('+mode+(viaLoading?', refresh via loading':'')+') whose bot BOTS moved during the drag keeps its place after recovery and reload, like a saving window',()=>{
 const twin=d2(false,mode,viaLoading),{s,w}=d2(true,mode,viaLoading),want=mode==='row'?['l1','work','l2']:null;
 if(want)assert.deepEqual(w.ids(LOOSE),want);else assert.deepEqual(w.ids('z'),['work','b']);
 assert.equal(w.view(),twin.w.view(),'failing window shows what the saving twin shows');
 w.again();assert.equal(w.view(),twin.w.view());
 w.door.fail=false;w.layout.toggle('section:z');w.layout.toggle('section:z');twin.w.layout.toggle('section:z');twin.w.layout.toggle('section:z');
 assert.equal(w.layout.snapshot().message,'');assert.equal(w.view(),twin.w.view(),'after recovery');
 if(want)assert.deepEqual(w.ids(LOOSE),want);assert.equal(win(s,during).view(),w.view(),'a reload agrees');
 assert.deepEqual(s.read(),twin.s.read(),'same stored document as the saving twin');
});

// ---------------------------------------------------------------- C4
// Folder z: the user put d on top; BOTS then deletes b (its slot is remembered). Reset, then Reset again (changes nothing:
// the first Reset's Undo stays offered, R9 V3), then that stale Undo; later BOTS recreates b.
function c4(stale){
 const s=shared(),w=win(s,{folders:[['z',['a','b','c','d']]]});drag(w,'d','a');assert.deepEqual(w.ids('z'),['d','a','b','c']);
 w.show({folders:[['z',['a','c','d']]]});assert.deepEqual(w.ids('z'),['d','a','c']);
 w.layout.reset();assert.deepEqual(w.ids('z'),['a','c','d']);
 if(stale){w.layout.reset();assert.equal(w.layout.snapshot().canUndo,true,'the double Reset keeps the Undo (R9 V3)');}
 w.layout.undo();assert.deepEqual(w.ids('z'),['d','a','c'],'Undo restores the shown order');
 w.show({folders:[['z',['a','b','c','d']]]});return {s,w};
}
test('R16 C4 a stale Undo (after a Reset that changed nothing) does not bring back slots of bots not shown: a returning bot goes on top',()=>{
 const {w}=c4(true);assert.deepEqual(w.ids('z'),['b','d','a','c']);
});
test('R16 C4 the same for a folder not shown when the stale Undo is pressed (its only bot deleted): the returning bot goes on top',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a']],['q',['x','b']]]});drag(w,'b','x');assert.deepEqual(w.ids('q'),['b','x']);
 w.show({folders:[['z',['a']],['q',['x']]]});w.show({folders:[['z',['a']],['q',[]]]});assert.equal(w.ids('q'),undefined,'q not shown');
 w.layout.reset();w.layout.reset();w.layout.undo();
 w.show({folders:[['z',['a']],['q',['x','b','n']]]});assert.deepEqual(w.ids('q'),['x','b','n'],'all return as arrivals, in BOTS order');
});
test('R16 C4 an Undo right after its Reset still restores exactly, remembered slots included (unchanged)',()=>{
 const {w}=c4(false);assert.deepEqual(w.ids('z'),['d','a','b','c']);
 const s=shared(),v=win(s,{folders:[['z',['a','b','c']],['q',['x','y']]]});drag(v,'c','a');onHeader(v,'b','q');const view=v.view(),doc=JSON.stringify(s.read());
 v.layout.reset();v.layout.undo();assert.equal(v.view(),view);assert.equal(JSON.stringify(s.read()),doc);
});

// ---------------------------------------------------------------- D3 (pane)
const flush=async()=>{for(let i=0;i<35;i++)await Promise.resolve();};
const flatten=x=>x&&typeof x==='object'?[x,...(Array.isArray(x.props?.children)?x.props.children:[x.props?.children]).flatMap(flatten)]:[];
test('R16 D3 pane: the status text sits in the BOTS heading row (one line, 18 px min); nothing between the help line and the first folder',async()=>{
 const e=setup(),WORK='sec-u',values={'hermes.plugin.hermes-bots.bot-sections-v1':JSON.stringify([{id:WORK,name:'WORK'}])};
 const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>values[k]??null,setItem(){assert.fail('foreign write');}}});
 const original=host.requestProfile;host.requestProfile=(route,method,...a)=>method==='profiles.list'?Promise.resolve({profiles:[{name:'one',ui_meta:{'hermes-bots':{sectionId:WORK,sectionName:'WORK'}}},{name:'two'}]}):original(route,method,...a);
 registerQuickTab(e.ctx);const model=e.contributions.find(c=>c.area==='panes').render().props.model;await flush();
 try{
  const render=()=>flatten(QuickPane({model}));
  const shape=()=>{const bots=render().find(n=>n.type==='section'&&n.props['aria-label']==='Bots'),kids=bots.props.children.filter(c=>c!==null),at=kids.findIndex(c=>c?.type==='section');
   return {above:kids.slice(0,at).map(c=>c.type+(c.props?.id?'#help':'')),heading:kids[0].props.children.map(c=>c?.type)};};
  const ready=shape();assert.deepEqual(ready.above,['div','span#help'],'heading row, help line, then the first folder');
  const status=()=>render().find(n=>n.props?.['data-roster-line']);
  assert.ok(ready.heading.includes('span'),'status inside the heading row');
  const st=status().props.style;assert.equal(st.minHeight,'18px');assert.equal(st.whiteSpace,'nowrap');assert.equal(status().props.role,'status');
  const pending=model.refreshRoster();let loading=null;
  for(let i=0;i<35&&!loading;i++){await Promise.resolve();if(model.getSnapshot().roster.status==='loading')loading=shape();}
  assert.ok(loading);assert.equal(status().props.children,'Loading bots…');assert.deepEqual(loading,ready,'same structure while loading');
  await pending;await flush();assert.equal(status().props.children,'');
 }finally{e.dispose();host.requestProfile=original;if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage;}
});
