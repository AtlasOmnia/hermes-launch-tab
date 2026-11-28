export const LAYOUT_KEY='quick-layout.v1';
export const HIDDEN_KEY='quick:hidden';
const loose='section:unassigned',CAP=10000;
const list=value=>Array.isArray(value)?[...new Set(value.filter(x=>typeof x==='string'&&x.trim()&&x.length<=512))].slice(0,CAP):[];
const entries=value=>value&&typeof value==='object'&&!Array.isArray(value)?Object.entries(value).slice(0,CAP):[];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function normalizeSections(value){
 const out=[],seen=new Set();
 for(const row of Array.isArray(value)?value:[]){
  const id=typeof row?.id==='string'?row.id.trim():'',name=typeof row?.name==='string'?row.name.trim():'';
  if(!id||id==='unassigned'||!name||seen.has(id))continue;
  seen.add(id);out.push({id,name});
 }
 return out;
}
// Earlier candidates' placement (89a5b523; bc7d98e3 when the document carries its knownFolders list). Used only to take
// the first snapshot of a connection+folder from such a document, so nothing jumps on upgrade (SPEC-ORDER-V2 rule 8).
function ordered(defaults,saved){
 const valid=new Set(defaults),queue=list(saved).filter(id=>valid.has(id)),known=new Set(queue);let next=0;
 return defaults.map(id=>known.has(id)?queue[next++]:id);
}
const byName=(a,b)=>a<b?-1:a>b?1:0;
function placed(defaults,positions,r10){
 const fixed=entries(positions).filter(([id])=>defaults.includes(id)),known=new Set(fixed.map(([id])=>id)),slots=Array(defaults.length);
 const sorted=fixed.map(([id,at])=>({id,at})).sort((a,b)=>a.at-b.at||(r10?defaults.indexOf(a.id)-defaults.indexOf(b.id):byName(a.id,b.id)));
 let previous=-1;
 sorted.forEach(({id,at},index)=>{const slot=Math.max(previous+1,Math.min(at,slots.length-(sorted.length-index)));slots[slot]=id;previous=slot;});
 const rest=defaults.filter(id=>!known.has(id));let next=0;
 return Array.from(slots,id=>id===undefined?rest[next++]:id);
}
function withNew(defaults,positions,known,r10){
 if(!Array.isArray(known))return placed(defaults,positions,r10);
 if(r10){const seen=new Set(known);return [...defaults.filter(id=>!seen.has(id)),...placed(defaults.filter(id=>seen.has(id)),positions,r10)];}
 const seen=new Set([...known,...Object.keys(positions??{})]);let lead=0;
 while(lead<defaults.length&&!seen.has(defaults[lead]))lead++;
 return [...defaults.slice(0,lead),...placed(defaults.slice(lead),positions,r10)];
}
// SPEC-ORDER-V2 rule 5: each new folder (isNew) goes where it keeps BOTS' order (bots) with every folder listed
// already (right after the last one BOTS puts before it); if no such place exists it goes on top (several such folders
// stay in BOTS order there). Used by first sight and, since REVIEW19 N2, by Undo.
function placeFolders(folders,bots,isNew){
 let top=0;
 bots.forEach((id,i)=>{if(folders.includes(id)||!isNew(id))return;const at=k=>folders.indexOf(k),above=Math.max(-1,...bots.slice(0,i).map(at)),below=Math.min(folders.length,...bots.slice(i+1).map(at).filter(n=>n>=0));folders.splice(above<below?above+1:top++,0,id);});
 return folders;
}
const legacyOf=v=>({folders:v.folders,bots:v.bots,positions:v.positions,known:v.known,folderPositions:v.folderPositions,...(v.knownFolders?{knownFolders:v.knownFolders}:{})});
const noLegacy={folders:[],bots:{},positions:{},known:{},folderPositions:{}};
// Earlier candidates' fields are read-only (capped on read) and never grow, so the cap counts the identity lists.
// SPEC-V3: membership overrides count too (one per connection+bot).
const count=v=>Object.values(v.order).reduce((n,c)=>n+Object.values(c).reduce((m,ids)=>m+ids.length,0),0)+Object.values(v.folderOrder).reduce((n,ids)=>n+ids.length,0)+Object.values(v.overrides??{}).reduce((n,c)=>n+Object.keys(c).length,0);
const overCapacity=value=>count(value)>CAP||value.collapsed.length>CAP;
// An earlier candidate's order of the shown ids, with ids it listed that are absent now slotted in after their
// predecessor in its order (so they come back where they were).
function legacyOrder(shown,absent,place){
 const out=place(shown);if(!absent.length)return out;
 const wide=place([...shown,...absent]);
 wide.forEach((id,i)=>{if(out.includes(id))return;let at=0;for(let j=i-1;j>=0;j--){const p=out.indexOf(wide[j]);if(p>=0){at=p+1;break;}}out.splice(at,0,id);});
 return out;
}
// A move as data: id goes right after prev (or first) in one list of one connection; replayable over fresh storage.
function applyMove(doc,op){
 const list=op.kind==='folder'?doc.folderOrder[op.at]:doc.order[op.at]?.[op.section];if(!list?.includes(op.id))return null;
 const rest=list.filter(x=>x!==op.id);rest.splice(op.prev===null?0:rest.indexOf(op.prev)+1,0,op.id);
 if(same(rest,list))return null;
 return op.kind==='folder'?{...doc,folderOrder:{...doc.folderOrder,[op.at]:rest}}:{...doc,order:{...doc.order,[op.at]:{...doc.order[op.at],[op.section]:rest}}};
}
// SPEC-V3: a LAUNCH-only cross-folder move as data. The bot goes right after prev (or first) in the target folder's list
// and leaves every other folder list (Hidden keeps its own); its override records the BOTS folder it had then (home).
// Moving it back to that folder clears the override. Replayable over fresh storage like applyMove.
function applyAcross(doc,op){
 const mine={...(doc.order[op.at]??{})};
 for(const [k,ids] of Object.entries(mine))if(k!==HIDDEN_KEY&&k!==op.to&&ids.includes(op.id))mine[k]=ids.filter(x=>x!==op.id);
 const rest=(mine[op.to]??[]).filter(x=>x!==op.id);rest.splice(op.prev===null?0:rest.indexOf(op.prev)+1,0,op.id);mine[op.to]=rest;
 const own={...(doc.overrides?.[op.at]??{})};if(op.to===op.home)delete own[op.id];else own[op.id]={to:op.to,from:op.home};
 const next=withOverrides({...doc,order:{...doc.order,[op.at]:mine}},op.at,own);
 return same(next,doc)?null:next;
}
// The document with one connection's overrides replaced (absent when empty, so documents without any keep their shape).
function withOverrides(doc,at,own){
 const overrides={...(doc.overrides??{})};if(own&&Object.keys(own).length)overrides[at]=own;else delete overrides[at];
 const out={...doc,overrides};if(!Object.keys(overrides).length)delete out.overrides;return out;
}
const keysOf=(...maps)=>[...new Set(maps.flatMap(m=>Object.keys(m??{})))];
function normalize(raw){
 const empty={version:1,order:{},folderOrder:{},...noLegacy,collapsed:[HIDDEN_KEY]};
 if(raw?.version!==1)return empty;
 let budget=CAP;
 const bots=Object.fromEntries(entries(raw.bots).map(([id,ids])=>{const kept=list(ids).slice(0,budget);budget-=kept.length;return [id,kept];}));
 budget=CAP;
 const positions=Object.fromEntries(entries(raw.positions).map(([id,value])=>{const kept=entries(value).filter(([name,at])=>name&&name.length<=512&&Number.isInteger(at)&&at>=0&&at<CAP).slice(0,budget);budget-=kept.length;return [id,Object.fromEntries(kept)];}));
 budget=CAP;
 const order=Object.fromEntries(entries(raw.order).filter(([c,v])=>c.length<=512&&entries(v).length).map(([c,v])=>[c,Object.fromEntries(entries(v).filter(([k,ids])=>k.length<=512&&Array.isArray(ids)).map(([k,ids])=>{const kept=list(ids).slice(0,budget);budget-=kept.length;return [k,kept];}))]));
 const folderOrder=Object.fromEntries(entries(raw.folderOrder).filter(([c,ids])=>c.length<=512&&Array.isArray(ids)).map(([c,ids])=>[c,list(ids)]));
 const out={...empty,order,folderOrder,folders:list(raw.folders),bots,positions,known:Object.fromEntries(entries(raw.known).filter(([,names])=>Array.isArray(names)).map(([id,names])=>[id,list(names)])),folderPositions:Object.fromEntries(entries(raw.folderPositions).filter(([,at])=>Number.isInteger(at)&&at>=0&&at<CAP)),collapsed:Array.isArray(raw.collapsed)?list(raw.collapsed):empty.collapsed};
 if(Array.isArray(raw.knownFolders))out.knownFolders=list(raw.knownFolders);
 // SPEC-V3 overrides: {[connection]:{[profile]:{to,from}}}, folder keys only, never into or out of Hidden.
 budget=CAP;
 const key=k=>typeof k==='string'&&k.startsWith('section:')&&k.length<=512;
 const overrides=Object.fromEntries(entries(raw.overrides).filter(([c])=>c.length<=512).map(([c,v])=>{const kept=entries(v).filter(([p,o])=>p.trim()&&p.length<=512&&key(o?.to)&&key(o?.from)&&o.to!==o.from).slice(0,budget);budget-=kept.length;return [c,Object.fromEntries(kept.map(([p,o])=>[p,{to:o.to,from:o.from}]))];}).filter(([,v])=>Object.keys(v).length));
 if(Object.keys(overrides).length)out.overrides=overrides;
 return out;
}
// Order model (SPEC-ORDER-V2): one ordered identity list per connection+folder (profile names; Unassigned and Hidden
// included) and one per connection for folders. Shown = list filtered to present bots; ids not yet listed are put on top
// in BOTS order; absent ids keep their place in the list. Only a drag, Alt+Up/Down or Reset rewrites a list.
export function createQuickLayout({storage,onChange=()=>{}}){
 const read=()=>normalize(storage.get(LAYOUT_KEY,null));
 let state;try{state=read();}catch{state=normalize(null);}
 let sections=[],base=[],folderNames={},rowByKey=new Map(),conn=null,folderIds=[],loaded=false,drag=null,drop=null,refusal=null,message='',announcement='',dirty=false,undoState=null,refused=false,replaying=false;
 // While writes fail, this window's actions are kept and re-run over fresh storage at the next action.
 let pending=[];
 const tried=new Set();
 // REVIEW16 D1: per connection, the bots of the last loaded list this window received, and the filings of bots that list
 // no longer had (bot -> the filing as stored when that list arrived). Only those are removed (C5), so a window holding an
 // older list never removes a filing made later, e.g. of a bot created after its list.
 const lastList=Object.create(null),doomed=Object.create(null);
 // REVIEW18 F4: per connection, the last BOTS list shape (folder membership) seen and how often it changed.
 const lastShape=Object.create(null),arrived=Object.create(null);
 const emit=()=>onChange();
 const folderKeys=()=>sections.filter(s=>s.key!==loose&&s.key!==HIDDEN_KEY).map(s=>s.key);
 const profile=key=>rowByKey.get(key)?.scope.profile;
 const owner=key=>sections.find(s=>s.rowKeys.includes(key));
 // SPEC-V3: only BOTS folders (with a name) and Unassigned are cross-folder targets; Hidden never is, nor a source.
 const target=key=>key===loose||folderIds.includes(key)&&Boolean(folderNames[key]);
 const crossable=(from,to)=>Boolean(from&&to)&&from!==HIDDEN_KEY&&to!==HIDDEN_KEY&&target(to);
 // BOTS wins: an override is dropped once BOTS files the bot elsewhere than when the override was made. Only bots
 // shown in a folder are judged (a hidden or absent bot keeps its override), and nothing is judged while BOTS'
 // folder list is unreadable (everyone then shows in Unassigned).
 function prune(value){
  const mine=conn?value.overrides?.[conn]:null;if(!mine||!folderIds.length)return value;
  const kept={...mine};let cut=false;
  for(const s of base)if(s.key!==HIDDEN_KEY)for(const k of s.rowKeys){const p=profile(k);if(kept[p]&&kept[p].from!==s.key){delete kept[p];cut=true;}}
  // REVIEW15 C5: a bot a newly arrived BOTS list no longer has (not even under Hidden) was deleted: its filing goes too,
  // but only the filing that was stored when that list arrived (REVIEW16 D1).
  for(const [p,o] of doomed[conn]??[])if(same(kept[p],o)){delete kept[p];cut=true;}
  return cut?withOverrides(value,conn,kept):value;
 }
 // BOTS membership with this connection's overrides applied: the bot leaves its BOTS folder for the override's folder.
 function effective(value){
  const mine=conn?value.overrides?.[conn]:null;if(!mine)return base;
  const out=base.map(s=>({...s,rowKeys:[...s.rowKeys]})),rank=[...folderIds,loose,HIDDEN_KEY];
  for(const s of base){
   if(s.key===HIDDEN_KEY)continue;
   for(const k of s.rowKeys){
    const o=mine[profile(k)];if(!o||o.from!==s.key||!target(o.to))continue;
    const from=out.find(x=>x.key===s.key);from.rowKeys=from.rowKeys.filter(x=>x!==k);
    let to=out.find(x=>x.key===o.to);
    if(!to){to={key:o.to,name:o.to===loose?'Unassigned':folderNames[o.to],rowKeys:[]};const at=out.findIndex(x=>rank.indexOf(x.key)>rank.indexOf(o.to));out.splice(at<0?out.length:at,0,to);}
    to.rowKeys.push(k);
   }
  }
  // REVIEW15 C1: a folder (or Unassigned) BOTS shows with members stays shown when LAUNCH filed all of them elsewhere,
  // so they can be dragged back (the pane draws it as an empty drop target).
  return out.filter(s=>s.rowKeys.length||s.key===HIDDEN_KEY||base.some(b=>b.key===s.key&&b.rowKeys.length));
 }
 // The document with this connection's first-sight entries added, or null when nothing is missing.
 function complete(value){
  if(!conn)return null;
  const pruned=prune(value);let changed=!value.order[conn]||pruned!==value;value=pruned;const defaults=effective(value);
  const r10=Array.isArray(value.knownFolders),mine=value.order[conn]??{},next={...mine},listed=new Set(folderIds),here=new Set([...rowByKey.values()].map(r=>r.scope?.profile));
  for(const section of defaults){
   const names=section.rowKeys.map(profile).filter(Boolean),saved=mine[section.key],key=section.key;
   const base=next[key]??legacyOrder(names,[...new Set([...(value.bots[key]??[]),...Object.keys(value.positions[key]??{})])].filter(n=>!here.has(n)),ids=>withNew(ordered(ids,value.bots[key]),value.positions[key],value.known[key],r10));
   const have=new Set(base),fresh=names.filter(n=>!have.has(n));
   if(saved&&!fresh.length)continue;
   next[section.key]=[...fresh,...base];changed=true;
   if(section.key===HIDDEN_KEY)continue;
   // Rule 6: a bot BOTS moved here forgets its slot in the folder it left (only folders BOTS still lists, so a failed
   // BOTS folder read, which shows everyone in Unassigned, forgets nothing). Hidden keeps its own list.
   const before=new Set(saved??[]);
   for(const name of names)if(!before.has(name))for(const [other,ids] of Object.entries(next))if(other!==section.key&&other!==HIDDEN_KEY&&(other===loose||listed.has(other))&&ids.includes(name))next[other]=ids.filter(n=>n!==name);
  }
  const named=defaults.filter(s=>s.key!==loose&&s.key!==HIDDEN_KEY).map(s=>s.key),bots=[...folderIds,...named.filter(k=>!listed.has(k))],savedFolders=value.folderOrder[conn];
  const folders=savedFolders?[...savedFolders]:legacyOrder(named,[...new Set([...value.folders,...Object.keys(value.folderPositions)])].filter(k=>!named.includes(k)),ids=>placed(ordered(ids,value.folders),value.folderPositions,r10));
  // Rule 5 (placeFolders): a folder not listed yet goes to its BOTS place among the listed folders, else on top.
  placeFolders(folders,bots,id=>named.includes(id));
  if(!same(folders,savedFolders))changed=true;
  return changed?{...value,order:{...value.order,[conn]:next},folderOrder:{...value.folderOrder,[conn]:folders}}:null;
 }
 function derive(value){
  const full=complete(value)??value,defaults=effective(full),mine=full.order[conn]??{},saved=full.folderOrder[conn]??[];
  const named=defaults.filter(s=>s.key!==loose&&s.key!==HIDDEN_KEY).map(s=>s.key),shown=new Set(named),byKey=new Map(defaults.map(s=>[s.key,s]));
  const ids=[...saved.filter(k=>shown.has(k)),...named.filter(k=>!saved.includes(k)),...defaults.filter(s=>s.key===loose||s.key===HIDDEN_KEY).map(s=>s.key)];
  return ids.map(id=>{const section=byKey.get(id),byName=new Map(section.rowKeys.map(k=>[profile(k),k])),order=mine[id]??[],have=new Set(order);return {...section,rowKeys:[...section.rowKeys.filter(k=>!have.has(profile(k))),...order.filter(n=>byName.has(n)).map(n=>byName.get(n))],collapsed:full.collapsed.includes(id)};});
 }
 function commit(change){
  // No await between read, intent-only merge, write and readback (same boundary as pointers).
  let latest;refused=false;
  try{latest=read();if(dirty){replaying=true;try{latest=pending.reduce((doc,redo)=>normalize(redo(doc)??doc),latest);}finally{replaying=false;}}}catch{latest=state;}
  const next=change(latest);if(!next)return false;
  if(overCapacity(next)){message='Launch layout capacity limit reached — reset order to free space; move not saved.';refused=true;return false;}
  state=normalize(next);
  try{
   storage.set(LAYOUT_KEY,state);
   if(JSON.stringify(read())!==JSON.stringify(state))throw Error('Layout readback differs');
   dirty=false;pending=[];message='';
   // REVIEW16 D1: a removal that is saved is done; a later identical filing (the bot recreated) is a new one.
   for(const c in doomed)doomed[c]=doomed[c].filter(([p,o])=>same(state.overrides?.[c]?.[p],o));
  }catch{pending.push(change.redo??change);dirty=true;message='Launch layout not saved — available in this window only.';}
  return true;
 }
 function project(roster){
  const all=[...roster.rows,...(roster.hiddenRows??[])];
  rowByKey=new Map(all.map(row=>[row.key,row]));
  base=roster.sections.map(s=>({...s,rowKeys:[...s.rowKeys]}));
  folderNames={...Object.fromEntries(roster.sections.map(s=>[s.key,s.name])),...(roster.folderNames&&typeof roster.folderNames==='object'?roster.folderNames:{})};
  if(roster.hiddenCount)base.push({key:HIDDEN_KEY,name:'Hidden',rowKeys:(roster.hiddenRows??[]).map(r=>r.key)});
  conn=typeof roster.connectionId==='string'&&roster.connectionId?roster.connectionId:all[0]?.scope?.connectionId??null;
  folderIds=(Array.isArray(roster.folderIds)?roster.folderIds:roster.sections.map(s=>s.key)).filter(k=>typeof k==='string'&&k!==loose&&k!==HIDDEN_KEY);
  loaded=(roster.status===undefined||roster.status==='ready')&&all.length>0;
  if(!drag&&!dirty){try{state=read();}catch{/* Keep last known preferences. */}}
  if(loaded&&conn){
   const shape=JSON.stringify(base.map(s=>[s.key,s.rowKeys]));if(lastShape[conn]!==shape){lastShape[conn]=shape;arrived[conn]=(arrived[conn]??0)+1;}
   const here=new Set(all.map(r=>r.scope?.profile)),prev=lastList[conn],mine=state.overrides?.[conn]??{};
   // A list this window has not had before was fetched now, so it is at least as new as every filing stored now.
   if(!prev||prev.size!==here.size||[...here].some(p=>!prev.has(p))){lastList[conn]=here;doomed[conn]=Object.entries(mine).filter(([p])=>!here.has(p));}
  }
  // First sight (a folder or bot not listed yet) is written once per new entry, from a loaded, non-empty list only; never
  // while loading, after a failed list, during a drag (except one that followed its bot, REVIEW16 D2), or when BOTS' folder list could not be read. Otherwise read-only.
  const ready=loaded,degraded=!folderIds.length&&Boolean(state.folderOrder[conn]?.length);
  // REVIEW16 D2: once a refresh has moved the dragged bot (BOTS moved it; possibly first shown while loading), a ready
  // list writes, or queues while storage fails, its first sight during the drag, so the drop that follows replays over a
  // document that already has the bot in its new folder.
  let follow=Boolean(drag?.followed);if(drag&&!follow&&ready&&conn){sections=derive(state);const current=resolve(drag.kind,drag.id);follow=Boolean(current&&current.section!==drag.section);}
  if(ready&&conn&&(!drag||follow)&&!degraded){
   // REVIEW18 F4: the mark includes the arrival count of BOTS lists, so a snapshot is tried again when BOTS changed the
   // list again (BOTS overruling a filing made again since); a window re-rendering the same list (a stale window, or one
   // whose storage fails) still tries it once.
   const next=complete(state),mark=next&&JSON.stringify([conn,arrived[conn],next.order[conn],next.folderOrder[conn],next.overrides?.[conn]]);
   if(next&&(!tried.has(mark)||!state.order[conn])){
    tried.add(mark);
    // Lists another window saved first win (U1). After failed writes the replay restores this snapshot as data.
    const at=conn,lists=next.order[at],folders=next.folderOrder[at];
    // REVIEW14 B1 (needed once BOTS membership changes while unsaved): names this snapshot removed (rule 6) stay
    // removed when it is merged with the stored lists, so a forgotten slot does not come back.
    const forgot=Object.fromEntries(Object.entries(state.order[at]??{}).map(([k,ids])=>[k,new Set(ids.filter(n=>!(lists[k]??[]).includes(n)))]));
    // SPEC-V3: likewise overrides this snapshot dropped (BOTS won) stay dropped when an older replay re-adds them.
    const dropped=Object.entries(state.overrides?.[at]??{}).filter(([p,o])=>!same(next.overrides?.[at]?.[p],o));
    const seed=latest=>complete(latest);
    // Per list: ids another window saved keep that order; ids only this snapshot has stay on top (A2).
    seed.redo=latest=>{const merged={...lists};for(const [k,stored] of Object.entries(latest.order[at]??{})){const ids=forgot[k]?.size?stored.filter(n=>!forgot[k].has(n)):stored,have=new Set(ids);merged[k]=[...(lists[k]??[]).filter(n=>!have.has(n)),...ids];}const saved=latest.folderOrder[at],order=saved?[...saved]:folders;if(saved)folders.forEach((id,i)=>{if(order.includes(id))return;let to=0;for(let j=i-1;j>=0;j--){const p=order.indexOf(folders[j]);if(p>=0){to=p+1;break;}}order.splice(to,0,id);});const own={...(latest.overrides?.[at]??{})};for(const [p,o] of dropped)if(same(own[p],o))delete own[p];const filled=withOverrides({...latest,order:{...latest.order,[at]:merged},folderOrder:{...latest.folderOrder,[at]:order}},at,own);return same(filled,latest)?null:filled;};
    if(!commit(seed)&&refused)message='Launch layout capacity limit reached — reset order to free space; new order not saved.';
   }
  }
  sections=derive(state);
  // REVIEW19 N2 (B): the bots this window sees leave a folder after a Reset (BOTS moved them out, or deleted them: no
  // longer shown there and no longer in its stored list; a hidden bot keeps its slot, so it has not left), per folder the
  // Reset listed. If such a bot is back on top at Undo it counts as an arrival, not as a newer order. Not while BOTS'
  // folder list is unreadable (everyone then shows in Unassigned) or no list is loaded.
  if(undoState?.at===conn&&loaded&&folderIds.length){
   // REVIEW19 N2 (A): the folder order as it stood when a folder the Reset did not list first showed (its first-sight
   // place). At Undo a folder order still equal to it has changed only by arrivals.
   const fo=state.folderOrder?.[conn],wroteF=undoState.wrote.folderOrder;
   if(fo&&wroteF&&fo.some(f=>!wroteF.includes(f)&&!(undoState.sight??[]).includes(f)))undoState.sight=fo;
   const gone=undoState.gone??={};
   for(const [k,ids] of Object.entries(undoState.wrote.order??{})){
    if(k===HIDDEN_KEY)continue;const shown=new Set((base.find(x=>x.key===k)?.rowKeys??[]).map(profile)),slots=state.order?.[conn]?.[k]??[];
    for(const n of ids)if(!shown.has(n)&&!slots.includes(n)&&!(gone[k]??[]).includes(n))gone[k]=[...(gone[k]??[]),n];
   }
  }
  // REVIEW15 X6: a re-render during a drag (a refresh) keeps the drag while its bot or folder is still shown; if BOTS moved
  // the bot meanwhile the drag follows it to its new section (the pending target is re-validated on the next hover).
  if(drag){const current=resolve(drag.kind,drag.id);if(!current){drag=null;drop=null;refusal=null;}else if(current.section!==drag.section){drag={...current,followed:true};drop=null;refusal=null;}}
  return sections;
 }
 // While a bot is dragged, every shown header (Unassigned and Hidden too) is a possible drop target.
 function resolve(kind,id){return kind==='folder'?(folderKeys().includes(id)||drag?.kind==='bot'&&sections.some(s=>s.key===id)?{kind,id,section:id}:null):kind==='bot'&&profile(id)?{kind,id,section:owner(id)?.key}:null;}
 const allowed=to=>{
  if(!drag||!to)return false;
  if(drag.kind==='folder')return to.kind==='folder';
  if(to.kind==='bot')return to.section===drag.section||crossable(drag.section,to.section);
  return to.section!==drag.section&&crossable(drag.section,to.section);
 };
 function guidance(kind,id){
  if(drag?.kind!=='bot')return {kind,id,text:'Drop folders on named folder headers; Unassigned and Hidden stay last.'};
  if(kind==='folder'&&id===drag.section)return {kind,id,text:'Drop on a bot row in this folder to choose a position.'};
  const into=kind==='folder'?id:owner(id)?.key;
  // Spec: the refusal is shown only for Hidden (hide/unhide stays a BOTS action).
  return drag.section===HIDDEN_KEY||into===HIDDEN_KEY?{kind,id,text:'Launch cannot move bots into or out of Hidden — hide and unhide bots in BOTS.'}:null;
 }
 // SPEC-V3: a bot dropped on another folder's row (at that position) or header (on top) is filed there in LAUNCH only.
 function across(from,to,after){
  let result=null;
  const change=latest=>{
   if(!conn)return null;
   const full=complete(latest)??latest;sections=derive(full);
   const source=resolve('bot',from),into=to.kind==='bot'?resolve('bot',to.id)?.section:to.id,row=rowByKey.get(from);
   if(!source||!row||source.section===into||!crossable(source.section,into))return null;
   const dest=sections.find(s=>s.key===into),ids=dest?[...dest.rowKeys]:[];
   let at=0;if(to.kind==='bot'){at=ids.indexOf(to.id);if(at<0)return null;if(after)at++;}
   const home=base.find(s=>s.key!==HIDDEN_KEY&&s.rowKeys.includes(from))?.key;if(!home)return null;
   const op={at:conn,id:profile(from),to:into,home,prev:at?profile(ids[at-1]):null};
   result={name:row.name,folder:dest?.name??folderNames[into]??'Unassigned',at,count:ids.length+1};
   change.redo=doc=>applyAcross(doc,op);
   return applyAcross(full,op);
  };
  const changed=commit(change);
  if(changed){undoState=null;announcement=`${result.name} moved to ${result.folder}, position ${result.at+1} of ${result.count}.`;}else if(refused)announcement=message;
  return changed;
 }
 function move(kind,from,to,after){
  let result=null;
  const seen=kind==='folder'?folderKeys():owner(from)?[...owner(from).rowKeys]:null;
  const change=latest=>{
   if(!conn)return null;
   const full=complete(latest)??latest;sections=derive(full);const source=resolve(kind,from),target=resolve(kind,to);
   if(!source||!target||source.kind!==target.kind||source.section!==target.section&&kind==='bot')return null;
   const ids=kind==='folder'?folderKeys():[...owner(from).rowKeys],shown=[...ids];
   if(from===to||!ids.includes(from)||!ids.includes(to))return null;
   ids.splice(ids.indexOf(from),1);ids.splice(ids.indexOf(to)+(after?1:0),0,from);
   // A drop that leaves the shown order as it is changes nothing (not even the place among absent ids).
   // With unsaved changes the merged document can already hold what this window's drop asks for (another window
   // saved it); then the window adopts that document instead of ignoring the drop (A2).
   const adopt=same(ids,shown);if(adopt&&(!dirty||!seen||same(seen,shown)))return null;
   const at=ids.indexOf(from);result={at,count:ids.length,name:kind==='folder'?sections.find(s=>s.key===from).name:rowByKey.get(from).name};
   // The moved id goes right after the row now shown above it (or first), so absent ids in that gap come back below it.
   const id=kind==='folder'?x=>x:profile,op={at:conn,kind,section:source.section,id:id(from),prev:at?id(ids[at-1]):null};
   change.redo=doc=>applyMove(doc,op);
   return adopt?full:applyMove(full,op);
  };
  const changed=commit(change);
  if(changed){undoState=null;announcement=`${result.name} moved to position ${result.at+1} of ${result.count}.`;}else if(refused)announcement=message;
  return changed;
 }
 const transient=()=>JSON.stringify({drag,drop,refusal});
 return {
  project,snapshot:()=>({drag,drop,refusal,message,announcement,canUndo:Boolean(undoState&&undoState.at===conn)}),
  begin(kind,id){drag=resolve(kind,id);drop=null;refusal=null;announcement='';emit();return Boolean(drag);},
  hover(kind,id,after=false){const before=transient(),valid=allowed(resolve(kind,id));drop=valid?{kind,id,after}:null;refusal=valid?null:drag?guidance(kind,id):null;if(before!==transient())emit();return valid;},
  drop(kind,id,after=false){const to=resolve(kind,id),valid=allowed(to),result=valid?(drag.kind==='bot'&&(kind==='folder'||to.section!==drag.section)?across(drag.id,to,after):move(kind,drag.id,id,after)):false;drag=null;drop=null;refusal=null;emit();return result;},
  end(){if(drag||drop||refusal){drag=null;drop=null;refusal=null;emit();}},
  clearClick(){if(drag||drop||refusal){drag=null;drop=null;refusal=null;emit();}},
  consumeClick(){return Boolean(drag);},
  toggle(id){const shown=sections.find(s=>s.key===id);if(drag||!shown)return;undoState=null;commit(latest=>({...latest,collapsed:shown.collapsed?latest.collapsed.filter(k=>k!==id):latest.collapsed.includes(id)?latest.collapsed:[...latest.collapsed,id]}));emit();},
  keyboard(kind,id,delta){if(delta!==-1&&delta!==1)return;const source=resolve(kind,id);if(!source)return;const ids=kind==='folder'?folderKeys():owner(id).rowKeys,target=ids[ids.indexOf(id)+delta];if(target){move(kind,id,target,delta===1);emit();}},
  // Rule 7: Reset = a fresh snapshot of BOTS' current order for the connection being viewed only (A5). Other
  // connections and the earlier candidates' read-only fields are left as they are.
  reset(){drag=null;drop=null;refusal=null;const at=conn;if(!at){emit();return;}
   const without=(map,c)=>{const out={...map};delete out[c];return out;};
   const change=latest=>{
    const cleared=withOverrides({...latest,...noLegacy,order:without(latest.order,at),folderOrder:without(latest.folderOrder,at)},at,null);delete cleared.knownFolders;
    const fresh=complete(cleared),lists=fresh?.order[at]??{},folders=fresh?.folderOrder[at];
    // Capacity escape: when this connection's fresh lists do not fit beside the others, Reset also drops other connections' lists.
    // SPEC-V3: Reset also clears this connection's LAUNCH membership overrides (Undo restores them).
    const put=doc=>{const one=withOverrides({...doc,order:{...doc.order,[at]:lists},folderOrder:folders?{...doc.folderOrder,[at]:folders}:without(doc.folderOrder,at)},at,null);if(!overCapacity(normalize(one)))return one;const escape={...one,order:{[at]:lists},folderOrder:folders?{[at]:folders}:{}};delete escape.overrides;return escape;};
    // Re-run while unsaved: the lists this Reset showed, not a later BOTS snapshot (A2).
    change.redo=doc=>{const again=put(doc);return same(normalize(again),doc)?null:again;};
    const next=put(latest);if(same(normalize(next),latest))return null;
    if(!replaying&&!undoState?.kept)undoState={at,order:latest.order[at]??{},folderOrder:latest.folderOrder[at],overrides:latest.overrides?.[at],wrote:{order:lists,folderOrder:folders},had:lastList[at],shown:Object.fromEntries(sections.map(x=>[x.key,x.rowKeys.map(profile)]))};
    return next;
   };
   const changed=commit(change);if(changed)announcement='Launch order reset to BOTS order. Undo is available.';
   // REVIEW15 C4: a Reset that changes nothing keeps the earlier Reset's Undo (R9 V3), which is then stale.
   // REVIEW17 E5: only a Reset on the Undo's own connection makes it stale.
   else if(!refused&&undoState?.at===conn)undoState.stale=true;
   emit();},
  undo(){if(!undoState||undoState.at!==conn)return;
   // REVIEW18 U-b (Verifier 12 F1): a list that changed since the Reset only by arrivals on top (BOTS filed a new bot or
   // moved one in; first sight puts it on top) and by bots that left is restored: the arrivals stay on top and the rest
   // takes its order from before the Reset. Any other change (the user reordered) keeps the newer order as before.
   // REVIEW19 N2 (B): a bot this window saw leave the folder after the Reset and back on top is an arrival too.
   // REVIEW19 N3: an arrival shown in this folder when the Reset was pressed (LAUNCH had filed it here) goes back to
   // its place in the order from before the Reset; other arrivals (new bots, bots hidden or deleted before the Reset,
   // bots that order lacked) go on top, in their stored order.
   // A bot filed into the folder since the Reset (a user's drag, any window; the Reset cleared this connection's
   // filings, so every filing there now is one) neither counts as returning nor goes back to an old place: it stays
   // where the filing put it.
   const arrivals=(now,wrote,before,gone=[],shown=[],filed=new Set())=>{
    if(!now||!wrote||!before||same(now,wrote))return null;
    const back=gone.filter(n=>now.includes(n)&&!filed.has(n)),added=now.filter(n=>!wrote.includes(n)||back.includes(n));
    if(!same(now.slice(0,added.length),added)||!same(now.filter(n=>!added.includes(n)),wrote.filter(n=>now.includes(n)&&!back.includes(n))))return null;
    const top=now.filter(n=>!before.includes(n)||added.includes(n)&&(!shown.includes(n)||filed.has(n)));
    const out=[...top,...before.filter(n=>now.includes(n)?!top.includes(n):!wrote.includes(n))];out.merged=true;return out;
   };
   // REVIEW19 N2 (A): the folder order, the same way. A folder list that changed since the Reset only by new folders (it
   // is still the order first sight made when they showed, `sight`, less folders BOTS deleted) is restored: the order
   // from before the Reset with each new folder at its rule-v2 place there (placeFolders: BOTS position among the
   // folders listed, else top). Any other change (a folder dragged in another window) keeps the newer order.
   const folderArrivals=(now,wrote,before,sight)=>{
    if(!now||!wrote||!before||!sight||same(now,wrote))return null;
    const added=now.filter(f=>!wrote.includes(f));if(!added.length||!same(now,sight.filter(f=>now.includes(f)))||!same(now.filter(f=>wrote.includes(f)),wrote.filter(f=>now.includes(f))))return null;
    const bots=[...pressedIds,...now.filter(f=>!pressedIds.includes(f))];
    return placeFolders(before.filter(f=>now.includes(f)||!wrote.includes(f)),bots,f=>added.includes(f)&&!before.includes(f));
   };
   const saved=undoState,at=saved.at,pressedIds=[...folderIds];let kept=false;
   // REVIEW15 C4: what each folder shows when the stale Undo is pressed (fixed now, so a re-run while unsaved agrees),
   // REVIEW17 E1: as the Undo will leave it, with the Reset's filings restored, so a filed bot keeps its slot in its
   // LAUNCH folder (dev-critic sketch).
   // REVIEW18 F1-F3 (dev-critic sketch): the window's list is read when Undo is pressed (not at a replay), and the stale
   // filter applies only while the window holds rows and BOTS' folder list is readable.
   const known=lastList[at],had=saved.had,unreadable=!folderIds.length&&Boolean(saved.folderOrder?.length);
   const shownNow=saved.stale&&rowByKey.size&&!unreadable?Object.fromEntries(effective(prune(withOverrides(state,at,state.overrides?.[at]??saved.overrides))).map(s=>[s.key,new Set(s.rowKeys.map(profile))])):null;
   // A list changed since the Reset (by a move here or in another window) keeps the newer order, and Undo says so.
   // REVIEW19 (Verifier 13): "keep their newer order" only where an order from before the Reset was not restored; a list
   // that did not exist then (e.g. a new Unassigned) has nothing to restore.
   const pick=(now,wrote,before)=>{const v=now===undefined||same(now,wrote)||wrote===undefined&&before!==undefined?before??now:now;if(v===now&&now!==undefined&&before!==undefined&&!same(now,before))kept=true;return v;};
   const changed=commit(latest=>{
    kept=false;const mine=latest.order[at]??{},out={},filings=Object.entries(latest.overrides?.[at]??{});
    for(const k of keysOf(saved.order,mine)){let v=arrivals(mine[k],saved.wrote.order[k],saved.order[k],saved.gone?.[k],saved.shown?.[k],new Set(filings.filter(([,o])=>o.to===k).map(([n])=>n)))??pick(mine[k],saved.wrote.order[k],saved.order[k]);
     // REVIEW15 C4: a stale Undo restores the order of the bots shown in that folder now, not the remembered slots of
     // bots that are not (deleted, hidden or moved since; all of them for a folder not shown): those come back on top
     // like any arrival.
     if(shownNow&&(v===saved.order[k]||v.merged)){const ids=shownNow[k]??new Set();v=v.filter(n=>ids.has(n));}
     if(v)out[k]=v;}
    const folders=folderArrivals(latest.folderOrder[at],saved.wrote.folderOrder,saved.folderOrder,saved.sight)??pick(latest.folderOrder[at],saved.wrote.folderOrder,saved.folderOrder),folderOrder={...latest.folderOrder};
    if(folders)folderOrder[at]=folders;else delete folderOrder[at];
    // Overrides made since the Reset are newer and kept (and Undo says so); otherwise the Reset's are restored.
    const now=latest.overrides?.[at];if(now!==undefined&&!same(now,saved.overrides))kept=true;
    // REVIEW17 E3c: a restored filing of a bot the newest list this window had no longer has (deleted in BOTS) stays gone.
    // REVIEW18 F1: only a bot the window listed at the Reset and no longer lists counts as deleted.
    const restored=now??(known&&had&&saved.overrides?Object.fromEntries(Object.entries(saved.overrides).filter(([p])=>known.has(p)||!had.has(p))):saved.overrides);
    return withOverrides({...latest,order:{...latest.order,[at]:out},folderOrder},at,restored);
   });
   // Over the cap the restore is refused visibly; Undo stays available for after space is freed.
   if(changed){undoState=null;announcement=kept?'Launch order restored; lists changed since the Reset keep their newer order.':'Launch order restored.';}else if(refused){saved.kept=true;message='Launch layout capacity limit reached — reset order to free space; order not restored.';announcement='Launch order not restored — capacity limit reached.';}
   emit();},
  cancel(){drag=null;drop=null;refusal=null;}
 };
}
