// Sole foreign-storage capability: one read-only BOTS section-list key.
export function readBotsSections(){
 try{return JSON.parse(globalThis.localStorage.getItem('hermes.plugin.hermes-bots.bot-sections-v1'));}catch{return [];}
}
