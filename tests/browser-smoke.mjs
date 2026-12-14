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
  const historyOverflow=document.documentElement.scrollWidth>innerWidth+2;
  setPage("rawdata");
  const raw={from:"2026-11-27",to:"2026-12-29",accounts:[{name:"Konto 1",balances:{ok:true,booked:{amount:2301900,date:"2026-12-29"},available:{amount:2301900,date:"2026-12-29"}},groups:[{key:"all",ok:true,rows:[{id:"fixture",text:"Fiktivt bankkøb",amount:-40000,status:"BOOK",booking:"2026-12-03",transaction:"2026-12-03",currency:"DKK",hasReference:true,placement:{label:"Forbrug"}}]}]}]};
  $("rawContent").innerHTML=renderRawBank(raw);
  assert($("rawContent").textContent.includes("Fiktivt bankkøb"),"Raw bank module did not render");
  assert($("rawContent").textContent.includes(money(-40000)),"Raw bank amount changed");
  const rawOverflow=document.documentElement.scrollWidth>innerWidth+2;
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
 const allowed=new Set(["/history-ui.js","/raw-bank-ui.js","/shopping-core.js","/shopping-ui.js","/shopping.css","/manifest.webmanifest","/icon.svg"]);
 if(!allowed.has(path)){res.statusCode=404;return res.end();}
 try{const file=new URL(path.slice(1),root);res.setHeader("Content-Type",path.endsWith(".js")?"text/javascript; charset=utf-8":path.endsWith(".css")?"text/css; charset=utf-8":"application/octet-stream");res.end(readFileSync(file));}catch{res.statusCode=404;res.end();}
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
  console.log("PASS Chromium history/raw modules at "+width+"px "+JSON.stringify(result));
  if(width===390||width===1440){
   const shot=await send("Page.captureScreenshot",{format:"jpeg",quality:45},sessionId);
   console.log("SMOKE_IMAGE_"+width+" "+shot.data);
  }
 }
}finally{socket?.close();proc.kill();server.close();await delay(200);try{rmSync(profile,{recursive:true,force:true});}catch{}}
