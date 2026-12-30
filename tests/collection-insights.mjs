import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const file = new URL('../market-app/src/collectionInsights.js', import.meta.url);
const {insights,periodStart,saleDate,sale,totals,resale} = await import('data:text/javascript;base64,'+readFileSync(file).toString('base64'));
const day='2026-07-01';
const base={card:'t:1',lang:'EN',cond:'NM',paid:80,qty:2,a:100};
const sold={...base,status:'sold',soldFor:90,soldAt:day};
const run=(owned,from='',h=[])=>insights({owned,fx:2,card:()=>({g:1,h}),ownVal:o=>({a:o.a,src:'TCGplayer',...o.quote})},day,from);
test('incomplete rows cannot manufacture losses',()=>{
 const r=run([{...base,a:null},{...sold,soldFor:''},{...base,paid:null}]);
 assert.equal(r.review.length,3); assert.equal(r.down.length+r.worst.length,0);
 assert.equal(r.value,200); assert.equal(r.paper,0);
});
test('explicit zero, quantities and decimal amounts',()=>{
 assert.equal(sale({...sold,soldFor:0}).d,-160);
 assert.equal(sale({...sold,paid:'0',soldFor:'1.12'}).d,2.24);
 assert.equal(sale({...sold,qty:-1}).d,null);
 assert.equal(sale({...sold,soldFor:' '}).d,null);
});
test('matched costs and gross receipts use separate coverage',()=>{
 assert.deepEqual(totals([sold,{...sold,paid:null},{...sold,soldFor:null}].map(sale)),{got:360,paid:160,profit:20,unknown:2});
 assert.equal(totals([sale({...sold,soldFor:null})]).profit,null);
});
test('financial year and inclusive trailing days',()=>{
 assert.equal(periodStart('2026-06-30','fy'),'2025-07-01');
 assert.equal(periodStart(day,'fy'),day);
 assert.equal(periodStart(day,'30'),'2026-06-02');
 assert.equal(run([sold,{...sold,soldAt:'2026-06-30'},base],day).made,20);
});
test('unknown dates only count all time',()=>{
 const old={...sold,soldAt:null,updated:day};
 assert.equal(saleDate({soldAt:'2026-02-30'}),'');
 assert.equal(run([old],day).nSales,0);
 const r=run([old,sold]); assert.equal(r.made,40); assert.equal(r.months.at(-1).v,20);
});
test('language guides and raw fallbacks excluded, manual valuation labelled',()=>{
 const r=run([{...base,quote:{src:'TCGplayer English price, no Japanese price yet'}},{...base,quote:{rawFor:'PSA 10'}},{...base,quote:{src:'your estimate'}}]);
 assert.equal(r.priced,2); assert.equal(r.manual,2); assert.equal(r.value,200);
});
test('duplicates separated by printing, language and condition',()=>{
 const x={...base,qty:1};
 const r=run([x,x,{...x,card:'t:2'},{...x,lang:'JP'},{...x,cond:'LP'},sold]);
 assert.deepEqual(r.duplicates.map(g=>g.count),[2]);
 assert.equal(r.sets[0].value,500); assert.equal(r.total,120);
});
test('starting quote required and latest price carried across gaps',()=>{
 assert.equal(run([base],'',[[29,12]]).tracked,0);
 const h=run([base],'',[[32,20],[2,40]]).history;
 assert.deepEqual([h.length,h[0],h[27],h[28],h[30]],[31,80,80,160,200]);
});
test('net proceeds require explicit inputs',()=>{
 assert.equal(resale(200,'10','5'),175);
 for(const v of ['','-2','101','x']) assert.equal(resale(200,v,0),null);
 assert.equal(resale(null,0,0),null);
});
test('best and worst lots use dollar change times quantity',()=>{
 const r=run([base,{...base,a:20},sold,{...sold,soldFor:70}]);
 assert.deepEqual([r.up[0].d,r.down[0].d,r.best[0].d,r.worst[0].d],[40,-120,20,-20]);
});
test('a card valued on eBay sales uses what they said each day, and waits for a month of them',()=>{
 const was=a=>a>=10?40:50;
 const r=run([{...base,a:100,quote:{src:'eBay recent sales',was}}]);
 assert.equal(r.tracked,2); assert.equal(r.history[0],160); assert.equal(r.history[25],200); assert.equal(r.history[30],200);
 assert.equal(run([{...base,quote:{src:'eBay recent sales',was:a=>a>20?null:50}}]).tracked,0);
});
