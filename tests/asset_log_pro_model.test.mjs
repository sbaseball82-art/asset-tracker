import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAmount,registeredTotal,investmentCapacity,project,hitYear,instrumentLabel} from '../app/model.mjs';
test('missing and zero differ',()=>{assert.equal(parseAmount(''),null);assert.equal(parseAmount('0'),0);assert.equal(parseAmount('-1'),null);assert.equal(parseAmount('Infinity'),null);});
test('additional assets require explicit no-duplicate confirmation',()=>{assert.equal(registeredTotal(30000000,[100,null],false),null);assert.equal(registeredTotal(30000000,[100,null],true),31000000);assert.equal(registeredTotal(30000000,[null],true),null);assert.equal(registeredTotal(null,[100],true),null);});
test('income capacity can be negative',()=>{assert.equal(investmentCapacity(100,120),-20);assert.equal(investmentCapacity(100,null),null);});
test('year-end contribution and goals',()=>{const s=project(30000000,500,0,20);assert.equal(s[1],35000000);assert.equal(hitYear(s,100000000),14);assert.equal(hitYear(s,200000000),null);assert.equal(hitYear(s,30000000),0);assert.equal(project(100,0,10,1)[1],110.00000000000001);});
test('invalid assumptions',()=>{assert.equal(project(null,100,5),null);assert.equal(project(100,0,null),null);assert.equal(project(100,-1,5),null);assert.equal(project(100,0,31),null);});

test('fund display aliases preserve distinct Nasdaq funds and use correct AI label',()=>{assert.equal(instrumentLabel('04311181'),'FANG+');assert.equal(instrumentLabel('89311199'),'S&P500');assert.equal(instrumentLabel('8931224C'),'SCHD');assert.equal(instrumentLabel('79314186'),'イノベーションAI');assert.notEqual(instrumentLabel('29313233'),instrumentLabel('89311265'));assert.equal(instrumentLabel('VTI'),'VTI');assert.equal(instrumentLabel('12345678',[{symbol:'12345678',category:'fund',name:'新規投信'}]),'新規投信');assert.equal(instrumentLabel('UNKNOWN'),'UNKNOWN');});
