import './stubs/register.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,host,receipt} from './stubs/sdk.mjs';
import {STORAGE_KEY,serialize,initialState} from '../src/quick-core.mjs';
const {registerQuickTab}=await import('../src/host-adapter.mjs');
const flush=async()=>{for(let i=0;i<80;i++)await Promise.resolve();};
const seed=(e,id='quick')=>e.storage.set(STORAGE_KEY,serialize(null,'local','one',initialState({connectionId:'local',profile:'one'},id)));
const start=e=>{registerQuickTab(e.ctx);return e.contributions.find(c=>c.area==='panes').render().props.model;};
const gate=e=>e.contributions.find(c=>c.area==='composer.middleware').data.handler;
const calls=(e,kind)=>e.calls.filter(c=>c[0]===kind);
for(const pointer of [true,false])for(const action of ['focus','hide','scope','stay'])test(`N1 replay ${pointer?'remembered':'empty'} ${action}`,async()=>{
 const e=setup();if(pointer)seed(e);let resolve;host.profileRoutes=()=>new Promise(r=>resolve=r);const model=start(e);await flush();
 try{e.visible.set(false);e.visible.set(true);if(action==='focus')e.focused.set('ordinary');if(action==='hide')e.visible.set(false);if(action==='scope')e.profile.set('two');resolve(e.routes);await flush();
 const expected=0;assert.equal(calls(e,pointer?'probe':'create').length,expected,'D-B3 tab show is passive, including parked route discovery');assert.equal(calls(e,'open').length,expected);
 }finally{e.dispose();}
});
test('N1 row retry shows progress and drops replay after focus move',async()=>{
 const e=setup();seed(e);let resolve,n=0;host.profileRoutes=()=>++n===1?Promise.reject(Error('offline')):new Promise(r=>resolve=r);const model=start(e);await flush();
 try{assert.match(model.getSnapshot().line,/failed/);const pending=model.open();await flush();assert.match(model.getSnapshot().line,/Checking connection route/);e.focused.set('ordinary');resolve(e.routes);await pending;await flush();assert.equal(calls(e,'probe').length,0);}finally{e.dispose();}
});
test('N2 removed storage pointer replaces view rather than retaining old mint anchor',async()=>{
 const e=setup();seed(e);e.focused.set('quick');const model=start(e);await flush();let resolve;host.requestProfile=()=>new Promise(r=>resolve=r);e.storage.set(STORAGE_KEY,{version:1,entries:[]});
 try{model.open();await flush();assert.equal(model.getSnapshot().prevStoredSessionId,null);const d={text:'normal'};assert.strictEqual(gate(e)(d),d);resolve(receipt());await flush();}finally{e.dispose();}
});
test('N2 D-B3 passive tab show leaves pointer untouched until explicit gesture',async()=>{
 const e=setup();seed(e);const model=start(e);await flush();seed(e,'new-pointer');e.focused.set('new-pointer');
 try{e.visible.set(false);e.visible.set(true);await flush();assert.equal(model.getSnapshot().storedSessionId,'quick');assert.equal(calls(e,'probe').length,0);await model.open();await flush();assert.equal(model.getSnapshot().storedSessionId,'new-pointer');}finally{e.dispose();}
});
for(const mode of ['throw','drop'])test(`N3 storage ${mode} stops minting until same receipt can persist`,async()=>{
 const e=setup();const model=start(e);await flush();const set=e.ctx.storage.set;e.ctx.storage.set=()=>{if(mode==='throw')throw Error('quota');};
 try{await model.open();await flush();assert.match(model.getSnapshot().line,/storage/i);for(let n=0;n<3;n++){await model.open();await model.newQuick();e.visible.set(false);e.visible.set(true);await flush();}assert.equal(calls(e,'create').length,1,'one mint attempt while storage refuses writes');assert.equal(calls(e,'open').length,0);e.ctx.storage.set=set;await model.open();await flush();assert.equal(calls(e,'create').length,1);assert.equal(calls(e,'open').length,1);}finally{e.dispose();}
});
test('N4 cached routes avoid refresh on scope flickers and creates; invalid scope does not retry',async()=>{
 const e=setup();let n=0;host.profileRoutes=async()=>{n++;return e.routes;};const model=start(e);await flush();
 try{e.profile.set('two');e.profile.set('one');await model.open();await flush();await model.newQuick();await flush();assert.equal(n,1);e.connection.set(null);await model.open();await model.open();assert.equal(n,1);}finally{e.dispose();}
});
test('N5 activation during MINTING cannot reread storage and orphan the owner',async()=>{
 const e=setup();seed(e);const model=start(e);await flush();let resolve;host.requestProfile=(...args)=>{if(args[1]==='profiles.list')return Promise.resolve({profiles:[]});e.calls.push(['create',...args]);return new Promise(r=>resolve=r);};
 try{await model.newQuick();await flush();seed(e,'other-window');await model.open();await model.newQuick();await flush();assert.equal(model.getSnapshot().status,'MINTING');assert.equal(calls(e,'create').length,1);resolve(receipt('owned'));await flush();assert.equal(model.getSnapshot().storedSessionId,'owned');}finally{e.dispose();}
});
test('N5 failed refresh retains cached routes; C6 missing-route pending gate passes identical draft',async()=>{
 const e=setup();seed(e);e.focused.set('quick');const model=start(e);await flush();let fail;
 host.profileRoutes=()=>new Promise((r,j)=>fail=j);e.profile.set('not-in-cache');await flush();e.profile.set('one');fail(Error('offline'));await flush();
 try{assert.equal(model.getSnapshot().available,true);let resolve;host.requestProfile=()=>new Promise(r=>resolve=r);await model.newQuick();await flush();
 // Successful route refresh with no match while the mint owns the anchor.
 host.profileRoutes=async()=>[];e.profile.set('not-in-cache');await flush();e.profile.set('one');await flush();assert.equal(model.getSnapshot().available,false);const draft={text:'anchor text'};assert.strictEqual(gate(e)(draft),draft);const command={text:'/new'};assert.strictEqual(gate(e)(command),command);resolve(receipt());await flush();}finally{e.dispose();}
});
test('N5 probe pins foreground spawn priority',async()=>{
 const e=setup();seed(e);const model=start(e);await flush();try{await model.open();await flush();assert.deepEqual(calls(e,'probe')[0][5],{spawnPriority:'foreground'});}finally{e.dispose();}
});
test('N6 pane has one retry hint and local human-readable last activity',async()=>{
 const e=setup();seed(e);const model=start(e);await flush();e.replies.info=async()=>{throw Error('offline');};
 try{await model.open();await flush();assert.equal((model.getSnapshot().line.match(/click Quick chat to retry/g)||[]).length,1);e.replies.info=async()=>({archived:false,profile_name:'one',last_active_at:1795651200});await model.open();await flush();const root=e.contributions.find(c=>c.area==='panes').render();const tree=JSON.stringify(root.type(root.props));assert.ok(tree.includes(new Date(1795651200000).toLocaleString()));assert.ok(!tree.includes('2026-11-26T'));}finally{e.dispose();}
});
