// Rådata presentation and transaction placement actions. Never calculates historical totals.
// Classic script: shared UI helpers and state are initialized in index.html before user interaction.
let rawData=null,rawGeneration=0,rawBusy=false;
function clearRawBank(){
 delete warmAt.rawdata;delete warmAttempt.rawdata;rawGeneration++;rawData=null;rawBusy=false;
 $("rawContent").replaceChildren();$("rawStatus").textContent="";$("rawRefresh").disabled=false;
}
const rawDate=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)?d.split("-").reverse().join("."):"—";
const rawMoney=(n,c="DKK")=>Number.isSafeInteger(n)?money(n)+(c&&c!=="DKK"?" "+c:""):"—";
const rawStatusLabel=s=>({BOOK:"Bogført",PDNG:"Foreløbig",HOLD:"Reserveret",SCHD:"Planlagt",CNCL:"Annulleret",RJCT:"Afvist",OTHR:"Øvrig status"}[s]||"Ukendt status");
function rawPlacementHtml(r){
 if(r.hidden)return "";
 const p=r.placement;
 if(!p||!r.id&&!p.options?.length)return "";
 const opts=p.options||[];
 const groups=[["Indtægter",opts.filter(o=>o.value==="extra-income"||o.label.startsWith("Fast indtægt"))],["Øvrige bevægelser",opts.filter(o=>["released-savings","gift","internal-transfer","other-receipt"].includes(o.value))],["Personlige bidrag",opts.filter(o=>o.label.startsWith("Personligt bidrag"))],["Budget",opts.filter(o=>o.value==="single"||o.value==="nonspending"||o.label.startsWith("Fast udgift"))],["Forbrug",opts.filter(o=>o.value.startsWith("category:"))],["Nulstil",opts.filter(o=>o.value==="default")]];
 const options=groups.filter(g=>g[1].length).map(([label,rows])=>'<optgroup label="'+safe(label)+'">'+rows.map(o=>'<option value="'+safe(o.value)+'">'+safe(o.label.replace(/^Forbrug · |^Personligt bidrag · |^Fast indtægt · |^Fast udgift · /,""))+'</option>').join("")+'</optgroup>').join("");
 return '<div class="raw-placement">'+(opts.length?'<label class="ux-field-label">Ændr placering</label>':"")+(opts.length?'<details><summary class="raw-bank-meta">Ændr placering</summary><div class="raw-assign-controls"><select aria-label="Placering" data-raw-choice><option value="">Vælg placering</option>'+options+'</select><button type="button" data-raw-assign="'+safe(r.id)+'" disabled>Gem</button><label class="ux-raw-name" hidden>Navn<input data-raw-name maxlength="100" value="'+safe((r.text||"").slice(0,100))+'" placeholder="Navn på posten"></label></div></details>':"")+'</div>';
}
async function rawAssignClick(b){
 if(!user||rawBusy||!rawData)return;if(budgetBusy||spendBusy||planSaving||planBusy||bankSyncActive||queuedSync){const msg="Regnskabet opdateres. Du kan gemme placeringen, når det er færdigt.";const out=b.closest("dialog")?.querySelector(".ux-row-feedback");if(out)out.textContent=msg;else $("rawStatus").textContent=msg;return;}
 const v=b.closest(".raw-assign-controls")?.querySelector("[data-raw-choice]")?.value;
 if(!v)return;
 const id=b.dataset.rawAssign,category=v.startsWith("category:")?v.slice(9):null,kind=category?"category":v;
 let name=null;
 if(kind==="extra-income"||kind==="single"){const field=b.closest(".raw-assign-controls")?.querySelector("[data-raw-name]");name=field?.value.trim()||null;}
 const uid=user.id,g=rawGeneration,dialog=b.closest("dialog"),feedback=dialog?.querySelector(".ux-row-feedback");
 if(feedback)feedback.textContent="Gemmer…";
 rawWriteBusy=true;rawBusy=true;b.disabled=true;$("rawRefresh").disabled=true;$("rawStatus").textContent="Gemmer placering…";
 try{
  const result=await bankCall("raw_bank_assign",{id,kind,category,name});
  if(user?.id!==uid)return;
  if(g!==rawGeneration)return;warmInvalidate(["budget","spending","planning","rawdata"]);uxGlance=null;
  let syncFailed=false;if(result.needsSync)queueBankSync({months:1});
  if(user?.id!==uid||g!==rawGeneration)return;
  const q=$("rawSearch")?.value||"";
  if(dialog?.open)dialog.close();rawWriteBusy=false;rawBusy=false;const refreshed=await openRawBank();
  if(!refreshed&&user?.id===uid&&page==="rawdata")$("rawStatus").textContent="Placering gemt, men rådata kunne ikke opdateres. Hent fra banken igen.";
  if(user?.id===uid&&page==="rawdata"&&rawGeneration===g+1&&rawData&&refreshed){const search=$("rawSearch");if(search&&q){search.value=q;search.oninput?.();}$("rawStatus").textContent=syncFailed?"Placering gemt. Synkronisér Budget for at opdatere regnskabet.":result.waiting?"Placering gemt · anvendes ved import.":"Placering gemt i regnskabet.";}
 }catch(e){if(user?.id===uid&&g===rawGeneration){const message=e.message||"Kunne ikke gemme placeringen.";$("rawStatus").textContent=message;if(feedback)feedback.textContent=message;}}
 finally{if(user?.id===uid){rawWriteBusy=false;if(g===rawGeneration){rawBusy=false;b.disabled=false;$("rawRefresh").disabled=false;}warmSchedule();}}
}
function rawBankRowHtml(r){
 const cls=r.amount===null||r.hidden||r.excludedPendingLoan?"muted":r.amount<0?"negative":"positive",label=r.hidden?"Skjult køb":r.text||"Ingen banktekst";
 const date=rawDate(r.booking||r.transaction||r.value),status=r.status==="BOOK"?"":rawStatusLabel(r.status);
 const search=r.hidden?"skjult køb":[label,r.status,r.booking,r.transaction,r.value,rawDate(r.booking),rawDate(r.transaction),r.placement?.label,Number.isSafeInteger(r.amount)?String(Math.abs(r.amount)/100):""].join(" ").toLocaleLowerCase("da-DK");
 const amount=r.hidden?"•••":(r.amount>0?"+":"")+safe(rawMoney(r.amount,r.currency));
 const placement=r.hidden?"":r.placement?(r.placement.label+(r.placement.waiting?" · afventer import":"")):"Afventer import";
 return '<details class="raw-record ux-row-sheet" data-raw-search="'+safe(search)+'"'+(r.id?' data-ui-key="raw:'+safe(r.id)+'"':"")+'><summary><div><div class="raw-description">'+safe(label)+'</div><div class="raw-bank-meta">'+safe(date+(status?" · "+status:""))+'</div>'+(placement?'<span class="raw-classification">'+safe(placement)+'</span>':"")+'</div><strong class="raw-detail-amount '+cls+'">'+amount+'</strong></summary><div class="agreement-body">'+(r.hidden?"":rawPlacementHtml(r))+'<details class="agreement-detail"><summary class="panel-summary">Bankoplysninger</summary><div class="evidence-row"><span>Status</span><strong>'+safe(rawStatusLabel(r.status))+(r.status?" · "+safe(r.status):"")+'</strong></div><div class="evidence-row"><span>Transaktionsdato</span><strong>'+rawDate(r.transaction)+'</strong></div><div class="evidence-row"><span>Bogføringsdato</span><strong>'+rawDate(r.booking)+'</strong></div><div class="evidence-row"><span>Valør</span><strong>'+rawDate(r.value)+'</strong></div>'+(!r.hasReference&&!r.hidden?'<p class="muted">Intet stabilt bank-ID.</p>':"")+(!r.hidden&&r.balanceAfter?'<div class="evidence-row"><span>Saldo efter postering</span><strong>'+safe(rawMoney(r.balanceAfter.amount,r.balanceAfter.currency))+'</strong></div>':"")+'</details></div></details>';
}
function rawBankGroupHtml(g){
 const labels={all:"Kontoudtog",PDNG:"Foreløbige posteringer",HOLD:"Reservationer",SCHD:"Planlagte posteringer"};
 const rows=g.rows||[];
 if(g.key!=="all"&&g.ok&&!rows.length)return "";
 return '<details class="agreement-detail raw-group" data-ui-key="group:'+safe(g.key)+'"'+(g.key==="all"?" open":"")+'><summary class="panel-summary">'+safe(labels[g.key]||g.key)+' · '+rows.length+'</summary>'+(!g.ok?'<p class="muted budget-small">'+safe((g.partial?"Ufuldstændig hentning: ":"Ikke tilgængelig: ")+(g.reason||"Ukendt bankfejl"))+'</p>':"")+(rows.length?'<div class="raw-bank-list">'+rows.map(rawBankRowHtml).join("")+'</div>':g.ok?'<p class="muted budget-small">Ingen posteringer returneret.</p>':"")+'</details>';
}
function rawBankAccountHtml(a){
 const b=a.balances||{},metric=(label,v)=>'<div class="raw-balance"><div class="label">'+safe(label)+'</div><strong>'+safe(rawMoney(v?.amount))+'</strong><div class="raw-bank-meta">'+(v?.date?rawDate(v.date):"")+'</div></div>';
 const more=b.values?.length?'<details class="agreement-detail"><summary class="panel-summary">Alle saldotyper fra banken</summary>'+b.values.map(v=>'<div class="evidence-row"><span>'+safe(v.type||"Ukendt")+' · '+rawDate(v.date)+'</span><strong>'+safe(rawMoney(v.money?.amount,v.money?.currency))+'</strong></div>').join("")+'</details>':"";
 return '<div class="card budget-pad raw-account" data-ui-key="account:'+safe(a.name)+'"><div class="sectionhead"><h2>'+safe(a.name)+(a.isSavings?" · Opsparing":"")+'</h2></div><div class="raw-balances">'+metric("Bogført saldo",b.booked)+metric("Disponibel saldo",b.available)+'</div>'+(!b.ok?'<p class="muted budget-small">'+safe(b.reason||"Saldo ikke tilgængelig.")+'</p>':"")+more+(a.groups||[]).map(rawBankGroupHtml).join("")+'</div>';
}
function renderRawBank(d){
 if(!d)return "";
 return '<div class="sectionhead"><div><strong>'+rawDate(d.from)+' – '+rawDate(d.to)+'</strong></div></div><input id="rawSearch" class="raw-search" type="search" placeholder="Søg efter beløb, dato eller banktekst" aria-label="Søg i rådata">'+(d.unidentified?'<p class="muted budget-small">'+Number(d.unidentified)+' konto kunne ikke identificeres sikkert og er ikke vist.</p>':"")+(d.accounts?.length?d.accounts.map(rawBankAccountHtml).join(""):'<p class="muted">Ingen identificerede fælleskonti.</p>')+'<details class="card budget-pad ux-editor"><summary>Om bankoplysningerne</summary><p class="muted">Statusforespørgsler kan vise samme postering som kontoudtoget. De summeres ikke. Fremtidige bogføringsdatoer vises, når banken returnerer dem.</p></details>';
}
async function openRawBank(){
 if(!user||rawBusy)return;
 const uid=user.id,g=++rawGeneration,epoch=warmEpoch,revision=rawRevision;warmAttempt.rawdata=Date.now();rawBusy=true;$("rawRefresh").disabled=true;
 if(!rawData)$("rawContent").replaceChildren();$("rawStatus").textContent="Henter direkte fra banken…";
 const active=()=>user?.id===uid&&rawGeneration===g&&warmEpoch===epoch;
 let timer;
 try{
  const d=await Promise.race([bankCall("raw_bank_status"),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Banken svarer ikke i tide. Prøv igen.")),90000);})]);
  if(!active()||revision!==rawRevision)return;
  if($("rawContent").querySelector(".ux-row-dialog[open]")||uiEditing($("rawContent"))){delete warmAt.rawdata;return;}
  const q=$("rawSearch")?.value||"",disclosures=uiDisclosureState($("rawContent"));rawData=d;warmMark("rawdata");$("rawContent").innerHTML=renderRawBank(d);uiRestoreDisclosures($("rawContent"),disclosures);
  $("rawStatus").textContent=d.checkedAt?"Hentet "+new Date(d.checkedAt).toLocaleString("da-DK"):"";
  const search=$("rawSearch");if(search)search.oninput=()=>{
   const q=search.value.trim().toLocaleLowerCase("da-DK").replace(",",".");
   $("rawContent").querySelectorAll("[data-raw-search]").forEach(r=>{r.hidden=!!q&&!r.dataset.rawSearch.includes(q);if(q&&!r.hidden){const p=r.closest(".raw-group");if(p)p.open=true;}});
  };
  if(search&&q){search.value=q;search.oninput?.();}return true;
 }catch(e){if(active())$("rawStatus").textContent=e.message||"Kunne ikke hente rådata.";}
 finally{clearTimeout(timer);if(active()){rawBusy=false;$("rawRefresh").disabled=false;warmSchedule();}}
}
