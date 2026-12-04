/* Background video playlist. Lightweight: starts after page load, one video decoding at a time,
   next clip loads only when the current one is almost over, pauses when the tab is hidden. */
(function(){
  var LIST=["/bg/bg1.mp4","/bg/bg2.mp4","/bg/bg3.mp4","/bg/bg4.mp4"];
  var POSTER=["/bg/bg1.jpg","/bg/bg2.jpg","/bg/bg3.jpg","/bg/bg4.jpg"];
  var wrap=document.createElement("div");wrap.className="bgv-wrap";wrap.setAttribute("aria-hidden","true");
  var start=Math.floor(Math.random()*LIST.length);          // different clip each visit
  wrap.style.backgroundImage="url("+POSTER[start]+")";
  document.body.insertBefore(wrap,document.body.firstChild);
  document.body.classList.add("bgv-on");

  var conn=navigator.connection||{};
  var still=(window.matchMedia&&matchMedia("(prefers-reduced-motion:reduce)").matches)||conn.saveData||/(^|-)2g$/.test(conn.effectiveType||"");
  if(still)return;                                          // poster image only

  function mk(){var v=document.createElement("video");v.muted=true;v.defaultMuted=true;v.playsInline=true;v.setAttribute("playsinline","");v.setAttribute("webkit-playsinline","");v.preload="auto";v.disablePictureInPicture=true;v.tabIndex=-1;wrap.appendChild(v);return v}
  var A=mk(),B=mk(),cur=A,idx=start,busy=false;

  function play(v,i,cb){
    v.poster=POSTER[i];v.src=LIST[i];
    var p=v.play();
    function go(){if(cb)cb()}
    v.addEventListener("playing",function f(){v.removeEventListener("playing",f);go()});
    if(p&&p.catch)p.catch(function(){});
  }
  function next(){
    if(busy)return;busy=true;
    var n=(idx+1)%LIST.length,nv=cur===A?B:A;
    play(nv,n,function(){
      nv.classList.add("on");cur.classList.remove("on");
      var old=cur;cur=nv;idx=n;busy=false;
      setTimeout(function(){old.pause();old.removeAttribute("src");old.load()},1600); // free the old decoder
    });
  }
  function watch(v){
    v.addEventListener("timeupdate",function(){
      if(v===cur&&v.duration&&v.duration-v.currentTime<1.6)next();   // start next clip just before the end
    });
    v.addEventListener("ended",function(){if(v===cur)next()});
    v.addEventListener("error",function(){if(v===cur&&!busy){idx=(idx+1)%LIST.length}});
  }
  watch(A);watch(B);

  function boot(){play(A,idx,function(){A.classList.add("on")})}
  if(document.readyState==="complete")setTimeout(boot,200);
  else addEventListener("load",function(){setTimeout(boot,200)});

  document.addEventListener("visibilitychange",function(){
    if(document.hidden){cur.pause()}else{var p=cur.play();if(p&&p.catch)p.catch(function(){})}
  });
})();
