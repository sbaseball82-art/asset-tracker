// Pure calculations; no I/O and no assumptions about unavailable data.
export const finite = v => typeof v === 'number' && Number.isFinite(v);
export const validAmount = v => finite(v) && v >= 0 && v <= 1e11;
export const parseAmount = v => typeof v === 'string' && v.trim() !== '' && validAmount(Number(v)) ? Number(v) : null;
// Python emits microseconds; normalize to the ECMAScript millisecond ISO format.
export function publicStamp(value){
 const m=typeof value==='string'&&value.match(/^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.(\d{1,6}))?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/);
 if(!m||dayStamp(m[1])===null)return NaN;
 return Date.parse(m[1]+'T'+m[2]+':'+m[3]+':'+m[4]+'.'+(m[5]||'').padEnd(3,'0').slice(0,3)+m[6]);
}
export function publicSnapshotFresh(snapshot,now=Date.now()){
 const age=now-publicStamp(snapshot?.updated_at);
 return Number.isFinite(age)&&age>=-3600000&&age<=4*86400000;
}
// Prefer the newest timestamp, including degraded snapshots: never hide a newer
// failure behind an older healthy response. Invalid/future stamps cannot win.
export function selectPublicSnapshot(raw,local,now=Date.now(),previous=null){
 const stamp=s=>{const t=publicStamp(s?.updated_at);return Number.isFinite(t)&&t<=now+3600000?t:-Infinity;};
 if(!raw&&!local)return null; // A total network failure must not appear successful.
 let selected=!raw||(local&&stamp(local)>stamp(raw))?{data:local,local:true}:{data:raw,local:false};
 // Keep the previously accepted timestamp across partial failures, including
 // a degraded snapshot. Equal millisecond timestamps must not erase a failure.
 if(previous&&Number.isFinite(stamp(previous))&&(stamp(previous)>stamp(selected.data)||
   (stamp(previous)===stamp(selected.data)&&previous.status==='degraded'&&selected.data.status!=='degraded')))
  selected={data:previous,local:false,retained:true};
 return selected;
}
export function registeredTotal(publicYen, amountsMan, confirmed) {
  if (!validAmount(publicYen) || !confirmed || !Array.isArray(amountsMan) || amountsMan.some(v=>v!==null&&!validAmount(v))) return null;
  const known=amountsMan.filter(validAmount);
  if (!known.length) return null;
  return publicYen + known.reduce((a,b)=>a+b*10000,0);
}
export function investmentCapacity(net, expenses) {
  return validAmount(net)&&validAmount(expenses)?net-expenses:null;
}
export function project(baseYen, annualMan, ratePct, years=50) {
  if (!validAmount(baseYen)||!validAmount(annualMan)||!finite(ratePct)||ratePct < -50||ratePct >30||!Number.isInteger(years)||years<0||years>50) return null;
  const out=[baseYen];
  for(let i=1;i<=years;i++) out.push(out[i-1]*(1+ratePct/100)+annualMan*10000);
  return out;
}
// Required equal month-end payments to reach a terminal balance, not a forecast.
export function requiredMonthlyYen(baseYen,targetYen,ratePct,years){
 if(!validAmount(baseYen)||!validAmount(targetYen)||!finite(ratePct)||ratePct< -50||ratePct>30||!Number.isInteger(years)||years<1||years>50)return null;
 const factor=Math.pow(1+ratePct/100,1/12);
 let balance=baseYen,annuity=0;
 for(let i=0;i<years*12;i++){balance*=factor;annuity=annuity*factor+1;}
 return Math.ceil(Math.max(0,targetYen-balance)/annuity);
}
export function hitYear(series,target) {
  if (!Array.isArray(series)||!validAmount(target)) return null;
  const i=series.findIndex(v=>finite(v)&&v>=target);return i<0?null:i;
}
 
// Display only: stable instrument codes remain in all calculations and saved records.
const fundLabels=Object.freeze({'04311181':'FANG+','29313233':'NASDAQ100（ニッセイ）','89311199':'S&P500','8931224C':'SCHD','79314186':'イノベーションAI','89311265':'NASDAQ100（SBI）'});
export function instrumentLabel(symbol, holdings=[]){
 if(Object.hasOwn(fundLabels,symbol))return fundLabels[symbol];
 const h=Array.isArray(holdings)?holdings.find(r=>r.symbol===symbol):null;
 if(h?.category==='fund'&&typeof h.name==='string'&&h.name.trim())return h.name.trim();
 return symbol;
}

 
// Explicit display grouping, not look-through exposure. Every product is counted once.
const nasdaqCodes=new Set(['QQQ','29313233','89311265']);
export function allocationGroups(rows,total){
 if(!Array.isArray(rows)||!rows.length||!finite(total)||total<=0)return null;
 const seen=new Set(),groups=new Map();
 for(const row of rows){
  if(!row||typeof row.symbol!=='string'||!row.symbol||seen.has(row.symbol)||!finite(row.curr_jpy)||row.curr_jpy<0||row.stale||row.missing)return null;
  seen.add(row.symbol);
  const grouped=nasdaqCodes.has(row.symbol),key=grouped?'index:NASDAQ100':'product:'+row.symbol;
  const label=grouped?'NASDAQ100':instrumentLabel(row.symbol,rows);
  if(!groups.has(key))groups.set(key,{key,label,value:0,members:[]});
  const g=groups.get(key);g.value+=row.curr_jpy;g.members.push({symbol:row.symbol,label:instrumentLabel(row.symbol,rows),value:row.curr_jpy});
 }
 const result=[...groups.values()].sort((a,b)=>b.value-a.value||a.key.localeCompare(b.key));
 if(Math.abs(result.reduce((s,g)=>s+g.value,0)-total)>1)return null;
 for(const g of result)g.members.sort((a,b)=>b.value-a.value||a.symbol.localeCompare(b.symbol));
 return result;
}

 
const DAY=86400000;
function dayStamp(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const t=Date.parse(value);
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===value?t:null;
}
export function historyWindow(rows,asOf,days){
 const end=dayStamp(asOf);
 if(end===null||!Array.isArray(rows)||![7,30,90,365,null].includes(days))return [];
 const counts=new Map();
 for(const r of rows){const t=dayStamp(r?.date);if(t!==null)counts.set(t,(counts.get(t)||0)+1);}
 const start=days===null?-Infinity:end-(days-1)*DAY;
 return rows.filter(r=>{const t=dayStamp(r?.date);return t!==null&&t>=start&&t<=end&&counts.get(t)===1&&r.complete===true&&r.stale===false&&validAmount(r.total_jpy);}).sort((a,b)=>a.date.localeCompare(b.date));
}
export function historyStats(rows){
 if(!rows.length)return null;
 const values=rows.map(r=>r.total_jpy),first=values[0],last=values.at(-1);
 return {min:Math.min(...values),max:Math.max(...values),first,last,count:values.length,change:values.length>=2?last-first:null,changePct:values.length>=2&&first>0?(last-first)/first*100:null};
}

 
// Observed balance drawdown: NOT investment return (cash flows are included).
export function balanceDrawdown(rows){
 if(!Array.isArray(rows)||rows.length<2)return null;
 let peak=null,peakDate=null,worst=null,points=[],prev=-Infinity;
 for(const r of rows){
  const t=dayStamp(r?.date),v=r?.total_jpy;
  if(t===null||t<=prev||!validAmount(v)||r.complete!==true||r.stale!==false)return null;
  prev=t;
  if(peak===null||v>peak){peak=v;peakDate=r.date;}
  const drop=peak>0?(v-peak)/peak*100:null;
  points.push({x:t/DAY,y:drop,label:r.date.slice(5).replace('-','/'),date:r.date});
  if(drop!==null&&(worst===null||drop<worst.pct))worst={pct:drop,peakDate,troughDate:r.date};
 }
 return worst===null?null:{points,worst,current:points.at(-1).y,count:rows.length,from:rows[0].date,to:rows.at(-1).date};
}
export function allocationConcentration(rows,total){
 const groups=allocationGroups(rows,total);
 if(!groups)return null;
 const positive=groups.filter(g=>g.value>0);
 if(!positive.length)return null;
 const top=positive.slice(0,3);
 return {largest:top[0],top,topPct:top.reduce((sum,g)=>sum+g.value,0)/total*100,groupCount:positive.length};
}


// Deterministic public-only morning briefing. No AI API or private input.
export function morningBrief(snapshot){
 const total=snapshot?.total_jpy,rows=snapshot?.holdings;
 if(snapshot?.complete!==true||snapshot.status!=='ok'||!validAmount(total)||total<=0||dayStamp(snapshot.date)===null)return null;
 const concentration=allocationConcentration(rows,total);
 if(!concentration)return null;
 const comparisons={};
 for(const key of ['day','week','month','ytd']){
  const r=snapshot.comparisons?.[key];
  if(!r||dayStamp(r.base_date)===null||r.base_date>=snapshot.date||!validAmount(r.base_jpy)||!['change_jpy','gross_change_jpy','cash_flow_jpy'].every(k=>finite(r[k]))||Math.abs(total-r.base_jpy-r.gross_change_jpy)>1||Math.abs(r.gross_change_jpy-r.cash_flow_jpy-r.change_jpy)>1)continue;
  const expected=r.base_jpy>0?r.change_jpy/r.base_jpy*100:null;
  if(expected===null?r.change_pct!==null:!finite(r.change_pct)||Math.abs(expected-r.change_pct)>.005000001)continue;
  comparisons[key]={base_date:r.base_date,change_jpy:r.change_jpy,change_pct:r.change_pct};
 }
 const a=snapshot.attribution,g=a?.groups;
 let attribution=null;
 if(['complete','partial'].includes(a?.status)&&Array.isArray(g)&&g.length===1){
  const q=g[0],parts=['price_jpy','fx_jpy','nav_jpy','rounding_jpy'];
  if(q&&dayStamp(q.base_date)!==null&&dayStamp(q.date)!==null&&q.base_date<q.date&&q.date<=snapshot.date&&parts.every(k=>finite(q[k]))&&finite(q.change_jpy)&&Math.abs(parts.reduce((s,k)=>s+q[k],0)-q.change_jpy)<=1)
   attribution={base_date:q.base_date,date:q.date,...Object.fromEntries(parts.map(k=>[k,q[k]])),change_jpy:q.change_jpy,status:a.status};
 }
 const d=snapshot.dividends;
 let dividends=null;
 if(['partial','complete'].includes(d?.status)&&Array.isArray(d.rows)&&d.rows.length===d.covered_count&&d.holding_count===rows.length&&d.rows.length>0&&d.rows.every(r=>validAmount(r.annual_jpy))&&validAmount(d.covered_annual_jpy)&&Math.abs(d.rows.reduce((s,r)=>s+r.annual_jpy,0)-d.covered_annual_jpy)<=1&&finite(d.coverage_pct)&&d.coverage_pct>=0&&d.coverage_pct<=100&&dayStamp(d.as_of)!==null&&d.as_of<=snapshot.date&&(dayStamp(snapshot.date)-dayStamp(d.as_of))/DAY<=4){
  const held=new Map(rows.map(r=>[r.symbol,r.curr_jpy])),keys=d.rows.map(r=>r.symbol);
  if(new Set(keys).size===keys.length&&keys.every(k=>held.has(k))&&Math.abs(keys.reduce((s,k)=>s+held.get(k),0)/total*100-d.coverage_pct)<=.011&&(d.status==='complete'?keys.length===rows.length&&d.annual_jpy===d.covered_annual_jpy:keys.length<rows.length&&d.annual_jpy===null))
   dividends={status:d.status,covered_annual_jpy:d.covered_annual_jpy,coverage_pct:d.coverage_pct,covered_count:d.covered_count,holding_count:d.holding_count,as_of:d.as_of};
 }
 const risk=balanceDrawdown(historyWindow(snapshot.history,snapshot.date,90));
 const top=concentration.top.map(g=>({label:g.label,value_jpy:g.value,pct:g.value/total*100}));
 return {date:snapshot.date,total_jpy:total,comparisons,attribution,dividends,concentration:{top,top_pct:concentration.topPct},drawdown:risk?{pct:risk.worst.pct,from:risk.from,to:risk.to,count:risk.count}:null,direct_usd_per_yen_jpy:validAmount(snapshot.direct_usd_per_yen_jpy)?snapshot.direct_usd_per_yen_jpy:null};
}


/** Exact whole-yen entry for the existing DC field (stored in units of 10,000 yen). */
export function dcYenInput(raw){
 if(typeof raw!=='string'||!/^\d+$/.test(raw))return null;
 const value=Number(raw);
 return Number.isSafeInteger(value)&&validAmount(value)?value:null;
}
/** Local-only estimates; cost must describe the same valuation date as the balance. */
export function dcMetrics(balanceMan,costYen,feePct){
 if(!validAmount(balanceMan)||balanceMan>1e7)return null;
 const balance=Math.round(balanceMan*10000);
 const cost=validAmount(costYen)&&Number.isSafeInteger(costYen)?costYen:null;
 const profit=cost===null?null:balance-cost;
 return {balance,profit,profitPct:cost!==null&&cost>0?profit/cost*100:null,
  annualFee:finite(feePct)&&feePct>=0&&feePct<=100?balance*(feePct/100):null};
}
