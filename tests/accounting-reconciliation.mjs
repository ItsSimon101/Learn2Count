import {readFileSync} from "node:fs";
import {createClassificationEngine} from "../supabase/functions/learn2count-bank/classification-engine.mjs";
import {createForecastDiagnostics} from "../supabase/functions/learn2count-bank/forecast-diagnostics.mjs";
import {accountingCore,createCurrentAccountingEngine} from "../supabase/functions/learn2count-bank/current-accounting-engine.mjs";
import {createHistoryEngine,recordSavingsDesignation} from "../supabase/functions/learn2count-bank/history-engine.mjs";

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
 extract(backend,"historicalCash","\n// Actual Historik report"),
 extract(backend,"accountingOpening","\n// Owner-selected"),
 extract(backend,"actualPeriodAmounts","\nfunction periodSpendingHistory")
 ].join("\n");
 const getBackend=new Function("createClassificationEngine","minor","cycleDay","monthIndex","monthAt","chooseSavingsAccount","periodSpendingHistory","financingKeys","internalKeySet","accountingTransferTarget","reportingAdjustments","accountingBank",historicalFns+"\nreturn {historicalBalanceAt,historicalClosing,historicalCash,accountingOpening,bookedClassifier,applyBookedRow,emptyBookedTotals};");
 const lib=getBackend(createClassificationEngine,minor,cycleDay,monthIndex,monthAt,chooseSavingsAccount,()=>periods,s=>new Set(s.financing||[]),s=>new Set(s.internal||[]),(r,ids)=>ids.has(r.target)?r.target:null,()=>[],()=>snap);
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
  const calculate=createForecastDiagnostics({coversSpendingRange:()=>true,monthAt,monthIndex,cycleDay,excludedAccountIds:()=>new Set()}).cashBudget;
  const result=calculate({lastFetch:{requestedFrom:"2026-01-01",to:"2026-01-20"},bankBalances:{sessionTag:"session"},cashBaseline:{opening:-1000,sessionTag:"session",accounts:"pay",from:"2026-01-01",through:"2026-01-10",complete:true,fetchedAt:"old",entries:[]} },[{id:"bank-credit",accountId:"pay",date:"2026-01-05",amount:-50}],{from:"2026-01-01",to:"2026-01-20"},{enabled:true,bookedTotal:100,fetchedAt:"new",expectedCount:1,accounts:[{id:"pay",booked:{date:"2026-01-20",amount:100}}]},[],{rows:[],manual:[]},null,null);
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
  const pending=extract(backend,"applyPendingBank","\nasync function collectBudget");
  const lib={accountingCore,applyPendingBank:new Function(pending+"\nreturn applyPendingBank;")()};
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

 // Independent calendar fixtures: all expected figures are specified in integer øre.
 const calendarSource=historicalFns+"\n"+extract(backend,"coversSpendingRange","\nasync function saveSyncedBudget")+"\n"+extract(backend,"countedSpending","\nfunction actualPeriodAmounts");
 const calendarLib=new Function("createClassificationEngine","createHistoryEngine","minor","cycleDay","monthIndex","monthAt","chooseSavingsAccount","periodSpendingHistory","financingKeys","internalKeySet","accountingTransferTarget","reportingAdjustments","accountingBank","excludedAccountIds","spendView",calendarSource+"\nreturn createHistoryEngine({minor,accountingTransferTarget,financingKeys,internalKeySet,excludedAccountIds,monthAt,monthIndex,spendView,countedSpending,bookedClassifier,emptyBookedTotals,applyBookedRow,historicalBalanceAt,cycleDay,coversSpendingRange});")(createClassificationEngine,createHistoryEngine,minor,cycleDay,monthIndex,monthAt,chooseSavingsAccount,()=>{throw Error("Annual reporting cannot depend on salary periods");},s=>new Set(s.financing||[]),s=>new Set(s.internal||[]),(r,ids)=>ids.has(r.target)?r.target:null,()=>[],()=>snap,s=>new Set(s.excludedAccountIds||[]),(s,rs)=>({rows:rs.filter(r=>r.accountingClass==="spending"||r.category==="Groceries")}));
 const tx=(id,date,amount,extra={})=>({id,date,amount,accountId:"pay",externalExact:true,...extra});
 const cr=[
  tx("salary","2026-01-03",-10000),tx("gift","2026-01-05",-500,{accountingClass:"gift"}),tx("unknown","2026-01-06",-100),
  tx("rent","2026-01-07",2000),tx("food","2026-01-08",3000,{category:"Groceries"}),
  tx("saveout","2026-01-09",1000,{target:"save"}),tx("savein","2026-01-09",-1000,{accountId:"save",target:"pay"}),
  tx("withdraw","2026-02-01",-300,{target:"save"}),tx("withdrawother","2026-02-01",300,{accountId:"save",target:"pay"}),
  tx("released","2026-02-02",-200,{accountingClass:"released-savings"}),tx("loan","2026-02-03",-20000),
  tx("private","2026-02-03",-50000,{accountId:"private"}),tx("old","2025-12-31",-321,{accountingClass:"extra-income"}),tx("future","2026-03-01",-999,{accountingClass:"extra-income"})
 ];
 const cs={savingsDesignationHistory:[{accountId:"save",from:"2026-01-01"}],agreements:[{kind:"income",samples:[{key:"salary"}]},{kind:"expense",samples:[{key:"rent"}]}],financing:["loan"],excludedAccountIds:["private"],lastFetch:{to:"2026-02-28"},pendingBankSnapshot:{date:"2026-02-28",futureComplete:true,futureBooked:[{ref:"booked-later",accountId:"pay",booking:"2026-03-01",amount:10000}]}};
 const cb={enabled:true,bookedTotal:28900,expectedCount:2,accounts:[{id:"pay",booked:{date:"2026-02-28",amount:26200}},{id:"save",booked:{date:"2026-02-28",amount:2700}}]};
 const blocks=["2025-12-01","2026-01-01","2026-02-01"].map(month=>({month,requestedFrom:month,checkedThrough:"2026-02-28",skipped:0,unidentified:0}));
 const annual=(rs=cr,bs=blocks,s=cs,b=cb,today="2026-02-28")=>calendarLib.calendarYearHistory(s,{rows:rs,blocks:bs},{rows:[]},today,{links:new Map()},b,"2025-01-01");
 const y=(report=annual())=>report.years.find(x=>x.year==="2026");
 check("YTD begins January 1 independently of salary-day cycles and excludes other years",()=>{const r=annual();eq(y(r).from,"2026-01-01");eq(y(r).to,"2026-02-28");eq(y(r).totals.income,1000000);eq(y(r).totals.count,11);eq(r.years[0].totals.income,32100);eq(r.years[0].complete,false);eq(y(r).months.length,2);});
 check("Year result = allowance minus savings minus consumption, not the bank balance",()=>{const t=y().totals;eq(t.income,1000000);eq(t.otherReceipts,110000);eq(t.expense,200000);eq(t.spending,300000);eq(t.totalExpense,500000);eq(t.allowance,910000);eq(t.savings,100000);eq(t.releasedSavings,50000);eq(t.netSavings,50000);eq(t.result,510000);eq(t.incomeLessExpenses,500000);});
 check("Gifts, unknown receipts, released savings and financing never become earned income",()=>{const t=y().totals;eq(t.gifts,50000);eq(t.otherCredits,10000);eq(t.financingMovement,2000000);eq(t.income,1000000);eq(t.movement,2580000);eq(t.internalMovement,0);eq(t.netInternalSavings,70000);eq(t.difference,0);eq(t.result+t.netInternalSavings+t.internalMovement+t.financingMovement,t.movement);});
 check("Month totals exactly aggregate to the year and both savings transfer legs cancel in raw cash",()=>{const r=y();eq(r.months[0].totals.result,460000);eq(r.months[1].totals.result,50000);for(const k of Object.keys(r.totals))eq(r.months.reduce((sum,m)=>sum+m.totals[k],0),r.totals[k]);});
 check("Future-booked snapshot movement is separate and derived opening is not independent proof",()=>{const b=y().bank;eq(b.opening,300000);eq(b.closing,2880000);eq(b.future,0);eq(b.difference,0);eq(b.independentlyVerified,false);eq(b.openingSource,"reconstructed");});
 check("Missing months and incomplete coverage are not silently replaced with zero",()=>{const r=y(annual(cr.filter(r=>r.date>="2026-02-01"),blocks.filter(b=>b.month==="2026-02-01")));eq(r.complete,false);eq(r.months[0].totals,null);eq(r.coverageFrom,"2026-02-01");eq(r.bank.opening,null);const empty=y(annual([],[]));eq(empty.totals,null);eq(empty.months[0].totals,null);const zero=y(annual([],blocks));eq(zero.months[0].totals.income,0);eq(zero.months[0].complete,true);});
 check("Partial first month and stale last month retain known figures with explicit coverage",()=>{const altered=blocks.map(b=>b.month==="2026-01-01"?{...b,requestedFrom:"2026-01-03"}:b.month==="2026-02-01"?{...b,checkedThrough:"2026-02-20"}:b);const r=y(annual(cr,altered));eq(r.complete,false);eq(r.coverageFrom,"2026-01-03");eq(r.coverageTo,"2026-02-20");eq(r.months[0].complete,false);eq(r.months[1].complete,false);eq(r.totals.income,1000000);});
 check("Duplicate identical records count once; conflicting duplicates are excluded and flagged",()=>{const dupe=cr.find(r=>r.id==="salary");eq(y(annual([...cr,dupe])).totals.income,1000000);const r=y(annual([...cr,{...dupe,amount:-10001}]));eq(r.complete,false);eq(r.totals.income,0);eq(r.months[0].complete,false);});
 check("Conflicting copies in retained raw blocks cannot disappear behind archive deduplication",()=>{const r0=cr.find(r=>r.id==="salary");const dupBlocks=blocks.map(b=>b.month==="2026-01-01"?{...b,rows:[r0]}:b.month==="2026-02-01"?{...b,rows:[{...r0,amount:-10001}]}:b);const r=y(annual(cr,dupBlocks));eq(r.complete,false);eq(r.totals.income,0);});
 check("Unbooked manual amounts and future records never enter annual actuals",()=>{const r=y(annual([...cr,tx("manual","2026-02-10",-1200,{accountingManual:true,accountingClass:"extra-income"})]));eq(r.totals.income,1000000);eq(r.complete,true);eq(r.totals.result,510000);eq(r.bank.difference,0);});
 check("Historical payments from an account now designated savings are still household expenses",()=>{const r=y(annual([...cr,tx("old-payment","2026-01-15",10.23,{accountId:"save",category:"Groceries"})]));eq(r.totals.spending,301023);eq(r.totals.result,508977);eq(r.totals.difference,0);});
 check("Refunds reduce consumption exactly once and signed cents are preserved",()=>{const r=y(annual([...cr,tx("refund","2026-02-08",-12.34,{refund:true})]));eq(r.totals.spending,298766);eq(r.totals.result,511234);eq(r.totals.movement,2581234);eq(r.totals.difference,0);});
 check("Calendar view cannot fall back to salary-cycle annual sums or substitute unknown figures",()=>{const fs=extract(frontend,"calendarReports","\nfunction yearMoney");const data=new Function(fs+"\nreturn calendarYearData;")();eq(data({bankHistory:{periods:[{month:"2026-02-01"}]}},"2026"),null);eq(data({calendarHistory:annual()},"2026").totals.result,510000);eq(frontend.includes("historyAnnualTotals("),false);eq(frontend.includes('amount("yearResult",b?.closing,true)'),true);});
 check("Calendar history is returned to the frontend and owner audit independently of Budget selection",()=>{eq(backend.includes("bankHistory,calendarHistory,budgetCashTrace"),true);eq(backend.includes("years:calendarHistory.years.filter(y=>y.from>=exportFrom&&y.to<=range.to)"),true);eq(backend.includes('if(input.scope==="current")return report;'),true);eq(frontend.includes("renderCalendarYear(report,!!budgetData)"),true);});
 check("Savings display is positive in summary and explicitly subtracted in calculation",()=>{const fn=extract(frontend,"yearSigned","\nfunction yearNegative");const signed=new Function("yearMoney",fn+"\nreturn yearSigned;")(n=>String(n));eq(signed(2400000),"+2400000");eq(signed(0),"0");eq(signed(undefined),"—");eq(frontend.includes('amount("yearSavings",t?.savings,true)'),true);eq(frontend.split('yearLine("Fratræk opsparing",yearNegative(t.savings),{savings:true})').length,3);eq(y().totals.result,510000);});

 check("Legacy savings designation is effective only from the owner's confirmed date",()=>{
  const legacy={...cs,savingsDesignationHistory:undefined,manualSavingsAccountId:"save"};
  const r=y(annual(cr,blocks,legacy)),t=r.totals;
  eq(t.savings,0);eq(t.releasedSavings,20000);eq(t.netInternalSavings,0);eq(t.otherReceipts,80000);eq(t.result,580000);eq(t.movement,2580000);eq(t.difference,0);
 });
 check("Savings roles change prospectively and do not rewrite older transfers",()=>{
  const dated={...cs,savingsDesignationHistory:[{accountId:"save",from:"2026-02-01"},{accountId:"pay",from:"2026-02-02"}]};
  const t=y(annual(cr,blocks,dated)).totals;eq(t.savings,0);eq(t.releasedSavings,50000);eq(t.netInternalSavings,-30000);eq(t.result,610000);eq(t.difference,0);
 });
 check("Same-day ambiguous duplicate credits with exact known internal debit group do not inflate receipts",()=>{
  const k=[tx("a","2026-01-15",200,{accountId:"save",target:"pay"}),tx("b","2026-01-15",200,{accountId:"save",target:"pay"}),tx("c","2026-01-15",-200,{possibleInternal:true,externalExact:false}),tx("d","2026-01-15",-200,{possibleInternal:true,externalExact:false})];
  const r=y(annual([...cr,...k],blocks,{...cs,savingsDesignationHistory:[]})).totals;eq(r.otherReceipts,80000);eq(r.internalMovement,0);eq(r.unresolvedMovement,0);eq(r.uncertainCount,0);eq(r.movement,2580000);eq(r.difference,0);
 });
 check("Unmatched transfer uncertainty is neither income nor spending and reconciles separately",()=>{
  const r=y(annual([...cr,tx("uncertain","2026-02-15",-99,{possibleInternal:true,externalExact:false}),tx("uncertain2","2026-02-16",20,{possibleInternal:true,externalExact:false})])).totals;
  eq(r.otherReceipts,110000);eq(r.spending,300000);eq(r.result,510000);eq(r.unresolvedMovement,7900);eq(r.uncertainCount,2);eq(r.movement,2587900);eq(r.difference,0);
 });
 check("An unverified same-account receipt and assumed private return are both held for review, not relabeled as proven income",()=>{
  const rows=[...cr,tx("unknown-large","2026-01-10",-29000,{externalExact:false}),tx("assumed-return","2026-01-17",29000,{sharedBoundary:true,ownerAssumedReturn:true})];
  const t=y(annual(rows)).totals;eq(t.income,1000000);eq(t.otherReceipts,110000);eq(t.result,510000);eq(t.unresolvedMovement,0);eq(t.uncertainCount,2);eq(t.uncertainAbsolute,5800000);eq(t.difference,0);
  const ambiguous=y(annual([...rows,tx("unknown-large2","2026-01-11",-29000,{externalExact:false})])).totals;eq(ambiguous.income,-1900000);eq(ambiguous.incomeReturns,2900000);eq(ambiguous.uncertainCount,0);
 });
 check("Calendar view rejects obsolete incorrect annual report and exposes unresolved movements",()=>{
  const fn=extract(frontend,"calendarReports","\nfunction yearMoney"),get=new Function(fn+"\nreturn calendarYearData;")();
  eq(get({calendarHistory:{...annual(),basis:"calendar-booked-v1"}},"2026"),null);eq(get({calendarHistory:annual()},"2026").totals.result,510000);
  eq(frontend.includes("Uafklarede bankbevægelser (netto)"),true);eq(frontend.includes("syncMobileNavViewport"),false);
 });
 check("Savings rebind preserves the first date and records a changed role prospectively",()=>{const s={manualSavingsAccountId:"save"};recordSavingsDesignation(s,"save","2026-12-13");eq(s.savingsDesignationHistory.length,1);eq(s.savingsDesignationHistory[0].from,"2026-12-07");recordSavingsDesignation(s,"next","2026-12-14");eq(s.savingsDesignationHistory[1].accountId,"next");eq(s.savingsDesignationHistory[1].from,"2026-12-14");});
 check("Mobile navigation stays fixed at bottom without overscroll-driven offsets",()=>{eq(frontend.includes("html,body{overscroll-behavior-y:none}#app>.nav{position:fixed;top:auto;bottom:0"),true);eq(frontend.includes("nav-viewport-offset"),false);eq(frontend.includes("queueMobileNavViewport"),false);eq(frontend.includes("padding-bottom:calc(88px + env(safe-area-inset-bottom,0px))"),true);});

 check("Annual headline is the observed balance, not a classified flow",()=>{
  const r=y(),b=r.bank;eq(r.totals.result,510000);eq(b.closing,2880000);eq(b.calculatedClosing,2880000);eq(b.difference,0);eq(b.asOf,"2026-02-28");eq(b.closingSource,"history-adjusted");eq(r.months.at(-1).closing,b.closing);
 });
 check("Negative annual flow and positive cash balance reconcile including future-booked money",()=>{
  const bridge=createHistoryEngine({minor}).calendarCashBridge;
  const t={result:-700000,netInternalSavings:0,internalMovement:20000,financingMovement:500000,unresolvedMovement:280000,movement:100000};
  const b=bridge(t,{booked:0,source:"reconstructed"},{booked:7000,date:"2026-12-13",source:"bank-snapshot"},600000,true);
  eq(b.closing,700000);eq(b.calculatedClosing,700000);eq(b.otherMovements,800000);eq(b.difference,0);eq(b.classifiedDifference,0);eq(b.independentlyVerified,false);
  const mismatch=bridge({...t,movement:100001},{booked:0},{booked:7000},600000,true);eq(mismatch.classifiedDifference,1);
  const missing=bridge(t,null,{booked:7000},null,false);eq(missing.closing,700000);eq(missing.calculatedClosing,null);eq(missing.difference,null);
 });
 check("Unknown future booking or incomplete coverage never fabricates a reconstructed opening",()=>{
  const r=y(annual(cr,blocks,{...cs,pendingBankSnapshot:undefined}));eq(r.bank.closing,null);eq(r.bank.opening,null);eq(r.bank.future,null);eq(r.bank.calculatedClosing,null);eq(r.months[0].closing,null);
  const partial=y(annual(cr,blocks.filter(b=>b.month!=="2026-01-01")));eq(partial.bank.closing,2880000);eq(partial.bank.opening,null);eq(partial.bank.calculatedClosing,null);
 });
 check("Stale snapshot limits current-year report to its real as-of date, excluding later transactions",()=>{
  const late=tx("late","2026-03-01",-400);const r=y(annual([...cr,late],blocks,cs,cb,"2026-03-02"));eq(r.to,"2026-02-28");eq(r.bank.asOf,"2026-02-28");eq(r.totals.income,1000000);eq(r.months.length,2);
 });
 check("Invalid bank account totals are not displayed as observed balances",()=>{
  const wrong=y(annual(cr,blocks,cs,{...cb,bookedTotal:28901}));eq(wrong.bank.closing,null);eq(wrong.bank.calculatedClosing,null);
 });
 check("Annual and monthly cash balances use the v3 report, with classified subtotal labeled separately",()=>{
  const fn=extract(frontend,"calendarReports","\nfunction yearMoney"),get=new Function(fn+"\nreturn calendarYearData;")();
  eq(get({calendarHistory:{...annual(),basis:"calendar-booked-v2"}},"2026"),null);eq(get({calendarHistory:annual()},"2026").bank.closing,2880000);
  eq(frontend.includes('metric("Saldo",m.closing,"year-month-result")'),true);eq(frontend.includes('amount("yearResult",t?.result,true)'),false);
 });

 check("Production history starts December 1 2026, retains opening money and documented bill agreements, then uses full years",()=>{
  const rows=[tx("nov","2026-11-30",-50000,{accountingClass:"extra-income"}),tx("old-bill","2026-11-29",2000),tx("dec","2026-12-01",-10000,{accountingClass:"extra-income"}),tx("dec-spend","2026-12-03",3000,{category:"Groceries"}),tx("dec-bill","2026-12-04",2000),tx("jan","2027-01-01",-100,{accountingClass:"extra-income"})];
  const bs=["2026-11-01","2026-12-01","2027-01-01"].map(month=>({month,requestedFrom:month,checkedThrough:"2027-01-04",skipped:0,unidentified:0}));
  const state={agreements:[{kind:"expense",samples:[{key:"old-bill"},{key:"dec-bill"}]}],lastFetch:{to:"2027-01-04"},pendingBankSnapshot:{date:"2027-01-04",futureComplete:true,futureBooked:[]}};
  const bank={enabled:true,bookedTotal:6100,expectedCount:1,accounts:[{id:"pay",booked:{date:"2027-01-04",amount:6100}}]};
  const before=JSON.stringify({state,rows,bs});
  const r=calendarLib.calendarYearHistory(state,{rows,blocks:bs},{rows:[]},"2027-01-04",{links:new Map()},bank);
  eq(r.years.length,2);eq(r.years[0].from,"2026-12-01");eq(r.years[0].months.length,1);eq(r.years[0].totals.income,1000000);eq(r.years[0].totals.expense,200000);eq(r.years[0].bank.opening,100000);eq(r.years[0].bank.closing,600000);eq(r.years[0].bank.difference,0);
  eq(r.years[1].from,"2027-01-01");eq(r.years[1].months.length,1);eq(r.years[1].bank.opening,600000);eq(r.years[1].bank.closing,610000);eq(r.years[1].bank.difference,0);eq(JSON.stringify({state,rows,bs}),before);
 });
 check("New Year before the next sync preserves December including incurred spending and omits January",()=>{
  const through="2026-12-30",month="2026-12-01";
  const rows=[tx("dec-pay",month,-1000,{accountingClass:"extra-income"})];
  const bs=[{month,requestedFrom:month,checkedThrough:through,skipped:0,unidentified:0}];
  const pending={ref:"food",accountId:"pay",purchaseDate:through,amount:-12345};
  const futureBill={ref:"insurance",accountId:"pay",booking:"2027-01-04",amount:-20000,purchaseDate:null};
  const state={lastFetch:{to:through},pendingBankSnapshot:{date:through,futureComplete:true,futureBooked:[futureBill],accounts:[{accountId:"pay",ok:true,rows:[pending]}]}};
  const bank={enabled:true,bookedTotal:1800,expectedCount:1,accounts:[{id:"pay",booked:{date:through,amount:1800}}]};
  const run=today=>calendarLib.calendarYearHistory(state,{rows,blocks:bs},{rows:[]},today,{links:new Map()},bank);
  const dec=run(through),jan=run("2027-01-01");
  eq(jan.years.length,1);eq(jan.years[0].to,through);eq(jan.years[0].totals.expense,0);eq(jan.years[0].totals.spending,12345);
  eq(jan.years[0].bank.opening,100000);eq(jan.years[0].bank.closing,187655);eq(jan.years[0].bank.difference,0);
  eq(JSON.stringify(jan),JSON.stringify(dec));
 });
 check("January settlement keeps a December card purchase in December and books the January bill once",()=>{
  const through="2027-01-04";
  const rows=[tx("pay","2026-12-01",-1000,{accountingClass:"extra-income"}),tx("food","2027-01-02",123.45,{category:"Groceries",purchaseDate:"2026-12-30"}),tx("bill",through,200)];
  const blocks=["2026-12-01","2027-01-01"].map(month=>({month,requestedFrom:month,checkedThrough:through,skipped:0,unidentified:0}));
  const state={lastFetch:{to:through},agreements:[{kind:"expense",samples:[{key:"bill"}]}],pendingBankSnapshot:{date:through,futureComplete:true,futureBooked:[],accounts:[{accountId:"pay",ok:true,rows:[]}]}};
  const bank={enabled:true,bookedTotal:1676.55,expectedCount:1,accounts:[{id:"pay",booked:{date:through,amount:1676.55}}]};
  const [dec,jan]=calendarLib.calendarYearHistory(state,{rows,blocks},{rows:[]},through,{links:new Map()},bank).years;
  eq(dec.totals.income,100000);eq(dec.totals.spending,12345);eq(dec.totals.expense,0);eq(dec.bank.closing,187655);
  eq(jan.bank.opening,187655);eq(jan.totals.income,0);eq(jan.totals.spending,0);eq(jan.totals.expense,20000);
  eq(jan.bank.closing,167655);eq(dec.bank.difference,0);eq(jan.bank.difference,0);
 });
 check("History year picker follows evidence, preserving zero and hiding years without bank data",()=>{
  const fn=extract(frontend,"calendarReports","\nfunction calendarYearData"),years=new Function(fn+"\nreturn documentedYears;")();
  const report={unit:"øre",basis:"calendar-booked-v4",years:[
   {year:"2026",from:"2026-12-01",totals:{count:5}}, {year:"2027",from:"2027-01-01",totals:null,bank:{closing:null}}]};
  eq(years({calendarHistory:report}).join(","),"2026");
  report.years[1].totals={count:0,income:0};eq(years({calendarHistory:report}).join(","),"2027,2026");
  eq(years({history:[{month:"2027-01-01"}]}).length,0);
 });
 check("Scheduled future debit and credit excluded; actual past purchase pending or future BOOK included once",()=>{
  const p={ref:"card-1",accountId:"pay",date:"2026-02-27",purchaseDate:"2026-02-27",booking:"2026-03-01",amount:-20000};
  const q={ref:"card-2",accountId:"pay",date:"2026-02-28",purchaseDate:"2026-02-28",booking:"2026-03-02",amount:-30000};
  const snapshot={date:"2026-02-28",futureComplete:true,futureBooked:[{ref:"bill",accountId:"pay",booking:"2026-03-01",amount:-10000},{ref:"future-income",accountId:"pay",booking:"2026-03-01",amount:40000},q],accounts:[{accountId:"pay",ok:true,invalid:0,rows:[p,q,{ref:"unknown",accountId:"pay",date:"2026-02-28",amount:-5000},{ref:"future-purchase",accountId:"pay",purchaseDate:"2026-03-01",amount:-9000}]}]};
  const r=y(annual(cr,blocks,{...cs,pendingBankSnapshot:snapshot}));eq(r.totals.pendingSpending,50000);eq(r.totals.spending,350000);eq(r.totals.income,1000000);eq(r.bank.closing,2840000);eq(r.bank.calculatedClosing,2840000);eq(r.bank.difference,0);eq(r.months.at(-1).closing,r.bank.closing);
  const onceBooked=y(annual([...cr,tx("card-1","2026-02-28",200,{category:"Groceries",purchaseDate:"2026-02-27"})],blocks,{...cs,pendingBankSnapshot:snapshot}));eq(onceBooked.totals.pendingSpending,30000);eq(onceBooked.totals.spending,350000);eq(onceBooked.bank.closing,2860000);
 });
 check("Purchase date requires real past purchase evidence, not merely booking or merchant category",()=>{
  const src=extract(backend,"historyPurchaseDate","\nfunction futureBookedEntry"),fn=new Function("cardProbeEntry","spendMerchant",src+"\nreturn historyPurchaseDate;")(()=>({refs:[]}),()=>({category:"Dagligvarer"}));
  const card={credit_debit_indicator:"DBIT",transaction_date:"2026-12-13",booking_date:"2026-12-15",remittance_information:["Kortkøb Netto"]};
  eq(fn(card,"2026-12-14"),"2026-12-13");eq(fn({...card,transaction_date:undefined},"2026-12-14"),null);eq(fn({...card,transaction_date:"2026-12-15"},"2026-12-14"),null);eq(fn({...card,remittance_information:["Netto"]},"2026-12-14"),null);eq(fn({...card,remittance_information:["Kortbetaling forsikring"]},"2026-12-14"),null);eq(fn({...card,credit_debit_indicator:"CRDT"},"2026-12-14"),null);
 });
 check("A booked card purchase stays in its purchase month and closing balance when settling next month",()=>{
  const r=y(annual([...cr,tx("month-end-card","2026-02-01",125,{category:"Groceries",purchaseDate:"2026-01-31"})]));eq(r.months[0].totals.spending,312500);eq(r.months[1].totals.spending,0);eq(r.totals.spending,312500);eq(r.bank.difference,0);
 });
 check("History rejects previous API and hides future payment bridge and active salary periods",()=>{
  const fn=extract(frontend,"calendarReports","\nfunction yearMoney"),get=new Function(fn+"\nreturn calendarYearData;")();
  eq(get({calendarHistory:{...annual(),basis:"calendar-booked-v3"}},"2026"),null);eq(frontend.includes('yearLine("Fremtidigt bogført (netto)"'),false);eq(frontend.includes('yearLine("Fremtidigt daterede bevægelser"'),false);eq(frontend.includes('h.bankBased&&!h.open&&h.from&&h.to&&h.from>=from&&h.to<=to'),true);
 });
 check("Settlement retains the verified purchase date only on exact stable reference, account and amount",()=>{
  const src=extract(backend,"historySettlementDate","\nfunction futureBookedEntry"),fn=new Function("minor",src+"\nreturn historySettlementDate;")(minor);
  const old={ref:"a",accountId:"pay",purchaseDate:"2026-06-30",amount:-12500},state={pendingBankSnapshot:{futureBooked:[],accounts:[{accountId:"pay",ok:true,invalid:0,rows:[old]}]}};
  eq(fn(state,{key:"a",date:"2026-07-01",amount:-125},"pay"),"2026-06-30");eq(fn(state,{key:"b",date:"2026-07-01",amount:-125},"pay"),null);eq(fn(state,{key:"a",date:"2026-07-01",amount:-126},"pay"),null);eq(fn(state,{key:"a",date:"2026-07-01",amount:-125},"other"),null);
 });
 check("Older bank snapshots without purchase evidence ask for a new sync rather than guessing",()=>{eq(y().pendingEvidenceComplete,false);});
 check("December cutoff removes pre-start contributions and does not lose December as later years arrive",()=>{
  const rows=[tx("dec-old","2026-12-01",-100,{accountingClass:"extra-income"}),tx("later","2029-01-01",-200,{accountingClass:"extra-income"})];
  const bs=Array.from({length:26},(_,i)=>monthAt(monthIndex("2026-12-01")+i)).map(month=>({month,requestedFrom:month,checkedThrough:"2029-01-02",skipped:0,unidentified:0}));
  const state={lastFetch:{to:"2029-01-02"},pendingBankSnapshot:{date:"2029-01-02",futureComplete:true,futureBooked:[]}};
  const bank={enabled:true,bookedTotal:300,expectedCount:1,accounts:[{id:"pay",booked:{date:"2029-01-02",amount:300}}]};
  const r=calendarLib.calendarYearHistory(state,{rows,blocks:bs},{rows:[]},"2029-01-02",{links:new Map()},bank);
  eq(r.years.length,4);eq(r.years[0].from,"2026-12-01");eq(r.years[0].totals.income,10000);eq(r.years[0].bank.closing,10000);eq(r.years.at(-1).totals.income,20000);
 });
 check("Salary-funded December starts November 27, uses actual flows, and carries its closing into January once",()=>{
  const through="2026-12-30",rows=[tx("before","2026-11-26",-9999,{accountingClass:"extra-income"}),tx("salary","2026-11-27",-20000,{accountingClass:"extra-income"}),tx("partner","2026-11-30",-6200,{accountingClass:"extra-income"}),tx("dec-spend","2026-12-03",3000,{category:"Groceries"}),tx("dec-income","2026-12-11",-1819,{accountingClass:"extra-income"}),tx("next-pay","2026-12-30",-21000,{accountingClass:"extra-income"})];
  const blocks=["2026-11-01","2026-12-01"].map(month=>({month,requestedFrom:month,checkedThrough:through,skipped:0,unidentified:0}));
  const state={lastFetch:{to:through},pendingBankSnapshot:{date:through,futureComplete:true,futureBooked:[{ref:"future-bill",accountId:"pay",booking:"2027-01-03",amount:-40000,purchaseDate:null}],accounts:[{accountId:"pay",ok:true,rows:[]}]}};
  const bank={enabled:true,bookedTotal:46619,expectedCount:1,accounts:[{id:"pay",booked:{date:through,amount:46619}}]};
  const info={mode:"salary",periods:[{month:"2026-11-01",from:"2026-10-29",to:"2026-11-26"},{month:"2026-12-01",from:"2026-11-27",to:"2026-12-29"},{month:"2027-01-01",from:"2026-12-30",to:through}]};
  const result=calendarLib.calendarYearHistory(state,{rows,blocks},{rows:[]},through,{links:new Map()},bank,"2026-12-01",info);
  const [dec,jan]=result.years;
  eq(dec.months.length,1);eq(dec.months[0].month,"2026-12-01");eq(dec.from,"2026-11-27");eq(dec.to,"2026-12-29");eq(dec.totals.income,2801900);eq(dec.totals.spending,300000);eq(dec.bank.opening,100000);eq(dec.bank.closing,2601900);eq(dec.bank.difference,0);
  eq(jan.year,"2027");eq(jan.from,"2026-12-30");eq(jan.totals.income,2100000);eq(jan.totals.expense,0);eq(jan.bank.opening,dec.bank.closing);eq(jan.bank.closing,4701900);eq(jan.bank.difference,0);
 });
 check("Salary history never guesses a calendar period when payday evidence is missing",()=>{
  const result=calendarLib.calendarYearHistory(cs,{rows:cr,blocks},{rows:[]},"2026-02-28",{links:new Map()},cb,"2026-01-01",{mode:"salary",periods:[]});eq(result.years.length,0);
 });
 check("Raw bank cash is unaffected by unmatched manual Budget entries and forecast agreements",()=>{
  const base=y();
  const proposed=y(annual([...cr,tx("planned-income","2026-02-20",-8888,{accountingManual:true,accountingClass:"extra-income"}),tx("planned-spend","2026-02-21",7777,{accountingManual:true,accountingClass:"spending"})],blocks,{...cs,agreements:[...cs.agreements,{kind:"expense",expected:9999,samples:[]}]}));
  eq(JSON.stringify(proposed),JSON.stringify(base));
 });
 check("Year selector trusts backend salary-funded December and January labels, not calendar start dates",()=>{
  const src=extract(frontend,"calendarReports","\nfunction yearMoney"),get=new Function(src+"\nreturn {documentedYears,calendarYearData};")();
  const report={calendarHistory:{unit:"øre",basis:"calendar-booked-v4",years:[
   {year:"2026",from:"2026-11-27",to:"2026-12-29",months:[{month:"2026-12-01"}],totals:{income:2801900}},
   {year:"2027",from:"2026-12-30",to:"2026-12-30",months:[{month:"2027-01-01"}],totals:{income:2100000}}]}};
  eq(get.documentedYears(report).join(","),"2027,2026");
  eq(get.calendarYearData(report,"2026").totals.income,2801900);
  eq(get.calendarYearData(report,"2027").totals.income,2100000);
 });
 check("Current Budget uses the shared booked classifier and does not treat forecast income or expenses as actual",()=>{
  const {accountingPeriod}=createCurrentAccountingEngine({accountingBank:()=>({booked:70000,available:70000,date:"2026-12-10",fetchedAt:"now"}),accountingOpening:()=>({amount:10000,source:"previous-bank-snapshot",anchoredAt:"previous"}),countedSpending:()=>true,bookedClassifier:lib.bookedClassifier,emptyBookedTotals:lib.emptyBookedTotals,applyBookedRow:lib.applyBookedRow,minor,applyPendingBank:(a,p)=>({...a,pendingBank:p,bankHolds:0}),pendingBankSummary:()=>({credits:0,debits:0,ambiguous:0}),coversSpendingRange:()=>true,monthAt,monthIndex,cycleDay,accountingIssueSummary:()=>null});
  const rows=[{id:"salary",accountId:"pay",date:"2026-12-01",amount:-1000,accountingClass:"extra-income",externalExact:true},{id:"food",accountId:"pay",date:"2026-12-03",amount:400,accountingClass:"spending",externalExact:true}];
  const result=accountingPeriod({}, {rows,blocks:[]},{rows:[]},{},{from:"2026-12-01",to:"2026-12-10"},{accounts:[{id:"pay"}]},{rows:[{kind:"income",expected:900,actual:null},{kind:"expense",expected:200,actual:null}],manual:[]},{rows:[rows[1]]});
  eq(result.income,100000);eq(result.expense,0);eq(result.bookedSpending,40000);eq(result.movement,60000);eq(result.booked,70000);eq(result.pendingIncome,90000);eq(result.pendingExpense,20000);eq(result.current,50000);eq(result.difference,0);
 });
 check("Closed Budget bankHistory ignores unmatched manual inputs just like canonical Historik",()=>{
  const base=lib.historicalCash(state,archive,ledger,info,snap.date,analysis,bank);
  const extra={...archive,rows:[...archive.rows,{id:"planned-income",accountId:"pay",date:"2026-03-02",amount:-8888,accountingManual:true,accountingClass:"extra-income"}]};
  eq(JSON.stringify(lib.historicalCash(state,extra,ledger,info,snap.date,analysis,bank)),JSON.stringify(base));
 });
 check("Removed parallel reconciliation and no-op ledger wrappers cannot be reintroduced",()=>{eq(backend.includes("budgetBalanceBridge("),false);eq(backend.includes("ledgerRefunds("),false);});
 return tests;
}

const backend=readFileSync(new URL("../supabase/functions/learn2count-bank/index.ts",import.meta.url),"utf8");
const frontend=["../index.html","../history-ui.js","../raw-bank-ui.js","../ui-state.js","../learn2count.css"].map(path=>readFileSync(new URL(path,import.meta.url),"utf8")).join("\n");
const passed=runAccountingRegression(backend,frontend);
for(const name of passed)console.log("PASS "+name);
console.log(passed.length+" accounting regression checks passed");
