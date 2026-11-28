import './stubs/register.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync} from 'node:fs';
import {setup,host,receipt} from './stubs/sdk.mjs';
const {default:plugin}=await import('../src/plugin-entry.mjs');
const {classifySessionInfo,isMissingSessionError,verifyCreateReceipt,ADAPTER_SWITCHES,withTimeout}=await import('../src/host-adapter.mjs');
import {STORAGE_KEY,serialize,initialState} from '../src/quick-core.mjs';
const tick=()=>new Promise(r=>setTimeout(r,0));
const settle=async()=>{for(let n=0;n<5;n++)await tick();};
const pane=e=>e.contributions.find(c=>c.area==='panes');
const middleware=e=>e.contributions.find(c=>c.area==='composer.middleware').data.handler;
const flatten=x=>x?[x,...(Array.isArray(x.props?.children)?x.props.children:[x.props?.children]).flatMap(flatten)]:[];
function ui(e){const root=pane(e).render();return flatten(root.type(root.props));}
function button(e,label){return ui(e).find(x=>x.props?.['aria-label']===label||x.props?.children===label);}
function click(e,label='Quick chat'){const b=button(e,label);assert.ok(b,label);b.props.onClick();}
function seed(e,id='quick',profile='one',connectionId='local'){e.sessions.set(id,profile);e.storage.set(STORAGE_KEY,serialize(e.storage.get(STORAGE_KEY),connectionId,profile,initialState({connectionId,profile},id)));}
const opens=e=>e.calls.filter(c=>c[0]==='open');
const creates=e=>e.calls.filter(c=>c[0]==='create');
const pointer=(e,profile='one',connectionId='local')=>e.storage.get(STORAGE_KEY)?.entries.find(x=>x.profile===profile&&x.connectionId===connectionId)?.storedSessionId;
async function ready(e){plugin.register(e.ctx);await settle();}

test('default export and exact AD-2 pane registration; all listeners disposed',async()=>{
 const e=setup();await ready(e);assert.equal(plugin.id,'hermes-quick-tab');assert.equal(typeof plugin.register,'function');
 const p=pane(e),{tabTitle,tabTitleText,...data}=p.data;assert.equal(p.id,'pane');assert.equal(p.area,'panes');assert.equal(p.title,'Launch');assert.equal(tabTitle(),'LAUNCH');assert.equal(tabTitleText(),'LAUNCH');
 assert.deepEqual(data,{placement:'left',width:'260px',collapsible:true,hideOnly:true,dock:{pane:'sessions',pos:'center',enforce:true}});
 assert.ok(button(e,'Quick chat'));assert.ok(button(e,'New quick chat'));e.dispose();assert.equal(e.listenerCount(),0);assert.equal(e.contributions.length,0);
});
test('boot and visibility rise never navigate; explicit row mints once, duplicate row/button inert',async()=>{
 const e=setup();let resolve;host.requestProfile=(...args)=>{if(args[1]==='profiles.list')return Promise.resolve({profiles:[]});e.calls.push(['create',...args]);return new Promise(r=>resolve=r);};await ready(e);assert.deepEqual(e.calls,[]);
 e.visible.set(true);assert.deepEqual(e.calls,[]);e.visible.set(false);e.visible.set(true);await settle();assert.equal(creates(e).length,0);
 click(e);click(e,'New quick chat');await settle();assert.equal(creates(e).length,1);resolve(receipt());await settle();assert.equal(opens(e).length,1);e.dispose();
});
test('missing optional capabilities, null connection, missing route disable safely and pass unchanged',async()=>{
 for(const missing of ['visibility','stored','middleware','requestProfile','profileRoutes','route','connection']){
 const e=setup({visibility:missing!=='visibility',stored:missing!=='stored',middleware:missing!=='middleware'});
 if(['requestProfile','profileRoutes'].includes(missing))delete host[missing];if(missing==='route')host.profileRoutes=async()=>[];if(missing==='connection')e.connection.set(null);
 seed(e);await ready(e);e.focused.set('quick');
 if(missing!=='visibility'){assert.equal(button(e,'Quick chat').props.disabled,missing!=='route');click(e);assert.equal(creates(e).length,0);}
 if(missing!=='middleware'){const d={text:'/new'};assert.strictEqual(middleware(e)(d),missing==='visibility'?null:d);}
 await settle();e.dispose();assert.equal(e.listenerCount(),0);
 }
});
test('middleware synchronous total identity for negatives, throwing drafts/SDK and disposed',async()=>{
 const e=setup();seed(e);await ready(e);const handler=middleware(e);e.focused.set('other');
 for(const draft of [undefined,null,{},Object.freeze({text:'/new'}),{text:'/reset'},{text:'/clear'},{text:'hello'},{text:3},new Proxy({},{get(){throw Error('draft');}})])assert.strictEqual(handler(draft),draft);
 e.focused.set('quick');const read=host.state.focusedStoredSessionId.get;host.state.focusedStoredSessionId.get=()=>{throw Error('internal');};const d={text:'/new'};assert.strictEqual(handler(d),d);host.state.focusedStoredSessionId.get=read;
 const original=host.requestProfile;Object.defineProperty(host,'requestProfile',{configurable:true,get(){throw Error('door');}});assert.strictEqual(handler(d),d);Object.defineProperty(host,'requestProfile',{configurable:true,writable:true,value:original});e.dispose();assert.strictEqual(handler(d),d);
});
test('cancel only remembered reset and replaced-chat sends; no synchronous RPC; delayed clear, one toast',async()=>{
 const e=setup();seed(e);e.focused.set('quick');let resolve;host.requestProfile=(...args)=>{if(args[1]==='profiles.list')return Promise.resolve({profiles:[]});e.calls.push(['create',...args]);return new Promise(r=>resolve=r);};await ready(e);
 const gate=middleware(e);assert.equal(gate({text:'/NEW foo',attachments:['keep']}),null);assert.equal(creates(e).length,0);assert.equal(pointer(e),'quick');
 assert.equal(gate({text:'/reset'}),null);assert.equal(gate({text:'first'}),null);assert.equal(gate({text:'second'}),null);
 const empty={text:' '};assert.strictEqual(gate(empty),empty);e.focused.set('ordinary');const other={text:'other'};assert.strictEqual(gate(other),other);
 await settle();assert.equal(creates(e).length,1);assert.ok(e.calls.some(c=>c[0]==='clear'&&c[1]==='quick'&&c[2]===''));assert.equal(e.calls.filter(c=>c[0]==='notify').length,1);
 resolve(receipt());await settle();assert.equal(pointer(e),'minted');assert.deepEqual(opens(e),[]);e.dispose();
});
test('pane mint from ordinary chat never cancels ordinary sends',async()=>{
 const e=setup();seed(e);e.focused.set('ordinary');host.requestProfile=()=>new Promise(()=>{});await ready(e);click(e,'New quick chat');const d={text:'hi'};assert.strictEqual(middleware(e)(d),d);e.dispose();
});
test('wire-shaped remembered probe opens; metadata transient and storage unchanged',async()=>{
 const e=setup();seed(e);e.replies.info=async()=>({profile_name:'one',archived:false,title:'My Quick',last_active_at:1795651200});await ready(e);click(e);await settle();assert.deepEqual(opens(e),[['open','quick']]);assert.match(JSON.stringify(ui(e)),/My Quick/);assert.ok(JSON.stringify(ui(e)).includes(new Date(1795651200000).toLocaleString()));assert.deepEqual(Object.keys(e.storage.get(STORAGE_KEY).entries[0]).sort(),['connectionId','profile','storedSessionId']);e.dispose();
});
test('unavailable probes retain pointer; exact absence and archive mint replacement',async()=>{
 for(const outcome of ['disconnect','timeout','unknown','empty','malformed','mismatch','missing','archived']){
 const e=setup();seed(e);e.replies.info=async()=>{if(outcome==='disconnect')throw Error('Hermes gateway is not connected');if(outcome==='timeout')throw Error('timeout');if(outcome==='unknown')throw {code:-32601,message:'not_found'};if(outcome==='missing')throw {code:4001,message:'not_found'};return outcome==='empty'?null:outcome==='malformed'?{}:outcome==='mismatch'?{archived:false,profile_name:'wrong'}:{archived:true,profile_name:'one'};};
 await ready(e);click(e);await settle();if(['missing','archived'].includes(outcome)){assert.equal(creates(e).length,1);assert.notEqual(pointer(e),'quick');}else{assert.equal(pointer(e),'quick');assert.equal(creates(e).length,0);assert.match(JSON.stringify(ui(e)),/retry/i);}e.dispose();
 }
});
test('receipt rejection: missing id, wrong profile, protocol gate; old pointer retained',async()=>{
 for(const answer of [{info:{desktop_protocol:'hermes-gateway-v1',profile_name:'one'}},receipt('wrong','two'),{stored_session_id:'wrong',info:{desktop_protocol:'old',profile_name:'one'}},null]){
 const e=setup();seed(e);e.focused.set('quick');host.requestProfile=async()=>answer;await ready(e);assert.equal(middleware(e)({text:'/new'}),null);await settle();assert.equal(pointer(e),'quick');assert.deepEqual(opens(e),[]);assert.match(JSON.stringify(ui(e)),/retry|unsupported/i);
 if(answer?.info?.desktop_protocol==='old'){assert.equal(button(e,'Quick chat').props.disabled,true);const d={text:'/new'};assert.strictEqual(middleware(e)(d),d);e.profile.set('two');e.profile.set('one');await settle();assert.strictEqual(middleware(e)(d),d);}
 e.dispose();
 }
});
test('create exact params/descriptor/deadline, persist before open, new operations use fresh ids',async()=>{
 const e=setup();await ready(e);click(e);await settle();const c=creates(e)[0];assert.deepEqual(Object.keys(c[3]).sort(),['profile','request_id','source']);assert.equal(c[3].source,'desktop');assert.equal(c[3].profile,'one');assert.equal(c[2],'session.create');assert.deepEqual(c[1],{connectionId:'local',mode:'local',profile:'one',targetProfile:'one'});assert.strictEqual(c[1],e.routes.find(r=>r.connectionId==='local'&&r.profile==='one'));assert.deepEqual(c[3],{source:'desktop',profile:'one',request_id:c[3].request_id});assert.equal(c[4],15000);assert.deepEqual(c[5],{spawnPriority:'foreground'});
 assert.ok(e.calls.findIndex(c=>c[0]==='persist')<e.calls.findIndex(c=>c[0]==='open'));assert.equal(opens(e)[0].length,2);
 click(e,'New quick chat');await settle();assert.notEqual(creates(e)[1][3].request_id,c[3].request_id);assert.equal(ADAPTER_SWITCHES.CREATE_DOOR,'requestProfile');assert.deepEqual(ADAPTER_SWITCHES.OPEN_OPTIONS,{});e.dispose();
});
test('indeterminate failure retries identical request id/params; refusal gets fresh id; never stuck',async()=>{
 for(const kind of ['indeterminate','refused']){
 const e=setup();seed(e);let attempt=0;host.requestProfile=async(...args)=>{if(args[1]==='profiles.list')return {profiles:[]};e.calls.push(['create',...args]);if(attempt++===0)throw kind==='refused'?{code:4003,message:'denied'}:Error('disconnected');return receipt();};await ready(e);click(e,'New quick chat');await settle();assert.equal(pointer(e),'quick');click(e,'New quick chat');await settle();assert.equal(creates(e).length,2);
 if(kind==='indeterminate')assert.deepEqual(creates(e)[0][3],creates(e)[1][3]);else assert.notEqual(creates(e)[0][3].request_id,creates(e)[1][3].request_id);
 assert.equal(pointer(e),'minted');e.dispose();
 }
});
test('explicit timeout helper rejects hung RPC and clears deadline after successful RPC',async()=>{
 await assert.rejects(withTimeout(()=>new Promise(()=>{}),5),/timed out/i);assert.equal(await withTimeout(()=>Promise.resolve('ok'),5),'ok');
});
test('scope/profile/connection retain captured mint receipts; disposal fences; focus away prevents open',async()=>{
 for(const action of ['profile','connection','dispose','focus']){
 const e=setup();seed(e);e.focused.set('quick');let resolve;host.requestProfile=()=>new Promise(r=>resolve=r);await ready(e);click(e,'New quick chat');await settle();
 if(action==='profile')e.profile.set('two');if(action==='connection')e.connection.set('remote');if(action==='dispose')e.dispose();if(action==='focus'){e.focused.set('other');e.focused.set('quick');}
 resolve(receipt());await settle();assert.deepEqual(opens(e),[],action);assert.equal(pointer(e),action==='dispose'?'quick':'minted',action);e.dispose();
 }
});
test('late probe after new, scope, focus, disposal cannot open',async()=>{
 for(const action of ['new','scope','focus','dispose']){
 const e=setup();seed(e);let resolve;e.replies.info=()=>new Promise(r=>resolve=r);const door=host.requestProfile;host.requestProfile=(r,m,...args)=>m==='session.info'?door(r,m,...args):new Promise(()=>{});await ready(e);click(e);await Promise.resolve();await Promise.resolve();
 if(action==='new')click(e,'New quick chat');if(action==='scope')e.profile.set('two');if(action==='focus')e.focused.set('other');if(action==='dispose')e.dispose();resolve({archived:false,profile_name:'one'});await settle();assert.deepEqual(opens(e),[],action);e.dispose();
 }
});
test('scope re-read before create and open catches silent scope changes',async()=>{
 for(const stage of ['create','open']){
 const e=setup();seed(e);let changed=false;const original=e.profile.get;e.profile.get=()=>changed?'two':original();
 if(stage==='open')host.requestProfile=async(_route,method)=>{if(method==='profiles.list')return {profiles:[]};changed=true;return receipt();};await ready(e);click(e,'New quick chat');if(stage==='create')changed=true;await settle();assert.deepEqual(opens(e),[]);assert.equal(pointer(e),stage==='open'?'minted':'quick');if(stage==='create')assert.equal(creates(e).length,0);e.dispose();
 }
});
test('storage failure never opens or erases previous pointer; open failure reports retry',async()=>{
 for(const stage of ['persist','open']){
 const e=setup();seed(e);if(stage==='persist')e.ctx.storage.set=()=>{throw Error('storage');};else host.openSession=async(id)=>{e.calls.push(['open-attempt',id]);throw Error('open');};await ready(e);click(e,'New quick chat');await settle();assert.deepEqual(opens(e),[]);assert.equal(pointer(e),stage==='persist'?'quick':'minted-'+creates(e)[0][3].request_id);assert.equal(e.calls.filter(c=>c[0]==='open-attempt').length,stage==='open'?1:0);assert.match(JSON.stringify(ui(e)),/retry/i);e.dispose();
 }
});
test('profile and connection isolate pointers without navigation on scope change',async()=>{
 const e=setup();seed(e);seed(e,'two','two');seed(e,'remote','two','remote');await ready(e);e.profile.set('two');await settle();assert.deepEqual(opens(e),[]);click(e);await settle();assert.equal(opens(e)[0][1],'two');e.connection.set('remote');await settle();assert.equal(opens(e).length,1);click(e);await settle();assert.equal(opens(e)[1][1],'remote');e.dispose();
});
test('classifier fail closed: no id required, strict archive/profile and absence code',()=>{
 assert.equal(classifySessionInfo({archived:false,profile_name:'one'},'one').outcome,'live');assert.equal(classifySessionInfo({archived:true,profile_name:'one'},'one').outcome,'archived');
 for(const info of [null,{},[],{archived:0},{profile_name:'one'},{archived:true},{archived:true,profile_name:'wrong'},{archived:false},{archived:false,profile_name:'wrong'}])assert.equal(classifySessionInfo(info,'one').outcome,'unavailable');
 assert.equal(isMissingSessionError({code:4001,message:'not_found'}),true);for(const error of [{message:'not_found'},{code:-32601,message:'not_found'},{code:4001,message:'other'},Error('disconnected')])assert.equal(isMissingSessionError(error),false);
});
test('recorded spike fixtures classify live/archive/deleted/offline and verify actual create receipt',()=>{
 const fixture=name=>JSON.parse(readFileSync(new URL('./fixtures/'+name,import.meta.url),'utf8'));
 const lifecycle=fixture('session-lifecycle.json').value;assert.equal(Object.hasOwn(lifecycle.live,'id'),false);assert.equal(classifySessionInfo(lifecycle.live,'default').outcome,'live');assert.equal(classifySessionInfo(lifecycle.archived,'default').outcome,'archived');
 const deleted=fixture('deleted-final.json').value.info;assert.equal(isMissingSessionError({code:deleted.code,message:deleted.error.replace('JsonRpcGatewayError: ','')}),true);
 assert.equal(isMissingSessionError(fixture('backend-stopped.json').value.probe),false);
 const line=readFileSync(new URL('./fixtures/ws-delay.log',import.meta.url),'utf8').split('\n').find(s=>s.startsWith('DELAY_REPLY '));const r=JSON.parse(line.slice('DELAY_REPLY '.length)).result;
 assert.equal(verifyCreateReceipt(r,'default').storedSessionId,r.stored_session_id);
});
test('hung create deadline ends MINTING, restores pointer, and next gesture retries same request',async t=>{
 const e=setup();seed(e);e.focused.set('quick');host.requestProfile=(...args)=>{if(args[1]==='profiles.list')return Promise.resolve({profiles:[]});e.calls.push(['create',...args]);return new Promise(()=>{});};await ready(e);
 t.mock.timers.enable({apis:['setTimeout']});
 const flush=async()=>{for(let n=0;n<30;n++)await Promise.resolve();};
 try{
  click(e,'New quick chat');await flush();assert.equal(creates(e).length,1);
  t.mock.timers.tick(ADAPTER_SWITCHES.RPC_TIMEOUT_MS+1);await flush();
  assert.equal(pointer(e),'quick');assert.match(JSON.stringify(ui(e)),/timed out.*retry/i);
  // If stuck in MINTING this ordinary message would still be cancelled.
  const draft={text:'normal send'};assert.strictEqual(middleware(e)(draft),draft);
  click(e,'New quick chat');await flush();assert.equal(creates(e).length,2);assert.deepEqual(creates(e)[0][3],creates(e)[1][3]);
 }finally{e.dispose();await flush();t.mock.timers.reset();}
});
test('gate rolls back and passes identical draft if publication fails after scheduling',async()=>{
 const e=setup();seed(e);e.focused.set('quick');await ready(e);const original=host.request;let reads=0;
 Object.defineProperty(host,'request',{configurable:true,get(){if(++reads>1)throw Error('publish');return original;}});
 const d={text:'/new'};assert.strictEqual(middleware(e)(d),d);
 Object.defineProperty(host,'request',{configurable:true,writable:true,value:original});await settle();assert.equal(creates(e).length,0);assert.equal(pointer(e),'quick');assert.equal(pane(e).render().props.model.getSnapshot().status,'REMEMBERED');const ordinary={text:'normal send after publication failure'};assert.strictEqual(middleware(e)(ordinary),ordinary,'rollback restores real reducer state, not only stale snapshot');e.dispose();
});
test('automated G3 plus AD-9 bundle restrictions',async()=>{
 const root=new URL('../',import.meta.url);const out=execFileSync(process.execPath,['build/build.mjs'],{cwd:root,encoding:'utf8'});assert.match(out,/sha256=/);assert.deepEqual(readdirSync(new URL('../dist/',import.meta.url)).sort(),['plugin.js']);
 const file=new URL('../dist/plugin.js',import.meta.url),source=readFileSync(file,'utf8');execFileSync(process.execPath,['--check',decodeURIComponent(file.pathname)]);
 const imports=[...source.matchAll(/\bfrom\s*["']([^"']+)["']/g)].map(m=>m[1]);assert.deepEqual([...new Set(imports)].sort(),['@hermes/plugin-sdk','react','react/jsx-runtime'].sort());
 const scoped=['bot-sections-v1','bot-meta-v2','bot-meta'].reduce((text,k)=>text.replace(`globalThis.localStorage.getItem("hermes.plugin.hermes-bots.${k}")`,'READ_ONLY_BOTS'),source);
 for(const forbidden of ['active'+'SessionId','session.title','prompt.submit','newChat(','localStorage','hermes.plugin.','profiles.configure','set_asset','setInterval'])assert.ok(!scoped.includes(forbidden),forbidden);
 // Authorized C12 exception: server hidden metadata is readable; every create uses the same exact ids-only payload.
 const payloads=[...source.matchAll(/const params = (\{[^\n]*\});/g)];assert.equal(payloads.length,1);
 assert.equal(payloads[0][1],'{ source: "desktop", profile: owner.profile, request_id: requestId }');assert.doesNotMatch(payloads[0][1],/\bhidden\s*:/);
 const creates=[...source.matchAll(/host\d*\.request(?:Profile)?\([^;\n]*?"session\.create", params, timeout/g)];assert.equal(creates.length,2);
 const built=(await import(file.href)).default;assert.equal(built.id,'hermes-quick-tab');assert.equal(typeof built.register,'function');
});
