// Legacy budget/forecast diagnostics, not authoritative historical income or balances.
// This module explains forecasts using observed bank evidence; no API or database writes.
export function createForecastDiagnostics({coversSpendingRange,monthAt,monthIndex,cycleDay,excludedAccountIds}){
function cashInputs(state,rows,range,bank,coverage){
 if(!bank?.enabled||bank.bookedTotal==null||!bank.fetchedAt)return null;
 const fetch=state.lastFetch;
 if(!fetch||fetch.requestedFrom>range.from||fetch.to!==range.to||!coversSpendingRange(coverage,range.from,range.to,monthAt,monthIndex,cycleDay))return null;
 if(bank.accounts.some(a=>a.booked?.date!==range.to))return null;
 const ids=new Set(bank.accounts.map(a=>a.id));
 if(!ids.size||ids.size!==bank.accounts.length||bank.accounts.length!==bank.expectedCount)return null;
 const excluded=excludedAccountIds(state);
 const tx=[...new Map(rows.filter(r=>r.date>=range.from&&r.date<=range.to&&!excluded.has(r.accountId)).map(r=>[r.id,r])).values()];
 if(tx.some(r=>!ids.has(r.accountId)))return null;
 const movement=tx.reduce((n,r)=>n-Math.round(r.amount*100),0);
 return {movement,tx,complete:!fetch.skipped&&!fetch.unidentified,accounts:[...ids].sort().join("|")};
}
function cashBudget(state,rows,range,bank,coverage,combined,b,view){
 const data=cashInputs(state,rows,range,bank,coverage);
 if(!data)return {ready:false,reason:"Saldo og posteringer dækker ikke sikkert samme periode."};
 const {movement,tx,complete,accounts}=data,booked=Math.round(bank.bookedTotal*100),base=state.cashBaseline,snap=state.bankBalances;
 const opening=booked-movement;let independent=false,priorEstimateDifference=null,reason="Startsaldo er beregnet fra den aktuelle banksaldo.";
 if(complete&&base&&base.sessionTag===snap?.sessionTag&&base.accounts===accounts&&base.from===range.from&&base.through<=range.to&&base.complete){
  const current=new Map(tx.map(r=>[r.id,r]));
  const valid=Array.isArray(base.entries)&&base.entries.every(r=>{const x=current.get(r.id);return x&&x.date===r.date&&Math.round(x.amount*100)===r.amount;});
  if(valid){
   priorEstimateDifference=booked-(base.opening+movement);
   if(priorEstimateDifference!==0)reason="En tidligere beregnet startsaldo afviger. Den vises kun som kontrol, ikke som bogført saldo.";
  }else reason="Tidligere posteringer er ændret eller mangler; afstemningen er foreløbig.";
 }
 const actual=opening+movement,difference=booked-actual;
 const pending={income:0,expense:0,savings:0};
 for(const a of combined.rows||[])if(a.actual===null&&a.method!=="net"&&["income","expense","savings"].includes(a.kind))pending[a.kind]+=Math.round(a.expected*100);
 for(const r of combined.manual||[])if(!r.matched&&!r.confirmed&&["income","expense","savings"].includes(r.kind))pending[r.kind]+=Math.round(r.amount*100);
 const forecast=actual+pending.income-pending.expense-pending.savings;
 return {ready:complete,actual:actual/100,booked:booked/100,opening:opening/100,movement:movement/100,difference:independent?difference/100:null,priorEstimateDifference:priorEstimateDifference===null?null:priorEstimateDifference/100,independent,reason,pending:{income:pending.income/100,expense:pending.expense/100,savings:pending.savings/100},forecast:forecast/100,from:range.from,to:range.to};
}

function cashForecastTrace(cash,actual,reserved,deducted,pending,minor){
 if(!cash?.ready||!pending||![actual,reserved,deducted,cash.actual,cash.booked,pending.income,pending.expense,pending.savings].every(Number.isFinite))return null;
 const bankCurrent=minor(cash.booked)-reserved;
 if(bankCurrent!==actual)return null;
 const expectedCurrent=minor(cash.actual)-reserved,netPending=pending.income-pending.expense-pending.savings;
 const expectedRemaining=expectedCurrent+netPending,bankRemaining=actual+netPending;
 return {allowance:expectedRemaining+deducted,remaining:expectedRemaining,expectedCurrent,bankRemaining,independent:!!cash.independent,unexplained:cash.independent?actual-expectedCurrent:null};
}

function spendingMoneyTrace(state,ledger,rows,view,b,range,cashRange,cash,closing,reserve,minor,financingKeys,internalKeySet){
 const valid=n=>Number.isFinite(n),sum=rs=>rs.reduce((n,r)=>n+minor(r.amount),0);
 const visible=(view.rows||[]).filter(r=>!r.excluded);
 const total=sum(visible),included=sum(visible.filter(r=>r.alreadyBudgeted)),deducted=total-included;
 const budget=b&&[b.income,b.expense,b.savings].every(valid)?{income:minor(b.income),expense:minor(b.expense),savings:minor(b.savings)}:null;
 if(budget){budget.allowance=budget.income-budget.expense-budget.savings;budget.remaining=budget.allowance-deducted;}
 const actual=closing&&valid(closing.free)?minor(closing.free):cash?.ready&&reserve?.ready&&valid(cash.booked)&&valid(reserve.amount)?minor(cash.booked)-minor(reserve.amount):null;
 const result={budget,total,included,deducted,actual,asOf:closing?.date||cash?.to||null,bridge:null,pending:null};
 if(cash?.ready&&actual!==null&&valid(cash.booked)&&[cash.pending?.income,cash.pending?.expense,cash.pending?.savings].every(valid)&&result.asOf===cash.to){
  const p={income:minor(cash.pending.income),expense:minor(cash.pending.expense),savings:minor(cash.pending.savings)};
  p.afterCommitted=actual-p.expense-p.savings;p.forecast=p.afterCommitted+p.income;
  result.pending=p;
 }
 if(!budget||actual===null||!cash?.ready||cash.to!==cashRange.to||result.asOf!==cashRange.to||!valid(cash.booked)||!valid(cash.movement))return result;
 const financing=financingKeys(state),internal=internalKeySet(state),fixed=new Map(),manual=new Map();
 for(const a of state.agreements||[])for(const x of a.samples||[])fixed.set(x.key,a.kind);
 for(const r of ledger.rows||[])if(r.confirmed&&r.fingerprint)manual.set(r.fingerprint,r);
 const spending=new Set(visible.map(r=>r.id));
 const flow={income:0,expense:0,savings:0,spending:0,financing:0,internal:0,otherCredits:0,otherDebits:0};
 for(const r of new Map(rows.filter(r=>r.date>=cashRange.from&&r.date<=cashRange.to).map(r=>[r.id,r])).values()){
  if(!r.id||!valid(r.amount))return result;
  const n=-minor(r.amount),m=manual.get(r.id),kind=m?.fromSpending?m.kind:fixed.get(r.id)||m?.kind;
  if(financing.has(r.id))flow.financing+=n;
  else if(r.sharedBoundary)flow.income+=n;
  else if(internal.has(r.id)||r.transfer||r.possibleInternal)flow.internal+=n;
  else if(["income","expense","savings"].includes(kind))flow[kind]+=n;
  else if(spending.has(r.id))flow.spending+=n;
  else flow[n>0?"otherCredits":"otherDebits"]+=n;
 }
 const movement=Object.values(flow).reduce((n,v)=>n+v,0);
 if(movement!==minor(cash.movement))return result;
 const booked=minor(cash.booked),opening=booked-movement,reserved=booked-actual;
 const differences={opening,income:flow.income-budget.income,expense:flow.expense+budget.expense,savings:flow.savings+budget.savings,spending:flow.spending+deducted,financing:flow.financing,internal:flow.internal,otherCredits:flow.otherCredits,otherDebits:flow.otherDebits,reserved:-reserved};
 const delta=Object.values(differences).reduce((n,v)=>n+v,0);
 if(delta!==actual-budget.remaining)return result;
 result.bridge={opening,movement,booked,reserved,flow,differences,delta,from:cashRange.from,to:cashRange.to,openingDerived:true};
 result.adjusted=cashForecastTrace(cash,actual,reserved,deducted,result.pending,minor);
 return result;
}
 return {cashInputs,cashBudget,spendingMoneyTrace};
}
