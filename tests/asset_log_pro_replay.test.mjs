import test from 'node:test';
import assert from 'node:assert/strict';
import {replay,replayCard,periods} from '../app/replay-model.mjs';

const DAY=86400000;
const now=Date.parse('2028-03-05T00:00:00Z');
function sample(values,asOf=now) {
  const history=values.map((total_jpy,i)=>({
    date:new Date(asOf-(values.length-1-i)*DAY).toISOString().slice(0,10),
    total_jpy,complete:true,stale:false
  }));
  return {schema_version:1,history,total_jpy:values.at(-1),complete:true,status:'ok',
    date:history.at(-1).date,updated_at:new Date(asOf).toISOString()};
}

test('calendar includes the prior day for its first comparison and keeps zero balances',()=>{
  const s=sample([0,4,6,6,0,0,9,8]), original=structuredClone(s);
  const r=replay(s,'7',now);
  assert.deepEqual(r.days.map(d=>d.change),[4,2,0,-6,0,9,-1]);
  assert.deepEqual([r.from,r.to,r.count,r.up,r.down,r.flat,r.missing],['2028-02-28','2028-03-05',7,3,2,2,0]);
  assert.deepEqual([r.longestUp,r.longestDown,r.records,r.peak.total,r.best.change,r.worst.change],[2,1,2,9,9,-6]);
  assert.deepEqual(s,original);
  assert.equal(replay(s,'previous',now).days.length,29);
  assert.equal(replay(s,'month',now).days.length,5);
  const jan=Date.parse('2027-01-01T00:00:00Z');
  assert.equal(replay(sample([10,10],jan),'previous',jan).from,'2026-12-01');
});

test('missing, duplicate, fractional or invalid days break both streak and day pair',()=>{
  for (const patch of [{stale:true},{complete:false},{total_jpy:null},{total_jpy:2.1},{date:'2028-02-31'},'duplicate']) {
    const s=sample([0,1,2,3,4,5,6,7]);
    if (patch==='duplicate') s.history.push({...s.history[4]});
    else Object.assign(s.history[4],patch);
    const r=replay(s,'7',now);
    assert.deepEqual([r.up,r.count,r.missing,r.longestUp,r.longestDown],[5,5,2,3,0]);
    assert.equal(r.days[3].total,null);
    assert.equal(r.days[4].change,null);
  }
  const single=sample([10]);
  assert.equal(replay(single,'7',now).records,null);
  assert.equal(replayCard(single,'7','digest',now),null);
  assert.equal(replayCard(sample([3,2]),'7','quiz',now),null);
});

test('fail closed on incomplete, inconsistent, duplicate or expired latest observations',()=>{
  const s=sample([1,2,3,4,5]);
  for (const patch of [{schema_version:2},{complete:false},{status:'degraded'},{total_jpy:6},{date:'2028-03-06'},
    {updated_at:'bad'},{updated_at:new Date(now+3600001).toISOString()},{history:[...s.history,s.history.at(-1)]},
    {history:[]},{history:[...s.history.slice(0,-1),{...s.history.at(-1),stale:true}]}]) {
    assert.equal(replayCard({...s,...patch},'30','answer',now),null);
  }
  assert.equal(replay(s,'30',now+4*DAY+1),null);
  assert.equal(replay({...s,updated_at:new Date(now+6*DAY).toISOString()},'7',now+6*DAY),null);
  assert.equal(replayCard(s,'30','constructor',now),null);
  assert.equal(replay(s,'toString',now),null);
});

test('quiz has three distinct in-range choices and exactly one correct answer, including endpoints',()=>{
  for (let count=2;count<=90;count++) {
    for (const n of [0,1,Math.floor(count/2),count]) {
      const s=sample(Array.from({length:count+1},(_,i)=>100+Math.min(i,n)));
      const quiz=replayCard(s,'90','quiz',now),answer=replayCard(s,'90','answer',now);
      assert.equal(new Set(quiz.choices).size,3);
      assert.ok(quiz.choices.every(x=>x>=0&&x<=count));
      assert.equal(quiz.choices['ABC'.indexOf(answer.answer)],n);
      assert.equal(answer.up,n);
      assert.equal(answer.marks.length,90);
      assert.equal(answer.marks.filter(x=>x==='up').length,n);
      assert.deepEqual(Object.keys(quiz).sort(),['caption','choices','count','from','missing','mode','to']);
    }
  }
});

test('no balances, magnitudes or extra fields leave the model, even after rescaling',()=>{
  const s=sample(Array.from({length:91},(_,i)=>98765430+i%5));
  const t={...s,private:'SECRET',total_jpy:s.total_jpy*10,history:s.history.map(r=>({...r,total_jpy:r.total_jpy*10,salary:'SECRET'}))};
  for (const period of Object.keys(periods)) for (const mode of ['quiz','answer','digest']) {
    const a=replayCard(s,period,mode,now);
    assert.ok(a);
    assert.deepEqual(a,replayCard(t,period,mode,now));
    assert.doesNotMatch(JSON.stringify(a),/987654|SECRET|円|%/);
  }
});
