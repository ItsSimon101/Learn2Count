const test=require("node:test"),assert=require("node:assert/strict"),C=require("../shopping-core.js");
const date=new Date("2026-12-11T12:00:00Z");
test("group count and brand alternatives",()=>{assert.ok(C.definitions.length>=200);assert.equal(C.classify("Lurpak Smørbar").id,C.classify("Kærgården Original").id);assert.equal(C.classify("Kærgården Original").variant,"Smørbar");assert.equal(C.classify("Lurpak Usaltet smør").variant,"Usaltet smør");assert.notEqual(C.classify("Lurpak saltet smør").variant,C.classify("Lurpak Smørbar").variant)});
test("false ingredient matches",()=>{assert.notEqual(C.classify("Kyllingepølse")?.label,"Kyllingebryst");assert.notEqual(C.classify("Makrelfilet i tomat")?.label,"Tomater");assert.notEqual(C.classify("Hakket oksekød suppe")?.label,"Hakket oksekød");assert.equal(C.classify("55 tommer TV"),null)});
test("packs normalize weight, volume and multipacks",()=>{assert.deepEqual(C.parsePack("250g"),{amount:.25,unit:"kg"});assert.deepEqual(C.parsePack("24x33cl"),{amount:7.92,unit:"l"});assert.equal(C.parsePack("400-500 g"),null)});
test("ShelfAtlas DKK and misleading volumeMl",()=>{const r=C.fromShelf({id:"s",rawName:"LURPAK SMØRBAR",price:"10.00",unitPrice:"50.00",unitPriceUnit:"kg",currency:"DKK",volumeMl:200,itemKey:"lurpak|200g",validFrom:"2026-12-05T00:00:00Z",validTo:"2026-12-13T00:00:00Z"},"netto");assert.equal(r.amount,.2);assert.equal(r.unit,"kg");assert.equal(r.unitPrice,50);assert.equal(r.price,10);assert.ok(C.active(r,date));assert.ok(!C.active(r,new Date("2026-12-14T00:00:00Z")))});
test("Prej cents, active dates, chain scope and conditional multi-buy",()=>{const rows=C.fromPrej({id:42,name:"Lurpak Smør Saltet",brand:"Lurpak",unit:"g",quantity:200,prices:[{chain_slug:"netto",price:795,unit_price:3975,last_seen_date:"2026-12-11",is_offer:true,offer_ends:"2026-12-11"},{chain_slug:"bilka",price:500},{chain_slug:"rema1000",price:1995,last_seen_date:"2026-12-11",multi_buy:{quantity:2,price:2000}}]});assert.equal(rows.length,2);assert.equal(rows[0].price,7.95);assert.equal(rows[0].unitPrice,39.75);assert.ok(C.active(rows[0],date));assert.ok(rows[1].conditional);assert.equal(rows[1].multi.price,20);assert.ok(!C.active(rows[0],new Date("2026-12-12T12:00:00Z")))});
test("cross-provider dedupe preserves exact alternatives",()=>{const s=C.fromShelf({id:"s",rawName:"KÆRGÅRDEN ORIGINAL",price:"12",itemKey:"kaergaarden|200g",unitPriceUnit:"kg",validTo:"2026-12-13T00:00:00Z"},"netto");const p=C.fromPrej({id:1,name:"Kærgården Original",unit:"g",quantity:200,prices:[{chain_slug:"netto",price:1200,last_seen_date:"2026-12-11",is_offer:true,offer_ends:"2026-12-12"}]})[0];const r=C.dedupe([s,p],date);assert.equal(r.length,1);assert.equal(r[0].sources.length,2)});
test("basket never treats missing price as zero and excludes conditional",()=>{const today=C.day();const base={group:"smoer",variant:"Smørbar",label:"Smør",amount:.2,unit:"kg",price:10,sources:["Prej"],seen:today,conditional:false,store:"netto"};const items=[{group:"smoer",variant:"Smørbar",label:"Smør",unit:"kg",amount:.4},{group:"maelk",label:"Mælk",unit:"l",amount:1}];const a=C.baskets(items,[base,{...base,store:"lidl",group:"maelk",variant:"Mælk",unit:"l",amount:1,price:12}]);assert.equal(a.bestSingle,null);assert.equal(a.bestPair.total,3200);assert.equal(C.baskets(items,[{...base,conditional:true}]).bestPair,null)});
test("server handler parses",()=>assert.equal(typeof require("../api/shopping.js"),"function"));

test("known Prej IDs are stable and deduplicated across chain observations",()=>{assert.deepEqual(C.prejIds([{id:"prej:42:netto:abc"},{id:"prej:42:rema1000:abc"},{id:"shelf:42"},{id:"prej:100:lidl:abc"},{id:"prej:bad:lidl"}]),["42","100"])});
test("batch response rejects malformed products and accepts documented array shapes",()=>{const p={id:42,name:"Test",prices:[]};assert.deepEqual(C.parsePrejBatch({products:[p]}),[p]);assert.deepEqual(C.parsePrejBatch({data:[p]}),[p]);assert.equal(C.parsePrejBatch({products:[{id:42}]}),null);assert.equal(C.parsePrejBatch({error:"failed"}),null)});

test("finished product takes precedence over ingredient and flavour",()=>{
 const cases=[
 ["Råstoff Jordbær-Rabarber Shot","Alkoholiske shots & likør"],
 ["Livol Multivitamin Børn Jordbær","Vitaminer & kosttilskud"],
 ["Innocent Æble & Hindbær Juice","Juice"],
 ["Nocco Elektrolytdrik Citron Lime","Sportsdrik"],
 ["Sheba Vådfoder Kylling, Kalkun og And","Vådt kattefoder"],
 ["Pedigree Godbidder Okse og Ost","Hundegodbidder"],
 ["Marabou Mælkechokolade","Chokolade"],
 ["MOZZARELLA TERN","Mozzarella"],
 ["AVOCADO I TERN","Avocado"],
 ["SMØRCROISSANT","Croissanter"],
 ["OKSEKØDSSUPPE","Suppe"],
 ["Kleenex Lommeletter Balsam","Lommetørklæder"],
 ["Colgate Plax Cool Mundskyl","Mundskyl"],
 ["TUBORG SQUASH","Sodavand"],
 ["Kahlúa Kaffelikør 16%","Alkoholiske shots & likør"],
 ["COOL BROWNIE IS","Is"],
 ["ITALIENSK PIZZABUND","Pizza- & tærtedej"],
 ["ÆBLESKIVER","Æbleskiver"],
 ["BAYERSKE PØLSER","Pølser"],
 ["Mou Kød- og melboller","Kød- & melboller"],
 ["GLUTENFRI KANELSNEGLE","Kage"],
 ["Kærgården Smørbar Original","Smør"],
 ["JORDBÆR","Jordbær"],
 ["PEPSI MAX","Cola Zero"]
 ];for(const [name,label] of cases)assert.equal(C.classify(name)?.label,label,name);
});
test("unknown item remains separate and stale categories are reclassified",()=>{
 const x=C.recategorize({name:"Råstoff Jordbær-Rabarber Shot",group:"jordbaer",label:"Jordbær",category:"Frugt & grønt"});
 assert.equal(x.label,"Alkoholiske shots & likør");
 const y=C.recategorize({name:"Mystery specialty 12",group:"jordbaer"});
 assert.equal(y.classified,false);assert.equal(y.category,"Ikke kategoriseret");
 assert.notEqual(y.group,C.recategorize({name:"Different specialty"}).group);
});

test("new real-catalogue regressions and mixed flyer offers",()=>{
 const cases=[["Monster Jam Grave Digger Fire and Ice",null],["PHILIPS Toaster",null],["Volo multi minikaffemaskine",null],["Rimmel lasting finish fondation","Makeup"],["Arla Protein Drik Chokolade 0,9%","Protein- & mælkedrik"],["Barebells Proteinmilkshake Jordbær","Protein- & mælkedrik"],["Champagne moussekage","Kage"],["SKAGENSBRØD","Skagensbrød & boller"],["Sardiner i olivenolie","Sardiner"],["Alpro Soya Piskbar","Plantefløde"],["STRYHN’S Julepostej med bacon","Baconpostej"],["Colgate Plast Tandstikker","Tandstikker"],["FRESHONA Broccoli- eller blomkålsris","Frosne grøntsager"],["Ultra all-in-one opvaskekapsler 30 stk.","Opvasketabs"],["Tastino Fuldkornsbaguette med hvidløg","Baguette"],["Cheasy Revet ost m. mozzarella 13% fedt","Revet ost"],["Hakket okse og lam","Hakket okse & lam"],["Faxe Kondi Free","Sodavand"]];
 for(const [name,label] of cases)assert.equal(C.classify(name)?.label??null,label,name);
 assert.equal(C.classify("Diamond Hill Chardonnay","","Drikkevarer / Vin")?.label,"Vin");
 assert.equal(C.classify("Harboe Hindbær 0% Sugar","","Drikkevarer / Sodavand")?.label,"Sodavand");
 assert.equal(C.recategorize({name:"Lurpak Smør eller smørbar",conditional:false}).conditional,true);
});

test("mixed product offers cannot distort single-item categories or basket totals",()=>{
 const r=C.recategorize({name:"Øl eller sodavandsmarked med Pepsi Max",conditional:false});
 assert.equal(r.category,"Blandede tilbud");assert.equal(r.classified,false);assert.equal(r.conditional,true);
 const b=C.recategorize({name:"Lurpak Smør eller smørbar",conditional:false});
 assert.equal(b.label,"Smør");assert.equal(b.conditional,true);
});

test("ShelfAtlas product identity survives normalization",()=>{
 const r=C.fromShelf({id:"abc",productId:"12345678-1234-1234-1234-123456789012",rawName:"Lurpak Smørbar",price:"10.00",validTo:"2027-01-01",itemKey:"lurpak|200g",unitPriceUnit:"kg"},"netto");assert.equal(r.shelfProductId,"12345678-1234-1234-1234-123456789012");
});

test("meat fat percentages and sugar-free drinks remain distinct",()=>{
 assert.notEqual(C.classify("Hakket oksekød 4-7%").variant,C.classify("Hakket oksekød 8-12%").variant);
 assert.match(C.classify("Hakket oksekød 4-7%").variant,/4–7% fedt/);
 assert.equal(C.classify("Faxe Kondi Free 1,5 l").variant,"Sukkerfri");
 assert.equal(C.classify("Monster Ultra 500 ml").variant,"Sukkerfri");
});

test("real Prej import rejects misleading meat, baby food, and drink matches",()=>{
 const cases=[["Netto Hakket Okse/Gris 8-12%","Hakket okse & gris"],["Netto Hakket Gris og Kalv 8-12%","Hakket kalv & flæsk"],["HK Oksekød 8-12%","Hakket oksekød"],["Arla Koldskål med Tykmælk og Æg 2%","Koldskål"],["Amanda Smørbar Makrelkræs","Fiskepålæg"],["Bornholmer Slagteren Bacon Postej","Baconpostej"],["Vodka & Energidrik Ready to Drink 5%","Alkoholiske shots & likør"],["High5 Energidrikpulver Solbær","Sportsdrikspulver"],["Semper Grød Blåbær Æble","Babymad"],["Goodies Frugtmos med banan, jordbær og æble","Babymad"],["Knorr Fond Du Chef Kylling","Bouillon & fond"],["Rema 1000 Cupnudler Oksekød","Nudler"],["Køkkenhaven Lægge kartofler Gwenne",null],["Coop Kartofler i glas","Kartofler på glas"]];
 for(const [name,label] of cases)assert.equal(C.classify(name)?.label??null,label,name);
});

test("price evaluation uses historical median, not a seller's before-price",()=>{
 const base={price:10,amount:0.2,unit:"kg",classified:true,conditional:false,regular:50};
 const h={days:4,median_price:20,first_day:"2026-12-01",last_day:"2026-12-09"};
 assert.equal(C.evaluatePrice(base,h).level,"excellent");
 assert.equal(C.evaluatePrice({...base,price:18},h).level,"good");
 assert.equal(C.evaluatePrice({...base,price:20},h).level,"normal");
 assert.equal(C.evaluatePrice({...base,price:24},h).level,"high");
 assert.equal(C.evaluatePrice(base,null),null);
 assert.equal(C.evaluatePrice(base,{...h,days:2}),null);
 assert.equal(C.evaluatePrice(base,{...h,last_day:"2026-12-03"}),null);
 assert.equal(C.evaluatePrice({...base,conditional:true},h),null);
 assert.equal(C.evaluatePrice({...base,classified:false},h),null);
 assert.equal(C.evaluatePrice({...base,amount:null},h),null);
});

test("scheduled refresh only uses known products and Thursday/Sunday offers",async()=>{
 const {runScheduled,shelfRefreshDay}=require("../api/shopping.js");
 const {authorized}=require("../api/shopping-cron.js");
 assert.equal(authorized("Bearer "+ "x".repeat(72),"x".repeat(72)),true);
 assert.equal(authorized("Bearer wrong","x".repeat(72)),false);
 assert.equal(authorized("Bearer undefined",undefined),false);
 const called=[];let started=false;
 const deps={database:{rpc:async(op,data)=>{called.push(op);if(op==="start"){if(started)return false;started=true;return true}return true},db:async()=>{}},syncKnown:async()=>{called.push("prej");return{count:480}},syncShelf:async(db,store)=>{called.push(store);return{complete:true}}};
 assert.equal(shelfRefreshDay(new Date("2026-12-10T05:00:00Z")),true);
 assert.equal(shelfRefreshDay(new Date("2026-12-13T05:00:00Z")),true);
 assert.equal(shelfRefreshDay(new Date("2026-12-12T05:00:00Z")),false);
 const result=await runScheduled("fake",new Date("2026-12-12T05:00:00Z"),deps);
 assert.equal(result.shelf.length,0);assert.deepEqual(called,["start","prej","finish"]);
 assert.equal((await runScheduled("fake",new Date("2026-12-12T05:00:00Z"),deps)).skipped,true);
 started=false;called.length=0;
 const sunday=await runScheduled("fake",new Date("2026-12-13T05:00:00Z"),deps);
 assert.equal(sunday.shelf.length,5);assert.equal(called.filter(x=>x==="prej").length,1);assert.equal(called.at(-1),"finish");
});

test("owner discovery spends one pull only after the fixed ticket query is claimed", async t => {
 const handler = require("../api/shopping-discovery.js");
 const previous = process.env.PREJ_API_KEY;
 process.env.PREJ_API_KEY = "test-key";
 t.after(() => {
  if (previous === undefined) delete process.env.PREJ_API_KEY;
  else process.env.PREJ_API_KEY = previous;
 });
 let claimed = false;
 const urls = [];
 t.mock.method(global, "fetch", async (url, opts) => {
  urls.push(url);
  if (url.includes("/rpc/")) {
   const query = claimed ? null : "kyllingebryst";
   claimed = true;
   return Response.json(query);
  }
  assert.equal(new URL(url).searchParams.get("q"), "kyllingebryst");
  assert.equal(opts.headers.Authorization, "Bearer test-key");
  return Response.json({total: 0, products: []});
 });
 const res = {setHeader(){}, status(code){this.code=code;return this}, end(){}, json(data){this.data=data}};
 const req = {method:"POST", headers:{}, body:{query:"unapproved"}};
 await handler(req,res);
 assert.equal(res.code,403);
 assert.equal(urls.length,0);
 req.headers.authorization = "Bearer " + "a".repeat(64);
 await handler(req,res);
 assert.deepEqual(res.data,{query:"kyllingebryst", total:0, rows:[]});
 await handler(req,res);
 assert.equal(res.code,403);
 assert.equal(urls.filter(u => u.startsWith("https://api.prej.app/")).length,1);
});
