/* App shell: top bar, bottom tabs, views by location.hash, catalogue, sealed products and profile.
   Uses what index.html exports in window.TCG; CARDS and PRINTED are the global catalogue lists. */
(function(){
const T=window.TCG;if(!T)return;
const $=id=>document.getElementById(id),root=document.documentElement,{esc,fmt}=T;
const fold=t=>String(t??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const slug=t=>fold(t).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const N=n=>Number(n).toLocaleString('es-ES',{useGrouping:'always'});
const ro=()=>root.classList.contains('ro');
const setH=(el,h)=>{if(el._h===h)return false;el._h=h;el.innerHTML=h;return true};
const hash=s=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0};
const calm=matchMedia('(prefers-reduced-motion: reduce)');
const ICO={back:'<path d="M15 5l-7 7 7 7"/>',next:'<path d="M9 5l7 7-7 7"/>',search:'<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  cards:'<path d="M12 3.5 21 8l-9 4.500L3 8z"/><path d="M3 12.500 12 17l9-4.500M3 16.500 12 21l9-4.500"/>',box:'<path d="M12 3 20 7v10l-8 4-8-4V7z"/><path d="M4 7l8 4 8-4M12 11v10"/>',heart:'<path d="M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7.200a4.300 4.300 0 0 1 7.500 2.600C19.500 15.400 12 20 12 20z"/>'};
const heartI='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7.200a4.300 4.300 0 0 1 7.500 2.600C19.500 15.400 12 20 12 20z"/></svg>';
const clearX='<button type="button" class="xq" aria-label="Borrar lo escrito"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg></button>';
const ico=n=>'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">'+ICO[n]+'</svg>';

/* ---- catalogue data ---- */
const SERIES_ES={'Mega Evolution':'Megaevolución','Scarlet & Violet':'Escarlata y Púrpura','Sword & Shield':'Espada y Escudo','Sun & Moon':'Sol y Luna','Black & White':'Negro y Blanco',
  'HeartGold & SoulSilver':'HeartGold SoulSilver','Platinum':'Platino','Diamond & Pearl':'Diamante y Perla','Call of Legends':'La Llamada de las Leyendas','McDonald\'s Collection':'Colección McDonald\'s',
  'Trainer kits':'Kits de entrenador','Base':'Clásica','Legendary Collection':'Colección Legendaria','Miscellaneous':'Varios'};
// TCGdex series ids, used in the address of its pictures
const DEX={'Mega Evolution':'me','Scarlet & Violet':'sv','Sword & Shield':'swsh','Sun & Moon':'sm','XY':'xy','Black & White':'bw','Call of Legends':'col','HeartGold & SoulSilver':'hgss',
  'Platinum':'pl','Diamond & Pearl':'dp','Trainer kits':'tk','POP':'pop','EX':'ex','E-Card':'ecard','Legendary Collection':'lc','Neo':'neo','Gym':'gym','Base':'base','McDonald\'s Collection':'mc','Miscellaneous':'misc'};
const sName=k=>SERIES_ES[k]||k;
const listOf=id=>(typeof CARDS==='object'&&CARDS&&Array.isArray(CARDS[id]))?CARDS[id]:[];
const printed=(set,num)=>{const p=typeof PRINTED==='object'&&PRINTED&&PRINTED[set]&&PRINTED[set][num];return p&&p[0]?String(p[0]):''};
const label=(st,num)=>{const p=printed(st[0],num);if(p)return p;return /^\d+$/.test(num)&&st[4]&&!/promo/i.test(st[1]+' '+(st[2]||''))?num.padStart(String(st[4]).length,'0')+'/'+st[4]:num};
// Sets shown in the catalogue: not the Japanese/Asian ones (loaded only by the add dialog), current game, with a card list
const sets=()=>{const g=T.GAME();return T.SETS_.filter(s=>!/^ct\d+$/.test(s[0])&&(g==='all'||T.setGameOf(s)===g)&&listOf(s[0]).length)};
let meta={sets:{},imgs:[],logos:null},metaP=null;
function loadMeta(){return metaP||(metaP=fetch('catalogo.json').then(r=>{if(!r.ok)throw new Error(r.status);return r.json()}).then(j=>{meta={sets:j.sets||{},imgs:j.imgs||[],logos:j.logos||null};schedule()}).catch(()=>{}))}
const yearOf=id=>{const y=parseInt(meta.sets[id],10);return y>1990?y:0};
function series(){const M=new Map();for(const s of sets()){let x=M.get(s[3]);if(!x){x={k:s[3],sets:[],g:T.setGameOf(s),y0:0,y1:0};M.set(s[3],x)}x.sets.push(s);const y=yearOf(s[0]);if(y){x.y1=Math.max(x.y1,y);x.y0=x.y0?Math.min(x.y0,y):y}}
  const last=k=>['Jumbo','Metálicas','Miscellaneous','McDonald\'s Collection','Trainer kits','POP'].includes(k)?1:0;
  return [...M.values()].sort((a,b)=>last(a.k)-last(b.k)||(a.y1&&b.y1?b.y1-a.y1:0))}
const years=x=>x.y1?(x.y0===x.y1?String(x.y1):x.y0+' – '+x.y1):'';

// Which catalogue cards the collection has: set id -> (card number -> {cards, qty}). Each owned card counts for one entry only.
let own=new Map(),ownSig='';
const znum=t=>String(t??'').split('/')[0].trim().toLowerCase().replace(/^([a-z]*)0+(?=\d)/,'$1');
function computeOwn(){const M=new Map(),IDX=new Map();
  for(const c of T.cards.values()){if(!T.shown(c))continue;const p=T.priceOf(c),sid=c.setId||(p&&typeof p.tid==='string'?p.tid.replace(/-[^-]+$/,''):'');const L=listOf(sid);if(!L.length)continue;
    let ix=IDX.get(sid);if(!ix){ix=new Map();for(const r of L){const n=String(r[0]);for(const k of new Set([znum(n),znum(printed(sid,n))])){if(!k)continue;(ix.get(k)||ix.set(k,[]).get(k)).push(r)}}IDX.set(sid,ix)}
    const C=ix.get(znum(c.number));if(!C)continue;const nm=fold(c.name),r=C.find(r=>fold(r[1])===nm||fold(r[2])===nm)||C[0];
    let S=M.get(sid);if(!S)M.set(sid,S=new Map());let e=S.get(String(r[0]));if(!e)S.set(String(r[0]),e={cards:[],qty:0});e.cards.push(c);e.qty+=+c.qty||1}
  own=M}
const progress=list=>{let have=0,tot=0;for(const s of list){tot+=listOf(s[0]).length;have+=own.get(s[0])?.size||0}have=Math.min(have,tot);return{have,tot,pct:tot?have/tot*100:0}};
const pctTxt=p=>p>0&&p<1?'<1 %':Math.floor(p)+' %';
const bar=p=>'<span class="prog"><span class="track"><i style="width:'+(p.have?Math.max(1.500,p.pct):0).toFixed(1)+'%"></i></span><span class="pn">'+N(p.have)+'/'+N(p.tot)+' · '+pctTxt(p.pct)+'</span></span>';

/* ---- pictures and logos, loaded when they come into view ---- */
const cache=new Map();
function resolve(key,fn){let e=cache.get(key);if(!e){e={url:undefined};e.p=Promise.resolve().then(fn).catch(()=>null).then(u=>new Promise(ok=>{if(!u)return ok(null);const i=new Image();i.referrerPolicy='no-referrer';i.onload=()=>ok(u);i.onerror=()=>ok(null);i.src=u})).then(u=>(e.url=u));cache.set(key,e)}return e}
const dexUrl=(serie,setId,rest)=>DEX[serie]?'https://assets.tcgdex.net/en/'+DEX[serie]+'/'+encodeURIComponent(setId)+'/'+rest:null;
function catImg(setId,num,serie){return resolve('i|'+setId+'|'+num,async()=>{if(window.TCG_IMG){const u=await window.TCG_IMG(setId,num);if(u)return u}
  // First the pictures of our own lists: they are there because TCGdex does not have that card
  const u=await T.setPic(setId,num).catch(()=>null);if(u)return u;
  await loadMeta();return meta.imgs.includes(setId)?dexUrl(serie,setId,encodeURIComponent(num)+'/low.webp'):null})}
function logoOf(setId){return resolve('l|'+setId,async()=>{if(window.TCG_LOGO){const u=await window.TCG_LOGO(setId);if(u)return u}
  await loadMeta();const st=T.setById.get(setId);return st&&(meta.logos||meta.imgs).includes(setId)?dexUrl(st[3],setId,'logo.webp'):null})}
// A series shows the logo of its most representative set: the one with its name, otherwise the oldest one with a logo
function seriesLogo(x){return resolve('s|'+x.k,async()=>{const L=[...x.sets].reverse();L.sort((a,b)=>(b[2]===x.k)-(a[2]===x.k));for(const s of L.slice(0,6)){const u=await logoOf(s[0]).p;if(u)return u}return null})}
function fill(el){const d=el.dataset;let e;
  if(d.pr){const [s,n]=d.pr.split('|');T.priceTag(s,n).catch(()=>'No disponible').then(t=>{el.textContent=t;el.classList.toggle('none',!/\d/.test(t));const b=el.closest('button');b?.setAttribute('aria-label',b.getAttribute('aria-label')+', '+t)});return}
  if(d.wpr)return void livePrice(d.wpr);
  if(d.img){const [s,n]=d.img.split('|');e=catImg(s,n,T.setById.get(s)?.[3])}else if(d.logo)e=logoOf(d.logo);
  else if(d.slogo){const x=series().find(x=>x.k===d.slogo);if(!x)return;e=seriesLogo(x)}else return;
  const put=u=>{if(!u||!el.isConnected||el.dataset.done)return;el.dataset.done=1;
    if(el instanceof SVGElement){const i=document.createElementNS('http://www.w3.org/2000/svg','image');i.setAttribute('href',u);for(const k of ['x','y','width','height'])i.setAttribute(k,d[k[0]==='w'?'w':k[0]==='h'?'h':k]);el.textContent='';el.appendChild(i);return}
    const i=new Image();i.referrerPolicy='no-referrer';i.alt='';i.decoding='async';i.onerror=()=>{i.remove();el.classList.remove('has');delete el.dataset.done};i.src=u;el.appendChild(i);el.classList.add('has')};
  if(e.url!==undefined)put(e.url);else e.p.then(put)}
const lazy=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){lazy.unobserve(e.target);fill(e.target)}},{rootMargin:'300px'});
const watch=box=>box.querySelectorAll('[data-pr],[data-wpr],[data-img],[data-logo],[data-slogo]').forEach(el=>lazy.observe(el));
const emblem=g=>'<svg viewBox="0 0 32 32" aria-hidden="true">'+T.GLOGO[g]+'</svg>';
const logoBox=(attr,g)=>'<span class="lg" '+attr+'><span class="lg-ph">'+emblem(g)+'</span></span>';
// Sentinel that asks for the next batch of a long list
let moreIO=null;
function paged(box,items,size,html,first){moreIO?.disconnect();box.innerHTML='';let n=0;const s=document.createElement('div');s.className='sentinel';
  const next=()=>{const k=n?size:Math.max(size,first||0),t=document.createElement('template');t.innerHTML=items.slice(n,n+k).map(html).join('');const added=[...t.content.children];box.insertBefore(t.content,s);n+=k;added.forEach(el=>{lazy.observe(el);watch(el)});
    if(n>=items.length){moreIO.disconnect();s.remove()}else{moreIO.unobserve(s);moreIO.observe(s)}};
  moreIO=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting))next()},{rootMargin:'600px'});box.appendChild(s);next()}

/* ---- catalogue screens ---- */
const catIn=$('catIn');
catIn.innerHTML='<div id="catHead"><h2 class="vtitle">Catálogo</h2><div class="ctabs" role="tablist" aria-label="Qué ver">'
  +'<a role="tab" id="tabCards" href="#catalogo" aria-controls="catCards">'+ico('cards')+'<span>Cartas</span></a><a role="tab" id="tabSealed" href="#sellados" aria-controls="catSealed">'+ico('box')+'<span>Sellados</span></a><a role="tab" id="tabWants" href="#deseos" aria-controls="catWants">'+ico('heart')+'<span>Deseos</span></a></div></div>'
  +'<div id="catCards" role="tabpanel"><div id="catList"><label class="search">'+ico('search')+'<input type="search" id="catQ" placeholder="Busca cualquier carta o set" aria-label="Busca cualquier carta o set, la tengas o no" autocomplete="off" enterkeyhint="search">'+clearX+'</label><p class="note" id="catHint">Mira la imagen, el precio y dónde comprar cualquier carta, sin añadirla a tu colección.</p><div id="catResults" hidden><div id="resSets"></div><div class="reshead" id="resHead"></div><div id="resCards"></div></div><div id="catBrowse"><section class="mysets" id="mySets" aria-label="Tus sets" hidden></section><nav class="chips" id="serChips" aria-label="Series"></nav><div id="serList"></div></div></div>'
  +'<div id="catSerie" hidden></div><div id="catSet" hidden><div id="setHead"></div><div class="seg3" id="setSeg" role="group" aria-label="Filtrar cartas"><button type="button" data-f="all">Todas</button><button type="button" data-f="have">Tengo</button><button type="button" data-f="miss">Me faltan</button></div><div id="setGrid"></div></div></div>'
  +'<div id="catSealed" role="tabpanel" hidden></div><div id="catWants" role="tabpanel" hidden></div>';
let route={view:'inicio',sub:'list',id:''},setFilter='all',setSig='';
const needsDb=()=>T.GAME()==='db'||/^(set|serie)-(db-|dragon)/.test(location.hash.slice(1));
// The lists of cards are still on their way: cards.js right after opening, db.js the first time it is needed
const waiting=()=>!T.catOk||needsDb()&&!dbLoaded();
const dbLoaded=()=>T.SETS_.some(s=>String(s[3]).startsWith('Dragon Ball'));
const backBtn=(to)=>'<button type="button" class="back" data-back="'+to+'">'+ico('back')+'<span>Atrás</span></button>';

function drawList(){const S=series(),box=$('serList');
  setH($('serChips'),S.map(x=>'<a class="schip" href="#serie-'+slug(x.k)+'" aria-label="'+esc(sName(x.k))+'"><span class="lg" data-slogo="'+esc(x.k)+'"><span class="lg-ph">'+esc(sName(x.k))+'</span></span></a>').join(''))&&watch($('serChips'));
  let h=S.map(x=>{const p=progress(x.sets),n=x.sets.length;return '<a class="scard" href="#serie-'+slug(x.k)+'">'+logoBox('data-slogo="'+esc(x.k)+'"',x.g)+'<span class="st"><b>'+esc(sName(x.k))+'</b><small>'+n+(n===1?' expansión':' expansiones')+(years(x)?' · '+years(x):'')+'</small></span>'+ico('next')+bar(p)+'</a>'}).join('');
  if(!T.catOk)h='';else if(T.GAME()==='all'&&!dbLoaded())h+='<button type="button" class="scard" id="dbMore">'+logoBox('','db')+'<span class="st"><b>Dragon Ball</b><small>Toca para cargar sus expansiones</small></span>'+ico('next')+'</button>';
  if(!h)h='<div class="state">'+(!T.catOk?'Cargando…':T.GAME()==='db'?'Cargando las expansiones de Dragon Ball…':'No hay expansiones que mostrar.')+'</div>';
  setH(box,h)&&watch(box)}
// The sets of the collection closest to being complete
function drawMySets(){const L=sets().filter(s=>own.get(s[0])?.size).map(s=>[s,progress([s])]).sort((a,b)=>b[1].pct-a[1].pct||b[1].have-a[1].have).slice(0,4),box=$('mySets');box.hidden=!L.length;
  setH(box,'<h3 class="rh">Tus sets</h3><div class="hsets">'+L.map(([s,p])=>'<a class="hset" href="#set-'+slug(s[0])+'">'+logoBox('data-logo="'+esc(s[0])+'"',T.setGameOf(s))+'<b>'+esc(s[1])+'</b>'+bar(p)+'</a>').join('')+'</div>')&&watch(box)}
// Search of the whole catalogue: owned cards open their sheet, the others open to look at them (nothing is saved)
let resSig='',asia=false,dbAsked=false;
function drawSearch(){const typed=$('catQ').value.trim(),w=fold(typed).split(/\s+/).filter(Boolean),g=T.GAME();
  $('catResults').hidden=!w.length;$('catBrowse').hidden=$('catHint').hidden=!!w.length;if(!w.length){if(resSig){resSig='';moreIO?.disconnect();$('resCards').innerHTML=''}return}
  // Dragon Ball is loaded with the first search; when it arrives this is drawn again
  const noDb=(g==='all'||g==='db')&&!dbLoaded(),wait=noDb||!T.catOk;if(noDb&&!dbAsked){dbAsked=true;T.loadDb().then(ok=>{if(!ok){dbAsked=false;T.toast('No se pudieron cargar las cartas de Dragon Ball. Revisa la conexión.')}})}
  let have='';for(const [s,M] of own)for(const [n,e] of M)have+=s+n+e.qty+(T.imgOf(T.priceOf(e.cards[0]))?'i':'')+T.foilHtml(e.cards[0])+(T.pick(e.cards[0])?.v||'');
  const sig=[typed,g,T.SETS_.length,T.catOk,asia,$('metric').value,hash(have)].join('|');if(sig===resSig)return;
  const same=resSig.split('|',2).join('|')===sig.split('|',2).join('|'),y=scrollY,had=$('resCards').querySelectorAll('.ccard').length;resSig=sig;
  const has=t=>w.every(x=>t.includes(x)),hs=sets().filter(s=>has(fold(s[1]+' '+s[2]+' '+s[3]+' '+sName(s[3])+' '+s[0]))).slice(0,12);
  const isAsia=x=>/^ct\d+$/.test(x.st[0]),found=T.findCards(typed),hc=(found||[]).filter(x=>asia||!isAsia(x));
  setH($('resSets'),hs.length?'<h3 class="rh">Sets</h3><div class="slist">'+hs.map(setRow).join('')+'</div>':'')&&watch($('resSets'));
  setH($('resHead'),'<h3 class="rh">Cartas'+(hc.length?' <small>'+N(hc.length)+'</small>':'')+'</h3>'+(g==='all'||g==='pk'?'<button type="button" id="asiaBtn" aria-pressed="'+asia+'">Japonesas y asiáticas</button>':''));
  $('asiaBtn')&&($('asiaBtn').textContent='Japonesas y asiáticas');
  const box=$('resCards');moreIO?.disconnect();
  if(!hc.length){box.className='';box.innerHTML='<div class="state">'+(!found?'Escribe al menos dos letras.':wait?'Buscando…':'Ninguna carta coincide con “'+esc(typed)+'”. Prueba con menos palabras, con el número o con el nombre en inglés.')+'</div>';return}
  box.className='cgrid find';paged(box,hc,60,x=>cardCell(x.st,[x.n,x.es],true),same?had:0);if(same)scrollTo(0,y)}
const setRow=s=>'<a class="scard set" href="#set-'+slug(s[0])+'">'+logoBox('data-logo="'+esc(s[0])+'"',T.setGameOf(s))+'<span class="st"><b>'+esc(s[1])+'</b><small>'+(yearOf(s[0])||esc(sName(s[3])))+'</small></span>'+ico('next')+bar(progress([s]))+'</a>';
function drawSerie(){const x=series().find(x=>slug(x.k)===route.id),box=$('catSerie');
  const h=backBtn('catalogo')+(x?'<h2 class="vtitle">'+esc(sName(x.k))+'</h2><p class="note">'+x.sets.length+(x.sets.length===1?' expansión':' expansiones')+(years(x)?' · '+years(x):'')+'</p>'+bar(progress(x.sets))+'<div class="slist">'+x.sets.map(setRow).join('')+'</div>'
    :'<div class="state">'+(waiting()?'Cargando…':'No encuentro esa serie en este juego.')+'</div>');
  setH(box,h)&&watch(box)}
// One card of the catalogue: in colour if owned, dimmed with its number if not
function cardCell(s,r,withSet){const num=String(r[0]),e=own.get(s[0])?.get(num),lb=label(s,num),name=String(r[1]);
  const c=e&&e.cards[0],im=c&&T.imgOf(T.priceOf(c)),x=c&&T.pick(c);
  const short=lb.split('/')[0];
  // A card that is missing also has a heart: in or out of the wish list
  return (e?'':'<div class="ccell">')+'<button type="button" class="ccard'+(e?' have':'')+'" data-s="'+esc(s[0])+'" data-n="'+esc(num)+'" aria-label="'+esc(name+', '+lb+(e?', la tienes':', te falta'))+'">'
    +'<span class="cpic"'+(im?'':' data-img="'+esc(s[0]+'|'+num)+'"')+'><span class="cph"><b'+(short.length>5?' class="long"':'')+'>'+esc(short)+'</b><small>'+esc(T.cut(name,40))+'</small></span>'+(im?'<img src="'+esc(im)+'" alt="" loading="lazy">'+T.foilHtml(c):'')+'</span>'
    +(e&&e.qty>1?'<span class="qbadge">×'+e.qty+'</span>':'')
    +(e&&withSet?'<span class="obadge">La tienes</span>':'')
    +'<span class="cn2">'+esc(name)+'</span>'+(withSet?'<span class="cset">'+esc(s[1])+'</span><span class="cm2">'+esc(lb)+'</span>'+(e?'<span class="cpr'+(x?'':' none')+'">'+(x?fmt(x.v):'Sin precio')+'</span>':'<span class="cpr none" data-pr="'+esc(s[0]+'|'+num)+'">…</span>')
      :'<span class="cm2">'+esc(e?(x?fmt(x.v):'Sin precio'):lb)+'</span>')+'</button>'+(e?'':heartB(s[0]+'|'+num,name)+'</div>')}
const setBySlug=id=>sets().find(s=>slug(s[0])===id)||T.SETS_.find(s=>slug(s[0])===id&&listOf(s[0]).length);
function drawSet(){const s=setBySlug(route.id),head=$('setHead'),grid=$('setGrid');$('setSeg').hidden=!s;
  if(!s){setSig='';setH(head,backBtn('catalogo')+'<div class="state">'+(waiting()?'Cargando…':'No encuentro ese set.')+'</div>');grid.innerHTML='';return}
  const p=progress([s]),g=T.setGameOf(s);
  setH(head,backBtn('serie-'+slug(s[3]))+'<div class="sethead">'+logoBox('data-logo="'+esc(s[0])+'"',g)+'<h2>'+esc(s[1])+'</h2><p class="note">'+esc([sName(s[3]),yearOf(s[0])||''].filter(Boolean).join(' · '))+'</p>'+bar(p)+'</div>')&&watch(head);
  $('setSeg').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.f===setFilter)));
  const O=own.get(s[0]),sig=s[0]+'|'+setFilter+'|'+[...(O||[])].map(([n,e])=>{const x=T.pick(e.cards[0]);return n+':'+e.qty+':'+(x?x.v:'')+':'+(T.imgOf(T.priceOf(e.cards[0]))||'')+':'+T.foilHtml(e.cards[0])}).join(',');
  if(sig===setSig&&grid.firstChild)return;const same=sig.split('|',2).join('|')===setSig.split('|',2).join('|'),y=scrollY,had=grid.querySelectorAll('.ccard').length;setSig=sig;
  const L=listOf(s[0]).filter(r=>setFilter==='all'||(setFilter==='have')===!!O?.has(String(r[0])));
  if(!L.length){moreIO?.disconnect();grid.innerHTML='<div class="state">'+(setFilter==='have'?'Todavía no tienes cartas de este set.':'¡Set completo! No te falta ninguna.')+'</div>';return}
  // a refresh of the same list keeps as many cards on screen as there were
  grid.className='cgrid';paged(grid,L,L.length>300?120:L.length,r=>cardCell(s,r),same?had:0);if(same)scrollTo(0,y)}
$('setSeg').addEventListener('click',e=>{const b=e.target.closest('button[data-f]');if(b){setFilter=b.dataset.f;drawSet()}});
let qt;$('catQ').addEventListener('input',()=>{clearTimeout(qt);qt=setTimeout(drawSearch,150)});

/* ---- bottom sheets ---- */
function sheet(id,labelled){const d=document.createElement('dialog');d.id=id;d.className='sheet';d.setAttribute('aria-labelledby',labelled);document.body.appendChild(d);
  let out=false;d.addEventListener('pointerdown',e=>out=e.target===d);d.addEventListener('click',e=>{if(e.target.closest('[data-close]')||out&&e.target===d)d.close()});return d}
const closeX='<button type="button" class="sclose" data-close aria-label="Cerrar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
catIn.addEventListener('click',e=>{
  const back=e.target.closest('[data-back]');if(back){if(depth>0)history.back();else location.hash=back.dataset.back;return}
  if(e.target.closest('#asiaBtn')){asia=!asia;if(!asia)return drawSearch();$('asiaBtn').textContent='Cargando…';T.loadPa().then(ok=>{if(!ok){asia=false;T.toast('No se pudieron cargar las cartas japonesas y asiáticas. Revisa la conexión.')}resSig='';drawSearch()});return}
  if(e.target.closest('#dbMore')){$('dbMore').querySelector('small').textContent='Cargando…';T.loadDb().then(ok=>{if(!ok){T.toast('No se pudo cargar Dragon Ball. Revisa la conexión.');$('serList')._h='';drawList()}});return}
  if(onWant(e))return;
  const b=e.target.closest('.ccard');if(!b)return;const s=T.setById.get(b.dataset.s),r=listOf(b.dataset.s).find(r=>String(r[0])===b.dataset.n);if(!s||!r)return;
  const o=own.get(s[0])?.get(String(r[0]));if(o){const c=T.cards.get(o.cards[0].id);if(c)T.openView(c)}else T.openLook(s[0],String(r[0]))});

/* ---- what each account keeps in the tables of supabase/cartuka.sql ---- */
// If that SQL has not been run yet, it is kept in this device (one entry per account)
const noTable=e=>!!e&&(e.code==='PGRST205'||e.code==='42P01');
function localGet(k){try{return JSON.parse(localStorage.getItem(k+':'+T.me.id)||'null')}catch(e){return null}}
function localSet(k,v){try{if(v==null)localStorage.removeItem(k+':'+T.me.id);else localStorage.setItem(k+':'+T.me.id,JSON.stringify(v));return true}catch(e){return false}}

/* ---- sealed products ---- */
const TYPES={display:'Cajas de sobres',etb:'Cajas de entrenador',box:'Cajas y colecciones',booster:'Sobres',tin:'Latas',blister:'Blísters',deck:'Mazos',kit:'Kits'};
const TYPE1={display:'Caja de sobres',etb:'Caja de entrenador',box:'Caja o colección',booster:'Sobre',tin:'Lata',blister:'Blíster',deck:'Mazo',kit:'Kit'};
const sealed={data:null,at:'',mode:'type',chip:'',q:'',sort:'new',mine:false};
// Private table "sellados" (supabase/cartuka.sql), one row per product. have: what is shown; saved: what the database has.
// store: wait (reading), db, bad (could not be read: nothing can be changed) or local (the table does not exist yet).
let have={},saved={},store='wait',opening=null,chain=Promise.resolve();
const sealedDb=()=>T.sb.from('sellados'),rowOf=(id,q)=>({user_id:T.me.id,producto:+id,qty:q});
function sealedOpen(){if(!T.me||ro())return;return opening||(opening=(async()=>{try{
    const D={};for(let f=0;;f+=1000){const {data,error}=await sealedDb().select('producto,qty').eq('user_id',T.me.id).order('producto').range(f,f+999);if(error)throw error;const r=data||[];for(const x of r)D[x.producto]=x.qty;if(r.length<1000)break}
    // Marked in this device before the table existed: uploaded once
    const L=localGet('tcg-sellados')||{},add=Object.keys(L).filter(id=>/^\d+$/.test(id)&&L[id]>0&&!D[id]);
    if(add.length){const {error}=await sealedDb().upsert(add.map(id=>rowOf(id,Math.min(999,Math.floor(L[id])))));if(error)throw error;for(const id of add)D[id]=Math.min(999,Math.floor(L[id]))}
    localSet('tcg-sellados',null);saved={...D};have=D;store='db'}
  catch(e){if(noTable(e)){store='local';have=localGet('tcg-sellados')||{}}else{store='bad';console.warn('sellados',e)}}
  opening=null;if($('sealGrid'))sealedList()})())}
const qtyOf=id=>have[id]>0?Math.floor(have[id]):0;
// True if the change is accepted; the database is written in order, and a change it refuses is undone
function setQty(id,n){
  if(store==='wait'||store==='bad'){T.toast('Todavía no se ha podido leer lo que tienes. Prueba en un momento.');sealedOpen();return false}
  if(n>0)have[id]=Math.min(999,n);else delete have[id];
  if(store==='local'){if(!localSet('tcg-sellados',have))T.toast('No se pudo guardar en este dispositivo.');return true}
  chain=chain.then(async()=>{const q=qtyOf(id);if(q===(saved[id]||0))return;
    const {error}=await(q?sealedDb().upsert(rowOf(id,q)):sealedDb().delete().eq('user_id',T.me.id).eq('producto',+id));if(error)throw error;
    if(q)saved[id]=q;else delete saved[id]}).catch(e=>{console.warn('sellados',e);if(saved[id])have[id]=saved[id];else delete have[id];
    T.toast('No se pudo guardar. Revisa la conexión.');if($('sealGrid'))sealedList();if(prod.open&&prod._p&&String(prod._p[0])===String(id)){prod.querySelector('.shbody').innerHTML=prodBody(prod._p);watch(prod)}});
  return true}
const worth=p=>p[4]!=null?+p[4]:p[5]!=null?+p[5]:null;
const byIdS=new Map();
let sealedP=null;
function loadSealed(){return sealedP||(sealedP=fetch('sellados.json').then(r=>{if(!r.ok)throw new Error(r.status);return r.json()}).then(j=>{sealed.data=(j.p||[]).filter(p=>Array.isArray(p)&&TYPES[p[2]]);sealed.at=j.at||'';for(const p of sealed.data)byIdS.set(String(p[0]),p)}).catch(e=>{sealedP=null;throw e}))}

// Own drawings of each kind of product: front, side and lid of a box, coloured from the set. The set logo goes on the front.
function art(p){const k=p[3]||p[1],h=hash(k)%360,c=(l,s=62,dh=0)=>'hsl('+((h+dh)%360)+' '+s+'% '+l+'%)';
  const front=c(42),side=c(28),top=c(56),acc=c(62,80,40),pale=c(86,55);
  const P=(d,f,x='')=>'<path d="'+d+'" fill="'+f+'"'+x+'/>',R=(x,y,w,ht,f,r=3,a='')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+ht+'" rx="'+r+'" fill="'+f+'"'+a+'/>';
  const box=(x,y,w,ht,dx,dy)=>P('M'+x+' '+y+'l'+dx+' -'+dy+'h'+w+'l-'+dx+' '+dy+'z',top)+P('M'+(x+w)+' '+y+'l'+dx+' -'+dy+'v'+ht+'l-'+dx+' '+dy+'z',side)+R(x,y,w,ht,front,1.500)+P('M'+x+' '+y+'h'+w*.42+'l-'+w*.3+' '+ht+'h-'+w*.12+'z','#fff',' opacity=".1"');
  const mark=(x,y,w,ht)=>'<g data-logo="'+esc(p[3])+'" data-x="'+x+'" data-y="'+y+'" data-w="'+w+'" data-h="'+ht+'"><circle cx="'+(x+w/2)+'" cy="'+(y+ht/2)+'" r="'+Math.min(w,ht)*.34+'" fill="none" stroke="'+pale+'" stroke-width="3"/><path d="M'+(x+w/2)+' '+(y+ht*.24)+'l'+ht*.1+' '+ht*.26+' -'+ht*.1+' '+ht*.26+' -'+ht*.1+' -'+ht*.26+'z" fill="'+pale+'"/></g>';
  const pack=(x,y,w,ht,f)=>{const n=Math.round(w/8),s=w/n;let z='M'+x+' '+y;for(let i=0;i<n;i++)z+='l'+s/2+' 4l'+s/2+' -4';z+='v'+ht;for(let i=0;i<n;i++)z+='l-'+s/2+' -4l-'+s/2+' 4';return P(z+'z',f)+R(x,y+8,w,3,'#000',0,' opacity=".18"')+R(x,y+ht-11,w,3,'#000',0,' opacity=".18"')+P('M'+(x+w*.12)+' '+(y+12)+'h'+w*.14+'l-'+w*.06+' '+(ht-24)+'h-'+w*.08+'z','#fff',' opacity=".28"')};
  let g='';
  if(p[2]==='display'){g=P('M50 72l24-22h104l-24 22z',side);for(let i=0;i<6;i++)g+=pack(50+i*18,48+(i%2)*5-i*.5,16,50,i%2?acc:c(64,66,i*9));g+=box(36,90,120,78,24,14)+P('M36 90h120l-10 14h-100z',side,' opacity=".55"')+mark(46,108,100,48)+R(36,158,120,10,acc,0)}
  else if(p[2]==='etb'){g=box(46,52,92,120,28,18)+R(46,64,92,9,acc,0)+P('M138 64l28-18v9l-28 18z',acc,' opacity=".7"')+mark(54,86,76,60)+R(62,154,60,5,pale,2,' opacity=".55"')}
  else if(p[2]==='booster'){g='<g transform="rotate(-6 100 100)">'+pack(62,24,76,150,front)+P('M62 120l76-34v40l-76 34z',side,' opacity=".75"')+mark(68,56,64,52)+R(78,150,44,5,pale,2,' opacity=".6"')+'</g>'}
  else if(p[2]==='tin'){g='<path d="M38 68v82c0 12 28 22 62 22s62-10 62-22V68z" fill="'+front+'"/><path d="M134 82v88c17-4 28-12 28-20V68z" fill="#000" opacity=".22"/><path d="M50 82v82c4 2 9 4 15 5V86z" fill="#fff" opacity=".18"/><ellipse cx="100" cy="68" rx="62" ry="22" fill="'+top+'"/><ellipse cx="100" cy="66" rx="50" ry="15" fill="'+side+'"/><ellipse cx="100" cy="64" rx="47" ry="13" fill="'+acc+'"/><path d="M38 86c0 12 28 22 62 22s62-10 62-22" fill="none" stroke="'+pale+'" stroke-width="3" opacity=".7"/>'+mark(58,112,84,50)}
  else if(p[2]==='blister'){g=R(46,22,108,156,front,10)+'<circle cx="100" cy="37" r="6" fill="#000" opacity=".4"/>'+mark(58,48,84,36)+R(62,88,76,82,'#fff',9,' opacity=".18"')+pack(78,92,44,72,acc)+P('M68 94l16-2-18 62z','#fff',' opacity=".35"')+R(62,88,76,82,'none',9,' stroke="#fff" stroke-opacity=".45" stroke-width="1.500"')}
  else if(p[2]==='deck'){for(const [a,f] of [[-16,pale],[-7,acc]])g+='<rect x="66" y="34" width="62" height="92" rx="6" fill="'+f+'" stroke="#fff" stroke-width="2" transform="rotate('+a+' 96 140)"/>';g+=box(66,66,70,106,18,12)+P('M84 66a17 12 0 0 0 34 0z',side)+mark(72,92,58,48)+R(66,152,70,8,acc,0)}
  else if(p[2]==='kit'){g='<path d="M76 70V52q0-10 10-10h28q10 0 10 10v18h-11V55q0-3-3-3H90q-3 0-3 3v15z" fill="'+side+'"/>'+box(32,72,120,92,18,12)+R(32,104,120,6,side,0)+R(52,98,14,18,acc)+R(118,98,14,18,acc)+mark(46,116,92,40)}
  else{g=box(28,66,128,100,20,14)+R(38,76,108,44,side,5)+[0,1,2].map(i=>'<rect x="'+(52+i*29)+'" y="'+(80+(i===1?-2:2))+'" width="24" height="36" rx="3" fill="'+[acc,pale,c(64,70,200)][i]+'" transform="rotate('+(i-1)*8+' '+(64+i*29)+' 98)"/>').join('')+P('M38 76h46l-30 44h-16z','#fff',' opacity=".18"')+mark(46,124,92,36)}
  return '<span class="art3" style="--h:'+h+'"><svg viewBox="0 0 200 200" aria-hidden="true"><ellipse cx="102" cy="180" rx="68" ry="9" fill="#000" opacity=".22"/>'+g+'</svg></span>'}
const setName=p=>p[3]?T.setById.get(p[3])?.[1]||'':'';
const serieOf=p=>(p[3]&&T.setById.get(p[3])?.[3])||'Otros';
const price1=v=>v!=null?fmt(+v):'';
const stepper=(id,name)=>{const n=qtyOf(id);return n?'<span class="step own on"><button type="button" data-q="-1" data-id="'+id+'" aria-label="Quitar uno de '+esc(name)+'">−</button><b aria-live="polite">'+n+'</b><button type="button" data-q="1" data-id="'+id+'" aria-label="Añadir otro de '+esc(name)+'">+</button></span>'
  :'<span class="step own"><button type="button" data-q="1" data-id="'+id+'" aria-label="Tengo: '+esc(name)+'">+</button></span>'};
const sCard=p=>'<article class="pcard" data-p="'+(+p[0])+'"><button type="button" class="popen" data-open="'+(+p[0])+'">'+art(p)+'<span class="pname">'+esc(p[1])+'</span><span class="pmeta">'+esc([TYPE1[p[2]],setName(p)].filter(Boolean).join(' · '))+'</span>'
  +(p[4]!=null||p[5]!=null?'<span class="pprice">'+esc(price1(p[4])||'—')+'</span><span class="pfrom">'+(p[5]!=null?'desde '+esc(price1(p[5])):'&nbsp;')+'</span>':'<span class="pprice none">Sin precio</span><span class="pfrom">&nbsp;</span>')+'</button>'+stepper(+p[0],p[1])+'</article>';
function sealedSum(){const el=$('sealSum');if(!el)return;$('sealNote').hidden=store!=='local';let n=0,v=0;for(const id in have){const p=byIdS.get(id);if(!p)continue;const q=qtyOf(id);n+=q;v+=(worth(p)||0)*q}
  el.hidden=!n||ro();el.innerHTML='Tienes <b>'+N(n)+(n===1?' producto':' productos')+'</b>'+(v?' · <b>'+esc(fmt(v))+'</b>':'')}
function sealedChips(){let L;if(sealed.mode==='type')L=Object.entries(TYPES);else{const order=series().map(x=>x.k),S=new Set(sealed.data.map(serieOf));L=[...order.filter(k=>S.has(k)),...[...S].filter(k=>!order.includes(k))].map(k=>[k,sName(k)])}
  setH($('sealChips'),[['','Todos'],...L].map(([k,t])=>'<button type="button" data-chip="'+esc(k)+'" aria-pressed="'+(sealed.chip===k)+'">'+esc(t)+'</button>').join('')+'<button type="button" class="minec own" data-mine aria-pressed="'+sealed.mine+'">Los que tengo</button>');
  $('sealMode').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.m===sealed.mode)))}
function sealedList(){const w=fold(sealed.q.trim()).split(/\s+/).filter(Boolean),c=sealed.chip;
  const L=sealed.data.filter(p=>(!c||(sealed.mode==='type'?p[2]:serieOf(p))===c)&&(!sealed.mine||qtyOf(p[0]))&&(!w.length||(t=>w.every(x=>t.includes(x)))(fold(p[1]+' '+setName(p)+' '+TYPE1[p[2]]))));
  const s=sealed.sort,pr=(p,d)=>worth(p)??d;
  L.sort(s==='name'?(a,b)=>a[1].localeCompare(b[1],'es'):s==='high'?(a,b)=>pr(b,-1)-pr(a,-1):s==='low'?(a,b)=>pr(a,1e12)-pr(b,1e12):(a,b)=>String(b[6]||'').localeCompare(String(a[6]||''))||b[0]-a[0]);
  $('sealCount').textContent=N(L.length)+(L.length===1?' producto':' productos');sealedSum();
  const g=$('sealGrid');if(!L.length){moreIO?.disconnect();g.innerHTML='<div class="state">'+(sealed.mine?'Todavía no has marcado ningún producto.':'Ningún producto coincide.')+'</div>';return}
  paged(g,L,60,sCard)}
let sealGame='';
function drawSealed(){const box=$('catSealed'),g=T.GAME(),mode=g==='rb'||g==='db'?'other':!sealed.data?'load':'ok'+ro();
  if(sealGame===mode)return;sealGame=mode;
  if(mode==='other'){box.innerHTML='<div class="state">De momento solo hay productos sellados de Pokémon.</div>';return}
  if(mode==='load'){box.innerHTML='<div class="state">Cargando los productos…</div>';loadSealed().then(()=>{sealGame='';if(route.sub==='sealed')drawSealed()}).catch(()=>{box.innerHTML='<div class="state">No se pudieron cargar los productos. <button type="button" id="sealRetry">Reintentar</button></div>';$('sealRetry').onclick=()=>{sealGame='';drawSealed()}});return}
  box.innerHTML='<p class="sealsum" id="sealSum" hidden></p><div class="seg3" id="sealMode" role="group" aria-label="Agrupar"><button type="button" data-m="type">Por tipo</button><button type="button" data-m="serie">Por serie</button></div>'
    +'<label class="search">'+ico('search')+'<input type="search" id="sealQ" placeholder="Buscar un producto" aria-label="Buscar un producto" autocomplete="off">'+clearX+'</label><div class="chips" id="sealChips"></div>'
    +'<div class="sealbar"><span id="sealCount" role="status"></span><select id="sealSort" aria-label="Ordenar"><option value="new">Más nuevos</option><option value="high">Más caros</option><option value="low">Más baratos</option><option value="name">Nombre</option></select></div>'
    +'<div id="sealGrid" class="pgridS"></div><p class="note">Precios de Cardmarket. Las ilustraciones son dibujos, no fotos del producto.<span id="sealNote" hidden> Lo que marques se guarda solo en este dispositivo.</span></p>';
  $('sealQ').value=sealed.q;$('sealSort').value=sealed.sort;
  let t;$('sealQ').addEventListener('input',()=>{clearTimeout(t);t=setTimeout(()=>{sealed.q=$('sealQ').value;sealedList()},150)});
  $('sealSort').onchange=()=>{sealed.sort=$('sealSort').value;sealedList()};
  sealedChips();sealedList()}
const prod=sheet('prodDlg','prodT');
function prodBody(p){const id=+p[0],n=qtyOf(id),v=worth(p);
  return art(p)+'<h2 id="prodT" tabindex="-1" autofocus>'+esc(p[1])+'</h2><p class="note">'+esc([TYPE1[p[2]],setName(p)].filter(Boolean).join(' · '))+'</p>'
    +'<div class="figs"><div><span>Tendencia</span><b>'+esc(price1(p[4])||'Sin precio')+'</b></div><div><span>Desde</span><b>'+esc(price1(p[5])||'Sin precio')+'</b></div></div>'
    +(ro()?'':'<div class="mineRow"><span>Unidades que tienes'+(n&&v!=null?'<small>Valen '+esc(fmt(v*n))+'</small>':'')+'</span>'+stepper(id,p[1])+'</div>')
    +'<a class="pri wide" href="https://www.cardmarket.com/es/Pokemon/Products?idProduct='+id+'" target="_blank" rel="noopener">Ver en Cardmarket</a>'}
function openProd(p){prod._p=p;prod.innerHTML=closeX+'<div class="shbody prod">'+prodBody(p)+'</div>';prod.showModal();prod.scrollTop=0;watch(prod)}
function onQty(e){const b=e.target.closest('[data-q]');if(!b)return false;const id=b.dataset.id,p=byIdS.get(id);if(!p)return true;const dir=+b.dataset.q;if(!setQty(id,qtyOf(id)+dir))return true;
  const inside=!!b.closest('#prodDlg'),swap=el=>{if(!el)return;const t=document.createElement('template');t.innerHTML=stepper(+id,p[1]);const n=t.content.firstChild;el.replaceWith(n);return n};
  const card=$('sealGrid')?.querySelector('[data-p="'+id+'"]');const n=card&&swap(card.querySelector('.step'));
  if(inside){prod.querySelector('.shbody').innerHTML=prodBody(p);watch(prod)}
  const where=inside?prod.querySelector('.step'):n;(where?.querySelector('[data-q="'+dir+'"]')||where?.querySelector('button'))?.focus({preventScroll:true});
  sealedSum();return true}
prod.addEventListener('click',onQty);
$('catSealed').addEventListener('click',e=>{if(onQty(e))return;
  const o=e.target.closest('[data-open]');if(o){const p=byIdS.get(o.dataset.open);if(p)openProd(p);return}
  const m=e.target.closest('[data-m]');if(m){if(sealed.mode!==m.dataset.m){sealed.mode=m.dataset.m;sealed.chip='';sealedChips();sealedList()}return}
  const c=e.target.closest('[data-chip]');if(c){sealed.chip=c.dataset.chip;sealedChips();sealedList();return}
  if(e.target.closest('[data-mine]')){sealed.mine=!sealed.mine;sealedChips();sealedList()}});

/* ---- wish list: cards the user is looking for, with the price they want to pay ---- */
// Private table "deseos" (supabase/deseos.sql), one row per card. The automatic task writes its price and history every day;
// until then the price is asked live, as in the search. W: "set|number" -> {id,data,target,price,added,live}.
// wStore: like store of the sealed products (wait, db, bad, local).
const WMAX=500;let W=new Map(),wStore='wait',wAt=0,wP=null,wSeq=0,wSort='goal',wChain=Promise.resolve();
const wGone=new Map();// removed, but still in the database while "Deshacer" is on screen: undoing keeps the history
const wTab=()=>T.sb.from('deseos'),wNew=w=>({id:w.id,data:w.data,target:w.target});
const heartB=(id,name)=>'<button type="button" class="wh" data-w="'+esc(id)+'" data-wn="'+esc(name)+'" aria-pressed="'+W.has(id)+'" aria-label="'+esc(name)+' en mi lista de deseos">'+heartI+'</button>';
function wantsOpen(){if(!T.me||ro())return;return wP||(wP=(async()=>{try{await wChain;const q=wSeq;
    const {data,error}=await wTab().select('id,data,target,price,added').order('added',{ascending:false}).limit(1000);if(error)throw error;
    // Kept in this device before the table existed: uploaded once
    const has=new Set(data.map(r=>r.id)),L=(localGet('tcg-deseos')||[]).filter(w=>w&&w.id&&w.data&&!has.has(w.id)).slice(0,Math.max(0,WMAX-data.length));
    if(L.length){const {error}=await wTab().insert(L.map(wNew));if(error)throw error}
    localSet('tcg-deseos',null);
    if(q===wSeq){W=new Map([...L,...data].filter(r=>!wGone.has(r.id)).map(r=>{const o=W.get(r.id)?.live;return[r.id,{price:null,...r,target:r.target==null?null:+r.target,live:o&&!o.err?o:null}]}));wAt=Date.now()}
    wStore='db'}
  catch(e){if(noTable(e)){if(wStore!=='local')W=new Map((localGet('tcg-deseos')||[]).map(w=>[w.id,w]));wStore='local';wAt=Date.now()}else{if(wStore==='wait')wStore='bad';console.warn('deseos',e)}}
  wP=null;wantsShow()})())}
// Everything on screen that depends on the list
function wantsShow(){document.querySelectorAll('.wh[data-w]').forEach(b=>b.setAttribute('aria-pressed',String(W.has(b.dataset.w))));if(route.sub==='wants')drawWants();T.refreshView()}
// Writes go in order; if one fails the list is read again, so the screen never shows something that was not saved
function wSave(job){wSeq++;wantsShow();
  if(wStore==='local'){if(!localSet('tcg-deseos',[...W.values()].map(w=>({...wNew(w),added:w.added}))))T.toast('No se pudo guardar en este dispositivo.');return}
  wChain=wChain.then(async()=>{const {error}=await job();if(error)throw error}).catch(e=>{console.warn('deseos',e);T.toast(/l[ií]mite de 500/.test(e.message)?e.message+'.':'No se pudo guardar. Revisa la conexión.');wSeq++;setTimeout(wantsOpen)})}
const wReady=()=>{if(wStore==='db'||wStore==='local')return true;T.toast('Todavía no se ha podido leer tu lista de deseos. Prueba en un momento.');wantsOpen();return false};
const wPut=w=>{W=new Map([[w.id,w],...W]);wSave(()=>wTab().insert(wNew(w)))};
function wantAdd(id){if(!wReady())return;const g=wGone.get(id);if(g&&!g.sent)return wantBack(id);
  if(W.size>=WMAX)return T.toast('Tu lista de deseos está llena: caben '+WMAX+' cartas.');
  const i=id.indexOf('|'),d=T.wantData(id.slice(0,i),id.slice(i+1));if(!d)return T.toast('No encuentro esa carta en el catálogo.');
  wPut({id,data:d,target:null,price:null,added:new Date().toISOString(),live:null});T.toast('Añadida a tu lista de deseos.')}
function wantBack(id){const g=wGone.get(id);if(!g)return;if(W.has(id))return;
  if(g.sent)return wPut({...g.w,price:null});
  clearTimeout(g.t);wGone.delete(id);W=new Map([...W,[id,g.w]].sort((a,b)=>String(b[1].added).localeCompare(String(a[1].added))));wSeq++;if(wStore==='local')wSave();else wantsShow()}
function wantSend(id){const g=wGone.get(id);if(!g||g.sent)return;g.sent=true;clearTimeout(g.t);wSave(async()=>{const r=await wTab().delete().eq('user_id',T.me.id).eq('id',id);if(wGone.get(id)===g)wGone.delete(id);return r})}
function wantDel(id){const w=W.get(id);if(!w||!wReady())return;W.delete(id);
  const g={w,sent:wStore==='local'};wGone.set(id,g);
  if(g.sent)wSave();else{g.t=setTimeout(()=>wantSend(id),6500);wSeq++;wantsShow()}
  T.toast('Quitada de tu lista de deseos.',()=>{if(wGone.get(id)!==g)wGone.set(id,g);wantBack(id)})}
document.addEventListener('visibilitychange',()=>{if(document.hidden)for(const id of [...wGone.keys()])wantSend(id)});
function onWant(e){const h=e.target.closest('.wh[data-w]');if(!h)return false;const id=h.dataset.w,row=h.closest('.wrow'),near=row&&(row.nextElementSibling||row.previousElementSibling);
  if(W.has(id))wantDel(id);else wantAdd(id);
  if(near&&!row.isConnected)near.querySelector('.wopen')?.focus({preventScroll:true});return true}
// Price to show: the one of the task or the live one. v is only a Cardmarket price, as everywhere
function wPrice(w){const p=w.price||w.live;if(!p)return null;const x=T.pick({look:true,p}),ct=T.ctLow(p);
  return x?{v:x.v,t:(p.lowOnly?'desde ':'')+fmt(x.v)}:{v:null,t:p.err?'No disponible':ct?'desde '+fmt(ct)+' en CardTrader':p.dup?'Sin confirmar':'Sin precio'}}
function livePrice(id){const w=W.get(id),i=id.indexOf('|'),st=T.setById.get(id.slice(0,i));if(!w||w.live||w.price||!st)return;
  T.lookPrice(st,id.slice(i+1)).then(r=>r.p,()=>({err:true})).then(p=>{const n=W.get(id);if(n){n.live=p;schedule()}})}
// How much the price has moved since the card is in the list (the task keeps 120 days)
function wMove(w){if(!w.price)return 0;const H=T.viewSeries({look:true,p:w.price}),a=H[0],b=H[H.length-1];return H.length>1&&Math.abs(b.v-a.v)>.004?{d:b.v-a.v,pct:Math.abs(b.v-a.v)/a.v*100}:0}
const wHit=w=>{const p=wPrice(w);return !!(w.target&&p&&p.v!=null&&p.v<=w.target)};
const wOwn=w=>{const i=w.id.indexOf('|');return !!own.get(w.id.slice(0,i))?.get(w.id.slice(i+1))};
function wRow(w){const d=w.data,p=wPrice(w),m=wMove(w),has=wOwn(w),hit=!has&&wHit(w),known=T.setById.has(d.setId),nr=String(d.number||'').split('~')[0];
  return '<button type="button" class="wopen"><span class="cpic"'+(known?' data-img="'+esc(w.id)+'"':'')+'><span class="cph"><small>'+esc(nr)+'</small></span></span>'
    +'<span class="wt"><b>'+esc(d.name)+'</b><small>'+esc([d.setName,nr].filter(Boolean).join(' · '))+'</small>'
    +(has?'<span class="wtag">Ya la tienes</span>':hit?'<span class="wtag hit">A tu precio</span><small>Querías pagar '+esc(fmt(w.target))+'</small>':w.target?'<small>Quieres pagar '+esc(fmt(w.target))+'</small>':'')+'</span>'
    +'<span class="wp"><b'+(p&&p.v==null?' class="none"':'')+(!p&&known?' data-wpr="'+esc(w.id)+'"':'')+'>'+esc(p?p.t:'…')+'</b>'
    +(m?'<small class="'+(m.d<0?'wdown':'')+'"><span aria-hidden="true">'+(m.d<0?'▼':'▲')+'</span><span class="sr"> '+(m.d<0?'Ha bajado':'Ha subido')+'</span> '+esc(fmt(Math.abs(m.d)))+' ('+esc(m.pct<1?'<1':String(Math.round(m.pct)))+' %)</small>':'')+'</span></button>'+heartB(w.id,d.name)}
const WSORT={goal:'A tu precio primero',new:'Las últimas añadidas',low:'Más baratas',high:'Más caras',name:'Nombre'};
function drawWants(){const box=$('catWants'),g=T.GAME();
  if(!$('wList')){box.innerHTML='<p class="sealsum" id="wSum" role="status"></p><div class="sealbar" id="wBar"><span id="wCount"></span><select id="wSort" aria-label="Ordenar">'+Object.entries(WSORT).map(([k,t])=>'<option value="'+k+'">'+t+'</option>').join('')+'</select></div><div id="wList"></div><div class="state" id="wNone"></div>'
      +'<p class="note" id="wNote">Precio de Cardmarket, renovado cada día. Las flechas dicen cuánto ha cambiado desde que añadiste la carta (hasta 4 meses). Toca una carta para poner lo que quieres pagar y ver dónde comprarla. Esta lista solo la ves tú.<span id="wLocal"> De momento se guarda solo en este dispositivo.</span></p>';
    $('wSort').onchange=()=>{wSort=$('wSort').value;drawWants()};
    box.addEventListener('click',e=>{if(e.target.closest('#wRetry')){wantsOpen();return}const o=e.target.closest('.wopen');if(!o)return;const id=o.parentNode.dataset.id,i=id.indexOf('|');
      if(T.catOk&&T.setById.has(id.slice(0,i)))T.openLook(id.slice(0,i),id.slice(i+1));else T.toast('Cargando esa carta. Prueba en un momento.')})}
  if(wStore!=='wait'&&Date.now()-wAt>6e5&&wStore!=='bad'){wAt=Date.now();wantsOpen()}
  // The lists of these games are not loaded with the page
  const ids=[...W.values()].map(w=>w.data.setId);
  if(ids.some(s=>s.startsWith('db-')&&!T.setById.has(s)))T.loadDb().then(ok=>ok&&schedule());
  if(ids.some(s=>/^ct\d/.test(s)&&!T.setById.has(s)))T.loadPa().then(ok=>ok&&schedule());
  const L=[...W.values()].filter(w=>g==='all'||w.data.game===g),v=(w,d)=>wPrice(w)?.v??d;
  if(wSort==='goal')L.sort((a,b)=>(wHit(b)&&!wOwn(b))-(wHit(a)&&!wOwn(a)));else if(wSort==='low')L.sort((a,b)=>v(a,1e12)-v(b,1e12));else if(wSort==='high')L.sort((a,b)=>v(b,-1)-v(a,-1));else if(wSort==='name')L.sort((a,b)=>a.data.name.localeCompare(b.data.name,'es'));
  const buy=L.filter(w=>!wOwn(w)),sum=buy.reduce((s,w)=>s+v(w,0),0),no=buy.filter(w=>v(w,null)==null).length,hits=buy.filter(wHit).length;
  $('wSum').hidden=!sum;setH($('wSum'),'Comprarlas todas: unos <b>'+esc(fmt(sum))+'</b>'+(no?' <small>(sin contar '+N(no)+' sin precio)</small>':'')+(hits?' · <b class="wdown">'+N(hits)+' a tu precio</b>':''));
  $('wBar').hidden=!L.length;$('wCount').textContent=N(L.length)+(L.length===1?' carta':' cartas');$('wNote').hidden=!L.length;$('wLocal').hidden=wStore!=='local';
  $('wNone').hidden=!!L.length;setH($('wNone'),wStore==='wait'?'Cargando tu lista…':wStore==='bad'?'No se pudo leer tu lista de deseos. <button type="button" id="wRetry">Reintentar</button>'
    :W.size?'No buscas ninguna carta de este juego.':'<b>Aún no buscas ninguna carta</b><br>Entra en un set del <a href="#catalogo">catálogo</a>, elige «Me faltan» y toca el corazón de las que quieras. También sale al buscar una carta y en su ficha.');
  // Rows that have not changed are kept, so their pictures do not blink
  const old=new Map([...$('wList').children].map(el=>[el.dataset.id,el]));
  $('wList').replaceChildren(...L.map(w=>{const h=wRow(w),o=old.get(w.id);if(o&&o._h===h)return o;const el=document.createElement('article');el.className='wrow';el.dataset.id=w.id;el._h=h;el.innerHTML=h;
    const pic=o&&o.querySelector('.cpic.has');if(pic)el.querySelector('.cpic').replaceWith(pic);watch(el);return el}))}
// In the sheet of a card that is being looked at: the heart and the price the user wants to pay
function wishSheet(c,w,x){const b=$('vWish'),P=$('vWishP'),i=$('vGoal');b.hidden=!c.look;P.hidden=!w;if(!c.look)return;
  b.setAttribute('aria-pressed',String(!!w));b.title=w?'Quitar de mi lista de deseos':'Añadir a mi lista de deseos';b.setAttribute('aria-label','En mi lista de deseos');
  if(!w){i.value=i.dataset.saved='';return}
  const saved=w.target?w.target.toFixed(2).replace('.',','):'';
  if(i.dataset.id!==w.id||i.value===(i.dataset.saved||''))i.value=saved;// do not overwrite what is being typed
  if(i.dataset.id!==w.id)$('vGoalE').textContent='';
  i.dataset.id=w.id;i.dataset.saved=saved;$('vGoalB').disabled=i.value.trim()===saved;
  $('vGoalN').textContent=w.target&&x?(x.v<=w.target?'Ya está a tu precio: ahora vale '+fmt(x.v)+'.':'Le falta bajar '+fmt(x.v-w.target)+' para llegar a tu precio.'):'Cuando baje hasta ahí, saldrá la primera en tu lista. No mandamos avisos.'}
$('vWish').onclick=()=>{const id=$('viewDlg').dataset.c.replace(/^look:/,'');if(W.has(id))wantDel(id);else wantAdd(id)};
$('vGoal').addEventListener('input',()=>{$('vGoalE').textContent='';$('vGoalB').disabled=$('vGoal').value.trim()===$('vGoal').dataset.saved});
$('vWishF').addEventListener('submit',e=>{e.preventDefault();const i=$('vGoal'),w=W.get(i.dataset.id),n=T.eurosOf(i.value);if(!w||i.value.trim()===i.dataset.saved||!wReady())return;
  if(n!==null&&!(n>0&&n<=1e6))return void($('vGoalE').textContent='Escribe un importe mayor que 0, por ejemplo 12,50.');
  w.target=n;i.value=i.dataset.saved=n?n.toFixed(2).replace('.',','):'';wSave(()=>wTab().update({target:n}).eq('user_id',T.me.id).eq('id',w.id));T.toast(n?'Precio guardado.':'Precio quitado.')});

/* ---- home: top story, release dates and more news (noticias.json) ---- */
const GNAME={pk:'Pokémon',rb:'Riftbound',db:'Dragon Ball'};
const isDay=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&!isNaN(Date.parse(d));
const okNews=n=>n&&GNAME[n.g]&&isDay(n.f)&&n.t&&typeof n.u==='string'&&n.u.startsWith('https://');
let news=null,newsBad=false,newsP=null;
function loadNews(){return newsP||(newsP=fetch('noticias.json').then(r=>{if(!r.ok)throw new Error(r.status);return r.json()})
  .then(j=>{news={at:isDay(j.at)?j.at:'',items:(j.noticias||[]).filter(okNews),dates:(j.salidas||[]).filter(okNews)}}).catch(()=>{newsBad=true}).then(schedule))}
const dayTxt=(d,o)=>new Date(d+'T12:00:00').toLocaleDateString('es-ES',o);
const longDay=d=>dayTxt(d,{day:'numeric',month:'short',year:'numeric'});
const out=u=>' href="'+esc(u)+'" target="_blank" rel="noopener"';
const gTag=g=>'<span class="ntag">'+emblem(g)+esc(GNAME[g])+'</span>';
// Own illustration for each game (no official logos or characters). The id of the story seeds it, so each one differs.
function newsArt(n,kind){let seed=hash(n.id||n.t)||1;const rnd=(a=0,b=1)=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return a+(b-a)*seed/4294967296};
  const u='na'+kind+hash(n.id||n.t).toString(36),f=v=>v.toFixed(1),url=k=>'url(#'+u+k+')';
  const grad=(k,stops,x2=1,y2=1)=>'<linearGradient id="'+u+k+'" x1="0" y1="0" x2="'+x2+'" y2="'+y2+'">'+stops.map(([o,c,a=1])=>'<stop offset="'+o+'" stop-color="'+c+'" stop-opacity="'+a+'"/>').join('')+'</linearGradient>';
  const glow=(k,c,c2)=>'<radialGradient id="'+u+k+'"><stop offset="0" stop-color="'+c+'"/><stop offset=".45" stop-color="'+c2+'" stop-opacity=".55"/><stop offset="1" stop-color="'+c2+'" stop-opacity="0"/></radialGradient>';
  const P=(pts,fill,x='')=>'<polygon points="'+pts.map(p=>f(p[0])+','+f(p[1])).join(' ')+'" fill="'+fill+'"'+x+'/>';
  const circle=(x,y,r,fill,extra='')=>'<circle cx="'+f(x)+'" cy="'+f(y)+'" r="'+f(r)+'" fill="'+fill+'"'+extra+'/>';
  const cx=rnd(410,590),cy=rnd(190,260);let defs='<filter id="'+u+'b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7"/></filter>',g='';
  if(n.g==='pk'){defs+=grad('bg',[[0,'#050d33'],[.55,'#1b3ea8'],[1,'#07175a']])+grad('y',[[0,'#fff6a8'],[.45,'#ffd21f'],[1,'#f08a00']],.4,1)+grad('s',[[0,'#5b8bff',.55],[1,'#5b8bff',0]])+glow('gl','#ffe45c','#ffb400')
      +'<pattern id="'+u+'d" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="2" fill="#9fc0ff"/></pattern>'+grad('m',[[0,'#fff',1],[.7,'#fff',0]],1,-.3)+'<mask id="'+u+'mk"><rect width="800" height="450" fill="'+url('m')+'"/></mask>';
    g='<rect width="800" height="450" fill="'+url('bg')+'"/><rect width="800" height="450" fill="'+url('d')+'" opacity=".3" mask="'+url('mk')+'"/>';
    for(let i=0;i<7;i++){const a=rnd(0,6.28),w=rnd(.07,.2),R=900;g+=P([[cx,cy],[cx+Math.cos(a)*R,cy+Math.sin(a)*R],[cx+Math.cos(a+w)*R,cy+Math.sin(a+w)*R]],url('s'),' opacity="'+f(rnd(.3,.8))+'"')}
    g+=P([[0,450],[0,rnd(280,340)],[rnd(150,240),rnd(330,390)],[rnd(260,330),450]],'#0a1d6e')+P([[800,0],[rnd(520,600),0],[rnd(660,720),rnd(70,130)],[800,rnd(150,230)]],'#2f5fe0',' opacity=".55"')+circle(cx,cy,rnd(220,270),url('gl'),' opacity=".7"');
    const bolt=(x,y,k,rot,fill,extra='')=>'<g transform="translate('+f(x)+' '+f(y)+') rotate('+f(rot)+') scale('+f(k)+')"'+extra+'>'+P([[28,-190],[-82,22],[-14,22],[-46,190],[92,-44],[18,-44],[74,-190]],fill)+'</g>';
    g+=bolt(cx-rnd(190,250),cy+rnd(-60,60),rnd(.4,.6),rnd(-20,35),'#6f9bff',' opacity=".75" filter="'+url('b')+'"')+bolt(cx+rnd(150,200),cy+rnd(-70,70),rnd(.45,.62),rnd(-30,20),url('y'),' opacity=".85"');
    const rot=rnd(-28,34);g+=bolt(cx+14,cy+14,1.06,rot,'#030a2c',' opacity=".55"')+bolt(cx,cy,1.06,rot,url('y'))+bolt(cx-3,cy-5,.62,rot,'#fff',' opacity=".3"');
    for(let i=0;i<9;i++){const x=rnd(40,760),y=rnd(40,410),k=rnd(9,22);g+='<path d="M'+f(x)+' '+f(y)+'l'+f(k)+' '+f(-k*.7)+'l'+f(-k*.1)+' '+f(k*.6)+'l'+f(k)+' '+f(-k*.6)+'" fill="none" stroke="#fff3a0" stroke-width="'+f(rnd(1,2.6))+'" opacity="'+f(rnd(.35,.9))+'"/>'}}
  else if(n.g==='rb'){defs+=grad('bg',[[0,'#031316'],[.6,'#0a4a4c'],[1,'#04201f']])+grad('a',[[0,'#b9fff4'],[1,'#35c9bd']])+grad('c',[[0,'#2cb3a8'],[1,'#0d6c68']])+grad('e',[[0,'#0f6965'],[1,'#063230']])+grad('au',[[0,'#fff1bd'],[.5,'#d8ab48'],[1,'#8a641c']])+glow('gl','#7ff6e6','#14897f');
    g='<rect width="800" height="450" fill="'+url('bg')+'"/>'+circle(cx,cy,rnd(240,290),url('gl'),' opacity=".8"');
    const hex=(r,a)=>[0,1,2,3,4,5].map(i=>[cx+Math.cos(a+i*1.0472)*r,cy+Math.sin(a+i*1.0472)*r]),a0=rnd(0,1);
    [150,196,262,340].forEach((r,i)=>{g+=P(hex(r,a0+i*.13),'none',' stroke="'+url('au')+'" stroke-width="'+(i===1?2.4:1)+'" opacity="'+[.75,.55,.28,.16][i]+'"')});
    const gem=(x,y,w,h,rot,extra='')=>{const t=[0,-h/2],l=[-w/2,-h*.16],ri=[w/2,-h*.22],b=[w*.05,h/2],m=[w*.08,-h*.06];
      return '<g transform="translate('+f(x)+' '+f(y)+') rotate('+f(rot)+')"'+extra+'>'+P([t,l,m],url('a'))+P([t,m,ri],url('c'))+P([l,b,m],url('c'))+P([m,b,ri],url('e'))+P([t,ri,b,l],'none',' stroke="'+url('au')+'" stroke-width="2.2" stroke-linejoin="round"')+'<path d="M'+t+'L'+m+'L'+b+'M'+l+'L'+m+'L'+ri+'" fill="none" stroke="#eafffb" stroke-width=".9" opacity=".5"/></g>'};
    g+=gem(cx-rnd(250,310),cy+rnd(40,100),74,176,rnd(-34,-18),' opacity=".55" filter="'+url('b')+'"')+gem(cx+rnd(230,280),cy-rnd(40,100),60,140,rnd(18,40),' opacity=".6" filter="'+url('b')+'"')
      +gem(cx-rnd(105,135),cy+rnd(50,80),82,200,rnd(-30,-18))+gem(cx+rnd(105,140),cy+rnd(40,85),70,170,rnd(18,34))+gem(cx,cy,rnd(130,165),rnd(310,360),rnd(-9,9));
    for(let i=0;i<16;i++){const x=rnd(30,770),y=rnd(30,420),k=rnd(4,13),gold=i%3===0;g+=P([[x,y-k*1.7],[x+k*.7,y],[x,y+k],[x-k*.7,y]],gold?url('au'):url('a'),' opacity="'+f(rnd(.35,.9))+'"')}}
  else{defs+=grad('bg',[[0,'#14052b'],[.5,'#5c1408'],[1,'#c4470a']])+glow('gl','#fff3c2','#ff8a00')+'<radialGradient id="'+u+'o" cx=".38" cy=".34" r=".7"><stop offset="0" stop-color="#fffef0"/><stop offset=".4" stop-color="#ffd23f"/><stop offset=".8" stop-color="#ff7a00"/><stop offset="1" stop-color="#b92c00"/></radialGradient>';
    g='<rect width="800" height="450" fill="'+url('bg')+'"/>'+circle(cx,cy,rnd(270,330),url('gl'),' opacity=".75"');
    const base=rnd(0,6.28);// trails come from one side, like something flying
    for(let i=0;i<34;i++){const a=base+rnd(-.75,.75),len=rnd(230,640),w=rnd(5,24),bend=rnd(-70,70),x0=cx+Math.cos(a+1.57)*rnd(-55,55),y0=cy+Math.sin(a+1.57)*rnd(-55,55),x1=x0+Math.cos(a)*len,y1=y0+Math.sin(a)*len,mx=(x0+x1)/2+Math.cos(a+1.57)*bend,my=(y0+y1)/2+Math.sin(a+1.57)*bend,px=Math.cos(a+1.57)*w/2,py=Math.sin(a+1.57)*w/2;
      g+='<path d="M'+f(x0+px)+' '+f(y0+py)+'Q'+f(mx+px*.6)+' '+f(my+py*.6)+' '+f(x1)+' '+f(y1)+'Q'+f(mx-px*.6)+' '+f(my-py*.6)+' '+f(x0-px)+' '+f(y0-py)+'z" fill="'+['#ffd23f','#ff9a1f','#ff5a14','#fff1b0'][i%4]+'" opacity="'+f(rnd(.25,.75))+'"/>'}
    for(const [r,o] of [[112,.7],[158,.35],[225,.18]])g+='<ellipse cx="'+f(cx)+'" cy="'+f(cy)+'" rx="'+r+'" ry="'+f(r*rnd(.3,.5))+'" transform="rotate('+f(rnd(-35,35))+' '+f(cx)+' '+f(cy)+')" fill="none" stroke="#ffe7a3" stroke-width="2" opacity="'+o+'"/>';
    g+=circle(cx,cy,104,url('gl'))+circle(cx,cy,rnd(64,76),url('o'))+'<ellipse cx="'+f(cx-24)+'" cy="'+f(cy-28)+'" rx="22" ry="12" transform="rotate(-35 '+f(cx-24)+' '+f(cy-28)+')" fill="#fff" opacity=".6"/>';
    for(let i=0;i<28;i++)g+=circle(rnd(20,780),rnd(20,430),rnd(1,4.5),'#ffdf80',' opacity="'+f(rnd(.3,.95))+'"')}
  // thumbnails are cropped near the focal point, each with its own zoom and framing
  const size=rnd(250,430),within=(v,max)=>Math.max(0,Math.min(max,v)),box=kind==='t'?[within(cx-size*rnd(.25,.75),800-size),within(cy-size*rnd(.35,.65),450-size),size,size].map(f).join(' '):'0 0 800 450';
  return '<svg viewBox="'+box+'" preserveAspectRatio="xMidYMid slice" aria-hidden="true"'+(rnd()<.5?' style="transform:scaleX(-1)"':'')+'><defs>'+defs+'</defs>'+g+'</svg>'}
const leadHtml=n=>'<div class="in"><article class="lead"><a class="lead-art"'+out(n.u)+' tabindex="-1" aria-hidden="true">'+newsArt(n,'l')+(n.set?'<span class="lead-logo" data-logo="'+esc(n.set)+'"></span>':'')+'</a>'
  +'<div class="lead-txt"><p class="nkick">'+gTag(n.g)+'<time datetime="'+n.f+'">'+esc(longDay(n.f))+'</time></p><h2><a'+out(n.u)+'>'+esc(n.t)+'</a></h2><p class="deck">'+esc(n.x||'')+'</p>'
  +'<a class="readmore"'+out(n.u)+'>Leer en '+esc(n.s||'la fuente')+' <span aria-hidden="true">↗</span></a></div></article></div>';
const newsItem=n=>'<article class="nitem"><a'+out(n.u)+'><span class="nthumb">'+newsArt(n,'t')+'</span><span class="nkick">'+gTag(n.g)+'<time datetime="'+n.f+'">'+esc(longDay(n.f))+'</time></span><h3>'+esc(n.t)+'</h3><span class="ntext">'+esc(n.x||'')+'</span><span class="nsrc">'+esc(n.s||'')+' <span aria-hidden="true">↗</span></span></a></article>';
function relItem([s,k]){const when=k<0?'Ya a la venta':k===0?'hoy':k===1?'mañana':'faltan '+k+' días';
  return '<li'+(k<=0?' class="now"':'')+'><a'+out(s.u)+'><time datetime="'+s.f+'"><b>'+Number(s.f.slice(8))+'</b><span>'+esc(dayTxt(s.f,{month:'short'}).replace('.',''))+(s.f.slice(0,4)!==String(new Date().getFullYear())?' '+s.f.slice(0,4):'')+'</span></time>'
    +gTag(s.g)+'<strong>'+esc(s.t)+'</strong><small>'+esc(s.k||'')+'</small><em>'+when+'</em></a></li>'}
const relArrow=(d,t)=>'<button type="button" class="relgo" data-rel="'+d+'" aria-label="'+t+'" aria-disabled="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(d<0?'M15 5l-7 7 7 7':'M9 5l7 7-7 7')+'"/></svg></button>';
/* The arrows and the fade on the right only show while there are dates out of sight */
function relEnds(l){const max=l.scrollWidth-l.clientWidth,back=l.scrollLeft>2,on=l.scrollLeft<max-12;l.classList.toggle('more',on);
  l.parentNode.querySelector('.relnav').hidden=max<=2;l.parentNode.querySelectorAll('.relgo').forEach(b=>b.setAttribute('aria-disabled',String(!(b.dataset.rel<0?back:on))))}
const relSize=new ResizeObserver(E=>{for(const e of E)relEnds(e.target)});
function relSetup(rest){relSize.disconnect();const l=rest.querySelector('.rel');if(!l)return;
  l.addEventListener('scroll',()=>relEnds(l),{passive:true});relSize.observe(l);
  rest.querySelector('.relnav').onclick=e=>{const b=e.target.closest('.relgo');if(!b||b.getAttribute('aria-disabled')==='true')return;
    const w=l.firstElementChild.offsetWidth;l.scrollBy({left:b.dataset.rel*w*Math.max(1,Math.floor(l.clientWidth/w)),behavior:calm.matches?'auto':'smooth'})}}
function drawNews(){const top=$('newsTop'),rest=$('newsRest');
  if(newsBad){top.hidden=rest.hidden=true;return}
  if(!news){loadNews();return}
  const g=T.GAME(),mine=l=>l.filter(n=>g==='all'||n.g===g),of=g==='all'?'':' de '+GNAME[g];
  const L=mine(news.items).sort((a,b)=>b.f.localeCompare(a.f)),lead=L.find(n=>n.top)||L[0];
  top.hidden=!lead;if(lead&&setH(top,leadHtml(lead)))watch(top);
  const now=new Date(),today=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
  const S=mine(news.dates).map(s=>[s,Math.round((Date.parse(s.f)-today)/864e5)]).filter(x=>x[1]>=-14).sort((a,b)=>a[0].f.localeCompare(b[0].f)),more=L.filter(n=>n!==lead);
  const fresh=setH(rest,'<div class="in"><section aria-labelledby="relH"><div class="relhead"><h2 class="sech" id="relH">Próximas salidas</h2>'+(S.length?'<div class="relnav" hidden>'+relArrow(-1,'Fechas anteriores')+relArrow(1,'Más fechas')+'</div>':'')+'</div>'
    +(S.length?'<ol class="rel" tabindex="0" aria-label="Calendario de salidas">'+S.map(relItem).join('')+'</ol><p class="note">Fechas anunciadas; pueden variar según el país.</p>':'<p class="note">No hay salidas anunciadas'+esc(of)+' por ahora.</p>')+'</section>'
    +'<section aria-labelledby="moreH"><h2 class="sech" id="moreH">Más noticias</h2>'+(more.length?'<div class="nlist">'+more.map(newsItem).join('')+'</div>':'<p class="note">No hay '+(lead?'más ':'')+'noticias'+esc(of)+' por ahora.</p>')
    +(news.at?'<p class="note nfoot">Noticias revisadas el '+esc(longDay(news.at))+'</p>':'')+'</section></div>');
  if(fresh)relSetup(rest)}

/* ---- art: works by other people, free licence or public domain (arte.json, written by hand) ---- */
const okArt=o=>o&&o.t&&o.a&&o.lic&&typeof o.u==='string'&&o.u.startsWith('https://')&&/^img\/arte\/[a-z0-9-]+\.webp$/.test(o.img)&&o.w>0&&o.h>0&&(!o.licu||String(o.licu).startsWith('https://'));
const ART_G=[['','Todo'],['fantasia','Fantasía'],['clasico','Clásicos']];
let works=null,worksBad=false,worksP=null,artG='';
function loadArt(){return worksP||(worksP=fetch('arte.json').then(r=>{if(!r.ok)throw new Error(r.status);return r.json()})
  .then(j=>{works=(j.obras||[]).filter(okArt)}).catch(()=>{worksBad=true}).then(schedule))}
const artImg=(o,attr,src=o.img)=>'<img src="'+esc(src)+'" alt="'+esc(o.t+', de '+o.a)+'" width="'+(+o.w)+'" height="'+(+o.h)+'" decoding="async"'+attr+'>';
const artCard=o=>'<button type="button" class="artcard" data-art="'+works.indexOf(o)+'">'+artImg(o,' loading="lazy"',o.img.replace('img/arte/','img/arte/mini/'))/* card: small copy, the big view keeps the original */+'<span class="at">'+esc(o.t)+'</span><span class="aa">'+esc(o.a)+'</span><span class="al">'+esc(o.lic)+'</span></button>';
const artIn=$('artIn');
artIn.innerHTML='<h2 class="vtitle" id="artH">Arte</h2><p class="artintro">Obras de artistas que se pueden compartir: con licencia libre o de dominio público. No son arte oficial de Pokémon, Riftbound ni Dragon Ball.</p>'
  +'<div class="chips" id="artChips" role="group" aria-label="Filtrar obras">'+ART_G.map(([k,t])=>'<button type="button" data-g="'+k+'" aria-pressed="'+!k+'">'+t+'</button>').join('')+'</div><div id="artList"></div>';
function drawArt(){const box=$('artList');
  if(worksBad){setH(box,'<div class="state">No se pudieron cargar las obras. Revisa la conexión. <button type="button" id="artRetry">Reintentar</button></div>');return}
  if(!works){setH(box,'<div class="state">Cargando las obras…</div>');loadArt();return}
  $('artChips').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.g===artG)));
  const L=works.filter(o=>!artG||o.g===artG);
  setH(box,L.length?'<div class="artgrid">'+L.map(artCard).join('')+'</div>':'<div class="state">Todavía no hay obras aquí.</div>')}
const artDlg=sheet('artDlg','artT');
function openArt(o){
  artDlg.innerHTML=closeX+'<div class="shbody">'+artImg(o,' class="artbig" style="width:min(100%,'+(60*o.w/o.h).toFixed(1)+'dvh)"')
    +'<h2 id="artT" tabindex="-1" autofocus>'+esc(o.t)+'</h2><p class="note">'+esc([o.a,o.f].filter(Boolean).join(' · '))+'</p>'+(o.x?'<p>'+esc(o.x)+'</p>':'')
    +'<p class="note artlink">Licencia: '+(o.licu?'<a'+out(o.licu)+'>'+esc(o.lic)+'</a>':esc(o.lic))+'</p>'+(o.s||o.mod?'<p class="note">'+esc([o.s&&'Fuente: '+o.s+'.',o.mod].filter(Boolean).join(' '))+'</p>':'')
    +'<a class="pri wide"'+out(o.u)+'>Ver la obra original ↗</a></div>';
  artDlg.showModal()}
artIn.addEventListener('click',e=>{
  if(e.target.closest('#artRetry')){worksBad=false;worksP=null;drawArt();return}
  const chip=e.target.closest('#artChips [data-g]');if(chip){artG=chip.dataset.g;drawArt();return}
  const b=e.target.closest('[data-art]');if(b&&works[b.dataset.art])openArt(works[b.dataset.art])});

/* ---- profile and photo ---- */
// Table "avatares" (supabase/cartuka.sql): one small JPEG per account, also readable by whoever opens that public collection
const okPhoto=d=>typeof d==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(d)?d:null;
let photo=null,photoLocal=false;
const photoOf=async id=>{const {data,error}=await T.sb.from('avatares').select('foto').eq('user_id',id).maybeSingle();if(error)throw error;return okPhoto(data?.foto)};
async function photoOpen(){
  if(T.me)try{photo=await photoOf(T.me.id);const l=okPhoto(localGet('tcg-avatar'));if(l&&!photo)await photoSave(l);else if(l)localSet('tcg-avatar',null)}
    catch(e){if(noTable(e)){photoLocal=true;photo=okPhoto(localGet('tcg-avatar'))}else console.warn('avatares',e)}
  drawAvatar();
  if(ro()&&T.owner)try{const d=await photoOf(T.owner);if(d&&!$('whoLine').querySelector('.av'))$('whoLine').insertAdjacentHTML('afterbegin','<span class="av" aria-hidden="true"><img src="'+d+'" alt=""></span>')}catch(e){if(!noTable(e))console.warn('avatares',e)}}
async function photoSave(d){
  if(!photoLocal){const t=T.sb.from('avatares'),{error}=await(d?t.upsert({user_id:T.me.id,foto:d}):t.delete().eq('user_id',T.me.id));
    if(!error){photo=d;localSet('tcg-avatar',null);return true}
    if(!noTable(error)){console.warn('avatares',error);return false}photoLocal=true}
  if(!localSet('tcg-avatar',d))return false;photo=d;return true}
const PERSON='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="4"/><path d="M4.500 20c1-4 4-5.500 7.500-5.500s6.500 1.500 7.500 5.500"/></svg>';
function drawAvatar(){const me=T.me,name=me?(T.prof?.slug||me.email||'?'):'',im=photo;
  const h=im?'<img src="'+esc(im)+'" alt="">':me?'<span class="ini" style="--h:'+hash(me.id+name)%360+'">'+esc(name.charAt(0).toUpperCase())+'</span>':PERSON;
  setH($('avTop'),h);setH($('avBig'),h);$('avDel').hidden=!im;$('pvPhoto').hidden=!me;$('pvNote').hidden=!me;$('pvNote').textContent=photoLocal?'La foto se guarda solo en este dispositivo y solo la ves tú.':'Si tu colección es visible para otros, quien la abra verá tu foto.'}
function drawProfile(){const me=T.me,viewing=ro()?($('whoLine').textContent||''):'';
  $('pvName').textContent=me?(T.prof?.slug?'@'+T.prof.slug:'Tu perfil'):'Visitante';
  $('pvSub').textContent=me?(viewing?'Estás viendo la '+viewing.charAt(0).toLowerCase()+viewing.slice(1)+'.':(T.prof?.slug?'':'Todavía no tienes nombre de usuario.')):(viewing?viewing+'.':'Entra para tener tu colección.');
  let n=0,d=0,v=0;for(const c of T.cards.values()){if(!T.shown(c))continue;const q=+c.qty||1,x=T.pick(c);n+=q;d++;if(x)v+=x.v*q}
  setH($('pvStats'),[[T.loaded?N(n):'—',n===1?'carta':'cartas'],[T.loaded?N(d):'—','distintas'],[T.loaded?fmt(v):'—',viewing?'valor de la colección':'valor']].map(([a,b])=>'<div><b>'+esc(a)+'</b><span>'+esc(b)+'</span></div>').join(''));
  drawAvatar()}
const crop=sheet('cropDlg','cropT');
let cr=null;
function avErr(t){$('avErr').textContent=t;if(t&&route.view!=='perfil')T.toast(t)}
$('avFile').addEventListener('change',()=>{const f=$('avFile').files[0];$('avFile').value='';if(!f)return;avErr('');
  if(f.type&&!f.type.startsWith('image/'))return avErr('Ese archivo no es una imagen. Elige una foto.');
  if(f.size>15*1024*1024)return avErr('La foto pesa más de 15 MB. Elige una más pequeña.');
  const url=URL.createObjectURL(f),img=new Image();
  img.onerror=()=>{URL.revokeObjectURL(url);avErr('No se pudo abrir ese archivo como imagen. Prueba con otra foto.')};
  img.onload=()=>openCrop(img,url);img.src=url});
function openCrop(img,url){
  crop.innerHTML=closeX+'<div class="shbody"><h2 id="cropT" tabindex="-1" autofocus>Ajusta tu foto</h2><div class="crop" id="cropBox" tabindex="0" role="application" aria-label="Mueve la foto arrastrando o con las flechas"></div>'
    +'<label class="zoom">Zoom<input type="range" id="cropZ" min="1" max="4" step="0.01" value="1"></label><p class="note">Arrastra para colocarla dentro del círculo.</p><div class="btns"><button type="button" data-close>Cancelar</button><button type="button" class="pri" id="cropOk">Guardar</button></div></div>';
  crop.showModal();const box=$('cropBox');img.alt='';img.draggable=false;box.appendChild(img);
  const S=box.clientWidth,base=S/Math.min(img.naturalWidth,img.naturalHeight);cr={x:0,y:0,z:1};
  const paint=()=>{const k=base*cr.z,w=img.naturalWidth*k,h=img.naturalHeight*k,mx=(w-S)/2,my=(h-S)/2;cr.x=Math.max(-mx,Math.min(mx,cr.x));cr.y=Math.max(-my,Math.min(my,cr.y));
    img.style.width=w+'px';img.style.height=h+'px';img.style.transform='translate('+(cr.x-mx)+'px,'+(cr.y-my)+'px)'};
  paint();let drag=null;
  box.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY};try{box.setPointerCapture(e.pointerId)}catch(_){}};
  box.onpointermove=e=>{if(!drag)return;cr.x+=e.clientX-drag.x;cr.y+=e.clientY-drag.y;drag={x:e.clientX,y:e.clientY};paint()};
  box.onpointerup=box.onpointercancel=()=>drag=null;
  box.onkeydown=e=>{const d={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]}[e.key];if(d){e.preventDefault();cr.x+=d[0];cr.y+=d[1];paint()}};
  $('cropZ').oninput=()=>{const z=+$('cropZ').value,r=z/cr.z;cr.x*=r;cr.y*=r;cr.z=z;paint()};
  $('cropOk').onclick=async()=>{const b=$('cropOk');if(b.disabled)return;b.disabled=true;const k=base*cr.z,side=S/k,sx=(img.naturalWidth-side)/2-cr.x/k,sy=(img.naturalHeight-side)/2-cr.y/k,cv=document.createElement('canvas');cv.width=cv.height=256;
    const g=cv.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,256,256);g.drawImage(img,sx,sy,side,side,0,0,256,256);
    let d=cv.toDataURL('image/jpeg',.85);if(d.length>90000)d=cv.toDataURL('image/jpeg',.6);const ok=await photoSave(d);crop.close();if(ok){drawAvatar();T.toast('Foto guardada.')}else avErr('No se pudo guardar la foto. Revisa la conexión y prueba otra vez.')};
  crop.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true})}
$('avDel').onclick=async()=>{avErr('');if(await photoSave(null))drawAvatar();else avErr('No se pudo quitar la foto. Prueba otra vez.')};

/* ---- install on the phone (app.webmanifest) ---- */
// Android browsers may offer their own install dialog (beforeinstallprompt); iPhone and iPad never do, so they get the steps
const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const IOS=/iPhone|iPad|iPod/.test(navigator.userAgent)||/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1,ANDROID=/Android/.test(navigator.userAgent);
let offer=null;
const canInstall=()=>!installed()&&(IOS||ANDROID);
addEventListener('beforeinstallprompt',e=>{if(!ANDROID)return;e.preventDefault();offer=e});
addEventListener('appinstalled',()=>{offer=null;T.toast('Cartuka ya está en tu pantalla de inicio.')});
const inst=sheet('instDlg','instT');
const STEPS=IOS?['Abre esta página en <b>Safari</b>.','Toca <b>Compartir</b>, el cuadrado con una flecha hacia arriba. Si no lo ves, está dentro del botón <b>···</b>.','Elige <b>Añadir a pantalla de inicio</b>. Quizá tengas que bajar o tocar <b>Ver más</b>.','Si sale la opción de abrirla como app, déjala activada. Toca <b>Añadir</b>.']
  :['Abre esta página en <b>Chrome</b>.','Toca el menú <b>⋮</b>, arriba a la derecha.','Elige <b>Instalar aplicación</b> o <b>Añadir a pantalla de inicio</b> y confirma.'];
function install(){if(offer){const o=offer;offer=null;o.prompt().catch(()=>steps());return}steps()}
function steps(){inst.innerHTML=closeX+'<div class="shbody"><img class="insticon" src="img/icono-192.png" alt="" width="76" height="76"><h2 id="instT" tabindex="-1" autofocus>Instala Cartuka</h2><p class="note">Tendrás su icono y se abrirá a pantalla completa, como una app. Es gratis.</p>'
    +'<ol class="steps">'+STEPS.map(t=>'<li><span>'+t+'</span></li>').join('')+'</ol><p class="note">La primera vez quizá tengas que volver a entrar en tu cuenta. Necesita internet.</p></div>';
  inst.showModal()}

/* ---- quick menu of the picture in the top bar ---- */
const uMenu=$('userMenu'),uSum=uMenu.querySelector('summary');
const UI={alias:'<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
  photo:'<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.500" r="3.500"/>',
  conf:'<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  theme:'<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',join:'<circle cx="10" cy="8.5" r="4"/><path d="M3 20c.8-4 3.500-5.500 7-5.500 1.200 0 2.300.2 3.200.6M18 14v6M15 17h6"/>',
  mine:'<rect x="8" y="5" width="11" height="15" rx="2"/><path d="M5 17.500 3.600 8.200a2 2 0 0 1 1.300-2.200"/>',
  inst:'<rect x="6" y="3" width="12" height="18" rx="2.5"/><path d="M12 7.5v7M9 12l3 3 3-3"/>',
  out:'<path d="M14 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8M10 12h11M17 8l4 4-4 4"/>'};
function drawMenu(){const me=T.me;$('umWho').textContent=me?(T.prof?.slug?'@'+T.prof.slug:me.email||'Tu cuenta'):'Visitante';
  const L=ro()?[...(me?[['mine','Ir a mi colección']]:[]),['theme','Tema claro / oscuro'],...(me?[['out','Salir']]:[['join','Crear cuenta'],['out','Entrar']])]
    :me?[['alias','Cambiar alias'],['photo','Cambiar foto de perfil'],['conf','Configuración'],['out','Salir']]:[['conf','Configuración'],['out','Entrar']];
  if(canInstall())L.splice(-1,0,['inst','Instalar en el móvil']);
  uMenu.querySelectorAll('button').forEach(b=>b.remove());
  uMenu.querySelector('.gmenu').insertAdjacentHTML('beforeend',L.map(([k,t])=>'<button type="button" data-u="'+k+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+UI[k]+'</svg><span>'+t+'</span></button>').join(''))}
uMenu.addEventListener('toggle',()=>{if(uMenu.open)$('gamePick').open=false});
$('gamePick').addEventListener('toggle',()=>{if($('gamePick').open)uMenu.open=false});
// The file picker only opens inside the tap itself, so nothing here waits
uMenu.addEventListener('click',e=>{const k=e.target.closest('[data-u]')?.dataset.u;if(!k)return;uMenu.open=false;
  if(k==='alias')$('acctBtn2').click();
  else if(k==='photo')$('avFile').click();
  else if(k==='out')$('acctBtn').click();
  else if(k==='theme')document.querySelector('.themeBtn').click();
  else if(k==='join')openLogin(true);
  else if(k==='inst')install();
  else if(k==='mine')location.href=BASE;
  else if(route.view==='perfil')$('setBox').scrollIntoView({block:'center'});
  else{pos.delete('perfil');location.hash='perfil';addEventListener('hashchange',()=>$('setBox').scrollIntoView({block:'center'}),{once:true})}});
document.addEventListener('click',e=>{if(uMenu.open&&!uMenu.contains(e.target))uMenu.open=false});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&uMenu.open){uMenu.open=false;uSum.focus()}});

/* ---- views and navigation ---- */
// Visitors (no account, or someone else's collection) only have Inicio and Colección. Any other address, and the bare one, opens Colección.
const VISIT=['inicio','arte','coleccion'];
const here=()=>{const h=location.hash.slice(1);return T.booted&&ro()&&!VISIT.includes(h)?'coleccion':h||'inicio'};
function parse(){const h=here();let m;
  if(h==='catalogo')return{view:'catalogo',sub:'list',id:''};
  if(h==='sellados')return{view:'catalogo',sub:'sealed',id:''};
  if(h==='deseos')return{view:'catalogo',sub:'wants',id:''};
  if(h==='arte')return{view:'arte',sub:'',id:''};
  if(m=h.match(/^(serie|set)-([a-z0-9-]+)$/))return{view:'catalogo',sub:m[1],id:m[2]};
  return{view:h==='coleccion'||h==='perfil'?h:'inicio',sub:'',id:''}}
function draw(){if(!T.booted)return;computeOwn();const v=route.view;
  if(v==='inicio'){loadMeta();drawNews()}
  else if(v==='arte')drawArt();
  else if(v==='perfil')drawProfile();
  else if(v==='catalogo'){loadMeta();if(needsDb()&&!dbLoaded())T.loadDb();const sealedOn=route.sub==='sealed',wantsOn=route.sub==='wants',inner=route.sub==='serie'||route.sub==='set';
    $('catHead').hidden=inner;$('catCards').hidden=sealedOn||wantsOn;$('catSealed').hidden=!sealedOn;$('catWants').hidden=!wantsOn;
    $('tabCards').setAttribute('aria-selected',String(!sealedOn&&!wantsOn));$('tabWants').setAttribute('aria-selected',String(wantsOn));$('tabSealed').setAttribute('aria-selected',String(sealedOn));
    $('catList').hidden=route.sub!=='list';$('catSerie').hidden=route.sub!=='serie';$('catSet').hidden=route.sub!=='set';
    if(sealedOn)drawSealed();else if(wantsOn)drawWants();else if(route.sub==='list'){drawMySets();drawList();drawSearch()}else if(route.sub==='serie')drawSerie();else drawSet()}
  drawAvatar()}
let pending=0;const schedule=()=>{if(!pending)pending=requestAnimationFrame(()=>{pending=0;draw()})};
// Each view keeps its own scroll position
const pos=new Map();let cur=null,depth=0;
history.scrollRestoration='manual';
function apply(){const h=here();if(T.booted&&h!==(location.hash.slice(1)||'inicio'))history.replaceState(history.state,'','#'+h);if(cur===h)return;if(cur!==null)pos.set(cur,scrollY);const first=cur===null;cur=h;
  const prev=route;route=parse();root.dataset.view=route.view;
  if(route.sub==='set'&&prev.id!==route.id){setFilter='all';setSig=''}
  if(route.sub!==prev.sub){moreIO?.disconnect();setSig='';sealGame=''}
  const mark=(sel,on)=>document.querySelectorAll(sel).forEach(a=>on(a)?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
  // Art lives inside Inicio: its bottom tab stays marked
  mark('.tabbar [data-tab]',a=>a.dataset.tab===(route.view==='arte'?'inicio':route.view));
  mark('.homenav a',a=>a.getAttribute('href')==='#'+route.view);
  for(const d of document.querySelectorAll('dialog[open]'))d.close();
  draw();if(!first)scrollTo(0,pos.get(h)||0)}
addEventListener('hashchange',apply);
addEventListener('popstate',e=>{if(e.state&&e.state.d!=null)depth=e.state.d;apply()});
addEventListener('hashchange',()=>{if(!history.state||history.state.d==null){depth++;history.replaceState({d:depth},'')}});
$('tabbar').addEventListener('click',e=>{const a=e.target.closest('a[data-tab]');if(!a)return;if(location.hash===a.getAttribute('href')||!location.hash&&a.dataset.tab==='inicio'){e.preventDefault();scrollTo({top:0,behavior:calm.matches?'auto':'smooth'})}
  else if(a.dataset.tab!==route.view)pos.delete(a.getAttribute('href').slice(1))});
// The magnifier of the top bar: the search box of the catalogue, from any screen. All inside the tap, or phones keep the keyboard closed
const find=t=>{if(location.hash!=='#catalogo'){pos.delete('catalogo');location.hash='catalogo';apply()}scrollTo(0,0);const q=$('catQ');if(t){q.value=t;drawSearch()}else{q.focus({preventScroll:true});q.select()}};
$('topFind').onclick=()=>find();
$('tabAdd').onclick=()=>$('addBtn').click();
let game=T.GAME();
window.TCGapp={yearOf,find,pics:watch,serieEs:k=>SERIES_ES[k]||k,start(){root.classList.add('app-on');history.replaceState({d:0},'');cur=null;apply();drawMenu();sealedOpen();wantsOpen();photoOpen()},want:c=>W.get(c.setId+'|'+c.num),owned:c=>!!own.get(c.setId)?.get(c.num),wishSheet,
  refresh(){const g=T.GAME();if(g!==game){game=g;setSig='';sealGame='';
      // a set or series of another game: back to the list
      if((route.sub==='set'&&!sets().some(s=>slug(s[0])===route.id))||(route.sub==='serie'&&!series().some(x=>slug(x.k)===route.id)))location.hash='catalogo'}
    schedule()}};
apply();if(T.booted)window.TCGapp.start();
})();
