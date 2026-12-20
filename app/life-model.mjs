// Money in yen. All results are hypothetical; no I/O.
const money = n => Number.isSafeInteger(n) && n >= 0 && n <= 1e12;
const bounded = (v, a, b) => Number.isFinite(v) && v >= a && v <= b;
export function payment(balance, months, rate) {
  if (!money(balance) || !Number.isInteger(months) || !bounded(months,1,600) || !bounded(rate,0,30)) return null;
  const r = rate / 1200;
  return r ? balance * r / -Math.expm1(-months * Math.log1p(r)) : balance / months;
}

export function household({self,partner,cash,locked}) {
  if (![self,partner,cash,locked].every(money) || cash+locked > self+partner) return null;
  return {total:self+partner, available:self+partner-locked, invested:self+partner-locked-cash};
}

export function property(value, balance, total) {
  if (!money(value) || !money(balance)) return null;
  const equity = value-balance;
  return {equity, net:money(total) ? total+equity : null};
}

// Income and living expenses are monthly. Cash buffer earns nothing;
// locked accounts are included in the financial target but never spent.
export function simulate(p, delay) {
  const h = household(p);
  const due = payment(p.balance,p.months,p.rate);
  if (!h || due===null || ![p.ownPay,p.partnerPay,p.cost,p.laterPay].every(money) ||
      !bounded(p.growth,-50,30) || !bounded(p.inflation,0,15) ||
      ![p.age,p.horizon,p.work,delay,p.buffer].every(Number.isInteger) ||
      !bounded(p.work,0,70) || !bounded(p.age,18,99) || !bounded(p.horizon,1,70) ||
      !bounded(delay,0,p.horizon-1) || !bounded(p.buffer,0,60)) return null;
  const factor = (1+p.growth/100)**(1/12);
  let liquid = h.available, locked=p.locked, goal=h.total>=3e8?0:null;
  const series=[h.total];
  let breach=null, after=null, gap=null;
  for(let i=0;i<p.horizon*12;i++){
    const cost=p.cost*(1+p.inflation/100)**(i/12)+(i<p.months?due:0);
    const surplus=(i<p.work*12?p.ownPay:p.laterPay)+(i<delay*12?p.partnerPay:0)-cost;
    if(i===delay*12) after=surplus;
    const reserve=cost*p.buffer;
    // Check the buffer at retirement and thereafter, even after a recovery.
    if(i>=delay*12 && liquid+0.001<reserve) breach??=i;
    liquid+=Math.max(0,liquid-p.cash)*(factor-1)+surplus;
    locked*=factor;
    if(!Number.isSafeInteger(Math.round(liquid+locked))) return null;
    if(liquid < -0.001){gap=i+1;break;}
    if(i>=delay*12 && liquid+0.001<reserve) breach??=i+1;
    if(liquid+locked>=3e8) goal??=i+1;
    if((i+1)%12===0) series.push(liquid+locked);
  }
  return {delay,goal,series,breach,gap,after,ok:gap===null && breach===null};
}

export function retirement(p){
  const now=simulate(p,0);
  if(!now)return null;
  const scenarios=[now];
  for(let i=1;i<p.horizon;i++){
    const result=simulate(p,i);
    if(!result)return null;
    scenarios.push(result);
  }
  return {first:scenarios.find(s=>s.ok)?.delay??null,scenarios};
}

export function growth(previous,current) {
  return Number.isFinite(previous) && previous>0 && Number.isFinite(current) && current>=0
    ? (current/previous-1)*100 : null;
}

// Only verified domestic settlement days in the explicitly covered window.
// JPX https://www.jpx.co.jp/corporate/about-jpx/calendar/index.html
const closed=new Set(['2026-12-31', ...[
  '01-01','01-11','02-11','02-23','03-22','04-29','05-03','05-04','05-05',
  '07-19','08-11','09-20','09-23','10-11','11-03','11-23','12-31'
].map(s=>'2027-'+s)]);
export function deposit(pay, offset) {
  if(typeof pay!=="string"||!/^2026-12-\d\d$|^2027-\d\d-\d\d$/.test(pay)|| !Number.isInteger(offset)||offset<1||offset>5)return null;
  const d=new Date(pay+'T00:00:00Z');
  if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==pay)return null;
  while(offset){
    d.setUTCDate(d.getUTCDate()+1);
    const day=d.toISOString().slice(0,10);
    if(day>'2027-12-31')return null;
    if(d.getUTCDay()%6 && !closed.has(day))offset--;
  }
  return d.toISOString().slice(0,10);
}
