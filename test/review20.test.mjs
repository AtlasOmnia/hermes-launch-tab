import './stubs/register.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,host} from './stubs/sdk.mjs';
const {registerQuickTab}=await import('../src/host-adapter.mjs');
const {QuickPane}=await import('../src/pane.mjs');
const {createQuickLayout,LAYOUT_KEY,HIDDEN_KEY}=await import('../src/sections.mjs');
// REVIEW20 (dev-critic sketch-r20): Undo never restores over a newer order made in another window (R20-1 folder drag
// before this window saw the new folder; R20-2 a bot the user filed out and dragged back on top there), and a re-run
// Undo places a new folder by this connection's BOTS folder order captured at Undo (R20-3). Plus the connection guard.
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

const ub={folders:[['z',['a','b','c','d']],['q',['x','y']]],loose:['l1','l2']};
function custom(){const s=shared(),w=win(s,ub);drag(w,'d','a');drag(w,'b','a');assert.deepEqual(w.ids('z'),['d','b','a','c']);return {s,w};}
const newer=w=>assert.match(w.layout.snapshot().announcement,/keep their newer order/);

// ---------------------------------------------------------------- R20-1
test('R20-1 (FA1) B drags a folder after the Reset, before p exists; BOTS adds p; A Undo keeps B\'s order and says so',()=>{
 const {s,w}=customFolders();w.layout.reset();const B=win(s,F(['z','q','r']));folderMove(B,'q','z');assert.deepEqual(B.folders(),['q','z','r']);w.again();
 w.show(F(['z','p','q','r']));B.show(F(['z','p','q','r']));const b=B.folders();w.again();w.layout.undo();B.again();
 assert.deepEqual(w.folders(),b);assert.deepEqual(B.folders(),b);newer(w);
});
test('R20-1 (FA1b) the same with A not re-rendered between B\'s drag and p',()=>{
 const {s,w}=customFolders();w.layout.reset();const B=win(s,F(['z','q','r']));folderMove(B,'q','z');
 B.show(F(['z','p','q','r']));const b=B.folders();w.show(F(['z','p','q','r']));w.layout.undo();
 assert.deepEqual(w.folders(),b);newer(w);
});
test('R20-1 (FA2) BOTS adds p first and B drags before A\'s next render',()=>{
 const {s,w}=customFolders();w.layout.reset();const B=win(s,F(['z','p','q','r']));folderMove(B,'r','z');const b=B.folders();
 w.show(F(['z','p','q','r']));w.layout.undo();assert.deepEqual(w.folders(),b);newer(w);
});
test('R20-1 control: B\'s drags that leave the Reset\'s order intact still let the order be restored',()=>{
 const {s,w}=customFolders();w.layout.reset();const B=win(s,F(['z','q','r']));folderMove(B,'q','z');folderMove(B,'z','q');assert.deepEqual(B.folders(),['z','q','r']);
 w.show(F(['z','p','q','r']));w.layout.undo();assert.deepEqual(w.folders(),['z','p','r','q']);restored(w);
});

// ---------------------------------------------------------------- R20-2
test('R20-2 (FB1) B files b out of z and drags it back on top of z; A re-rendered in between; A Undo keeps B\'s order',()=>{
 const {s,w}=custom();w.layout.reset();const B=win(s,ub);onHeader(B,'b','q');w.again();onHeader(B,'b','z');assert.deepEqual(B.ids('z'),['b','a','c','d']);
 w.again();w.layout.undo();assert.deepEqual(w.ids('z'),['b','a','c','d']);newer(w);
});
test('R20-2 (FB1b, FB1c) the same without A\'s render, and with b dropped back below c: newer order kept',()=>{
 let {s,w}=custom();w.layout.reset();let B=win(s,ub);onHeader(B,'b','q');onHeader(B,'b','z');w.again();w.layout.undo();assert.deepEqual(w.ids('z'),['b','a','c','d']);newer(w);
 ({s,w}=custom());w.layout.reset();B=win(s,ub);onHeader(B,'b','q');w.again();drag(B,'b','c',true);const b=B.ids('z');w.again();w.layout.undo();assert.deepEqual(w.ids('z'),b);newer(w);
});
test('R20-2 control: BOTS (not a user) moving b out and back still restores b to its place',()=>{
 const {s,w}=custom();w.layout.reset();w.show({folders:[['z',['a','c','d']],['q',['x','b','y']]],loose:['l1','l2']});w.show(ub);
 w.layout.undo();assert.deepEqual(w.ids('z'),['d','b','a','c']);restored(w);
});

// ---------------------------------------------------------------- connection guard (review 20 R20-5, FB5)
test('R20 connection guard (FB5): while A shows another connection, its lists do not count as departures for the Reset\'s connection',()=>{
 const {s,w}=custom();w.layout.reset();w.show({conn:'c2',folders:[['z',['a','c','d']],['q',['x','b','y']]],loose:['l1','l2']});
 const B=win(s,ub);drag(B,'b','a');assert.deepEqual(B.ids('z'),['b','a','c','d']);
 w.show(ub);w.layout.undo();assert.deepEqual(w.ids('z'),['b','a','c','d'],'B\'s drag is a newer order');newer(w);
});

// ---------------------------------------------------------------- R20-3
test('R20-3 (FC1) failing storage: a re-run Undo places the new folder by BOTS\' folder order captured at Undo, equal to the saving twin',()=>{
 const run=fail=>{const {s,w}=customFolders();w.layout.reset();w.show(F(['z','p','q','r']));w.door.fail=fail;w.layout.undo();assert.deepEqual(w.folders(),['z','p','r','q']);
  w.show(F(['q','r','p','z']));assert.deepEqual(w.folders(),['z','p','r','q']);w.layout.toggle('section:q');const mid=w.folders();w.door.fail=false;w.layout.toggle('section:q');return {s,w,mid};};
 const T=run(false),X=run(true);assert.deepEqual(X.mid,['z','p','r','q'],'p does not move by itself');assert.deepEqual(X.w.folders(),['z','p','r','q']);
 assert.equal(X.w.view(),T.w.view());assert.deepEqual(X.s.read(),T.s.read());
});
test('R20-3 (FC2) the same when the window shows another connection at the re-run: never that connection\'s BOTS folder order',()=>{
 const run=fail=>{const {s,w}=customFolders();w.layout.reset();w.show(F(['z','p','q','r']));w.door.fail=fail;w.layout.undo();
  w.show({conn:'c2',...F(['q','r','p','z'])});w.layout.toggle('section:q');w.door.fail=false;w.layout.toggle('section:q');w.show(F(['z','p','q','r']));return {s,w};};
 const T=run(false),X=run(true);assert.deepEqual(T.w.folders(),['z','p','r','q']);assert.deepEqual(X.w.folders(),['z','p','r','q']);assert.equal(X.w.view(),T.w.view());assert.deepEqual(X.s.read(),T.s.read());
});

test('R20 connection guard (Undo): while the window shows another connection Undo is not offered and does nothing; back on the Reset\'s connection it restores by that connection\'s BOTS folder order',()=>{
 const {s,w}=customFolders();w.layout.reset();w.show(F(['z','p','q','r']));w.show({conn:'c2',...F(['q','r','p','z'])});
 assert.equal(w.layout.snapshot().canUndo,false);const doc=JSON.stringify(s.read());w.layout.undo();assert.equal(JSON.stringify(s.read()),doc,'no write');
 w.show(F(['z','p','q','r']));assert.equal(w.layout.snapshot().canUndo,true);w.layout.undo();assert.deepEqual(w.folders(),['z','p','r','q']);restored(w);
});
