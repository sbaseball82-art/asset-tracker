import test from 'node:test';
import assert from 'node:assert/strict';
import {wholeInput,fundValue,targetPoints,reachWeight,purchaseBase,scenario} from '../app/purchase-model.mjs';

const now=Date.parse('2026-07-04T03:00:00Z');
const row=(symbol,curr_jpy,category='fund')=>({symbol,curr_jpy,category,curr_date:'2026-07-03',stale:false,missing:false});
function fixture() {
  return {schema_version:1,complete:true,status:'ok',total_jpy:1000,date:'2026-07-04',
    updated_at:new Date(now).toISOString(),holdings:[
      row('VTI',600,'etf'),row('QQQ',100,'etf'),row('89311265',200),row('29313233',100)
    ]};
}

test('integer yen accepts Japanese digits, rejecting partial numeric input and incorrect comma placement',()=>{
  assert.equal(wholeInput('　１，２３４，５６７ '),1234567);
  assert.equal(wholeInput('0'),0);
  assert.equal(wholeInput('100000000000'),1e11);
  for (const raw of ['-2','1.5','1,2','12,1234','01,234','1e3','¥1','3 4','100000000001','',null,1])
    assert.equal(wholeInput(raw),null);
  assert.equal(targetPoints('１２．３４'),1234);
  assert.equal(targetPoints('0.01'),1);
  assert.equal(targetPoints('7.1'),710);
  for (const raw of ['100','10%','0','7.777','','-5','1e1']) assert.equal(targetPoints(raw),null);
});

test('fund quote per ten thousand uses whole yen half up even at the large boundary',()=>{
  assert.equal(fundValue(600000,12000),720000);
  assert.equal(fundValue(1,4999),0);
  assert.equal(fundValue(1,5000),1);
  assert.equal(fundValue(1e11,10000),1e11);
  for (const p of [[null,1],[1,0],[0,1],[-1,2],[1,2.9],[1e11,10001]]) assert.equal(fundValue(...p),null);
});

test('target inversion includes the enlarged denominator and rounds only the final amount upward',()=>{
  assert.equal(reachWeight(400,1000,5000),200);
  assert.equal(reachWeight(600,1000,5000),0);
  assert.equal(reachWeight(0,1000,2500),334);
  assert.equal(reachWeight(400,1000,10000),null);
  assert.equal(reachWeight(0,1e11,1),null);
  for (const t of [1,10,1234,5000,7501,9999]) for (const n of [0,20,123,555,1000]) {
    const extra=reachWeight(n,1000,t);
    assert.ok((n+extra)*10000>=(1000+extra)*t);
    if (extra>0) assert.ok((n+extra-1)*10000<(1000+extra-1)*t);
  }
});

test('rejects inconsistent snapshots, unsupported or stale prices and unresolved flags',()=>{
  const s=fixture();
  assert.ok(purchaseBase(s,now));
  assert.equal(purchaseBase(s,now+4*86400000+1),null);
  for (const patch of [{complete:false},{status:'degraded'},{total_jpy:1001},{date:'2026-07-05'},
    {updated_at:'bad'},{date:'2026-02-30'},{schema_version:2},{holdings:[]}]) assert.equal(purchaseBase({...s,...patch},now),null);
  for (const patch of [{missing:true},{stale:true},{stale:null},{missing:undefined},{category:'dc'},
      {symbol:'QQQ'},{curr_date:'2026-06-28'},{curr_date:'2026-07-05'},{curr_date:null},{curr_jpy:599.99}]) {
    const t=fixture();
    Object.assign(t.holdings[0],patch);
    assert.equal(purchaseBase(t,now),null);
  }
});

test('additions are counted once, remain local, and reconcile before and after grouping',()=>{
  const s=fixture(),base=purchaseBase(s,now);
  const additions=new Map([['89311265',300],['VTI',100]]);
  additions.set('89311265',200);
  const g=scenario(base,additions,'grouped',500),i=scenario(base,additions,'individual',500);
  assert.deepEqual([g.total,g.added,g.left,g.rows.length],[1300,300,200,2]);
  const q=g.rows.find(r=>r.label==='NASDAQ100');
  assert.deepEqual([q.before,q.after,q.beforePct,q.extra],[400,600,40,200]);
  assert.ok(Math.abs(q.delta-(600/1300*100-40))<1e-12);
  assert.equal(i.rows.length,4);
  assert.equal(i.rows.find(r=>r.symbols.includes('QQQ')).after,100);
  for (const view of [g,i]) {
    assert.equal(view.rows.reduce((sum,r)=>sum+r.after,0),view.total);
    assert.ok(Math.abs(view.rows.reduce((sum,r)=>sum+r.delta,0))<1e-10);
  }
  assert.deepEqual(s,fixture());
  assert.deepEqual(base,purchaseBase(s,now));
  assert.equal(scenario(base,additions,'grouped',299),null);
  assert.equal(scenario(base,additions,'grouped',300).left,0);
  assert.equal(scenario(base,additions,'grouped').left,null);
  for (const pair of [['missing',1],['QQQ',1e11],['QQQ',-1],['QQQ',0],['QQQ',null],['QQQ',1.5]])
    assert.equal(scenario(base,new Map([pair]),'individual'),null);
});
