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
 const targets=await rpc("l2c_bank_import_targets",{p_owner:u,p_month:from});
 const session=await liveSession(u);
 const info=await eb("/sessions/"+session.session_id);
 if(info?.status!=="AUTHORIZED"||info?.aspsp?.country!=="DK")throw new SafeError(409,"Banksamtykket er ikke længere aktivt.");
 const accounts=session.accounts.filter((a:any)=>uuid(a.uid));
 if(!accounts.length||accounts.length>12)throw new SafeError(422,"Antal konti kan ikke håndteres i denne version.");
 const candidates=new Map<string,any>(),ambiguous=new Set<string>();let skipped=0,unidentifiedAccounts=0,requestCount=0;
 for(let i=0;i<accounts.length;i++){
  const a=accounts[i];
  const meta=Array.isArray(info.accounts_data)?info.accounts_data.find((x:any)=>x.uid===a.uid):null;
  const accountHash=meta?.identification_hash;
  if(typeof accountHash!=="string"||!accountHash){unidentifiedAccounts++;continue;}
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
    else if(!old)candidates.set(row.key,row);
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
 const group=new Map<string,any[]>();
 for(const t of all){const k=t.date+"|"+Math.round(Math.abs(t.amount)*100);const a=group.get(k)||[];a.push(t);group.set(k,a);}
 const rows=all.filter(t=>!seen.has(t.key)).map(t=>{
  const others=(group.get(t.date+"|"+Math.round(Math.abs(t.amount)*100))||[]).filter(o=>o.account!==t.account&&o.amount===-t.amount);
  const own=(group.get(t.date+"|"+Math.round(Math.abs(t.amount)*100))||[]).filter(o=>o.amount===t.amount);
  const transfer=others.length===1&&own.length===1;
  return {date:t.date,amount:t.amount,name:t.name,account:t.account,transfer,token:seal({type:"import-v1",owner:u,session:session.session_id,key:t.key,date:t.date,amount:t.amount,name:t.name,expires:Date.now()+30*60000})};
 }).sort((a,b)=>a.date.localeCompare(b.date)||a.account-b.account||a.name.localeCompare(b.name));
 return {rows,targets,skipped,unidentifiedAccounts,reviewed:seen.size};
}
async function applyImport(u:string,input:any){
 const session=await liveSession(u);
 if(typeof input.token!=="string"||input.token.length>4096)throw new SafeError(400,"Ugyldig postering.");
 let t:any;try{t=unseal(input.token);}catch{throw new SafeError(400,"Ugyldig postering.");}
 if(t.type!=="import-v1"||t.owner!==u||t.session!==session.session_id||!Number.isFinite(t.expires)||t.expires<Date.now())throw new SafeError(409,"Importoversigten er udløbet. Hent posteringerne igen.");
 const decision=input.decision,kind=input.kind,target=input.target;
 if(!["new","match","ignore"].includes(decision)||decision!=="ignore"&&!(t.amount>0?kind==="income":["expense","savings"].includes(kind))||decision==="match"&&!uuid(target))throw new SafeError(400,"Vælg en gyldig handling.");
 const name=typeof input.name==="string"?input.name.trim().slice(0,150):t.name;
 return await rpc("l2c_bank_import_apply",{p_owner:u,p_key:t.key,p_date:t.date,p_amount:t.amount,p_kind:decision==="ignore"?null:kind,p_name:name,p_decision:decision,p_target:decision==="match"?target:null});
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
   const accounts=Array.isArray(v?.accounts)?v.accounts.filter((a:any)=>uuid(a.uid)).map((a:any)=>({uid:a.uid})):[]; 
   if(!uuid(v?.session_id)||v?.aspsp?.country!=="DK"||!accounts.length||!Number.isFinite(Date.parse(expires))||Date.parse(expires)<=Date.now())return redirect(false);
   const saved=await rpc("l2c_bank_finish",{p_owner:u,p_hash:hash(state),p_encrypted:seal({session_id:v.session_id,accounts}),p_expires:expires,p_count:accounts.length});if(!saved){try{await eb("/sessions/"+v.session_id,"DELETE");}catch{}return redirect(false);}
   return redirect(true);
  }catch{return redirect(false);}
 }
 if(req.method!=="POST"||req.headers.get("origin")!==APP)return json({error:"Ikke tilladt."},403);
 try{
  checkConfig();const u=await owner(req);
  const input=await req.json();const action=input?.action;
  if(action==="status")return json(await rpc("l2c_bank_status",{p_owner:u}));
  if(action==="preview")return json(await preview(u,input.month));
  if(action==="apply_import")return json(await applyImport(u,input));
  if(action==="start"){
   const prior=await rpc("l2c_bank_status",{p_owner:u});if(prior.has_session)throw new SafeError(409,"Afbryd den gamle forbindelse først.");
   const data=await eb("/aspsps?country=DK&psu_type=personal");
   const bank=data?.aspsps?.find((x:any)=>x.country==="DK"&&/l(?:å|aa)n\s*(?:&|og)\s*spar/i.test(x.name||""));
   if(!bank||!Number.isFinite(bank.maximum_consent_validity)||bank.maximum_consent_validity<600)throw new SafeError(502,"Lån & Spar blev ikke fundet.");
   const state=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
   if(!await rpc("l2c_bank_begin",{p_owner:u,p_hash:hash(state)}))throw new SafeError(409,"Forbindelsen er allerede oprettet.");
   const expires=new Date(Date.now()+1000*(Math.min(bank.maximum_consent_validity,180*86400)-60)).toISOString();
   const v=await eb("/auth","POST",{access:{valid_until:expires,balances:false,transactions:true},aspsp:{name:bank.name,country:"DK"},state,redirect_url:CALLBACK,psu_type:"personal",language:"da"});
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