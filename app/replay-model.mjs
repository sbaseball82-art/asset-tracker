// Dates are civil days. The preceding day may fall outside the selected window.
import {historyWindow, publicSnapshotFresh, publicStamp} from './model.mjs';

const DAY = 86400000;
const iso = t => new Date(t).toISOString().slice(0,10);
export const periods = Object.freeze({'7':'7日','30':'30日','90':'90日',month:'今月',previous:'先月'});
const modes = ['digest','quiz','answer'];

function bounds(date, period) {
  const end = Date.parse(date);
  if (period === 'month') return [Date.parse(date.slice(0,8)+'01'), end];
  if (period === 'previous') {
    const last = Date.parse(date.slice(0,8)+'01') - DAY;
    return [Date.parse(iso(last).slice(0,8)+'01'), last];
  }
  return [end - (Number(period)-1)*DAY, end];
}

export function replay(snapshot, period, now=Date.now()) {
  if (snapshot?.schema_version !== 1 || snapshot.complete !== true || snapshot.status !== 'ok' ||
      !publicSnapshotFresh(snapshot,now) || typeof period!=='string' || !Object.hasOwn(periods,period) ||
      !Array.isArray(snapshot.history) || snapshot.history.length > 400) return null;
  const rows = historyWindow(snapshot.history,snapshot.date,null);
  const last = rows.at(-1);
  if (!last || last.date !== snapshot.date || last.total_jpy !== snapshot.total_jpy ||
      !Number.isSafeInteger(last.total_jpy)) return null;
  const today = iso(now+9*3600000);
  const published = iso(publicStamp(snapshot.updated_at)+9*3600000);
  if (last.date > today || last.date > published || Date.parse(today)-Date.parse(last.date)>4*DAY) return null;
  const [start,end] = bounds(last.date,period);
  const amounts = new Map(rows.filter(r=>Number.isSafeInteger(r.total_jpy)).map(r=>[Date.parse(r.date),r.total_jpy]));
  const days = [];
  let up=0, down=0, flat=0, rise=0, fall=0, longestUp=0, longestDown=0;
  let best=null, worst=null, peak=null, records=0;
  for (let t=start;t<=end;t+=DAY) {
    const total = amounts.get(t) ?? null, prior = amounts.get(t-DAY);
    const change = total===null || prior===undefined ? null : total-prior;
    const day = {date:iso(t),total,change};
    days.push(day);
    if (total!==null && (!peak || total>peak.total)) {
      if (peak) records++;
      peak=day;
    }
    rise = change>0 ? rise+1 : 0;
    fall = change<0 ? fall+1 : 0;
    longestUp=Math.max(longestUp,rise);
    longestDown=Math.max(longestDown,fall);
    if (change>0) {
      up++;
      if (!best || change>best.change) best=day;
    } else if (change<0) {
      down++;
      if (!worst || change<worst.change) worst=day;
    } else if (change===0) flat++;
  }
  const count=up+down+flat;
  const observed=days.filter(d=>d.total!==null).length;
  return {from:iso(start),to:iso(end),days,count,up,down,flat,missing:days.length-count,
    longestUp,longestDown,best,worst,peak,records:observed>=2?records:null};
}

// Three distinct, plausible options. The same period always produces the same pair of cards.
function options(up,count,to) {
  const seed = Math.floor(Date.parse(to)/DAY);
  const gap=Math.max(1,Math.floor(count/6));
  const choices = [up];
  for (let i=1;choices.length<3;i++) {
    for (const sign of [1,-1]) {
      const n=up+sign*i*gap;
      if (n>=0 && n<=count && choices.length<3) choices.push(n);
    }
  }
  const index=((seed+count+up)%3+3)%3;
  [choices[0],choices[index]]=[choices[index],choices[0]];
  return choices;
}

export const estimate = '※公表データからの概算';
export const disclaimer = '※記録・情報共有目的であり投資助言ではありません';

// Export allowlist. No balances, ratios, daily magnitudes or private fields cross this boundary.
export function replayCard(snapshot,period,mode,now=Date.now()) {
  if (!modes.includes(mode)) return null;
  const r=replay(snapshot,period,now);
  if (!r || r.count<2) return null;
  const {from,to,count,missing,up,down,flat,longestUp,longestDown}=r;
  const choices=options(up,count,to);
  const answer='ABC'[choices.indexOf(up)];
  const question='前日より評価額が増えた日は何日？';
  const result='増加'+up+'日、減少'+down+'日、同額'+flat+'日';
  const streak='最長連続は増加'+longestUp+'日、減少'+longestDown+'日';
  const lead=mode==='quiz' ? [question,choices.map((n,i)=>'ABC'[i]+' '+n+'日').join('　')] :
    mode==='answer' ? ['答えは'+answer+'。前日より評価額が増えたのは'+count+'日中'+up+'日。',result] :
    ['公開評価額は前日比で'+result+'。',streak+'。'];
  const caption=[...lead,from+'〜'+to+'｜比較'+count+'日・比較不可'+missing+'日',
    'ASSET LOG 公開記録。入出金込みの前暦日差。',estimate,disclaimer,'#資産推移 #資産形成'].join('\n');
  // Fixed templates, no URLs. Conservative upper bound for non-ASCII punctuation.
  if (Array.from(caption).reduce((s,c)=>s+(c.codePointAt(0)<128?1:2),0)>280) return null;
  const common={mode,from,to,count,missing,caption};
  if (mode==='quiz') return {...common,choices};
  const marks=r.days.map(d=>d.change===null?'gap':d.change>0?'up':d.change<0?'down':'flat');
  return {...common,up,down,flat,longestUp,longestDown,marks,...(mode==='answer'?{answer}:{})};
}
