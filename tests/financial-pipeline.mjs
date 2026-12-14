// Cross-view regression using actual production helpers, bank-shaped fictional records,
// independent signed integer-cent expectations and real salary-cycle dates.
import assert from "node:assert/strict";
globalThis.Deno={env:{get:()=>""},serve:()=>{}};
globalThis.fetch=()=>{throw Error("No external network in financial fixture");};
const m=await import("../supabase/functions/learn2count-bank/index.ts");
const {hash,minor,monthAt,monthIndex,cycleDay,cycleInfo,cyclePeriod,internalKeySet,financingKeys,privatePurchaseMask,clearPurchase,transferClue,loanRepaymentClue,ownerNameLabel,budgetText,spendCategories,spendProviders,sharedScope,accountingScope,autoSingleExpenseLedger,saveRawRoute,rawPlacement,refundMatches,spendView,countedSpending,accountingPeriod,calendarYearHistory,historicalCash,historicalBalanceAt,balanceSummary,chooseSavingsAccount,auditSnapshot,rawBankRow,spendRecord}=m;
const payHash="fixture-payment",saveHash="fixture-savings",privateHash="fixture-private";
const account=ah=>hash("spend-account:"+ah),pay=account(payHash),save=account(saveHash),priv=account(privateHash);
const book=(ref,date,cents,ah=payHash,more={})=>{
 const t={entry_reference:ref,booking_date:date,transaction_date:date,status:"BOOK",credit_debit_indicator:cents<0?"DBIT":"CRDT",transaction_amount:{amount:(Math.abs(cents)/100).toFixed(2),currency:"DKK"},remittance_information:["Fiktiv "+ref]};
 const raw=rawBankRow(t,ah,{},[]);
 assert.equal(raw.amount,cents);assert.equal(raw.booking,date);
 const row=spendRecord({key:raw.id,date:raw.booking,amount:raw.amount/100,accountId:account(ah),account:ah===saveHash?2:ah===privateHash?3:1,name:"Fiktiv "+ref,bankText:raw.text,externalExact:true});
 assert.equal(-minor(row.amount),cents);assert.equal(row.id,raw.id);
 return {raw,row:{...row,...more},cents,ref,ah};
};
const records=[
 book("dec-salary","2026-11-27",200023),
 book("rent","2026-12-01",-30011),
 book("purchase","2026-12-05",-50037,payHash,{category:"Dagligvarer",merchant:"Fiktiv købmand",merchantId:"fixture-shop"}),
 book("refund","2026-12-06",2019,payHash,{category:"Dagligvarer",merchant:"Fiktiv købmand",merchantId:"fixture-shop",refund:true}),
 book("gift","2026-12-08",5017),
 book("other","2026-12-09",4007),
 book("save-out","2026-12-10",-10029,payHash,{externalExact:false,transfer:true,internalExact:true,targetAccountId:save}),
 book("save-in","2026-12-10",10029,saveHash,{externalExact:false,transfer:true,internalExact:true,targetAccountId:pay}),
 book("loan","2026-12-11",100013),
 book("private","2026-12-12",-20000,privateHash),
 book("jan-salary","2026-12-30",210037),
 book("jan-purchase","2027-01-02",-12345,payHash,{category:"Dagligvarer",merchant:"Fiktiv januarbutik",merchantId:"fixture-jan-shop"}),
 book("jan-rent","2027-01-03",-30123)
];
const id=ref=>records.find(x=>x.ref===ref).row.id;
const stateAt=date=>{
 const actual=records.filter(x=>x.row.date<=date);
 const balanceFor=ah=>({amount:((ah===payHash?100000:ah===saveHash?20000:80000)+actual.filter(x=>x.ah===ah).reduce((n,x)=>n+x.cents,0))/100,date,type:"ITBD"});
 const accounts=[payHash,saveHash,privateHash].map(ah=>({id:account(ah),booked:balanceFor(ah),available:{...balanceFor(ah),type:"ITAV"},detailsKnown:true,savingsName:ah===saveHash}));
 return {spendingEnabled:true,cycle:{mode:"salary",salaryId:"salary"},manualSavingsAccountId:save,savingsDesignationHistory:[{accountId:save,from:"2026-11-27"}],excludedAccountIds:[priv],agreements:[
 {id:"salary",kind:"income",name:"Løn",active:true,method:"single",samples:records.filter(x=>["dec-salary","jan-salary"].includes(x.ref)&&x.row.date<=date).map(x=>({key:x.row.id,date:x.row.date,accountId:pay,amount:x.cents/100}))},
 {id:"rent",kind:"expense",name:"Husleje",active:true,method:"single",samples:records.filter(x=>["rent","jan-rent"].includes(x.ref)&&x.row.date<=date).map(x=>({key:x.row.id,date:x.row.date,accountId:pay,amount:-x.cents/100}))}],
 financing:{[id("loan")]:{id:id("loan"),amount:1000.13,date:"2026-12-11"}},financeSettings:{singleExpenseThreshold:800},
 lastFetch:{requestedFrom:"2026-11-01",to:date,skipped:0,unidentified:0},bankBalances:{sessionTag:"fixture",fetchedAt:"fixture-"+date,expectedCount:3,accounts},
 pendingBankSnapshot:{date,futureComplete:true,futureBooked:[],accounts:accounts.map(a=>({accountId:a.id,ok:true,invalid:0,rows:[]}))},
 accountingOpenings:[{from:"2026-11-27",scope:[pay,save].sort().join("|"),saving:save,amount:100000,source:"previous-bank-snapshot",anchoredAt:"fixture-opening"}]};
};
const archiveAt=date=>({rows:records.filter(x=>x.row.date<=date).map(x=>({...x.row})),blocks:["2026-11-01","2026-12-01","2027-01-01"].filter(month=>month<=date).map(month=>({month,requestedFrom:month,checkedThrough:date,skipped:0,unidentified:0}))});
function assign(state,archive,ref,kind,category){
 const scoped=sharedScope(state,archive,{rows:[]}),bank=balanceSummary(state,{allowed:true,tag:"fixture"},true);
 const info=cycleInfo(scoped.state,state.lastFetch.to),range=info.periods.at(-1);
 const placement=rawPlacement(state,scoped,range,bank).get(id(ref));
 assert(placement,"Rådata placement missing");
 saveRawRoute(state,{id:id(ref),kind,category},placement.options);
}
function report(state,archive,extraPlan=[]){
 const initial=sharedScope(state,archive,{rows:[]}),scope=accountingScope(initial,state);
 const info=cycleInfo(scope.state,state.lastFetch.to),range=info.periods.at(-1),bank=balanceSummary(scope.state,{allowed:true,tag:"fixture"},true);
 const ledger=autoSingleExpenseLedger(scope.state,scope.archive,scope.ledger,info,minor,monthAt,monthIndex,cyclePeriod,internalKeySet,financingKeys,privatePurchaseMask,clearPurchase,transferClue,loanRepaymentClue,ownerNameLabel,hash,budgetText);
 const analysis=refundMatches(scope.state,scope.archive.rows,ledger),view=spendView(scope.state,scope.archive.rows,ledger,range,analysis);
 const combined={month:range.month,rows:extraPlan,manual:[]};
 const current=accountingPeriod(scope.state,scope.archive,ledger,info,range,bank,combined,view,analysis);
 const calendar=calendarYearHistory(scope.state,scope.archive,ledger,state.lastFetch.to,analysis,bank,undefined,info);
 const legacy=historicalCash(scope.state,scope.archive,ledger,info,state.lastFetch.to,analysis,bank);
 const audit=auditSnapshot(scope.state,scope.archive,ledger,info,range,bank,combined,view,analysis,null,null,null,scope.archive.blocks,legacy,"2026-11-27",minor,privatePurchaseMask,financingKeys,internalKeySet,chooseSavingsAccount,spendCategories,spendProviders);
 const spending=view.rows.filter(countedSpending).reduce((n,r)=>n+minor(r.amount),0);
 return {scope,info,range,bank,ledger,analysis,current,calendar,legacy,audit,spending};
}
const dec="2026-12-29",s=stateAt(dec),a=archiveAt(dec);
assign(s,a,"gift","gift");
assign(s,a,"purchase","category","Dagligvarer");
const unchanged=JSON.stringify(a);
const x=report(s,a),y=x.calendar.years[0],month=y.months[0];
assert.equal(x.range.month,"2026-12-01");assert.equal(x.range.from,"2026-11-27");assert.equal(x.range.to,dec);
assert.equal(x.current.income,200023);assert.equal(x.current.expense,30011);
assert.equal(x.current.bookedSpending,48018);assert.equal(x.spending,48018);
assert.equal(x.current.gifts,5017);assert.equal(x.current.otherReceipts,4007);assert.equal(x.current.savingsNet,10029);
assert.equal(month.totals.income,200023);assert.equal(month.totals.expense,30011);assert.equal(month.totals.spending,48018);
assert.equal(month.totals.gifts,5017);assert.equal(month.totals.otherCredits,4007);assert.equal(month.totals.savings,10029);
assert.equal(month.totals.financingMovement,100013);
const independentlySummed=records.filter(r=>r.row.date<=dec&&r.ah!==privateHash).reduce((n,r)=>n+r.cents,0);
assert.equal(independentlySummed,231031);
assert.equal(y.bank.closing,120000+independentlySummed);assert.equal(y.bank.difference,0);
assert.equal(x.audit.transactions.reduce((n,r)=>n+r.amountCents,0),independentlySummed);
assert.equal(x.audit.transactions.filter(r=>r.amountCents===-50037&&r.classification==="spending").length,1);
assert.equal(x.audit.scope.excludedPrivateAccounts,1);
assert.equal(x.legacy.periods.find(p=>p.month==="2026-12-01").classificationDifference,0);
assert.equal(JSON.stringify(a),unchanged,"raw evidence must be immutable");
console.log("PASS raw bank amount → owner route → shared scope → Forbrug/Budget/Historik/audit parity");
// Reclassify the same raw purchase as non-consumption, then restore it. Refund policy is
// unchanged: refund eligibility follows the original purchase category.
const reclassified=structuredClone(s);
assign(reclassified,a,"purchase","nonspending");
const moved=report(reclassified,a);
assert.equal(moved.current.expense,80048);assert.equal(moved.calendar.years[0].totals.expense,80048);
assert.equal(moved.spending,-2019);assert.equal(moved.current.bookedSpending,-2019);
assert.equal(moved.calendar.years[0].totals.spending,-2019);
assert.equal(moved.calendar.years[0].bank.closing,y.bank.closing);
assert.equal(moved.audit.transactions.reduce((n,r)=>n+r.amountCents,0),independentlySummed);
assign(reclassified,a,"purchase","category","Dagligvarer");
assert.equal(report(reclassified,a).spending,48018);
assert.equal(JSON.stringify(a),unchanged);
console.log("PASS classification change and reversal preserve raw movement and count the purchase once");
// Forecast edits cannot affect booked actuals, and unmatched manual records cannot spoil
// the older closed-Budget history's recorded actuals.
const projected=report(s,a,[{kind:"income",expected:9999,actual:null},{kind:"expense",expected:400,actual:null}]);
assert.equal(projected.current.income,x.current.income);
assert.equal(projected.current.expense,x.current.expense);
assert.equal(projected.current.pendingIncome,999900);assert.equal(projected.current.pendingExpense,40000);
assert.deepEqual(projected.calendar,x.calendar);
const manualState={...s,accountingManuals:[{id:"fixture-manual",accountId:pay,date:"2026-12-15",name:"Fiktiv ikke matchet",amount:7777}]};
const manual=report(manualState,a);
assert.deepEqual(manual.calendar,x.calendar);
assert.deepEqual(manual.legacy,x.legacy);
console.log("PASS forecasts and unmatched manual entries cannot rewrite historical bank actuals");
// Actual production cycleInfo derives January from the late December salary.
const jan="2027-01-03",js=stateAt(jan),ja=archiveAt(jan);
js.accountingClasses=structuredClone(s.accountingClasses);js.rawRoutes=structuredClone(s.rawRoutes);js.spendOverrides=structuredClone(s.spendOverrides);js.autoSingleExpenseKeep=structuredClone(s.autoSingleExpenseKeep);
const j=report(js,ja),[prior,next]=j.calendar.years;
assert.equal(j.range.month,"2027-01-01");assert.equal(j.range.from,"2026-12-30");
assert.equal(prior.totals.income,200023);assert.equal(next.totals.income,210037);
assert.equal(next.totals.expense,30123);assert.equal(next.totals.spending,12345);
assert.equal(prior.bank.closing,y.bank.closing);assert.equal(next.bank.opening,prior.bank.closing);
assert.equal(next.bank.closing,prior.bank.closing+210037-30123-12345);
assert.equal(next.bank.difference,0);assert.equal(j.current.income,210037);assert.equal(j.spending,12345);
assert.equal(j.audit.transactions.reduce((n,r)=>n+r.amountCents,0),independentlySummed+210037-30123-12345);
console.log("PASS December/January rollover through actual salary-cycle and report code");
// Verify telemetry cannot include arbitrary request action, personal text or raw bank information.
const errors=[],warnings=[],oldError=console.error,oldWarn=console.warn;
try{
 console.error=v=>errors.push(v);console.warn=v=>warnings.push(v);
 m.bankHealthSignal("internal-error",m.bankOperation("budget_secret-account-id"),20,500);
 m.bankHealthSignal("slow-request","private-text-and-amount",3123,0);
 m.bankHealthSignal("private-error-payload","raw-read",3,500);
 assert.deepEqual(errors.map(JSON.parse),[{component:"learn2count-bank",event:"internal-error",operation:"budget",elapsedMs:20,status:500}]);
 assert.deepEqual(warnings.map(JSON.parse),[{component:"learn2count-bank",event:"slow-request",operation:"other",elapsedMs:3123,status:0}]);
}finally{console.error=oldError;console.warn=oldWarn;}
console.log("PASS telemetry allowlist contains no arbitrary action or error payload");
