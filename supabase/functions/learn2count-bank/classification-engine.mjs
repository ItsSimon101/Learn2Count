// Shared classification of booked bank rows. Does not read the bank or forecast.
export function createClassificationEngine({minor,financingKeys,internalKeySet,chooseSavingsAccount,accountingTransferTarget,loanRepaymentClue}){
// One booked classification policy for both Budget and History. Pending plans,
 // authorisations, and forecasts are deliberately applied outside this function.
function bookedClassifier(state,ledger,bank,analysis,scope="payments"){
 const fin=financingKeys(state),internal=internalKeySet(state),fixed=new Map(),manual=new Map();
 for(const a of state.agreements||[])for(const r of a.samples||[])if(!fin.has(r.key))fixed.set(r.key,a.method==="net"?"income":a.kind);
 for(const r of ledger.rows||[])if(r.confirmed&&r.fingerprint&&!fin.has(r.fingerprint))manual.set(r.fingerprint,r);
 const ids=new Set((bank?.accounts||[]).map(a=>a.id)),saving=chooseSavingsAccount(bank?.accounts||[],state.savingsAccountId,state.manualSavingsAccountId);
 const linked=analysis?.links||new Map();
 return (r,counted)=>{
  const n=-minor(r.amount),m=manual.get(r.id),kind=m?.fromSpending?m.kind:fixed.get(r.id)||m?.kind;
  const target=accountingTransferTarget(r,ids);
  if(scope==="payments"&&saving&&r.accountId===saving)return {bucket:"protected"};
  if(fin.has(r.id))return {bucket:"financing"};
  if(scope==="payments"&&saving&&target===saving)return {bucket:"savings",internal:true};
  if(target||!ids.size&&(internal.has(r.id)||r.transfer||r.possibleInternal))return {bucket:"internal"};
  if(r.accountingClass==="internal-transfer")return {bucket:"internal",ownerConfirmed:true};
  if(r.accountingClass==="released-savings"&&n>0)return {bucket:"savings",releasedCapital:true};
  if(r.accountingClass==="gift"&&n>0)return {bucket:"gift"};
  if(r.accountingClass==="other-receipt"&&n>0)return {bucket:"other-receipt"};
  if(r.accountingClass==="extra-income")return {bucket:"income",other:true};
  if(r.accountingClass==="spending")return {bucket:"spending"};
  if(r.sharedBoundary||kind==="income")return {bucket:"income"};
  if(kind==="savings")return {bucket:"savings"};
  if(counted?.has(r.id))return {bucket:"spending",uncertain:!r.externalExact&&(r.possibleInternal||r.transfer||internal.has(r.id))};
  if(kind==="expense")return {bucket:"expense",fixed:!m?.fromSpending&&(fixed.get(r.id)==="expense"||m?.recurring&&m.kind==="expense")};
  const link=linked.get(r.id);
  if(n>0&&((link&&!fin.has(link.original.id))||r.refund))return {bucket:"spending"};
  if(n>0)return {bucket:"other-receipt",uncertain:loanRepaymentClue(r)||!r.externalExact&&(r.possibleInternal||r.transfer||internal.has(r.id))};
  const uncertain=!r.externalExact&&(r.possibleInternal||r.transfer||internal.has(r.id));
  const category=(state.spendOverrides||{})[r.id]||(state.spendRules||{})[r.merchantId]||r.category;
  return {bucket:category==="Ikke forbrug"?"expense":"spending",other:category==="Ikke forbrug",uncertain};
 };
}
function applyBookedRow(p,r,c){
 const n=-minor(r.amount);
 p.rawMovement+=n;p.count++;
 if(c.uncertain){p.uncertainCount++;p.uncertainMovement+=n;p.uncertainAbsolute+=Math.abs(n);}
 switch(c.bucket){
 case "protected":p.protectedMovement+=n;break;
 case "financing":p.financingMovement+=n;break;
 case "internal":p.internalMovement+=n;if(c.ownerConfirmed)p.ownerConfirmedTransferMovement+=n;break;
 case "savings":p.savings-=n;p.savingsIn+=Math.max(0,-n);p.savingsOut+=Math.max(0,n);if(c.internal)p.savingsTransferMovement+=n;if(c.releasedCapital)p.releasedCapital+=n;break;
 case "gift":p.gifts+=n;break;
 case "other-receipt":p.otherReceipts+=n;break;
 case "income":p.income+=n;if(c.other)p.otherCredits+=n;break;
 case "expense":p.expense-=n;if(c.fixed)p.fixedExpense-=n;if(c.other)p.otherDebits-=n;break;
 case "spending":p.spending-=n;break;
 default:throw Error("Unknown booked classification");
 }
}
function emptyBookedTotals(){
 return {income:0,expense:0,fixedExpense:0,savings:0,savingsIn:0,savingsOut:0,savingsTransferMovement:0,ownerConfirmedTransferMovement:0,releasedCapital:0,gifts:0,otherReceipts:0,protectedMovement:0,spending:0,otherCredits:0,otherDebits:0,rawMovement:0,internalMovement:0,financingMovement:0,refundTiming:0,count:0,uncertainCount:0,uncertainMovement:0,uncertainAbsolute:0};
}
 return {bookedClassifier,applyBookedRow,emptyBookedTotals};
}
