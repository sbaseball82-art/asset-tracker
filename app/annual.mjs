// Public per-unit histories and a separate private, dated quantity ledger.
import {validateIncome, summarizeIncome, incomeBySymbol} from './income.mjs';
import {instrumentLabel} from './model.mjs';

const valid=n=>Number.isFinite(n)&&n>=0;
export function annualGrowth(totals,year){
 const prior=totals[Number(year)-1],now=totals[year];
 return valid(now)&&valid(prior)&&prior>0?(now-prior)*100/prior:null;
}

export function savePositions(income,updates){
 const list=[...(income.positions||[])];
 for(const p of updates){
  const index=list.findIndex(q=>q.date===p.date&&q.symbol===p.symbol);
  if(index<0)list.push(p);else list[index]=p;
 }
 return validateIncome({...income,positions:list});
}

// Exact decimal products up to the 8 digits exported by the collector.
// Banker's rounding matches Decimal.round in the public pipeline.
function yenProduct(lines,unit,fx){
 if(!valid(fx)||fx===0||lines.some(([v,q])=>!valid(v)||!Number.isSafeInteger(q)||q<0))return null;
 const scaled=v=>BigInt(v.toFixed(8).replace('.',''));
 const numerator=lines.reduce((s,[v,q])=>s+scaled(v)*BigInt(q),0n)*scaled(fx);
 const denominator=BigInt(unit)*10000000000000000n;
 const n=numerator/denominator,r=2n*(numerator%denominator);
 const result=Number(n+(r>denominator||r===denominator&&n%2n===1n?1n:0n));
 return Number.isSafeInteger(result)?result:null;
}
const sum=values=>values.length&&values.every(valid)?values.reduce((a,b)=>a+b,0):null;
export function annualRows(series,held,year,positions=[],partial=false){
 const sources=new Map(series.rows.map(r=>[r.symbol,r]));
 return held.map(h=>{
  const symbol=h.symbol,fund=h.category==='fund',unit=fund?10000:1;
  const src=sources.get(symbol),totals=src?.totals||{},amount=totals[year];
  const fx=fund?1:series.rate;
  const current=yenProduct([[amount,h.quantity]],unit,fx);
  const balances=positions.filter(p=>p.symbol===symbol).sort((a,b)=>b.date.localeCompare(a.date));
  const events=(src?.events||[]).filter(e=>e.ex_date.slice(0,4)===year).map(e=>{
   const quantity=balances.find(p=>p.date<=e.ex_date)?.quantity??null;
   const gross=quantity===null?null:quantity*e.amount/unit;
   return {...e,quantity,gross};
  });
  const comparable=valid(amount)&&Math.abs((sum(events.map(e=>e.amount))??0)-amount)<1e-8;
  const eligible=comparable?yenProduct(events.map(e=>[e.amount,e.quantity]),unit,fx):null;
  return {symbol,fund,quantity:h.quantity,totals,amount,current,eligible,events,
          growth:partial?null:annualGrowth(totals,year)};
 }).sort((a,b)=>(b.current??-1)-(a.current??-1)||a.symbol.localeCompare(b.symbol));
}

const $=id=>document.getElementById(id);
const el=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n;};
const yen=n=>valid(n)?n.toLocaleString('ja-JP')+'円':'未確認';
const money=(n,fund)=>valid(n)?(fund?'':'$')+n.toLocaleString('ja-JP',{maximumFractionDigits:8})+(fund?'円':''):'未確認';
const count=(n,fund)=>valid(n)?n.toLocaleString('ja-JP')+(fund?'口':'株'):'未登録';
const pct=n=>n===null?'比較不可':(n>0?'+':'')+n.toFixed(2)+'%';
function line(parent,key,value,css){
 const row=el('div',undefined,'line');row.append(el('span',key),el('strong',value,css));parent.append(row);
}

export function setupAnnual(getState,commit,day){
 const year=$('distributionYear'),ticker=$('balanceSymbol'),when=$('balanceDate'),qty=$('balanceQuantity');
 const status=$('balanceStatus'),list=$('balanceList'),report=$('annualReport');
 const name=s=>s==='8931224C'?'SBI・S・米国高配当':instrumentLabel(s);
 function reset(){
  when.value=day();qty.value='';status.textContent='';ticker.selectedIndex=0;
  year.replaceChildren();$('balanceEditor').open=false;
 }
 function render(){
  const {snapshot,income}=getState(),series=snapshot?.dividends?.years;
  const held=snapshot?.holdings||[],positions=income.positions||[];
  const selected=ticker.value,open=new Set([...report.querySelectorAll('details[open]')].map(n=>n.dataset.symbol));
  ticker.replaceChildren();list.replaceChildren();report.replaceChildren();
  const funds=new Set(held.filter(h=>h.category==='fund').map(h=>h.symbol));
  for(const h of held)ticker.add(new Option(name(h.symbol)+(funds.has(h.symbol)?'（口）':'（株）'),h.symbol));
  if(held.some(h=>h.symbol===selected))ticker.value=selected;
  for(const p of [...positions].sort((a,b)=>b.date.localeCompare(a.date))){
   const entry=el('div',undefined,'balance-entry');
   const del=el('button','削除');del.type='button';
   del.onclick=()=>{
    if(confirm('この日付の数量を削除しますか？')){
     commit({...income,positions:positions.filter(x=>x!==p)});
     status.textContent='削除しました。変更は設定から暗号化保存できます。';
    }
   };
   entry.append(el('span',p.date+'　'+name(p.symbol)+'　'+p.quantity.toLocaleString('ja-JP')),del);list.append(entry);
  }
  const enabled=held.length>0;
  for(const id of ['balanceSave','balanceFill','balanceAll'])$(id).disabled=!enabled;
  if(!Array.isArray(series?.rows)||!enabled){
   year.disabled=true;report.append(el('p','年別の公表データが未取得です。本人の入金記録は下の受取管理で確認できます。'));return;
  }
  year.disabled=false;
  const thisYear=snapshot.date.slice(0,4),previous=year.value;
  const choices=new Set(series.rows.flatMap(r=>Object.keys(r.totals)));
  choices.add(thisYear);
  year.replaceChildren();
  for(const y of [...choices].sort().reverse())year.add(new Option(y+'年'+(y===thisYear?'（年初来）':''),y));
  year.value=choices.has(previous)?previous:choices.has(String(+thisYear-1))?String(+thisYear-1):year.options[0].value;
  const y=year.value,partial=y===thisYear;
  const rows=annualRows(series,held,y,positions,partial);
  const known=rows.filter(r=>r.current!==null),eligible=rows.filter(r=>r.eligible!==null);
  const actual=summarizeIncome(income.receipts,y),receipts=incomeBySymbol(income.receipts,y)||[];
  const heading=el('div',undefined,'annual-heading');
  heading.append(el('small',y+'年'+(partial?' 年初来':'')+' ／ 現在数量での税引前参考額'+(known.length<rows.length?'（確認分のみ）':'')));
  heading.append(el('strong',known.length?yen(sum(known.map(r=>r.current))):'未確認','annual-total'));
  heading.append(el('small',known.length+'/'+rows.length+'銘柄　'+(series.rate?series.fx_date+'　1ドル '+series.rate+'円':'為替未確認')));
  if(+y>=2026){
   const complete=eligible.length===rows.length;
   line(heading,'対象日の数量で計算',complete?yen(sum(eligible.map(r=>r.eligible))):'未確定');
   if(!complete)heading.append(el('small','公表額・数量などを要確認　'+(rows.length-eligible.length)+'銘柄。現在数量での代用はしません。'));
  }
  line(heading,'明細の税引前額（入金年）',actual.count?yen(actual.gross):'未記録');
  heading.append(el('small','本人の配当・普通分配金 '+actual.count+'件。税引前額が未入力の明細があると未確認になります。'));
  report.append(heading);
  report.append(el('p','単価は米国商品1株、投信1万口あたり。前年の年間単価と比較し、保有数と為替の影響を除きます。','muted'));
  for(const r of rows){
   const box=el('details',undefined,'annual-item');box.dataset.symbol=r.symbol;box.open=open.has(r.symbol);
   const summary=el('summary');
   summary.append(el('strong',name(r.symbol)),el('span',yen(r.current)));
   const label=partial?'年途中':pct(r.growth);
   summary.append(el('small',money(r.amount,r.fund)+'　×　'+count(r.quantity,r.fund)+(r.fund?' ÷ 1万':'')),
      el('b',label,r.growth>0?'positive':r.growth<0?'negative':'muted'));
   box.append(summary);
   if(r.symbol==='HDV')box.append(el('small','すべて2026年4月の分割後換算。分割前の数量は5倍にして登録してください。'));
   if(r.symbol==='8931224C')box.append(el('small','2025年は初回決算の分配が0円のため、有額分配は3回。2026年は4回です。'));
   if(r.symbol==='89311265'&&y==='2026')box.append(el('small','2026年は初回決算前です。'));
   box.append(el('h4','年間単価と増配率'));
   for(const yr of Object.keys(r.totals).sort().reverse()){
    const value=annualGrowth(r.totals,yr);
    line(box,yr+'年　'+money(r.totals[yr],r.fund),yr===thisYear?'年初来':pct(value));
   }
   if(r.events.length){
    box.append(el('h4',y+'年の権利落ち日・決算日'));
    for(const e of r.events){
     const entry=el('div',undefined,'annual-event');
     line(entry,e.ex_date,money(e.amount,r.fund));
     entry.append(el('small','支払日 '+(e.pay_date||'未確認')));
     line(entry,count(e.quantity,r.fund),e.gross===null?'数量未登録':money(e.gross,r.fund));
     box.append(entry);
    }
    line(box,'対象日の数量・税引前換算',yen(r.eligible));
   }
   const recorded=receipts.find(a=>a.symbol===r.symbol);
   line(box,'入金年の明細・税引前',recorded?yen(recorded.gross):'未記録');
   report.append(box);
  }
 }
 function save(entries){
  try{
   const {income}=getState();
   if(!entries.length||entries.some(p=>p.date>day()||!p.date||p.quantity===null))throw Error();
   const next=savePositions(income,entries);
   if(entries.some(p=>income.positions?.some(v=>v.date===p.date&&v.symbol===p.symbol))&&!confirm('同じ銘柄・適用日の数量を置き換えますか？'))return;
   commit(next);qty.value='';status.textContent='記録しました。設定で暗号化保存すると次回も復元できます。';
  }catch{status.textContent='適用日と変更後の総数量を確認してください。数量履歴は240件までです。';}
 }
 $('balanceSave').onclick=()=>save([{symbol:ticker.value,date:when.value,quantity:qty.value!==''&&qty.validity.valid?Number(qty.value):null}]);
 $('balanceFill').onclick=()=>{qty.value=getState().snapshot?.holdings.find(h=>h.symbol===ticker.value)?.quantity??'';};
 $('balanceAll').onclick=()=>{
  const {snapshot}=getState();
  if(snapshot&&confirm(snapshot.date+'の公開数量をこの日からの対象数量として記録しますか？ 権利の有無をご確認ください。'))
   save(snapshot.holdings.map(h=>({symbol:h.symbol,date:snapshot.date,quantity:h.quantity})));
 };
 ticker.onchange=()=>{qty.value='';};
 year.onchange=render;
 $('goReceipt').onclick=()=>{if(year.value)$('incomeYear').value=year.value;$('incomeYear').dispatchEvent(new Event('input'));$('grossEntry').scrollIntoView({block:'start'});};
 reset();
 return {render,reset};
}
