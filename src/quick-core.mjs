// AD-10: pure state machine. Identity comes only from an owned create receipt.
export const STORAGE_KEY='quick-state.v1';
export const scopeKey=(connectionId,profile)=>JSON.stringify([connectionId,profile]);
const nonempty=value=>typeof value==='string'&&!!value.trim();
export const validScope=scope=>nonempty(scope?.connectionId)&&nonempty(scope?.profile);
export function initialState(scope,storedSessionId=null,generation=0){
 return {status:nonempty(storedSessionId)?'REMEMBERED':'IDLE',scope,generation,retryError:null,mintSupport:'unknown',...(nonempty(storedSessionId)?{storedSessionId,probing:false}:{})};
}
export const matchesNewCommand=text=>typeof text==='string'&&/^\/(new|reset|clear)(\s|$)/i.test(text.trim());
// Window scope selects a pane view, NOT mint ownership. Each captured tuple keeps
// its own generation/opToken until terminal receipt or explicit CANCEL_PENDING.
// Verified receipts persist for their owner even off-screen; OPEN additionally
// requires current scope and a never-moved focus anchor. No debounce is involved.
const viewKey=scope=>scopeKey(scope?.connectionId,scope?.profile);
export const scopeState=(state,scope)=>viewKey(state.scope)===viewKey(scope)?state:state.scopeStates?.[viewKey(scope)];
export function reduce(state,event){
 const {scopeStates={},...view}=state;
 if(event.type==='PANE_HIDDEN'){
  // A sidebar reselect can leave the focused stored id unchanged. Leaving
  // QUICK still supersedes navigation from its pending routed row gesture.
  const latch=v=>!v.paneBound||v.binding!=='route-bound'?v:v.status==='MINTING'?{...v,focusMoved:true}:v.probing?{...v,probeFocusMoved:true}:v;
  return {state:{...latch(view),scopeStates:Object.fromEntries(Object.entries(scopeStates).map(([k,v])=>[k,latch(v)]))},effects:[]};
 }
 if(event.type==='SCOPE_CHANGED'){
  if(viewKey(view.scope)===viewKey(event.scope))return {state,effects:[]};
  const saved=view.status==='MINTING'?view:{...view,probing:false,generation:view.generation+1};
  const views={...scopeStates,[viewKey(view.scope)]:saved};
  for(const [k,v] of Object.entries(views))if(v.binding==='route-bound')views[k]=v.status==='MINTING'?{...v,focusMoved:true}:v.probing?{...v,probeFocusMoved:true}:v;
  let next=views[viewKey(event.scope)]??initialState(event.scope,event.storedSessionId,view.generation+1);
  if(event.restoreFromStorage===true&&'storedSessionId' in event&&next.status!=='MINTING'&&!next.probing&&(next.storedSessionId??null)!==(event.storedSessionId??null))next={...initialState(event.scope,event.storedSessionId,next.generation+1),opToken:next.opToken,mintSupport:next.mintSupport,...(next.mintSupport==='unsupported'?{retryError:next.retryError}:{})};
  delete views[viewKey(event.scope)];
  return {state:{...next,scopeStates:views},effects:[]};
 }
 if(event.type==='CANCEL_PENDING'){
  const result=reduceView(view,event);return {...result,state:{...result.state,scopeStates:{}}};
 }
 const owner=event.scope??view.scope,background=viewKey(owner)!==viewKey(view.scope);
 let target=background?scopeStates[viewKey(owner)]:view;
 const gesture=['ACTIVATE','NEW_QUICK','COMPOSER'].includes(event.type);
 if(!target&&gesture&&validScope(owner))target=initialState(owner,event.storedSessionId);
 if(!target)return {state,effects:[]};
 const rearmed=event.type==='ACTIVATE'&&event.reason==='row'&&target.status==='MINTING'&&target.paneBound&&target.focusMoved;
 if(rearmed)target={...target,focusMoved:false,anchorFocusedId:event.focusedStoredId??null};
 const result=reduceView(target,event);
 const startsOperation=gesture&&result.effects.some(e=>['MINT_SESSION','PROBE_REMEMBERED'].includes(e.type));
 const binding=startsOperation?(event.binding??'window-bound'):target.binding;
 const capturedRoute=startsOperation?(event.capturedRoute??target.capturedRoute):target.capturedRoute;
 const paneBound=startsOperation?binding==='route-bound'&&event.reason==='row':target.paneBound;
 if(result.state!==target&&(startsOperation||binding))result.state={...result.state,binding,paneBound,savedWithoutOpen:event.type==='MINT_SUCCEEDED'?Boolean(target.paneBound&&target.focusMoved):startsOperation?false:target.savedWithoutOpen,...(capturedRoute?{capturedRoute}:{})};
 let views=scopeStates;
 // Focus is window-wide. Latch it for every outstanding mint, including while
 // another scope is visible, so leaving and returning cannot steal the screen.
 if(event.type==='FOCUS_CHANGED'||rearmed||(gesture&&result.effects.some(e=>['MINT_SESSION','PROBE_REMEMBERED'].includes(e.type)))){
  views={...views};
  const latch=v=>event.type==='FOCUS_CHANGED'?reduceView(v,event).state:
   v.status==='MINTING'?{...v,focusMoved:true}:v.probing?{...v,probeFocusMoved:true}:v;
  for(const [k,v] of Object.entries(views))if(k!==viewKey(owner)||event.type==='FOCUS_CHANGED')views[k]=latch(v);
  if(background&&event.type!=='FOCUS_CHANGED')Object.assign(view,latch(view));
 }
 if(!rearmed&&result.state===target&&result.effects.length===0&&views===scopeStates)return {state,effects:[]};
 if(background)views={...views,[viewKey(owner)]:result.state};
 const next=background?view:result.state;
 const effects=result.effects.filter(e=>!background||binding==='route-bound'||e.type!=='OPEN_SESSION').map(e=>
  ({...e,scope:owner,generation:result.state.generation,opToken:result.state.opToken,...(binding?{binding}:{}),...(capturedRoute?{capturedRoute}:{})}));
 return {state:Object.keys(views).length?{...next,scopeStates:views}:next,effects};
}
function reduceView(state,event){
 let s=state;const effects=[];
 const matching=()=>event.generation===s.generation&&event.opToken===s.opToken;
 const mint=(origin,prev=s.storedSessionId??null,focused=event.focusedStoredId??null)=>{
  const opToken=(s.opToken??0)+1;
  s={...initialState(s.scope,null,s.generation),mintSupport:s.mintSupport,status:'MINTING',opToken,origin,prevStoredSessionId:prev,anchorFocusedId:focused,focusMoved:false,sendNotified:false};
  effects.push({type:'MINT_SESSION',scope:s.scope,generation:s.generation,opToken});
 };
 const open=id=>effects.push({type:'OPEN_SESSION',storedSessionId:id,generation:s.generation,opToken:s.opToken});
 switch(event.type){
  case 'RESTORE':case 'SCOPE_CHANGED':
   s=initialState(event.scope,event.storedSessionId,event.type==='SCOPE_CHANGED'?s.generation+1:s.generation);break;
  case 'ACTIVATE':
   if(s.mintSupport==='unsupported'||!validScope(s.scope)||s.status==='MINTING')break;
   if(s.status==='IDLE')mint(event.reason??'row');
   else if(!s.probing||event.reason==='row'){
    s={...s,probing:true,probeFocusMoved:false,probeFocusedId:event.focusedStoredId??null,retryError:null,opToken:(s.opToken??0)+1};
    effects.push({type:'PROBE_REMEMBERED',scope:s.scope,generation:s.generation,opToken:s.opToken,id:s.storedSessionId});
   }break;
  case 'NEW_QUICK':
   if(s.status!=='MINTING'&&s.mintSupport!=='unsupported'&&validScope(s.scope))mint('button');break;
  case 'COMPOSER':{
   if(s.mintSupport==='unsupported'||!validScope(s.scope))break;
   const command=matchesNewCommand(event.text);
   if(s.status==='REMEMBERED'&&event.focusedStoredId===s.storedSessionId&&command){
    effects.push({type:'CANCEL_SEND'},{type:'CLEAR_COMPOSER',storedSessionId:s.storedSessionId});mint('command',s.storedSessionId,s.storedSessionId);
   }else if(s.status==='MINTING'&&s.prevStoredSessionId&&s.anchorFocusedId===s.prevStoredSessionId&&event.focusedStoredId===s.anchorFocusedId&&typeof event.text==='string'&&event.text.trim()){
    effects.push({type:'CANCEL_SEND'});
    if(command)effects.push({type:'CLEAR_COMPOSER',storedSessionId:s.anchorFocusedId});
    else if(!s.sendNotified){s={...s,sendNotified:true};effects.push({type:'NOTIFY',kind:'info',message:'Quick chat is opening. Your text stays in the old chat’s input box.'});}
   }break;
  }
  case 'FOCUS_CHANGED':
   if(s.status==='MINTING'&&event.storedSessionId!==s.anchorFocusedId)s={...s,focusMoved:true};
   else if(s.status==='REMEMBERED'&&s.probing&&event.storedSessionId!==s.probeFocusedId)s={...s,probeFocusMoved:true};
   break;
  case 'REMEMBERED_PROBED':
   if(s.status!=='REMEMBERED'||!s.probing||!matching()||s.storedSessionId!==event.id)break;
   if(s.probeFocusMoved){s={...s,probing:false};break;}
   if(event.outcome==='live'){
    s={...s,probing:false,retryError:null,metadata:event.metadata??{}};open(s.storedSessionId);
   }else if(event.outcome==='not-found'||event.outcome==='archived'){
    effects.push({type:'PERSIST_POINTER',storedSessionId:null});mint('replace-gone',null,s.probeFocusedId);
   }else{s={...s,probing:false,retryError:'Could not check quick chat — click Quick chat to retry'};effects.push({type:'RENDER_RETRY'});}
   break;
  case 'MINT_SUCCEEDED':
   if(s.status!=='MINTING'||!matching()||event.proof!=='owned-create'||!nonempty(event.storedSessionId))break;
   {const moved=s.focusMoved,token=s.opToken,anchorFocusedId=s.anchorFocusedId;
    s={...initialState(s.scope,event.storedSessionId,s.generation),opToken:token,mintSupport:'ok'};
    effects.push({type:'PERSIST_POINTER',storedSessionId:event.storedSessionId});if(!moved){open(event.storedSessionId);effects[effects.length-1].anchorFocusedId=anchorFocusedId;}
   }break;
  case 'MINT_FAILED':
   if(s.status!=='MINTING'||!matching())break;
   {const origin=s.origin,token=s.opToken,support=event.kind==='unsupported'?'unsupported':s.mintSupport;
    s={...initialState(s.scope,s.prevStoredSessionId,s.generation),opToken:token,mintSupport:support,retryError:event.message??'Could not start quick chat — click to retry'};
    effects.push({type:'RENDER_RETRY'});if(origin==='command'||origin==='button')effects.push({type:'NOTIFY',kind:'error',message:s.retryError});
   }break;
  case 'CANCEL_PENDING':
   s={...initialState(s.scope,s.status==='MINTING'?s.prevStoredSessionId:s.storedSessionId,s.generation+1),mintSupport:s.mintSupport};break;
  case 'EFFECT_FAILED':
   if(event.generation!==s.generation)break;
   s={...s,...(event.operation==='persist'?{status:typeof event.previousStoredSessionId==='string'?'REMEMBERED':'IDLE',storedSessionId:event.previousStoredSessionId??null}:{}),probing:false,retryError:`${event.message??'Quick chat unavailable'} — click Quick chat to retry`};effects.push({type:'RENDER_RETRY'});break;
 }
 return {state:s,effects};
}
export function documentOf(raw){
 const empty=()=>({version:1,entries:[]});
 if(typeof raw==='string'){try{raw=JSON.parse(raw);}catch{return empty();}}
 if(raw?.version!==1||!Array.isArray(raw.entries))return empty();
 const entries=[],seen=new Set();
 for(const row of raw.entries){
  if(!validScope(row)||!nonempty(row.storedSessionId))continue;
  const key=scopeKey(row.connectionId,row.profile);if(seen.has(key))continue;seen.add(key);
  entries.push({connectionId:row.connectionId,profile:row.profile,storedSessionId:row.storedSessionId});
 }
 return {version:1,entries};
}
export function deserialize(raw,connectionId,profile){
 const scope={connectionId,profile};const row=validScope(scope)?documentOf(raw).entries.find(r=>scopeKey(r.connectionId,r.profile)===scopeKey(connectionId,profile)):null;
 return initialState(scope,row?.storedSessionId);
}
export function serialize(raw,connectionId,profile,state){
 const doc=documentOf(raw);if(!validScope({connectionId,profile}))return doc;
 const key=scopeKey(connectionId,profile);doc.entries=doc.entries.filter(r=>scopeKey(r.connectionId,r.profile)!==key);
 const id=state.status==='MINTING'?state.prevStoredSessionId:state.status==='REMEMBERED'?state.storedSessionId:null;
 if(nonempty(id))doc.entries.push({connectionId,profile,storedSessionId:id});
 doc.entries.sort((a,b)=>scopeKey(a.connectionId,a.profile).localeCompare(scopeKey(b.connectionId,b.profile)));
 return doc;
}
