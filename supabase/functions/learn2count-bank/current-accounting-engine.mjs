// Current Budget and Forbrug accounting, with booked and pending amounts kept distinct.
// Common accounting in integer øre. A missing opening or available balance remains unknown.
export function accountingCore(x){
 const pendingSavings=Math.max(0,x.savingsPlan-x.savingsDeposited);
 const reserved=x.booked!==null&&x.available!==null?Math.max(0,x.booked-x.available):null;
 const spending=reserved===null?null:x.bookedSpending+reserved, commitments=x.pendingExpense+pendingSavings;
 const current=x.booked===null||reserved===null?null:x.booked-reserved-commitments;
 const movement=x.income-x.expense-x.savingsNet-x.bookedSpending+x.otherMovement;
 const expectedBooked=Number.isSafeInteger(x.opening)?x.opening+movement:null;
 const allowance=Number.isSafeInteger(x.opening)?x.opening+x.income-x.expense-x.savingsNet+x.otherMovement-commitments:null;
 const calculated=allowance!==null&&spending!==null?allowance-spending:null;
 const difference=x.booked!==null&&expectedBooked!==null?x.booked-expectedBooked:null;
 return {...x,reserved,spending,savingsReleased:x.savingsDeposited-x.savingsNet,pendingSavings,movement,allowance,calculated,current,expectedBooked,difference};
}

export function createCurrentAccountingEngine({accountingBank,accountingOpening,countedSpending,bookedClassifier,emptyBookedTotals,applyBookedRow,minor,applyPendingBank,pendingBankSummary,coversSpendingRange,monthAt,monthIndex,cycleDay,accountingIssueSummary}){
function accountingPeriod(state,archive,ledger,info,range,bank,combined,view,analysis=null){
 const snap=accountingBank(state,bank);
 if(!snap||snap.date<range.from||snap.date>range.to)return null;
 const ids=new Set((bank.accounts||[]).map(a=>a.id)),all=[...new Map((archive.rows||[]).filter(r=>r.id&&ids.has(r.accountId)&&Number.isFinite(r.amount)&&r.date>=range.from&&r.date<=snap.date).map(r=>[r.id,r])).values()];
 const counted=new Set((view.rows||[]).filter(countedSpending).map(r=>r.id));
 const classify=bookedClassifier(state,ledger,bank,analysis),p=emptyBookedTotals();
 for(const r of all)applyBookedRow(p,r,classify(r,counted));
 const {income,expense,spending:bookedSpending,savings:savingsNet,savingsIn:savingsDeposited,otherCredits:otherIncome}=p;
 const otherMovement=p.financingMovement+p.internalMovement+p.gifts+p.otherReceipts,rawMovement=p.rawMovement-p.protectedMovement;
 const pending={expense:0,income:0,savingsPlan:0};
 for(const a of combined.rows||[]){
  const expected=Number.isFinite(a.expected)?Math.max(0,minor(a.expected)):0,actual=Number.isFinite(a.actual)?minor(a.actual):null;
  if(a.kind==="expense"&&actual===null)pending.expense+=expected;
  if(a.kind==="income")pending.income+=Math.max(0,expected-(actual??0));
  if(a.kind==="savings")pending.savingsPlan+=expected;
 }
 for(const r of combined.manual||[])if(!r.matched){
  const n=Math.max(0,minor(r.amount));
  if(r.kind==="expense"&&!r.confirmed)pending.expense+=n;
  if(r.kind==="income"&&!r.confirmed)pending.income+=n;
  if(r.kind==="savings")pending.savingsPlan+=n;
 }
 const opening=accountingOpening(state,archive,bank,range,snap);
 const bookedResult=accountingCore({opening:opening.amount,booked:snap.booked,available:snap.available,income,expense,savingsNet,savingsDeposited,savingsPlan:pending.savingsPlan,pendingExpense:pending.expense,pendingIncome:pending.income,bookedSpending,otherMovement});
 const result=applyPendingBank(bookedResult,pendingBankSummary(state,archive,bank,snap,range));
 if(result.movement!==rawMovement)throw Error("Accounting movement invariant");
 const coverageComplete=coversSpendingRange(archive.blocks||[],range.from,snap.date,monthAt,monthIndex,cycleDay),manualCount=all.filter(r=>r.accountingManual).length;
 const openingVerified=coverageComplete&&!manualCount&&!result.pendingBank.credits&&!result.pendingBank.debits&&!result.pendingBank.futureBooked?.count&&!result.pendingBank.ambiguous&&result.difference===0&&opening.source==="previous-bank-snapshot"&&!!opening.anchoredAt&&opening.anchoredAt!==snap.fetchedAt;
 const plan=(state.accountingPlans||[]).find(x=>x.from===range.from);
 return {...result,gifts:p.gifts,otherReceipts:p.otherReceipts,ownerConfirmedTransferMovement:p.ownerConfirmedTransferMovement,releasedCapital:p.releasedCapital,uncertainCount:p.uncertainCount,uncertainMovement:p.uncertainMovement,uncertainAbsolute:p.uncertainAbsolute,source:opening.source,from:range.from,to:snap.date,fetchedAt:snap.fetchedAt,otherIncome,coverageComplete,reservationKnown:result.bankHolds!==null,openingVerified,manualCount,importIssues:accountingIssueSummary(state,{from:range.from,to:snap.date}),originalPlan:plan?{observedAt:plan.observedAt,expectedIncome:plan.items.filter(r=>r.kind==="income").reduce((n,r)=>n+r.expected,0),expectedExpense:plan.items.filter(r=>r.kind==="expense").reduce((n,r)=>n+r.expected,0),expectedSavings:plan.items.filter(r=>r.kind==="savings").reduce((n,r)=>n+r.expected,0)}:null};
}
 return {accountingPeriod};
}
