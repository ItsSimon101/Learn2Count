import {readFileSync} from "node:fs";

function runAccountingRegression(backend,frontend){
 const tests=[];
 function check(name,fn){fn();tests.push(name);}
 function eq(actual,expected){if(!Object.is(actual,expected))throw Error("Expected "+JSON.stringify(expected)+", got "+JSON.stringify(actual));}
 function extract(src,name,next){
  const a=src.indexOf("function "+name+"("),b=src.indexOf(next,a);
  if(a<0||b<0)throw Error("Cannot locate "+name);
  return src.slice(a,b).trim();
 }
 const minor=n=>Math.round(Number(n)*100);
 const cycleDay=(date,delta)=>{const d=new Date(date+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10);};
 const monthIndex=date=>Number(date.slice(0,4))*12+Number(date.slice(5,7))-1;
 const monthAt=i=>String(Math.floor(i/12)).padStart(4,"0")+"-"+String(i%12+1).padStart(2,"0")+"-01";
 const chooseSavingsAccount=()=> "save";
 const periods=[{month:"2026-02-01",from:"2026-01-30",to:"2026-02-27",open:false,complete:true,total:10},{month:"2026-03-01",from:"2026-02-28",to:"2026-03-05",open:true,complete:true,total:20}];
 const historicalFns=[
 extract(backend,"loanRepaymentClue","\nfunction ownerNameLabel"),
 extract(backend,"historicalBalanceAt","\nfunction historicalClosing"),
 extract(backend,"historicalClosing","\nfunction historicalReporting"),
 extract(backend,"historicalReporting","\nfunction historicalCash"),
 extract(backend,"historicalCash","\nfunction carryCashBaseline"),
 extract(backend,"accountingOpening","\n// Owner-selected"),
 extract(backend,"actualPeriodAmounts","\nfunction periodSpendingHistory")
 ].join("\n");
 const getBackend=new Function("minor","cycleDay","monthIndex","monthAt","chooseSavingsAccount","periodSpendingHistory","financingKeys","internalKeySet","accountingTransferTarget","reportingAdjustments","accountingBank",historicalFns+"\nreturn {historicalBalanceAt,historicalClosing,historicalCash,accountingOpening,bookedClassifier,applyBookedRow,emptyBookedTotals};");
 const lib=getBackend(minor,cycleDay,monthIndex,monthAt,chooseSavingsAccount,()=>periods,s=>new Set(s.financing||[]),s=>new Set(s.internal||[]),(r,ids)=>ids.has(r.target)?r.target:null,()=>[],()=>snap);
 const snap={scope:"pay|save",saving:"save",date:"2026-03-05",booked:10000,fetchedAt:"fresh"};
 const bank={enabled:true,bookedTotal:120,expectedCount:2,accounts:[{id:"pay",booked:{date:snap.date,amount:100}},{id:"save",booked:{date:snap.date,amount:20}}]};
 const archive={blocks:["2026-01-01","2026-02-01","2026-03-01"].map(month=>({month,requestedFrom:month,checkedThrough:"2026-03-05",skipped:0,unidentified:0})),rows:[{id:"d1",accountId:"pay",date:"2026-02-10",amount:10},{id:"c1",accountId:"pay",date:"2026-03-01",amount:-30},{id:"d2",accountId:"pay",date:"2026-03-02",amount:20}]};
 const stale={from:"2026-02-28",scope:snap.scope,saving:snap.saving,amount:-9900,source:"previous-derived-baseline",anchoredAt:"old"};
 const state={lastFetch:{to:snap.date},accountingOpenings:[stale]};
 const range={from:"2026-02-28",to:snap.date};
 const ledger={rows:[]},info={},analysis={links:new Map()};
 check("Fresh complete archive reconstructs previous closing",()=>{const r=lib.historicalBalanceAt(state,archive,bank,"2026-02-27");eq(r.free,90);eq(r.estimated,true);eq(r.source,"reconstructed");});
 check("Stale calculated opening cannot override bank history",()=>{const r=lib.historicalCash(state,archive,ledger,info,snap.date,analysis,bank);eq(r.periods[0].closingBalance.free,90);eq(r.periods[1].openingBalance.free,90);eq(r.periods[1].closingBalance.free,100);});
 check("Budget opening uses fresh reconstruction, not stale estimate",()=>{const r=lib.accountingOpening(state,archive,bank,range,snap);eq(r.amount,9000);eq(r.source,"derived");});
 check("Aggregate bank balance must equal its component accounts",()=>{eq(lib.historicalBalanceAt(state,archive,{...bank,bookedTotal:121},snap.date),null);});
 check("Unverified coverage fails closed",()=>{const bad={...archive,blocks:archive.blocks.slice(0,2)};eq(lib.historicalBalanceAt(state,bad,bank,"2026-02-27"),null);eq(lib.accountingOpening(state,bad,bank,range,snap).amount,null);});
 check("Duplicate identical transaction counts once",()=>{const dup={...archive,rows:[...archive.rows,archive.rows[1]]};eq(lib.historicalBalanceAt(state,dup,bank,"2026-02-27").free,90);});
 check("Conflicting duplicate cannot manufacture a closing",()=>{const dup={...archive,rows:[...archive.rows,{...archive.rows[1],amount:-31}]};eq(lib.historicalBalanceAt(state,dup,bank,"2026-02-27"),null);});
 check("Independent bank anchor retains discrepancy evidence",()=>{const actual={...stale,amount:9100,source:"previous-bank-snapshot"};const r=lib.historicalCash({...state,accountingOpenings:[actual]},archive,ledger,info,snap.date,analysis,bank);eq(r.periods[0].closingBalance.free,91);eq(r.periods[0].closingBalance.estimated,false);eq(r.periods[0].closingBalance.reconciliationDifference,1);});
 check("Payment balance excludes savings account even when savings is overdrawn",()=>{const b={...bank,bookedTotal:80,accounts:[bank.accounts[0],{id:"save",booked:{date:snap.date,amount:-20}}]};eq(lib.historicalBalanceAt(state,archive,b,snap.date).free,100);});
 check("Every period booked movement reconciles to consecutive reconstructed payment balances",()=>{const r=lib.historicalCash(state,archive,ledger,info,snap.date,analysis,bank);for(const p of r.periods)eq(minor(p.closingBalance.free)-minor(p.openingBalance.free),minor(p.rawMovement));});
 check("Canonical booked classifications preserve the payment movement exactly",()=>{
  const accounts=[...bank.accounts,{id:"pay2",booked:{date:snap.date,amount:0}}];
  const scoped={...bank,accounts};
  const data={...state,financing:["loan"],agreements:[{kind:"expense",samples:[{key:"bill"}]},{kind:"income",samples:[{key:"salary"}]}]};
  const rows=[
   {id:"salary",accountId:"pay",amount:-1000,externalExact:true},
   {id:"bill",accountId:"pay",amount:200},
   {id:"purchase",accountId:"pay",amount:100},
   {id:"refund",accountId:"pay",amount:-25,refund:true},
   {id:"deposit",accountId:"pay",target:"save",amount:50},
   {id:"deposit2",accountId:"save",target:"pay",amount:-50},
   {id:"release",accountId:"pay",target:"save",amount:-10},
   {id:"release2",accountId:"save",target:"pay",amount:10},
   {id:"transfer",accountId:"pay",target:"pay2",amount:30},
   {id:"transfer2",accountId:"pay2",target:"pay",amount:-30},
   {id:"loan",accountId:"pay",amount:-500},
   {id:"unclear",accountId:"pay",amount:15,possibleInternal:true}
  ];
  const classify=lib.bookedClassifier(data,ledger,scoped,analysis),p=lib.emptyBookedTotals();
  for(const r of rows)lib.applyBookedRow(p,r,classify(r,new Set(["purchase","refund","unclear"])));
  eq(p.income,100000);eq(p.expense,20000);eq(p.spending,9000);eq(p.savings,4000);eq(p.financingMovement,50000);eq(p.internalMovement,0);eq(p.uncertainCount,1);
  eq(p.rawMovement-p.protectedMovement,p.income-p.expense-p.spending-p.savings+p.internalMovement+p.financingMovement);
 });
 check("Household income is independent of the current savings designation",()=>{
  const data={...state,financing:["loan"],agreements:[{kind:"income",samples:[{key:"salary"}]}]};
  const rows=[
   {id:"salary",accountId:"save",amount:-1000,externalExact:true},
   {id:"loan",accountId:"save",amount:-2000},
   {id:"transfer",accountId:"save",target:"pay",amount:600},
   {id:"transfer2",accountId:"pay",target:"save",amount:-600},
   {id:"purchase",accountId:"save",amount:50}
  ];
  const classify=lib.bookedClassifier(data,ledger,bank,analysis,"household"),p=lib.emptyBookedTotals();
  for(const r of rows)lib.applyBookedRow(p,r,classify(r,new Set()));
  eq(p.income,100000);eq(p.spending,5000);eq(p.financingMovement,200000);eq(p.savings,0);eq(p.internalMovement,0);eq(p.rawMovement,295000);
 });
 check("Household period reconciliation includes all scoped accounts",()=>{
  const extra={...archive,rows:[...archive.rows,{id:"saving",accountId:"save",date:"2026-03-02",amount:-5}]};
  const r=lib.historicalCash(state,extra,ledger,info,snap.date,analysis,bank);
  eq(r.periods[1].household.income,0);eq(r.periods[1].household.otherReceipts,35);eq(r.periods[1].household.rawMovement,15);eq(r.periods[1].household.classificationDifference,0);eq(r.periods[1].householdReconciliationDifference,0);
 });
 check("Unidentified loan-related receipt remains provisional until classified",()=>{
  const classify=lib.bookedClassifier(state,ledger,bank,analysis),p=lib.emptyBookedTotals();
  const r={id:"receipt",accountId:"pay",amount:-100,description:"Billån"};
  const q={id:"debit",accountId:"pay",amount:100,possibleInternal:true};
  lib.applyBookedRow(p,r,classify(r,new Set()));
  lib.applyBookedRow(p,q,classify(q,new Set()));
  eq(p.uncertainCount,2);eq(p.uncertainMovement,0);eq(p.uncertainAbsolute,20000);
  const known=lib.bookedClassifier({...state,financing:["receipt"]},ledger,bank,analysis);
  eq(known(r,new Set()).bucket,"financing");
 });
 check("Legacy cached cash balance cannot override current bank evidence",()=>{
  const text=extract(backend,"cashBudget","\nasync function seedCashBaseline");
  const calculate=new Function("cashInputs",text+"\nreturn cashBudget;")(()=>({movement:5000,tx:[],complete:true,accounts:"pay"}));
  const result=calculate({bankBalances:{sessionTag:"session"},cashBaseline:{opening:-1000,sessionTag:"session",accounts:"pay",from:"2026-01-01",through:"2026-01-10",complete:true,fetchedAt:"old",entries:[]} },[],{from:"2026-01-01",to:"2026-01-20"},{bookedTotal:100,fetchedAt:"new"},[],{rows:[],manual:[]},null,null);
  eq(result.actual,100);eq(result.opening,50);eq(result.forecast,100);eq(result.priorEstimateDifference,60);eq(result.independent,false);
 });
 check("Released savings increase cash without inflating income",()=>{
  const classify=lib.bookedClassifier(state,ledger,bank,analysis),p=lib.emptyBookedTotals();
  const r={id:"capital",accountId:"pay",amount:-2880,accountingClass:"released-savings",externalExact:true};
  lib.applyBookedRow(p,r,classify(r,new Set()));
  eq(p.income,0);eq(p.savings,-288000);eq(p.savingsOut,288000);eq(p.releasedCapital,288000);eq(p.rawMovement,288000);eq(p.uncertainCount,0);
 });
 check("Owner-confirmed internal transfer changes cash but not spending or income",()=>{
  const classify=lib.bookedClassifier(state,ledger,bank,analysis),p=lib.emptyBookedTotals();
  const r={id:"transfer",accountId:"pay",amount:100,accountingClass:"internal-transfer",externalExact:true};
  lib.applyBookedRow(p,r,classify(r,new Set(["transfer"])));
  eq(p.income,0);eq(p.spending,0);eq(p.internalMovement,-10000);eq(p.ownerConfirmedTransferMovement,-10000);eq(p.rawMovement,-10000);
  const c={...r,id:"receipt",amount:-100};lib.applyBookedRow(p,c,classify(c,new Set()));
  eq(p.rawMovement,0);eq(p.internalMovement,0);eq(p.count,2);
 });
 check("Gifts increase cash but not ordinary income",()=>{
  const classify=lib.bookedClassifier(state,ledger,bank,analysis),p=lib.emptyBookedTotals();
  const r={id:"gift",accountId:"pay",amount:-100,accountingClass:"gift",externalExact:true};
  lib.applyBookedRow(p,r,classify(r,new Set()));eq(p.income,0);eq(p.gifts,10000);eq(p.rawMovement,10000);
 });
 check("Future-booked snapshot receipts are not included twice in reconstructed openings",()=>{
  const future={...state,pendingBankSnapshot:{date:snap.date,futureComplete:true,futureBooked:[{ref:"future",accountId:"pay",booking:"2026-03-06",amount:2000}]}};
  eq(lib.accountingOpening(future,archive,bank,range,snap).amount,7000);
  eq(lib.historicalBalanceAt(future,archive,bank,snap.date).free,100);
  const incomplete={...future,pendingBankSnapshot:{...future.pendingBankSnapshot,futureComplete:false}};
  eq(lib.accountingOpening(incomplete,archive,bank,range,snap).amount,null);
 });
 check("Rådata exposes every manual non-income classification",()=>{
  const raw=extract(frontend,"rawPlacementHtml","\nasync function rawAssignClick");
  const render=new Function("safe",raw+"\nreturn rawPlacementHtml;")(x=>String(x));
  const options=[{value:"released-savings",label:"Frigivet opsparing"},{value:"gift",label:"Gave modtaget"},{value:"internal-transfer",label:"Intern overførsel"}];
  const result=render({id:"test",placement:{options}});
  for(const opt of options)eq(result.includes('value="'+opt.value+'"'),true);
 });
 check("Historical snapshot timing explains future-booked movement without changing ordinary income",()=>{
  const future={...state,pendingBankSnapshot:{date:snap.date,futureComplete:true,futureBooked:[{ref:"future",accountId:"pay",booking:"2026-03-06",amount:2000}]}};
  const h=lib.historicalCash(future,archive,ledger,info,snap.date,analysis,bank).periods.at(-1);
  eq(h.reconciliationDifference,0);eq(h.householdReconciliationDifference,0);eq(h.futurePaymentMovement,20);eq(h.income,0);eq(h.otherReceipts,30);eq(h.closingBalance.free,100);
 });
 check("Budget and Forbrug share one accounting calculation, with planning starting from the same funds",()=>{
  const core=extract(backend,"accountingCore","\nfunction accountingBank");
  const pending=extract(backend,"applyPendingBank","\nasync function collectBudget");
  const lib=new Function(core+"\n"+pending+"\nreturn {accountingCore,applyPendingBank};")();
  // Synthetic figures, including separate capital and gift receipts, all integer øre.
  const a=lib.applyPendingBank(lib.accountingCore({opening:10000,booked:28000,available:28000,income:40000,expense:20000,savingsNet:-5000,savingsDeposited:0,savingsPlan:0,pendingExpense:3000,pendingIncome:0,bookedSpending:10000,otherMovement:1000}),{credits:0,debits:0,availableCredit:0,futureBooked:{credits:3000,debits:1000,count:2,complete:true}});
  eq(a.income,40000);eq(a.current,25000);eq(a.calculated,25000);eq(a.provisionalDifference,0);
  eq(a.spending,11000);eq(a.allowance-a.spending,a.current);
  eq(backend.includes("basis.balance=accounting.current===null?null:accounting.current+accounting.pendingExpense+accounting.pendingSavings"),true);
  eq(backend.includes("basis.spent=accounting.spending"),true);
  eq(frontend.includes("accountingSummary(d.accounting,true)"),true);
  eq(frontend.includes("accountingSummary(d.accounting)"),true);
 });
 check("Unidentified and explicitly classified other receipts never become income",()=>{
  const classify=lib.bookedClassifier(state,ledger,bank,analysis),p=lib.emptyBookedTotals();
  for(const r of [{id:"random",accountId:"pay",amount:-100,externalExact:true},{id:"manual",accountId:"pay",amount:-50,accountingClass:"other-receipt"},{id:"possible",accountId:"pay",amount:-20,possibleInternal:true}])lib.applyBookedRow(p,r,classify(r,new Set()));
  eq(p.income,0);eq(p.otherReceipts,17000);eq(p.rawMovement,17000);eq(p.uncertainCount,1);
  const known={...state,agreements:[{kind:"income",samples:[{key:"salary"}]}]};
  eq(lib.bookedClassifier(known,ledger,bank,analysis)({id:"salary",accountId:"pay",amount:-1000},new Set()).bucket,"income");
 });
 check("Historical household totals include old operating accounts and keep other receipts separate",()=>{
  const text=extract(frontend,"historyReportingAmounts","\nfunction historyBreakdown");
  const report=new Function("cents",text+"\nreturn historyReportingAmounts;")(minor);
  const a=report({income:100,expense:25,spending:20,household:{income:500,expense:100,spending:50,savings:-20,releasedCapital:20,gifts:10,otherReceipts:30,internalMovement:400,financingMovement:200}});
  eq(a.income,50000);eq(a.receipts,56000);eq(a.expense+a.spending,15000);eq(a.flowNet,41000);
  eq(report({income:100,expense:25,spending:20}).income,10000);
 });
 check("Per-account reconstructed balances add up exactly",()=>{
  const b=lib.historicalBalanceAt(state,archive,bank,"2026-02-27");
  eq(b.accounts.reduce((n,a)=>n+minor(a.amount),0),minor(b.booked));
  eq(b.accounts.filter(a=>!a.isSavings).reduce((n,a)=>n+minor(a.amount),0),minor(b.free));
 });
 check("Period reconciliation uses payment movement rather than combined savings movement",()=>{
  const extra={...archive,rows:[...archive.rows,{id:"saving",accountId:"save",date:"2026-03-02",amount:-5}]};
  const r=lib.historicalCash(state,extra,ledger,info,snap.date,analysis,bank);
  eq(r.periods[1].protectedMovement,5);eq(r.periods[1].paymentMovement,10);eq(r.periods[1].reconciliationDifference,0);
 });
 check("Unverified manual booking cannot fabricate an earlier bank balance",()=>{
  const extra={...archive,rows:[...archive.rows,{id:"manual",accountId:"pay",date:"2026-03-02",amount:5,accountingManual:true}]};
  eq(lib.historicalBalanceAt(state,extra,bank,"2026-02-27"),null);
 });
 const frontFns=extract(frontend,"periodBalanceResult","\nfunction historyBreakdown");
 const display=new Function("cents",frontFns+"\nreturn {periodBalanceResult,historySaldoLabel};")(minor);
 check("History does not change when user opens another Budget month",()=>{const p={...periods[1],closingBalance:{date:snap.date,free:100,estimated:false}};eq(display.periodBalanceResult(p,{accounting:{from:p.from,current:1}}),10000);eq(display.periodBalanceResult(p,{}),10000);});
 check("Closed history never substitutes a stale date",()=>{const p={...periods[0],closingBalance:{date:"2026-02-26",free:100}};eq(display.periodBalanceResult(p,{}),null);});
 check("Estimated balances and current booked balances are identified",()=>{eq(display.historySaldoLabel({...periods[0],closingBalance:{estimated:true}}),"Beregnet saldo");eq(display.historySaldoLabel(periods[1]),"Bogført nu");});
 check("Historical totals are not overwritten by selected-month accounting",()=>{eq(backend.includes("if(accounting){const p=bankHistory.periods.find"),false);});
 const annualFns=extract(frontend,"historyAnnualTotals",'\nlet selectedResultMonth');
 const annualTotals=new Function("cents",annualFns+"\nreturn historyAnnualTotals;")(minor);
 const annualRow={bankBased:true,flowNet:3500,futureMovement:7,income:1,expense:1,spending:1,household:{income:100,expense:60,spending:30,savings:5,gifts:10,otherReceipts:20,releasedCapital:0,rawMovement:50,financingMovement:40,internalMovement:-25,uncertainCount:1}};
 check("Annual totals use all shared accounts, not the current payment scope",()=>{const a=annualTotals([annualRow]);eq(a.income,10000);eq(a.otherReceipts,3000);eq(a.receipts,13000);eq(a.totalExpense,9000);eq(a.result,3500);eq(a.otherMovement,1500);eq(a.raw,5000);eq(a.remaining,0);eq(a.future,700);eq(a.mismatch,false);eq(a.uncertain,true);});
 check("Released savings are included exactly once; aggregate cents reconcile",()=>{const a=annualTotals([annualRow,{...annualRow,flowNet:1234,futureMovement:0,household:{income:0,expense:0,spending:0,savings:-12.34,gifts:0,otherReceipts:0,releasedCapital:12.34,rawMovement:12.34,financingMovement:0,internalMovement:0}}]);eq(a.adjustedSavings,500);eq(a.receipts,14234);eq(a.result,4734);eq(a.raw,6234);eq(a.result+a.otherMovement,a.raw);eq(a.mismatch,false);});
 check("Missing household bank totals never become invented zeroes",()=>{const a=annualTotals([{...annualRow,household:{...annualRow.household,otherReceipts:undefined}}]);eq(a.receipts,null);eq(a.result,null);eq(a.otherMovement,null);eq(annualTotals([]).income,null);eq(annualTotals([{...annualRow,household:null}]).raw,null);});
 check("Annual summary exposes mismatches instead of hiding them in a residual",()=>{eq(annualTotals([{...annualRow,household:{...annualRow.household,rawMovement:49}}]).mismatch,true);eq(annualTotals([{...annualRow,flowNet:3400}]).mismatch,true);eq(frontend.includes('amount("yearBankMovement",annual.raw)'),true);eq(frontend.includes("Heraf forbrug"),true);});
 return tests;
}

const backend=readFileSync(new URL("../supabase/functions/learn2count-bank/index.ts",import.meta.url),"utf8");
const frontend=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const passed=runAccountingRegression(backend,frontend);
for(const name of passed)console.log("PASS "+name);
console.log(passed.length+" accounting regression checks passed");
