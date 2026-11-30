// Home connectivity survey: steps, "skip to" rules and checks, sent to /api/home-survey.php.
// Answers are anonymous; contact details are only sent when someone asks to be contacted.
(function(){
  const $=id=>document.getElementById(id);
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const form=$('hs'),out=$('hs-out'),steps=[...form.querySelectorAll('.step')],items=[...$('hs-steps').children];
  const qs=[...form.querySelectorAll('.hs-q')];

  // Read one answer by question id (radio, checkbox list, matrix, text or select)
  function answer(id){
    const el=form.querySelector(`.hs-q[data-q="${id}"]`);if(!el)return '';
    if(el.querySelector('.sv-matrix')){const o={};el.querySelectorAll('.sv-mrow[role=radiogroup]').forEach((r,i)=>{const c=r.querySelector('input:checked');if(c)o[r.getAttribute('aria-label')]=c.value});return o}
    const boxes=el.querySelectorAll('input[type=checkbox]');if(boxes.length)return [...boxes].filter(b=>b.checked).map(b=>b.value);
    const r=el.querySelector('input[type=radio]:checked');if(r)return r.value;
    const f=el.querySelector('input:not([type=radio]),select,textarea');return f?f.value.trim():'';
  }
  const visible=el=>!el.hidden;

  // "Skip to" rules: show a question only when the earlier answer matches
  function applyRules(){
    qs.forEach(el=>{
      const c=el.dataset.cond;if(!c)return;const r=JSON.parse(c);const a=answer(r.id);
      const on=r.in?r.in.includes(a):r.startsWith?String(a).startsWith(r.startsWith):true;
      el.hidden=!on;
    });
    $('hs-contact').hidden=answer('contactMe')!=='Yes, please';
  }
  form.addEventListener('change',applyRules);

  // "None" answers can't be combined with others; "pick up to N" limits
  const EXCL=/^(None|No problems|No one needs|Nothing wrong|Not interested|We don't need|Prefer not)/;
  form.querySelectorAll('.sv-chk').forEach(box=>box.addEventListener('change',e=>{
    const t=e.target;if(!t.checked)return;const excl=EXCL.test(t.value);
    box.querySelectorAll('input').forEach(x=>{if(x!==t&&(excl||EXCL.test(x.value)))x.checked=false});
    const max=+box.dataset.max;if(max){const on=[...box.querySelectorAll('input:checked')];if(on.length>max){t.checked=false;out.className='pq-out err';out.textContent=`Please pick up to ${max}.`}}
  }));

  // ---- steps ----
  let cur=0;
  const err=(m,el)=>{out.textContent=m;out.className='pq-out err';if(el&&el.focus)el.focus();return false};
  function check(i){
    const s=steps[i];
    if(i===0&&answer('consent')==='No')return err('No problem. You can close this page; nothing has been saved.');
    for(const box of s.querySelectorAll('[data-required]')){
      const g=box.closest('.hs-q');if(!visible(g))continue;
      if(!box.querySelector('input:checked'))return err('Please answer: '+g.querySelector('.gl').firstChild.textContent,box.querySelector('input'));
    }
    if(i===1&&answer('postcode')&&!/^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i.test(answer('postcode')))return err('That postcode doesn’t look right. Please check it, or leave it blank.',$('hs-postcode'));
    if(i===1&&!answer('ward'))return err('Please choose the area you live in. Choose "Not sure" if you don’t know.',$('hs-ward'));
    if(i===steps.length-1&&answer('contactMe')==='Yes, please'){
      if(!$('hs-name').value.trim())return err('Please tell us your first name so we know who to ask for.',$('hs-name'));
      if(!$('hs-phone').value.trim()&&!$('hs-email').value.trim())return err('Please give us a phone number or email so we can contact you.',$('hs-phone'));
      if(!$('hs-consent').checked)return err('Please tick the box to say we can contact you.',$('hs-consent'));
    }
    return true;
  }
  function show(i){
    cur=i;steps.forEach((s,j)=>s.hidden=j!==i);items.forEach((li,j)=>li.className=j<i?'done':j===i?'on':'');
    if(!reduce&&steps[i].animate)steps[i].animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:350,easing:'cubic-bezier(.2,.7,.2,1)'});
    $('hs-bar').style.width=((i+1)/steps.length*100)+'%';$('hs-stepinfo').textContent=`Step ${i+1} of ${steps.length}: ${items[i].textContent}`;
    $('hs-prev').hidden=i===0;$('hs-next').hidden=i===steps.length-1;$('hs-submit').hidden=i!==steps.length-1;out.textContent='';out.className='pq-out';
  }
  const toTop=()=>{const t=form.getBoundingClientRect().top+scrollY-110;if(scrollY>t)window.scrollTo({top:t,behavior:reduce?'auto':'smooth'})};
  $('hs-next').addEventListener('click',()=>{if(check(cur)){show(cur+1);toTop()}});
  $('hs-prev').addEventListener('click',()=>{show(cur-1);toTop()});
  form.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'&&!['checkbox','radio'].includes(e.target.type)&&cur<steps.length-1){e.preventDefault();$('hs-next').click()}});

  const email=document.body.dataset.email,phone=document.body.dataset.phone;
  const reach=phone?`email ${email} or call ${phone}`:`email ${email}`;
  function payload(){
    const answers={};qs.forEach(el=>{const id=el.dataset.q;answers[id]=visible(el)?answer(id):(el.querySelector('.sv-matrix')?{}:el.querySelector('input[type=checkbox]')?[]:'')});
    const wants=answers.contactMe==='Yes, please';
    const help=wants?{firstName:$('hs-name').value.trim(),phone:$('hs-phone').value.trim(),email:$('hs-email').value.trim(),bestTime:$('hs-time').value,consent:$('hs-consent').checked}:null;
    return {answers,help,'bot-field':form.elements['bot-field'].value};
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    for(let i=0;i<steps.length;i++){if(!check(i)){if(i!==cur){show(i);check(i)}return}}
    const btn=$('hs-submit');btn.disabled=true;out.className='pq-out';out.textContent='Sending…';
    const data=payload();let res=null;
    try{const r=await fetch('/api/home-survey.php',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(data)});res=await r.json()}catch(err){}
    btn.disabled=false;
    if(!res||!res.ok){out.className='pq-out err';out.textContent=res&&res.error==='busy'?'You’ve sent a few of these recently. Please try again in 10 minutes.':`We couldn’t send your answers. Please try again, or ${reach}.`;return}
    form.hidden=true;const d=$('hs-done');d.hidden=false;d.focus();toTop();
    if(data.help)$('hs-done-p').textContent='Your answers have been saved, and we’ll be in touch within 5 working days.';
  });
  $('hs-again').addEventListener('click',()=>{form.reset();applyRules();form.hidden=false;$('hs-done').hidden=true;$('hs-done-p').textContent='Your answers have been saved. They help us decide where devices, SIM cards and free sessions go first.';show(0);toTop()});
  applyRules();show(0);
})();
