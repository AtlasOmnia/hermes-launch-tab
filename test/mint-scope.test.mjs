import './stubs/register.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,reduce,serialize,deserialize,STORAGE_KEY} from '../src/quick-core.mjs';
import {setup,host,receipt} from './stubs/sdk.mjs';
const {registerQuickTab}=await import('../src/host-adapter.mjs');
const X={connectionId:'local',profile:'spikeother'},Y={...X,profile:'default'};
const step=(s,type,data={})=>reduce(s,{type,...data});
const start=()=>step(initialState(X,'A'),'COMPOSER',{text:'/new',focusedStoredId:'A'});
const flip=(s,scope)=>step(s,'SCOPE_CHANGED',{scope,storedSessionId:scope.profile==='default'?'Y':'A'}).state;
const success=effect=>({...effect,type:'MINT_SUCCEEDED',proof:'owned-create',storedSessionId:'M'});
for(const moved of [true,false])test(`transient X-default-X retains mint; focus moved=${moved}`,()=>{
 const a=start();let s=flip(a.state,Y);
 if(moved)s=step(s,'FOCUS_CHANGED',{storedSessionId:'clicked'}).state;
 s=flip(s,X);assert.equal(s.status,'MINTING');
 const r=reduce(s,success(a.effects.find(e=>e.type==='MINT_SESSION')));
 assert.equal(r.state.storedSessionId,'M');assert.deepEqual(r.effects.map(e=>e.type),moved?['PERSIST_POINTER']:['PERSIST_POINTER','OPEN_SESSION']);assert.deepEqual(r.effects[0].scope,X);
});
test('permanent switch persists X receipt, leaves Y pane/pointer intact',()=>{
 const a=start(),effect=a.effects.find(e=>e.type==='MINT_SESSION');const s=flip(a.state,Y),r=reduce(s,success(effect));
 assert.equal(r.state.scope.profile,'default');assert.equal(r.state.storedSessionId,'Y');assert.equal(r.state.status,'REMEMBERED');
 assert.deepEqual(r.effects.map(e=>e.type),['PERSIST_POINTER']);assert.deepEqual(r.effects[0].scope,X);
 let doc=serialize(null,Y.connectionId,Y.profile,initialState(Y,'Y'));
 for(const e of r.effects)doc=serialize(doc,e.scope.connectionId,e.scope.profile,initialState(e.scope,e.storedSessionId));
 assert.equal(deserialize(doc,X.connectionId,X.profile).storedSessionId,'M');assert.equal(deserialize(doc,Y.connectionId,Y.profile).storedSessionId,'Y');
});
test('earlier opToken and duplicate receipt ignored after switched-scope completion',()=>{
 const a=start(),e=a.effects.find(e=>e.type==='MINT_SESSION');let s=reduce(flip(a.state,Y),success(e)).state;
 assert.deepEqual(reduce(s,success(e)).effects,[]);s=flip(s,X);const b=step(s,'NEW_QUICK',{focusedStoredId:'M'});
 assert.notEqual(b.state.opToken,e.opToken);assert.deepEqual(reduce(b.state,success(e)),{state:b.state,effects:[]});
});
test('second /new after returning to X is cancelled with no second mint; Y sends pass',()=>{
 const a=start();let s=flip(a.state,Y);assert.deepEqual(step(s,'COMPOSER',{text:'hello',focusedStoredId:'A'}).effects,[]);
 s=flip(s,X);const r=step(s,'COMPOSER',{text:'/new',focusedStoredId:'A'});
 assert.deepEqual(r.effects.map(e=>e.type),['CANCEL_SEND','CLEAR_COMPOSER']);
});
test('parallel scope mints settle independently and failures retain captured retry',()=>{
 const a=start(),xe=a.effects.find(e=>e.type==='MINT_SESSION');let s=flip(a.state,Y);
 const b=step(s,'NEW_QUICK',{focusedStoredId:'Y'}),ye=b.effects[0];s=b.state;
 s=reduce(s,success(xe)).state;assert.equal(s.status,'MINTING');assert.equal(s.scope.profile,Y.profile);
 s=reduce(s,{...ye,type:'MINT_FAILED',kind:'indeterminate',message:'timed out'}).state;
 assert.equal(s.storedSessionId,'Y');assert.equal(s.retryError,'timed out');s=flip(s,X);assert.equal(s.storedSessionId,'M');
});
test('background storage refusal restores only X and retains retry on return',async()=>{
 const e=setup();e.profile.set(X.profile);e.focused.set('A');
 let doc=serialize(null,'local',X.profile,initialState(X,'A'));doc=serialize(doc,'local',Y.profile,initialState(Y,'Y'));e.storage.set(STORAGE_KEY,doc);
 let resolve;host.requestProfile=()=>new Promise(r=>resolve=r);registerQuickTab(e.ctx);const model=e.contributions.find(c=>c.area==='panes').render().props.model;
 try{await flush();model.newQuick();await flush();e.profile.set(Y.profile);e.ctx.storage.set=()=>{throw Error('storage denied');};resolve(receipt('M',X.profile));await flush();
  assert.equal(model.getSnapshot().storedSessionId,'Y');e.profile.set(X.profile);await flush();assert.equal(model.getSnapshot().storedSessionId,'A');assert.match(model.getSnapshot().retryError,/storage denied/);assert.equal(e.calls.filter(c=>c[0]==='open').length,0);
 }finally{e.dispose();await flush();}
});
test('scope switch before deferred composer mint cannot leave captured scope stuck',async t=>{
 const e=setup();e.profile.set(X.profile);e.focused.set('A');e.storage.set(STORAGE_KEY,serialize(null,'local',X.profile,initialState(X,'A')));registerQuickTab(e.ctx);
 const model=e.contributions.find(c=>c.area==='panes').render().props.model;
 await flush();t.mock.timers.enable({apis:['setTimeout']});
 try{await flush();const gate=e.contributions.find(c=>c.area==='composer.middleware').data.handler;
  assert.equal(gate({text:'/new'}),null);e.profile.set(Y.profile);t.mock.timers.tick(0);await flush();e.profile.set(X.profile);await flush();
  assert.notEqual(model.getSnapshot().status,'MINTING');assert.equal(model.getSnapshot().storedSessionId,'A');assert.match(model.getSnapshot().retryError,/scope changed/i);
 }finally{e.dispose();await flush();t.mock.timers.reset();}
});
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
for(const scenario of ['moved','unchanged','permanent','mismatch'])test(`adapter captured-scope receipt: ${scenario}`,async()=>{
 const e=setup();e.profile.set(X.profile);e.focused.set('A');
 let doc=serialize(null,X.connectionId,X.profile,initialState(X,'A'));doc=serialize(doc,Y.connectionId,Y.profile,initialState(Y,'Y'));e.storage.set(STORAGE_KEY,doc);
 let resolve;host.requestProfile=(...args)=>{if(args[1]==='profiles.list')return Promise.resolve({profiles:[]});e.calls.push(['create',...args]);return new Promise(r=>resolve=r);};registerQuickTab(e.ctx);
 const model=e.contributions.find(c=>c.area==='panes').render().props.model;
 try{
  await flush();model.newQuick();await flush();assert.equal(typeof resolve,'function');e.profile.set(Y.profile);
  if(scenario==='moved')e.focused.set('clicked');
  if(scenario!=='permanent'){
   e.profile.set(X.profile);
   // Route inventory is still refreshing synchronously on return. Admission
   // already happened: the anchor-send fence must not wait for route refresh.
   const gate=e.contributions.find(c=>c.area==='composer.middleware').data.handler;
   if(scenario!=='moved')assert.equal(gate({text:'/new'}),null);
  }
  await flush();if(scenario!=='permanent')assert.equal(model.getSnapshot().status,'MINTING');
  resolve(receipt('M',scenario==='mismatch'?Y.profile:X.profile));await flush();
  const pointer=p=>deserialize(e.storage.get(STORAGE_KEY),'local',p).storedSessionId;
  assert.equal(pointer(X.profile),scenario==='mismatch'?'A':'M');assert.equal(pointer(Y.profile),'Y');
  assert.equal(e.calls.filter(c=>c[0]==='open').length,scenario==='unchanged'?1:0);
  if(scenario==='permanent'){assert.equal(model.getSnapshot().scope.profile,Y.profile);assert.equal(model.getSnapshot().storedSessionId,'Y');}
  if(scenario==='mismatch')assert.match(model.getSnapshot().retryError,/profile/i);
 }finally{e.dispose();await flush();}
});
