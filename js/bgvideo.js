/* Background. Default = the "Floating Glass" video (original file, never re-encoded). The person can switch in Profile -> Choose Background.
   Choice is remembered on this device (localStorage). One clip plays on two stacked <video>s that cross-fade into each other just before the end,
   so the loop has no jump. Pauses when the tab is hidden. Reduced-motion / Data-saver / 2G show the still picture only. */
(function(){
  var KEY="srih_bg";
  var OPTS=[
    {id:"glass",kind:"video",name:"Floating Glass",note:"Moving video · default",src:"/bg/glass.mp4",img:"/bg/glass.jpg"},
    {id:"spotlight",kind:"photo",name:"Spotlight",note:"Still picture",img:"/bg/spotlight.jpg"}
  ];
  function find(id){for(var i=0;i<OPTS.length;i++)if(OPTS[i].id===id)return OPTS[i];return null}
  function saved(){try{return find(localStorage.getItem(KEY))}catch(e){return null}}
  var cur=saved()||OPTS[0];

  var wrap=document.createElement("div");wrap.className="bgv-wrap";wrap.setAttribute("aria-hidden","true");
  wrap.style.backgroundImage="url("+cur.img+")";
  document.body.insertBefore(wrap,document.body.firstChild);
  document.body.classList.add("bgv-on");

  var conn=navigator.connection||{};
  var still=(window.matchMedia&&matchMedia("(prefers-reduced-motion:reduce)").matches)||conn.saveData||/(^|-)2g$/.test(conn.effectiveType||"");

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

  function choose(id){
    var o=find(id);if(!o||o===cur)return;
    cur=o;try{localStorage.setItem(KEY,o.id)}catch(e){}
    wrap.style.backgroundImage="url("+o.img+")";
    if(o.kind==="video"&&!still){booted=true;startVideo(o)}else stopVideo();
  }

  /* ---- Profile tab: "Choose Background" card ---- */
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
  window.bgvMount=function(host){
    if(!host)return;
    var old=host.querySelector("#bgPick");if(old)old.remove();
    var card=document.createElement("div");card.className="card bgpick";card.id="bgPick";
    function paint(){
      card.innerHTML='<div class="name">🎨 Choose Background</div><div class="sub">Pick what shows behind the app. It is saved on this phone.</div><div class="bgg" role="radiogroup" aria-label="Choose Background">'+
        OPTS.map(function(o){var on=o===cur;
          return '<button type="button" class="bgt'+(on?" on":"")+'" role="radio" aria-checked="'+on+'" data-id="'+o.id+'"><span class="bgth" style="background-image:url('+o.img+')">'+(o.kind==="video"?'<i class="bgplay" aria-hidden="true"></i>':"")+(on?'<b class="bgck" aria-hidden="true">✓</b>':"")+'</span><span class="bgn">'+esc(o.name)+'</span><small>'+esc(o.note)+'</small></button>'}).join("")+'</div>'+
        (still?'<p class="sub bgs">Video is paused on this device (battery saver, data saver or reduced motion), so the still picture is shown.</p>':"");
      card.querySelectorAll(".bgt").forEach(function(b){b.onclick=function(){choose(b.dataset.id);paint()}});
    }
    paint();host.appendChild(card);
  };
})();
