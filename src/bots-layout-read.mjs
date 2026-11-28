// Sole foreign-storage capability: three fixed, read-only BOTS keys (section list, bot meta v2, legacy bot meta).
export function readBotsSections(){
 try{return JSON.parse(globalThis.localStorage.getItem('hermes.plugin.hermes-bots.bot-sections-v1'));}catch{return [];}
}
// SPEC-V3: BOTS' own bot metadata (membership, pins, hidden, titles). Parsed values only; shape checks in roster.mjs.
export function readBotsMeta(){
 let v2=null,v1=null;
 try{v2=JSON.parse(globalThis.localStorage.getItem('hermes.plugin.hermes-bots.bot-meta-v2'));}catch{v2=null;}
 try{v1=JSON.parse(globalThis.localStorage.getItem('hermes.plugin.hermes-bots.bot-meta'));}catch{v1=null;}
 return {v2,v1};
}
