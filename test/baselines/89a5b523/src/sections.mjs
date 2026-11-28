export const LAYOUT_KEY='quick-layout.v1';
export const HIDDEN_KEY='quick:hidden';
const loose='section:unassigned',CAP=10000;
const list=value=>Array.isArray(value)?[...new Set(value.filter(x=>typeof x==='string'&&x.trim()&&x.length<=512))].slice(0,CAP):[];
const entries=value=>value&&typeof value==='object'&&!Array.isArray(value)?Object.entries(value).slice(0,CAP):[];
export function normalizeSections(value){
 const out=[],seen=new Set();
 for(const row of Array.isArray(value)?value:[]){
  const id=typeof row?.id==='string'?row.id.trim():'',name=typeof row?.name==='string'?row.name.trim():'';
  if(!id||id==='unassigned'||!name||seen.has(id))continue;
  seen.add(id);out.push({id,name});
 }
 return out;
}
function ordered(defaults,saved){
 const valid=new Set(defaults),queue=list(saved).filter(id=>valid.has(id)),known=new Set(queue);let next=0;
 return defaults.map(id=>known.has(id)?queue[next++]:id);
}
const byName=(a,b)=>a<b?-1:a>b?1:0;
// A moved bot reserves one slot; all untouched peers retain their default relative order.
function placed(defaults,positions){
 const fixed=entries(positions).filter(([id])=>defaults.includes(id)),known=new Set(fixed.map(([id])=>id)),slots=Array(defaults.length);
 const sorted=fixed.map(([id,at])=>({id,at})).sort((a,b)=>a.at-b.at||byName(a.id,b.id));
 let previous=-1;
 sorted.forEach(({id,at},index)=>{const slot=Math.max(previous+1,Math.min(at,slots.length-(sorted.length-index)));slots[slot]=id;previous=slot;});
 const rest=defaults.filter(id=>!known.has(id));let next=0;
 return Array.from(slots,id=>id===undefined?rest[next++]:id);
}
// A bot new to this layout stays on top only while BOTS lists it ahead of every known bot; otherwise it follows BOTS order.
function withNew(defaults,positions,known){
 if(!Array.isArray(known))return placed(defaults,positions);
 const seen=new Set([...known,...Object.keys(positions??{})]);let lead=0;
 while(lead<defaults.length&&!seen.has(defaults[lead]))lead++;
 return [...defaults.slice(0,lead),...placed(defaults.slice(lead),positions)];
}
// Visible held peers take their row in the order just produced; rows not listed here (absent, or another connection's) are never renumbered.
function reindex(old,fixed,ids){
 const out={...old};
 ids.forEach((id,at)=>{if(fixed.has(id))out[id]=at;});
 return out;
}
const hasOrder=value=>value.folders.length||Object.keys(value.folderPositions).length||Object.values(value.bots).some(v=>v.length)||Object.values(value.positions).some(v=>Object.keys(v).length);
const overCapacity=value=>Object.keys(value.folderPositions).length>CAP||value.folders.length>CAP||value.collapsed.length>CAP||Object.values(value.positions).reduce((n,v)=>n+Object.keys(v).length,0)>CAP||Object.values(value.bots).reduce((n,v)=>n+v.length,0)>CAP||Object.values(value.known).some(v=>v.length>CAP);
// Replay the difference of unsaved local state, not an old whole document, over fresh storage.
function mergePending(latest,base,local){
 if(JSON.stringify(base)===JSON.stringify(local))return latest;
 if(Array.isArray(local)){
  if(!Array.isArray(base)||!Array.isArray(latest))return local;
  const removed=new Set(base.filter(id=>!local.includes(id))),added=local.filter(id=>!base.includes(id));
  return [...latest.filter(id=>!removed.has(id)),...added.filter(id=>!latest.includes(id))];
 }
 if(local&&typeof local==='object'&&base&&typeof base==='object'){
  const out={...latest};for(const id of new Set([...Object.keys(base),...Object.keys(local)])){
   if(!(id in local)){delete out[id];continue;}
   out[id]=mergePending(latest?.[id],base[id],local[id]);
  }return out;
 }
 return local;
}
function normalize(raw){
 const empty={version:1,folders:[],bots:{},positions:{},known:{},folderPositions:{},collapsed:[HIDDEN_KEY]};
 if(raw?.version!==1)return empty;
 let budget=CAP;
 const bots=Object.fromEntries(entries(raw.bots).map(([id,ids])=>{const kept=list(ids).slice(0,budget);budget-=kept.length;return [id,kept];}));
 budget=CAP;
 const positions=Object.fromEntries(entries(raw.positions).map(([id,value])=>{const kept=entries(value).filter(([name,at])=>name&&name.length<=512&&Number.isInteger(at)&&at>=0&&at<CAP).slice(0,budget);budget-=kept.length;return [id,Object.fromEntries(kept)];}));
 return {...empty,folders:list(raw.folders),bots,positions,known:Object.fromEntries(entries(raw.known).filter(([,names])=>Array.isArray(names)).map(([id,names])=>[id,list(names)])),folderPositions:Object.fromEntries(entries(raw.folderPositions).filter(([,at])=>Number.isInteger(at)&&at>=0&&at<CAP)),collapsed:Array.isArray(raw.collapsed)?list(raw.collapsed):empty.collapsed};
}
export function createQuickLayout({storage,onChange=()=>{}}){
 const read=()=>normalize(storage.get(LAYOUT_KEY,null));
 let state;try{state=read();}catch{state=normalize(null);}
 let sections=[],defaults=[],rowByKey=new Map(),drag=null,drop=null,refusal=null,message='',announcement='',dirty=false,dirtyBase=null,undoState=null,refused=false;
 const emit=()=>onChange();
 const folderKeys=()=>sections.filter(s=>s.key!==loose&&s.key!==HIDDEN_KEY).map(s=>s.key);
 const profile=key=>rowByKey.get(key)?.scope.profile;
 const owner=key=>sections.find(s=>s.rowKeys.includes(key));
 function derive(value){
  const named=defaults.filter(s=>s.key!==loose&&s.key!==HIDDEN_KEY),byKey=new Map(defaults.map(s=>[s.key,s]));
  const ids=[...placed(ordered(named.map(s=>s.key),value.folders),value.folderPositions),...defaults.filter(s=>s.key===loose||s.key===HIDDEN_KEY).map(s=>s.key)];
  return ids.map(id=>{const section=byKey.get(id),names=section.rowKeys.map(profile),byName=new Map(section.rowKeys.map(k=>[profile(k),k]));return {...section,rowKeys:withNew(ordered(names,value.bots[id]),value.positions[id],value.known[id]).map(p=>byName.get(p)),collapsed:value.collapsed.includes(id)};});
 }
 function commit(change){
  // No await between read, intent-only merge, write and readback (same boundary as pointers).
  // The replay is normalized so a part another window removed reads as empty, never as undefined.
  let latest;refused=false;
  try{const stored=read();latest=dirty?normalize(mergePending(stored,dirtyBase,state)):stored;}catch{latest=state;}
  const next=change(latest);if(!next)return false;
  if(overCapacity(next)){message='Launch layout capacity limit reached — reset order to free space; move not saved.';refused=true;return false;}
  state=normalize(next);
  try{
   storage.set(LAYOUT_KEY,state);
   if(JSON.stringify(read())!==JSON.stringify(state))throw Error('Layout readback differs');
   dirty=false;dirtyBase=null;message='';
  }catch{if(!dirty)dirtyBase=latest;dirty=true;message='Launch layout not saved — available in this window only.';}
  return true;
 }
 function project(roster){
  rowByKey=new Map([...roster.rows,...(roster.hiddenRows??[])].map(row=>[row.key,row]));
  defaults=roster.sections.map(s=>({...s,rowKeys:[...s.rowKeys]}));
  if(roster.hiddenCount)defaults.push({key:HIDDEN_KEY,name:'Hidden',rowKeys:(roster.hiddenRows??[]).map(r=>r.key)});
  // Projection is read-only: absence in a list is not proof that an identity was removed.
  if(!drag&&!dirty){try{state=read();}catch{/* Keep last known preferences. */}}
  sections=derive(state);
  if(drag){const current=resolve(drag.kind,drag.id);if(!current||current.section!==drag.section){drag=null;drop=null;refusal=null;}}
  return sections;
 }
 function resolve(kind,id){return kind==='folder'?(folderKeys().includes(id)?{kind,id,section:id}:null):kind==='bot'&&profile(id)?{kind,id,section:owner(id)?.key}:null;}
 const allowed=target=>Boolean(drag&&target&&drag.kind===target.kind&&(drag.kind==='folder'||drag.section===target.section));
 function guidance(kind,id){return {kind,id,text:drag?.kind==='bot'&&kind==='folder'&&id===drag.section?'Drop on a bot row in this folder to choose a position.':drag?.kind==='bot'?'Launch cannot move bots between folders — membership follows BOTS.':'Drop folders on named folder headers; Unassigned and Hidden stay last.'};}
 function move(kind,from,to,after){
  let result=null;
  const changed=commit(latest=>{
   sections=derive(latest);const source=resolve(kind,from),target=resolve(kind,to);
   if(!source||!target||source.kind!==target.kind||source.section!==target.section&&kind==='bot')return null;
   const ids=kind==='folder'?folderKeys():[...owner(from).rowKeys];
   if(from===to||!ids.includes(from)||!ids.includes(to))return null;
   ids.splice(ids.indexOf(from),1);ids.splice(ids.indexOf(to)+(after?1:0),0,from);
   const at=ids.indexOf(from);result={at,count:ids.length,name:kind==='folder'?sections.find(s=>s.key===from).name:rowByKey.get(from).name};
   if(kind==='folder'){const old={...Object.fromEntries(latest.folders.map((id,index)=>[id,index])),...latest.folderPositions};return {...latest,folders:[],folderPositions:reindex(old,new Set([...Object.keys(old),from]),ids)};}
   // Legacy full lists convert to slots for every listed bot, present or not, and all of them count as known.
   const names=ids.map(profile),legacy=latest.bots[source.section]??[],old={...Object.fromEntries(legacy.map((name,index)=>[name,index])),...latest.positions[source.section]};
   const positions=reindex(old,new Set([...Object.keys(old),profile(from)]),names),known=[...new Set([...(latest.known[source.section]??[]),...names,...legacy])];
   return {...latest,bots:Object.fromEntries(entries(latest.bots).filter(([id])=>id!==source.section)),positions:{...latest.positions,[source.section]:positions},known:{...latest.known,[source.section]:known}};
  });
  if(changed){undoState=null;announcement=`${result.name} moved to position ${result.at+1} of ${result.count}.`;}else if(refused)announcement=message;
  return changed;
 }
 const transient=()=>JSON.stringify({drag,drop,refusal});
 return {
  project,snapshot:()=>({drag,drop,refusal,message,announcement,canUndo:Boolean(undoState)}),
  begin(kind,id){drag=resolve(kind,id);drop=null;refusal=null;announcement='';emit();return Boolean(drag);},
  hover(kind,id,after=false){const before=transient(),valid=allowed(resolve(kind,id));drop=valid?{kind,id,after}:null;refusal=valid?null:drag?guidance(kind,id):null;if(before!==transient())emit();return valid;},
  drop(kind,id,after=false){const valid=allowed(resolve(kind,id)),result=valid?move(kind,drag.id,id,after):false;drag=null;drop=null;refusal=null;emit();return result;},
  end(){if(drag||drop||refusal){drag=null;drop=null;refusal=null;emit();}},
  clearClick(){if(drag||drop||refusal){drag=null;drop=null;refusal=null;emit();}},
  consumeClick(){return Boolean(drag);},
  toggle(id){const shown=sections.find(s=>s.key===id);if(drag||!shown)return;undoState=null;commit(latest=>({...latest,collapsed:shown.collapsed?latest.collapsed.filter(k=>k!==id):latest.collapsed.includes(id)?latest.collapsed:[...latest.collapsed,id]}));emit();},
  keyboard(kind,id,delta){if(delta!==-1&&delta!==1)return;const source=resolve(kind,id);if(!source)return;const ids=kind==='folder'?folderKeys():owner(id).rowKeys,target=ids[ids.indexOf(id)+delta];if(target){move(kind,id,target,delta===1);emit();}},
  reset(){drag=null;drop=null;refusal=null;const changed=commit(latest=>{if(!hasOrder(latest))return null;if(!undoState?.kept)undoState={folders:latest.folders,bots:latest.bots,positions:latest.positions,known:latest.known,folderPositions:latest.folderPositions};return {...latest,folders:[],bots:{},positions:{},known:{},folderPositions:{}};});if(changed)announcement='Launch order reset to BOTS order. Undo is available.';emit();},
  undo(){if(!undoState)return;const saved=undoState;const changed=commit(latest=>({...latest,folders:latest.folders.length?latest.folders:saved.folders,folderPositions:{...saved.folderPositions,...latest.folderPositions},known:{...saved.known,...latest.known},bots:{...saved.bots,...latest.bots},positions:Object.fromEntries([...new Set([...Object.keys(saved.positions),...Object.keys(latest.positions)])].map(id=>[id,{...saved.positions[id],...latest.positions[id]}]))}));
   // Over the cap the restore is refused visibly; Undo stays available for after space is freed.
   if(changed){undoState=null;announcement='Launch order restored.';}else if(refused){saved.kept=true;message='Launch layout capacity limit reached — reset order to free space; order not restored.';announcement='Launch order not restored — capacity limit reached.';}
   emit();},
  cancel(){drag=null;drop=null;refusal=null;}
 };
}
