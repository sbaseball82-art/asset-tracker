// Private income ledger and explicit hypothetical projection. No network or storage.
export const MAX_RECORDS=180;
const accounts=['NISA','特定口座','一般口座','その他'];
const kinds=['income','capital','unknown'];
export function validDate(v){return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;}
const amount=v=>Number.isSafeInteger(v)&&v>=0&&v<=1e10;
const symbol=v=>typeof v==='string'&&/^[A-Z0-9._-]{1,24}$/.test(v);
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===k;
export function validateIncome(o){
 if(!keys(o,'receipts,schedules')||!Array.isArray(o.receipts)||!Array.isArray(o.schedules)||o.receipts.length+o.schedules.length>MAX_RECORDS)throw Error('income');
 const receipts=o.receipts.map(r=>{
  if(!keys(r,'account,date,gross,kind,net,symbol')||!validDate(r.date)||!symbol(r.symbol)||!accounts.includes(r.account)||!kinds.includes(r.kind)||!amount(r.net)||(r.gross!==null&&(!amount(r.gross)||r.net>r.gross)))throw Error('receipt');
  return {date:r.date,symbol:r.symbol,account:r.account,kind:r.kind,gross:r.gross,net:r.net};
 });
 const schedules=o.schedules.map(r=>{
  if(!keys(r,'ex,pay,symbol')||!symbol(r.symbol)||!(r.ex===null||validDate(r.ex))||!(r.pay===null||validDate(r.pay))||(!r.ex&&!r.pay)||(r.ex&&r.pay&&r.pay<r.ex))throw Error('schedule');
  return {symbol:r.symbol,ex:r.ex,pay:r.pay};
 });
 return {receipts,schedules};
}
export const emptyIncome=()=>({receipts:[],schedules:[]});
export function summarizeIncome(receipts,year){
 const years=new Map(),accountTotals=new Map();let net=0,other=0,gross=0,grossKnown=true,count=0;
 for(const r of receipts){
  const y=r.date.slice(0,4);
  if(r.kind==='income'){years.set(y,(years.get(y)||0)+r.net);if(y===year){net+=r.net;count++;accountTotals.set(r.account,(accountTotals.get(r.account)||0)+r.net);if(r.gross===null)grossKnown=false;else gross+=r.gross;}}
  else if(y===year)other+=r.net;
 }
 return {net:count?net:null,gross:count&&grossKnown?gross:null,other,years:[...years].sort((a,b)=>a[0].localeCompare(b[0])),accounts:[...accountTotals],count};
}
export function dividendScenario(initial,yieldPct,growthPct,reinvestPct){
 if(!amount(initial)||![yieldPct,growthPct,reinvestPct].every(Number.isFinite)||yieldPct<0||yieldPct>30||growthPct< -50||growthPct>30||reinvestPct<0||reinvestPct>100)return null;
 const out=[initial];for(let n=1;n<=20;n++)out.push(out[n-1]*(1+growthPct/100+yieldPct/100*reinvestPct/100));
 return out.every(Number.isFinite)?out:null;
}

// Monthly actual receipts; no records is unknown, not a zero payment.
export function monthlyIncome(receipts,year){
 if(typeof year!=='string'||!/^\d{4}$/.test(year)||Number(year)<1900)return null;
 let valid;
 try{valid=validateIncome({receipts,schedules:[]}).receipts;}catch{return null;}
 const months=Array.from({length:12},(_,i)=>({month:i+1,net:null,gross:null,count:0,other:null}));
 const missingGross=new Set();
 for(const r of valid){
  if(r.date.slice(0,4)!==year)continue;
  const m=months[Number(r.date.slice(5,7))-1];
  if(r.kind!=='income'){m.other=(m.other??0)+r.net;continue;}
  m.count++;m.net=(m.net??0)+r.net;
  if(r.gross===null)missingGross.add(m.month);
  else m.gross=(m.gross??0)+r.gross;
 }
 for(const m of months)if(missingGross.has(m.month))m.gross=null;
 return months;
}

// Recorded cash income by instrument; never infer missing receipts or gross amounts.
export function incomeBySymbol(receipts,year){
 if(typeof year!=='string'||!/^\d{4}$/.test(year)||Number(year)<1900)return null;
 let valid;
 try{valid=validateIncome({receipts,schedules:[]}).receipts;}catch{return null;}
 const totals=new Map();
 for(const r of valid){
  if(r.kind!=='income'||r.date.slice(0,4)!==year)continue;
  const t=totals.get(r.symbol)??{symbol:r.symbol,net:0,gross:0,count:0};
  t.net+=r.net;t.count++;
  if(r.gross===null||t.gross===null)t.gross=null;
  else t.gross+=r.gross;
  totals.set(r.symbol,t);
 }
 return [...totals.values()].sort((a,b)=>b.net-a.net||a.symbol.localeCompare(b.symbol));
}
