import './stubs/register.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,host} from './stubs/sdk.mjs';
const {registerQuickTab}=await import('../src/host-adapter.mjs');
const {QuickPane}=await import('../src/pane.mjs');
const {createQuickLayout,LAYOUT_KEY,HIDDEN_KEY}=await import('../src/sections.mjs');
// REVIEW17 follow-up: E1 (Reset, Reset, Undo is exact with filed bots), E2 (the error text never widens the BOTS heading
// row), E5 (another connection's Reset does not make this connection's Undo stale), E6 (rules no test pinned).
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


// ---------------------------------------------------------------- E1 / E5
const spec2={folders:[['z',['a','b','c']],['q',['x','y']]],loose:['l1','l2']};
function arranged(conn='c1'){const s=shared(),w=win(s,{conn,...spec2});drag(w,'b','a');onHeader(w,'c','q');drag(w,'l2','y',true);drag(w,'x','y',true);return {s,w};}
test('R17 E1 Reset, Reset, Undo restores the exact view and document, filed bots included (one window, working storage)',()=>{
 const {s,w}=arranged(),view=w.view(),doc=JSON.stringify(s.read());
 assert.deepEqual(w.ids('q'),['c','y','x','l2']);assert.deepEqual(w.ids('z'),['b','a']);
 w.layout.reset();w.layout.reset();assert.equal(w.layout.snapshot().canUndo,true);w.layout.undo();
 assert.equal(w.view(),view);assert.equal(JSON.stringify(s.read()),doc);assert.match(w.layout.snapshot().announcement,/restored/);
});
test('R17 E1 the same with a third Reset and with storage failing during the second Reset',()=>{
 let {s,w}=arranged();let view=w.view(),doc=JSON.stringify(s.read());
 w.layout.reset();w.layout.reset();w.layout.reset();w.layout.undo();assert.equal(w.view(),view);assert.equal(JSON.stringify(s.read()),doc);
 ({s,w}=arranged());view=w.view();doc=JSON.stringify(s.read());
 w.layout.reset();w.door.fail=true;w.layout.reset();w.door.fail=false;w.layout.undo();assert.equal(w.view(),view);assert.equal(JSON.stringify(s.read()),doc);
});
test('R17 E5 a Reset on another connection that changes nothing leaves this connection\'s Undo exact',()=>{
 const {s,w}=arranged(),view=w.view(),doc=JSON.stringify(s.read()).length;
 w.layout.reset();w.show({conn:'c2',...spec2});w.layout.reset();w.show(spec2);
 assert.equal(w.layout.snapshot().canUndo,true);w.layout.undo();assert.equal(w.view(),view);
});

test('R17 E3c Reset, the filed bot is deleted in BOTS, Undo: the deleted bot\'s filing is not restored; the other filings are',()=>{
 const s=shared(),w=win(s,{...spec2,loose:['l1','l2','n']});onHeader(w,'n','q');onHeader(w,'l1','z');
 w.layout.reset();w.show(spec2);w.layout.undo();
 assert.deepEqual(ov(s),{l1:{to:'section:z',from:LOOSE}});assert.deepEqual(w.ids('z'),['l1','a','b','c']);
 w.show({...spec2,loose:['l1','l2','n']});assert.deepEqual(w.ids(LOOSE),['n','l2'],'recreated n shows in its BOTS folder, on top');
});

test('R17 E5 a no-op Reset on another connection does not make this Undo stale: a hidden bot keeps its remembered slot',()=>{
 const run=other=>{
  const s=shared(),w=win(s,{folders:[['z',['a','b','c']]]});drag(w,'c','b');assert.deepEqual(w.ids('z'),['a','c','b']);
  w.show({folders:[['z',['a','b']]],hidden:[['c','z']]});w.layout.reset();
  if(other){w.show({conn:'c2',folders:[['z',['a','b']]]});w.layout.reset();}
  w.show({folders:[['z',['a','b']]],hidden:[['c','z']]});w.layout.undo();
  w.show({folders:[['z',['a','b','c']]]});return w.ids('z');
 };
 assert.deepEqual(run(false),['a','c','b'],'plain Reset, Undo: c returns to its slot');
 assert.deepEqual(run(true),['a','c','b'],'the same after a no-op Reset on connection 2');
});

// ---------------------------------------------------------------- E6 rules no test pinned
test('R17 E6 an ordinary drag never writes, even when a refresh during it brings a new bot; the first sight is written after the drag',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a','b']]],loose:['l1']}),n=s.writes;
 w.layout.begin('bot',key('c1','a'));w.show({folders:[['z',['n','a','b']]],loose:['l1','m']});w.show({folders:[['z',['n','a','b']]],loose:['l1','m']});
 assert.equal(s.writes,n,'no write during the drag');assert.equal(w.layout.snapshot().drag?.section,'section:z');w.layout.end();
 w.again();assert.equal(s.writes,n+1,'first sight once after the drag');assert.deepEqual(w.ids('z'),['n','a','b']);
});
test('R17 E6 a drag that followed its bot writes nothing while BOTS\' folder list is unreadable',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a','b']]],loose:['l1']}),n=s.writes;
 w.layout.begin('bot',key('c1','a'));
 const raw=make({folders:[['z',['a','b']]],loose:['l1']});raw.folderIds=[];raw.folderNames={};raw.sections=[{key:LOOSE,name:'Unassigned',rowKeys:raw.rows.map(r=>r.key)}];raw.rows.forEach(r=>r.sectionKey=LOOSE);
 w.layout.project(raw);w.layout.project(raw);assert.equal(s.writes,n);w.layout.end();
});
test('R17 E6 a list of the same size with one bot swapped is a new list: the filing of the bot it lacks is removed',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a','b']],['q',['x']]],loose:['n']});onHeader(w,'n','q');assert.ok(ov(s).n);
 w.show({folders:[['z',['a','b']],['q',['x']]],loose:['m']});assert.equal(ov(s),undefined);
});
test('R17 E6 removal is of the exact filing: a different filing of the recreated bot made while the remover could not save survives',()=>{
 const s=shared(),newer={folders:[['z',['a','b']],['q',['x']]],loose:['n']},older={folders:[['z',['a','b']],['q',['x']]]};
 const A=win(s,newer),B=win(s,newer);onHeader(B,'n','q');
 A.door.fail=true;A.show(older);assert.ok(ov(s).n,'A could not save the removal');
 B.show(older);B.show(newer);onHeader(B,'n','z');assert.deepEqual(ov(s),{n:{to:'section:z',from:LOOSE}});
 A.again();A.door.fail=false;A.layout.toggle('section:z');assert.deepEqual(ov(s),{n:{to:'section:z',from:LOOSE}},'the new filing is kept');
});

// ---------------------------------------------------------------- E2 (pane)
const flush=async()=>{for(let i=0;i<35;i++)await Promise.resolve();};
const flatten=x=>x&&typeof x==='object'?[x,...(Array.isArray(x.props?.children)?x.props.children:[x.props?.children]).flatMap(flatten)]:[];
test('R17 E2 pane: the heading row may shrink (min-width 0) and the status shows the error with ellipsis and the full text as tooltip',async()=>{
 const e=setup(),previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null,setItem(){assert.fail('foreign write');}}});
 const original=host.requestProfile;let fail=false;host.requestProfile=(route,method,...a)=>method==='profiles.list'?(fail?Promise.reject(Error('down')):Promise.resolve({profiles:[{name:'one'},{name:'two'}]})):original(route,method,...a);
 registerQuickTab(e.ctx);const model=e.contributions.find(c=>c.area==='panes').render().props.model;await flush();
 try{
  const status=()=>flatten(QuickPane({model})).find(n=>n.props?.['data-roster-line']);
  const row=()=>flatten(QuickPane({model})).find(n=>n.type==='div'&&Array.isArray(n.props?.children)&&n.props.children.some(c=>c?.props?.['data-roster-line']));
  assert.equal(row().props.style.minWidth,0,'heading row can shrink below its content');
  assert.equal(status().props.title,undefined,'no tooltip while idle');
  fail=true;await model.refreshRoster();await flush();
  assert.equal(model.getSnapshot().roster.status,'error');
  const st=status();assert.match(st.props.children,/Unable to load bots/);assert.equal(st.props.title,st.props.children,'full text as tooltip');
  for(const [k,v] of Object.entries({minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}))assert.equal(st.props.style[k],v,k);
  assert.equal(row().props.style.minWidth,0);
 }finally{e.dispose();host.requestProfile=original;if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage;}
});
