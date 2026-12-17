// Only the allowlisted replayCard object is accepted here. Never rasterize the page.
import {estimate, disclaimer} from './replay-model.mjs';

const ink='#f2f7ff', muted='#b3c4db', gold='#f4c774', teal='#70e3ce';
const tones={up:teal,down:'#ff9ba9',flat:'#c0cee2',gap:'#425472'};
const symbols={up:'↑',down:'↓',flat:'=',gap:'–'};

export function replayPng(card) {
  const canvas=document.createElement('canvas');
  canvas.width=1080;
  canvas.height=1350;
  const c=canvas.getContext('2d');
  if (!c) return null;
  function text(value,x,y,size,color=ink,align='left',weight=700,width=940) {
    c.font=weight+' '+size+'px -apple-system, "Noto Sans CJK JP", sans-serif';
    c.fillStyle=color;
    c.textAlign=align;
    c.fillText(value,x,y,width);
  }
  function rect(x,y,w,h,color,r=20) {
    c.beginPath();
    c.roundRect(x,y,w,h,r);
    c.fillStyle=color;
    c.fill();
  }
  function arc(x,y,r,a,b,color,width) {
    c.beginPath();
    c.arc(x,y,r,a,b);
    c.strokeStyle=color;
    c.lineWidth=width;
    c.stroke();
  }
  const bg=c.createLinearGradient(0,0,910,1350);
  bg.addColorStop(0,'#172e4b');
  bg.addColorStop(0.55,'#0d192b');
  bg.addColorStop(1,'#0a1221');
  c.fillStyle=bg;
  c.fillRect(0,0,1080,1350);
  const quiz=card.mode==='quiz', answer=card.mode==='answer';
  for (let i=0;i<3;i++) rect(62+i*15,91-i*9,10,15+i*9,gold,4);
  text('ASSET LOG   /   REPLAY',122,105,31,gold);
  text(quiz?'QUIZ   01 / 02':answer?'ANSWER   02 / 02':'振り返り',1016,105,32,muted,'right');
  rect(64,145,952,2,'#425472',0);
  text(card.from+'   —   '+card.to,64,219,39,ink);
  text('比較可 '+card.count+'日   /   不可 '+card.missing+'日',1016,219,31,muted,'right');
  const {count,up,down,flat}=card;
  if (quiz) {
    text('前日より評価額が',60,363,76);
    text('増えた日は何日？',60,466,76,teal);
    text('比較できた'+count+'日のうち、どれでしょう。',66,560,39,muted);
    for (const [i,n] of card.choices.entries()) {
      const y=628+i*159;
      rect(64,y,952,134,'#1c304c');
      rect(92,y+21,92,92,'#284762');
      text('ABC'[i],138,y+87,53,gold,'center');
      text(n+' 日',936,y+92,65,ink,'right');
    }
  } else {
    text(answer?'答えは '+card.answer+'　｜　増えた日':'前日より評価額が増えた日',64,327,52);
    text(String(up),57,536,192,teal);
    const offset=up>9?310:196;
    text('日  /  '+count+' 日',offset,526,66,ink);
    let angle=-Math.PI/2;
    for (const [key,n] of [['up',up],['down',down],['flat',flat]]) {
      if (!n) continue;
      const end=angle+Math.PI*2*n/count;
      arc(870,454,99,angle,end,tones[key],30);
      angle=end;
    }
    text('前暦日比',870,466,30,ink,'center');
    rect(64,608,952,335,'#192b44');
    const cols=Math.min(card.marks.length,15);
    const rows=Math.ceil(card.marks.length/cols);
    const w=876/cols,h=Math.min(105,218/rows),y0=626+(218-h*rows)/2;
    for (const [i,key] of card.marks.entries()) {
      const x=102+(i%cols)*w,y=y0+Math.floor(i/cols)*h;
      rect(x+3,y+2,w-6,h-5,tones[key],6);
      text(symbols[key],x+w/2,y+h*0.72,Math.min(46,h*0.68),key==='gap'?ink:'#0c1828','center');
    }
    for (const [i,[key,n,label]] of [['up',up,'増加'],['down',down,'減少'],['flat',flat,'同額'],['gap',card.missing,'不可']].entries()) {
      text(symbols[key]+' '+label+' '+n+'日',210+220*i,902,30,key==='gap'?muted:tones[key],'center');
    }
    text('最長連続',64,1050,38,muted);
    text('増加 '+card.longestUp+'日',540,1050,48,teal,'center');
    text('減少 '+card.longestDown+'日',1016,1050,48,tones.down,'right');
  }
  rect(64,1142,952,2,'#425472',0);
  text('公開資産記録  /  入出金込みの前暦日差。運用利回りではありません。',64,1205,29,ink,'left',500);
  text(estimate,64,1254,29,muted,'left',500);
  text(disclaimer,64,1302,29,muted,'left',500);
  const url=canvas.toDataURL('image/png');
  return url.startsWith('data:image/png;base64,')?url:null;
}
