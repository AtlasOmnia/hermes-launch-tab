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
const legacyOf=v=>({folders:v.folders,bots:v.bots,positions:v.positions,known:v.known,folderPositions:v.folderPositions,...(v.knownFolders?{knownFolders:v.knownFolders}:{})});
const noLegacy={folders:[],bots:{},positions:{},known:{},folderPositions:{}};
// Earlier candidates' fields are read-only (capped on read) and never grow, so the cap counts the identity lists.
const count=v=>Object.values(v.order).reduce((n,c)=>n+Object.values(c).reduce((m,ids)=>m+ids.length,0),0)+Object.values(v.folderOrder).reduce((n,ids)=>n+ids.length,0);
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
 return out;
}
// Order model (SPEC-ORDER-V2): one ordered identity list per connection+folder (profile names; Unassigned and Hidden
// included) and one per connection for folders. Shown = list filtered to present bots; ids not yet listed are put on top
// in BOTS order; absent ids keep their place in the list. Only a drag, Alt+Up/Down or Reset rewrites a list.
export function createQuickLayout({storage,onChange=()=>{}}){
 const read=()=>normalize(storage.get(LAYOUT_KEY,null));
 let state;try{state=read();}catch{state=normalize(null);}
 let sections=[],defaults=[],rowByKey=new Map(),conn=null,folderIds=[],drag=null,drop=null,refusal=null,message='',announcement='',dirty=false,undoState=null,refused=false,replaying=false;
 // While writes fail, this window's actions are kept and re-run over fresh storage at the next action.
 let pending=[];
 const tried=new Set();
 const emit=()=>onChange();
 const folderKeys=()=>sections.filter(s=>s.key!==loose&&s.key!==HIDDEN_KEY).map(s=>s.key);
 const profile=key=>rowByKey.get(key)?.scope.profile;
 const owner=key=>sections.find(s=>s.rowKeys.includes(key));
 // The document with this connection's first-sight entries added, or null when nothing is missing.
 function complete(value){
  if(!conn)return null;
  const r10=Array.isArray(value.knownFolders),mine=value.order[conn]??{},next={...mine},listed=new Set(folderIds),here=new Set([...rowByKey.values()].map(r=>r.scope?.profile));let changed=!value.order[conn];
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
  // Rule 5: a folder not listed yet goes where it keeps BOTS' order with every listed folder (right after the last one
  // BOTS puts before it); if no such place exists it goes on top (several such folders stay in BOTS order there).
  let top=0;
  bots.forEach((id,i)=>{if(folders.includes(id)||!named.includes(id))return;const at=k=>folders.indexOf(k),above=Math.max(-1,...bots.slice(0,i).map(at)),below=Math.min(folders.length,...bots.slice(i+1).map(at).filter(n=>n>=0));folders.splice(above<below?above+1:top++,0,id);});
  if(!same(folders,savedFolders))changed=true;
  return changed?{...value,order:{...value.order,[conn]:next},folderOrder:{...value.folderOrder,[conn]:folders}}:null;
 }
 function derive(value){
  const full=complete(value)??value,mine=full.order[conn]??{},saved=full.folderOrder[conn]??[];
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
  }catch{pending.push(change.redo??change);dirty=true;message='Launch layout not saved — available in this window only.';}
  return true;
 }
 function project(roster){
  const all=[...roster.rows,...(roster.hiddenRows??[])];
  rowByKey=new Map(all.map(row=>[row.key,row]));
  defaults=roster.sections.map(s=>({...s,rowKeys:[...s.rowKeys]}));
  if(roster.hiddenCount)defaults.push({key:HIDDEN_KEY,name:'Hidden',rowKeys:(roster.hiddenRows??[]).map(r=>r.key)});
  conn=typeof roster.connectionId==='string'&&roster.connectionId?roster.connectionId:all[0]?.scope?.connectionId??null;
  folderIds=(Array.isArray(roster.folderIds)?roster.folderIds:roster.sections.map(s=>s.key)).filter(k=>typeof k==='string'&&k!==loose&&k!==HIDDEN_KEY);
  if(!drag&&!dirty){try{state=read();}catch{/* Keep last known preferences. */}}
  // First sight (a folder or bot not listed yet) is written once per new entry, from a loaded, non-empty list only; never
  // while loading, after a failed list, during a drag, or when BOTS' folder list could not be read. Otherwise read-only.
  const ready=(roster.status===undefined||roster.status==='ready')&&all.length>0,degraded=!folderIds.length&&Boolean(state.folderOrder[conn]?.length);
  if(ready&&conn&&!drag&&!degraded){
   const next=complete(state),mark=next&&JSON.stringify([conn,next.order[conn],next.folderOrder[conn]]);
   if(next&&(!tried.has(mark)||!state.order[conn])){
    tried.add(mark);
    // Lists another window saved first win (U1). After failed writes the replay restores this snapshot as data.
    const at=conn,lists=next.order[at],folders=next.folderOrder[at];
    const seed=latest=>complete(latest);
    // Per list: ids another window saved keep that order; ids only this snapshot has stay on top (A2).
    seed.redo=latest=>{const merged={...lists};for(const [k,ids] of Object.entries(latest.order[at]??{})){const have=new Set(ids);merged[k]=[...(lists[k]??[]).filter(n=>!have.has(n)),...ids];}const saved=latest.folderOrder[at],order=saved?[...saved]:folders;if(saved)folders.forEach((id,i)=>{if(order.includes(id))return;let to=0;for(let j=i-1;j>=0;j--){const p=order.indexOf(folders[j]);if(p>=0){to=p+1;break;}}order.splice(to,0,id);});const filled={...latest,order:{...latest.order,[at]:merged},folderOrder:{...latest.folderOrder,[at]:order}};return same(filled,latest)?null:filled;};
    if(!commit(seed)&&refused)message='Launch layout capacity limit reached — reset order to free space; new order not saved.';
   }
  }
  sections=derive(state);
  if(drag){const current=resolve(drag.kind,drag.id);if(!current||current.section!==drag.section){drag=null;drop=null;refusal=null;}}
  return sections;
 }
 function resolve(kind,id){return kind==='folder'?(folderKeys().includes(id)?{kind,id,section:id}:null):kind==='bot'&&profile(id)?{kind,id,section:owner(id)?.key}:null;}
 const allowed=target=>Boolean(drag&&target&&drag.kind===target.kind&&(drag.kind==='folder'||drag.section===target.section));
 function guidance(kind,id){return {kind,id,text:drag?.kind==='bot'&&kind==='folder'&&id===drag.section?'Drop on a bot row in this folder to choose a position.':drag?.kind==='bot'?'Launch cannot move bots between folders — membership follows BOTS.':'Drop folders on named folder headers; Unassigned and Hidden stay last.'};}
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
  drop(kind,id,after=false){const valid=allowed(resolve(kind,id)),result=valid?move(kind,drag.id,id,after):false;drag=null;drop=null;refusal=null;emit();return result;},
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
    const cleared={...latest,...noLegacy,order:without(latest.order,at),folderOrder:without(latest.folderOrder,at)};delete cleared.knownFolders;
    const fresh=complete(cleared),lists=fresh?.order[at]??{},folders=fresh?.folderOrder[at];
    // Capacity escape: when this connection's fresh lists do not fit beside the others, Reset also drops other connections' lists.
    const put=doc=>{const one={...doc,order:{...doc.order,[at]:lists},folderOrder:folders?{...doc.folderOrder,[at]:folders}:without(doc.folderOrder,at)};return overCapacity(normalize(one))?{...one,order:{[at]:lists},folderOrder:folders?{[at]:folders}:{}}:one;};
    // Re-run while unsaved: the lists this Reset showed, not a later BOTS snapshot (A2).
    change.redo=doc=>{const again=put(doc);return same(normalize(again),doc)?null:again;};
    const next=put(latest);if(same(normalize(next),latest))return null;
    if(!replaying&&!undoState?.kept)undoState={at,order:latest.order[at]??{},folderOrder:latest.folderOrder[at],wrote:{order:lists,folderOrder:folders}};
    return next;
   };
   const changed=commit(change);if(changed)announcement='Launch order reset to BOTS order. Undo is available.';emit();},
  undo(){if(!undoState||undoState.at!==conn)return;const saved=undoState,at=saved.at;let kept=false;
   // A list changed since the Reset (by a move here or in another window) keeps the newer order, and Undo says so.
   const pick=(now,wrote,before)=>{const v=now===undefined||same(now,wrote)||wrote===undefined&&before!==undefined?before??now:now;if(v===now&&now!==undefined&&!same(now,before))kept=true;return v;};
   const changed=commit(latest=>{
    kept=false;const mine=latest.order[at]??{},out={};
    for(const k of keysOf(saved.order,mine)){const v=pick(mine[k],saved.wrote.order[k],saved.order[k]);if(v)out[k]=v;}
    const folders=pick(latest.folderOrder[at],saved.wrote.folderOrder,saved.folderOrder),folderOrder={...latest.folderOrder};
    if(folders)folderOrder[at]=folders;else delete folderOrder[at];
    return {...latest,order:{...latest.order,[at]:out},folderOrder};
   });
   // Over the cap the restore is refused visibly; Undo stays available for after space is freed.
   if(changed){undoState=null;announcement=kept?'Launch order restored; lists changed since the Reset keep their newer order.':'Launch order restored.';}else if(refused){saved.kept=true;message='Launch layout capacity limit reached — reset order to free space; order not restored.';announcement='Launch order not restored — capacity limit reached.';}
   emit();},
  cancel(){drag=null;drop=null;refusal=null;}
 };
}
