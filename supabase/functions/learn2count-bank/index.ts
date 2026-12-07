import { createPrivateKey, sign, createHash, randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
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
async function jwt(){
 const now=Math.floor(Date.now()/1000);
 const b64=(x: unknown)=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const unsigned=b64({typ:"JWT",alg:"RS256",kid:env("ENABLE_BANKING_APP_ID")})+"."+b64({iss:"enablebanking.com",aud:"api.enablebanking.com",iat:now,exp:now+120});
 try {
  const text=pem();
  let sig:Uint8Array;
  if(text.includes("-----BEGIN PRIVATE KEY-----")){
   const der=Buffer.from(text.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,""),"base64");
   const privateKey=await crypto.subtle.importKey("pkcs8",new Uint8Array(der),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
   sig=new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",privateKey,new TextEncoder().encode(unsigned)));
  }else if(text.includes("-----BEGIN RSA PRIVATE KEY-----")){
   sig=sign("RSA-SHA256",Buffer.from(unsigned),createPrivateKey(text));
  }else throw Error("PEM format");
  return unsigned+"."+Buffer.from(sig).toString("base64url");
 }catch{throw new SafeError(503,"BANK_KEY: Den private nøgle kunne ikke læses eller bruges til signering. Kontrollér hele PEM-filen i Supabase.");}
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
 const token=await jwt();const step=path.startsWith("/aspsps")?"BANK_LIST":path==="/auth"?"BANK_AUTH":"BANK_SESSION";
 let r:Response;
 try{r=await fetch(BASE+path,{method,headers:{Authorization:"Bearer "+token,Accept:"application/json","Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(20000)});}catch{throw new SafeError(502,step+": Kunne ikke kontakte Enable Banking.");}
 if(!r.ok)throw new SafeError(r.status===429?429:502,step+": Enable Banking afviste forespørgslen ("+r.status+").");
 if(r.status===204)return null;try{const t=await r.text();return t?JSON.parse(t):null;}catch{throw new SafeError(502,step+": Ugyldigt svar fra Enable Banking.");}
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