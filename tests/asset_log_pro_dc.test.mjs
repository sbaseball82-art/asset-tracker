import test from 'node:test';
import assert from 'node:assert/strict';
import {dcYenInput, dcMetrics, registeredTotal} from '../app/model.mjs';

test('DC yen input converts without losing the final yen or double counting',()=>{
 const amount=dcYenInput('1234567');
 assert.equal(amount,1234567);
 assert.equal(Math.round((amount/10000)*10000),amount);
 assert.equal(registeredTotal(30000000,[null,null,null,null,amount/10000,null],true),31234567);
 assert.equal(registeredTotal(30000000,[null,null,null,null,amount/10000,null],false),null);
 assert.equal(dcYenInput('0'),0);
 for(const v of ['', '1.5','-1','1e3','100000000001','NaN',null])assert.equal(dcYenInput(v),null);
});

test('DC profit and annual fee estimates distinguish missing from zero',()=>{
 assert.deepEqual(dcMetrics(123.4567,1200000,0.1),{balance:1234567,profit:34567,profitPct:34567/1200000*100,annualFee:1234.567});
 assert.deepEqual(dcMetrics(0,0,0),{balance:0,profit:0,profitPct:null,annualFee:0});
 assert.deepEqual(dcMetrics(100,null,null),{balance:1000000,profit:null,profitPct:null,annualFee:null});
 assert.deepEqual(dcMetrics(100,1200000,101),{balance:1000000,profit:-200000,profitPct:-200000/1200000*100,annualFee:null});
 assert.equal(dcMetrics(null,100,1),null);
});
