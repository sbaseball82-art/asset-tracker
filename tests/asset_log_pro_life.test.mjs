import test from 'node:test';
import assert from 'node:assert/strict';
import {household,payment,property,simulate,retirement,deposit,growth} from '../app/life-model.mjs';
import {dividendScenario} from '../app/income.mjs';
const base={self:1e7,partner:2e6,cash:1e6,locked:2e6,balance:0,months:120,rate:0,age:40,
  ownPay:300000,partnerPay:100000,cost:300000,work:10,laterPay:300000,growth:0,
  inflation:0,horizon:20,buffer:3};
test('cash and locked retirement funds are subsets; negative equity is preserved',()=>{
 assert.deepEqual(household(base),{total:12e6,available:10e6,invested:9e6});
 assert.equal(household({...base,locked:12e6}),null);
 assert.deepEqual(property(1e6,2e6,12e6),{equity:-1e6,net:11e6});
 assert.equal(property(null,0,0),null);
});
test('fixed payment, zero rate, higher rate, invalid term',()=>{
 assert.equal(payment(12e6,120,0),100000);
 assert.ok(Math.abs(payment(1e6,12,12)-88848.78868)<0.01);
 assert.ok(payment(1e6,120,3)>payment(1e6,120,2));
 assert.equal(payment(0,0,1),null);
 assert.equal(payment(null,120,2),null);
});
test('no extra loan payment after maturity; no double counting',()=>{
 const r=simulate({...base,balance:120000,months:12},0);
 assert.equal(r.after,-10000);
 assert.equal(r.series[20],11880000);
 assert.equal(r.goal,null);
});
test('retirement date and reserve test distinguish locked assets from spendable money',()=>{
 const p={...base,self:0,partner:2e6,cash:0};
 assert.equal(retirement(p).first,1);
 assert.equal(retirement({...p,partnerPay:0}).first,null);
 assert.equal(simulate({...p,cost:310000},0).gap,1);
 assert.equal(simulate({...base,ownPay:null},0),null);
});
test('initial goal and monthly crossing, post-career income and inflation',()=>{
 assert.equal(simulate({...base,self:3e8},0).goal,0);
 assert.equal(simulate({...base,self:297800000,ownPay:400000},0).goal,2);
 assert.equal(simulate({...base,work:1,laterPay:0},0).series[2],8400000);
 assert.ok(simulate({...base,inflation:2},0).series[1]<12e6);
 assert.ok(Math.abs(simulate({...base,growth:5},0).series[1]-12550000)<1e-5);
});
test('holiday-aware estimates stop outside verified dates',()=>{
 assert.equal(deposit('2026-12-28',4),'2027-01-05');
 assert.equal(deposit('2027-01-08',1),'2027-01-12');
 assert.equal(deposit('2027-04-30',1),'2027-05-06');
 for(const x of ['2027-02-29','2028-01-08','2027-12-30',null])assert.equal(deposit(x,1),null);
});
test('unit change distinguishes no baseline, zero and decline; long range scenarios',()=>{
 assert.equal(growth(0,100),null);
 assert.equal(growth(100,null),null);
 assert.equal(growth(100,0),-100);
 assert.equal(growth(100,75),-25);
 const arr=dividendScenario(10000,0,5,0);
 for(const n of [10,20])assert.ok(Math.abs(arr[n]-10000*1.05**n)<1e-6);
});
