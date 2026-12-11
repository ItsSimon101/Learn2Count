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
// Product type wins over flavour, ingredient and brand. Match whole tokens, not arbitrary prefixes.
const extraText="Drikkevarer|Alkoholiske shots & likør\nDrikkevarer|Øl\nDrikkevarer|Vin\nDrikkevarer|Spiritus\nDrikkevarer|Sportsdrik\nDrikkevarer|Smoothie\nDrikkevarer|Ingefærshot\nDrikkevarer|Frugtdrik\nPersonlig pleje|Vitaminer & kosttilskud\nPersonlig pleje|Mundskyl\nPersonlig pleje|Lommetørklæder\nPersonlig pleje|Hudpleje\nPersonlig pleje|Hårpleje\nKæledyr|Vådt hundefoder\nKæledyr|Tørt hundefoder\nBrød & pålæg|Croissanter\nBrød & pålæg|Æbleskiver\nBrød & pålæg|Pizza- & tærtedej\nBrød & pålæg|Brødblanding\nBrød & pålæg|Kalkunpålæg\nBrød & pålæg|Pålægssalat\nBrød & pålæg|Baconpostej\nKolonial|Syltede grøntsager\nKolonial|Kød- & melboller\nKolonial|Karrysalat\nKolonial|Tomatketchup\nKolonial|Dåsegrønt\nFrost & færdigretter|Gryderetter\nFrost & færdigretter|Fiskefars\nFrost & færdigretter|Kødboller\nFrost & færdigretter|Frugtdesserter\nFrost & færdigretter|Vegetariske produkter\nSlik & snacks|Snackbarer\nHusholdning|Rengøringsservietter\nKød & fjerkræ|Kalvekød\nKød & fjerkræ|Kalkunbacon\nDrikkevarer|Protein- & mælkedrik\nDrikkevarer|Saft & koncentrat\nDrikkevarer|Cider & ready-to-drink\nDrikkevarer|Gløgg\nMejeri & æg|Proteindessert\nMejeri & æg|Kefir & A38\nMejeri & æg|Plantefløde\nMejeri & æg|Madlavningsjævner\nSlik & snacks|Pålægschokolade\nSlik & snacks|Chokoladeovertrukne snacks\nFisk|Sardiner\nFisk|Torskerogn\nFisk|Rødspætte\nFisk|Sej\nFisk|Ørred\nFisk|Ansjoser\nPersonlig pleje|Tandstikker\nPersonlig pleje|Makeup\nPersonlig pleje|Parfume\nPersonlig pleje|Graviditetstest\nHusholdning|Pletfjerner\nHusholdning|Demineraliseret vand\nHusholdning|Isfjerner\nKolonial|Oliven\nKolonial|Syltede agurker\nKolonial|Pizzatopping\nKolonial|Bagetilbehør\nKød & fjerkræ|Hakket okse & lam\nKød & fjerkræ|Hakket kalkun\nKød & fjerkræ|Nakkefilet\nKød & fjerkræ|Burgerbøffer\nKød & fjerkræ|Kalkunlår\nBrød & pålæg|Kødpølse\nBrød & pålæg|Paté\nBrød & pålæg|Skagensbrød & boller\nFrost & færdigretter|Færdige sandwiches\nFrost & færdigretter|Paneret ost\nFrost & færdigretter|Færdige kødretter\nFrost & færdigretter|Kartoffelrøsti\nFrost & færdigretter|Dessert\nKolonial|Dessertkirsebær\nKolonial|Babymad\nKolonial|Kartofler på glas\nFrost & færdigretter|Tilberedte kartofler\nFisk|Fiskepålæg\nDrikkevarer|Sportsdrikspulver\nKød & fjerkræ|Hakket okse & gris\nKød & fjerkræ|Hakket kød med grønt";
const definitions=(catalogText.trim()+"\n"+extraText).split("\n").map(line=>{const [category,label,...p]=line.split("|");return{category,label,id:norm(label).replace(/ /g,"-"),patterns:p.map(x=>new RegExp("(?:^| )"+x+(x.length>=5?"(?:er|ere|erne|en|et|ene|e|s)?":"")+"(?: |$)"))}});
const byLabel=new Map(definitions.map(d=>[d.label,d]));
const brands=["Lurpak","Kærgården","Bakkedal","Arla","Cheasy","Thise","Salling","Puck","Président","Philadelphia","Buko","Pepsi","Coca-Cola","Freeway","Haribo","Merrild","Gevalia","Nescafé","Barilla","Lambi","Lotus","Neutral","Whiskas","Felix","Sheba","Dreamies","Royal Canin","Kitekat"];
const excluded=n=>/(?:^| )(?:tv|fjernsyn|smartphone|mobiltelefon|skaerm|stoevsuger|sweater|jakke|sko|legetoej|sofa|dyne|lampe|sengetoej|underbukser|pyjamas|stroemper|haandklaede|lagner|grillrist|stegepande|batterier|lego|puslespil|julepynt|julelys|plantepotte|kaffemaskine|minikaffemaskine|toaster|fjernstyret|smartwatch|smart watch|tablet til boern|vaskemaskine|diskokugle|dukke|dukker|legesaet|byggesaet|stuntbil|drone|malebog|aktivitetsbog|malerkuffert|skiundertoej|autostol|bamse|kuffert|flyverdragt|sengesaet|pudebetraek|pyjamassaet|stroempebukser|broedkasse|bueskydningssaet|banesaet|leges a et)(?: |$)/.test(n)||/monster jam|(?:^| )(?:crelando|crivit|parkside|livergy|esmara|playtive|silvercrest|ernesto|livarno)(?: |$)|kaffemaskine|knapcellebatteri|skistroemper|termostoevle|tekstoevle|afska arne blomster|afsk aarne blomster|afska arne|afskaarne blomster|stylinghoved|entreprenoermaskiner|juleglas/.test(n);
// Ordered by the type of the finished product, not the ingredient it contains.
const typeRules=[
 ["Babymad",/semper.*(?:groed|mos)|goodies.*frugtmos|babymad|baby ?groed|frugtmos/],
 ["Alkoholiske shots & likør",/vodka.*energidrik|energidrik.*vodka/],
 ["Sportsdrikspulver",/energidrikpulver|(?:high5|nduranz).*pulver/],
 ["Sportsdrik",/(?:^| )(?:high5|nduranz)(?: |$)/],
 ["Fiskepålæg",/makrelkraes|makrel ?smoerbar/],
 ["Koldskål",/koldskaal/],
 ["Crème fraîche",/(?:^| )fraiche(?: |$)/],
 ["Kefir & A38",/syrnet maelk|tykmaelk/],
 ["Baconpostej",/bacon ?postej/],
 ["Pålægssalat",/kylling.*bacon.*salat|kylling.*salat/],
 ["Kyllingepålæg",/(?:den groenne slagter|dgs).*kylling/],
 ["Bouillon & fond",/fond du chef|bouillon|(?:^| )fond(?: |$)/],
 ["Nudler",/cupnudler|cup nudler/],
 ["Forårsruller",/spring rolls|foraarsruller/],
 ["Færdigretter",/dumplings|kebab af|doner kebab/],
 ["Hakket okse & gris",/(?:hakket|hk).*okse.*(?:gris|svin)/],
 ["Hakket kalv & flæsk",/(?:hakket|hk).*(?:gris|svin).*kalv/],
 ["Hakket kød med grønt",/(?:oksekoed|hakket).*groent/],
 ["Hakket oksekød",/(?:^| )hk oksekoed/],
 ["Kartofler på glas",/kartofler i glas/],
 ["Tilberedte kartofler",/brunede kartofler|peka kartofler.*krydder/],
 ["Protein- & mælkedrik",/protein ?(?:drik|milkshake|shake)|milkshake|proteindrik/],
 ["Proteindessert",/protein ?(?:pudding|budding|dessert)/],
 ["Kefir & A38",/kefir|(?:^| )a38(?: |$)/],
 ["Plantefløde",/alpro.*(?:piskbar|madlavning)|soya piskbar|plantefloede/],
 ["Madlavningsjævner",/madlavningsjaevner/],
 ["Madlavningsfløde",/ama madlavning|madfloede|double cream/],
 ["Pålægschokolade",/paalaegschokolade/],
 ["Müsli & granola",/cruesli|granola|(?:^| )(?:musli|muesli)(?: |$)(?!.*bar)/],
 ["Chokoladeovertrukne snacks",/noedder med chokolade|mandler med chokolade/],
 ["Kage",/champagne moussekage|cheesecake|macaron|marcipanbroed|pebernoedder|snoefler|dessert pandekager/],
 ["Skagensbrød & boller",/skagensbroed|skagenslapper/],
 ["Baguette",/baguette|flutes/],
 ["Boller",/surdejsboller|foedselsdagsboller|brunchboller/],
 ["Baconpostej",/julepostej.*bacon|bacon.*julepostej/],
 ["Leverpostej",/julepostej/],
 ["Kødpølse",/koedpoelse/],
 ["Pålægssalat",/hoense ?salat/],
 ["Paté",/pate tapas|antipasti|platte med paalaeg/],
 ["Kalkunlår",/kalkun.*(?:underlaar|overlaar|laar)/],
 ["Kyllingepålæg",/paalaegsslagteren.*kyllingebryst/],
 ["Hakket okse & lam",/hakket okse.*lam/],
 ["Hakket kalv & flæsk",/hakket (?:grise|svine).*kalv|hakket kalv.*(?:gris|svin)/],
 ["Hakket kalkun",/hakket kalkun|kalkunhakkeboef/],
 ["Hakket svinekød",/hk grise|hk svine/],
 ["Nakkefilet",/nakkefilet/],
 ["Burgerbøffer",/burgerboef|hakkeboef|burger boost/],
 ["Færdige kødretter",/stegt hel and med|glaseret skinke med|cordon bleu af kalkun|br aendende kaerlighed|braendende kaerlighed|gyros strimler/],
 ["Færdige sandwiches",/cafe ?sandwich|chef select hamburger/],
 ["Paneret ost",/mozzarella ?sticks|chili cheese nuggets|gouda ringe/],
 ["Kartoffelrøsti",/kartoffelroesti/],
 ["Fisk",/indbagt laks/],
 ["Sardiner",/sardin/],
 ["Torskerogn",/torskerogn/],
 ["Rødspætte",/roedspaette/],
 ["Sej",/moerksej|sejfilet/],
 ["Ørred",/oerred/],
 ["Ansjoser",/ansjos/],
 ["Laks",/laksefilet|lakseportion/],
 ["And",/andelaar|andebryst|andebryststeg|pekingand|confit de canard/],
 ["Frosne grøntsager",/freshona.*(?:groentsag|wokmix|broccoli|blomkaal)/],
 ["Dessertkirsebær",/dessert kirsebaer|amarena fabbri/],
 ["Syltede agurker",/agurkesalat|asier i strimler/],
 ["Syltede grøntsager",/herregaardsroedkaal|roedkaal med frugtsaft/],
 ["Oliven",/groenne oliven|sorte oliven/],
 ["Olivenolie",/jomfruolivenolie/],
 ["Pizzatopping",/pizzatopping/],
 ["Bagetilbehør",/vanilje ekstrakt|konditorfarve|sprinkles|husblas|dr oetker aroma/],
 ["Saft & koncentrat",/fun light|ribena|opblanding/],
 ["Sodavand",/faxe kondi|indian tonic|harboe hindbaer/],
 ["Danskvand",/blue keld/],
 ["Gløgg",/gloegg/],
 ["Cider & ready-to-drink",/breezer|somersby|(?:^| )cider(?: |$)/],
 ["Alkoholiske shots & likør",/fernet branca|branca menta|gammel dansk|1 enkelt bitter|smaa fugle/],
 ["Øl",/julebryg|brewmasters|grimbergen|(?:^| )peroni(?: |$)|noerrebro bryghus/],
 ["Vitaminer & kosttilskud",/kreatin|creatine/],
 ["Tørt hundefoder",/frolic.*toerfoder/],
 ["Hundegodbidder",/vitakraft.*beef stick/],
 ["Tandstikker",/tandstik/],
 ["Makeup",/rimmel|foundation|fondation|lipliner|mascara|makeup|make up|lipstick|oejenskygge/],
 ["Parfume",/eau de parfum|eau de toilette|(?:^| )(?:edp|edt)(?: |$)/],
 ["Deodorant",/anti perspirant|antiperspirant|deo roll on/],
 ["Graviditetstest",/graviditetstest/],
 ["Pletfjerner",/plet fjerner|pletfjerner/],
 ["Demineraliseret vand",/demineraliseret vand/],
 ["Isfjerner",/isfjerner/],
 ["Opvasketabs",/opvaske kapsler|opvaskekapsler/],
 ["Alufolie",/aluminiumsfolie/],
 ["Hårpleje",/hairmousse|hairspray/],
 ["Dessert",/choko mousse|chokolademousse|frugt ?salat/],
 ["Kattegodbidder",/katte ?godbid|dreamies|cat treats/],
 ["Hundegodbidder",/hunde ?godbid|dog treats|pedigree.*godbid|dentastix/],
 ["Vådt kattefoder",/(?:sheba|felix|whiskas|kitekat|katte|cat).*(?:vaadfoder|wet food|i sauce|i gele)|vaadfoder.*(?:kat|sheba|felix|whiskas)/],
 ["Tørt kattefoder",/(?:katte|cat).*(?:toerfoder|dry food)|toerfoder.*kat/],
 ["Vådt hundefoder",/(?:hunde|dog).*(?:vaadfoder|wet food)|vaadfoder.*hund/],
 ["Tørt hundefoder",/(?:hunde|dog).*(?:toerfoder|dry food)|toerfoder.*hund/],
 ["Kattegrus",/katte ?grus|katte ?sand/],
 ["Kattefoder",/katte ?foder|katte ?mad|cat food|(?:^| )(?:sheba|whiskas|felix|kitekat)(?: |$)/],
 ["Hundefoder",/hunde ?foder|hunde ?mad|dog food|(?:^| )pedigree(?: |$)/],
 ["Vitaminer & kosttilskud",/multivitamin|kosttilskud|vitaminpille|vitamin tablet|fiskeolie|magnesium|livol|vitamin gummy/],
 ["Alkoholiske shots & likør",/raastoff|smaa sure|ga jol shots|ga jol shot|kaffelikoer|likoer|kahlua|baileys|(?:^| )shot(?:s)?(?: |$).*(?:%|vodka|alkohol)|(?:vodka|alkohol).*shot/],
 ["Ingefærshot",/ingefaer.*shot|shot.*ingefaer/],
 ["Sportsdrik",/elektrolytdrik|sportsdrik|powerade|gatorade|nocco/],
 ["Smoothie",/smoothie/],
 ["Energidrik",/energidrik|energy drink|red bull|(?:^| )(?:monster|cult|battery|booster|state energy)(?: |$)/],
 ["Juice",/juice|appelsinmost|aeblemost|frugtmost/],
 ["Frugtdrik",/frugtdrik|frugt drink|frugtsa f t/],
 ["Sodavand",/tuborg squash|(?:^| )(?:fanta|sprite|mirinda|schweppes|7 up|sodavand)(?: |$)/],
 ["Cola Zero",/pepsi max|coca cola zero|cola zero|cola light|freeway zero/],
 ["Cola",/coca cola|(?:^| )(?:pepsi|cola)(?: |$)/],
 ["Øl",/pilsner|lager oel|(?:^| )(?:oel|juleoel|hvedeoel|ipa)(?: |$)|carlsberg|tuborg|heineken|hoegaarden/],
 ["Vin",/roedvin|hvidvin|rosevin|prosecco|champagne|mousserende vin|(?:^| )vin(?: |$)/],
 ["Spiritus",/vodka|whisky|whiskey|(?:^| )gin(?: |$)|(?:^| )rom(?: |$)|tequila|cognac|akvavit|snaps/],
 ["Kakaomælk",/kakaomaelk|chokolademaelk|cocio/],
 ["Kokosmælk",/kokosmaelk/],
 ["Plantedrik",/havredrik|sojadrik|mandeldrik|risdrik|plantedrik/],
 ["Is",/(?:^| )is(?: |$)|isbaeger|(?:floede|maelk|vanilje|chokolade|sorbet)is|isvaffel|ispind|islagkage|magnum|ben jerry|creamy cookie dough/],
 ["Proteinbarer",/protein ?bar|barebells.*bar|barbells.*bar/],
 ["Müslibarer",/musli ?bar|muesli ?bar|granola ?bar/],
 ["Snackbarer",/snack ?bar|frugt ?bar/],
 ["Chokoladepålæg",/nutella|chokoladepaalaeg/],
 ["Chokolade",/maelk e?chokolade|maelkechokolade|chokolade|marabou|ritter sport|toblerone/],
 ["Chips",/chips|pringles/],
 ["Æbleskiver",/aebleskiver/],
 ["Croissanter",/croissant/],
 ["Kage",/kanel ?snegl|kanelsnegl|(?:^| )kage(?:r|n)?(?: |$)|droemmekage|kransekage|smaakager|morgenkage|muffin|brownie|mazarin|wienerbroed|donut/],
 ["Kiks",/kiks|cookies|oreo/],
 ["Pizza- & tærtedej",/pizza ?bund|pizza ?dej|taerte ?dej|butterdej/],
 ["Brødblanding",/broed.*melblanding|melblanding.*broed|bageblanding/],
 ["Boller",/burger ?bolle|rugbroedsbolle|rundstykke|protein ?bolle|(?:^| )boller(?: |$)/],
 ["Brød",/guleroedsbroed|soedmaelksbroed|hvidloegsbroed|naanbroed|surdejsbroed/],
 ["Kød- & melboller",/koed og melboller|koedboller og melboller|melboller/],
 ["Suppe",/suppe(?: |$)|oksekoedssuppe|tomatsuppe|kyllingesuppe|groentsagssuppe/],
 ["Kattefoder",/kattefoder/],
 ["Kalkunbacon",/kalkun ?bacon/],
 ["Kalkunpålæg",/kalkun.*(?:spegepoelse|paalaeg|i skiver)|kalkunspegepoelse/],
 ["Kyllingepålæg",/kyllinge.*(?:paalaeg|i skiver)|kyllingebryst i skiver/],
 ["Kyllingepølse",/kyllinge ?poelse/],
 ["Kyllingenuggets",/kyllinge ?nugget|chicken nuggets/],
 ["Baconpostej",/baconpostej/],
 ["Leverpostej",/leverpostej/],
 ["Pålægssalat",/(?:tun|makrel|kylling|aeg|reje|skinke|italienske?) ?salat/],
 ["Makrel",/makrel(?:filet|stykker| i tomat| i olie| i sauce|$| )/],
 ["Tun",/(?:^| )(?:tun|tunfilet|tunfisk|tunboef)(?: |$)/],
 ["Karrysalat",/karry ?salat/],
 ["Sild",/sild(?: |$)|sildebid/],
 ["Fiskefars",/(?:lakse|torske|fiske).*(?:fars)|(?:fars).*(?:laks|torsk|fisk)/],
 ["Gryderetter",/paprikagryde|gryderet|millionboef|boller i karry|sammenkogt|kalvesticks/],
 ["Lasagneplader",/lasagne ?plader/],
 ["Lasagne",/lasagnette|lasagne/],
 ["Frossen pizza",/pizza(?: |$)/],
 ["Tomatsauce",/tomatsauce|pastasauce|passata/],
 ["Tomatpuré",/tomatpure|tomatkoncentrat/],
 ["Hakkede tomater",/hakkede tomater|flaaede tomater|daasetomat/],
 ["Syltede grøntsager",/syltede? (?:roedkaal|roedbeder|agurk|loeg)|aspargessnitter|syltede agurker/],
 ["Frosne grøntsager",/frosne groentsager|groentsagsblanding|wokblanding/],
 ["Frosne bær",/frosne baer|baerblanding/],
 ["Pesto",/pesto/],
 ["Ketchup",/ketchup/],
 ["Mayonnaise",/mayonnaise|mayonaise|mayo(?: |$)/],
 ["Sauce",/bearnaise|sauce|sovs/],
 ["Krydderier",/krydderiblanding|krydderi(?: |$)/],
 ["Lommetørklæder",/lommeletter|lommetoerklaede|kleenex/],
 ["Mundskyl",/mundskyl|mundvand|colgate plax|listerine/],
 ["Rengøringsservietter",/rengoeringsserviet/],
 ["Shampoo",/shampoo/],
 ["Balsam",/(?:^| )balsam(?: |$)|conditioner/],
 ["Hårpleje",/haarkur|haarspray|haargel|haarmaske|haarlak/],
 ["Hudpleje",/ansigtscreme|bodylotion|haandcreme|solcreme|ansigtsmaske/],
 ["Vegetarisk fars",/plantefars|vegansk fars|vegetarfars/],
 ["Vegetariske produkter",/planteboef|vegansk boef|veggie burger|vegetarisk schnitzel|plantebaseret nuggets/],
 ["Hakket oksekød",/hakket okse(?:koed)?|oksefars/],
 ["Hakket kalv & flæsk",/hakket kalv.*flaesk|kalv og flaesk|kalv grise/],
 ["Hakket svinekød",/hakket (?:svin|gris)|svinefars|grisefars/],
 ["Schnitzel",/schnitz/],
 ["Kalvekød",/kalve ?culotte|kalvekoed|kalvesteg/],
 ["Kyllingebryst",/kyllinge ?bryst|kyllinge ?filet|chicken breast/],
 ["Kyllingelår",/kyllingelaar|underlaar|overlaar|drumsticks/],
 ["Kyllingevinger",/kyllingevinger/],
 ["Pølser",/poelser|(?:^| )poelse(?: |$)|medister|frankfurter/],
 ["Spegepølse",/spegepoelse|salami/],
 ["Svinemørbrad",/(?:svine|grise)moerbrad/],
 ["Rugbrød",/rugbroed/],
 ["Kærnemælk",/kaernemaelk/],
 ["Skyr",/skyr/],
 ["Yoghurt",/yoghurt|yogurt|ymer/],
 ["Smøreost",/smoereost|friskost|philadelphia|buko|cream cheese/],
 ["Revet ost",/revet (?:ost|mozzarella)|pizzaost/],
 ["Mozzarella",/mozzarella|burrata/],
 ["Revet ost",/revet ost|pizzaost/],
 ["Skæreost",/klovborg|riberhus|danbo|havarti|gouda|emmentaler|ost i skiver|skiveost/],
 ["Smør",/kaergaarden|bakkedal|smoerbar|lurpak|(?:^| )smoer(?: |$)/],
 ["Mælk",/(?:^| )(?:soedmaelk|letmaelk|minimaelk|skummetmaelk|maelk)(?: |$)/],
 ["Madlavningsfløde",/cremefine|madlavningsfloede|kaffefloede/],
 ["Piskefløde",/piskefloede|floede (?:36|38)/],
 ["Kaffe",/kaffe|kaffekaps|merrild|gevalia|nescafe|l or lungo|lavazza|karat|bellarom|bki extra|gold crema|gold refill/],
 ["Te",/(?:^| )(?:te|tea|lipton)(?: |$)|teposer|urte te|urtete|frugtte/],
 ["Æg",/(?:^| )(?:aeg|skrabeaeg|frilandsaeg|bur aeg)(?: |$)/],
 ["Peanutbutter",/peanutbutter|peanut butter|jordnoeddesmoer/],
 ["Toiletpapir",/toiletpapir|toiletruller/],
 ["Køkkenrulle",/koekkenrulle/],
 ["Tandpasta",/tandpasta/],
 ["Tandbørster",/tandboerste/],
 ["Opvasketabs",/opvasketabs|opvasketablet/],
 ["Vaskemiddel",/vaskemiddel|vaskepulver|vaskekapsler/],
 ["Rengøringsmiddel",/rengoering|universalrens/]
];
// Metadata is supporting evidence, not a license to match an ingredient as a product.
const freshGroups=new Set(["Æbler","Pærer","Bananer","Appelsiner","Mandariner & klementiner","Citroner & lime","Vindruer","Jordbær","Blåbær","Hindbær","Melon","Kiwi","Mango","Ananas","Nektariner & ferskner","Granatæble","Kartofler","Søde kartofler","Gulerødder","Agurk","Cherrytomater","Tomater","Spidskål","Hvidkål","Rødkål","Broccoli","Blomkål","Salat","Spinat","Forårsløg","Rødløg","Hvidløg","Løg","Porre","Peberfrugt","Squash","Aubergine","Champignon","Avocado","Majs","Asparges","Bønner","Ærter","Selleri","Rødbeder","Radiser","Krydderurter"]);
const processed=/(?:juice|smoothie|shot|drik|suppe|sauce|sovs|pure|marmelade|syltet|chokolade|yoghurt|skyr|isvaffel|snack ?bar|protein ?bar|vitamin|godbid|foder|smag|likoer|kage|kiks|slik|broed|pesto|syltetoej|faerdigret|salat med|topping|dressing|(?:^| )te(?: |$))/;
function classify(name,brand="",providerCategory=""){
 const plain=norm(name),n=plain,meta=norm(providerCategory);
 if(!plain||excluded(plain)||/laegge ?kartofler/.test(plain))return null;
 let d=null;
 // Resolve specific compounds before general type rules.
 if(/peanutbutter|peanut butter|jordnoeddesmoer/.test(n))d=byLabel.get("Peanutbutter");
 else if(/spegepoelse|salami/.test(n)&&!/kalkun|kylling/.test(n))d=byLabel.get("Spegepølse");
 else if(/(?:frosne|frossen|frost).*(?:jordbaer|hindbaer|blaabaer|baer)/.test(n))d=byLabel.get("Frosne bær");
 else if(/(?:frosne|frossen|frost).*(?:broccoli|aerter|spinat|groentsag)/.test(n))d=byLabel.get("Frosne grøntsager");
 else for(const [label,re] of typeRules){if(re.test(n)){d=byLabel.get(label);break}}
 if(!d){
  const found=definitions.filter(g=>g.patterns.some(p=>p.test(n)));
  // More than one plausible unrelated type is not a safe automatic match.
  if(found.length===1)d=found[0];
  else if(found.length>1){
   const ranked=found.map(g=>({g,n:Math.max(...g.patterns.map(p=>{const m=n.match(p);return m?m[0].trim().length:0}))})).sort((a,b)=>b.n-a.n);
   if(ranked[0].n>ranked[1].n+2)d=ranked[0].g;
  }
 }
 if(!d){
  // The provider's structured leaf category is useful when the name is just a brand or flavour.
  const leaf=norm(String(providerCategory||"").split("/").pop());
  const leafMap={"vin":"Vin","oel":"Øl","hvidtoel":"Øl","spiritus likoer":"Spiritus","cider ready to drink":"Cider & ready-to-drink","sodavand":"Sodavand","vand danskvand":"Danskvand","saft":"Saft & koncentrat","juice smoothies":"Juice","slik":"Slik","chokolade":"Chokolade","cornflakes":"Morgenmadsprodukter","tyggegummi pastiller":"Slik","kager":"Kage","yoghurt":"Yoghurt","blaa ost":"Blåskimmelost","frisk gaer":"Bageartikler","roedkaal":"Syltede grøntsager","andelaar":"And","hel and":"And","chorizo":"Spegepølse"};
  if(leafMap[leaf])d=byLabel.get(leafMap[leaf]);
 }
 if(!d)return null;
 // Brand-only matches can be dangerously broad (e.g. Rimmel's "Finish", Colgate dental tools).
 if(d.label==="Opvasketabs"&&!/opvask|(?:^| )finish(?: |$)|(?:^| )somat(?: |$)/.test(n))return null;
 if(d.label==="Tandpasta"&&/tandstik|tandtraad|mundskyl/.test(n))return null;
 if(d.label==="Toastbrød"&&/toaster/.test(n))return null;
 if(d.label==="Krydderier"&&/chips|salat|gryde|sovs|sauce/.test(n))return null;
 if(d.label==="Salt"&&!/(?:^| )(?:salt|havsalt|flagesalt)(?: |$)/.test(n))return null;
 if(freshGroups.has(d.label)&&(/makrel|tunfilet|tunfisk|silde|kylling|kattefoder|hundefoder/.test(n)||processed.test(n)||/(drikkevarer|alkohol|kosttilskud|kaeledyr|personlig pleje|slik|konserves|frost)/.test(meta)))return null;
 if(d.label==="Smør"&&/(?:smoerrebroed|smoerkage|smoercookie|smoercreme|smoerkiks)/.test(n))return null;
 let variant=d.label;
 if(d.label==="Smør")variant=/plante|vegansk/.test(n)?"Plantebaseret":/kaergaarden|bakkedal|smoerbar|spreadable/.test(n)?"Smørbar":/usaltet|unsalted/.test(n)?"Usaltet smør":"Smør";
 if(d.label==="Kyllingebryst")variant=/frost|frossen|frosne/.test(n)?"Frost":/marineret|krydret|tilberedt|stegt/.test(n)?"Tilberedt/marineret":"Fersk";
 if(d.label==="Mælk")variant=/soedmaelk/.test(n)?"Sødmælk":/letmaelk/.test(n)?"Letmælk":/minimaelk/.test(n)?"Minimælk":/skummetmaelk/.test(n)?"Skummetmælk":"Mælk";
 if(d.label==="Skyr"||d.label==="Yoghurt")variant=/naturel|natural/.test(n)?"Naturel":/vanilje/.test(n)?"Vanilje":/jordbaer/.test(n)?"Jordbær":/hindbaer/.test(n)?"Hindbær":/blaabaer/.test(n)?"Blåbær":d.label;
 if(d.label==="Bacon"&&/tern/.test(n))variant="Bacon i tern";
 if(d.category==="Kød & fjerkræ"){
  const raw=String(name).toLowerCase(),fat=raw.match(/(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?\s*%/);
  if(/^Hakket/.test(d.label)&&fat&&Number(fat[1])<=35&&(!fat[2]||Number(fat[2])<=35))variant+=" · "+fat[1]+(fat[2]?"–"+fat[2]:"")+"% fedt";
  if(d.label!=="Kyllingebryst"){
   if(/frost|frossen|frosne/.test(n))variant+=" · Frost";
   else if(/marineret|krydret|tilberedt|stegt|paneret/.test(n))variant+=" · Tilberedt/marineret";
  }
 }
 if(["Energidrik","Sodavand","Cola","Cola Zero"].includes(d.label)){
  const sugar=/sukkerfri|uden sukker|no sugar|zero|pepsi max|faxe kondi free|ultra(?: |$)|(?:^| )free(?: |$)|0 kalorier/.test(n);
  variant=d.label==="Cola Zero"||sugar?"Sukkerfri":/original|classic|regular/.test(n)?"Original":"Ikke angivet";
 }
 if(d.label==="Laks")variant=/roeg|gravad/.test(n)?"Røget/gravad":/frost|frossen/.test(n)?"Frost":"Fersk";
 if(freshGroups.has(d.label)&&/(?:^| )freshona(?: |$)|frossen|frosne|frost/.test(n))variant="Frost";
 if(/(?:^| )eller(?: |$)|flere varianter|udvalgte varianter/.test(n))variant+=" · Flere varianter";
 if(d.label==="Æg")variant=/frilands/.test(n)?"Friland":/skrabe/.test(n)?"Skrabeæg":"Æg";
 if(/laktosefri/.test(n))variant+=" · laktosefri";
 if(/(?:^| )(?:oeko(?:logisk)?|organic)(?: |$)/.test(n))variant+=" · øko";
 return{id:d.id,label:d.label,category:d.category,variant};
}
function mixedOffer(name){
 const n=norm(name);
 return /(?:^| )eller(?: |$)|flere varianter|udvalgte varianter|(?:^| )vaelg mellem(?: |$)|\d+ \d+ (?:g|kg|ml|l|stk)(?: |$)/.test(n);
}
function unclassified(name,metadata=""){
 const n=norm(name);if(!n||excluded(n))return null;
 // Each uncertain product stands alone; never make unrelated items interchangeable.
 return{id:"unknown:"+n.slice(0,120),label:String(name).trim().slice(0,120),category:"Ikke kategoriseret",variant:"",classified:false};
}
function recategorize(r){
 if(excluded(norm(r.name)))return null;
 let g=classify(r.name,r.brand,r.providerCategory)||unclassified(r.name,r.providerCategory);
 // Explicit mixed assortments should not make a single type look cheaper.
 const n=norm(r.name),parts=n.split(/(?:^| )eller(?: |$)/).filter(Boolean);
 if(parts.length>1){
  const types=parts.map(p=>classify(p)?.id||null);
  if(!types[0]||types.some(t=>t!==types[0])){
   g={id:"mixed:"+n.slice(0,120),label:String(r.name).trim().slice(0,120),category:"Blandede tilbud",variant:"Flere varetyper / valgmuligheder",classified:false};
  }
 }
 return g?{...r,group:g.id,label:g.label,category:g.category,variant:g.variant,classified:g.classified!==false,conditional:!!r.conditional||mixedOffer(r.name)}:null;
}
const num=v=>{if(v===null||v===undefined||v==="")return null;const n=Number(String(v).replace(",","."));return Number.isFinite(n)&&n>0?n:null};
const str=(v,max=240)=>typeof v==="string"?v.slice(0,max):"";
const unit=u=>{const n=norm(u).replace(/ /g,"");if(["g","gr","gram","kg","kilo"].includes(n))return"kg";if(["ml","cl","dl","l","liter"].includes(n))return"l";if(["stk","st","styk","stykke","stykker","pcs","ruller","poser","pk"].includes(n))return"stk";return null};
function pack(q,u){const n=num(q),k=unit(u),x=norm(u);if(!n||!k)return null;return{amount:n/(x==="g"||x==="gr"||x==="gram"||x==="ml"?1000:x==="cl"?100:x==="dl"?10:1),unit:k}}
function parsePack(text){const s=String(text||"").toLowerCase().trim();if(/\d+\s*[-–]\s*\d+/.test(s))return null;const m=s.match(/(?:^|[^0-9])(?:(\d+)\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*(kg|g|gr|ml|cl|dl|l|liter|stk\.?|ruller)(?:$|[^a-zæøå])/i);if(!m)return null;const p=pack(m[2],m[3]);if(!p)return null;p.amount*=Number(m[1]||1);return p}
const brandOf=(n,b)=>str(b,80)||brands.find(x=>norm(n).startsWith(norm(x)+" ")||norm(n)===norm(x))||"";
const conditional=n=>/(?:^| )(?:medlem(?:spris)?|klubpris|app pris|med app|plus pris|kun med|[2-9][0-9]? (?:stk )?for)(?: |$)/.test(norm(n));
function base({id,store,name,brand,price,p,unitPrice,unitKind,offer,start,end,seen,source,previous,regular,multi,condition,barcode,itemKey,providerCategory}){
 const g=classify(name,brand,providerCategory)||unclassified(name,providerCategory);if(!g||!store||!num(price)||!name)return null;
 const u=unitKind||p?.unit||null;
 let amount=p?.amount||null;
 if(amount&&u&&p.unit!==u)amount=null;
 const up=num(unitPrice)||(amount&&u?price/amount:null);
 // Reject incompatible claimed unit prices for a known pack; prefer arithmetic from known pack.
 const comparable=amount&&u?Math.round(price/amount*100)/100:up;
 return{id:str(id,180),store,name:str(name),brand:brandOf(name,brand),group:g.id,label:g.label,category:g.category,variant:g.variant,classified:g.classified!==false,providerCategory:str(providerCategory,300),price:Math.round(price*100)/100,amount,unit:u,unitPrice:comparable?Math.round(comparable*100)/100:null,offer:!!offer,start:str(start,40),end:str(end,40),seen:str(seen,40),sources:[source],previous:num(previous),regular:num(regular),multi:multi||null,conditional:!!condition||conditional(name)||!!multi||mixedOffer(name),barcode:str(barcode,30),itemKey:str(itemKey,240)};
}
function fromShelf(x,store){
 const name=str(x.rawName),price=num(x.price);
 if(!price||x.currency&&x.currency!=="DKK"||!x.id||!x.validTo||x.storeId)return null;
 const k=unit(x.unitPriceUnit),itemPart=String(x.itemKey||"").split("|").pop();
 let p=parsePack(itemPart)||parsePack(name);
 if(!p&&k==="l"&&num(x.volumeMl)&&!num(x.unitCount)||!p&&k==="l"&&num(x.volumeMl)&&Number(x.unitCount)===1)p=pack(x.volumeMl,"ml");
 // volumeMl is sometimes a gram value; never use it for kg or multi-packs.
 const r=base({id:"shelf:"+x.id,store,name,brand:"",price,p,unitPrice:num(x.unitPrice),unitKind:k,offer:x.priceKind!=="regular",start:x.validFrom,end:x.validTo,seen:x.ingestedAt,source:"ShelfAtlas",previous:x.previousPrice,regular:x.originalPrice,condition:conditional(name),itemKey:x.itemKey});
 return r?{...r,shelfProductId:typeof x.productId==="string"?x.productId:""}:null;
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
  return base({id:"prej:"+x.id+":"+store+":"+tag,store,name,brand:x.brand,price:price/100,p,unitPrice:num(y.unit_price)?Number(y.unit_price)/100:null,unitKind:p?.unit||unit(String(y.unit_price_label||"").split("/").pop()),offer:!!y.is_offer,start:y.offer_starts,end:y.offer_ends,seen:y.last_seen_date,source:"Prej",regular:num(y.regular_price)?Number(y.regular_price)/100:null,multi:mb,condition:conditional(name)||y.source==="flyer"&&!y.offer_ends,barcode,providerCategory:[x.category_name,x.subcategory_name,x.sub_subcategory_name].filter(Boolean).join(" / ")});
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
// Compare identical packages against independent historical observations, never a claimed before-price.
function evaluatePrice(r,h){
 if(!r||r.conditional||r.classified===false||!r.amount||!r.unit||!h||Number(h.days)<3)return null;
 const median=Number(h.median_price),current=Number(r.price),first=Date.parse(h.first_day),last=Date.parse(h.last_day);
 if(!Number.isFinite(median)||median<=0||!Number.isFinite(current)||current<=0||!Number.isFinite(first)||!Number.isFinite(last)||last-first<7*86400000)return null;
 const pct=Math.round((current/median-1)*100);
 const level=pct<=-25?"excellent":pct<=-10?"good":pct>=15?"high":"normal";
 const label=level==="excellent"?"Rigtig god pris":level==="good"?"God pris":level==="high"?"Over typisk pris":"Typisk pris";
 return{level,label,pct,days:Number(h.days),median:Math.round(median*100)/100,firstDay:h.first_day,lastDay:h.last_day};
}
function matching(row,query){const q=norm(query);return !q||q.split(" ").every(word=>norm([row.name,row.brand,row.label,row.variant,row.category].join(" ")).includes(word))}
function basketMatch(item,r){
 if(r.classified===false||!r.amount||!r.unit||r.conditional||!active(r)||r.group!==item.group||r.unit!==item.unit)return null;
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
return{stores,storeName,storeKey,norm,definitions,classify,recategorize,pack,parsePack,fromShelf,fromPrej,active,dedupe,matching,baskets,day,prejIds,parsePrejBatch,evaluatePrice};
});
