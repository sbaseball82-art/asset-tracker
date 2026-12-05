// Pure calculations; no I/O and no assumptions about unavailable data.
export const finite = v => typeof v === 'number' && Number.isFinite(v);
export const validAmount = v => finite(v) && v >= 0 && v <= 1e11;
export const parseAmount = v => typeof v === 'string' && v.trim() !== '' && validAmount(Number(v)) ? Number(v) : null;
export function registeredTotal(publicYen, amountsMan, confirmed) {
  if (!validAmount(publicYen) || !confirmed || !Array.isArray(amountsMan) || amountsMan.some(v=>v!==null&&!validAmount(v))) return null;
  const known=amountsMan.filter(validAmount);
  if (!known.length) return null;
  return publicYen + known.reduce((a,b)=>a+b*10000,0);
}
export function investmentCapacity(net, expenses) {
  return validAmount(net)&&validAmount(expenses)?net-expenses:null;
}
export function project(baseYen, annualMan, ratePct, years=50) {
  if (!validAmount(baseYen)||!validAmount(annualMan)||!finite(ratePct)||ratePct < -50||ratePct >30||!Number.isInteger(years)||years<0||years>50) return null;
  const out=[baseYen];
  for(let i=1;i<=years;i++) out.push(out[i-1]*(1+ratePct/100)+annualMan*10000);
  return out;
}
export function hitYear(series,target) {
  if (!Array.isArray(series)||!validAmount(target)) return null;
  const i=series.findIndex(v=>finite(v)&&v>=target);return i<0?null:i;
}