// Local scenario math only. None of these values are part of the public snapshot or private backup.
import {allocationGroups,instrumentLabel,publicSnapshotFresh,publicStamp,validAmount} from './model.mjs';

const DAY=86400000;
const whole=n=>Number.isSafeInteger(n) && validAmount(n);
const normalize=s=>s.trim().replace(/[０-９]/g,c=>String(c.charCodeAt(0)-0xff10))
  .replaceAll('，',',').replaceAll('．','.');

export function wholeInput(raw) {
  if (typeof raw!=='string' || raw.length>24) return null;
  const str=normalize(raw);
  if (!/^(?:[0-9]+|[1-9][0-9]{0,2}(?:,[0-9]{3})+)$/.test(str)) return null;
  const amount=Number(str.replaceAll(',',''));
  return whole(amount)?amount:null;
}

// Theoretical value at a given NAV, not the settlement amount. Half-up to whole yen.
export function fundValue(units,nav) {
  if (!whole(units)||!whole(nav)||!units||!nav) return null;
  const result=Number((BigInt(units)*BigInt(nav)+5000n)/10000n);
  return whole(result)?result:null;
}

export function targetPoints(raw) {
  if (typeof raw!=='string'||raw.length>10) return null;
  const parts=normalize(raw).match(/^([0-9]{1,2})(?:\.([0-9]{1,2}))?$/);
  if (!parts) return null;
  const points=Number(parts[1])*100+Number((parts[2]||'').padEnd(2,'0'));
  return points>0?points:null;
}

// Solve (position + x) / (total + x) >= target, rounding upward once.
export function reachWeight(position,total,points) {
  if (!whole(position)||!whole(total)||!total||position>total||
      !Number.isInteger(points)||points<1||points>=10000) return null;
  const diff=BigInt(points)*BigInt(total)-10000n*BigInt(position);
  if (diff<=0n) return 0;
  const divisor=10000n-BigInt(points);
  const amount=Number((diff+divisor-1n)/divisor);
  return whole(amount+total)?amount:null;
}

function civilDay(s) {
  if (typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const t=Date.parse(s);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0,10)===s?t:null;
}

// A single reported snapshot. Quote dates vary by market; never reprice the original positions.
export function purchaseBase(s,now=Date.now()) {
  if (s?.schema_version!==1 || s.complete!==true || s.status!=='ok' ||
      !publicSnapshotFresh(s,now) || !whole(s.total_jpy) || !s.total_jpy ||
      !Array.isArray(s.holdings) || !s.holdings.length) return null;
  const date=civilDay(s.date);
  const jstDay=t=>Math.floor((t+9*3600000)/DAY)*DAY;
  if (date===null || date>jstDay(now) || date>jstDay(publicStamp(s.updated_at)) ||
      jstDay(now)-date>4*DAY) return null;
  const rows=[];
  for (const row of s.holdings) {
    const quoted=civilDay(row?.curr_date);
    if (quoted===null || quoted>date || date-quoted>4*DAY || row.missing!==false || row.stale!==false ||
        !whole(row.curr_jpy) || !['stocks','etf','fund'].includes(row.category) ||
        typeof row.symbol!=='string'||!row.symbol.trim()||row.symbol!==row.symbol.trim()) return null;
    rows.push({symbol:row.symbol,category:row.category,name:row.name,curr_date:row.curr_date,curr_jpy:row.curr_jpy});
  }
  if (rows.reduce((a,b)=>a+b.curr_jpy,0)!==s.total_jpy || !allocationGroups(rows,s.total_jpy)) return null;
  return {date:s.date,updated:s.updated_at,total:s.total_jpy,rows};
}

export function scenario(base,entries,mode,budget=null) {
  if (!base || !(entries instanceof Map) || !['grouped','individual'].includes(mode) ||
      (budget!==null && !whole(budget))) return null;
  const known=new Set(base.rows.map(r=>r.symbol));
  let added=0;
  for (const [symbol,amount] of entries) {
    if (!known.has(symbol)||!whole(amount)||!amount) return null;
    added+=amount;
  }
  const total=base.total+added;
  if (!whole(total) || (budget!==null&&added>budget)) return null;
  const groups=mode==='grouped'?allocationGroups(base.rows,base.total):base.rows.map(r=>({
    key:'product:'+r.symbol,label:instrumentLabel(r.symbol,base.rows),value:r.curr_jpy,members:[r]
  }));
  if (!groups) return null;
  const rows=groups.map(g=>{
    const symbols=g.members.map(m=>m.symbol);
    const extra=symbols.reduce((sum,s)=>sum+(entries.get(s)??0),0);
    const after=g.value+extra;
    const beforePct=100*g.value/base.total,afterPct=100*after/total;
    // Preserve the sign even when two large, nearly equal weights round to the same double.
    const numerator=BigInt(extra)*BigInt(base.total)-BigInt(g.value)*BigInt(added);
    const delta=Number(numerator)*100/base.total/total;
    return {label:g.label,symbols,extra,before:g.value,after,beforePct,afterPct,delta};
  }).sort((a,b)=>b.after-a.after||a.label.localeCompare(b.label));
  if (rows.reduce((sum,r)=>sum+r.after,0)!==total) return null;
  return {rows,total,added,left:budget===null?null:budget-added};
}
