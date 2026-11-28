import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildRoster} from '../src/roster.mjs';
import {scopeKey} from '../src/quick-core.mjs';
const fixture=name=>JSON.parse(readFileSync(new URL(`./fixtures/profiles-list-${name}.json`,import.meta.url)));
const scope={connectionId:'local',profile:'default'};
const routesFor=reply=>reply.profiles.map(p=>({connectionId:'local',profile:p.name,targetProfile:p.name,mode:'local'}));
test('G2d real-shaped 29 profiles, 7 omitted, 1 pin, 2 folder members, names and optional metadata',()=>{
 const reply=fixture('real-shape'),before=JSON.stringify(reply),routes=routesFor(reply);
 assert.equal(reply.profiles.length,29);assert.equal(reply.profiles.filter(p=>!p.ui_meta).length,7);
 const out=buildRoster(reply,routes,scope);
 assert.equal(out.rows.length,22);assert.equal(out.hiddenCount,7);
 assert.equal(out.rows[0].name,'STARLING');assert.equal(out.rows[0].isWindowProfile,true);
 assert.deepEqual(out.sections.map(s=>s.name),['WORK','Unassigned']);
 assert.equal(out.sections[0].rowKeys.length,2);
 assert.deepEqual(out.sections.flatMap(s=>s.rowKeys).sort(),out.rows.map(r=>r.key).sort());
 assert.equal(out.rows.find(r=>r.scope.profile==='cinder-note').name,'Cinder Journal');
 assert.equal(out.rows.find(r=>r.scope.profile==='dawn_weaver').name,'Dawn Weaver Studio');
 assert.equal(out.rows.find(r=>r.scope.profile==='violet-log').name,'Violet Log');
 for(const row of out.rows){assert.equal(row.key,scopeKey('local',row.scope.profile));assert.equal(row.hasRoute,true);}
 assert.equal(JSON.stringify(reply),before);
});
test('minimal/older reply falls back to Hermes and title-cased profile; missing route stays disabled',()=>{
 const out=buildRoster(fixture('minimal'),[],scope);
 assert.deepEqual(out.rows.map(r=>r.name),['Hermes','Paper Crane']);
 assert.ok(out.rows.every(r=>!r.hasAvatar&&!r.hasRoute));
 assert.deepEqual(out.sections.map(s=>s.name),['Unassigned']);
});
test('pin then max(created milliseconds, fresher canonical/last seconds), ties preserve source order',()=>{
 const p=(name,meta={},last=0,canonical=0)=>({name,ui_meta:{'hermes-bots':meta},last_session:{last_active:last},canonical_session:{last_active:canonical}});
 const profiles=[p('tie-one'),p('tie-two'),p('canonical',{},1,8),p('last',{},9,2),p('created',{created:10000}),p('pinned',{pinned:true})];
 assert.deepEqual(buildRoster({profiles},[],scope).rows.map(r=>r.scope.profile),['pinned','created','last','canonical','tie-one','tie-two']);
});
test('R4 F7ij canonical activity outranks last-only rival and Bot Mode title wins display name',()=>{const profiles=[{name:'rival',last_session:{last_active:10}},{name:'canonical',display_name:'Wrong Display',ui_meta:{'hermes-bots':{title:'Correct Title'}},last_session:{last_active:1},canonical_session:{last_active:20}}];const out=buildRoster({profiles},[],scope);assert.deepEqual(out.rows.map(r=>r.scope.profile),['canonical','rival']);assert.equal(out.rows[0].name,'Correct Title');});
test('same-connection filtering does not borrow other-connection routes or thin remote rows',()=>{
 const profiles=[{name:'one'},{name:'two',connectionId:'elsewhere'},{name:'three',remoteSource:true},{name:'four',connectionId:'local'}];
 const out=buildRoster({profiles},[{connectionId:'elsewhere',profile:'one'}],scope);
 assert.deepEqual(out.rows.map(r=>r.scope.profile),['one','four']);assert.equal(out.rows[0].hasRoute,false);assert.equal(out.hiddenCount,0);
});
test('folders adopted in BOTS encounter order, orphan section id becomes Unassigned; duplicate/invalid rows safely skipped',()=>{
 const profiles=[{name:'z',ui_meta:{'hermes-bots':{sectionId:'z',sectionName:'Zebra'}}},{name:'a',ui_meta:{'hermes-bots':{sectionId:'a',sectionName:'Alpine'}}},{name:'orphan',ui_meta:{'hermes-bots':{sectionId:'lost'}}},null,{name:''},{name:'z'}];
 const out=buildRoster({profiles},[],scope);
 assert.deepEqual(out.sections.map(s=>s.name),['Zebra','Alpine','Unassigned']);assert.equal(out.rows.length,3);
 assert.equal(out.rows.find(r=>r.scope.profile==='orphan').sectionKey,'section:unassigned');
 assert.deepEqual(buildRoster(null,null,null),{rows:[],sections:[],hiddenCount:0});
});
