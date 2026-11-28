import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRoster} from '../src/roster-adapter.mjs';
import {rosterHost,deferred,drain,picture} from './stubs/roster-host.mjs';
const fixture=()=>JSON.parse(readFileSync(new URL('./fixtures/profiles-list-real-shape.json',import.meta.url)));
const tiny=(n=8)=>({profiles:Array.from({length:n},(_,i)=>({name:i?'bot-'+i:'default',path:'/invented/'+i,has_avatar:true}))});
const assets=e=>e.calls.filter(c=>c.method==='profiles.get_asset');
const lists=e=>e.calls.filter(c=>c.method==='profiles.list');
test('G2e exactly one window-route list, <= N ambient assets, <=3 concurrent; second refresh no assets; zero timers',async()=>{
 const reply=fixture(),e=rosterHost(reply),holds=[];
 e.handlers.asset=()=>{const d=deferred();holds.push(d);return d.promise;};
 const oldTimeout=globalThis.setTimeout,oldInterval=globalThis.setInterval;
 let timers=0;globalThis.setTimeout=globalThis.setInterval=()=>{timers++;throw Error('No timers allowed');};
 try{
  const r=createRoster(e);assert.equal(e.calls.length,0);assert.equal(r.snapshot().status,'idle');
  const work=r.refresh('visible');await drain();assert.equal(r.snapshot().status,'ready');
  assert.equal(assets(e).length,3);assert.equal(e.maxAssets(),3);
  for(let i=0;i<30;i++){holds.splice(0).forEach(d=>d.resolve({found:true,data:picture}));await drain();}
  await work;
  assert.equal(lists(e).length,1);assert.equal(lists(e)[0].route,e.getWindowRoute());assert.deepEqual(lists(e)[0].args,{});
  const n=r.snapshot().rows.length;assert.ok(assets(e).length<=n);assert.equal(assets(e).length,15);
  assert.ok(assets(e).every(c=>c.door==='ambient'&&c.connectionId==='local'&&c.args.asset==='avatar'));
  assert.ok(e.calls.filter(c=>c.door==='route').every(c=>c.method==='profiles.list'&&c.route===e.getWindowRoute()));
  assert.equal(Object.keys(r.snapshot().avatars).length,15);
  await r.refresh('manual');assert.equal(lists(e).length,2);assert.equal(assets(e).length,15);assert.equal(timers,0);
  r.dispose();const count=e.calls.length;await r.refresh('disposed');assert.equal(e.calls.length,count);
 }finally{globalThis.setTimeout=oldTimeout;globalThis.setInterval=oldInterval;}
});
test('old list response after connection changes is discarded; terminal idle invalidation only',async()=>{
 const e=rosterHost(tiny()),d=deferred();e.handlers.list=()=>d.promise;const r=createRoster(e),work=r.refresh();
 e.setScope({connectionId:'other',profile:'default'});const count=e.changes.length;
 d.resolve(tiny());await work;assert.equal(assets(e).length,0);assert.equal(e.changes.length,count+1);assert.equal(r.snapshot().status,'idle');assert.equal(r.snapshot().rows.length,0);r.dispose();
});
test('old assets discarded on connection change; queued work does not start',async()=>{
 const e=rosterHost(tiny()),d=deferred();e.handlers.asset=()=>d.promise;const r=createRoster(e),work=r.refresh();await drain();
 assert.equal(assets(e).length,3);e.setScope({connectionId:'other',profile:'default'});const count=e.changes.length;
 d.resolve({found:true,data:picture});await work;assert.equal(assets(e).length,3);assert.equal(e.changes.length,count+1);assert.equal(r.snapshot().status,'idle');assert.equal(r.snapshot().rows.length,0);assert.equal(Object.keys(r.snapshot().avatars).length,0);r.dispose();
});
test('dispose during list and during assets fences every continuation and notification',async()=>{
 for(const stage of ['list','asset']){
  const e=rosterHost(tiny()),d=deferred();e.handlers[stage]=()=>d.promise;const r=createRoster(e),work=r.refresh();await drain();r.dispose();
  const count=e.calls.length,changes=e.changes.length,before=r.snapshot();d.resolve(stage==='list'?tiny():{found:true,data:picture});await work;await r.refresh();
  assert.equal(e.calls.length,count);assert.equal(e.changes.length,changes);assert.equal(r.snapshot(),before);
 }
});
test('overlapping refreshes keep latest roster and global concurrency budget',async()=>{
 const e=rosterHost(tiny()),d=deferred();let first=true;e.handlers.asset=()=>d.promise;
 const r=createRoster(e),a=r.refresh();await drain();e.handlers.list=async()=>({profiles:[{name:'fresh',has_avatar:true}]});
 const b=r.refresh();await drain();assert.ok(e.maxAssets()<=3);d.resolve({found:true,data:picture});await Promise.all([a,b]);
 assert.deepEqual(r.snapshot().rows.map(x=>x.scope.profile),['fresh']);assert.ok(e.maxAssets()<=3);assert.equal(lists(e).length,2);r.dispose();
});
test('asset validation/failure is fallback, attempted only once; no storage and no extra methods',async()=>{
 const e=rosterHost(tiny(8));const replies=[{found:false},{found:true,data:'https://example.com/avatar.png'},{found:true,data:'data:image/svg+xml;base64,PHN2Zz4='},{found:true,data:'data:image/png;base64,'},{found:true,data:'data:image/png;base64,'+'A'.repeat(300*1024)},{found:true,data:picture},new Error('offline'),{found:true,data:'data:image/webp;base64,aGVsbG8='}];
 e.handlers.asset=async(_,{name})=>{const v=replies[name==='default'?0:Number(name.slice(4))];if(v instanceof Error)throw v;return v;};
 const r=createRoster(e);await r.refresh();assert.equal(r.snapshot().status,'ready');assert.equal(Object.keys(r.snapshot().avatars).length,2);
 await r.refresh();assert.equal(assets(e).length,8);r.dispose();
});
test('list/inventory errors are shown, retry recovers; missing/mismatched window route never dials',async()=>{
 const e=rosterHost(tiny(1));e.handlers.list=async()=>{throw Error('offline');};const r=createRoster(e);await r.refresh();assert.equal(r.snapshot().status,'error');assert.ok(r.snapshot().line);assert.equal(assets(e).length,0);
 e.handlers.list=async()=>tiny(1);await r.refresh();assert.equal(r.snapshot().status,'ready');r.dispose();
 for(const route of [null,{connectionId:'other',profile:'default',targetProfile:'default'},{connectionId:'local',profile:'else',targetProfile:'else'}]){
  const x=rosterHost(tiny(1)),s=createRoster({...x,getWindowRoute:()=>route});await s.refresh();assert.equal(lists(x).length,0);assert.equal(s.snapshot().status,'error');s.dispose();
 }
});
test('R5 R1 profile switch during list keeps rows with one connection-scoped refresh',async()=>{const e=rosterHost(tiny(2)),d=deferred();e.handlers.list=()=>d.promise;const r=createRoster(e),work=r.refresh();e.setScope({connectionId:'local',profile:'bot-1'});d.resolve(tiny(2));await work;assert.equal(r.snapshot().status,'ready');assert.equal(r.snapshot().rows.length,2);assert.equal(lists(e).length,1);assert.equal(lists(e)[0].route.profile,'default');r.dispose();});
test('R4 F3 same-scope refresh keeps rows and pictures while loading and publishes each avatar',async()=>{const e=rosterHost(tiny(3)),holds=new Map();e.handlers.asset=(_,{name})=>{const d=deferred();holds.set(name,d);return d.promise;};const r=createRoster(e),work=r.refresh();await drain();holds.get('default').resolve({found:true,data:picture});await drain();assert.equal(Object.keys(r.snapshot().avatars).length,1);assert.equal(r.snapshot().avatars[r.snapshot().rows[0].key],picture);assert.equal(holds.get('bot-1').promise instanceof Promise,true);holds.get('bot-1').resolve({found:true,data:picture});holds.get('bot-2').resolve({found:true,data:picture});await work;const before=r.snapshot(),list=deferred();e.handlers.list=()=>list.promise;const again=r.refresh();assert.equal(r.snapshot().status,'loading');assert.deepEqual(r.snapshot().rows,before.rows);assert.deepEqual(r.snapshot().avatars,before.avatars);list.resolve(tiny(3));await again;assert.deepEqual(r.snapshot().avatars,before.avatars);assert.equal(assets(e).length,3);r.dispose();});
test('R4 F3 new connection does not retain old rows or pictures during refresh',async()=>{const e=rosterHost(tiny(1)),r=createRoster(e);await r.refresh();e.setScope({connectionId:'other',profile:'default'});const d=deferred();e.handlers.list=()=>d.promise;const work=r.refresh();assert.equal(r.snapshot().rows.length,0);assert.equal(Object.keys(r.snapshot().avatars).length,0);d.resolve(tiny(1));await work;r.dispose();});
test('R5 R1 switching profile while avatars load retains populated list without refresh',async()=>{const e=rosterHost(tiny(4)),d=deferred();e.handlers.asset=()=>d.promise;const r=createRoster(e),work=r.refresh();await drain();assert.equal(r.snapshot().rows.length,4);e.setScope({connectionId:'local',profile:'bot-1'});d.resolve({found:true,data:picture});await work;assert.equal(r.snapshot().status,'ready');assert.equal(r.snapshot().rows.length,4);assert.equal(Object.keys(r.snapshot().avatars).length,4);assert.equal(lists(e).length,1);r.dispose();});
test('R5 R1 profile-only refresh retains connection rows and pictures while loading',async()=>{const e=rosterHost(tiny(2)),r=createRoster(e);await r.refresh();const before=r.snapshot(),d=deferred();e.setScope({connectionId:'local',profile:'bot-1'});e.handlers.list=()=>d.promise;const work=r.refresh();assert.deepEqual(r.snapshot().rows,before.rows);assert.deepEqual(r.snapshot().avatars,before.avatars);d.resolve(tiny(2));await work;r.dispose();});
test('R5 R4b list error retains rows and pictures with actionable error state',async()=>{const e=rosterHost(tiny(2)),r=createRoster(e);await r.refresh();const before=r.snapshot();e.handlers.list=()=>Promise.reject(Error('offline'));await r.refresh();assert.equal(r.snapshot().status,'error');assert.deepEqual(r.snapshot().rows,before.rows);assert.deepEqual(r.snapshot().avatars,before.avatars);assert.match(r.snapshot().line,/Refresh to retry/);r.dispose();});
test('R5 R4c known pictures never vanish at ready list publication',async()=>{const e=rosterHost(tiny(2)),seen=[];let r;r=createRoster({...e,onChange:()=>seen.push(r.snapshot())});await r.refresh();const keys=Object.keys(r.snapshot().avatars);seen.length=0;await r.refresh();for(const view of seen.filter(v=>v.status==='ready'))for(const key of keys)assert.equal(view.avatars[key],picture);r.dispose();});
test('R5 R4d has_avatar false drops the old picture without another asset call',async()=>{const e=rosterHost(tiny(1)),r=createRoster(e);await r.refresh();const key=r.snapshot().rows[0].key;assert.equal(r.snapshot().avatars[key],picture);e.handlers.list=async()=>({profiles:[{name:'default',has_avatar:false}]});await r.refresh();assert.equal(r.snapshot().avatars[key],undefined);assert.equal(assets(e).length,1);r.dispose();});
test('R5 R5 cached avatar refresh has bounded publications independent of picture count',async()=>{const e=rosterHost(tiny(8)),r=createRoster(e);await r.refresh();const before=e.changes.length;await r.refresh();assert.ok(e.changes.length-before<=3,'cached pictures must not republish individually');assert.equal(Object.keys(r.snapshot().avatars).length,8);assert.equal(assets(e).length,8);r.dispose();});
test('latest list wins over an older unresolved refresh',async()=>{
 const e=rosterHost(tiny()),d=deferred();e.handlers.list=()=>d.promise;const r=createRoster(e),a=r.refresh();
 e.handlers.list=async()=>({profiles:[{name:'latest'}]});await r.refresh();d.resolve(tiny());await a;
 assert.deepEqual(r.snapshot().rows.map(x=>x.scope.profile),['latest']);assert.equal(assets(e).length,0);r.dispose();
});
