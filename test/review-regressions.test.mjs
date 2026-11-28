import './stubs/register.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,host,receipt} from './stubs/sdk.mjs';
import {STORAGE_KEY,serialize,initialState} from '../src/quick-core.mjs';
const {registerQuickTab,ADAPTER_SWITCHES}=await import('../src/host-adapter.mjs');
const flush=async()=>{for(let n=0;n<60;n++)await Promise.resolve();};
const boot=async(e)=>{registerQuickTab(e.ctx);await flush();return e.contributions.find(c=>c.area==='panes').render().props.model;};
const seed=(e,id='live-other',profile='spikeother')=>e.storage.set(STORAGE_KEY,serialize(null,'local',profile,initialState({connectionId:'local',profile},id)));
const route={connectionId:'local',mode:'local',profile:'spikeother',targetProfile:'spikeother'};

test('F1/R1 cold root default then spikeother restores live pointer through exact captured route',async()=>{
 const e=setup();seed(e);e.profile.set('default');e.profile.set('spikeother');
 const inventory=[{...route,connectionId:'remote',mode:'remote'},{...route,profile:'default',targetProfile:'default'},route];
 host.profileRoutes=async()=>inventory;
 host.request=async(method,params)=>{e.calls.push(['direct',method,params]);throw {code:4001,message:'not_found'};};
 host.requestProfile=async(r,method,params,timeout,options)=>{
  e.calls.push(['routed',r,method,params,timeout,options]);
  if(method==='session.create')return receipt('replacement','spikeother');
  assert.strictEqual(r,route);assert.equal(method,'session.info');assert.deepEqual(params,{session_id:'live-other',profile:'spikeother'});assert.equal(timeout,15000);
  return {archived:false,profile_name:'spikeother'};
 };
 const model=await boot(e);
 try{model.open();await flush();assert.equal(model.getSnapshot().storedSessionId,'live-other');assert.equal(e.calls.filter(c=>c[0]==='direct').length,0);assert.equal(e.calls.filter(c=>c[2]==='session.create').length,0);assert.deepEqual(e.calls.filter(c=>c[0]==='open'),[['open','live-other']]);}finally{e.dispose();}
});

test('F2 inventory survives flicker and cached create never waits for fresh inventory',async()=>{
 const e=setup();seed(e,'quick','one');e.focused.set('quick');const model=await boot(e);let refresh=0;
 host.profileRoutes=()=>{refresh++;return new Promise(()=>{});};
 try{e.profile.set('default');e.profile.set('one');assert.equal(model.getSnapshot().available,true);
 const gate=e.contributions.find(c=>c.area==='composer.middleware').data.handler;assert.equal(gate({text:'/new'}),null);
 await new Promise(r=>setTimeout(r,0));await flush();assert.equal(e.calls.filter(c=>c[0]==='create').length,1);assert.ok(refresh<=1);
 }finally{e.dispose();}
});

test('F3 realistic old gateway missing protocol is unsupported across visibility rises',async()=>{
 const e=setup();let creates=0;host.requestProfile=async(_route,method)=>{if(method==='profiles.list')return {profiles:[]};creates++;return {session_id:'old-memory-only'};};const model=await boot(e);
 try{model.open();await flush();assert.equal(model.getSnapshot().mintSupport,'unsupported');for(let n=0;n<3;n++){e.visible.set(false);e.visible.set(true);await flush();}assert.equal(creates,1);}finally{e.dispose();}
});

test('F2 failed inventory retries on row click and replays the captured gesture',async()=>{
 const e=setup();const inventory=e.routes;let attempts=0;
 host.profileRoutes=async()=>{if(++attempts===1)throw Error('offline');return inventory;};
 const model=await boot(e);
 try{assert.equal(model.getSnapshot().retryRoute,true);assert.equal(model.getSnapshot().available,false);model.open();await flush();assert.equal(attempts>=2,true);assert.equal(e.calls.filter(c=>c[0]==='create').length,1);}finally{e.dispose();}
});

test('F1 absence is not authoritative without a matching captured route or profile reply',async()=>{
 for(const mode of ['wrong-connection','wrong-target','archived-wrong-profile']){
  const e=setup();seed(e,'quick','one');
  if(mode==='wrong-connection')host.profileRoutes=async()=>[{...e.routes[0],profile:'one',targetProfile:'one'}];
  if(mode==='wrong-target')host.profileRoutes=async()=>[{connectionId:'local',mode:'local',profile:'one',targetProfile:'default'}];
  e.replies.info=async()=>({profile_name:'default',archived:true});
  const model=await boot(e);
  try{model.open();await flush();assert.equal(model.getSnapshot().storedSessionId,'quick',mode);assert.equal(e.calls.filter(c=>c[0]==='create').length,0,mode);}finally{e.dispose();}
 }
});

test('F3 answered rejection allocates a fresh request id on explicit retry',async()=>{
 for(const reply of [{info:{desktop_protocol:'hermes-gateway-v1',profile_name:'one'}},receipt('bad','wrong')]){
  const e=setup();seed(e,'quick','one');let attempt=0;
  host.requestProfile=async(...args)=>{if(args[1]==='profiles.list')return {profiles:[]};e.calls.push(['create',...args]);return attempt++===0?reply:receipt('good');};
  const model=await boot(e);
  try{model.newQuick();await flush();assert.equal(model.getSnapshot().status,'REMEMBERED');model.newQuick();await flush();const calls=e.calls.filter(c=>c[0]==='create');assert.equal(calls.length,2);assert.notEqual(calls[0][3].request_id,calls[1][3].request_id);assert.equal(model.getSnapshot().storedSessionId,'good');}finally{e.dispose();}
 }
});

test('F4 hung routed probe has deadline and disposal aborts it without late effects',async t=>{
 for(const action of ['timeout','dispose']){
  const e=setup();seed(e,'quick','one');const model=await boot(e);let resolve;
  e.replies.info=()=>new Promise(r=>resolve=r);
  t.mock.timers.enable({apis:['setTimeout']});
  try{model.open();await flush();const call=e.calls.find(c=>c[0]==='probe');assert.equal(call[2],'session.info');assert.deepEqual(call[3],{session_id:'quick',profile:'one'});assert.equal(call[4],ADAPTER_SWITCHES.RPC_TIMEOUT_MS);
   if(action==='dispose')e.dispose();else t.mock.timers.tick(ADAPTER_SWITCHES.RPC_TIMEOUT_MS+1);
   await flush();if(action==='timeout'){assert.equal(model.getSnapshot().probing,false);assert.equal(model.getSnapshot().storedSessionId,'quick');assert.match(model.getSnapshot().retryError,/retry/i);}
   resolve({archived:false,profile_name:'one'});await flush();assert.equal(e.calls.filter(c=>c[0]==='open').length,0);
  }finally{e.dispose();await flush();t.mock.timers.reset();}
 }
});

test('F4 disposal clears deferred composer task before any RPC or composer clear',async t=>{
 const e=setup();seed(e,'quick','one');e.focused.set('quick');await boot(e);
 t.mock.timers.enable({apis:['setTimeout']});
 try{const gate=e.contributions.find(c=>c.area==='composer.middleware').data.handler;assert.equal(gate({text:'/new'}),null);e.dispose();t.mock.timers.tick(20000);await flush();assert.equal(e.calls.filter(c=>['create','clear','open'].includes(c[0])).length,0);}finally{e.dispose();t.mock.timers.reset();}
});

test('F8 hide is inert and visibility rise with remembered chat focused does not probe/reopen',async()=>{
 const e=setup();seed(e,'quick','one');const model=await boot(e);
 try{e.visible.set(false);await flush();assert.equal(e.calls.filter(c=>c[0]==='probe').length,0);e.focused.set('quick');e.visible.set(true);await flush();assert.equal(e.calls.filter(c=>c[0]==='probe').length,0);model.open();await flush();assert.equal(e.calls.filter(c=>c[0]==='probe').length,1);assert.equal(e.calls.filter(c=>c[0]==='open').length,1);}finally{e.dispose();}
});

test('F7 activation reloads another window last persisted same-scope pointer',async()=>{
 const e=setup();seed(e,'before','one');const model=await boot(e);seed(e,'after','one');
 try{model.open();await flush();assert.equal(model.getSnapshot().storedSessionId,'after');assert.deepEqual(e.calls.filter(c=>c[0]==='open'),[['open','after']]);}finally{e.dispose();}
});

test('F9 throwing scope reader after deferred cancellation terminates the captured mint',async t=>{
 const e=setup();seed(e,'quick','one');e.focused.set('quick');const model=await boot(e);
 t.mock.timers.enable({apis:['setTimeout']});const get=e.profile.get;
 try{const gate=e.contributions.find(c=>c.area==='composer.middleware').data.handler;assert.equal(gate({text:'/new'}),null);e.profile.get=()=>{throw Error('scope reader failed');};t.mock.timers.tick(0);await flush();e.profile.get=get;assert.equal(model.getSnapshot().status,'REMEMBERED');assert.equal(model.getSnapshot().storedSessionId,'quick');assert.match(model.getSnapshot().retryError,/scope reader failed/);assert.equal(e.calls.filter(c=>c[0]==='create').length,0);}finally{e.profile.get=get;e.dispose();t.mock.timers.reset();}
});

test('F4 immediate focus recheck fences open even without atom event',async()=>{
 const e=setup();seed(e,'quick','one');const model=await boot(e);let resolve;host.requestProfile=()=>new Promise(r=>resolve=r);
 try{model.newQuick();await flush();e.focused.get=()=> 'silently-moved';resolve(receipt('new'));await flush();assert.equal(model.getSnapshot().storedSessionId,'new');assert.equal(e.calls.filter(c=>c[0]==='open').length,0);}finally{e.dispose();}
});

test('F7 silent dropped storage write prevents opening and restores previous pointer',async()=>{
 const e=setup();seed(e,'quick','one');const model=await boot(e);e.ctx.storage.set=()=>{};
 try{model.newQuick();await flush();assert.equal(model.getSnapshot().storedSessionId,'quick');assert.match(model.getSnapshot().retryError,/persist|storage/i);assert.equal(e.calls.filter(c=>c[0]==='open').length,0);}finally{e.dispose();}
});
