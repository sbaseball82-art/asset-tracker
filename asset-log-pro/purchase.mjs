import {instrumentLabel,publicStamp} from './model.mjs';
import {purchaseBase,wholeInput,fundValue,scenario,targetPoints,reachWeight} from './purchase-model.mjs';

const $=id=>document.getElementById(id);
const set=(id,text)=>{ $(id).textContent=text; };
const yen=n=>n.toLocaleString('ja-JP')+'円';
const el=(tag,text,cls='')=>{
  const e=document.createElement(tag);
  e.textContent=text;
  if (cls) e.className=cls;
  return e;
};
const pct=n=>n>0&&n<0.01?'0.01%未満':n<100&&n>99.99?'99.99%超':n.toFixed(2)+'%';
const delta=n=>n!==0&&Math.abs(n)<0.01
  ? (n>0?'微増':'微減')+'（幅0.01%pt未満）'
  : (n>0?'+':n<0?'−':'')+Math.abs(n).toFixed(2)+'%pt';

function draw(result) {
  const box=$('buySummary'),list=$('buyRows');
  box.replaceChildren();
  list.replaceChildren();
  if (!result) return;
  const {total,added,left,rows}=result;
  box.append(el('small','試算後の公開投資資産'),el('strong',yen(total),'hero small'),
    el('p','追加 '+yen(added)+(left===null?'':'　予算残り '+yen(left)),'muted'));
  if (!added) return;
  list.append(el('small','構成比の変化　上段は追加前、下段は追加後'));
  for (const row of rows) {
    const item=el('div','','purchase-row');
    const top=el('div','','purchase-heading');
    top.append(el('strong',row.label),el('span',delta(row.delta),row.delta>0?'positive':row.delta<0?'negative':'muted'));
    item.append(top,el('small',pct(row.beforePct)+' → '+pct(row.afterPct)+'　'+yen(row.after)));
    for (const phase of ['before','after']) {
      const track=el('progress','');
      track.max=100;
      track.value=row[phase+'Pct'];
      track.setAttribute('aria-label',row.label+(phase==='before'?' 追加前':' 追加後'));
      item.append(track);
    }
    list.append(item);
  }
}

export function setupPurchase(snapshot) {
  let base=null,mode='grouped',timer=null;
  const entries=new Map(), select=$('buySymbol'), amount=$('buyAmount');
  const buttons=document.querySelectorAll('[data-purchase-mode]');
  const input=id=>wholeInput($(id).value);
  const label=s=>instrumentLabel(s,base.rows);
  const selected=()=>base.rows.find(r=>r.symbol===select.value);

  function clearDraft() {
    for (const id of ['buyAmount','buyUnits','buyPrice','buyWeight']) $(id).value='';
    $('buyNav').open=$('buyGoal').open=false;
    set('buyMessage','');
  }
  function edit(symbol) {
    select.value=symbol;
    clearDraft();
    amount.value=entries.has(symbol)?String(entries.get(symbol)):'';
    calculate();
  }
  function showEntries() {
    const box=$('buyList');
    box.replaceChildren();
    for (const [symbol,n] of entries) {
      const item=el('div','','purchase-item');
      const info=el('div','');
      info.append(el('small',label(symbol)),el('strong',yen(n)));
      const change=el('button','変更'),remove=el('button','取消');
      change.setAttribute('aria-label',label(symbol)+'の追加額を変更');
      remove.setAttribute('aria-label',label(symbol)+'の試算を取消');
      change.addEventListener('click',()=>{ edit(symbol); amount.focus(); });
      remove.addEventListener('click',()=>{
        entries.delete(symbol);
        if (symbol===select.value) clearDraft();
        update();
        set('buyMessage',label(symbol)+'を試算から取り消しました。');
        select.focus();
      });
      item.append(info,change,remove);
      box.append(item);
    }
  }

  // All helpers replace the selected line. Never add a second allocation for the same symbol.
  function calculate() {
    if (!base) return;
    const row=selected(),symbol=row.symbol;
    const budget=$('buyBudget').value.trim()===''?null:input('buyBudget');
    const badBudget=budget===null&&$('buyBudget').value.trim()!=='';
    const others=new Map(entries);
    others.delete(symbol);
    const other=scenario(base,others,mode);
    const remaining=budget===null?null:budget-other.added;
    const result=badBudget?null:scenario(base,entries,mode,budget);
    const extra=input('buyAmount');
    const valid=n=>n>0&&!badBudget&&(remaining===null||n<=remaining)&&other.total+n<=1e11;
    const nav=row.category==='fund';
    const estimate=nav?fundValue(input('buyUnits'),input('buyPrice')):null;
    const group=other.rows.find(r=>r.symbols.includes(symbol));
    const points=targetPoints($('buyWeight').value);
    const needed=reachWeight(group.after,other.total,points);
    const limit=n=>n>0&&remaining!==null&&n>remaining?'（予算超過）':'';
    set('buyCurrent','記録額 '+yen(row.curr_jpy)+'　価格日 '+row.curr_date);
    $('buyNav').hidden=!nav;
    set('buyEstimate',estimate===null?'口数と単価を正の整数で入力してください。':'換算額 '+yen(estimate)+limit(estimate));
    $('useEstimate').disabled=!valid(estimate);
    set('buyRequired',group.label+' ｜ '+(points===null?'0.01〜99.99%で入力':needed===null?'試算上限を超えます':
      needed===0?'追加なしで目標比率以上':yen(needed)+limit(needed)));
    $('useRequired').disabled=!valid(needed);
    $('buyRemainder').disabled=!valid(remaining)||remaining===entries.get(symbol);
    set('buyRemainder',entries.has(symbol)?'予算内の上限を入力':'予算残額を入力');
    const unchanged=entries.has(symbol)&&entries.get(symbol)===extra;
    $('buyApply').disabled=!valid(extra)||unchanged;
    set('buyApply',entries.has(symbol)?'追加額を更新':'試算に追加');
    const warning=badBudget?'予算は0以上の整数円で入力してください。':
      !result?'追加額が予算を超えています。予算か追加額を変更してください。':
      !amount.value?'金額を入力して「'+$('buyApply').textContent+'」を押すと反映します。':
      !extra?'1円以上の整数で入力してください。':
      !valid(extra)?limit(extra)||'合計は1,000億円までです。':
      unchanged?'この金額は試算に反映済みです。':'まだ反映されていません。'+(entries.has(symbol)?'同じ商品の追加額を置き換えます。':'');
    set('buyPending',warning);
    return {budget,result,extra,remaining,estimate,needed};
  }

  function update() {
    if (!base) return;
    draw(calculate().result);
    showEntries();
  }
  function reset() {
    entries.clear();
    clearDraft();
    $('buyBudget').value='';
    select.selectedIndex=0;
    set('purchaseStatus','');
    for (const id of ['buyEstimate','buyRequired','buyCurrent','buyPending','buyList']) $(id).replaceChildren();
    draw(null);
    if (base) update();
  }
  function render() {
    clearTimeout(timer);
    const next=purchaseBase(snapshot());
    const changed=JSON.stringify(next)!==JSON.stringify(base);
    const hadInput=entries.size>0||[...$('purchase').querySelectorAll('input')].some(x=>x.value!=='');
    base=next;
    $('purchaseForm').hidden=!base;
    if (changed) {
      select.replaceChildren();
      if (base) for (const row of base.rows) {
        const name=label(row.symbol);
        select.add(new Option(name===row.symbol?name:name+' · '+row.symbol,row.symbol));
      }
      reset();
      if (hadInput) set('purchaseStatus','公開記録が変わったため、試算を消去しました。');
    }
    if (!base) {
      set('purchaseAsOf','公開記録の日付、価格または合計を確認できません。更新後にお試しください。');
      return;
    }
    set('purchaseAsOf',base.date+' の公開記録　'+yen(base.total)+'。商品ごとに価格日は異なります。');
    const expiry=Math.min(publicStamp(base.updated)+4*86400000+1,Date.parse(base.date+'T00:00:00+09:00')+5*86400000);
    timer=setTimeout(render,Math.max(1,expiry-Date.now()));
    if (!changed) update();
  }

  $('openPurchase').addEventListener('click',()=>{
    document.querySelector('nav button[data-tab="plan"]').click();
    $('purchaseTitle').focus({preventScroll:true});
    $('purchase').scrollIntoView({block:'start'});
  });
  select.addEventListener('change',()=>edit(select.value));
  for (const field of $('purchase').querySelectorAll('input')) field.addEventListener('input',()=>{
    set('buyMessage','');
    set('purchaseStatus','');
    if (field.id==='buyBudget') update();
    else calculate();
  });
  for (const [id,key] of [['useEstimate','estimate'],['useRequired','needed'],['buyRemainder','remaining']]) {
    $(id).addEventListener('click',()=>{
      const value=calculate()?.[key];
      if (!value||$(id).disabled) return;
      amount.value=String(value);
      set('buyMessage','');
      calculate();
      amount.focus();
    });
  }
  $('buyApply').addEventListener('click',()=>{
    if (!purchaseBase(snapshot())) return render();
    const {extra,budget}=calculate();
    const next=new Map(entries).set(select.value,extra);
    if ($('buyApply').disabled||!scenario(base,next,mode,budget)) return;
    entries.set(select.value,extra);
    update();
    set('buyMessage',label(select.value)+'の追加額 '+yen(extra)+' を試算に反映しました。');
  });
  for (const b of buttons) b.addEventListener('click',()=>{
    mode=b.dataset.purchaseMode;
    for (const option of buttons) option.setAttribute('aria-pressed',String(option===b));
    update();
  });
  $('buyReset').addEventListener('click',()=>{ reset(); set('purchaseStatus','試算と入力を消去しました。'); });
  window.addEventListener('pagehide',reset);
  window.addEventListener('focus',()=>{if (base&&!purchaseBase(snapshot())) render();});
  return {render,reset};
}
