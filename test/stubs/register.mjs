import { registerHooks } from 'node:module';
const urls={ '@hermes/plugin-sdk':new URL('./sdk.mjs',import.meta.url).href, 'react':new URL('./react.mjs',import.meta.url).href, 'react/jsx-runtime':new URL('./jsx.mjs',import.meta.url).href };
registerHooks({resolve(specifier,context,next){return urls[specifier]?{url:urls[specifier],shortCircuit:true}:next(specifier,context);}});
