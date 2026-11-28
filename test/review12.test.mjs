import './stubs/register.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createQuickLayout,LAYOUT_KEY,HIDDEN_KEY} from '../src/sections.mjs';
const r11=await import('./baselines/89a5b523/src/sections.mjs');// 89a5b523 source, byte copy
const r10=await import('./baselines/bc7d98e3/src/sections.mjs');// bc7d98e3 source
// SPEC-ORDER-V2: start in BOTS order, then only the user's drag / Alt / Reset moves anything.
const key=(c,p)=>JSON.stringify([c,p]);
function shared(raw){let value=raw===undefined?undefined:structuredClone(raw);const s={writes:0,attempts:0,fail:false,keys:[],get:(_k,f)=>value===undefined?f:structuredClone(value),set(k,v){s.attempts++;s.keys.push(k);assert.equal(k,LAYOUT_KEY);if(s.fail)throw Error('full');s.writes++;value=structuredClone(v);},read:()=>structuredClone(value),put(v){value=structuredClone(v);}};return s;}
// spec: {conn, status, folders:[[id,[bots in BOTS order]]], loose:[...], hidden:[...], folderIds?}
function make({conn='c1',status='ready',folders=[],loose=[],hidden=[],folderIds}={}){
 const row=(p,sectionKey,h=false)=>({key:key(conn,p),scope:{connectionId:conn,profile:p},name:p,hasRoute:true,hidden:h,sectionKey});
 const rows=[...folders.flatMap(([id,ps])=>ps.map(p=>row(p,'section:'+id))),...loose.map(p=>row(p,'section:unassigned'))];
 const sections=folders.filter(([,ps])=>ps.length).map(([id,ps])=>({key:'section:'+id,name:id,rowKeys:ps.map(p=>key(conn,p))}));
 if(loose.length)sections.push({key:'section:unassigned',name:'Unassigned',rowKeys:loose.map(p=>key(conn,p))});
 // R14: the roster names every BOTS folder (folderNames), as buildRoster does.
 return {status,line:'',connectionId:conn,rows,hiddenRows:hidden.map(p=>row(p,'section:unassigned',true)),hiddenCount:hidden.length,sections,folderIds:folderIds??folders.map(([id])=>'section:'+id),folderNames:Object.fromEntries(folders.map(([id])=>['section:'+id,id]))};
}
const sk=f=>f===HIDDEN_KEY||f.startsWith('section:')?f:'section:'+f;
function win(store,spec,mod={createQuickLayout}){
 let current=make(spec),sections=[];
 const layout=mod.createQuickLayout({storage:store,onChange(){sections=layout.project(current);}});
 sections=layout.project(current);
 const w={layout,store,get conn(){return current.connectionId;},
  show(next){current=make(next);sections=layout.project(current);return w;},
  ids:(f='z')=>sections.find(s=>s.key===sk(f))?.rowKeys.map(x=>JSON.parse(x)[1]),
  folders:()=>sections.filter(s=>s.key!=='section:unassigned'&&s.key!==HIDDEN_KEY).map(s=>s.key.slice(8)),
  view:()=>JSON.stringify(sections.map(s=>[s.key,s.rowKeys,s.collapsed]))};
 return w;
}
function drag(w,from,to,after=false,kind='bot'){const id=x=>kind==='bot'?key(w.conn,x):sk(x);w.layout.begin(kind,id(from));w.layout.hover(kind,id(to),after);const r=w.layout.drop(kind,id(to),after);w.layout.end();return r;}
const alt=(w,id,delta,kind='bot')=>w.layout.keyboard(kind,kind==='bot'?key(w.conn,id):sk(id),delta);
const z=(...bots)=>({folders:[['z',bots]]});

test('R12 O1 first sight records BOTS order (bots, folders, Unassigned, Hidden) once, plugin key only',()=>{
 const s=shared(),spec={folders:[['z',['c','a','b']],['q',['x','y']]],loose:['l2','l1'],hidden:['h2','h1']},w=win(s,spec);
 assert.deepEqual(w.ids('z'),['c','a','b']);assert.deepEqual(w.ids('q'),['x','y']);assert.deepEqual(w.ids('section:unassigned'),['l2','l1']);assert.deepEqual(w.ids(HIDDEN_KEY),['h2','h1']);assert.deepEqual(w.folders(),['z','q']);
 assert.equal(s.writes,1);assert.ok(s.keys.every(k=>k===LAYOUT_KEY));
 for(let i=0;i<50;i++)w.show(spec);assert.equal(s.writes,1,'pure re-projection never writes');
 const again=win(s,{folders:[['q',['y','x']],['z',['b','a','c']]],loose:['l1','l2'],hidden:['h1','h2']});
 assert.deepEqual(again.ids('z'),['c','a','b']);assert.deepEqual(again.folders(),['z','q']);assert.deepEqual(again.ids(HIDDEN_KEY),['h2','h1']);assert.equal(s.writes,1);
});
test('R12 O2 BOTS activity and pin changes never reorder; no writes',()=>{
 const s=shared(),w=win(s,z('a','b','c','d'));
 for(const order of [['d','c','b','a'],['b','d','a','c'],['c','a','d','b']]){w.show(z(...order));assert.deepEqual(w.ids(),['a','b','c','d']);}
 drag(w,'d','a');assert.deepEqual(w.ids(),['d','a','b','c']);const n=s.writes;
 w.show(z('a','b','c','d'));w.show(z('c','b','a','d'));assert.deepEqual(w.ids(),['d','a','b','c']);assert.equal(s.writes,n);
});
test('R12 O3 new bots go on top in BOTS order, then stay put through activity and reloads',()=>{
 const s=shared(),w=win(s,z('a','b','c'));drag(w,'a','c',true);assert.deepEqual(w.ids(),['b','c','a']);
 w.show(z('c','n2','a','n1','b'));assert.deepEqual(w.ids(),['n2','n1','b','c','a']);
 w.show(z('a','b','c','n1','n2'));assert.deepEqual(w.ids(),['n2','n1','b','c','a']);
 assert.deepEqual(win(s,z('b','a','n1','c','n2')).ids(),['n2','n1','b','c','a']);
 w.show(z('n3','a','b','c','n1','n2'));assert.deepEqual(w.ids(),['n3','n2','n1','b','c','a']);
});
test('R12 O4 Z1 example: away bot returns without displacing a bot placed meanwhile (both drop halves, Alt)',()=>{
 for(const how of ['below-e','above-a','alt']){
  const s=shared(),w=win(s,z('a','b','c','d','e'));drag(w,'e','a');drag(w,'b','a');assert.deepEqual(w.ids(),['e','b','a','c','d']);
  w.show({folders:[['z',['a','c','d','e']]],hidden:['b']});assert.deepEqual(w.ids(),['e','a','c','d']);
  if(how==='below-e')drag(w,'c','e',true);if(how==='above-a')drag(w,'c','a',false);if(how==='alt')alt(w,'c',-1);
  assert.deepEqual(w.ids(),['e','c','a','d'],how);
  w.show(z('a','b','c','d','e'));assert.deepEqual(w.ids(),['e','c','b','a','d'],how+': c stays directly below e');
 }
});
test('R12 O4 deleted then recreated, and empty list, return to the same place',()=>{
 const s=shared(),w=win(s,z('a','b','c','d'));drag(w,'d','b');assert.deepEqual(w.ids(),['a','d','b','c']);
 w.show(z('a','b','c'));assert.deepEqual(w.ids(),['a','b','c']);w.show({});w.show(z('c','b','a'));assert.deepEqual(w.ids(),['a','b','c']);
 w.show(z('d','a','b','c'));assert.deepEqual(w.ids(),['a','d','b','c']);
});
test('R12 O5 BOTS folder membership: moved bot appears on top of its new folder; old slot forgotten',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a','b','c']],['q',['x','y']]]});drag(w,'c','a');assert.deepEqual(w.ids('z'),['c','a','b']);
 w.show({folders:[['z',['a','b']],['q',['x','c','y']]]});assert.deepEqual(w.ids('q'),['c','x','y']);assert.deepEqual(w.ids('z'),['a','b']);
 w.show({folders:[['z',['a','c','b']],['q',['x','y']]]});assert.deepEqual(w.ids('z'),['c','a','b'],'returns as new: top');
 drag(w,'c','b',true);w.show({folders:[['z',['a','b']],['q',['x','y']]],loose:['c']});w.show({folders:[['z',['c','a','b']],['q',['x','y']]]});assert.deepEqual(w.ids('z'),['c','a','b'],'via Unassigned: forgotten too');
});
test('R12 O5 a failed BOTS folder read (everything in Unassigned, no folder ids) neither writes nor forgets',()=>{
 const s=shared(),spec={folders:[['z',['a','b','c']],['q',['x']]]},w=win(s,spec);drag(w,'c','a');const n=s.writes,before=s.read();
 w.show({loose:['a','b','c','x'],folderIds:[]});assert.equal(s.writes,n);assert.deepEqual(s.read(),before);
 w.show(spec);assert.deepEqual(w.ids('z'),['c','a','b']);
});
test('R12 O6 folders start in BOTS order, stay put, a new folder appears at its BOTS place among known folders (top if ambiguous)',()=>{
 const s=shared(),f=ids=>({folders:ids.map(id=>[id,[id+'1']])}),w=win(s,f(['a','b','c']));assert.deepEqual(w.folders(),['a','b','c']);
 w.show(f(['a','n','b','c']));assert.deepEqual(w.folders(),['a','n','b','c'],'between a and b, as in BOTS');
 w.show(f(['c','b','n','a']));assert.deepEqual(w.folders(),['a','n','b','c']);
 drag(w,'c','a',false,'folder');assert.deepEqual(w.folders(),['c','a','n','b']);
 w.show(f(['a','n','b','c','m']));assert.deepEqual(w.folders(),['c','a','n','b','m'],'after every folder BOTS lists before it');
 w.show(f(['a','n','x','b','c','m']));assert.deepEqual(w.folders(),['x','c','a','n','b','m'],'no place keeps BOTS order with c: top');
 w.show(f(['t1','t2','a','n','x','b','c','m']));assert.deepEqual(w.folders(),['t1','t2','x','c','a','n','b','m'],'first in BOTS: top, in BOTS order');
 w.show(f(['a','b']));w.show(f(['t1','t2','a','n','x','b','c','m']));assert.deepEqual(w.folders(),['t1','t2','x','c','a','n','b','m']);
 assert.deepEqual(win(s,f(['m','b','a','c','n','x','t2','t1'])).folders(),['t1','t2','x','c','a','n','b','m']);
});
test('R12 O7 Reset takes a fresh BOTS snapshot with Undo; a Reset that changes nothing offers no Undo',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a','b','c']],['q',['x']]]});w.layout.reset();assert.equal(w.layout.snapshot().canUndo,false);
 drag(w,'c','a');drag(w,'q','z',false,'folder');w.show({folders:[['q',['x']],['z',['b','c','a']]]});assert.deepEqual(w.ids(),['c','a','b']);
 w.layout.reset();assert.deepEqual(w.ids(),['b','c','a']);assert.deepEqual(w.folders(),['q','z']);assert.equal(w.layout.snapshot().canUndo,true);
 w.show({folders:[['z',['a','b','c']],['q',['x']]]});assert.deepEqual(w.ids(),['b','c','a'],'the reset snapshot is stable too');assert.deepEqual(w.folders(),['q','z']);
 w.layout.undo();assert.deepEqual(w.ids(),['c','a','b']);assert.deepEqual(w.folders(),['q','z']);assert.equal(w.layout.snapshot().canUndo,false);
 assert.deepEqual(win(s,{folders:[['z',['a','b','c']],['q',['x']]]}).ids(),['c','a','b']);
});
test('R12 O8 upgrade from 3894c210 (no layout): BOTS order snapshot, then stable',()=>{
 const s=shared(),w=win(s,z('b','a','c'));assert.deepEqual(w.ids(),['b','a','c']);assert.equal(s.writes,1);w.show(z('c','b','a'));assert.deepEqual(w.ids(),['b','a','c']);
});
// Upgrade from saved documents of earlier candidates: the first view equals what that candidate showed, for random histories.
for(const [label,mod] of [['89a5b523',r11],['bc7d98e3',r10]])test('R12 O8 upgrade from '+label+' documents keeps the visible order (random histories), then stable',()=>{
 let seed=label==='89a5b523'?0x8945:0xbc7d;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n;};
 const shuffle=a=>{const b=[...a];for(let i=b.length-1;i>0;i--){const j=rnd(i+1);[b[i],b[j]]=[b[j],b[i]];}return b;};
 let cases=0,jumps=0,later=0;
 for(let c=0;c<300;c++){
  const pool=['a','b','c','d','e','f','g'],fold=['z','q','r'],hid=rnd(3)?[]:['h1','h2'];let present=pool.slice(0,3+rnd(4)),folders=[...fold];
  const spec=()=>({conn:'c1',folders:folders.map(id=>[id,id==='z'?present:[id+'1',id+'2']]),hidden:hid});
  const s=shared(),o=win(s,spec(),mod);
  for(let i=0;i<1+rnd(8);i++){const r=rnd(5);if(r<2&&present.length>1){const ids=o.ids('z');const a=ids[rnd(ids.length)];let b=ids[rnd(ids.length)];if(a===b)continue;drag(o,a,b,Boolean(rnd(2)));}else if(r===2){drag(o,fold[rnd(3)],fold[rnd(3)],Boolean(rnd(2)),'folder');}else if(r===3){present=shuffle(present);o.show(spec());}else{present=shuffle(rnd(2)?pool.slice(0,2+rnd(6)):present);folders=shuffle(folders);o.show(spec());}}
  if(rnd(2)){present=shuffle(present);folders=shuffle(folders);}
  const legacy=s.read()??{},oldView=win(shared(legacy),spec(),mod),n=win(s,spec());cases++;
  if(n.view()!==oldView.view())jumps++;
  const before=n.view();present=shuffle(present);folders=shuffle(folders);n.show(spec());if(n.view()!==before)later++;
 }
 console.log('R12_UPGRADE '+JSON.stringify({from:label,cases,jumps,reorderedAfterUpgrade:later}));
 assert.equal(jumps,0);assert.equal(later,0);
});
test('R12 O8 upgraded document keeps the earlier candidate fields for other connections, no write until first sight',()=>{
 const legacy={version:1,folders:[],bots:{},positions:{'section:z':{c:0}},known:{'section:z':['a','b','c']},folderPositions:{},collapsed:['quick:hidden']};
 const s=shared(legacy),a=win(s,{conn:'c1',...z('a','b','c')});assert.deepEqual(a.ids(),['c','a','b']);
 const b=win(s,{conn:'c2',...z('b','a','c')});assert.deepEqual(b.ids(),['c','b','a']);
 a.show({conn:'c1',...z('b','c','a')});assert.deepEqual(a.ids(),['c','a','b']);
});
test('R12 O9 U1 two windows: the second adopts the first snapshot; both windows\' moves merge',()=>{
 const s=shared(),a=win(s,z('a','b','c','d')),b=win(s,z('d','c','b','a'));assert.deepEqual(b.ids(),['a','b','c','d']);
 drag(a,'c','a');b.show(z('d','c','b','a'));drag(b,'d','b');a.show(z('a','b','c','d'));
 assert.deepEqual(a.ids(),['c','a','d','b']);assert.deepEqual(win(s,z('a','b','c','d')).ids(),['c','a','d','b']);
 const s2=shared(),x=win(s2,{}),y=win(s2,z('b','a'));x.show(z('a','b'));assert.deepEqual(x.ids(),['b','a']);
});
test('R12 O10 U2 empty, loading and failed lists never write and lose nothing',()=>{
 const s=shared(),spec=z('a','b','c'),w=win(s,spec);drag(w,'c','a');const n=s.writes,before=s.read();
 for(const next of [{},{status:'loading',folders:[['z',['b','a','c','new']]]},{status:'error',folders:[['z',['new','c']]]},{status:'idle'}]){w.show(next);assert.equal(s.writes,n,JSON.stringify(next));assert.deepEqual(s.read(),before);}
 w.show(spec);assert.deepEqual(w.ids(),['c','a','b']);
 const fresh=shared();win(fresh,{status:'error',folders:[['z',['a']]]});win(fresh,{});assert.equal(fresh.writes,0);assert.equal(fresh.read(),undefined);
});
test('R12 O11 two connections are independent (same profile names, same folder ids)',()=>{
 const s=shared(),a=win(s,{conn:'c1',...z('a','b','c')}),b=win(s,{conn:'c2',...z('c','b','a')});assert.deepEqual(b.ids(),['c','b','a']);
 drag(a,'c','a');drag(b,'a','c');a.show({conn:'c1',...z('a','b','c')});b.show({conn:'c2',...z('c','b','a')});
 assert.deepEqual(a.ids(),['c','a','b']);assert.deepEqual(b.ids(),['a','c','b']);
 const sw=win(s,{conn:'c2',...z('a','b','c')});sw.show({conn:'c1',...z('b','a','c')});assert.deepEqual(sw.ids(),['c','a','b']);drag(sw,'b','c');sw.show({conn:'c2',...z('b','c','a')});assert.deepEqual(sw.ids(),['a','c','b']);
});
test('R12 O12 failing storage: one snapshot attempt per new folder, moves local, recovery saves and merges',()=>{
 const s=shared();s.fail=true;const w=win(s,{folders:[['z',['a','b','c']],['q',['x']]]});assert.equal(s.attempts,1);
 for(let i=0;i<30;i++)w.show({folders:[['z',['c','b','a']],['q',['x']]]});assert.equal(s.attempts,1,'no retry loop while rendering');assert.deepEqual(w.ids(),['a','b','c']);
 drag(w,'c','a');assert.deepEqual(w.ids(),['c','a','b']);assert.match(w.layout.snapshot().message,/not saved/i);
 w.show({folders:[['z',['b','a','c']],['q',['x']]]});assert.deepEqual(w.ids(),['c','a','b']);
 s.fail=false;const other=win(s,{folders:[['z',['b','a','c']],['q',['x','y']]]});drag(other,'x','y',true);
 w.layout.toggle('section:q');assert.equal(w.layout.snapshot().message,'');
 // Recovery re-runs this window's unsaved gestures over what the other window saved: "c first" holds there too.
 const reload=win(s,{folders:[['z',['b','a','c']],['q',['x','y']]]});assert.deepEqual(reload.ids('z'),['c','b','a']);assert.deepEqual(reload.ids('q'),['y','x']);assert.equal(win(s,{folders:[['z',['b','a','c']],['q',['x']]]}).view(),w.view(),'window and a reload agree');
});
test('R12 O13 cap: snapshot past the cap is not written, move refused visibly, Reset frees space',()=>{
 const order={c9:Object.fromEntries(Array.from({length:100},(_,i)=>['section:f'+i,Array.from({length:100},(_,j)=>'b'+j)]))};
 const s=shared({version:1,order,folderOrder:{},collapsed:[]}),before=s.read(),w=win(s,z('a','b','c'));
 assert.deepEqual(w.ids(),['a','b','c']);assert.deepEqual(s.read(),before);assert.match(w.layout.snapshot().message,/capacity/i);
 assert.equal(drag(w,'c','a'),false);assert.deepEqual(w.ids(),['a','b','c']);assert.deepEqual(s.read(),before);
 w.layout.reset();assert.ok(JSON.stringify(s.read()).length<JSON.stringify(before).length);drag(w,'c','a');assert.deepEqual(w.ids(),['c','a','b']);
});
test('R12 O14 Hidden section keeps its own stable order and hiding never forgets the folder slot',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a','b','c']]],hidden:['h1','h2']});drag(w,'h2','h1',false);assert.deepEqual(w.ids(HIDDEN_KEY),['h2','h1']);
 w.show({folders:[['z',['a','c']]],hidden:['b','h1','h2']});assert.deepEqual(w.ids(HIDDEN_KEY),['b','h2','h1']);
 w.show({folders:[['z',['c','b','a']]],hidden:['h1','h2']});assert.deepEqual(w.ids('z'),['a','b','c']);assert.deepEqual(w.ids(HIDDEN_KEY),['h2','h1']);
});

// Random: two connections, two windows per connection plus one switching window, BOTS lists changing between gestures.
test('R12 random: drags (both halves), Alt (both directions), folder moves, changing BOTS lists — 0 wrong, 0 unrequested order changes',()=>{
 let seed=0x12c0de;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n;};
 const shuffle=a=>{const b=[...a];for(let i=b.length-1;i>0;i--){const j=rnd(i+1);[b[i],b[j]]=[b[j],b[i]];}return b;};
 const c={moves:0,dropAbove:0,dropBelow:0,altUp:0,altDown:0,folderMoves:0,cross:0,crossHeader:0,hiddenRefused:0,botsChanges:0,returns:0,newBots:0,membership:0,botsWins:0,crossEmpty:0,deletedFilings:0,reloads:0,empties:0,wrong:0,unrequested:0,newNotOnTop:0,reloadDiff:0,renderWrites:0,membershipWrong:0};
 for(let sq=0;sq<200;sq++){
  const s=shared(),conns=['c1','c2'],world={};let fresh=0;
  for(const cn of conns)world[cn]={folders:['z','q','r'].map(id=>({id,order:Array.from({length:3+rnd(4)},(_,i)=>id+i)})),hidden:new Set(),absent:new Set(),home:{}};
  for(const cn of conns)for(const f of world[cn].folders)for(const b of f.order)world[cn].home[b]=f.id;
  const spec=cn=>{const W=world[cn];return {conn:cn,folders:W.folders.map(f=>[f.id,f.order.filter(b=>!W.hidden.has(b)&&!W.absent.has(b))]),hidden:W.folders.flatMap(f=>f.order).filter(b=>W.hidden.has(b)&&!W.absent.has(b))};};
  const wins={c1:[win(s,spec('c1')),win(s,spec('c1'))],c2:[win(s,spec('c2')),win(s,spec('c2'))]},sw=win(s,spec('c1'));
  const rel=new Map(),seen=new Map();// pair order and seen sets per conn|scope
  const ovr={c1:{},c2:{}};// R14 oracle: LAUNCH membership overrides per connection (bot -> folder)
  const scopes=cn=>[...world[cn].folders.map(f=>f.id),HIDDEN_KEY,'@folders'];
  const visible=(w,sc)=>sc==='@folders'?w.folders():w.ids(sc)??[];
  function observe(cn,w,moved,sc0){
   for(const sc of scopes(cn)){
    const ids=visible(w,sc),tag=cn+'|'+sc,known=seen.get(tag)??new Set();seen.set(tag,known);
    const arrivals=ids.filter(id=>!known.has(id));
    if(arrivals.length&&sc!=='@folders'){if(JSON.stringify(ids.slice(0,arrivals.length))!==JSON.stringify(arrivals))c.newNotOnTop++;}
    for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){const [x,y]=[ids[i],ids[j]],k=tag+'|'+(x<y?x+'|'+y:y+'|'+x),v=x<y;
     if(sc===sc0&&(x===moved||y===moved)){rel.set(k,v);continue;}
     if(rel.has(k)&&rel.get(k)!==v)c.unrequested++;rel.set(k,v);}
    if(sc===sc0&&moved)for(const k of [...rel.keys()])if(k.startsWith(tag+'|')&&k.split('|').slice(2).includes(moved)){const other=k.split('|').slice(2).find(x=>x!==moved);if(!ids.includes(other))rel.delete(k);}
    for(const id of ids)known.add(id);
   }
  }
  const forget=(cn,sc,b)=>{const tag=cn+'|'+sc;seen.get(tag)?.delete(b);for(const k of [...rel.keys()])if(k.startsWith(tag+'|')&&k.split('|').slice(2).includes(b))rel.delete(k);};
  const sync=()=>{for(const cn of conns)for(const w of wins[cn])w.show(spec(cn));};
  for(const cn of conns)observe(cn,wins[cn][0],null,null);
  for(let step=0;step<120;step++){
   const cn=conns[rnd(2)],W=world[cn],r=rnd(24);let w=rnd(5)===0?sw.show(spec(cn)):wins[cn][rnd(2)].show(spec(cn));
   if(r<9){// bot move
    const sc=rnd(5)===0?HIDDEN_KEY:W.folders[rnd(3)].id,ids=w.ids(sc)??[];if(ids.length<2)continue;
    const before=[...ids],from=before[rnd(before.length)];let expected=[...before];
    if(rnd(3)===0){const d=rnd(2)?1:-1,at=before.indexOf(from)+d;if(at<0||at>=before.length)continue;expected.splice(at-d,1);expected.splice(at,0,from);alt(w,from,d);c[d<0?'altUp':'altDown']++;}
    else{const to=before[rnd(before.length)];if(to===from)continue;const after=Boolean(rnd(2));expected.splice(expected.indexOf(from),1);expected.splice(expected.indexOf(to)+(after?1:0),0,from);drag(w,from,to,after);c[after?'dropBelow':'dropAbove']++;}
    c.moves++;if(JSON.stringify(w.ids(sc))!==JSON.stringify(expected))c.wrong++;sync();observe(cn,w,from,sc);
   }else if(r<11){// folder move
    const ids=w.folders();if(ids.length<2)continue;const from=ids[rnd(ids.length)],to=ids[rnd(ids.length)];if(from===to)continue;const after=Boolean(rnd(2)),expected=[...ids];expected.splice(expected.indexOf(from),1);expected.splice(expected.indexOf(to)+(after?1:0),0,from);
    if(rnd(3)===0){const d=rnd(2)?1:-1,at=ids.indexOf(from)+d;if(at<0||at>=ids.length)continue;const e2=[...ids];e2.splice(at-d,1);e2.splice(at,0,from);alt(w,from,d,'folder');if(JSON.stringify(w.folders())!==JSON.stringify(e2))c.wrong++;}
    else{drag(w,from,to,after,'folder');if(JSON.stringify(w.folders())!==JSON.stringify(expected))c.wrong++;}
    c.folderMoves++;c.moves++;sync();observe(cn,w,from,'@folders');
   }else if(r<15){// R14: LAUNCH-only cross-folder move onto a row (either half) or a header (top); Hidden refused
    const shown=w.folders();if(shown.length<2)continue;
    if(rnd(6)===0){
     // R15 C1: a target row comes from a folder that has rows (an emptied folder is shown with none).
     const filled=shown.filter(f=>w.ids(f).length);if(!filled.length)continue;
     const hid=w.ids(HIDDEN_KEY)??[],ids=w.ids(filled[rnd(filled.length)]),before=w.view(),n=s.writes;if(!hid.length)continue;let refusal;
     if(rnd(2)){w.layout.begin('bot',key(cn,hid[rnd(hid.length)]));w.layout.hover('bot',key(cn,ids[rnd(ids.length)]));refusal=w.layout.snapshot().refusal;w.layout.drop('bot',key(cn,ids[0]));}
     else{w.layout.begin('bot',key(cn,ids[rnd(ids.length)]));w.layout.hover('folder',HIDDEN_KEY);refusal=w.layout.snapshot().refusal;w.layout.drop('folder',HIDDEN_KEY);}
     w.layout.end();c.hiddenRefused++;if(!/Hidden/.test(refusal?.text??'')||w.view()!==before||s.writes!==n)c.wrong++;continue;
    }
    // R15 C1: a folder LAUNCH emptied stays shown with no rows: never a source, and only its header (top) as a target.
    const sources=shown.filter(f=>w.ids(f).length);if(!sources.length)continue;
    const src=sources[rnd(sources.length)],others=shown.filter(f=>f!==src),dst=others[rnd(others.length)],a=w.ids(src),b=w.ids(dst),from=a[rnd(a.length)],expected=[...b];
    if(!b.length)c.crossEmpty++;
    if(!b.length||rnd(4)===0){w.layout.begin('bot',key(cn,from));w.layout.hover('folder','section:'+dst,Boolean(rnd(2)));w.layout.drop('folder','section:'+dst,Boolean(rnd(2)));w.layout.end();expected.unshift(from);c.crossHeader++;}
    else{const to=b[rnd(b.length)],after=Boolean(rnd(2));expected.splice(b.indexOf(to)+(after?1:0),0,from);drag(w,from,to,after);c[after?'dropBelow':'dropAbove']++;}
    c.cross++;c.moves++;
    if(JSON.stringify(w.ids(dst))!==JSON.stringify(expected)||JSON.stringify(w.ids(src)??[])!==JSON.stringify(a.filter(x=>x!==from)))c.wrong++;
    const home=W.folders.find(f=>f.order.includes(from)).id;if(dst===home)delete ovr[cn][from];else ovr[cn][from]=dst;
    forget(cn,src,from);if(!seen.has(cn+'|'+dst))seen.set(cn+'|'+dst,new Set());seen.get(cn+'|'+dst).add(from);
    sync();observe(cn,w,from,dst);
   }else{// BOTS-side change
    c.botsChanges++;const f=W.folders[rnd(3)],all=W.folders.flatMap(x=>x.order),kind=rnd(9);
    if(kind===0)f.order=shuffle(f.order);
    else if(kind===1)W.folders=shuffle(W.folders);
    else if(kind===2){const back=[...W.hidden].filter(b=>!W.absent.has(b)),b=back.length&&rnd(2)?back[rnd(back.length)]:all[rnd(all.length)];if(W.hidden.has(b)){W.hidden.delete(b);c.returns++;}else W.hidden.add(b);}
    else if(kind===3){const back=[...W.absent],b=back.length&&rnd(2)?back[rnd(back.length)]:all[rnd(all.length)];if(W.absent.has(b)){W.absent.delete(b);c.returns++;}else{W.absent.add(b);
     // R15 C5: a bot deleted from BOTS loses its LAUNCH filing (and so its slot in the filed folder).
     if(ovr[cn][b]){forget(cn,ovr[cn][b],b);delete ovr[cn][b];c.deletedFilings++;}}}
    else if(kind===4){const n=1+rnd(3);for(let i=0;i<n;i++){const b='n'+(fresh++);f.order.splice(rnd(f.order.length+1),0,b);W.home[b]=f.id;c.newBots++;}}
    else if(kind===5){const vis=all.filter(b=>!W.hidden.has(b)&&!W.absent.has(b)),b=vis[rnd(vis.length)];if(!b)continue;const from=W.folders.find(x=>x.order.includes(b)),to=W.folders.filter(x=>x!==from)[rnd(2)];from.order=from.order.filter(x=>x!==b);to.order.splice(rnd(to.order.length+1),0,b);
     // R14: BOTS wins over a LAUNCH override; the bot leaves the folder it was shown in (unless BOTS filed it there).
     const shownIn=ovr[cn][b]??from.id;if(ovr[cn][b]){c.botsWins++;delete ovr[cn][b];}if(shownIn!==to.id)forget(cn,shownIn,b);c.membership++;}
    else if(kind===6){const n=s.writes;w.show({conn:cn});w.show({conn:cn,status:'error'});if(s.writes!==n)c.renderWrites++;c.empties++;}
    else if(kind===7){const fresh2=win(s,spec(cn));c.reloads++;if(fresh2.view()!==wins[cn][0].show(spec(cn)).view())c.reloadDiff++;}
    else for(const x of W.folders)x.order=shuffle(x.order);
    sync();for(const k of conns)observe(k,wins[k][0],null,null);
    const n=s.writes;for(const k of conns)wins[k][1].show(spec(k));if(s.writes!==n)c.renderWrites++;
   }
   // R14 oracle: every shown bot is in its LAUNCH folder (override) or else its BOTS folder.
   for(const k of conns){const v=wins[k][0].show(spec(k)),Wk=world[k];for(const f of Wk.folders)for(const b of f.order){if(Wk.hidden.has(b)||Wk.absent.has(b))continue;if(!(v.ids(ovr[k][b]??f.id)??[]).includes(b))c.membershipWrong++;}}
  }
 }
 console.log('R12_RANDOM '+JSON.stringify({seed:'0x12c0de',sequences:200,...c}));
 assert.equal(c.wrong,0,'wrong');assert.equal(c.unrequested,0,'unrequested');assert.equal(c.newNotOnTop,0,'new not on top');assert.equal(c.reloadDiff,0,'reload');assert.equal(c.renderWrites,0,'render writes');assert.equal(c.membershipWrong,0,'membership');
 for(const k of ['dropAbove','dropBelow','altUp','altDown','folderMoves','returns','newBots','membership','cross','crossHeader','hiddenRefused','botsWins','deletedFilings'])assert.ok(c[k]>100,k+' exercised '+c[k]);
 assert.ok(c.crossEmpty>50,'R15 C1 drops onto an emptied folder exercised '+c.crossEmpty);
});
