// Bundles the poster's own drawing code for preview.html. Needs esbuild (npm i esbuild, anywhere node can find it).
import { build } from 'esbuild'; import fs from 'fs';
const R=new URL('../../../', import.meta.url).pathname;
const ids=['rookie','supernova','worstgen','warlord','emperor','king'];
await build({entryPoints:[R+'src/posterart.js'],bundle:true,format:'iife',globalName:'PA',outfile:new URL('./pa.js', import.meta.url).pathname,loader:{'.js':'jsx'},plugins:[{name:'s',setup(b){
 b.onResolve({filter:/\.\/ocr$|posterassets$|rankassets$/},a=>({path:a.path,namespace:'stub'}));
 b.onLoad({filter:/.*/,namespace:'stub'},a=>({contents:a.path.includes('ocr')?"export const siteBase=()=>'/';":a.path.includes('posterassets')?"export const frameArtUrl=id=>(window.FRAMES_HAVE||[]).includes(id)?'/assets/poster/frame_'+id+'.webp':null; export const plateUrl=n=>'/assets/poster/plate_'+n+'.webp';":"export const rankArtUrls=id=>({medal:'/assets/ranks/'+id+'.webp',plate:'/assets/ranks/'+id+'_plate.webp'});"}));
}}]});
