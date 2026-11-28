import { createRequire } from 'node:module';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import {verifyScope} from './verify-scope.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const local=createRequire(new URL('../package.json',import.meta.url));
let esbuild;
try {esbuild=local('esbuild');}
catch {esbuild=createRequire((process.env.HERMES_DESKTOP_DIR||(process.env.HOME+'/.hermes/hermes-agent/apps/desktop'))+'/package.json')('esbuild');}
const allowed=['@hermes/plugin-sdk','react','react/jsx-runtime'];
const result=await esbuild.build({absWorkingDir:root,entryPoints:['src/plugin-entry.mjs'],outfile:'dist/plugin.js',bundle:true,format:'esm',platform:'browser',target:'es2022',external:allowed,metafile:true,sourcemap:false,legalComments:'none'});
assert.deepEqual(await readdir(new URL('../dist/',import.meta.url)),['plugin.js']);
const outputs=Object.keys(result.metafile.outputs);assert.deepEqual(outputs,['dist/plugin.js']);
const imports=result.metafile.outputs[outputs[0]].imports;
assert.ok(imports.every(i=>i.external && allowed.includes(i.path)));
assert.deepEqual([...new Set(imports.map(i=>i.path))].sort(),[...allowed].sort());
const file=new URL('../dist/plugin.js',import.meta.url), source=await readFile(file);
execFileSync(process.execPath,['--check',fileURLToPath(file)],{cwd:root});
assert.ok(!source.toString().includes('active'+'SessionId'));
const sources=Object.fromEntries(await Promise.all(Object.keys(result.metafile.inputs).filter(p=>p.startsWith('src/')).map(async p=>[p,await readFile(new URL('../'+p,import.meta.url),'utf8')])));
const scoped=verifyScope(sources,source.toString());
for(const token of ['session.title','prompt.submit','newChat(','localStorage','hermes.plugin.','profiles.configure','set_asset','setInterval'])assert.ok(!scoped.includes(token),`Forbidden AD-9/AD-B10 token: ${token}`);
const methods=[...new Set([...source.toString().matchAll(/["']((?:session|profiles)\.[a-z_]+)["']/g)].map(m=>m[1]))].sort();
assert.ok(methods.every(method=>['session.create','session.info','profiles.list','profiles.get_asset'].includes(method)),`Forbidden gateway method: ${methods}`);
const core=await readFile(new URL('../src/quick-core.mjs',import.meta.url),'utf8');
const reduceViewSource=core.slice(core.indexOf('function reduceView('),core.indexOf('export function documentOf('));
assert.equal(createHash('sha256').update(reduceViewSource).digest('hex'),'1c1bdebefe7884bd028ef19669ebe9a04d5050c525a38e42df2dcd8920abb146','reduceView changed from shipped 98c81a02 source');
// Pin the exact create payload, not just a keyword scan of unrelated UI titles.
const adapter=await readFile(new URL('../src/host-adapter.mjs',import.meta.url),'utf8');
assert.match(adapter,/const params=\{source:'desktop',profile:owner\.profile,request_id:requestId\};/);
assert.match(source.toString(),/const params = \{ source: "desktop", profile: owner\.profile, request_id: requestId \};/);
execFileSync(process.execPath,['--import','./test/stubs/register.mjs','--input-type=module','-e',"import p from './dist/plugin.js'; if(p.id!=='hermes-quick-tab'||typeof p.register!=='function')throw Error('invalid default export');"],{cwd:root});
// The Hermes desktop installer (Plugins page, GitHub link) loads desktop/plugin.js; keep it byte-identical to dist.
await mkdir(new URL('../desktop/',import.meta.url),{recursive:true});await writeFile(new URL('../desktop/plugin.js',import.meta.url),source);
console.log(`G3 PASS: one ESM file; syntax; allowed imports; default id/register; stored-id-only`);
console.log(`sha256=${createHash('sha256').update(source).digest('hex')} size=${source.length} bytes`);
