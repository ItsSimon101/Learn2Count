// Real Chromium smoke test using only fictional data and no bank/API access.
import {readFileSync,mkdtempSync,rmSync,existsSync} from "node:fs";
import {createServer} from "node:http";
import {spawn} from "node:child_process";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import assert from "node:assert/strict";
const root=new URL("../",import.meta.url);
const fixture=String.raw`
window.__l2cSmoke={state:"loading",errors:[]};
window.addEventListener("error",e=>window.__l2cSmoke.errors.push(e.message||"script load error"));
window.addEventListener("unhandledrejection",e=>window.__l2cSmoke.errors.push(String(e.reason)));
window.supabase={createClient:()=>({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session:null},error:null})}})};
`;
const exercise=String.raw`
(async()=>{
 try{
  await new Promise(r=>setTimeout(r,50));
  const assert=(test,msg)=>{if(!test)throw Error(msg)};
  const totals={income:2801900,expense:200000,spending:300000,totalExpense:500000,savings:100000,otherReceipts:0,allowance:2601900,result:2201900,movement:2201900,difference:0,uncertainCount:0,count:4};
  const dec={year:"2026",from:"2026-11-27",to:"2026-12-29",complete:true,totals,bank:{opening:100000,closing:2301900,calculatedClosing:2301900,difference:0,closingSource:"bank-snapshot"},months:[{month:"2026-12-01",from:"2026-11-27",to:"2026-12-29",complete:true,totals,closing:2301900,closingSource:"bank-snapshot"}]};
  const jan={...dec,year:"2027",from:"2026-12-30",to:"2027-01-03",totals:{...totals,income:2100000},months:[]};
  budgetData={calendarHistory:{unit:"øre",basis:"calendar-booked-v4",years:[dec,jan]},spendingEnabled:true,bankHistory:{periods:[]}};
  $("auth").hidden=true;$("app").hidden=false;
  setPage("history");
  assert([...$("historyYear").options].map(o=>o.value).join(",")==="2027,2026","Year selector dropped December");
  $("historyYear").value="2026";$("historyYear").dispatchEvent(new Event("change",{bubbles:true}));
  assert($("yearIncome").textContent===money(2801900),"December income not from report");
  assert($("yearResult").textContent==="+"+money(2301900),"December closing not from report");
  assert($("historyPeriodLabel").textContent==="27.11.2026 – 29.12.2026","December dates wrong");
  assert(!$("historyOverview").hidden,"December report hidden");
  assert($("yearCalendarRows").querySelector("[data-calendar-month='2026-12-01']"),"Missing December row");
  assert(getComputedStyle($("yearResult")).fontWeight!=="400","shared stylesheet not loaded");
  const historyOverflow=document.documentElement.scrollWidth>innerWidth+2;
  setPage("rawdata");
  const raw={from:"2026-11-27",to:"2026-12-29",accounts:[{name:"Konto 1",balances:{ok:true,booked:{amount:2301900,date:"2026-12-29"},available:{amount:2301900,date:"2026-12-29"}},groups:[{key:"all",ok:true,rows:[{id:"fixture",text:"Fiktivt bankkøb",amount:-40000,status:"BOOK",booking:"2026-12-03",transaction:"2026-12-03",currency:"DKK",hasReference:true,placement:{label:"Forbrug"}}]}]}]};
  $("rawContent").innerHTML=renderRawBank(raw);
  assert($("rawContent").textContent.includes("Fiktivt bankkøb"),"Raw bank module did not render");
  assert($("rawContent").textContent.includes(money(-40000)),"Raw bank amount changed");
  const rawOverflow=document.documentElement.scrollWidth>innerWidth+2;

  const sandbox=document.createElement("div");
  sandbox.innerHTML='<details data-ui-key="a" open><summary>A</summary><details data-ui-key="child" open><summary>Child</summary></details></details><details data-ui-key="b"><summary>B</summary></details>';
  const before=uiDisclosureState(sandbox);
  sandbox.innerHTML='<details data-ui-key="b" open><summary>B</summary></details><details data-ui-key="a"><summary>A</summary><details data-ui-key="child"><summary>Child</summary></details>';
  uiRestoreDisclosures(sandbox,before);
  assert(sandbox.querySelector('[data-ui-key="a"]').open&&sandbox.querySelector('[data-ui-key="child"]').open&&!sandbox.querySelector('[data-ui-key="b"]').open,"Disclosure state lost");
  assert(!uiRefreshDue(true,100,0,400000,300000,false),"Idle loaded page unnecessarily refreshed");
  assert(uiRefreshDue(true,100,0,400000,300000,true),"Visible stale page not refreshed");
  assert(uiRefreshDue(true,0,0,400000,300000,false),"Invalidated page not warmed");
  assert(!uiRefreshDue(false,0,100,200,300000,true),"Failed request retry loop");
  const period={month:"2026-12-01",from:"2026-11-27",to:"2026-12-29",open:true};
  const accounting={current:340000,allowance:800000,spending:460000,booked:340000,opening:100000,income:2700000,expense:1300000,otherIncome:0,savingsNet:600000,savingsDeposited:600000,savingsReleased:0,otherMovement:0,pendingExpense:0,pendingSavings:0,bookedSpending:460000,reserved:0,calculated:340000,difference:0,openingVerified:true,coverageComplete:true,reservationKnown:true};
  const rows=[{id:"income",name:"Fiktiv løn",kind:"income",method:"single",actual:27000,expected:27000,cadence:1},{id:"bill",name:"Fiktiv husleje med langt navn",kind:"expense",method:"single",actual:13000,expected:13000,cadence:1},{id:"save",name:"Fiktiv opsparing",kind:"savings",method:"single",actual:6000,expected:6000,cadence:1}];
  budgetData={...budgetData,connected:true,month:period.month,period,cycle:{ready:true,mode:"salary",currentMonth:period.month,periods:[period]},lastSync:"2026-12-14T12:00:00Z",rows,agreements:rows.map(r=>({...r,active:true,samples:[]})),suggestions:[],history:[],projection:{income:27000,expense:13000,savings:6000},accounting};
  $("budgetMonth").value="2026-12";setPage("budget");renderBudget();
  assert($("budgetContent").querySelector(".budget-total").textContent===money(340000),"Budget display changed");
  assert(!$("budgetContent").querySelector('[data-ux-group="Afstemning"]')&&!$("budgetContent").textContent.includes("Bank synkroniseret"),"Reconciliation block returned to Budget");
  assert($("budgetContent").querySelector('[data-kind="income"]>summary>span').textContent==="Faste indtægter","Recurring income label changed");
  const balanceCard=$("budgetContent").querySelector(".balance-card");
  assert(balanceCard&&balanceCard.querySelector(".budget-total").textContent===money(340000),"Current balance missing from card");
  assert(balanceCard.querySelector(".budget-kpis .negative").textContent===money(-460000),"Spending must be shown as an outflow");
  assert($("budgetContent").querySelector('[data-kind="expense"]>summary strong').textContent===money(-1300000),"Expense group lost its sign");
  assert(!balanceCard.contains($("budgetPlanGlance")),"Spending budget nested inside current balance");
  const balanceAmount=(value)=>{
   const template=document.createElement("template");
   template.innerHTML=accountingSummary({...accounting,current:value},true);
   return template.content.querySelector(".budget-total");
  };
  assert(balanceAmount(null).textContent==="—"&&balanceAmount(0).textContent===money(0),"Unknown balance conflated with zero");
  assert(balanceAmount(-12345).textContent===money(-12345)&&balanceAmount(-12345).classList.contains("negative"),"Negative balance or decimal currency display changed");
  const oneOff=()=>$("budgetContent").querySelector('[data-ux-group="Engangsposter"]');
  assert(!oneOff(),"Empty one-off group shown");
  budgetData.namedIncome=[{name:"Fiktiv gavepost",amount:25000}];
  budgetData.manual=[{kind:"expense",name:"Fiktivt køb",amount:90}];
  renderBudget();
  assert(oneOff()&&!oneOff().open&&oneOff().querySelectorAll(":scope > section").length===2,"Missing shared disclosure");
  oneOff().open=true;renderBudget();
  assert(oneOff().open&&oneOff().textContent.includes(money(25000))&&oneOff().textContent.includes(money(9000)),"Separate one-off totals or disclosure state lost");
  const bill=$("budgetContent").querySelector('[data-ui-key="agreement:bill"]');
  assert(bill,"Budget payment row unavailable");bill.parentElement.open=true;bill.open=true;renderBudget();
  assert($("budgetContent").querySelector('[data-ui-key="agreement:bill"]').open,"Open payment details lost on refresh");
  const budgetOverflow=document.documentElement.scrollWidth>innerWidth+2;
  const spendingRows=[{id:"food",merchant:"Fiktiv købmand med meget langt navn",merchantId:"food",description:"Fiktivt køb",date:"2026-12-10",amount:4600,category:"Dagligvarer",excluded:false,alreadyBudgeted:false}];
  spendData={enabled:true,connected:true,from:period.from,to:period.to,period,cycle:budgetData.cycle,allowanceProjected:false,allowance:8000,rows:spendingRows,categories:["Dagligvarer"],coverage:[{month:"2026-11-01",from:"2026-11-01",to:"2026-11-30"},{month:"2026-12-01",from:"2026-12-01",to:"2026-12-29"}]};
  setPage("spending");renderSpending();
  const selectedPeriod=spendData;
  spendData={...selectedPeriod,to:spendToday(),accounting,allowanceProjected:true};renderSpending();
  assert(document.querySelector(".spend-headline").textContent===money(accounting.spending),"Current spending must use Budget accounting");
  assert(document.querySelector(".spend-available").textContent===money(accounting.current),"Current disposable balance mismatch");
  // The spending plan is independent of the household balance and list filters.
  const planOwner={id:"spend-test"};
  user=planOwner;
  const spendingPlan={basis:{current:period.month},settings:{spending:600000,entries:[{kind:"spending",month:period.month,amount:700000}]}};
  uxGlance={uid:user.id,data:spendingPlan};
  const purchase=(id,merchant,category,amount,extra={})=>({...spendingRows[0],id,merchant,merchantId:id,category,amount,...extra});
  const sample=[purchase("market","Købmand","Dagligvarer",4000),purchase("ride","Tog","Transport",600),
   purchase("skip","Overførsel","Ikke forbrug",8800,{excluded:true})];
  spendData={...spendData,rows:sample,categories:["Dagligvarer","Transport","Ikke forbrug"],coverageComplete:true,
   coverage:selectedPeriod.coverage.map(x=>({...x,checkedThrough:x.to}))};
  renderSpending();
  const amount=()=>document.querySelector("#spendContent .budget-total").textContent;
  assert(amount()===money(240000)&&document.querySelector(".spend-available").textContent===money(340000),"Spending target confused with disposable cash");
  assert(document.querySelector("#spendContent [role=progressbar]").getAttribute("aria-valuenow")==="66","Wrong spending budget progress");
  const mode=k=>$("spendContent").querySelector('[data-spend-view="'+k+'"]');
  assert(document.documentElement.scrollWidth<=innerWidth+2,"Active spending card overflow");
  const layout=$("spendContent").querySelector(".spend-layout");
  assert(layout.querySelector(":scope > .spend-ledger")&&
   (innerWidth<=760||layout.querySelector(".spend-ledger").offsetLeft>layout.querySelector(".spend-overview").offsetLeft),"Purchase list detached from summary");
  mode("merchant").click();
  assert(mode("merchant").getAttribute("aria-pressed")==="true"&&$("spendList").querySelector("summary").textContent.includes("Købmand"),"Merchant view unavailable");
  mode("transaction").click();
  assert($("spendList").querySelectorAll(".spend-transaction").length===2,"Excluded row counted");
  $("spendSearch").value="Tog";$("spendSearch").dispatchEvent(new Event("input",{bubbles:true}));
  assert(amount()===money(240000)&&$("spendList").querySelector(".ux-subtotal").textContent.includes(money(-60000)),"Search changed the period or omitted matching subtotal");
  $("spendList").querySelector("[data-spend-clear]").click();
  assert(mode("transaction").getAttribute("aria-pressed")==="true"&&document.activeElement===$("spendSearch"),"Filter reset changed view or lost focus");
  mode("category").click();
  spendData.rows=[purchase("secret","Private shop","Shopping",45,{privateMask:1}),purchase("refund","Retur","Transport",-39.95,{attributedRefund:true})];
  renderSpendList();
  assert(!$("spendList").textContent.includes("Private shop")&&$("spendList").textContent.includes("••• kr.")&&$("spendList").querySelector("summary .positive").textContent.includes(money(3995)),"Masked spending or refund sign broken");
  spendData.accounting={...accounting,spending:715050};renderSpending();
  assert(amount()===money(15050)&&$("spendContent").textContent.includes("Over budget"),"Over-budget amount incorrect");
  uxGlance={uid:user.id,data:{...spendingPlan,basis:{current:"2027-01-01"}}};refreshSpendCard();
  assert(amount()===money(715050),"Plan crossed budget months");
  uxGlance={uid:"different",data:spendingPlan};renderSpending();
  assert(amount()===money(715050),"Plan crossed user scope");
  uxGlance={uid:user.id,data:spendingPlan};
  spendData.accounting={...accounting,spending:null};renderSpending();
  assert(amount()==="—","Missing spending shown as zero");
  const originalBankCall=bankCall,originalSchedule=warmSchedule;
  warmSchedule=()=>{};spendData=null;
  bankCall=async()=>{throw Error("Fiktiv netværksfejl")};
  const failed=spendRequest();
  assert($("spendContent").textContent.includes("Henter forbrug"),"Loading state omitted");
  await failed;
  assert($("spendStatus").classList.contains("error")&&$("spendContent").querySelector("[data-spend-retry]"),"Retry missing after failed read");
  bankCall=async()=>selectedPeriod;await spendRequest();
  assert(!$("spendStatus").classList.contains("error"),"Retry failed");
  bankCall=async()=>{throw Error("Fiktiv netværksfejl")};await spendRequest();
  assert(amount()===money(460000)&&$("spendStatus").textContent.includes("sidst hentede"),"Refresh erased the last usable period");
  bankCall=originalBankCall;warmSchedule=originalSchedule;spendFeedback("");
  assert(amount()===money(460000)&&!$("spendContent").querySelector("[role=progressbar]"),"Current target shown on historical period");
  uxGlance=null;user=null;
  $("spendPeriod").value="custom";$("spendPeriod").dispatchEvent(new Event("change",{bubbles:true}));
  assert(!$("spendFrom").hidden&&$("spendBudgetMonth").closest(".spend-period").hidden,"Custom dates mixed with salary selector");
  spendPeriod="budget";renderSpending();

  const picker=$("spendPeriod").closest("details");
  assert(!picker.open&&picker.querySelector("summary").textContent.includes("27.11.2026"),"Period must be visible before opening controls");
  picker.querySelector("summary").click();renderSpending();
  assert($("spendPeriod").closest("details").open,"Period controls lost during refresh");
  $("spendPeriod").closest("details").open=false;
  $("spendSearch").value="Ingen match";$("spendSearch").dispatchEvent(new Event("input",{bubbles:true}));
  assert($("spendList").textContent.includes("Ingen matchende posteringer"),"Empty search state missing");
  $("spendList").querySelector("[data-spend-clear]").click();
  const group=$("spendList").querySelector("details[data-spend-fold]");assert(group,"Missing spending group");group.open=true;renderSpendList();
  assert($("spendList").querySelector("details[data-spend-fold]").open,"Open spending group lost");
  assert($("spendList").textContent.includes(money(460000)),"Spending amount changed");
  const spendOverflow=document.documentElement.scrollWidth>innerWidth+2;
  const basis={current:"2026-12-01",asOf:"2026-12-14",cycleMode:"salary",balance:340000,spent:460000,pending:{income:0,expense:0,savings:0},savingsBalance:0,suggestedSpending:700000,goals:[],future:["2027-01-01","2027-02-01","2027-03-01"].map(month=>({month,items:[{id:"salary",kind:"income",name:"Fiktiv løn",amount:2700000,cadence:1},{id:"rent",kind:"expense",name:"Fiktiv husleje",amount:1300000,cadence:1}]}))};
  const settings={version:1,entries:[],spending:700000,strategy:"fixed",buffer:300000,fixed:600000,incomePreset:{},goalDates:{},goalOrder:[]};
  planData={basis,settings,accounting};planDraft=planClone(settings);setPage("planning");renderPlanning();
  assert($("planContent").querySelector(".ux-plan-quick #planSpending"),"Spending input not readily accessible");
  assert($("planContent").querySelector(".ux-plan-quick #planBuffer"),"Savings strategy not readily accessible");
  const initial=planCalculate(basis,planDraft).at(-1).savingsClosing;
  assert($("planContent").querySelector(".ux-forecast-primary>strong").textContent===planMoney(initial),"Planning figure changed");
  $("planContent").querySelector('[data-plan-section="spending"]').open=true;
  // Exercise an actual delayed request, tab navigation, failed save and successful retry.
  const realBankCall=bankCall,realWarmSchedule=warmSchedule,realPlanSchedule=planSchedule;
  user={id:"synthetic-ui-fixture"};warmSchedule=()=>{};planSchedule=()=>{};
  let resolveRead,saveCount=0;
  bankCall=(action,payload)=>{
   if(action==="budget_plan_status")return new Promise(resolve=>{resolveRead=resolve;});
   if(action==="budget_plan_save"){saveCount++;if(saveCount===1)return Promise.reject(Error("Fiktiv netværksfejl"));return Promise.resolve({basis,accounting,settings:{...payload,version:3}});}
   return Promise.reject(Error("Unexpected synthetic request: "+action));
  };
  const pendingRead=requestPlanning();
  const inp=$("planSpending");inp.focus();inp.value="8000";inp.dispatchEvent(new Event("input",{bubbles:true}));
  assert(planBusy&&planDraft.spending===800000&&document.activeElement===inp,"Planning input blocked or focus lost during read");
  const expected=planCalculate(basis,planDraft);
  assert($("planContent").querySelector(".ux-forecast-primary>strong").textContent===planMoney(expected.at(-1).savingsClosing),"Local forecast not updated");
  assert($("planContent").querySelector("button[data-plan-month]:last-child strong:last-child").textContent===planWholeMoney(expected.at(-1).savingsClosing),"Local period table not updated");
  inp.blur();setPage("history");assert(!$("history").hidden&&planBusy,"Navigation blocked during background request");setPage("planning");
  resolveRead({basis,accounting,settings:{...settings,version:2}});
  await pendingRead;
  assert(planDraft.spending===800000&&planData.settings.spending===700000&&planDirty,"Late read overwrote local draft");
  await savePlanning();
  assert(planDirty&&planDraft.spending===800000&&$("planStatus").textContent.includes("Fiktiv netværksfejl"),"Failed save discarded draft");
  await savePlanning();
  assert(!planDirty&&planData.settings.spending===800000&&saveCount===2,"Retry did not confirm exactly one save");
  sessionStorage.removeItem(planStorageKey("pending"));sessionStorage.removeItem(planStorageKey("ui"));
  user=null;bankCall=realBankCall;warmSchedule=realWarmSchedule;planSchedule=realPlanSchedule;
  clearTimeout(planTimer);planTimer=null;clearTimeout(warmTimer);warmTimer=null;
  const planOverflow=document.documentElement.scrollWidth>innerWidth+2;
  assert(!budgetOverflow&&!spendOverflow&&!planOverflow,"Financial view overflow at "+innerWidth+"px");
  window.__l2cSmoke.pages=["budget","spending","planning","history","rawdata"];
  setPage("history");
  assert($("historyYear").value==="2026","Selected history year lost on tab return");
  assert(!historyOverflow&&!rawOverflow,"Horizontal page overflow");
  assert(!window.__l2cSmoke.errors.length,window.__l2cSmoke.errors.join("; "));
  Object.assign(window.__l2cSmoke,{state:"passed",width:innerWidth,historyOverflow,rawOverflow});
 }catch(e){Object.assign(window.__l2cSmoke,{state:"failed",message:String(e.stack||e)});}
})();
`;
const html=readFileSync(new URL("index.html",root),"utf8")
 .replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js[^"]*"><\/script>/,'<script>'+fixture+'</script>')
 .replace("</body>","<script>"+exercise+"</script></body>");
assert(html.includes("window.__l2cSmoke={state"));
const server=createServer((req,res)=>{
 const path=new URL(req.url,"http://127.0.0.1").pathname;
 res.setHeader("Content-Security-Policy","default-src 'self' data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'none'; font-src 'self' data:");
 if(path==="/"){res.setHeader("Content-Type","text/html; charset=utf-8");return res.end(html);}
 const allowed=new Set(["/history-ui.js","/raw-bank-ui.js","/shopping-core.js","/shopping-ui.js","/learn2count.css","/ui-state.js","/manifest.webmanifest","/icon.svg","/balance-engraving.svg"]);
 if(!allowed.has(path)){res.statusCode=404;return res.end();}
 try{const file=new URL(path.slice(1),root);res.setHeader("Content-Type",path.endsWith(".js")?"text/javascript; charset=utf-8":path.endsWith(".css")?"text/css; charset=utf-8":path.endsWith(".svg")?"image/svg+xml":"application/octet-stream");res.end(readFileSync(file));}catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const profile=mkdtempSync(join(tmpdir(),"l2c-chrome-"));
const chrome=process.env.CHROME_BIN||["/usr/bin/google-chrome","/usr/bin/google-chrome-stable","/usr/bin/chromium"].find(existsSync);
assert(chrome,"Chrome binary not found");
const proc=spawn(chrome,["--headless=new","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--no-first-run","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{stdio:"ignore"});
let socket;
try{
 let portFile=join(profile,"DevToolsActivePort");
 for(let i=0;i<100&&!existsSync(portFile);i++)await delay(100);
 assert(existsSync(portFile),"Chrome did not start");
 const [port,path]=readFileSync(portFile,"utf8").trim().split("\n");
 socket=new WebSocket("ws://127.0.0.1:"+port+path);
 await new Promise((resolve,reject)=>{socket.addEventListener("open",resolve,{once:true});socket.addEventListener("error",reject,{once:true});});
 let seq=0;const pending=new Map();
 socket.addEventListener("message",ev=>{const m=JSON.parse(ev.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}});
 function send(method,params={},sessionId){return new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});}
 const {targetId}=await send("Target.createTarget",{url:"about:blank"});
 const {sessionId}=await send("Target.attachToTarget",{targetId,flatten:true});
 await send("Page.enable",{},sessionId);
 for(const width of [320,390,768,1440]){
  await send("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:width<600},sessionId);
  await send("Page.navigate",{url:"http://127.0.0.1:"+server.address().port+"/?width="+width},sessionId);
  let result;
  for(let i=0;i<100;i++){
   await delay(100);
   const v=await send("Runtime.evaluate",{expression:"window.__l2cSmoke",returnByValue:true},sessionId);
   result=v.result?.value;if(result?.state==="passed"||result?.state==="failed")break;
  }
  assert.equal(result?.state,"passed",JSON.stringify(result));assert.equal(result.width,width);
  console.log("PASS Chromium financial views at "+width+"px "+JSON.stringify(result));
  if(width===390||width===1440){
   for(const theme of ["dark","light"])for(const page of ["budget","spending","planning","history","rawdata"]){
    await send("Runtime.evaluate",{expression:"document.documentElement.dataset.theme="+JSON.stringify(theme)+";setPage("+JSON.stringify(page)+");window.scrollTo(0,0)",returnByValue:true},sessionId);
    await delay(80);
    const shot=await send("Page.captureScreenshot",{format:"jpeg",quality:35},sessionId);
    console.log("UI_IMAGE_"+page+"_"+theme+"_"+width+" "+shot.data);
   }
  }
 }
}finally{socket?.close();proc.kill();server.close();await delay(200);try{rmSync(profile,{recursive:true,force:true});}catch{}}
