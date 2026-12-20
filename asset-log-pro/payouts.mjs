// Reviewed public facts only. Dates are ex-dates (fund: decision date)
// and issuer payment dates. No inference of a personal entitlement.
export const schedule = [
  ['HDV','2026-12-15','2026-12-18'],
  ['VYM','2026-12-18','2026-12-22'],
  ['VT','2026-12-18','2026-12-22'],
  ['SPYD','2026-12-21','2026-12-23'],
  ['VTI','2026-12-22','2026-12-24'],
  ['8931224C','2026-12-28',null],
  ['QQQ','2026-12-21','2027-01-11']
];
// Amounts in the same split-adjusted unit in both periods, never estimates.
// [symbol, comparable period, 2025, 2026]
export const facts=[
  ['VYM','12月',0.9474,1.0189],
  ['VT','12月',1.1152,1.1642],
  ['HDV','10〜12月（分割調整後）',0.250576,0.106319+0.064542+0.139343],
  ['VTI','1〜9月',2.8058,2.9974],
  ['QQQ','1〜9月',2.00077,2.29774],
  ['SPYD','1〜9月',1.4077,1.51062],
  ['8931224C','1〜9月',147,280]
];
