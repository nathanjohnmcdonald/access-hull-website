// Live results for the home connectivity survey from /api/home-results.php (totals only, small groups held back).
(function(){
  const $=id=>document.getElementById(id);
  const META=JSON.parse($('hr-meta').textContent);
  const sel=$('hr-ward');let MIN=10;
  // For grid questions, chart the share giving these answers
  const BAD={bbRate:['Poor','Very poor'],signal:['Poor','None'],conf:['Not confident',"Can't do it"]};
  const BADLABEL={bbRate:'Share rating it poor or very poor',signal:'Share with poor or no signal',conf:'Share not confident or unable'};

  function bars(el,obj,keepOrder){
    el.innerHTML='';
    let list=Object.entries(obj);if(!keepOrder)list.sort((a,b)=>b[1]-a[1]);
    list.forEach(([label,p])=>{
      const r=document.createElement('div');r.className='sr-row';r.title=`${label}: ${p}%`;
      const l=document.createElement('span');l.className='sr-l';l.textContent=label;
      const t=document.createElement('span');t.className='sr-track';const b=document.createElement('i');b.style.width=p+'%';t.appendChild(b);
      const v=document.createElement('span');v.className='sr-v';v.textContent=p+'%';
      r.append(l,t,v);el.appendChild(r)});
  }
  function card(id,res){
    const c=document.querySelector(`.sr-card[data-q="${id}"]`);if(!c)return;
    const m=META[id],note=c.querySelector('.sr-note'),box=c.querySelector('.sr-bars');
    if(m.type==='matrix'){
      const rows=Object.entries(res||{}).filter(([,v])=>v);
      if(!rows.length){note.textContent=`Shown once ${MIN} homes have answered.`;box.innerHTML='';return}
      if(BAD[id]){
        const o={};rows.forEach(([r,v])=>o[r]=BAD[id].reduce((s,k)=>s+(v.dist[k]||0),0));
        note.textContent=BADLABEL[id];bars(box,o,true);
      }else{ // devices: share of homes with at least one
        const o={};rows.forEach(([r,v])=>o[r]=100-(v.dist['0']||0));
        note.textContent='Share of homes with at least one';bars(box,o);
      }
      return;
    }
    if(!res){note.textContent=`Shown once ${MIN} homes have answered.`;box.innerHTML='';return}
    note.textContent=`${res.n.toLocaleString('en-GB')} homes answered`+(m.type==='multi'?'; they could choose more than one':'');
    bars(box,res.dist,m.type==='single');
  }

  let mapBuilt=false;const wardPath={};
  function buildMap(){
    const svg=$('hr-map');if(typeof GEO==='undefined'){$('hr-mapcard').hidden=true;return}
    svg.setAttribute('viewBox',`0 0 ${GEO.W} ${GEO.H}`);const NS='http://www.w3.org/2000/svg';
    Object.entries(GEO.wards).forEach(([n,g])=>{const p=document.createElementNS(NS,'path');p.setAttribute('d',g.d);p.setAttribute('class','sr-ward');const t=document.createElementNS(NS,'title');p.appendChild(t);p.addEventListener('click',()=>{if(by[n]>=MIN){sel.value=n;load()}});svg.appendChild(p);wardPath[n]=p});
    mapBuilt=true;
  }
  let by={};
  function map(){
    if(!mapBuilt)buildMap();
    const max=Math.max(MIN,...Object.values(by));
    Object.entries(wardPath).forEach(([w,p])=>{const n=by[w]||0;let fill='var(--soft)';
      if(n>=MIN){const k=Math.min(4,Math.floor((n-MIN)/Math.max(1,(max-MIN+1))*5));fill=`var(--c${k+1})`}
      p.setAttribute('fill',fill);p.style.cursor=n>=MIN?'pointer':'default';p.setAttribute('stroke-width',w===sel.value?'3':'');p.style.stroke=w===sel.value?'var(--fg)':'';
      p.firstChild.textContent=n>=MIN?`${w}: ${n} homes (click to filter)`:`${w}: fewer than ${MIN} homes`});
    $('hr-leg').innerHTML=`<span><i style="background:var(--soft)"></i>Fewer than ${MIN}</span><span><i style="background:var(--c1)"></i>${MIN}</span><span class="sr-ramp"><i style="background:var(--c2)"></i><i style="background:var(--c3)"></i><i style="background:var(--c4)"></i><i style="background:var(--c5)"></i></span><span>${max} homes</span>`;
  }

  function sum(res,keys){return res?keys.reduce((s,k)=>s+(res.dist[k]||0),0):null}
  function render(d){
    MIN=d.min||10;by=d.wards||{};
    const cur=sel.value;sel.length=1;Object.keys(by).forEach(w=>sel.add(new Option(w,w)));sel.value=d.ward||'';
    if(cur&&!d.ward)sel.value='';
    const N=d.total,place=d.ward||'Hull';
    $('hr-upd').textContent=N?`${N.toLocaleString('en-GB')} home${N===1?'':'s'} in ${place} · updated ${new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}`:'';
    $('hr-empty').hidden=d.enough;$('hr-body').hidden=!d.enough;
    if(!d.enough){$('hr-empty').querySelector('h2').textContent=N?'Results coming soon':'No responses yet';$('hr-empty').querySelector('p').textContent=N?`Results appear once ${MIN} homes have taken part, so no one can be identified. ${N} so far.`:`Results will appear here once ${MIN} homes have taken part.`;return}
    const q=d.q,pc=v=>v==null?'–':v+'%';
    const indoor=q.signal&&q.signal['Inside your home'];
    const k=[[N.toLocaleString('en-GB'),'homes have taken part'],
      [pc(sum(q.bb,['No, we use mobile phone data only','No, we have no internet at home at all'])),'have no home internet'],
      [pc(indoor?sum(indoor,['Poor','None']):null),'have poor or no mobile signal indoors'],
      [pc(sum(q.tradeoffs,['Cut back on food, heating or other essentials'])),'cut back on essentials to stay connected'],
      [d.speed?d.speed.median+' Mbps':'–','typical download speed (speed tests)']];
    $('hr-kpis').innerHTML='';k.forEach(([b,s])=>{const li=document.createElement('li');const bb=document.createElement('b');bb.textContent=b;const ss=document.createElement('span');ss.textContent=s;li.append(bb,ss);$('hr-kpis').appendChild(li)});
    Object.keys(META).forEach(id=>{if(id in q)card(id,q[id])});
    map();
  }
  let failed=false;
  function load(){
    const w=sel.value;
    fetch('/api/home-results.php'+(w?'?ward='+encodeURIComponent(w):''),{cache:'no-store'}).then(r=>r.json()).then(d=>{if(!d.ok)throw 0;failed=false;render(d)}).catch(()=>{
      if(!failed)$('hr-upd').textContent='Live updates are paused. Refresh the page to try again.';failed=true});
  }
  sel.addEventListener('change',load);
  load();setInterval(()=>{if(!document.hidden)load()},60000);
})();
