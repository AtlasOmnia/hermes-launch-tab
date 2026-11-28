import * as SDK from '@hermes/plugin-sdk';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useSyncExternalStore } from 'react';

const avatarProfile=bot=>{try{return JSON.parse(bot.key)?.[1]||bot.name;}catch{return bot.name;}};
const secondary={fontSize:'12px',color:'var(--ui-text-secondary)'};
const initials=name=>String(name||'?').split(/[\s_-]+/).filter(Boolean).slice(0,2).map(part=>Array.from(part)[0]).join('').toUpperCase();
const helpId='hermes-quick-tab:reorder-help';
const srOnly={position:'absolute',width:'1px',height:'1px',overflow:'hidden',clipPath:'inset(50%)'};

export function QuickPane({model}) {
  const view=useSyncExternalStore(model.subscribe,model.getSnapshot,model.getSnapshot);
  const Button=SDK.Button ?? 'button';
  const roster=view.roster,bots=view.bots??{};
  const dragMime='application/x-hermes-quick-layout';
  const isOwnDrag=event=>Array.from(event.dataTransfer?.types??[]).includes(dragMime)&&model.getSnapshot().layout?.drag;
  const after=event=>{const rect=event.currentTarget?.getBoundingClientRect?.();return Boolean(rect&&event.clientY>rect.top+rect.height/2);};
  const marker=(kind,id)=>view.layout?.drop?.kind===kind&&view.layout.drop.id===id?view.layout.drop.after?'after':'before':undefined;
  const dropStyle=(kind,id)=>marker(kind,id)?{[marker(kind,id)==='after'?'borderBottom':'borderTop']:'2px solid var(--ui-text-primary)'}:{};
  const refusalNode=(kind,id)=>view.layout?.refusal?.kind===kind&&view.layout.refusal.id===id?jsx('span',{'data-drop-refusal':id,role:'alert',style:{...secondary,padding:'4px 6px'},children:view.layout.refusal.text}):null;
  const dragProps=(kind,id)=>({
    draggable:kind==='bot'||!['section:unassigned','quick:hidden'].includes(id),
    'data-drop-indicator':marker(kind,id),
    'aria-describedby':helpId,
    onPointerDown:()=>model.clearDragClick?.(),
    onDragStart:event=>{event.stopPropagation();if(!model.beginLayoutDrag?.(kind,id)){event.preventDefault();return;}event.dataTransfer.effectAllowed='move';event.dataTransfer.setData(dragMime,JSON.stringify({kind,id}));},
    onDragOver:event=>{if(!isOwnDrag(event))return;event.preventDefault();event.stopPropagation();const allowed=model.hoverLayout?.(kind,id,after(event));event.dataTransfer.dropEffect=allowed?'move':'none';},
    onDrop:event=>{if(!isOwnDrag(event))return;event.preventDefault();event.stopPropagation();model.dropLayout?.(kind,id,after(event));},
    onDragEnd:()=>model.endLayoutDrag?.(),
    onKeyDown:event=>{if(event.altKey&&!event.shiftKey&&!event.metaKey&&!event.ctrlKey&&['ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();event.stopPropagation();model.moveLayout?.(kind,id,event.key==='ArrowUp'?-1:1);}else if(event.key==='Enter'||event.key===' ')model.clearDragClick?.();}
  });
  const plainProps={onPointerDown:()=>model.clearDragClick?.(),onKeyDown:event=>{if(event.key==='Enter'||event.key===' ')model.clearDragClick?.();}};
  const visibleSections=[...(roster?.sections??[])];
  if(roster?.hiddenCount&&!visibleSections.some(s=>s.key==='quick:hidden'))visibleSections.push({key:'quick:hidden',name:'Hidden',rowKeys:[],collapsed:true});
  const botRows=visibleSections.map(section=>{
    const rows=section.rowKeys.map(key=>bots[key]).filter(Boolean),hidden=section.key==='quick:hidden';
    if(!rows.length&&!hidden&&section.rowKeys.length)return null;
    const count=hidden?roster.hiddenCount:rows.length,countId='hermes-quick-tab:count:'+encodeURIComponent(section.key);
    return jsxs('section',{'aria-label':section.name,style:{display:'grid',gap:'4px'},children:[
      jsx('h3',{style:{margin:0},children:jsxs(Button,{type:'button',variant:'ghost','data-section-key':section.key,'aria-expanded':!section.collapsed,'aria-label':section.name,...dragProps('folder',section.key),'aria-describedby':`${countId} ${helpId}`,onClick:()=>model.toggleSection?.(section.key),style:{...secondary,...dropStyle('folder',section.key),width:'100%',justifyContent:'start',gap:'4px',margin:'8px 0 4px',fontWeight:600,textAlign:'left'},children:[jsx('span',{'aria-hidden':true,children:section.collapsed?'▸':'▾'}),jsx('span',{children:section.name}),jsx('span',{'aria-hidden':true,children:count})]})}),
      jsx('span',{id:countId,style:srOnly,children:`${count} ${count===1?'bot':'bots'}`}),
      refusalNode('folder',section.key),
      // REVIEW15 C1: a folder LAUNCH emptied stays a drop target; dropping here is the same as on its header (on top).
      !hidden&&!section.collapsed&&!rows.length?jsx('div',{...dragProps('folder',section.key),draggable:false,'data-drop-indicator':undefined,'data-empty-folder':section.key,style:{...secondary,padding:'6px',border:'1px dashed var(--ui-stroke-secondary)',borderRadius:'6px'},children:'Drop bots here'}):null,
      ...(section.collapsed?[]:rows.map(bot=>{
        const image=typeof bot.avatar==='string'&&/^data:image\/(png|jpeg|webp|gif);base64,/.test(bot.avatar);
        const avatarStyle={width:'28px',height:'28px',borderRadius:'50%',flexShrink:0};
        const button=jsxs(Button,{type:'button',variant:'ghost','data-bot-key':bot.key,'aria-label':`Quick chat with ${bot.name}`,disabled:!bot.enabled,...dragProps('bot',bot.key),draggable:false,'data-drop-indicator':undefined,onClick:()=>{if(bot.enabled)(model.clickBot??model.openBot)(bot.key);},
          style:{height:'auto',width:'100%',padding:'6px',textAlign:'left',display:'flex',gap:'8px',whiteSpace:'normal',justifyContent:'start'},children:[
            image?jsx('img',{src:bot.avatar,alt:'',style:{...avatarStyle,objectFit:'cover'}}):jsx('span',{'data-avatar-fallback':true,style:{...avatarStyle,display:'grid',placeItems:'center',fontSize:'11px',background:'var(--ui-fill-secondary)',color:SDK.profileColor?.(avatarProfile(bot))??'var(--ui-text-secondary)'},children:initials(bot.name)}),
            jsxs('span',{style:{display:'grid',gap:'2px',minWidth:0},children:[
              jsx('strong',{style:{fontWeight:500,overflowWrap:'anywhere'},children:bot.name}),
              jsx('span',{role:'status',style:secondary,children:bot.line||'—'})
            ]})
          ]},bot.key);
        return jsxs('div',{...dragProps('bot',bot.key),tabIndex:bot.enabled?-1:0,role:'group','aria-label':`Reorder ${bot.name}`,style:dropStyle('bot',bot.key),children:[button,refusalNode('bot',bot.key)]},bot.key);
      }))
    ]},section.key);
  }).filter(Boolean);
  return jsxs('section', { ref:model.mount,'aria-label':'Launch', style:{padding:'12px',display:'grid',gap:'10px'}, children:[
    jsxs(Button, { type:'button',variant:'ghost','aria-label':'Quick chat',...plainProps,onClick:model.open,disabled:!view.available&&!view.retryRoute&&!view.retryStorage,
      style:{height:'auto',textAlign:'left',display:'grid',gap:'4px',whiteSpace:'normal',justifyContent:'start'}, children:[
        jsx('strong',{children:view.title}),
        jsx('span',{style:{fontSize:'12px',color:'var(--ui-text-secondary)'},children:`Last activity: ${view.lastActivity ? new Date(view.lastActivity).toLocaleString() : 'Not yet recorded'}`}),
        jsx('span',{role:'status',style:{fontSize:'12px',color:'var(--ui-text-secondary)'},children:view.line})
      ]}),
    jsx(Button,{type:'button',variant:'outline',...plainProps,onClick:model.newQuick,disabled:!view.available,children:'New quick chat'}),
    roster?jsxs('section',{'aria-label':'Bots',style:{borderTop:'1px solid var(--ui-stroke-secondary)',paddingTop:'10px',display:'grid',gap:'4px'},children:[
      jsxs('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'8px',minWidth:0},children:[
        jsx('h2',{style:{...secondary,margin:0,fontWeight:600},children:'BOTS'}),
        // REVIEW16 D3: "Loading bots…" and the error line share the heading row (one line, never wrapping), so they shift
        // no row when they come and go and take no line of their own while idle.
        jsx('span',{role:'status','data-roster-line':true,title:roster.line||undefined,style:{...secondary,minHeight:'18px',flex:'1 1 auto',minWidth:0,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis',textAlign:'right'},children:roster.line||''}),
        jsx(Button,{type:'button',variant:'ghost','aria-label':'Refresh bots',title:'Refresh bots',disabled:roster.status==='loading',onClick:model.refreshRoster,children:'↻'})
      ]}),
      jsx('span',{id:helpId,style:secondary,children:'Drag to reorder or move between folders · Alt+↑/↓ to move'}),
      ...botRows,
      roster.status==='ready'&&!botRows.length?jsx('span',{style:secondary,children:'No bots to show'}):null,
      jsx(Button,{type:'button',variant:'ghost','aria-label':'Reset Launch to BOTS order',onClick:model.resetLayout,children:'Reset Launch to BOTS order'}),
      view.layout?.canUndo?jsx(Button,{type:'button',variant:'ghost','aria-label':'Undo reset order',onClick:model.undoLayout,children:'Undo reset'}):null,
      view.layout?.message?jsx('span',{role:'status',style:secondary,children:view.layout.message}):null,
      jsx('span',{role:'status','aria-live':'polite','aria-atomic':true,style:srOnly,children:view.layout?.announcement??''})
    ]}):null
  ]});
}
