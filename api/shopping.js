/* Authenticated, bounded shopping imports. Never forward provider credentials to clients. */
const C=require("../shopping-core.js");
const DB="https://xytmvukjbzejqznzmnvb.supabase.co", PUB="sb_publishable_4P1QwyR4fASzDylmmI0j9g_fVURA-XH";
const SHELF="https://api.shelfatlas.com/api/v1/public/catalog/", PREJ="https://api.prej.app/v1/";
const utcDay=()=>new Date().toISOString().slice(0,10);
const known=new Set(C.stores.map(s=>s[0]));
const sleepError=(message,status=503)=>Object.assign(new Error(message),{status});
const cleanQuery=q=>String(q??"").trim().replace(/\s+/g," ").slice(0,80);
async function json(url,opts){
 const r=await fetch(url,{...opts,redirect:"error",signal:AbortSignal.timeout(12000)});
 let data;try{data=await r.json()}catch{data=null}
 return{r,data};
}
function database(token){
 const headers={apikey:PUB,Authorization:"Bearer "+token,"Content-Type":"application/json"};
 return async function db(path,{method="GET",body,prefer}={}){
  const {r,data}=await json(DB+path,{method,headers:{...headers,...(prefer?{Prefer:prefer}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  if(!r.ok)throw sleepError("Shopping-databasen kunne ikke tilgås.",r.status===401?401:503);
  return data;
 };
}
async function authenticate(req){
 const a=String(req.headers.authorization||"");
 if(!/^Bearer [A-Za-z0-9._-]+$/.test(a))throw sleepError("Log ind først.",401);
 const db=database(a.slice(7));
 const u=await db("/auth/v1/user");
 if(!u?.id)throw sleepError("Log ind først.",401);
 const member=await db("/rest/v1/l2c_shop_members?select=user_id&limit=1");
 if(!member?.some(m=>m.user_id===u.id))throw sleepError("Indkøb er kun tilgængeligt for den private husstand.",403);
 return db;
}
async function cache(db,scope){const a=await db("/rest/v1/l2c_shop_cache?scope=eq."+encodeURIComponent(scope)+"&select=*");return a?.[0]||null}
async function save(db,scope,provider,payload,complete,note){
 await db("/rest/v1/l2c_shop_cache?on_conflict=scope",{method:"POST",prefer:"resolution=merge-duplicates,return=minimal",body:{scope,provider,payload,complete,note,updated_at:new Date().toISOString()}});
}
async function registerIds(db,rows){
 const ids=C.prejIds(rows).slice(0,500);if(!ids.length)return;
 const at=new Date().toISOString();
 await db("/rest/v1/l2c_shop_product_ids?on_conflict=provider_id",{method:"POST",prefer:"resolution=merge-duplicates,return=minimal",body:ids.map(provider_id=>({provider_id,seen_at:at}))});
}
async function upstream(db,provider,requestKey,url){
 const key=process.env[provider==="shelf"?"SHELFATLAS_API_KEY":"PREJ_API_KEY"];
 if(!key)throw sleepError("Datakilden er ikke konfigureret.");
 const reserved=await db("/rest/v1/rpc/l2c_shop_claim",{method:"POST",body:{p_provider:provider,p_request_key:requestKey}});
 if(reserved!==true)throw sleepError("Allerede hentet i dag eller dagens opdateringsgrænse nået.",429);
 const {r,data}=await json(url,{headers:{Authorization:"Bearer "+key,Accept:"application/json"}});
 if(!r.ok||!data)throw sleepError(r.status===429?"Datakildens kvote er nået.":"Datakilden svarer ikke ("+r.status+").",r.status===429?429:502);
 return data;
}
function isToday(row){return row?.updated_at?.slice(0,10)===utcDay()}
function validPayload(row){return Array.isArray(row?.payload)?row.payload:[]}
function addOld(rows,old){return [...new Map([...old,...rows].filter(x=>x&&C.active(x)).map(r=>[r.id,r])).values()]}
async function syncChains(db){
 const old=await cache(db,"shelf:chains");if(old?.payload&&Object.keys(old.payload).length&&Date.now()-Date.parse(old.updated_at)<7*86400000)return old.payload;
 try{
  const data=await upstream(db,"shelf","chains",SHELF+"chains");
  const arr=Array.isArray(data.data)?data.data:Array.isArray(data.chains)?data.chains:Array.isArray(data)?data:null;
  if(!arr)throw sleepError("Ukendt butiksliste.");
  const mapping={};
  for(const x of arr){const k=C.storeKey(x.slug||x.chainSlug)||C.storeKey(x.name||x.chainName);if(k&&typeof (x.slug||x.chainSlug)==="string")mapping[k]=x.slug||x.chainSlug}
  if(!Object.keys(mapping).length)throw sleepError("Ingen understøttede butikker fundet.");
  await save(db,"shelf:chains","shelf",mapping,true,"");return mapping;
 }catch(e){if(old?.payload&&Object.keys(old.payload).length)return old.payload;throw e}
}
async function syncShelf(db,store){
 const scope="shelf:store:"+store,old=await cache(db,scope);
 if(isToday(old))return{provider:"ShelfAtlas",store,count:validPayload(old).length,complete:old.complete,note:old.note};
 let rows=[],complete=false,note="",pages=0;
 try{
  const mapping=await syncChains(db),slug=mapping[store];
  if(!slug){await save(db,scope,"shelf",[],false,"Butikken er ikke dækket.");return{provider:"ShelfAtlas",store,count:0,complete:false,note:"Butikken er ikke dækket."}}
  let cursor=null;const limit=store==="fotex"||store==="lidl"?12:store==="rema1000"?6:4;
  for(let page=1;page<=limit;page++){
   const p=new URLSearchParams({chain_slug:slug,limit:"200"});if(cursor)p.set("cursor",cursor);
   const data=await upstream(db,"shelf",scope+":"+page,SHELF+"offers?"+p);
   if(!Array.isArray(data.data))throw sleepError("Ukendt tilbudsformat.");
   pages++;rows.push(...data.data.map(x=>C.fromShelf(x,store)).filter(Boolean));
   cursor=data.pagination?.cursor||null;if(!cursor){complete=true;break}
  }
  if(!complete)note="Kun en del af kataloget er hentet.";
 }catch(e){note=e.message||"Kunne ikke hente tilbud."}
 if(pages){rows=complete?rows:addOld(rows,validPayload(old));await save(db,scope,"shelf",rows,complete,note)}
 else rows=validPayload(old);
 return{provider:"ShelfAtlas",store,count:rows.length,complete,note};
}
async function syncPrej(db,store){
 const scope="prej:store:"+store,old=await cache(db,scope);
 if(isToday(old))return{provider:"Prej",store,count:validPayload(old).length,complete:old.complete,note:old.note};
 let rows=[],complete=false,note="",pages=0;
 try{
  // 365discount is flyer-only; allocate more pages there. Other chains get one offer page.
  const limit=store==="365discount"?6:1;
  for(let page=1;page<=limit;page++){
   const p=new URLSearchParams({chain:store,on_offer:"1",grocery:"1",exclude_border_trade:"1",limit:"100",page:String(page)});
   const data=await upstream(db,"prej",scope+":"+page,PREJ+"products?"+p);
   if(!Array.isArray(data.products))throw sleepError("Ukendt produktformat.");
   pages++;const normalized=data.products.flatMap(C.fromPrej);rows.push(...normalized.filter(x=>x.store===store&&x.offer));await registerIds(db,normalized);
   if(data.products.length<100||Number.isFinite(data.total)&&page*100>=data.total){complete=true;break}
  }
  if(!complete)note="Kun en del af tilbuddene er hentet.";
 }catch(e){note=e.message||"Kunne ikke hente tilbud."}
 if(pages){rows=complete?rows:addOld(rows,validPayload(old));await save(db,scope,"prej",rows,complete,note)}
 else rows=validPayload(old);
 return{provider:"Prej",store,count:rows.length,complete,note};
}
async function searchPrej(db,q){
 const scope="prej:search:"+C.norm(q).slice(0,80),old=await cache(db,scope);
 if(isToday(old))return{count:validPayload(old).length,complete:old.complete,note:old.note};
 try{
  const p=new URLSearchParams({q,grocery:"1",exclude_border_trade:"1",limit:"100"});
  const data=await upstream(db,"prej",scope,PREJ+"products?"+p);
  if(!Array.isArray(data.products))throw sleepError("Ukendt produktformat.");
  const rows=data.products.flatMap(C.fromPrej);
  const complete=data.products.length<100||Number.isFinite(data.total)&&data.total<=100,note=complete?"":"De første 100 produktresultater er hentet. Præcisér søgningen for flere.";
  await save(db,scope,"prej",rows,complete,note);
  await registerIds(db,rows);
  return{count:rows.length,complete,note};
 }catch(e){return{count:validPayload(old).length,complete:false,note:e.message||"Søgningen kunne ikke hentes."}}
}
async function syncKnown(db){
 const scope="prej:batch:known",old=await cache(db,scope);
 if(isToday(old))return{count:validPayload(old).length,complete:old.complete,note:"De kendte priser er allerede opdateret i dag."};
 const registry=await db("/rest/v1/l2c_shop_product_ids?select=provider_id&order=seen_at.asc,provider_id.asc&limit=500");
 const ids=(registry||[]).map(x=>String(x.provider_id)).filter(x=>/^\d{1,16}$/.test(x)).slice(0,500);
 if(!ids.length)return{count:0,complete:false,note:"Ingen kendte varer endnu. Hent tilbud eller søg først."};
 const data=await upstream(db,"prej","batch:known",PREJ+"products/batch?ids="+encodeURIComponent(ids.join(",")));
 const products=C.parsePrejBatch(data);
 if(!products)throw sleepError("Ukendt batchformat fra Prej.",502);
 const wanted=new Set(ids),rows=products.filter(x=>wanted.has(String(x.id))).flatMap(C.fromPrej).filter(r=>C.active(r));
 const returned=new Set(products.filter(x=>wanted.has(String(x.id))).map(x=>String(x.id)));
 const older=validPayload(old).filter(r=>!wanted.has(String(r.id).split(":")[1]));
 const note=returned.size<ids.length?"Nogle kendte varer blev ikke returneret. Dækningen er delvis.":"";
 await save(db,scope,"prej",addOld(rows,older),returned.size===ids.length,note);
 await registerIds(db,rows);
 return{count:rows.length,products:returned.size,requested:ids.length,complete:returned.size===ids.length,note};
}
async function catalogue(db){
 const cutoff=new Date(Date.now()-14*86400000).toISOString();
 // Fetch store scopes and recent search scopes separately so PostgREST's row cap never hides a store.
 const all=await db("/rest/v1/l2c_shop_cache?scope=neq.shelf%3Achains&updated_at=gte."+encodeURIComponent(cutoff)+"&select=scope,provider,payload,complete,note,updated_at&order=updated_at.desc&limit=250");
 const meta=new Map(all.filter(x=>x.scope.startsWith("shelf:meta:")).flatMap(validPayload).filter(p=>p.id).map(p=>[p.id,p]));
 const newest=all.filter(x=>x.scope.startsWith("shelf:store:")&&x.complete);
 const current=new Set(newest.map(x=>x.scope.split(":").pop()));
 const full=all.filter(x=>x.scope.startsWith("shelf:full:"));
 const fullComplete=new Set(full.filter(x=>x.complete).map(x=>x.scope.split(":")[2]));
 const usable=all.filter(x=>{
  if(x.scope.startsWith("shelf:meta:"))return false;
  const bits=x.scope.split(":");
  if(bits[0]==="shelf"&&["seed","expansion","full"].includes(bits[1])){
   const store=bits[2];if(current.has(store))return false;
   if(fullComplete.has(store)&&bits[1]!=="full")return false;
  }
  return true;
 });
 const rows=C.dedupe(usable.flatMap(validPayload).map(r=>{
  const p=meta.get(r.shelfProductId);
  return C.recategorize(p?{...r,brand:r.brand||p.brand||"",barcode:r.barcode||p.ean||"",providerCategory:r.providerCategory||p.category||""}:r);
 }).filter(Boolean));
 const status=all.filter(x=>x.scope.includes(":store:")).map(x=>({scope:x.scope,provider:x.provider,count:validPayload(x).length,complete:x.complete,note:x.note,updated_at:x.updated_at}));
 for(const [store] of C.stores){
  if(current.has(store))continue;
  const pages=full.filter(x=>x.scope.split(":")[2]===store);
  if(pages.length){const count=pages.reduce((n,x)=>n+validPayload(x).length,0);status.push({scope:"shelf:store:"+store,provider:"shelf",count,complete:fullComplete.has(store),note:count===0?"Ingen tilbud returneret fra ShelfAtlas.":fullComplete.has(store)?"":"Delvis dækning",updated_at:pages[0].updated_at})}
 }
 // History is a best-effort enhancement. No provider requests, no additional cache writes on browsing.
 try{
  const comparable=rows.filter(r=>r.classified!==false&&!r.conditional&&r.amount&&r.unit);
  const history=new Map();
  for(let i=0;i<comparable.length;i+=1000){
   const keys=comparable.slice(i,i+1000).map(r=>({id:r.id,store:r.store,name:r.name,unit:r.unit,amount:r.amount,classified:r.classified,conditional:r.conditional,category:r.category}));
   const stats=await db("/rest/v1/rpc/l2c_shop_price_evaluations",{method:"POST",body:{p_rows:keys}});
   for(const h of stats||[])history.set(h.id,h);
  }
  for(const r of rows){const assessment=C.evaluatePrice(r,history.get(r.id));if(assessment)r.priceEvaluation=assessment}
 }catch(e){console.warn("Shopping price history unavailable");}
 return{rows,status,lastUpdated:all[0]?.updated_at||null};
}
// Scheduled worker gets only narrowly scoped shopping access, never a service-role key.
function schedulerDatabase(secret){
 const rpc=async (op,data={})=>{
  const {r,data:result}=await json(DB+"/rest/v1/rpc/l2c_shop_scheduler",{method:"POST",headers:{apikey:PUB,"Content-Type":"application/json"},body:JSON.stringify({p_token:secret,p_op:op,p_data:data})});
  if(!r.ok)throw sleepError("Scheduled shopping database operation failed.",503);
  return result;
 };
 const db=async(path,{method="GET",body}={})=>{
  if(path==="/rest/v1/rpc/l2c_shop_claim")return rpc("claim",{provider:body.p_provider,request_key:body.p_request_key});
  if(path.startsWith("/rest/v1/l2c_shop_cache?scope=eq."))return rpc("cache",{scope:decodeURIComponent(path.split("scope=eq.")[1].split("&")[0])});
  if(path.startsWith("/rest/v1/l2c_shop_cache?on_conflict=")&&method==="POST")return rpc("save",body);
  if(path.startsWith("/rest/v1/l2c_shop_product_ids?select="))return rpc("ids");
  // Batch refresh does not discover new product IDs. Leave their ordering intact.
  if(path.startsWith("/rest/v1/l2c_shop_product_ids?on_conflict=")&&method==="POST")return null;
  throw sleepError("Unsupported scheduled database operation.",403);
 };
 return {rpc,db};
}
function shelfRefreshDay(now=new Date()){return [0,4].includes(now.getUTCDay());}
async function runScheduled(secret,now=new Date(),deps={}){
 const {rpc,db}=deps.database||schedulerDatabase(secret);
 if(!await rpc("start"))return{skipped:true,note:"Already started today."};
 const result={prej:null,shelf:[]};
 const attempt=async fn=>{try{return await fn()}catch(e){return{failed:true,note:e.status?e.message:"Refresh failed."}}};
 try{
  const prej=attempt(()=> (deps.syncKnown||syncKnown)(db));
  const shelf=shelfRefreshDay(now)?(async()=>{
   if(!deps.syncShelf){try{await syncChains(db)}catch(e){return C.stores.map(([store])=>({store,failed:true,note:e.status?e.message:"Chain list unavailable."}))}}
   return Promise.all(C.stores.map(([store])=>attempt(async()=>({store,...await (deps.syncShelf||syncShelf)(db,store)}))));
  })():Promise.resolve([]);
  [result.prej,result.shelf]=await Promise.all([prej,shelf]);
  return result;
 }finally{await rpc("finish",result)}
}
module.exports=async function handler(req,res){
 res.setHeader("Cache-Control","private, no-store");res.setHeader("Vary","Authorization");res.setHeader("X-Content-Type-Options","nosniff");
 try{
  if(req.method!=="GET"&&req.method!=="POST"){res.setHeader("Allow","GET, POST");return res.status(405).json({error:"Metoden er ikke understøttet."})}
  const db=await authenticate(req);
  if(req.method==="GET")return res.status(200).json(await catalogue(db));
  let b=req.body;if(typeof b==="string"){try{b=JSON.parse(b)}catch{b={}}}b=b||{};
  if(b.action==="batch")return res.status(200).json(await syncKnown(db));
  if(b.action==="chains"){const mapping=await syncChains(db);return res.status(200).json({stores:Object.keys(mapping)})}
  if(b.action==="refresh"&&known.has(b.store)){
   const result=[await syncShelf(db,b.store)];return res.status(200).json({result})
  }
  if(b.action==="search"){const q=cleanQuery(b.query);if(q.length<2||!C.norm(q))return res.status(400).json({error:"Skriv mindst to tegn."});return res.status(200).json(await searchPrej(db,q))}
  return res.status(400).json({error:"Ukendt handling."});
 }catch(e){return res.status(e.status||503).json({error:e.status?e.message:"Indkøb kunne ikke hentes. Prøv igen senere."})}
};

module.exports.runScheduled=runScheduled;
module.exports.shelfRefreshDay=shelfRefreshDay;
