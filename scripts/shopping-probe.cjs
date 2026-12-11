// Temporary server-side contract probe. Exactly one GET per provider, no retries.
(async()=>{
 if(process.env.VERCEL_ENV!=="production"){console.log("Shopping probe skipped outside production");return}
 const jobs=[["ShelfAtlas","SHELFATLAS_API_KEY","https://api.shelfatlas.com/api/v1/public/catalog/offers?chain_slug=rema&limit=200"],["Prej","PREJ_API_KEY","https://api.prej.app/v1/products?q=sm%C3%B8r&grocery=1&exclude_border_trade=1&limit=100"]];
 await Promise.all(jobs.map(async ([name,key,url])=>{
  if(!process.env[key]) { console.log("SHOPPING_PROBE "+name+" missing env");return }
  try{
   const r=await fetch(url,{headers:{Authorization:"Bearer "+process.env[key],Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(12000)});
   const j=await r.json();const rows=Array.isArray(j.data)?j.data:Array.isArray(j.products)?j.products:[];
   const pick=x=>Object.fromEntries(Object.entries(x||{}).filter(([k,v])=>/^(rawName|name|chainSlug|chainName|chain_slug|chain_name|price|originalPrice|unitPrice|unitPriceUnit|unit_price|unit_price_label|quantity|unit|weightGrams|volumeMl|unitCount|validFrom|validTo|is_offer|offer_starts|offer_ends|multi_buy|last_seen_date|itemKey|brand|category|quantity_label|source)$/.test(k)));
   console.log("SHOPPING_PROBE "+JSON.stringify({name,status:r.status,remaining:r.headers.get("x-quota-remaining")||r.headers.get("x-ratelimit-remaining-day"),total:j.total??null,more:!!j.pagination?.cursor,rows:rows.length,keys:Object.keys(rows[0]||{}),sample:rows.slice(0,4).map(x=>({...pick(x),prices:Array.isArray(x.prices)?x.prices.filter(p=>/netto|lidl|fotex|rema|365/.test(p.chain_slug||"")).slice(0,5).map(pick):undefined})),stores:[...new Set(rows.flatMap(x=>[x.chainSlug,...(x.prices||[]).map(p=>p.chain_slug)]).filter(Boolean))]}));
  }catch(e){console.log("SHOPPING_PROBE "+name+" failed: "+e.name);}
 }));
})();