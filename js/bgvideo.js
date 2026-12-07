/* Background. Default = the "Floating Glass" video (original file, never re-encoded). The person can switch in Profile -> Choose Background.
   Choice is remembered on this device (localStorage). One clip plays on two stacked <video>s that cross-fade into each other just before the end,
   so the loop has no jump. Pauses when the tab is hidden. Reduced-motion / Data-saver / 2G show the still picture only.
   "My Wallpapers": paste a Pinterest link (or any picture link) or add a picture from the gallery. Links are remembered as addresses
   (localStorage), gallery pictures are shrunk and kept inside the browser (IndexedDB). Nothing is uploaded anywhere. */
(function(){
  var KEY="srih_bg",CKEY="srih_bg_c",MAXC=20;
  var OPTS=[
    {id:"glass",kind:"video",name:"Floating Glass",note:"Moving video · default",src:"/bg/glass.mp4",img:"/bg/glass.jpg"},
    {id:"spotlight",kind:"photo",name:"Spotlight",note:"Still picture",img:"/bg/spotlight.jpg"}
  ];

  /* ---- my wallpapers: list of {id,k:"u"|"f",ts, u,m,t (links)} ---- */
  function loadC(){try{var a=JSON.parse(localStorage.getItem(CKEY)||"[]");return Array.isArray(a)?a.filter(function(x){return x&&typeof x.id==="string"&&(x.k==="f"||(x.k==="u"&&typeof x.u==="string"))}):[]}catch(e){return[]}}
  var customs=loadC();
  function saveC(){localStorage.setItem(CKEY,JSON.stringify(customs))}
  function toOpt(c){return{id:c.id,kind:"photo",custom:true,k:c.k,img:c.u||null,alt:c.m||null,thumb:c.t||null,ts:c.ts||0,name:c.k==="f"?"Gallery":(/pinimg\.com/.test(c.u||"")?"Pinterest":"Web link")}}
  function find(id){
    for(var i=0;i<OPTS.length;i++)if(OPTS[i].id===id)return OPTS[i];
    for(var j=0;j<customs.length;j++)if(customs[j].id===id)return toOpt(customs[j]);
    return null;
  }
  function saved(){try{return find(localStorage.getItem(KEY))}catch(e){return null}}
  var cur=saved()||OPTS[0];

  var wrap=document.createElement("div");wrap.className="bgv-wrap";wrap.setAttribute("aria-hidden","true");
  function cu(u){return'url("'+String(u).replace(/["\\\n\r]/g,encodeURIComponent)+'")'}   // safe CSS url(...)
  function showImg(u){wrap.style.backgroundImage=u?cu(u):"none"}
  if(!cur.custom)showImg(cur.img);
  document.body.insertBefore(wrap,document.body.firstChild);
  document.body.classList.add("bgv-on");

  var conn=navigator.connection||{};
  var still=(window.matchMedia&&matchMedia("(prefers-reduced-motion:reduce)").matches)||conn.saveData||/(^|-)2g$/.test(conn.effectiveType||"");

  /* ---- gallery pictures live in IndexedDB (too big for localStorage) ---- */
  function idb(){return new Promise(function(res,rej){
    if(!window.indexedDB)return rej(new Error("This browser cannot keep pictures."));
    var r;try{r=indexedDB.open("srih_bg",1)}catch(e){return rej(e)}
    r.onupgradeneeded=function(){r.result.createObjectStore("f")};
    r.onsuccess=function(){res(r.result)};r.onerror=function(){rej(r.error)};
  })}
  function idbGet(id){return idb().then(function(db){return new Promise(function(res,rej){var q=db.transaction("f").objectStore("f").get(id);q.onsuccess=function(){res(q.result)};q.onerror=function(){rej(q.error)}})})}
  function idbPut(id,v){return idb().then(function(db){return new Promise(function(res,rej){var tx=db.transaction("f","readwrite");tx.objectStore("f").put(v,id);tx.oncomplete=function(){res()};tx.onerror=tx.onabort=function(){rej(tx.error||new Error("Could not save the picture."))}})})}
  function idbDel(id){return idb().then(function(db){return new Promise(function(res){var tx=db.transaction("f","readwrite");tx.objectStore("f").delete(id);tx.oncomplete=tx.onerror=tx.onabort=function(){res()}})}).catch(function(){})}
  var urls={};   // id -> {full,thumb} object URLs for gallery pictures
  function fileUrls(id){
    if(urls[id])return Promise.resolve(urls[id]);
    return idbGet(id).then(function(rec){
      if(!rec||!rec.full)return null;
      urls[id]={full:URL.createObjectURL(rec.full),thumb:URL.createObjectURL(rec.thumb||rec.full)};return urls[id];
    });
  }
  function probe(u){return new Promise(function(res){
    if(!u)return res(null);
    var im=new Image(),done=false,t=setTimeout(function(){fin(null)},20000);
    function fin(v){if(done)return;done=true;clearTimeout(t);im.onload=im.onerror=null;res(v)}
    im.onload=function(){fin(u)};im.onerror=function(){fin(null)};im.src=u;
  })}
  function firstGood(list){return list.reduce(function(p,u){return p.then(function(ok){return ok||probe(u)})},Promise.resolve(null))}

  /* ---- video (unchanged behaviour) ---- */
  var A=null,B=null,live=null,busy=false,token=0,booted=false;
  function mk(){var v=document.createElement("video");v.muted=true;v.defaultMuted=true;v.loop=false;v.playsInline=true;v.setAttribute("playsinline","");v.setAttribute("webkit-playsinline","");v.preload="auto";v.disablePictureInPicture=true;v.tabIndex=-1;wrap.appendChild(v);return v}
  function setup(){
    if(A)return;
    A=mk();B=mk();
    [A,B].forEach(function(v){
      v.addEventListener("timeupdate",function(){if(v===live&&!busy&&v.duration&&v.duration-v.currentTime<1.5)swap()});
      v.addEventListener("ended",function(){if(v===live&&!busy)swap()});
    });
  }
  function other(){return live===A?B:A}
  function playing(v,cb){
    var done=false;function f(){if(done)return;done=true;v.removeEventListener("playing",f);cb()}
    v.addEventListener("playing",f);
    var p=v.play();if(p&&p.catch)p.catch(function(){});
  }
  function swap(){
    var nv=other(),old=live,t=token;busy=true;
    try{nv.currentTime=0}catch(e){}
    playing(nv,function(){
      if(t!==token)return;
      nv.classList.add("on");old.classList.remove("on");live=nv;busy=false;
      setTimeout(function(){if(old!==live&&t===token){old.pause();try{old.currentTime=0}catch(e){}}},1700);   // keeps the clip buffered, ready for the next swap
    });
  }
  function stopVideo(){
    token++;busy=false;live=null;
    [A,B].forEach(function(v){if(!v)return;v.classList.remove("on");v.pause();v.removeAttribute("src");v.load()});
  }
  function startVideo(o){
    setup();token++;var t=token;busy=false;
    [A,B].forEach(function(v){v.classList.remove("on");v.pause();v.src=o.src;v.load()});
    live=A;
    playing(A,function(){if(t===token)A.classList.add("on")});
  }
  function boot(){if(booted)return;booted=true;if(cur.kind==="video"&&!still)startVideo(cur)}
  if(document.readyState==="complete")setTimeout(boot,200);
  else addEventListener("load",function(){setTimeout(boot,200)});

  document.addEventListener("visibilitychange",function(){
    if(!live)return;
    if(document.hidden){live.pause()}else{var p=live.play();if(p&&p.catch)p.catch(function(){})}
  });

  /* ---- put the chosen background on screen ---- */
  var tok=0;
  function sizeOrder(o){return(conn.saveData||/(^|-)[23]g$/.test(conn.effectiveType||""))&&o.alt?[o.alt,o.img]:[o.img,o.alt]}   // slow connection: medium size first
  function resolveOpt(o){
    if(!o.custom)return Promise.resolve(o.img);
    if(o.k==="f")return fileUrls(o.id).then(function(u){return u&&u.full}).catch(function(){return null});
    return firstGood(sizeOrder(o));
  }
  function apply(){
    var t=++tok,o=cur;
    if(o.kind==="video"&&!still){showImg(o.img);booted=true;startVideo(o);return}
    stopVideo();
    resolveOpt(o).then(function(u){
      if(t!==tok)return;
      if(u)showImg(u);
      else{cur=OPTS[0];showImg(cur.img);if(!still){booted=true;startVideo(cur)}}   // picture gone or offline: show the default for now (the saved choice is kept)
    });
  }
  function choose(id){
    var o=find(id);if(!o||o.id===cur.id)return;
    cur=o;try{localStorage.setItem(KEY,o.id)}catch(e){}
    apply();
  }
  if(cur.custom)apply();

  /* ---- adding wallpapers ---- */
  function newId(){return"c"+Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
  function addMeta(c){
    if(customs.length>=MAXC)throw new Error("You can keep "+MAXC+" wallpapers. Delete one first.");
    customs.unshift(c);
    try{saveC()}catch(e){customs.shift();throw new Error("This phone has no room left to save it.")}
    return c;
  }
  function pinSizes(href){   // same picture, other sizes (only for Pinterest picture links)
    var m=/^(https:\/\/(?:[a-z0-9-]+\.)*pinimg\.com)\/[^\/]+(\/.+\.(?:jpe?g|png|webp|gif))$/i.exec(href);
    return m?{image:m[1]+"/originals"+m[2],mid:m[1]+"/736x"+m[2],thumb:m[1]+"/474x"+m[2]}:null;
  }
  function addLink(raw){
    var m=String(raw||"").match(/https?:\/\/[^\s<>"']+/i);   // the Pinterest app shares "Check out this Pin! https://pin.it/xxxx"
    if(!m)return Promise.reject(new Error("Paste a link that starts with https://"));
    var u;try{u=new URL(m[0])}catch(e){return Promise.reject(new Error("That link does not look right"))}
    u.protocol="https:";var h=u.hostname.toLowerCase(),p;
    if(/(^|\.)pinterest\.[a-z.]+$/.test(h)||h==="pin.it"){
      p=fetch("/api/wallpaper?u="+encodeURIComponent(u.href)).then(function(r){return r.json().catch(function(){return{}}).then(function(j){
        if(!r.ok||!j.ok)throw new Error(j.error||"Could not get the picture from that link.");return j})},
        function(){throw new Error("No internet. Please try again.")});
    }else p=Promise.resolve(pinSizes(u.href)||{image:u.href,mid:null,thumb:u.href});
    return p.then(function(j){
      for(var i=0;i<customs.length;i++)if(customs[i].k==="u"&&customs[i].u===j.image)return customs[i];   // already saved: just select it
      return firstGood([j.image,j.mid]).then(function(ok){
        if(!ok)throw new Error("That link is not a picture I can show.");
        return addMeta({id:newId(),k:"u",ts:Date.now(),u:j.image,m:j.mid||null,t:j.thumb||j.mid||j.image});
      });
    });
  }
  function toBlob(cv,q){return new Promise(function(res,rej){cv.toBlob(function(b){b?res(b):rej(new Error("Could not read that picture."))},"image/jpeg",q)})}
  function scaled(img,max){
    var w=img.naturalWidth,h=img.naturalHeight,s=Math.min(1,max/Math.max(w,h)),cv=document.createElement("canvas");
    cv.width=Math.max(1,Math.round(w*s));cv.height=Math.max(1,Math.round(h*s));
    var cx=cv.getContext("2d");cx.fillStyle="#0a2229";cx.fillRect(0,0,cv.width,cv.height);cx.drawImage(img,0,0,cv.width,cv.height);return cv;
  }
  function addFile(file){
    if(!file||!/^image\//.test(file.type||""))return Promise.reject(new Error("Please choose a picture."));
    if(customs.length>=MAXC)return Promise.reject(new Error("You can keep "+MAXC+" wallpapers. Delete one first."));
    var src=URL.createObjectURL(file);
    return new Promise(function(res,rej){var im=new Image();im.onload=function(){res(im)};im.onerror=function(){rej(new Error("Could not read that picture."))};im.src=src})
    .then(function(im){return Promise.all([toBlob(scaled(im,2200),.86),toBlob(scaled(im,420),.72)])})
    .then(function(b){var id=newId();return idbPut(id,{full:b[0],thumb:b[1]}).then(function(){
      try{return addMeta({id:id,k:"f",ts:Date.now()})}catch(e){return idbDel(id).then(function(){throw e})}
    })})
    .then(function(c){URL.revokeObjectURL(src);return c},function(e){URL.revokeObjectURL(src);throw e});
  }
  function remove(id){
    var i=customs.findIndex(function(c){return c.id===id});if(i<0)return;
    var c=customs.splice(i,1)[0];try{saveC()}catch(e){}
    if(c.k==="f"){idbDel(id);if(urls[id]){URL.revokeObjectURL(urls[id].full);URL.revokeObjectURL(urls[id].thumb);delete urls[id]}}
    if(cur.id===id){cur=OPTS[0];try{localStorage.setItem(KEY,cur.id)}catch(e){}apply()}
  }

  /* ---- Profile tab: "Choose Background" card ---- */
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
  window.bgvMount=function(host){
    if(!host)return;
    var old=host.querySelector("#bgPick");if(old)old.remove();
    var card=document.createElement("div");card.className="card bgpick";card.id="bgPick";
    card.innerHTML='<div class="name">🎨 Choose Background</div><div class="sub">Pick what shows behind the app. It is saved on this phone.</div>'+
      '<div class="bgg" id="bgBuilt" role="radiogroup" aria-label="Choose Background"></div>'+
      (still?'<p class="sub bgs">Video is paused on this device (battery saver, data saver or reduced motion), so the still picture is shown.</p>':"")+
      '<div class="name bgh">📌 My Wallpapers</div>'+
      '<div class="sub">Open a picture on Pinterest, tap <b>Share → Copy link</b>, then paste it here. Or add a picture from your gallery.</div>'+
      '<div class="bgadd"><input id="bgUrl" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste Pinterest link here" aria-label="Pinterest link"><button type="button" class="bgb" id="bgGo">Set</button></div>'+
      '<div class="bgrow"><button type="button" class="bgb alt" id="bgPaste">📋 Paste</button><button type="button" class="bgb alt" id="bgUp">🖼️ From gallery</button></div>'+
      '<input type="file" id="bgFile" accept="image/*" hidden>'+
      '<p class="sub bgmsg" id="bgMsg" role="status" aria-live="polite"></p>'+
      '<div class="bgg sm" id="bgMine" role="radiogroup" aria-label="My Wallpapers"></div>';
    var $=function(s){return card.querySelector(s)},msg=$("#bgMsg"),busyAdd=false;
    function say(t,bad){msg.textContent=t||"";msg.className="sub bgmsg"+(t?(bad?" bad":" good"):"")}
    function tile(o,del){
      var on=o.id===cur.id;
      return'<div class="bgtw"><button type="button" class="bgt'+(on?" on":"")+'" role="radio" aria-checked="'+on+'" data-id="'+esc(o.id)+'"><span class="bgth"'+(o.custom&&o.k==="f"?' data-f="'+esc(o.id)+'"':' style="background-image:'+esc(cu(o.custom?o.thumb||o.img:o.img))+'"')+'>'+
        (o.kind==="video"?'<i class="bgplay" aria-hidden="true"></i>':"")+(on?'<b class="bgck" aria-hidden="true">✓</b>':"")+'</span><span class="bgn">'+esc(o.name)+'</span><small>'+esc(o.note||new Date(o.ts).toLocaleDateString(undefined,{day:"numeric",month:"short"}))+'</small></button>'+
        (del?'<button type="button" class="bgx" data-del="'+esc(o.id)+'" aria-label="Delete this wallpaper">×</button>':"")+'</div>';
    }
    function paint(){
      $("#bgBuilt").innerHTML=OPTS.map(function(o){return tile(o,false)}).join("");
      var mine=$("#bgMine");
      mine.innerHTML=customs.length?customs.map(function(c){return tile(toOpt(c),true)}).join(""):'<p class="sub bgempty">Nothing here yet. Your saved wallpapers will show up here.</p>';
      mine.classList.toggle("empty",!customs.length);
      mine.querySelectorAll("[data-f]").forEach(function(el){fileUrls(el.dataset.f).then(function(u){if(u)el.style.backgroundImage=cu(u.thumb)}).catch(function(){})});
      card.querySelectorAll(".bgt").forEach(function(b){b.onclick=function(){choose(b.dataset.id);paint()}});
      card.querySelectorAll(".bgx").forEach(function(b){b.onclick=function(e){e.stopPropagation();if(window.confirm("Delete this wallpaper from this phone?")){remove(b.dataset.del);say("Deleted.");paint()}}});
    }
    function added(c){choose(c.id);paint();say("Done. This is now your background.")}
    function run(p,wait){
      if(busyAdd)return;busyAdd=true;card.classList.add("bgwait");say(wait,false);
      p.then(function(c){added(c);$("#bgUrl").value=""})
       .catch(function(e){say(e&&e.message?e.message:"Something went wrong. Please try again.",true)})
       .then(function(){busyAdd=false;card.classList.remove("bgwait")});
    }
    $("#bgGo").onclick=function(){var v=$("#bgUrl").value.trim();if(!v){say("Paste a link first.",true);return}run(addLink(v),"Getting the picture…")};
    $("#bgUrl").addEventListener("keydown",function(e){if(e.key==="Enter"){e.preventDefault();$("#bgGo").click()}});
    $("#bgPaste").onclick=function(){
      if(!navigator.clipboard||!navigator.clipboard.readText){say("Long-press the box above and choose Paste.",true);return}
      navigator.clipboard.readText().then(function(t){if(t){$("#bgUrl").value=t;$("#bgGo").click()}else say("Nothing copied yet.",true)},function(){say("Long-press the box above and choose Paste.",true)});
    };
    $("#bgUp").onclick=function(){$("#bgFile").click()};
    $("#bgFile").onchange=function(){var f=this.files&&this.files[0];this.value="";if(f)run(addFile(f),"Saving the picture…")};
    paint();host.appendChild(card);
  };
})();
