import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyAst} from './scope-ast.mjs';

// The read exceptions are byte-pinned, not an unrestricted storage permission: exactly three fixed BOTS keys
// (SPEC-V3: the section list, bot-meta-v2 and legacy bot-meta), each read once, never written.
export const BOTS_READS=[['bot-sections-v1','READ_ONLY_BOTS_SECTIONS'],['bot-meta-v2','READ_ONLY_BOTS_META_V2'],['bot-meta','READ_ONLY_BOTS_META_V1']];
export function verifyScope(sources,bundle){
 const reader=sources['src/bots-layout-read.mjs'];
 assert.equal(createHash('sha256').update(reader).digest('hex'),'4ccd0389c075917faa407c04ae21d8cac3c5b9e24393ffcd131b9a81542830f0','C12 foreign reader changed');
 let scopedBundle=bundle;
 for(const [key,mark] of BOTS_READS){
  const read=`globalThis.localStorage.getItem("hermes.plugin.hermes-bots.${key}")`;
  assert.equal(scopedBundle.split(read).length,2,'C12 expects exactly one fixed BOTS read: '+key);
  scopedBundle=scopedBundle.replace(read,mark);
 }
 verifyAst('bundle',scopedBundle);
 assert.doesNotMatch(scopedBundle,/localStorage|sessionStorage|hermes\.plugin\.|setItem|removeItem|profiles\.configure|set_asset|saveBotMeta|moveBotsToSection/,'C12 foreign storage/metadata write');
 for(const [file,source] of Object.entries(sources)){
  verifyAst(file,source);
  if(file==='src/bots-layout-read.mjs')continue;
  assert.doesNotMatch(source,/localStorage|sessionStorage|hermes\.plugin\.|setItem|removeItem|saveBotMeta|moveBotsToSection/,'C12 forbidden storage/metadata access: '+file);
  let checked=source;
  if(file==='src/host-adapter.mjs'){
   assert.equal(source.split('ctx.storage.set(STORAGE_KEY,next)').length,2,'C12 exact state write door');
   checked=checked.replace('ctx.storage.set(STORAGE_KEY,next)','QUICK_STATE_WRITE');
  }
  if(file==='src/sections.mjs'){
   assert.equal(source.split("export const LAYOUT_KEY='quick-layout.v1';").length,2,'C12 layout key must be QUICK-only');
   assert.equal(source.split('storage.set(LAYOUT_KEY,state)').length,2,'C12 exact layout write door');
   checked=checked.replace('storage.set(LAYOUT_KEY,state)','QUICK_LAYOUT_WRITE');
   assert.doesNotMatch(source,/\b(?:host|SDK|fetch|XMLHttpRequest|WebSocket)\b|requestProfile|profileRoutes|openSession|ui_meta/,'C12 layout must have no RPC or metadata capability');
  }
  assert.doesNotMatch(checked,/\bstorage\s*(?:\?\.)?\s*\[|\bstorage\s*\.\s*(?:set|remove|delete|clear)\s*\(/,'C12 non-QUICK write: '+file);
 }
 let writes=scopedBundle;
 for(const call of ['ctx.storage.set(STORAGE_KEY, next)','storage.set(LAYOUT_KEY, state)']){assert.equal(writes.split(call).length,2,'C12 exact QUICK write count');writes=writes.replace(call,'QUICK_WRITE');}
 assert.match(bundle,/var STORAGE_KEY = "quick-state\.v1";/);
 assert.match(bundle,/var LAYOUT_KEY = "quick-layout\.v1";/);
 assert.doesNotMatch(writes,/\bstorage\s*(?:\?\.)?\s*\[|\bstorage\s*\.\s*(?:set|remove|delete|clear)\s*\(/,'C12 bundled non-QUICK write');
 const pane=sources['src/pane.mjs'],drag=pane.slice(pane.indexOf('const dragProps='),pane.indexOf('const visibleSections='));
 assert.doesNotMatch(drag,/openBot|clickBot|openSession|requestProfile|refreshRoster|\.request\s*\(/,'C12 drag callbacks must not open or request');
 return scopedBundle;
}
