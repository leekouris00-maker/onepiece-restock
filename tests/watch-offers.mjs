import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = name => readFileSync(new URL('../market-app/src/'+name+'.js', import.meta.url),'utf8');
const load = s => import('data:text/javascript;base64,'+Buffer.from(s).toString('base64'));
const {watchOffers, baskets, shippingCents}=await load(source('watchOffers'));
const {shopPlan}=await load(source('shopprices').replace("import { getFile } from './files';",'const getFile=fetch;'));
const now=1800000000, ms=now*1000;
const card={k:'t:1',num:'OP01-016',n:'Nami'};
const lead={id:'v1|123456789123|0',url:'https://www.ebay.com.au/itm/123456789123',lang:'en',lang_by:'title',num:card.num,card:card.k,
  title:'Nami OP01-016 English',pcheck:{v:'match',name:'Nami'},tr:{g:'B',w:['nosales']},price:20,post:3,gst:2.3,total:25.30,seen:now};
const watched=[{card,f:{deal_below:'25.30'}}];
const run=(delta={},feed={})=>watchOffers({updated:now,items:[{...lead,...delta}],...feed},watched,[],ms);
test('uses delivered cents, including GST and postage',()=>{
  assert.equal(run().rows[0].within,true);
  assert.equal(run({post:3.01,total:25.31}).rows[0].within,false);
  assert.equal(run().rows[0].verified,false);
});
test('stale or future feeds withheld',()=>{
  for(const updated of [now-10801,now+100,undefined]) assert.equal(run({},{updated}).stale,true);
});
test('rejects risk flags, unknown amounts, languages, old observations and wrong product IDs',()=>{
  for(const x of [{tr:{g:'C'}},{tr:{g:'B',w:['cheap']}},{post_guess:true},{lang_by:'seller'},{lang:'ja'},
    {seen:now-21601},{card:'t:2'},{post:null},{price:-1},{total:30},{pcheck:{v:'unsure'}},
    {url:'https://example.com/itm/123456789123'},{id:'xxx'},{gone:true}]) assert.equal(run(x).rows.length,0);
});
test('Japanese labels must resolve uniquely across the full catalogue',()=>{
  const c={...card,jp:true,k:'j:OP01-016_p1',ver:'Parallel'};
  const jp={...lead,lang:'ja',card:null,pcheck:{v:'match',name:'Nami (Parallel)'}};
  const match=list=>watchOffers({updated:now,items:[jp]},[{card:c,f:{}}],list,ms).rows;
  assert.equal(match([c]).length,1);
  assert.equal(match([c,{...c,k:'j:OP01-016_p2'}]).length,0);
  assert.equal(match([{...c,ver:'Parallel 2'}]).length,0);
});
test('only a current evidence-backed pick gets the badge',()=>{
  const pick={...lead,photo:'match',evidence_version:1,sale_ids:['1','2','3'],checked:now,printing_key:'t:1'};
  assert.equal(run({},{pick}).rows[0].verified,true);
  assert.equal(run({},{pick:{...pick,evidence_version:2,sellers_named:0}}).rows[0].verified,true);
  for(const v of [3,4]) assert.equal(run({},{pick:{...pick,evidence_version:v,sellers_named:0}}).rows[0].verified,true);
  for(const change of [{sale_ids:['1','1','2']},{checked:now-10801},{printing_key:'t:2'},{photo:'unsure'},{evidence_version:99},{evidence_version:undefined}])
    assert.equal(run({},{pick:{...pick,...change}}).rows[0].verified,false);
});
test('cheapest eligible lead per card',()=>{
  const lower={...lead,id:'v1|999999999999|0',url:'https://www.ebay.com/itm/999999999999',price:17,total:22.30};
  const rows=run({},{items:[lead,lower]}).rows;
  assert.equal(rows.length,1);assert.equal(rows[0].cost,2230);
});
const shop=(name,age=0)=>({name,base:'https://'+name+'.example',read:now-age});
const data={shops:[shop('a'),shop('b'),shop('c',37*3600)],cards:{
  A:[[0,5,'card-a',100,''],[1,12,'card-a',200,''],[2,1,'card-a',201,'']],
  B:[[0,17,'card-b',101,''],[1,4,'card-b',202,'']]
}};
const plan=shopPlan(data,[{num:'a',n:1},{num:'A',n:1},{num:'B',n:1},{num:'C',n:1}],ms);
const fees=(a,b)=>({'https://a.example':a,'https://b.example':b});
test('merge repeats and disclose missing cards',()=>{
  assert.equal(plan[0].lines[0].n,2); assert.equal(plan[0].missing.length,1);
  assert.equal(plan[0].of,4);
});
test('split basket saves after charging each shop once',()=>{
  const r=baskets(plan,fees('2','3.50'));
  assert.equal(r.shops.length,2); assert.equal(r.winner.total,1950);
  assert.equal(r.saving,950); assert.equal(r.covered,2);
});
test('postage reverses the winner',()=>{
  const r=baskets(plan,fees('1','20'));
  assert.equal(r.winner.groups.length,1); assert.equal(r.winner.total,2800);assert.equal(r.saving,0);
});
test('missing postage never silently becomes free',()=>{
  const r=baskets(plan,fees('0',''));
  assert.equal(r.delivered,false);assert.equal(r.saving,null);assert.equal(r.winner.subtotal,1400);
  assert.equal(shippingCents('0'),0);
  for(const val of ['-2','abc','',null,'1.234']) assert.equal(shippingCents(val),null);
});
test('do not invent a winner when three shops are needed',()=>{
  const p=['A','B','C'].map(num=>({lines:[{num,cost:2}],base:num}));
  assert.equal(baskets(p).winner,undefined);
});
test('bad URLs, future timestamps and unsafe cart IDs',()=>{
  const bad={shops:[shop('a'),shop('b',-100),{...shop('c'),base:'https://fake.example/path'}],
    cards:{A:[[0,8,'../bad',11],[1,2,'real',99],[2,3,'real',111]]}};
  assert.equal(shopPlan(bad,[{num:'A',n:1}],ms).length,0);
  bad.cards.A[0]=[0,5,'real',Number.MAX_SAFE_INTEGER+1];
  assert.equal(shopPlan(bad,[{num:'A',n:1}],ms)[0].cart,null);
});
