/* Learn2Count grocery normalization and comparisons — no credentials. */
(function(root,factory){const v=factory();if(typeof module==="object"&&module.exports)module.exports=v;else root.L2CShopping=v})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const stores=[["fotex","føtex"],["lidl","Lidl"],["netto","Netto"],["365discount","365discount"],["rema1000","REMA 1000"]];
const norm=s=>String(s??"").toLowerCase().replace(/æ/g,"ae").replace(/ø/g,"oe").replace(/å/g,"aa").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
const storeKey=s=>{const n=norm(s).replace(/ /g,"");if(["fotex","foetex","foetexfood"].includes(n))return"fotex";if(n==="rema"||n==="rema1000")return"rema1000";if(n==="lidl")return"lidl";if(n==="netto")return"netto";if(["365discount","coop365discount","coop365","365"].includes(n))return"365discount";return null};
const storeName=s=>stores.find(x=>x[0]===s)?.[1]||s;
const catalogText=String.raw
`Mejeri & æg|Peanutbutter|peanutbutter|jordnoeddesmoer
Mejeri & æg|Smøreost|smoereost|philadelphia|buko|cream cheese
Mejeri & æg|Smør|smoerbar|kaergaarden|bakkedal|lurpak|smoer
Mejeri & æg|Margarine|margarine|becel|ama stege
Mejeri & æg|Hytteost|hytteost|cottage cheese
Mejeri & æg|Mozzarella|mozzarella|burrata
Mejeri & æg|Feta & salatost|feta|salatost
Mejeri & æg|Parmesan|parmesan|parmigiano|grana padano
Mejeri & æg|Cheddar|cheddar
Mejeri & æg|Brie & camembert|brie|camembert
Mejeri & æg|Blåskimmelost|blaaskimmel|danablu|gorgonzola
Mejeri & æg|Skæreost|skaereost|danbo|havarti|gouda|emmentaler|ost i skiver|klovborg|riberhus
Mejeri & æg|Revet ost|revet ost|pizzaost
Mejeri & æg|Ost|ost
Mejeri & æg|Skyr|skyr
Mejeri & æg|Yoghurt|yoghurt|yogurt|ymer
Mejeri & æg|Kærnemælk|kaernemaelk
Mejeri & æg|Kakaomælk|kakaomaelk|cocio|chokolademaelk
Mejeri & æg|Plantedrik|havredrik|sojadrik|mandeldrik|oatly
Mejeri & æg|Mælk|soedmaelk|letmaelk|minimaelk|skummetmaelk|maelk
Mejeri & æg|Piskefløde|piskefloede|floede 38|floede 36
Mejeri & æg|Madlavningsfløde|madlavningsfloede|cremefine|kaffefloede
Mejeri & æg|Crème fraîche|creme fraiche|cremefraiche
Mejeri & æg|Fløde|floede
Mejeri & æg|Æg|skrabeaeg|frilandsaeg|bur aeg|aeg
Mejeri & æg|Koldskål|koldskaal
Mejeri & æg|Risalamande|risalamande
Kød & fjerkræ|Kyllingepålæg|kyllingepaalaeg|kyllingebryst i skiver
Kød & fjerkræ|Kyllingepølse|kyllingepoelse
Kød & fjerkræ|Kyllingenuggets|kyllingenuggets|chicken nuggets
Kød & fjerkræ|Kyllingebryst|kyllingebryst|kyllingefilet|kyllinge bryst|brystfilet|chicken breast
Kød & fjerkræ|Kyllingelår|kyllingelaar|underlaar|overlaar|drumsticks
Kød & fjerkræ|Kyllingevinger|kyllingevinger|chicken wings
Kød & fjerkræ|Hakket kylling|hakket kylling|kyllingefars
Kød & fjerkræ|Hel kylling|hel kylling|grillkylling
Kød & fjerkræ|Kylling|kylling
Kød & fjerkræ|Hakket oksekød|hakket oksekoed|oksefars|hakket okse
Kød & fjerkræ|Oksebøf|okseboef|entrecote|ribeye|culotte|oksefilet|oksemoerbrad|striploin
Kød & fjerkræ|Oksekød i tern|oksekoed i tern|oksekoed i strimler|gullasch
Kød & fjerkræ|Oksekød|oksekoed
Kød & fjerkræ|Hakket svinekød|hakket svin|svinefars|hakket gris
Kød & fjerkræ|Hakket kalv & flæsk|hakket kalv|kalv og flaesk|kalv grise
Kød & fjerkræ|Svinemørbrad|svinemoerbrad|grisemoerbrad
Kød & fjerkræ|Schnitzel|skinkeschnitz|schnitzel
Kød & fjerkræ|Svinekoteletter|svinekotelet|nakkekotelet|koteletter
Kød & fjerkræ|Flæskesteg|flaeskesteg|ribbensteg|kamsteg
Kød & fjerkræ|Bacon|bacon
Kød & fjerkræ|Pølser|grillpoelse|wienerpoelse|medister|frankfurter|poelser|poelse
Kød & fjerkræ|Frikadeller|frikadeller
Kød & fjerkræ|Kalkun|kalkun
Kød & fjerkræ|And|andebryst|andesteg|andela ar|and
Kød & fjerkræ|Lam|lammekoed|lammekrone|lamme
Kød & fjerkræ|Svinekød|svinekoed|grisekod|grise koed|svine
Fisk|Fiskefrikadeller|fiskefrikadeller
Fisk|Laks|laks|lak sefilet
Fisk|Tun|tun i|tunfilet|tun
Fisk|Makrel|makrel
Fisk|Torsk|torsk
Fisk|Rejer|rejer
Fisk|Sild|sild
Fisk|Fisk|fiskefilet|fiskepinde|fisk
Frugt & grønt|Kartofler|kartofler|kartoffel
Frugt & grønt|Søde kartofler|soede kartofler|sweet potato
Frugt & grønt|Gulerødder|guleroedder|gulerod
Frugt & grønt|Agurk|agurk
Frugt & grønt|Cherrytomater|cherrytomat|cocktailtomat
Frugt & grønt|Tomater|tomater|tomat
Frugt & grønt|Spidskål|spidskaal
Frugt & grønt|Hvidkål|hvidkaal
Frugt & grønt|Rødkål|roedkaal
Frugt & grønt|Broccoli|broccoli
Frugt & grønt|Blomkål|blomkaal
Frugt & grønt|Salat|iceberg|romaine|hjertesalat|rucola|salatmix|feldsalat
Frugt & grønt|Spinat|spinat
Frugt & grønt|Forårsløg|foraarsloeg|springloeg
Frugt & grønt|Rødløg|roedloeg
Frugt & grønt|Hvidløg|hvidloeg
Frugt & grønt|Løg|loeg
Frugt & grønt|Porre|porre
Frugt & grønt|Peberfrugt|peberfrugt|snackpeber
Frugt & grønt|Squash|squash|zucchini
Frugt & grønt|Aubergine|aubergine
Frugt & grønt|Champignon|champignon|svampe
Frugt & grønt|Avocado|avocado
Frugt & grønt|Majs|majskolbe|majs
Frugt & grønt|Asparges|asparges
Frugt & grønt|Bønner|groenne boenner|haricots verts
Frugt & grønt|Ærter|aerter
Frugt & grønt|Selleri|selleri
Frugt & grønt|Rødbeder|roedbede
Frugt & grønt|Radiser|radise
Frugt & grønt|Æbler|aebler|aeble
Frugt & grønt|Pærer|paerer|paere
Frugt & grønt|Bananer|banan
Frugt & grønt|Appelsiner|appelsin
Frugt & grønt|Mandariner & klementiner|mandarin|klementin|clementin
Frugt & grønt|Citroner & lime|citron|lime
Frugt & grønt|Vindruer|vindrue|druer
Frugt & grønt|Jordbær|jordbaer
Frugt & grønt|Blåbær|blaabaer
Frugt & grønt|Hindbær|hindbaer
Frugt & grønt|Melon|vandmelon|honningmelon|melon
Frugt & grønt|Kiwi|kiwi
Frugt & grønt|Mango|mango
Frugt & grønt|Ananas|ananas
Frugt & grønt|Nektariner & ferskner|nektarin|fersken|ferskner
Frugt & grønt|Granatæble|granataeble
Frugt & grønt|Krydderurter|basilikum|persille|dild|koriander|purlog|purl oeg
Kolonial|Havregryn|havregryn
Kolonial|Müsli & granola|musli|muesli|granola
Kolonial|Morgenmadsprodukter|cornflakes|coco pops|cheerios|morgenmad
Kolonial|Pasta|pasta|spaghetti|penne|fusilli|farfalle|tagliatelle|makaroni
Kolonial|Lasagneplader|lasagneplader
Kolonial|Ris|basmatiris|jasminris|groedris|risottoris|ris
Kolonial|Nudler|nudler|noodles
Kolonial|Couscous & bulgur|couscous|bulgur
Kolonial|Mel|hvedemel|rugmel|speltmel|mel
Kolonial|Sukker|sukker|flormelis|farin
Kolonial|Salt|salt
Kolonial|Krydderier|krydderi|paprika|oregano|karry|peber|kanel|spidskommen
Kolonial|Olivenolie|olivenolie
Kolonial|Madolie|rapsolie|solsikkeolie|stegeolie|madolie
Kolonial|Eddike|eddike|balsamico
Kolonial|Ketchup|ketchup
Kolonial|Mayonnaise|mayonnaise|majon aese|miracle whip
Kolonial|Sennep|sennep
Kolonial|Remoulade|remoulade
Kolonial|Pesto|pesto
Kolonial|Sojasauce|sojasauce|soya sauce|soya
Kolonial|Tomatsauce|tomatsauce|pastasauce|passata
Kolonial|Tomatpuré|tomatpure|tomatkoncentrat
Kolonial|Hakkede tomater|hakkede tomater|flaaede tomater|d aasetomat
Kolonial|Bønner på dåse|kidneyboenner|sorte boenner|hvide boenner
Kolonial|Kikærter|kikaerter
Kolonial|Linser|linser
Kolonial|Kokosmælk|kokosmaelk
Kolonial|Bouillon & fond|bouillon|fond
Kolonial|Suppe|suppe
Kolonial|Sauce|sauce|sovs|bearnaise
Kolonial|Syltetøj|syltetoej|marmelade
Kolonial|Honning|honning
Kolonial|Chokoladepålæg|nutella|chokoladepaalaeg
Kolonial|Knækbrød|knaekbroed
Kolonial|Rasp|rasp
Kolonial|Bageartikler|bagepulver|vaniljesukker|gaer|natron|marcipan
Brød & pålæg|Rugbrød|rugbroed
Brød & pålæg|Toastbrød|toastbroed|toast
Brød & pålæg|Franskbrød|franskbroed|sandwichbroed
Brød & pålæg|Boller|boller|burgerbolle|brioche|rundstykke
Brød & pålæg|Bagels|bagel
Brød & pålæg|Tortilla|tortilla|wraps
Brød & pålæg|Pitabrød|pitabroed
Brød & pålæg|Baguette|baguette|flutes
Brød & pålæg|Brød|broed
Brød & pålæg|Leverpostej|leverpostej
Brød & pålæg|Spegepølse|spegepoelse|salami
Brød & pålæg|Skinke|skinke|hamburgerryg
Brød & pålæg|Roastbeef|roastbeef
Brød & pålæg|Rullepølse|rullepoelse
Brød & pålæg|Pålæg|paalaeg
Frost & færdigretter|Frossen pizza|pizza
Frost & færdigretter|Pommes frites|pommes|fritter|kartoffelbaade
Frost & færdigretter|Frosne grøntsager|frosne groentsager|groentsagsblanding|wokblanding
Frost & færdigretter|Frosne bær|frosne baer|baerblanding
Frost & færdigretter|Is|isvaffel|ispind|flodeis|floedeis|magnum|ben jerry|is
Frost & færdigretter|Lasagne|lasagne
Frost & færdigretter|Forårsruller|foraarsruller
Frost & færdigretter|Falafel|falafel
Frost & færdigretter|Vegetarisk fars|plantefars|vegansk fars|vegetarfars
Frost & færdigretter|Færdigretter|faerdigret|maaltidsret|mikroret
Drikkevarer|Cola Zero|pepsi max|coca cola zero|cola zero|cola light|freeway zero
Drikkevarer|Cola|coca cola|pepsi|cola
Drikkevarer|Sodavand|sodavand|fanta|sprite|mirinda|schweppes|7 up|squash
Drikkevarer|Energidrik|energidrik|red bull|monster|cult|battery
Drikkevarer|Juice|juice|appelsinjuice|aeblejuice
Drikkevarer|Saftevand|saft|saftevand
Drikkevarer|Danskvand|danskvand|mineralvand|kildevand
Drikkevarer|Kaffe|kaffe|merrild|gevalia|nescafe
Drikkevarer|Te|te|tea|lipton
Drikkevarer|Kakao|kakao
Slik & snacks|Chips|chips|pringles|tortilla chips
Slik & snacks|Popcorn|popcorn
Slik & snacks|Chokolade|chokolade|marabou|ritter sport|toblerone
Slik & snacks|Slik|slik|haribo|vingummi|lakrids|bolcher
Slik & snacks|Kiks|kiks|cookies|oreo
Slik & snacks|Kage|kage|muffin|brownie
Slik & snacks|Nødder|noedder|mandler|cashew|peanuts|peanut|pistacie
Slik & snacks|Proteinbarer|proteinbar|protein bar
Slik & snacks|Müslibarer|muslibar|mueslibar
Slik & snacks|Tørret frugt|rosin|dadler|toerret frugt
Husholdning|Toiletpapir|toiletpapir|toiletruller
Husholdning|Køkkenrulle|koekkenrulle
Husholdning|Servietter|servietter
Husholdning|Vaskemiddel|vaskemiddel|vaskepulver|vaskekapsler|ariel|omo
Husholdning|Skyllemiddel|skyllemiddel|comfort
Husholdning|Opvasketabs|opvasketabs|opvasketablet|finish|somat
Husholdning|Opvaskemiddel|opvaskemiddel|vel ultra
Husholdning|Rengøringsmiddel|rengoering|universalrens|ajax|cillit
Husholdning|Toiletrens|toiletrens|wc rens
Husholdning|Affaldsposer|affaldsposer|skraldeposer
Husholdning|Fryseposer|fryseposer
Husholdning|Bagepapir|bagepapir
Husholdning|Alufolie|alufolie|soelvpapir|stanniol
Husholdning|Husholdningsfilm|husholdningsfilm
Husholdning|Svampe & klude|rengoeringssvamp|opvaskesvamp|karklud
Personlig pleje|Tandpasta|tandpasta|colgate|sensodyne
Personlig pleje|Tandbørster|tandboerste
Personlig pleje|Shampoo|shampoo
Personlig pleje|Balsam|balsam|conditioner
Personlig pleje|Sæbe & bodywash|haandsaebe|bodywash|shower gel|saebe
Personlig pleje|Deodorant|deodorant|antiperspirant
Personlig pleje|Barbering|barberskum|barberblade|barbergel
Personlig pleje|Hygiejneprodukter|tampon|bind|trusseindlaeg
Personlig pleje|Bleer|bleer|pampers|libero
Personlig pleje|Vådservietter|vaadserviet
Kæledyr|Vådt kattefoder|vaadfoder kat|katte vaadfoder|kattemad vaad
Kæledyr|Tørt kattefoder|toerfoder kat|katte toerfoder
Kæledyr|Kattefoder|kattefoder|kattemad|whiskas|felix|kitekat|sheba
Kæledyr|Kattegrus|kattegrus|kattesand
Kæledyr|Kattegodbidder|kattegodbid|dreamies
Kæledyr|Hundefoder|hundefoder|hundemad|pedigree
Kæledyr|Hundegodbidder|hundegodbid
`;
const definitions=catalogText.trim().split("\n").map(line=>{const [category,label,...p]=line.split("|");return{category,label,id:norm(label).replace(/ /g,"-"),patterns:p.map(x=>new RegExp("(?:^| )"+x+"[a-z0-9]*(?: |$)"))}});
const byLabel=new Map(definitions.map(d=>[d.label,d]));
// Specific and processed items are resolved before broad ingredient matches.
const priority=["Peanutbutter","Smøreost","Kyllingepålæg","Kyllingepølse","Kyllingenuggets","Fiskefrikadeller","Makrel","Tun","Kakaomælk","Kokosmælk","Tomatsauce","Tomatpuré","Hakkede tomater","Suppe","Søde kartofler","Pommes frites","Frossen pizza","Frosne grøntsager","Frosne bær","Kage","Chokoladepålæg","Proteinbarer","Müslibarer","Skyllemiddel","Toiletrens","Svampe & klude","Kattegodbidder","Kattegrus","Vådt kattefoder","Tørt kattefoder","Cola Zero","Energidrik","Lasagneplader","Kaffe","Te"];
const ordered=[...priority.map(x=>byLabel.get(x)).filter(Boolean),...definitions.filter(d=>!priority.includes(d.label))];
const brands=["Lurpak","Kærgården","Bakkedal","Arla","Cheasy","Thise","Salling","Puck","Président","Philadelphia","Buko","Pepsi","Coca-Cola","Freeway","Haribo","Merrild","Gevalia","Nescafé","Barilla","Lambi","Lotus","Neutral","Whiskas","Felix","Sheba","Dreamies","Royal Canin","Kitekat"];
function classify(name,brand=""){
 const n=norm(name+" "+brand),plain=norm(name);
 // Reject unsafe generic matches for non-food and prepared dishes.
 if(/(?:^| )(?:tv|fjernsyn|smartphone|mobiltelefon|skaerm|stoevsuger|sweater|jakke|sko|legetoej|sofa|dyne|lampe|sengetoej)(?: |$)/.test(plain))return null;
 let d=ordered.find(g=>g.patterns.some(p=>p.test(n)));
 if(!d)return null;
 if(d.label==="Smør"&&/(?:smoerrebroed|smoerkage|smoercookie|smoercreme|smoerkiks)/.test(plain))return null;
 if(d.label==="Tomater"&&/(?:suppe|sauce|makrel|tun|ketchup|juice)/.test(plain))return null;
 if(d.label==="Hakket oksekød"&&/(?:suppe|sauce|lasagne|pizza|faerdigret)/.test(plain))return null;
 if(d.label==="Kyllingebryst"&&/(?:poelse|nugget|salat|paalaeg|i skiver|suppe)/.test(plain))return null;
 let variant=d.label;
 if(d.label==="Smør")variant=/kaergaarden|bakkedal|smoerbar|spreadable/.test(n)?"Smørbar":/usaltet|unsalted/.test(n)?"Usaltet smør":/plante|vegansk/.test(n)?"Plantebaseret":"Smør";
 if(d.label==="Kyllingebryst")variant=/frost|frossen|frosne/.test(n)?"Frost":/marineret|krydret|tilberedt|stegt/.test(n)?"Tilberedt/marineret":"Fersk";
 if(d.label==="Mælk")variant=/soedmaelk/.test(n)?"Sødmælk":/letmaelk/.test(n)?"Letmælk":/minimaelk/.test(n)?"Minimælk":/skummetmaelk/.test(n)?"Skummetmælk":"Mælk";
 if(/laktosefri/.test(n))variant+=" · laktosefri";
 if(/(?:^| )oeko(?:logisk)?(?: |$)/.test(n))variant+=" · øko";
 return{id:d.id,label:d.label,category:d.category,variant};
}
const num=v=>{if(v===null||v===undefined||v==="")return null;const n=Number(String(v).replace(",","."));return Number.isFinite(n)&&n>0?n:null};
const str=(v,max=240)=>typeof v==="string"?v.slice(0,max):"";
const unit=u=>{const n=norm(u).replace(/ /g,"");if(["g","gr","gram","kg","kilo"].includes(n))return"kg";if(["ml","cl","dl","l","liter"].includes(n))return"l";if(["stk","st","styk","stykke","stykker","pcs","ruller","poser","pk"].includes(n))return"stk";return null};
function pack(q,u){const n=num(q),k=unit(u),x=norm(u);if(!n||!k)return null;return{amount:n/(x==="g"||x==="gr"||x==="gram"||x==="ml"?1000:x==="cl"?100:x==="dl"?10:1),unit:k}}
function parsePack(text){const s=String(text||"").toLowerCase().trim();if(/\d+\s*[-–]\s*\d+/.test(s))return null;const m=s.match(/(?:^|[^0-9])(?:(\d+)\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*(kg|g|gr|ml|cl|dl|l|liter|stk\.?|ruller)(?:$|[^a-zæøå])/i);if(!m)return null;const p=pack(m[2],m[3]);if(!p)return null;p.amount*=Number(m[1]||1);return p}
const brandOf=(n,b)=>str(b,80)||brands.find(x=>norm(n).startsWith(norm(x)+" ")||norm(n)===norm(x))||"";
const conditional=n=>/(?:^| )(?:medlem(?:spris)?|klubpris|app pris|med app|plus pris|kun med|[2-9][0-9]? (?:stk )?for)(?: |$)/.test(norm(n));
function base({id,store,name,brand,price,p,unitPrice,unitKind,offer,start,end,seen,source,previous,regular,multi,condition,barcode,itemKey}){
 const g=classify(name,brand);if(!g||!store||!num(price)||!name)return null;
 const u=unitKind||p?.unit||null;
 let amount=p?.amount||null;
 if(amount&&u&&p.unit!==u)amount=null;
 const up=num(unitPrice)||(amount&&u?price/amount:null);
 // Reject incompatible claimed unit prices for a known pack; prefer arithmetic from known pack.
 const comparable=amount&&u?Math.round(price/amount*100)/100:up;
 return{id:str(id,180),store,name:str(name),brand:brandOf(name,brand),group:g.id,label:g.label,category:g.category,variant:g.variant,price:Math.round(price*100)/100,amount,unit:u,unitPrice:comparable?Math.round(comparable*100)/100:null,offer:!!offer,start:str(start,40),end:str(end,40),seen:str(seen,40),sources:[source],previous:num(previous),regular:num(regular),multi:multi||null,conditional:!!condition||conditional(name)||!!multi,barcode:str(barcode,30),itemKey:str(itemKey,240)};
}
function fromShelf(x,store){
 const name=str(x.rawName),price=num(x.price);
 if(!price||x.currency&&x.currency!=="DKK"||!x.id||!x.validTo||x.storeId)return null;
 const k=unit(x.unitPriceUnit),itemPart=String(x.itemKey||"").split("|").pop();
 let p=parsePack(itemPart)||parsePack(name);
 if(!p&&k==="l"&&num(x.volumeMl)&&!num(x.unitCount)||!p&&k==="l"&&num(x.volumeMl)&&Number(x.unitCount)===1)p=pack(x.volumeMl,"ml");
 // volumeMl is sometimes a gram value; never use it for kg or multi-packs.
 return base({id:"shelf:"+x.id,store,name,brand:"",price,p,unitPrice:num(x.unitPrice),unitKind:k,offer:x.priceKind!=="regular",start:x.validFrom,end:x.validTo,seen:x.ingestedAt,source:"ShelfAtlas",previous:x.previousPrice,regular:x.originalPrice,condition:conditional(name),itemKey:x.itemKey});
}
function fromPrej(x){
 if(!Array.isArray(x.prices)||!x.id)return[];
 return x.prices.map(y=>{
  const store=storeKey(y.chain_slug||y.chain_name),price=num(y.price);
  if(!store||!price)return null;
  const name=str(x.name),p=pack(y.quantity??x.quantity,y.unit??x.unit)||parsePack(y.quantity_label||x.quantity_label)||parsePack(name);
  const mb=y.multi_buy&&num(y.multi_buy.quantity)>1&&num(y.multi_buy.price)?{quantity:Number(y.multi_buy.quantity),price:Number(y.multi_buy.price)/100}:null;
  const barcode=Array.isArray(y.chain_gtins)&&y.chain_gtins.length===1?String(y.chain_gtins[0]):"";
  const tag=barcode||norm(name)+"-"+(p?.amount||"");
  return base({id:"prej:"+x.id+":"+store+":"+tag,store,name,brand:x.brand,price:price/100,p,unitPrice:num(y.unit_price)?Number(y.unit_price)/100:null,unitKind:p?.unit||unit(String(y.unit_price_label||"").split("/").pop()),offer:!!y.is_offer,start:y.offer_starts,end:y.offer_ends,seen:y.last_seen_date,source:"Prej",regular:num(y.regular_price)?Number(y.regular_price)/100:null,multi:mb,condition:conditional(name)||y.source==="flyer"&&!y.offer_ends,barcode});
 }).filter(Boolean);
}
function day(now=new Date()){return new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Copenhagen",year:"numeric",month:"2-digit",day:"2-digit"}).format(now)}
function active(r,now=new Date()){
 const d=day(now);
 if(r.start&&(r.start.length===10?r.start>d:Date.parse(r.start)>now.getTime()))return false;
 if(r.end&&(r.end.length===10?r.end<d:Date.parse(r.end)<=now.getTime()))return false;
 if(r.sources?.includes("Prej")&&!r.sources?.includes("ShelfAtlas")){
  if(!r.seen||r.seen.slice(0,10)<day(new Date(now.getTime()-2*86400000)))return false;
 }
 return true;
}
function identity(r){return norm(r.name).replace(/(?:^| )\d+(?: \d+)? (?:kg|g|gr|ml|cl|dl|l|liter|stk|ruller)(?: |$)/g," ").trim()}
function dedupe(rows,now=new Date()){
 const byId=new Map(),same=new Map(),out=[];
 for(const r of rows.filter(x=>x&&active(x,now))){
  if(byId.has(r.id))continue;byId.set(r.id,r);
  const key=r.amount&&r.unit?[r.store,r.group,r.variant,r.amount,r.unit,Math.round(r.price*100),r.conditional,JSON.stringify(r.multi),r.offer,identity(r)].join("|"):null;
  const prior=key?same.get(key):null;
  if(prior&&prior.sources.some(s=>!r.sources.includes(s))){prior.sources=[...new Set([...prior.sources,...r.sources])];prior.previous=prior.previous||r.previous;prior.regular=prior.regular||r.regular;continue}
  const copy={...r,sources:[...r.sources]};if(key&&!prior)same.set(key,copy);out.push(copy);
 }
 return out;
}
function matching(row,query){const q=norm(query);return !q||q.split(" ").every(word=>norm([row.name,row.brand,row.label,row.variant,row.category].join(" ")).includes(word))}
function basketMatch(item,r){
 if(!r.amount||!r.unit||r.conditional||!active(r)||r.group!==item.group||r.unit!==item.unit)return null;
 if(item.variant&&r.variant!==item.variant)return null;
 if(item.brand&&norm(r.brand)!==norm(item.brand))return null;
 const packs=Math.ceil((item.amount-1e-9)/r.amount);if(!Number.isFinite(packs)||packs<1||packs>100)return null;
 return{r,packs,cents:Math.round(r.price*100)*packs};
}
function baskets(list,rows){
 const needs=list.filter(i=>!i.checked),keys=stores.map(x=>x[0]);
 const get=(selected)=>{let cents=0,missing=[],items=[];for(const item of needs){const options=rows.filter(r=>selected.includes(r.store)).map(r=>basketMatch(item,r)).filter(Boolean).sort((a,b)=>a.cents-b.cents);if(!options.length)missing.push(item.label);else{cents+=options[0].cents;items.push({item,...options[0]})}}return{stores:selected,total:missing.length?null:cents,subtotal:cents,missing,items,count:needs.length-missing.length}};
 const single=keys.map(k=>get([k]));const pair=[];for(let i=0;i<keys.length;i++)for(let j=i+1;j<keys.length;j++)pair.push(get([keys[i],keys[j]]));
 const best=a=>a.filter(x=>x.total!==null).sort((x,y)=>x.total-y.total)[0]||null;
 return{single,bestSingle:needs.length?best(single):null,bestPair:needs.length?best(pair):null};
}
function prejIds(rows){
 return [...new Set((rows||[]).map(r=>String(r?.id||"").match(/^prej:(\d{1,16}):/)?.[1]).filter(Boolean))];
}
function parsePrejBatch(data){
 const arr=Array.isArray(data?.products)?data.products:Array.isArray(data?.data)?data.data:Array.isArray(data)?data:null;
 if(!arr||!arr.every(x=>x&&/^\d{1,16}$/.test(String(x.id))&&Array.isArray(x.prices)))return null;
 return arr;
}
return{stores,storeName,storeKey,norm,definitions,classify,pack,parsePack,fromShelf,fromPrej,active,dedupe,matching,baskets,day,prejIds,parsePrejBatch};
});
