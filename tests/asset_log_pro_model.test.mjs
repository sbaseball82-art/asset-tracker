import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAmount,publicStamp,publicSnapshotFresh,selectPublicSnapshot,registeredTotal,investmentCapacity,project,requiredMonthlyYen,hitYear,instrumentLabel,allocationGroups,historyWindow,historyStats,balanceDrawdown,allocationConcentration,morningBrief} from '../app/model.mjs';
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

test('morning brief reconciles comparisons and excludes private or incomplete fields',()=>{
 const s={date:'2026-12-05',total_jpy:100,complete:true,status:'ok',private_salary:'SENTINEL',holdings:[{symbol:'VTI',curr_jpy:80},{symbol:'QQQ',curr_jpy:20}],comparisons:{day:{base_date:'2026-12-04',base_jpy:80,gross_change_jpy:20,cash_flow_jpy:5,change_jpy:15,change_pct:18.75},week:{base_date:'2026-11-28',base_jpy:90,gross_change_jpy:10,cash_flow_jpy:0,change_jpy:999,change_pct:11.11}},dividends:{status:'partial',as_of:'2026-12-05',covered_count:1,holding_count:2,coverage_pct:80,covered_annual_jpy:3,annual_jpy:null,rows:[{symbol:'VTI',annual_jpy:3,secret:'SENTINEL'}]}};
 const b=morningBrief(s);assert.equal(b.comparisons.day.change_jpy,15);assert.equal(b.comparisons.week,undefined);assert.equal(b.dividends.covered_annual_jpy,3);assert.equal(b.concentration.top_pct,100);assert.ok(!JSON.stringify(b).includes('SENTINEL'));assert.equal(morningBrief({...s,complete:false}),null);assert.equal(morningBrief({...s,dividends:{...s.dividends,coverage_pct:100}}).dividends,null);
});

test('monthly goal contributions use effective annual rate and end-of-month payments',()=>{
 assert.equal(requiredMonthlyYen(30000000,100000000,0,10),583334);
 assert.equal(requiredMonthlyYen(100000000,100000000,0,10),0);
 assert.equal(requiredMonthlyYen(100000000,100000000,-5,10)>0,true);
 const payment=requiredMonthlyYen(30000000,100000000,5,20),m=Math.pow(1.05,1/12),future=p=>{let v=30000000;for(let i=0;i<240;i++)v=v*m+p;return v;};
 assert.ok(future(payment)>=100000000);assert.ok(future(payment-1)<100000000);
 for(const args of [[null,1e8,5,10],[0,1e8,31,10],[0,1e8,5,0],[0,1e8,5,51],[0,1e8,5,1.5]])assert.equal(requiredMonthlyYen(...args),null);
});

test('public ISO timestamp accepts Python microseconds without relaxing age limits',()=>{
 const now=Date.parse('2026-12-12T00:00:00Z');
 assert.equal(publicStamp('2026-12-11T20:17:49.626015+09:00'),Date.parse('2026-12-11T11:17:49.626Z'));
 assert.ok(publicSnapshotFresh({updated_at:'2026-12-11T20:17:49.626015+09:00'},now));
 for(const updated_at of ['2026-02-30T00:00:00Z','2026-12-12T00:00:00','2026-12-01T00:00:00Z','2026-12-12T02:00:00Z'])assert.equal(publicSnapshotFresh({updated_at},now),false);
});
test('public response selection uses newest source, not newest healthy source',()=>{
 const now=Date.parse('2026-12-12T00:00:00Z'),raw={updated_at:'2026-12-11T10:00:00Z',status:'ok'},local={updated_at:'2026-12-11T11:00:00Z',status:'degraded'};
 assert.deepEqual(selectPublicSnapshot(raw,local,now),{data:local,local:true});
 assert.deepEqual(selectPublicSnapshot(local,raw,now),{data:local,local:false});
 assert.deepEqual(selectPublicSnapshot({updated_at:'invalid'},raw,now),{data:raw,local:true});
 assert.deepEqual(selectPublicSnapshot({updated_at:'2026-12-12T02:00:00Z'},raw,now),{data:raw,local:true});
 assert.deepEqual(selectPublicSnapshot(null,raw,now),{data:raw,local:true});
 assert.equal(selectPublicSnapshot(null,null,now),null);
});

test('consecutive partial failures cannot restore older healthy values or erase newer degraded data',()=>{
 const now=Date.parse('2026-12-12T00:00:00Z');
 const older={updated_at:'2026-12-11T10:00:00Z',status:'ok'};
 const newer={updated_at:'2026-12-11T11:00:00Z',status:'degraded'};
 const accepted=selectPublicSnapshot(older,newer,now).data;
 assert.deepEqual(selectPublicSnapshot(older,null,now,accepted),{data:newer,local:false,retained:true});
 assert.equal(selectPublicSnapshot(null,null,now,accepted),null);
 assert.deepEqual(selectPublicSnapshot(older,null,now,accepted),{data:newer,local:false,retained:true});
 const healthy={updated_at:'2026-12-11T12:00:00Z',status:'ok'};
 assert.deepEqual(selectPublicSnapshot(healthy,null,now,accepted),{data:healthy,local:false});
 assert.deepEqual(selectPublicSnapshot(older,null,now,healthy),{data:healthy,local:false,retained:true});
 assert.deepEqual(selectPublicSnapshot({...newer,status:'ok'},null,now,newer),{data:newer,local:false,retained:true});
});
