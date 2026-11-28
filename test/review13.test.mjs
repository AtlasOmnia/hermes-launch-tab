import './stubs/register.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createQuickLayout,LAYOUT_KEY,HIDDEN_KEY} from '../src/sections.mjs';
// REVIEW13 follow-up: A1 (a connection left without saved lists), A2 (unsaved changes re-run wrongly), A5 (Reset/Undo
// per connection, truthful Undo wording), A6, A7, and the A9 faults no test noticed.
const key=(c,p)=>JSON.stringify([c,p]);
const LOOSE='section:unassigned';
// One shared document; each window writes through its own door, which can fail on its own.
function shared(raw){let value=raw===undefined?undefined:structuredClone(raw);const s={writes:0,attempts:0,get:(_k,f)=>value===undefined?f:structuredClone(value),read:()=>structuredClone(value),
 door(){const d={fail:false,attempts:0,get:s.get,set(k,v){d.attempts++;s.attempts++;assert.equal(k,LAYOUT_KEY);if(d.fail)throw Error('full');s.writes++;value=structuredClone(v);}};return d;}};return s;}
function make({conn='c1',status='ready',folders=[],loose=[],hidden=[],folderIds}={}){
 const row=(p,sectionKey,h=false)=>({key:key(conn,p),scope:{connectionId:conn,profile:p},name:p,hasRoute:true,hidden:h,sectionKey});
 const rows=[...folders.flatMap(([id,ps])=>ps.map(p=>row(p,'section:'+id))),...loose.map(p=>row(p,LOOSE))];
 const sections=folders.filter(([,ps])=>ps.length).map(([id,ps])=>({key:'section:'+id,name:id,rowKeys:ps.map(p=>key(conn,p))}));
 if(loose.length)sections.push({key:LOOSE,name:'Unassigned',rowKeys:loose.map(p=>key(conn,p))});
 return {status,line:'',connectionId:conn,rows,hiddenRows:hidden.map(p=>row(p,LOOSE,true)),hiddenCount:hidden.length,sections,folderIds:folderIds??folders.map(([id])=>'section:'+id),folderNames:Object.fromEntries(folders.map(([id])=>['section:'+id,id]))};
}
const sk=f=>f===HIDDEN_KEY||f.startsWith('section:')?f:'section:'+f;
function win(store,spec){
 let current=make(spec),sections=[];const door=store.door();
 const layout=createQuickLayout({storage:door,onChange(){sections=layout.project(current);}});
 sections=layout.project(current);
 const w={layout,door,get conn(){return current.connectionId;},
  show(next){current=make(next);sections=layout.project(current);return w;},
  ids:(f='z')=>sections.find(s=>s.key===sk(f))?.rowKeys.map(x=>JSON.parse(x)[1]),
  folders:()=>sections.filter(s=>s.key!==LOOSE&&s.key!==HIDDEN_KEY).map(s=>s.key.slice(8)),
  view:()=>JSON.stringify(sections.map(s=>[s.key,s.rowKeys,s.collapsed]))};
 return w;
}
function drag(w,from,to,after=false,kind='bot'){const id=x=>kind==='bot'?key(w.conn,x):sk(x);w.layout.begin(kind,id(from));w.layout.hover(kind,id(to),after);const r=w.layout.drop(kind,id(to),after);w.layout.end();return r;}
const z=(...bots)=>({folders:[['z',bots]]});
const on=(conn,spec)=>({conn,...spec});

test('R13 A1 one window: Reset on connection 1 leaves connection 2 saved and stable (rule 2)',()=>{
 const s=shared(),w=win(s,on('c2',z('x','y','v')));const c2=s.read().order.c2;
 w.show(on('c1',z('a','b','c')));drag(w,'c','a');w.layout.reset();assert.deepEqual(w.ids(),['a','b','c']);
 w.show(on('c2',z('x','y','v')));assert.deepEqual(w.ids(),['x','y','v']);assert.ok(s.read().order.c2,'connection 2 has saved lists');assert.deepEqual(s.read().order.c2,c2);
 w.show(on('c2',z('v','x','y')));assert.deepEqual(w.ids(),['x','y','v'],'BOTS activity moves nobody');
});
test('R13 A1 two windows: two Resets on connection 1 never leave connection 2 unsaved',()=>{
 const s=shared(),w2=win(s,on('c2',z('x','y','v'))),w1=win(s,on('c1',z('a','b','c')));
 for(let i=0;i<2;i++){drag(w1,'c','a');w1.layout.reset();w2.show(on('c2',z('x','y','v')));assert.ok(s.read().order.c2,'pass '+i);}
 w2.show(on('c2',z('v','x','y')));assert.deepEqual(w2.ids(),['x','y','v']);
});
test('R13 A1 Reset while the list is empty: when the bots return their order is saved again',()=>{
 const s=shared(),w=win(s,z('a','b','c'));drag(w,'c','a');w.show({});w.layout.reset();
 w.show(z('a','b','c'));assert.ok(s.read().order?.c1?.['section:z'],'saved after the list returns');
 assert.deepEqual(w.ids(),['a','b','c'],'the Reset snapshot: BOTS order');
 w.show(z('c','b','a'));assert.deepEqual(w.ids(),['a','b','c'],'stable afterwards');
 assert.deepEqual(win(s,z('b','c','a')).ids(),['a','b','c'],'a reload agrees');
});
test('R13 A2 storage failing: a move of a bot that arrived after the last save survives the next action',()=>{
 const s=shared(),w=win(s,z('a','b','c'));w.door.fail=true;
 w.show(z('n','a','b','c'));assert.deepEqual(w.ids(),['n','a','b','c']);
 drag(w,'n','b',true);assert.deepEqual(w.ids(),['a','b','n','c']);
 drag(w,'c','a');assert.deepEqual(w.ids(),['c','a','b','n']);
 w.door.fail=false;w.layout.toggle('section:z');assert.equal(w.layout.snapshot().message,'');assert.deepEqual(w.ids(),['c','a','b','n']);
 assert.deepEqual(win(s,z('n','a','b','c')).ids(),['c','a','b','n'],'a reload agrees');
});
test('R13 A2 storage failing: a folder first seen while unsaved keeps its moves',()=>{
 const s=shared(),w=win(s,z('a','b','c'));w.door.fail=true;
 w.show({folders:[['z',['a','b','c']],['q',['x','y','v']]]});drag(w,'v','x');assert.deepEqual(w.ids('q'),['v','x','y']);
 drag(w,'c','a');assert.deepEqual(w.ids('q'),['v','x','y']);assert.deepEqual(w.ids('z'),['c','a','b']);
});
test('R13 A2 storage failing: a Reset pressed while unsaved is re-run as what it showed, not as a later BOTS snapshot',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a','b','c','d']],['q',['x']]]});w.door.fail=true;
 drag(w,'d','a');w.layout.reset();assert.deepEqual(w.ids(),['a','b','c','d']);
 w.show({folders:[['z',['d','c','b','a']],['q',['x']]]});assert.deepEqual(w.ids(),['a','b','c','d']);
 w.layout.toggle('section:q');assert.deepEqual(w.ids(),['a','b','c','d'],'a header press does not jump to BOTS order');
 drag(w,'b','a');assert.deepEqual(w.ids(),['b','a','c','d']);
 w.door.fail=false;w.layout.toggle('section:q');assert.equal(w.layout.snapshot().message,'');
 assert.deepEqual(w.ids(),['b','a','c','d']);assert.deepEqual(win(s,{folders:[['z',['c','a','d','b']],['q',['x']]]}).ids(),['b','a','c','d']);
});
test('R13 A2 two windows: a drag in the unsaved window responds even when the other window already saved that order',()=>{
 const r={folders:[['z',['a','b','c']],['y',['i','j']]]},s=shared(),A=win(s,r),B=win(s,r);
 A.door.fail=true;drag(A,'c','a');assert.deepEqual(A.ids('z'),['c','a','b']);
 drag(B,'j','i');assert.deepEqual(B.ids('y'),['j','i']);
 assert.equal(drag(A,'j','i'),true);assert.deepEqual(A.ids('y'),['j','i'],'A shows its drag');assert.deepEqual(A.ids('z'),['c','a','b']);
 A.door.fail=false;drag(A,'b','a');assert.equal(A.layout.snapshot().message,'');
 assert.deepEqual(win(s,r).ids('y'),['j','i']);assert.deepEqual(win(s,r).ids('z'),['c','b','a']);
});
test('R13 A5 Reset affects only the connection being viewed; older fields stay for connections not yet upgraded',()=>{
 const legacy={version:1,folders:[],bots:{},positions:{'section:z':{c:0}},known:{'section:z':['a','b','c']},folderPositions:{},collapsed:['quick:hidden']};
 const s=shared(legacy),a=win(s,on('c1',z('a','b','c')));assert.deepEqual(a.ids(),['c','a','b']);
 const b=win(s,on('c2',z('x','y','v')));drag(b,'v','x');const c2=JSON.stringify([s.read().order.c2,s.read().folderOrder.c2]);
 a.layout.reset();assert.deepEqual(a.ids(),['a','b','c']);
 assert.equal(JSON.stringify([s.read().order.c2,s.read().folderOrder.c2]),c2,'connection 2 untouched');
 assert.deepEqual(s.read().positions,legacy.positions,'older fields kept for other connections');
 assert.deepEqual(win(s,on('c3',z('a','b','c'))).ids(),['c','a','b'],'a connection never seen upgrades without a jump');
 b.show(on('c2',z('x','y','v')));assert.deepEqual(b.ids(),['v','x','y']);assert.equal(b.layout.snapshot().canUndo,false);
});
test('R13 A5 Undo reverts only that connection\'s Reset; not offered on another connection; a drag on connection 2 survives',()=>{
 const s=shared(),w1=win(s,on('c1',z('a','b','c'))),w2=win(s,on('c2',z('x','y','v')));
 drag(w2,'v','x');drag(w1,'c','a');w1.layout.reset();w2.show(on('c2',z('x','y','v')));assert.deepEqual(w2.ids(),['v','x','y']);
 drag(w2,'y','v');assert.deepEqual(w2.ids(),['y','v','x']);
 w1.layout.undo();assert.deepEqual(w1.ids(),['c','a','b']);assert.equal(w1.layout.snapshot().announcement,'Launch order restored.');
 w2.show(on('c2',z('x','y','v')));assert.deepEqual(w2.ids(),['y','v','x'],'the drag made after the Reset stays');
 // One switching window: Undo belongs to the connection it reset.
 const t=shared(),w=win(t,on('c2',z('x','y')));drag(w,'y','x');w.show(on('c1',z('a','b','c')));drag(w,'c','a');w.layout.reset();assert.equal(w.layout.snapshot().canUndo,true);
 const doc=JSON.stringify(t.read());w.show(on('c2',z('x','y')));assert.equal(w.layout.snapshot().canUndo,false,'not offered on connection 2');
 w.layout.undo();assert.equal(JSON.stringify(t.read()),doc,'Undo pressed on connection 2 changes nothing');assert.deepEqual(w.ids(),['y','x']);
 w.show(on('c1',z('a','b','c')));assert.equal(w.layout.snapshot().canUndo,true,'offered again on connection 1');w.layout.undo();assert.deepEqual(w.ids(),['c','a','b']);
});
test('R13 A5 Undo says so when a list changed since the Reset keeps its newer order',()=>{
 const s=shared(),a=win(s,{folders:[['z',['a','b','c']],['q',['x','y']]]}),b=win(s,{folders:[['z',['a','b','c']],['q',['x','y']]]});
 drag(a,'c','a');drag(a,'y','x');a.layout.reset();b.show({folders:[['z',['a','b','c']],['q',['x','y']]]});drag(b,'b','a');
 a.layout.undo();a.show({folders:[['z',['a','b','c']],['q',['x','y']]]});assert.deepEqual(a.ids('q'),['y','x']);assert.deepEqual(a.ids('z'),['b','a','c']);
 assert.match(a.layout.snapshot().announcement,/restored/i);assert.match(a.layout.snapshot().announcement,/newer order/i);
});
test('R13 A6 a bot BOTS moved away forgets its slot even when its old folder gets a new bot in the same refresh',()=>{
 const s=shared(),w=win(s,{folders:[['q',['x','y']],['z',['a','b','c']]]});drag(w,'c','a',true);assert.deepEqual(w.ids('z'),['a','c','b']);
 w.show({folders:[['q',['x','c','y']],['z',['n','a','b']]]});assert.deepEqual(w.ids('q'),['c','x','y']);assert.deepEqual(w.ids('z'),['n','a','b']);
 w.show({folders:[['q',['x','y']],['z',['n','a','c','b']]]});assert.deepEqual(w.ids('z'),['c','n','a','b'],'returns as new: top');
});
test('R13 A7 a folder with no visible bot is not recorded; it appears at its BOTS place when it gets one',()=>{
 const s=shared(),w=win(s,{folders:[['a',['a1']],['b',['b1']],['e',[]]]});assert.deepEqual(s.read().folderOrder.c1,['section:a','section:b']);
 w.show({folders:[['e',['e1']],['a',['a1']],['b',['b1']]]});assert.deepEqual(w.folders(),['e','a','b']);
});
// A9: faults the suite did not notice.
test('R13 A9 Hidden keeps its own list when a bot is unhidden into a folder new to it (rule 6 does not forget Hidden slots)',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a']]],hidden:['b','h1','h2']});drag(w,'b','h2',true);assert.deepEqual(w.ids(HIDDEN_KEY),['h1','h2','b']);
 w.show({folders:[['z',['b','a']]],hidden:['h1','h2']});assert.deepEqual(w.ids('z'),['b','a']);
 w.show({folders:[['z',['a']]],hidden:['b','h1','h2']});assert.deepEqual(w.ids(HIDDEN_KEY),['h1','h2','b']);
});
test('R13 A9 a folder BOTS no longer lists keeps its list; recreated it shows the same order',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a']],['q',['x','y']]]});drag(w,'y','x');
 w.show({folders:[['z',['a']]],loose:['x','y']});w.show({folders:[['z',['a']],['q',['x','y']]]});assert.deepEqual(w.ids('q'),['y','x']);
});
test('R13 A9 several new folders with no BOTS place go on top in BOTS order',()=>{
 const s=shared(),f=ids=>({folders:ids.map(id=>[id,[id+'1']])}),w=win(s,f(['a','b']));drag(w,'b','a',false,'folder');assert.deepEqual(w.folders(),['b','a']);
 w.show(f(['a','n1','n2','b']));assert.deepEqual(w.folders(),['n1','n2','b','a']);
});
test('R13 A9 a connection seen first takes its own BOTS folder order, not another connection\'s',()=>{
 const s=shared(),f=(c,ids)=>({conn:c,folders:ids.map(id=>[id,[id+'1']])}),a=win(s,f('c1',['a','b','c']));drag(a,'c','a',false,'folder');
 assert.deepEqual(win(s,f('c2',['b','a','c'])).folders(),['b','a','c']);
});
test('R13 A9 failing storage: re-rendering never retries the snapshot; the mark is per entry',()=>{
 const s=shared(),w=win(s,z('a','b'));w.door.fail=true;const n=w.door.attempts;
 w.show(z('n','a','b'));assert.equal(w.door.attempts,n+1);for(let i=0;i<20;i++)w.show(z('b','n','a'));assert.equal(w.door.attempts,n+1);
});

// Oracle: one window with failing storage must show exactly what a twin with working storage shows for the same
// gestures and BOTS lists (A2), and after recovery a reload must agree. Includes arrivals, Reset, Undo, switching.
test('R13 random: failing-storage window equals a saving twin (arrivals, Reset, Undo, two connections) — 0 wrong',()=>{
 let seed=0x13a2f00d;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n;};
 const shuffle=a=>{const b=[...a];for(let i=b.length-1;i>0;i--){const j=rnd(i+1);[b[i],b[j]]=[b[j],b[i]];}return b;};
 const stats={sequences:0,actions:0,unsaved:0,moves:0,cross:0,membership:0,arrivals:0,resets:0,undos:0,wrong:0,reloadWrong:0};
 for(let q=0;q<160;q++){
  stats.sequences++;
  const pool=['a','b','c','d','e','f','g','h'],folders=['z','q'];let n=4,conn='c1';
  const bots={c1:{z:shuffle(pool.slice(0,3)),q:['x','y']},c2:{z:shuffle(pool.slice(0,3)),q:['x','y']}};
  const spec=()=>on(conn,{folders:folders.map(f=>[f,bots[conn][f]])});
  const sf=shared(),st=shared(),F=win(sf,spec()),T=win(st,spec());
  for(let step=0;step<60;step++){
   const r=rnd(15);F.door.fail=rnd(3)>0;stats.actions++;
   if(r<5){const f=folders[rnd(2)],ids=F.ids(f)??[];if(ids.length<2)continue;const a=ids[rnd(ids.length)],b=ids[rnd(ids.length)];if(a===b)continue;const after=Boolean(rnd(2));drag(F,a,b,after);drag(T,a,b,after);stats.moves++;}
   else if(r===5){bots[conn].z=[pool[n%pool.length]+n,...bots[conn].z];n++;stats.arrivals++;F.show(spec());T.show(spec());}
   else if(r===6){for(const f of folders)bots[conn][f]=shuffle(bots[conn][f]);F.show(spec());T.show(spec());}
   else if(r===7){F.layout.reset();T.layout.reset();stats.resets++;}
   else if(r===8){F.layout.undo();T.layout.undo();stats.undos++;}
   else if(r===9){F.layout.toggle('section:q');T.layout.toggle('section:q');}
   else if(r===10){conn=conn==='c1'?'c2':'c1';F.show(spec());T.show(spec());}
   else if(r===11){const ids=F.ids('z')??[];if(ids.length){const id=ids[rnd(ids.length)],d=rnd(2)?1:-1;F.layout.keyboard('bot',key(conn,id),d);T.layout.keyboard('bot',key(conn,id),d);stats.moves++;}}
   else if(r===12||r===13){// R14: LAUNCH-only cross-folder move onto a row (either half) or the header (top)
    const src=folders[rnd(2)],dst=src==='z'?'q':'z',a=F.ids(src)??[],b=F.ids(dst)??[];if(!a.length)continue;const from=a[rnd(a.length)];
    if(!b.length||rnd(3)===0){for(const W of [F,T]){W.layout.begin('bot',key(conn,from));W.layout.hover('folder','section:'+dst);W.layout.drop('folder','section:'+dst);W.layout.end();}}
    else{const to=b[rnd(b.length)],after=Boolean(rnd(2));drag(F,from,to,after);drag(T,from,to,after);}
    stats.cross++;stats.moves++;}
   else{// R14: BOTS moves a bot between folders (BOTS wins over any LAUNCH override)
    const src=folders[rnd(2)],dst=src==='z'?'q':'z',list=bots[conn][src];if(!list.length)continue;const b=list[rnd(list.length)];
    bots[conn][src]=list.filter(x=>x!==b);bots[conn][dst].splice(rnd(bots[conn][dst].length+1),0,b);stats.membership++;F.show(spec());T.show(spec());}
   if(F.layout.snapshot().message)stats.unsaved++;
   if(F.view()!==T.view())stats.wrong++;
  }
  // R14: BOTS membership changes can empty q; the recovery action must hit a shown folder to commit.
  const shownFolder=F.ids('q')?'section:q':'section:z';F.door.fail=false;F.layout.toggle(shownFolder);T.layout.toggle(shownFolder);
  if(F.view()!==T.view())stats.wrong++;
  if(win(sf,spec()).view()!==F.view())stats.reloadWrong++;
 }
 console.log('R13_RANDOM_FAILING '+JSON.stringify(stats));
 assert.equal(stats.wrong,0);assert.equal(stats.reloadWrong,0);assert.ok(stats.cross>500&&stats.membership>300,'R14 cross moves and BOTS membership changes exercised');
});
