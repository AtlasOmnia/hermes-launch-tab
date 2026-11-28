import './stubs/register.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {QuickPane}=await import('../src/pane.mjs');
const flatten=x=>x&&typeof x==='object'?[x,...(Array.isArray(x.props?.children)?x.props.children:[x.props?.children]).flatMap(flatten)]:[];
const text=x=>typeof x==='string'||typeof x==='number'?String(x):x?(Array.isArray(x.props?.children)?x.props.children:[x.props?.children]).map(text).join(' '):'';
function setup(extra={}){
 const calls=[],view={title:'Quick chat (this profile)',available:true,lastActivity:null,line:'Ready',...extra};
 const model={getSnapshot:()=>view,subscribe:()=>()=>{},open:()=>calls.push('open'),newQuick:()=>calls.push('new'),openBot:key=>calls.push(key),refreshRoster:()=>calls.push('refresh')};
 return {view,model,calls,render:()=>QuickPane({model})};
}
test('top quick-chat row text, handlers, activity and disabled states unchanged with or without roster',()=>{
 for(const extra of [{},{roster:{status:'ready',sections:[],hiddenCount:0}}]){
  const e=setup(extra),nodes=flatten(e.render()),buttons=nodes.filter(x=>x.type==='sdk-button');
  assert.equal(buttons[0].props['aria-label'],'Quick chat');assert.equal(buttons[0].props.onClick,e.model.open);assert.equal(buttons[0].props.disabled,false);
  assert.match(text(buttons[0]),/Quick chat \(this profile\).*Last activity: Not yet recorded.*Ready/);
  assert.equal(buttons[1].props.children,'New quick chat');assert.equal(buttons[1].props.onClick,e.model.newQuick);
  e.view.available=false;let b=flatten(e.render()).filter(x=>x.type==='sdk-button');assert.equal(b[0].props.disabled,true);assert.equal(b[1].props.disabled,true);
  e.view.retryRoute=true;b=flatten(e.render()).filter(x=>x.type==='sdk-button');assert.equal(b[0].props.disabled,false);assert.equal(b[1].props.disabled,true);
 }
});
test('G2d pane renders real-shaped fixture folders, 22 rows, avatars/initials, status, Hidden 7; view calls model only',()=>{
 const reply=JSON.parse(readFileSync(new URL('./fixtures/profiles-list-real-shape.json',import.meta.url)));
 const visible=reply.profiles.filter(p=>!p.ui_meta?.['hermes-bots']?.hidden),bots=Object.fromEntries(visible.map((p,i)=>{
  const key=JSON.stringify(['local',p.name]);return [key,{key,name:p.ui_meta?.['hermes-bots']?.title?.trim()||p.display_name||p.name,avatar:i===0?'data:image/png;base64,aGVsbG8=':null,line:i===1?'No route available':i===2?'checking…':'saved',enabled:i!==1,status:i===2?'REMEMBERED':'IDLE'}];
 }));
 const sectionRows=inFolder=>visible.filter(p=>Boolean(p.ui_meta?.['hermes-bots']?.sectionId)===inFolder).map(p=>JSON.stringify(['local',p.name]));
 const e=setup({bots,roster:{status:'ready',line:'',hiddenCount:7,sections:[{key:'section:sec-invented',name:'WORK',rowKeys:sectionRows(true)},{key:'section:unassigned',name:'Unassigned',rowKeys:sectionRows(false)}]}});
 const root=e.render(),nodes=flatten(root),buttons=nodes.filter(x=>x.props?.['data-bot-key']);
 assert.equal(buttons.length,22);assert.equal(e.calls.length,0);assert.match(text(root),/BOTS/);assert.match(text(root),/WORK/);assert.match(text(root),/Unassigned/);assert.match(text(root),/Hidden 7/);
 assert.equal(nodes.filter(x=>x.type==='img').length,1);assert.ok(nodes.some(x=>x.props?.['data-avatar-fallback']&&text(x)==='AL'));
 assert.equal(buttons.find(x=>x.props['data-bot-key']===JSON.stringify(['local','amber-loom'])).props.disabled,true);
 const enabled=buttons.find(x=>!x.props.disabled);enabled.props.onClick();assert.deepEqual(e.calls,[enabled.props['data-bot-key']]);
 const refresh=nodes.find(x=>x.props?.['aria-label']==='Refresh bots');refresh.props.onClick();assert.equal(e.calls.at(-1),'refresh');
 assert.match(text(root),/No route available/);assert.match(text(root),/checking…/);
 for(const omitted of reply.profiles.filter(p=>p.ui_meta?.['hermes-bots']?.hidden))assert.ok(!buttons.some(x=>x.props['data-bot-key']===JSON.stringify(['local',omitted.name])));
});
test('loading, error, empty and missing model rows render safely without host or RPC calls',()=>{
 for(const [status,line] of [['loading','Loading bots…'],['error','Unable to load bots. Refresh to retry.'],['ready','']]){
  const e=setup({bots:{},roster:{status,line,hiddenCount:0,sections:[{key:'loose',name:'Unassigned',rowKeys:['missing']}]}}),root=e.render(),nodes=flatten(root);
  assert.equal(e.calls.length,0);if(line)assert.ok(text(root).includes(line));else assert.match(text(root),/No bots to show/);
  assert.equal(nodes.find(x=>x.props?.['aria-label']==='Refresh bots').props.disabled,status==='loading');
 }
});
test('R4 F10 fallback avatar uses profile name rather than tuple key',()=>{const key=JSON.stringify(['local','two']),e=setup({bots:{[key]:{key,name:'Named Bot',avatar:null,enabled:true}},roster:{status:'ready',sections:[{key:'u',name:'Unassigned',rowKeys:[key]}]}});const fallback=flatten(e.render()).find(x=>x.props?.['data-avatar-fallback']);assert.equal(fallback.props.style.color,'color-for:two');});
test('pane imports only supported external modules, no host/global storage access or raw JSX',()=>{
 const source=readFileSync(new URL('../src/pane.mjs',import.meta.url),'utf8');
 const imports=[...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(m=>m[1]);
 assert.ok(imports.every(s=>['@hermes/plugin-sdk','react','react/jsx-runtime'].includes(s)));
 assert.doesNotMatch(source,/\bhost\b|localStorage|requestProfile\s*\(|\.request\s*\(/);
});
