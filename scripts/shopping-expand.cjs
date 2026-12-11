/* One-time, private, individually bounded catalogue expansion. */
const C=require("../shopping-core.js");
const DB="https://xytmvukjbzejqznzmnvb.supabase.co", PUB="sb_publishable_4P1QwyR4fASzDylmmI0j9g_fVURA-XH";
const token=process.env.L2C_SHOP_EXPANSION_TOKEN;
let calls={shelf:0,prej:0};
async function gate(slot,scope=null,rows=null,ids=[],complete=false){
 const r=await fetch(DB+"/rest/v1/rpc/l2c_shop_import_once",{method:"POST",headers:{apikey:PUB,"Content-Type":"application/json"},body:JSON.stringify({p_token:token,p_slot:slot,p_scope:scope,p_rows:rows,p_ids:ids,p_complete:complete}),signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error("gate HTTP "+r.status);
 return (await r.json())===true;
}
async function request(provider,url,scope,normalize){
 const max=provider==="shelf"?10:3;if(calls[provider]>=max)return null;
 const slot=provider+(++calls[provider]);
 try{
  if(!await gate(slot)){console.log("EXPANSION "+slot+" unavailable");return null}
  const key=process.env[provider==="shelf"?"SHELFATLAS_API_KEY":"PREJ_API_KEY"];
  const r=await fetch(url,{headers:{Authorization:"Bearer "+key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(12000)});
  if(!r.ok){console.log("EXPANSION "+slot+" HTTP "+r.status);return null}
  const data=await r.json(),result=normalize(data),rows=result.rows,ids=result.ids||[];
  if(!await gate(slot,scope,rows,ids,!!result.complete))throw Error("save rejected");
  console.log("EXPANSION "+JSON.stringify({slot,scope,raw:result.raw,rows:rows.length,known:rows.filter(x=>x.classified!==false).length,unknown:rows.filter(x=>x.classified===false).length,ids:ids.length,stores:Object.fromEntries(C.stores.map(([k])=>[k,rows.filter(x=>x.store===k).length])),remaining:r.headers.get("x-quota-remaining")||r.headers.get("x-ratelimit-remaining-day"),complete:!!result.complete}));
  return data;
 }catch(e){console.log("EXPANSION "+slot+" failed: "+e.message);return null}
}
const shelfBase="https://api.shelfatlas.com/api/v1/public/catalog/";
async function shelf(){
 const data=await request("shelf",shelfBase+"chains","shelf:expansion:chains",j=>({rows:[],raw:(j.data||[]).length,complete:true}));
 let mapping={};
 if(data){for(const x of (data.data||[])){const k=C.storeKey(x.slug||x.chainSlug)||C.storeKey(x.name||x.chainName);if(k)mapping[k]=x.slug||x.chainSlug}}
 else mapping={netto:"netto",lidl:"lidl",fotex:"fotex",rema1000:"rema"};
 console.log("EXPANSION chains "+JSON.stringify(mapping));
 // Round-robin to cover underrepresented chains before taking further pages.
 const states=["lidl","fotex","netto","365discount","rema1000"].filter(k=>mapping[k]).map(k=>({k,slug:mapping[k],page:0,cursor:null,done:false}));
 while(calls.shelf<10&&states.some(s=>!s.done)){
  for(const s of states){
   if(s.done||calls.shelf>=10)continue;
   const p=new URLSearchParams({chain_slug:s.slug,limit:"200"});if(s.cursor)p.set("cursor",s.cursor);
   s.page++;
   const j=await request("shelf",shelfBase+"offers?"+p,"shelf:expansion:"+s.k+":"+s.page,d=>{
    if(!Array.isArray(d.data))throw Error("unexpected offer format");
    const rows=d.data.map(x=>C.fromShelf(x,s.k)).filter(Boolean);
    return{rows,raw:d.data.length,complete:!d.pagination?.cursor}
   });
   const next=j?.pagination?.cursor;if(!next||next===s.cursor)s.done=true;else s.cursor=next;
  }
 }
}
async function prej(){
 const queries=[{chain:"lidl",on_offer:"1"},{chain:"365discount",on_offer:"1"},{sort:"chain_count",page:"2"}];
 for(let i=0;i<queries.length;i++){
  const p=new URLSearchParams({grocery:"1",exclude_border_trade:"1",limit:"100",...queries[i]});
  await request("prej","https://api.prej.app/v1/products?"+p,"prej:expansion:"+i,j=>{
   if(!Array.isArray(j.products))throw Error("unexpected product format");
   const rows=j.products.flatMap(C.fromPrej),ids=C.prejIds(rows);
   return{rows,ids,raw:j.products.length,complete:j.total<=j.products.length}
  });
 }
}
(async()=>{if(process.env.VERCEL_ENV!=="production"||!token){console.log("EXPANSION disabled");return}
 await Promise.all([shelf(),prej()]);console.log("EXPANSION finished "+JSON.stringify(calls));
})();
