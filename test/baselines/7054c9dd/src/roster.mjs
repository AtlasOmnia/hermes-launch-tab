import {scopeKey,validScope} from './quick-core.mjs';
import {normalizeSections} from './sections.mjs';

const clean=value=>typeof value==='string'?value.trim():'';
const metaOf=bot=>bot?.ui_meta?.['hermes-bots']??{};
const unassigned='section:unassigned';
const numeric=value=>Number.isFinite(Number(value))?Number(value):0;
const activity=bot=>Math.max(numeric(metaOf(bot).created),numeric(bot.last_session?.last_active)*1000,numeric(bot.canonical_session?.last_active)*1000);
function displayName(bot){
 const title=clean(metaOf(bot).title),display=clean(bot.display_name);
 if(title||display)return title||display;
 if(bot.name.toLowerCase()==='default')return 'Hermes';
 return bot.name.replace(/[-_]+/g,' ').trim().replace(/\b\w/g,ch=>ch.toUpperCase());
}

// Read-only projection of gateway metadata, never the BOTS plugin's local cache.
export function buildRoster(profilesListReply,routes,windowScope,storedSections=[]){
 const empty={rows:[],sections:[],hiddenCount:0};
 if(!validScope(windowScope)||!Array.isArray(profilesListReply?.profiles))return empty;
 const connectionId=windowScope.connectionId,seen=new Set(),source=[];
 const routeKeys=new Set((Array.isArray(routes)?routes:[]).filter(r=>r?.connectionId===connectionId).map(r=>scopeKey(r.connectionId,r.profile??r.targetProfile)));
 let hiddenCount=0;
 for(const bot of profilesListReply.profiles){
  if(!clean(bot?.name)||bot.remoteSource||(bot.connectionId!=null&&bot.connectionId!==connectionId)||seen.has(bot.name))continue;
  seen.add(bot.name);
  if(metaOf(bot).hidden)hiddenCount++;
  source.push(bot);
 }
 // Stable ties retain gateway order, just as sortRosterBots does.
 source.sort((a,b)=>Number(Boolean(metaOf(b).pinned))-Number(Boolean(metaOf(a).pinned))||activity(b)-activity(a));
 const folders=new Map(normalizeSections(storedSections).map(s=>[s.id,s.name]));
 for(const bot of source){
  const meta=metaOf(bot),id=clean(meta.sectionId),name=clean(meta.sectionName);
  if(id&&id!=='unassigned'&&name&&!folders.has(id))folders.set(id,name);
 }
 const rows=source.map(bot=>{
  const key=scopeKey(connectionId,bot.name),id=clean(metaOf(bot).sectionId);
  return {key,scope:{connectionId,profile:bot.name},name:displayName(bot),hasAvatar:bot.has_avatar===true,hidden:Boolean(metaOf(bot).hidden),sectionKey:folders.has(id)?`section:${id}`:unassigned,hasRoute:routeKeys.has(key),isWindowProfile:bot.name===windowScope.profile};
 });
 const sections=[...folders].map(([id,name])=>({key:`section:${id}`,name,rowKeys:[]}));
 if(rows.some(row=>row.sectionKey===unassigned))sections.push({key:unassigned,name:'Unassigned',rowKeys:[]});
 const byKey=new Map(sections.map(s=>[s.key,s]));
 for(const row of rows)if(!row.hidden)byKey.get(row.sectionKey).rowKeys.push(row.key);
 return {rows:rows.filter(r=>!r.hidden),hiddenRows:rows.filter(r=>r.hidden),sections:sections.filter(s=>s.rowKeys.length),folderIds:[...folders.keys()].map(id=>`section:${id}`),hiddenCount};
}
