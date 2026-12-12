import test from 'node:test';import assert from 'node:assert/strict';
import {emptyIncome,validateIncome,summarizeIncome,monthlyIncome,incomeBySymbol,dividendScenario,validDate} from '../app/income.mjs';
import {seal,unseal} from '../app/private-storage.mjs';
const receipt={date:'2026-12-01',symbol:'HDV',account:'NISA',kind:'income',gross:1000,net:900};
test('actual income excludes capital/unknown and separates accounts',()=>{
 const rows=[receipt,{...receipt,account:'特定口座',net:700},{...receipt,kind:'capital',net:300},{...receipt,date:'2025-12-01'}];
 const s=summarizeIncome(rows,'2026');assert.equal(s.net,1600);assert.equal(s.gross,2000);assert.equal(s.other,300);assert.equal(s.years.length,2);assert.equal(s.accounts.length,2);
 assert.equal(summarizeIncome([],'2026').net,null);
});
test('validation rejects malformed dates amounts and schedules',()=>{
 assert.equal(validDate('2026-02-30'),false);
 for(const patch of [{net:1001},{date:'2026-02-30'},{symbol:'<script>'},{account:'invalid'}])assert.throws(()=>validateIncome({receipts:[{...receipt,...patch}],schedules:[]}));
 assert.throws(()=>validateIncome({receipts:[],schedules:[{symbol:'HDV',ex:'2026-12-15',pay:'2026-12-01'}]}));
 assert.deepEqual(validateIncome(emptyIncome()),emptyIncome());
});
test('scenario is explicit and bounded',()=>{assert.equal(dividendScenario(100000,0,0,100)[20],100000);assert.ok(Math.abs(dividendScenario(100000,3,2,100)[5]-100000*1.05**5)<1e-8);assert.equal(dividendScenario(100000,31,0,100),null);});
test('encrypted ledger roundtrip and legacy compatibility',async()=>{
 const pass='synthetic-ledger-passphrase',ids=['gross'],old={fields:{gross:'123'},verified:false};
 const plain={...old,income:{receipts:[receipt],schedules:[{symbol:'HDV',ex:'2026-12-15',pay:null}]}};
 const raw=await seal(plain,pass,ids);assert.ok(!raw.includes('HDV'));assert.deepEqual(await unseal(raw,pass,ids),plain);
 assert.deepEqual(await unseal(await seal(old,pass,ids),pass,ids),old);
});

test('monthly receipt summary keeps unrecorded months distinct and excludes capital',()=>{
 const rows=[receipt,{...receipt,date:'2026-12-02',net:0},{...receipt,date:'2026-01-01',net:600,gross:null},{...receipt,date:'2026-02-01',kind:'capital',net:300},{...receipt,date:'2025-12-01',net:700}];
 const m=monthlyIncome(rows,'2026');
 assert.equal(m.length,12);
 assert.deepEqual(m[0],{month:1,net:600,gross:null,count:1,other:null});
 assert.deepEqual(m[1],{month:2,net:null,gross:null,count:0,other:300});
 assert.deepEqual(m[2],{month:3,net:null,gross:null,count:0,other:null});
 assert.deepEqual(m[11],{month:12,net:900,gross:2000,count:2,other:null});
 assert.equal(m.reduce((s,x)=>s+(x.net??0),0),summarizeIncome(rows,'2026').net);
 assert.equal(monthlyIncome([{...receipt,net:0}],'2026')[11].net,0);
 assert.equal(monthlyIncome(rows,'2026x'),null);
 assert.equal(monthlyIncome(rows,'0000'),null);
 assert.equal(monthlyIncome([{...receipt,net:-1}],'2026'),null);
});

test('income by symbol reconciles selected year across accounts, excludes non-income and preserves unknown gross',()=>{
 const rows=[receipt,{...receipt,account:'特定口座',net:600,gross:null},{...receipt,symbol:'AAA',net:100,gross:120},{...receipt,symbol:'ZERO',net:0,gross:0},{...receipt,symbol:'CAP',kind:'capital'},{...receipt,symbol:'UNK',kind:'unknown'},{...receipt,date:'2025-12-01'}];
 const actual=incomeBySymbol(rows,'2026');
 assert.deepEqual(actual,[{symbol:'HDV',net:1500,gross:null,count:2},{symbol:'AAA',net:100,gross:120,count:1},{symbol:'ZERO',net:0,gross:0,count:1}]);
 assert.equal(actual.reduce((sum,row)=>sum+row.net,0),summarizeIncome(rows,'2026').net);
 assert.deepEqual(incomeBySymbol(rows,'2024'),[]);
 assert.deepEqual(incomeBySymbol([{...receipt,symbol:'ZZZ'},{...receipt,symbol:'AAA'}],'2026').map(r=>r.symbol),['AAA','ZZZ']);
 assert.equal(incomeBySymbol([{...receipt,net:-1}],'2026'),null);
 assert.equal(incomeBySymbol(rows,'2026x'),null);
 assert.equal(incomeBySymbol(rows,'0000'),null);
});
