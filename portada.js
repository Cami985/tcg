// Landing page demo: cards fly into an example collection, their prices pop up and the total counts.
// Only loaded by wireLanding() in index.html. Names and prices are made up.
(function(){
  const demo=document.getElementById('lDemo'),landing=document.getElementById('landing');if(!demo||!landing)return;
  const CARDS=[['mono','Rey Mono',48,6],['dragon','Rey Dragón',126.5,12],['zorro','Dama zorro',32.9,-3],
    ['fuego','Fuego de zorro',74,4],['pulpo','Gran pulpo',18.5,-2],['yokai','Yōkai lancero',9.75,8]];
  const slots=[...demo.querySelectorAll('.lslot')],totalEl=demo.querySelector('#lTotal'),countEl=demo.querySelector('#lCount');
  const wide=matchMedia('(min-width:900px)'),still=matchMedia('(prefers-reduced-motion:reduce)');
  const money=new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'});
  let run=0,total=0,count=0,paused=false;

  const showTotal=v=>{totalEl.textContent=money.format(v)};
  const showCount=n=>{count=n;countEl.textContent=n+(n===1?' carta':' cartas')};
  // A wait that only advances while the demo is visible; false once a restart has made this run obsolete
  const wait=(ms,id)=>new Promise(ok=>{const step=()=>{if(id!==run)return ok(false);if(ms<=0)return ok(true);if(!paused)ms-=50;setTimeout(step,50)};step()});
  async function countTo(v,id){const from=total;total=v;for(let i=1;i<=12;i++){if(!await wait(50,id))return;showTotal(from+(v-from)*(1-(1-i/12)**3))}}

  function card([file,name]){const el=document.createElement('div');el.className='lcard';
    el.innerHTML='<div class="lfront"><img src="img/portada/'+file+'.webp" alt="" width="340" height="475"><span class="lname">'+name+'</span></div><div class="lback"></div>';
    return el}
  function price([,,value,change]){const el=document.createElement('span'),i=document.createElement('i');
    el.append(money.format(value));i.textContent=(change<0?'▼ ':'▲ ')+Math.abs(change)+' %';if(change<0)i.className='down';el.append(i);return el}
  function clear(){for(const s of slots){s.firstElementChild.replaceChildren();s.firstElementChild.style.zIndex='';s.lastElementChild.replaceChildren()}total=0;showTotal(0);showCount(0)}

  // The card leaves the bottom right corner of the panel back up, and turns face up on the way to its slot
  async function deal(data,slot,id){
    const [bed,tag]=slot.children,el=card(data);
    await el.querySelector('img').decode?.().catch(()=>{});if(id!==run)return;
    bed.append(el);bed.style.zIndex=2;
    const a=demo.getBoundingClientRect(),b=bed.getBoundingClientRect();
    const fly=el.animate([{transform:`translate(${a.right-b.right-8}px,${a.bottom-b.bottom-8}px) perspective(700px) rotateY(180deg) scale(.85)`},
      {transform:'translate(0,0) perspective(700px) rotateY(0deg) scale(1)'}],{duration:900,easing:'cubic-bezier(.5,.1,.3,1)'});
    // The fade goes on each face: an animated opacity on the card itself would flatten the 3D and hide its back
    const fades=[...el.children].map(f=>f.animate([{opacity:0},{opacity:1}],{duration:150}));
    if(paused)[fly,...fades].forEach(x=>x.pause());
    if(!await wait(900,id))return;
    bed.style.zIndex='';el.classList.add('lit');
    const p=price(data);tag.append(p);p.animate([{opacity:0,transform:'translateY(-6px) scale(.8)'},{opacity:1,transform:'none'}],{duration:300,easing:'ease-out'});
    showCount(count+1);countTo(total+data[2],id)}

  async function play(id){
    for(let round=0;;round++){
      const list=wide.matches?CARDS:round%2?CARDS.slice(3):CARDS.slice(0,3);
      if(!await wait(300,id))return;
      for(let i=0;i<list.length;i++){deal(list[i],slots[i],id);if(!await wait(1300,id))return}
      if(!await wait(4000,id))return;
      for(const el of demo.querySelectorAll('.lcard,.lprice span'))el.animate([{opacity:1},{opacity:0}],{duration:500,fill:'forwards'});
      countTo(0,id);if(!await wait(650,id))return;
      clear()}}

  // Also on screen-size or motion-preference changes. Reduced motion: the finished collection, still.
  function restart(){const id=++run;clear();
    if(!still.matches)return play(id);
    const list=wide.matches?CARDS:CARDS.slice(0,3);
    list.forEach((c,i)=>{slots[i].firstElementChild.append(card(c));slots[i].lastElementChild.append(price(c));total+=c[2]});
    showTotal(total);showCount(list.length)}

  function pause(){const p=document.hidden||!!document.querySelector('dialog[open]');if(p===paused)return;paused=p;
    landing.classList.toggle('lpaused',p);
    for(const a of demo.getAnimations?.({subtree:true})||[]){if(p&&a.playState==='running')a.pause();else if(!p&&a.playState==='paused')a.play()}}
  document.addEventListener('visibilitychange',pause);
  new MutationObserver(pause).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
  wide.addEventListener?.('change',restart);still.addEventListener?.('change',restart);
  pause();restart();
})();
