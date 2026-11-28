import './stubs/register.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,host} from './stubs/sdk.mjs';
const {registerQuickTab}=await import('../src/host-adapter.mjs');
const {QuickPane}=await import('../src/pane.mjs');
const {createQuickLayout,LAYOUT_KEY,HIDDEN_KEY}=await import('../src/sections.mjs');
// REVIEW15 follow-up: C1 (a folder LAUNCH emptied stays as an empty drop target), X6 (drag state across a mid-drag
// refresh / re-render; no row shift from the loading line), C3 (unreadable BOTS records keep the last good), C5
// (filings of bots deleted from BOTS are dropped).
const KEYS={sections:'hermes.plugin.hermes-bots.bot-sections-v1',v2:'hermes.plugin.hermes-bots.bot-meta-v2',v1:'hermes.plugin.hermes-bots.bot-meta'};
const WORK='sec-mwwh0osz-4myr4',LOOSE='section:unassigned',FOLDER_HINT=/Drop folders on named folder headers/;
const ui=(name,extra)=>extra===undefined?{name}:{name,ui_meta:{'hermes-bots':extra}};
const flush=async()=>{for(let i=0;i<35;i++)await Promise.resolve();};
const flatten=x=>x&&typeof x==='object'?[x,...(Array.isArray(x.props?.children)?x.props.children:[x.props?.children]).flatMap(flatten)]:[];
const txt=x=>typeof x==='string'||typeof x==='number'?String(x):x?(Array.isArray(x.props?.children)?x.props.children:[x.props?.children]).map(txt).join(' '):'';
const looseNames=['default','one','two','spikeother','coach','finance'];
const liveProfiles=()=>[ui('work',{sectionId:WORK,sectionName:'WORK',created:1000}),ui('work-mail'),...looseNames.map(n=>ui(n))];
const liveLocal=()=>({[KEYS.sections]:JSON.stringify([{id:WORK,name:'WORK'}]),[KEYS.v2]:JSON.stringify({'local::work-mail':{sectionId:WORK,sectionName:'WORK',created:2000},'local::work':{sectionId:WORK,sectionName:'WORK'}})});

async function env({local=liveLocal(),reply=liveProfiles()}={}){
 const e=setup(),writes=[],reads=[],rpc=[],values={...local};let current=reply;
 const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(k){reads.push(k);assert.ok(Object.values(KEYS).includes(k),'unexpected foreign read '+k);return values[k]??null;},setItem(){assert.fail('foreign write');},removeItem(){assert.fail('foreign delete');},clear(){assert.fail('foreign clear');},key(){assert.fail('foreign enumeration');}}});
 e.ctx.storage.set=(k,v)=>{assert.ok(['quick-state.v1',LAYOUT_KEY].includes(k),'plugin-own keys only: '+k);writes.push([k,structuredClone(v)]);e.storage.set(k,structuredClone(v));};
 e.routes.push(...reply.filter(p=>!['default','one','two','spikeother'].includes(p.name)).map(p=>({connectionId:'local',profile:p.name,targetProfile:p.name,mode:'local'})));
 const original=host.requestProfile,asset=host.request;
 host.requestProfile=(route,method,...args)=>{rpc.push(method);return method==='profiles.list'?Promise.resolve({profiles:structuredClone(current)}):original(route,method,...args);};
 host.request=(...args)=>{rpc.push(args[0]);return asset(...args);};
 registerQuickTab(e.ctx);const model=e.contributions.find(c=>c.area==='panes').render().props.model;await flush();
 return {...e,model,writes,reads,rpc,values,replace(next){current=next;},setLocal(k,v){values[k]=v===undefined?undefined:typeof v==='string'?v:JSON.stringify(v);},render:()=>QuickPane({model}),
  close(){e.dispose();if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage;}};
}
const rows=(e,k)=>e.model.getSnapshot().roster.sections.find(s=>s.key===k)?.rowKeys.map(x=>JSON.parse(x)[1]);
const bk=p=>JSON.stringify(['local',p]);
const nodes=e=>flatten(e.render());
const botNode=(e,p)=>nodes(e).find(n=>n.props?.['data-bot-key']===bk(p));
const header=(e,id)=>nodes(e).find(n=>n.props?.['data-section-key']===id);
const emptyRow=(e,id)=>nodes(e).find(n=>n.props?.['data-empty-folder']===id);
const countOf=(e,id)=>txt(nodes(e).find(n=>n.props?.id==='hermes-quick-tab:count:'+encodeURIComponent(id)));
const rect=half=>({currentTarget:{getBoundingClientRect:()=>({top:0,height:20})},clientY:half==='below'?15:5});
const event=extra=>({preventDefault(){},stopPropagation(){},dataTransfer:{types:['application/x-hermes-quick-layout'],setData(){},effectAllowed:'',dropEffect:''},...extra});
const paneDrag=(e,from,target,half='above')=>{botNode(e,from).props.onDragStart(event());const t=target();t.props.onDragOver(event(rect(half)));target().props.onDrop(event(rect(half)));botNode(e,from)?.props.onDragEnd(event());};

// Model-level helpers (as review14).
const key=(c,p)=>JSON.stringify([c,p]);
function shared(raw){let value=raw===undefined?undefined:structuredClone(raw);const s={writes:0,get:(_k,f)=>value===undefined?f:structuredClone(value),read:()=>structuredClone(value),
 door(){const d={fail:false,get:s.get,set(k,v){assert.equal(k,LAYOUT_KEY);if(d.fail)throw Error('full');s.writes++;value=structuredClone(v);}};return d;}};return s;}
function make({conn='c1',status='ready',folders=[],loose=[],hidden=[],folderIds}={}){
 const row=(p,sectionKey,h=false)=>({key:key(conn,p),scope:{connectionId:conn,profile:p},name:p,hasRoute:true,hidden:h,sectionKey});
 const rows=[...folders.flatMap(([id,ps])=>ps.map(p=>row(p,'section:'+id))),...loose.map(p=>row(p,LOOSE))];
 const sections=folders.filter(([,ps])=>ps.length).map(([id,ps])=>({key:'section:'+id,name:id.toUpperCase(),rowKeys:ps.map(p=>key(conn,p))}));
 if(loose.length)sections.push({key:LOOSE,name:'Unassigned',rowKeys:loose.map(p=>key(conn,p))});
 const ids=folderIds??folders.map(([id])=>'section:'+id);
 return {status,line:'',connectionId:conn,rows,hiddenRows:hidden.map(([p,f])=>row(p,f?'section:'+f:LOOSE,true)),hiddenCount:hidden.length,sections,folderIds:ids,folderNames:Object.fromEntries(folders.map(([id])=>['section:'+id,id.toUpperCase()]).filter(([k])=>ids.includes(k)))};
}
const sk=f=>f===HIDDEN_KEY||f===LOOSE||f.startsWith('section:')?f:'section:'+f;
function win(store,spec){
 let current=make(spec),sections=[];const door=store.door();
 const layout=createQuickLayout({storage:door,onChange(){sections=layout.project(current);}});
 sections=layout.project(current);
 const w={layout,door,get conn(){return current.connectionId;},show(next){current=make(next);sections=layout.project(current);return w;},
  ids:(f='z')=>sections.find(s=>s.key===sk(f))?.rowKeys.map(x=>JSON.parse(x)[1]),keys:()=>sections.map(s=>s.key),view:()=>JSON.stringify(sections.map(s=>[s.key,s.rowKeys,s.collapsed]))};
 return w;
}
function drag(w,from,to,after=false){w.layout.begin('bot',key(w.conn,from));w.layout.hover('bot',key(w.conn,to),after);const r=w.layout.drop('bot',key(w.conn,to),after);w.layout.end();return r;}
function onHeader(w,from,folder,after=false){w.layout.begin('bot',key(w.conn,from));w.layout.hover('folder',sk(folder),after);const r=w.layout.drop('folder',sk(folder),after);w.layout.end();return r;}
const ov=(s,c='c1')=>s.read()?.overrides?.[c];

// ---------------------------------------------------------------- C1
test('R15 C1 K3: a BOTS folder LAUNCH emptied stays shown (no rows) and its bot can be dropped back on its header',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a']],['q',['x','y']]],loose:['l1']});
 assert.equal(onHeader(w,'a',LOOSE),true);assert.deepEqual(w.ids(LOOSE),['a','l1']);
 assert.deepEqual(w.keys(),['section:z','section:q',LOOSE]);assert.deepEqual(w.ids('z'),[]);
 assert.equal(onHeader(w,'a','z'),true);assert.deepEqual(w.ids('z'),['a']);assert.equal(ov(s),undefined,'drag back clears the filing');
});
test('R15 C1 Unassigned emptied by LAUNCH stays shown; a folder BOTS has with no bot at all still is not shown',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a']],['q',[]]],loose:['l1']});
 assert.deepEqual(w.keys(),['section:z',LOOSE]);
 onHeader(w,'l1','z');assert.deepEqual(w.keys(),['section:z',LOOSE]);assert.deepEqual(w.ids(LOOSE),[]);
 onHeader(w,'l1',LOOSE);assert.deepEqual(w.ids(LOOSE),['l1']);assert.equal(ov(s),undefined);
 const again=win(s,{folders:[['z',['a']],['q',[]]],loose:['l1']});assert.deepEqual(again.keys(),['section:z',LOOSE]);
});
test('R15 C1 the emptied folder stays where it was, can still be reordered, and reloads keep it',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a']],['q',['x']],['r',['r1']]]});
 onHeader(w,'x','r');assert.deepEqual(w.keys(),['section:z','section:q','section:r']);
 w.layout.begin('folder','section:q');w.layout.drop('folder','section:z');w.layout.end();assert.deepEqual(w.keys(),['section:q','section:z','section:r']);
 assert.deepEqual(win(s,{folders:[['z',['a']],['q',['x']],['r',['r1']]]}).keys(),['section:q','section:z','section:r']);
});
test('R15 C1 pane: the emptied folder draws a header like the others (0 bots) and a "Drop bots here" row; real drops bring the bots back',async()=>{
 const e=await env();
 try{
  paneDrag(e,'work-mail',()=>header(e,LOOSE));paneDrag(e,'work',()=>botNode(e,'one'),'below');
  assert.deepEqual(rows(e,'section:'+WORK),[]);
  const empty=header(e,'section:'+WORK),other=header(e,LOOSE);assert.ok(empty,'WORK header drawn');
  // Same element, props, style and children as another header (Unassigned is a fixed footer, so only draggable differs).
  const shape=n=>({type:n.type,keys:Object.keys(n.props).sort(),style:n.props.style,children:n.props.children.map(c=>c.type)});
  assert.deepEqual(shape(empty),shape(other),'same element, props and style as another header');assert.equal(empty.props.draggable,true);
  assert.equal(countOf(e,'section:'+WORK),'0 bots');assert.match(txt(empty),/WORK\s+0/);
  const row=emptyRow(e,'section:'+WORK);assert.ok(row);assert.match(txt(row),/^Drop bots here$/);assert.notEqual(row.props.draggable,true);
  assert.equal(nodes(e).filter(n=>n.props?.['data-empty-folder']).length,1,'only the emptied folder has the row');
  paneDrag(e,'work',()=>emptyRow(e,'section:'+WORK));assert.deepEqual(rows(e,'section:'+WORK),['work']);assert.equal(emptyRow(e,'section:'+WORK),undefined);
  paneDrag(e,'work-mail',()=>header(e,'section:'+WORK));assert.deepEqual(rows(e,'section:'+WORK),['work-mail','work']);
  assert.equal(e.writes.at(-1)[1].overrides,undefined,'both filings cleared');
  assert.ok(!e.rpc.some(m=>m!=='profiles.list'&&m!=='profiles.get_asset'),'0 RPC from layout actions');
 }finally{e.close();}
});
test('R15 C1 pane: hovering the empty row marks the header as the drop target; Hidden is never drawn as an empty target',async()=>{
 const e=await env({reply:[...liveProfiles(),ui('ghost',{hidden:true})]});
 try{
  paneDrag(e,'work-mail',()=>header(e,LOOSE));paneDrag(e,'work',()=>header(e,LOOSE));
  botNode(e,'coach').props.onDragStart(event());emptyRow(e,'section:'+WORK).props.onDragOver(event(rect('below')));
  assert.equal(header(e,'section:'+WORK).props['data-drop-indicator'],'after');e.model.endLayoutDrag();
  assert.equal(emptyRow(e,'quick:hidden'),undefined);
 }finally{e.close();}
});

// ---------------------------------------------------------------- X6
test('R15 X6 a bot drag survives mid-drag re-renders (loading, then ready) and its drop onto its BOTS folder clears the filing',()=>{
 const s=shared(),spec={folders:[['z',['a','b','c']],['q',['x','y']]]},w=win(s,spec);onHeader(w,'a','q');assert.deepEqual(w.ids('q'),['a','x','y']);
 w.layout.begin('bot',key('c1','a'));
 w.show({...spec,status:'loading'});w.show(spec);w.show(spec);
 assert.equal(w.layout.snapshot().drag?.kind,'bot');assert.equal(w.layout.hover('bot',key('c1','b'),true),true);
 assert.doesNotMatch(JSON.stringify(w.layout.snapshot()),FOLDER_HINT);
 assert.equal(w.layout.drop('bot',key('c1','b'),true),true);w.layout.end();
 assert.deepEqual(w.ids('z'),['b','a','c']);assert.equal(ov(s),undefined);
});
test('R15 X6 a mid-drag refresh in which BOTS moves the dragged bot keeps the bot drag (the drop still lands)',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a','b','c']],['q',['x','y']],['r',['r1']]]});onHeader(w,'a','q');
 w.layout.begin('bot',key('c1','a'));
 w.show({folders:[['z',['b','c']],['q',['x','y']],['r',['r1','a']]]});
 const d=w.layout.snapshot().drag;assert.equal(d?.kind,'bot');assert.equal(d.section,'section:r');
 assert.equal(w.layout.hover('bot',key('c1','b')),true);assert.equal(w.layout.drop('bot',key('c1','b')),true);w.layout.end();
 assert.deepEqual(w.ids('z'),['a','b','c']);assert.deepEqual(w.ids('r'),['r1']);assert.deepEqual(ov(s),{a:{to:'section:z',from:'section:r'}});
});
test('R15 X6 a drag whose bot disappears mid-drag ends; a folder drag never turns into a bot drag or back',()=>{
 const s=shared(),spec={folders:[['z',['a','b']],['q',['x']]]},w=win(s,spec);
 w.layout.begin('bot',key('c1','a'));w.show({folders:[['z',['b']],['q',['x']]]});assert.equal(w.layout.snapshot().drag,null);
 w.show(spec);w.layout.begin('folder','section:q');w.show({...spec,status:'loading'});w.show(spec);assert.equal(w.layout.snapshot().drag.kind,'folder');w.layout.end();
});
test('R15 X6 pane: the loading line never shifts the rows (its slot is always there, one line high)',async()=>{
 const e=await env();
 try{
  const layoutOf=()=>{const bots=nodes(e).find(n=>n.type==='section'&&n.props['aria-label']==='Bots');const kids=bots.props.children;const at=kids.findIndex(c=>c?.type==='section');return {at,before:kids.slice(0,at).map(c=>c===null?'null':c.type+':'+(c.props?.style?.minHeight??''))};};
  const ready=layoutOf();assert.equal(e.model.getSnapshot().roster.status,'ready');
  const pending=e.model.refreshRoster();let loading=null;
  for(let i=0;i<35&&!loading;i++){await Promise.resolve();if(e.model.getSnapshot().roster.status==='loading')loading=layoutOf();}
  assert.ok(loading,'a loading state was published');assert.equal(nodes(e).find(n=>n.props?.['data-roster-line'])?.props.children,'Loading bots…');assert.match(txt(e.render()),/Loading bots…/);
  await pending;await flush();
  assert.deepEqual(loading,ready,'same elements above the first folder while loading and when ready');
  const slot=nodes(e).find(n=>n.props?.['data-roster-line']);assert.ok(slot);assert.ok(slot.props.style.minHeight,'reserved line height');assert.equal(txt(slot),'');
 }finally{e.close();}
});
test('R15 X6 pane: a filed bot (first row under another folder\'s header) dragged across a ↻ onto its BOTS folder row lands there',async()=>{
 const e=await env();
 try{
  paneDrag(e,'coach',()=>header(e,'section:'+WORK));assert.deepEqual(rows(e,'section:'+WORK),['coach','work-mail','work']);
  botNode(e,'coach').props.onDragStart(event());
  const pending=e.model.refreshRoster();botNode(e,'finance').props.onDragOver(event(rect('below')));
  await pending;await flush();
  assert.equal(e.model.getSnapshot().layout.drag?.kind,'bot');assert.doesNotMatch(txt(e.render()),FOLDER_HINT);
  botNode(e,'finance').props.onDragOver(event(rect('below')));botNode(e,'finance').props.onDrop(event(rect('below')));botNode(e,'coach').props.onDragEnd(event());
  assert.deepEqual(rows(e,'section:'+WORK),['work-mail','work']);assert.deepEqual(rows(e,LOOSE).slice(-2),['finance','coach']);
  assert.equal(e.writes.at(-1)[1].overrides,undefined);
 }finally{e.close();}
});

// ---------------------------------------------------------------- C3
test('R15 C3 a refresh with BOTS\' records missing, malformed or only the stale legacy copy keeps the last good: nothing moves, no filing dropped, no write',async()=>{
 const e=await env();
 try{
  paneDrag(e,'work',()=>botNode(e,'one'),'below');paneDrag(e,'two',()=>botNode(e,'work-mail'),'below');
  const view=JSON.stringify(e.model.getSnapshot().roster.sections),doc=JSON.stringify(e.storage.get(LAYOUT_KEY)),n=e.writes.length;
  for(const bad of [undefined,'{broken','null','[]','"x"']){
   e.setLocal(KEYS.v2,bad);await e.model.refreshRoster();await flush();
   assert.equal(JSON.stringify(e.model.getSnapshot().roster.sections),view,'unchanged with v2 '+bad);
  }
  e.setLocal(KEYS.v2,undefined);e.setLocal(KEYS.v1,{'work-mail':{sectionId:null},'work':{sectionId:null}});await e.model.refreshRoster();await flush();
  assert.equal(JSON.stringify(e.model.getSnapshot().roster.sections),view,'stale legacy copy not applied while v2 was seen');
  assert.equal(e.writes.length,n);assert.equal(JSON.stringify(e.storage.get(LAYOUT_KEY)),doc);
  e.setLocal(KEYS.v2,liveLocal()[KEYS.v2]);await e.model.refreshRoster();await flush();
  assert.equal(JSON.stringify(e.model.getSnapshot().roster.sections),view,'readable again: same view');
  assert.deepEqual(rows(e,'section:'+WORK),['work-mail','two']);
 }finally{e.close();}
});
test('R15 C3 a fresh window that never read BOTS\' records falls back as before; a real BOTS change still shows',async()=>{
 const e=await env({local:{[KEYS.sections]:liveLocal()[KEYS.sections]}});
 try{
  assert.deepEqual(rows(e,'section:'+WORK),['work']);
  e.setLocal(KEYS.v2,liveLocal()[KEYS.v2]);await e.model.refreshRoster();await flush();assert.deepEqual(rows(e,'section:'+WORK),['work-mail','work']);
  e.setLocal(KEYS.v2,{'local::work':{sectionId:WORK,sectionName:'WORK'}});await e.model.refreshRoster();await flush();
  assert.deepEqual(rows(e,'section:'+WORK),['work'],'a readable record without work-mail is a real BOTS change');
 }finally{e.close();}
});

// ---------------------------------------------------------------- C5
test('R15 C5 the filing of a bot deleted from BOTS is dropped (once, from a loaded list); recreated it shows in its BOTS folder',()=>{
 const s=shared(),spec={folders:[['z',['a','b','c']],['q',['x','y']]]},w=win(s,spec);drag(w,'a','y');drag(w,'b','x');
 assert.deepEqual(Object.keys(ov(s)),['a','b']);
 w.show({conn:'c1'});w.show({...spec,status:'loading',folders:[]});w.show({...spec,status:'error',folders:[]});assert.deepEqual(Object.keys(ov(s)),['a','b'],'empty, loading and failed lists drop nothing');
 const n=s.writes;w.show({folders:[['z',['b','c']],['q',['x','y']]]});assert.deepEqual(ov(s),{b:{to:'section:q',from:'section:z'}});assert.equal(s.writes,n+1);
 w.show({folders:[['z',['b','c']],['q',['x','y']]]});assert.equal(s.writes,n+1,'no further writes');
 w.show(spec);assert.deepEqual(w.ids('z'),['a','c']);assert.deepEqual(w.ids('q'),['b','x','y']);assert.deepEqual(Object.keys(ov(s)),['b']);
});
test('R15 C5 a hidden bot is not deleted: it keeps its filing; another connection\'s filings are untouched',()=>{
 const s=shared(),spec={folders:[['z',['a','b']],['q',['x']]]},w=win(s,spec);drag(w,'a','x');w.show({conn:'c2',...spec});drag(w,'a','x');
 w.show({folders:[['z',['b']],['q',['x']]],hidden:[['a','z']]});assert.ok(ov(s).a);
 w.show({folders:[['z',['b']],['q',['x']]]});assert.equal(ov(s),undefined);assert.ok(ov(s,'c2').a);
});
