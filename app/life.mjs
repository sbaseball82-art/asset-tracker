import {payment, household, property, retirement, growth, deposit} from './life-model.mjs';
import {incomeBySymbol, summarizeIncome, validDate} from './income.mjs';
import {linePlot} from './charts.mjs';
import {facts, schedule} from './payouts.mjs';

const $=id=>document.getElementById(id);
const el=(tag,text='')=>{const e=document.createElement(tag);e.textContent=text;return e;};
const fmt=n=>Math.round(n).toLocaleString('ja-JP');
const yen=n=>Number.isFinite(n)?fmt(n)+'円':'未確認';
const man=n=>Number.isFinite(n)?fmt(n/10000)+'万円':'未算出';
const diff=n=>n===null?'比較不可':(n>0?'+':'')+n.toFixed(2)+'%';
const when=n=>n===0?'現在':[n>=12?Math.floor(n/12)+'年':'',n%12?n%12+'か月':'','後'].join('');
function row(box,key,value,cls=''){
  const line=el('div');line.className='line';
  const strong=el('strong',value);strong.className=cls;
  line.append(el('span',key),strong);box.append(line);
}
function section(box,title,description){
  const block=el('div');block.className='life-block';
  block.append(el('h3',title));
  if(description)block.append(el('small',description));
  box.append(block);return block;
}
function fields(box,items){
  const grid=el('div');grid.className='life-grid';
  for(const [id,title,max=10000000,value='',min=0,step='0.0001'] of items){
    const label=el('label',title),i=el('input');
    Object.assign(i,{id:'life-'+id,type:'number',min,max,step,inputMode:step==='1'?'numeric':'decimal',autocomplete:'off',defaultValue:String(value)});
    label.append(i);grid.append(label);
  }
  box.append(grid);
}
function read(id){
  const input=$('life-'+id);
  return input.value!==''&&input.validity.valid?input.valueAsNumber:null;
}
function amount(id){const n=read(id);return n===null?null:Math.round(n*10000);}
function action(box,name,fn){
  const b=el('button',name);b.type='button';b.addEventListener('click',fn);box.append(b);return b;
}
function initFamily(ownBalance){
  const root=$('familyPlan');
  const assets=section(root,'01　夫婦の金融資産','単位は万円。夫婦それぞれの総額を入力。共同名義は一度だけ。住宅・未入金分は除き、預金・DCは総額に含めます。');
  fields(assets,[['self','本人の総額'],['partner','配偶者の総額'],['cash','うち世帯の現預金'],['locked','うちDC・iDeCo等']]);
  const hint=el('p');hint.className='muted';
  action(assets,'確認済みの本人用合計を転記',()=>{
    const own=ownBalance();
    if(!Number.isFinite(own)||!$('verified').checked){hint.textContent='本人用・追加資産で重複を確認してください。';return;}
    $('life-self').value=own/10000;
    hint.textContent='本人の総額だけを転記しました。内訳は夫婦合算で入力してください。';render();
  });
  assets.append(hint);
  const totals=el('div');assets.append(totals);
  const home=section(root,'02　住宅と金利','同じ基準日の時価と残債を入力。住宅がない場合は両方に0。固定金利の元利均等、ボーナス返済なし。');
  fields(home,[['value','自宅時価（万円）'],['balance','ローン残高（万円）'],['months','残り月数',600,420,1,'1'],['rate','年利（%）',25,1],['shock','金利上昇幅（%pt）',5,1]]);
  const costs=el('div');home.append(costs);
  const plan=section(root,'03　配偶者の退職と3億円','月額は万円。税・保険料を引いた手取りを使います。支出は固定資産税・管理費・臨時費の月割りを含め、上で計算するローン返済を除きます。');
  fields(plan,[['age','配偶者の年齢',99,'',18,'1'],['ownPay','本人の月手取り'],['partnerPay','配偶者の月手取り'],['cost','生活費（返済除く）'],['work','本人の残り就労年数',70,'',0,'1'],['laterPay','本人退職後の世帯月収¹'],['growth','運用年利（%）',30,4,-50],['inflation','生活費上昇率（%）',15,1],['buffer','必要な余裕（月分）',60,6,0,'1'],['horizon','試算年数',70,40,1,'1']]);
  plan.append(el('small','¹ 年金等の手取り。本人退職後も配偶者が働く期間は、その給与を除いて入力。配偶者は退職後の給与ゼロ。配当は運用年利に含め、収入に足しません。'));
  const check=el('label',' 上昇後の金利で全期間を試算');
  const stressed=el('input');stressed.type='checkbox';check.prepend(stressed);plan.append(check);
  const results=el('div');results.setAttribute('aria-live','polite');plan.append(results);
  plan.append(el('small','毎月末に全余剰を投資し、赤字は取り崩します。現預金枠は無利息。DC等は運用し、試算中は引き出しません。退職時から最終月まで、DC等を除く金融資産が必要な余裕を保てるかを判定します。年金開始時期・退職金・収入の変動・運用税費用・売却諸費用は未反映。結果は仮定で、退職や投資の推奨ではありません。'));
  function render(){
    totals.replaceChildren();costs.replaceChildren();results.replaceChildren();
    const p={};
    for(const k of ['self','partner','cash','locked','value','balance','ownPay','partnerPay','cost','laterPay'])p[k]=amount(k);
    for(const k of ['months','rate','shock','age','work','growth','inflation','horizon','buffer'])p[k]=read(k);
    const h=household(p);
    const total=p.self!==null&&p.partner!==null?p.self+p.partner:null;
    if(total!==null){
      row(totals,'世帯金融資産',yen(total),'positive');
      if(h){row(totals,'うち運用分（DC等込み）',yen(total-p.cash));row(totals,'DC等を除く金融資産',yen(h.available));}
      else totals.append(el('p','現預金とDC等の内訳を総額以内で入力してください。'));
    }
    const house=property(p.value,p.balance,total);
    if(house){row(costs,'住宅の持分（時価−残債）',yen(house.equity));row(costs,'純資産（金融＋住宅）',yen(house.net),'positive');}
    const base=payment(p.balance,p.months,p.rate);
    if(base!==null){
      row(costs,'月々の返済',yen(base));
      row(costs,'残りの利息総額',yen(base*p.months-p.balance));
      if(p.shock!==null){
        const high=payment(p.balance,p.months,p.rate+p.shock);
        row(costs,'上昇後の返済月額',yen(high));
        row(costs,'年負担の増加',yen((high-base)*12),'warning');
        row(costs,'残期間の追加利息',yen((high-base)*p.months));
      }
    }
    if(stressed.checked)p.rate=p.rate===null||p.shock===null?null:p.rate+p.shock;
    const forecast=retirement(p);
    if(!forecast){results.append(el('p','金融資産・内訳・ローン・収支と期間を確認してください。該当しない金額には0を入力。'));return;}
    const {first,scenarios}=forecast;
    row(results,'今退職した場合の初月収支',yen(scenarios[0].after),scenarios[0].after<0?'negative':'positive');
    row(results,'条件を満たす最短の退職時期',first===null?'期間内に該当なし':when(first)+'（'+(p.age+first)+'歳）','warning');
    const selected=scenarios[first??0];
    results.append(el('h4','金融資産の推移（'+(first===null||first===0?'今退職':when(first)+'に退職')+'）'));
    if(selected.series.length>1)linePlot(results,selected.series.map((y,x)=>({x,y,label:x+'年後'})),{label:'世帯金融資産・年末の試算',step:1,zero:true});
    for(const i of new Set([0,3,5,first])){
      const s=scenarios[i];if(!s)continue;
      const block=section(results,i===0?'今退職':i+'年後に退職（'+(p.age+i)+'歳）');
      row(block,'生活余力',s.gap?'資金不足 '+when(s.gap):s.ok?'基準を維持':'基準割れ '+when(s.breach),s.ok?'positive':'negative');
      row(block,'3億円に初到達',s.goal===null?(s.gap?'中断まで未達':'期間内未達'):when(s.goal));
      for(const y of new Set([5,10,20,p.horizon]))if(y<=p.horizon)row(block,y+'年後の金融資産',man(s.series[y]));
    }
  }
  const reset=()=>{for(const input of root.querySelectorAll('input')){input.value=input.defaultValue;input.checked=false;}hint.textContent='';render();};
  action(root,'世帯の試算をクリア',reset);
  root.addEventListener('input',render);render();
  return reset;
}

const name=s=>s==='8931224C'?'SBI・SCHD':s;
function compare(box,symbol,period,a,b){
  const fund=symbol==='8931224C';
  const price=n=>fund?fmt(n)+'円':'$'+Number(n.toFixed(6));
  const change=growth(a,b);
  row(box,name(symbol)+' ・ '+period,diff(change),change<0?'negative':'positive');
  box.append(el('small',price(a)+' → '+price(b)));
}

function calendar(box,month,broker,income,snapshot){
  box.replaceChildren();
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)){box.append(el('p','年月を指定してください。'));return;}
  const held=new Set(snapshot?.holdings?.map(h=>h.symbol));
  const events=new Map(),items=[];
  const add=(date,title,sub)=>{
    if(validDate(date)&&date.startsWith(month))items.push({date,title,sub});
  };
  const include=(s,ex,pay,source)=>{
    if(!held.has(s)||!validDate(ex)|| (pay!==null&&(!validDate(pay)||pay<ex)))return;
    const key=s+':'+ex;
    const old=events.get(key);
    if(old&&old.pay&&pay&&old.pay!==pay){
      events.set(key,{s,ex,pay:null,source:'支払日が不一致・要確認'});return;
    }
    if(!old||pay)events.set(key,{s,ex,pay,source});
  };
  for(const r of schedule)include(...r,'2026/12/20確認分');
  for(const r of snapshot?.dividends?.calendar||[])include(r.symbol,r.ex_date,r.pay_date,'公開データ');
  for(const {s,ex,pay,source} of events.values()){
    const label=name(s);
    add(ex,label+' ・ 権利落ち／決算',source+'　支払 '+(pay||'未確認'));
    if(pay){
      add(pay,label+' ・ 現地支払',source);
      const usa=snapshot.holdings.some(h=>h.symbol===s&&['etf','stocks'].includes(h.category));
      const first=usa?deposit(pay,1):null,second=usa?deposit(pay,2):null;
      if(first&&second){
        const text=broker==='rakuten'?'楽天 反映目安（受渡 '+second+'）':'SBI 入金目安 〜 '+second;
        add(first,label+' ・ '+text,'現地支払 '+pay+' ／ 遅延あり');
        if(broker==='rakuten')add(second,label+' ・ 楽天 受渡目安','画面反映の翌国内営業日');
        else if(first.slice(0,7)!==second.slice(0,7))add(second,label+' ・ SBI 入金目安の最終日','開始 '+first);
      }
    }
    if(s==='8931224C'&&ex==='2026-12-28'&&broker==='sbi'){
      add(deposit(ex,1),label+' ・ 買付余力の目安','分配あり・受取コースの場合');
      add(deposit(ex,4),label+' ・ 受渡目安','年末年始を除いた決算日から5営業日目');
    }
  }
  for(const r of income.schedules){
    if(r.ex)add(r.ex,name(r.symbol)+' ・ 登録した権利落ち／決算','本人予定');
    if(r.pay)add(r.pay,name(r.symbol)+' ・ 登録した入金予定','本人予定');
  }
  for(const r of income.receipts)if(r.kind==='income')add(r.date,name(r.symbol)+' ・ 受取記録',r.net===null?yen(r.gross)+'（税引前）':yen(r.net)+'（税引後）');
  if(!snapshot)box.append(el('small','公開記録は未取得・期限切れ。本人の記録だけを表示します。'));
  if(!items.length)box.append(el('p','この月の確認済み日程・登録記録はありません。'));
  for(const it of items.sort((a,b)=>a.date.localeCompare(b.date))){
    const card=el('div');card.className='life-event';
    const detail=el('div');detail.append(el('strong',it.title),el('small',it.sub));
    card.append(el('b',it.date.slice(5).replace('-','/')),detail);box.append(card);
  }
}

export function setupLife(getState,ownBalance){
  const resetFamily=initFamily(ownBalance);
  const month=$('lifeMonth'),broker=$('lifeBroker');
  function today(){
    const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
  }
  month.value=today();
  function render(){
    const {snapshot,income,year}=getState(),box=$('lifeGrowth');
    box.replaceChildren();
    const holding=new Map(snapshot?.holdings?.map(h=>[h.symbol,h.quantity]));
    const live=snapshot?.dividends?.unit_comparison;
    if(live?.rows?.length){
      const group=section(box,'直近12か月の分配増減率',live.start+' 〜 '+live.end+' ／ 前年同期比・米ドル／株。公表履歴とYahoo Financeで両期間を確認できた米国商品。分配回数の違いは日程変更でも生じます。');
      for(const r of live.rows)compare(group,r.symbol,r.previous_count+'回 → '+r.current_count+'回',r.previous,r.current);
    }
    const reviewed=section(box,'2025 → 2026　同期比較','2026/12/20確認分。米国は1株、投信は1万口あたり。HDVは分配頻度変更のため四半期合計。SBI・SCHDは前年3月が無分配。');
    for(const r of facts)if(holding.has(r[0]))compare(reviewed,...r);
    if(!facts.some(r=>holding.has(r[0])))reviewed.append(el('p','対応する保有データがありません。'));
    const actual=section(box,'受取額の前年比','集計年と前年の台帳を比較。買い増し・為替・税金を含む記録分のみ。増配率とは異なります。');
    const now=incomeBySymbol(income.receipts,year),before=incomeBySymbol(income.receipts,String(Number(year)-1));
    if(!now?.length)actual.append(el('p','集計年の受取記録がありません。'));
    for(const r of now||[]){
      const prev=before?.find(v=>v.symbol===r.symbol);
      row(actual,name(r.symbol),diff(growth(prev?.net,r.net)));
      actual.append(el('small',yen(prev?.net)+' → '+yen(r.net)));
    }
    const date=$('lifePay').value;
    const first=deposit(date,1),second=deposit(date,2);
    $('lifeEstimate').textContent=!date?'':!first||!second?'対応する営業日を確認できません。':
      broker.value==='rakuten'?'楽天 反映 '+first+' ／ 受渡 '+second:'SBI '+first+' 〜 '+second;
    calendar($('lifeDates'),month.value,broker.value,income,snapshot);
    $('useLedger').disabled=!now?.length;
  }
  $('useLedger').onclick=()=>{
    const {income,year}=getState(),v=summarizeIncome(income.receipts,year).net;
    if(v!==null){$('simIncome').value=v;$('simIncome').dispatchEvent(new Event('input'));}
  };
  $('lifePay').oninput=month.oninput=broker.onchange=render;
  for(const n of [-1,1])$(n<0?'lifePrev':'lifeNext').onclick=()=>{
    const d=new Date((month.value||today())+'-01T00:00:00Z');
    if(!Number.isFinite(+d))return;
    d.setUTCMonth(d.getUTCMonth()+n);month.value=d.toISOString().slice(0,7);render();
  };
  const reset=()=>{resetFamily();$('lifePay').value='';$('lifeEstimate').textContent='';month.value=today();broker.value='sbi';};
  window.addEventListener('pagehide',()=>{reset();$('lifeDates').replaceChildren();$('lifeGrowth').replaceChildren();});
  window.addEventListener('pageshow',render);
  return {render,reset};
}
