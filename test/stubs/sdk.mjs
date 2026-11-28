export function atom(value) {
 const listeners=new Set();
 return {get:()=>value,set(next){const prev=value;value=next;for(const fn of [...listeners])fn(next,prev);},listen(fn){listeners.add(fn);return()=>listeners.delete(fn);},subscribe(fn){listeners.add(fn);fn(value);return()=>listeners.delete(fn);},count:()=>listeners.size};
}
export const COMPOSER_AREAS={middleware:'composer.middleware'};
export const Button='sdk-button';
export const profileColor=profile=>'color-for:'+profile;
export const host={};
let sequence=0;
export const randomUuid=()=>`request-${++sequence}`;
export const receipt=(id='minted',profile='one')=>({stored_session_id:id,info:{desktop_protocol:'hermes-gateway-v1',profile_name:profile}});
export function setup({visibility=true,stored=true,middleware=true}={}) {
 Object.keys(host).forEach(k=>delete host[k]);COMPOSER_AREAS.middleware=middleware?'composer.middleware':undefined;
 const focused=atom(null),profile=atom('one'),connection=atom('local'),visible=atom(true),calls=[];
 host.state={profile,connectionId:connection,...(stored?{focusedStoredSessionId:focused}:{})};
 if(visibility)host.paneVisibility=()=>visible;
 host.openSession=async(id,...options)=>{calls.push(['open',id,...options]);focused.set(id);};
 const routes=['remote','local'].flatMap(connectionId=>['default','one','two','spikeother'].map(profile=>({connectionId,mode:connectionId==='local'?'local':'remote',profile,targetProfile:profile})));
 const sessions=new Map();
 const replies={info:async(_method,args,owner)=>{const actual=sessions.get(args.session_id)??owner;if(actual!==owner)throw {code:4001,message:'not_found'};return {profile_name:owner,archived:false,title:'Remembered'};}};
 host.profileRoutes=async()=>routes;
 host.requestProfile=async(route,method,args,timeout,options)=>{
  if(typeof route!=='object'||!routes.includes(route))throw Error('Expected inventory descriptor, not profile string');
  if(!['session.create','session.info','profiles.list'].includes(method))throw Error('Unexpected method '+method);
  if(method==='profiles.list')return {profiles:routes.filter(r=>r.connectionId===route.connectionId).map(r=>({name:r.profile}))};
  if(args.profile!==route.targetProfile)throw Error('Expected explicit target profile');
  calls.push([method==='session.create'?'create':'probe',route,method,args,timeout,options]);
  if(method==='session.info')return replies.info(method,args,route.targetProfile);
  const id='minted-'+args.request_id;sessions.set(id,args.profile);return receipt(id,args.profile);
 };
 // Unattached ids use the socket's own profile, NOT the displayed profile atom.
 host.request=async(method,args,timeout)=>{calls.push(['request',method,args,timeout]);if(method==='profiles.get_asset'){if(typeof args.name!=='string'||args.asset!=='avatar')throw Error('Expected named avatar read');return {found:false};}return replies.info(method,args,args.profile??'one');};
 host.composer={setDraft:async(id,text)=>{calls.push(['clear',id,text]);return true;}};
 host.notify=message=>calls.push(['notify',message]);
 const contributions=[],disposers=[],storage=new Map();
 const ctx={register(c){contributions.push(c);const dispose=()=>{const i=contributions.indexOf(c);if(i>=0)contributions.splice(i,1);};disposers.push(dispose);return dispose;},onDispose(fn){disposers.push(fn);},storage:{get:(key,fallback)=>storage.get(key)??fallback,set:(key,value)=>{calls.push(['persist',value]);storage.set(key,value);}}};
 const dispose=()=>{for(const fn of disposers.splice(0))fn();};
 return {ctx,calls,contributions,focused,profile,connection,visible,storage,routes,sessions,replies,dispose,listenerCount:()=>[focused,profile,connection,visible].reduce((n,a)=>n+a.count(),0)};
}
