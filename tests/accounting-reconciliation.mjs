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
 extract(backend,"historicalBalanceAt","\nfunction historicalClosing"),
 extract(backend,"historicalClosing","\nfunction historicalReporting"),
 extract(backend,"historicalReporting","\nfunction historicalCash"),
 extract(backend,"historicalCash","\nfunction carryCashBaseline"),
 extract(backend,"accountingOpening","\n// Owner-selected"),
 extract(backend,"actualPeriodAmounts","\nfunction periodSpendingHistory")
 ].join("\n");
 const getBackend=new Function("minor","cycleDay","monthIndex","monthAt","chooseSavingsAccount","periodSpendingHistory","financingKeys","internalKeySet","accountingTransferTarget","reportingAdjustments","accountingBank",historicalFns+"\nreturn {historicalBalanceAt,historicalClosing,historicalCash,accountingOpening};");
 const lib=getBackend(minor,cycleDay,monthIndex,monthAt,chooseSavingsAccount,()=>periods,()=>new Set(),()=>new Set(),()=>null,()=>[],()=>snap);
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
 const frontFns=extract(frontend,"periodBalanceResult","\nfunction historyBreakdown");
 const display=new Function("cents",frontFns+"\nreturn {periodBalanceResult,historySaldoLabel};")(minor);
 check("History does not change when user opens another Budget month",()=>{const p={...periods[1],closingBalance:{date:snap.date,free:100,estimated:false}};eq(display.periodBalanceResult(p,{accounting:{from:p.from,current:1}}),10000);eq(display.periodBalanceResult(p,{}),10000);});
 check("Closed history never substitutes a stale date",()=>{const p={...periods[0],closingBalance:{date:"2026-02-26",free:100}};eq(display.periodBalanceResult(p,{}),null);});
 check("Estimated balances and current booked balances are identified",()=>{eq(display.historySaldoLabel({...periods[0],closingBalance:{estimated:true}}),"Beregnet saldo");eq(display.historySaldoLabel(periods[1]),"Bogført nu");});
 check("Historical totals are not overwritten by selected-month accounting",()=>{eq(backend.includes("if(accounting){const p=bankHistory.periods.find"),false);});
 check("Annual total expense includes variable spending",()=>{eq(frontend.includes('money(annual.expense+annual.spending)'),true);eq(frontend.includes("Heraf forbrug"),true);});
 return tests;
}

const backend=readFileSync(new URL("../supabase/functions/learn2count-bank/index.ts",import.meta.url),"utf8");
const frontend=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const passed=runAccountingRegression(backend,frontend);
for(const name of passed)console.log("PASS "+name);
console.log(passed.length+" accounting regression checks passed");
