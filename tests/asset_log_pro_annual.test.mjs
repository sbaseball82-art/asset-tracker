import test from 'node:test';
import assert from 'node:assert/strict';
import {annualRows,annualGrowth,savePositions} from '../app/annual.mjs';
import {emptyIncome,summarizeIncome,validateIncome,monthlyIncome,incomeBySymbol} from '../app/income.mjs';
import {seal,unseal} from '../app/private-storage.mjs';

const events=[{ex_date:'2026-03-20',amount:1},{ex_date:'2026-09-18',amount:1.5}];
const years={rate:150,rows:[{symbol:'VYM',totals:{2025:2,2026:2.5},events}]};
const held=[{symbol:'VYM',category:'etf',quantity:60}];
const positions=[{symbol:'VYM',date:'2026-03-01',quantity:10},{symbol:'VYM',date:'2026-09-18',quantity:20}];
test('eligible quantities do not reprice historic income after purchase',()=>{
 const [row]=annualRows(years,held,'2026',positions);
 assert.equal(row.current,22500);
 assert.equal(row.eligible,6000);
 assert.equal(row.growth,25);
 assert.equal(annualRows(years,[{...held[0],quantity:100}],'2026',positions)[0].eligible,6000);
 assert.equal(annualRows(years,held,'2026',positions.slice(1))[0].eligible,null);
 assert.equal(annualRows(years,held,'2026',[{...positions[0],quantity:0}])[0].eligible,0);
 assert.equal(annualRows({...years,rate:null},held,'2026',positions)[0].eligible,null);
});
test('fund units, incomplete years, missing year, zero base and cuts',()=>{
 const funds={rate:120,rows:[{symbol:'F',totals:{2025:100,2026:80},events:[{ex_date:'2026-06-29',amount:80}]}]};
 const [row]=annualRows(funds,[{category:'fund',symbol:'F',quantity:25000}],'2026',[]);
 assert.equal(row.current,200);assert.equal(row.growth,-20);
 assert.equal(annualGrowth({2025:100,2026:0},'2026'),-100);
 assert.equal(annualGrowth({2025:0,2026:10},'2026'),null);
 assert.equal(annualGrowth({2024:10,2026:20},'2026'),null);
 assert.equal(annualRows(years,held,'2026',positions,true)[0].growth,null);
});
test('dated balances upsert without duplicate; encrypted backups retain quantities',async()=>{
 const data=savePositions(emptyIncome(),positions);
 const replaced=savePositions(data,[{...positions[0],quantity:40}]);
 assert.equal(replaced.positions.length,2);
 assert.throws(()=>validateIncome({...data,positions:[...positions,positions[0]]}));
 assert.throws(()=>savePositions(data,[{...positions[0],quantity:-5}]));
 const plain={fields:{},income:replaced,verified:false};
 const pass='synthetic-only-pass';const raw=await seal(plain,pass,[]);
 assert.ok(!raw.includes('VYM'));assert.deepEqual(await unseal(raw,pass,[]),plain);
});
test('gross-only statements preserve unknown net, no capital or missing gross as zero',()=>{
 const r={date:'2026-03-02',symbol:'VYM',account:'NISA',kind:'income',gross:500,net:null};
 const entries=[r,{...r,net:400},{...r,net:10,kind:'capital'}];
 const s=summarizeIncome(entries,'2026');
 assert.equal(s.gross,1000);assert.equal(s.net,null);
 assert.equal(monthlyIncome(entries,'2026')[2].net,null);
 assert.equal(monthlyIncome(entries,'2026')[2].gross,1000);
 assert.equal(incomeBySymbol(entries,'2026')[0].net,null);
 assert.equal(summarizeIncome([...entries,{...r,net:20,gross:null}],'2026').gross,null);
 assert.throws(()=>validateIncome({receipts:[{...r,gross:null}],schedules:[]}));
});
test('exact half yen rounds to even like the public totals',()=>{
 const data={rate:150,rows:[{symbol:'VYM',totals:{2026:3.747},events:[{ex_date:'2026-03-20',amount:3.747}]}]};
 const [row]=annualRows(data,[{...held[0],quantity:10}],'2026',positions);
 assert.equal(row.current,5620);assert.equal(row.eligible,5620);
});
