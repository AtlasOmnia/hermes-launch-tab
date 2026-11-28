import './stubs/register.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {setup,host} from './stubs/sdk.mjs';
import {verifyScope} from '../build/verify-scope.mjs';
const {registerQuickTab}=await import('../src/host-adapter.mjs');
const {buildRoster}=await import('../src/roster.mjs');
const {QuickPane}=await import('../src/pane.mjs');
const {createQuickLayout,LAYOUT_KEY,HIDDEN_KEY}=await import('../src/sections.mjs');
const old={roster:await import('./baselines/7054c9dd/src/roster.mjs'),sections:await import('./baselines/7054c9dd/src/sections.mjs')};// 7054c9dd source, byte copy
// SPEC-V3-STRUCTURE-CROSSFOLDER: (1) LAUNCH copies BOTS' folder structure from BOTS' own local bot meta (read-only),
// (2) LAUNCH-only cross-folder drag, (3) upgrade from 7054c9dd documents.
const KEYS={sections:'hermes.plugin.hermes-bots.bot-sections-v1',v2:'hermes.plugin.hermes-bots.bot-meta-v2',v1:'hermes.plugin.hermes-bots.bot-meta'};
const WORK='sec-mwwh0osz-4myr4',LOOSE='section:unassigned';
const ui=(name,extra)=>extra===undefined?{name}:{name,ui_meta:{'hermes-bots':extra}};
const flush=async()=>{for(let i=0;i<35;i++)await Promise.resolve();};
const flatten=x=>x&&typeof x==='object'?[x,...(Array.isArray(x.props?.children)?x.props.children:[x.props?.children]).flatMap(flatten)]:[];
const txt=x=>typeof x==='string'||typeof x==='number'?String(x):x?(Array.isArray(x.props?.children)?x.props.children:[x.props?.children]).map(txt).join(' '):'';
const scope={connectionId:'local',profile:'one'};
// The live case (7054c9dd, 2026-11-26 19:05): work carries the WORK section in its profile ui_meta; work-mail only in
// BOTS' local bot-meta-v2. BOTS shows WORK (2): Work Mail, Work; Unassigned (11).
const looseNames=['default','one','two','spikeother','coach','finance','writer','research','ops','design','travel'];
const liveProfiles=()=>[ui('work',{sectionId:WORK,sectionName:'WORK',created:1000}),ui('work-mail'),...looseNames.map(n=>ui(n))];
const liveLocal=()=>({[KEYS.sections]:JSON.stringify([{id:WORK,name:'WORK'}]),[KEYS.v2]:JSON.stringify({'local::work-mail':{sectionId:WORK,sectionName:'WORK',created:2000},'local::work':{sectionId:WORK,sectionName:'WORK'}})});
const names=(roster,key)=>roster.sections.find(s=>s.key===key)?.rowKeys.map(k=>JSON.parse(k)[1]);

async function env({local=liveLocal(),reply=liveProfiles(),saved}={}){
 const e=setup(),writes=[],reads=[],rpc=[],values={...local};let current=reply;
 const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(k){reads.push(k);assert.ok(Object.values(KEYS).includes(k),'unexpected foreign read '+k);return values[k]??null;},setItem(){assert.fail('foreign write');},removeItem(){assert.fail('foreign delete');},clear(){assert.fail('foreign clear');},key(){assert.fail('foreign enumeration');}}});
 if(saved)e.storage.set(LAYOUT_KEY,structuredClone(saved));
 e.ctx.storage.set=(k,v)=>{assert.ok(['quick-state.v1',LAYOUT_KEY].includes(k),'plugin-own keys only: '+k);writes.push([k,structuredClone(v)]);e.storage.set(k,structuredClone(v));};
 e.routes.push(...reply.filter(p=>!['default','one','two','spikeother'].includes(p.name)).map(p=>({connectionId:'local',profile:p.name,targetProfile:p.name,mode:'local'})));
 const original=host.requestProfile,asset=host.request,routeRead=host.profileRoutes;
 host.requestProfile=(route,method,...args)=>{rpc.push(method);return method==='profiles.list'?Promise.resolve({profiles:structuredClone(current)}):original(route,method,...args);};
 host.request=(...args)=>{rpc.push(args[0]);return asset(...args);};host.profileRoutes=()=>{rpc.push('routes');return routeRead();};
 registerQuickTab(e.ctx);const model=e.contributions.find(c=>c.area==='panes').render().props.model;await flush();
 return {...e,model,writes,reads,rpc,values,replace(next){current=next;},setLocal(k,v){values[k]=v===undefined?undefined:typeof v==='string'?v:JSON.stringify(v);},render:()=>QuickPane({model}),
  close(){e.dispose();if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage;}};
}
const view=e=>e.model.getSnapshot().roster.sections.map(s=>[s.name,s.rowKeys.map(k=>JSON.parse(k)[1])]);
const rows=(e,key)=>e.model.getSnapshot().roster.sections.find(s=>s.key===key)?.rowKeys.map(k=>JSON.parse(k)[1]);
const bk=p=>JSON.stringify(['local',p]);
const botNode=(e,p)=>flatten(e.render()).find(n=>n.props?.['data-bot-key']===bk(p));
const header=(e,id)=>flatten(e.render()).find(n=>n.props?.['data-section-key']===id);
const countOf=(e,id)=>txt(flatten(e.render()).find(n=>n.props?.id==='hermes-quick-tab:count:'+encodeURIComponent(id)));
const rect=half=>({currentTarget:{getBoundingClientRect:()=>({top:0,height:20})},clientY:half==='below'?15:5});
const event=extra=>({preventDefault(){},stopPropagation(){},dataTransfer:{types:['application/x-hermes-quick-layout'],setData(){},effectAllowed:'',dropEffect:''},...extra});

// ---------------------------------------------------------------- (1) structure parity
test('R14 S1 live case: work-mail (only in BOTS local bot-meta-v2) shows in WORK with work, in BOTS order; counts match BOTS',async()=>{
 const e=await env();
 try{
  assert.deepEqual(view(e),[['WORK',['work-mail','work']],['Unassigned',looseNames]]);
  assert.equal(countOf(e,'section:'+WORK),'2 bots');assert.equal(countOf(e,LOOSE),'11 bots');
  assert.match(txt(e.render()),/Work Mail/);
  assert.ok(e.reads.includes(KEYS.v2),'BOTS bot-meta-v2 read');
  assert.ok(e.writes.every(([k])=>['quick-state.v1',LAYOUT_KEY].includes(k)));
 }finally{e.close();}
});
test('R14 S2 v2 is keyed by route (connection::profile): another connection\'s record and a bare-name record are not used',()=>{
 const reply={profiles:[ui('a'),ui('b'),ui('c')]},sections=[{id:'z',name:'Zed'}];
 const r=buildRoster(reply,[],scope,sections,{v2:{'remote::a':{sectionId:'z'},'b':{sectionId:'z'},'local::c':{sectionId:'z'}},v1:{a:{sectionId:'z'}}});
 assert.deepEqual(names(r,'section:z'),['c']);assert.deepEqual(names(r,LOOSE),['a','b']);
});
for(const v2 of [undefined,null,'text',42,['local::a'],true])test('R14 S3 legacy bot-meta (name keys) is used when v2 is absent or malformed: '+JSON.stringify(v2),()=>{
 const r=buildRoster({profiles:[ui('a'),ui('b')]},[],scope,[{id:'z',name:'Zed'}],{v2,v1:{a:{sectionId:'z'},'local::b':{sectionId:'z'}}});
 assert.deepEqual(names(r,'section:z'),['a']);assert.deepEqual(names(r,LOOSE),['b']);
});
test('R14 S3 malformed or missing local meta falls back to profiles.list ui_meta (7054c9dd behaviour)',()=>{
 for(const meta of [undefined,null,{},{v2:'x',v1:[1]},{v2:{'local::a':'nope','local::b':null}}]){
  const r=buildRoster({profiles:[ui('a',{sectionId:'z',sectionName:'Zed'}),ui('b')]},[],scope,[],meta);
  assert.deepEqual(names(r,'section:z'),['a'],JSON.stringify(meta));assert.deepEqual(names(r,LOOSE),['b']);
 }
});
test('R14 S4 local fields win over ui_meta field by field (sectionId null = Unassigned); ui_meta fills fields local lacks',()=>{
 const reply={profiles:[ui('a',{sectionId:'z',sectionName:'Zed'}),ui('b',{sectionId:'z',sectionName:'Zed'}),ui('c',{sectionId:'z',sectionName:'Zed',title:'Server C'}),ui('d',{hidden:true}),ui('e')]};
 const r=buildRoster(reply,[],scope,[{id:'z',name:'Zed'},{id:'y',name:'Yak'}],{v2:{'local::a':{sectionId:null,sectionName:null},'local::b':{pinned:true},'local::c':{title:'Local C',sectionId:'y'},'local::d':{hidden:false},'local::e':{hidden:true,sectionId:'y'}}});
 assert.deepEqual(names(r,LOOSE),['a','d']);assert.deepEqual(names(r,'section:z'),['b']);assert.deepEqual(names(r,'section:y'),['c']);
 assert.equal(r.rows.find(x=>x.scope.profile==='c').name,'Local C');assert.deepEqual(r.hiddenRows.map(x=>x.scope.profile),['e']);assert.equal(r.hiddenCount,1);
 assert.equal(r.hiddenRows[0].sectionKey,'section:y','a hidden row keeps its BOTS folder');
});
test('R14 S4 pins and created from local meta drive BOTS order (pinned first, then activity)',()=>{
 const r=buildRoster({profiles:[ui('a'),ui('b'),ui('c',{created:5})]},[],scope,[],{v2:{'local::a':{created:1},'local::b':{pinned:true},'local::c':{created:9}}});
 assert.deepEqual(names(r,LOOSE),['b','c','a']);
});
test('R14 S5 alias route lends its record (connection-exact, fail-closed when two aliases claim one row)',()=>{
 const reply={profiles:[ui('default'),ui('x')]},routes=[{connectionId:'local',profile:'moxie',targetProfile:'default',mode:'local'}];
 let r=buildRoster(reply,routes,scope,[{id:'z',name:'Zed'}],{v2:{'local::moxie':{sectionId:'z',title:'Moxie'}}});
 assert.deepEqual(names(r,'section:z'),['default']);assert.equal(r.rows.find(x=>x.scope.profile==='default').name,'Moxie');
 r=buildRoster(reply,[...routes,{connectionId:'local',profile:'pip',targetProfile:'default',mode:'local'}],scope,[{id:'z',name:'Zed'}],{v2:{'local::moxie':{sectionId:'z'}}});
 assert.deepEqual(names(r,'section:z'),undefined);
 r=buildRoster(reply,[{...routes[0],connectionId:'remote'}],scope,[{id:'z',name:'Zed'}],{v2:{'local::moxie':{sectionId:'z'}}});
 assert.deepEqual(names(r,'section:z'),undefined,'another connection\'s alias never claims this row');
 r=buildRoster(reply,routes,scope,[{id:'z',name:'Zed'},{id:'y',name:'Yak'}],{v2:{'local::moxie':{sectionId:'z'},'local::default':{sectionId:'y'}}});
 assert.deepEqual(names(r,'section:y'),['default'],'the row\'s own record wins over the alias');
});
test('R14 S6 every bot row exposes its BOTS folder; the roster names every BOTS folder (also empty ones)',()=>{
 const r=buildRoster({profiles:[ui('a')]},[],scope,[{id:'z',name:'Zed'},{id:'y',name:'Yak'}],{v2:{'local::a':{sectionId:'z'}}});
 assert.deepEqual(r.folderNames,{'section:z':'Zed','section:y':'Yak'});assert.equal(r.rows[0].sectionKey,'section:z');
});
test('R14 S7 BOTS meta is re-read on each roster refresh and on LAUNCH show; malformed v2 JSON falls back to v1; no polling',async()=>{
 const e=await env();
 try{
  assert.deepEqual(rows(e,'section:'+WORK),['work-mail','work']);
  e.setLocal(KEYS.v2,{'local::work-mail':{sectionId:WORK,sectionName:'WORK',created:2000},'local::coach':{sectionId:WORK,sectionName:'WORK',created:3000}});
  const reads=e.reads.length;await e.model.refreshRoster();await flush();
  assert.ok(e.reads.length>reads);assert.deepEqual(rows(e,'section:'+WORK),['coach','work-mail','work'],'new member on top (rule 6)');
  e.setLocal(KEYS.v2,'{not json');e.setLocal(KEYS.v1,{'work-mail':{sectionId:WORK},'travel':{sectionId:WORK}});
  e.visible.set(false);await flush();e.visible.set(true);await flush();
  // R15 C3 supersedes the v1 fallback once v2 was read: an unreadable v2 keeps the last good records.
  assert.deepEqual(rows(e,'section:'+WORK),['coach','work-mail','work'],'show re-reads; unreadable v2 keeps the last good, not the stale v1');
  e.setLocal(KEYS.v2,{'local::work-mail':{sectionId:WORK,sectionName:'WORK'},'local::travel':{sectionId:WORK,sectionName:'WORK'}});e.visible.set(false);await flush();e.visible.set(true);await flush();
  assert.deepEqual(rows(e,'section:'+WORK),['travel','work-mail','work'],'show re-reads a readable v2');
  const n=e.reads.length;await new Promise(r=>setTimeout(r,30));assert.equal(e.reads.length,n,'no polling');
 }finally{e.close();}
});
// Scope guards: the reader may read exactly the three fixed BOTS keys, never write them.
const root=fileURLToPath(new URL('../',import.meta.url));
let esbuild;try{esbuild=createRequire(new URL('../package.json',import.meta.url))('esbuild');}catch{esbuild=createRequire((process.env.HERMES_DESKTOP_DIR||(process.env.HOME+'/.hermes/hermes-agent/apps/desktop'))+'/package.json')('esbuild');}
const built=esbuild.buildSync({absWorkingDir:root,entryPoints:['src/plugin-entry.mjs'],outfile:'dist/plugin.js',write:false,bundle:true,format:'esm',platform:'browser',target:'es2022',external:['@hermes/plugin-sdk','react','react/jsx-runtime'],metafile:true,legalComments:'none'});
const bundle=built.outputFiles[0].text,sources=Object.fromEntries(Object.keys(built.metafile.inputs).filter(p=>p.startsWith('src/')).map(p=>[p,readFileSync(new URL('../'+p,import.meta.url),'utf8')]));
test('R14 G1 bundle reads exactly the three fixed BOTS keys once each, and passes the scope guard',()=>{
 for(const k of Object.values(KEYS))assert.equal(bundle.split(`globalThis.localStorage.getItem("${k}")`).length,2,k);
 assert.doesNotThrow(()=>verifyScope(sources,bundle));
});
for(const [name,tail] of [
 ['write to bot-meta-v2','globalThis.localStorage.setItem("hermes.plugin.hermes-bots.bot-meta-v2","{}");'],
 ['write to bot-meta','globalThis.localStorage.setItem("hermes.plugin.hermes-bots.bot-meta","{}");'],
 ['remove bot-meta-v2','globalThis.localStorage.removeItem("hermes.plugin.hermes-bots.bot-meta-v2");'],
 ['second read of bot-meta-v2','globalThis.localStorage.getItem("hermes.plugin.hermes-bots.bot-meta-v2");'],
 ['read of the migration flag','globalThis.localStorage.getItem("hermes.plugin.hermes-bots.bot-meta-v2-migrated");'],
])test('R14 G2 scope guard rejects bundled '+name,()=>{assert.throws(()=>verifyScope(sources,bundle+tail),/C12/);});
for(const [name,change] of [
 ['reader writes bot meta',s=>s.replace("getItem('hermes.plugin.hermes-bots.bot-meta-v2')","setItem('hermes.plugin.hermes-bots.bot-meta-v2','{}')")],
 ['reader reads another key',s=>s.replace("'hermes.plugin.hermes-bots.bot-meta'","'hermes.plugin.hermes-bots.bot-meta-v2-migrated'")],
])test('R14 G2 scope guard rejects '+name,()=>{assert.throws(()=>verifyScope({...sources,'src/bots-layout-read.mjs':change(sources['src/bots-layout-read.mjs'])},bundle),/C12/);});

// ---------------------------------------------------------------- (2) cross-folder drag (layout level)
const key=(c,p)=>JSON.stringify([c,p]);
function shared(raw){let value=raw===undefined?undefined:structuredClone(raw);const s={writes:0,get:(_k,f)=>value===undefined?f:structuredClone(value),read:()=>structuredClone(value),
 door(){const d={fail:false,get:s.get,set(k,v){assert.equal(k,LAYOUT_KEY);if(d.fail)throw Error('full');s.writes++;value=structuredClone(v);}};return d;}};return s;}
// spec: {conn, status, folders:[[id,[bots in BOTS order]]], loose, hidden:[[bot,folder]], folderIds}
function make({conn='c1',status='ready',folders=[],loose=[],hidden=[],folderIds}={}){
 const row=(p,sectionKey,h=false)=>({key:key(conn,p),scope:{connectionId:conn,profile:p},name:p,hasRoute:true,hidden:h,sectionKey});
 const rows=[...folders.flatMap(([id,ps])=>ps.map(p=>row(p,'section:'+id))),...loose.map(p=>row(p,LOOSE))];
 const sections=folders.filter(([,ps])=>ps.length).map(([id,ps])=>({key:'section:'+id,name:id.toUpperCase(),rowKeys:ps.map(p=>key(conn,p))}));
 if(loose.length)sections.push({key:LOOSE,name:'Unassigned',rowKeys:loose.map(p=>key(conn,p))});
 const ids=folderIds??folders.map(([id])=>'section:'+id);
 return {status,line:'',connectionId:conn,rows,hiddenRows:hidden.map(([p,f])=>row(p,f?'section:'+f:LOOSE,true)),hiddenCount:hidden.length,sections,folderIds:ids,folderNames:Object.fromEntries(folders.map(([id])=>['section:'+id,id.toUpperCase()]).filter(([k])=>ids.includes(k)))};
}
const sk=f=>f===HIDDEN_KEY||f===LOOSE||f.startsWith('section:')?f:'section:'+f;
function win(store,spec,mod={createQuickLayout}){
 let current=make(spec),sections=[];const door=store.door();
 const layout=mod.createQuickLayout({storage:door,onChange(){sections=layout.project(current);}});
 sections=layout.project(current);
 const w={layout,door,get conn(){return current.connectionId;},
  show(next){current=make(next);sections=layout.project(current);return w;},
  ids:(f='z')=>sections.find(s=>s.key===sk(f))?.rowKeys.map(x=>JSON.parse(x)[1]),
  view:()=>JSON.stringify(sections.map(s=>[s.key,s.rowKeys,s.collapsed]))};
 return w;
}
function drag(w,from,to,after=false){w.layout.begin('bot',key(w.conn,from));w.layout.hover('bot',key(w.conn,to),after);const r=w.layout.drop('bot',key(w.conn,to),after);w.layout.end();return r;}
function onHeader(w,from,folder,after=false){w.layout.begin('bot',key(w.conn,from));const ok=w.layout.hover('folder',sk(folder),after);const r=w.layout.drop('folder',sk(folder),after);w.layout.end();return {ok,r};}
const two={folders:[['z',['a','b','c']],['q',['x','y']]]};
const ov=(s,c='c1')=>s.read()?.overrides?.[c];

test('R14 C1 a bot dropped on another folder\'s row lands there at the dropped position (both halves); BOTS order elsewhere kept',()=>{
 const s=shared(),w=win(s,two);
 assert.equal(drag(w,'a','y',false),true);assert.deepEqual(w.ids('q'),['x','a','y']);assert.deepEqual(w.ids('z'),['b','c']);
 assert.equal(drag(w,'c','x',true),true);assert.deepEqual(w.ids('q'),['x','c','a','y']);assert.deepEqual(w.ids('z'),['b']);
 assert.deepEqual(ov(s),{a:{to:'section:q',from:'section:z'},c:{to:'section:q',from:'section:z'}});
 assert.match(w.layout.snapshot().announcement,/c moved to Q, position 2 of 4/i);
});
test('R14 C1 the move persists across reloads, refreshes and BOTS activity (no writes from activity)',()=>{
 const s=shared(),w=win(s,two);drag(w,'a','y');const n=s.writes;
 w.show({folders:[['z',['c','b','a']],['q',['y','x']]]});assert.deepEqual(w.ids('q'),['x','a','y']);assert.deepEqual(w.ids('z'),['b','c']);assert.equal(s.writes,n);
 const again=win(s,{folders:[['z',['b','a','c']],['q',['x','y']]]});assert.deepEqual(again.ids('q'),['x','a','y']);assert.deepEqual(again.ids('z'),['b','c']);assert.equal(s.writes,n);
});
test('R14 C2 a bot dropped on another folder\'s header goes on top of it (either half); Unassigned header too',()=>{
 const s=shared(),w=win(s,{...two,loose:['l1','l2']});
 assert.deepEqual(onHeader(w,'b','q',true),{ok:true,r:true});assert.deepEqual(w.ids('q'),['b','x','y']);
 assert.deepEqual(onHeader(w,'x',LOOSE).r,true);assert.deepEqual(w.ids(LOOSE),['x','l1','l2']);assert.deepEqual(w.ids('q'),['b','y']);
 assert.deepEqual(onHeader(w,'l2','z').r,true);assert.deepEqual(w.ids('z'),['l2','a','c']);
});
test('R14 C3 dragging it back to its BOTS folder clears the override, at the dropped position',()=>{
 const s=shared(),w=win(s,two);drag(w,'a','y');drag(w,'a','c',false);
 assert.deepEqual(w.ids('z'),['b','a','c']);assert.deepEqual(w.ids('q'),['x','y']);assert.equal(ov(s),undefined);
 drag(w,'b','x');onHeader(w,'b','z');assert.deepEqual(w.ids('z'),['b','a','c']);assert.equal(ov(s),undefined);
});
test('R14 C4 BOTS wins when it moves an overridden bot: override dropped, bot on top of its new BOTS folder',()=>{
 const s=shared(),w=win(s,{folders:[['z',['a','b','c']],['q',['x','y']],['r',['r1']]]});drag(w,'a','y');
 w.show({folders:[['z',['b','c']],['q',['x','y']],['r',['r1','a']]]});
 assert.deepEqual(w.ids('r'),['a','r1']);assert.deepEqual(w.ids('q'),['x','y']);assert.equal(ov(s),undefined);
 w.show({folders:[['z',['a','b','c']],['q',['x','y']],['r',['r1']]]});assert.deepEqual(w.ids('z'),['a','b','c'],'back in z (BOTS), not re-filed to q');assert.deepEqual(w.ids('q'),['x','y']);
 assert.deepEqual(win(s,{folders:[['z',['a','b','c']],['q',['x','y']],['r',['r1']]]}).ids('z'),['a','b','c'],'a reload agrees');
});
test('R14 C4 BOTS moving the bot into the folder LAUNCH filed it in keeps its place and drops the override',()=>{
 const s=shared(),w=win(s,two);drag(w,'a','y');w.show({folders:[['z',['b','c']],['q',['x','a','y']]]});
 assert.deepEqual(w.ids('q'),['x','a','y']);assert.equal(ov(s),undefined);
 w.show({folders:[['z',['a','b','c']],['q',['x','y']]]});assert.deepEqual(w.ids('z'),['a','b','c']);
});
test('R14 C5 Reset clears overrides for the viewed connection only (BOTS membership and order); Undo restores them',()=>{
 const s=shared(),w=win(s,two);drag(w,'a','y');w.show({conn:'c2',...two});drag(w,'b','x');const c2=ov(s,'c2');
 w.show(two);w.layout.reset();assert.deepEqual(w.ids('z'),['a','b','c']);assert.deepEqual(w.ids('q'),['x','y']);assert.equal(ov(s),undefined);assert.deepEqual(ov(s,'c2'),c2);
 assert.equal(w.layout.snapshot().canUndo,true);w.layout.undo();assert.deepEqual(w.ids('q'),['x','a','y']);assert.deepEqual(w.ids('z'),['b','c']);assert.deepEqual(ov(s),{a:{to:'section:q',from:'section:z'}});
 assert.deepEqual(win(s,{conn:'c2',...two}).ids('q'),['b','x','y'],'connection 2 kept its override');
});
test('R14 C5 a Reset with only an override to undo still offers Undo',()=>{
 const s=shared(),w=win(s,two);onHeader(w,'a','q');w.layout.reset();assert.equal(w.layout.snapshot().canUndo,true);assert.deepEqual(w.ids('z'),['a','b','c']);
 w.layout.undo();assert.deepEqual(w.ids('q'),['a','x','y']);
});
test('R14 C6 Hidden is not a target and not a source: refusal text only for that; nothing written',()=>{
 const s=shared(),w=win(s,{...two,hidden:[['h1','z']]}),n=s.writes;
 w.layout.begin('bot',key('c1','h1'));assert.equal(w.layout.hover('bot',key('c1','a')),false);assert.match(w.layout.snapshot().refusal.text,/Hidden/);assert.equal(w.layout.drop('bot',key('c1','a')),false);w.layout.end();
 w.layout.begin('bot',key('c1','a'));assert.equal(w.layout.hover('folder',HIDDEN_KEY),false);assert.match(w.layout.snapshot().refusal.text,/Hidden/);assert.equal(w.layout.drop('folder',HIDDEN_KEY),false);w.layout.end();
 assert.deepEqual(w.ids(HIDDEN_KEY),['h1']);assert.deepEqual(w.ids('z'),['a','b','c']);assert.equal(s.writes,n);
 w.layout.begin('bot',key('c1','a'));assert.equal(w.layout.hover('bot',key('c1','x')),true);assert.equal(w.layout.snapshot().refusal,null,'no refusal for a cross-folder target');
 assert.doesNotMatch(JSON.stringify(w.layout.snapshot()),/cannot move bots between folders/i);w.layout.end();
});
test('R14 C6 an overridden bot hidden in BOTS shows in Hidden and returns to its LAUNCH folder place when unhidden',()=>{
 const s=shared(),w=win(s,two);drag(w,'a','y');w.show({folders:[['z',['b','c']],['q',['x','y']]],hidden:[['a','z']]});
 assert.deepEqual(w.ids(HIDDEN_KEY),['a']);assert.deepEqual(w.ids('q'),['x','y']);w.show(two);assert.deepEqual(w.ids('q'),['x','a','y']);
});
test('R14 C7 per-connection independence: an override on c1 does not move the same name on c2',()=>{
 const s=shared(),w=win(s,two);drag(w,'a','y');w.show({conn:'c2',...two});assert.deepEqual(w.ids('z'),['a','b','c']);assert.deepEqual(w.ids('q'),['x','y']);
});
test('R14 C8 only BOTS folders are targets: an override to a folder BOTS deleted is not shown; an otherwise-empty BOTS folder still shows its LAUNCH member',()=>{
 const s=shared(),w=win(s,two);drag(w,'a','y');
 w.show({folders:[['z',['a','b','c']],['q',[]]]});assert.deepEqual(w.ids('q'),['a'],'BOTS folder q with no BOTS member shows the LAUNCH member');
 w.show({folders:[['z',['a','b','c']]]});assert.equal(w.ids('q'),undefined);assert.deepEqual(w.ids('z'),['a','b','c']);
});
test('R14 C9 failed BOTS folder read (everything Unassigned, no folder ids) neither prunes nor writes; recovery shows the override',()=>{
 const s=shared(),w=win(s,two);drag(w,'a','y');const doc=s.read();
 w.show({loose:['a','b','c','x','y'],folderIds:[]});assert.deepEqual(s.read(),doc);
 w.show(two);assert.deepEqual(w.ids('q'),['x','a','y']);
});
test('R14 C10 failing storage: cross moves show in the window, re-run on recovery, a reload agrees',()=>{
 const s=shared(),w=win(s,two);w.door.fail=true;drag(w,'a','y');drag(w,'b','x',true);
 assert.deepEqual(w.ids('q'),['x','b','a','y']);assert.match(w.layout.snapshot().message,/not saved/);
 w.door.fail=false;w.layout.toggle('section:z');assert.equal(w.layout.snapshot().message,'');
 assert.deepEqual(win(s,two).ids('q'),['x','b','a','y']);assert.deepEqual(win(s,two).ids('z'),['c']);
});
test('R14 C10 two windows: a cross move in one and a reorder in the other both survive (U1)',()=>{
 const s=shared(),A=win(s,two),B=win(s,two);drag(A,'a','y');drag(B,'c','b');
 const C=win(s,two);assert.deepEqual(C.ids('q'),['x','a','y']);assert.deepEqual(C.ids('z'),['c','b']);
});
test('R14 C11 cap: overrides count toward the cap; a cross move past it is refused visibly',()=>{
 const filler=Array.from({length:9995},(_,i)=>'f'+i),s=shared({version:1,order:{c1:{'section:gone':filler}},folderOrder:{}});const w=win(s,two);
 assert.equal(drag(w,'a','y'),false);assert.match(w.layout.snapshot().message,/capacity/);assert.deepEqual(w.ids('z'),['a','b','c']);
});

// ---------------------------------------------------------------- (2) real pane drop handling, through registerQuickTab
test('R14 C12 pane: real drag events on rows and headers file bots across folders; counts follow; 0 RPC; BOTS keys never written',async()=>{
 const e=await env();
 try{
  const before=[...e.rpc];
  botNode(e,'coach').props.onDragStart(event());botNode(e,'work').props.onDragOver(event(rect('above')));
  assert.equal(flatten(e.render()).filter(n=>n.props?.['data-drop-indicator']).length,1);
  botNode(e,'work').props.onDrop(event(rect('above')));botNode(e,'coach').props.onDragEnd(event());
  assert.deepEqual(rows(e,'section:'+WORK),['work-mail','coach','work']);assert.equal(countOf(e,'section:'+WORK),'3 bots');assert.equal(countOf(e,LOOSE),'10 bots');
  botNode(e,'travel').props.onDragStart(event());header(e,'section:'+WORK).props.onDragOver(event(rect('below')));header(e,'section:'+WORK).props.onDrop(event(rect('below')));botNode(e,'travel').props.onDragEnd(event());
  assert.deepEqual(rows(e,'section:'+WORK),['travel','work-mail','coach','work']);
  botNode(e,'work').props.onDragStart(event());botNode(e,'ops').props.onDragOver(event(rect('below')));botNode(e,'ops').props.onDrop(event(rect('below')));botNode(e,'work').props.onDragEnd(event());
  assert.deepEqual(rows(e,LOOSE),['default','one','two','spikeother','finance','writer','research','ops','work','design']);
  assert.deepEqual(e.rpc,before,'0 RPC from layout actions');
  assert.ok(e.writes.length&&e.writes.every(([k])=>['quick-state.v1',LAYOUT_KEY].includes(k)));
  assert.match(txt(e.render()),/between folders/i,'help line mentions folders');
  await e.model.refreshRoster();await flush();assert.deepEqual(rows(e,'section:'+WORK),['travel','work-mail','coach']);
 }finally{e.close();}
 const again=await env({saved:e.storage.get(LAYOUT_KEY)});
 try{assert.deepEqual(rows(again,'section:'+WORK),['travel','work-mail','coach'],'reload keeps LAUNCH membership');}finally{again.close();}
});

// ---------------------------------------------------------------- (3) upgrade from 7054c9dd documents
function oldDoc(profiles,local,moves){
 // What 7054c9dd wrote: its roster missed local-only membership.
 const store=shared(),reply={profiles},sections=JSON.parse(local[KEYS.sections]??'[]');
 const roster=old.roster.buildRoster(reply,[],scope,sections);const door=store.door();
 const layout=old.sections.createQuickLayout({storage:door});let shown=layout.project(roster);
 for(const [from,to,after] of moves){layout.begin('bot',key('local',from));layout.hover('bot',key('local',to),after);layout.drop('bot',key('local',to),after);layout.end();shown=layout.project(roster);}
 return {doc:store.read(),view:shown.map(s=>[s.key,s.rowKeys.map(k=>JSON.parse(k)[1])])};
}
function newView(profiles,local,doc){
 const store=shared(doc),meta={v2:local[KEYS.v2]?JSON.parse(local[KEYS.v2]):undefined,v1:local[KEYS.v1]?JSON.parse(local[KEYS.v1]):undefined};
 const roster=buildRoster({profiles},[],scope,JSON.parse(local[KEYS.sections]??'[]'),meta);const layout=createQuickLayout({storage:store.door()});
 return layout.project(roster).map(s=>[s.key,s.rowKeys.map(k=>JSON.parse(k)[1])]);
}
test('R14 U1 upgrade from a 7054c9dd document: visible order kept; work-mail moves on top of WORK (expected)',()=>{
 const {doc,view:before}=oldDoc(liveProfiles(),liveLocal(),[['travel','default',false],['coach','one',true],['work-mail','two',true]]);
 assert.deepEqual(before.find(([k])=>k===LOOSE)[1],['travel','default','one','coach','two','work-mail','spikeother','finance','writer','research','ops','design']);
 const after=newView(liveProfiles(),liveLocal(),doc);
 assert.deepEqual(after,[['section:'+WORK,['work-mail','work']],[LOOSE,['travel','default','one','coach','two','spikeother','finance','writer','research','ops','design']]]);
});
test('R14 U2 random upgrade: 300 histories on 7054c9dd; only previously-missed bots move (on top of their BOTS folder, BOTS order)',()=>{
 let seed=0x14a9;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n;};
 const st={histories:0,moved:0,jumps:0};
 for(let h=0;h<300;h++){
  st.histories++;const folders=['f1','f2','f3'],pool=Array.from({length:10},(_,i)=>'b'+i),meta={},profiles=[],missed=new Set();
  for(const b of pool){const f=rnd(4)===0?null:folders[rnd(3)],where=rnd(3);// 0 both, 1 ui_meta only, 2 local only
   profiles.push(ui(b,where!==2&&f?{sectionId:f,sectionName:f.toUpperCase(),created:rnd(100)}:{created:rnd(100)}));if(where!==1&&f)meta['local::'+b]={sectionId:f,sectionName:f.toUpperCase()};if(where===2&&f)missed.add(b);}
  const local={[KEYS.sections]:JSON.stringify(folders.map(id=>({id,name:id.toUpperCase()}))),[KEYS.v2]:JSON.stringify(meta)};
  const r=old.roster.buildRoster({profiles},[],scope,folders.map(id=>({id,name:id.toUpperCase()}))),moves=[];
  for(let m=0;m<6;m++){const s=r.sections[rnd(r.sections.length)];if(!s||s.rowKeys.length<2)continue;const ids=s.rowKeys.map(k=>JSON.parse(k)[1]);moves.push([ids[rnd(ids.length)],ids[rnd(ids.length)],Boolean(rnd(2))]);}
  const {doc,view:before}=oldDoc(profiles,local,moves.filter(([a,b])=>a!==b)),after=newView(profiles,local,doc);
  const fresh=buildRoster({profiles},[],scope,folders.map(id=>({id,name:id.toUpperCase()})),{v2:meta});
  const expected=fresh.sections.map(s=>{const bots=s.rowKeys.map(k=>JSON.parse(k)[1]),arrivals=bots.filter(b=>missed.has(b)),kept=(before.find(([k])=>k===s.key)?.[1]??[]).filter(b=>!missed.has(b));return [s.key,[...arrivals,...kept]];});
  const order=(v)=>v.map(([k])=>k).filter(k=>k!==LOOSE);
  st.moved+=missed.size;
  if(JSON.stringify(after.map(([k,v])=>[k,v]).sort())!==JSON.stringify(expected.sort()))st.jumps++;
  // Folder order: folders already shown keep their relative order.
  const was=order(before),now=order(after).filter(k=>was.includes(k));if(JSON.stringify(now)!==JSON.stringify(was.filter(k=>now.includes(k))))st.jumps++;
 }
 console.log('R14_UPGRADE '+JSON.stringify(st));assert.equal(st.jumps,0);assert.ok(st.moved>300);
});
test('R14 C13 failing storage: an override BOTS overruled stays dropped when unsaved moves are re-run (and B1: a forgotten slot stays forgotten)',()=>{
 const three=r=>({folders:[['z',r.z],['q',['x','y']],['r',r.r]]});
 const sf=shared(),st=shared(),F=win(sf,three({z:['a','b','c'],r:['r1']})),T=win(st,three({z:['a','b','c'],r:['r1']}));F.door.fail=true;
 for(const w of [F,T]){drag(w,'a','y');w.show(three({z:['b','c'],r:['r1','a']}));w.show(three({z:['a','b','c'],r:['r1']}));w.layout.toggle('section:q');}
 assert.deepEqual(T.ids('z'),['a','b','c']);assert.deepEqual(F.ids('z'),T.ids('z'),'BOTS won; the old override is not re-applied');assert.deepEqual(F.ids('q'),['x','y']);
 F.door.fail=false;F.layout.toggle('section:q');assert.equal(F.layout.snapshot().message,'');assert.deepEqual(win(sf,three({z:['a','b','c'],r:['r1']})).view(),F.view(),'a reload agrees');
});
