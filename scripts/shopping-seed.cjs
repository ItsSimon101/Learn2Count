/* Temporary one-time private seed, limited to two upstream calls. */
const C=require("../shopping-core.js");
const DB="https://xytmvukjbzejqznzmnvb.supabase.co", PUB="sb_publishable_4P1QwyR4fASzDylmmI0j9g_fVURA-XH";
const token=process.env.L2C_SHOP_SEED_TOKEN;
async function gate(provider,rows=null,ids=[]){
 const r=await fetch(DB+"/rest/v1/rpc/l2c_shop_seed_once",{method:"POST",headers:{apikey:PUB,"Content-Type":"application/json"},body:JSON.stringify({p_token:token,p_provider:provider,p_rows:rows,p_ids:ids}),signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error("seed gate HTTP "+r.status);
 return (await r.json())===true;
}
(async()=>{
 if(process.env.VERCEL_ENV!=="production"||!token){console.log("SHOP_SEED disabled");return}
 const jobs=[["shelf","SHELFATLAS_API_KEY","https://api.shelfatlas.com/api/v1/public/catalog/offers?chain_slug=rema&limit=200"],["prej","PREJ_API_KEY","https://api.prej.app/v1/products?sort=chain_count&grocery=1&exclude_border_trade=1&limit=100"]];
 for(const [provider,key,url] of jobs){
  try{
   if(!process.env[key])throw Error("missing provider credential");
   if(!await gate(provider)){console.log("SHOP_SEED "+provider+" already claimed or expired");continue}
   const r=await fetch(url,{headers:{Authorization:"Bearer "+process.env[key],Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(12000)});
   const j=await r.json();
   if(!r.ok)throw Error("provider HTTP "+r.status);
   const raw=provider==="shelf"?j.data:j.products;
   if(!Array.isArray(raw))throw Error("unrecognized response");
   const rows=provider==="shelf"?raw.map(x=>C.fromShelf(x,"rema1000")).filter(Boolean):raw.flatMap(C.fromPrej);
   const usable=rows.filter(x=>C.active(x));
   const ids=provider==="prej"?[...new Set(usable.map(x=>x.id.split(":")[1]).filter(x=>/^\d{1,16}$/.test(x)))]:[];
   if(!await gate(provider,usable,ids))throw Error("save rejected");
   console.log("SHOP_SEED "+JSON.stringify({provider,returned:raw.length,normalized:rows.length,active:usable.length,ids:ids.length,groups:new Set(usable.map(x=>x.group)).size,stores:Object.fromEntries(C.stores.map(([k])=>[k,usable.filter(x=>x.store===k).length])),remaining:r.headers.get("x-quota-remaining")||r.headers.get("x-ratelimit-remaining-day"),partial:provider==="shelf"?!!j.pagination?.cursor:j.total>raw.length}));
  }catch(e){console.log("SHOP_SEED "+provider+" failed: "+e.message)}
 }
})();
