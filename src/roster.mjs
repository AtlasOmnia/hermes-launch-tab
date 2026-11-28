import {scopeKey,validScope} from './quick-core.mjs';
import {normalizeSections} from './sections.mjs';

const clean=value=>typeof value==='string'?value.trim():'';
const record=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const metaOf=bot=>record(bot?.ui_meta?.['hermes-bots'])?bot.ui_meta['hermes-bots']:{};
const unassigned='section:unassigned';
const numeric=value=>Number.isFinite(Number(value))?Number(value):0;
const titleCase=name=>name.replace(/[-_]+/g,' ').trim().replace(/\b\w/g,ch=>ch.toUpperCase());
// SPEC-V3: BOTS' own local bot meta wins, like core botRosterMeta. The v2 snapshot is keyed by route
// (`connectionId::profile`: the source-scoped rows BOTS draws once migrated), the legacy v1 snapshot by bare name.
// Anything else (absent, malformed) falls back to profiles.list ui_meta alone, as 7054c9dd did.
function localMeta(raw){if(record(raw?.v2))return {map:raw.v2,scoped:true};if(record(raw?.v1))return {map:raw.v1,scoped:false};return null;}
// Core aliasRouteIndex: a configured alias route (profile !== targetProfile) claims the backend row
// connectionId::targetProfile; two aliases claiming one row claim nothing (fail closed).
function aliasIndex(routes){
 const index=new Map();
 for(const route of Array.isArray(routes)?routes:[]){
  const c=clean(route?.connectionId),p=clean(route?.profile),t=clean(route?.targetProfile);
  if(!c||!p||!t||p===t)continue;
  const at=c+'::'+t;index.set(at,index.has(at)?null:{name:p,keys:[c+'::'+p,p]});
 }
 return index;
}
// One bot's effective meta: fields BOTS stored locally override profiles.list ui_meta (the profile.yaml mirror can
// lag or miss them); ui_meta fills fields the local record lacks.
function resolve(bot,local,aliases,connectionId){
 const ui=metaOf(bot),claim=aliases.get(connectionId+'::'+bot.name),alias=claim&&claim.name!==bot.name?claim:null;
 const own=local?local.map[local.scoped?connectionId+'::'+bot.name:bot.name]:undefined;
 const lent=alias&&local?alias.keys.map(k=>local.map[k]).find(record):undefined;
 const mine=record(own)?own:record(lent)?lent:null;
 return {meta:{...ui,...mine},ui,mine,alias};
}
// Core displayName order: the local title, the backend's own title (not for a row an alias claims), display_name,
// the alias name, Hermes for default, then the profile name.
function displayName(bot,{ui,mine,alias}){
 const title=clean(mine?.title)||(alias?'':clean(ui.title)),display=clean(bot.display_name);
 if(title||display)return title||display;
 if(alias)return titleCase(alias.name);
 if(bot.name.toLowerCase()==='default')return 'Hermes';
 return titleCase(bot.name);
}

// Read-only projection of gateway metadata plus BOTS' local bot meta (read-only); never writes either.
export function buildRoster(profilesListReply,routes,windowScope,storedSections=[],botsMeta=null){
 const empty={rows:[],sections:[],hiddenCount:0};
 if(!validScope(windowScope)||!Array.isArray(profilesListReply?.profiles))return empty;
 const connectionId=windowScope.connectionId,seen=new Set(),source=[],resolved=new Map(),local=localMeta(botsMeta),aliases=aliasIndex(routes);
 const routeKeys=new Set((Array.isArray(routes)?routes:[]).filter(r=>r?.connectionId===connectionId).map(r=>scopeKey(r.connectionId,r.profile??r.targetProfile)));
 const metaFor=bot=>resolved.get(bot).meta;
 let hiddenCount=0;
 for(const bot of profilesListReply.profiles){
  if(!clean(bot?.name)||bot.remoteSource||(bot.connectionId!=null&&bot.connectionId!==connectionId)||seen.has(bot.name))continue;
  seen.add(bot.name);resolved.set(bot,resolve(bot,local,aliases,connectionId));
  if(metaFor(bot).hidden)hiddenCount++;
  source.push(bot);
 }
 const activity=bot=>Math.max(numeric(metaFor(bot).created)||numeric(metaOf(bot).created),numeric(bot.last_session?.last_active)*1000,numeric(bot.canonical_session?.last_active)*1000);
 // Stable ties retain gateway order, just as sortRosterBots does.
 source.sort((a,b)=>Number(Boolean(metaFor(b).pinned))-Number(Boolean(metaFor(a).pinned))||activity(b)-activity(a));
 const folders=new Map(normalizeSections(storedSections).map(s=>[s.id,s.name]));
 for(const bot of source){
  const meta=metaFor(bot),id=clean(meta.sectionId),name=clean(meta.sectionName);
  if(id&&id!=='unassigned'&&name&&!folders.has(id))folders.set(id,name);
 }
 const rows=source.map(bot=>{
  const key=scopeKey(connectionId,bot.name),id=clean(metaFor(bot).sectionId);
  return {key,scope:{connectionId,profile:bot.name},name:displayName(bot,resolved.get(bot)),hasAvatar:bot.has_avatar===true,hidden:Boolean(metaFor(bot).hidden),sectionKey:folders.has(id)?`section:${id}`:unassigned,hasRoute:routeKeys.has(key),isWindowProfile:bot.name===windowScope.profile};
 });
 const sections=[...folders].map(([id,name])=>({key:`section:${id}`,name,rowKeys:[]}));
 if(rows.some(row=>row.sectionKey===unassigned))sections.push({key:unassigned,name:'Unassigned',rowKeys:[]});
 const byKey=new Map(sections.map(s=>[s.key,s]));
 for(const row of rows)if(!row.hidden)byKey.get(row.sectionKey).rowKeys.push(row.key);
 // folderNames: every BOTS folder, including ones with no BOTS member here (a LAUNCH-filed bot can still show there).
 return {rows:rows.filter(r=>!r.hidden),hiddenRows:rows.filter(r=>r.hidden),sections:sections.filter(s=>s.rowKeys.length),folderIds:[...folders.keys()].map(id=>`section:${id}`),folderNames:Object.fromEntries([...folders].map(([id,name])=>[`section:${id}`,name])),hiddenCount};
}
