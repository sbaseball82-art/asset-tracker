import {publicStamp} from './model.mjs';
import {periods,replay,replayCard} from './replay-model.mjs';
import {replayPng} from './replay-image.mjs';

const $=id=>document.getElementById(id);
const yen=n=>n.toLocaleString('ja-JP')+'円';
const set=(id,text)=>{ $(id).textContent=text; };
const by=key=>document.querySelectorAll('[data-replay-'+key+']');

function drawDays(days,index) {
  const chart=$('replayBars');
  chart.replaceChildren();
  const max=Math.max(1,...days.map(d=>Math.abs(d.change??0)));
  const w=320/days.length;
  function rect(x,y,width,height,fill) {
    const node=document.createElementNS(chart.namespaceURI,'rect');
    for (const [k,v] of Object.entries({x,y,width,height,fill,rx:Math.min(width/2,2)})) node.setAttribute(k,v);
    chart.append(node);
  }
  rect(0,42,320,1,'#384d68');
  for (const [i,{change}] of days.entries()) {
    const x=(i+0.5)*w, width=Math.min(22,w*0.7);
    if (i===index) {
      rect(x-w*0.46,3,w*0.92,79,'#2b4256');
      rect(x-w*0.46,0,w*0.92,3,'#ffcc72');
    }
    if (change===null) rect(x-1,76,2,3,'#a4b4c9');
    else if (change===0) rect(x-width/2,40,width,5,'#f4c774');
    else {
      const h=Math.max(2,Math.abs(change)/max*37);
      rect(x-width/2,change>0?42-h:43,width,h,change>0?'#70e3ce':'#ff9ba9');
    }
  }
}

export function setupReplay(snapshot) {
  let period='30',mode='digest',model=null,timer=null;
  const slider=$('replayDay'), img=$('replayPng'), caption=$('replayCaption');
  const ready=()=>replay(snapshot(),period);
  function select(index) {
    const row=model?.days[index];
    if (!row) return;
    slider.value=String(index);
    const balance=row.total===null?'記録なし':yen(row.total);
    const delta=row.change===null?'前暦日と比較できません':'前暦日差 '+(row.change>0?'+':'')+yen(row.change);
    slider.setAttribute('aria-valuetext',row.date+' '+balance+' '+delta);
    set('replayDate',row.date);
    set('replayPosition',(index+1)+' / '+model.days.length+'日');
    set('replayBalance',balance);
    set('replayDelta',delta);
    $('replayDelta').className=row.change>0?'positive':row.change<0?'negative':'muted';
    $('replayBack').disabled=index===0;
    $('replayNext').disabled=index===model.days.length-1;
    drawDays(model.days,index);
  }
  function clearCard() {
    img.hidden=caption.hidden=true;
    img.removeAttribute('src');
    img.alt='';
    caption.textContent='';
    $('replaySave').disabled=$('replayCopy').disabled=true;
    set('replayStatus','');
  }
  function showCard() {
    clearCard();
    const card=replayCard(snapshot(),period,mode);
    set('replayHelp',card?'公開記録の日付・日数・増減方向だけを使います。画像と本文を確認し、投稿は手動で行ってください。':'画像と投稿文には、前暦日と比較できる日が2日以上必要です。');
    if (!card) return;
    caption.textContent=card.caption;
    caption.hidden=false;
    $('replayCopy').disabled=false;
    try {
      const url=replayPng(card);
      if (!url) throw Error('PNG');
      img.src=url;
      img.alt=card.caption;
      img.hidden=false;
      $('replaySave').disabled=false;
    } catch {
      set('replayStatus','画像を作成できません。投稿文のみ利用できます。');
    }
  }
  function render() {
    clearTimeout(timer);
    const prev=model;
    model=ready();
    const r=model;
    clearCard();
    $('replayData').hidden=!r;
    set('replayHint',r&&r.count?periods[period]+'｜増加 '+r.up+'/'+r.count+'日 ›':'記録を確認 ›');
    if (!r) {
      set('replayNote','最新の公開評価額と一致する有効な履歴がありません。更新してください。');
      set('replayHelp','記録を確認できるまで共有できません。');
      for (const id of ['replayBars','replayScore','replayDate','replayPosition','replayBalance','replayDelta','replayStreak']) $(id).replaceChildren();
      slider.removeAttribute('aria-valuetext');
      return;
    }
    const expiry=Math.min(publicStamp(snapshot().updated_at)+4*86400000+1,
      Date.parse(snapshot().date+'T00:00:00+09:00')+5*86400000);
    timer=setTimeout(render,Math.max(1,expiry-Date.now()));
    set('replayNote',r.from+' 〜 '+r.to+'　比較可 '+r.count+'日');
    const score=$('replayScore');
    score.replaceChildren();
    for (const [label,n,color] of [['増加',r.up,'positive'],['減少',r.down,'negative'],['同額',r.flat,''],['比較不可',r.missing,'muted']]) {
      const item=document.createElement('div'),title=document.createElement('small'),value=document.createElement('strong');
      title.textContent=label;
      value.textContent=(label==='比較不可'||r.count)?n+'日':'—';
      value.className=color;
      item.append(title,value);
      score.append(item);
    }
    slider.max=String(r.days.length-1);
    for (const b of by('jump')) b.disabled=!r[b.dataset.replayJump];
    const summary=r.count?'最長連続　増加 '+r.longestUp+'日 / 減少 '+r.longestDown+'日':'比較できる連続した記録がありません。';
    set('replayStreak',summary+(r.records===null?'':'　期間内の最高額更新 '+r.records+'回'));
    select(prev?.from===r.from&&prev.to===r.to?Number(slider.value):r.days.length-1);
    if (!$('studio').hidden) showCard();
  }
  slider.addEventListener('input',()=>select(Number(slider.value)));
  $('replayBack').addEventListener('click',()=>select(Number(slider.value)-1));
  $('replayNext').addEventListener('click',()=>select(Number(slider.value)+1));
  for (const b of by('jump')) b.addEventListener('click',()=>select(model.days.indexOf(model[b.dataset.replayJump])));
  for (const key of ['period','mode']) {
    const group=by(key);
    for (const b of group) b.addEventListener('click',()=>{
      for (const other of group) other.setAttribute('aria-pressed',String(other===b));
      if (key==='period') { period=b.dataset.replayPeriod; render(); }
      else { mode=b.dataset.replayMode; showCard(); }
    });
  }
  const studioTab=document.querySelector('nav button[data-tab="studio"]');
  studioTab.addEventListener('click',render);
  $('openReplay').addEventListener('click',()=>{
    studioTab.click();
    $('replayTitle').focus({preventScroll:true});
    window.scrollTo(0,0);
  });
  function checkedCard() {
    const card=replayCard(snapshot(),period,mode);
    if (card && card.caption===caption.textContent) return card;
    render();
    return null;
  }
  for (const event of ['pointerdown','touchstart','contextmenu']) {
    img.addEventListener(event,e=>{ if (!checkedCard()) e.preventDefault(); },{passive:false});
  }
  $('replaySave').addEventListener('click',()=>{
    const card=checkedCard();
    if (!card || img.hidden) return;
    const a=document.createElement('a');
    a.href=img.src;
    a.download='asset-log-replay-'+card.from+'-'+card.to+'-'+mode+'.png';
    document.body.append(a);
    a.click();
    a.remove();
    set('replayStatus','保存を開始しました。iPhoneでは画像の長押しもお試しください。');
  });
  $('replayCopy').addEventListener('click',async()=>{
    const card=checkedCard();
    if (!card) return;
    try {
      await navigator.clipboard.writeText(card.caption);
      if (caption.textContent===card.caption) set('replayStatus','投稿文をコピーしました。');
    } catch {
      if (caption.textContent!==card.caption) return;
      const range=document.createRange(),selection=window.getSelection();
      range.selectNodeContents(caption);
      selection?.removeAllRanges();
      selection?.addRange(range);
      set('replayStatus','投稿文を選択しました。手動でコピーしてください。');
    }
  });
  window.addEventListener('focus',()=>{ if (model&&!ready()) render(); });
  return {render};
}
