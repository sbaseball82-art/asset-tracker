// Pure calculations; no I/O and no assumptions about unavailable data.
export const finite = v => typeof v === 'number' && Number.isFinite(v);
export const validAmount = v => finite(v) && v >= 0 && v <= 1e11;
export const parseAmount = v => typeof v === 'string' && v.trim() !== '' && validAmount(Number(v)) ? Number(v) : null;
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
