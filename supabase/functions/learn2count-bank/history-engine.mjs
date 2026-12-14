// Actual Historik reporting. The owner's configured budget periods define labels and dates.
// This module reads existing observed records and classifications, never forecasts.
export const HISTORY_REPORTING_START="2026-12-01";
// Effective-dated savings roles: the owner confirmed the existing manual designation
// from 2026-12-07. Subsequent changes are recorded prospectively.
function calendarSavingsTimeline(state){
 if(Array.isArray(state.savingsDesignationHistory))return state.savingsDesignationHistory.filter(x=>x&&typeof x.from==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x.from)&&(x.accountId===null||typeof x.accountId==="string")).slice().sort((a,b)=>a.from.localeCompare(b.from));
 const legacy=state.manualSavingsAccountId;
 return legacy?[{accountId:legacy,from:"2026-12-07"}]:[];
}
export function recordSavingsDesignation(state,id,from){
 const timeline=calendarSavingsTimeline(state),last=timeline.at(-1);
 if(last?.accountId!==(id||null)&&(!last||from>=last.from)){
  if(last?.from===from)timeline.pop();
  timeline.push({accountId:id||null,from});
 }
 state.savingsDesignationHistory=timeline;
}

export function createHistoryEngine({minor,accountingTransferTarget,financingKeys,internalKeySet,excludedAccountIds,monthAt,monthIndex,spendView,countedSpending,bookedClassifier,emptyBookedTotals,applyBookedRow,historicalBalanceAt,cycleDay,coversSpendingRange}){
function calendarTransferEvidence(rows,classes,ids){
 // Prove whole groups of duplicate equal-value movements instead of guessing
 // individual pairs. The opposite legs must have known shared destinations.
 const key=(date,account,n)=>JSON.stringify([date,account,n]);
 const groups=new Map(),targets=new Map(),incoming=new Map();
 for(const r of rows){
  const c=classes.get(r.id),n=minor(r.amount),k=key(r.date,r.accountId,n);
  if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);
  const target=accountingTransferTarget(r,ids);
  if(c.bucket==="internal"&&target){
   targets.set(r.id,target);
   const other=key(r.date,target,-n);if(!incoming.has(other))incoming.set(other,[]);incoming.get(other).push(r);
  }
 }
 for(const [k,opposite] of incoming){
  const here=groups.get(k)||[],sources=[...new Set(opposite.map(r=>r.accountId))];
  if(sources.length!==1)continue;
  const source=sources[0],proven=here.filter(r=>targets.get(r.id)===source);
  const uncertain=here.filter(r=>!targets.has(r.id)&&classes.get(r.id).uncertain&&!r.accountingClass);
  if(uncertain.length&&proven.length+uncertain.length===opposite.length)for(const r of uncertain)targets.set(r.id,source);
 }
 return targets;
}
function calendarReviewReturns(rows,classes){
 // A presumed private-account return and an unrecognized exact-value receipt
 // may be the same money. Hold both for review, not as confirmed income or
 // as a confirmed pair. Preserve other approved net-contribution returns.
 const credits=new Map(),debits=new Map(),candidates=new Map(),back=new Map();
 const key=r=>JSON.stringify([r.accountId,Math.abs(minor(r.amount))]);
 for(const r of rows){
  const c=classes.get(r.id);
  if(r.amount<0&&c.bucket==="other-receipt"&&!r.accountingClass&&!r.externalExact&&!r.refund){
   const k=key(r);if(!credits.has(k))credits.set(k,[]);credits.get(k).push(r);
  }
  if(r.amount>0&&c.bucket==="income"&&r.ownerAssumedReturn&&!r.accountingClass){
   const k=key(r);if(!debits.has(k))debits.set(k,[]);debits.get(k).push(r);
  }
 }
 for(const [k,ds] of debits)for(const d of ds){
  const matches=(credits.get(k)||[]).filter(r=>r.date<=d.date&&Date.parse(d.date)-Date.parse(r.date)<=7*86400000);
  candidates.set(d.id,matches);
  for(const r of matches){if(!back.has(r.id))back.set(r.id,[]);back.get(r.id).push(d);}
 }
 const review=new Set();
 for(const [id,matches] of candidates)if(matches.length===1&&back.get(matches[0].id)?.length===1){review.add(id);review.add(matches[0].id);}
 return review;
}
function calendarAmounts(p,internalSavingsIn,internalSavingsOut){
 const savings=p.savingsIn+internalSavingsIn,releasedSavings=p.savingsOut+internalSavingsOut;
 const otherReceipts=p.gifts+p.otherReceipts+releasedSavings;
 const expense=p.expense,spending=p.spending,totalExpense=expense+spending;
 const allowance=p.income+otherReceipts-expense;
 const result=allowance-savings-spending;
 const netInternalSavings=internalSavingsIn-internalSavingsOut;
 const unresolvedMovement=p.unresolvedMovement||0,incomeReturns=p.incomeReturns||0;
 const movement=p.rawMovement,expected=result+netInternalSavings+p.internalMovement+p.financingMovement+unresolvedMovement;
 return {income:p.income,incomeReturns,pendingSpending:p.pendingSpending||0,gifts:p.gifts,otherCredits:p.otherReceipts,releasedSavings,otherReceipts,unresolvedMovement,expense,fixedExpense:p.fixedExpense,spending,totalExpense,allowance,savings,netSavings:savings-releasedSavings,result,incomeLessExpenses:p.income-totalExpense,netInternalSavings,internalMovement:p.internalMovement,financingMovement:p.financingMovement,movement,difference:movement-expected,uncertainCount:p.uncertainCount,uncertainAbsolute:p.uncertainAbsolute,count:p.count};
}
function calendarFutureMovement(state,archive,bank,date){
 const future=state.pendingBankSnapshot;
 if(future?.date!==date||future.futureComplete!==true)return null;
 const ids=new Set((bank?.accounts||[]).map(a=>a.id));
 const known=new Set((archive.rows||[]).filter(r=>!r.accountingManual).map(r=>r.id)),seen=new Map();
 for(const r of future.futureBooked||[]){
  if(!ids.has(r.accountId)||known.has(r.ref))continue;
  if(!r.ref||!Number.isSafeInteger(r.amount)||typeof r.booking!=="string"||r.booking<=date)return null;
  const prior=seen.get(r.ref);
  if(prior&&(prior.amount!==r.amount||prior.accountId!==r.accountId||prior.booking!==r.booking))return null;
  seen.set(r.ref,r);
 }
 return [...seen.values()].reduce((n,r)=>n+r.amount,0);
}
// An observed bank snapshot is authoritative for the household balance, even
// when some transaction classifications are unresolved. Never use a flow subtotal
// as the closing balance or create a synthetic movement to force reconciliation.
function calendarBankSnapshot(bank,today){
 const accounts=bank?.accounts||[];
 if(!bank?.enabled||!accounts.length||accounts.length!==bank.expectedCount||new Set(accounts.map(a=>a.id)).size!==accounts.length||!Number.isFinite(bank.bookedTotal))return null;
 const date=accounts[0].booked?.date;
 if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today||!accounts.every(a=>a.id&&a.booked?.date===date&&Number.isFinite(a.booked.amount)&&Number.isSafeInteger(minor(a.booked.amount))))return null;
 const booked=accounts.reduce((n,a)=>n+minor(a.booked.amount),0);
 if(!Number.isSafeInteger(booked)||booked!==minor(bank.bookedTotal))return null;
 return {date,booked:booked/100,source:"bank-snapshot"};
}
function calendarCashBridge(t,opening,closing,future,complete){
 const asCents=v=>Number.isFinite(v?.booked)?minor(v.booked):null;
 const start=asCents(opening),end=asCents(closing);
 const other=t?[t.netInternalSavings,t.internalMovement,t.financingMovement,t.unresolvedMovement].reduce((n,v)=>n+v,0):null;
 const classified=t?[t.result,t.netInternalSavings,t.internalMovement,t.financingMovement,t.unresolvedMovement].reduce((n,v)=>n+v,0):null;
 const classifiedDifference=t?t.movement-classified:null;
 const calculatedClosing=complete&&Number.isSafeInteger(start)&&Number.isSafeInteger(future)&&Number.isSafeInteger(classified)?start+classified+future:null;
 return {opening:start,closing:end,openingSource:opening?.source||null,closingSource:closing?.source||null,asOf:closing?.date||null,future,otherMovements:other,movement:t?.movement??null,classifiedDifference,calculatedClosing,difference:calculatedClosing!==null&&end!==null?end-calculatedClosing:null,independentlyVerified:false};
}
// Only positively identified already-incurred purchases enter history before
// booking. Stable refs take precedence; ambiguous near matches are held out.
function historyPendingPurchases(state,archive,ledger,bank,date){
 const data=state.pendingBankSnapshot,ids=new Set((bank?.accounts||[]).map(a=>a.id));
 if(data?.date!==date)return [];
 const booked=(archive.rows||[]),known=new Set(booked.filter(r=>!r.accountingManual).map(r=>r.id));
 const fixed=new Set((state.agreements||[]).flatMap(a=>(a.samples||[]).map(r=>r.key)));
 for(const r of ledger.rows||[])if(r.confirmed&&r.fingerprint)fixed.add(r.fingerprint);
 const financing=financingKeys(state),internal=internalKeySet(state),byRef=new Map(),conflicts=new Set();
 const offer=(p,source)=>{
  if(!p.ref||!ids.has(p.accountId)||known.has(p.ref)||fixed.has(p.ref)||financing.has(p.ref)||internal.has(p.ref)||p.confirmedLoan)return;
  const cl=state.accountingClasses?.[p.ref]?.kind;
  if(cl&&cl!=="spending")return;
  if(!Number.isSafeInteger(p.amount)||p.amount>=0||typeof p.purchaseDate!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(p.purchaseDate)||p.purchaseDate>date||!Number.isFinite(Date.parse(p.purchaseDate))||new Date(p.purchaseDate+"T00:00:00Z").toISOString().slice(0,10)!==p.purchaseDate)return;
  if((state.spendOverrides||{})[p.ref]==="Ikke forbrug")return;
  const old=byRef.get(p.ref);
  if(old&&(old.amount!==p.amount||old.accountId!==p.accountId||old.date!==p.purchaseDate)){conflicts.add(p.ref);return;}
  if(!old||source==="future-booked")byRef.set(p.ref,{id:p.ref,accountId:p.accountId,date:p.purchaseDate,amount:p.amount,source});
 };
 if(data.futureComplete===true)for(const p of data.futureBooked||[])offer(p,"future-booked");
 for(const a of data.accounts||[])if(a.ok&&!a.invalid&&ids.has(a.accountId))for(const p of a.rows||[])if(p.accountId===a.accountId)offer(p,"pending");
 const futureRefs=new Set((data.futureBooked||[]).map(p=>p.ref));
 const futureCandidates=(data.futureBooked||[]);
 if(data.futureComplete===true)for(const p of futureCandidates){const old=byRef.get(p.ref);if(old?.source==="pending"&&old.amount===p.amount&&old.accountId===p.accountId&&!p.purchaseDate)old.source="future-booked";}
 return [...byRef.values()].filter(p=>!conflicts.has(p.id)&&!(p.source==="pending"&&(futureRefs.has(p.id)||futureCandidates.some(q=>q.accountId===p.accountId&&q.amount===p.amount&&Math.abs(Date.parse(q.booking||q.date)-Date.parse(p.date))<=7*86400000)))&&!booked.some(r=>r.accountId===p.accountId&&Number.isFinite(r.amount)&&-minor(r.amount)===p.amount&&Math.abs(Date.parse(r.date)-Date.parse(p.date))<=7*86400000));
}
function calendarYearHistory(state,archive,ledger,today,analysis,bank,reportingStart=HISTORY_REPORTING_START,info=null){
 // Only observed bank records are historical evidence. Unmatched manual Budget entries are not Rådata.
 archive={...archive,rows:(archive.rows||[]).filter(r=>!r.accountingManual)};
 const blocks=archive.blocks||[],excluded=excludedAccountIds(state);
 const validDate=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+"T00:00:00Z").toISOString().slice(0,10)===d;
 const snapshot=calendarBankSnapshot(bank,today),lastFetch=state.lastFetch?.to;
 // The reporting clock follows the latest bank evidence, including across New Year.
 const asOf=snapshot?.date||(validDate(lastFetch)&&lastFetch<=today?lastFetch:today);
 // History uses actual Budget periods when salary mode is selected. The
 // month label, not the booking month of the funding payday, determines the year.
 const salaryMode=info?.mode==="salary";
 const salaryRanges=salaryMode?(info.periods||[]).filter(p=>validDate(p.month)&&p.month>=monthAt(monthIndex(reportingStart))&&validDate(p.from)&&validDate(p.to)&&p.from<=asOf&&p.to>=p.from).map(p=>({...p,to:p.to>asOf?asOf:p.to})).sort((a,b)=>a.from.localeCompare(b.from)):[];
 if(salaryMode&&!salaryRanges.length)return {unit:"øre",basis:"calendar-booked-v4",years:[]};
 const currentYear=Number((salaryMode?salaryRanges.at(-1).month:asOf).slice(0,4));
 const rangeMonth=date=>salaryMode?salaryRanges.find(p=>date>=p.from&&date<=p.to)?.month:monthAt(monthIndex(date));
 const relevant=(archive.rows||[]).filter(r=>!excluded.has(r.accountId)&&validDate(r.date)&&r.date<=asOf);
 const availableMonths=[...blocks.map(b=>b.month).filter(validDate),...relevant.map(r=>monthAt(monthIndex(r.date)))].filter(m=>m>=monthAt(monthIndex(reportingStart))&&m<=asOf);
 const firstYear=salaryMode?Number(salaryRanges[0].month.slice(0,4)):Math.max(Number(reportingStart.slice(0,4)),availableMonths.length?Number(availableMonths.sort()[0].slice(0,4)):currentYear);
 const earliest=salaryMode?salaryRanges[0].from:(String(firstYear)+"-01-01"<reportingStart?reportingStart:String(firstYear)+"-01-01"),byMonth=new Map(),seen=new Map(),badIds=new Set(),invalidDates=new Set();
 const bad=d=>{if(validDate(d)&&d>=earliest&&d<=asOf){const month=rangeMonth(d);if(month)invalidDates.add(month);}};
 const identity=r=>JSON.stringify([r.date,r.accountId,minor(r.amount)]);
 for(const r of relevant){
  if(r.date<earliest)continue;
  if(!r.id||!r.accountId||!Number.isFinite(r.amount)||!Number.isSafeInteger(minor(r.amount))){bad(r.date);continue;}
  const old=seen.get(r.id);
  if(old){if(identity(old)!==identity(r)){badIds.add(r.id);bad(old.date);bad(r.date);}continue;}
  seen.set(r.id,r);
 }
 // archiveAnalysis normally deduplicates before classification. Detect conflicting archived copies as well.
 const rawSeen=new Map();
 for(const b of blocks)for(const r of b.rows||[]){
  if(!seen.has(r.id)||excluded.has(r.accountId))continue;
  const old=rawSeen.get(r.id);
  if(old&&identity(old)!==identity(r)){badIds.add(r.id);bad(old.date);bad(r.date);bad(seen.get(r.id).date);}
  else rawSeen.set(r.id,r);
 }
 const rows=[...seen.values()].filter(r=>!badIds.has(r.id));
 const globalInvalid=(archive.rows||[]).some(r=>!excluded.has(r.accountId)&&!validDate(r.date));
 const counted=new Set(spendView(state,rows,ledger,{from:earliest,to:asOf},analysis).rows.filter(countedSpending).map(r=>r.id));
 const classify=bookedClassifier(state,ledger,bank,analysis,"household");
 const classes=new Map(rows.map(r=>[r.id,classify(r,counted)])),ids=new Set([...(bank?.accounts||[]).map(a=>a.id),...rows.map(r=>r.accountId)].filter(id=>!excluded.has(id)));
 const targets=calendarTransferEvidence(rows,classes,ids),reviewReturns=calendarReviewReturns(rows,classes),timeline=calendarSavingsTimeline(state);
 const savingsAt=date=>timeline.filter(x=>x.from<=date).at(-1)?.accountId||null;
 const earlyBooked=[];
 const monthBucket=date=>{const month=rangeMonth(date);if(!month)return null;if(!byMonth.has(month))byMonth.set(month,{booked:emptyBookedTotals(),internalSavingsIn:0,internalSavingsOut:0,first:date,last:date});return byMonth.get(month);};
 for(const r of rows){
  const base=classes.get(r.id),target=targets.get(r.id),n=-minor(r.amount);
  const purchased=base.bucket==="spending"&&!base.uncertain&&!target&&n<0&&validDate(r.purchaseDate)&&r.purchaseDate<=r.date?r.purchaseDate:r.date;
  if(purchased<r.date)earlyBooked.push({date:purchased,booking:r.date,amount:n});
  if(purchased<earliest)continue;
  const p=monthBucket(purchased),saving=savingsAt(purchased);if(!p)continue;
  const c=target&&base.uncertain?{bucket:"internal"}:base;
  if(c.uncertain||reviewReturns.has(r.id)){
   p.booked.rawMovement+=n;p.booked.count++;p.booked.uncertainCount++;p.booked.uncertainMovement+=n;p.booked.uncertainAbsolute+=Math.abs(n);p.booked.unresolvedMovement=(p.booked.unresolvedMovement||0)+n;
  }else{
   applyBookedRow(p.booked,r,c);
   if(c.bucket==="income"&&n<0)p.booked.incomeReturns=(p.booked.incomeReturns||0)-n;
   // Count the payment-account side once, only during the effective savings role.
   if(c.bucket==="internal"&&saving&&r.accountId!==saving&&target===saving){
    p.internalSavingsIn+=Math.max(0,-n);p.internalSavingsOut+=Math.max(0,n);
   }
  }
  if(purchased<p.first)p.first=purchased;if(purchased>p.last)p.last=purchased;
 }
 const pending=historyPendingPurchases(state,archive,ledger,bank,asOf);
 for(const r of pending){if(r.date<earliest)continue;const p=monthBucket(r.date);if(!p)continue;p.booked.rawMovement+=r.amount;p.booked.spending-=r.amount;p.booked.count++;p.booked.pendingSpending=(p.booked.pendingSpending||0)-r.amount;}
 const balanceArchive={...archive,rows:(archive.rows||[]).filter(r=>!excluded.has(r.accountId))};
 const futureAtSnapshot=snapshot?calendarFutureMovement(state,balanceArchive,bank,snapshot.date):null;
 const balanceAt=date=>{
  if(!snapshot||!Number.isSafeInteger(futureAtSnapshot))return null;
  const observed=snapshot.date===date?snapshot:historicalBalanceAt(state,balanceArchive,bank,date);if(!observed)return null;
  const incurred=pending.filter(p=>p.date<=date).reduce((n,p)=>n+p.amount,0)+earlyBooked.filter(p=>p.date<=date&&p.booking>date).reduce((n,p)=>n+p.amount,0);
  const adjustment=incurred-(snapshot.date===date?futureAtSnapshot:0);
  return {...observed,booked:(minor(observed.booked)+adjustment)/100,source:adjustment?"history-adjusted":observed.source};
 };
 const byBlock=new Map(blocks.map(b=>[b.month,b])),years=[];
 for(let year=firstYear;year<=currentYear;year++){
  const calendarFrom=String(year)+"-01-01"<reportingStart?reportingStart:String(year)+"-01-01",calendarTo=year===currentYear?asOf:String(year)+"-12-31",months=[];
  const ranges=salaryMode?salaryRanges.filter(p=>p.month.startsWith(String(year))):Array.from({length:Math.max(0,monthIndex(calendarTo)-monthIndex(calendarFrom)+1)},(_,i)=>{const month=monthAt(monthIndex(calendarFrom)+i),last=cycleDay(monthAt(monthIndex(month)+1),-1);return {month,from:month,to:last<calendarTo?last:calendarTo};});
  if(!ranges.length)continue;
  const from=salaryMode?ranges[0].from:calendarFrom,to=salaryMode?ranges.at(-1).to:calendarTo;
  for(const period of ranges){
   const {month,from:periodFrom,to:until}=period,p=byMonth.get(month);
   const segments=[];
   for(let m=monthIndex(periodFrom);m<=monthIndex(until);m++){
    const blockMonth=monthAt(m),blockEnd=cycleDay(monthAt(m+1),-1),b=byBlock.get(blockMonth);
    if(!validDate(b?.requestedFrom)||!validDate(b?.checkedThrough))continue;
    const start=[periodFrom,blockMonth,b.requestedFrom].sort().at(-1),end=[until,blockEnd,b.checkedThrough].sort()[0];
    if(start<=end)segments.push({start,end});
   }
   const covered=segments.length>0,coveredFrom=segments[0]?.start,coveredTo=segments.at(-1)?.end;
   const complete=covered&&!globalInvalid&&!invalidDates.has(month)&&coversSpendingRange(blocks,periodFrom,until,monthAt,monthIndex,cycleDay);
   const totals=covered||p?calendarAmounts(p?.booked||emptyBookedTotals(),p?.internalSavingsIn||0,p?.internalSavingsOut||0):null;
   const observedFrom=covered?(p&&p.first<coveredFrom?p.first:coveredFrom):p?.first||null;
   const observedTo=covered?(p&&p.last>coveredTo?p.last:coveredTo):p?.last||null;
   const closing=balanceAt(until);
   months.push({month,from:periodFrom,to:until,coverageFrom:observedFrom,coverageTo:observedTo,complete,totals,closing:Number.isFinite(closing?.booked)?minor(closing.booked):null,closingSource:closing?.source||null});
  }
  const expectedFirst=monthAt(monthIndex(calendarFrom)),contiguous=months.every((p,i)=>!i?p.month===expectedFirst:monthIndex(p.month)===monthIndex(months[i-1].month)+1&&cycleDay(months[i-1].to,1)===p.from);
  const known=months.filter(m=>m.totals!==null),complete=months.length>0&&months.every(m=>m.complete)&&(!salaryMode||contiguous);
  const totals=known.length?Object.fromEntries(Object.keys(known[0].totals).map(k=>[k,known.reduce((n,m)=>n+m.totals[k],0)])):null;
  const opening=complete?balanceAt(cycleDay(from,-1)):null,closing=balanceAt(to);
  const future=closing?0:null;
  const bridge=calendarCashBridge(totals,opening,closing,future,complete);
  const pendingEvidenceComplete=snapshot?.date===to?state.pendingBankSnapshot?.date===to&&state.pendingBankSnapshot.futureComplete===true&&!!state.pendingBankSnapshot.accounts?.length&&(bank.accounts||[]).every(a=>state.pendingBankSnapshot.accounts.some(p=>p.accountId===a.id&&p.ok&&!p.invalid))&&(state.pendingBankSnapshot.futureBooked||[]).every(p=>Object.prototype.hasOwnProperty.call(p,"purchaseDate"))&&(state.pendingBankSnapshot.accounts||[]).every(a=>(a.rows||[]).every(p=>Object.prototype.hasOwnProperty.call(p,"purchaseDate"))):true;
  years.push({year:String(year),from,to,pendingEvidenceComplete,coverageFrom:known.map(m=>m.coverageFrom).filter(Boolean).sort()[0]||null,coverageTo:known.map(m=>m.coverageTo).filter(Boolean).sort().at(-1)||null,complete,totals,months,bank:bridge});
 }
 return {unit:"øre",basis:"calendar-booked-v4",years};
}
 return {calendarYearHistory,calendarCashBridge};
}
