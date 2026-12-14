import { createHash, randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { Buffer } from "node:buffer";
const APP = "https://learn2count-plum.vercel.app";
const BASE = "https://api.enablebanking.com";
const DB = Deno.env.get("SUPABASE_URL") || "";
const CALLBACK = "https://xytmvukjbzejqznzmnvb.supabase.co/functions/v1/learn2count-bank";
const env = (k: string) => Deno.env.get(k) || "";
const uuid = (s: unknown) => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const headers = {"Access-Control-Allow-Origin":APP,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Vary":"Origin"};
const json = (v: unknown, status=200) => new Response(JSON.stringify(v),{status,headers:{...headers,"Content-Type":"application/json"}});
const redirect = (ok: boolean) => new Response(null,{status:303,headers:{...headers,Location:APP+"/?bank="+(ok?"connected":"failed")}});
class SafeError extends Error { constructor(public status:number, public label:string){super(label);} }
function checkConfig(){
 if(!uuid(env("LEARN2COUNT_BANK_OWNER_ID")) || !uuid(env("ENABLE_BANKING_APP_ID")) || !env("ENABLE_BANKING_PRIVATE_KEY")) throw new SafeError(503,"Bankforbindelsen mangler opsætning.");
}
const pem = () => env("ENABLE_BANKING_PRIVATE_KEY").replace(/\\n/g,"\n").trim();
function derTLV(tag:number, body:Uint8Array){
 const n=body.length;const len:number[]=[];
 if(n<128)len.push(n);else{let x=n;const bytes:number[]=[];while(x){bytes.unshift(x&255);x=Math.floor(x/256);}len.push(128|bytes.length,...bytes);}
 const result=new Uint8Array(1+len.length+n);result[0]=tag;result.set(len,1);result.set(body,1+len.length);return result;
}
function joinBytes(...parts:Uint8Array[]){const result=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;for(const p of parts){result.set(p,offset);offset+=p.length;}return result;}
function parseKey(raw:string){
 let t=raw.replace(/^\uFEFF/,"").trim().replace(/\\r\\n|\\n|\\r/g,"\n");
 if(t.startsWith('"')&&t.endsWith('"')){try{const decoded=JSON.parse(t);if(typeof decoded==="string")t=decoded.trim();}catch{}}
 // Accept a complete PEM file encoded as base64, avoiding multiline paste issues.
 if(!t.includes("-----BEGIN")&&/^[A-Za-z0-9+/=\s]+$/.test(t)){
  try{const decoded=new TextDecoder().decode(Uint8Array.from(atob(t.replace(/\s/g,"")),c=>c.charCodeAt(0))).replace(/^\uFEFF/,"").trim();if(decoded.includes("-----BEGIN"))t=decoded;}catch{}
 }
 if(t.includes("-----BEGIN ENCRYPTED PRIVATE KEY-----"))throw new SafeError(503,"BANK_KEY_FORMAT: Nøglen er krypteret med adgangskode. Brug den originale PEM fra Enable Banking.");
 const match=t.match(/-----BEGIN (RSA PRIVATE KEY|PRIVATE KEY)-----([\s\S]*?)-----END \1-----/);
 if(!match)throw new SafeError(503,"BANK_KEY_FORMAT: Privat PEM-header eller slutlinje mangler. Indsæt hele nøglefilen.");
 const b64=match[2].replace(/\s/g,"");let der:Uint8Array;
 try{if(!/^[A-Za-z0-9+/]+={0,2}$/.test(b64))throw Error();der=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));}catch{throw new SafeError(503,"BANK_KEY_DATA: PEM-indholdet er ikke gyldigt Base64.");}
 if(match[1]==="RSA PRIVATE KEY"){
  // Wrap PKCS#1 in PKCS#8 PrivateKeyInfo for native WebCrypto.
  der=derTLV(0x30,joinBytes(Uint8Array.of(0x02,0x01,0x00),Uint8Array.of(0x30,0x0d,0x06,0x09,0x2a,0x86,0x48,0x86,0xf7,0x0d,0x01,0x01,0x01,0x05,0x00),derTLV(0x04,der)));
 }
 return der;
}
async function jwt(){
 const now=Math.floor(Date.now()/1000);
 const b64=(x:unknown)=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const unsigned=b64({typ:"JWT",alg:"RS256",kid:env("ENABLE_BANKING_APP_ID")})+"."+b64({iss:"enablebanking.com",aud:"api.enablebanking.com",iat:now,exp:now+120});
 const der=parseKey(pem());let privateKey:CryptoKey;
 try{privateKey=await crypto.subtle.importKey("pkcs8",der,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);}
 catch{throw new SafeError(503,"BANK_KEY_IMPORT: PEM-formatet blev fundet, men nøglen er ugyldig eller ufuldstændig.");}
 try{const sig=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",privateKey,new TextEncoder().encode(unsigned));return unsigned+"."+Buffer.from(sig).toString("base64url");}
 catch{throw new SafeError(503,"BANK_KEY_SIGN: Nøglen blev indlæst, men signering mislykkedes.");}
}
const key = () => createHash("sha256").update("learn2count-bank-session-v1\0").update(pem()).digest();
function seal(v: unknown){const iv=randomBytes(12),c=createCipheriv("aes-256-gcm",key(),iv);const payload=Buffer.concat([c.update(JSON.stringify(v),"utf8"),c.final()]);return Buffer.concat([iv,c.getAuthTag(),payload]).toString("base64url");}
function unseal(s:string){const b=Buffer.from(s,"base64url"),d=createDecipheriv("aes-256-gcm",key(),b.subarray(0,12));d.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString("utf8"));}
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
async function rpc(name:string,args:unknown){
 const k=env("SUPABASE_SERVICE_ROLE_KEY");if(!k||!DB)throw new SafeError(503,"BANK_DB: Databasekonfiguration mangler.");
 const r=await fetch(DB+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:k,Authorization:"Bearer "+k,"Content-Type":"application/json"},body:JSON.stringify(args),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw new SafeError(503,"BANK_DB: Bankforbindelsen kunne ikke gemmes ("+r.status+").");
 const t=await r.text();return t?JSON.parse(t):null;
}
async function owner(req:Request){
 const token=req.headers.get("authorization")||"";
 if(!token.startsWith("Bearer "))throw new SafeError(401,"Log ind først.");
 const r=await fetch(DB+"/auth/v1/user",{headers:{apikey:env("SUPABASE_ANON_KEY"),Authorization:token},signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw new SafeError(401,"Log ind igen.");
 const u=await r.json();if(u.id!==env("LEARN2COUNT_BANK_OWNER_ID"))throw new SafeError(403,"Bankforbindelsen er privat.");
 return u.id;
}
async function eb(path:string,method="GET",body?:unknown){
 const token=await jwt();const step=path.startsWith("/aspsps")?"BANK_LIST":path==="/auth"?"BANK_AUTH":path.includes("/transactions?")?"BANK_IMPORT":"BANK_SESSION";
 let r:Response;
 try{r=await fetch(BASE+path,{method,headers:{Authorization:"Bearer "+token,Accept:"application/json","Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(20000)});}catch{throw new SafeError(502,step+": Kunne ikke kontakte Enable Banking.");}
 if(!r.ok)throw new SafeError(r.status===429?429:502,step+": Enable Banking afviste forespørgslen ("+r.status+").");
 if(r.status===204)return null;try{const t=await r.text();return t?JSON.parse(t):null;}catch{throw new SafeError(502,step+": Ugyldigt svar fra Enable Banking.");}
}

function monthRange(m:unknown){
 if(typeof m!=="string"||!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(m))throw new SafeError(400,"Vælg en gyldig måned.");
 const end=new Date(m+"T00:00:00Z");end.setUTCMonth(end.getUTCMonth()+1);end.setUTCDate(0);
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Copenhagen",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 if(m>today)throw new SafeError(400,"Måneden er ikke begyndt.");
 return {from:m,to:end.toISOString().slice(0,10)<today?end.toISOString().slice(0,10):today};
}
function normalized(t:any,accountHash:string,account:number,from:string,to:string){
 if(t?.status!=="BOOK")return null;
 const date=t.booking_date,ref=t.entry_reference,amt=t.transaction_amount?.amount,dir=t.credit_debit_indicator;
 if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<from||date>to||typeof ref!=="string"||!ref.trim()||ref.length>2048||t.transaction_amount?.currency!=="DKK"||!["DBIT","CRDT"].includes(dir)||typeof amt!=="string"||!/^-?\d+(\.\d{1,2})?$/.test(amt))return false;
 const n=Math.abs(Number(amt));if(!Number.isFinite(n)||n<=0||n>=1e9)return false;
 const details=Array.isArray(t.remittance_information)?t.remittance_information.filter((x:any)=>typeof x==="string").join(" "):"";
 const party=dir==="DBIT"?t.creditor?.name:t.debtor?.name;
 const name=(details.trim()||(typeof party==="string"?party:"")||"Bankpostering").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,150)||"Bankpostering";
 return {key:hash(JSON.stringify([accountHash,ref])),date,amount:dir==="DBIT"?-n:n,name,account};
}
async function liveSession(u:string){
 const status=await rpc("l2c_bank_status",{p_owner:u});
 if(!status?.connected)throw new SafeError(409,"Forbind banken igen, før du importerer.");
 const encrypted=await rpc("l2c_bank_session",{p_owner:u});
 if(!encrypted)throw new SafeError(409,"Bankforbindelsen mangler.");
 const session=unseal(encrypted);
 if(!uuid(session.session_id)||!Array.isArray(session.accounts))throw new SafeError(503,"Bankforbindelsen kunne ikke læses.");
 return session;
}
async function preview(u:string,m:unknown){
 const {from,to}=monthRange(m);
 const scopeState=(await budgetRead(u)).state,excluded=excludedAccountIds(scopeState);
 const rawTargets=await rpc("l2c_bank_import_targets",{p_owner:u,p_month:from});
 const privateLedger=excluded.size?await rpc("l2c_budget_ledger",{p_owner:u}):null,omit=new Set((privateLedger?.rows||[]).filter(r=>(scopeState.excludedReceiptKeys||[]).includes(r.fingerprint)).map(r=>r.id));
 const targets=Array.isArray(rawTargets)?rawTargets.filter(r=>!omit.has(r.id)):rawTargets;
 const session=await liveSession(u);
 const info=await eb("/sessions/"+session.session_id);
 if(info?.status!=="AUTHORIZED"||info?.aspsp?.country!=="DK")throw new SafeError(409,"Banksamtykket er ikke længere aktivt.");
 const accounts=session.accounts.filter((a:any)=>uuid(a.uid));
 const accountTokens=new Map(),typesByUid=new Map(),accountIds=new Map();
 const cached=scopeState.accountMetadata?.tag===hash("balance-session:"+session.session_id)?scopeState.accountMetadata.entries||[]:[];
 for(const a of accounts){
  const meta=info.accounts_data?.find((x:any)=>x.uid===a.uid);
  const id=meta?.identification_hash?hash("spend-account:"+meta.identification_hash):null;
  const tokens=[...new Set([...internalAccountTokens(meta?.account_id),...(cached.find(x=>x.id===id)?.tokens||[])])];
  typesByUid.set(a.uid,new Set(tokens.map(k=>k.split(":")[0])));
  if(id)accountIds.set(a.uid,id);
  for(const token of tokens){if(accountTokens.has(token)&&accountTokens.get(token)!==a.uid)accountTokens.set(token,null);else accountTokens.set(token,a.uid);}
 }
 if(!accounts.length||accounts.length>12)throw new SafeError(422,"Antal konti kan ikke håndteres i denne version.");
 const candidates=new Map<string,any>(),ambiguous=new Set<string>();let skipped=0,unidentifiedAccounts=0,requestCount=0;
 for(let i=0;i<accounts.length;i++){
  const a=accounts[i];
  const meta=Array.isArray(info.accounts_data)?info.accounts_data.find((x:any)=>x.uid===a.uid):null;
  const accountHash=meta?.identification_hash;
  if(typeof accountHash!=="string"||!accountHash){unidentifiedAccounts++;continue;}
  if(excluded.has(accountIds.get(a.uid)))continue;
  let continuation:string|undefined;const pages=new Set<string>();
  do{
   if(++requestCount>32)throw new SafeError(422,"For mange bankposteringer til én hentning. Ingen er gemt.");
   const qs=new URLSearchParams({date_from:from,date_to:to,transaction_status:"BOOK"});
   if(continuation)qs.set("continuation_key",continuation);
   const result=await eb("/accounts/"+a.uid+"/transactions?"+qs.toString());
   if(!Array.isArray(result?.transactions))throw new SafeError(502,"Banken returnerede ikke en gyldig liste.");
   for(const t of result.transactions){
    const row=normalized(t,accountHash,i+1,from,to);
    if(row===null)continue;if(row===false){skipped++;continue;}
    const old=candidates.get(row.key);
    if(old&&(old.date!==row.date||old.amount!==row.amount||old.name!==row.name))ambiguous.add(row.key);
    else if(!old){
     const bankText=Array.isArray(t.remittance_information)?t.remittance_information.join(" "):row.name;
     const party=t.credit_debit_indicator==="DBIT"?t.creditor?.name:t.debtor?.name;
     const r={...row,accountId:accountIds.get(a.uid),bankText,party,transferCode:budgetText([t.bank_transaction_code?.code,t.bank_transaction_code?.sub_code,t.bank_transaction_code?.description].filter(Boolean).join(" ")),...counterpartEvidence(t,a,accounts,accountTokens,typesByUid,accountIds,internalAccountTokens)};
     candidates.set(row.key,{...r,category:spendMerchant(r).category,refund:spendRecord(r).refund});
    }
    if(candidates.size>1800)throw new SafeError(422,"For mange posteringer til én hentning. Ingen er gemt.");
   }
   continuation=typeof result.continuation_key==="string"&&result.continuation_key?result.continuation_key:undefined;
   if(continuation){if(pages.has(continuation))throw new SafeError(502,"Banken gentog en side. Ingen er gemt.");pages.add(continuation);}
  }while(continuation);
 }
 for(const k of ambiguous)candidates.delete(k);
 skipped+=ambiguous.size;
 const all=[...candidates.values()];
 const seen=new Set(await rpc("l2c_bank_import_seen",{p_owner:u,p_keys:all.map(t=>t.key)}));
 // Use all fetched entries to identify possible cross-account transfers even when one side was already reviewed.
 detectInternal(all,true);
 const rows=all.filter(t=>!seen.has(t.key)).map(t=>{
  const transfer=!!t.transfer||!!t.possibleInternal;
  return {date:t.date,amount:t.amount,name:t.name,account:t.account,transfer,token:seal({type:"import-v1",owner:u,session:session.session_id,key:t.key,accountId:accountIds.get(accounts[t.account-1]?.uid)||null,date:t.date,amount:t.amount,name:t.name,expires:Date.now()+30*60000})};
 }).sort((a,b)=>a.date.localeCompare(b.date)||a.account-b.account||a.name.localeCompare(b.name));
 return {rows,targets,skipped,unidentifiedAccounts,reviewed:seen.size};
}
async function applyImport(u:string,input:any){
 const session=await liveSession(u);
 if(typeof input.token!=="string"||input.token.length>4096)throw new SafeError(400,"Ugyldig postering.");
 let t:any;try{t=unseal(input.token);}catch{throw new SafeError(400,"Ugyldig postering.");}
 if(t.type!=="import-v1"||t.owner!==u||t.session!==session.session_id||!Number.isFinite(t.expires)||t.expires<Date.now())throw new SafeError(409,"Importoversigten er udløbet. Hent posteringerne igen.");
 const state=(await budgetRead(u)).state,excluded=excludedAccountIds(state);
 if(excluded.size&&(!t.accountId||excluded.has(t.accountId)))throw new SafeError(409,"Kontoen er ikke en del af fællesregnskabet. Hent en ny importoversigt.");
 const decision=input.decision,kind=input.kind,target=input.target;
 if(!["new","match","ignore"].includes(decision)||decision!=="ignore"&&!(t.amount>0?kind==="income":["expense","savings"].includes(kind))||decision==="match"&&!uuid(target))throw new SafeError(400,"Vælg en gyldig handling.");
 const name=typeof input.name==="string"?input.name.trim().slice(0,150):t.name;
 return await rpc("l2c_bank_import_apply",{p_owner:u,p_key:t.key,p_date:t.date,p_amount:t.amount,p_kind:decision==="ignore"?null:kind,p_name:name,p_decision:decision,p_target:decision==="match"?target:null});
}


function budgetToday(){return new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Copenhagen",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());}
function monthIndex(d:string){return Number(d.slice(0,4))*12+Number(d.slice(5,7))-1;}
function monthAt(i:number){return String(Math.floor(i/12)).padStart(4,"0")+"-"+String(i%12+1).padStart(2,"0")+"-01";}
function budgetText(x:unknown){return String(x||"").normalize("NFKC").toLowerCase().replace(/\b\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?\b/g," ").replace(/\b20\d{2}[-/]\d{2}(?:[-/]\d{2})?\b/g," ").replace(/\b(?:januar|februar|marts|april|maj|juni|juli|august|september|oktober|november|december)\b/g," ").replace(/\b\d{5,}\b/g," ").replace(/[^\p{L}\p{N}]+/gu," ").trim().replace(/\s+/g," ");}
// A named insurance direct debit can include several independent contracts.
// Keep the explicit contract reference only in its hashed identity, not its display name.
function ifAgreementRef(raw:string){
 const refs=new Set(Array.from(raw.normalize("NFKC").matchAll(/\b(?:aftale\s*(?:nr\.?|nummer)|aftalenr\.?)\s*[:.\-]?\s*(\d{5,24})(?!\d)/giu),m=>m[1]));
 return refs.size===1?[...refs][0]:null;
}
function ifInsuranceIdentity(raw:string,party:string,accountId:string){
 const words=budgetText(party+" "+raw);
 if(!/(?:^| )(?:if skadeforsikring|if skadesforsikring|if forsikring|top ?danmark)(?: |$)/u.test(words))return null;
 const ref=ifAgreementRef(raw);if(!ref)return null;
 const id=hash(JSON.stringify([accountId,"out","if-insurance-contract",ref]));
 return {id,legacyId:id,name:"If Skadeforsikring",card:false,direct:true};
}
function budgetIdentity(t:any,r:any,accountHash:string){
 const party=t.credit_debit_indicator==="DBIT"?t.creditor?.name:t.debtor?.name;
 const text=budgetText(r.name),p=budgetText(party);
 const legacyId=hash(JSON.stringify([accountHash,r.amount>0?"in":"out",p,text]));
 const raw=Array.isArray(t.remittance_information)?t.remittance_information.filter((v:any)=>typeof v==="string").join("\n"):r.name;
 const insurance=r.amount<0?ifInsuranceIdentity(raw,typeof party==="string"?party:"",hash("spend-account:"+accountHash)):null;
 if(insurance)return insurance;
 // Recognise the provider, not the changing invoice reference or amount.
 // This is a candidate only; the owner still approves the agreement and interval.
 const hiper=r.amount<0&&/(?:^|\s)hiper(?:\s|$)/.test(p+" "+text);
 if(hiper)return {id:hash(JSON.stringify([accountHash,"out","provider","hiper"])),legacyId,name:"Hiper",card:false,direct:true,knownMonthly:true};
 if(!text||text==="bankpostering"||text.length<3)return null;
 const code=budgetText([t.bank_transaction_code?.code,t.bank_transaction_code?.sub_code,t.bank_transaction_code?.description].filter(Boolean).join(" "));
 // Do not assume a recurring card merchant is a bill. Repeated grocery/restaurant purchases are also excluded.
 const card=/\b(card|kortkøb|kortbetaling|visa|mastercard|ccrd|posd|pos)\b/.test(code+" "+text);
 const direct=/\b(betalingsservice|direct debit|iddd|ddmc|ddbt|løn|salary|payroll|husleje|rent|abonnement)\b/.test(text+" "+code);
 const consumer=/\b(netto|rema 1000|rema|lidl|føtex|bilka|superbrugsen|coop|mcdonalds|burger king|wolt|just eat|takeaway|kiosk|circle k|7 eleven)\b/.test(text+" "+p);
 if(consumer)return null;
 const ident=legacyId;
 return {id:ident,name:(typeof party==="string"&&party.trim()?party.trim().slice(0,100):r.name),card,direct};
}
function cadenceFor(samples:any[],direct:boolean,card:boolean,knownMonthly=false){
 const m=samples.map(x=>monthIndex(x.date)).sort((a,b)=>a-b);
 if(new Set(m).size!==m.length)return 0;
 if(knownMonthly&&m.length===1)return 1;
 if(m.length<2)return 0;
 const gaps=m.slice(1).map((x,i)=>x-m[i]);const cadence=gaps[0];
 if(![1,3,6,12].includes(cadence)||gaps.some(g=>g!==cadence))return 0;
 const days=samples.map(x=>Number(x.date.slice(8,10)));
 const nearEnd=days.every(d=>d>=25),nearStart=days.every(d=>d<=8);
 if(!nearEnd&&!nearStart&&Math.max(...days)-Math.min(...days)>8)return 0;
 if(cadence===1&&m.length<3&&!direct&&!knownMonthly)return 0;
 if(card&&!direct&&m.length<4)return 0;
 // Even regular card payments are only suggestions, never automatically approved.
 return cadence;
}
function median(a:number[]){const s=[...a].sort((a,b)=>a-b);return s.length?Math.round((s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2*100)/100:0;}
function budgetInitial(){return {agreements:[],suggestions:[],ignored:[],lastSync:null,coverage:null,skipped:0};}
async function budgetRead(u:string){const db=await rpc("l2c_budget_get",{p_owner:u});return {revision:db.revision,auto:db.auto,state:db.state?unseal(db.state):budgetInitial()};}
async function budgetSave(u:string,d:any){if(!await rpc("l2c_budget_put",{p_owner:u,p_revision:d.revision,p_state:seal(d.state),p_auto:d.auto}))throw new SafeError(409,"Budgettet blev ændret samtidigt, eller banksamtykket er udløbet. Prøv igen.");}

function internalAccountTokens(a){
 const tokens=new Set();
 const other=a?.other||{},scheme=String(other.scheme_name||a?.scheme_name||"").toUpperCase();
 const value=other.identification||a?.identification;
 const iban=String(a?.iban||(scheme==="IBAN"?value:"")||"").replace(/\s+/g,"").toUpperCase();
 if(/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)){
  tokens.add("iban:"+hash("internal-iban:"+iban));
  // Danish IBAN contains the four-digit registration number and ten-digit account number.
  if(/^DK\d{16}$/.test(iban))tokens.add("dk:"+hash("internal-dk:"+iban.slice(4)));
 }
 const bban=String(a?.bban||(scheme==="BBAN"?value:"")||"").replace(/[\s-]/g,"");
 if(/^\d{14}$/.test(bban))tokens.add("dk:"+hash("internal-dk:"+bban));
 return [...tokens];
}
function ownerReturnTokenFromAccount(a,hash){
 const other=a?.other||{},scheme=String(other.scheme_name||a?.scheme_name||"").toUpperCase(),value=other.identification||a?.identification;
 const iban=String(a?.iban||(scheme==="IBAN"?value:"")||"").replace(/\s+/g,"").toUpperCase();
 const bban=String(a?.bban||(scheme==="BBAN"?value:"")||"").replace(/[\s-]/g,"");
 const dk=/^DK\d{16}$/.test(iban)?iban.slice(4):null,bb=/^\d{14}$/.test(bban)?bban:null;
 if(dk&&bb&&dk!==bb)return null;
 const n=dk||bb;
 return n?.startsWith("0400")?"dk:"+hash("internal-dk:"+n):null;
}

function ownerReturnTokenFromText(text,hash){
 // Only an explicit outgoing destination. No matching on name, amount, or arbitrary 0400 substrings.
 const found=new Set();
 const value=String(text||"");
 for(const m of value.matchAll(/(?:^|[\r\n])\s*til[ \t:>\-–]*(?:(?:konto(?:nr)?|reg(?:istrerings)?\.?[ \t]*nr\.?)[ \t:]+)?0400(?:[ \t-]+(?:konto(?:nr)?[ \t:]+)?(\d{7,10})|(\d{10}))(?![\d \t-]*\d)(?=$|[\s.,;])/giu)){
  const number=(m[1]||m[2]).padStart(10,"0");
  found.add("dk:"+hash("internal-dk:0400"+number));
 }
 return found.size===1?[...found][0]:null;
}

function loanRepaymentClue(r){
 const t=[r.description,r.bankText,r.name,r.merchant].filter(Boolean).join(" ").normalize("NFKC").toLowerCase();
 return /(?:^|[^\p{L}])(?:lån(?:et|eafdrag|ebetaling|eydelser?)?|laan(?:et|eafdrag|ebetaling|eydelser?)?|afdrag|låneydelse|lånebetaling|billån|forbrugslån|realkredit|loan|loan repayment|mortgage|amortisation|amortization)(?=$|[^\p{L}])/u.test(t);
}

function ownerNameLabel(r,hash,normalize){
 return hash("owner-name:"+normalize(r.merchant))==="231aac96547f60cfc885d7cc98c6465ad42336cefd36e93efe0db51c83f53a71";
}

function destinationEvidence(state,r,hash){
 const snap=state.bankBalances,metadata=state.accountMetadata,accounts=snap?.accounts||[],entries=metadata?.entries||[];
 const text=ownerReturnTokenFromText(r.description,hash),structured=r.ownerReturnDestinationToken;
 if(structured&&(!/^dk:[a-f0-9]{64}$/.test(structured)||text&&text!==structured))return {status:"conflict",explicitText:!!text,structured:!!structured};
 const token=structured||text,base={explicitText:!!text,structured:!!structured};
 if(!token)return {...base,status:"missing"};
 if(!snap?.sessionTag||metadata?.tag!==snap.sessionTag||!accounts.length||accounts.length!==snap.expectedCount||new Set(accounts.map(a=>a.id)).size!==accounts.length||!accounts.some(a=>a.id===r.accountId))return {...base,status:"incomplete"};
 const byId=new Map(entries.map(a=>[a.id,a]));
 if(!accounts.every(a=>byId.get(a.id)?.tokens?.some(t=>typeof t==="string"&&t.startsWith("dk:"))))return {...base,status:"incomplete"};
 const matches=entries.filter(a=>a.tokens?.includes(token));
 if(matches.length>1)return {...base,status:"conflict"};
 if(matches.length===1)return {...base,status:matches[0].id===r.accountId?"same_account":"connected",target:matches[0].id};
 return {...base,status:"unmatched_0400"};
}

function recoverExplicitDestinations(state,rows,hash,clearPurchase,loanRepaymentClue,privatePurchaseMask){
 // Only recover exact destination-account evidence. Never pair purchases or approved loan payments.
 const protectedKeys=new Set((state.agreements||[]).filter(a=>a.kind==="expense"||a.kind==="savings").flatMap(a=>(a.samples||[]).map(x=>x.key)));
 const financing=new Set(Object.keys(state.financing||{}));
 return rows.map(r=>{
  if(!Number.isFinite(r.amount)||r.amount<=0||r.refund||r.sharedBoundary||r.internalExact||r.targetAccountId||r.externalExact||clearPurchase(r)||loanRepaymentClue(r)||privatePurchaseMask(state,r.id)!==null||protectedKeys.has(r.id)||financing.has(r.id)||(state.spendOverrides||{})[r.id]||(state.spendRules||{})[r.merchantId])return r;
  const e=destinationEvidence(state,r,hash);
  if(e.status!=="connected"||r.pairedAccountId&&r.pairedAccountId!==e.target)return r;
  return {...r,internalExact:true,externalExact:false,targetAccountId:e.target,transfer:true,possibleInternal:false,recoveredDestination:true};
 });
}

function ownerReturnAssumption(state,r,hash,clearPurchase,privatePurchaseMask){
 if(!r||!Number.isFinite(r.amount)||r.amount<=0||r.refund||r.sharedBoundary||r.internalExact||r.targetAccountId||r.pairedAccountId||r.transfer||r.possibleInternal||clearPurchase(r)||loanRepaymentClue(r)||privatePurchaseMask(state,r.id)!==null)return false;
 const snapshot=state.bankBalances,metadata=state.accountMetadata,accounts=snapshot?.accounts||[],entries=metadata?.entries||[];
 if(!snapshot?.sessionTag||metadata?.tag!==snapshot.sessionTag||!accounts.length||accounts.length!==snapshot.expectedCount||new Set(accounts.map(a=>a.id)).size!==accounts.length||!accounts.some(a=>a.id===r.accountId))return false;
 const byId=new Map(entries.map(a=>[a.id,a]));
 if(!accounts.every(a=>byId.get(a.id)?.tokens?.some(t=>typeof t==="string"&&t.startsWith("dk:"))))return false;
 const text=ownerReturnTokenFromText(r.description,hash),structured=r.ownerReturnDestinationToken;
 if(structured&&(!/^dk:[a-f0-9]{64}$/.test(structured)||text&&text!==structured))return false;
 const token=structured||text;
 if(!token)return false;
 // Compare against ALL connected accounts, including excluded private accounts.
 return !entries.some(a=>a.tokens?.includes(token));
}

function counterpartEvidence(t,a,accounts,accountTokens,typesByUid,accountIds,internalAccountTokens){
 const cp=t.credit_debit_indicator==="DBIT"?t.creditor_account:t.debtor_account;
 const tokens=internalAccountTokens(cp);
 const matched=new Set(tokens.map(k=>accountTokens.get(k)).filter(Boolean));
 const collision=tokens.some(k=>accountTokens.has(k)&&!accountTokens.get(k));
 const uid=matched.size===1&&!collision?[...matched][0]:null;
 const internalExact=!!uid&&uid!==a.uid&&!!accountIds.get(uid);
 const allIdentified=accounts.every(z=>tokens.some(k=>typesByUid.get(z.uid)?.has(k.split(":")[0])));
 return {internalExact,externalExact:!!tokens.length&&allIdentified&&!tokens.some(k=>accountTokens.has(k)),targetAccountId:internalExact?accountIds.get(uid):null};
}
function transferClue(r){
 return /\b(?:overførsel|overfoersel|overforsel|kontooverførsel|kontooverfoersel|internal transfer|credit transfer|own account|egne konti|egen konto|mellem konti|budgetkonto|betalingskonto|opsparingskonto|book transfer|account transfer|xfer|book)\b/i.test([r.description,r.bankText,r.name,r.transferCode].filter(Boolean).join(" "));
}
function clearPurchase(r){
 if(r.internalExact)return false;
 const cat=r.category||"";
 return !!r.refund|| (!!cat&&!["Øvrigt","Ikke forbrug"].includes(cat))||/\b(?:kortkøb|kortkoeb|kortbetaling|visa|mastercard|card purchase|card payment|pos purchase)\b/i.test([r.description,r.bankText,r.name].filter(Boolean).join(" "));
}
function detectInternal(rows,strict=false){
 const buckets=new Map(),edges=new Map();
 const account=r=>r.accountId||r.account;
 const signed=r=>Math.round(Number(r.amount)*100);
 const day=r=>Math.round(Date.parse(r.date+"T00:00:00Z")/86400000);
 for(const r of rows){
  r.transfer=!!r.internalExact||(!r.externalExact&&!clearPurchase(r)&&!!r.transfer);
  r.possibleInternal=false;
  if(!account(r)||!signed(r)||!Number.isFinite(day(r)))continue;
  const k=Math.abs(signed(r));if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(r);
 }
 for(const list of buckets.values()){
  const byDay=new Map();for(const r of list){const k=day(r);if(!byDay.has(k))byDay.set(k,[]);byDay.get(k).push(r);}
  // Match a known internal leg to its counterpart, even if the other leg has no account identifier.
  for(const r of list){
   if(!r.internalExact||!r.targetAccountId)continue;
   const candidates=[];
   for(let delta=-3;delta<=3;delta++)for(const p of byDay.get(day(r)+delta)||[]){
    if(p===r||p.transfer||p.externalExact||clearPurchase(p)||account(p)!==r.targetAccountId||signed(p)!==-signed(r)||(p.targetAccountId&&p.targetAccountId!==account(r)))continue;
    candidates.push(p);
   }
   if(candidates.length===1){candidates[0].transfer=true;candidates[0].possibleInternal=false;candidates[0].pairedAccountId=account(r);r.pairedAccountId=account(candidates[0]);}
   else for(const p of candidates)p.possibleInternal=true;
  }
  for(const r of list){
   if(r.transfer||r.externalExact||clearPurchase(r))continue;
   const candidates=[];
   for(let delta=-3;delta<=3;delta++)for(const p of byDay.get(day(r)+delta)||[]){
    if(p===r||p.transfer||p.externalExact||clearPurchase(p)||account(p)===account(r)||signed(p)!==-signed(r)||(r.targetAccountId&&r.targetAccountId!==account(p))||(p.targetAccountId&&p.targetAccountId!==account(r)))continue;
    if((!strict&&delta===0)||transferClue(r)||transferClue(p))candidates.push(p);
   }
   edges.set(r,candidates);
  }
 }
 for(const [r,ps] of edges){
  if(ps.length===1&&edges.get(ps[0])?.length===1&&edges.get(ps[0])[0]===r){r.transfer=true;ps[0].transfer=true;r.possibleInternal=false;ps[0].possibleInternal=false;r.pairedAccountId=account(ps[0]);ps[0].pairedAccountId=account(r);}
  else if(ps.length&&transferClue(r))r.possibleInternal=true;
 }
 // Both sides of an ambiguous transfer must be kept out of automatic income matching.
 for(const [r,ps] of edges)if(r.possibleInternal)for(const p of ps)if(!p.transfer)p.possibleInternal=true;
 return rows;
}
function internalKeySet(state){return new Set(state.internalTransferKeys||[]);}
function rememberInternal(state,rows){
 const keys=internalKeySet(state);
 for(const r of rows){const key=r.id||r.key;if(!key)continue;
  if((r.externalExact||clearPurchase(r))&&!r.internalExact)keys.delete(key);
  else if(r.transfer||r.possibleInternal)keys.add(key);
 }
 // Store only opaque transaction fingerprints, not account numbers.
 state.internalTransferKeys=[...keys];
 return keys;
}
function financingKeys(state){return new Set(Object.keys(state.financing||{}));}
function financingRecords(state,info,month,today){
 const period=info.ready?info.periods.find(p=>p.month===month):{from:month,to:month===monthAt(monthIndex(today))?today:cycleDay(monthAt(monthIndex(month)+1),-1)};
 if(!period)return [];
 return Object.values(state.financing||{}).filter(r=>r.date>=period.from&&r.date<=period.to).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
function financingCandidates(state,rows,info,month,today){
 const period=info.ready?info.periods.find(p=>p.month===month):{from:month,to:month===monthAt(monthIndex(today))?today:cycleDay(monthAt(monthIndex(month)+1),-1)};
 if(!period)return [];
 const keys=financingKeys(state),internal=internalKeySet(state);
 return rows.filter(r=>r.date>=period.from&&r.date<=period.to&&!keys.has(r.id)&&!internal.has(r.id)&&privatePurchaseMask(state,r.id)===null&&!r.transfer&&!r.possibleInternal&&Number.isFinite(r.amount)&&r.amount!==0).sort((a,b)=>Math.abs(b.amount)-Math.abs(a.amount)).map(r=>({id:r.id,date:r.date,amount:-r.amount,name:r.merchant||"Bankpostering",description:(r.description||"").slice(0,300)}));
}
function changeFinancing(state,rows,info,month,today,input){
 if(typeof input.id!=="string"||!(/^[0-9a-f]{64}$/.test(input.id)))throw new SafeError(400,"Ugyldig postering.");
 const records={...(state.financing||{})};
 if(input.remove===true){
  if(!Object.prototype.hasOwnProperty.call(records,input.id))throw new SafeError(404,"Posteringen er ikke registreret som finansiering.");
  delete records[input.id];
 }else{
  if(Object.prototype.hasOwnProperty.call(records,input.id))return;
  const r=financingCandidates(state,rows,info,month,today).find(x=>x.id===input.id);
  if(!r)throw new SafeError(409,"Posteringen kan ikke identificeres i den valgte periode.");
  if(Object.keys(records).length>=500)throw new SafeError(400,"Maks. 500 finansieringsposteringer.");
  records[r.id]={id:r.id,date:r.date,amount:r.amount,name:r.name};
 }
 state.financing=records;
}


// Private accounts stay in the encrypted bank archive. Shared reports are a scoped projection,
// never a rewrite of the bank ledger. Salary dates may be used solely as a calendar anchor.
function excludedAccountIds(state){return new Set((state.excludedAccountIds||[]).filter(id=>typeof id==="string"&&/^[0-9a-f]{64}$/.test(id)));}
function foldOwnerReturns(state,rows,agreements,boundary,financing,manualReceipts,hash,clearPurchase,privatePurchaseMask,netSample,confirmedDestination){
 // Resolve against the final net-income sources, including renamed derived sources.
 const normalized=s=>String(s||"").normalize("NFKC").trim().toLowerCase();
 const named=label=>agreements.filter(a=>a.method==="net"&&a.kind==="income"&&a.active&&normalized(state.netSourceNames?.[a.id]||a.name)===label);
 const simon=named("simon løn"),josefine=named("josefine su");
 const claimed=new Set(agreements.flatMap(a=>(a.samples||[]).map(x=>x.key)));
 const originalExpenseKeys=new Set((state.agreements||[]).filter(a=>a.kind==="expense"||a.kind==="savings").flatMap(a=>(a.samples||[]).map(x=>x.key)));
 for(let i=0;i<rows.length;i++){
  const r=rows[i];
  if(boundary.has(r.id)||financing.has(r.id)||manualReceipts.has(r.id)||claimed.has(r.id)||originalExpenseKeys.has(r.id)||(state.spendOverrides||{})[r.id]||(state.spendRules||{})[r.merchantId]||!ownerReturnAssumption(state,r,hash,clearPurchase,privatePurchaseMask))continue;
  const textToken=ownerReturnTokenFromText(r.description,hash),token=r.ownerReturnDestinationToken||textToken;
  // Only the owner-confirmed destination is assigned to Josefine.
  // The earlier fallback is restricted to explicit "Til 0400 ..." text, not structured account data alone.
  const isJosefine=token===confirmedDestination;
  const candidates=isJosefine?josefine:(textToken&&token===textToken||r.ownerReturnDestinationToken&&ownerNameLabel(r,hash,budgetText))?simon:[];
  if(candidates.length!==1)continue; // Never create a third source or guess when the person is ambiguous.
  const a=candidates[0],source=isJosefine?"owner-return-josefine":"owner-return-simon",group="private:"+source;
  const rr={...r,transfer:false,possibleInternal:false,internalExact:false,externalExact:true,targetAccountId:null,pairedAccountId:null,sharedBoundary:true,privateSourceId:source,ownerAssumedReturn:true};
  a.netGroups=[...new Set([...(a.netGroups||[]),group])];
  a.samples=[...a.samples,netSample(rr)].sort((x,y)=>x.date.localeCompare(y.date));
  rows[i]=rr;boundary.add(r.id);claimed.add(r.id);
 }
}

function sharedScope(state,archive,ledger){
 const excluded=excludedAccountIds(state);
 if(!excluded.size)return {state,archive,ledger,excludedManualIds:[],excludedCount:0};
 const all=archive.rows||[],privateKeys=new Set([...(state.excludedReceiptKeys||[]),...all.filter(r=>excluded.has(r.accountId)).map(r=>r.id)]);
 const salary=(state.agreements||[]).find(a=>a.id===state.cycle?.salaryId&&a.kind==="income"&&a.method!=="net");
 const buckets=new Map();
 for(const r of all){if(!r.accountId||!Number.isFinite(r.amount)||!minor(r.amount))continue;const k=Math.abs(minor(r.amount)),list=buckets.get(k)||[];list.push(r);buckets.set(k,list);}
 const pairCandidates=r=>(buckets.get(Math.abs(minor(r.amount)))||[]).filter(p=>p.id!==r.id&&p.accountId!==r.accountId&&minor(p.amount)===-minor(r.amount)&&Math.abs(Date.parse(p.date)-Date.parse(r.date))<=3*86400000&&!p.externalExact&&!clearPurchase(p)&&(!r.targetAccountId||r.targetAccountId===p.accountId)&&(!p.targetAccountId||p.targetAccountId===r.accountId)&&(r.transfer||p.transfer||r.internalExact||p.internalExact));
 const boundary=new Set();
 const manualReceipts=new Set((ledger.rows||[]).filter(r=>r.confirmed&&r.fingerprint).map(r=>r.fingerprint));
 const scopedRows=all.filter(r=>!excluded.has(r.accountId)).map(r=>{
  if(r.externalExact||clearPurchase(r))return r;
  let privateTarget=excluded.has(r.targetAccountId)&&r.internalExact?r.targetAccountId:!r.targetAccountId&&r.transfer&&excluded.has(r.pairedAccountId)?r.pairedAccountId:null;
  if(!privateTarget&&!r.targetAccountId&&(r.transfer||r.possibleInternal||r.internalExact)){
   const candidates=pairCandidates(r);
   if(candidates.length===1&&excluded.has(candidates[0].accountId)){const p=candidates[0],back=pairCandidates(p);privateTarget=back.length===1&&back[0].id===r.id?p.accountId:null;}
  }
  if(!privateTarget)return r;
  boundary.add(r.id);
  return {...r,transfer:false,possibleInternal:false,internalExact:false,externalExact:true,targetAccountId:null,pairedAccountId:null,sharedBoundary:true,privateSourceId:privateTarget};
 });
 const isPrivateSample=r=>privateKeys.has(r.key)||excluded.has(r.accountId);
 const source=(state.agreements||[]),scopedFinancing=Object.fromEntries(Object.entries(state.financing||{}).filter(([id])=>!privateKeys.has(id)));
 for(const a of Object.values(state.sharedFinancingTransfers||{}))if(a&&typeof a.id==="string"&&typeof a.date==="string"&&Number.isFinite(a.amount)&&!privateKeys.has(a.id)&&excluded.has(a.privateAccountId))scopedFinancing[a.id]={id:a.id,date:a.date,amount:a.amount,name:"Finansiering via privatkonto",derived:true};
 const financing=new Set(Object.keys(scopedFinancing));
 const byKey=new Map(scopedRows.map(r=>[r.id,r]));
 const agreements=source.map(a=>({...a,samples:(a.samples||[]).filter(r=>{
  if(isPrivateSample(r)||financing.has(r.key))return false;
  const row=byKey.get(r.key);
  if(row?.sharedBoundary)return a.method==="net"&&a.netGroups?.includes(netGroupKey(row));
  if(r.sourceKey?.startsWith("private:"))return !row&&a.method==="net"&&a.netGroups?.includes(r.sourceKey);
  return true;
 }).map(r=>{const row=byKey.get(r.key);return a.method==="net"&&row?.sharedBoundary&&netMatches(a,row)?netSample(row):r;})})).filter(a=>a.samples.length>0||a.method==="net"&&a.netGroups?.some(k=>k.startsWith("private:")&&excluded.has(k.slice(8))));
 const claimed=new Set(agreements.filter(a=>a.method==="net").flatMap(a=>a.samples.map(r=>r.key)));
 // A private-account source is independent of merchant aliases, including the receiving account.
 // Rebuild its net receipts from the scoped archive so raw sync never merges it into another source.
 for(const a of agreements)if(a.method==="net"&&a.active){
  const samples=new Map(a.samples.map(r=>[r.key,r]));
  for(const r of scopedRows)if(boundary.has(r.id)&&!financing.has(r.id)&&!claimed.has(r.id)&&netMatches(a,r)){samples.set(r.id,netSample(r));claimed.add(r.id);}
  a.samples=[...samples.values()].sort((a,b)=>a.date.localeCompare(b.date));
 }
 const groups=new Map();
 for(const r of scopedRows)if(boundary.has(r.id)&&!financing.has(r.id)&&!claimed.has(r.id)){
  const key=netGroupKey(r),g=groups.get(key)||[];g.push(r);groups.set(key,g);
 }
 const sourceIds=[...excluded].sort();
 for(const [key,rs] of groups){
  const label=sourceIds.length===1?"Privatkonto – nettoindbetalinger":"Privatkonto "+(sourceIds.indexOf(key.slice(8))+1)+" – nettoindbetalinger";
  agreements.push({id:"shared-net-"+key.slice(8),name:label,kind:"income",method:"net",netGroups:[key],active:true,cadence:1,anchor:monthIndex(rs.at(-1).date),samples:rs.map(netSample),uncertain:[],override:null,transfer:false,derived:true});
 }
 // Owner-confirmed destination: opaque digest only, never raw account details.
 foldOwnerReturns(state,scopedRows,agreements,boundary,financing,manualReceipts,hash,clearPurchase,privatePurchaseMask,netSample,"dk:19c2fd9bbd2662385c0424ef504a2b400b7b08c344fce25ae6cc54337bea36f7");
 const excludedManualIds=(ledger.rows||[]).filter(r=>privateKeys.has(r.fingerprint)||boundary.has(r.fingerprint)).map(r=>r.id);
 const omit=new Set(excludedManualIds);
 const scoped={...state,agreements,suggestions:(state.suggestions||[]).map(a=>({...a,samples:(a.samples||[]).filter(r=>!isPrivateSample(r)&&!boundary.has(r.key))})).filter(a=>a.samples.length>0),internalTransferKeys:(state.internalTransferKeys||[]).filter(k=>!boundary.has(k)&&!privateKeys.has(k)),financing:scopedFinancing,scopeSalaryReference:salary&&!agreements.some(a=>a.id===salary.id)?{id:salary.id,kind:"income",name:"Lønningsdag (privat reference)",method:"single",samples:salary.samples.map(r=>({date:r.date,amount:r.amount>0?1:0})),uncertain:salary.uncertain||[]}:null,sharedReporting:true};
 return {state:scoped,archive:{...archive,rows:scopedRows},ledger:{...ledger,rows:(ledger.rows||[]).filter(r=>!omit.has(r.id))},excludedManualIds,excludedCount:excluded.size};
}

function internalClean(state,ledger){
 const keys=internalKeySet(state),financing=financingKeys(state);
 if(!keys.size&&!financing.size)return {state,ledger};
 const agreements=(state.agreements||[]).map(a=>({...a,samples:(a.samples||[]).filter(r=>!financing.has(r.key)&&(a.kind==="savings"||!keys.has(r.key)))}));
 const suggestions=(state.suggestions||[]).filter(a=>a.kind==="savings"||!(a.samples||[]).some(r=>keys.has(r.key))).map(a=>({...a,samples:(a.samples||[]).filter(r=>!financing.has(r.key))})).filter(a=>a.samples.length);
 // Preserve explicit manual entries without an exact bank receipt; never guess which one matches a loan.
 const rows=(ledger.rows||[]).filter(r=>!financing.has(r.fingerprint)&&(r.fromSpending||r.kind==="savings"||!r.fingerprint||!keys.has(r.fingerprint)));
 return {state:{...state,agreements,suggestions},ledger:{...ledger,rows}};
}
async function refreshStoredInternal(u,state){
 if(!state.spendingEnabled||state.internalVersion===2)return;
 const rows=await netArchive(u,state);
 rememberInternal(state,detectInternal(rows));
}


function parseBankBalance(data,today){
 const valid=(Array.isArray(data?.balances)?data.balances:[]).filter(b=>b.balance_amount?.currency==="DKK"&&typeof b.balance_amount.amount==="string"&&/^-?\d+(\.\d{1,2})?$/.test(b.balance_amount.amount)&&Math.abs(Number(b.balance_amount.amount))<1e12);
 function pick(types){
  for(const type of types){
   const b=valid.filter(x=>x.balance_type===type).sort((a,b)=>String(b.reference_date||b.last_change_date_time||"").localeCompare(String(a.reference_date||a.last_change_date_time||"")))[0];
   if(!b)continue;
   const date=typeof b.reference_date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(b.reference_date)&&b.reference_date<=today?b.reference_date:type==="ITBD"?today:null;
   return {amount:Math.round(Number(b.balance_amount.amount)*100)/100,type,date,ref:typeof b.last_committed_transaction==="string"&&b.last_committed_transaction.length<=2048?b.last_committed_transaction:null};
  }
  return null;
 }
 return {booked:pick(["ITBD","CLBD"]),available:pick(["ITAV","CLAV"])};
}
function balanceAnchor(b,rows,requestedFrom,complete){
 if(!complete||!b.booked?.date||!b.booked?.key||requestedFrom>b.booked.date)return null;
 const own=rows.filter(r=>r.accountId===b.id),date=b.booked.date;
 if(!own.some(r=>r.key===b.booked.key&&r.date<=date))return null;
 const same=own.filter(r=>r.date===date);
 if(same.length>500)return null;
 return {date,keys:same.map(r=>r.key),amount:b.booked.amount,last:b.booked.key};
}
function compareBalance(old,b,rows,requestedFrom,complete){
 const prev=old?.anchor,now=balanceAnchor(b,rows,requestedFrom,complete);
 if(!prev||!now||prev.date>now.date||requestedFrom>prev.date)return {anchor:now,check:null};
 const own=rows.filter(r=>r.accountId===b.id&&r.date>=prev.date&&r.date<=now.date);
 const seen=new Set(own.map(r=>r.key));
 if(!prev.keys.every(k=>seen.has(k))||!rows.some(r=>r.accountId===b.id&&r.key===prev.last))return {anchor:now,check:null};
 // Transactions and balances are separate bank responses; result is a consistency check, not an audit.
 const previous=new Set(prev.keys);
 const movement=own.filter(r=>r.date>prev.date||!previous.has(r.key)).reduce((n,r)=>n+Math.round(r.amount*100),0);
 const difference=Math.round(now.amount*100)-Math.round(prev.amount*100)-movement;
 return {anchor:now,check:{from:prev.date,to:now.date,movement:movement/100,difference:difference/100}};
}
function updateBalances(state,result){
 if(!result.balanceData)return;
 const data=result.balanceData;
 const previous=state.bankBalances?.accounts||[];
 const accounts=data.accounts.map(b=>{
  const prior=state.bankBalances?.sessionTag===data.sessionTag?previous.find(x=>x.id===b.id):null;
  if(!b.booked&&!b.available)return {...b,anchor:null,check:null};
  const calc=compareBalance(prior,b,result.all,result.requestedFrom,!result.skipped&&!result.unidentified);
  const info=cycleInfo(internalClean(state,{rows:[]}).state,result.to),start=info.ready?info.periods.at(-1)?.from:monthAt(monthIndex(result.to));
  const opening=calc.anchor&&start&&start<=calc.anchor.date&&result.requestedFrom<=start?{date:start,amount:Math.round(b.booked.amount*100-result.all.filter(r=>r.accountId===b.id&&r.date>=start&&r.date<=calc.anchor.date).reduce((n,r)=>n+Math.round(r.amount*100),0))/100,estimated:true}:null;
  return {...b,...calc,opening};
 });
 state.bankBalances={fetchedAt:data.fetchedAt,accounts,expectedCount:data.expectedCount,sessionTag:data.sessionTag};
 const savingsId=chooseSavingsAccount(accounts,state.savingsAccountId,state.manualSavingsAccountId);if(savingsId&&accounts.length===data.expectedCount)recordSavingsDesignation(state,savingsId,result.to);if(savingsId)state.savingsAccountId=savingsId;else delete state.savingsAccountId;
}
function balanceSummary(state,sessionTag,connected){
 const snap=state.bankBalances;
 if(!connected)return {enabled:false,needsConsent:false,accounts:[]};
 if(!sessionTag?.allowed)return {enabled:false,needsConsent:true,accounts:[]};
 if(!snap||snap.sessionTag!==sessionTag.tag)return {enabled:true,needsConsent:false,accounts:[],fetchedAt:null};
 const excluded=excludedAccountIds(state),expected=snap.expectedCount-snap.accounts.filter(a=>excluded.has(a.id)).length;
 const accounts=snap.accounts.filter(a=>!excluded.has(a.id)).map((a,i)=>({id:a.id,name:"Konto "+(i+1),savingsName:!!a.savingsName,savingsType:!!a.savingsType,detailsKnown:!!a.detailsKnown,booked:a.booked?{amount:a.booked.amount,type:a.booked.type,date:a.booked.date}:null,available:a.available?{amount:a.available.amount,type:a.available.type,date:a.available.date}:null,check:a.check||null,opening:a.opening||null}));
 const total=k=>accounts.length===expected&&accounts.length>0&&accounts.every(a=>a[k])?Math.round(accounts.reduce((n,a)=>n+Math.round(a[k].amount*100),0))/100:null;
 return {enabled:true,needsConsent:false,accounts,fetchedAt:snap.fetchedAt,expectedCount:expected,bookedTotal:total("booked"),availableTotal:total("available")};
}
async function balanceSessionTag(u,connected){
 if(!connected)return null;
 const encrypted=await rpc("l2c_bank_session",{p_owner:u});if(!encrypted)return null;
 const session=unseal(encrypted);return {allowed:session.balances===true,tag:hash("balance-session:"+session.session_id)};
}

async function readAccountMetadata(session,info,state){
 const tag=hash("balance-session:"+session.session_id),old=state.accountMetadata?.tag===tag?state.accountMetadata.entries||[]:[];
 const entries=[];
 for(const a of session.accounts.filter(a=>uuid(a.uid))){
  const meta=info.accounts_data?.find(x=>x.uid===a.uid),ah=meta?.identification_hash;
  if(typeof ah!=="string"||!ah)continue;
  const id=hash("spend-account:"+ah),prev=old.find(x=>x.id===id);
  if(prev?.verified){entries.push(prev);continue;}
  let details=null;try{details=await eb("/accounts/"+a.uid+"/details");}catch{/* No account data is exposed or guessed on error. */}
  const tokens=[...new Set([...(prev?.tokens||[]),...internalAccountTokens(meta?.account_id),...internalAccountTokens(details?.account_id),...(Array.isArray(details?.all_account_ids)?details.all_account_ids:[]).flatMap(x=>internalAccountTokens(x))])];
  const label=details?.details||meta?.details||a.details;
  const savingsName=label?isSavingsName(label):a.savingsName===true||isSavingsName(details?.product)||isSavingsName(meta?.product)||isSavingsName(a.product);
  const savingsType=a.savingsType===true||a.cash_account_type==="SVGS"||details?.cash_account_type==="SVGS";
  entries.push({id,tokens,savingsName,savingsType,verified:!!details&&(!!details.details||!!details.product||!!details.cash_account_type||tokens.length>0)});
 }
 state.accountMetadata={tag,entries};
 return new Map(entries.map(a=>[a.id,a]));
}

async function collectBalances(session,info,today,state,accountMeta){
 // Never request balances from a transactions-only session.
 if(session.balances!==true)return null;
 const accounts=session.accounts.filter(a=>uuid(a.uid));
 const result=[];
 for(let i=0;i<accounts.length;i++){
  const a=accounts[i],meta=info.accounts_data?.find(x=>x.uid===a.uid),ah=meta?.identification_hash;
  if(!ah)continue;
  const id=hash("spend-account:"+ah),name="Konto "+(i+1);
  const metaRole=accountMeta.get(id)||{};
  const savingsName=metaRole.savingsName===true,savingsType=metaRole.savingsType===true,detailsKnown=metaRole.verified===true;
  let b={booked:null,available:null};
  try{b=parseBankBalance(await eb("/accounts/"+a.uid+"/balances"),today);}catch{/* Balance retrieval must not interrupt transaction sync. */}
  for(const v of [b.booked,b.available])if(v){v.key=v.ref?hash(JSON.stringify([ah,v.ref])):null;delete v.ref;}
  result.push({id,name,savingsName,savingsType,detailsKnown,...b});
 }
 return {accounts:result,expectedCount:accounts.length,fetchedAt:new Date().toISOString(),sessionTag:hash("balance-session:"+session.session_id)};
}

// Capability probe: inspect only already requested transaction-list responses.
// Card identifiers are transient; only aggregate counts survive the sync.
function cardProbeEntry(t){
 if(t?.credit_debit_indicator!=="DBIT")return null;
 const additional=t.debtor_account_additional_identification;
 const entries=[...(Array.isArray(additional)?additional:additional?[additional]:[]),t.debtor_account?.other,t.debtor_account];
 const refs=new Set();
 for(const x of entries){
  if(String(x?.scheme_name||"").toUpperCase()!=="CPAN"||typeof x.identification!=="string")continue;
  const value=x.identification.trim().replace(/[\s-]/g,"").toUpperCase();
  if(value.length>0&&value.length<=128&&/\d/.test(value))refs.add(value);
 }
 return {refs:[...refs],details:typeof t.transaction_id==="string"&&!!t.transaction_id.trim()};
}
function cardProbeSummary(rows,probe,excluded,from,to,skipped,unidentified){
 let debits=0,withCard=0,ambiguous=0,detailAvailable=0;const distinct=new Set();
 for(const r of rows){
  if(excluded.has(r.accountId)||r.amount>=0||r.transfer||r.possibleInternal)continue;
  const p=probe.get(r.key);if(!p)continue;
  debits++;if(p.details)detailAvailable++;
  if(p.refs.length===1){withCard++;distinct.add(p.refs[0]);}
  else if(p.refs.length>1)ambiguous++;
 }
 return {checkedAt:new Date().toISOString(),from,to,debits,withCard,ambiguous,distinct:distinct.size,detailAvailable,partial:!!(skipped||unidentified)};
}


function inspectCardFields(t,suffixes){
 const out=suffixes.map(()=>({cpan:0,text:0,other:0}));
 const additional=t?.debtor_account_additional_identification;
 const entries=[...(Array.isArray(additional)?additional:additional?[additional]:[]),t?.debtor_account?.other,t?.debtor_account];
 for(const x of entries){
  if(String(x?.scheme_name||"").toUpperCase()!=="CPAN"||typeof x.identification!=="string")continue;
  const v=x.identification.trim().replace(/[\s-]/g,"");
  if(!/^[\d*xX•●#]{4,32}$/.test(v))continue;
  suffixes.forEach((s,i)=>{if(v.endsWith(s))out[i].cpan=1;});
 }
 function walk(v,depth=0){
  if(depth>10||v==null)return;
  if(Array.isArray(v)){for(const x of v)walk(x,depth+1);return;}
  if(typeof v==="object"){for(const x of Object.values(v))walk(x,depth+1);return;}
  if(typeof v!=="string"&&typeof v!=="number")return;
  const value=String(v).slice(0,20000);
  const runs=value.match(/\d{4,}/g)||[];
  const cardLike=value.match(/(?:kort(?:nummer|nr\.?|et)?|card(?:\s*(?:number|no\.?))?|visa|mastercard|slutter\s+på|ending\s+in)\s*[:#-]?\s*[*xX•●#\d\s-]{0,32}\d{4}(?!\d)|[*xX•●]{2,}\s*\d{4}(?!\d)/gi)||[];
  suffixes.forEach((s,i)=>{
   if(runs.some(n=>n.endsWith(s)))out[i].other=1;
   if(cardLike.some(n=>n.trim().endsWith(s)))out[i].text=1;
  });
 }
 walk(t);
 return out.map(x=>x.cpan?{cpan:1,text:0,other:0}:x.text?{cpan:0,text:1,other:0}:x);
}

async function cardDetailDiagnostic(uid:string,id:string){
 const token=await jwt();let r:Response;
 try{r=await fetch(BASE+"/accounts/"+uid+"/transactions/"+encodeURIComponent(id),{headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(20000)});}
 catch{return {reason:"NETVÆRK/TIMEOUT",data:null,stop:false};}
 if(!r.ok){
  let code="",missingHeader=false;
  try{const b=await r.json();const allowed=["ACCESS_DENIED","ACCOUNT_DOES_NOT_EXIST","ASPSP_ACCOUNT_NOT_ACCESSIBLE","ASPSP_ERROR","ASPSP_PSU_ACTION_REQUIRED","ASPSP_RATE_LIMIT_EXCEEDED","ASPSP_TIMEOUT","AUTHORIZATION_NOT_PROVIDED","CLOSED_SESSION","EXPIRED_SESSION","TRANSACTION_DOES_NOT_EXIST","UNAUTHORIZED_ACCESS","UNAUTHORIZED_IP","WRONG_REQUEST_PARAMETERS","WRONG_SESSION_STATUS","NOT_SUPPORTED","OPERATION_NOT_SUPPORTED"];
   if(allowed.includes(b?.error))code=b.error;
   missingHeader=/required psu header|psu header .{0,80}not provided/i.test([b?.message,typeof b?.detail==="string"?b.detail:""].filter(x=>typeof x==="string").join(" "));
  }catch{}
  return {reason:"HTTP "+r.status+(code?" / "+code:"")+(missingHeader?" / PSU-header mangler":""),data:null,stop:r.status===429||code==="ASPSP_RATE_LIMIT_EXCEEDED"};
 }
 try{const data=await r.json();if(data&&typeof data==="object"&&!Array.isArray(data))return {data,reason:null,stop:false};}catch{}
 return {reason:"HTTP "+r.status+" / Tomt eller ugyldigt svar",data:null,stop:false};
}

async function detailedCardCheck(u:string,input:any){
 const suffixes=input.suffixes;
 if(!Array.isArray(suffixes)||suffixes.length!==2||suffixes.some(s=>typeof s!=="string"||!/^\d{4}$/.test(s))||suffixes[0]===suffixes[1])throw new SafeError(400,"Angiv to forskellige kortreferencer med fire cifre.");
 const state=(await budgetRead(u)).state,excluded=excludedAccountIds(state);
 const session=await liveSession(u),info=await eb("/sessions/"+session.session_id);
 if(info?.status!=="AUTHORIZED"||info?.aspsp?.country!=="DK")throw new SafeError(409,"Banksamtykket er ikke længere aktivt.");
 const today=budgetToday(),from=new Date(Date.parse(today+"T00:00:00Z")-29*86400000).toISOString().slice(0,10);
 const zero=()=>suffixes.map(()=>({cpan:0,text:0,other:0}));
 const result={from,to:today,list:zero(),detail:zero(),scanned:0,detailAvailable:0,detailAttempted:0,detailSucceeded:0,detailFailed:0,detailErrors:{} as Record<string,number>,partial:false};
 const add=(target,t)=>{const found=inspectCardFields(t,suffixes);found.forEach((x,i)=>{target[i].cpan+=x.cpan;target[i].text+=x.text;target[i].other+=x.other;});return found;};
 const seen=new Set(),candidates:any[]=[];let pages=0;const deadline=Date.now()+65000;
 for(const a of session.accounts.filter(x=>uuid(x.uid))){
  const ah=info.accounts_data?.find(x=>x.uid===a.uid)?.identification_hash;
  if(typeof ah!=="string"||!ah){result.partial=true;continue;}
  if(excluded.has(hash("spend-account:"+ah)))continue;
  let cursor:string|undefined;const cursors=new Set();
  do{
   if(++pages>8||Date.now()>deadline){result.partial=true;break;}
   const qs=new URLSearchParams({date_from:from,date_to:today,transaction_status:"BOOK"});
   if(cursor)qs.set("continuation_key",cursor);
   let v:any;try{v=await eb("/accounts/"+a.uid+"/transactions?"+qs.toString());}catch(e){if(!result.scanned)throw e;result.partial=true;break;}
   if(!Array.isArray(v?.transactions)){result.partial=true;break;}
   for(const t of v.transactions){
    const r=normalized(t,ah,0,from,today);
    if(!r||r.amount>=0||seen.has(r.key))continue;
    seen.add(r.key);result.scanned++;
    const found=add(result.list,t);
    if(typeof t.transaction_id==="string"&&t.transaction_id.trim()&&t.transaction_id.length<1024){
     result.detailAvailable++;
     if(!found.some(x=>x.cpan)){
      const card=!!budgetIdentity(t,r,ah)?.card;
      candidates.push({uid:a.uid,id:t.transaction_id,date:r.date,card,weak:found.some(x=>x.text||x.other)});
     }
    }
   }
   cursor=typeof v.continuation_key==="string"&&v.continuation_key?v.continuation_key:undefined;
   if(cursor){if(cursors.has(cursor)){result.partial=true;break;}cursors.add(cursor);}
  }while(cursor);
  if(pages>=8||Date.now()>deadline){result.partial=true;break;}
 }
 candidates.sort((a,b)=>Number(b.card)-Number(a.card)||Number(b.weak)-Number(a.weak)||b.date.localeCompare(a.date));
 const sample=candidates.slice(0,6);
 for(let i=0;i<sample.length;i+=2){
  if(Date.now()>deadline){result.partial=true;break;}
  const batch=sample.slice(i,i+2);result.detailAttempted+=batch.length;
  const statuses=await Promise.all(batch.map(async c=>{
   try{
    const response=await cardDetailDiagnostic(c.uid,c.id);
    if(!response.data){result.detailFailed++;const reason=response.reason||"Ukendt";result.detailErrors[reason]=(result.detailErrors[reason]||0)+1;return response.stop;}
    add(result.detail,response.data);result.detailSucceeded++;return false;
   }catch(e){result.detailFailed++;result.detailErrors["Intern testfejl"]=(result.detailErrors["Intern testfejl"]||0)+1;return false;}
  }));
  if(statuses.some(Boolean)){result.partial=true;break;}
 }
 return result;
}

// A transaction outside the requested period is not a missing in-period movement.
// For real omissions retain only date, reason, account digest and exact amount (encrypted state).
function accountingImportIssue(t,from,to){
 if(t?.status!=="BOOK")return null;
 const date=t.booking_date,amt=t.transaction_amount?.amount,dir=t.credit_debit_indicator,ref=t.entry_reference;
 const validDate=typeof date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date+"T00:00:00Z").toISOString().slice(0,10)===date;
 if(validDate&&(date<from||date>to))return {ignore:true};
 const validAmount=typeof amt==="string"&&/^-?\d+(\.\d{1,2})?$/.test(amt)&&Number.isFinite(Number(amt))&&Math.abs(Number(amt))<1e9&&t.transaction_amount?.currency==="DKK"&&["DBIT","CRDT"].includes(dir);
 const amount=validAmount?(dir==="DBIT"?-1:1)*Math.abs(minor(Number(amt))):null;
 if(validAmount&&amount===0)return {ignore:true};
 const reason=!validDate?"missing-booking-date":!validAmount?"invalid-currency-amount-or-direction":typeof ref!=="string"||!ref.trim()||ref.length>2048?"missing-stable-reference":null;
 return reason?{reason,date:validDate?date:null,amount}:null;
}
function accountingIssueSummary(state,range){
 if(!range)return null;
 const issues=state.accountingImportIssues;
 if(!issues||!Array.isArray(issues.items))return null;
 const omitted=excludedAccountIds(state),groups=new Map();
 for(const x of issues.items){
  if(omitted.has(x.accountId)||x.date&&(x.date<range.from||x.date>range.to))continue;
  const g=groups.get(x.reason)||{reason:x.reason,count:0,net:0,unknownAmount:0};
  g.count++;if(Number.isSafeInteger(x.amount))g.net+=x.amount;else g.unknownAmount++;groups.set(x.reason,g);
 }
 return {checkedAt:issues.checkedAt,items:[...groups.values()],truncated:!!issues.truncated};
}

// Pending transactions are a replaceable snapshot, never part of the booked archive.
// Keep bank-confirmed future BOOK rows separate until their actual booking date.
// An explicit past transaction date plus positive evidence of an ordinary
// card purchase. Booking/value dates and merchant names alone are not evidence.
function historyPurchaseDate(t,today){
 if(t?.credit_debit_indicator!=="DBIT")return null;
 const date=t.transaction_date;
 if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today||!Number.isFinite(Date.parse(date))||new Date(date+"T00:00:00Z").toISOString().slice(0,10)!==date)return null;
 const description=[...(Array.isArray(t.remittance_information)?t.remittance_information.filter(x=>typeof x==="string"):[]),t.creditor?.name,t.bank_transaction_code?.code,t.bank_transaction_code?.sub_code,t.bank_transaction_code?.description].filter(x=>typeof x==="string").join(" ");
 if(/\b(?:betalingsservice|pbs|direct debit|directdebit|standing order|scheduled|overførsel|overfoersel|transfer|husleje|rent payment|forsikring|insurance|billån|loan|afdrag|atm|cash withdrawal|kontanthævning|kontanthaevning)\b/i.test(description))return null;
 const explicit=/\b(?:kortkøb|kortkoeb|kortbetaling|card purchase|card payment|pos purchase|pos payment|posd|posp)\b/i.test(description);
 const card=cardProbeEntry(t);
 if(!explicit&&card?.refs?.length!==1)return null;
 const merchant=spendMerchant({name:description,party:typeof t.creditor?.name==="string"?t.creditor.name:""});
 if(!explicit&&(!merchant.category||["Øvrigt","Ikke forbrug"].includes(merchant.category)))return null;
 return date;
}
// Preserve proven purchase dates when the provider stops returning transaction_date
// on settlement. Require the exact bank reference, account and signed amount.
function historySettlementDate(state,r,accountId){
 const snapshot=state.pendingBankSnapshot;
 if(!snapshot||r.amount>=0)return null;
 const matches=[...(snapshot.futureBooked||[]),...(snapshot.accounts||[]).filter(a=>a.ok&&!a.invalid&&a.accountId===accountId).flatMap(a=>a.rows||[])].filter(p=>p.ref===r.key&&p.accountId===accountId&&p.amount===minor(r.amount)&&typeof p.purchaseDate==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(p.purchaseDate)&&p.purchaseDate<=r.date);
 const dates=[...new Set(matches.map(p=>p.purchaseDate))];return dates.length===1?dates[0]:null;
}
function futureBookedEntry(t,ah,account,today){
 if(t?.status!=="BOOK"||typeof t.booking_date!=="string"||t.booking_date<=today)return null;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(t.booking_date)||!Number.isFinite(Date.parse(t.booking_date))||new Date(t.booking_date+"T00:00:00Z").toISOString().slice(0,10)!==t.booking_date)return false;
 const r=normalized(t,ah,account,today,t.booking_date);
 if(!r)return false;
 return {ref:r.key,accountId:hash("spend-account:"+ah),date:today,booking:r.date,amount:minor(r.amount),status:"BOOK",purchaseDate:historyPurchaseDate(t,today)};
}
// Named income is a breakdown of existing amounts, not an additional ledger movement.
function namedProvisionalIncome(state,rows,source){
 return rows.filter(r=>r.amount>0&&r.ref&&privatePurchaseMask(state,r.ref)===null&&state.accountingClasses?.[r.ref]?.kind==="extra-income").map(r=>({id:r.ref,name:state.accountingClasses[r.ref].name||"Engangsindtægt",amount:r.amount,date:r.booking||r.date,source}));
}
function namedIncomeEntries(state,entries,accounting){
 const out=new Map();
 for(const r of entries||[])if(r.kind==="extra-income"&&r.amount>0&&state.accountingClasses?.[r.id]?.kind==="extra-income")out.set(r.id,{id:r.id,name:state.accountingClasses[r.id].name||r.label||"Engangsindtægt",amount:r.amount,date:r.date,source:"booked"});
 for(const r of accounting?.pendingBank?.namedIncome||[])if(!out.has(r.id))out.set(r.id,{...r,awaiting:r.source==='pending'});
 return [...out.values()].sort((a,b)=>String(b.date||"").localeCompare(String(a.date||"")));
}

function futureBookedSummary(state,archive,bank,snap){
 const data=state.pendingBankSnapshot,ids=new Set((bank.accounts||[]).filter(a=>a.id!==snap.saving).map(a=>a.id));
 const known=new Set((archive.rows||[]).filter(r=>!r.accountingManual).map(r=>r.id));
 const seen=new Set(),rows=[];let ambiguous=0;
 for(const p of data?.futureBooked||[]){
  if(!ids.has(p.accountId)||seen.has(p.ref)||known.has(p.ref))continue;
  if((archive.rows||[]).some(r=>r.accountingManual&&r.accountId===p.accountId&&-minor(r.amount)===p.amount&&Math.abs(Date.parse(r.date)-Date.parse(p.booking))<=7*86400000)){ambiguous++;continue;}
  seen.add(p.ref);rows.push(p);
 }
 const credits=rows.reduce((n,r)=>n+Math.max(0,r.amount),0),debits=rows.reduce((n,r)=>n+Math.max(0,-r.amount),0);
 const releasedCapital=rows.filter(r=>r.amount>0&&state.accountingClasses?.[r.ref]?.kind==="released-savings").reduce((n,r)=>n+r.amount,0),gifts=rows.filter(r=>r.amount>0&&state.accountingClasses?.[r.ref]?.kind==="gift").reduce((n,r)=>n+r.amount,0);
 return {credits,debits,releasedCapital,gifts,count:rows.length,ambiguous,refs:rows.map(r=>r.ref),entries:rows.map(r=>({accountId:r.accountId,amount:r.amount,booking:r.booking})),namedIncome:namedProvisionalIncome(state,rows,'future-booked'),complete:data?.date===state.lastFetch?.to&&data?.futureComplete===true};
}

// Owner-confirmed loan instalment, returned by the bank as a reference-less pending credit.
 // This is a narrow exception, not a general sign reversal or a new expense.
function confirmedPendingLoan(t,n,ref){
 if(t?.status!=="PDNG"||t.credit_debit_indicator!=="CRDT"||t.transaction_amount?.currency!=="DKK"||n!==307371||ref||t.booking_date!=="2027-01-04"||t.transaction_date||t.value_date)return false;
 const text=Array.isArray(t.remittance_information)?t.remittance_information.filter(x=>typeof x==="string").join(" "):"";
 return ownerNameLabel({merchant:text||t.debtor?.name||t.note},hash,budgetText);
}
function pendingBankEntry(t,accountHash,today){
 if(t?.status!=="PDNG")return null;
 const amt=t.transaction_amount?.amount,dir=t.credit_debit_indicator;
 if(t.transaction_amount?.currency!=="DKK"||typeof amt!=="string"||!/^-?\d+(\.\d{1,2})?$/.test(amt)||!["DBIT","CRDT"].includes(dir))return false;
 const n=Math.abs(minor(Number(amt)));if(!Number.isSafeInteger(n)||n<=0||n>=1e11)return false;
 const valid=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+"T00:00:00Z").toISOString().slice(0,10)===d;
 const booking=valid(t.booking_date)?t.booking_date:null;
 const date=valid(t.transaction_date)&&t.transaction_date<=today?t.transaction_date:valid(t.value_date)&&t.value_date<=today?t.value_date:booking&&booking<=today?booking:today;
 const ref=typeof t.entry_reference==="string"&&t.entry_reference.trim()&&t.entry_reference.length<=2048?hash(JSON.stringify([accountHash,t.entry_reference])):null;
 return {accountId:hash("spend-account:"+accountHash),ref,date,booking,amount:dir==="DBIT"?-n:n,purchaseDate:historyPurchaseDate(t,today),...(confirmedPendingLoan(t,n,ref)?{confirmedLoan:true}:{})};
}
async function collectPendingBank(session,info,state,today){
 const excluded=excludedAccountIds(state);
 const results=await Promise.all(session.accounts.filter(a=>uuid(a.uid)).map(async a=>{
  const ah=info.accounts_data?.find(x=>x.uid===a.uid)?.identification_hash;
  if(typeof ah!=="string"||!ah)return null;
  const accountId=hash("spend-account:"+ah);if(excluded.has(accountId))return null;
  const rows=[],refs=new Map(),conflicts=new Set(),cursors=new Set();let continuation,invalid=0;
  try{
   for(let page=0;page<4;page++){
    // No date_to restriction: pending credits may have a future booking date.
    const qs=new URLSearchParams({transaction_status:"PDNG"});if(continuation)qs.set("continuation_key",continuation);
    const v=await eb("/accounts/"+a.uid+"/transactions?"+qs.toString());if(!Array.isArray(v?.transactions))throw Error("invalid");
    for(const t of v.transactions){
     const r=pendingBankEntry(t,ah,today);if(r===null){invalid++;continue;}if(r===false){invalid++;continue;}
     if(r.ref){const p=refs.get(r.ref);if(p&&(p.amount!==r.amount||p.date!==r.date||p.booking!==r.booking))conflicts.add(r.ref);else if(!p)refs.set(r.ref,r);else if(p.purchaseDate!==r.purchaseDate)p.purchaseDate=null;}else rows.push(r);
     if(rows.length+refs.size>1000)throw Error("limit");
    }
    continuation=typeof v.continuation_key==="string"&&v.continuation_key?v.continuation_key:null;
    if(!continuation)return {accountId,ok:true,rows:[...rows,...[...refs.values()].filter(r=>!conflicts.has(r.ref))],invalid:invalid+conflicts.size};
    if(cursors.has(continuation))throw Error("cursor");cursors.add(continuation);
   }
   throw Error("pages");
  }catch{return {accountId,ok:false,rows:[],invalid:0};}
 }));
 return {checkedAt:new Date().toISOString(),date:today,accounts:results.filter(Boolean)};
}
// Exact stable bank references suppress booked duplicates. Without one, equal recent
// amounts are ambiguous, not a match: don't add them again or alter booked history.
function pendingBankSummary(state,archive,bank,snap,range){
 const data=state.pendingBankSnapshot,free=(bank.accounts||[]).filter(a=>a.id!==snap.saving),ids=new Set(free.map(a=>a.id));
 const complete=!!data&&data.date===state.lastFetch?.to&&data.accounts?.length>0&&free.every(a=>data.accounts.some(x=>x.accountId===a.id&&x.ok&&!x.invalid));
 if(!data||data.date!==state.lastFetch?.to)return {checkedAt:null,complete:false,credits:0,debits:0,availableCredit:0,ambiguous:0,rows:[]};
 const future=futureBookedSummary(state,archive,bank,snap),futureRefs=new Set(future.refs),booked=archive.rows||[],byId=new Set(booked.filter(r=>!r.accountingManual).map(r=>r.id)),rows=[];let ambiguous=0,excludedLoanCredits=0;
 for(const a of data.accounts||[]){
  if(!a.ok||!ids.has(a.accountId))continue;
  const duplicates=new Map();
  for(const p of a.rows||[])if(!p.ref){const k=[p.date,p.booking,p.amount].join("|");duplicates.set(k,(duplicates.get(k)||0)+1);}
  for(const p of a.rows||[]){
   if(p.confirmedLoan===true&&p.amount===307371&&p.booking==="2027-01-04"&&!p.ref){excludedLoanCredits+=p.amount;continue;}
   if(p.ref&&(byId.has(p.ref)||futureRefs.has(p.ref)))continue;
   if(future.entries.some(r=>r.accountId===p.accountId&&r.amount===p.amount&&Math.abs(Date.parse(r.booking)-Date.parse(p.booking||p.date))<=7*86400000)){ambiguous++;continue;}
   const near=booked.some(r=>r.accountId===p.accountId&&Number.isFinite(r.amount)&&-minor(r.amount)===p.amount&&Math.abs(Date.parse(r.date)-Date.parse(p.booking||p.date))<=7*86400000);
   if((!p.ref&&near)||booked.some(r=>r.accountingManual&&r.accountId===p.accountId&&-minor(r.amount)===p.amount&&Math.abs(Date.parse(r.date)-Date.parse(p.date))<=7*86400000)||(!p.ref&&duplicates.get([p.date,p.booking,p.amount].join("|"))>1)){ambiguous++;continue;}
   rows.push({accountId:p.accountId,ref:p.ref,date:p.date,booking:p.booking,amount:p.amount});
  }
 }
 const credits=rows.reduce((n,r)=>n+Math.max(0,r.amount),0),debits=rows.reduce((n,r)=>n+Math.max(0,-r.amount),0);
 // A positive bank available-vs-booked difference may include an overdraft.
 // Only bank-reported pending credits can justify counting that extra liquidity.
 const availableCredit=free.reduce((n,a)=>{
  if(!Number.isFinite(a.available?.amount)||!Number.isFinite(a.booked?.amount)||(a.available.type!=="ITAV"&&a.available.date!==a.booked.date))return n;
  const credit=rows.filter(r=>r.accountId===a.id).reduce((s,r)=>s+Math.max(0,r.amount),0);
  return n+Math.min(credit,Math.max(0,minor(a.available.amount)-minor(a.booked.amount)));
 },0);
 // Only aggregate amounts and dates leave the owner-authenticated accounting API.
 const publicRows=rows.map(({date,booking,amount})=>({date,booking,amount}));
 const effectiveDebits=free.reduce((n,a)=>{const reported=rows.filter(r=>r.accountId===a.id).reduce((s,r)=>s+Math.max(0,-r.amount),0),hold=Number.isFinite(a.available?.amount)&&Number.isFinite(a.booked?.amount)&&(a.available.type==="ITAV"||a.available.date===a.booked.date)?Math.max(0,minor(a.booked.amount)-minor(a.available.amount)):0;return n+Math.max(reported,hold);},0);
 return {checkedAt:data.checkedAt,complete,credits,debits,availableCredit,effectiveDebits,excludedLoanCredits,ambiguous:ambiguous+future.ambiguous,rows:publicRows,namedIncome:[...future.namedIncome,...namedProvisionalIncome(state,rows,'pending')],futureBooked:{credits:future.credits,debits:future.debits,releasedCapital:future.releasedCapital,gifts:future.gifts,count:future.count,complete:future.complete}};
}
function applyPendingBank(result,p){
 // Bank holds and reported pending debits overlap. Count the larger amount,
 // not both. The actual bank-based current balance is never increased twice.
 const reserved=result.reserved===null?(p.debits||null):Math.max(result.reserved,p.effectiveDebits??p.debits);
 const future=p.futureBooked||{credits:0,debits:0,count:0,complete:false};
 const spending=reserved===null?null:result.bookedSpending+reserved+future.debits;
 // PDNG credits are not received income unless independently supported by available cash.
 const receivedPending=Math.max(0,Math.min(p.credits||0,p.availableCredit||0));
 const allowance=result.allowance===null?null:result.allowance+receivedPending+future.credits;
 const calculated=allowance===null||spending===null?null:allowance-spending;
 const current=result.current===null?null:result.current+receivedPending;
 const provisionalDifference=current===null||calculated===null?null:current-calculated;
 return {...result,bookedAllowance:result.allowance,bookedDifference:result.difference,bankHolds:result.reserved,reserved,spending,allowance,calculated,current,provisionalDifference,pendingBank:{...p,receivedCredits:receivedPending,unavailableCredits:Math.max(0,(p.credits||0)-receivedPending)}};
}

async function collectBudget(u:string,months:number,state:any={}){
 const session=await liveSession(u),info=await eb("/sessions/"+session.session_id);
 if(info?.status!=="AUTHORIZED"||info?.aspsp?.country!=="DK")throw new SafeError(409,"Banksamtykket er ikke længere aktivt.");
 const today=budgetToday(),from=months===1?cycleDay(today,-30):monthAt(monthIndex(today)-months+1);
 const records=new Map<string,any>(),ambiguous=new Set<string>(),cardProbe=new Map(),issues=[],futureBooked=new Map(),futureConflicts=new Set();let skipped=0,unidentified=0,pages=0,detailAttempts=0,futureInvalid=0;
 const accounts=session.accounts.filter((a:any)=>uuid(a.uid));
 if(!accounts.length||accounts.length>12)throw new SafeError(422,"Antal konti kan ikke håndteres.");
 const accountMeta=await readAccountMetadata(session,info,state);
 const accountTokens=new Map(),typesByUid=new Map(),accountIds=new Map();
 for(const a of accounts){
  const meta=info.accounts_data?.find(x=>x.uid===a.uid),ah=meta?.identification_hash;if(!ah)continue;
  const id=hash("spend-account:"+ah),tokens=accountMeta.get(id)?.tokens||[];
  accountIds.set(a.uid,id);typesByUid.set(a.uid,new Set(tokens.map(k=>k.split(":")[0])));
  for(const token of tokens){if(accountTokens.has(token)&&accountTokens.get(token)!==a.uid)accountTokens.set(token,null);else accountTokens.set(token,a.uid);}
 }
 for(let i=0;i<accounts.length;i++){
  const a=accounts[i],meta=info.accounts_data?.find((x:any)=>x.uid===a.uid),ah=meta?.identification_hash;
  if(typeof ah!=="string"||!ah){unidentified++;continue;}
  let continuation:string|undefined;const cursors=new Set<string>();
  do{
   if(++pages>48)throw new SafeError(422,"Historikken er for omfattende til én hentning. Prøv en kortere periode.");
   const qs=new URLSearchParams({date_from:from});if(continuation)qs.set("continuation_key",continuation);
   const v=await eb("/accounts/"+a.uid+"/transactions?"+qs.toString());if(!Array.isArray(v?.transactions))throw new SafeError(502,"Banken returnerede ikke en gyldig liste.");
   for(const original of v.transactions){
    if(original?.status!=="BOOK")continue;
    if(typeof original.booking_date==="string"&&original.booking_date>today){
     if(!excludedAccountIds(state).has(hash("spend-account:"+ah))){const p=futureBookedEntry(original,ah,i+1,today);if(!p)futureInvalid++;else{const old=futureBooked.get(p.ref);if(old&&(old.amount!==p.amount||old.booking!==p.booking))futureConflicts.add(p.ref);else if(!old)futureBooked.set(p.ref,p);else if(old.purchaseDate!==p.purchaseDate)old.purchaseDate=null;}}
     continue;
    }
    let t=original,issue=accountingImportIssue(t,from,today);
    if(issue?.ignore)continue;
    if(issue?.reason==="missing-stable-reference"&&typeof t.transaction_id==="string"&&t.transaction_id.length>0&&t.transaction_id.length<=2048&&detailAttempts<8){
     detailAttempts++;
     try{const detail=await eb("/accounts/"+a.uid+"/transactions/"+encodeURIComponent(t.transaction_id));const check=accountingImportIssue(detail,from,today);if(!check&&detail?.status==="BOOK"&&detail.booking_date===t.booking_date&&detail.credit_debit_indicator===t.credit_debit_indicator&&detail.transaction_amount?.currency===t.transaction_amount?.currency&&Math.abs(minor(Number(detail.transaction_amount?.amount)))===Math.abs(minor(Number(t.transaction_amount?.amount)))){t={...t,...detail};issue=null;}}catch{}
    }
    const r=issue?false:normalized(t,ah,i+1,from,today);if(r===null)continue;if(r===false){skipped++;if(issues.length<1000)issues.push({accountId:hash("spend-account:"+ah),date:issue?.date||null,amount:issue?.amount??null,reason:issue?.reason||"invalid-posting"});continue;}
    const ident=budgetIdentity(t,r,ah);
    const raw=Array.isArray(t.remittance_information)?t.remittance_information.filter((v:any)=>typeof v==="string").join("\n"):"";
    const party=t.credit_debit_indicator==="DBIT"?t.creditor?.name:t.debtor?.name;
    const bankText=raw|| (typeof party==="string"?party:"");
    const {internalExact,externalExact,targetAccountId}=counterpartEvidence(t,a,accounts,accountTokens,typesByUid,accountIds,internalAccountTokens);
    const x={...r,purchaseDate:historyPurchaseDate(t,today)||historySettlementDate(state,r,hash("spend-account:"+ah)),ident,internalExact,externalExact,targetAccountId,ownerReturnDestinationToken:t.credit_debit_indicator==="DBIT"?ownerReturnTokenFromAccount(t.creditor_account,hash):null,transferCode:budgetText([t.bank_transaction_code?.code,t.bank_transaction_code?.sub_code,t.bank_transaction_code?.description].filter(Boolean).join(" ")),accountId:hash("spend-account:"+ah),party:typeof party==="string"?party.slice(0,150):"",bankText:bankText.slice(0,1500),textTruncated:bankText.length>1500,textSource:raw?"text":bankText?"party":"none"};const old=records.get(r.key);
    if(old&&(old.date!==r.date||old.amount!==r.amount||old.name!==r.name))ambiguous.add(r.key);
    else if(!old){records.set(r.key,x);if(!excludedAccountIds(state).has(x.accountId)){const p=cardProbeEntry(t);if(p)cardProbe.set(r.key,p);}}
    if(records.size>16000)throw new SafeError(422,"Historikken er for omfattende til én hentning.");
   }
   continuation=typeof v.continuation_key==="string"&&v.continuation_key?v.continuation_key:undefined;
   if(continuation){if(cursors.has(continuation))throw new SafeError(502,"Banken gentog en side.");cursors.add(continuation);}
  }while(continuation);
 }
 for(const k of ambiguous){const r=records.get(k);if(r&&issues.length<1000)issues.push({accountId:r.accountId,date:r.date,amount:null,reason:"duplicate-reference"});records.delete(k);}
 const all=detectInternal([...records.values()].map(r=>({...r,category:spendMerchant(r).category,refund:spendRecord(r).refund})));
 if(unidentified===accounts.length)throw new SafeError(422,"Ingen konti har sikker kontoidentifikation.");
 const dates=all.map(x=>x.date).sort();
 const pendingBankSnapshot=await collectPendingBank(session,info,state,today);
 pendingBankSnapshot.futureBooked=[...futureBooked.values()].filter(r=>!futureConflicts.has(r.ref)&&!records.has(r.ref));
 pendingBankSnapshot.futureComplete=!futureInvalid&&!futureConflicts.size&&!unidentified;
 const balanceData=await collectBalances(session,info,today,state,accountMeta);
 const cardCapability=cardProbeSummary(all,cardProbe,excludedAccountIds(state),from,today,skipped+ambiguous.size,unidentified);
 cardProbe.clear();
 return {all,from:dates[0]||null,to:today,requestedFrom:from,skipped:skipped+ambiguous.size,unidentified,balanceData,cardCapability,pendingBankSnapshot,accountingImportIssues:{checkedAt:new Date().toISOString(),items:issues,truncated:issues.length<skipped+ambiguous.size}};
}
function budgetSample(r:any){return {key:r.key,date:r.date,accountId:r.accountId,amount:Math.abs(r.amount),bankText:r.bankText??null,textTruncated:!!r.textTruncated,textSource:r.textSource??null};}
function refreshAgreementSamples(a,rows,fetched,result,monthIndex,monthAt,budgetSample){
 const samples=new Map();
 for(const x of a.samples||[]){
  const fresh=fetched.get(x.key);
  const compatible=fresh&&(a.kind==="income"?fresh.amount>0:fresh.amount<0)&&(!fresh.transfer||a.kind==="savings");
  samples.set(x.key,compatible?budgetSample(fresh):x);
 }
 const uncertain=new Set((a.uncertain||[]).filter(m=>!a.active||result.skipped||result.unidentified||m<result.requestedFrom));
 const group=new Map();
 for(const x of samples.values()){
  const m=monthIndex(x.date),g=group.get(m)||[];g.push(x);group.set(m,g);
 }
 if(a.active){
  const candidates=new Map();
  for(const r of rows){
   const m=monthIndex(r.date);
   if(samples.has(r.key)||((m-a.anchor)%a.cadence+a.cadence)%a.cadence!==0||(r.transfer&&a.kind!=="savings")||(a.kind==="income"?r.amount<=0:r.amount>=0))continue;
   const g=candidates.get(m)||[];g.push(r);candidates.set(m,g);
  }
  for(const [m,rs] of candidates){
   if(rs.length!==1||group.has(m)){uncertain.add(monthAt(m));continue;}
   const x=budgetSample(rs[0]);samples.set(x.key,x);group.set(m,[x]);
  }
 }
 for(const [m,rs] of group)if(rs.length>1)uncertain.add(monthAt(m));
 return {samples:[...samples.values()].sort((x,y)=>x.date.localeCompare(y.date)),uncertain:[...uncertain].sort()};
}
function mergeBudget(state:any,result:any){
 const by=new Map<string,any[]>();
 // Preserve previously approved/ignored identities; never silently create a second
 // agreement for the same payment. Only migrate on an exact legacy or sample match.
 const existing=[...state.agreements.filter(a=>a.method!=="net"),...state.suggestions];
 const existingIds=new Map(existing.map((a:any)=>[a.id,a.id]));
 const sampleIds=new Map<string,Set<string>>();
 for(const a of existing)for(const x of a.samples||[]){const ids=sampleIds.get(x.key)||new Set<string>();ids.add(a.id);sampleIds.set(x.key,ids);}
 const ignored=new Set(state.ignored);
 const aliases=new Map<string,Set<string>>();
 for(const r of result.all){if(!r.ident?.legacyId)continue;
  const set=aliases.get(r.ident.id)||new Set<string>();
  if(existingIds.has(r.ident.legacyId))set.add(r.ident.legacyId);
  if(existingIds.has(r.ident.id))set.add(r.ident.id);
  for(const id of sampleIds.get(r.key)||[])set.add(id);
  if(ignored.has(r.ident.legacyId)||ignored.has(r.ident.id))set.add(ignored.has(r.ident.id)?r.ident.id:r.ident.legacyId);
  aliases.set(r.ident.id,set);
 }
 for(const r of result.all){if(!r.ident)continue;const set=aliases.get(r.ident.id);
  const id=set?.size===1?[...set][0]:set&&set.size>1?r.ident.legacyId:r.ident.id;
  const a=by.get(id)||[];a.push(r);by.set(id,a);
 }
 const agreementReceipts=new Map(result.all.map(r=>[r.key,r]));
 for(const a of state.agreements){
  if(a.method==="net")continue;
  Object.assign(a,refreshAgreementSamples(a,by.get(a.id)||[],agreementReceipts,result,monthIndex,monthAt,budgetSample));
 }
 const already=new Set([...state.agreements.map((x:any)=>x.id),...state.ignored]);
 const suggestions=[];
 for(const [id,rs] of by){
  if(already.has(id)||rs.some(r=>r.transfer)&&rs.some(r=>r.amount>0))continue;
  const cadence=cadenceFor(rs,rs.some(r=>r.ident.direct),rs.some(r=>r.ident.card),rs.some(r=>r.ident.knownMonthly));
  if(!cadence)continue;
  const sorted=rs.sort((a,b)=>a.date.localeCompare(b.date)),last=sorted[sorted.length-1];
  if(monthIndex(result.to)-monthIndex(last.date)>(rs.length===1?1:cadence+1))continue;
  const samples=sorted.map(budgetSample);
  suggestions.push({id,name:last.ident.name,kind:last.amount>0?"income":rs.some(r=>r.transfer)?"savings":"expense",transfer:rs.some(r=>r.transfer),cadence,anchor:monthIndex(last.date),samples,active:true,uncertain:[]});
 }
 // Preserve existing proposals from long-history analysis when a short daily window cannot establish their interval.
 const merged=new Map(state.suggestions.filter((a:any)=>!already.has(a.id)).map((a:any)=>[a.id,a]));
 for(const a of suggestions){const old:any=merged.get(a.id);
  if(!old){merged.set(a.id,a);continue;}
  const samples=new Map(old.samples.map((r:any)=>[r.key,r]));
  for(const sample of a.samples)samples.set(sample.key,sample);
  merged.set(a.id,{...(a.samples.length>=old.samples.length?a:old),samples:[...samples.values()].sort((x:any,y:any)=>x.date.localeCompare(y.date)).slice(-24)});
 }
 // Refresh original text even if the short sync window is insufficient to re-detect cadence.
 const fetched=new Map(result.all.map((r:any)=>[r.key,r]));
 for(const a of merged.values())a.samples=a.samples.map((r:any)=>{const fresh:any=fetched.get(r.key);return fresh?budgetSample(fresh):r;});
 state.suggestions=[...merged.values()].slice(0,120);
 state.lastSync=new Date().toISOString();state.coverage=state.coverage&&state.coverage<result.from?state.coverage:result.from||state.coverage;state.skipped=result.skipped;state.unidentified=result.unidentified;
 state.lastFetch={count:result.all.length,from:result.from,to:result.to,requestedFrom:result.requestedFrom,skipped:result.skipped,unidentified:result.unidentified};
 return state;
}
function budgetEvidence(a:any,state:any={}){return (a.samples||[]).map((r:any)=>({date:r.date,amount:r.amount,bankText:r.bankText??null,textTruncated:!!r.textTruncated,textSource:r.textSource??null,privateMask:privatePurchaseMask(state,r.key)})).reverse();}
function budgetView(d:any,m:unknown,connected:boolean){
 const today=budgetToday(),selected=typeof m==="string"&&/^\d{4}-(0[1-9]|1[0-2])-01$/.test(m)?m:monthAt(monthIndex(today));
 const mi=monthIndex(selected);
 const rows=d.state.agreements.filter((a:any)=>a.active&&((mi-a.anchor)%a.cadence+a.cadence)%a.cadence===0).map((a:any)=>{
  const prior=a.samples.filter((r:any)=>monthIndex(r.date)<mi).slice(-3),actual=a.samples.find((r:any)=>monthIndex(r.date)===mi);
  const expected=a.override??median(prior.length?prior.map((r:any)=>r.amount):actual?[actual.amount]:a.samples.slice(-3).map((r:any)=>r.amount));
  const uncertain=(a.uncertain||[]).includes(selected);
  return {id:a.id,name:a.name,kind:a.kind,cadence:a.cadence,expected,actual:uncertain?null:actual?.amount??null,uncertain,variable:new Set(a.samples.map((r:any)=>r.amount)).size>1,override:a.override??null};
 });
 const suggestions=d.state.suggestions.filter(a=>!(a.samples||[]).some(r=>privatePurchaseMask(d.state,r.key)!==null)).map((a:any)=>({id:a.id,name:a.name,kind:a.kind,cadence:a.cadence,expected:median(a.samples.slice(-3).map((x:any)=>x.amount)),count:a.samples.length,transfer:!!a.transfer,variable:new Set(a.samples.map((r:any)=>r.amount)).size>1,samples:budgetEvidence(a,d.state)}));
 const agreements=d.state.agreements.map((a:any)=>({id:a.id,name:a.name,kind:a.kind,cadence:a.cadence,active:a.active,method:a.method||"single",derived:!!a.derived,netGroups:a.method==="net"?a.netGroups:undefined,override:a.override??null,samples:budgetEvidence(a,d.state)}));
 return {month:selected,rows,suggestions,agreements,auto:d.auto,connected,lastSync:d.state.lastSync,coverage:d.state.coverage,lastFetch:d.state.lastFetch??null,skipped:d.state.skipped,unidentified:d.state.unidentified||0};
}


function cycleDay(date,days){return new Date(Date.parse(date+"T00:00:00Z")+days*86400000).toISOString().slice(0,10);}
function cycleInfo(state,today){
 const mode=state.cycle?.mode==="salary"?"salary":"calendar",salaryId=mode==="salary"?state.cycle?.salaryId:null;
 const a=(state.scopeSalaryReference?.id===salaryId?state.scopeSalaryReference:null)||(state.agreements||[]).find(x=>x.id===salaryId&&x.kind==="income"&&x.method!=="net");
 const dates=mode==="salary"&&a?[...new Set((a.samples||[]).filter(x=>x.amount>0&&x.date<=today&&!(a.uncertain||[]).includes(monthAt(monthIndex(x.date)))).map(x=>x.date))].sort():[];
 const periods=dates.map((from,i)=>({month:monthAt(monthIndex(from)+1),from,to:dates[i+1]?cycleDay(dates[i+1],-1):today,open:i===dates.length-1,days:Math.round((Date.parse(dates[i+1]||cycleDay(today,1))-Date.parse(from))/86400000)}));
 return {mode,salaryId,ready:mode==="salary"&&periods.length>0,periods,currentMonth:periods.at(-1)?.month||monthAt(monthIndex(today)),salaryName:a?.name||null,hasGap:periods.some(p=>p.days>45)};
}
function cyclePeriod(info,date){return info.periods.find(p=>date>=p.from&&date<=p.to)||null;}
function cycleSelect(info,m,today){
 const valid=typeof m==="string"&&/^\d{4}-(0[1-9]|1[0-2])-01$/.test(m);
 if(info.ready)return valid&&info.periods.some(p=>p.month===m)?m:info.currentMonth;
 return valid?m:monthAt(monthIndex(today));
}
function cycleProject(state,ledger,info,receiptDates=new Map()){
 if(!info.ready)return {state,ledger:{...ledger,rows:(ledger.rows||[]).map(r=>{const date=r.fromSpending&&r.fingerprint?receiptDates.get(r.fingerprint):null;return date?{...r,month:monthAt(monthIndex(date)),bookingDate:date}:r;})}};
 const keyMonths=new Map();
 for(const a of state.agreements||[])if(a.method==="net")for(const r of a.samples||[]){const p=cyclePeriod(info,r.date);if(p)keyMonths.set(r.key,p.month);}
 const agreements=(state.agreements||[]).map(a=>{
  if(a.method==="net")return a;
  const groups=new Map();
  for(const x of [...(a.samples||[])].sort((x,y)=>x.date.localeCompare(y.date))){
   const p=cyclePeriod(info,x.date);
   if(!p||(a.uncertain||[]).includes(monthAt(monthIndex(x.date))))continue;
   keyMonths.set(x.key,p.month);
   let g=groups.get(p.month);
   if(!g){g={...x,date:p.month,originalDate:x.date,keys:[],amount:0};groups.set(p.month,g);}
   g.amount=Math.round((g.amount+x.amount)*100)/100;g.keys.push(x.key);
  }
  const projected=[...groups.values()],anchor=projected.length?monthIndex(projected.at(-1).date):a.anchor;
  const uncertain=info.periods.filter(p=>(a.uncertain||[]).some(m=>m<=p.to&&monthAt(monthIndex(m)+1)>p.from)).map(p=>p.month);
  return {...a,anchor,samples:projected,uncertain};
 });
 const rows=(ledger.rows||[]).map(r=>{
  const date=(r.fingerprint?receiptDates.get(r.fingerprint):null)||r.bookingDate;
  const m=r.fingerprint&&(r.fromSpending?(date?cyclePeriod(info,date)?.month:null):keyMonths.get(r.fingerprint)||(date?cyclePeriod(info,date)?.month:null));
  return {...r,month:m||r.month};
 }).filter(r=>info.periods.some(p=>p.month===r.month));
 return {state:{...state,agreements},ledger:{...ledger,months:info.periods.map(p=>p.month),rows}};
}
async function cycleReceipts(u,ledger,info){
 const dates=new Map();
 const wanted=new Set((ledger.rows||[]).filter(r=>r.fingerprint&&(info.ready||r.fromSpending)).map(r=>r.fingerprint));
 if(!wanted.size)return dates;
 const end=info.ready?monthIndex(info.periods.at(-1).to):monthIndex(budgetToday()),start=info.ready?monthIndex(info.periods[0].from):end-23;
 for(let m=start;m<=end;m+=12){
  const blocks=await rpc("l2c_spending_get",{p_owner:u,p_from:monthAt(m),p_to:monthAt(Math.min(end,m+11))});
  for(const b of blocks||[])for(const r of unseal(b.state).rows||[])if(wanted.has(r.id))dates.set(r.id,r.date);
 }
 return dates;
}

// Explicit, owner-authorized one-off reporting corrections. Never add to bank transactions.
function reportingAdjustments(state){
 const scope=[...excludedAccountIds(state)].sort().join("|");
 const a=scope?state.sharedLoanEqualization:null;
 const correction=scope?(a?.scope===scope?a:null):state.loanEqualization;
 const entry=correction;
 if(!entry||typeof entry.id!=="string"||!/^loan-equalization-\d{4}-\d{2}$/.test(entry.id)||typeof entry.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(entry.date)||!Number.isFinite(entry.amount)||Math.abs(entry.amount)>=1e9)return [];
 return [{id:entry.id,date:entry.date,name:"Udligning efter lån",amount:entry.amount,createdAt:entry.createdAt}];
}
function reportingMonth(a,info){return info.ready?cyclePeriod(info,a.date)?.month:monthAt(monthIndex(a.date));}

function cycleResult(state,ledger,m,today,receiptDates=new Map()){
 const filtered=internalClean(state,ledger);state=filtered.state;ledger=filtered.ledger;
 const moved=new Set((ledger.rows||[]).filter(r=>r.fromSpending&&r.confirmed&&r.fingerprint).map(r=>r.fingerprint));
 state={...state,agreements:(state.agreements||[]).map(a=>({...a,samples:(a.samples||[]).filter(r=>!moved.has(r.key))}))};
 const info=cycleInfo(state,today),selected=cycleSelect(info,m,today),claimed=netKeys(state);
 const clean={...state,agreements:(state.agreements||[]).map(a=>a.method==="net"?a:{...a,samples:(a.samples||[]).filter(r=>!claimed.has(r.key))})};
 const p=cycleProject(clean,ledger,info,receiptDates),n=netProjection(p.state,p.ledger,info,today);
 const result=unifiedLedger(n.state,n.ledger,selected,today,info.ready?info.currentMonth:undefined);
 const adjustments=reportingAdjustments(state),here=adjustments.filter(a=>reportingMonth(a,info)===selected);
 // Historical reporting corrections are retained separately; they are not bank income or spendable cash.
 return {...result,reportingAdjustments:here,month:selected,cycle:info,period:info.ready?info.periods.find(x=>x.month===selected):null,history:result.history.map(h=>{const f=financingRecords(state,info,h.month,today);return {...h,financingIn:f.filter(r=>r.amount>0).reduce((n,r)=>n+minor(r.amount),0)/100,financingOut:f.filter(r=>r.amount<0).reduce((n,r)=>n-minor(r.amount),0)/100,period:info.ready?info.periods.find(x=>x.month===h.month)||null:null};})};
}

function unifiedName(v:unknown){return String(v??"").normalize("NFKC").trim().toLocaleLowerCase("da-DK").replace(/\s+/g," ");}
function receiptMatch(r,x){return !!r.fingerprint&&(r.fingerprint===x?.key||!!x?.keys?.includes(r.fingerprint));}
function canMatchManualEstimate(r,a,links){return !r.fingerprint&&!r.fromSpending&&r.kind===a.kind&&(!links[r.id]||links[r.id]===a.id);}
function unifiedLedger(state:any,ledger:any,selected:string,today:string,currentMonth?:string){
 const now=currentMonth||monthAt(monthIndex(today)),selectedIndex=monthIndex(selected);
 const manual=Array.isArray(ledger.rows)?ledger.rows:[],all=state.agreements||[],months=new Map<string,any>(),matched=new Map<string,string>(),collisions=new Set<string>();
 const links=state.ledgerLinks||{};
 function bucket(m:string){let b=months.get(m);if(!b){b={month:m,income:0,expense:0,savings:0,pending:0};months.set(m,b);}return b;}
 function add(b:any,k:string,n:number){if(["income","expense","savings"].includes(k))b[k]+=Math.round(n*100);}
 const bankRows:any[]=[];
 // Past bank payments are retained even if an agreement was subsequently paused.
 for(const a of all){
  const mi=selectedIndex,first=a.samples[0]?.date;
  const actual=a.samples.find((x:any)=>monthIndex(x.date)===mi);
  const due=((mi-a.anchor)%a.cadence+a.cadence)%a.cadence===0;
  if(!actual&&(!a.active||!due||selected<now||!first))continue;
  const prior=a.samples.filter((r:any)=>monthIndex(r.date)<mi).slice(-3);
  const expected=a.override??median(prior.length?prior.map((r:any)=>r.amount):actual?[actual.amount]:a.samples.slice(-3).map((r:any)=>r.amount));
  const uncertain=(a.uncertain||[]).includes(selected);
  bankRows.push({id:a.id,name:a.name,kind:a.kind,cadence:a.cadence,method:a.method||"single",expected,actual:uncertain?null:actual?.amount??null,uncertain,variable:new Set(a.samples.map((r:any)=>r.amount)).size>1});
 }
 const byMonth=new Map<string,any[]>();
 for(const a of all)for(const x of a.samples||[]){
  const m=monthAt(monthIndex(x.date));if(m>now||(a.uncertain||[]).includes(m))continue;
  const list=byMonth.get(m)||[];list.push({a,x});byMonth.set(m,list);
 }
 for(const m of ledger.months||[])if(m<=now)bucket(m);
 const manualByMonth=new Map<string,any[]>();for(const r of manual){const a=manualByMonth.get(r.month)||[];a.push(r);manualByMonth.set(r.month,a);}
 const monthKeys=new Set([...byMonth.keys(),...manualByMonth.keys(),selected]);
 const projections={income:0,expense:0,savings:0};
 for(const m of monthKeys){
  const list=manualByMonth.get(m)||[], actual=byMonth.get(m)||[], b=bucket(m), paired=new Set<string>(), usedBank=new Set<string>();
  // Exact transaction receipts are authoritative even if the manual label was changed.
  function pair(r:any,a:any){paired.add(r.id);usedBank.add(a.id);matched.set(r.id,a.id);}
  for(const {a,x} of actual){
   const candidates=list.filter(r=>!paired.has(r.id)&&receiptMatch(r,x));
   for(const r of candidates)pair(r,a);
  }
  // An explicit link may consolidate a manual estimate, not a different booked receipt.
  for(const {a} of actual){
   for(const r of list.filter(r=>!paired.has(r.id)&&canMatchManualEstimate(r,a,links)&&links[r.id]===a.id))pair(r,a);
  }
  // An exact unique same-kind, same-name recurring row is a duplicate even when the amount varies.
  // One-off rows also need the identical amount. Never guess on ambiguous names/amounts.
  for(const {a,x} of actual){
   if(usedBank.has(a.id))continue;
   const names=new Set([unifiedName(a.name),unifiedName(x.bankText)].filter(Boolean));
   const candidates=list.filter(r=>!paired.has(r.id)&&canMatchManualEstimate(r,a,links)&&!links[r.id]&&names.has(unifiedName(r.name))&&(r.recurring||Math.round(Number(r.amount)*100)===Math.round(x.amount*100)));
   if(candidates.length!==1)continue;
   const r=candidates[0], reverse=actual.filter(({a:other,x:sample}:any)=>!usedBank.has(other.id)&&r.kind===other.kind&&[unifiedName(other.name),unifiedName(sample.bankText)].filter(Boolean).includes(unifiedName(r.name))&&(r.recurring||Math.round(Number(r.amount)*100)===Math.round(sample.amount*100)));
   if(reverse.length===1)pair(r,a);
  }
  if(m<=now)for(const {a,x} of actual)add(b,a.kind,x.amount);
  const forecast=m===selected?bankRows:[];
  // For future/unpaid agreements, matching recurring manual entries provide the confirmation if present,
  // otherwise the automatic estimate is used only once.
  for(const a of forecast){
   if(a.actual!==null)continue;
   const explicit=list.filter(r=>!paired.has(r.id)&&canMatchManualEstimate(r,a,links)&&links[r.id]===a.id);
   const names=list.filter(r=>!paired.has(r.id)&&canMatchManualEstimate(r,a,links)&&!links[r.id]&&r.recurring&&unifiedName(r.name)===unifiedName(a.name));
   const candidates=explicit.length?explicit:names;
   if(candidates.length===1&&forecast.filter(z=>z.id!==a.id&&z.kind===a.kind&&unifiedName(z.name)===unifiedName(a.name)).length===0){
    const r=candidates[0];pair(r,a);
    if(r.confirmed){a.actual=Number(r.amount);a.manualConfirmation=true;if(m<=now)add(b,a.kind,a.actual);}
   }
  }
  for(const r of list){
   if(paired.has(r.id))continue;
   if(m<=now){if(r.confirmed)add(b,r.kind,Number(r.amount));else b.pending++;}
   if(m===selected)add(projections,r.kind,Number(r.amount));
   if(!r.fromSpending&&links[r.id]!=="separate"&&(actual.some(({a,x}:any)=>a.kind===r.kind&&Math.round(x.amount*100)===Math.round(Number(r.amount)*100))||forecast.some(a=>a.kind===r.kind&&Math.round((a.actual??a.expected)*100)===Math.round(Number(r.amount)*100))))collisions.add(r.id);
  }
  if(m===selected)for(const a of forecast)add(projections,a.kind,a.actual??a.expected);
 }
 const history=[...months.values()].filter(b=>b.month<=now).sort((a,b)=>b.month.localeCompare(a.month)).map(b=>({...b,income:b.income/100,expense:b.expense/100,savings:b.savings/100}));
 const selectedManual=manual.filter(r=>r.month===selected).map(r=>({id:r.id,name:r.name,kind:r.kind,amount:Number(r.amount),confirmed:r.confirmed,recurring:r.recurring,fromSpending:!!r.fromSpending,autoSingleExpense:!!r.autoSingleExpense,bookingDate:r.bookingDate||null,refundAmount:r.refundAmount||0,originalAmount:r.originalAmount??null,matched:matched.get(r.id)??null,possibleDuplicate:collisions.has(r.id),explicit:links[r.id]??null}));
 return {rows:bankRows,history,manual:selectedManual,projection:{income:projections.income/100,expense:projections.expense/100,savings:projections.savings/100},matchedCount:matched.size,possibleDuplicates:collisions.size};
}
function autoSingleExpenseLedger(state,archive,ledger,info,minor,monthAt,monthIndex,cyclePeriod,internalKeySet,financingKeys,privatePurchaseMask,clearPurchase,transferClue,loanRepaymentClue,ownerNameLabel,hash,budgetText){
 const existing=ledger.rows||[],claimed=new Set(existing.map(r=>r.fingerprint).filter(Boolean));
 for(const a of state.agreements||[])for(const sample of a.samples||[])claimed.add(sample.key);
 const internal=internalKeySet(state),financing=financingKeys(state),excluded=new Set(state.excludedAccountIds||[]),keep=state.autoSingleExpenseKeep||{};
 const rows=[],threshold=minor(financeSettings(state).singleExpenseThreshold);
 for(const r of archive.rows||[]){
  const forced=state.rawForcedSingles?.[r.id];
  if(forced&&!claimed.has(r.id)&&r.amount>0&&privatePurchaseMask(state,r.id)===null){const p=info.ready?cyclePeriod(info,r.date):null;if(!info.ready||p){rows.push({id:"auto-single:"+r.id,fingerprint:r.id,month:p?.month||monthAt(monthIndex(r.date)),bookingDate:r.date,name:forced,kind:"expense",amount:minor(r.amount)/100,confirmed:true,recurring:false,fromSpending:true,autoSingleExpense:true});claimed.add(r.id);}continue;}
  if(r.accountingManual||r.accountingClass||!r.id||claimed.has(r.id)||!Number.isFinite(r.amount)||minor(r.amount)<threshold||!r.accountId||excluded.has(r.accountId)||r.sharedBoundary||r.internalExact||r.targetAccountId||r.pairedAccountId||r.transfer||r.possibleInternal||internal.has(r.id)||financing.has(r.id)||r.refund||privatePurchaseMask(state,r.id)!==null||keep[r.id]===true)continue;
  const category=(state.spendOverrides||{})[r.id]||(state.spendRules||{})[r.merchantId]||r.category;
  if(!category||category==="Dagligvarer"||category==="Ikke forbrug")continue;
  // Never infer that a personal transfer is a purchase merely from its size.
  const label=budgetText(r.merchant),description=String(r.description||"");
  if(ownerNameLabel(r,hash,budgetText)||/^(?:til|fra|overført|overfort|overfoert|overførsel|overforsel|overfoersel)(?: |$)/u.test(label)||/^\s*(?:til|fra)\s+(?:[-:> ]*\d|konto|lån|laan)/iu.test(description)||r.ownerReturnDestinationToken||transferClue(r)||loanRepaymentClue(r))continue;
  const purchase=clearPurchase({...r,category});
  if(!purchase)continue;
  const p=info.ready?cyclePeriod(info,r.date):null;
  if(info.ready&&!p)continue;
  const calendar=monthAt(monthIndex(r.date)),month=p?.month||calendar;
  // An unlinked manually entered expense could be the same payment. Keep it
  // out of automatic import if the amount and period already match.
  if(existing.some(x=>!x.fingerprint&&x.kind==="expense"&&(x.month===month||x.month===calendar)&&Number.isFinite(Number(x.amount))&&minor(Number(x.amount))===minor(r.amount)))continue;
  rows.push({id:"auto-single:"+r.id,fingerprint:r.id,month,bookingDate:r.date,name:String(r.merchant||"Enkeltudgift").slice(0,150),kind:"expense",amount:minor(r.amount)/100,confirmed:true,recurring:false,fromSpending:true,autoSingleExpense:true});
  claimed.add(r.id);
 }
 return {...ledger,rows:[...existing,...rows]};
}


function planningSettings(state){
 const p=state.futurePlanning;
 return {version:Number.isSafeInteger(p?.version)?p.version:0,spending:Number.isSafeInteger(p?.spending)?p.spending:null,entries:Array.isArray(p?.entries)?p.entries:[],strategy:["dynamic","fixed","goals","off"].includes(p?.strategy)?p.strategy:"dynamic",buffer:Number.isSafeInteger(p?.buffer)?p.buffer:300000,fixed:Number.isSafeInteger(p?.fixed)?p.fixed:0,goalDates:p?.goalDates&&typeof p.goalDates==="object"&&!Array.isArray(p.goalDates)?p.goalDates:{},goalOrder:Array.isArray(p?.goalOrder)?p.goalOrder:[],incomePreset:p?.incomePreset&&typeof p.incomePreset==="object"&&!Array.isArray(p.incomePreset)?p.incomePreset:{},investmentMode:["fixed","share","off"].includes(p?.investmentMode)?p.investmentMode:"off",investmentMonthly:Number.isSafeInteger(p?.investmentMonthly)?p.investmentMonthly:0,investmentShare:Number.isSafeInteger(p?.investmentShare)?p.investmentShare:5000,investmentRate:Number.isSafeInteger(p?.investmentRate)?p.investmentRate:500,investmentStart:Number.isSafeInteger(p?.investmentStart)?p.investmentStart:0};
}
function validatePlanning(input,previous,current){
 const validCents=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
 const validMonth=m=>typeof m==="string"&&/^\d{4}-(0[1-9]|1[0-2])-01$/.test(m);
 if(input.version!==previous.version)throw new SafeError(409,"Planen er ændret. Hent den igen før du gemmer.");
 if(input.spending!==null&&!validCents(input.spending))throw new SafeError(400,"Ugyldigt forbrugsbudget.");
 if(!Array.isArray(input.entries)||input.entries.length>150)throw new SafeError(400,"Højst 150 planposter.");
 const ids=new Set();
 const entries=input.entries.map(e=>{
  if(!e||!uuid(e.id)||ids.has(e.id)||!validMonth(e.month)||e.month>monthAt(monthIndex(current)+24)||!["income","expense","savings","spending","override"].includes(e.kind)||!validCents(e.amount)||typeof e.name!=="string"||!e.name.trim()||e.name.length>100||typeof e.repeat!=="boolean")throw new SafeError(400,"Ugyldig planpost.");
  if(e.kind==="override"&&(typeof e.target!=="string"||!e.target||e.target.length>200))throw new SafeError(400,"Vælg en betalingsaftale.");
  ids.add(e.id);
  return {id:e.id,month:e.month,kind:e.kind,amount:e.amount,name:e.name.trim(),repeat:e.repeat,target:e.kind==="override"?e.target:null};
 });
 const strategy=input.strategy??previous.strategy,buffer=input.buffer??previous.buffer,fixed=input.fixed??previous.fixed,dates=input.goalDates??previous.goalDates,order=input.goalOrder??previous.goalOrder;
 if(!["dynamic","fixed","goals","off"].includes(strategy)||!validCents(buffer)||!validCents(fixed)||!dates||typeof dates!=="object"||Array.isArray(dates)||Object.keys(dates).length>30||!Array.isArray(order)||order.length>30||new Set(order).size!==order.length||order.some(id=>!uuid(id)))throw new SafeError(400,"Ugyldig opsparingsstrategi.");
 const goalDates=Object.fromEntries(Object.entries(dates).map(([id,date])=>{if(!uuid(id)||!validMonth(date)||date>"2100-12-01")throw new SafeError(400,"Ugyldig måldato.");return [id,date];}));
 const preset=input.incomePreset??previous.incomePreset??{};
 if(!preset||typeof preset!=="object"||Array.isArray(preset)||Object.keys(preset).length>150)throw new SafeError(400,"Ugyldigt indtægtspreset.");
 const incomePreset=Object.fromEntries(Object.entries(preset).map(([id,amount])=>{if(!/^[A-Za-z0-9:_-]{1,200}$/.test(id)||["__proto__","constructor","prototype"].includes(id)||id.startsWith("hidden:")||!validCents(amount))throw new SafeError(400,"Ugyldigt indtægtsbeløb.");return [id,amount];}));
 const investmentMode=input.investmentMode??previous.investmentMode??"off",investmentMonthly=input.investmentMonthly??previous.investmentMonthly??0,investmentShare=input.investmentShare??previous.investmentShare??5000,investmentRate=input.investmentRate??previous.investmentRate??500,investmentStart=input.investmentStart??previous.investmentStart??0;
 if(!["fixed","share","off"].includes(investmentMode)||!validCents(investmentMonthly)||!validCents(investmentStart)||!Number.isSafeInteger(investmentShare)||investmentShare<0||investmentShare>10000||!Number.isSafeInteger(investmentRate)||investmentRate< -9900||investmentRate>10000)throw new SafeError(400,"Ugyldigt investeringspreset.");
 return {version:previous.version+1,spending:input.spending,entries,strategy,buffer,fixed,goalDates,goalOrder:order,incomePreset,investmentMode,investmentMonthly,investmentShare,investmentRate,investmentStart};
}
function planningBasis(state,ledger,info,today,receiptDates,history,trace,split,privateAgreements,sourceNames){
 const filtered=internalClean(state,ledger),moved=new Set((filtered.ledger.rows||[]).filter(r=>r.fromSpending&&r.confirmed&&r.fingerprint).map(r=>r.fingerprint));
 const cleaned={...filtered.state,agreements:(filtered.state.agreements||[]).map(a=>({...a,samples:(a.samples||[]).filter(r=>!moved.has(r.key))}))};
 const claimed=netKeys(cleaned),p=cycleProject({...cleaned,agreements:cleaned.agreements.map(a=>a.method==="net"?a:{...a,samples:a.samples.filter(r=>!claimed.has(r.key))})},filtered.ledger,info,receiptDates);
 const n=netProjection(p.state,p.ledger,info,today),current=info.currentMonth;
 // Do not extrapolate partially booked net-income periods as full income.
 n.state.agreements=n.state.agreements.map(a=>a.method==="net"?{...a,samples:a.samples.filter(x=>x.date<current)}:a);
 const name=a=>privateAgreements.has(a.id)?"Privat betalingsaftale":sourceNames[a.id]||a.name;
 const missingSources=n.state.agreements.filter(a=>a.active&&a.method==="net"&&!a.samples.length&&!privateAgreements.has(a.id));
 const future=Array.from({length:12},(_,i)=>{
  const month=monthAt(monthIndex(current)+i+1),v=unifiedLedger(n.state,n.ledger,month,today,current);
  const items=[],masked=new Map();
  function add(a,hidden){
   if(!hidden){items.push(a);return;}
   const sum=masked.get(a.kind)||0;masked.set(a.kind,sum+a.amount);
  }
  for(const a of v.rows)add({id:a.id,name:name(a),kind:a.kind,amount:minor(a.actual??a.expected),cadence:a.cadence},privateAgreements.has(a.id));
  for(const a of missingSources)if(a.kind==="income"&&!items.some(x=>x.id===a.id))items.push({id:a.id,name:name(a),kind:"income",amount:0,cadence:1,missing:true});
  for(const a of v.manual.filter(r=>!r.matched))add({id:"manual:"+a.id,name:"Manuel budgetpost",kind:a.kind,amount:minor(a.amount),cadence:1},true);
  for(const [kind,amount] of masked)items.push({id:"hidden:"+kind,name:"Øvrige eller private budgetposter",kind,amount,cadence:1,hidden:true});
  return {month,items};
 });
 const available=Number.isFinite(split?.current)?minor(split.current):null;
 const pending=trace?.asOf===split?.asOf&&trace?.actual===available?trace?.pending:null;
 const prior=history.periods.filter(p=>!p.open&&p.complete&&p.classificationDifference===0&&!p.uncertainCount&&p.reconciliationDifference===0&&Number.isFinite(p.spending)).sort((a,b)=>a.month.localeCompare(b.month)).slice(-3);
 const suggested=prior.length?Math.max(0,Math.round(prior.reduce((sum,p)=>sum+minor(p.spending),0)/prior.length)):null;
 return {current,asOf:split?.asOf||null,balance:available,savingsBalance:Number.isFinite(split?.savings)?minor(split.savings):null,goals:financeSettings(state).goals.map(g=>({id:g.id,name:g.name,target:minor(g.target),saved:minor(g.saved)})),pending:pending?{income:pending.income,expense:pending.expense,savings:pending.savings}:null,spent:pending&&Number.isFinite(trace.deducted)?trace.deducted:null,suggestedSpending:suggested,suggestedCount:prior.length,future,missingNet:n.state.agreements.filter(a=>a.active&&a.method==="net"&&!a.samples.length).length,cycleMode:info.mode};
}

async function retainedCalendarHistory(u,state,rawState,rawLedger,archive,ledger,today,analysis,bank){
 const retainedStart=monthAt(monthIndex(HISTORY_REPORTING_START)-1);
 const infoNow=cycleInfo(internalClean(state,{rows:[]}).state,today);
 if(monthIndex(today)-23<=monthIndex(retainedStart))return calendarYearHistory(state,archive,ledger,today,analysis,bank,HISTORY_REPORTING_START,infoNow);
 const rawArchive=await archiveAnalysis(u,rawState,retainedStart,today,retainedStart);
 const scope=accountingScope(sharedScope(rawState,rawArchive,rawLedger),rawState);
 const info=cycleInfo(internalClean(scope.state,{rows:[]}).state,today);
 const historicalLedger=autoSingleExpenseLedger(scope.state,scope.archive,scope.ledger,info,minor,monthAt,monthIndex,cyclePeriod,internalKeySet,financingKeys,privatePurchaseMask,clearPurchase,transferClue,loanRepaymentClue,ownerNameLabel,hash,budgetText);
 return calendarYearHistory(scope.state,scope.archive,historicalLedger,today,refundMatches(scope.state,scope.archive.rows,historicalLedger),bank,HISTORY_REPORTING_START,info);
}
async function unifiedView(u:string,d:any,m:unknown,connected:boolean,includePlanning=false){
 await refreshStoredInternal(u,d.state);
 const today=budgetToday(),rawArchive=await archiveAnalysis(u,d.state,monthAt(monthIndex(today)-23),today),rawLedger=await rpc("l2c_budget_ledger",{p_owner:u});
 rememberInternal(d.state,rawArchive.rows);
 const scope=accountingScope(sharedScope(d.state,rawArchive,rawLedger),d.state),rawState=d.state;d={...d,state:scope.state};
 const archive=scope.archive;
 const filtered=internalClean(d.state,{rows:[]}),clean={...d,state:filtered.state};
 const info=cycleInfo(clean.state,today),selected=cycleSelect(info,m,today);
 const ledger=autoSingleExpenseLedger(d.state,archive,scope.ledger,info,minor,monthAt,monthIndex,cyclePeriod,internalKeySet,financingKeys,privatePurchaseMask,clearPurchase,transferClue,loanRepaymentClue,ownerNameLabel,hash,budgetText);
 const moved=new Set((ledger.rows||[]).filter(r=>r.fromSpending&&r.confirmed).map(r=>r.fingerprint));
 clean.state={...clean.state,suggestions:(clean.state.suggestions||[]).filter(a=>!a.samples.some(r=>moved.has(r.key)))};
 const view=budgetView(clean,selected,connected);
 const analysis=refundMatches(d.state,archive.rows,ledger);
 const netLedger=ledgerRefunds(ledger,analysis),bank=balanceSummary(d.state,await balanceSessionTag(u,connected),connected);
 const conn=await rpc("l2c_bank_status",{p_owner:u});
 const receiptDates=await cycleReceipts(u,ledger,info);
 const result=cycleResult(d.state,netLedger,selected,today,receiptDates);
 const privateAgreements=new Set((d.state.agreements||[]).filter(a=>(a.samples||[]).some(r=>privatePurchaseMask(d.state,r.key)!==null)).map(a=>a.id));
 const privateManual=new Set((ledger.rows||[]).filter(r=>privatePurchaseMask(d.state,r.fingerprint)!==null).map(r=>r.id));
 for(const a of view.agreements)if(privateAgreements.has(a.id))a.hasPrivate=true;
 for(const r of result.rows)if(privateAgreements.has(r.id))r.hasPrivate=true;
 for(const r of result.manual)if(privateManual.has(r.id))r.hasPrivate=true;
 const bankHistory=historicalCash(d.state,archive,ledger,result.cycle,today,analysis,bank);
 const calendarHistory=includePlanning?null:await retainedCalendarHistory(u,d.state,rawState,rawLedger,archive,ledger,today,analysis,bank);
 const currentRange=selected===info.currentMonth?(info.ready?info.periods.find(p=>p.month===selected&&p.open):{from:monthAt(monthIndex(today)),to:today}):null;
 const currentCashContext=currentRange&&d.state.spendingEnabled?periodCashContext(d.state,archive,ledger,info,today,result,analysis,bank,currentRange,spendView(d.state,archive.rows,ledger,currentRange,analysis),result.projection,true,true):null;
 const accounting=currentCashContext?.accounting||null,budgetCashTrace=currentCashContext?.moneyTrace||null;
 // Historical reporting is booked-only and must not depend on the selected Budget month.
 // Reservations, forecasts and future-booked adjustments belong to current accounting, not bankHistory.
 const sourceNames=rawState.netSourceNames||{};
 for(const a of view.agreements){const label=sourceNames[a.id];if(a.derived&&typeof label==="string"&&label.trim()&&label.length<=100){a.name=label;const row=result.rows.find(r=>r.id===a.id);if(row)row.name=label;}}
 const privateRows=new Map(archive.rows.filter(r=>privatePurchaseMask(d.state,r.id)!==null).map(r=>[r.id,r]));
 const privatePurchases=Object.keys(d.state.privatePurchases||{}).filter(id=>privatePurchaseMask(d.state,id)!==null&&(!scope.excludedCount||privateRows.has(id))).map(id=>{const r=privateRows.get(id);return {id,date:r?.date||null,amount:r?.amount??null,privateMask:privatePurchaseMask(d.state,id)};}).sort((a,b)=>(b.date||"").localeCompare(a.date||""));
 const displayRows=archive.rows.filter(r=>privatePurchaseMask(d.state,analysis.links.get(r.id)?.original?.id)!==null?false:true);
 if(includePlanning){const basis=planningBasis(d.state,netLedger,info,today,receiptDates,bankHistory,budgetCashTrace,sharedBalanceSplit(d.state,bank,chooseSavingsAccount,minor),privateAgreements,sourceNames);if(accounting){basis.balance=accounting.current===null?null:accounting.current+accounting.pendingExpense+accounting.pendingSavings;basis.pending={income:accounting.pendingIncome,expense:accounting.pendingExpense,savings:accounting.pendingSavings};basis.spent=accounting.spending;}return {settings:planningSettings(rawState),basis,accounting};}
 const insights=financeInsights(bankHistory.periods,monthAt,monthIndex,cycleDay,minor);
 const paymentTrends=paymentChanges({...d.state,insightMovedKeys:[...moved]},info,today,monthAt,monthIndex,minor,privatePurchaseMask);
 return {...view,...result,accounting,accountingEntries:accountingEditableEntries(d.state,archive,ledger,currentRange,bank),namedIncome:currentRange?namedIncomeEntries(d.state,accountingEditableEntries(d.state,archive,ledger,currentRange,bank),accounting):[],accountingManuals:accountingManualList(d.state,archive,currentRange,bank),accountingAccounts:(bank.accounts||[]).filter(a=>a.id!==chooseSavingsAccount(bank.accounts,d.state.savingsAccountId,d.state.manualSavingsAccountId)).map(a=>({id:a.id,name:a.name,booked:a.booked?.amount??null})),spendingEnabled:!!d.state.spendingEnabled,bankHistory,calendarHistory,budgetCashTrace,insights,paymentTrends,cardCapability:rawState.cardCapability||null,sharedAccountCount:scope.excludedCount,excludedManualIds:scope.excludedManualIds,priorEqualizationExcluded:scope.excludedCount>0&&!!rawState.loanEqualization&&!reportingAdjustments(d.state).length,privatePurchases,allReportingAdjustments:reportingAdjustments(d.state),financing:financingRecords(d.state,result.cycle,result.month,today),financingCandidates:financingCandidates(d.state,displayRows,result.cycle,result.month,today),bankBalances:bank,sharedBalanceSplit:sharedBalanceSplit(d.state,bank,chooseSavingsAccount,minor),financeSettings:financeSettings(d.state),savingsProtection:savingsProtection(d.state,bank),consent:consentNotice(conn),priceChanges:priceChanges(d.state,info,today).filter(r=>!privateAgreements.has(r.id)),spendingHistory:periodSpendingHistory(d.state,archive,ledger,info,today,analysis)};
}


const spendCategories=["Dagligvarer","Restaurant & takeaway","Shopping","Transport & opladning","Underholdning","Sundhed & pleje","Bolig & husholdning","Rejser","Gaver & donationer","Øvrigt","Ikke forbrug"];
const spendProviders=[
 ["Dagligvarer","Netto",/\bnetto\b/],["Dagligvarer","REMA 1000",/\brema(?: 1000)?\b/],["Dagligvarer","Lidl",/\blidl\b/],["Dagligvarer","Føtex",/\bføtex\b/],["Dagligvarer","Bilka",/\bbilka\b/],["Dagligvarer","Coop",/\b(coop|superbrugsen|brugsen|kvickly|365discount|365 discount)\b/],["Dagligvarer","MENY",/\bmeny\b/],["Dagligvarer","ALDI",/\baldi\b/],["Dagligvarer","Spar",/\b(?:min købmand|spar supermarked|spar butik)\b/],
 ["Restaurant & takeaway","Wolt",/\bwolt\b/],["Restaurant & takeaway","Just Eat",/\bjust eat\b/],["Restaurant & takeaway","McDonald's",/\bmc ?donald(?: s|s)?\b/],["Restaurant & takeaway","Burger King",/\bburger king\b/],["Restaurant & takeaway","Domino's",/\bdomino(?: s|s)?\b/],["Restaurant & takeaway","Sunset Boulevard",/\bsunset boulevard\b/],
 ["Transport & opladning","Circle K",/\bcircle k\b/],["Transport & opladning","Clever",/\bclever\b/],["Transport & opladning","Norlys",/\bnorlys\b/],["Transport & opladning","OK",/\bok (?:tank|benzin|lade|elbil)\b/],["Transport & opladning","DSB",/\bdsb\b/],["Transport & opladning","Rejsekort",/\brejsekort\b/],["Transport & opladning","EasyPark",/\beasy ?park\b/],["Transport & opladning","Q-Park",/\bq park\b/],
 ["Shopping","Zalando",/\bzalando\b/],["Shopping","H&M",/\bh m\b/],["Shopping","Amazon",/\bamazon\b/],["Shopping","Elgiganten",/\belgiganten\b/],["Shopping","Power",/\bpower(?: dk| danmark)\b/],
 ["Underholdning","Steam",/\bsteam(?: games| purchase)?\b/],["Underholdning","Spotify",/\bspotify\b/],["Underholdning","Netflix",/\bnetflix\b/],["Underholdning","PlayStation",/\bplaystation\b/],["Underholdning","Nordisk Film",/\bnordisk film\b/],
 ["Sundhed & pleje","Matas",/\bmatas\b/],["Bolig & husholdning","IKEA",/\bikea\b/],["Bolig & husholdning","JYSK",/\bjysk\b/],["Bolig & husholdning","Bauhaus",/\bbauhaus\b/],
 ["Rejser","Booking.com",/\bbooking com\b/],["Rejser","Airbnb",/\bairbnb\b/],["Rejser","Ryanair",/\bryanair\b/],["Rejser","SAS",/\bsas (?:air|airlines|scandinavian)\b/]
] as const;
function reviewedSpendCategory(name){
 // Specific business and service aliases only. Never classify personal names,
 // anonymous payment processors, or generic transfers from amount or frequency.
 const text=name.replace(/^(?:(?:dankort|visa|mastercard) (?:køb|koeb|betaling) |kortkøb |kortbetaling |mobilepay |mob pay |paypal )+/u,"");
 const aliases=[
 ["Dagligvarer",/^(?:brf (?:sb hvals(?:ø|o)|br vipper(?:ø|o)d|br vig lyng)|den kinesiske k(?:ø|oe|o)bm(?:and)?|eleven b\d+|7 eleven|slikland|trekroner kiosk|spar borrevejle|super u|u express|u magilu|utile \S+|auchan|billa belehradska|potraviny vecerka|albert vam dekuje|z market praha|epicerie|mercatu di foni)(?: |$)/u],
 ["Transport & opladning",/^(?:k(?:ø|oe|o)rekort udgift|k(?:ø|oe|o)reproevebooking|k(?:ø|oe|o)repr(?:ø|oe|o)vebooking|adtyres|skorstensgaard|til dmr period afgift|statoil|wash world|drivr|dpp zoo praha|benassi station)(?: |$)/u],
 ["Sundhed & pleje",/^(?:himmelev tandlægeh(?:us)?|roskilde dom apote(?:k)?|trekroner l(?:ø|oe|o)ve apo(?:tek)?|elome com|rossmann|dm dekuje za vas naku|clubtan|sygeforsikringen danmark|luxplus|klarna luxplus|thiele briller|rituals cosmetics)(?: |$)/u],
 ["Bolig & husholdning",/^(?:maxi zoo|roskilde dyreklini(?:k)?|dyr i centrum)(?: |$)/u],
 ["Shopping",/^(?:mr m(?:ø|oe|o)llbach|magasin lyngby|klarna na kd com|decathlon|photomaton|nacres souvenirs|heinemann duty free|flying tiger|pametni mince)(?: |$)/u],
 ["Restaurant & takeaway",/^(?:dlet ro s torv|d let ro s torv|kitchen soul|cafeteria il lago|ny asien|ju xin yuan|bash burger|danish ground beef|meal4u|espresso house\d+|kaffestuen|hooked aps|tapadeltoro|bella capri|tommi s burger joi(?:nt)?|mcddk\d+roskilde\d*|mcdkoge|mcdkongensnytorv|paul praha|boulangerie paul|burger maniac|pigemiddag|bjarnes p(?:ø|oe|o)lser|bar brass aria|jacobs durumbar)(?: |$)/u],
 ["Underholdning",/^(?:kim larsen s tivol(?:i)?|garbos|bip bip bar|proud mary cph|apple com bill itunes com|mulligans irish pu(?:b)?|warhammer|soho roskilde|world games jukebox|kb hallen|dansk bjergklub|g2a com)(?: |$)/u],
 ["Rejser",/^sas d a t zonza(?: |$)/u],
 ["Dagligvarer",/^too good to go(?: |$)/u]
 ];
 const matches=new Set(aliases.filter(([,pattern])=>pattern.test(text)).map(([category])=>category));
 return matches.size===1?[...matches][0]:null;
}

function improvedSpendCategory(row,normalize,providers){
 // A category-only overlay. Never alter merchant identity, receipts, cash or transfer flags.
 if(row.category!=="Øvrigt"||row.transfer||row.possibleInternal||row.internalExact||row.sharedBoundary)return row.category;
 const extra=[
 ["Dagligvarer",/(?:^| )(?:rema ?1000|rema|netto|lidl|føtex|foetex|fotex|bilka|superbrugsen|dagli ?brugsen|lokalbrugsen|kvickly|365 ?discount|coop ?365|coop ?dk|meny|aldi|min købmand|min kobmand|let køb|let kob|nemlig(?: com)?|l ø g i s m o s e|løgismose|supermarked|supermarket|grønthandler|gronthandler|slagterbutik)(?: |$)/u],
 ["Restaurant & takeaway",/(?:^| )(?:mcdonalds|mc donalds|mc donald s|burgerking|burger king|sunset boulevard|dominos|domino s|wolt|just ?eat|kfc|max burgers|jagger|gasoline grill|shack|grød|groed|joe (?:and|the) juice|joe juice|espresso house|starbucks|lagkagehuset|em merys|emmerys|ole steen|café|cafe|kaffebar|coffee shop|restaurant|spisested|pizzeria|pizza|sushi|kebab|shawarma|grillbar|take ?away|bageri|bager|isbar|steakhouse|bistro|burgerbar|food court)(?: |$)/u],
 ["Transport & opladning",/(?:^| )(?:circle ?k|clever|rejsekort|rejsebillet|dsb|dot billetter|dot billet|din offentlige transport|movia|metroselskabet|sydtrafik|midttrafik|fynbus|nordjyllands trafikselskab|flixbus|easy ?park|q ?park|apcoa|parkman|parkzone|parkeringshus|parkering|parking|taxa|taxi|dantaxi|viggo|uber|bolt ride|shell|ingo|f24|q8|uno x|unox|go on|tesla supercharger|ionity|e on drive|monta charge|spirii|ladestation|opladning|bilvask|autovask|dækcenter|daekcenter|thansen|t hansen|au2parts|mekonomen|brobizz|storebælt|storebaelt|øresundsbroen|oresundsbroen)(?: |$)/u],
 ["Shopping",/(?:^| )(?:zalando|boozt(?:let)?|about you|h m|hm com|hennes mauritz|bestseller|jack jones|jack and jones|selected homme|only sons|vero moda|vila|pieces|zara|uniqlo|weekday|monki|asos|shein|temu|amazon|elgiganten|power dk|power danmark|proshop|computersalg|komplett|av cables|avcables|humac|apple store|sportsmaster|sportmaster|sport 24|intersport|løberen|loberen|spejder sport|friluftsland|skoringen|deichmann|foot locker|nike|adidas|magasin du nord|illum|salling stormagasin|bog og ide|bog ide|saxo com|br legetøj|br legetoj|legekæden|legekaeden|pandora jewellery|pilgrim jewellery|guldsmed|genbrugsbutik|vinted)(?: |$)/u],
 ["Underholdning",/(?:^| )(?:steam games|steam purchase|steamgames|steampowered|valve software|playstation|xbox|nintendo eshop|epic games|gog com|blizzard entertainment|riot games|roblox|spotify|netflix|disney plus|disneyplus|hbo max|max streaming|viaplay|tv 2 play|tv2 play|youtube premium|apple music|audible|storytel|mofibo|podimo|nordisk film|cinemaxx|vue biograf|biograf|cinema|museum|teater|theatre|koncert|ticketmaster|billetlugen|billetten dk|tivoli|bakkens forlystelser|bonbon land|zoologisk have|bowling|escape room|boulders|klatrehal|klatrecenter|climbing gym|pure ?gym|fitness ?world|sats fitness|loop fitness|crossfit)(?: |$)/u],
 ["Sundhed & pleje",/(?:^| )(?:matas|apotek(?:et|er|erne)?|apotek online|apopro|webapoteket|pharmacy|tandlæge(?:n|rne)?|tandlaege(?:n|rne)?|tandklinik|tandpleje|frisør(?:en|erne)?|frisor(?:en|erne)?|barbershop|barber shop|lægehus|laegehus|lægeklinik|laegeklinik|fysioterapi|fysioterapeut|kiropraktor|speciallæge|specsavers|louis nielsen|synoptik|profil optik|optiker|smarteyes|nicehair|lookfantastic|lyko|sephora)(?: |$)/u],
 ["Bolig & husholdning",/(?:^| )(?:ikea|jysk|bauhaus|jem og fix|jem fix|silvan|stark byggemarked|xl byg|harald nyborg|davidsen byggemarked|johannes fog|bygma|biltema|ilva|idemøbler|idemobler|bo concept|boconcept|bolia|sinnerup|kop kande|kop og kande|imerco|bahne|søstrene grene|sostrene grene|plantorama|blomsterbutik|blomsterhandler|byggemarked|vaskeri|møbelbutik|mobelbutik)(?: |$)/u],
 ["Rejser",/(?:^| )(?:booking com|airbnb|hotels com|expedia|trivago|hostelworld|ryanair|easyjet|norwegian air|sas airline|scandinavian airlines|lufthansa|klm|air france|wizz air|sunweb|spies rejser|tui rejser|apollo rejser|hotel|hostel|flybillet|feriecenter|campingplads)(?: |$)/u],
 ["Gaver & donationer",/(?:^| )(?:røde kors|rode kors|red barnet|unicef|folkekirkens nødhjælp|folkekirkens nodhjaelp|læger uden grænser|laeger uden graenser|kræftens bekæmpelse|kraeftens bekaempelse|donation|indsamling)(?: |$)/u]
 ];
 const matches=t=>{
  const found=new Set();
  for(const [cat,,pattern] of providers)if(pattern.test(t))found.add(cat);
  for(const [cat,pattern] of extra)if(pattern.test(t))found.add(cat);
  // Very short names such as Normal, SAS and OK are ambiguous in free-form text.
  return found;
 };
 const name=normalize(row.merchant),description=normalize(row.description);
 const reviewed=reviewedSpendCategory(name);
 if(reviewed)return reviewed;
 // Merchant label takes precedence; conflicting clues in the same source remain unresolved.
 const direct=matches(name);
 if(/^(?:normal|normal dk)(?: |$)/u.test(name))direct.add("Shopping");
 if(direct.size===1)return [...direct][0];
 if(direct.size>1)return row.category;
 // Generic bank text must contain a distinct recognized merchant or service term.
 const evidence=matches(description);
 return evidence.size===1?[...evidence][0]:row.category;
}

function applySpendingCategories(rows,state,normalize,providers,privatePurchaseMask,excludedAccountIds,internalKeySet,financingKeys,improvedSpendCategory){
 const excluded=excludedAccountIds(state),internal=internalKeySet(state),financing=financingKeys(state);
 return rows.map(r=>{
  if(excluded.has(r.accountId)||internal.has(r.id)||financing.has(r.id)||privatePurchaseMask(state,r.id)!==null||(state.spendOverrides||{})[r.id]||(state.spendRules||{})[r.merchantId])return r;
  const category=improvedSpendCategory(r,normalize,providers);
  return category===r.category?r:{...r,category,categoryAutoImproved:true};
 });
}

function remainingMerchantReview(rows,minor){
 const groups=new Map();
 for(const r of rows){
  if(r.excluded||r.alreadyBudgeted||r.privateMask!=null||r.category!=="Øvrigt"||!Number.isFinite(r.amount))continue;
  // Export display labels only, not bank descriptions or stable identifiers.
  const label=String(r.merchant||"Ukendt").normalize("NFKC").replace(/\b\S+@\S+\b/g,"[mail]").replace(/https?:\/\/\S+/gi,"[link]").replace(/\+?\d[\d .-]{4,}\d/g,"[reference]").replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,100)||"Ukendt";
  const key=label.toLocaleLowerCase("da-DK"),g=groups.get(key)||{merchant:label,count:0,netSpendingCents:0};
  g.count++;g.netSpendingCents+=minor(r.amount);groups.set(key,g);
 }
 return [...groups.values()].sort((a,b)=>Math.abs(b.netSpendingCents)-Math.abs(a.netSpendingCents)||a.merchant.localeCompare(b.merchant,"da"));
}

function spendMerchant(r:any){
 const p=budgetText(r.party),t=budgetText(r.name),both=p+" "+t;
 for(const [category,name,pattern] of spendProviders)if(pattern.test(both))return {merchant:name,merchantId:hash("merchant:"+budgetText(name)),category};
 const generic=/\b(restaurant|cafe|café|pizza|pizzeria|sushi|kebab|grillbar|takeaway|bager)\b/.test(both)?"Restaurant & takeaway":/\b(apotek|tandlæge|frisør|læge|optik)\b/.test(both)?"Sundhed & pleje":/\b(parkering|parking|taxa|taxi|benzin|ladestation|opladning)\b/.test(both)?"Transport & opladning":/\b(biograf|museum|teater|koncert)\b/.test(both)?"Underholdning":/\b(hotel|hostel|flybillet)\b/.test(both)?"Rejser":/\b(donation|indsamling)\b/.test(both)?"Gaver & donationer":"Øvrigt";
 const cleaned=t.replace(/\b(?:visa|mastercard|kortkøb|kortbetaling|kort|mobilepay|betalingsservice|pbs|betaling|faktura|purchase|refund|refusion|tilbagebetaling|retur|returnering|kreditering)\b/g," ").replace(/\b\d+\b/g," ").trim().replace(/\s+/g," ");
 const party=(r.party||"").trim(),name=party&&p.length>2?party:cleaned?cleaned.charAt(0).toUpperCase()+cleaned.slice(1):r.name||"Ukendt";
 return {merchant:name.slice(0,150),merchantId:hash("merchant:"+ (p||cleaned||t)),category:generic};
}
function spendRecord(r:any){
 const m=spendMerchant(r);return {id:r.key,date:r.date,purchaseDate:r.purchaseDate||null,amount:Math.round(-r.amount*100)/100,accountId:r.accountId,account:r.account,merchant:m.merchant,merchantId:m.merchantId,category:m.category,description:(r.bankText||r.name||"").slice(0,500),ownerReturnDestinationToken:r.ownerReturnDestinationToken||null,transfer:!!r.transfer,possibleInternal:!!r.possibleInternal,externalExact:!!r.externalExact,internalExact:!!r.internalExact,targetAccountId:r.targetAccountId||null,pairedAccountId:r.pairedAccountId||null,refund:r.amount>0&&/\b(refund|refusion|tilbagebetaling|retur|returnering|kreditering)\b/.test(budgetText(r.name+" "+r.bankText))};
}
function cycleDayForArchive(date,days){return new Date(Date.parse(date+"T00:00:00Z")+days*86400000).toISOString().slice(0,10);}
function buildSyncArchive(previous,result,encodeRow,monthAt,monthIndex){
 const from=monthAt(monthIndex(result.requestedFrom)),to=monthAt(monthIndex(result.to));
 const destination=new Map(result.all.map(r=>[r.key,monthAt(monthIndex(r.date))]));
 const months=new Map();
 for(const p of previous){
  const {month,...block}=p,rows=new Map();let changed=false;
  for(const row of block.rows||[]){
   if(destination.has(row.id)&&destination.get(row.id)!==month){changed=true;continue;}
   rows.set(row.id,row);
  }
  if(changed||(month>=from&&month<=to))months.set(month,{...block,rows});
 }
 for(let i=monthIndex(from);i<=monthIndex(to);i++){
  const m=monthAt(i);
  if(!months.has(m))months.set(m,{rows:new Map()});
  const block=months.get(m);
  const requestedFrom=result.requestedFrom>m?result.requestedFrom:m;
  // A rolling one-month fetch may begin mid-month. Do not claim earlier coverage unless a complete overlapping archive already proves it.
  const priorComplete=block.requestedFrom&&block.checkedThrough&&!block.skipped&&!block.unidentified&&block.checkedThrough>=cycleDayForArchive(requestedFrom,-1);
  const combinedFrom=priorComplete&&block.requestedFrom<requestedFrom?block.requestedFrom:requestedFrom;
  Object.assign(block,{requestedFrom:combinedFrom,checkedThrough:result.to,skipped:result.skipped,unidentified:result.unidentified});
 }
 for(const r of result.all){
  const m=destination.get(r.key);
  if(!months.has(m))throw Error("Transaction outside requested archive range");
  const target=months.get(m).rows,prior=target.get(r.key),next=encodeRow(r);
  if(!next.purchaseDate&&prior?.purchaseDate&&prior.accountId===next.accountId&&prior.amount===next.amount&&prior.purchaseDate<=next.date)next.purchaseDate=prior.purchaseDate;
  target.set(r.key,next);
 }
 return [...months].sort(([a],[b])=>a.localeCompare(b)).map(([month,block])=>{
  const rows=[...block.rows.values()],dates=rows.map(r=>r.date).sort();
  return {month,block:{...block,rows,from:dates[0]||null,to:dates.at(-1)||null}};
 });
}
function coversSpendingRange(blocks,from,to,monthAt,monthIndex,cycleDay){
 const byMonth=new Map(blocks.map(b=>[b.month,b]));
 for(let i=monthIndex(from);i<=monthIndex(to);i++){
  const month=monthAt(i),b=byMonth.get(month),start=i===monthIndex(from)?from:month,end=i===monthIndex(to)?to:cycleDay(monthAt(i+1),-1);
  if(!b||!b.requestedFrom||b.requestedFrom>start||!b.checkedThrough||b.checkedThrough<end||b.skipped||b.unidentified)return false;
 }
 return true;
}
async function saveSyncedBudget(u:string,d:any,result:any){
 if(!d.state.spendingEnabled){await budgetSave(u,d);return;}
 // Read the retained archive before saving; the revision check protects against concurrent writes.
 const prior=await rpc("l2c_spending_get",{p_owner:u,p_from:"0001-01-01",p_to:"9999-12-01"});
 if(!Array.isArray(prior))throw new SafeError(502,"Forbrugshistorikken kunne ikke læses. Intet er gemt.");
 const previous=prior.map(p=>({...unseal(p.state),month:p.month}));
 const built=buildSyncArchive(previous,result,spendRecord,monthAt,monthIndex);
 const blocks=built.map(x=>({...x.block,month:x.month}));
 const merged=new Map(previous.map(x=>[x.month,x]));for(const block of blocks)merged.set(block.month,block);
 const bank=balanceSummary(d.state,{allowed:true,tag:d.state.bankBalances?.sessionTag},true),archive={blocks:[...merged.values()],rows:[...merged.values()].flatMap(x=>x.rows||[])};
 matchAccountingManuals(d.state,archive.rows.filter(r=>!excludedAccountIds(d.state).has(r.accountId)));rememberAccountingOpening(d.state,archive,bank);rememberAccountingSnapshot(d.state);
 try{
 const ledger=await rpc("l2c_budget_ledger",{p_owner:u});const scoped=accountingScope(sharedScope(d.state,archive,ledger),d.state),info=cycleInfo(internalClean(scoped.state,{rows:[]}).state,result.to),month=info.currentMonth;
 if(month){const from=info.ready?info.periods.at(-1)?.from:month,dates=new Map(scoped.archive.rows.map(r=>[r.id,r.date])),plan=cycleResult(scoped.state,scoped.ledger,month,result.to,dates);if(from&&!(d.state.accountingPlans||[]).some(x=>x.month===month&&x.from===from)){const items=plan.rows.filter(r=>Number.isFinite(r.expected)).map(r=>({id:r.id,kind:r.kind,expected:minor(r.expected)}));for(const r of plan.manual.filter(x=>!x.matched&&Number.isFinite(x.amount)))items.push({id:"manual:"+r.id,kind:r.kind,expected:minor(r.amount)});d.state.accountingPlans=[...(d.state.accountingPlans||[]),{month,from,observedAt:new Date().toISOString(),items}].slice(-36);}if(from){const range={from,to:result.to},analysis=refundMatches(scoped.state,scoped.archive.rows,scoped.ledger),view=spendView(scoped.state,scoped.archive.rows,scoped.ledger,range,analysis),accounting=accountingPeriod(scoped.state,scoped.archive,scoped.ledger,info,range,bank,plan,view,analysis);d.state.accountingLastDifference=accounting?.difference??null;}}
 }catch{console.warn("Accounting plan metadata unavailable; bank archive retained");}
 const batch=built.map(x=>({month:x.month,state:seal(x.block)}));
 if(!batch.length||!await rpc("l2c_sync_put",{p_owner:u,p_revision:d.revision,p_state:seal(d.state),p_auto:d.auto,p_months:batch}))throw new SafeError(409,"Budget og forbrug kunne ikke gemmes samlet. Synkronisér igen.");
}
function spendRange(input:any){
 const today=budgetToday(),valid=(s:any)=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
 const from=valid(input.from)?input.from:monthAt(monthIndex(today)),to=valid(input.to)?input.to:today;
 if(from>to||to>today||monthIndex(to)-monthIndex(from)>23)throw new SafeError(400,"Vælg en periode på højst 24 måneder frem til i dag.");
 return {from,to};
}

function netGroupKey(r){return r.privateSourceId?"private:"+r.privateSourceId:r.accountId&&r.merchantId?r.accountId+":"+r.merchantId:null;}
function netEligible(r){return !!netGroupKey(r)&&!r.transfer&&!r.possibleInternal&&(!r.refund||!!r.sharedBoundary)&&Number.isFinite(r.amount)&&r.amount!==0;}
function netMatches(a,r){return netEligible(r)&&a.netGroups?.includes(netGroupKey(r));}
function netSample(r){return {key:r.id,date:r.date,accountId:r.accountId,sourceKey:netGroupKey(r),amount:Math.round(-r.amount*100)/100,bankText:r.description||r.merchant,textSource:"text",textTruncated:false};}
function netKeys(state){return new Set((state.agreements||[]).filter(a=>a.method==="net").flatMap(a=>(a.samples||[]).map(r=>r.key)));}
function netRefresh(state,records){
 const claimed=new Set();
 for(const a of state.agreements||[]){
  if(a.method!=="net")continue;
  const samples=new Map((a.samples||[]).map(r=>[r.key,r]));
  if(a.active)for(const r of records){
   if(netMatches(a,r))samples.set(r.id,netSample(r));
   else if((r.transfer||r.possibleInternal)&&samples.has(r.id)&&!samples.get(r.id)?.sourceKey?.startsWith("private:"))samples.delete(r.id);
  }
  a.samples=[...samples.values()].sort((x,y)=>x.date.localeCompare(y.date));
  for(const x of a.samples)claimed.add(x.key);
 }
 // A detected receipt belongs to just one approved net agreement.
 state.suggestions=(state.suggestions||[]).filter(a=>!(a.samples||[]).some(x=>claimed.has(x.key)));
 return claimed;
}
async function netArchive(u,state){
 const today=budgetToday(),end=monthIndex(today);
 const first=state.coverage?Math.max(end-23,monthIndex(state.coverage)):end-11;
 const rows=new Map();
 for(let m=first;m<=end;m+=12){
  const blocks=await rpc("l2c_spending_get",{p_owner:u,p_from:monthAt(m),p_to:monthAt(Math.min(end,m+11))});
  for(const b of blocks||[])for(const r of unseal(b.state).rows||[])if(r.id&&r.accountId)rows.set(r.id,r);
 }
 return recoverExplicitDestinations(state,[...rows.values()],hash,clearPurchase,loanRepaymentClue,privatePurchaseMask);
}
function netCandidates(rows,state,query=""){
 const groups=new Map(),blocked=new Set([...internalKeySet(state),...financingKeys(state)]),q=String(query||"").trim().toLocaleLowerCase("da-DK").slice(0,100);
 for(const r of rows){
  if(!netEligible(r)||blocked.has(r.id)||privatePurchaseMask(state,r.id)!==null)continue;
  const key=netGroupKey(r);
  let g=groups.get(key);
  if(!g){const index=[...excludedAccountIds(state)].sort().indexOf(r.privateSourceId);g={key,name:r.ownerAssumedReturn?(r.privateSourceId==="owner-return-josefine"?"Josefine SU":"Simon Løn"):r.privateSourceId?"Privatkonto "+(index+1)+" – netto":r.merchant,account:r.privateSourceId?null:r.account,privateSource:!!r.privateSourceId,income:0,outgoing:0,count:0,examples:[],matched:false};groups.set(key,g); }
  if(r.amount<0)g.income+=Math.round(-r.amount*100);else g.outgoing+=Math.round(r.amount*100);
  g.count++;if(q&&(g.name+" "+r.merchant+" "+r.description).toLocaleLowerCase("da-DK").includes(q))g.matched=true;
  g.examples.push({date:r.date,amount:-r.amount,text:r.description||r.merchant});
 }
 const used=new Map();for(const a of state.agreements||[])if(a.method==="net"&&!a.derived)for(const key of a.netGroups||[])used.set(key,a.id);
 return [...groups.values()].filter(g=>q?g.matched:g.income>0||g.privateSource).sort((a,b)=>b.income-a.income||b.outgoing-a.outgoing).slice(0,100).map(g=>({key:g.key,name:g.name,account:g.account,privateSource:g.privateSource,income:g.income/100,outgoing:g.outgoing/100,count:g.count,usedBy:used.get(g.key)||null,examples:g.examples.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5)}));
}
function makeNetAgreement(state,records,input,today){
 const groups=Array.isArray(input.groups)?[...new Set(input.groups)]:[];
 if(!groups.length||groups.length>30||groups.some(k=>typeof k!=="string"))throw new SafeError(400,"Vælg mindst én genkendt modpart.");
 if(groups.some(k=>k.startsWith("private:"))&&groups.length!==1)throw new SafeError(400,"En privatkonto skal registreres som sin egen nettoindtægt.");
 const name=typeof input.name==="string"?input.name.trim().slice(0,100):"";
 if(!name)throw new SafeError(400,"Giv indtægten et navn.");
 const existing=input.id?(state.agreements||[]).find(a=>a.id===input.id&&a.kind==="income"):null;
 if(input.id&&!existing)throw new SafeError(404,"Indtægten findes ikke.");
 if(existing&&existing.id===state.cycle?.salaryId)throw new SafeError(400,"Lønaftalen kan ikke ændres til nettoindbetalinger.");
 const valid=new Set(records.filter(netEligible).map(netGroupKey));
 if(groups.some(k=>!valid.has(k)&&!existing?.netGroups?.includes(k)))throw new SafeError(400,"En valgt modpart findes ikke i gemt historik.");
 if((state.agreements||[]).some(a=>a.id!==existing?.id&&a.method==="net"&&a.netGroups?.some(k=>groups.includes(k))))throw new SafeError(409,"En valgt modpart tilhører allerede en anden nettoindtægt.");
 const a={id:existing?.id||"net-"+crypto.randomUUID(),name,kind:"income",method:"net",netGroups:groups,active:true,cadence:1,anchor:monthIndex(today),samples:[],uncertain:[],override:null,transfer:false};
 const blocked=internalKeySet(state),matching=records.filter(r=>netMatches(a,r)&&!blocked.has(r.id)),keys=new Set(matching.map(r=>r.id));
 if(!matching.some(r=>r.amount<0||r.sharedBoundary)&&!existing?.samples?.some(r=>r.amount>0))throw new SafeError(400,"Vælg mindst én modpart med en indbetaling.");
 // Conversion must preserve old confirmed evidence. Do not silently drop it.
 if(existing&&existing.method!=="net"&&(existing.samples||[]).some(r=>!keys.has(r.key)))throw new SafeError(409,"Den valgte indtægt har betalinger uden for de valgte modparter. Vælg de relevante modparter eller opret en ny indtægt.");
 if((state.agreements||[]).some(other=>other.id!==existing?.id&&(other.samples||[]).some(r=>keys.has(r.key))))throw new SafeError(409,"En postering er allerede medregnet i en anden fast aftale. Vælg den eksisterende indtægt til konvertering.");
 const recordIds=new Set(records.map(r=>r.id));
 const prior=(existing?.method==="net"?existing.samples:[]).filter(r=>keys.has(r.key)||!recordIds.has(r.key)&&(!r.sourceKey||groups.includes(r.sourceKey)));
 a.samples=[...new Map([...prior,...matching.map(netSample)].map(r=>[r.key,r])).values()].sort((x,y)=>x.date.localeCompare(y.date));
 return a;
}
function netProjection(state,ledger,info,today){
 const claimed=netKeys(state);
 const agreements=(state.agreements||[]).map(a=>{
  if(a.method!=="net")return {...a,samples:(a.samples||[]).filter(r=>!claimed.has(r.key))};
  const groups=new Map();
  for(const x of a.samples||[]){
   const m=info.ready?cyclePeriod(info,x.date)?.month:monthAt(monthIndex(x.date));
   if(!m)continue;
   let g=groups.get(m);if(!g){g={...x,date:m,keys:[],amount:0};groups.set(m,g);}
   g.amount=Math.round((g.amount+x.amount)*100)/100;g.keys.push(x.key);
  }
  const current=info.currentMonth;
  if(a.active&&!groups.has(current))groups.set(current,{key:"net-zero:"+a.id+":"+current,date:current,amount:0,keys:[]});
  return {...a,anchor:monthIndex(current),samples:[...groups.values()].sort((x,y)=>x.date.localeCompare(y.date)),uncertain:[]};
 });
 const netMonth=new Map();
 for(const a of agreements)if(a.method==="net")for(const r of a.samples)for(const key of r.keys||[])netMonth.set(key,r.date);
 const rows=(ledger.rows||[]).map(r=>netMonth.has(r.fingerprint)?{...r,month:netMonth.get(r.fingerprint)}:r);
 return {state:{...state,agreements},ledger:{...ledger,rows}};
}


function minor(n){return Math.round(Number(n)*100);}
function validMoney(n,allowZero=true){return typeof n==="number"&&Number.isFinite(n)&&n>=0&&(allowZero||n>0)&&n<1e9&&Math.abs(n*100-Math.round(n*100))<0.0001;}
function financeSettings(state){
 const p=state.financeSettings||{};
 return {limits:{...(p.limits||{})},goals:Array.isArray(p.goals)?p.goals:[],singleExpenseThreshold:validMoney(p.singleExpenseThreshold,false)&&p.singleExpenseThreshold<=100000?p.singleExpenseThreshold:800};
}
function saveFinanceSettings(state,input){
 const prev=financeSettings(state);
 if(input.type==="singleExpenseThreshold"){
  if(!validMoney(input.amount,false)||input.amount>100000)throw new SafeError(400,"Angiv en grænse mellem 0,01 og 100.000 kr.");
  prev.singleExpenseThreshold=input.amount;
 }else if(input.type==="limit"){
  if(!spendCategories.includes(input.category)||input.category==="Ikke forbrug"||!validMoney(input.amount))throw new SafeError(400,"Ugyldigt forbrugsmål.");
  if(input.amount===0)delete prev.limits[input.category];else prev.limits[input.category]=input.amount;
 }else if(input.type==="goal"){
  const old=prev.goals.find(g=>g.id===input.id);
  if(input.id&&!old)throw new SafeError(404,"Målet findes ikke.");
  if(input.remove===true){prev.goals=prev.goals.filter(g=>g.id!==input.id);}
  else{
   const name=typeof input.name==="string"?input.name.trim().slice(0,80):"";
   if(!name||!validMoney(input.target,false)||!validMoney(input.saved))throw new SafeError(400,"Angiv navn, mål og opsparet beløb.");
   const goal={id:old?.id||crypto.randomUUID(),name,target:input.target,saved:input.saved};
   if(old)prev.goals=prev.goals.map(g=>g.id===old.id?goal:g);else{if(prev.goals.length>=30)throw new SafeError(400,"Maks. 30 opsparingsmål.");prev.goals.push(goal);}
  }
 }else throw new SafeError(400,"Ukendt indstilling.");
 state.financeSettings=prev;
}
function isSavingsName(v){return typeof v==="string"&&v.normalize("NFKC").trim().toLocaleLowerCase("da-DK")==="opsparing";}
function chooseSavingsAccount(accounts,previousId,manualId=null){
 // An explicitly confirmed identity takes precedence over names and product types.
 if(manualId)return accounts.some(a=>a.id===manualId)?manualId:null;
 const exact=accounts.filter(a=>a.savingsName===true||isSavingsName(a.details)||isSavingsName(a.product));
 if(exact.length===1)return exact[0].id;
 if(exact.length>1)return exact.some(a=>a.id===previousId)?previousId:null;
 // Stable previously identified account; do not assume all savings accounts are the designated account.
 if(previousId&&accounts.some(a=>a.id===previousId&&!a.detailsKnown))return previousId;
 // The owner designated the named account, not every account with a savings product type.
 return null;
}
function zeroSavingsCandidate(bank,today){
 const accounts=bank?.accounts||[];
 if(!bank?.enabled||!bank.fetchedAt||!accounts.length||accounts.length!==bank.expectedCount||!accounts.every(a=>a.booked&&Number.isFinite(a.booked.amount)&&a.booked.date===today))return {ready:false,reason:"Synkronisér først, så alle bogførte saldi er fra i dag."};
 const zeros=accounts.filter(a=>minor(a.booked.amount)===0);
 if(zeros.length!==1)return {ready:false,reason:zeros.length?"Flere konti har 0 kr. Vælg en anden entydig identifikation.":"Ingen konto har præcis 0 kr. i den senest gemte bogførte saldo."};
 if(zeros[0].available&&minor(zeros[0].available.amount)!==0)return {ready:false,reason:"Kontoens bogførte og disponible saldo er forskellige. Kontrollér saldoen i netbanken."};
 return {ready:true,id:zeros[0].id,fetchedAt:bank.fetchedAt};
}
function bindZeroSavings(state,bank,today,confirmedSnapshot){
 const c=zeroSavingsCandidate(bank,today);
 if(!c.ready)throw new SafeError(409,c.reason);
 if(confirmedSnapshot!==c.fetchedAt)throw new SafeError(409,"Saldoen er opdateret siden bekræftelsen. Åbn indstillingerne igen.");
 recordSavingsDesignation(state,c.id,today);
 state.manualSavingsAccountId=c.id;
 state.savingsAccountId=c.id;
}

function sharedBalanceSplit(state,bank,chooseSavingsAccount,minor){
 const accounts=bank?.accounts||[];
 const empty={savings:null,current:null,asOf:null,fetchedAt:bank?.fetchedAt||null};
 if(!bank?.enabled||!bank.fetchedAt||!accounts.length||accounts.length!==bank.expectedCount||new Set(accounts.map(a=>a.id)).size!==accounts.length||!Number.isFinite(bank.bookedTotal))return empty;
 if(accounts.some(a=>!Number.isFinite(a.booked?.amount)||!a.booked?.date)||new Set(accounts.map(a=>a.booked.date)).size!==1)return empty;
 const date=accounts[0].booked.date;
 const savingsId=chooseSavingsAccount(accounts,state.savingsAccountId,state.manualSavingsAccountId);
 const savings=accounts.find(a=>a.id===savingsId);
 if(!savings)return {...empty,asOf:date};
 const total=accounts.reduce((n,a)=>n+minor(a.booked.amount),0);
 if(total!==minor(bank.bookedTotal))return empty;
 const saved=minor(savings.booked.amount);
 return {savings:saved/100,current:(total-saved)/100,asOf:date,fetchedAt:bank.fetchedAt};
}

function savingsProtection(state,bank){
 const settings=financeSettings(state),accounts=bank?.accounts||[];
 const id=chooseSavingsAccount(accounts,state.savingsAccountId,state.manualSavingsAccountId),a=accounts.find(a=>a.id===id);
 const identified=!!a,ready=!!(a?.booked&&Number.isFinite(a.booked.amount));
 const amount=ready?Math.max(0,minor(a.booked.amount))/100:null;
 const allocated=settings.goals.reduce((n,g)=>n+minor(g.saved),0)/100;
 const candidate=zeroSavingsCandidate(bank,budgetToday());
 return {amount,identified,ready,allocated,unallocated:ready?Math.round((amount-allocated)*100)/100:null,manual:!!state.manualSavingsAccountId,zeroIdentification:{ready:candidate.ready,fetchedAt:candidate.fetchedAt||null,reason:candidate.reason||null}};
}
function consentNotice(conn){
 const expires=conn?.expires||null,days=expires&&Number.isFinite(Date.parse(expires))?Math.ceil((Date.parse(expires)-Date.now())/86400000):null;
 return {expires,days,warning:!!conn?.has_session&&(!conn.connected||days!==null&&days<=14),expired:!!conn?.has_session&&!conn.connected};
}
function estimatePeriodEnd(info,today,range){
 if(!info.ready){
  const next=monthAt(monthIndex(today)+1);
  return {date:next,days:Math.max(1,Math.round((Date.parse(next)-Date.parse(today))/86400000)),basis:"Kalendermåned"};
 }
 const p=info.periods.at(-1);if(!p||range.from!==p.from)return null;
 const dates=info.periods.map(p=>p.from).slice(-6);
 const nextStart=monthAt(monthIndex(p.from)+1),nextEnd=cycleDay(monthAt(monthIndex(p.from)+2),-1);
 const endOfMonth=dates.every(d=>Number(d.slice(8,10))>=25);
 const day=Number(p.from.slice(8,10));let next=endOfMonth?nextEnd:nextStart.slice(0,8)+String(Math.min(day,Number(nextEnd.slice(8,10)))).padStart(2,"0");
 if(endOfMonth){while([0,6].includes(new Date(next+"T00:00:00Z").getUTCDay()))next=cycleDay(next,-1);}
 if(next<=today)return null;
 return {date:next,days:Math.max(1,Math.round((Date.parse(next)-Date.parse(today))/86400000)),basis:"Anslået næste løn"};
}
function dailyBudget(cash,reserve,info,today,range){
 if(!cash?.ready||!reserve.ready)return null;
 const end=estimatePeriodEnd(info,today,range);if(!end)return null;
 const free=minor(cash.booked??cash.actual)-minor(cash.pending.expense)-minor(cash.pending.savings)-minor(reserve.amount);
 return {...end,free:free/100,perDay:Math.max(0,Math.floor(free/end.days))/100};
}
async function archiveAnalysis(u,state,from,to,historyStart=null){
 if(!state.spendingEnabled)return {rows:[],blocks:[]};
 // Normal budget and spending retain their rolling scope; calendar history may read older retained records.
 const end=monthIndex(to),start=historyStart?Math.min(end-23,monthIndex(historyStart)):end-23;
 const blocks=[];
 for(let m=start;m<=end;m+=12){
  const batch=await rpc("l2c_spending_get",{p_owner:u,p_from:monthAt(m),p_to:monthAt(Math.min(end,m+11))});
  for(const p of batch||[])blocks.push({...unseal(p.state),month:p.month,updated:p.updated});
 }
 const raw=detectInternal(recoverExplicitDestinations(state,[...new Map(blocks.flatMap(b=>b.rows||[]).map(r=>[r.id,r])).values()],hash,clearPurchase,loanRepaymentClue,privatePurchaseMask));
 const rows=applySpendingCategories(raw,state,budgetText,spendProviders,privatePurchaseMask,excludedAccountIds,internalKeySet,financingKeys,improvedSpendCategory);
 return {rows,blocks};
}
function refundMatches(state,rows,ledger){
 const internal=internalKeySet(state),financing=financingKeys(state),fixed=new Set((state.agreements||[]).flatMap(a=>(a.samples||[]).map(x=>x.key)));
 const imported=new Map((ledger.rows||[]).filter(r=>r.confirmed&&r.fingerprint).map(r=>[r.fingerprint,r]));
 const rule=r=>(state.spendOverrides||{})[r.id]||(state.spendRules||{})[r.merchantId]||r.category;
 const eligible=r=>!r.sharedBoundary&&!r.transfer&&!r.possibleInternal&&!internal.has(r.id)&&!financing.has(r.id)&&(!fixed.has(r.id)||imported.get(r.id)?.fromSpending)&&(rule(r)!=="Ikke forbrug"||imported.get(r.id)?.fromSpending)&&r.merchantId&&r.accountId;
 const buys=new Map(),remaining=new Map(),links=new Map(),uncertain=[];
 rows=[...new Map(rows.map(r=>[r.id,r])).values()];
 for(const r of rows)if(r.amount>0&&eligible(r)&&(!imported.has(r.id)||imported.get(r.id).fromSpending)){
  const k=r.accountId+":"+r.merchantId,g=buys.get(k)||[];g.push(r);buys.set(k,g);remaining.set(r.id,minor(r.amount));
 }
 for(const r of rows.filter(r=>r.amount<0&&r.refund&&eligible(r)&&!imported.has(r.id)).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id))){
  const amount=-minor(r.amount),candidates=(buys.get(r.accountId+":"+r.merchantId)||[]).filter(x=>x.date<=r.date&&Date.parse(r.date)-Date.parse(x.date)<=180*86400000&&remaining.get(x.id)>=amount);
  const exact=candidates.filter(x=>minor(x.amount)===amount),choices=exact.length?exact:candidates;
  if(choices.length!==1){uncertain.push(r.id);continue;}
  const original=choices[0],entry=imported.get(original.id);
  if(entry&&minor(entry.amount)!==minor(original.amount)){uncertain.push(r.id);continue;}
  remaining.set(original.id,remaining.get(original.id)-amount);
  links.set(r.id,{refund:r,original,amount:amount/100,moved:!!entry});
 }
 return {links,uncertain};
}
function ledgerRefunds(ledger,analysis){return ledger;}

function countedSpending(r){return !r.excluded&&!r.alreadyBudgeted;}

function actualPeriodAmounts(p,adjustments,minor,historicalReporting){
 // Report the canonical booked classification; compare independently against Forbrug.
 // A difference is evidence of a classification issue, never a balancing entry.
 const spending=p.spending,classificationDifference=spending-minor(p.total);
 const financial=historicalReporting(p.income,p.expense,p.savings,spending,p.rawMovement,adjustments,minor);
 const receipts=(p.gifts||0)+(p.otherReceipts||0);financial.result+=receipts/100;financial.reportedResult+=receipts/100;financial.adjustment-=receipts/100;
 return {...financial,spending:spending/100,classificationDifference:classificationDifference/100};
}

function periodSpendingHistory(state,archive,ledger,info,today,analysis,includeCountedIds=false){
 const blocks=archive.blocks||[];if(!blocks.length)return [];
 const start=blocks.map(b=>b.month).sort()[0];
 const periods=info.ready?info.periods.filter(p=>p.to>=start):Array.from({length:Math.min(24,monthIndex(today)-monthIndex(start)+1)},(_,i)=>{const month=monthAt(monthIndex(start)+i);return {month,from:month,to:month===monthAt(monthIndex(today))?today:cycleDay(monthAt(monthIndex(month)+1),-1),open:month===monthAt(monthIndex(today))};});
 const coverage=new Map(blocks.map(b=>[b.month,b]));
 return periods.slice(-24).map(p=>{
  const used=Array.from({length:monthIndex(p.to)-monthIndex(p.from)+1},(_,i)=>coverage.get(monthAt(monthIndex(p.from)+i)));
  if(!used.some(Boolean))return null;
  const complete=coversSpendingRange(blocks,p.from,p.to,monthAt,monthIndex,cycleDay);
  const view=spendView(state,archive.rows,ledger,p,analysis);
  const counted=view.rows.filter(countedSpending);
  return {month:p.month,from:p.from,to:p.to,open:!!p.open,complete,total:counted.reduce((n,r)=>n+minor(r.amount),0)/100,...(includeCountedIds?{countedIds:counted.map(r=>r.id)}:{})};
 }).filter(Boolean);
}

// Actual cash history is deliberately separate from the forecast/approved budget ledger.
// Each raw booked movement is used exactly once. Unknown receipts are cash receipts,
// not asserted salary or earned income; financing and internal moves stay outside ordinary totals.

// Reconstruct an earlier closing only from a contiguous, covered suffix of the
// current booked bank snapshot. Never treat a backwards-derived balance as independently verified.
function historicalBalanceAt(state,archive,bank,date){
 const snapshot=state.lastFetch?.to;
 const accounts=bank?.accounts||[];
 if(!snapshot||!date||date>snapshot||!bank?.enabled||!Number.isFinite(bank.bookedTotal)||!accounts.length||accounts.length!==bank.expectedCount||!accounts.every(a=>a.booked?.date===snapshot&&Number.isFinite(a.booked.amount)))return null;
 const ids=new Set(accounts.map(a=>a.id));
 if(ids.size!==accounts.length||accounts.reduce((n,a)=>n+minor(a.booked.amount),0)!==minor(bank.bookedTotal))return null;
 const savingsId=chooseSavingsAccount(accounts,state.savingsAccountId,state.manualSavingsAccountId);
 const reserve=accounts.find(a=>a.id===savingsId);
 let balance=minor(bank.bookedTotal),saved=reserve?minor(reserve.booked.amount):null;
 const byAccount=new Map(accounts.map(a=>[a.id,minor(a.booked.amount)]));
 if(date!==snapshot){
  const future=state.pendingBankSnapshot;
  if(future?.date===snapshot){
   if(future.futureComplete!==true)return null;
   const known=new Set((archive.rows||[]).filter(r=>!r.accountingManual).map(r=>r.id)),seenFuture=new Map();
   for(const r of future.futureBooked||[]){
    if(!ids.has(r.accountId)||known.has(r.ref))continue;
    if(!r.ref||!Number.isSafeInteger(r.amount)||r.booking<=snapshot)return null;
    const identity=JSON.stringify([r.accountId,r.booking,r.amount]);
    if(seenFuture.has(r.ref)){if(seenFuture.get(r.ref)!==identity)return null;continue;}
    seenFuture.set(r.ref,identity);balance-=r.amount;byAccount.set(r.accountId,byAccount.get(r.accountId)-r.amount);if(saved!==null&&r.accountId===savingsId)saved-=r.amount;
   }
  }
  const from=cycleDay(date,1),blocks=new Map((archive.blocks||[]).map(b=>[b.month,b]));
  for(let m=monthIndex(from);m<=monthIndex(snapshot);m++){
   const first=monthAt(m),last=cycleDay(monthAt(m+1),-1),start=from>first?from:first,end=snapshot<last?snapshot:last,b=blocks.get(first);
   if(!b||!b.requestedFrom||b.requestedFrom>start||!b.checkedThrough||b.checkedThrough<end||b.skipped||b.unidentified)return null;
  }
  const seen=new Map();
  for(const r of archive.rows||[]){
   if(r.date<from||r.date>snapshot)continue;
   if(!r.id||!ids.has(r.accountId)||!Number.isFinite(r.amount)||r.accountingManual)return null;
   const identity=JSON.stringify([r.date,r.accountId,minor(r.amount)]);
   if(seen.has(r.id)){if(seen.get(r.id)!==identity)return null;continue;}seen.set(r.id,identity);
   // spendRecord uses positive amounts for debits, so reverse them.
   balance+=minor(r.amount);byAccount.set(r.accountId,byAccount.get(r.accountId)+minor(r.amount));if(saved!==null&&r.accountId===savingsId)saved+=minor(r.amount);
  }
 }
 return {date,booked:balance/100,protected:saved===null?null:Math.max(0,saved)/100,free:saved===null?null:(balance-saved)/100,estimated:date!==snapshot,source:date===snapshot?"bank-snapshot":"reconstructed",accounts:accounts.map(a=>({id:a.id,amount:byAccount.get(a.id)/100,isSavings:a.id===savingsId}))};
}
function historicalClosing(state,archive,bank,range,today){
 const snapshot=state.lastFetch?.to;
 if(!snapshot||snapshot<range.from)return null;
 const end=range.to===today&&snapshot<range.to?snapshot:range.to;
 return historicalBalanceAt(state,archive,bank,end);
}

function historicalReporting(income,expense,savings,spending,rawMovement,adjustments,minor){
 const reportingAdjustment=adjustments.reduce((n,a)=>n+minor(a.amount),0);
 const result=income-expense-savings-spending;
 return {income:income/100,result:result/100,reportedResult:(result+reportingAdjustment)/100,reportingAdjustment:reportingAdjustment/100,adjustment:(rawMovement-result)/100};
}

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
function historicalCash(state,archive,ledger,info,today,analysis,bank){
 const periods=periodSpendingHistory(state,archive,ledger,info,today,analysis,true);
 const classify=bookedClassifier(state,ledger,bank,analysis);
 // The household-wide ledger is independent of the current savings designation.
 // It is retained alongside the payment-account view rather than replacing it.
 const classifyHousehold=bookedClassifier(state,ledger,bank,analysis,"household");
 const countedByPeriod=new Map(periods.map(p=>[p.month,new Set(p.countedIds||[])]));
 const rowsByPeriod=new Map(periods.map(p=>[p.month,{...p,...emptyBookedTotals(),household:emptyBookedTotals()}]));
 const seen=new Map();
 for(const r of archive.rows||[]){
  const period=periods.find(p=>r.date>=p.from&&r.date<=p.to);if(!period)continue;
  const p=rowsByPeriod.get(period.month);
  if(!r.id||!Number.isFinite(r.amount)||r.accountingManual){p.complete=false;continue;}
  const identity=JSON.stringify([r.date,r.accountId,minor(r.amount)]);
  if(seen.has(r.id)){if(seen.get(r.id)!==identity)p.complete=false;continue;}seen.set(r.id,identity);
  const counted=countedByPeriod.get(period.month);
  applyBookedRow(p,r,classify(r,counted));
  applyBookedRow(p.household,r,classifyHousehold(r,counted));
 }
 const currentIds=new Set((bank?.accounts||[]).map(a=>a.id));
 const cashRows=[...rowsByPeriod.values()].map(p=>{
  const adjustments=reportingAdjustments(state).filter(a=>a.date>=p.from&&a.date<=p.to);
  const financial=actualPeriodAmounts(p,adjustments,minor,historicalReporting);
  const h=p.household,household={income:h.income/100,otherReceipts:h.otherReceipts/100,gifts:h.gifts/100,releasedCapital:h.releasedCapital/100,expense:h.expense/100,spending:h.spending/100,savings:h.savings/100,internalMovement:h.internalMovement/100,financingMovement:h.financingMovement/100,rawMovement:h.rawMovement/100,uncertainCount:h.uncertainCount,classificationDifference:(h.rawMovement-(h.income-h.expense-h.spending-h.savings+h.gifts+h.otherReceipts+h.internalMovement+h.financingMovement))/100};
  return {household,month:p.month,from:p.from,to:p.to,open:p.open,complete:p.complete,count:p.count,reportingAdjustments:adjustments,...financial,expense:p.expense/100,fixedExpense:p.fixedExpense/100,savings:p.savings/100,savingsIn:p.savingsIn/100,savingsOut:p.savingsOut/100,releasedCapital:p.releasedCapital/100,gifts:p.gifts/100,otherReceipts:p.otherReceipts/100,protectedMovement:p.protectedMovement/100,otherCredits:p.otherCredits/100,otherDebits:p.otherDebits/100,rawMovement:p.rawMovement/100,ownerConfirmedTransferMovement:p.ownerConfirmedTransferMovement/100,internalMovement:(p.internalMovement+p.savingsTransferMovement)/100,financingMovement:p.financingMovement/100,refundTiming:p.refundTiming/100,paymentMovement:(p.rawMovement-p.protectedMovement)/100,uncertainCount:p.uncertainCount,uncertainMovement:p.uncertainMovement/100,uncertainAbsolute:p.uncertainAbsolute/100};
 });
 const snapshot=state.lastFetch?.to||null;
 const usable=bank?.enabled&&bank.bookedTotal!==null&&Number.isFinite(bank.bookedTotal)&&snapshot&&bank.accounts?.length===bank.expectedCount&&bank.accounts.every(a=>a.booked?.date===snapshot);
 // Only a contiguous observed span ending at the same snapshot can support a derived opening.
 const ordered=cashRows.slice().sort((a,b)=>a.from.localeCompare(b.from)),last=ordered.at(-1),first=ordered[0];
 const contiguous=!!first&&last?.to===snapshot&&ordered.every((p,i)=>p.complete&&(!i||cycleDay(ordered[i-1].to,1)===p.from))&&archive.rows.filter(r=>r.date>=first.from&&r.date<=snapshot).every(r=>currentIds.has(r.accountId));
 const movement=ordered.reduce((n,p)=>n+minor(p.rawMovement),0);
 const current=usable?historicalBalanceAt(state,archive,bank,snapshot):null;
 const snap=accountingBank(state,bank),anchors=(state.accountingOpenings||[]).filter(a=>snap&&a.scope===snap.scope&&a.saving===snap.saving);
 // Only an independently observed bank snapshot may override a reconstruction.
 const balanceFor=(date,derived)=>{
  const a=anchors.find(x=>x.from===cycleDay(date,1)&&x.source==="previous-bank-snapshot"&&Number.isSafeInteger(x.amount));
  if(!a)return derived;
  const difference=Number.isFinite(derived?.free)?a.amount-minor(derived.free):null;
  return {date,free:a.amount/100,estimated:false,source:a.source,reconciliationDifference:difference===null?null:difference/100};
 };
 const withBalances=cashRows.map(p=>{
  const openingDate=cycleDay(p.from,-1);
  const openingBalance=balanceFor(openingDate,historicalBalanceAt(state,archive,bank,openingDate));
  const derived=historicalClosing(state,archive,bank,p,today);
  const closingBalance=p.open?derived:balanceFor(p.to,derived);
  const future=state.pendingBankSnapshot,known=new Set((archive.rows||[]).filter(r=>!r.accountingManual).map(r=>r.id));
  const futureRows=p.open&&closingBalance?.date===snapshot&&future?.date===snapshot&&future.futureComplete===true?[...new Map((future.futureBooked||[]).filter(r=>currentIds.has(r.accountId)&&!known.has(r.ref)).map(r=>[r.ref,r])).values()]:[];
  const futureMovement=futureRows.reduce((n,r)=>n+r.amount,0),futurePaymentMovement=futureRows.filter(r=>r.accountId!==snap?.saving).reduce((n,r)=>n+r.amount,0);
  const reconciliationDifference=Number.isFinite(openingBalance?.free)&&Number.isFinite(closingBalance?.free)?(minor(closingBalance.free)-minor(openingBalance.free)-minor(p.paymentMovement)-futurePaymentMovement)/100:null;
  const householdReconciliationDifference=Number.isFinite(openingBalance?.booked)&&Number.isFinite(closingBalance?.booked)?(minor(closingBalance.booked)-minor(openingBalance.booked)-minor(p.rawMovement)-futureMovement)/100:null;
  return {...p,openingBalance,closingBalance,futureMovement:futureMovement/100,futurePaymentMovement:futurePaymentMovement/100,reconciliationDifference,householdReconciliationDifference};
 });
 return {periods:withBalances,balance:current?.booked??null,freeBalance:current?.free??null,asOf:current?.date??null,from:first?.from||null,to:last?.to||null,opening:usable&&contiguous?historicalBalanceAt(state,archive,bank,cycleDay(first.from,-1))?.booked??null:null,openingVerified:false};
}

// Calendar-year reporting is independent of salary cycles, forecasts and the currently selected Budget month.
// All amounts in this API are integer øre. The shared classifier remains the source of financial meaning.
// Effective-dated savings roles: the owner confirmed the existing manual designation
// from 2026-12-07. Subsequent changes are recorded prospectively.
function calendarSavingsTimeline(state){
 if(Array.isArray(state.savingsDesignationHistory))return state.savingsDesignationHistory.filter(x=>x&&typeof x.from==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x.from)&&(x.accountId===null||typeof x.accountId==="string")).slice().sort((a,b)=>a.from.localeCompare(b.from));
 const legacy=state.manualSavingsAccountId;
 return legacy?[{accountId:legacy,from:"2026-12-07"}]:[];
}
function recordSavingsDesignation(state,id,from){
 const timeline=calendarSavingsTimeline(state),last=timeline.at(-1);
 if(last?.accountId!==(id||null)&&(!last||from>=last.from)){
  if(last?.from===from)timeline.pop();
  timeline.push({accountId:id||null,from});
 }
 state.savingsDesignationHistory=timeline;
}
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
// History starts on the owner's chosen reporting date. Raw archives are retained.
const HISTORY_REPORTING_START="2026-12-01";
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
  if(!r.id||!r.accountId||!Number.isFinite(r.amount)||!Number.isSafeInteger(minor(r.amount))||r.accountingManual){bad(r.date);continue;}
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

function carryCashBaseline(state,result){
 const base=state.cashBaseline,snap=result.balanceData;
 if(!base?.complete||!snap||base.sessionTag!==snap.sessionTag||result.skipped||result.unidentified||result.requestedFrom>base.from||!snap.accounts.every(a=>a.booked&&a.booked.date===result.to)||snap.accounts.length!==snap.expectedCount)return;
 const info=cycleInfo(internalClean(state,{rows:[]}).state,result.to),from=info.ready?info.periods.at(-1)?.from:monthAt(monthIndex(result.to));
 if(!from||from<=base.from||base.through>=from)return;
 const excluded=excludedAccountIds(state),ids=snap.accounts.filter(a=>!excluded.has(a.id)).map(a=>a.id).sort().join("|");if(ids!==base.accounts)return;
 const raw=result.all.filter(r=>r.date>=base.from&&r.date<from&&!excluded.has(r.accountId)),seen=new Map(raw.map(r=>[r.key,r]));
 if(!base.entries.every(x=>{const r=seen.get(x.id);return r&&r.date===x.date&&minor(-r.amount)===x.amount;}))return;
 const closing=base.opening+raw.reduce((n,r)=>n+minor(r.amount),0);
 state.closedCash=[...(state.closedCash||[]).filter(x=>x.from!==base.from),{from:base.from,to:cycleDay(from,-1),closing:closing/100,carriedAt:snap.fetchedAt}].slice(-24);
 state.cashBaseline={from,through:cycleDay(from,-1),sessionTag:snap.sessionTag,accounts:ids,complete:true,fetchedAt:base.fetchedAt,opening:closing,entries:[],carried:true};
}
function financeInsights(periods,monthAt,monthIndex,cycleDay,minor){
 const ordered=[...periods].sort((a,b)=>a.from.localeCompare(b.from));
 const valid=p=>!p.open&&p.complete&&[p.income,p.expense,p.savings,p.spending,p.result,p.fixedExpense].every(Number.isFinite)&&Date.parse(p.to)>=Date.parse(p.from)&&Date.parse(p.to)-Date.parse(p.from)<=39*86400000&&Date.parse(p.to)-Date.parse(p.from)>=19*86400000;
 const closed=ordered.filter(p=>!p.open);
 const latest=[];
 for(let i=closed.length-1;i>=0&&latest.length<12;i--){
  const p=closed[i];
  if(!valid(p)||latest.length&&(cycleDay(p.to,1)!==latest[0].from||monthIndex(latest[0].month)!==monthIndex(p.month)+1))break;
  latest.unshift(p);
 }
 const sum=(ps,k)=>ps.reduce((n,p)=>n+minor(p[k]),0);
 const days=ps=>ps.reduce((n,p)=>n+Math.round((Date.parse(p.to)-Date.parse(p.from))/86400000)+1,0);
 const metrics=ps=>{
  if(!ps.length)return null;
  const income=sum(ps,"income"),saving=sum(ps,"savings"),expense=sum(ps,"fixedExpense"),result=sum(ps,"result"),spending=sum(ps,"spending");
  return {count:ps.length,from:ps[0].from,to:ps.at(-1).to,savingsRate:income>0?100*saving/income:null,fixedShare:income>0?100*expense/income:null,averageResult:Math.round(result/ps.length)/100,dailySpending:Math.round(spending/days(ps))/100,averageFixed:Math.round(expense/ps.length)/100,averageSpending:Math.round(spending/ps.length)/100,averageIncome:Math.round(income/ps.length)/100,hasAdjustments:ps.some(p=>(p.reportingAdjustments||[]).length>0)};
 };
 const trend=latest.length>=6?{recent:metrics(latest.slice(-3)),previous:metrics(latest.slice(-6,-3))}:null;
 return {metrics:metrics(latest.slice(-3)),trend,periods:latest.map(p=>({month:p.month,from:p.from,to:p.to,result:p.result,spending:p.spending,fixedExpense:p.fixedExpense})),available:latest.length};
}

function paymentChanges(state,info,today,monthAt,monthIndex,minor,privatePurchaseMask){
 const period=info.ready?info.periods.at(-1):{from:monthAt(monthIndex(today)),to:today};
 if(!period)return [];
 const movedKeys=new Set(state.insightMovedKeys||[]);
 return (state.agreements||[]).filter(a=>a.active&&a.kind==="expense"&&a.method!=="net"&&[1,3,6,12].includes(a.cadence)&&!(a.samples||[]).some(x=>privatePurchaseMask(state,x.key)!==null||movedKeys.has(x.key))).flatMap(a=>{
  const samples=(a.samples||[]).filter(x=>x.date<=today&&Number.isFinite(x.amount)&&!(a.uncertain||[]).includes(monthAt(monthIndex(x.date)))).sort((a,b)=>a.date.localeCompare(b.date));
  const latest=samples.at(-1),previous=samples.at(-2);
  if(!latest||!previous||latest.date<period.from||latest.date>period.to||monthIndex(latest.date)-monthIndex(previous.date)!==a.cadence)return [];
  const change=minor(latest.amount)-minor(previous.amount);
  if(!change)return [];
  const baseline=samples.slice(-4,-1);
  const stable=baseline.length===3&&baseline.every((x,i)=>minor(x.amount)===minor(previous.amount)&&monthIndex(latest.date)-monthIndex(x.date)===(3-i)*a.cadence);
  return [{id:a.id,name:a.name,previous:previous.amount,actual:latest.amount,change:change/100,date:latest.date,cadence:a.cadence,stable,annualImpact:stable?change*(12/a.cadence)/100:null}];
 }).sort((a,b)=>Math.abs(b.change)-Math.abs(a.change));
}

function comparisonWindows(range,activePeriod,info,today,monthAt,monthIndex,cycleDay){
 const elapsed=Math.round((Date.parse(range.to)-Date.parse(range.from))/86400000)+1;
 const windows=[];
 if(elapsed<1)return windows;
 if(activePeriod){
  const at=info.periods.findIndex(p=>p.month===activePeriod.month&&p.from===activePeriod.from);
  if(at<0||(!activePeriod.open&&(elapsed<20||elapsed>40))||(activePeriod.open&&elapsed>40))return windows;
  for(let i=at-1;i>=0&&windows.length<12;i--){
   const p=info.periods[i],next=info.periods[i+1],length=Math.round((Date.parse(p.to)-Date.parse(p.from))/86400000)+1;
   if(p.open||length<20||length>40||cycleDay(p.to,1)!==next.from||monthIndex(next.month)!==monthIndex(p.month)+1||(activePeriod.open&&length<elapsed))break;
   windows.push({from:p.from,to:activePeriod.open?cycleDay(p.from,elapsed-1):p.to});
  }
 }else{
  const m=monthIndex(range.from),fullEnd=cycleDay(monthAt(m+1),-1);
  if(range.from!==monthAt(m)||range.to>fullEnd||(range.to!==fullEnd&&range.to!==today))return windows;
  const full=range.to===fullEnd;
  for(let i=1;i<=12;i++){
   const from=monthAt(m-i),end=cycleDay(monthAt(m-i+1),-1),to=full?end:cycleDay(from,elapsed-1);
   if(to>end)break;
   windows.push({from,to});
  }
 }
 return windows;
}

function spendingInsights(range,activePeriod,info,today,blocks,viewRows,monthAt,monthIndex,cycleDay,coversSpendingRange,minor){
 if(!coversSpendingRange(blocks,range.from,range.to,monthAt,monthIndex,cycleDay))return {reason:"coverage",options:[],individual:[]};
 const windows=comparisonWindows(range,activePeriod,info,today,monthAt,monthIndex,cycleDay);
 if(!windows.length)return {reason:"period",options:[],individual:[]};
 function aggregate(w){
  const categories=new Map(),merchants=new Map();let total=0,hidden=false;
  for(const r of viewRows){
   if(!countedSpending(r)||r.date<w.from||r.date>w.to||!Number.isFinite(r.amount))continue;
   const n=minor(r.amount);total+=n;
   if(r.privateMask===1||r.privateMask===-1)hidden=true;
   categories.set(r.category,(categories.get(r.category)||0)+n);
   const id=JSON.stringify([r.category,r.merchantId||r.merchant||"unknown"]),m=merchants.get(id)||{category:r.category,name:r.merchant||"Ukendt",amount:0};
   m.amount+=n;merchants.set(id,m);
  }
  return {total,categories,merchants,hidden};
 }
 const current=aggregate(range),history=[];
 for(const w of windows){
  if(!coversSpendingRange(blocks,w.from,w.to,monthAt,monthIndex,cycleDay))break;
  history.push({...w,...aggregate(w)});
 }
 const difference=(a,b)=>({current:a/100,baseline:Math.round(b)/100,change:(a-Math.round(b))/100,percent:b>0?100*(a-b)/b:null});
 function option(ps,key,count){
  const n=ps.length,base=ps.reduce((sum,p)=>sum+p.total,0)/n,hidden=current.hidden||ps.some(p=>p.hidden);
  const merchantKeys=hidden?[]:[...new Set([...current.merchants.keys(),...ps.flatMap(p=>[...p.merchants.keys()])])];
  const byCategory=new Map();
  for(const id of merchantKeys){
   const m=current.merchants.get(id)||ps.find(p=>p.merchants.has(id)).merchants.get(id);
   const a=current.merchants.get(id)?.amount||0,b=ps.reduce((sum,p)=>sum+(p.merchants.get(id)?.amount||0),0)/n;
   const list=byCategory.get(m.category)||[];list.push({name:m.name,...difference(a,b)});byCategory.set(m.category,list);
  }
  const categories=hidden?[]:[...new Set([...current.categories.keys(),...ps.flatMap(p=>[...p.categories.keys()])])].map(category=>{
   const a=current.categories.get(category)||0,b=ps.reduce((sum,p)=>sum+(p.categories.get(category)||0),0)/n;
   return {category,...difference(a,b),merchants:(byCategory.get(category)||[]).sort((a,b)=>Math.abs(b.change)-Math.abs(a.change)||a.name.localeCompare(b.name))};
  }).sort((a,b)=>Math.abs(b.change)-Math.abs(a.change));
  return {key,count,from:ps.at(-1).from,to:ps[0].to,...difference(current.total,base),categories,categoriesHidden:hidden};
 }
 const options=[1,3,6,12].filter(n=>history.length>=n).map(n=>option(history.slice(0,n),String(n),n));
 // Individual periods use precisely the same validated windows as the averages.
 const individual=history.map(p=>option([p],"period:"+p.from,1));
 return {reason:options.length?null:"coverage",options,individual,mode:activePeriod?.open||(!activePeriod&&range.to!==cycleDay(monthAt(monthIndex(range.from)+1),-1))?"elapsed":"full"};
}
function priceChanges(state,info,today){
 const period=info.ready?info.periods.at(-1):{from:monthAt(monthIndex(today)),to:today};
 return (state.agreements||[]).filter(a=>a.active&&a.kind==="expense"&&a.method!=="net").flatMap(a=>{
  const samples=(a.samples||[]).filter(x=>x.date<=today&&!(a.uncertain||[]).includes(monthAt(monthIndex(x.date)))).sort((a,b)=>a.date.localeCompare(b.date));
  const latest=samples.at(-1),previous=samples.at(-2);
  if(!latest||!previous||latest.date<period.from||latest.date>period.to)return [];
  const change=minor(latest.amount)-minor(previous.amount);
  return Math.abs(change)>=100?[{id:a.id,name:a.name,previous:previous.amount,actual:latest.amount,change:change/100,date:latest.date}]:[];
 });
}


// Display-only privacy preferences. The signed transaction and all ledger calculations remain intact.
function privatePurchaseMask(state,id){
 const value=state.privatePurchases?.[id];
 return value===-1||value===1?value:null;
}
function privatePurchaseEligible(state,r,ledger){
 if(!r||r.sharedBoundary||!Number.isFinite(r.amount)||r.amount<=0||r.transfer||r.possibleInternal||internalKeySet(state).has(r.id)||financingKeys(state).has(r.id))return false;
 if((state.agreements||[]).some(a=>(a.samples||[]).some(x=>x.key===r.id)))return false;
 return !(ledger.rows||[]).some(x=>x.fingerprint===r.id);
}
function setPurchasePrivacy(state,row,ledger,hidden,offset){
 if(typeof hidden!=="boolean")throw new SafeError(400,"Ugyldigt valg.");
 const flags={...(state.privatePurchases||{})};
 if(hidden){
  if(!privatePurchaseEligible(state,row,ledger))throw new SafeError(400,"Vælg en almindelig bogført udgift i Forbrug.");
  if(privatePurchaseMask(state,row.id)===null){
   if(Object.keys(flags).length>=5000)throw new SafeError(409,"For mange skjulte køb.");
   flags[row.id]=offset===-1?-1:1;
  }
 }else delete flags[row.id];
 state.privatePurchases=flags;
}

function spendView(state:any,rows:any[],ledger:any,range:any,analysis:any=null){
 const internal=internalKeySet(state),financing=financingKeys(state);
 const fixed=new Set((state.agreements||[]).flatMap((a:any)=>(a.samples||[]).map((r:any)=>r.key)));
 const receipts=new Set((ledger.rows||[]).filter((r:any)=>r.confirmed&&r.fingerprint).map((r:any)=>r.fingerprint));
 const moved=new Set((ledger.rows||[]).filter(r=>r.confirmed&&r.fromSpending&&r.fingerprint).map(r=>r.fingerprint));
 const rules=state.spendRules||{},overrides=state.spendOverrides||{};
 const accounts=new Map<string,number>(),seen=new Set<string>(),out=[];
 const source=rows.slice();
 // Refunds reduce spending when received, including refunds of previously moved purchases.
 if(analysis)for(const x of analysis.links.values())if(x.refund.date>=range.from&&x.refund.date<=range.to)source.push({...x.refund,date:x.refund.date,bookingDate:x.refund.date,merchant:x.original.merchant,merchantId:x.original.merchantId,category:overrides[x.original.id]||rules[x.original.merchantId]||x.original.category,refundOf:x.original.id,attributedRefund:true});
 for(const r of source){
  if(r.amount<0&&!r.attributedRefund&&(!r.refund||analysis?.links?.has(r.id)))continue;
  if(seen.has(r.id)||r.date<range.from||r.date>range.to)continue;seen.add(r.id);accounts.set(r.accountId,r.account);
  if(r.accountingClass==="extra-income"||r.accountingClass==="released-savings"||r.accountingClass==="internal-transfer"||r.accountingClass==="gift"||r.accountingClass==="other-receipt"||r.sharedBoundary||fixed.has(r.id)||moved.has(r.id)||financing.has(r.id)||r.accountId===(state.manualSavingsAccountId||state.savingsAccountId))continue;
  let cat=r.attributedRefund?r.category:overrides[r.id]||rules[r.merchantId]||r.category;
  if(r.accountingClass==="spending"&&(!cat||cat==="Ikke forbrug"))cat="Øvrigt";
  const knownIds=new Set((state.bankBalances?.accounts||[]).map(a=>a.id).filter(id=>!excludedAccountIds(state).has(id)));
   const knownTarget=knownIds.size?accountingTransferTarget(r,knownIds):null;
   const excluded=cat==="Ikke forbrug"||!!knownTarget||(!knownIds.size&&(r.transfer||r.possibleInternal||internal.has(r.id)));
  
  out.push({...r,category:cat,excluded,alreadyBudgeted:receipts.has(r.id),privateMask:privatePurchaseMask(state,r.refundOf||r.id),canUndisclose:privatePurchaseEligible(state,r,ledger)&&!r.attributedRefund});
 }
 return {rows:out.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id)),accounts:[...accounts].map(([id,n])=>({id,name:"Konto "+n}))};
}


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
async function seedCashBaseline(u,state){
 if(!state.spendingEnabled||!state.bankBalances?.fetchedAt||!state.lastFetch?.to)return;
 const date=state.lastFetch.to,info=cycleInfo(internalClean(state,{rows:[]}).state,date);
 const range={from:info.ready?info.periods.at(-1).from:monthAt(monthIndex(date)),to:date};
 const snap=state.bankBalances,bank=balanceSummary(state,{allowed:true,tag:snap.sessionTag},true);
 const base=state.cashBaseline;
 const blocks=await rpc("l2c_spending_get",{p_owner:u,p_from:monthAt(monthIndex(range.from)),p_to:monthAt(monthIndex(range.to))});
 const decoded=(blocks||[]).map(p=>({...unseal(p.state),month:p.month}));
 const data=cashInputs(state,decoded.flatMap(p=>p.rows||[]),range,bank,decoded);
 if(!data?.complete||data.tx.length>5000)return;
 const tx=new Map(data.tx.map(r=>[r.id,r]));
 if(base?.complete&&base.from===range.from&&base.sessionTag===snap.sessionTag&&base.accounts===data.accounts&&Array.isArray(base.entries)&&base.entries.every(r=>{const x=tx.get(r.id);return x&&x.date===r.date&&minor(x.amount)===r.amount;}))return;
 state.cashBaseline={from:range.from,through:range.to,sessionTag:snap.sessionTag,accounts:data.accounts,complete:true,fetchedAt:snap.fetchedAt,opening:Math.round(bank.bookedTotal*100)-data.movement,entries:data.tx.map(r=>({id:r.id,date:r.date,amount:Math.round(r.amount*100)}))};
}

function budgetBalanceBridge(state,ledger,rows,view,b,range,bank,coverage){
 if(!b||!bank?.enabled||bank.bookedTotal==null||!bank.fetchedAt)return null;
 const fetch=state.lastFetch;
 if(!fetch||fetch.requestedFrom>range.from||fetch.to!==range.to||!coverage.length||coverage.some(p=>p.checkedThrough!==range.to)||coverage.length!==monthIndex(range.to)-monthIndex(range.from)+1)return {ready:false,reason:"Saldo og posteringer dækker ikke sikkert samme periode."};
 if(bank.accounts.some(a=>a.booked?.date!==range.to))return {ready:false,reason:"Bogført saldo har en anden dato end posteringerne."};
 const cents=n=>Math.round(Number(n)*100),money=n=>n/100;
 const unique=new Map(rows.filter(r=>r.date>=range.from&&r.date<=range.to).map(r=>[r.id,r]));
 const internal=internalKeySet(state),fixed=new Map(),manual=new Map();
 for(const a of state.agreements||[])for(const x of a.samples||[])if(!internal.has(x.key)||a.kind==="savings")fixed.set(x.key,a.kind);
 for(const r of ledger.rows||[])if(r.confirmed&&r.fingerprint)manual.set(r.fingerprint,r.kind);
 const consumed=new Map(view.rows.filter(r=>!r.excluded).map(r=>[r.id,r]));
 const financing=financingKeys(state),cash={income:0,expense:0,savings:0,spending:0,other:0,internal:0,financing:0};
 for(const r of unique.values()){
  const n=-cents(r.amount),kind=fixed.get(r.id)||manual.get(r.id);
  if(financing.has(r.id))cash.financing+=n;
  else if(internal.has(r.id)||r.transfer||r.possibleInternal)cash.internal+=n;
  else if(kind&&["income","expense","savings"].includes(kind))cash[kind]+=n;
  else if(consumed.has(r.id))cash.spending+=n;
  else cash.other+=n;
 }
 const spend=view.rows.filter(r=>!r.excluded&&!r.alreadyBudgeted).reduce((n,r)=>n+cents(r.amount),0);
 const estimate=cents(b.income)-cents(b.expense)-cents(b.savings)-spend;
 const movement=Object.values(cash).reduce((n,v)=>n+v,0);
 const opening=cents(bank.bookedTotal)-movement;
 const adjustments=[
  {label:"Bogførte indtægter kontra budget",amount:money(cash.income-cents(b.income))},
  {label:"Bogførte faste udgifter kontra budget",amount:money(cash.expense+cents(b.expense))},
  {label:"Opsparing kontra samlet banksaldo",amount:money(cash.savings+cents(b.savings))},
  {label:"Bogført forbrug kontra budgetfradrag",amount:money(cash.spending+spend)},
  {label:"Finansiering",amount:money(cash.financing)},
  {label:"Andre bankbevægelser uden for budgettet",amount:money(cash.other)},
  {label:"Netto af interne og usikre overførsler",amount:money(cash.internal)}
 ];
 return {ready:true,estimate:money(estimate),booked:bank.bookedTotal,difference:money(cents(bank.bookedTotal)-estimate),movement:money(movement),opening:money(opening),adjustments,provisional:true,incomplete:!!fetch.skipped||!!fetch.unidentified,from:range.from,to:range.to};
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

function auditSnapshot(state,archive,ledger,info,range,bank,combined,view,analysis,trace,cash,closing,coverage,history,exportFrom,minor,privatePurchaseMask,financingKeys,internalKeySet,chooseSavingsAccount,spendCategories,spendProviders){
 const excluded=new Set(state.excludedAccountIds||[]),accounts=(bank.accounts||[]).filter(a=>!excluded.has(a.id));
 const accountAliases=new Map(accounts.map((a,i)=>[a.id,"A"+(i+1)]));
 const savingId=chooseSavingsAccount(accounts,state.savingsAccountId,state.manualSavingsAccountId);
 const aliases=new Map(),alias=(id)=>{if(!id)return null;if(!aliases.has(id))aliases.set(id,"T"+(aliases.size+1));return aliases.get(id);};
 const knownProviders=new Set(spendProviders.map(x=>x[1]));
 const agreements=new Map((state.agreements||[]).map((a,i)=>[a.id,"B"+(i+1)]));
 const agreementByReceipt=new Map(),manualByReceipt=new Map(),fin=financingKeys(state),internal=internalKeySet(state);
 for(const a of state.agreements||[])for(const x of a.samples||[])agreementByReceipt.set(x.key,{id:a.id,kind:a.kind});
 for(const r of ledger.rows||[])if(r.confirmed&&r.fingerprint)manualByReceipt.set(r.fingerprint,r);
 const fullView=spendView(state,archive.rows,ledger,{from:exportFrom,to:range.to},analysis);
 const visible=new Map((fullView.rows||[]).map(r=>[r.id,r]));
 const hidden=(id)=>privatePurchaseMask(state,id)!==null;
 const redacted=(r)=>hidden(r.id)||hidden(analysis?.links?.get(r.id)?.original?.id);
 const category=r=>{const c=(state.spendOverrides||{})[r.id]||(state.spendRules||{})[r.merchantId]||r.category;return spendCategories.includes(c)?c:"Øvrigt";};
 const transactionRows=[],privateAggregate=new Map(),unknown={count:0};
 const classify=bookedClassifier(state,ledger,bank,analysis,"household"),counted=new Set(fullView.rows.filter(countedSpending).map(r=>r.id));
 const ownAliases=new Map([...excluded].map((id,i)=>[id,"P"+(i+1)]));
 const accountLabel=id=>accountAliases.get(id)||ownAliases.get(id)||null;
 for(const r of new Map((archive.rows||[]).filter(r=>r.date>=exportFrom&&r.date<=range.to).map(r=>[r.id,r])).values()){
  if(!r.id||excluded.has(r.accountId))continue;
  if(!accountAliases.has(r.accountId)||!Number.isFinite(r.amount)){unknown.count++;continue;}
  const a=agreementByReceipt.get(r.id),m=manualByReceipt.get(r.id),v=visible.get(r.id),link=analysis?.links?.get(r.id);
  const bookedClass=classify(r,counted),classification=r.accountingClass|| (bookedClass.bucket==="internal"||bookedClass.uncertain?"internal_or_uncertain":bookedClass.bucket==="income"&&r.sharedBoundary?"shared_boundary":bookedClass.bucket==="income"&&bookedClass.other?"other_credit":bookedClass.bucket==="expense"&&m?.fromSpending?"moved_to_budget":bookedClass.bucket==="spending"&&link?"refund":bookedClass.bucket);
  const amount=-minor(r.amount);
  if(redacted(r)){
   const period=info.ready?info.periods.find(p=>r.date>=p.from&&r.date<=p.to)?.month:r.date.slice(0,7)+"-01";
   const key=period||"outside_budget",g=privateAggregate.get(key)||{period:key,count:0,netCents:0};g.count++;g.netCents+=amount;privateAggregate.set(key,g);continue;
  }
  transactionRows.push({ref:alias(r.id),account:accountAliases.get(r.accountId),date:r.date,amountCents:amount,classification,category:category(r),provider:!r.sharedBoundary&&knownProviders.has(r.merchant)?r.merchant:null,agreement:a?agreements.get(a.id):null,alreadyBudgeted:!!v?.alreadyBudgeted,excludedFromSpending:!!v?.excluded,shownInSpending:!!v&&countedSpending(v),spendingAttributedDate:v?.date||null,movedToBudget:!!m?.fromSpending,autoSingleExpense:!!m?.autoSingleExpense,refundOf:link&&!hidden(link.original.id)?alias(link.original.id):null,refundAttributedTo:link?.original?.date||null,transferEvidence:{internal:!!r.internalExact,possible:!!r.possibleInternal,external:!!r.externalExact,transfer:!!r.transfer,remembered:internal.has(r.id),target:accountLabel(r.targetAccountId),paired:accountLabel(r.pairedAccountId)},review:(()=>{
   const e=destinationEvidence(state,r,hash);
   const name=ownerNameLabel(r,hash,budgetText)?"Simon":budgetText(r.merchant)==="til"?"Til":null;
   const loan=loanRepaymentClue(r);
   if(!name&&!loan&&!r.transfer&&!r.possibleInternal&&!internal.has(r.id)&&!r.sharedBoundary&&e.status==="missing")return null;
   return {label:name,loan,destination:e.status,destinationAccount:accountLabel(e.target),explicitText:e.explicitText,structured:e.structured,ownerReturn:!!r.ownerAssumedReturn,person:r.ownerAssumedReturn?(r.privateSourceId==="owner-return-josefine"?"Josefine":"Simon"):null,recoveredDestination:!!r.recoveredDestination};
  })()});
 }
 const agreementRows=(combined.rows||[]).map(r=>({ref:agreements.get(r.id)||null,kind:r.kind,method:r.method,cadence:r.cadence,expectedCents:Number.isFinite(r.expected)?minor(r.expected):null,actualCents:Number.isFinite(r.actual)?minor(r.actual):null,uncertain:!!r.uncertain,manualConfirmation:!!r.manualConfirmation}));
 const manualRows=(combined.manual||[]).map(r=>({kind:r.kind,autoSingleExpense:!!r.autoSingleExpense,amountCents:minor(r.amount),confirmed:!!r.confirmed,recurring:!!r.recurring,matchedAgreement:agreements.get(r.matched)||null,fromSpending:!!r.fromSpending,bookingDate:r.bookingDate||null,refundCents:minor(r.refundAmount||0)}));
 const centsOrNull=n=>Number.isFinite(n)?minor(n):null;
 const hist=(history?.periods||[]).filter(p=>p.to>=exportFrom).map(p=>({month:p.month,from:p.from,to:p.to,complete:!!p.complete,open:!!p.open,incomeCents:centsOrNull(p.income),expenseCents:centsOrNull(p.expense),savingsCents:centsOrNull(p.savings),spendingCents:centsOrNull(p.spending),resultCents:centsOrNull(p.result),classificationDifferenceCents:centsOrNull(p.classificationDifference),reportedResultCents:centsOrNull(p.reportedResult),rawMovementCents:centsOrNull(p.rawMovement),internalMovementCents:centsOrNull(p.internalMovement),financingMovementCents:centsOrNull(p.financingMovement),refundTimingCents:centsOrNull(p.refundTiming),adjustmentCents:centsOrNull(p.adjustment),openingBalanceCents:centsOrNull(p.openingBalance?.booked),closingBalanceCents:centsOrNull(p.closingBalance?.booked),reportingAdjustmentCents:(p.reportingAdjustments||[]).reduce((n,a)=>n+minor(a.amount),0)}));
 return {schema:"learn2count-owner-audit-v1",currency:"DKK",unit:"integer øre; transaction credits positive, debits negative",createdAt:new Date().toISOString(),exportFrom,exportTo:range.to,budgetPeriod:{from:range.from,to:range.to,month:combined.month},scope:{excludedPrivateAccounts:excluded.size,knownSharedAccounts:accounts.length,unknownAccountOrInvalidRowsOmitted:unknown.count,ownerAssumedReturns:(archive.rows||[]).filter(r=>r.ownerAssumedReturn&&r.date>=exportFrom&&r.date<=range.to).reduce((a,r)=>({count:a.count+1,outgoingCents:a.outgoingCents+minor(r.amount)}),{count:0,outgoingCents:0}),privatePurchases:"Aggregated per budget period; no individual details",identifiers:"Export-local aliases only; no bank text or credentials"},snapshot:{bookedTotalCents:centsOrNull(bank.bookedTotal),expectedAccountCount:bank.expectedCount??null,fetchedAt:bank.fetchedAt||null,lastSync:state.lastSync||null,accounts:accounts.map(a=>({ref:accountAliases.get(a.id),isSavings:a.id===savingId,bookedCents:centsOrNull(a.booked?.amount),bookedDate:a.booked?.date||null,availableCents:centsOrNull(a.available?.amount)}))},currentCalculation:trace,cash:cash?{ready:!!cash.ready,independent:!!cash.independent,openingCents:centsOrNull(cash.opening),movementCents:centsOrNull(cash.movement),actualCents:centsOrNull(cash.actual),bookedCents:centsOrNull(cash.booked),differenceCents:centsOrNull(cash.difference),priorEstimateDifferenceCents:centsOrNull(cash.priorEstimateDifference),forecastCents:centsOrNull(cash.forecast),pending:cash.pending?Object.fromEntries(["income","expense","savings"].map(k=>[k,centsOrNull(cash.pending[k])])):null,from:cash.from||null,to:cash.to||null}:null,closing:closing?{date:closing.date,bookedCents:centsOrNull(closing.booked),freeCents:centsOrNull(closing.free),protectedCents:centsOrNull(closing.protected),estimated:!!closing.estimated}:null,coverage:coverage.filter(b=>b.month>=exportFrom.slice(0,7)+"-01"&&b.month<=range.to.slice(0,7)+"-01").map(b=>({month:b.month,requestedFrom:b.requestedFrom||null,checkedThrough:b.checkedThrough||null,skipped:b.skipped||0,unidentified:b.unidentified||0})),budgetAgreements:agreementRows,manualBudgetRows:manualRows,history:hist,transactions:transactionRows,undisclosedTotals:[...privateAggregate.values()]};
}

// Common accounting in integer øre. A missing opening or available balance remains unknown.
function accountingCore(x){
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
function accountingBank(state,bank){
 const accounts=bank?.accounts||[];
 if(!bank?.enabled||!bank.fetchedAt||accounts.length!==bank.expectedCount||!accounts.length||new Set(accounts.map(a=>a.id)).size!==accounts.length||!accounts.every(a=>Number.isFinite(a.booked?.amount)&&a.booked.date)||new Set(accounts.map(a=>a.booked.date)).size!==1)return null;
 const saving=chooseSavingsAccount(accounts,state.savingsAccountId,state.manualSavingsAccountId);
 if(!saving)return null;
 const free=accounts.filter(a=>a.id!==saving);
 if(!free.length)return null;
 const booked=free.reduce((n,a)=>n+minor(a.booked.amount),0);
 const available=free.every(a=>Number.isFinite(a.available?.amount)&&(a.available.type==="ITAV"||a.available.date===a.booked.date))?free.reduce((n,a)=>n+Math.min(minor(a.available.amount),minor(a.booked.amount)),0):null;
 return {booked,available,saving,scope:accounts.map(a=>a.id).sort().join("|"),date:accounts[0].booked.date,fetchedAt:bank.fetchedAt};
}
function accountingTransferTarget(r,ids){
 if(r.sharedBoundary||r.externalExact)return null;
 const target=r.targetAccountId||r.pairedAccountId;
 return target&&target!==r.accountId&&ids.has(target)&&(r.internalExact||r.transfer||r.possibleInternal)?target:null;
}
function accountingOpening(state,archive,bank,range,snap){
 const previous=(state.accountingOpenings||[]).find(x=>x.from===range.from&&x.scope===snap.scope&&x.saving===snap.saving&&x.source==="previous-bank-snapshot");
 if(previous&&Number.isSafeInteger(previous.amount))return {amount:previous.amount,source:previous.source,anchoredAt:previous.anchoredAt||null};
 // A previously derived opening is not independent evidence. Reconstruct it
 // from the latest complete booked archive; never silently reuse stale estimates.
 if((archive.rows||[]).some(r=>r.accountingManual&&r.date>=range.from&&r.date<=snap.date))return {amount:null,source:"missing",anchoredAt:null};
 const old=historicalBalanceAt(state,archive,bank,cycleDay(range.from,-1));
 return old&&Number.isFinite(old.free)?{amount:minor(old.free),source:"derived",anchoredAt:snap.fetchedAt}:{amount:null,source:"missing",anchoredAt:null};
}
// Owner-selected one-off classifications and temporary missing booked entries.
function accountingManualCandidates(entry,rows){
 return rows.filter(r=>r.id!==entry.id&&!r.accountingManual&&r.accountId===entry.accountId&&r.date===entry.date&&Number.isFinite(r.amount)&&-minor(r.amount)===entry.amount);
}
function matchAccountingManuals(state,rows){
 const entries=state.accountingManuals||[],claimed=new Set(entries.map(e=>e.matched).filter(Boolean));
 const pending=entries.filter(e=>!e.matched),choices=new Map(pending.map(e=>[e.id,accountingManualCandidates(e,rows).filter(r=>!claimed.has(r.id))]));
 for(const e of pending){
  const found=choices.get(e.id)||[];
  if(found.length!==1||pending.filter(other=>(choices.get(other.id)||[]).some(r=>r.id===found[0].id)).length!==1)continue;
  const r=found[0];e.matched=r.id;claimed.add(r.id);
  state.accountingClasses={...(state.accountingClasses||{}),[r.id]:{kind:e.amount>0?"extra-income":"spending",name:e.name}};
 }
}
function accountingScope(scope,original){
 const classes=original.accountingClasses||{},accounts=original.bankBalances?.accounts||[];
 const excluded=excludedAccountIds(original),scopedAccounts=accounts.filter(a=>!excluded.has(a.id)),ids=new Set(scopedAccounts.map(a=>a.id));
 const saving=chooseSavingsAccount(scopedAccounts,original.savingsAccountId,original.manualSavingsAccountId);
 const source=scope.archive.rows||[],entries=original.accountingManuals||[],active=new Map();
 const lockedReceipts=new Set((scope.ledger?.rows||[]).filter(r=>r.confirmed&&r.fingerprint).map(r=>r.fingerprint)),salaryKeys=new Set((scope.state.agreements||[]).filter(a=>a.id===original.cycle?.salaryId).flatMap(a=>(a.samples||[]).map(s=>s.key)));
 for(const r of source){const cl=classes[r.id];if(cl&&ids.has(r.accountId)&&r.accountId!==saving&&!financingKeys(scope.state).has(r.id)&&!accountingTransferTarget(r,ids)&&!lockedReceipts.has(r.id)&&!salaryKeys.has(r.id)&&!r.refund&&privatePurchaseMask(original,r.id)===null&&((cl.kind==="extra-income"||cl.kind==="released-savings"||cl.kind==="gift"||cl.kind==="other-receipt")&&r.amount<0||cl.kind==="spending"&&r.amount>0||cl.kind==="internal-transfer"&&Number.isFinite(r.amount)&&r.amount!==0))active.set(r.id,cl);}
 const manualRows=[];
 for(const e of entries){
  if(e.matched||!ids.has(e.accountId)||e.accountId===saving)continue;
  // A newly imported equal bank row may already exist; do not add a second cash movement.
  const candidates=accountingManualCandidates(e,source);
  if(candidates.length)continue;
  const category="Øvrigt";
  manualRows.push({id:e.id,date:e.date,amount:-e.amount/100,accountId:e.accountId,account:scopedAccounts.findIndex(a=>a.id===e.accountId)+1,merchant:e.name,merchantId:hash("accounting-manual:"+e.id),category,description:e.name,externalExact:true,accountingManual:true,accountingClass:e.amount>0?"extra-income":"spending",transfer:false,possibleInternal:false,refund:false});
 }
 const rows=[...source.map(r=>{
  const cl=active.get(r.id);if(!cl)return r;
  return {...r,originalContribution:!!r.sharedBoundary,sharedBoundary:false,privateSourceId:null,transfer:false,possibleInternal:false,internalExact:false,externalExact:true,targetAccountId:null,pairedAccountId:null,accountingClass:cl.kind,accountingLabel:cl.name||null};
 }),...manualRows];
 const state={...scope.state,agreements:(scope.state.agreements||[]).map(a=>({...a,samples:(a.samples||[]).filter(r=>!active.has(r.key))})),suggestions:(scope.state.suggestions||[]).filter(a=>!(a.samples||[]).some(r=>active.has(r.key))),internalTransferKeys:(scope.state.internalTransferKeys||[]).filter(k=>!active.has(k))};
 return applyRawRoutes({...scope,state,archive:{...scope.archive,rows}},original,ids,saving);
}
function accountingEditableEntries(state,archive,ledger,range,bank){
 if(!range)return [];
 const snap=accountingBank(state,bank);if(!snap)return [];
 const ids=new Set((bank.accounts||[]).map(a=>a.id)),source=archive.rows||[],fin=financingKeys(state);
 const fixed=new Map();
 for(const a of state.agreements||[])for(const x of a.samples||[])fixed.set(x.key,a);
 const receipts=new Set((ledger.rows||[]).filter(r=>r.confirmed&&r.fingerprint).map(r=>r.fingerprint));
 return source.filter(r=>r.date>=range.from&&r.date<=range.to&&ids.has(r.accountId)&&r.accountId!==snap.saving&&!r.accountingManual&&!fin.has(r.id)&&!accountingTransferTarget(r,ids)&&!receipts.has(r.id)&&privatePurchaseMask(state,r.id)===null&&!r.refund&&(r.accountingClass||r.sharedBoundary||fixed.get(r.id)?.method==="net"||r.amount<0&&!fixed.has(r.id))).map(r=>({id:r.id,date:r.date,amount:-minor(r.amount),label:r.accountingLabel||r.merchant||"Bankpostering",source:fixed.get(r.id)?.name||null,kind:r.accountingClass||(r.sharedBoundary||fixed.get(r.id)?.method==="net"?"contribution":"other-receipt"),classified:!!r.accountingClass})).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,200);
}
function accountingManualList(state,archive,range,bank){
 const snap=accountingBank(state,bank);if(!snap||!range)return [];
 const ids=new Set((bank.accounts||[]).map(a=>a.id));
 return (state.accountingManuals||[]).filter(e=>ids.has(e.accountId)&&e.accountId!==snap.saving&&e.date>=range.from&&e.date<=range.to).map(e=>({id:e.id,date:e.date,amount:e.amount,name:e.name,status:e.matched?"matched":accountingManualCandidates(e,archive.rows||[]).length?"ambiguous":"pending"}));
}
async function accountingEdit(u,d,input,conn){
 if(!conn.connected||!d.state.spendingEnabled)throw new SafeError(409,"Forbind banken og aktivér Forbrug.");
 const today=budgetToday(),archive=await archiveAnalysis(u,d.state,monthAt(monthIndex(today)-23),today),rawLedger=await rpc("l2c_budget_ledger",{p_owner:u});
 rememberInternal(d.state,archive.rows);
 const scope=sharedScope(d.state,archive,rawLedger),bank=balanceSummary(d.state,await balanceSessionTag(u,true),true),snap=accountingBank(d.state,bank);
 if(!snap)throw new SafeError(409,"Hent en komplet banksaldo først.");
 const ids=new Set((bank.accounts||[]).map(a=>a.id)),action=input.action;
 if(action==="budget_cash_classify"){
  const row=scope.archive.rows.find(r=>r.id===input.id);
  if(!row||!ids.has(row.accountId)||row.accountId===snap.saving||financingKeys(scope.state).has(row.id)||accountingTransferTarget(row,ids)||privatePurchaseMask(scope.state,row.id)!==null||rawLedger.rows.some(r=>r.confirmed&&r.fingerprint===row.id))throw new SafeError(400,"Vælg en synlig postering på en fælles betalingskonto.");
  const a=scope.state.agreements.find(a=>(a.samples||[]).some(x=>x.key===row.id));
  if(a&&a.method!=="net"&&!d.state.accountingClasses?.[row.id])throw new SafeError(400,"En fast betalingsaftale skal ændres under aftalen.");
  const kind=input.kind;
  if(!["default","extra-income","spending"].includes(kind)||kind==="extra-income"&&row.amount>=0||kind==="spending"&&row.amount<=0)throw new SafeError(400,"Ugyldig klassificering.");
  const next={...(d.state.accountingClasses||{})};
  if(kind==="default")delete next[row.id];
  else next[row.id]={kind,name:typeof input.name==="string"&&input.name.trim()?input.name.trim().slice(0,100):null};
  d.state.accountingClasses=next;
  if(d.state.rawRoutes?.[row.id])delete d.state.rawRoutes[row.id];
 }else if(action==="budget_cash_manual_add"){
  if(input.confirm!==true||!ids.has(input.accountId)||input.accountId===snap.saving||!Number.isSafeInteger(input.amount)||!input.amount||Math.abs(input.amount)>1000000000||typeof input.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(input.date)||!Number.isFinite(Date.parse(input.date))||new Date(input.date+"T00:00:00Z").toISOString().slice(0,10)!==input.date||input.date>snap.date||input.date<monthAt(monthIndex(today)-23)||typeof input.name!=="string"||!input.name.trim())throw new SafeError(400,"Vælg konto, bogføringsdato, tekst og et gyldigt beløb. Bekræft, at posten allerede står i banken.");
  const e={id:hash("accounting-manual:"+randomBytes(32).toString("hex")),date:input.date,amount:input.amount,accountId:input.accountId,name:input.name.trim().slice(0,100),createdAt:new Date().toISOString(),matched:null};
  const entries=d.state.accountingManuals||[];
  if(entries.length>=500||entries.some(x=>!x.matched&&x.date===e.date&&x.accountId===e.accountId&&x.amount===e.amount)||accountingManualCandidates(e,scope.archive.rows).length)throw new SafeError(409,"En tilsvarende postering findes allerede. Kontrollér den før en manuel registrering.");
  d.state.accountingManuals=[...entries,e];
 }else if(action==="budget_cash_manual_remove"){
  const entries=d.state.accountingManuals||[],e=entries.find(x=>x.id===input.id);
  if(!e||e.matched)throw new SafeError(409,"Kun en endnu ikke matchet manuel post kan fjernes.");
  d.state.accountingManuals=entries.filter(x=>x.id!==input.id);
 }else throw new SafeError(400,"Ukendt regnskabshandling.");
 await budgetSave(u,d);
 return await unifiedView(u,d,input.month,true);
}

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
function rememberAccountingOpening(state,archive,bank){
 const snap=accountingBank(state,bank);if(!snap)return;
 const info=cycleInfo(internalClean(state,{rows:[]}).state,snap.date),range={from:info.ready?info.periods.at(-1)?.from:monthAt(monthIndex(snap.date)),to:snap.date};
 if(!range.from)return;
 const entries=state.accountingOpenings||[];
 if(entries.some(x=>x.from===range.from&&x.scope===snap.scope&&x.saving===snap.saving&&x.source==="previous-bank-snapshot"))return;
 const prev=state.accountingLastSnapshot;
 const opening=prev?.date===cycleDay(range.from,-1)&&prev.scope===snap.scope&&prev.saving===snap.saving?{amount:prev.booked,source:"previous-bank-snapshot",anchoredAt:prev.fetchedAt}:accountingOpening(state,archive,bank,range,snap);
 if(opening.source==="previous-bank-snapshot"&&Number.isSafeInteger(opening.amount))state.accountingOpenings=[...entries.filter(x=>!(x.from===range.from&&x.scope===snap.scope&&x.saving===snap.saving)),{from:range.from,scope:snap.scope,saving:snap.saving,amount:opening.amount,source:opening.source,anchoredAt:opening.anchoredAt||snap.fetchedAt}].slice(-36);
}
function rememberAccountingSnapshot(state){
 const b=state.bankBalances;if(!b?.sessionTag)return;
 const bank=balanceSummary(state,{allowed:true,tag:b.sessionTag},true),snap=accountingBank(state,bank);
 if(snap)state.accountingLastSnapshot=snap;
}

function periodCashContext(state,archive,ledger,info,today,combined,analysis,bank,range,view,b,currentBudget,periodBudget){
 const rows=archive.rows||[],blocks=archive.blocks||[],anchorDate=state.lastFetch?.to;
 const cashRange=currentBudget&&anchorDate&&anchorDate>=range.from&&anchorDate<=range.to?{from:range.from,to:anchorDate}:range;
 const cashBlocks=blocks.filter(p=>p.month>=monthAt(monthIndex(cashRange.from))&&p.month<=monthAt(monthIndex(cashRange.to)));
 const cashView=cashRange.to===range.to?view:spendView(state,rows,ledger,cashRange,analysis);
 const cash=currentBudget&&b&&bank?.enabled?cashBudget(state,rows,cashRange,bank,cashBlocks,combined,b,cashView):null;
 const reserve=savingsProtection(state,bank),closing=periodBudget?historicalClosing(state,archive,bank,range,today):null;
 const daily=currentBudget?dailyBudget(cash,reserve,info,today,range):null;
 const moneyTrace=spendingMoneyTrace(state,ledger,rows,view,periodBudget?b:null,range,cashRange,cash,closing,reserve,minor,financingKeys,internalKeySet);
 const accounting=currentBudget?accountingPeriod(state,archive,ledger,info,range,bank,combined,cashView,analysis):null;
 return {cashRange,cashBlocks,cashView,cash,reserve,closing,daily,moneyTrace,accounting};
}

async function spendingAction(u:string,input:any){
 const d=await budgetRead(u),action=input.action,conn=await rpc("l2c_bank_status",{p_owner:u});
 const audit=action==="spend_audit_export";
 if(audit&&(input.confirm!==true||!["current","year","merchants"].includes(input.scope)))throw new SafeError(400,"Bekræft omfanget af eksporten.");
 if(audit&&(!conn.connected||!d.state.spendingEnabled))throw new SafeError(409,"Forbind banken og aktivér Forbrug før eksport.");
 if(audit)input={...input,budgetPeriod:true,budgetMonth:null,from:null,to:null,compare:false};
 if(action==="spend_enable"){
  if(!conn.connected)throw new SafeError(409,"Forbind banken først.");
  d.state.spendingEnabled=true;await budgetSave(u,d);
  return {enabled:true,connected:true};
 }
 if(action==="spend_disable"){
  if(!conn.connected)throw new SafeError(409,"Forny bankforbindelsen først.");
  d.state.spendingEnabled=false;delete d.state.pendingBankSnapshot;d.state.spendRules={};d.state.spendOverrides={};d.state.privatePurchases={};await budgetSave(u,d);
  if(!await rpc("l2c_spending_clear",{p_owner:u,p_revision:d.revision+1}))throw new SafeError(409,"Forbrug er slået fra, men sletning skal forsøges igen.");
  return {enabled:false,connected:!!conn.connected};
 }
 if(!d.state.spendingEnabled)return {enabled:false,connected:!!conn.connected,cycle:cycleInfo(d.state,budgetToday()),consent:consentNotice(conn)};
 await refreshStoredInternal(u,d.state);
 const today=budgetToday(),info=cycleInfo(internalClean(d.state,{rows:[]}).state,today);
 const activePeriod=input.budgetPeriod===true&&info.ready?info.periods.find(x=>x.month===cycleSelect(info,input.budgetMonth,today)):null;
 const range=activePeriod?{from:activePeriod.from,to:activePeriod.to}:spendRange(input);
 const rawArchive=await archiveAnalysis(u,d.state,range.from,today);
 const decoded=rawArchive.blocks.filter(p=>p.month>=monthAt(monthIndex(range.from))&&p.month<=monthAt(monthIndex(range.to)));
 const rawRows=rawArchive.rows;rememberInternal(d.state,rawRows);
 let ledger=await rpc("l2c_budget_ledger",{p_owner:u});
 let scope=accountingScope(sharedScope(d.state,rawArchive,ledger),d.state),archive=scope.archive,rows=archive.rows;
 if(action==="spend_move"){
  if(!conn.connected)throw new SafeError(409,"Forny bankforbindelsen først.");
  const r=rows.find(x=>x.id===input.id&&x.date>=range.from&&x.date<=range.to);
  if(!r||r.accountingManual||r.accountingClass||r.sharedBoundary||!Number.isFinite(r.amount)||r.amount<=0||r.transfer||r.possibleInternal||internalKeySet(d.state).has(r.id)||financingKeys(d.state).has(r.id))throw new SafeError(400,"Vælg en bogført udgift, ikke en intern overførsel.");
  if(privatePurchaseMask(d.state,r.id)!==null)throw new SafeError(409,"Gør købet synligt igen, før du flytter det til Budget.");
  if(info.ready&&!cyclePeriod(info,r.date))throw new SafeError(409,"Der findes ingen kendt lønperiode for denne dato. Vælg kalendermåned i Indstillinger.");
  if(d.state.agreements.some(a=>a.samples.some(x=>x.key===r.id)))throw new SafeError(409,"Udgiften er allerede en fast aftale.");
  if(ledger.rows.some(x=>x.fingerprint===r.id&&!x.fromSpending))throw new SafeError(409,"Udgiften er allerede registreret i budgettet.");
  const name=String(r.merchant||r.description||"Enkeltudgift").trim().slice(0,150)||"Enkeltudgift";
  const saved=await rpc("l2c_spend_move",{p_owner:u,p_key:r.id,p_date:r.date,p_amount:r.amount,p_name:name});
  if(saved.result==="previously_reviewed")throw new SafeError(409,"Posteringen er tidligere importeret. Kontrollér budgettet.");
  if(!["saved","already"].includes(saved.result))throw new SafeError(409,"Udgiften kunne ikke flyttes.");
  ledger=await rpc("l2c_budget_ledger",{p_owner:u});
 }else if(action==="spend_privacy"){
  if(!conn.connected)throw new SafeError(409,"Forny bankforbindelsen først.");
  const r=rows.find(x=>x.id===input.id&&x.date>=range.from&&x.date<=range.to);
  if(!r||r.accountingManual||r.sharedBoundary||typeof input.id!=="string"||!(/^[0-9a-f]{64}$/.test(input.id)))throw new SafeError(400,"Vælg en gyldig postering.");
  setPurchasePrivacy(d.state,r,ledger,input.hidden,(randomBytes(1)[0]&1)?1:-1);
  await budgetSave(u,d);
 }else if(action==="spend_category"){
  const r=rows.find((x:any)=>x.id===input.id);
  if(!r||r.accountingManual||r.sharedBoundary||r.date<range.from||r.date>range.to||!spendCategories.includes(input.category)||r.accountingClass==="spending"&&input.category==="Ikke forbrug")throw new SafeError(400,"Vælg en gyldig kategori.");
  if(privatePurchaseMask(d.state,r.id)!==null)throw new SafeError(409,"Gør købet synligt igen, før du ændrer kategorien.");
  if(!conn.connected)throw new SafeError(409,"Forny bankforbindelsen først.");
  if(input.scope==="merchant"&&!r.transfer){d.state.spendRules=d.state.spendRules||{};d.state.spendRules[r.merchantId]=input.category;}
  else{d.state.spendOverrides=d.state.spendOverrides||{};d.state.spendOverrides[r.id]=input.category;}
  await budgetSave(u,d);
 }else if(action!=="spend_status"&&!audit)throw new SafeError(400,"Ukendt forbrugshandling.");
 scope=accountingScope(sharedScope(d.state,rawArchive,ledger),d.state);d.state=scope.state;archive=scope.archive;rows=archive.rows;ledger=autoSingleExpenseLedger(d.state,archive,scope.ledger,info,minor,monthAt,monthIndex,cyclePeriod,internalKeySet,financingKeys,privatePurchaseMask,clearPurchase,transferClue,loanRepaymentClue,ownerNameLabel,hash,budgetText);
 const dates=await cycleReceipts(u,ledger,info);
 const selected=activePeriod?.month||monthAt(monthIndex(range.from));
 const analysis=refundMatches(d.state,rows,ledger),netLedger=ledgerRefunds(ledger,analysis);
 const combined=cycleResult(d.state,netLedger,selected,today,dates);
 const sameMonth=monthIndex(range.from)===monthIndex(range.to)&&range.from===monthAt(monthIndex(range.from))&&(range.to===budgetToday()||monthIndex(range.to.slice(0,7)+"-01")!==monthIndex(new Date(Date.parse(range.to)+86400000).toISOString().slice(0,10)));
 const b=activePeriod?activePeriod.open?combined.projection:combined.history.find((x:any)=>x.month===activePeriod.month):!info.ready?(selected===info.currentMonth?combined.projection:combined.history.find((x:any)=>x.month===selected)):null;
 let comparison=null;
 if(input.compare===true){
  const first=new Date(range.from+"T00:00:00Z"),end=new Date(range.to+"T00:00:00Z"),duration=end.getTime()-first.getTime()+86400000;
  let previousFrom=new Date(first.getTime()-duration).toISOString().slice(0,10),previousTo=new Date(first.getTime()-86400000).toISOString().slice(0,10);
  // Calendar month-to-date uses equivalent days of previous calendar month.
  if(activePeriod){const oldPeriod=info.periods[info.periods.findIndex(x=>x.month===activePeriod.month)-1];if(oldPeriod){previousFrom=oldPeriod.from;previousTo=activePeriod.open?(cycleDay(oldPeriod.from,activePeriod.days-1)<oldPeriod.to?cycleDay(oldPeriod.from,activePeriod.days-1):oldPeriod.to):oldPeriod.to;}else previousFrom="";}
  else if(range.from.endsWith("-01")&&monthIndex(range.from)===monthIndex(range.to)){
   previousFrom=monthAt(monthIndex(range.from)-1);
   const maxDay=Number(previousTo.slice(8,10)),day=Math.min(maxDay,Number(range.to.slice(8,10)));
   previousTo=previousFrom.slice(0,7)+"-"+String(day).padStart(2,"0");
  }
  const old=previousFrom?await rpc("l2c_spending_get",{p_owner:u,p_from:monthAt(monthIndex(previousFrom)),p_to:monthAt(monthIndex(previousTo))}):[];
  const oldDecoded=(old||[]).map((p:any)=>({...unseal(p.state),month:p.month}));
  if(previousFrom&&coversSpendingRange(oldDecoded,previousFrom,previousTo,monthAt,monthIndex,cycleDay)&&coversSpendingRange(decoded,range.from,range.to,monthAt,monthIndex,cycleDay)){
   const oldView=spendView(d.state,rows,ledger,{from:previousFrom,to:previousTo},analysis);
   comparison={from:previousFrom,to:previousTo,total:oldView.rows.filter(countedSpending).reduce((n:number,r:any)=>n+minor(r.amount),0)/100};
  }
 }
 const view=spendView(d.state,rows,ledger,range,analysis);
 const windows=comparisonWindows(range,activePeriod,info,today,monthAt,monthIndex,cycleDay);
 const comparisonFrom=windows.at(-1)?.from||range.from;
 const comparisonRows=windows.length?spendView(d.state,rows,ledger,{from:comparisonFrom,to:range.to},analysis).rows:view.rows;
 const spendingComparison=spendingInsights(range,activePeriod,info,today,rawArchive.blocks,comparisonRows,monthAt,monthIndex,cycleDay,coversSpendingRange,minor);
 const bank=balanceSummary(d.state,await balanceSessionTag(u,!!conn.connected),!!conn.connected);
 const currentBudget=range.to===today&&(activePeriod?.open||(!info.ready&&sameMonth));
 const actualPeriod=(activePeriod||(!info.ready&&sameMonth))?historicalCash(d.state,archive,ledger,info,today,analysis,bank).periods.find(p=>p.from===range.from&&p.to===range.to)||null:null;
 const displayBudget=actualPeriod&&!currentBudget?actualPeriod:b;
 const {cashRange,cashBlocks,cashView,cash,reserve,closing,daily,moneyTrace,accounting}=periodCashContext(d.state,archive,ledger,info,today,combined,analysis,bank,range,view,displayBudget,currentBudget,!!(activePeriod||sameMonth));
 const reconciliation=currentBudget?budgetBalanceBridge(d.state,ledger,rows,cashView,b,cashRange,bank,cashBlocks):null;
 if(audit){
  const exportFrom=input.scope==="current"?range.from:monthAt(monthIndex(today)-11);
  const history=historicalCash(d.state,archive,ledger,info,today,analysis,bank);
  if((await budgetRead(u)).revision!==d.revision)throw new SafeError(409,"Data blev opdateret under eksporten. Prøv igen.");
  if(input.scope==="merchants"){
   const reviewView=spendView(d.state,rows,ledger,{from:exportFrom,to:range.to},analysis);
   const eligible=reviewView.rows.filter(r=>!r.excluded&&!r.alreadyBudgeted&&r.privateMask==null);
   const improved=eligible.filter(r=>r.categoryAutoImproved&&!r.attributedRefund);
   const groups=remainingMerchantReview(eligible,minor);
   return {schema:"learn2count-merchant-review-v1",currency:"DKK",unit:"integer øre",from:exportFrom,to:range.to,automaticallyImproved:{count:improved.length,cents:improved.reduce((n,r)=>n+minor(r.amount),0)},remaining:{count:groups.reduce((n,g)=>n+g.count,0),cents:groups.reduce((n,g)=>n+g.netSpendingCents,0)},merchants:groups};
  }
  const report={...auditSnapshot(d.state,archive,ledger,info,range,bank,combined,view,analysis,moneyTrace,cash,closing,rawArchive.blocks,history,exportFrom,minor,privatePurchaseMask,financingKeys,internalKeySet,chooseSavingsAccount,spendCategories,spendProviders),accounting};
  if(input.scope==="current")return report;
  const calendarHistory=calendarYearHistory(d.state,archive,ledger,today,analysis,bank,HISTORY_REPORTING_START,info);
  return {...report,calendarHistory:{...calendarHistory,years:calendarHistory.years.filter(y=>y.from>=exportFrom&&y.to<=range.to)}};
 }
 const limits=financeSettings(d.state).limits;
 const categoryTotals={};for(const r of view.rows)if(countedSpending(r))categoryTotals[r.category]=(categoryTotals[r.category]||0)+minor(r.amount);
 const categoryGoals=(activePeriod||(!info.ready&&sameMonth))?Object.entries(limits).map(([category,limit])=>({category,limit,spent:(categoryTotals[category]||0)/100})):[]; 
 return {enabled:true,connected:!!conn.connected,sharedAccountCount:scope.excludedCount,...view,accounting,actualPeriod,reconciliation,cash,closing,moneyTrace,comparison,spendingComparison,reserve,daily,categoryGoals,consent:consentNotice(conn),refunds:{matched:[...analysis.links.values()].filter(x=>x.original.date>=range.from&&x.original.date<=range.to).length,unmatched:analysis.uncertain.filter(id=>rows.some(r=>r.id===id&&r.date>=range.from&&r.date<=range.to)).length},categories:spendCategories,from:range.from,to:range.to,coverageComplete:coversSpendingRange(decoded,range.from,range.to,monthAt,monthIndex,cycleDay),coverage:decoded.map((p:any)=>({month:p.month,from:p.from,to:p.to,updated:p.updated,checkedThrough:p.checkedThrough})),lastSync:decoded.map((p:any)=>p.updated).sort().at(-1)||null,cycle:info,period:activePeriod,bankBalances:bank,allowance:currentBudget&&accounting?accounting.allowance===null?null:accounting.allowance/100:(activePeriod||sameMonth)&&displayBudget?(minor(displayBudget.income)-minor(displayBudget.expense)-minor(displayBudget.savings)+minor(displayBudget.gifts||0)+minor(displayBudget.otherReceipts||0))/100:null,allowanceProjected:!!currentBudget,skipped:Math.max(0,...decoded.map((p:any)=>p.skipped||0)),unidentified:Math.max(0,...decoded.map((p:any)=>p.unidentified||0))};
}

async function budgetSync(u:string,months:number,automatic=false){
 const d=await budgetRead(u);if(automatic&&(!d.auto||!d.revision))return null;
 if(automatic&&d.state.lastSync&&Date.now()-Date.parse(d.state.lastSync)<((d.state.accountingImportIssues?.items||[]).some(x=>!excludedAccountIds(d.state).has(x.accountId))||d.state.accountingLastDifference!==null&&Number.isSafeInteger(d.state.accountingLastDifference)&&d.state.accountingLastDifference!==0?6:20)*3600000)return null;
 const before=new Set(d.state.suggestions.map((a:any)=>a.id));
 const hadText=new Set([...d.state.agreements,...d.state.suggestions].flatMap((a:any)=>a.samples.filter((r:any)=>r.bankText).map((r:any)=>r.key)));
 await seedCashBaseline(u,d.state);
 rememberAccountingSnapshot(d.state);
 const result=await collectBudget(u,months,d.state);
 d.state.cardCapability=result.cardCapability;
 d.state.accountingImportIssues=result.accountingImportIssues;
 d.state.pendingBankSnapshot=result.pendingBankSnapshot;
 if(!result.all.length){
  if(!result.skipped&&!result.unidentified){
   d.state.lastSync=new Date().toISOString();
   d.state.lastFetch={count:0,from:null,to:result.to,requestedFrom:result.requestedFrom,skipped:0,unidentified:0,newSuggestions:0,newDescriptions:0};
   carryCashBaseline(d.state,result);updateBalances(d.state,result);
   await saveSyncedBudget(u,d,result);return d;
  }
  throw new SafeError(422,"Ingen identificerbare bogførte DKK-posteringer i den valgte periode. Det eksisterende budget er bevaret.");
 }
 if(d.state.spendingEnabled&&d.state.internalVersion!==2){const archive=await netArchive(u,d.state);rememberInternal(d.state,detectInternal(archive));}
 const internal=rememberInternal(d.state,result.all);d.state.internalVersion=2;
 const ledger=await rpc("l2c_budget_ledger",{p_owner:u}),moved=new Set((ledger.rows||[]).filter(r=>r.fromSpending&&r.confirmed).map(r=>r.fingerprint));
 const excluded=excludedAccountIds(d.state);if(excluded.size){const refs=new Set([...(ledger.rows||[]).map(r=>r.fingerprint),...financingKeys(d.state)]);d.state.excludedReceiptKeys=[...new Set([...(d.state.excludedReceiptKeys||[]),...result.all.filter(r=>excluded.has(r.accountId)&&refs.has(r.key)).map(r=>r.key)])];}
 const claimed=netRefresh(d.state,result.all.filter(r=>!moved.has(r.key)).map(spendRecord));
 for(const key of moved)claimed.add(key);
 d.state=mergeBudget(d.state,{...result,all:result.all.filter(r=>!claimed.has(r.key)&&!r.possibleInternal&&(!internal.has(r.key)||r.amount<0&&r.transfer))});
 // Coverage must reflect the complete fetch, not the filtered agreement analysis.
 d.state.lastFetch.count=result.all.length;
 carryCashBaseline(d.state,result);
 updateBalances(d.state,result);
 const refreshed=new Set([...d.state.agreements,...d.state.suggestions].flatMap((a:any)=>a.samples.filter((r:any)=>r.bankText&&!hadText.has(r.key)).map((r:any)=>r.key)));
 d.state.lastFetch.newSuggestions=d.state.suggestions.filter((a:any)=>!before.has(a.id)).length;
 d.state.lastFetch.newDescriptions=refreshed.size;
 await saveSyncedBudget(u,d,result);
 return d;
}
function excludeSharedAccount(state,bank,input,excludedAccountIds,chooseSavingsAccount,SafeError){
 const accounts=bank?.accounts||[],existing=excludedAccountIds(state);
 if(input.confirm!==true||typeof input.id!=="string"||input.fetchedAt!==bank?.fetchedAt||!bank?.enabled||!bank.fetchedAt||accounts.length!==bank.expectedCount||new Set(accounts.map(a=>a.id)).size!==accounts.length||!accounts.every(a=>Number.isFinite(a.booked?.amount)))throw new SafeError(409,"Hent en aktuel saldo og bekræft kontoen.");
 const selected=accounts.find(a=>a.id===input.id);
 if(!selected||existing.has(selected.id))throw new SafeError(404,"Kontoen er ikke en del af fællesregnskabet.");
 const saving=chooseSavingsAccount(accounts,state.savingsAccountId,state.manualSavingsAccountId);
 if(!saving||selected.id===saving||!accounts.some(a=>a.id!==saving&&a.id!==selected.id))throw new SafeError(400,"Behold den identificerede opsparingskonto og mindst én fælles betalingskonto.");
 state.excludedAccountIds=[...existing,selected.id];
 delete state.cashBaseline;delete state.closedCash;
}

// Read-only private salary report. No raw private transaction text leaves this endpoint.
function privateSalaryText(text){return /(?:^| )(?:løn(?:overførsel|udbetaling|indbetaling|regulering|korrektion|tillæg)?|salary|payroll|ferietillæg|feriepenge|feriegodtgørelse|feriebetaling|lønb[oø]nus|bonusudbetaling|provision)(?: |$)/u.test(budgetText(text));}
function privateSalaryAccount(state,rows=[],today=budgetToday()){
 const excluded=excludedAccountIds(state),ids=new Set(),label=x=>String(x||"").normalize("NFKC").trim().toLocaleLowerCase("da-DK");
 function addKey(key){if(typeof key!=="string")return;const id=key.replace(/^(?:shared-net-|private:)/,"");if(excluded.has(id))ids.add(id);}
 for(const [id,name] of Object.entries(state.netSourceNames||{}))if(label(name)==="simon løn")addKey(id);
 for(const a of state.agreements||[])if(label(state.netSourceNames?.[a.id]||a.name)==="simon løn"){
  addKey(a.id);for(const key of a.netGroups||[])addKey(key);
 }
 if(ids.size===1)return [...ids][0];
 if(ids.size>1)return null;
 // Only a uniquely identified payroll reference can substitute for the named private source.
 const a=(state.agreements||[]).find(a=>a.id===state.cycle?.salaryId&&a.kind==="income"&&a.method!=="net"&&privateSalaryText(a.name));
 if(a){const matches=new Set((a.samples||[]).filter(r=>excluded.has(r.accountId)&&r.amount>0).map(r=>r.accountId));if(matches.size===1)return [...matches][0];}
 // Exclude explicitly named other private accounts. Only infer when exactly one account qualifies.
 const other=new Set();
 const excludeOther=(key)=>{if(typeof key==="string"){const id=key.replace(/^(?:shared-net-|private:)/,"");if(excluded.has(id))other.add(id);}};
 for(const [id,name] of Object.entries(state.netSourceNames||{}))if(label(name).startsWith("josefine"))excludeOther(id);
 for(const a of state.agreements||[])if(label(state.netSourceNames?.[a.id]||a.name).startsWith("josefine")){excludeOther(a.id);for(const k of a.netGroups||[])excludeOther(k);}
 const candidates=new Set(rows.filter(r=>excluded.has(r.accountId)&&!other.has(r.accountId)&&privateSalaryEligible(r,today)&&privateSalaryFallback(r)).map(r=>r.accountId));
 return candidates.size===1?[...candidates][0]:null;
}
function privateSalaryEligible(r,today){
 if(typeof r.id!=="string"||!Number.isFinite(r.amount)||r.amount>=0||typeof r.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||r.date>today||r.transfer||r.possibleInternal||r.internalExact||r.refund)return false;
 const d=new Date(r.date+"T00:00:00Z");
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==r.date)return false;
 // The bank name is not evidence of financing. Strip only that complete name, not real loan words.
 const text=budgetText((r.description||"")+" "+(r.merchant||"")).replace(/(?:^| )lån (?:og )?spar(?= |$)/gu," ");
 return !/(?:^| )(?:refusion|refund|tilbagebetaling|retur|lån|overførsel fra egen konto)(?: |$)/u.test(text);
}
function privateSalaryFallback(r){
 if(minor(-r.amount)<=1800000)return false;
 const d=new Date(r.date+"T00:00:00Z"),last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
 return d.getUTCDate()>=last-10;
}
function privateSalaryReport(state,rows,account,today){
 const approved=new Set();
 for(const a of state.agreements||[]){
  if(a.kind!=="income"||a.method==="net"||!privateSalaryText(a.name)&&a.id!==state.cycle?.salaryId)continue;
  for(const sample of a.samples||[])if(sample.accountId===account&&sample.amount>0&&typeof sample.key==="string")approved.add(sample.key);
 }
 const unique=new Map();
 for(const r of rows){
  if(r.accountId!==account||!privateSalaryEligible(r,today))continue;
  const text=budgetText((r.description||"")+" "+(r.merchant||""));
  const identified=approved.has(r.id)||privateSalaryText(text);
  if(!identified&&!privateSalaryFallback(r))continue;
  const amount=minor(-r.amount);if(!Number.isSafeInteger(amount)||amount<=0)continue;
  unique.set(r.id,{date:r.date,amount,estimated:!identified});
 }
 const payments=[...unique.values()].sort((a,b)=>b.date.localeCompare(a.date)||b.amount-a.amount);
 const monthly=new Map();
 for(const p of payments){const month=p.date.slice(0,7);monthly.set(month,(monthly.get(month)||0)+p.amount);}
 return {payments,months:[...monthly].map(([month,amount])=>({month,amount})),total:payments.reduce((sum,p)=>sum+p.amount,0)};
}
async function privateSalaryAction(u:string,input:any){
 const password=typeof input.password==="string"&&input.password.length<=72?input.password:null;
 const result=await rpc("l2c_private_salary_verify",{p_password:password});
 if(result==="locked")throw new SafeError(429,"For mange forsøg. Prøv igen om 15 minutter.");
 if(result==="unconfigured")throw new SafeError(503,"Privat lønvisning mangler opsætning.");
 if(result!=="ok")throw new SafeError(403,"Forkert adgangskode.");
 const d=await budgetRead(u),today=budgetToday();
 if(!d.state.spendingEnabled)throw new SafeError(409,"Synkronisér bankhistorikken, før privat løn kan vises.");
 const rows=await netArchive(u,d.state),account=privateSalaryAccount(d.state,rows,today);
 if(!account)throw new SafeError(409,"Din private lønkonto kunne ikke identificeres entydigt ud fra Simon Løn eller lønreglen. Kontrollér kontoafgrænsningen.");
 const own=rows.filter(r=>r.accountId===account&&typeof r.date==="string");
 const dates=own.map(r=>r.date).sort();
 return {...privateSalaryReport(d.state,own,account,today),from:dates[0]||null,to:dates.at(-1)||null,asOf:d.state.lastSync||null};
}

async function budgetAction(u:string,input:any){
 const action=input.action,conn=await rpc("l2c_bank_status",{p_owner:u});
 if(action==="budget_unmove"){
  if(typeof input.id==="string"&&/^auto-single:[0-9a-f]{64}$/.test(input.id)){
   if(!conn.connected)throw new SafeError(409,"Forny bankforbindelsen først.");
   const d=await budgetRead(u),today=budgetToday(),archive=await archiveAnalysis(u,d.state,monthAt(monthIndex(today)-23),today);
   const rawLedger=await rpc("l2c_budget_ledger",{p_owner:u});
   rememberInternal(d.state,archive.rows);
   const scope=accountingScope(sharedScope(d.state,archive,rawLedger),d.state),info=cycleInfo(internalClean(scope.state,{rows:[]}).state,today);
   const derived=autoSingleExpenseLedger(scope.state,scope.archive,scope.ledger,info,minor,monthAt,monthIndex,cyclePeriod,internalKeySet,financingKeys,privatePurchaseMask,clearPurchase,transferClue,loanRepaymentClue,ownerNameLabel,hash,budgetText);
   const row=derived.rows.find(r=>r.id===input.id&&r.autoSingleExpense);
   if(!row)throw new SafeError(404,"Udgiften findes ikke længere.");
   d.state.autoSingleExpenseKeep={...(d.state.autoSingleExpenseKeep||{}),[row.fingerprint]:true};
   if(d.state.rawRoutes?.[row.fingerprint]?.kind==="single"){delete d.state.rawRoutes[row.fingerprint];d.state.accountingClasses={...(d.state.accountingClasses||{}),[row.fingerprint]:{kind:"spending",name:null}};}
   await budgetSave(u,d);
   return await unifiedView(u,d,input.month,!!conn.connected);
  }
  if(!uuid(input.id))throw new SafeError(400,"Ugyldig udgift.");
  const d=await budgetRead(u);
  const ledger=await rpc("l2c_budget_ledger",{p_owner:u});
  const r=ledger.rows.find(x=>x.id===input.id&&x.fromSpending);
  if(!r||!r.bookingDate)throw new SafeError(404,"Udgiften findes ikke længere.");
  const original=d.state.spendingEnabled?(await netArchive(u,d.state)).find(x=>x.id===r.fingerprint):null;
  if(!original)throw new SafeError(409,"Den oprindelige postering findes ikke i forbrugshistorikken. Udgiften er bevaret i Budget.");
  // A deliberate move back also overrides the automatic threshold.
  if(d.state.autoSingleExpenseKeep?.[r.fingerprint]!==true){
   d.state.autoSingleExpenseKeep={...(d.state.autoSingleExpenseKeep||{}),[r.fingerprint]:true};
   await budgetSave(u,d);
  }
  if(!await rpc("l2c_spend_unmove",{p_owner:u,p_id:input.id}))throw new SafeError(404,"Udgiften findes ikke længere.");
  return await unifiedView(u,d,input.month,!!conn.connected);
 }
 if(action==="budget_sync"){
  const months=[1,3,6,12].includes(input.months)?input.months:12;
  const d=await budgetSync(u,months);return await unifiedView(u,d,input.month,true);
 }
 const d=await budgetRead(u);
 if(["budget_cash_classify","budget_cash_manual_add","budget_cash_manual_remove"].includes(action))return await accountingEdit(u,d,input,conn);
 if(action==="budget_plan_status")return await unifiedView(u,d,null,!!conn.connected,true);
 if(action==="budget_plan_save"){
  if(!conn.connected)throw new SafeError(409,"Forny bankforbindelsen før du gemmer planen.");
  const current=cycleInfo(internalClean(d.state,{rows:[]}).state,budgetToday()).currentMonth;
  d.state.futurePlanning=validatePlanning(input,planningSettings(d.state),current);
  await budgetSave(u,d);
  return await unifiedView(u,d,null,!!conn.connected,true);
 }
 if(action==="budget_status")return await unifiedView(u,d,input.month,!!conn.connected);
 if(action==="budget_net_candidates"){const rows=detectInternal(await netArchive(u,d.state));rememberInternal(d.state,rows);const ledger=await rpc("l2c_budget_ledger",{p_owner:u}),scope=sharedScope(d.state,{rows},ledger),analysis=refundMatches(scope.state,scope.archive.rows,scope.ledger);const displayRows=scope.archive.rows.filter(r=>privatePurchaseMask(d.state,analysis.links.get(r.id)?.original?.id)===null);return {groups:netCandidates(displayRows,scope.state,input.query),enabled:!!d.state.spendingEnabled};}
 if(!conn.connected)throw new SafeError(409,"Forbind banken igen for at ændre budgettet.");
 if(action==="budget_net_save"){
  const rows=detectInternal(await netArchive(u,d.state));rememberInternal(d.state,rows);
  const scoped=sharedScope(d.state,{rows},{rows:[]});const validation={...scoped.state,agreements:scoped.state.agreements.filter(a=>!a.derived)};
 const a=makeNetAgreement(validation,scoped.archive.rows.filter(r=>!financingKeys(scoped.state).has(r.id)&&privatePurchaseMask(scoped.state,r.id)===null),input,budgetToday());
  d.state.agreements=d.state.agreements.filter(x=>x.id!==a.id);d.state.agreements.push(a);
  const keys=netKeys(d.state);d.state.suggestions=d.state.suggestions.filter(x=>!x.samples.some(r=>keys.has(r.key)));
 }
 else if(action==="budget_savings_zero"){
  const bank=balanceSummary(d.state,await balanceSessionTag(u,!!conn.connected),!!conn.connected);
  bindZeroSavings(d.state,bank,budgetToday(),input.fetchedAt);
 }
 else if(action==="budget_financing"){
  const today=budgetToday(),archive=await archiveAnalysis(u,d.state,monthAt(monthIndex(today)-23),today);rememberInternal(d.state,archive.rows);
  const info=cycleInfo(internalClean(d.state,{rows:[]}).state,today),selected=cycleSelect(info,input.month,today);
  const scope=sharedScope(d.state,archive,{rows:[]});if(scope.state.financing?.[input.id]?.derived)throw new SafeError(409,"Denne finansiering følger kontoafgrænsningen.");changeFinancing(d.state,scope.archive.rows.filter(r=>!scope.state.financing?.[r.id]?.derived),info,selected,today,input);
 }
 else if(action==="budget_exclude_shared_account"){
  const bank=balanceSummary(d.state,await balanceSessionTag(u,!!conn.connected),!!conn.connected);
  excludeSharedAccount(d.state,bank,input,excludedAccountIds,chooseSavingsAccount,SafeError);
  const receipts=await rpc("l2c_budget_ledger",{p_owner:u});
  const references=new Set([...(receipts.rows||[]).map(r=>r.fingerprint),...financingKeys(d.state)]);
  const archived=await netArchive(u,d.state);
  d.state.excludedReceiptKeys=[...new Set([...(d.state.excludedReceiptKeys||[]),...archived.filter(r=>r.accountId===input.id&&references.has(r.id)).map(r=>r.id)])];
 }
 else if(action==="budget_restore_shared_accounts"){
  if(input.confirm!==true)throw new SafeError(400,"Bekræft ændringen.");
  d.state.excludedAccountIds=[];delete d.state.excludedReceiptKeys;delete d.state.sharedFinancingTransfers;delete d.state.cashBaseline;delete d.state.closedCash;
 }
 else if(action==="budget_reveal_purchase"){
  if(typeof input.id!=="string"||!(/^[0-9a-f]{64}$/.test(input.id))||privatePurchaseMask(d.state,input.id)===null)throw new SafeError(404,"Det skjulte køb findes ikke.");
  const flags={...(d.state.privatePurchases||{})};delete flags[input.id];d.state.privatePurchases=flags;
 }
 else if(action==="budget_remove_loan_equalization"){
  if(!reportingAdjustments(d.state).some(a=>a.id===input.id))throw new SafeError(404,"Udligningen findes ikke.");
  if(excludedAccountIds(d.state).size)delete d.state.sharedLoanEqualization;else delete d.state.loanEqualization;
 }
 else if(action==="budget_finance_settings"){saveFinanceSettings(d.state,input);}
 else if(action==="budget_cycle"){
  if(input.mode==="calendar")d.state.cycle={mode:"calendar",salaryId:null};
  else if(input.mode==="salary"){
   const a=d.state.agreements.find((a:any)=>a.id===input.salaryId&&a.kind==="income"&&a.method!=="net"&&a.active&&a.cadence===1&&a.samples.some((x:any)=>x.amount>0&&!(a.uncertain||[]).includes(monthAt(monthIndex(x.date)))));
   if(!a)throw new SafeError(400,"Vælg en aktiv månedlig indtægt med mindst én genkendt lønudbetaling.");
   d.state.cycle={mode:"salary",salaryId:a.id};
  }else throw new SafeError(400,"Ugyldig budgetcyklus.");
 }
 else if(action==="budget_auto"){if(typeof input.enabled!=="boolean")throw new SafeError(400,"Ugyldigt valg.");d.auto=input.enabled;}
 else if(action==="budget_link"){
  if(!uuid(input.row))throw new SafeError(400,"Ugyldig post.");
  const ledger=await rpc("l2c_budget_ledger",{p_owner:u});
  const r=ledger.rows.find((x:any)=>x.id===input.row);
  if(!r)throw new SafeError(404,"Posten findes ikke.");
  d.state.ledgerLinks=d.state.ledgerLinks||{};
  if(input.id===null)delete d.state.ledgerLinks[r.id];
  else if(input.id==="separate")d.state.ledgerLinks[r.id]="separate";
  else {
   const a=d.state.agreements.find((x:any)=>x.id===input.id&&x.kind===r.kind);
   if(!a)throw new SafeError(400,"Vælg en aftale med samme type.");
   d.state.ledgerLinks[r.id]=a.id;
  }
 }
 else if(action==="budget_decide"){
  const i=d.state.suggestions.findIndex((a:any)=>a.id===input.id);if(i<0)throw new SafeError(409,"Forslaget er ændret. Opdatér budgettet.");
  const a=d.state.suggestions[i];
  if(input.decision==="ignore"){d.state.ignored.push(a.id);}
  else if(input.decision==="approve"){
   const name=typeof input.name==="string"?input.name.trim().slice(0,100):a.name;
   const kind=input.kind;
   if(!name||!(a.kind==="income"?kind==="income":a.transfer?kind==="savings":["expense","savings"].includes(kind)))throw new SafeError(400,"Ugyldig aftale.");
   a.name=name;a.kind=kind;if([1,3,6,12].includes(input.cadence))a.cadence=input.cadence;d.state.agreements.push(a);
  }else throw new SafeError(400,"Ugyldig handling.");
  d.state.suggestions.splice(i,1);
 }else if(action==="budget_edit"){
  const a=d.state.agreements.find((a:any)=>a.id===input.id);if(!a)throw new SafeError(404,"Aftalen findes ikke.");
  if(typeof input.active==="boolean")a.active=input.active;
  if(a.method!=="net"&&[1,3,6,12].includes(input.cadence))a.cadence=input.cadence;
  if(typeof input.name==="string"&&input.name.trim())a.name=input.name.trim().slice(0,100);
  if(a.method==="net")a.override=null;else if(input.override===null)a.override=null;else if(typeof input.override==="number"&&Number.isFinite(input.override)&&input.override>0&&input.override<1e9)a.override=Math.round(input.override*100)/100;
 }else throw new SafeError(400,"Ukendt budgethandling.");
 await budgetSave(u,d);return await unifiedView(u,d,input.month,true);
}

// Owner-only, read-only view of the actual bank responses, independently of the ledger.
function rawBankDate(v){return typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))?v:null;}
function rawBankMoney(v){
 if(!v||typeof v.amount!=="string"||!/^-?\d+(\.\d{1,2})?$/.test(v.amount)||typeof v.currency!=="string"||! /^[A-Z]{3}$/.test(v.currency))return null;
 const n=minor(Number(v.amount));return Number.isSafeInteger(n)?{amount:n,currency:v.currency}:null;
}
function rawBankText(v,limit=500){return typeof v==="string"?v.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,limit):"";}
function rawBankRow(t,ah,state,hiddenRows){
 const amount=rawBankMoney(t?.transaction_amount),dir=t?.credit_debit_indicator,accountId=hash("spend-account:"+ah);
 const signed=amount&&["DBIT","CRDT"].includes(dir)?(dir==="DBIT"?-1:1)*Math.abs(amount.amount):null;
 const ref=typeof t?.entry_reference==="string"&&t.entry_reference.trim()&&t.entry_reference.length<=2048?hash(JSON.stringify([ah,t.entry_reference])):null;
 const booking=rawBankDate(t?.booking_date),transaction=rawBankDate(t?.transaction_date),value=rawBankDate(t?.value_date);
 const date=booking||transaction||value;
 const hidden=!!(ref&&privatePurchaseMask(state,ref)!==null)||(!ref&&Object.keys(state.privatePurchases||{}).length>0&&signed!==null&&signed<0)||hiddenRows.some(r=>r.accountId===accountId&&signed!==null&&Math.abs(minor(r.amount))===Math.abs(signed)&&date&&Math.abs(Date.parse(r.date)-Date.parse(date))<=7*86400000);
 const bankText=Array.isArray(t?.remittance_information)?t.remittance_information.filter(x=>typeof x==="string").join(" "):"";
 const party=dir==="DBIT"?t?.creditor?.name:t?.debtor?.name;
 return {status:rawBankText(t?.status,20)||null,booking,transaction,value,direction:dir==="DBIT"||dir==="CRDT"?dir:null,amount:hidden?null:signed,currency:amount?.currency||null,text:hidden?"Skjult køb":rawBankText(bankText||party||t?.note),hidden,...(!hidden&&confirmedPendingLoan(t,signed,ref)?{placement:{label:"Billån · allerede budgetteret",options:[],waiting:false},excludedPendingLoan:true}:{}),hasReference:!!ref,id:hidden?null:ref,balanceAfter:hidden?null:rawBankMoney(t?.balance_after_transaction)};
}
async function rawBankReadPages(uid,params,ah,state,hiddenRows){
 const rows=[],cursors=new Set();let continuation=null,pages=0;
 try{
  for(let i=0;i<5;i++){
   const qs=new URLSearchParams(params);if(continuation)qs.set("continuation_key",continuation);
   const v=await eb("/accounts/"+uid+"/transactions?"+qs.toString());if(!Array.isArray(v?.transactions))throw Error("invalid response");
   pages++;
   // Preserve the returned order and every returned row, including duplicate or unknown statuses.
   for(const t of v.transactions){if(rows.length>=1500)return {ok:false,partial:true,reason:"Visningsgrænse nået",pages,rows};rows.push(rawBankRow(t,ah,state,hiddenRows));}
   continuation=typeof v.continuation_key==="string"&&v.continuation_key?v.continuation_key:null;
   if(!continuation)return {ok:true,partial:false,pages,rows};
   if(cursors.has(continuation))throw Error("repeated page");cursors.add(continuation);
  }
  return {ok:false,partial:true,reason:"Flere sider findes",pages,rows};
 }catch(e){return {ok:false,partial:rows.length>0,reason:e instanceof SafeError?e.label:"Banken returnerede ikke et gyldigt svar.",pages,rows};}
}
async function rawBankAccount(a,ah,state,hiddenRows,from,today){
 // All statuses in the period, plus explicit pending/hold/scheduled queries with no end-date restriction.
 // Results are kept in separate groups because the same transaction may occur in multiple bank responses.
 const queries=[{key:"all",params:{date_from:from}},{key:"PDNG",params:{transaction_status:"PDNG"}},{key:"HOLD",params:{transaction_status:"HOLD"}},{key:"SCHD",params:{transaction_status:"SCHD"}}];
 const balance=async()=>{try{const v=await eb("/accounts/"+a.uid+"/balances");if(!Array.isArray(v?.balances))throw Error("invalid");
  const parsed=parseBankBalance(v,today),clean=b=>b?{amount:minor(b.amount),type:b.type,date:b.date}:null;
  return {ok:true,booked:clean(parsed.booked),available:clean(parsed.available),values:v.balances.slice(0,30).map(b=>({type:rawBankText(b.balance_type,20),date:rawBankDate(b.reference_date),money:rawBankMoney(b.balance_amount)}))};
 }catch(e){return {ok:false,reason:e instanceof SafeError?e.label:"Saldo kunne ikke hentes.",booked:null,available:null,values:[]};}};
 const [balances,groups]=await Promise.all([balance(),Promise.all(queries.map(async q=>({key:q.key,...await rawBankReadPages(a.uid,q.params,ah,state,hiddenRows)})))]);
 return {balances,groups};
}
// Raw statements keep bank fields unchanged. Placement is an overlay from the existing ledger.
// Per-transaction routing. Bank values are immutable, and routing never inserts a cash movement.
function rawRouteTargets(state,agreements,amount,id=null,date=null){
 return (agreements||[]).filter(a=>a.active&&a.id!==state.cycle?.salaryId&&a.kind!=="savings"&&(a.method==="net"||a.kind==="income"&&amount>0||a.kind==="expense"&&amount<0)&&!(a.samples||[]).some(s=>privatePurchaseMask(state,s.key)!==null)&&!(a.method!=="net"&&state.cycle?.mode!=="salary"&&date&&(a.samples||[]).some(s=>s.key!==id&&s.date?.slice(0,7)===date.slice(0,7)))).map(a=>({value:"agreement:"+a.id,label:(a.method==="net"?"Personligt bidrag":a.kind==="income"?"Fast indtægt":"Fast udgift")+" · "+(state.netSourceNames?.[a.id]||a.name),id:a.id}));
}
function rawRouteOptions(state,agreements,amount,id=null,date=null){
 const opts=[{value:"default",label:"Automatisk placering"},{value:"internal-transfer",label:"Intern overførsel"}];
 if(amount>0)opts.push({value:"extra-income",label:"Engangsindtægt"},{value:"released-savings",label:"Frigivet opsparing"},{value:"gift",label:"Gave modtaget"},{value:"other-receipt",label:"Øvrig indbetaling"});
 if(amount<0){opts.push({value:"single",label:"Enkeltudgift"},{value:"nonspending",label:"Ikke forbrug"});for(const cat of spendCategories.filter(c=>c!=="Ikke forbrug"))opts.push({value:"category:"+cat,label:"Forbrug · "+cat});}
 return [...opts,...rawRouteTargets(state,agreements,amount,id,date)];
}
function rawRouteLabel(state,id,agreements){
 const p=state.rawRoutes?.[id];if(!p)return null;
 if(p.kind==="agreement"){const a=agreements.find(a=>a.id===p.target);return a?(a.method==="net"?"Personligt bidrag":a.kind==="income"?"Fast indtægt":"Fast udgift")+" · "+(state.netSourceNames?.[a.id]||a.name):"Valgt aftale findes ikke længere";}
 if(p.kind==="single")return "Enkeltudgift"+(p.name?" · "+p.name:"");
 if(p.kind==="nonspending")return "Ikke forbrug";
 return null;
}
function applyRawRoutes(scope,original,ids,saving){
 const routes=original.rawRoutes||{},source=scope.archive.rows||[],ledger=scope.ledger||{rows:[]},ss=scope.state;
 const agreements=(ss.agreements||[]).map(a=>({...a,samples:[...(a.samples||[])]}));
 const locked=new Set((ledger.rows||[]).filter(r=>r.confirmed&&r.fingerprint).map(r=>r.fingerprint)),fin=financingKeys(ss);
 const applied=new Set(),spendOverrides={...(ss.spendOverrides||{})},force={};
 const rows=source.map(r=>{
  const p=routes[r.id];if(!p||!ids.has(r.accountId)||r.accountId===saving||locked.has(r.id)||fin.has(r.id)||r.refund||privatePurchaseMask(original,r.id)!==null||accountingTransferTarget(r,ids)||r.accountingManual||!Number.isFinite(r.amount)||!r.amount||agreements.some(a=>a.id===original.cycle?.salaryId&&a.samples.some(s=>s.key===r.id)))return r;
  const target=p.kind==="agreement"?agreements.find(a=>a.id===p.target&&a.active&&a.id!==original.cycle?.salaryId&&a.kind!=="savings"&&(a.method==="net"||a.kind==="income"&&r.amount<0||a.kind==="expense"&&r.amount>0)):null;
  if(p.kind==="agreement"&&(!target||target.method!=="net"&&original.cycle?.mode!=="salary"&&target.samples.some(s=>s.key!==r.id&&s.date?.slice(0,7)===r.date?.slice(0,7)))||["single","nonspending"].includes(p.kind)&&r.amount<=0||!["agreement","single","nonspending"].includes(p.kind))return r;
  // Remove only this receipt from its former agreement. All other samples remain unchanged.
  for(const a of agreements)a.samples=a.samples.filter(s=>s.key!==r.id);
  if(target){target.samples.push({key:r.id,date:r.date,accountId:r.accountId,amount:target.method==="net"?-r.amount:Math.abs(r.amount),sourceKey:target.method==="net"?(target.netGroups?.[0]||null):undefined,bankText:r.description||r.merchant,textSource:"text",textTruncated:false});target.samples.sort((a,b)=>a.date.localeCompare(b.date));}
  if(p.kind==="single")force[r.id]=p.name||r.merchant||"Enkeltudgift";
  if(p.kind==="nonspending")spendOverrides[r.id]="Ikke forbrug";
  applied.add(r.id);
  return {...r,sharedBoundary:target?.method==="net",privateSourceId:null,transfer:false,possibleInternal:false,internalExact:false,externalExact:true,targetAccountId:null,pairedAccountId:null,accountingClass:null,rawRoute:p.kind};
 });
 return {...scope,state:{...ss,agreements,spendOverrides,rawForcedSingles:force,internalTransferKeys:(ss.internalTransferKeys||[]).filter(k=>!applied.has(k)),suggestions:(ss.suggestions||[]).filter(a=>!(a.samples||[]).some(r=>applied.has(r.key)))},archive:{...scope.archive,rows}};
}
function saveRawRoute(state,input,options){
 const v=input.kind==="category"?"category:"+input.category:input.kind;
 if(!options.some(o=>o.value===v))throw new SafeError(400,"Denne placering kan ikke vælges for posteringen.");
 const routes={...(state.rawRoutes||{})},classes={...(state.accountingClasses||{})},overrides={...(state.spendOverrides||{})},keep={...(state.autoSingleExpenseKeep||{})};
 delete routes[input.id];delete classes[input.id];delete overrides[input.id];delete keep[input.id];
 const name=typeof input.name==="string"&&input.name.trim()?input.name.trim().slice(0,100):null;
 if(v==="extra-income"||v==="released-savings"||v==="internal-transfer"||v==="gift"||v==="other-receipt")classes[input.id]={kind:v,name:v==="extra-income"?name:null};
 else if(v.startsWith("category:")){classes[input.id]={kind:"spending",name:null};overrides[input.id]=v.slice(9);keep[input.id]=true;}
 else if(v==="single"||v==="nonspending")routes[input.id]={kind:v,name};
 else if(v.startsWith("agreement:"))routes[input.id]={kind:"agreement",target:v.slice(10)};
 state.rawRoutes=routes;state.accountingClasses=classes;state.spendOverrides=overrides;state.autoSingleExpenseKeep=keep;
}

function rawPlacement(state,scope,range,bank){
 const rows=scope.archive.rows||[],ledger=scope.ledger||{rows:[]},ss=scope.state;
 const ids=new Set((bank.accounts||[]).map(a=>a.id)),saving=chooseSavingsAccount(bank.accounts||[],state.savingsAccountId,state.manualSavingsAccountId);
 const fixed=new Map(),receipts=new Set((ledger.rows||[]).filter(r=>r.confirmed&&r.fingerprint).map(r=>r.fingerprint)),fin=financingKeys(ss);
 for(const a of ss.agreements||[])for(const sample of a.samples||[])fixed.set(sample.key,a);
 const map=new Map();
 for(const r of rows){
  if(!ids.has(r.accountId)||r.date<range.from||r.date>range.to||privatePurchaseMask(state,r.id)!==null)continue;
  const a=fixed.get(r.id),cl=state.accountingClasses?.[r.id],internal=accountingTransferTarget(r,ids);
  const locked=r.accountId===saving||!!internal||fin.has(r.id)||receipts.has(r.id)||!!r.refund||a?.id===state.cycle?.salaryId&&!!a;
  const category=state.spendOverrides?.[r.id]||state.spendRules?.[r.merchantId]||r.category||"Øvrigt";
  const label=r.accountId===saving?"Opsparing":internal?"Intern overførsel":fin.has(r.id)?"Finansiering":receipts.has(r.id)?"Budgetpost":cl?.kind==="extra-income"?"Engangsindtægt"+(cl.name?" · "+cl.name:""):cl?.kind==="other-receipt"?"Øvrig indbetaling":cl?.kind==="gift"?"Gave modtaget":cl?.kind==="released-savings"?"Frigivet opsparing":cl?.kind==="internal-transfer"?"Intern overførsel":cl?.kind==="spending"?"Forbrug · "+category:a?a.name:r.sharedBoundary?"Personligt bidrag":r.refund?"Refusion":r.amount<0?"Øvrig indbetaling":category==="Ikke forbrug"?"Ikke forbrug":"Forbrug · "+category;
  const cash=!locked&&state.spendingEnabled&&((r.amount<0&&!r.refund)||(r.amount>0&&(r.sharedBoundary||a?.method==="net"||cl?.kind==="spending")));
  const spend=!locked&&state.spendingEnabled&&r.amount>0&&(!r.sharedBoundary&&!a||cl?.kind==="spending");
  const route=state.rawRoutes?.[r.id],options=!locked&&state.spendingEnabled?rawRouteOptions(state,ss.agreements,-minor(r.amount),r.id,r.date):[],routeOk=route&&options.some(o=>o.value===(route.kind==="agreement"?"agreement:"+route.target:route.kind));
  map.set(r.id,{label:route&&!routeOk?"Valgt placering kræver afklaring · "+label:rawRouteLabel(state,r.id,ss.agreements||[])||label,options:!locked&&state.spendingEnabled?rawRouteOptions(state,ss.agreements,-minor(r.amount),r.id,r.date):[],cash:cash?{kind:r.amount<0?"extra-income":"spending",current:cl?.kind||"default",name:cl?.name||null}:null,category:spend?category:null});
 }
 return map;
}
// Allow a user to tag a real bank row before it enters the booked archive.
function rawWaitingPlacement(state,r,isSavings,from,today,blocked,agreements=[]){
 if(!state.spendingEnabled||isSavings||r.hidden||!r.id||blocked.has(r.id)||!["BOOK","PDNG"].includes(r.status)||r.currency!=="DKK"||!Number.isSafeInteger(r.amount)||!r.amount)return null;
 const date=r.booking||r.transaction||r.value;
 if(date&&date<from)return null;
 if(r.status==="PDNG"&&date&&date>today&&r.transaction&&r.transaction<from)return null;
 const cl=state.accountingClasses?.[r.id],cat=state.spendOverrides?.[r.id];
 const label=r.amount>0?(cl?.kind==="extra-income"?"Engangsindtægt"+(cl.name?" · "+cl.name:""):cl?.kind==="released-savings"?"Frigivet opsparing":cl?.kind==="gift"?"Gave modtaget":"Øvrig indbetaling"):(cat?cat==="Ikke forbrug"?cat:"Forbrug · "+cat:"Ikke fordelt endnu");
 return {label:rawRouteLabel(state,r.id,agreements)||label,options:rawRouteOptions(state,agreements,r.amount,r.id,date||today).filter(o=>o.value!=="internal-transfer"),waiting:true,cash:r.amount>0?{kind:"extra-income",current:cl?.kind||"default",name:cl?.name||null}:null,category:r.amount<0?cat||"":null};
}
function rawWaitingBlocked(state,archived,ledger){
 return new Set([...archived.map(r=>r.id),...(ledger.rows||[]).filter(r=>r.confirmed&&r.fingerprint).map(r=>r.fingerprint),...(state.agreements||[]).flatMap(a=>(a.samples||[]).map(r=>r.key)),...financingKeys(state)]);
}
function saveRawWaitingChoice(state,input,p){
 if(input.kind==="category"){
  if(p.category===null||!spendCategories.includes(input.category))throw new SafeError(400,"Vælg en gyldig forbrugskategori.");
  state.spendOverrides={...(state.spendOverrides||{}),[input.id]:input.category};
 }else{
  if(!p.cash||!["default","extra-income"].includes(input.kind))throw new SafeError(400,"Placeringen kan ikke ændres for denne postering.");
  const classes={...(state.accountingClasses||{})};
  if(input.kind==="default")delete classes[input.id];
  else classes[input.id]={kind:"extra-income",name:typeof input.name==="string"&&input.name.trim()?input.name.trim().slice(0,100):null};
  state.accountingClasses=classes;
 }
}

async function rawAssignAction(u,input){
 const d=await budgetRead(u),state=d.state,conn=await rpc("l2c_bank_status",{p_owner:u});
 if(!conn.connected||!state.spendingEnabled)throw new SafeError(409,"Forbind banken og aktivér Forbrug.");
 if(typeof input.id!=="string"||!(/^[0-9a-f]{64}$/.test(input.id)))throw new SafeError(400,"Ugyldigt bank-ID.");
 const today=budgetToday(),info=cycleInfo(internalClean(state,{rows:[]}).state,today),from=info.ready?info.periods.at(-1).from:monthAt(monthIndex(today));
 const archive=await archiveAnalysis(u,state,from,today),ledger=await rpc("l2c_budget_ledger",{p_owner:u});
 const scope=sharedScope(state,archive,ledger),bank=balanceSummary(state,await balanceSessionTag(u,true),true);
 const row=rawPlacement(state,scope,{from,to:today},bank).get(input.id);
 if(!row){
  // Validate against a fresh, owner-authenticated bank response, not client amounts.
  const live=await rawBankAction(u),matches=live.accounts.flatMap(a=>a.groups.flatMap(g=>g.rows)).filter(r=>r.id===input.id&&r.placement?.waiting);
  if(!matches.length||matches.some(r=>r.amount!==matches[0].amount||r.currency!==matches[0].currency))throw new SafeError(409,"Posteringen kunne ikke identificeres sikkert. Hent rådata igen.");
  saveRawRoute(state,input,matches[0].placement.options||[]);
  await budgetSave(u,d);
  const pending=state.pendingBankSnapshot,found=pending?.date===state.lastFetch?.to&&([...(pending?.futureBooked||[]),...(pending?.accounts||[]).filter(a=>a.ok).flatMap(a=>a.rows||[])].some(r=>r.ref===input.id));
  return {ok:true,waiting:true,needsSync:!found};
 }
 saveRawRoute(state,input,row.options||[]);
 await budgetSave(u,d);
 return {ok:true};
}

async function rawBankAction(u){
 const d=await budgetRead(u),state=d.state,session=await liveSession(u),info=await eb("/sessions/"+session.session_id);
 if(info?.status!=="AUTHORIZED"||info?.aspsp?.country!=="DK")throw new SafeError(409,"Banksamtykket er ikke længere aktivt.");
 const today=budgetToday(),cycle=cycleInfo(internalClean(state,{rows:[]}).state,today),from=cycle.ready?cycle.periods.at(-1).from:monthAt(monthIndex(today));
 const excluded=excludedAccountIds(state),selected=[];let unidentified=0;
 for(const a of session.accounts.filter(a=>uuid(a.uid))){
  const meta=info.accounts_data?.find(x=>x.uid===a.uid),ah=meta?.identification_hash;
  if(typeof ah!=="string"||!ah){unidentified++;continue;}
  const id=hash("spend-account:"+ah);if(excluded.has(id))continue;
  selected.push({a,ah,id,savingsName:a.savingsName===true||isSavingsName(meta?.details)||isSavingsName(meta?.product),savingsType:a.savingsType===true,detailsKnown:false});
 }
 if(selected.length>12)throw new SafeError(422,"Antal konti kan ikke håndteres.");
 const saving=chooseSavingsAccount(selected,state.savingsAccountId,state.manualSavingsAccountId);
 // Keep the existing visual purchase privacy rule even in diagnostic mode.
 const archived=await netArchive(u,state),hiddenRows=archived.filter(r=>privatePurchaseMask(state,r.id)!==null);
 const accounts=await Promise.all(selected.map(async (x,i)=>({name:"Konto "+(i+1),isSavings:x.id===saving,...await rawBankAccount(x.a,x.ah,state,hiddenRows,from,today)})));
 const ledger=await rpc("l2c_budget_ledger",{p_owner:u}),scope=sharedScope(state,{rows:archived},ledger),bank={accounts:selected};
 const placement=rawPlacement(state,scope,{from,to:today},bank),blocked=rawWaitingBlocked(state,archived,ledger);
 for(const a of accounts)for(const g of a.groups||[])for(const r of g.rows||[])if(r.id&&!r.hidden){r.placement=placement.get(r.id)||rawWaitingPlacement(state,r,a.isSavings,from,today,blocked,scope.state.agreements);}
 return {from,to:today,checkedAt:new Date().toISOString(),unidentified,accounts,categories:spendCategories};
}

Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method==="GET"){
  try{
   checkConfig();const u=env("LEARN2COUNT_BANK_OWNER_ID"),p=new URL(req.url).searchParams;
   const state=p.get("state")||"",code=p.get("code")||"";
   if(!/^[A-Za-z0-9_-]{43}$/.test(state)||code.length>4096)return redirect(false);
   if(!await rpc("l2c_bank_claim",{p_owner:u,p_hash:hash(state)}))return redirect(false);
   if(!code||p.has("error"))return redirect(false);
   const v=await eb("/sessions","POST",{code});
   const expires=String(v?.access?.valid_until||"");
   const accounts=Array.isArray(v?.accounts)?v.accounts.filter((a:any)=>uuid(a.uid)).map((a:any)=>({uid:a.uid,savingsName:isSavingsName(a.details)||isSavingsName(a.product),savingsType:a.cash_account_type==="SVGS"})):[]; 
   if(!uuid(v?.session_id)||v?.aspsp?.country!=="DK"||!accounts.length||!Number.isFinite(Date.parse(expires))||Date.parse(expires)<=Date.now())return redirect(false);
   const saved=await rpc("l2c_bank_finish",{p_owner:u,p_hash:hash(state),p_encrypted:seal({session_id:v.session_id,accounts,balances:v.access?.balances===true||(v.access?.balances===undefined&&state.startsWith("l2cBal1_"))}),p_expires:expires,p_count:accounts.length});if(!saved){try{await eb("/sessions/"+v.session_id,"DELETE");}catch{}return redirect(false);}
   return redirect(true);
  }catch{return redirect(false);}
 }
 if(req.method==="POST"&&!req.headers.get("origin")){
  try{const input=await req.json();if(input?.action!=="scheduled_budget"||typeof input.token!=="string"||!(/^[0-9a-f]{64}$/.test(input.token)))return json({error:"Ikke tilladt."},403);
   checkConfig();if(!await rpc("l2c_budget_claim_job",{p_hash:hash(input.token)}))return json({error:"Ikke tilladt."},403);
   const u=env("LEARN2COUNT_BANK_OWNER_ID");const status=await rpc("l2c_bank_status",{p_owner:u});if(status?.connected)await budgetSync(u,3,true);return json({ok:true});
  }catch{return json({error:"Planlagt synkronisering mislykkedes."},503);}
 }
 if(req.method!=="POST"||req.headers.get("origin")!==APP)return json({error:"Ikke tilladt."},403);
 try{
  checkConfig();const u=await owner(req);
  const input=await req.json();const action=input?.action;
  if(action==="raw_bank_status")return json(await rawBankAction(u));
  if(action==="raw_bank_assign")return json(await rawAssignAction(u,input));
  if(action==="private_salary")return json(await privateSalaryAction(u,input));
  if(action==="card_check")return json(await detailedCardCheck(u,input));
   if(action==="status"){const status=await rpc("l2c_bank_status",{p_owner:u});const tag=await balanceSessionTag(u,!!status.connected);return json({...status,balancesEnabled:!!tag?.allowed});}
  if(typeof action==="string"&&action.startsWith("budget_"))return json(await budgetAction(u,input));
  if(typeof action==="string"&&action.startsWith("spend_"))return json(await spendingAction(u,input));
  if(action==="preview")return json(await preview(u,input.month));
  if(action==="apply_import")return json(await applyImport(u,input));
  if(action==="start"){
   const prior=await rpc("l2c_bank_status",{p_owner:u});if(prior.has_session)throw new SafeError(409,"Afbryd den gamle forbindelse først.");
   const data=await eb("/aspsps?country=DK&psu_type=personal");
   const bank=data?.aspsps?.find((x:any)=>x.country==="DK"&&/l(?:å|aa)n\s*(?:&|og)\s*spar/i.test(x.name||""));
   if(!bank||!Number.isFinite(bank.maximum_consent_validity)||bank.maximum_consent_validity<600)throw new SafeError(502,"Lån & Spar blev ikke fundet.");
   const state="l2cBal1_"+Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url").slice(0,35);
   if(!await rpc("l2c_bank_begin",{p_owner:u,p_hash:hash(state)}))throw new SafeError(409,"Forbindelsen er allerede oprettet.");
   const expires=new Date(Date.now()+1000*(Math.min(bank.maximum_consent_validity,180*86400)-60)).toISOString();
   const v=await eb("/auth","POST",{access:{valid_until:expires,balances:true,transactions:true},aspsp:{name:bank.name,country:"DK"},state,redirect_url:CALLBACK,psu_type:"personal",language:"da"});
   let url:URL;try{url=new URL(v?.url);}catch{throw new SafeError(502,"BANK_AUTH: Intet gyldigt godkendelseslink modtaget.");}if(url.protocol!=="https:"||!(url.hostname==="enablebanking.com"||url.hostname.endsWith(".enablebanking.com")))throw new SafeError(502,"Ugyldigt godkendelseslink.");
   return json({url:url.href});
  }
  if(action==="disconnect"){
   const s=await rpc("l2c_bank_session",{p_owner:u});
   if(s){const v=unseal(s);if(!uuid(v.session_id))throw new SafeError(503,"Forbindelsen kunne ikke læses.");await eb("/sessions/"+v.session_id,"DELETE");}
   await rpc("l2c_bank_clear",{p_owner:u});return json({connected:false,accounts:0,has_session:false});
  }
  return json({error:"Ukendt handling."},400);
 }catch(e){if(e instanceof SafeError)return json({error:e.label},e.status);return json({error:"BANK_INTERNAL: Bankforbindelsen kunne ikke gennemføres. Prøv igen."},500);}
});