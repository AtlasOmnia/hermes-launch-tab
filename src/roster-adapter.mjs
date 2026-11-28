import {buildRoster} from './roster.mjs';
import {validScope} from './quick-core.mjs';

const blank=()=>({rows:[],sections:[],hiddenCount:0,avatars:{}});
const record=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
// REVIEW15 C3: how much of BOTS' bot records a read produced (2 = bot-meta-v2, 1 = only the older bot-meta, 0 = none).
const usable=meta=>record(meta?.v2)?2:record(meta?.v1)?1:0;
const safePicture=reply=>reply?.found===true&&typeof reply.data==='string'&&reply.data.length<300*1024&&/^data:image\/(png|jpeg|webp|gif);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{4}|[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)$/.test(reply.data)?reply.data:null;

// Explicit refreshes only. The view never touches this I/O boundary.
export function createRoster({host,getWindowScope,getWindowRoute,getSections=()=>[],getBotsMeta=()=>null,onChange=()=>{}}){
 let disposed=false,generation=0,active=0,lastMeta=null;
 let view={status:'idle',line:'',...blank(),connectionId:null},viewScope=null;
 const attempts=new Map(),waiting=[];
 const sameConnection=scope=>!disposed&&getWindowScope()?.connectionId===scope.connectionId;
 const live=(token,scope)=>!disposed&&token===generation&&getWindowScope()?.connectionId===scope.connectionId;
 const publish=(token,scope,next)=>{if(live(token,scope)){view={...next,connectionId:scope.connectionId};onChange();}};
 function pump(){
  while(waiting.length&&(active<3||disposed)){
   const {valid,resolve}=waiting.shift();
   if(disposed||!valid()){resolve(null);continue;}
   active++;
   let released=false;
   resolve(()=>{if(!released){released=true;active--;pump();}});
  }
 }
 const acquire=valid=>new Promise(resolve=>{waiting.push({valid,resolve});pump();});
 async function avatar(row,token,scope){
  if(attempts.has(row.key))return attempts.get(row.key);
  const release=await acquire(()=>live(token,scope));
  if(!release)return null;
  if(!live(token,scope)){release();return null;}
  // Another refresh may have acquired the same bot while this one waited.
  if(attempts.has(row.key)){release();return attempts.get(row.key);}
  const result=(async()=>{
   try{
    const reply=await host.request('profiles.get_asset',{name:row.scope.profile,asset:'avatar'});
    return sameConnection(scope)?safePicture(reply):null;
   }catch{return null;}finally{release();}
  })();
  // Cache misses, unsafe art and failures too: once per bot per plugin lifetime.
  attempts.set(row.key,result);
  return result;
 }
 async function refresh(_reason){
  if(disposed)return;
  const token=++generation;
  let scope;
  try{
   scope=getWindowScope();
   if(!validScope(scope))throw Error('No window connection');
   scope={...scope};
   const retained=viewScope===scope.connectionId?view:blank();
   viewScope=scope.connectionId;
   publish(token,scope,{...retained,status:'loading',line:'Loading bots…'});
   const route=getWindowRoute();
   if(!route||route.connectionId!==scope.connectionId||(route.profile??route.targetProfile)!==scope.profile)throw Error('No window route');
   // Never route a list or an asset read through a bot's own secondary backend.
   const [reply,routes]=await Promise.all([host.requestProfile(route,'profiles.list',{}),host.profileRoutes()]);
   if(!live(token,scope))return;
   if(!Array.isArray(reply?.profiles))throw Error('Invalid profiles reply');
   // A read worse than the last good one (records missing or unreadable, or only the stale older copy) is a storage fault,
   // not a BOTS change: keep the last good records for this window, so nothing moves and no filing is dropped.
   const fresh=getBotsMeta();if(usable(fresh)>=usable(lastMeta))lastMeta=fresh;
   const roster=buildRoster(reply,routes,scope,getSections(),lastMeta);
   const avatars=Object.fromEntries(roster.rows.filter(row=>row.hasAvatar&&view.avatars[row.key]).map(row=>[row.key,view.avatars[row.key]]));
   publish(token,scope,{status:'ready',line:'',...roster,avatars:{...avatars}});
   const queue=roster.rows.filter(row=>row.hasAvatar);
   let next=0;
   async function worker(){
    while(live(token,scope)&&next<queue.length){
     const row=queue[next++],data=await avatar(row,token,scope);
     if(!live(token,scope))return;
     if(data&&avatars[row.key]!==data){avatars[row.key]=data;publish(token,scope,{status:'ready',line:'',...roster,avatars:{...avatars}});}
    }
   }
   await Promise.all(Array.from({length:Math.min(3,queue.length)},()=>worker()));
   publish(token,scope,{status:'ready',line:'',...roster,avatars});
  }catch{
   if(scope)publish(token,scope,{...view,status:'error',line:'Unable to load bots. Refresh to retry.'});
  }finally{
   // Latest work that lost its owner must release loading, without publishing old rows.
   if(!disposed&&token===generation&&scope&&!live(token,scope)){view={status:'idle',line:'',...blank(),connectionId:null};viewScope=null;onChange();}
  }
 }
 return {refresh,snapshot:()=>view,dispose(){if(disposed)return;disposed=true;generation++;waiting.splice(0).forEach(({resolve})=>resolve(null));attempts.clear();}};
}
