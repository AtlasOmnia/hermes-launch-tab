export const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
export const drain=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
export const picture='data:image/png;base64,aGVsbG8=';
export function rosterHost(reply){
 let scope={connectionId:'local',profile:'default'},activeAssets=0,maxAssets=0;
 const calls=[],changes=[];
 const routes=reply.profiles.map(p=>({connectionId:'local',mode:'local',profile:p.name,targetProfile:p.name}));
 routes.push({connectionId:'other',mode:'remote',profile:'default',targetProfile:'default'});
 const handlers={list:async()=>reply,asset:async()=>({found:true,data:picture}),routes:async()=>routes};
 const host={
  profileRoutes(){calls.push({door:'inventory'});return handlers.routes();},
  requestProfile(route,method,args){calls.push({door:'route',route,method,args});return handlers.list(route,method,args);},
  async request(method,args){calls.push({door:'ambient',method,args,connectionId:scope.connectionId});activeAssets++;maxAssets=Math.max(maxAssets,activeAssets);try{return await handlers.asset(method,args);}finally{activeAssets--;}}
 };
 return {host,calls,changes,routes,handlers,getWindowScope:()=>({...scope}),getWindowRoute:()=>routes.find(r=>r.connectionId===scope.connectionId&&r.profile===scope.profile),onChange:()=>changes.push(true),setScope:next=>{scope=next;},maxAssets:()=>maxAssets};
}
