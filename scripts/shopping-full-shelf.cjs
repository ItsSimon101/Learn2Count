/* One-time private import: at most 40 ShelfAtlas calls, no Prej calls. */
const C=require("../shopping-core.js");
const DB="https://xytmvukjbzejqznzmnvb.supabase.co", PUB="sb_publishable_4P1QwyR4fASzDylmmI0j9g_fVURA-XH", BASE="https://api.shelfatlas.com/api/v1/public/catalog/";
const token=process.env.L2C_SHOP_SHELF_IMPORT_TOKEN;
const mapping={fotex:"foetex",lidl:"lidl",netto:"netto","365discount":"coop-365discount",rema1000:"rema"};
let calls=0,stopped=false;const links=new Set();
async function gate(slot,scope=null,rows=null,complete=false,note=""){
 const r=await fetch(DB+"/rest/v1/rpc/l2c_shop_shelf_import_once",{method:"POST",headers:{apikey:PUB,"Content-Type":"application/json"},body:JSON.stringify({p_token:token,p_slot:slot,p_scope:scope,p_rows:rows,p_complete:complete,p_note:note}),signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error("gate HTTP "+r.status);
 return (await r.json())===true;
}
async function request(path,scope,normalize,cap=40){
 if(stopped||calls>=cap)return null;
 const slot=++calls;
 try{
  if(!await gate(slot)){console.log("SHELF_IMPORT slot "+slot+" unavailable");return null}
  const r=await fetch(BASE+path,{headers:{Authorization:"Bearer "+process.env.SHELFATLAS_API_KEY,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(12000)});
  if(!r.ok){if([401,403,429].includes(r.status))stopped=true;console.log("SHELF_IMPORT slot "+slot+" HTTP "+r.status);return null}
  const j=await r.json(),x=normalize(j);
  if(!await gate(slot,scope,x.rows,x.complete,x.note||""))throw Error("save rejected");
  console.log("SHELF_IMPORT "+JSON.stringify({slot,scope,raw:x.raw,saved:x.rows.length,complete:x.complete,remaining:r.headers.get("x-quota-remaining")}));
  return j;
 }catch(e){console.log("SHELF_IMPORT "+slot+" failed: "+e.message);return null}
}
async function chain(store,slug){
 let cursor=null,page=0,total=0;
 const visited=new Set();
 while(!stopped&&calls<32){
  const p=new URLSearchParams({chain_slug:slug,limit:"200"});if(cursor)p.set("cursor",cursor);
  const scope="shelf:full:"+store+":"+(++page);
  const j=await request("offers?"+p,scope,d=>{
   if(!Array.isArray(d.data))throw Error("Unexpected offer response");
   const rows=d.data.map(x=>C.fromShelf(x,store)).filter(Boolean);
   for(const r of rows){if(/^[0-9a-f-]{36}$/i.test(r.shelfProductId))links.add(r.shelfProductId)}
   return{raw:d.data.length,rows,complete:!d.pagination?.cursor,note:"ShelfAtlas catalogue page "+page};
  },32);
  if(!j)break;total+=j.data.length;
  const next=j.pagination?.cursor;
  if(!next){console.log("SHELF_CHAIN "+JSON.stringify({store,pages:page,total,complete:true}));return}
  if(visited.has(next)){console.log("SHELF_CHAIN repeated cursor "+store);break}
  visited.add(next);cursor=next;
 }
 console.log("SHELF_CHAIN "+JSON.stringify({store,pages:page,total,complete:false}));
}
const clean=v=>typeof v==="string"?v.slice(0,200):"";
async function metadata(){
 const ids=[...links];let page=0;
 for(let i=0;i<ids.length&&calls<40&&!stopped;i+=100){
  const batch=ids.slice(i,i+100),want=new Set(batch);
  await request("products?"+new URLSearchParams({ids:batch.join(","),limit:"100"}),"shelf:meta:"+(++page),j=>{
   if(!Array.isArray(j.data))throw Error("Unexpected products response");
   const rows=j.data.filter(x=>want.has(x.id)).map(x=>({id:x.id,name:clean(x.name||x.canonicalName),brand:clean(x.brand?.name||x.brandName||x.brand),ean:clean(String(x.ean||x.gtin||"")),category:clean(x.category?.name||x.categoryName||x.category)}));
   return{rows,raw:j.data.length,complete:!j.pagination?.cursor,note:"Linked product identity metadata"};
  });
 }
 console.log("SHELF_METADATA "+JSON.stringify({linked:ids.length}));
}
(async()=>{
 if(process.env.VERCEL_ENV!=="production"||!token||!process.env.SHELFATLAS_API_KEY){console.log("SHELF_IMPORT disabled");return}
 // Five independent cursor streams, starting again so every page is measured and no opaque cursor is guessed.
 await Promise.all(Object.entries(mapping).map(([k,v])=>chain(k,v)));
 await metadata();
 console.log("SHELF_IMPORT finished "+JSON.stringify({calls,prej:0}));
})();
