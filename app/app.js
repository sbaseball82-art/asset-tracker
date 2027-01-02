import {setupAnnual} from './annual.mjs';
import {groupedValues,donut,ring,linePlot,monthlyBars,allocationPercent,postGraphic} from './charts.mjs';
import {emptyIncome,validateIncome,summarizeIncome,monthlyIncome,incomeBySymbol,dividendScenario} from './income.mjs';
import {MAX_BACKUP_BYTES,parseEnvelope,seal,unseal} from './private-storage.mjs';
import {finite,validAmount,parseAmount,publicStamp,publicSnapshotFresh,selectPublicSnapshot,registeredTotal,dcYenInput,dcMetrics,investmentCapacity,project,requiredMonthlyYen,hitYear,instrumentLabel,allocationGroups,historyWindow,historyStats,balanceDrawdown,allocationConcentration,morningBrief} from './model.mjs';
import {setupShareLab} from './share-lab.mjs';
import {setupReplay} from './replay.mjs';
import {setupPurchase} from './purchase.mjs';
import {setupLife} from './life.mjs';
let shareLab=null;
function ownBalance(){
 return registeredTotal(current(),assetTypes.map((_,i)=>parseAmount($('asset'+i).value)),$('verified').checked&&!assetTypes.some((_,i)=>!$('asset'+i).validity.valid));
}
const $=id=>document.getElementById(id), yen=v=>finite(v)?Math.round(v).toLocaleString('ja-JP')+'円':'未確認', man=v=>finite(v)?v.toLocaleString('ja-JP',{maximumFractionDigits:2})+'万円':'未確認', sign=v=>finite(v)?(v>0?'+':'')+yen(v):'未確認', pct=v=>finite(v)?v.toFixed(2)+'%':'未確認';
const set=(id,v)=>{$(id).textContent=v;}, el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
function line(parent,label,value){const e=el('div');e.className='line';e.append(el('span',label),el('strong',value));parent.append(e);}
const assetTypes=['現金（手元）','預金','NISA（公開分を除く）','iDeCo（公開分を除く）','企業型DC（公開分を除く）','その他投資（公開分を除く）'];
assetTypes.forEach((label,i)=>{const l=el('label',label+'（万円）');const inp=el('input');inp.id='asset'+i;inp.type='number';inp.inputMode='decimal';inp.min='0';inp.max='10000000';inp.step='any';inp.placeholder='未登録';l.append(inp);$('assets').append(l);});
const ids=[...assetTypes.map((_,i)=>'asset'+i),'gross','net','expenses','annual','rate','base'];
let data=null,lastAcceptedPublic=null,postText='',aiText='',refreshId=0,graphicURL=null,graphicDate=null,graphicTimer=null;
function snapshotFresh(){return publicSnapshotFresh(data);}
function current(){return data?.complete===true&&data.status==='ok'&&snapshotFresh()&&validAmount(data.total_jpy)?data.total_jpy:null;}
function resetDcInputs(){
 for(const id of ['dcYen','dcCost','dcFee'])$(id).value='';
 set('dcStatus','');
}
function renderDc(){
 const balance=$('asset4'),cost=$('dcCost'),fee=$('dcFee'),box=$('dcMetrics');
 const c=dcYenInput(cost.value),f=fee.validity.valid?parseAmount(fee.value):null;
 const metrics=dcMetrics(balance.validity.valid?parseAmount(balance.value):null,c,f);
 set('dcBalance',metrics?yen(metrics.balance):'未登録・要確認');
 box.replaceChildren();
 if(cost.value!==''&&c===null)box.append(el('p','取得金額は0以上の整数円で入力してください。'));
 if(fee.validity.badInput||(fee.value!==''&&(f===null||f>100)))box.append(el('p','信託報酬は0〜100%の数値で入力してください。'));
 line(box,'評価損益',sign(metrics?.profit));
 line(box,'取得金額に対する損益率',pct(metrics?.profitPct));
 line(box,'年間信託報酬の概算',yen(metrics?.annualFee));
 const home=$('dcHomeMetrics');
 set('dcHomeBalance',metrics?yen(metrics.balance):'未登録・要確認');
 home.replaceChildren();
 line(home,'評価損益',sign(metrics?.profit));
 line(home,'取得金額に対する損益率',pct(metrics?.profitPct));
 line(home,'年間信託報酬の概算',yen(metrics?.annualFee));
}
function updatePlan(){
 renderDc();
 const amount=ownBalance();
 const invalidAsset=assetTypes.some((_,i)=>$('asset'+i).validity.badInput||($('asset'+i).value!==''&&parseAmount($('asset'+i).value)===null));
 const entered=assetTypes.filter((_,i)=>parseAmount($('asset'+i).value)!==null).length;
 set('privateTotal',amount===null?'算出保留':yen(amount));
 const publicOnly=current();
 const privateHint=amount===null&&publicOnly!==null?' 公開投資資産のみ：'+yen(publicOnly)+'。'+(entered?'追加資産の重複確認が必要です。':'追加資産は未登録です。'):'';
 set('privateCoverage',(invalidAsset?'入力エラー：追加資産は0以上の有効な金額を入力してください。':entered+'/'+assetTypes.length+'項目登録済み。未登録資産は含まれません。')+privateHint);
 const gross=parseAmount($('gross').value),net=parseAmount($('net').value),exp=parseAmount($('expenses').value),cap=investmentCapacity(net,exp);
 const consistent=['gross','net','expenses'].every(id=>$(id).validity.valid)&&(gross===null||net===null||net<=gross);
 set('capacity',!consistent?'入力エラー：金額の範囲または額面と手取りをご確認ください。':cap===null?'年間投資余力：未計算':'年間投資余力：'+man(cap));
 $('applyCapacity').disabled=!consistent||cap===null||cap<0;
 const start=$('base').value==='private'?amount:current(),a=parseAmount($('annual').value),r=$('rate').value.trim()===''?null:Number($('rate').value);
 const out=$('annual').validity.valid&&$('rate').validity.valid?project(start,a,r):null,box=$('projection');box.replaceChildren();
 if(!out){box.append(el('p','有効な開始資産・投資額・利回りを入力してください。'));return;}
 linePlot(box,out.slice(0,31).map((v,i)=>({x:i,y:v,label:i+'年'})),{label:'資産形成の30年間試算',step:1,zero:true,marks:[0,10,20,30].map(i=>({x:i,label:i+'年'}))});
 for(const target of [1e8,2e8,3e8]){const hit=hitYear(out,target);line(box,(target/1e8)+'億円',hit===null?'50年以内未到達':hit===0?'到達済み':hit+'年後');}
 for(const n of [5,10,20,30])line(box,n+'年後の試算',yen(out[n]));
 box.append(el('h3','目標別の必要月額'));
 box.append(el('small','現在の開始資産・仮定利回りから逆算。毎月末の均等入金、年利を実効月利に換算。年間追加投資額とは別の試算です。税・費用なし。'));
 for(const years of [10,20,30])for(const target of [1e8,2e8,3e8]){
  const required=requiredMonthlyYen(start,target,r,years);
  line(box,years+'年で'+target/1e8+'億円',required===null?'未算出':yen(required)+'/月');
 }
}
let historyDays=90,allocationMode='grouped',riskDays=90;
function renderChart(){
 const box=$('chart'),stats=$('historyStats');box.replaceChildren();stats.replaceChildren();
 const h=historyWindow(data?.history,data?.date,historyDays),s=historyStats(h);
 if(!s){set('chartCaption','選択期間に検証済み履歴がありません。');return;}
 const summary=el('div');summary.className='history-stats';
 for(const [label,value] of [['評価額差（入出金含む）',sign(s.change)],['評価額の変化率',pct(s.changePct)],['期間内最高額',yen(s.max)],['期間内最低額',yen(s.min)]]){
  const cell=el('div');cell.append(el('small',label),el('strong',value));summary.append(cell);
 }stats.append(summary);
 if(h.length<2){set('chartCaption',h[0].date+' ／ 記録1件。推移・増減の算出には2件以上必要です。');return;}
 const vs=h.map(x=>x.total_jpy),lo=s.min,hi=s.max,span=hi-lo||1,dates=h.map(x=>Date.parse(x.date)),duration=dates.at(-1)-dates[0]||1;
 const svg=(tag,attrs)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;};
 const left=48,right=311,top=12,bottom=113;
 const axisText=(x,y,value,anchor)=>{const node=svg('text',{x,y,fill:'#a4b4c9','font-size':10,'text-anchor':anchor});node.textContent=value;box.append(node);};
 for(let i=0;i<3;i++){const y=bottom-(bottom-top)*i/2;box.append(svg('line',{x1:left,x2:right,y1:y,y2:y,stroke:'#26374d'}));axisText(left-4,y+3,Math.round((lo+(hi-lo)*i/2)/10000).toLocaleString('ja-JP')+'万','end');}
 axisText(left,137,h[0].date.slice(5).replace('-','/'),'start');axisText(right,137,h.at(-1).date.slice(5).replace('-','/'),'end');
 const xy=j=>[left+(dates[j]-dates[0])/duration*(right-left),bottom-(hi===lo?0.5:(vs[j]-lo)/span)*(bottom-top)];
 for(let i=1;i<h.length;i++){if(dates[i]-dates[i-1]!==86400000)continue;const [x1,y1]=xy(i-1),[x2,y2]=xy(i);box.append(svg('line',{x1,y1,x2,y2,stroke:'#51d1d0','stroke-width':2.5}));}
 for(let i=0;i<h.length;i++){const [cx,cy]=xy(i);const dot=svg('circle',{cx,cy,r:2,fill:'#51d1d0'});const title=svg('title',{});title.textContent=h[i].date+' '+yen(vs[i]);dot.append(title);box.append(dot);}
 set('chartCaption',h[0].date+' ～ '+h.at(-1).date+' ／ '+s.count+'件の記録（欠損日は線を接続しません）');
}
function renderAttribution(ok){
 const snap=$('snapshotBridge'),quotes=$('quoteAttribution');snap.replaceChildren();quotes.replaceChildren();
 const a=ok?data?.attribution:null,s=a?.snapshot;
 snap.append(el('h3','資産記録ベース'));
 if(s){snap.append(el('p',s.base_date+' → '+s.date));line(snap,'総評価額の増減',sign(s.gross_change_jpy));line(snap,'数量変化による概算拠出',sign(s.estimated_flow_jpy));line(snap,'概算拠出を除く増減',sign(s.market_change_jpy));}
 else snap.append(el('p','比較可能な資産記録が不足しています。'));
 quotes.append(el('h3','株価・為替・基準価額の寄与'));
 if(!Array.isArray(a?.groups)||!a.groups.length){quotes.append(el('p','検算できる価格データが不足しています。'));if(a?.excluded?.length){const d=el('details');d.append(el('summary','未算出銘柄と理由'));for(const r of a.excluded)line(d,displaySymbol(r.symbol),r.reason);quotes.append(d);}return;}
 const coverage=el('p','検算対象 '+a.covered_count+'/'+a.holding_count+'商品（評価額ベース '+pct(a.coverage_pct)+'）');
 coverage.className=a.status==='complete'?'muted':'warning';quotes.append(coverage);
 if(a.status!=='complete')quotes.append(el('p','一部未確認または価格期間が異なります。全体の寄与額ではありません。'));
 for(const g of a.groups){
  const block=el('div');block.className='attribution-group';
  block.append(el('h4',g.base_date+' → '+g.date));
  for(const [key,label] of [['price_jpy','USD株価（個別株・ETF）'],['fx_jpy','直接USD分の為替'],['nav_jpy','投信基準価額'],['rounding_jpy','丸め差'],['change_jpy','対象商品の合計']])line(block,label,sign(g[key]));
  const detail=el('details');detail.append(el('summary','銘柄別の寄与（絶対額順）'));
  for(const r of g.rows||[])line(detail,displaySymbol(r.symbol),sign(r.change_jpy));
  block.append(detail);quotes.append(block);
 }
 if(a.excluded?.length){const d=el('details');d.append(el('summary','未算出銘柄と理由'));for(const r of a.excluded)line(d,displaySymbol(r.symbol),r.reason);quotes.append(d);}
}
function dividendHeadline(box,d){
 const complete=d?.status==='complete'&&finite(d.annual_jpy), partial=d?.status==='partial'&&finite(d.covered_annual_jpy);
 const label=el('p',complete?'年間参考額（税引前）':partial?'取得済み分の年間参考額（税引前）':'年間参考額（税引前）');label.className='muted';box.append(label);
 const hero=el('div',complete?yen(d.annual_jpy):partial?yen(d.covered_annual_jpy):'未算出');hero.className='hero small positive';box.append(hero);
 if(complete||partial){
  line(box,complete?'月平均換算':'取得済み分・月平均換算',yen((complete?d.annual_jpy:d.covered_annual_jpy)/12));
  const funds=data.holdings?.filter(h=>h.category==='fund')||[];
  if(funds.length&&Array.isArray(d.rows)){
   const rows=d.rows.filter(r=>r.category==='fund');
   const subtotal=rows.length&&rows.every(r=>finite(r.annual_jpy))?rows.reduce((sum,r)=>sum+r.annual_jpy,0):null;
   line(box,'うち投信分配金（'+rows.length+'/'+funds.length+'本確認）',yen(subtotal));
  }
  const coverage=el('p','取得確認 '+d.covered_count+'/'+d.holding_count+'商品（評価額ベース '+pct(d.coverage_pct)+'）');coverage.className=complete?'muted':'warning';box.append(coverage);
  if(finite(d.coverage_pct)){const p=el('progress');p.max=100;p.value=Math.max(0,Math.min(100,d.coverage_pct));p.setAttribute('aria-label','配当データの取得確認率');box.append(p);}
  if(partial)box.append(el('p','一部のみ取得。全体の年間配当額ではありません。'));
 }else{box.append(el('p','検証済み配当・分配金データが不足しています。0円とは異なります。'));}
}
function renderDividends(ok){
 const box=$('dividendSummary'),home=$('dividendHome');box.replaceChildren();home.replaceChildren();
 const d=ok?data?.dividends:null;
 dividendHeadline(home,d);
 // The all-product total remains explicitly unknown whenever coverage is partial.
 line(box,'全商品の年間参考額',yen(d?.annual_jpy));
 dividendHeadline(box,d);
 if(d?.period_start&&d?.as_of){const p=el('p',d.period_start+' ～ '+d.as_of);p.className='muted';box.append(p);}
 if(Array.isArray(d?.rows)&&d.rows.length){
  box.append(el('h3','銘柄別・年間参考額'));
  donut(box,displayEntries(groupedValues(d.rows,'symbol','annual_jpy',d.status==='complete'?d.annual_jpy:d.covered_annual_jpy)),'確認済み商品の配当構成','取得済み分');
  const max=Math.max(1,...d.rows.map(r=>r.annual_jpy));
  for(const r of d.rows){
   const fund=r.category==='fund';
   const name=fund?'投信・'+(data.holdings?.find(h=>h.category==='fund'&&h.symbol===r.symbol)?.name||displaySymbol(r.symbol)):displaySymbol(r.symbol);
   line(box,name,yen(r.annual_jpy));
   const bar=el('progress');bar.max=max;bar.value=r.annual_jpy;bar.className='dividendBar';bar.setAttribute('aria-label',name+' 年間参考額');box.append(bar);
   const sub=el('p','利回り '+pct(r.yield_pct)+(fund?' ／ 分配 ':' ／ 権利落ち ')+(r.event_count??'未確認')+'回'+(r.latest_ex_date?' ／ 直近 '+r.latest_ex_date:''));sub.className='muted';box.append(sub);
  }
 }
 if(Array.isArray(d?.monthly)&&d.monthly.length){
  box.append(el('h3','権利落ち月別の参考額（投信は決算月）'));
  const hint=el('p','株式・ETFは権利落ち日、投信は分配金の決算日で集計。入金月・将来の予定ではありません。最初と最後の月は期間の一部だけを含む場合があります。');hint.className='muted';box.append(hint);
  if(d.monthly.every(m=>finite(m.covered_jpy)&&m.covered_jpy>=0)&&Math.abs(d.monthly.reduce((sum,m)=>sum+m.covered_jpy,0)-d.covered_annual_jpy)<=1){monthlyBars(box,d.monthly,'権利落ち月別の配当参考額');
   let sum=0;const points=d.monthly.map(m=>{sum+=m.covered_jpy;return {x:Number(m.month.slice(0,4))*12+Number(m.month.slice(5,7)),y:sum,label:m.month};});box.append(el('h4','期間累計（取得済み分）'));linePlot(box,points,{label:'権利落ち月別の累計参考額',step:1,zero:true});}
  const max=Math.max(1,...d.monthly.map(m=>m.covered_jpy));
  for(const m of d.monthly){line(box,m.month,yen(m.covered_jpy));const bar=el('progress');bar.max=max;bar.value=m.covered_jpy;bar.className='dividendBar';bar.setAttribute('aria-label',m.month+' 権利落ち月別参考額');box.append(bar);}
 }
 if(d?.excluded?.length){const detail=el('details');detail.open=!d.rows?.length;detail.append(el('summary','未算出銘柄と理由（'+d.excluded.length+'件）'));for(const r of d.excluded)line(detail,displaySymbol(r.symbol),r.reason);box.append(detail);}
}
let income=emptyIncome();
const localDay=()=>{const now=new Date();return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');};
const numberInput=id=>$(id).value.trim()===''||!$(id).validity.valid?null:Number($(id).value);
$('incomeYear').value=localDay().slice(0,4);$('receiptDate').value=localDay();
function goalRows(box,value,label){
 box.replaceChildren();box.append(el('p',label));
 const rings=el('div');rings.className='viz-rings';for(const goal of [1000000,2000000,3000000])ring(rings,value,goal,'年'+goal/10000+'万円','月 '+yen(goal/12));box.append(rings);
}
function renderIncome(){
 annualReport.render();
 life.render();
 shareLab?.render();
 const d=current()!==null?data?.dividends:null;
 const val=d?.status==='complete'?d.annual_jpy:d?.status==='partial'?d.covered_annual_jpy:null;
 for(const id of ['incomeGoals','homeIncomeGoals'])goalRows($(id),val,d?.status==='partial'?'税引前・取得済み分だけの目標進捗':'税引前参考額の目標進捗');
 const year=$('incomeYear').value,s=summarizeIncome(income.receipts,year),box=$('incomeActual');box.replaceChildren();
 line(box,year+'年の記録済み税引後配当',yen(s.net));line(box,'記録済み税引前配当',yen(s.gross));
 line(box,'元本払戻・区分不明（目標から除外）',yen(s.other));
 for(const [account,net] of s.accounts)line(box,account,yen(net));
 if(s.net>0)donut(box,s.accounts,'記録済み税引後配当の口座別構成','記録済み分');
 const exp=numberInput('expenses');line(box,'生活費カバー率（年間支出入力値）',exp!==null&&exp>0&&s.net!==null?pct(s.net/(exp*10000)*100):'未算出');
 if(exp!==null&&exp>0&&s.net!==null){const r=el('div');r.className='viz-rings single';ring(r,s.net,exp*10000,'生活費カバー率','記録済み分');box.append(r);}
 box.append(el('small','年間支出・現金確保額を分母に使用。記録済み分のみ。年途中・未入力分があり得ます。'));
 const actual=el('div');goalRows(actual,s.net,'税引後・記録済み実績の目標進捗');box.append(actual);
 const bySymbol=el('div');bySymbol.id='incomeBySymbol';box.append(bySymbol);
 bySymbol.append(el('h3','銘柄別の受取実績'),el('small','選択年の記録済み配当・普通分配金のみ。口座を合算し、税引後額の多い順に表示。税引前が一部不明な銘柄は未算出。'));
 const symbols=$('incomeYear').validity.valid?incomeBySymbol(income.receipts,year):null;
 if(symbols===null)bySymbol.append(el('p','有効な集計年を入力してください。'));
 else if(!symbols.length)bySymbol.append(el('p','受取記録なし（0円とは異なります）。'));
 else for(const item of symbols){
  const row=el('div');row.dataset.symbol=item.symbol;
  line(row,item.symbol+'・税引後',yen(item.net));
  line(row,'税引前（全'+item.count+'件）',item.gross===null?'未算出':yen(item.gross));
  bySymbol.append(row);
 }
 const monthly=$('incomeMonthly');monthly.replaceChildren();
 const months=$('incomeYear').validity.valid?monthlyIncome(income.receipts,year):null;
 if(!months)monthly.append(el('p','有効な集計年を入力してください。'));
 else{
  const peak=Math.max(1,...months.map(m=>m.net??0));
  for(const m of months){
   const row=el('div');row.dataset.month=String(m.month).padStart(2,'0');
   line(row,m.month+'月・税引後',m.count?yen(m.net):'未記録');
   if(m.net!==null){
    const p=el('progress');p.max=peak;p.value=m.net;p.setAttribute('aria-label',m.month+'月の記録済み税引後配当');row.append(p);
   }
   if(m.count)line(row,'税引前（全'+m.count+'件）',yen(m.gross));
   if(m.other!==null)line(row,'元本払戻・区分不明（除外）',yen(m.other));
   monthly.append(row);
  }
 }
 const growth=$('incomeGrowth');growth.replaceChildren();
 if(!s.years.length)growth.append(el('p','入金実績を追加すると年別グラフが表示されます。'));
 linePlot(growth,s.years.map(([y,v])=>({x:Number(y),y:v,label:y+'年'})),{label:'年別の税引後配当記録（未登録年は接続しない）',step:1,zero:true});
 const max=Math.max(1,...s.years.map(x=>x[1]));for(const [y,v] of s.years){line(growth,y+'年（記録分）',yen(v));const p=el('progress');p.max=max;p.value=v;p.setAttribute('aria-label',y+'年の受取額');growth.append(p);}
 const receipts=$('incomeReceipts');receipts.replaceChildren();
 for(const [i,r] of income.receipts.entries()){const row=el('div');line(row,r.date+' '+displaySymbol(r.symbol)+' '+r.account,'税前 '+yen(r.gross)+' ／ 税後 '+yen(r.net));const b=el('button','この記録を削除');b.addEventListener('click',()=>{if(confirm('この記録を削除しますか？')){income.receipts.splice(i,1);renderIncome();}});row.append(b);receipts.append(row);}
 const pub=$('publicCalendar');pub.replaceChildren();pub.append(el('h4','公表予定・履歴（支払日は未公表の場合あり）'));
 if(!d?.calendar?.length)pub.append(el('p','公表日程未取得'));
 for(const r of d?.calendar||[])line(pub,(r.status==='scheduled'?'予定（変更あり） ':'実績 ')+displaySymbol(r.symbol)+' 権利落ち・決算 '+r.ex_date,'支払 '+(r.pay_date||'未確認'));
 const cal=$('privateCalendar');cal.replaceChildren();cal.append(el('h4','本人入力の予定'));
 if(!income.schedules.length)cal.append(el('p','予定未登録'));
 for(const [i,r] of income.schedules.entries()){const row=el('div');line(row,displaySymbol(r.symbol),'権利落ち・決算 '+(r.ex||'未入力')+' / 入金 '+(r.pay||'未入力'));const b=el('button','この予定を削除');b.addEventListener('click',()=>{if(confirm('この予定を削除しますか？')){income.schedules.splice(i,1);renderIncome();}});row.append(b);cal.append(row);}
 const out=$('incomeProjection');out.replaceChildren();
 const p=dividendScenario(...['simIncome','simYield','simGrowth','simReinvest'].map(numberInput));
 if(!p)out.append(el('p','開始年間配当と有効な仮定を入力してください。'));else {linePlot(out,p.map((v,i)=>({x:i,y:v,label:i+'年'})),{label:'配当再投資シミュレーション',step:1,zero:true,marks:[0,5,10,20].map(i=>({x:i,label:i+'年'}))});for(const n of [5,10,20])line(out,n+'年後の年間配当試算',yen(p[n]));
  const baseline=dividendScenario(numberInput('simIncome'),0,numberInput('simGrowth'),0);
  out.append(el('h4','追加購入・再投資なしとの比較'));
  for(const n of [10,20]){
   line(out,n+'年後・再投資なしの年額',yen(baseline[n]));
   line(out,n+'年後・設定条件の月平均',yen(p[n]/12));
   line(out,n+'年後・再投資による年額差',sign(p[n]-baseline[n]));
  }
 }
}
$('addReceipt').addEventListener('click',()=>{
 try{
 const r={date:$('receiptDate').value,symbol:$('receiptSymbol').value.trim().toUpperCase(),account:$('receiptAccount').value,kind:$('receiptKind').value,gross:numberInput('receiptGross'),net:numberInput('receiptNet')};
 if(r.date>localDay()||!$('receiptNet').validity.valid||!$('receiptGross').validity.valid||($('receiptGross').value!==''&&r.gross===null)||!$('receiptDate').validity.valid)throw Error('receipt');
 if(income.receipts.some(v=>JSON.stringify(v)===JSON.stringify(r))&&!confirm('同じ内容の記録があります。別の入金として追加しますか？'))return;
 income=validateIncome({...income,receipts:[...income.receipts,r],schedules:income.schedules});$('receiptGross').value='';$('receiptNet').value='';$('incomeYear').value=r.date.slice(0,4);set('incomeStatus','記録を追加しました。設定で暗号化保存してください。');renderIncome();
 }catch(e){set('incomeStatus','日付・銘柄・金額を確認してください。記録上限は予定と合わせて180件です。');}
});
$('addSchedule').addEventListener('click',()=>{
 try{const r={symbol:$('scheduleSymbol').value.trim().toUpperCase(),ex:$('scheduleEx').value||null,pay:$('schedulePay').value||null};
 if(income.schedules.some(v=>JSON.stringify(v)===JSON.stringify(r)))throw Error('duplicate');
 income=validateIncome({...income,receipts:income.receipts,schedules:[...income.schedules,r]});set('scheduleStatus','本人用予定を追加しました。設定で暗号化保存してください。');renderIncome();
 }catch(e){set('scheduleStatus','日付・銘柄・重複・記録上限を確認してください。');}
});
for(const id of ['incomeYear','expenses','simIncome','simYield','simGrowth','simReinvest'])$(id).addEventListener('input',renderIncome);
function displaySymbol(symbol){return instrumentLabel(symbol,data?.holdings);}
function displayEntries(entries){return entries?.map(([symbol,value])=>[displaySymbol(symbol),value]);}
function renderAllocation(ok,total,rows){
 const holdings=$('allocationChart'),cats=$('categoryChart');holdings.replaceChildren();cats.replaceChildren();
 const labels={stocks:'個別株',etf:'ETF',fund:'投資信託'};
 const valid=ok&&rows.length&&rows.every(r=>!r.stale&&!r.missing&&Object.hasOwn(labels,r.category));
 const groups=valid?allocationGroups(rows,total):null;
 const entries=groups?(allocationMode==='grouped'?groups.map(g=>[g.label,g.value]):rows.map(r=>[displaySymbol(r.symbol),r.curr_jpy]).sort((a,b)=>b[1]-a[1])):null;
 if(!donut(holdings,entries,'公開資産の指数・商品別配分','公開資産'))holdings.append(el('p','検証済みの構成データが不足しています。'));
 else {
  const info=el('p',allocationMode==='grouped'?rows.length+'商品 → '+groups.length+'区分 ／ 全商品表示':rows.length+'商品 ／ 個別表示');info.className='muted allocation-info';holdings.append(info);
  for(const g of groups.filter(g=>allocationMode==='grouped'&&g.members.length>1)){
   const detail=el('details');detail.className='allocation-detail';
   const title=el('summary',g.label+'の内訳（'+g.members.length+'商品・'+allocationPercent(g.value,total)+'）');detail.append(title);
   for(const member of g.members)line(detail,member.label+'（'+allocationPercent(member.value,total)+'）',yen(member.value));
   detail.append(el('small','割合はグループ内ではなく公開投資資産全体に対する比率です。'));holdings.append(detail);
  }
 }
 const categories=valid?groupedValues(rows.map(r=>({label:labels[r.category],value:r.curr_jpy})),'label','value',total):null;
 if(!donut(cats,categories,'商品タイプ別配分','公開資産'))cats.append(el('p','検証済みの構成データが不足しています。'));
}
function renderRisk(ok,total,rows){
 const box=$('riskConcentration');box.replaceChildren();
 const concentration=ok?allocationConcentration(rows,total):null;
 if(!concentration)box.append(el('p','検証済みの配分データが不足しています。'));
 else {
  box.append(el('h3','上位'+concentration.top.length+'区分への集中（評価額）'));
  line(box,'上位合計比率',allocationPercent(concentration.topPct,100));
  for(const g of concentration.top){line(box,g.label,allocationPercent(g.value,total)+' ／ '+yen(g.value));const bar=el('progress');bar.max=100;bar.value=g.value/total*100;bar.setAttribute('aria-label',g.label+'の公開資産比率');box.append(bar);}
  box.append(el('small','NASDAQ100の3商品を統合した区分で計算。企業・セクターの実質集中度ではありません。'));
 }
 renderRiskHistory();
}
function renderRiskHistory(){
 const box=$('riskDrawdown');box.replaceChildren();
 const h=historyWindow(data?.history,data?.date,riskDays),result=balanceDrawdown(h);
 if(!result){box.append(el('p','検証済み履歴が不足しています（2件以上必要）。'));return;}
 line(box,'最大の記録上の下落幅',pct(result.worst.pct));
 line(box,'最終記録のピークからの下落幅',pct(result.current));
 if(result.worst.pct<0)line(box,'最大下落の観測期間',result.worst.peakDate+' → '+result.worst.troughDate);
 const fmt=v=>v.toFixed(2)+'%';
 linePlot(box,result.points,{label:'記録上の評価額下落幅（％、入出金含む）',step:1,zero:true,formatValue:fmt,formatTick:fmt});
 box.append(el('small',result.from+' ～ '+result.to+' ／ '+result.count+'件。欠損日は線をつなぎません。'));
}
// Deferred: kept for future review; not called by the public application.
function renderLookthrough(ok){
 const status=$('lookthroughStatus'),box=$('lookthroughResults');status.replaceChildren();box.replaceChildren();
 const r=data?.lookthrough;
 const amount=v=>finite(v)&&v>=0;
 if(!ok||!r||r.is_sample!==false||r.schema_version!==1||r.date!==data.date||r.total_jpy!==data.total_jpy||
 ![r.covered_jpy,r.uncovered_jpy,r.unresolved_jpy,r.excluded_jpy].every(amount)||
 Math.abs(r.covered_jpy+r.uncovered_jpy+r.unresolved_jpy+r.excluded_jpy-r.total_jpy)>.03){
 status.textContent='検証済み構成データ未取得。ランキングは表示しません。';return;}
 line(status,'構成銘柄取得率',pct(r.covered_jpy/r.total_jpy*100));
 line(status,'未取得',yen(r.unresolved_jpy));line(status,'未カバー',yen(r.uncovered_jpy));line(status,'対象外',yen(r.excluded_jpy));
 const o=r.overlap;
 const rankingBlocked=!['ready','warning'].includes(r.status)||r.mixed_price_dates!==false||r.unresolved_jpy!==0||r.total_jpy<=r.excluded_jpy||r.covered_jpy/(r.total_jpy-r.excluded_jpy)<.9||!o;
 if(rankingBlocked&&r.mixed_price_dates===false&&Array.isArray(r.sectors)&&r.total_jpy>0&&r.sources&&typeof r.sources==='object'&&!Array.isArray(r.sources)&&Object.values(r.sources).every(v=>v&&typeof v.as_of==='string'&&v.as_of.length>0&&(v.proxy===null||(typeof v.proxy==='string'&&v.proxy.length>0)))){
 const rows=r.sectors;
 if(rows.every(x=>x&&typeof x.name==='string'&&x.name.length>0&&x.name.length<=240&&amount(x.amount_jpy)&&x.amount_jpy<=r.covered_jpy+.03)&&
 new Set(rows.map(x=>x.name)).size===rows.length&&Math.abs(rows.reduce((a,x)=>a+x.amount_jpy,0)-r.covered_jpy)<=.005*(rows.length+1)+1e-7){
 box.append(el('h3','セクター別配分（取得済み分）'));
 donut(box,[...rows.map(x=>[x.name,x.amount_jpy]),['未カバー',r.uncovered_jpy],['未取得',r.unresolved_jpy],['対象外',r.excluded_jpy]].filter(x=>x[1]>0),'公開総資産の実質セクター配分（未分解含む）','公開総資産');
 box.append(el('small','取得済み構成比による概算。未取得分のセクターは推定していません。'));
 const sources=el('details');sources.open=true;sources.append(el('summary','構成比の基準日・代用情報'));for(const [s,v] of Object.entries(r.sources))line(sources,displaySymbol(s),v.as_of+(v.proxy?' ／ 代用 '+v.proxy:''));box.append(sources);
 }
 }
 if(!['ready','warning'].includes(r.status)||r.mixed_price_dates!==false||r.unresolved_jpy!==0||r.total_jpy<=r.excluded_jpy||r.covered_jpy/(r.total_jpy-r.excluded_jpy)<.9||!o){
 status.append(el('p','取得条件を満たさないためランキングは非表示です。'));return;}
 const lists=[r.positions,o.company_top30,o.overlap_top30,o.sector_overlap,o.product_pairs];
 if(!lists.every(Array.isArray)||!amount(o.overlap_amount_jpy)||o.overlap_amount_jpy>r.covered_jpy+.03)return;
 const validRow=x=>x&&amount(x.amount_jpy)&&x.amount_jpy<=r.covered_jpy+.03;
 const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 const label=x=>typeof x==='string'&&x.length>0&&x.length<=240;
 const rankingValid=(rows,key)=>rows.length<=30&&rows.every(x=>validRow(x)&&label(x[key])&&Array.isArray(x.via)&&x.via.every(v=>object(v)&&label(v.symbol)&&amount(v.amount_jpy)));
 const sectors=o.sector_overlap;
 const sum=(rows,key)=>rows.reduce((a,x)=>a+x[key],0);
 const tolerance=.005*(sectors.length+1)+1e-7;
 if(!rankingValid(r.positions,'ticker')||!rankingValid(o.company_top30,'company_key')||!rankingValid(o.overlap_top30,'company_key')||
 !sectors.every(x=>validRow(x)&&label(x.name)&&amount(x.overlap_jpy)&&x.overlap_jpy<=x.amount_jpy)||
 new Set(sectors.map(x=>x.name)).size!==sectors.length||
 Math.abs(sum(sectors,'amount_jpy')-r.covered_jpy)>tolerance||
 Math.abs(sum(sectors,'overlap_jpy')-o.overlap_amount_jpy)>tolerance||
 !o.product_pairs.every(x=>object(x)&&Array.isArray(x.symbols)&&x.symbols.length===2&&x.symbols.every(label)&&amount(x.matched_amount_jpy)&&Number.isInteger(x.shared_company_count)&&x.shared_company_count>=0)||
 !object(r.sources)||!Object.values(r.sources).every(v=>object(v)&&label(v.as_of)&&(v.proxy===null||label(v.proxy)))){
 status.append(el('p','構成データの内訳が不整合のため表示を保留します。'));return;}

 status.append(el('p',r.status==='warning'?'一部未カバーの概算です。':'取得条件を満たした概算です。'));
 const ranking=(title,rows,key)=>{
 const d=el('details');d.open=true;d.append(el('summary',title));
 rows.slice(0,30).forEach((x,i)=>{const item=el('details');item.append(el('summary',(i+1)+'. '+String(x[key])+' ／ '+yen(x.amount_jpy)+' · '+pct(x.amount_jpy/r.total_jpy*100)));
 for(const v of x.via){line(item,displaySymbol(v.symbol),yen(v.amount_jpy));if(x.amount_jpy>0){const p=el('progress');p.max=x.amount_jpy;p.value=Math.min(v.amount_jpy,x.amount_jpy);p.setAttribute('aria-label',displaySymbol(v.symbol)+'の保有経路金額比率');item.append(p);}}d.append(item);});box.append(d);};
 box.append(el('h3','企業別保有グラフ（TOP30）'));
 const companyChart=el('div');companyChart.id='companyExposureChart';
 for(const x of o.company_top30){line(companyChart,x.company_key,yen(x.amount_jpy)+' · '+pct(x.amount_jpy/r.total_jpy*100));const p=el('progress');p.max=r.total_jpy;p.value=Math.min(x.amount_jpy,r.total_jpy);p.setAttribute('aria-label',x.company_key+'の公開総資産比率');companyChart.append(p);}
 box.append(companyChart);
 ranking('銘柄別TOP30',r.positions,'ticker');ranking('企業別TOP30',o.company_top30,'company_key');ranking('重複保有企業TOP30',o.overlap_top30,'company_key');
 box.append(el('h3','セクター別配分'));
 const chartEntries=[...o.sector_overlap.map(x=>[x.name,x.amount_jpy]),['未カバー',r.uncovered_jpy],['未取得',r.unresolved_jpy],['対象外',r.excluded_jpy]].filter(x=>x[1]>0);
 donut(box,chartEntries,'公開総資産の実質セクター配分（未分解含む）','公開総資産');
 for(const x of o.sector_overlap){line(box,String(x.name),yen(x.amount_jpy)+' · '+pct(x.amount_jpy/r.total_jpy*100));const p=el('progress');p.max=r.total_jpy;p.value=x.amount_jpy;p.setAttribute('aria-label',String(x.name)+'の総資産比率');box.append(p);if(amount(x.overlap_jpy))line(box,'うち重複企業への投資',yen(x.overlap_jpy));}
 box.append(el('h3','商品間重複'));line(box,'複数経路の企業への全投資額',yen(o.overlap_amount_jpy));
 for(const x of o.product_pairs)line(box,x.symbols.map(displaySymbol).join(' × '),x.shared_company_count+'社 ／ '+yen(x.matched_amount_jpy));
 box.append(el('small','商品ペア一致額は共通企業ごとの小さい側の金額の合計。ペア間で合算不可。企業統合は確認済み株式クラスのみ。'));
 const sources=el('details');sources.append(el('summary','構成比の基準日・代用情報'));for(const [s,v] of Object.entries(r.sources||{}))line(sources,displaySymbol(s),String(v.as_of||'未確認')+(v.proxy?' ／ 代用 '+v.proxy:''));box.append(sources);
}
let holdingKind='all';
function renderHoldings(){
 const list=$('holdings'),summary=$('holdingSummary');
 const rows=Array.isArray(data?.holdings)?data.holdings:[];
 const active=rows.filter(r=>holdingKind==='all'||r.category===holdingKind);
 const total=current(),verified=total!==null&&allocationGroups(rows,total)!==null;
 set('holdingHint',verified?rows.length+'銘柄の内訳 ›':'銘柄別の内訳 ›');
 for(const b of document.querySelectorAll('[data-holding-kind]'))b.setAttribute('aria-pressed',String(b.dataset.holdingKind===holdingKind));
 list.replaceChildren();summary.replaceChildren();
 if(!rows.length){list.append(el('p','保有銘柄データ未取得'));return;}
 if(!active.length){summary.append(el('span','該当銘柄なし'));return;}
 const subtotal=verified?active.reduce((sum,r)=>sum+r.curr_jpy,0):null;
 summary.append(el('span',active.length+'銘柄'+(holdingKind==='all'?' 合計':' 小計')),el('span',yen(subtotal)));
 for(const r of active.sort((a,b)=>(b.curr_jpy??-1)-(a.curr_jpy??-1))){
  const item=el('div');item.className='holding-row';
  const fund=r.category==='fund';
  const name=typeof r.name==='string'?r.name.trim():'';
  const caption=fund?(name||displaySymbol(r.symbol)):(name&&name!==r.symbol&&!name.startsWith(r.symbol+' ')?r.symbol+' / '+name:name||r.symbol);
  const unit=fund?'口':'株';
  const known=verified&&['stocks','etf','fund'].includes(r.category)&&Number.isSafeInteger(r.quantity)&&r.quantity>=0;
  const count=el('span',known?r.quantity.toLocaleString('ja-JP')+unit:'数量未確認');
  count.className=known?'holding-count':'muted';
  const rate=finite(r.change_pct)?(r.change_pct>0?'+':'')+pct(r.change_pct):'騰落率未確認';
  item.append(el('strong',caption),el('strong',(r.stale?'旧価格 ':'')+yen(r.curr_jpy)),count,el('small',(r.curr_date||'日付不明')+' · '+rate));
  list.append(item);
 }
}
for(const button of document.querySelectorAll('[data-holding-kind]'))button.addEventListener('click',()=>{
 holdingKind=button.dataset.holdingKind;renderHoldings();
});
$('openHoldings').addEventListener('click',()=>{
 holdingKind='all';renderHoldings();
 document.querySelector('nav button[data-tab="analysis"]').click();
 $('holdingsTitle').focus({preventScroll:true});
 $('holdingsCard').scrollIntoView({block:'start'});
});
function render(){
 const total=current(),ok=total!==null;
 set('total',ok?yen(total):'算出保留');set('status',ok?'公開データを反映':'データ要確認');
 set('asof','資産記録日 '+(data?.date||'不明')+' ／ 取得日時 '+(Number.isFinite(publicStamp(data?.updated_at))?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(publicStamp(data.updated_at)))+' JST':'不明'));set('quality',data?.status==='degraded'?'旧価格等を含むため算出保留':data?.complete===false?'価格不足':data&&!snapshotFresh()?'更新日時が古いか不正なため算出保留':ok?'検証済み公開資産（取得日時を表示）':data?'価格基準日・更新日時をご確認ください。':'公開データ未取得');
 const day=data?.comparisons?.day;
 set('day',ok&&day?'前日比 '+sign(day.change_jpy)+'（'+pct(day.change_pct)+'）':'前日比 未確認');
 if(ok&&finite(day?.cash_flow_jpy)&&day.cash_flow_jpy!==0)$('day').append(el('small','数量の増減による概算拠出を除いて計算'));
 $('day').className=ok&&finite(day?.change_jpy)?day.change_jpy>=0?'positive':'negative':'muted';
 const quick=$('homeComparisons');quick.replaceChildren();for(const [key,label] of [['week','週間・概算拠出調整後'],['month','月間・概算拠出調整後']]){const item=el('div'),value=ok?data.comparisons?.[key]:null;const amount=el('strong',value?sign(value.change_jpy):'未確認');if(finite(value?.change_jpy))amount.className=value.change_jpy>=0?'positive':'negative';item.append(el('small',label),amount,el('small',pct(value?.change_pct)));quick.append(item);}
 const goals=$('goals');goals.replaceChildren();const rings=el('div');rings.className='viz-rings';for(const target of [1e8,2e8,3e8])ring(rings,ok?total:null,target,target/1e8+'億円',ok?'残り '+yen(Math.max(0,target-total)):'未確認');goals.append(rings);
 const comps=$('comparisons');comps.replaceChildren();for(const [k,l] of [['day','前日'],['week','先週'],['month','先月'],['ytd','年初来']]){const c=ok?data.comparisons?.[k]:null;line(comps,l,c?sign(c.change_jpy)+' / '+pct(c.change_pct):'未確認');if(c){line(comps,'　総額差 / 概算拠出',sign(c.gross_change_jpy)+' / '+sign(c.cash_flow_jpy));}}
 renderAttribution(ok);renderDividends(ok);renderIncome();
 const rows=Array.isArray(data?.holdings)?data.holdings:[];renderHoldings();
 renderAllocation(ok,total,rows);renderRisk(ok,total,rows);
 const fx=data?.direct_usd_per_yen_jpy;set('fx',ok&&finite(fx)?'ドル円1円変動あたり '+yen(fx):'未確認');
 const brief=$('brief');brief.replaceChildren();
 const report=ok?morningBrief(data):null;
 renderPostGraphic(report);
 if(report){
  line(brief,'公開投資資産',yen(report.total_jpy));
  for(const [key,label] of [['day','前日'],['week','週間'],['month','月間']]){
   const r=report.comparisons[key];line(brief,label+'（概算拠出調整後）',r?sign(r.change_jpy)+' ／ '+pct(r.change_pct):'未確認');
  }
  if(report.attribution){const a=report.attribution;brief.append(el('h3','価格・為替の寄与（現在数量固定）'));brief.append(el('small',a.base_date+' → '+a.date+' ／ '+(a.status==='partial'?'一部取得':'全対象')+'。資産増減とは別計算。'));line(brief,'株価',sign(a.price_jpy));line(brief,'直接為替',sign(a.fx_jpy));line(brief,'投信基準価額',sign(a.nav_jpy));}
  else brief.append(el('p','同じ価格基準日の寄与額は未確認です。'));
  brief.append(el('h3','資産構成・配当'));
  line(brief,'上位商品区分の集中度',pct(report.concentration.top_pct));
  line(brief,'90日内の記録上の下落幅',report.drawdown?pct(report.drawdown.pct):'未確認');
  line(brief,'直接ドル保有・1円変動感応度',report.direct_usd_per_yen_jpy===null?'未確認':yen(report.direct_usd_per_yen_jpy));
  const d=report.dividends;line(brief,'過去12カ月配当参考額（税引前）',d?yen(d.covered_annual_jpy):'未確認');
  if(d)brief.append(el('small','取得 '+d.covered_count+'/'+d.holding_count+'商品 ／ 評価額カバー率 '+pct(d.coverage_pct)+'。未取得はゼロではありません。'));
 }else brief.append(el('p','正常な公開データが未取得のため分析を保留します。'));
 postText=ok&&finite(day?.change_jpy)?'公開投資資産：'+yen(total)+'\n前日比：'+sign(day.change_jpy)+'（'+pct(day.change_pct)+'）\n基準：'+(data.date||'未確認')+'。数量変化による推定拠出を除いた概算。\n※公表データからの概算\n※記録・情報共有目的であり投資助言ではありません':'';
 aiText=report?'次の公開データだけを日本語で分析してください。①資産増減（概算拠出調整後）②株価・為替・基準価額の寄与（価格日と資産記録日は別）③商品集中度と入出金込み評価額の下落幅④税引前配当参考額とカバー率⑤未確認事項。取得できない数値は推測せず、売買推奨や個人資産の推定はしないでください。\n'+JSON.stringify(report):'';
 $('aiManual').value=aiText;$('aiFallback').hidden=true;$('aiFallback').open=false;
 set('post',postText||'確認できる前日比データがないため投稿案を生成しません。');$('copyPost').disabled=!postText;$('copyAI').disabled=!aiText;
 renderChart();updatePlan();shareLab?.render();balanceReplay.render();purchase.render();
}
async function fetchPublic(url){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
 try{const r=await fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});if(!r.ok)throw Error('HTTP');const next=await r.json();if(next?.schema_version!==1)throw Error('schema');return next;}
 finally{clearTimeout(timer);}
}
async function refresh(){const id=++refreshId;try{
 let next,fallback=false,retained=false,production=false;
 if(location.hostname==='sbaseball82-art.github.io'&&location.pathname.startsWith('/asset-tracker/asset-log-pro/')){
  production=true;
   const [raw,local]=await Promise.all([
    fetchPublic('https://raw.githubusercontent.com/sbaseball82-art/asset-tracker/gh-pages/asset-log-pro/data/portfolio.json').catch(()=>null),
    fetchPublic('./data/portfolio.json').catch(()=>null)
   ]);
   const selected=selectPublicSnapshot(raw,local,Date.now(),lastAcceptedPublic);if(!selected)throw Error('unavailable');
   next=selected.data;fallback=selected.local;retained=selected.retained===true;
 }else next=await fetchPublic('./data/portfolio.json');
 if(id!==refreshId)return;
  if(production&&Number.isFinite(publicStamp(next.updated_at))&&publicStamp(next.updated_at)<=Date.now()+3600000)lastAcceptedPublic=next;
  data=next;render();
  if(retained&&current()!==null)set('status','前回確認データを維持（取得日時を確認）');
  else if(fallback&&current()!==null)set('status','公開時点データを反映（取得日時を確認）');
 }catch(e){if(id!==refreshId)return;data=null;render();set('status','取得失敗・要確認');}}
for(const b of document.querySelectorAll('nav button'))b.addEventListener('click',()=>{for(const s of document.querySelectorAll('main>section'))s.hidden=s.id!==b.dataset.tab;for(const n of document.querySelectorAll('nav button'))n.removeAttribute('aria-current');b.setAttribute('aria-current','page');window.scrollTo(0,0);});
$('openDc').addEventListener('click',()=>{
 document.querySelector('nav button[data-tab="plan"]').click();
 $('dcDetails').open=true;
 $('dcDetails').scrollIntoView({block:'start'});
});
$('openDividends').addEventListener('click',()=>{document.querySelector('nav button[data-tab="analysis"]').click();$('dividendDetailCard').scrollIntoView({block:'start'});});
for(const id of [...ids,'verified'])$(id).addEventListener('input',()=>{if(id.startsWith('asset'))$('verified').checked=false;if(id==='asset4')resetDcInputs();updatePlan();});
$('applyDcYen').addEventListener('click',()=>{
 const value=dcYenInput($('dcYen').value);
 if(value===null){set('dcStatus','評価額は0以上の整数円で入力してください。');return;}
 $('asset4').value=String(value/10000);
 $('verified').checked=false;
 resetDcInputs();
 set('dcStatus','企業型DC欄に反映しました。重複確認を再実施してください。');
 updatePlan();
});
for(const id of ['dcCost','dcFee'])$(id).addEventListener('input',renderDc);
$('applyCapacity').addEventListener('click',()=>{const cap=investmentCapacity(parseAmount($('net').value),parseAmount($('expenses').value));if(cap!==null&&cap>=0){$('annual').value=String(cap);updatePlan();}});
const storageKey='asset-log-pro:private:encrypted:v1';
function resetPrivate(){annualReport.reset();life.reset();purchase.reset();resetDcInputs();shareLab?.reset();income=emptyIncome();for(const id of ['receiptSymbol','receiptGross','receiptNet','scheduleSymbol','scheduleEx','schedulePay','simIncome'])$(id).value='';$('receiptDate').value=localDay();$('incomeYear').value=localDay().slice(0,4);$('receiptAccount').selectedIndex=0;$('receiptKind').selectedIndex=0;$('simYield').value='3';$('simGrowth').value='2';$('simReinvest').value='100';set('incomeStatus','');set('scheduleStatus','');for(const id of ids)$(id).value=id==='annual'?'0':id==='rate'?'5':id==='base'?'public':'';$('verified').checked=false;$('passphrase').value='';updatePlan();renderIncome();}
function restorePrivate(plain){resetPrivate();for(const id of ids)$(id).value=plain.fields[id];$('verified').checked=false;income=plain.income??emptyIncome();updatePlan();renderIncome();}
const storageControls=['save','unlock','lock','clear','exportBackup','importBackup','backupFile','passphrase'];
let storageBusy=false;
async function withPass(fn,status='storageStatus'){
 if(storageBusy)return;
 const p=$('passphrase').value;$('passphrase').value='';
 if(p.length<12){set(status,'12文字以上のパスフレーズを入力してください。');return;}
 if(!globalThis.crypto?.subtle){set(status,'暗号化にはHTTPSまたはlocalhostが必要です。');return;}
 storageBusy=true;for(const id of storageControls)$(id).disabled=true;
 try{await fn(p);}catch(e){set(status,'保存または復元に失敗しました。ファイル・パスフレーズ・保存領域を確認してください。');}
 finally{storageBusy=false;for(const id of storageControls)$(id).disabled=false;}
}
$('save').addEventListener('click',()=>withPass(async p=>{
 if(localStorage.getItem(storageKey)&&!confirm('保存済みの暗号化データを上書きしますか？'))return;
 const plain={fields:Object.fromEntries(ids.map(id=>[id,$(id).value])),verified:$('verified').checked,income};
 localStorage.setItem(storageKey,await seal(plain,p,ids));set('storageStatus','暗号化してこの端末に保存しました。');
}));
$('unlock').addEventListener('click',()=>withPass(async p=>{
 const raw=localStorage.getItem(storageKey);if(!raw){set('storageStatus','保存データがありません。');return;}
 restorePrivate(await unseal(raw,p,ids));set('storageStatus','復元しました。');
}));
$('lock').addEventListener('click',()=>{resetPrivate();set('storageStatus','画面内の入力を消去しました。暗号化保存データは残っています。');});
$('clear').addEventListener('click',()=>{if(!confirm('端末内の保存データと入力を消去しますか？'))return;try{localStorage.removeItem(storageKey);resetPrivate();set('storageStatus','消去しました。');}catch(e){set('storageStatus','保存データの消去に失敗しました。');}});
$('exportBackup').addEventListener('click',()=>{
 if(storageBusy)return;
 try{
  const raw=localStorage.getItem(storageKey);if(!raw){set('backupStatus','先に暗号化保存してください。');return;}
  const encrypted=JSON.stringify(parseEnvelope(raw));
  const url=URL.createObjectURL(new Blob([encrypted],{type:'application/json'}));
  const a=el('a');a.href=url;a.download='asset-log-pro-encrypted-backup.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  set('backupStatus','暗号化ファイルの書き出しを開始しました。保存先を確認してください。');
 }catch(e){set('backupStatus','バックアップを書き出せませんでした。');}
});
$('importBackup').addEventListener('click',()=>{
 const file=$('backupFile').files?.[0];if(!file){set('backupStatus','バックアップファイルを選んでください。');return;}
 if(file.size>MAX_BACKUP_BYTES){set('backupStatus','ファイルサイズが上限を超えています。');return;}
 withPass(async p=>{
  const raw=await file.text(),envelope=parseEnvelope(raw),plain=await unseal(raw,p,ids);
  if(!confirm('現在の保存データと画面内の入力をバックアップで置き換えますか？')){set('backupStatus','復元をキャンセルしました。');return;}
  localStorage.setItem(storageKey,JSON.stringify(envelope));restorePrivate(plain);$('backupFile').value='';
  set('backupStatus','バックアップから復元しました。追加資産の重複確認を再実施してください。');
 },'backupStatus');
});
function renderPostGraphic(report){
 clearTimeout(graphicTimer);graphicTimer=null;
 graphicURL=null;graphicDate=null;const img=$('postGraphicPreview');img.hidden=true;img.removeAttribute('src');$('savePostGraphic').disabled=true;
 set('graphicStatus','正常な公開データを取得できた場合のみ作成します。');
 if(!report||current()===null)return;
 try{const url=postGraphic(document.createElement('canvas'),report);if(!url||!url.startsWith('data:image/png;base64,'))return;
  graphicURL=url;graphicDate=report.date;img.src=url;img.alt='公開投資資産レポート '+report.date+' '+yen(report.total_jpy)+'。詳細数値は朝の資産レポートに記載。';img.hidden=false;
  $('savePostGraphic').disabled=false;set('graphicStatus','画像を確認してPNGを保存できます。');
  graphicTimer=setTimeout(expireGraphic,Math.max(1,publicStamp(data.updated_at)+4*86400000-Date.now()+1));
 }catch(e){set('graphicStatus','画像を作成できませんでした。');}
}
function expireGraphic(){
 if(current()===null){renderPostGraphic(null);return;}
 if(graphicURL){clearTimeout(graphicTimer);graphicTimer=setTimeout(expireGraphic,Math.max(1,publicStamp(data.updated_at)+4*86400000-Date.now()+1));}
}
for(const event of ['pointerdown','touchstart','contextmenu'])$('postGraphicPreview').addEventListener(event,e=>{if(current()===null){e.preventDefault();renderPostGraphic(null);}},{passive:false});
window.addEventListener('focus',()=>{expireGraphic();shareLab?.render();});
$('savePostGraphic').addEventListener('click',()=>{
 if(current()===null){renderPostGraphic(null);return;}
 if(!graphicURL||!graphicDate)return;
 const a=el('a');a.href=graphicURL;a.download='asset-log-pro-'+graphicDate+'.png';document.body.append(a);a.click();a.remove();
 set('graphicStatus','保存を開始しました。保存先を確認してください。iPhoneでは画像の長押し保存もお試しください。');
});
async function copy(text,isAI=false){if(!text)return;try{await navigator.clipboard.writeText(text);set('copyStatus','コピーしました。');}catch(e){if(isAI){$('aiFallback').hidden=false;$('aiFallback').open=true;$('aiManual').focus();$('aiManual').select();}set('copyStatus','コピーできませんでした。文章を選択してコピーしてください。');}}
$('copyPost').addEventListener('click',()=>copy(postText));$('copyAI').addEventListener('click',()=>copy(aiText,true));$('refresh').addEventListener('click',refresh);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){expireGraphic();refresh();}});
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
for(const b of document.querySelectorAll('[data-history-days]'))b.addEventListener('click',()=>{historyDays=b.dataset.historyDays==='all'?null:Number(b.dataset.historyDays);for(const other of document.querySelectorAll('[data-history-days]'))other.setAttribute('aria-pressed',String(other===b));renderChart();});
for(const b of document.querySelectorAll('[data-allocation-mode]'))b.addEventListener('click',()=>{allocationMode=b.dataset.allocationMode;for(const other of document.querySelectorAll('[data-allocation-mode]'))other.setAttribute('aria-pressed',String(other===b));const total=current();renderAllocation(total!==null,total,Array.isArray(data?.holdings)?data.holdings:[]);});
for(const b of document.querySelectorAll('[data-risk-days]'))b.addEventListener('click',()=>{riskDays=b.dataset.riskDays==='all'?null:Number(b.dataset.riskDays);for(const other of document.querySelectorAll('[data-risk-days]'))other.setAttribute('aria-pressed',String(other===b));renderRiskHistory();});
const annualReport=setupAnnual(()=>({snapshot:current()===null?null:data,income}),updated=>{income=updated;annualReport.render();},localDay);
$('openAnnual').onclick=()=>{document.querySelector('nav button[data-tab="analysis"]').click();$('annualCard').scrollIntoView({block:'start'});};
const life=setupLife(()=>({snapshot:current()===null?null:data,income,year:$('incomeYear').value}),ownBalance);
const purchase=setupPurchase(()=>current()===null?null:data);
const balanceReplay=setupReplay(()=>current()===null?null:data);
shareLab=setupShareLab({snapshot:()=>current()===null?null:data,receipts:()=>income.receipts});
$('openShareLab').addEventListener('click',()=>{document.querySelector('nav button[data-tab="studio"]').click();$('shareLab').scrollIntoView({block:'start'});});
updatePlan();renderIncome();refresh();