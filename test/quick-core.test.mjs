import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState, reduce, matchesNewCommand, serialize, deserialize, scopeKey, STORAGE_KEY } from '../src/quick-core.mjs';
const scope={connectionId:'local',profile:'one'};
const idle=()=>initialState(scope);
const remembered=()=>initialState(scope,'quick');
const step=(s,type,data={})=>reduce(s,{type,...data});
const mint=()=>step(remembered(),'COMPOSER',{text:'/new',focusedStoredId:'quick'}).state;
const reply=s=>({generation:s.generation,opToken:s.opToken,storedSessionId:'minted',proof:'owned-create'});
const types=r=>r.effects.map(e=>e.type);

test('command matcher positives and negatives',()=>{
 for(const text of ['/NEW',' /new foo ','/reset','/clear','/new\nhello'])assert.equal(matchesNewCommand(text),true);
 for(const text of ['/newsletter','/ new','/newspaper','hello /new','',null,{}])assert.equal(matchesNewCommand(text),false);
});
test('IDLE activation mints once; duplicate activation and button are inert',()=>{
 const a=step(idle(),'ACTIVATE',{reason:'row',focusedStoredId:'ordinary'});
 assert.equal(a.state.status,'MINTING');assert.deepEqual(types(a),['MINT_SESSION']);
 for(const type of ['ACTIVATE','NEW_QUICK'])assert.deepEqual(step(a.state,type),{state:a.state,effects:[]});
});
test('remembered activation probes, visibility deduplicates, row re-probes',()=>{
 const a=step(remembered(),'ACTIVATE',{reason:'row'});assert.equal(a.state.probing,true);
 assert.deepEqual(types(a),['PROBE_REMEMBERED']);
 assert.deepEqual(types(step(a.state,'ACTIVATE',{reason:'visibility-rise'})),[]);
 const b=step(a.state,'ACTIVATE',{reason:'row'});assert.deepEqual(types(b),['PROBE_REMEMBERED']);assert.notEqual(b.state.opToken,a.state.opToken);
});
test('command cancels, clears later, and mints without losing previous pointer',()=>{
 for(const text of ['/new','/reset','/clear']){
 const a=step(remembered(),'COMPOSER',{text,focusedStoredId:'quick'});
 assert.deepEqual(types(a),['CANCEL_SEND','CLEAR_COMPOSER','MINT_SESSION']);
 assert.equal(a.state.prevStoredSessionId,'quick');assert.equal(a.state.anchorFocusedId,'quick');
 assert.equal(serialize(null,'local','one',a.state).entries[0].storedSessionId,'quick');
 }
});
test('all composer negatives are inert; unsupported commands pass',()=>{
 for(const event of [{text:'/new',focusedStoredId:'other'},{text:'/newsletter',focusedStoredId:'quick'},{text:'hi',focusedStoredId:'quick'},{text:'/new',focusedStoredId:null}])assert.deepEqual(step(remembered(),'COMPOSER',event),{state:remembered(),effects:[]});
 const s={...remembered(),mintSupport:'unsupported'};assert.strictEqual(step(s,'COMPOSER',{text:'/new',focusedStoredId:'quick'}).state,s);
});
test('owned receipt success persists before opening',()=>{
 const s=mint(),a=step(s,'MINT_SUCCEEDED',reply(s));assert.equal(a.state.status,'REMEMBERED');assert.equal(a.state.storedSessionId,'minted');assert.equal(a.state.mintSupport,'ok');assert.deepEqual(types(a),['PERSIST_POINTER','OPEN_SESSION']);
});
test('mint rejects stale tokens, generation, nonliteral proof and cancel',()=>{
 const s=mint(),r=reply(s);
 for(const data of [{...r,generation:r.generation+1},{...r,opToken:r.opToken+1},{...r,proof:true},{...r,proof:'session-info'}])assert.deepEqual(step(s,'MINT_SUCCEEDED',data),{state:s,effects:[]});
 for(const changed of [step(s,'CANCEL_PENDING').state])assert.deepEqual(step(changed,'MINT_SUCCEEDED',r),{state:changed,effects:[]});
});
test('focus moved during mint persists without stealing screen, even after return',()=>{
 let s=mint();s=step(s,'FOCUS_CHANGED',{storedSessionId:'other'}).state;s=step(s,'FOCUS_CHANGED',{storedSessionId:'quick'}).state;
 assert.deepEqual(types(step(s,'MINT_SUCCEEDED',reply(s))),['PERSIST_POINTER']);
});
for(const kind of ['unsupported','refused','indeterminate'])test(`mint failure ${kind} restores old pointer and retry`,()=>{
 const s=mint(),a=step(s,'MINT_FAILED',{...reply(s),kind,message:'failed'});
 assert.equal(a.state.status,'REMEMBERED');assert.equal(a.state.storedSessionId,'quick');assert.equal(a.state.retryError,'failed');assert.deepEqual(types(a),['RENDER_RETRY','NOTIFY']);
 if(kind==='unsupported')assert.equal(a.state.mintSupport,'unsupported');
});
test('mint failure with no previous pointer returns IDLE; stale failures ignored',()=>{
 const s=step(idle(),'NEW_QUICK').state;assert.equal(step(s,'MINT_FAILED',{...reply(s),kind:'indeterminate'}).state.status,'IDLE');
 assert.strictEqual(step(s,'MINT_FAILED',{...reply(s),opToken:-1}).state,s);
});
test('second command cancels and clears but never starts second create',()=>{
 const s=mint();assert.deepEqual(types(step(s,'COMPOSER',{text:'/NEW',focusedStoredId:'quick'})),['CANCEL_SEND','CLEAR_COMPOSER']);
});
test('nonempty sends to replaced chat cancel and notify once, other chats and empty sends pass',()=>{
 const s=mint(),a=step(s,'COMPOSER',{text:'hello',focusedStoredId:'quick'});assert.deepEqual(types(a),['CANCEL_SEND','NOTIFY']);
 assert.deepEqual(types(step(a.state,'COMPOSER',{text:'again',focusedStoredId:'quick'})),['CANCEL_SEND']);
 for(const data of [{text:'hello',focusedStoredId:'other'},{text:'',focusedStoredId:'quick'},{text:' ',focusedStoredId:'quick'}])assert.deepEqual(types(step(s,'COMPOSER',data)),[]);
 // A pane mint started from another chat must not intercept that ordinary chat.
 const b=step(remembered(),'NEW_QUICK',{focusedStoredId:'ordinary'}).state;
 assert.deepEqual(types(step(b,'COMPOSER',{text:'hello',focusedStoredId:'ordinary'})),[]);
});
test('focus-only sequences never change the durable pointer in any state',()=>{
 for(let s of [idle(),remembered(),mint()]){
 const pointer=x=>x.status==='MINTING'?x.prevStoredSessionId:x.storedSessionId??null;const before=pointer(s);
 for(const id of ['other',null,'quick','minted']){s=step(s,'FOCUS_CHANGED',{storedSessionId:id}).state;assert.equal(pointer(s),before);}
 }
});
test('live probe opens; unavailable keeps pointer; gone clears then mints then remembers',()=>{
 const s=step(remembered(),'ACTIVATE',{reason:'row',focusedStoredId:'quick'}).state;
 const base={generation:s.generation,opToken:s.opToken,id:'quick'};
 assert.deepEqual(types(step(s,'REMEMBERED_PROBED',{...base,outcome:'live'})),['OPEN_SESSION']);
 const fail=step(s,'REMEMBERED_PROBED',{...base,outcome:'unavailable'});assert.equal(fail.state.storedSessionId,'quick');assert.ok(fail.state.retryError);
 for(const outcome of ['not-found','archived']){const a=step(s,'REMEMBERED_PROBED',{...base,outcome});assert.deepEqual(types(a),['PERSIST_POINTER','MINT_SESSION']);assert.equal(a.effects[0].storedSessionId,null);assert.equal(a.state.prevStoredSessionId,null);assert.equal(step(a.state,'MINT_SUCCEEDED',reply(a.state)).state.storedSessionId,'minted');}
});
test('probe stale after new, focus move, or wrong id; effect failure retains pointer',()=>{
 const s=step(remembered(),'ACTIVATE',{reason:'row'}).state,r={generation:s.generation,opToken:s.opToken,id:'quick',outcome:'live'};
 const next=step(s,'NEW_QUICK').state;assert.strictEqual(step(next,'REMEMBERED_PROBED',r).state,next);
 const moved=step(s,'FOCUS_CHANGED',{storedSessionId:'other'}).state;assert.deepEqual(types(step(moved,'REMEMBERED_PROBED',r)),[]);
 assert.strictEqual(step(s,'REMEMBERED_PROBED',{...r,id:'wrong'}).state,s);
 assert.equal(step(s,'EFFECT_FAILED',{generation:s.generation,operation:'open',message:'failed'}).state.storedSessionId,'quick');
});
test('RESTORE does not navigate; scope selection preserves captured mint generation',()=>{
 const a=step(idle(),'RESTORE',{scope,storedSessionId:'restored'});assert.equal(a.state.storedSessionId,'restored');assert.deepEqual(a.effects,[]);
 const b=step(mint(),'SCOPE_CHANGED',{scope:{...scope,profile:'two'},storedSessionId:'two'});assert.equal(b.state.storedSessionId,'two');assert.equal(b.state.status,'REMEMBERED');const back=step(b.state,'SCOPE_CHANGED',{scope,storedSessionId:'quick'});assert.equal(back.state.status,'MINTING');assert.equal(back.state.generation,0);assert.deepEqual(b.effects,[]);
});
test('storage exact ids-only shape, tolerant rows preserve good pointers, null scope never stored',()=>{
 assert.equal(STORAGE_KEY,'quick-state.v1');
 let doc=serialize(null,'local','one',remembered());doc=serialize(doc,'remote','one',initialState({connectionId:'remote',profile:'one'},'remote'));doc=serialize(doc,'local','two',initialState({connectionId:'local',profile:'two'},'two'));
 assert.equal(deserialize(doc,'local','one').storedSessionId,'quick');assert.equal(deserialize(doc,'remote','one').storedSessionId,'remote');assert.equal(deserialize(doc,'local','two').storedSessionId,'two');
 assert.deepEqual(Object.keys(doc.entries[0]).sort(),['connectionId','profile','storedSessionId']);
 // G2a authorized C10 exception: invalid envelope still fails closed, invalid rows do not erase good owners.
 for(const raw of [null,'broken',{}, {version:2,entries:[]},{version:1,entries:[{connectionId:null,profile:'one',storedSessionId:'bad'}]}])assert.equal(deserialize(raw,'local','one').status,'IDLE');
 const valid={connectionId:'local',profile:'one',storedSessionId:'quick'};
 for(const bad of [null,{connectionId:null,profile:'bad',storedSessionId:'bad'},valid,{...valid,storedSessionId:'later-duplicate'}]){
  const mixed={version:1,entries:[...doc.entries,bad]};assert.equal(deserialize(mixed,'local','one').storedSessionId,'quick');
  const saved=serialize(mixed,'local','three',initialState({connectionId:'local',profile:'three'},'three'));
  assert.equal(saved.version,1);assert.equal(saved.entries.length,doc.entries.length+1);
  for(const good of doc.entries)assert.equal(deserialize(saved,good.connectionId,good.profile).storedSessionId,good.storedSessionId);
  for(const row of saved.entries)assert.deepEqual(Object.keys(row).sort(),['connectionId','profile','storedSessionId']);
 }
 assert.deepEqual(serialize(null,null,'one',remembered()).entries,[]);assert.notEqual(scopeKey(null,'one'),scopeKey('null','one'));
});
test('unknown events inert and frozen state unmodified',()=>{
 const s=Object.freeze(remembered());assert.deepEqual(step(s,'UNKNOWN'),{state:s,effects:[]});step(s,'NEW_QUICK');assert.equal(s.storedSessionId,'quick');
});
