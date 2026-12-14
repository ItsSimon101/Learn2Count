// Keep open and closed disclosures by stable identity during a same-scope refresh.
// DOM state only; no financial information is persisted here.
function uiDisclosureState(root){
 const states=new Map();
 for(const node of root.querySelectorAll("details[data-ui-key],details[data-ux-group],details[data-spend-fold]"))states.set(uiDisclosureKey(node),node.open);
 return states;
}
function uiDisclosureKey(node){
 const keys=[];
 for(let n=node;n&&n.tagName!=="SECTION";n=n.parentElement){
  const k=n.dataset?.uiKey??n.dataset?.uxGroup??n.dataset?.spendFold;
  if(k!==undefined)keys.unshift(k);
 }
 return JSON.stringify(keys);
}
function uiRestoreDisclosures(root,states){
 for(const node of root.querySelectorAll("details[data-ui-key],details[data-ux-group],details[data-spend-fold]")){
  const key=uiDisclosureKey(node);if(states.has(key))node.open=states.get(key);
 }
}
function uiEditing(root){
 const el=document.activeElement;
 return !!(el&&root?.contains(el)&&el.matches("input:not([type=checkbox]),select,textarea,[contenteditable=true]"));
}
function uiWarmKey(page){return page==="history"?"budget":page;}
function uiRefreshDue(have,marked,attempt,now,ttl,visible){
 if(attempt&&now-attempt<30000)return false;
 return !have||!marked||visible&&now-marked>=ttl;
}
