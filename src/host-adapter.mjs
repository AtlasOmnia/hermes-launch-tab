import * as SDK from '@hermes/plugin-sdk';
import {jsx} from 'react/jsx-runtime';
import {QuickPane} from './pane.mjs';
import {createRoster} from './roster-adapter.mjs';
import {createQuickLayout} from './sections.mjs';
import {readBotsSections,readBotsMeta} from './bots-layout-read.mjs';
import {initialState,documentOf,reduce,serialize,deserialize,scopeKey,scopeState,validScope,STORAGE_KEY} from './quick-core.mjs';

// CONTRACT-v3: route-only open in ordinary Sessions; retain window profile.
// Routed options are constructed from the gesture-captured owner descriptor.
// Same-profile opens retain the accepted no-options path and 15s deadline.
export const ADAPTER_SWITCHES=Object.freeze({CREATE_DOOR:'requestProfile',OPEN_OPTIONS:Object.freeze({}),RPC_TIMEOUT_MS:15000,OPEN_OPTIONS_ROUTED:Object.freeze(route=>({route})),CROSS_PROFILE_MODE:'route',ROUTED_RPC_TIMEOUT_MS:60000,WARM_ON_HOVER:false,ACTIVATE_ON_TAB_SHOW:false});

export function isMissingSessionError(error){
 return error?.code===4001&&error?.message==='not_found';
}
export function classifySessionInfo(info,profile){
 const unavailable={outcome:'unavailable'};
 if(!info||typeof info!=='object'||Array.isArray(info)||!Object.keys(info).length)return unavailable;
 // session.info is correlated by the request; the observed result has NO id.
 if(info.profile_name!==profile)return unavailable;
 if(info.archived===true)return {outcome:'archived'};
 if(info.archived!==false||info.profile_name!==profile)return unavailable;
 return {outcome:'live',metadata:{...(typeof info.title==='string'?{title:info.title}:{}),...(typeof info.last_active_at==='number'&&Number.isFinite(info.last_active_at)&&Math.abs(info.last_active_at)<8640000000000?{lastActivity:new Date(info.last_active_at*1000).toISOString()}:{})}};
}
const displayText=value=>typeof value==='string'?value.replace(/\bQUICK\b/g,'Launch'):value;
const failure=(kind,message)=>Object.assign(new Error(message),{kind});
export function verifyCreateReceipt(reply,profile){
 if(reply?.info?.desktop_protocol!=='hermes-gateway-v1')throw failure('unsupported','Unsupported gateway — Launch requires hermes-gateway-v1');
 if(typeof reply.stored_session_id!=='string'||!reply.stored_session_id.trim())throw failure('refused','Malformed create receipt');
 if(reply.info.profile_name!==profile)throw failure('refused','Create receipt profile does not match the requested profile');
 return {storedSessionId:reply.stored_session_id};
}
export function withTimeout(fn,timeoutMs,signal){
 return new Promise((resolve,reject)=>{
  let timer;
  const finish=(callback,value)=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);callback(value);};
  const abort=()=>finish(reject,failure('indeterminate','Quick chat operation cancelled'));
  timer=setTimeout(()=>finish(reject,failure('indeterminate','Quick chat RPC timed out')),timeoutMs);
  if(signal?.aborted){abort();return;}
  signal?.addEventListener('abort',abort,{once:true});
  Promise.resolve().then(fn).then(value=>finish(resolve,value),error=>finish(reject,error));
 });
}

export function registerQuickTab(ctx){
 const host=SDK.host,listeners=new Set(),timers=new Set(),controllers=new Set();
 const retryRequests=new Map(),unsupported=new Map(),pendingStorage=new Map();
 let disposed=false,rosterShown=false,rosterRequest=null,routes=[],routeError='Checking connection route…',routeEpoch=0,routeRefresh=null;
 const readScope=()=>({connectionId:host?.state?.connectionId?.get?.()??null,profile:host?.state?.profile?.get?.()??''});
 const key=scope=>scopeKey(scope.connectionId,scope.profile);
 const same=(a,b)=>key(a)===key(b);
 const focused=()=>host.state.focusedStoredSessionId.get();
 let scope=readScope(),doc;
 try{doc=ctx.storage.get(STORAGE_KEY,null);}catch{doc=null;}
 let state=deserialize(doc,scope.connectionId,scope.profile),snapshot,roster;
 const layout=createQuickLayout({storage:ctx.storage,onChange:()=>{if(!disposed)publish();}});
 roster=createRoster({host:new Proxy(host,{get(target,prop){if(prop==='profileRoutes')return async()=>routes;if(prop==='requestProfile')return (route,method,params,timeout,...rest)=>target.requestProfile(route,method,params,method==='profiles.list'?ADAPTER_SWITCHES.ROUTED_RPC_TIMEOUT_MS:timeout,...rest);return target[prop];}}),getSections:readBotsSections,getBotsMeta:readBotsMeta,getWindowScope:readScope,getWindowRoute:()=>matchingRoute(readScope()),onChange:()=>{if(!disposed)publish();}});
 for(const row of documentOf(doc).entries){const owner={connectionId:row.connectionId,profile:row.profile};if(!same(owner,scope))state={...state,scopeStates:{...state.scopeStates,[key(owner)]:initialState(owner,row.storedSessionId)}};}
 const owned=owner=>scopeState(state,owner);
 function replaceOwned(owner,value){if(same(owner,state.scope))state={...value,scopeStates:state.scopeStates};else state={...state,scopeStates:{...state.scopeStates,[key(owner)]:value}};}
 const bindingFor=owner=>same(owner,scope)?'window-bound':'route-bound';
 const deadline=effect=>effect.binding==='route-bound'?ADAPTER_SWITCHES.ROUTED_RPC_TIMEOUT_MS:ADAPTER_SWITCHES.RPC_TIMEOUT_MS;
 function matchingRoute(owner){
  return routes.find(r=>r&&r.connectionId===owner.connectionId&&r.profile===owner.profile&&r.targetProfile===owner.profile&&['local','remote'].includes(r.mode));
 }
 function unavailableReason(owner=scope){
  const entry=owned(owner);
  if(!validScope(owner)||owner.connectionId!==scope.connectionId)return 'Launch unavailable — no window connection/profile';
  if(typeof host?.state?.focusedStoredSessionId?.get!=='function'||typeof SDK.COMPOSER_AREAS?.middleware!=='string'||typeof host?.openSession!=='function'||typeof host?.request!=='function'||typeof SDK.randomUuid!=='function')return 'Launch unavailable — update Desktop session/composer SDK';
  if(entry?.mintSupport==='unsupported'||unsupported.has(key(owner)))return entry?.retryError??unsupported.get(key(owner))??'Unsupported gateway';
  if(pendingStorage.has(key(owner)))return 'Quick chat storage unavailable — click Quick chat to retry saving; no new chat will be created';
  if(ADAPTER_SWITCHES.CREATE_DOOR==='requestProfile'){
   if(typeof host.profileRoutes!=='function'||typeof host.requestProfile!=='function')return 'Launch unavailable — routed create SDK is missing';
   if(!matchingRoute(owner))return routeError||'Launch unavailable — no matching connection route';
  }
  return null;
 }
 function mintAvailable(owner=scope){return !disposed&&!unavailableReason(owner);}
 const botReason=(raw,enabled)=>{const text=displayText(raw);return enabled?text.replace(/click Quick chat/gi,'click this bot'):text.replace(/(?:[;—]\s*)?click (?:Quick chat|this bot) to retry[^;—]*/gi,'').trim();};
 const botRetry=text=>{const line=displayText(String(text)).replace(/click Quick chat/gi,'click this bot');return /click .*retry/i.test(line)?line:`${line} — click this bot to retry`;};
 function publish(){
  const reason=unavailableReason();
  const line=reason??(state.retryError?(/click .*retry/i.test(state.retryError)?state.retryError:`${state.retryError} — click Quick chat to retry`):null)??(state.status==='MINTING'?'Opening a new quick chat…':state.probing?'Checking quick chat…':state.status==='REMEMBERED'?'Remembered quick chat':'Start a quick chat');
  snapshot={...state,retryStorage:!disposed&&pendingStorage.has(key(scope)),available:!disposed&&!reason,retryRoute:!disposed&&state.mintSupport!=='unsupported'&&validScope(scope)&&!matchingRoute(scope)&&typeof host.profileRoutes==='function'&&typeof host.requestProfile==='function',title:state.metadata?.title||'Quick chat',lastActivity:state.metadata?.lastActivity??null,line:displayText(line)};
  const listing=roster?.snapshot(),bots={};
  if(listing){
   for(const row of [...listing.rows,...(listing.hiddenRows??[])]){
    if(row.scope.connectionId!==scope.connectionId)continue;
    const entry=owned(row.scope)??deserialize(doc,row.scope.connectionId,row.scope.profile),reason=unavailableReason(row.scope);
    const enabled=!disposed&&row.hasRoute&&(!reason||pendingStorage.has(row.key));
    bots[row.key]={key:row.key,name:row.name,avatar:listing.avatars[row.key]??null,isWindowProfile:same(row.scope,scope),status:entry.status,line:(reason?botReason(reason,enabled):null)??(entry.retryError?botRetry(entry.retryError):null)??(entry.status==='MINTING'?'opening…':entry.probing?'checking…':entry.status==='REMEMBERED'?(entry.savedWithoutOpen?'Saved — click to open':'saved'):'—'),enabled};
   }
   const connecting=!validScope(scope),waiting=connecting||(rosterShown&&listing.connectionId!==scope.connectionId);
   snapshot={...snapshot,roster:waiting?{status:'loading',line:connecting?'Connecting…':'Loading bots…',sections:[],hiddenCount:0}:{status:listing.status,line:listing.line,sections:layout.project(listing),hiddenCount:listing.hiddenCount},bots,layout:layout.snapshot()};
  }
  for(const fn of [...listeners]){try{fn();}catch{/* A broken view subscriber cannot break the composer gate. */}}
 }
 function refreshRoutes(){
  if(routeRefresh)return routeRefresh;
  routeRefresh=loadRoutes().finally(()=>{routeRefresh=null;});
  return routeRefresh;
 }
 async function loadRoutes(){
  const epoch=++routeEpoch;
  routeError='Checking connection route…';publish();
  if(ADAPTER_SWITCHES.CREATE_DOOR!=='requestProfile'||typeof host.profileRoutes!=='function')return;
  const controller=new AbortController();controllers.add(controller);
  try{
   const result=await withTimeout(()=>host.profileRoutes(),ADAPTER_SWITCHES.RPC_TIMEOUT_MS,controller.signal);
   if(disposed||epoch!==routeEpoch)return;
   routes=Array.isArray(result)?result:[];routeError='Launch unavailable — no matching connection route';
  }catch{if(disposed||epoch!==routeEpoch)return;routeError='Launch unavailable — connection routes failed; click Quick chat to retry';}
  finally{controllers.delete(controller);}
  publish();
 }
 function changeScope(){
  const next=readScope();if(same(next,scope))return;
  const connectionChanged=next.connectionId!==scope.connectionId;layout.cancel();
  scope=next;try{doc=ctx.storage.get(STORAGE_KEY,doc);}catch{/* Keep the last document, not an empty overwrite. */}
  const restored=deserialize(doc,scope.connectionId,scope.profile);
  state=reduce(state,{type:'SCOPE_CHANGED',scope,storedSessionId:restored.storedSessionId,restoreFromStorage:true}).state;
  if(unsupported.has(key(scope)))state={...state,mintSupport:'unsupported',retryError:unsupported.get(key(scope))};
  publish();if(validScope(scope)&&!matchingRoute(scope))void refreshRoutes();
  if(connectionChanged&&validScope(scope)&&rosterShown)void refreshRoster('connection');
 }
 const current=effect=>{
  if(disposed)return false;
  changeScope();
  const owner=effect.scope??scope,entry=owned(owner);
  return (effect.binding==='route-bound'?scope.connectionId===owner.connectionId:same(scope,owner))&&entry?.generation===effect.generation&&entry?.opToken===effect.opToken;
 };
 const navigable=effect=>{if(!current(effect))return false;const entry=owned(effect.scope);return !entry?.focusMoved&&!entry?.probeFocusMoved&&(!('anchorFocusedId' in effect)||focused()===effect.anchorFocusedId)&&(!(effect.binding==='route-bound'&&'probeFocusedId' in entry)||focused()===entry.probeFocusedId);};
 function mintCurrent(effect){
  if(disposed)return false;
  changeScope();const pending=scopeState(state,effect.scope);
  return pending?.status==='MINTING'&&pending.generation===effect.generation&&pending.opToken===effect.opToken;
 }
 function notify(kind,message){try{host.notify?.({kind,message:displayText(message)});}catch{/* Best effort toast only. */}}
 function clearComposer(id){
  try{Promise.resolve(host.composer?.setDraft?.(id,'')).catch(()=>{});}catch{/* Optional, addressed, best effort after core restore. */}
 }
 function persist(id,owner,previousStoredSessionId=null){
  try{
  const raw=ctx.storage.get(STORAGE_KEY,doc);
  const next=serialize(raw,owner.connectionId,owner.profile,initialState(owner,id));
  ctx.storage.set(STORAGE_KEY,next);
  const saved=ctx.storage.get(STORAGE_KEY,null);
  if(JSON.stringify(saved)!==JSON.stringify(next))throw Error('Quick chat storage did not persist');
  doc=next;pendingStorage.delete(key(owner));if(id!==null)retryRequests.delete(key(owner));
  }catch(error){
   // Retain the exact verified receipt (or pointer clear), not another mint.
   pendingStorage.set(key(owner),{id,previousStoredSessionId});
   throw Error(`Quick chat storage unavailable: ${error?.message??'write failed'}`);
  }
 }
 function dispatch(event){
  if(disposed)return [];
  changeScope();const before=state,{state:next,effects}=reduce(state,event);state=next;
  const owner=event.scope??scope,owned=scopeState(state,owner);
  if(event.type==='MINT_FAILED'&&owned?.mintSupport==='unsupported')unsupported.set(key(owner),owned.retryError);
  publish();void runBatch(effects,before);return effects;
 }
 // The only session.create call lives here. Before dispatch the window scope
 // must match. Once issued, receipt authority belongs to the captured tuple and
 // token, never the current pane; scope transients cannot discard that receipt.
 async function mintSession(owner,requestId,effect,signal){
  if(!current(effect))throw failure('indeterminate','Window scope changed');
  let route;
  if(ADAPTER_SWITCHES.CREATE_DOOR==='requestProfile'){
   route=effect.capturedRoute??matchingRoute(owner);
   if(!route){void refreshRoutes();throw failure('refused','No matching connection route — click to retry');}
  }
  if(effect.binding==='route-bound'&&!route)throw failure('refused','Routed create requires a route');
  const timeout=deadline(effect);
  const params={source:'desktop',profile:owner.profile,request_id:requestId};
  const answer=await withTimeout(()=>{
   if(!current(effect))throw failure('indeterminate','Window scope changed');
   return ADAPTER_SWITCHES.CREATE_DOOR==='requestProfile'
    ?host.requestProfile(route,'session.create',params,timeout,{spawnPriority:'foreground'})
    :host.request('session.create',params,timeout);
  },timeout,signal);
  return verifyCreateReceipt(answer,owner.profile);
 }
 async function runMint(effect){
  if(!mintCurrent(effect))return;
  const owner={...effect.scope},requestKey=key(owner),controller=new AbortController();controllers.add(controller);
  let requestId,terminal;
  try{
   requestId=retryRequests.get(requestKey)??SDK.randomUuid();
   if(typeof requestId!=='string'||!requestId.trim())throw failure('indeterminate','Could not allocate create request id');
   // Keep an indeterminate request until verified or explicitly refused.
   retryRequests.set(requestKey,requestId);
   const result=await mintSession(owner,requestId,effect,controller.signal);
   terminal={type:'MINT_SUCCEEDED',...effect,...result,proof:'owned-create'};terminal.type='MINT_SUCCEEDED';
   // Request identity is released only after confirmed pointer persistence.
  }catch(error){
   if(!disposed&&!error?.kind&&validScope(owner))void refreshRoutes();
   const kind=error?.kind??(Number.isInteger(error?.code)&&error?.name!=='AbortError'?'refused':'indeterminate');
   if(kind!=='indeterminate'&&retryRequests.get(requestKey)===requestId)retryRequests.delete(requestKey);
   terminal={...effect,type:'MINT_FAILED',kind,message:error?.message??'Could not start quick chat — click to retry'};
  }finally{
   controllers.delete(controller);
   // Terminal dispatch even on malformed receipt, timeout, synchronous failure.
   if(mintCurrent(effect)){dispatch(terminal??{...effect,type:'MINT_FAILED',kind:'indeterminate',message:'Quick chat creation failed — click to retry'});if(terminal?.type==='MINT_SUCCEEDED'&&rosterShown)void refreshRoster('create');}
  }
 }
 async function probe(effect){
  if(!current(effect))return;
  const controller=new AbortController();controllers.add(controller);let result,routed=false;
  const route=effect.capturedRoute??matchingRoute(effect.scope);
  try{
   const answer=await withTimeout(()=>{
    if(!current(effect))throw Error('Window scope changed');
    if(!route||!same(route,effect.scope)||route.targetProfile!==effect.scope.profile)throw Error('No confirmed profile route');
    routed=true;
    return host.requestProfile(route,'session.info',{session_id:effect.id,profile:effect.scope.profile},deadline(effect),{spawnPriority:'foreground'});
   },deadline(effect),controller.signal);
   result=classifySessionInfo(answer,effect.scope.profile);
  }catch(error){if(routed&&!disposed&&!isMissingSessionError(error))void refreshRoutes();result={outcome:routed&&same(route,effect.scope)&&route.targetProfile===effect.scope.profile&&isMissingSessionError(error)?'not-found':'unavailable'};}
  finally{controllers.delete(controller);}
  if(current(effect))dispatch({...effect,type:'REMEMBERED_PROBED',...result});
 }
 // Last-resort terminal path uses captured state only: a broken host getter
 // must not strand a cancellation or reject an unobserved background promise.
 function recover(effects,before,error){
  if(disposed)return;
  for(const effect of effects){
   const owner=effect.scope??before.scope,owned=scopeState(state,owner);
   if(!owned)continue;
   const generation=effect.generation??before.generation,opToken=effect.opToken??before.opToken;
   if(owned.generation!==generation||owned.opToken!==opToken)continue;
   const prior=scopeState(before,owner);
   const event=owned.status==='MINTING'
    ?{type:'MINT_FAILED',kind:'indeterminate'}
    :{type:'EFFECT_FAILED',operation:effect.type==='PERSIST_POINTER'?'persist':'open',previousStoredSessionId:prior?.status==='MINTING'?prior.prevStoredSessionId:prior?.storedSessionId};
   state=reduce(state,{...event,scope:owner,generation,opToken,message:error?.message??'Quick chat unavailable — click to retry'}).state;
  }
  try{publish();}catch{snapshot={...state,available:false,title:'Quick chat',line:'Quick chat unavailable — click to retry'};}
 }
 async function runBatch(effects,before){
  try{await runEffects(effects,before);}catch(error){recover(effects,before,error);}
 }
 async function runEffects(effects,before){
  const batchGeneration=state.generation,batchScope={...scope},batchToken=state.opToken;
  for(const effect of effects){
   if(disposed)return;
   try{
    if(effect.type==='MINT_SESSION')void runMint(effect).catch(error=>recover([effect],before,error));
    else if(effect.type==='PROBE_REMEMBERED')void probe(effect).catch(error=>recover([effect],before,error));
    else if(effect.type==='CLEAR_COMPOSER')clearComposer(effect.storedSessionId);
    else if(effect.type==='NOTIFY')notify(effect.kind,effect.message);
    else if(effect.type==='PERSIST_POINTER'){
     const owner=effect.scope??batchScope,prior=scopeState(before,owner);
     persist(effect.storedSessionId,owner,prior?.status==='MINTING'?prior.prevStoredSessionId:prior?.storedSessionId);
    }else if(effect.type==='OPEN_SESSION'){
     if(!navigable(effect))return;
     const id=effect.storedSessionId,owner=effect.scope,route=effect.capturedRoute??matchingRoute(owner);
     if(!same(scope,owner)){
      if(!route)return;
      await host.openSession(id,ADAPTER_SWITCHES.OPEN_OPTIONS_ROUTED(route));
     }else if(Object.keys(ADAPTER_SWITCHES.OPEN_OPTIONS).length)await host.openSession(id,ADAPTER_SWITCHES.OPEN_OPTIONS);
     else await host.openSession(id);
    }
   }catch(error){
    if(disposed)return;
    if(effect.type==='OPEN_SESSION'&&error?.message==='Session open was superseded by a newer selection.')continue;
    changeScope();const owner=effect.scope??batchScope,owned=scopeState(state,owner),prior=scopeState(before,owner);
    const generation=effect.generation??batchGeneration,opToken=effect.opToken??batchToken;
    if(!owned||owned.generation!==generation||owned.opToken!==opToken)return;
    // Roll back only the failed pointer's captured scope, never the visible pane.
    const previous=prior?.status==='MINTING'?prior.prevStoredSessionId:prior?.storedSessionId;
    dispatch({type:'EFFECT_FAILED',scope:owner,generation,opToken,previousStoredSessionId:previous,operation:effect.type==='PERSIST_POINTER'?'persist':'open',message:error?.message??'Quick chat unavailable'});
    return;
   }
  }
 }
 function later(effects,before){
  const capturedScope={...scope},generation=state.generation;
  const mintEffect=effects.find(effect=>effect.type==='MINT_SESSION');
  const timer=setTimeout(()=>{
   timers.delete(timer);if(disposed)return;
   try{
   changeScope();
   // A committed composer cancellation owns a terminal mint even if its
   // deferred dispatch loses the window scope. Pre-RPC checks will fail it
   // safely, restoring the captured pointer/retry rather than stranding it.
   if(mintEffect){if(!mintCurrent(mintEffect))return;}
   else if(state.generation!==generation||!same(scope,capturedScope))return;
   void runBatch(effects,before);
   }catch(error){recover(effects,before,error);}
  },0);timers.add(timer);return timer;
 }
 function registerComposerGate(){
  if(typeof SDK.COMPOSER_AREAS?.middleware!=='string')return;
  ctx.register({id:'quick-send-gate',area:SDK.COMPOSER_AREAS.middleware,data:{handler(draft){
   let before,timer;
   try{
    if(disposed)return draft;
    changeScope();
    // Identity is receipt-proven memory only; ambiguous ownership is fail-open.
    const id=focused();
    const entries=[state,...Object.values(state.scopeStates??{})];
    const owners=entries.filter(v=>(v.status==='REMEMBERED'&&v.storedSessionId===id)||(v.status==='MINTING'&&v.prevStoredSessionId&&v.prevStoredSessionId===id&&v.anchorFocusedId===id));
    if(owners.length!==1)return draft;
    const owner=owners[0].scope;
    if(!matchingRoute(owner)||!mintAvailable(owner))return draft;
    // Read everything potentially throwing before committing a cancellation.
    const event={type:'COMPOSER',scope:owner,binding:bindingFor(owner),capturedRoute:matchingRoute(owner),text:draft?.text,focusedStoredId:id};
    before=state;const next=reduce(state,event);
    if(!next.effects.some(effect=>effect.type==='CANCEL_SEND'))return draft;
    timer=later(next.effects,before);state=next.state;publish();return null;
   }catch{
    if(timer){clearTimeout(timer);timers.delete(timer);if(before)state=before;}
    return draft; // ANY internal error is pass-through, never cancellation.
   }
  }}});
 }
 function listen(atom,fn){
  if(typeof atom?.get!=='function')return;let previous=atom.get();
  const callback=value=>{if(disposed||Object.is(value,previous))return;const old=previous;previous=value;try{fn(value,old);}catch{/* Never throw into host atom dispatch. */}};
  const off=typeof atom.listen==='function'?atom.listen(callback):atom.subscribe?.(callback);if(typeof off==='function')ctx.onDispose(off);
 }
 async function gesture(type,reason,target){try{
  changeScope();const owner={...(target??scope)},windowOwner={...scope},binding=bindingFor(owner),anchor=focused(),wait=validScope(owner)&&!matchingRoute(owner)&&typeof host.profileRoutes==='function';
  const visible=reason!=='visibility-rise'||host.paneVisibility('hermes-quick-tab:pane').get()===true;
  if(owner.connectionId!==scope.connectionId)return;
  if(wait)await refreshRoutes();
  if(disposed||!same(readScope(),windowOwner)||(wait&&(focused()!==anchor||!visible||(reason==='visibility-rise'&&host.paneVisibility('hermes-quick-tab:pane').get()!==true))))return;
  changeScope();
  if(!owned(owner))replaceOwned(owner,deserialize(doc,owner.connectionId,owner.profile));
  // Retry a retained clear only if storage still names the verified-gone id.
  if(pendingStorage.has(key(owner))){
   const pending=pendingStorage.get(key(owner));
   if(pending.id===null){
    const raw=ctx.storage.get(STORAGE_KEY,doc),stored=deserialize(raw,owner.connectionId,owner.profile).storedSessionId??null;
    if(stored!==pending.previousStoredSessionId){pendingStorage.delete(key(owner));doc=raw;}
   }
   if(pendingStorage.has(key(owner))){
    try{persist(pending.id,owner,pending.previousStoredSessionId);}catch{publish();return;}
    const prior=owned(owner);replaceOwned(owner,{...initialState(owner,pending.id,prior.generation+1),opToken:prior.opToken,mintSupport:prior.mintSupport});
    if(pending.id)type='ACTIVATE';
   }
   publish();
  }
  const prior=owned(owner);
  if(prior.status!=='MINTING'){
   const raw=ctx.storage.get(STORAGE_KEY,doc),restored=deserialize(raw,owner.connectionId,owner.profile);doc=raw;
   if(restored.storedSessionId!==prior.storedSessionId)replaceOwned(owner,{...initialState(owner,restored.storedSessionId,prior.generation+1),opToken:prior.opToken,mintSupport:prior.mintSupport});
   publish();
  }
  if(reason==='visibility-rise'&&owned(owner).status==='REMEMBERED'&&focused()===owned(owner).storedSessionId)return;
  if(mintAvailable(owner))dispatch({type,scope:owner,binding,capturedRoute:matchingRoute(owner),reason,focusedStoredId:focused()});
 }catch{notify('error','Quick chat unavailable — click to retry');}}
 function refreshRoster(reason='manual'){
  if(disposed)return Promise.resolve();
  try{changeScope();if(reason!=='create')rosterShown=true;}catch{return Promise.resolve();}
  const owner={...scope};
  if(!validScope(owner)){publish();return Promise.resolve();}
  if(rosterRequest?.connectionId===owner.connectionId){if(roster.snapshot().status==='ready')rosterRequest.again=true;return rosterRequest.promise;}
  const request={connectionId:owner.connectionId,promise:null};rosterRequest=request;
  request.promise=Promise.resolve().then(async()=>{
   try{if(!matchingRoute(owner))await refreshRoutes();if(!disposed&&readScope().connectionId===owner.connectionId)await roster.refresh(reason);}catch{/* Roster failure cannot break session effects. */}
  }).finally(()=>{if(rosterRequest===request){rosterRequest=null;if(request.again&&!disposed&&scope.connectionId===owner.connectionId)return refreshRoster('follow-up');}});
  return request.promise;
 }
 const model={beginLayoutDrag:(kind,id)=>layout.begin(kind,id),hoverLayout:(kind,id,after)=>layout.hover(kind,id,after),dropLayout:(kind,id,after)=>layout.drop(kind,id,after),endLayoutDrag:()=>layout.end(),clearDragClick:()=>layout.clearClick(),moveLayout:(kind,id,delta)=>layout.keyboard(kind,id,delta),toggleSection:id=>layout.toggle(id),resetLayout:()=>layout.reset(),undoLayout:()=>layout.undo(),clickBot:botKey=>{if(!layout.consumeClick())return model.openBot(botKey);},mount:node=>{if(node&&!disposed&&!rosterShown)void refreshRoster('mount');},subscribe(fn){if(disposed)return()=>{};listeners.add(fn);return()=>listeners.delete(fn);},getSnapshot:()=>snapshot,open:()=>{if(!layout.consumeClick())return gesture('ACTIVATE','row');},newQuick:()=>{if(!layout.consumeClick())return gesture('NEW_QUICK');},refreshRoster:()=>refreshRoster('manual'),openBot:botKey=>{let tuple;try{tuple=JSON.parse(botKey);}catch{return;}if(!Array.isArray(tuple)||tuple.length!==2)return;const owner={connectionId:tuple[0],profile:tuple[1]};if(!validScope(owner)||!matchingRoute(owner))return;return gesture('ACTIVATE','row',owner);}};
 publish();
 ctx.onDispose(()=>{
  state=reduce(state,{type:'CANCEL_PENDING'}).state;disposed=true;++routeEpoch;roster.dispose();layout.cancel();
  for(const timer of timers)clearTimeout(timer);timers.clear();for(const controller of controllers)controller.abort();controllers.clear();listeners.clear();
 });
 ctx.register({id:'pane',area:'panes',title:'Launch',data:{placement:'left',width:'260px',collapsible:true,hideOnly:true,tabTitle:()=> 'LAUNCH',tabTitleText:()=> 'LAUNCH',dock:{pane:'sessions',pos:'center',enforce:true}},render:()=>jsx(QuickPane,{model})});
 registerComposerGate();
 listen(host?.state?.connectionId,changeScope);listen(host?.state?.profile,changeScope);
 listen(host?.state?.focusedStoredSessionId,id=>dispatch({type:'FOCUS_CHANGED',storedSessionId:id}));
 if(typeof host?.paneVisibility==='function'){try{listen(host.paneVisibility('hermes-quick-tab:pane'),(value,previous)=>{if(value===false)dispatch({type:'PANE_HIDDEN'});if(previous===false&&value===true){void refreshRoster('visibility-rise');if(ADAPTER_SWITCHES.ACTIVATE_ON_TAB_SHOW)gesture('ACTIVATE','visibility-rise');}});if(host.paneVisibility('hermes-quick-tab:pane').get()===true)void refreshRoster('boot');}catch{/* Explicit row remains the narrow-overlay path. */}}
 void refreshRoutes();
}
