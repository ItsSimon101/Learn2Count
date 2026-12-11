/* 14 discovery calls + one batch validation, Prej only. */
const C=require("../shopping-core.js");
const DB="https://xytmvukjbzejqznzmnvb.supabase.co", PUB="sb_publishable_4P1QwyR4fASzDylmmI0j9g_fVURA-XH", BASE="https://api.prej.app";
const token=process.env.L2C_SHOP_FOOD_IMPORT_TOKEN;
let calls=0,stopped=false,remaining=null;const ids=new Map();
const allow={
 meat:/^(?:Kød & fjerkræ|Brød & pålæg)$/,
 dairy:/^Mejeri & æg$/,
 produce:/^Frugt & grønt$/,
 pantry:/^Kolonial$/,
 bread:/^Brød & pålæg$/,
 drinks:/^Drikkevarer$/
};
const commonMeat=/kylling|okse|svin|gris|kalv|bacon|poelse|medister|kotelet|moerbrad|nakkefilet|hakkeboef|burgerboef|entrecote|culotte|ribeye|steak|flaeskesteg|ribbensteg/;
const commonDairy=/smoer|maelk|ost|aeg|floede|skyr|yoghurt|kefir|a38|cremefine|fraiche|hytteost|lurpak|kaergaarden|bakkedal/;
const commonPantry=/pasta|spaghetti|penne|ris(?: |$)|basmatiris|jasminris|mel(?: |$)|hvedemel|olie|tomat|ketchup|sauce|sovs|bouillon|havregryn|sukker|salt|nudler|mayonnaise|pesto/;
const drinks=new Set(["Energidrik","Sodavand","Cola","Cola Zero"]);
function relevant(r,kind){
 if(!r||r.classified===false||!allow[kind]?.test(r.category))return false;
 const n=C.norm(r.name),meta=C.norm(r.providerCategory);
 if(/kaeledyr|dyremad|kosttilskud|personlig pleje|husholdning/.test(meta)&&kind!=="drinks")return false;
 if(kind==="meat")return commonMeat.test(n)&&!/suppe|gryderet|faerdigret|leverpostej|paalaegssalat|pate|kyllingepaal/.test(n);
 if(kind==="dairy")return commonDairy.test(n);
 if(kind==="produce")return !/topping|snackmix|frugtstang|juice|konserves/.test(n);
 if(kind==="pantry")return commonPantry.test(n);
 if(kind==="bread")return /broed|boller|toast|rugbroed|skinke|hamburgerryg|spegepoelse|salami|paalaeg|leverpostej|tortilla|wrap/.test(n);
 if(kind==="drinks"){
  if(!drinks.has(r.label))return false;
  if(r.label==="Energidrik")return r.unit==="l"&&r.amount>=0.2||/monster|red bull|cult|booster|battery|energidrik|energy drink/.test(n);
  return r.unit==="l"&&r.amount>=1&&r.amount<=12;
 }
 return false;
}
async function gate(slot,scope=null,rows=null,known=[],note=""){
 const r=await fetch(DB+"/rest/v1/rpc/l2c_shop_food_import_once",{method:"POST",headers:{apikey:PUB,"Content-Type":"application/json"},body:JSON.stringify({p_token:token,p_slot:slot,p_scope:scope,p_rows:rows,p_ids:known,p_note:note}),signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error("gate HTTP "+r.status);
 return (await r.json())===true;
}
function normalize(products,kind){
 let rows=[],accepted=new Set();
 for(const x of products){
  const rs=C.fromPrej(x).map(C.recategorize).filter(Boolean).filter(r=>kind==="batch"?ids.has(String(x.id))&&relevant(r,ids.get(String(x.id))):relevant(r,kind));
  if(!rs.length)continue;
  const id=String(x.id);if(!/^\d{1,16}$/.test(id))continue;
  if(kind!=="batch")ids.set(id,kind);
  accepted.add(id);rows.push(...rs);
 }
 return{rows,accepted:[...accepted]};
}
async function run(name,params,kind,batch=false){
 if(stopped||calls>=15)return null;
 const slot=++calls;
 try{
  if(!await gate(slot)){console.log("PREJ_FOUNDATION "+slot+" unavailable");return null}
  const url=BASE+(batch?"/v1/products/batch?":"/v1/products?")+new URLSearchParams(batch?params:{grocery:"1",exclude_border_trade:"1",sort:"chain_count",limit:"100",...params});
  const r=await fetch(url,{headers:{Authorization:"Bearer "+process.env.PREJ_API_KEY,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(15000)});
  remaining=r.headers.get("x-ratelimit-remaining-day")||remaining;
  if(!r.ok){if([401,403,429].includes(r.status))stopped=true;console.log("PREJ_FOUNDATION "+slot+" "+name+" HTTP "+r.status);return null}
  const j=await r.json(),products=batch?C.parsePrejBatch(j):j.products;
  if(!Array.isArray(products))throw Error("unexpected products response");
  const {rows,accepted}=normalize(products,kind);
  if(!await gate(slot,"prej:food:"+name,rows,accepted,"Målrettet dagligvareudsnit"))throw Error("save rejected");
  console.log("PREJ_FOUNDATION "+JSON.stringify({slot,name,returned:products.length,total:j.total??null,accepted:accepted.length,rows:rows.length,groups:new Set(rows.map(x=>x.group)).size,stores:Object.fromEntries(C.stores.map(([k])=>[k,rows.filter(x=>x.store===k).length])),remaining}));
  if(remaining!==null&&Number(remaining)<=0)stopped=true;
  return j;
 }catch(e){console.log("PREJ_FOUNDATION "+slot+" "+name+" failed: "+e.message);return null}
}
(async()=>{
 if(process.env.VERCEL_ENV!=="production"||!token||!process.env.PREJ_API_KEY){console.log("PREJ_FOUNDATION disabled");return}
 // Public OpenAPI documentation is not an authenticated data call. Use only its declared filter values.
 let enums={};
 try{
  const d=await fetch(BASE+"/openapi.json",{signal:AbortSignal.timeout(7000)});
  if(d.ok){
   const spec=await d.json(),params=spec.paths?.["/v1/products"]?.get?.parameters||[];
   for(const p of params){const z=p.$ref?spec.components?.parameters?.[p.$ref.split("/").pop()]:p;if(z?.name){const schema=z.schema||{};enums[z.name]=schema.enum||schema.anyOf?.find(x=>x.enum)?.enum||[]}}
  }
 }catch{}
 const filter=(field,re,fallback)=>{const a=(enums[field]||[]).filter(x=>typeof x==="string"&&re.test(C.norm(x)));return a.length?{[field]:a[0]}:{q:fallback}};
 const jobs=[
 ["chicken","meat",{q:"kylling"}],
 ["mince","meat",{q:"hakket"}],
 ["beef","meat",filter("subcategory",/^oksekoed$/,"oksekød")],
 ["pork","meat",filter("subcategory",/^svinekoed$/,"gris")],
 ["bacon-sausage","meat",filter("subcategory",/bacon.*poelser/,"bacon")],
 ["butter","dairy",{q:"smør"}],
 ["milk-eggs","dairy",filter("category",/^mejeri.*koel$/,"mælk")],
 ["cheese","dairy",{q:"ost"}],
 ["vegetables","produce",filter("subcategory",/^groentsager$/,"kartofler")],
 ["fruit","produce",filter("subcategory",/^frugt$/,"æbler")],
 ["pantry","pantry",filter("subcategory",/pasta.*ris|ris.*pasta/,"pasta")],
 ["bread","bread",filter("category",/^broed.*kager$/,"rugbrød")],
 ["energy","drinks",filter("subcategory",/energidrik/,"energidrik")],
 ["soda","drinks",filter("subcategory",/^sodavand$/,"sodavand")]
 ];
 for(const [name,kind,p] of jobs){if(stopped)break;await run(name,p,kind)}
 // Validate the batch contract with a representative mix of fresh IDs, not another discovery page.
 const batch=[...ids.keys()].slice(0,500);if(batch.length&&!stopped&&calls<15)await run("batch-validation",{ids:batch.join(",")},"batch",true);
 console.log("PREJ_FOUNDATION finished "+JSON.stringify({calls,discovered:ids.size,remaining}));
})();
