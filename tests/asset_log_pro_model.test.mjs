import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAmount,registeredTotal,investmentCapacity,project,hitYear,instrumentLabel,allocationGroups,historyWindow,historyStats,balanceDrawdown,allocationConcentration} from '../app/model.mjs';
test('missing and zero differ',()=>{assert.equal(parseAmount(''),null);assert.equal(parseAmount('0'),0);assert.equal(parseAmount('-1'),null);assert.equal(parseAmount('Infinity'),null);});
test('additional assets require explicit no-duplicate confirmation',()=>{assert.equal(registeredTotal(30000000,[100,null],false),null);assert.equal(registeredTotal(30000000,[100,null],true),31000000);assert.equal(registeredTotal(30000000,[null],true),null);assert.equal(registeredTotal(null,[100],true),null);});
test('income capacity can be negative',()=>{assert.equal(investmentCapacity(100,120),-20);assert.equal(investmentCapacity(100,null),null);});
test('year-end contribution and goals',()=>{const s=project(30000000,500,0,20);assert.equal(s[1],35000000);assert.equal(hitYear(s,100000000),14);assert.equal(hitYear(s,200000000),null);assert.equal(hitYear(s,30000000),0);assert.equal(project(100,0,10,1)[1],110.00000000000001);});
test('invalid assumptions',()=>{assert.equal(project(null,100,5),null);assert.equal(project(100,0,null),null);assert.equal(project(100,-1,5),null);assert.equal(project(100,0,31),null);});

test('fund display aliases preserve distinct Nasdaq funds and use correct AI label',()=>{assert.equal(instrumentLabel('04311181'),'FANG+');assert.equal(instrumentLabel('89311199'),'S&P500');assert.equal(instrumentLabel('8931224C'),'SCHD');assert.equal(instrumentLabel('79314186'),'イノベーションAI');assert.notEqual(instrumentLabel('29313233'),instrumentLabel('89311265'));assert.equal(instrumentLabel('VTI'),'VTI');assert.equal(instrumentLabel('12345678',[{symbol:'12345678',category:'fund',name:'新規投信'}]),'新規投信');assert.equal(instrumentLabel('UNKNOWN'),'UNKNOWN');});

test('allocation groups only the three explicit Nasdaq products and shows all others',()=>{
 const rows=[['QQQ',1685080],['29313233',244714],['89311265',738371],['VTI',11294499],['VYM',8130147],['04311181',3468171],['89311199',3419528],['8931224C',2672327],['HDV',2452022],['FTNT',2352306],['79314186',209511],['DRAM',6796]].map(([symbol,curr_jpy])=>({symbol,curr_jpy,stale:false,missing:false}));
 const total=rows.reduce((s,r)=>s+r.curr_jpy,0),g=allocationGroups(rows,total);
 assert.equal(total,36673472);assert.equal(g.length,10);assert.equal(g.reduce((s,r)=>s+r.value,0),total);assert.equal(g.flatMap(r=>r.members).length,12);
 const n=g.find(r=>r.label==='NASDAQ100');assert.equal(n.value,2668165);assert.equal(n.members.length,3);
 assert.ok(g.some(r=>r.label==='DRAM'&&r.value===6796));assert.ok(!g.some(r=>r.label.includes('その他')));
 assert.equal(allocationGroups([...rows,rows[0]],total+rows[0].curr_jpy),null);
 assert.equal(allocationGroups(rows,total+100),null);
 assert.equal(allocationGroups([{...rows[0],curr_jpy:null},...rows.slice(1)],total),null);
 assert.equal(allocationGroups([{...rows[0],stale:true},...rows.slice(1)],total),null);
 assert.equal(allocationGroups([{...rows[0],missing:true},...rows.slice(1)],total),null);
});

test('history window uses snapshot date, rejects invalid, duplicate and future days',()=>{
 const r=(date,total_jpy,extra={})=>({date,total_jpy,complete:true,stale:false,...extra});
 const rows=[r('2026-11-01',100),r('2026-11-29',150),r('2026-12-01',160),r('2026-12-02',170,{stale:true}),r('2026-12-03',180),r('2026-12-03',181),r('2026-12-05',200),r('2026-12-06',999),r('2026-02-30',999)];
 const w=historyWindow(rows,'2026-12-05',7);assert.deepEqual(w.map(x=>x.date),['2026-11-29','2026-12-01','2026-12-05']);assert.equal(historyStats(w).change,50);assert.equal(historyStats(w).count,3);assert.equal(historyWindow(rows,'2026-12-05',null).length,4);assert.equal(historyWindow(rows,'bad',7).length,0);assert.equal(historyStats([w[0]]).change,null);assert.equal(historyStats([]),null);
});

test('observed balance drawdown uses only previous peaks and preserves gaps',()=>{
 const rows=[100,120,90,110,80].map((total_jpy,i)=>({date:'2026-12-0'+(i+1),total_jpy,complete:true,stale:false}));
 const d=balanceDrawdown(rows);assert.ok(Math.abs(d.worst.pct+100/3)<1e-9);assert.equal(d.worst.peakDate,'2026-12-02');assert.equal(d.worst.troughDate,'2026-12-05');assert.equal(d.current,d.worst.pct);
 assert.equal(balanceDrawdown(rows.slice(0,1)),null);assert.equal(balanceDrawdown([rows[0],{...rows[1],stale:true}]),null);
 assert.equal(balanceDrawdown(rows.slice(0,2)).worst.pct,0);
 assert.equal(balanceDrawdown(rows.map(r=>({...r,total_jpy:0}))),null);
});
test('concentration groups Nasdaq and reconciles the source total',()=>{
 const rows=[['VTI',40],['QQQ',10],['29313233',15],['89311265',5],['HDV',20],['DRAM',10]].map(([symbol,curr_jpy])=>({symbol,curr_jpy,stale:false,missing:false}));
 const c=allocationConcentration(rows,100);assert.equal(c.topPct,90);assert.equal(c.top[1].label,'NASDAQ100');assert.equal(c.groupCount,4);assert.equal(allocationConcentration(rows,110),null);
});
