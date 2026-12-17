import test from 'node:test';
import assert from 'node:assert/strict';
import {laborHours,expenseCoverage,milestones,monthlyChanges,balanceShock,futureSpend,parseFlows,reconcileFlows,parseLevels,compareBenchmarks,investmentStyle,wrapped,verifiedDay} from '../app/share-lab-model.mjs';
const h=[['2026-01-01',1000],['2026-01-02',1200],['2026-01-04',1500],['2026-01-05',1400]].map(([date,total_jpy])=>({date,total_jpy,complete:true,stale:false}));
test('labor and sequential expense allocation preserve sign and do not double-count',()=>{
 assert.equal(laborHours(-1000,500),-2);assert.equal(laborHours(1000,0),null);
 assert.deepEqual(expenseCoverage(1200,[50,75,0,100]).map(x=>x.covered),[50,50,0,0]);
 assert.equal(expenseCoverage(null,[1,2,3,4]),null);
});
test('milestones, shock and future spend are explicit assumptions',()=>{
 assert.equal(milestones(2e7).next,3e7);assert.equal(milestones(null),null);
 assert.deepEqual(balanceShock(1000,-30),{end:700,change:-300});
 assert.equal(balanceShock(1000,-100),null);
 assert.deepEqual(futureSpend(100,0,2),{value:2400,principal:2400});
 assert.ok(Math.abs(futureSpend(50000,5,20).value-20290224)<10000);
 assert.equal(futureSpend(null,5,20),null);
});
test('calendar and wrapped preserve gaps and reject duplicates',()=>{
 const m=monthlyChanges(h,'2026-01-05','2026-01');assert.equal(m[0].change,null);assert.equal(m[1].change,200);assert.equal(m[3].change,null);assert.equal(m[4].change,-100);assert.equal(m[5].change,null);
 assert.equal(monthlyChanges([...h,h[1]],'2026-01-05','2026-01')[1].change,null);
 const w=wrapped(h,'2026-01-05','2026');assert.equal(w.records,2);assert.equal(w.change,400);assert.equal(w.largest.change,200);assert.equal(w.count,4);
 assert.equal(wrapped(h,'2026-01-05','2025'),null);
});
test('actual cash flows reconcile; benchmark must use all same-date levels and explicit confirmation',()=>{
 const f=parseFlows('2026-01-02,100\n2026-01-05,-50');assert.equal(f.length,2);
 const b=reconcileFlows(h,'2026-01-05','2026-01-01','2026-01-05',f,true);assert.equal(b.net,50);assert.equal(b.residual,350);
 assert.equal(reconcileFlows(h,'2026-01-05','2026-01-01','2026-01-05',f,false),null);
 assert.equal(reconcileFlows(h,'2026-01-05','2026-01-01','2026-01-05',parseFlows('2026-01-01,100'),true),null);
 assert.equal(parseFlows('2026-02-30,100'),null);
 const levels=parseLevels('2026-01-01,100,100\n2026-01-02,100,200\n2026-01-05,200,100');
 assert.deepEqual(compareBenchmarks(b,'2026-01-01','2026-01-05',f,levels,true),{actual:1400,sp:2150,nasdaq:1000});
 assert.equal(compareBenchmarks(b,'2026-01-01','2026-01-05',f,levels,false),null);
 assert.equal(compareBenchmarks(b,'2026-01-01','2026-01-05',f,parseLevels('2026-01-01,100,100\n2026-01-05,200,100'),true),null);
 assert.equal(parseLevels('2026-01-01,0,100'),null);
 assert.equal(parseLevels('2026-01-01,100,100\n2026-01-01,100,100'),null);
});
test('style reconciles known product codes without claiming underlying exposure',()=>{
 const rows=[{symbol:'QQQ',curr_jpy:60},{symbol:'VYM',curr_jpy:20},{symbol:'OTHER',curr_jpy:20}];
 const s=investmentStyle(rows,100);assert.equal(s.label,'成長指数型');assert.equal(s.entries.reduce((a,b)=>a+b.value,0),100);
 assert.equal(investmentStyle(rows,1010),null);assert.equal(investmentStyle([{symbol:'OTHER',curr_jpy:100}],100).label,'分類対象不足');
 assert.equal(verifiedDay({}),null);
});
test('VT and SPYD are counted once in the correct product groups',()=>{
 const s=investmentStyle([{symbol:'VT',curr_jpy:60},{symbol:'SPYD',curr_jpy:40}],100);
 assert.equal(s.entries.find(x=>x.key==='broad').value,60);
 assert.equal(s.entries.find(x=>x.key==='income').value,40);
});
