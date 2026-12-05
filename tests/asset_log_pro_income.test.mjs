import test from 'node:test';import assert from 'node:assert/strict';
import {emptyIncome,validateIncome,summarizeIncome,dividendScenario,validDate} from '../app/income.mjs';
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
