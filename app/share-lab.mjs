import {laborHours,expenseCoverage,milestones,monthlyChanges,balanceShock,futureSpend,parseFlows,reconcileFlows,parseLevels,compareBenchmarks,investmentStyle,wrapped,verifiedDay} from './share-lab-model.mjs';
import {historyWindow} from './model.mjs';
import {summarizeIncome} from './income.mjs';
const $=id=>document.getElementById(id);
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const yen=v=>finite(v)?Math.round(v).toLocaleString('ja-JP')+'円':'未算出';
const sign=v=>finite(v)?(v>0?'+':'')+yen(v):'未算出';
const pct=v=>finite(v)?v.toFixed(2)+'%':'未算出';
const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
const line=(box,a,b)=>{const row=el('div');row.className='line';row.append(el('span',a),el('strong',b));box.append(row);};
const empty=id=>{const box=$(id);box.replaceChildren();return box;};
const unknown=(box,text='有効なデータ・入力が揃うまで未算出。')=>box.append(el('p',text));
const value=id=>$(id).value.trim()!==''&&$(id).validity.valid?Number($(id).value):null;
const styleNames={growth:'成長指数・テーマ',income:'配当志向',broad:'広範囲指数',unknown:'未分類'};
const costs=['通信費','光熱費','食費','家賃'];
const bar=(box,v,max,label)=>{if(!finite(v)||!finite(max)||max<=0)return;const p=el('progress');p.max=max;p.value=Math.max(0,Math.min(v,max));p.setAttribute('aria-label',label);box.append(p);};
const localYear=()=>String(new Date().getFullYear());
const publicInputs=['labMonth','labWrapYear','labShock','labShare','labMask'];
const privateInputs=['labWage','labIncomeYear','labCost0','labCost1','labCost2','labCost3','labStart','labEnd','labFlows','labFlowConfirm','labSpend','labRate','labYears','labLevels','labBenchmarkConfirm'];
const confirmationInputs=['labStart','labEnd','labFlows'];
function heatGrid(box,cells){
 const grid=el('div');grid.className='lab-heat';
 for(const day of ['日','月','火','水','木','金','土']){const x=el('div',day);x.className='lab-cell blank';grid.append(x);}
 for(let i=0;i<cells[0].weekday;i++){const x=el('div');x.className='lab-cell blank';grid.append(x);}
 for(const c of cells){
  const direction=c.change===null?'—':c.change>0?'↑':c.change<0?'↓':'＝';
  const x=el('div',String(Number(c.date.slice(8))));x.className='lab-cell '+(c.change===null?'':c.change>0?'up':c.change<0?'down':'flat');
  x.append(el('small',direction));x.setAttribute('aria-label',c.date+' '+(c.change===null?'未記録':sign(c.change)));x.title=c.date+' '+(c.change===null?'未記録':sign(c.change));grid.append(x);
 }
 box.append(grid);
}
function publicParts(s,month,year,shock){
 return {road:s?milestones(s.total_jpy):null,heat:s?monthlyChanges(s.history,s.date,month):null,stress:s?balanceShock(s.total_jpy,shock):null,style:s?investmentStyle(s.holdings,s.total_jpy):null,wrap:s?wrapped(s.history,s.date,year):null};
}
// This function only accepts public snapshot and public display choices; no receipt/flow/private state.
export function publicCard(s,theme,month,year,shock,masked){
 if(!s)return null;
 const p=publicParts(s,month,year,shock),v=p[theme];if(!v)return null;
 const amount=x=>masked?'金額非表示':yen(x);
 const titles={road:'億り人ロードマップ',heat:'資産増減カレンダー',stress:'暴落耐性（仮定）',style:'投資スタイル',wrap:'資産版 Wrapped'};
 let rows=[],cells=null,note='';
 if(theme==='road'){rows=v.goals.map(g=>[g.target/1e8+'億円への進捗',masked?'金額非表示':pct(g.pct)]);rows.push(['次の1,000万円節目まで',amount(v.remaining)]);note='公開投資資産のみ。到達時期の保証なし。';}
 else if(theme==='heat'){cells=v;rows=[['対象月',month],['確認できた前暦日差',String(v.filter(c=>c.change!==null).length)+'日']];note='入出金込み評価額差。↑増加 ↓減少 ＝同額 —欠損。';}
 else if(theme==='stress'){rows=[['円評価額の一律変動',pct(shock)],['仮定後の評価額',amount(v.end)],['仮定の評価額差',masked?'金額非表示':sign(v.change)]];note='一律変動の仮定。実際の相場予測ではありません。';}
 else if(theme==='style'){rows=[['商品コード分類',v.label],...v.entries.map(x=>[styleNames[x.key],pct(x.pct)])];note='企業内部の構成、リスク、優劣の診断ではありません。';}
 else if(theme==='wrap'){rows=[['記録期間',v.from+' ～ '+v.to],['記録数',v.count+'件'],['評価額変化率',pct(v.pct)],['期間内最高更新',v.records+'回'],['評価額差',masked?'金額非表示':sign(v.change)]];note='取得済み期間のみ。入出金込み。配当実績は含めません。';}
 else return null;
 return {title:titles[theme],rows,cells,note,date:s.date};
}
function saveCard(card){
 const canvas=el('canvas');canvas.width=1200;canvas.height=900;
 const c=canvas.getContext('2d');if(!c)return false;
 c.fillStyle='#0b1220';c.fillRect(0,0,1200,900);c.fillStyle='#111d30';c.fillRect(36,36,1128,828);
 c.fillStyle='#e0b45c';c.font='bold 34px sans-serif';c.fillText('ASSET LOG PRO',72,96);
 c.fillStyle='#eef3fb';c.font='bold 48px sans-serif';c.fillText(card.title,72,165,1050);
 c.font='26px sans-serif';c.fillStyle='#a4b4c9';c.fillText('公開資産記録日 '+card.date,72,210);
 for(const [i,[a,b]] of card.rows.entries()){const y=275+i*78;c.font='30px sans-serif';c.fillStyle='#a4b4c9';c.fillText(a,72,y,500);c.textAlign='right';c.fillStyle='#eef3fb';c.font='bold 34px sans-serif';c.fillText(b,1128,y,550);c.textAlign='left';}
 if(card.cells){
  const x0=88,y0=370,w=145,h=66;
  for(const [i,day] of ['日','月','火','水','木','金','土'].entries()){c.fillStyle='#a4b4c9';c.font='25px sans-serif';c.fillText(day,x0+i*w+42,y0);}
  for(const [i,cell] of card.cells.entries()){const k=i+card.cells[0].weekday,x=x0+k%7*w,y=y0+14+Math.floor(k/7)*h;
   c.fillStyle=cell.change===null?'#27374e':cell.change>0?'#175945':cell.change<0?'#813b49':'#526079';c.fillRect(x,y,w-8,h-6);
   c.fillStyle='#fff';c.font='26px sans-serif';c.fillText(String(Number(cell.date.slice(8)))+' '+(cell.change===null?'—':cell.change>0?'↑':cell.change<0?'↓':'＝'),x+12,y+38);
  }
 }
 c.fillStyle='#a4b4c9';c.font='23px sans-serif';c.fillText(card.note,72,808,1050);
 c.fillText('※記録・情報共有目的であり投資助言ではありません',72,844,1050);
 const url=canvas.toDataURL('image/png');if(!url.startsWith('data:image/png;base64,'))return false;
 const a=el('a');a.href=url;a.download='asset-log-pro-share-'+card.date+'.png';document.body.append(a);a.click();a.remove();return true;
}
export function setupShareLab({snapshot,receipts}){
 $('labIncomeYear').value=localYear();
 function render(){
  const s=snapshot();
  if(s){if(!$('labMonth').value)$('labMonth').value=s.date.slice(0,7);if(!$('labWrapYear').value)$('labWrapYear').value=s.date.slice(0,4);
   const h=historyWindow(s.history,s.date,null);if(h.length>1){if(!$('labStart').value)$('labStart').value=h[0].date;if(!$('labEnd').value)$('labEnd').value=h.at(-1).date;}}
  const p=publicParts(s,$('labMonth').value,$('labWrapYear').value,value('labShock'));
  const day=s?verifiedDay(s):null,wage=value('labWage'),hours=laborHours(day?.change_jpy,wage);
  let box=empty('labLabor');line(box,'前日比（概算拠出調整後）',sign(day?.change_jpy));line(box,'仮定時給換算',hours===null?'未算出':hours.toFixed(2)+'時間');
  box=empty('labExpenses');const annual=value('labIncomeYear')===null?null:summarizeIncome(receipts(),$('labIncomeYear').value).net;
  const coverage=expenseCoverage(annual,costs.map((_,i)=>value('labCost'+i)));
  line(box,'選択年・記録済み税引後配当',yen(annual));
  if(!coverage)unknown(box);else for(const [i,c] of coverage.entries()){line(box,costs[i],c.cost===0?'対象外':yen(c.covered)+' / '+yen(c.cost)+' ('+pct(c.pct)+')');bar(box,c.covered,c.cost,costs[i]);}
  box=empty('labRoad');if(!p.road)unknown(box);else{for(const g of p.road.goals){line(box,g.target/1e8+'億円への進捗',pct(g.pct));bar(box,g.pct,100,'目標進捗');line(box,'残り',yen(g.remaining));}line(box,'次の節目',yen(p.road.next));line(box,'節目まで残り',yen(p.road.remaining));}
  box=empty('labHeat');if(!p.heat)unknown(box);else{heatGrid(box,p.heat);for(const [label,f] of [['増加日',x=>x.change>0],['減少日',x=>x.change<0],['同額日',x=>x.change===0],['未記録日',x=>x.change===null]])line(box,label,p.heat.filter(f).length+'日');}
  box=empty('labStress');if(!p.stress)unknown(box);else{line(box,'仮定後の公開評価額',yen(p.stress.end));line(box,'仮定の評価額差',sign(p.stress.change));line(box,'直接USD・ドル円1円変動感応度',yen(s.direct_usd_per_yen_jpy));}
  const start=$('labStart').value,end=$('labEnd').value,flows=parseFlows($('labFlows').value);
  const bridge=s?reconcileFlows(s.history,s.date,start,end,flows,$('labFlowConfirm').checked):null;
  box=empty('labBridge');if(!bridge)unknown(box,'有効な開始・終了記録日、全入出金明細と確認が必要です。');else for(const [label,v] of [['評価額差',bridge.change],['入金合計',bridge.deposits],['出金合計',bridge.withdrawals],['純外部入金',bridge.net],['運用等の増減（残差）',bridge.residual]])line(box,label,sign(v));
  box=empty('labFuture');const future=futureSpend(value('labSpend'),value('labRate'),value('labYears'));if(!future)unknown(box);else{line(box,'積立元本',yen(future.principal));line(box,'仮定の将来評価額',yen(future.value));line(box,'元本との差',sign(future.value-future.principal));}
  box=empty('labBenchmark');const b=compareBenchmarks(bridge,start,end,flows,parseLevels($('labLevels').value),$('labBenchmarkConfirm').checked);
  if(!b)unknown(box,'全入出金の確認と、許諾・出所を確認済みの同日指数水準が必要です。');
  else{const max=Math.max(b.actual,b.sp,b.nasdaq);for(const [label,v] of [['公開評価額（実際）',b.actual],['S&P500（仮想）',b.sp],['NASDAQ100（仮想）',b.nasdaq]]){line(box,label,yen(v));bar(box,v,max,label);}}
  box=empty('labStyle');if(!p.style)unknown(box);else{line(box,'商品分類タイプ',p.style.label);for(const e of p.style.entries){line(box,styleNames[e.key],pct(e.pct));bar(box,e.pct,100,styleNames[e.key]);}}
  box=empty('labWrap');if(!p.wrap)unknown(box);else{const w=p.wrap;line(box,'記録期間',w.from+' ～ '+w.to);line(box,'記録数',w.count+'件');line(box,'期間内の評価額差',sign(w.change));line(box,'評価額変化率',pct(w.pct));line(box,'期間内最高額',yen(w.max));line(box,'期間内最高更新',w.records+'回');line(box,'最大の前暦日差',w.largest?w.largest.date+' '+sign(w.largest.change):'未算出');}
  const wrappedYear=$('labWrapYear').value;
  if(/^\d{4}$/.test(wrappedYear)&&+wrappedYear>=1900)line(box,'本人用・記録済み税引後配当（別集計）',yen(summarizeIncome(receipts(),wrappedYear).net));
  $('labSave').disabled=!publicCard(s,$('labShare').value,$('labMonth').value,$('labWrapYear').value,value('labShock'),$('labMask').checked);
 }
 for(const id of [...publicInputs,...privateInputs])$(id).addEventListener('input',()=>{
  if(confirmationInputs.includes(id)){$('labFlowConfirm').checked=false;$('labBenchmarkConfirm').checked=false;}
  if(id==='labLevels')$('labBenchmarkConfirm').checked=false;
  if(id==='labFlowConfirm'&&!$('labFlowConfirm').checked)$('labBenchmarkConfirm').checked=false;
  $('labShareStatus').textContent='';render();
 });
 $('labSave').addEventListener('click',()=>{
  const card=publicCard(snapshot(),$('labShare').value,$('labMonth').value,$('labWrapYear').value,value('labShock'),$('labMask').checked);
  try{$('labShareStatus').textContent=card&&saveCard(card)?'PNG保存を開始しました。投稿前に画像をご確認ください。':'公開データ不足のため画像を作成できません。';}
  catch{$('labShareStatus').textContent='画像を作成できませんでした。';}render();
 });
 function reset(){
  $('labMask').checked=true;
  for(const id of privateInputs){const e=$(id);if(e.type==='checkbox')e.checked=false;else e.value=id==='labIncomeYear'?localYear():id==='labRate'?'5':id==='labYears'?'20':'';}
  $('labShareStatus').textContent='';
 }
 return {render,reset};
}
