import test from 'node:test';import assert from 'node:assert/strict';import {groupedValues,seriesSegments,ringProgress,monthlyTick,allocationPercent} from '../app/charts.mjs';
test('donut reconciles and never converts missing to zero',()=>{const rows=[{n:'A',v:80},{n:'B',v:20}];assert.deepEqual(groupedValues(rows,'n','v',100),[['A',80],['B',20]]);assert.equal(groupedValues(rows,'n','v',120),null);assert.equal(groupedValues([{n:'A',v:null}],'n','v',100),null);assert.equal(groupedValues([{n:'A',v:-1}],'n','v',100),null);});
test('grouping preserves totals and duplicates',()=>{const r=groupedValues([{n:'A',v:5},{n:'A',v:7},{n:'B',v:2},{n:'C',v:1}],'n','v',15,1);assert.deepEqual(r,[['A',12],['その他（合算）',3]]);});
test('line segments preserve missing dates and nulls',()=>{const p=[{x:1,y:4},{x:2,y:5},{x:4,y:6},{x:5,y:null},{x:6,y:0}];assert.deepEqual(seriesSegments(p,1).map(x=>x.length),[2,1,1]);});

test('small amounts use yen axes, ring text includes unknown and over-goal values',()=>{assert.equal(monthlyTick(300,300),'300円');assert.equal(monthlyTick(100,300),'100円');assert.equal(monthlyTick(120000,120000),'12万');assert.equal(ringProgress(471999,1000000),'47.2%');assert.equal(ringProgress(null,1000000),'未算出');assert.equal(ringProgress(120,100),'120.0%');});

test('small allocation percentages stay visible',()=>{assert.equal(allocationPercent(6796,36673472),'0.02%');assert.equal(allocationPercent(1,1000000),'0.01%未満');assert.equal(allocationPercent(0,100),'0.0%');});
