// Self-contained SVG charts. No network, no external libraries or HTML injection.
const colors=['#51d1d0','#d9b66e','#739feb','#b6a0e7','#ef9d82','#8ccf9c','#e68fba','#92a9bd','#f0cd83','#78c4ef','#d2a0a0','#b9d98b'];
const ns='http://www.w3.org/2000/svg';
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const money=v=>Math.round(v).toLocaleString('ja-JP')+'円';
const txt=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n;};
function svg(tag,attrs={},value){const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(value!==undefined)n.textContent=value;return n;}
function frame(label,w=320,h=180){const n=svg('svg',{viewBox:'0 0 '+w+' '+h,role:'img','aria-label':label,class:'viz-svg'});n.append(svg('title',{},label));return n;}
export function groupedValues(rows,key,value,total,limit=6){
 if(!Array.isArray(rows)||!rows.length||!finite(total)||total<=0||rows.some(r=>!finite(r[value])||r[value]<0||typeof r[key]!=='string'||!r[key]))return null;
 const m=new Map();for(const r of rows)m.set(r[key],(m.get(r[key])||0)+r[value]);
 const entries=[...m].filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);
 if(Math.abs(entries.reduce((s,r)=>s+r[1],0)-total)>1)return null;
 if(entries.length>limit){const rest=entries.splice(limit);entries.push(['その他（合算）',rest.reduce((s,r)=>s+r[1],0)]);}
 return entries;
}
export function seriesSegments(points,step){
 const out=[];let prev=null;
 for(const p of points){if(!finite(p.x)||!finite(p.y)){prev=null;continue;}if(!prev||(step!==null&&p.x-prev.x!==step)||p.x<=prev.x)out.push([p]);else out.at(-1).push(p);prev=p;}
 return out;
}
export function allocationPercent(value,total){const p=value/total*100;return p>0&&p<0.01?'0.01%未満':p>0&&p<1?p.toFixed(2)+'%':p.toFixed(1)+'%';}
export function donut(box,entries,label,totalLabel){
 if(!entries?.length||entries.some(r=>!finite(r[1])||r[1]<0))return false;
 const total=entries.reduce((s,r)=>s+r[1],0);if(!finite(total)||total<=0)return false;
 const wrap=document.createElement('div');wrap.className='viz-donut';
 const chart=frame(label,200,200),radius=73,circ=2*Math.PI*radius;
 chart.append(svg('circle',{cx:100,cy:100,r:radius,fill:'none',stroke:'#26374d','stroke-width':24}));
 let offset=0;
 entries.forEach(([name,value],i)=>{const length=value/total*circ;if(length>0){const seg=svg('circle',{cx:100,cy:100,r:radius,fill:'none',stroke:colors[i%colors.length],'stroke-width':24,'stroke-dasharray':length+' '+(circ-length),'stroke-dashoffset':-offset,transform:'rotate(-90 100 100)'});seg.append(svg('title',{},name+' '+money(value)));chart.append(seg);}offset+=length;});
 chart.append(svg('text',{x:100,y:91,'text-anchor':'middle',fill:'#a4b4c9','font-size':12},totalLabel),svg('text',{x:100,y:113,'text-anchor':'middle',fill:'#eef3fb','font-size':15,'font-weight':700},total>=100000?'約'+Math.round(total/10000).toLocaleString('ja-JP')+'万円':money(total)));
 wrap.append(chart);
 const legend=document.createElement('div');legend.className='viz-legend';
 entries.forEach(([name,value],i)=>{const row=document.createElement('div');row.className='viz-legend-row';const dot=svg('svg',{viewBox:'0 0 12 12',width:12,height:12,'aria-hidden':true});dot.append(svg('circle',{cx:6,cy:6,r:5,fill:colors[i%colors.length]}));const title=txt('span',name),amount=txt('strong',allocationPercent(value,total));title.title=money(value);row.append(dot,title,amount);legend.append(row);});
 wrap.append(legend);box.append(wrap);return true;
}
export function ringProgress(value,target){return finite(value)&&value>=0&&finite(target)&&target>0?(value/target*100).toFixed(1)+'%':'未算出';}
export function monthlyTick(value,max){return max<10000?Math.round(value).toLocaleString('ja-JP')+'円':(value/10000).toLocaleString('ja-JP',{maximumFractionDigits:1})+'万';}
export function ring(box,value,target,label,format){
 const wrap=document.createElement('div');wrap.className='viz-ring';const chart=frame(label+'：'+ringProgress(value,target),100,100),r=38,c=2*Math.PI*r,known=finite(value)&&value>=0&&finite(target)&&target>0;
 chart.append(svg('circle',{cx:50,cy:50,r,fill:'none',stroke:'#26374d','stroke-width':8}));
 if(known){const n=Math.min(1,value/target)*c;chart.append(svg('circle',{cx:50,cy:50,r,fill:'none',stroke:'#51d1d0','stroke-width':8,'stroke-dasharray':n+' '+(c-n),transform:'rotate(-90 50 50)'}));}
 chart.append(svg('text',{x:50,y:55,fill:'#eef3fb','font-size':13,'font-weight':700,'text-anchor':'middle'},ringProgress(value,target)));
 wrap.append(chart,txt('strong',label),txt('small',format));box.append(wrap);
}
export function linePlot(box,points,{label,step=null,zero=false,marks=[],formatValue=money,formatTick=null}={}){
 const valid=points.filter(p=>finite(p.x)&&finite(p.y));if(!valid.length)return false;
 const minX=Math.min(...valid.map(p=>p.x)),maxX=Math.max(...valid.map(p=>p.x)),lo=zero?Math.min(0,...valid.map(p=>p.y)):Math.min(...valid.map(p=>p.y)),hi=Math.max(...valid.map(p=>p.y));
 const w=320,h=170,l=52,r=307,t=12,b=138,span=hi-lo||1;
 const px=x=>l+(x-minX)/(maxX-minX||1)*(r-l),py=y=>hi===lo?(t+b)/2:b-(y-lo)/span*(b-t);
 const chart=frame(label,w,h),short=v=>Math.abs(v)>=10000?(v/10000).toLocaleString('ja-JP',{maximumFractionDigits:1})+'万':Math.round(v).toLocaleString('ja-JP');
 for(let i=0;i<4;i++){const y=b-i*(b-t)/3;chart.append(svg('line',{x1:l,x2:r,y1:y,y2:y,stroke:'#26374d'}),svg('text',{x:l-5,y:y+3,'text-anchor':'end',fill:'#a4b4c9','font-size':9},(formatTick||short)(hi===lo?lo:lo+span*i/3)));}
 for(const seg of seriesSegments(points,step)){if(seg.length>1)chart.append(svg('path',{d:seg.map((p,i)=>(i?'L':'M')+px(p.x)+' '+py(p.y)).join(' '),fill:'none',stroke:'#51d1d0','stroke-width':2.5,'stroke-linecap':'round','stroke-linejoin':'round'}));for(const p of seg){const dot=svg('circle',{cx:px(p.x),cy:py(p.y),r:seg.length===1?3:1.8,fill:'#51d1d0'});dot.append(svg('title',{},p.label+' '+formatValue(p.y)));chart.append(dot);}}
 const selected=marks.length?marks:valid.length===1?[valid[0]]:[valid[0],valid.at(-1)];
 selected.forEach((p,i)=>{if(p.x<minX||p.x>maxX)return;chart.append(svg('text',{x:px(p.x),y:157,'text-anchor':i===0?'start':i===selected.length-1?'end':'middle',fill:'#a4b4c9','font-size':10},p.label));});
 box.append(chart);return true;
}
export function monthlyBars(box,rows,label){
 if(!Array.isArray(rows)||!rows.length||rows.some(r=>!finite(r.covered_jpy)||r.covered_jpy<0||!/^\d{4}-\d{2}$/.test(r.month)))return false;
 const chart=frame(label,320,175),max=Math.max(1,...rows.map(r=>r.covered_jpy)),step=260/rows.length;
 for(let i=0;i<4;i++){const y=133-i*37;chart.append(svg('line',{x1:46,x2:308,y1:y,y2:y,stroke:'#26374d'}),svg('text',{x:41,y:y+3,'text-anchor':'end',fill:'#a4b4c9','font-size':9},monthlyTick(max*i/3,max)));}
 rows.forEach((r,i)=>{const x=46+i*step,h=r.covered_jpy/max*111;if(h>0){const bar=svg('rect',{x:x+2,y:133-h,width:Math.max(1,step-4),height:h,rx:2,fill:'#51d1d0'});bar.append(svg('title',{},r.month+' '+money(r.covered_jpy)));chart.append(bar);}if(i===0||i===rows.length-1||i%3===0)chart.append(svg('text',{x:x+step/2,y:150,'text-anchor':'middle',fill:'#a4b4c9','font-size':9},r.month.slice(2).replace('-','/')));});
 box.append(chart);return true;
}


// Public-only share graphic. Draw directly to a local canvas; no network or fonts API.
export function postGraphic(canvas,report,layout='wide'){
 if(!['wide','square'].includes(layout))return null;
 const square=layout==='square';
 if(!report||typeof report.date!=='string'||!Number.isFinite(report.total_jpy)||report.total_jpy<=0)return null;
 const ctx=canvas.getContext('2d');if(!ctx)return null;
 canvas.width=square?1080:1200;canvas.height=square?1080:675;
 const bg='#0b1220',panel='#17283e',muted='#a4b4c9',white='#eef3fb',teal='#65d8c8',red='#f296a2',gold='#e0b45c';
 const money=v=>Number.isFinite(v)?Math.round(v).toLocaleString('ja-JP')+'円':'未確認';
 const signed=v=>Number.isFinite(v)?(v>0?'+':'')+money(v):'未確認';
 const percent=v=>Number.isFinite(v)?v.toFixed(2)+'%':'未確認';
 const text=(s,x,y,max,size,color=white,weight=600)=>{
  ctx.fillStyle=color;ctx.textBaseline='alphabetic';ctx.textAlign='left';
  ctx.font=weight+' '+size+'px system-ui, sans-serif';
  while(ctx.measureText(s).width>max&&size>15){size--;ctx.font=weight+' '+size+'px system-ui, sans-serif';}
  ctx.fillText(s,x,y,max);
 };
 ctx.fillStyle=bg;ctx.fillRect(0,0,canvas.width,canvas.height);
 text('ASSET LOG PRO',44,49,800,27,gold,700);
 text('公開投資資産レポート  /  '+report.date,44,89,1100,25,muted);
 text(money(report.total_jpy),44,169,1112,64,white,700);
 const comparisons=report.comparisons||{},d=report.dividends;
 const cards=[['前日比',signed(comparisons.day?.change_jpy),comparisons.day?.change_jpy,percent(comparisons.day?.change_pct)],
 ['週間増減',signed(comparisons.week?.change_jpy),comparisons.week?.change_jpy,percent(comparisons.week?.change_pct)],
 ['月間増減',signed(comparisons.month?.change_jpy),comparisons.month?.change_jpy,percent(comparisons.month?.change_pct)],
 ['年間配当参考額・税引前',d?money(d.covered_annual_jpy):'未確認',null,d?'取得 '+d.covered_count+'/'+d.holding_count+'商品・'+percent(d.coverage_pct):'取得未確認'],
 ['上位3区分の集中度',percent(report.concentration?.top_pct),null,'商品区分・内部構成ではない'],
 ['90日内の観測下落幅',percent(report.drawdown?.pct),report.drawdown?.pct,'入出金込みの評価額']];
 cards.forEach(([label,value,n,caption],i)=>{
  const x=44+(i%(square?2:3))*(square?504:376),y=201+Math.floor(i/(square?2:3))*(square?225:169);
  const w=square?488:360;
  ctx.fillStyle=panel;ctx.fillRect(x,y,w,square?209:153);
  text(label,x+18,y+33,w-36,22,muted);
  text(value,x+18,y+87,w-36,37,Number.isFinite(n)?n<0?red:n>0?teal:white:i===3?gold:white,700);
  text(caption,x+18,y+124,w-36,20,muted);
 });
 text('増減：概算拠出調整後。配当基準日：'+(d?.as_of||'未確認')+' ／ 過去12カ月×現在数量、実入金ではない。',44,square?929:589,canvas.width-88,23,muted,400);
 text('記録・情報共有目的。投資助言ではありません。個人の非公開資産は含めません。',44,square?979:631,canvas.width-88,22,muted,400);
 return canvas.toDataURL('image/png');
}
