// Inputs are per copy in AUD. Keep unknown amounts distinct from explicit zero.
export function amount(v) {
  if (typeof v === 'string' && /^\d+(?:\.\d+)?$/.test(v.trim())) v = Number(v);
  return Number.isFinite(v) && v >= 0 ? v : null;
}
const cents = x => Math.round((x + Number.EPSILON) * 100);
const total = (v, q) => v == null || q == null ? null : cents(v) * q / 100;
const diff = (a,b) => a == null || b == null ? null : (cents(a)-cents(b))/100;
const sum = (rows,k) => rows.reduce((n,x) => n + cents(x[k]),0)/100;
// The price of this exact copy, or null when all there is is a stand-in: a graded card with no sales at its grade yet
// (shown at the raw price), or a Japanese card shown at the English price. A stand-in is fine as a guide to what a card
// might be worth, but profit worked out from it would be made up. 30 Dec 2026 (Lee): one rule for every profit figure in
// the app. Home and Collection used to count stand-ins and Profit & loss didn't, so their totals disagreed.
export const ownPrice = v => (!v || v.rawFor || /English price/i.test(v.src) ? null : amount(v.a));
// what you paid against what it's worth now, over the cards still owned. left = has a price paid, but no price of its own
export function onPaper(d, rows) {
  let paid = 0, worth = 0, n = 0, left = 0;
  for (const o of rows) {
    if (o.status === 'sold') continue;
    const x = sale(o);
    if (x.paid == null) continue;
    const now = total(ownPrice(d.ownVal(o)), x.q);
    if (now == null) { left++; continue; }
    paid += cents(x.paid); worth += cents(now); n++;
  }
  return { paid: paid / 100, worth: worth / 100, n, left, d: (worth - paid) / 100, p: paid ? ((worth - paid) / paid) * 100 : null };
}
export function sale(o) {
  const qty = amount(o.qty ?? 1);
  const q = Number.isSafeInteger(qty) && qty > 0 ? qty : null;
  const s = amount(o.soldFor), p = amount(o.paid);
  const got = total(s,q), paid = total(p,q);
  return {o,q,s,p,got,paid,d:diff(got,paid)};
}
export function totals(rows) {
  const known = rows.filter(x=>x.d != null);
  const received = rows.filter(x=>x.got != null);
  return {got:received.length ? sum(received,'got') : null,
    paid:known.length ? sum(known,'paid') : null, profit:known.length ? sum(known,'d') : null,
    unknown:rows.length-known.length};
}
export function saleDate(o) {
  const day = String(o.soldAt || '').slice(0,10);
  return /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0,10) === day ? day : '';
}
export function periodStart(day, period) {
  if (period === 'all') return '';
  if (period === 'fy') return (Number(day.slice(0,4)) - (day.slice(5,7) < '07' ? 1 : 0)) + '-07-01';
  return new Date(Date.parse(day)-29*86400000).toISOString().slice(0,10);
}
export function resale(value, fee, postage) {
  const f = amount(fee), p = amount(postage);
  if (value == null || f == null || f > 100 || p == null) return null;
  return (cents(value) - Math.round(cents(value)*f/100) - cents(p))/100;
}

export function insights(data,day,from) {
  const sales=[], held=[], review=[], groups=new Map(), sets=new Map(), history=[];
  let copies=0, priced=0, manual=0, undated=0, dated=0, tracked=0;
  for (const o of data.owned) {
    const x=sale(o), {q,paid}=x;
    if (o.status==='sold') {
      const date=saleDate(o);
      if (!date) undated++;
      if (date < from || date > day) continue;
      if (x.d == null) review.push({o,why:!q?'Check quantity':x.got==null?'Enter sale price':'Enter purchase cost'});
      else sales.push({...x,date});
      continue;
    }
    if (!q) { review.push({o,why:'Check quantity'}); continue; }
    copies+=q;
    const card=data.card(o.card), v=data.ownVal(o);
    if (o.card && o.lang && o.cond) {
      const key=JSON.stringify([o.card,o.lang,o.cond,o.kind||'']);
      const g=groups.get(key)||{o,count:0};
      g.count+=q;
      groups.set(key,g);
    }
    const own=ownPrice(v), guide=own==null && amount(v.a)!=null;
    const now=total(own,q);
    if (now==null || paid==null) review.push({o,why:guide?'Guide price only':now==null?'No current price':'Enter purchase cost'});
    if (now==null) continue;
    priced+=q;
    if (v.src==='your estimate') manual+=q;
    const key=card?.g ?? null;
    const set=data.cat?.byId?.[key];
    const group=sets.get(key)||{key,name:set?.name || card?.setName || key || 'Unassigned',value:0};
    group.value+=cents(now);
    sets.set(key,group);
    if (paid!=null) held.push({o,now,paid,d:diff(now,paid)});
    // Only use an observed starting price, never extrapolate a newly listed card.
    if (v.was && data.fx>0) {      // valued on its eBay sales: what they said on each day (src/recent.js soldBefore)
      const was=[];
      for(let a=30;a>0;a--) was.push(v.was(a));
      if (was.some(p=>p==null || cents(p*data.fx)<1)) continue;
      was.forEach((p,i)=>{ history[i]=(history[i]||0)+cents(p*data.fx)*q; });
      history[30]=(history[30]||0)+cents(now);
      tracked+=q;
      continue;
    }
    if (v.src==='TCGplayer' && data.fx>0 && card?.h?.length) {
      const points=card.h.filter(([a,p])=>Number.isInteger(a)&&a>0&&amount(p)>0).sort((a,b)=>b[0]-a[0]);
      const start=points.filter(([a])=>a>=30).pop();
      if (!start || start[0]>37 || !Number.isFinite(data.fx) || cents(start[1]*data.fx)<1) continue;
      const changes=points.filter(([a])=>a<30);
      let unit=start[1], i=0;
      for(let a=30;a>=0;a--) {
        while(i<changes.length && changes[i][0]>=a) unit=changes[i++][1];
        history[30-a]=(history[30-a]||0)+(a===0?cents(now):cents(unit*data.fx)*q);
      }
      tracked+=q;
    }
  }
  const months=[];
  for(let i=11;i>=0;i--){
    const dt=new Date(day.slice(0,7)+'-01');
    dt.setUTCMonth(dt.getUTCMonth()-i);
    const key=dt.toISOString().slice(0,7);
    if(key<from.slice(0,7)) continue;
    const rows=sales.filter(x=>x.date.startsWith(key));
    dated+=rows.length;
    months.push({key,label:'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[dt.getUTCMonth()],
      n:rows.length,v:sum(rows,'d'),got:sum(rows,'got'),paid:sum(rows,'paid')});
  }
  const sorted=Array.from(sets.values(),g=>({...g,value:g.value/100})).sort((a,b)=>b.value-a.value);
  const value=priced ? sum(sorted,'value') : null;
  const made=sum(sales,'d'), paper=sum(held,'d');
  const rank=rows=>[...rows].sort((a,b)=>b.d-a.d);
  const wins=rows=>rank(rows).filter(x=>x.d>0).slice(0,3);
  const losses=rows=>rank(rows).reverse().filter(x=>x.d<0).slice(0,3);
  return {sales,held,review,copies,priced,manual,undated,months,dated,tracked,history:history.map(v=>v/100),
    sets:sorted,value,duplicates:[...groups.values()].filter(g=>g.count>1).sort((a,b)=>b.count-a.count),
    made,paper,total:(cents(made)+cents(paper))/100,got:sum(sales,'got'),madePaid:sum(sales,'paid'),
    heldPaid:sum(held,'paid'),worth:sum(held,'now'),nSales:sales.length,
    best:wins(sales),worst:losses(sales),up:wins(held),down:losses(held)};
}
