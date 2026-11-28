import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {verifyScope} from '../build/verify-scope.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
let esbuild;try{esbuild=createRequire(new URL('../package.json',import.meta.url))('esbuild');}catch{esbuild=createRequire((process.env.HERMES_DESKTOP_DIR||(process.env.HOME+'/.hermes/hermes-agent/apps/desktop'))+'/package.json')('esbuild');}
const built=esbuild.buildSync({absWorkingDir:root,entryPoints:['src/plugin-entry.mjs'],outfile:'dist/plugin.js',write:false,bundle:true,format:'esm',platform:'browser',target:'es2022',external:['@hermes/plugin-sdk','react','react/jsx-runtime'],metafile:true,legalComments:'none'});
const bundle=built.outputFiles[0].text,sources=Object.fromEntries(Object.keys(built.metafile.inputs).filter(p=>p.startsWith('src/')).map(p=>[p,readFileSync(new URL('../'+p,import.meta.url),'utf8')]));
test('R7 C12 real bundled production source has only fixed BOTS read and two QUICK write doors',()=>{assert.doesNotThrow(()=>verifyScope(sources,bundle));});
for(const [name,file,change] of [
 ['computed ctx storage','src/host-adapter.mjs',s=>s+"\nctx['storage'].set('foreign',{});"],
 ['Reflect storage','src/host-adapter.mjs',s=>s+"\nReflect.get(ctx,'storage').set('foreign',{});"],
 ['self computed storage','src/pane.mjs',s=>s+"\nself[['local','Storage'].join('')].setItem('foreign','x');"],
 ['template RPC','src/host-adapter.mjs',s=>s+"\nconst rpc=`profiles.${'configure'}`;"],
 ['joined RPC','src/host-adapter.mjs',s=>s+"\nconst rpc=['profiles','configure'].join('.');"],
 ['pane fetch','src/pane.mjs',s=>s+"\nfetch('/write',{method:'POST'});"],
 ['aliased write','src/sections.mjs',s=>s+"\nconst leaked=storage;leaked.set('foreign',{});"],
 ['destructured write','src/sections.mjs',s=>s+"\nconst {set:write}=storage;write('foreign',{});"],
 ['store passed through helper','src/sections.mjs',s=>s+"\nfunction writeForeign(store){store.set('foreign',{});}writeForeign(storage);"],
 ['computed global storage','src/roster.mjs',s=>s+"\nglobalThis['local'+'Storage']['set'+'Item']('foreign','x');"],
 ['concatenated RPC method','src/host-adapter.mjs',s=>s+"\nconst rpc='profiles.'+'configure';"],
 ['foreign reader becomes writer','src/bots-layout-read.mjs',s=>s.replace('getItem','setItem')],
 ['QUICK layout key becomes foreign','src/sections.mjs',s=>s.replace("LAYOUT_KEY='quick-layout.v1'","LAYOUT_KEY='bot-sections-v1'")],
 ['extra foreign scoped write','src/sections.mjs',s=>s+"\nstorage.set('other-plugin',state);"],
 ['RPC capability enters layout','src/sections.mjs',s=>s+'\nhost.requestProfile();'],
 ['chat open enters drag callback','src/pane.mjs',s=>s.replace('const dragProps=(kind,id)=>({','const dragProps=(kind,id)=>({bad:()=>model.openBot(id),')],
 ['metadata helper enters roster','src/roster.mjs',s=>s+'\nsaveBotMeta();'],
 ['R10 X7 const-variable template RPC','src/host-adapter.mjs',s=>s+"\nconst m='configure';const rpc=`profiles.${m}`;"],
 ['R10 X7 concat RPC','src/host-adapter.mjs',s=>s+"\nconst rpc='profiles.'.concat('configure');"],
 ['R10 X7 enumerated ctx','src/host-adapter.mjs',s=>s+"\nfor(const door of Object.values(ctx))door?.set?.('foreign',{});"],
 ['R10 X7 sendBeacon','src/pane.mjs',s=>s+"\nnavigator.sendBeacon('/x','y');"],
 ['R10 X7 indexedDB','src/sections.mjs',s=>s+"\nindexedDB.open('foreign');"],
 ['R10 X7 image beacon','src/pane.mjs',s=>s+"\nnew Image().src='/x';"],
 ])test('R7 C12 rejects '+name,()=>{assert.throws(()=>verifyScope({...sources,[file]:change(sources[file])},bundle),/C12/);});
// R11 Y7: the R10 rules still reject run-time RPC prefixes and the new globals, but not harmless text or property names.
for(const [name,file,change] of [
 ['R11 Y7 template prefix completed with lowercase text','src/host-adapter.mjs',s=>s+"\nconst m='config';const rpc=`profiles.${m}ure`;"],
 ['R11 Y7 concat prefix with a variable','src/host-adapter.mjs',s=>s+"\nconst m='create';const rpc='session.'+m;"],
 ['R11 Y7 concat prefix with a variable and a method-like tail','src/host-adapter.mjs',s=>s+"\nconst m='config';const rpc='profiles.'+m+'ure';"],
 ['R11 Y7 navigator global still rejected','src/pane.mjs',s=>s+"\nconst n=navigator;n.sendBeacon('/x','y');"],
 ['R11 Y7 Image shorthand still rejected','src/pane.mjs',s=>s+"\nconst o={Image};new o.Image();"],
])test('R7 C12 rejects '+name,()=>{assert.throws(()=>verifyScope({...sources,[file]:change(sources[file])},bundle),/C12/);});
for(const [name,file,change] of [
 ['template text that cannot be a method name','src/pane.mjs',s=>s+"\nexport const ended=n=>`session.${n} ended`;"],
 ['concatenated text that cannot be a method name','src/pane.mjs',s=>s+"\nexport const ended2=n=>'profiles.'+n+' ended';"],
 ['a property named Image or navigator','src/pane.mjs',s=>s+"\nexport const pick=x=>[x.Image,x.navigator,x.indexedDB,x.EventSource,x.caches];"],
])test('R11 Y7 C12 accepts harmless '+name,()=>{assert.doesNotThrow(()=>verifyScope({...sources,[file]:change(sources[file])},bundle));});
for(const tail of ["const leaked=storage;leaked.set('foreign',{});","globalThis['local'+'Storage']['set'+'Item']('foreign','x');","const rpc='profiles.'+'configure';",'globalThis.localStorage.setItem("hermes.plugin.hermes-bots.bot-sections-v1","[]");','ctx.storage.set("foreign",{});','storage.remove("quick-layout.v1");','globalThis.localStorage.getItem("other-key");','requestProfile("profiles.configure");'])test('R7 C12 rejects bundled addition '+tail,()=>{assert.throws(()=>verifyScope(sources,bundle+tail),/C12/);});
