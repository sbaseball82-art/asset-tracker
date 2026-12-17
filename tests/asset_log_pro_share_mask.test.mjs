import test from 'node:test';
import assert from 'node:assert/strict';
import {publicCard} from '../app/share-lab.mjs';

test('masked roadmap does not reveal asset value through fixed-goal ratios',()=>{
 const card=(total,masked)=>publicCard({total_jpy:total,date:'2026-12-01',history:[],holdings:[]},'road','2026-12','2026',-20,masked);
 const a=card(75000000,true),b=card(42000000,true);
 assert.ok(a&&b);
 assert.deepEqual(a.rows,b.rows);
 assert.ok(a.rows.every(([,v])=>v==='金額非表示'));
 assert.equal(card(75000000,false).rows[0][1],'75.00%');
});
