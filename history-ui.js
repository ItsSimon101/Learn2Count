// Historik presentation. Backend calendarHistory owns the reporting periods and actual totals.
// Classic script: shared UI helpers and state are initialized in index.html before rendering.
function globalHistory(){return history;}

// Historical results are balance snapshots, not cash-flow totals.
function periodBalanceResult(p,budget){
 const b=p.closingBalance;
 if(!Number.isFinite(b?.free)||typeof b.date!=="string")return null;
 return (p.open?b.date>=p.from&&b.date<=p.to:b.date===p.to)?cents(b.free):null;
}
function historySaldoLabel(r){
 return r.open?"Bogført nu":r.closingBalance?.estimated?"Beregnet saldo":"Slutsaldo";
}
function historyReportingAmounts(p){
 // Historical household flows cover every included shared account, regardless of its present role.
 // Protected savings affect the current spendable balance, not whether an old receipt was income.
 const a=p.household||p;
 const income=cents(a.income||0),expense=cents(a.expense||0),spending=cents(a.spending||0),savings=cents(a.savings||0),gifts=cents(a.gifts||0),otherReceipts=cents(a.otherReceipts||0),releasedCapital=cents(a.releasedCapital||0);
 return {income,expense,spending,savings,gifts,otherReceipts,releasedCapital,receipts:income+gifts+otherReceipts+releasedCapital,flowNet:income+gifts+otherReceipts-expense-spending-savings};
}
function historyBreakdown(budget,manual){
 if(!budget)return [];
 const actual=budget.bankHistory?.periods||[];
 if(budget.spendingEnabled||actual.length){
  // Never splice approved budget estimates or manual calendar months into bank periods.
  return actual.slice().sort((a,b)=>b.month.localeCompare(a.month)).map(p=>{const a=historyReportingAmounts(p);return {...p,income:a.income/100,expense:a.expense/100,spending:a.spending/100,savings:a.savings/100,gifts:a.gifts/100,otherReceipts:a.otherReceipts/100,releasedCapital:a.releasedCapital/100,receipts:a.receipts/100,period:p,hasLedger:true,bankBased:true,spendingKnown:Number.isFinite((p.household||p).spending),spendingComplete:!!p.complete&&p.classificationDifference===0&&!(p.household||p).uncertainCount&&p.reconciliationDifference===0,net:periodBalanceResult(p,budget),flowNet:a.flowNet};});
 }
 return (budget.history||manual||[]).slice().sort((a,b)=>b.month.localeCompare(a.month)).map(p=>({...p,hasLedger:true,bankBased:false,spendingKnown:false,spendingComplete:false,net:null}));
}


function renderHistoryBalance(d){
 const b=d?.sharedBalanceSplit,h=d?.bankHistory;
 const total=Number.isFinite(b?.current)&&Number.isFinite(b?.savings)?cents(b.current)+cents(b.savings):Number.isFinite(h?.balance)?cents(h.balance):null;
 $("historySharedSavings").textContent=yearMoney(Number.isFinite(b?.savings)?cents(b.savings):null);
 $("historyCurrentSaldo").textContent=yearMoney(total);
 $("historyCurrentSaldo").className="money "+yearColor(total);
 $("historyBalanceDate").textContent=Number.isSafeInteger(total)&&(b?.asOf||h?.asOf)?"Bank pr. "+yearDate(b?.asOf||h.asOf):"Afventer banksaldo";
}
function resultChartHtml(rows,comparable,selected){
 if(!rows.length)return '<p class="muted">Ingen kendte periodesaldi.</p>';
 const avg=comparable.length?Math.round(comparable.reduce((n,r)=>n+r.net,0)/comparable.length):null;
 const max=Math.max(1,...rows.map(r=>Math.abs(r.net)),Math.abs(avg||0)),y=n=>50-n/max*39;
 const signed=n=>(n>0?"+":"")+money(n),compact=n=>(n>0?"+":"")+new Intl.NumberFormat("da-DK",{maximumFractionDigits:0}).format(n/100);
 return '<div class="result-scroll"><div class="result-plot" style="--months:'+rows.length+'"><div class="result-axis"></div>'+(avg!==null?'<div class="result-average" style="top:'+y(avg)+'%" title="Gennemsnit '+safe(signed(avg))+'"></div>':"")+rows.map(r=>{
  const n=r.net,top=Math.min(50,y(n)),height=Math.max(.6,Math.abs(y(n)-50)),label=titleMonth(r.month).split(" ")[0].slice(0,3);
  return '<button class="result-month '+(r.month===selected?"selected":"")+(r.open||!r.spendingComplete?" provisional":"")+'" data-result-month="'+safe(r.month)+'" aria-pressed="'+(r.month===selected)+'" aria-label="'+safe(titleMonth(r.month)+": "+signed(n)+(r.open||!r.spendingComplete?" · Foreløbig":""))+'"><span class="result-number '+(n<0?"negative":"positive")+'" style="top:'+ (n>=0?Math.max(0,top-9):Math.min(92,top+height+1))+'%">'+safe(compact(n))+'</span><span class="result-bar '+(n<0?"loss":"gain")+'" style="top:'+top+'%;height:'+height+'%"></span><span class="result-month-label">'+safe(label)+(r.open||!r.spendingComplete?"*":"")+'</span></button>';
 }).join("")+'</div></div><div class="result-legend"><span><i class="gain"></i> Positiv saldo</span><span><i class="loss"></i> Negativ saldo</span>'+(avg!==null?'<span><i class="average"></i> Gns. afsluttede</span>':"")+(rows.some(r=>r.open||!r.spendingComplete)?'<span>* Foreløbig / løbende</span>':"")+'</div>';
}
function resultDetailHtml(r){
 if(!r)return "";
 const metric=(label,n,cls="")=>'<div><small>'+safe(label)+'</small><strong class="'+cls+'">'+(Number.isFinite(n)?money(n):"—")+'</strong></div>';
 const accountRows=(r.closingBalance?.accounts||[]).filter(a=>!a.isSavings);
 const accounts=accountRows.length>1?'<details class="budget-small"><summary class="muted">Saldo pr. betalingskonto</summary><div class="result-detail-grid">'+accountRows.map((a,i)=>metric("Betalingskonto "+(i+1),cents(a.amount),a.amount<0?"negative":"positive")).join("")+'</div></details>':"";
 return '<div class="sectionhead"><div><strong>'+safe(titleMonth(r.month))+'</strong><p class="muted budget-small">'+safe(r.period?cycleLabel(r.period):"")+(r.open||!r.spendingComplete?" · Foreløbigt":"")+'</p></div><button data-result-budget="'+safe(r.month)+'">Åbn budget</button></div><div class="result-detail-grid">'+metric("Indtægter",cents(r.income),"positive")+metric("Øvrige indbetalinger",cents(r.otherReceipts||0)+cents(r.gifts||0)+cents(r.releasedCapital||0),"positive")+metric("Udgifter",cents(r.expense),"negative")+metric("Nettoopsparing",cents(r.savings||0),"saving")+metric("Forbrug",cents(r.spending),"negative")+metric("Periodens nettoresultat",r.flowNet,r.flowNet<0?"negative":"positive")+metric(historySaldoLabel(r),r.net,r.net<0?"negative":"positive")+'</div>'+accounts;
}
function calendarReports(budget){
 const report=budget?.calendarHistory;
 return report?.basis==="calendar-booked-v4"&&report.unit==="øre"&&Array.isArray(report.years)?report.years:null;
}
function documentedYears(budget){
 // Reporting start and budget-month labels are owned by the backend, not calendar dates in the UI.
 return (calendarReports(budget)||[]).filter(y=>y.totals!=null||Number.isSafeInteger(y.bank?.closing)).map(y=>y.year).sort().reverse();
}
function calendarYearData(budget,year){
 return calendarReports(budget)?.find(y=>y.year===year)||null;
}
function yearMoney(n){return Number.isSafeInteger(n)?money(n===0?0:n):"—";}
function yearSigned(n){return Number.isSafeInteger(n)?(n>0?"+":"")+yearMoney(n):"—";}
function yearNegative(n){return Number.isSafeInteger(n)?-n:null;}
function yearColor(n,positive=false){return !Number.isSafeInteger(n)?"muted":n<0?"negative":n>0&&positive?"positive":"";}
function yearDate(d){return d?d.split("-").reverse().join("."):"—";}
function yearMonthName(m,short=false){const names=["JAN","FEB","MAR","APR","MAJ","JUN","JUL","AUG","SEP","OKT","NOV","DEC"];return short?names[Number(m.slice(5,7))-1]:titleMonth(m).split(" ")[0];}
function yearLine(label,n,opts={}){
 return '<div class="year-line'+(opts.total?' total':'')+'"><span>'+safe(label)+'</span><strong class="money '+(opts.savings&&Number.isSafeInteger(n)?"year-savings-value":yearColor(n,!!opts.signed))+'">'+safe(opts.signed?yearSigned(n):yearMoney(n))+'</strong></div>';
}
function yearChartHtml(months){
 if(!months.some(m=>m.totals))return '<p class="muted" style="margin-top:12px">Ingen bogførte månedstal endnu.</p>';
 const numbers=months.flatMap(m=>m.totals?[m.totals.income,m.totals.totalExpense]:[]).filter(Number.isSafeInteger);
 const max=Math.max(0,...numbers),min=Math.min(0,...numbers),span=max-min||1,zero=max/span*100;
 const axis=n=>new Intl.NumberFormat("da-DK",Math.abs(n)<10000000?{maximumFractionDigits:0}:{notation:"compact",maximumFractionDigits:1}).format(n/100);
 const ticks=[...(max>0?[{n:max,y:0}]:[]),{n:0,y:zero},...(min<0?[{n:min,y:100}]:[])];
 const bar=(n,cls)=>Number.isSafeInteger(n)&&n!==0?'<i class="year-chart-bar '+cls+'" style="top:'+Math.min(zero,(max-n)/span*100)+'%;height:'+Math.abs(n)/span*100+'%"></i>':'<i class="year-chart-bar" style="height:0"></i>';
 return '<div class="year-chart-legend"><span><i class="income"></i>Indtægter (netto)</span><span><i class="expense"></i>Udgifter</span><span>kr.</span></div><div class="year-chart" aria-hidden="true" style="--zero:'+zero+'%"><div class="year-chart-axis">'+ticks.map(t=>'<span style="top:'+t.y+'%">'+safe(axis(t.n))+'</span>').join("")+'</div><div class="year-chart-months'+(months.length>=10?' dense':'')+'" style="--months:'+months.length+'">'+months.map(m=>'<div class="year-chart-month'+(!m.complete?' partial':'')+'"><div class="year-chart-plot">'+(m.totals?'<div class="year-chart-pair">'+bar(m.totals.income,"income")+bar(m.totals.totalExpense,"expense")+'</div>':'<span class="year-chart-missing">–</span>')+'</div><div class="year-chart-month-label">'+safe(yearMonthName(m.month,true))+(!m.complete&&m.totals?'*':'')+'</div></div>').join("")+'</div></div>'+(months.some(m=>!m.complete&&m.totals)?'<p class="muted budget-small">* Delvise månedstal</p>':'');
}
function yearMonthRowsHtml(months,openMonths){
 if(!months.length)return "";
 const metric=(label,n,cls,sign=false)=>'<span class="'+cls+'"><small>'+label+'</small><strong class="money '+yearColor(n,sign)+'">'+safe(sign?yearSigned(n):yearMoney(n))+'</strong></span>';
 return '<div class="year-month-list"><div class="year-month-head year-month-header" aria-hidden="true"><span class="year-month-name">Måned</span><span>Indtægter (netto)</span><span>Udgifter</span><span>Saldo</span><span></span></div>'+months.map(m=>{
  const label=yearMonthName(m.month,true),t=m.totals;
  const monthEnd=new Date(Date.UTC(Number(m.month.slice(0,4)),Number(m.month.slice(5,7)),0)).toISOString().slice(0,10);
  const state=!m.complete?"Delvis":m.to<monthEnd?"Til "+yearDate(m.to).slice(0,5):"";
  if(!t||m.complete&&t.count===0&&!Number.isSafeInteger(m.closing))return '<div class="year-month-head year-month-missing"><span class="year-month-name">'+label+'</span><span class="missing">'+(t?"Ingen posteringer":"Mangler data")+'</span></div>';
  return '<details class="year-month" data-calendar-month="'+safe(m.month)+'" '+(openMonths.has(m.month)?'open':'')+'><summary class="year-month-head" aria-label="'+safe(yearMonthName(m.month)+", indtægter "+yearMoney(t.income)+", udgifter "+yearMoney(yearNegative(t.totalExpense))+", saldo "+yearMoney(m.closing)+(state?", "+state:""))+'"><span class="year-month-name">'+label+(state?'<span class="year-month-state">'+safe(state)+'</span>':'')+'</span>'+metric("Indtægter (netto)",t.income,"year-month-income")+metric("Udgifter",yearNegative(t.totalExpense),"year-month-expense")+metric("Saldo",m.closing,"year-month-result")+'</summary><div class="year-month-detail">'+(t.incomeReturns?yearLine("Heraf tilbageførte bidrag",-t.incomeReturns):"")+yearLine("Øvrige indbetalinger",t.otherReceipts,{signed:true})+yearLine("Faste og øvrige udgifter",yearNegative(t.expense))+yearLine("Rådighedsbeløb",t.allowance,{total:true})+yearLine("Fratræk opsparing",yearNegative(t.savings),{savings:true})+yearLine("Forbrug",yearNegative(t.spending))+(t.pendingSpending?yearLine("Heraf køb afventer bogføring",yearNegative(t.pendingSpending)):"")+yearLine("Tilbage efter opsparing og forbrug",t.result,{signed:true})+yearLine("Månedens bevægelser",t.movement,{signed:true})+yearLine("Saldo pr. "+yearDate(m.to)+(m.closingSource!=="bank-snapshot"&&Number.isSafeInteger(m.closing)?" (beregnet)":""),m.closing,{total:true})+(!m.complete?'<p class="muted budget-small">Dækker '+yearDate(m.coverageFrom)+' – '+yearDate(m.coverageTo)+'</p>':'')+(t.difference!==0||t.uncertainCount>0?'<p class="year-notice">Posteringer kræver gennemgang.</p>':'')+'</div></details>';
 }).join("")+'</div>';
}
function renderCalendarYear(y,loaded){
 const t=y?.totals,b=y?.bank,amount=(id,n,positive=false)=>{const el=$(id);el.textContent=positive?yearSigned(n):yearMoney(n);el.className="money "+(id==="yearResult"?"year-result ":"")+yearColor(n,positive);};
 amount("yearResult",b?.closing,true);amount("yearIncome",t?.income);amount("yearExpense",yearNegative(t?.totalExpense));amount("yearOtherReceipts",t?.otherReceipts);amount("yearSpending",yearNegative(t?.spending));amount("yearAllowance",t?.allowance);amount("yearSavings",t?.savings,true);$("yearSavings").classList.toggle("year-savings-value",Number.isSafeInteger(t?.savings));
 $("historyPeriodLabel").textContent=y?yearDate(y.from)+" – "+yearDate(y.to):"";
 $("yearBalanceSource").textContent=Number.isSafeInteger(b?.closing)?"Saldo inkl. opsparing, ekskl. fremtidige betalinger":"Historisk saldo ikke tilgængelig";
 const months=y?.months||[];
 $("historyOverview").hidden=!y;
 $("historyMonths").hidden=!y;
 $("historyEmpty").hidden=!!y;
 $("historyEmpty").textContent=loaded?(calendarReports(budgetData)?"Ingen dokumenteret historik fra december 2026 endnu.":"Årsregnskabet er ikke tilgængeligt."):(budgetFeedback?"":"Henter historik…");
 const coverage=$("historyCoverage");coverage.hidden=!!y?.complete&&!!t;coverage.textContent=!loaded?"Henter årsregnskab…":!y?"Årsregnskab er endnu ikke tilgængeligt.":!t?"Ingen bankdata for året.":"Delvise tal · bankdata "+yearDate(y.coverageFrom)+" – "+yearDate(y.coverageTo)+".";
 const warning=$("yearReconciliationWarning"),issues=!!t&&(t.difference!==0||Number.isSafeInteger(b?.difference)&&b.difference!==0),uncertain=!!t&&t.uncertainCount>0,bridgeMissing=!!t&&!Number.isSafeInteger(b?.calculatedClosing);
 const pendingReview=y?.pendingEvidenceComplete===false;
 warning.hidden=!issues&&!uncertain&&!bridgeMissing&&!pendingReview;warning.textContent=issues?"Der er en uafstemt forskel i beregningen.":bridgeMissing?"Historisk saldo kan ikke afstemmes endnu.":pendingReview?"Synkronisér for at kontrollere køb, der afventer bogføring.":uncertain?t.uncertainCount+" posteringer afventer klassifikation.":"";
 $("yearMovementDetails").hidden=!t;
 if(t){
  const b=y.bank||{},details=(rows)=>rows.filter(([,n])=>Number.isSafeInteger(n)&&n!==0).map(([label,n])=>yearLine(label,n,{signed:true})).join("");
  const other=details([["Gaver",t.gifts],["Andre indbetalinger",t.otherCredits],["Hævet opsparing",t.releasedSavings]]);
  const bridge=details([["Netto interne opsparingsoverførsler",t.netInternalSavings],["Andre interne bevægelser",t.internalMovement],["Finansiering",t.financingMovement],["Uafklarede bankbevægelser (netto)",t.unresolvedMovement],["Uafstemt klassifikation",t.difference]]);
  $("yearMovementBreakdown").innerHTML=yearLine("Indtægter (netto)",t.income)+(t.incomeReturns?yearLine("Heraf tilbageførte bidrag",-t.incomeReturns):"")+yearLine("Øvrige indbetalinger",t.otherReceipts,{signed:true})+yearLine("Faste og øvrige udgifter",yearNegative(t.expense))+yearLine("Rådighedsbeløb",t.allowance,{total:true})+yearLine("Fratræk opsparing",yearNegative(t.savings),{savings:true})+yearLine("Forbrug",yearNegative(t.spending))+(t.pendingSpending?yearLine("Heraf køb afventer bogføring",yearNegative(t.pendingSpending)):"")+yearLine("Tilbage efter opsparing og forbrug",t.result,{total:true,signed:true})+(other?'<div class="year-detail-group"><h3>Øvrige indbetalinger</h3>'+other+'</div>':'')+'<div class="year-detail-group"><h3>Bankafstemning</h3>'+yearLine("Tilbage efter opsparing og forbrug",t.result,{signed:true})+bridge+yearLine("Nettobevægelse i historik",t.movement,{total:true,signed:true})+yearLine("Startsaldo"+(b.openingSource!=="bank-snapshot"&&Number.isSafeInteger(b.opening)?" (beregnet)":""),b.opening)+yearLine("Beregnet saldo",b.calculatedClosing)+yearLine("Saldo"+(b.closingSource!=="bank-snapshot"&&Number.isSafeInteger(b.closing)?" (beregnet)":""),b.closing,{total:true})+(Number.isSafeInteger(b.difference)?yearLine("Afstemningsforskel",b.difference):"")+'<p class="muted budget-small">'+(b.independentlyVerified?"Uafhængigt afstemt.":"Uafhængig startsaldo er ikke verificeret.")+'</p></div>';
 }else $("yearMovementBreakdown").replaceChildren();
 const openMonths=new Set([...$("yearCalendarRows").querySelectorAll("details[open]")].map(d=>d.dataset.calendarMonth));
 const focusedMonth=document.activeElement?.closest?.(".year-month>summary")?.parentElement?.dataset?.calendarMonth;
 const compare=months.filter(m=>m.totals).length>=2;
 $("historyChartDetails").hidden=!compare;
 $("yearCalendarChart").innerHTML=compare?yearChartHtml(months):"";
 $("yearCalendarRows").innerHTML=yearMonthRowsHtml([...months].reverse(),openMonths);
 if(focusedMonth)[...$("yearCalendarRows").querySelectorAll("details")].find(d=>d.dataset.calendarMonth===focusedMonth)?.querySelector("summary")?.focus({preventScroll:true});
}
let selectedResultMonth="";
function renderHistory(){
 renderHistoryBalance(budgetData);
 const history=historyBreakdown(budgetData,globalHistory()),years=documentedYears(budgetData);
 const selectedYear=years.includes(historyYear)?historyYear:years[0];
 const picker=$("historyYear");
 picker.innerHTML=years.map(y=>'<option value="'+safe(y)+'">'+safe(y)+'</option>').join("");
 picker.hidden=!years.length;
 if(selectedYear)picker.value=selectedYear;
 const report=calendarYearData(budgetData,selectedYear);
 renderCalendarYear(report,!!budgetData);
 const from=report?.from,to=report?.to;
 const selected=history.filter(h=>h.bankBased&&!h.open&&h.from&&h.to&&h.from>=from&&h.to<=to),activeMonth=budgetData?.cycle?.currentMonth||current,closed=selected.filter(h=>h.bankBased?!h.open:h.month!==activeMonth),comparable=closed.filter(h=>Number.isFinite(h.net));
 $("historyBudgetPeriods").hidden=!selected.length;
 $("histAvg").textContent=comparable.length?money(Math.round(comparable.reduce((n,h)=>n+h.net,0)/comparable.length)):"—";$("histCount").textContent=closed.length;$("histAvgBasis").textContent=comparable.length===closed.length?"":comparable.length+" af "+closed.length+" perioder";
 const recent=selected.filter(h=>h.bankBased&&Number.isFinite(h.net)).slice().reverse();
 if(!recent.some(r=>r.month===selectedResultMonth))selectedResultMonth=recent.at(-1)?.month||"";
 const sum=selected[0]?.net??null,totalEl=$("histTotal");
 totalEl.textContent=sum===null?"—":money(sum);totalEl.className=sum<0?"negative":sum>0?"positive":"muted";
 $("chart").innerHTML=resultChartHtml(recent,comparable,selectedResultMonth);
 const ranked=comparable.slice().sort((a,b)=>b.net-a.net);
 $("resultExtremes").innerHTML=ranked.length?'<div><small>Højeste slutsaldo · '+safe(titleMonth(ranked[0].month))+'</small><strong class="'+(ranked[0].net<0?"negative":"positive")+'">'+money(ranked[0].net)+'</strong></div><div><small>Laveste slutsaldo · '+safe(titleMonth(ranked.at(-1).month))+'</small><strong class="'+(ranked.at(-1).net<0?"negative":"positive")+'">'+money(ranked.at(-1).net)+'</strong></div>':"";
 $("resultDetail").innerHTML=resultDetailHtml(recent.find(r=>r.month===selectedResultMonth));
 const metric=(label,amount,cls="",balance=false)=>'<div class="historymetric'+(balance?" history-balance":" history-secondary")+'"><small>'+label+'</small><strong class="money '+cls+'">'+(amount===null?"—":money(amount))+'</strong></div>';
 $("historyRows").innerHTML='<div class="sectionhead"><h2>Månedsoversigt</h2><button class="ghost ux-history-toggle" id="historyExpand" aria-expanded="'+($("historyRows").classList.contains("ux-history-expanded")?"true":"false")+'">'+($("historyRows").classList.contains("ux-history-expanded")?"Kompakt":"Vis alle beløb")+'</button></div><div class="historyrow header"><span>Måned</span><span>Indtægter</span><span>Udgifter</span><span>Opsparing</span><span>Forbrug</span><span>Periodens saldo</span><span></span></div>'+selected.map(h=>'<div class="historyrow"><div class="history-month"><strong>'+safe(titleMonth(h.month))+'</strong><div class="muted">'+(h.period?cycleLabel(h.period):h.month===activeMonth?"Aktuel":Number(h.pending)?h.pending+" ubekræftede":"")+(!h.spendingKnown?" · Forbrug mangler":!h.spendingComplete?" · Foreløbig":"")+(h.reconciliationDifference||h.closingBalance?.reconciliationDifference?" · Saldoafvigelse":"")+'</div></div>'+metric("Indtægter",h.hasLedger?cents(h.income):null,"positive")+metric("Udgifter",h.hasLedger?cents(h.expense):null,"negative")+metric("Opsparing",h.hasLedger?cents(h.savings??0):null,"saving")+metric("Forbrug",h.spendingKnown?cents(h.spending):null,"negative")+metric(historySaldoLabel(h),h.net,h.net<0?"negative":"positive",true)+'<button class="ghost icon" data-month="'+h.month+'" aria-label="Åbn '+safe(titleMonth(h.month))+'">›</button>'+'</div>').join("");
}
