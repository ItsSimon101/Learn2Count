/* Learn2Count shopping dialog. Existing financial state is never modified. */
(function(){
"use strict";
const C=window.L2CShopping;if(!C)return;
const by=id=>document.getElementById(id),dialog=by("shopDialog"),shortcut=by("shoppingShortcut");
if(!dialog||!shortcut)return;
const knownRefresh=by("shopKnownRefresh");
const status=by("shopStatus"),search=by("shopSearch"),category=by("shopCategory"),priceMode=by("shopPriceMode"),body=by("shopContent"),filter=by("shopFilter"),count=by("shopCount"),last=by("shopLast"),refresh=by("shopRefresh"),lookup=by("shopLookup"),tabButtons=[...dialog.querySelectorAll("[data-shop-tab]")],storeButtons=[...dialog.querySelectorAll("[data-shop-store]")];
let store="all",tab="offers",rows=[],catalogueStatus=[],lastUpdated=null,uid=null,prefs={favorites:{},list:[]},expanded=new Set(),working=false,generation=0,limit=60,saveQueue=Promise.resolve(),prefsReady=false,catalogueReady=false,catalogueAt=0,loadPromise=null;
const priceFmt=new Intl.NumberFormat("da-DK",{minimumFractionDigits:2,maximumFractionDigits:2});
const qtyFmt=new Intl.NumberFormat("da-DK",{maximumFractionDigits:3});
const kr=n=>Number.isFinite(n)?priceFmt.format(n)+" kr.":"—";
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=String(text);return n};
const button=(text,cls,action,label)=>{const b=el("button",cls,text);b.type="button";if(label)b.setAttribute("aria-label",label);b.onclick=action;return b};
const add=(parent,...children)=>{parent.append(...children);return parent};
const muted=t=>el("span","shop-muted",t);
const isCurrent=g=>g===generation&&!by("logout").hidden;
const setStatus=(s,error=false)=>{status.textContent=s;status.classList.toggle("error",error)};
const today=()=>C.day();
function size(amount,unit){if(!Number.isFinite(amount)||amount<=0||!unit)return"";if(unit==="kg"&&amount<1)return qtyFmt.format(amount*1000)+" g";if(unit==="l"&&amount<1)return qtyFmt.format(amount*1000)+" ml";return qtyFmt.format(amount)+" "+unit}
function dateShort(s){if(!s)return"";const d=String(s).slice(0,10).split("-");return d.length===3?d[2]+"/"+d[1]:""}
function normalizePrefs(p){
 const f=p?.favorites&&typeof p.favorites==="object"&&!Array.isArray(p.favorites)?p.favorites:{};
 const validGroups=new Set(C.definitions.map(x=>x.id)),fav={};
 for(const [k,v] of Object.entries(f))if(validGroups.has(k))fav[k]={brand:typeof v?.brand==="string"?v.brand.slice(0,80):""};
 const list=Array.isArray(p?.list)?p.list.filter(x=>x&&typeof x.id==="string"&&typeof x.label==="string"&&typeof x.group==="string"&&["kg","l","stk"].includes(x.unit)&&Number.isFinite(x.amount)&&x.amount>0).slice(0,200).map(x=>({...x,amount:Math.min(1000,x.amount),checked:!!x.checked})):[];
 return{favorites:fav,list};
}
async function session(){const {data,error}=await db.auth.getSession();if(error||!data?.session)throw Error("Log ind først.");return data.session}
async function api(action=null,payload={}){
 const s=await session();if(uid&&s.user.id!==uid)throw Error("Din session er ændret.");
 const r=await fetch("/api/shopping",{method:action?"POST":"GET",headers:{Authorization:"Bearer "+s.access_token,...(action?{"Content-Type":"application/json"}:{})},...(action?{body:JSON.stringify({action,...payload})}:{}),cache:"no-store"});
 let data;try{data=await r.json()}catch{throw Error("Indkøbstjenesten er ikke tilgængelig.")}
 if(!r.ok)throw Error(data.error||"Indkøb kunne ikke hentes.");
 return data;
}
async function loadPrefs(s,g){
 const r=await db.from("l2c_shop_prefs").select("prefs").eq("user_id",s.user.id).maybeSingle();
 if(!isCurrent(g))return;
 if(r.error){prefsReady=false;by("shopSaveStatus").textContent="Favoritter og indkøbsliste kunne ikke indlæses.";return}
 prefs=normalizePrefs(r.data?.prefs);prefsReady=true;by("shopSaveStatus").textContent="";
}
function persist(){
 if(!uid||!prefsReady){by("shopSaveStatus").textContent="Dine ændringer kunne ikke gemmes.";return}
 const owner=uid,snapshot=JSON.parse(JSON.stringify(prefs)),g=generation;
 saveQueue=saveQueue.catch(()=>{}).then(async()=>{
  if(uid!==owner)return;
  const s=await session();if(s.user.id!==owner)return;
  const r=await db.from("l2c_shop_prefs").upsert({user_id:owner,prefs:snapshot,updated_at:new Date().toISOString()},{onConflict:"user_id"});
  if(r.error)throw Error(r.error.message);
  if(isCurrent(g))by("shopSaveStatus").textContent="";
 }).catch(()=>{if(isCurrent(g))by("shopSaveStatus").textContent="Kunne ikke gemme ændringerne. Prøv igen."});
}
async function loadCatalogue(g){
 const data=await api();
 if(!isCurrent(g))return;
 rows=Array.isArray(data.rows)?data.rows:[];catalogueStatus=Array.isArray(data.status)?data.status:[];lastUpdated=data.lastUpdated||null;catalogueReady=true;catalogueAt=Date.now();if(dialog.open)render();
}
function updateButtons(){
 refresh.disabled=working;knownRefresh.disabled=working;lookup.disabled=working||search.value.trim().length<2;tabButtons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.shopTab===tab)));
 storeButtons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.shopStore===store)));
 filter.hidden=tab==="list";
 by("shopListTab").textContent="Indkøbsliste"+(prefs.list.filter(x=>!x.checked).length?" ("+prefs.list.filter(x=>!x.checked).length+")":"");
}
function updateMeta(n){
 const stamp=lastUpdated?new Intl.DateTimeFormat("da-DK",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Copenhagen"}).format(new Date(lastUpdated)):"Ikke opdateret endnu";
 last.textContent="Opdateret: "+stamp;
 count.textContent=tab==="list"?n+" varer":n+" varegrupper";
 const partial=catalogueStatus.filter(x=>!x.complete);
 if(partial.length)last.textContent+=" · Delvis dækning";
 last.title=partial.length?partial.map(x=>C.storeName(x.scope.split(":").pop())+" · "+x.provider+": "+(x.note||"Delvist katalog")).join("\n"):"Priser er vejledende og kan variere lokalt.";
}
function toggleFavorite(group){
 if(!prefsReady)return;
 if(Object.hasOwn(prefs.favorites,group))delete prefs.favorites[group];else prefs.favorites[group]={brand:""};
 persist();render();
}
function addOffer(r){
 if(!prefsReady||!r.amount||!r.unit)return;
 const brand=prefs.favorites[r.group]?.brand||"";
 const existing=prefs.list.find(i=>!i.checked&&i.group===r.group&&i.variant===r.variant&&i.unit===r.unit&&C.norm(i.brand)===C.norm(brand));
 if(existing)existing.amount=Math.round((existing.amount+r.amount)*1000)/1000;
 else if(prefs.list.length<200)prefs.list.push({id:crypto.randomUUID(),group:r.group,label:r.label,variant:r.variant,brand,unit:r.unit,amount:r.amount,checked:false});
 persist();updateButtons();setStatus(r.label+" er tilføjet indkøbslisten.");
}
function renderOffer(r){
 const item=el("div","shop-item"),left=el("div","shop-item-text"),right=el("div","shop-price");
 const display=r.name===r.name.toUpperCase()?r.name.charAt(0)+r.name.slice(1).toLowerCase():r.name;
 left.append(el("strong","",display));
 const info=[C.storeName(r.store),size(r.amount,r.unit),r.variant!==r.label?r.variant:""].filter(Boolean).join(" · ");
 left.append(muted(info));
 const extra=[];
 if(r.offer)extra.push(r.end?"Til "+dateShort(r.end):"Tilbud · slutdato ukendt");
 else extra.push(r.conditional?"Pris fra avis":"Pris");
 if(r.multi)extra.push(r.multi.quantity+" for "+kr(r.multi.price));
 else if(r.conditional)extra.push("Tjek tilbudsvilkår / varianter");
 if(r.previous&&r.previous>r.price&&!r.conditional)extra.push("Forrige tilbud "+kr(r.previous));
 else if(r.regular&&r.regular>r.price&&!r.conditional)extra.push("Førpris "+kr(r.regular));
 extra.push(r.sources.join(" + "));
 left.append(el("span","shop-terms",extra.filter(Boolean).join(" · ")));
 right.append(el("strong",r.offer?"shop-offer":"",kr(r.price)));
 if(r.unitPrice&&r.unit&&!r.conditional)right.append(muted(kr(r.unitPrice)+"/"+r.unit));
 const evaluation=r.priceEvaluation;
 if(evaluation&&["excellent","good","normal","high"].includes(evaluation.level)){
  const pct=evaluation.pct,delta=pct<0?Math.abs(pct)+"% under":pct>0?pct+"% over":"";
  const tag=el("span","shop-evaluation "+evaluation.level,evaluation.label);
  tag.title=(delta?delta+" typisk pris · ":"")+"Typisk: "+kr(evaluation.median)+" · "+evaluation.days+" tidligere observationsdage, samme vare og butik.";
  tag.setAttribute("aria-label",tag.textContent+". "+tag.title);
  right.append(tag);
 }
 const plus=button("+","shop-add",()=>addOffer(r),"Tilføj "+r.label+" til indkøbsliste");
 plus.disabled=!prefsReady||r.classified===false||!r.amount||!r.unit;plus.title=plus.disabled?"Pakkestørrelse eller adgang mangler":"Tilføj "+size(r.amount,r.unit);
 return add(item,left,right,plus);
}
// Compare package prices consistently; unit-price comparisons are separate from checkout prices.
function rowSort(a,b){return Number(!!a.conditional)-Number(!!b.conditional)||String(a.variant||"").localeCompare(String(b.variant||""),"da")||a.price-b.price||a.name.localeCompare(b.name,"da")}
function unitComparisons(rows){const groups=new Map();for(const r of rows){if(r.conditional||!r.unit||!Number.isFinite(r.unitPrice)||r.unitPrice<=0||!Number.isFinite(r.amount)||r.amount<=0)continue;const key=JSON.stringify([r.variant,r.unit]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}return [...groups.values()].filter(g=>g.length>1).map(g=>g.slice().sort((a,b)=>a.unitPrice-b.unitPrice||a.price-b.price)[0]);}
function renderGroup(group){
 const favorite=Object.hasOwn(prefs.favorites,group.id),open=expanded.has(group.id),box=el("section","shop-group"),head=el("div","shop-group-head");
 const main=button("","shop-group-main",()=>{open?expanded.delete(group.id):expanded.add(group.id);render();});
 main.setAttribute("aria-expanded",String(open));const l=el("span","shop-title-wrap");l.append(el("span","shop-group-title",group.label),muted(group.rows.length?group.rows.length+" priser · "+group.category:"Ingen matchende priser"));
 const p=el("span","shop-group-price");const known=group.rows.filter(x=>!x.conditional);if(known.length){p.append(muted("Fra pr. pakke"),el("span","",kr(Math.min(...known.map(x=>x.price)))))}else p.textContent="—";
 main.append(l,p,el("span","shop-caret",open?"⌃":"⌄"));
 const star=button(favorite?"★":"☆","shop-star",()=>toggleFavorite(group.id),favorite?"Fjern favorit":"Tilføj favorit");star.disabled=!prefsReady||group.id.startsWith("unknown:")||group.id.startsWith("mixed:");star.setAttribute("aria-pressed",String(favorite));head.append(main,star);box.append(head);
 if(!open)return box;
 if(favorite){
  const bar=el("label","shop-brand-row","Mærkepræference"),sel=el("select");sel.setAttribute("aria-label","Mærkepræference for "+group.label);
  const preferred=prefs.favorites[group.id]?.brand||"",brands=[...new Set([...group.rows.map(r=>r.brand).filter(Boolean),preferred].filter(Boolean))].sort((a,b)=>a.localeCompare(b,"da"));
  for(const name of ["",...brands]){const opt=el("option","",name||"Alle mærker");opt.value=name;sel.append(opt)}sel.value=preferred;
  sel.onchange=()=>{prefs.favorites[group.id].brand=sel.value;persist();render()};bar.append(sel);box.append(bar);
 }
 if(!group.rows.length){box.append(el("div","shop-item","Ingen aktuelle priser i det valgte udsnit."));return box}
 const basis=el("div","shop-comparison-basis","Priser pr. pakke · enhedspriser vises separat");box.append(basis);
 const best=unitComparisons(group.rows);if(best.length){const compare=el("details","shop-unit-comparison");compare.append(el("summary","","Laveste enhedspris blandt sammenlignelige varianter"));for(const r of best)compare.append(muted((r.variant||r.label)+" · "+C.storeName(r.store)+" · "+kr(r.unitPrice)+"/"+r.unit));box.append(compare);}
 for(const r of group.rows.slice().sort(rowSort))box.append(renderOffer(r));
 return box;
}
function renderProducts(){
 const q=search.value.trim(),cat=category.value,onlyOffers=priceMode.value==="offers";
 const filtered=rows.filter(r=>C.active(r)&&(r.classified!==false||cat==="Ikke kategoriseret"||cat==="Blandede tilbud"||!!q)&&(store==="all"||r.store===store)&&(!onlyOffers||r.offer)&&(cat==="all"||r.category===cat)&&C.matching(r,q)&&(tab!=="favorites"||Object.hasOwn(prefs.favorites,r.group))&&(tab!=="favorites"||!prefs.favorites[r.group]?.brand||C.norm(prefs.favorites[r.group].brand)===C.norm(r.brand)));
 const groups=new Map();
 for(const r of filtered){if(!groups.has(r.group))groups.set(r.group,{id:r.group,label:r.label,category:r.category,rows:[]});groups.get(r.group).rows.push(r)}
 if(tab==="favorites")for(const id of Object.keys(prefs.favorites)){const d=C.definitions.find(x=>x.id===id);if(!d||groups.has(id)||(cat!=="all"&&d.category!==cat)||(q&&!C.norm(d.label).includes(C.norm(q))))continue;groups.set(id,{...d,rows:[]})}
 const sorted=[...groups.values()].sort((a,b)=>Number(/^(unknown|mixed):/.test(a.id))-Number(/^(unknown|mixed):/.test(b.id))||Number(Object.hasOwn(prefs.favorites,b.id))-Number(Object.hasOwn(prefs.favorites,a.id))||a.label.localeCompare(b.label,"da"));
 updateMeta(sorted.length);body.replaceChildren();
 if(!sorted.length){
  const empty=el("div","shop-empty");
  empty.append(el("strong","",tab==="favorites"?"Ingen favoritter i visningen":q?"Ingen matchende varer":"Ingen tilbud i visningen"));
  empty.append(muted(q?"Søg efter flere priser hos Prej, eller prøv et andet søgeord.":lastUpdated?"Prøv en anden butik eller vælg alle priser.":"Hent de aktuelle tilbud fra de fem butikker."));
  if(q||cat!=="all"||store!=="all"||onlyOffers){empty.append(button("Nulstil filtre","ghost",()=>{search.value="";category.value="all";store="all";priceMode.value="all";limit=60;render();}));}
  if(!lastUpdated&&!working)empty.append(button("Hent tilbud","primary",refreshAll));
  body.append(empty);return;
 }
 const list=el("div","shop-groups");
 for(const g of sorted.slice(0,limit))list.append(renderGroup(g));
 body.append(list);
 if(sorted.length>limit)body.append(button("Vis flere ("+(sorted.length-limit)+")","shop-more",()=>{limit+=60;render()}));
}
function manualAdd(form){
 if(!prefsReady||prefs.list.length>=200)return;
 const title=form.querySelector("[name=product]").value.trim().slice(0,120),amount=Number(form.querySelector("[name=quantity]").value),unit=form.querySelector("[name=unit]").value;
 if(!title||!Number.isFinite(amount)||amount<=0)return;
 const exact=C.definitions.find(d=>C.norm(d.label)===C.norm(title)),g=exact||C.classify(title),p=C.pack(amount,unit);
 if(!p)return;
 const group=g?.id||"manual:"+C.norm(title);
 prefs.list.push({id:crypto.randomUUID(),group,label:g?.label||title,variant:exact?"":g?.variant||"",brand:prefs.favorites[group]?.brand||"",unit:p.unit,amount:p.amount,checked:false});
 persist();render();
}
function listRow(i){
 const item=el("div","shop-list-item"+(i.checked?" done":"")),check=el("input");check.type="checkbox";check.checked=i.checked;check.setAttribute("aria-label","Markér "+i.label+" købt");check.disabled=!prefsReady;
 check.onchange=()=>{i.checked=check.checked;persist();render()};
 const title=el("div","shop-title-wrap");title.append(el("strong","",i.label),muted([i.variant&&i.variant!==i.label?i.variant:"",i.brand,size(i.amount,i.unit)].filter(Boolean).join(" · ")));
 const qty=el("input","shop-qty");qty.type="number";qty.min=".001";qty.max="1000";qty.step="any";qty.value=String(i.amount);qty.setAttribute("aria-label","Mængde i "+i.unit+" for "+i.label);qty.disabled=!prefsReady;
 qty.onchange=()=>{const v=Number(qty.value);if(Number.isFinite(v)&&v>0&&v<=1000){i.amount=v;persist()}render()};
 const unit=muted(i.unit);
 const remove=button("×","shop-delete",()=>{prefs.list=prefs.list.filter(x=>x.id!==i.id);persist();render()},"Fjern "+i.label);remove.disabled=!prefsReady;
 return add(item,check,title,qty,unit,remove);
}
function renderBaskets(parent){
 const needed=prefs.list.filter(x=>!x.checked);
 if(!needed.length)return;
 const b=C.baskets(prefs.list,rows),section=el("section");
 section.append(el("h3","","Sammenlign indkøb"));
 const summary=el("div","shop-basket-summary");
 if(b.bestSingle){
  summary.append(el("strong","",C.storeName(b.bestSingle.stores[0])+" · "+kr(b.bestSingle.total/100)),muted("Laveste fulde beregnede kurv med tilgængelige priser."));
  if(b.bestPair&&b.bestPair.total<b.bestSingle.total){
   const names=b.bestPair.stores.map(C.storeName).join(" + ");summary.append(muted(names+": "+kr(b.bestPair.total/100)+" · spar "+kr((b.bestSingle.total-b.bestPair.total)/100)));
   const details=el("details");details.append(el("summary","","Se fordeling på to butikker"));
   for(const k of b.bestPair.stores){const products=b.bestPair.items.filter(x=>x.r.store===k);if(products.length){details.append(el("strong","",C.storeName(k)));for(const x of products)details.append(muted(x.packs+" × "+x.r.name+" · "+kr(x.cents/100)))}}
   summary.append(details);
  }
 }else if(b.bestPair){
  summary.append(el("strong","",b.bestPair.stores.map(C.storeName).join(" + ")+" · "+kr(b.bestPair.total/100)),muted("Ingen enkelt butik har priser på hele listen. Kombinationen har en beregnet pris på alle varer."));
  const details=el("details");details.append(el("summary","","Se fordeling"));for(const x of b.bestPair.items)details.append(muted(C.storeName(x.r.store)+" · "+x.packs+" × "+x.r.name+" · "+kr(x.cents/100)));summary.append(details);
 }else summary.append(el("strong","","Ikke nok prisdata endnu"),muted("Søg flere priser på de manglende varer. Delvise kurve sammenlignes ikke som fulde kurve."));
 section.append(summary);
 const table=el("div","shop-baskets");for(const s of b.single){const row=el("div","shop-basket-row"),left=el("div","shop-title-wrap");left.append(el("strong","",C.storeName(s.stores[0])),muted(s.count+" af "+needed.length+" varer"+(s.missing.length?" · mangler "+s.missing.join(", "):"")));row.append(left,el("strong","",s.total===null?"—":kr(s.total/100)));table.append(row)}
 section.append(table,muted("Overslag ud fra hele pakker. Medlems- og mængdetilbud indgår ikke; lokale priser og lager kan afvige."));
 parent.append(section);
}
function renderList(){
 body.replaceChildren();updateMeta(prefs.list.length);
 const form=el("form","shop-list-add"),p=el("input");p.name="product";p.placeholder="Tilføj vare…";p.required=true;p.maxLength=120;p.setAttribute("aria-label","Vare");p.setAttribute("list","shopProductNames");
 const dl=el("datalist");dl.id="shopProductNames";for(const d of C.definitions){const opt=el("option");opt.value=d.label;dl.append(opt)}
 const q=el("input");q.name="quantity";q.type="number";q.min=".001";q.max="100000";q.step="any";q.value="1";q.required=true;q.setAttribute("aria-label","Mængde");
 const u=el("select");u.name="unit";u.setAttribute("aria-label","Enhed");for(const k of ["stk","g","kg","ml","l"]){const opt=el("option","",k);opt.value=k;u.append(opt)}
 const b=el("button","primary","Tilføj");b.type="submit";b.disabled=!prefsReady;
 form.append(p,q,u,b,dl);form.onsubmit=e=>{e.preventDefault();manualAdd(form)};body.append(form);
 if(!prefs.list.length){body.append(el("div","shop-empty","Din indkøbsliste er tom. Tilføj en vare ovenfor eller fra et tilbud."));return}
 const list=el("div","shop-list-items");for(const i of prefs.list)list.append(listRow(i));body.append(list);
 if(prefs.list.some(i=>i.checked))body.append(button("Fjern købte varer","ghost",()=>{prefs.list=prefs.list.filter(i=>!i.checked);persist();render()}));
 renderBaskets(body);
}
function render(){updateButtons();if(tab==="list")renderList();else renderProducts()}
async function refreshAll(){
 if(working||!dialog.open)return;working=true;updateButtons();const g=generation;
 const chosen=store==="all"?C.stores.map(x=>x[0]):[store];let warnings=[];
 try{
  setStatus("Henter tilbud fra ShelfAtlas…");
  try{await api("chains")}catch(e){warnings.push("ShelfAtlas: "+e.message)}
  for(const k of chosen){
   if(!isCurrent(g))break;
   setStatus("Henter "+C.storeName(k)+"…");
   try{const r=await api("refresh",{store:k});for(const x of r.result||[])if(x.note)warnings.push(C.storeName(k)+" · "+x.provider+": "+x.note)}catch(e){warnings.push(C.storeName(k)+": "+e.message)}
  }
  if(isCurrent(g)){await loadCatalogue(g);setStatus(warnings.length?"Opdateret med begrænset dækning.\n"+warnings.slice(0,7).join("\n"):"Tilbuddene er opdateret.")}
 }catch(e){if(isCurrent(g))setStatus(e.message,true)}
 finally{if(g===generation){working=false;updateButtons()}}
}
async function refreshKnown(){
 if(working||!dialog.open)return;working=true;updateButtons();const g=generation;
 try{
  setStatus("Opdaterer kendte priser…");
  const result=await api("batch");
  if(!isCurrent(g))return;
  await loadCatalogue(g);
  if(isCurrent(g))setStatus(result.note||("Opdateret "+result.products+" kendte varer · "+result.count+" priser."));
 }catch(e){if(isCurrent(g))setStatus(e.message,true)}
 finally{if(g===generation){working=false;updateButtons()}}
}
async function lookupMore(){
 const q=search.value.trim();if(working||q.length<2)return;working=true;updateButtons();const g=generation;
 try{
  setStatus("Henter flere priser for "+q+"…");
  const result=await api("search",{query:q});
  if(!isCurrent(g))return;
  priceMode.value="all";await loadCatalogue(g);setStatus(result.note||"Priser opdateret · "+result.count+" matchende prisrækker.");
 }catch(e){if(isCurrent(g))setStatus(e.message,true)}
 finally{if(g===generation){working=false;updateButtons()}}
}
// Keep the catalogue and account preferences in memory across dialog closes.
// Background warmup only reads already stored offers; it never triggers provider refreshes.
function clearShoppingSession(){
 ++generation;uid=null;working=false;loadPromise=null;catalogueReady=false;catalogueAt=0;prefsReady=false;prefs={favorites:{},list:[]};rows=[];catalogueStatus=[];lastUpdated=null;expanded.clear();store="all";tab="offers";search.value="";category.value="all";priceMode.value="offers";limit=60;body.replaceChildren();
}
async function warmShopping(){
 if(by("logout").hidden)return;
 if(loadPromise)return loadPromise;
 if(working)return;
 const g=generation;
 const job=(async()=>{
  working=true;updateButtons();
  if(dialog.open&&!catalogueReady)setStatus("Indlæser indkøb…");
  try{
   const s=await session();if(!isCurrent(g))return;
   if(uid&&uid!==s.user.id){clearShoppingSession();return warmShopping();}
   uid=s.user.id;
   const tasks=[];
   if(!prefsReady){await saveQueue.catch(()=>{});if(isCurrent(g))tasks.push(loadPrefs(s,g));}
   if(!catalogueReady||Date.now()-catalogueAt>=300000)tasks.push(loadCatalogue(g));
   await Promise.all(tasks);
   if(isCurrent(g)&&dialog.open){setStatus("");render();}
  }catch(e){if(isCurrent(g)&&dialog.open)setStatus((e.message||"Kunne ikke hente indkøb.")+(catalogueReady?" Viser senest hentede priser.":""),true);}
  finally{if(g===generation){working=false;updateButtons();if(dialog.open)render();}}
 })();
 loadPromise=job;try{await job;}finally{if(loadPromise===job)loadPromise=null;}
}
function open(){
 if(dialog.open)return;
 dialog.showModal();render();
 if(!catalogueReady)setStatus("Indlæser indkøb…");
 warmShopping();
}
for(const cat of [...new Set([...C.definitions.map(d=>d.category),"Ikke kategoriseret","Blandede tilbud"])].sort((a,b)=>a.localeCompare(b,"da"))){const o=el("option","",cat);o.value=cat;category.append(o)}
for(const b of tabButtons)b.onclick=()=>{tab=b.dataset.shopTab;limit=60;body.scrollTop=0;setStatus("");render()};
for(const b of storeButtons)b.onclick=()=>{store=b.dataset.shopStore;limit=60;body.scrollTop=0;render()};
search.oninput=()=>{if(search.value.trim())priceMode.value="all";else priceMode.value="offers";limit=60;body.scrollTop=0;render()};
search.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();if(!lookup.disabled)lookupMore()}};
category.onchange=()=>{limit=60;render()};priceMode.onchange=()=>{limit=60;render()};
refresh.onclick=refreshAll;knownRefresh.onclick=refreshKnown;lookup.onclick=lookupMore;shortcut.onclick=open;by("shopClose").onclick=()=>dialog.close();
dialog.addEventListener("close",()=>{shortcut.focus()});
const logout=by("logout");function visibility(){const loggedIn=!logout.hidden;shortcut.hidden=!loggedIn;if(!loggedIn){if(dialog.open)dialog.close();clearShoppingSession();}else warmShopping();}
window.addEventListener("l2c-session",()=>{if(dialog.open)dialog.close();clearShoppingSession();visibility();});
new MutationObserver(visibility).observe(logout,{attributes:true,attributeFilter:["hidden"]});visibility();
})();
