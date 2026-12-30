import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../'+path, import.meta.url), 'utf8');
const load = file => import('data:text/javascript;base64,' + Buffer.from(read('market-app/src/'+file+'.js')).toString('base64'));
const { verdict, fromText, fromEbay } = await load('dealcheck');
const { uniquePicture, selectSale, saleSummary, displayableSale } = await load('printingSafety');
const { mergeComps } = await load('comps');
const rules = JSON.parse(read('deal_check.json')).rules;
const prices = { rules, printingSchema: 2, cards: {
  'en|OP01-016|': ['t:1','Nami',70,[70,6,65,75],[[10,'rival','123']], [['t:2','Nami (Gift Collection)',100,[100,6,90,105],'Gift']], 'Romance Dawn'],
  'ja|EB05-055|aa':[null,'Nami',null,[81.17,10,62,109],null],
  'en|OP09-004|sp':['t:3','Shanks (SP)',70,null,[[10,'rival','123']]],
}};
const nami = fromText('Nami OP01-016 English',60,0,false,rules);
const picture = {status:'match',k:'t:2',group:['t:2'],drawing:['t:1','t:2'],compared:2};
const keys=['t:1','t:2'];
const sale = {v:3,median:45,count:5,sales:[{price:45}]};

test('ambiguous English card waits for selection',()=>{
  const r=verdict(nami,prices);
  assert.equal(r.why,'ambiguous'); assert.equal(r.worth,null); assert.equal(r.card.k,null);
  assert.equal(r.versions.length,2);
});
test('manual choice uses its own median and drops pooled asks',()=>{
  const r=verdict(nami,prices,{k:'t:2'});
  assert.equal(r.worth,100); assert.equal(r.asking,null);
  assert.equal(verdict(nami,prices,{k:'t:1'}).worth,70);
});
test('uncertain photograph cannot confirm a printing',()=>{
  assert.equal(verdict(nami,prices,{photo:{uncertain:true}}).v,'cant');
  assert.equal(verdict(nami,prices,{photo:{other:'SP'}}).why,'photo');
});
test('old shared prices wait for a rebuilt table',()=>{
  assert.equal(verdict(nami,{...prices,printingSchema:1},{k:'t:2'}).why,'stale');
});
test('Japanese aggregate cannot identify the printing',()=>{
  const r=verdict(fromText('Nami EB05-055 Parallel Japanese',50,0,false,rules),prices);
  assert.equal(r.v,'cant'); assert.equal(r.sold,null);
});
test('seller country is insufficient and mixed language blocks eBay',()=>{
  assert.equal(verdict({...nami,title:'Nami OP01-016',country:'JP'},prices).why,'language');
  const x=fromEbay({title:'Nami OP01-016 English Japanese',country:'AU',aspects:[{name:'Language',value:'English'}],post:0,price:30},rules);
  assert.equal(verdict(x,prices).why,'conflict');
});
test('delivery and auction guards',()=>{
  for(const change of [{auction:true},{ended:true},{postGuess:true},{total:NaN},{total:0},{group:true}])
    assert.equal(verdict({...nami,...change},prices).why,'delivery');
});
test('asks alone cannot establish overpricing',()=>{
  const r=verdict(fromText('Shanks SP OP09-004 English',75,0,false,rules),prices);
  assert.equal(r.why,'nosales');assert.equal(r.v,'cant');
});
test('weak stamp, shared art and partial catalogue never auto-add',()=>{
  for(const delta of [{},{by:'part',sure:1.4},{status:'off'},{compared:1, drawing:['t:2']}])
    assert.equal(uniquePicture({...picture,...delta},keys),null);
  assert.equal(uniquePicture({...picture,by:'part',sure:1.6},keys),'t:2');
});
test('a previous card cannot leak its sales into the new card',()=>{
  assert.equal(selectSale({k:'t:2'},null,{key:'t:1',entry:sale}),null);
  assert.equal(selectSale({k:'t:1'},null,{key:'t:1',entry:sale}),sale);
});
test('legacy DON and unchecked special products withheld',()=>{
  assert.equal(displayableSale({t:'don'},{...sale,v:2}),null);
  assert.equal(displayableSale({t:'don'},sale),sale);
  // 20 Dec 2026, integrating with master's title check for these cards (ebay_comps.extra_sale_why, v 3): an entry
  // from before that check stays withheld, one looked up with it is shown.
  assert.equal(displayableSale({k:'t:x-nike-ope-ja',x:true},{...sale,v:2}),null);
  assert.equal(displayableSale({k:'t:x-nike-ope-ja',x:true},{...sale,v:2,dc:1}),null);
  assert.equal(displayableSale({k:'t:x-nike-ope-ja',t:'don',x:true},sale),sale);
});
test('priced summaries need provenance and never invent detail rows',()=>{
  const entry = {check:true,source_key:'ja|OP12-031|aa',v:3,count:5,median:28};
  assert.equal(saleSummary(entry),true); assert.equal(saleSummary({...entry,sales:[{}]}),false);
  assert.equal(saleSummary({...entry,source_key:null}),false);
  assert.equal(mergeComps({a:{v:1,median:70}},{a:entry}).a,entry);
});

test('collection estimates require at least three prices and reject contradictory detail', async () => {
  const { collectionEvidence } = await load('printingSafety');
  const row = { count: 3, median: 50 };
  const sales = [1,2,3].map(i => ({ url: 'https://www.ebay.com/itm/10000000000'+i, price: 50 }));
  assert.ok(collectionEvidence({...row, sales}));
  for (const count of [0,1,2]) assert.ok(!collectionEvidence({...row, count}));
  assert.ok(!collectionEvidence({...row, sales: [sales[0],sales[0],sales[1]]}));
  // 30 Dec 2026: an accepted offer is left out of the count, it no longer throws the whole card out
  assert.ok(collectionEvidence({...row, sales: [...sales, {...sales[0], offer: true}]}));
  assert.ok(!collectionEvidence({...row, sales: sales.map((s,i) => ({...s, offer: i===0}))}));
  assert.ok(collectionEvidence({...row, sales: sales.map(s => ({...s, offer: true})), firm: {n:3}}));
  assert.ok(!collectionEvidence({...row, sales: [...sales, {...sales[0], price: 0}]}));
});
