// واجهة الميكانيكيات وأنميشنها (تُحقن قبل coopSiteClient)
module.exports = String.raw`
(function(){
  var seen=-1,box,last='',doneAt=0,lastN=null,sending=false;
  var css='.mx{margin:10px 0;display:grid;gap:8px;font-weight:800;text-align:center}.mx .bar{height:10px;border-radius:8px;background:#0b0e18;overflow:hidden}.mx .bar i{display:block;height:100%;transition:width .5s}.mx button{font:800 16px Cairo;padding:12px;border-radius:14px;border:1.5px solid #f0c04a;background:#151b2e;color:#f0c04a;cursor:pointer}.mx button:disabled{opacity:.4;filter:grayscale(1);cursor:not-allowed}.mx .w{border:2px solid #ff3d57;border-radius:14px;padding:8px;animation:mxp .7s infinite}@keyframes mxp{50%{background:rgba(255,61,87,.3)}}.hero.mxl .art{filter:hue-rotate(140deg) saturate(2.5) contrast(1.3) drop-shadow(0 0 30px red);scale:1.07}.mxo{position:fixed;inset:0;z-index:70;pointer-events:none;display:flex;align-items:center;justify-content:center;overflow:hidden;text-align:center;font:800 30px Cairo;color:#fff;text-shadow:0 0 20px var(--c),0 3px 0 #000;background:radial-gradient(circle,transparent 10%,rgba(0,0,0,.85))}.mxo i{position:absolute;font-style:normal;font-size:38px}';
  var st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
  var ICON={burst:['⚡','#ffe08a'],shadow:['🌑','#8a5cff'],shadowEnd:['💥','#b9a0ff'],warn:['⚠️','#ff3d57'],broken:['🛡️','#4aa8ff'],nuke:['☄️','#ff7a00'],jail:['⛓️','#9aa3b5'],freed:['🔓','#3ddc97'],revive:['✨','#3ddc97'],last:['🩸','#ff0022'],regain:['💚','#3ddc97'],finish:['👑','#f0c04a']};
  var ORDER=['hollow','igris','venom','devil_jin','darkeater_midir','chaos_max','vasto_lorde','placidusax','slifer','exodia'];
  function motion(k,a,r){
    var W=innerWidth,H=innerHeight,x=Math.cos(a)*r,y=Math.sin(a)*r,p=function(x,y,s,d){return {transform:'translate('+x+'px,'+y+'px) scale('+s+') rotate('+(d||0)+'deg)',opacity:s?1:0}};
    return [
      [p(x*2,y*2,1),p(0,0,0,360)],                 /* التهام للداخل */
      [p(-W,y,2,-45),p(W,y,2,-45)],                /* سيوف أفقية */
      [p(0,0,0),p(x,y,2),p(0,0,0,180)],            /* تمدد وانكماش */
      [p(0,-H/6,3),p(x/4,H,1)],                    /* شعاع نازل */
      [p(x,H/2,1),p(x/2,-H/2,2.5,90)],             /* لهب صاعد */
      [p(x,y,0),p(x,y,1.6),p(x,y,1.2,720)],        /* سداسية دوارة */
      [p(x,y,2),p(0,0,1),p(0,0,0)],                /* ترميم */
      [p(x,-H/2,1),p(x,y,2.5),p(x,H/2,1)],         /* صواعق */
      [p(0,0,1),p(x*1.5,y*1.5,3,1080)],            /* دوامة */
      [p(x*3,y*3,2),p(x/2,y/2,1),p(x/2,y/2,1.5)]   /* سلاسل تُطبق */
    ][k];
  }
  function show(icon,col,text,kind){
    var o=document.createElement('div');o.className='mxo';o.style.setProperty('--c',col);
    var b=document.createElement('b');b.textContent=text;o.appendChild(b);
    for(var i=0;i<14;i++){var e=document.createElement('i');e.textContent=icon;o.appendChild(e);
      if(e.animate)e.animate(motion(kind,i/14*6.283,130),{duration:1500,delay:i*25,fill:'both',easing:'ease-in-out'})}
    document.body.appendChild(o);setTimeout(function(){o.remove()},2000);
  }
  function play(list,theme){
    var i=0;(function next(){var f=list[i++];if(!f)return;var c=ICON[f.type];
      if(f.type==='crystal')show(theme.e,theme.c,f.text,Math.max(0,ORDER.indexOf(f.boss)));
      else if(c)show(c[0],c[1],f.text,f.type==='finish'?8:2);
      else return next();
      setTimeout(next,2000)})();
  }
  function redraw(){last='';if(lastN)window.cmx(lastN)}
  function post(type,target){
    if(sending)return;sending=true;
    Array.prototype.forEach.call(box.querySelectorAll('button'),function(b){b.disabled=true});
    fetch('/coop/action',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({csrf:window.cmxCsrf,type:type,target:target})})
    .then(function(r){return r.json()}).then(function(j){
      sending=false;
      if(!j.ok){alert(j.message||'تعذر التنفيذ');redraw()}
      if(window.cmxRefresh)window.cmxRefresh();
    }).catch(function(){sending=false;alert('تعذر الاتصال، حاول مرة ثانية');redraw()});
  }
  function btn(t,type,target,off){var b=document.createElement('button');b.textContent=t;b.disabled=!!off||sending;b.onclick=function(){post(type,target)};box.appendChild(b)}
  function line(t,cls){var d=document.createElement('div');d.textContent=t;if(cls)d.className=cls;box.appendChild(d);return d}
  function bar(t,v,c){line(t+' '+v+'%');var d=line('','bar'),i=document.createElement('i');i.style.width=v+'%';i.style.background=c;d.appendChild(i)}
  window.cmx=function(N){
    var M=N.mech,R=N.result;lastN=N;
    if(N.phase==='idle'&&R&&R.finisher&&R.at!==doneAt&&sessionStorage.cmxEnd!==String(R.at)){
      doneAt=R.at;sessionStorage.cmxEnd=R.at;
      setTimeout(function(){show('👑','#f0c04a','الضربة القاضية: '+R.finisher,8)},1200);
    }
    var view=document.getElementById('view');
    if(!box){box=document.createElement('div');box.className='mx';view.parentNode.insertBefore(box,view)}
    if(N.phase!=='battle'||!M){box.innerHTML='';last='';seen=-1;return}
    var h=document.getElementById('bHero');if(h)h.classList.toggle('mxl',M.last);
    var top=M.fx.length?M.fx[M.fx.length-1].n:0;
    if(seen>=0&&!document.hidden)play(M.fx.filter(function(f){return f.n>seen}),M.theme);
    seen=top;
    var mine=(N.players||[]).filter(function(p){return p.id==='me'})[0],dead=!!(mine&&mine.finished);
    var key=JSON.stringify([M,N.me.myTurn,dead]);if(key===last)return;last=key;box.innerHTML='';
    bar(M.theme.e+' بلورة الزعيم: '+M.theme.n,M.crystal,M.theme.c);
    if(!N.me.joined)return;
    bar('⚡ طاقتك',M.energy,'#ffe08a');
    var my=N.me.myTurn&&!dead;
    if(M.shadow)line('🌑 ظل '+M.shadow.name+' — '+M.shadow.hp.toLocaleString('en-US')+' / '+M.shadow.max.toLocaleString('en-US'),'w');
    if(M.warn)line('⚠️ ضربة كبرى قادمة! المدافعون '+M.warn.n+'/'+M.warn.need,'w');
    if(M.jail)line('⛓️ '+M.jail.name+' أسير ('+M.jail.hits+'/5)');
    if(dead){line('💀 سقطت كل شخصياتك، انتظر زميل ينعشك');return}
    if(M.jail&&M.jail.mine){line('⛓️ أنت أسير، انتظر الفريق يفك قيدك');return}
    var revive=M.canRevive&&M.fallen.length;
    if(!my&&(M.warn||M.jail||revive))line('⏳ الأزرار تشتغل في دورك فقط');
    if(M.warn)btn(M.warn.mine?'✅ أنت تدافع':'🛡️ دفاع','defend',null,!my||M.warn.mine);
    if(M.jail)btn('🔨 فك القيد','free',null,!my);
    if(revive){
      line('الإنعاش مرة وحدة، ولو عندك امتصاص حياة يكون عشوائي بنص الدم');
      M.fallen.forEach(function(p){btn('✨ إنعاش '+p.name,'revive',p.k,!my)});
    }
  };
})();
`
