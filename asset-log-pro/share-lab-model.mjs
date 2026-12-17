// Pure calculations for share lab. Never retrieve or persist private or benchmark data.
import {finite,validAmount,historyWindow,allocationGroups,morningBrief} from './model.mjs';
const DAY=86400000;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const yearOK=y=>typeof y==='string'&&/^\d{4}$/.test(y)&&+y>=1900;
const money=v=>Number.isSafeInteger(v)&&v>=0&&v<=1e11;
const signed=v=>Number.isSafeInteger(v)&&Math.abs(v)<=1e11;
export function laborHours(change,wage){return finite(change)&&validAmount(wage)&&wage>0?change/wage:null;}
export function expenseCoverage(annual,monthly){
 if(!money(annual)||!Array.isArray(monthly)||monthly.length!==4||!monthly.every(money)||!monthly.some(v=>v>0))return null;
 let remaining=annual/12;
 return monthly.map(cost=>{const covered=Math.min(cost,remaining);remaining-=covered;return {cost,covered,pct:cost?covered/cost*100:null};});
}
export function milestones(balance){
 if(!validAmount(balance))return null;
 const step=1e7,next=(Math.floor(balance/step)+1)*step;
 return {next,remaining:next-balance,goals:[1e8,2e8,3e8].map(target=>({target,pct:balance/target*100,remaining:Math.max(0,target-balance)}))};
}
export function monthlyChanges(rows,asOf,month){
 if(!date(asOf)||typeof month!=='string'||!/^\d{4}-\d{2}$/.test(month)||!date(month+'-01')||month>asOf.slice(0,7))return null;
 const hist=historyWindow(rows,asOf,null), lookup=new Map(hist.map(r=>[r.date,r.total_jpy]));
 const start=Date.parse(month+'-01'),out=[];
 for(let t=start;new Date(t).toISOString().slice(0,7)===month;t+=DAY){
  const d=new Date(t).toISOString().slice(0,10),p=new Date(t-DAY).toISOString().slice(0,10);
  out.push({date:d,weekday:new Date(t).getUTCDay(),change:lookup.has(d)&&lookup.has(p)?lookup.get(d)-lookup.get(p):null});
 }
 return out;
}
export function balanceShock(balance,pct){
 if(!validAmount(balance)||![-10,-20,-30,-50].includes(pct))return null;
 return {end:balance*(1+pct/100),change:balance*pct/100};
}
export function futureSpend(monthly,rate,years){
 if(!money(monthly)||!finite(rate)||rate< -50||rate>30||!Number.isInteger(years)||years<1||years>50)return null;
 const f=(1+rate/100)**(1/12);let value=0;
 for(let i=0;i<years*12;i++)value=value*f+monthly;
 return Number.isFinite(value)?{value,principal:monthly*years*12}:null;
}
// Input lines are date, signed yen. Empty text is valid only with explicit complete-ledger confirmation.
export function parseFlows(raw){
 if(typeof raw!=='string'||raw.length>20000)return null;
 const lines=raw.trim()?raw.trim().split(/\r?\n/):[];
 if(lines.length>400)return null;
 const out=[];for(const line of lines){
  const p=line.split(',').map(s=>s.trim());if(p.length!==2||!date(p[0])||!/^[-+]?\d+$/.test(p[1])||!signed(Number(p[1]))||Number(p[1])===0)return null;
  out.push({date:p[0],amount:Number(p[1])});
 }return out;
}
export function reconcileFlows(rows,asOf,start,end,flows,confirmed){
 if(!confirmed||!date(start)||!date(end)||start>=end||!Array.isArray(flows)||flows.length>400)return null;
 const h=historyWindow(rows,asOf,null),a=h.find(r=>r.date===start),b=h.find(r=>r.date===end);
 if(!a||!b||!flows.every(f=>date(f?.date)&&f.date>start&&f.date<=end&&signed(f.amount)&&f.amount!==0))return null;
 const deposits=flows.reduce((s,f)=>s+Math.max(0,f.amount),0),withdrawals=flows.reduce((s,f)=>s+Math.max(0,-f.amount),0);
 const change=b.total_jpy-a.total_jpy,net=deposits-withdrawals;
 return {start:a.total_jpy,end:b.total_jpy,change,deposits,withdrawals,net,residual:change-net};
}
// Manual, same-date JPY total-return levels for S&P500 and NASDAQ100; no automatic sourcing.
export function parseLevels(raw){
 if(typeof raw!=='string'||raw.length>50000||!raw.trim())return null;
 const lines=raw.trim().split(/\r?\n/);if(lines.length>401)return null;
 const out=new Map();
 for(const line of lines){
  const p=line.split(',').map(s=>s.trim());
  if(p.length!==3||!date(p[0])||out.has(p[0])||!p.slice(1).every(v=>/^\d+(\.\d+)?$/.test(v)&&Number(v)>0&&Number(v)<=1e11))return null;
  out.set(p[0],p.slice(1).map(Number));
 }return out;
}
export function compareBenchmarks(bridge,start,end,flows,levels,confirmed){
 if(!confirmed||!bridge||!(levels instanceof Map)||!levels.has(start)||!levels.has(end)||!Array.isArray(flows))return null;
 if(!levels.get(start)?.every(v=>finite(v)&&v>0)||!levels.get(end)?.every(v=>finite(v)&&v>0))return null;
 const days=[...new Set([...flows.map(f=>f.date),end])].sort(),out=[];
 if(days.some(d=>d<=start||d>end||!levels.has(d)))return null;
 for(let i=0;i<2;i++){
  let units=bridge.start/levels.get(start)[i];
  for(const d of days){
   const level=levels.get(d)[i];if(!finite(level)||level<=0)return null;
   units+=flows.filter(f=>f.date===d).reduce((s,f)=>s+f.amount,0)/level;
   if(!finite(units)||units<0)return null;
  }
  const value=units*levels.get(end)[i];if(!finite(value))return null;out.push(value);
 }
 return {actual:bridge.end,sp:out[0],nasdaq:out[1]};
}
const styleGroups={growth:new Set(['QQQ','29313233','89311265','04311181','79314186']),income:new Set(['VYM','HDV','SPYD','SCHD','8931224C']),broad:new Set(['VTI','VT','VOO','89311199'])};
export function investmentStyle(rows,total){
 if(!allocationGroups(rows,total))return null;
 const amounts={growth:0,income:0,broad:0,unknown:0};
 for(const r of rows){const k=Object.keys(styleGroups).find(k=>styleGroups[k].has(r.symbol))??'unknown';amounts[k]+=r.curr_jpy;}
 const entries=Object.entries(amounts).map(([key,value])=>({key,value,pct:value/total*100}));
 const ranked=entries.filter(x=>x.key!=='unknown').sort((a,b)=>b.value-a.value);
 const label=amounts.unknown>=total/2?'分類対象不足':ranked[0].value>=total/2?({growth:'成長指数型',income:'配当志向型',broad:'広範囲指数型'})[ranked[0].key]:'複合型';
 return {entries,label};
}
export function wrapped(rows,asOf,year){
 if(!yearOK(year)||!date(asOf)||year>asOf.slice(0,4))return null;
 const h=historyWindow(rows,asOf,null).filter(r=>r.date.slice(0,4)===year);
 if(!h.length)return null;
 let max=h[0].total_jpy,records=0,largest=null;
 for(let i=1;i<h.length;i++){
  if(h[i].total_jpy>max){max=h[i].total_jpy;records++;}
  if(Date.parse(h[i].date)-Date.parse(h[i-1].date)!==DAY)continue;
  const change=h[i].total_jpy-h[i-1].total_jpy;
  if(largest===null||Math.abs(change)>Math.abs(largest.change))largest={date:h[i].date,change};
 }
 const first=h[0],last=h.at(-1),change=h.length>1?last.total_jpy-first.total_jpy:null;
 return {from:first.date,to:last.date,count:h.length,first:first.total_jpy,last:last.total_jpy,max,records,largest,change,pct:change!==null&&first.total_jpy>0?change/first.total_jpy*100:null};
}
export function verifiedDay(snapshot){return morningBrief(snapshot)?.comparisons.day??null;}
