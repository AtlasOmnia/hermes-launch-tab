import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
let ts;try{ts=createRequire(new URL('../package.json',import.meta.url))('typescript');}catch{ts=createRequire((process.env.HERMES_DESKTOP_DIR||(process.env.HOME+'/.hermes/hermes-agent/apps/desktop'))+'/package.json')('typescript');}
const methods=new Set(['session.create','session.info','profiles.list','profiles.get_asset']);
function constant(node){
 if(ts.isStringLiteralLike(node))return node.text;
 if(ts.isParenthesizedExpression(node))return constant(node.expression);
 if(ts.isTemplateExpression(node)){let value=node.head.text;for(const span of node.templateSpans){const part=constant(span.expression);if(part===undefined)return;value+=part+span.literal.text;}return value;}
 if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==='join'&&ts.isArrayLiteralExpression(node.expression.expression)){
  const parts=node.expression.expression.elements.map(constant),separator=node.arguments.length?constant(node.arguments[0]):',';if(separator!==undefined&&parts.every(p=>p!==undefined))return parts.join(separator);
 }
 if(ts.isBinaryExpression(node)&&node.operatorToken.kind===ts.SyntaxKind.PlusToken){const a=constant(node.left),b=constant(node.right);if(a!==undefined&&b!==undefined)return a+b;}
}
// Constant text that follows a prefix literal: template span literals, or later string operands of its + chain.
function tail(node){
 if(ts.isTemplateExpression(node))return node.templateSpans.map(span=>span.literal.text);
 let top=node;while(ts.isBinaryExpression(top.parent)&&top.parent.operatorToken.kind===ts.SyntaxKind.PlusToken)top=top.parent;
 const parts=[];(function flat(n){if(ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.PlusToken){flat(n.left);flat(n.right);}else parts.push(n);})(top);
 return parts.slice(parts.indexOf(node)+1).filter(n=>ts.isStringLiteralLike(n)).map(n=>n.text);
}
export function verifyAst(file,source){
 if(file==='src/bots-layout-read.mjs')return; // Independently byte-pinned by verifyScope.
 const bundled=file==='bundle';
 const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
 assert.equal(ast.parseDiagnostics.length,0,'C12 source must parse: '+file);
 const fail=message=>assert.fail('C12 '+message+' in '+file);
 function storeAccess(base){
  const member=base.parent;
  if(!ts.isPropertyAccessExpression(member)||member.expression!==base)fail('storage must not escape to an alias/helper');
  const call=member.parent;
  if(!ts.isCallExpression(call)||call.expression!==member)fail('storage methods must not escape');
  const name=member.name.text,arg=call.arguments[0];
  const expected=(file==='src/host-adapter.mjs'||bundled&&ts.isPropertyAccessExpression(base))?'STORAGE_KEY':(file==='src/sections.mjs'||bundled)?'LAYOUT_KEY':null;
  if(!expected||!['get','set'].includes(name)||!arg||!ts.isIdentifier(arg)||arg.text!==expected)fail('non-QUICK storage capability');
 }
 function visit(node){
  const value=constant(node);
  if(value!==undefined){
   if(/^(?:session|profiles)\.[a-z_]+$/.test(value)&&!methods.has(value))fail('forbidden assembled RPC '+value);
   if(value.includes('hermes.plugin.')||value==='localStorage'||value==='sessionStorage')fail('assembled foreign storage');
  }
  if(ts.isElementAccessExpression(node)&&constant(node.argumentExpression)==='storage')fail('computed storage capability');
  // R10 X7: an RPC namespace prefix completed at run time (template with a variable, concat, joins of variables).
  // R11 Y7: text that follows the prefix with a character no method name has (space, punctuation) cannot form a method.
  const head=ts.isTemplateExpression(node)?node.head.text:ts.isStringLiteralLike(node)?node.text:undefined;
  if(head!==undefined&&/^(?:session|profiles)\.[a-z_]*$/.test(head)&&!methods.has(constant(node))&&!tail(node).some(text=>/[^\w.]/.test(text)))fail('RPC method assembled from a prefix');
  if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&ts.isIdentifier(node.expression.expression)&&node.expression.expression.text==='Object'&&node.arguments.some(a=>ts.isIdentifier(a)&&a.text==='ctx'))fail('enumerated ctx capability');
  // R11 Y7: the names added in R10 are rejected as references, not as property names of another object (x.Image).
  const member=Boolean(node.parent)&&ts.isPropertyAccessExpression(node.parent)&&node.parent.name===node;
  if(ts.isIdentifier(node)&&(['globalThis','window','document','self','Reflect','fetch','XMLHttpRequest','WebSocket','eval','Function'].includes(node.text)||!member&&['navigator','indexedDB','Image','EventSource','caches'].includes(node.text)))fail('dynamic/global capability');
  if(ts.isIdentifier(node)&&node.text==='storage'){
   const p=node.parent;
   if(ts.isPropertyAccessExpression(p)&&p.name===node){
    if(!ts.isIdentifier(p.expression)||p.expression.text!=='ctx'||!bundled&&file!=='src/host-adapter.mjs')fail('unexpected storage owner');
    const field=p.parent;
    if(ts.isPropertyAssignment(field)&&field.initializer===p){
     const call=field.parent?.parent;
     if(field.name.getText(ast)!=='storage'||!call||!ts.isCallExpression(call)||call.expression.getText(ast)!=='createQuickLayout')fail('storage injection escape');
    }else storeAccess(p);
   }else if(ts.isPropertyAccessExpression(p)&&p.expression===node){
    if(!bundled&&file!=='src/sections.mjs')fail('unexpected bare storage');storeAccess(node);
   }else if(ts.isBindingElement(p)&&p.name===node){
    const parameter=p.parent?.parent,fn=parameter?.parent;
    if(!bundled&&file!=='src/sections.mjs'||!parameter||!ts.isParameter(parameter)||fn?.name?.text!=='createQuickLayout')fail('storage binding escape');
   }else if(ts.isPropertyAssignment(p)&&p.name===node){
    if(p.initializer.getText(ast)!=='ctx.storage'||!bundled&&file!=='src/host-adapter.mjs')fail('storage field alias');
   }else fail('storage alias/destructure/helper escape');
  }
  if(file==='src/sections.mjs'&&ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&['set','remove','delete','clear'].includes(node.expression.name.text)){
   if(node.expression.getText(ast)!=='storage.set')fail('aliased layout write');
  }
  ts.forEachChild(node,visit);
 }
 visit(ast);
}
