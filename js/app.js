/* PRISM application logic. Depends on js/data.js loading first. */

var LS = {
  get:function(k){try{return localStorage.getItem(k)}catch(e){return null}},
  set:function(k,v){try{localStorage.setItem(k,v)}catch(e){}},
  del:function(k){try{localStorage.removeItem(k)}catch(e){}}
};
/* ?lang=en lets a tester open straight into their language, no toggle hunting */
var QLANG = (location.search.match(/[?&]lang=(ru|en)/) || [])[1];
var LANG = QLANG || LS.get("prism.lang") || "ru";
var T = (o) => (o && (o[LANG] !== undefined ? o[LANG] : o.ru)) || "";

/* ?theme=dark lets a tester open straight into a theme, no toggle hunting.
   Light is default per operator's stated preference; dark is an equal,
   user-selectable option, not a fallback — see prototype-report.md §10. */
var QTHEME = (location.search.match(/[?&]theme=(light|dark)/) || [])[1];
var THEME = QTHEME || LS.get("prism.theme.v1") || "light";
document.documentElement.setAttribute("data-theme", THEME);

/* ---------- lens taxonomy (Mirror cards map answers onto these) ---------- */

/* lens-color and string-lookup helpers — functions, not data, even though they
   read the tables defined in data.js (kept together there in the original file) */
function LC(k){ return (THEME==="light"?LENS_COLOR_LIGHT:LENS_COLOR_DARK)[k]; }
var U = (k) => T(UI[k]);


/* =========================== ENGINE ==================================== */
var app = document.getElementById("app");
var TKEY = "prism.telemetry.v2", DKEY = "prism.dist.v2", CKEY = "prism.compass.v2";
var load = (k,d) => {try{return JSON.parse(LS.get(k)) || d}catch(e){return d}};
var save = (k,v) => {try{LS.set(k,JSON.stringify(v))}catch(e){}};

var TEL = load(TKEY,{runs:0,byType:{fact:blank(),mirror:blank()},times:[],decks:{},started:0});
function blank(){return {seen:0,ans:0,skip:0,l1:0,l2:0,l3:0,share:0,save:0,correct:0}}
TEL.intro = TEL.intro || {shown:0,done:0,skipped:0};   /* added after v1 — older saved state lacks it */
TEL.monetizeViews = TEL.monetizeViews || {};  /* fake-door: deck -> times the monetize screen was opened */
TEL.buyIntent = TEL.buyIntent || {};          /* fake-door: deck -> times "Купить" was tapped */
var DIST = load(DKEY,{});          // cardId -> [counts per option]
var COMPASS = load(CKEY,[]);       // saved cards
var DEPTHKEY = "prism.depth.v1", SNAPKEY = "prism.snapshot.first.v1";
var DEPTHLOG = load(DEPTHKEY,{});  // cardId -> {l1,l2,l3: bool} — which rungs were opened, ever
var SNAPFIRST = load(SNAPKEY,null); // {lens: count} snapshot taken on this device's first Mirror answer

/* Append-only answer log — the ONE structure that cannot be backfilled: history not
   recorded is history lost. Mirror answers only. Compact tuples to stay small:
   [cardId, optIndex, lensKey, epochDay]. Day granularity, not ms — drift is a
   weeks-to-months phenomenon, and a day is both enough and less of a surveillance
   record. Worst realistic case ~5200 answers ≈ 114 KB, far under the localStorage
   budget, so no rotation. PRIVACY: this is a record of someone's moral/philosophical
   positions over time — it must never enter the telemetry export (see screenEnd). */
var ANSKEY = "prism.answers.v1";
var ANSWERS = load(ANSKEY,[]);
function today(){ return Math.floor(Date.now()/864e5); }

/* ?demo=drift seeds a synthetic history so the mechanic can be SHOWN — drift needs
   weeks of real use and will never fire for a new user in a demo. The seeded state
   always carries a permanent on-screen banner (DEMO); without it this would be
   exactly the fabricated-data pattern this product rejected once already. Never
   persisted: it lives in memory for the session and dies on reload. */
var DEMO = /[?&]demo=drift/.test(location.search);
if(DEMO){
  var d0 = today();
  /* (cardId, optIndex, day) only — lensKey is DERIVED from the real card below,
     never hand-typed, so the seed can never drift out of sync with actual content. */
  var seed = [["A6",2,d0-96],["A2",0,d0-95],["A8",1,d0-93],["A10",0,d0-90],
              ["A12",3,d0-88],["A14",1,d0-84],["A1",4,d0-12],["A2",3,d0-9],
              ["A4",2,d0-6],["A6",0,d0-4],["A8",4,d0-2],["A10",1,d0-1]];
  ANSWERS = seed.map(function(s){
    var card = CARDS.find(function(c){ return c.id===s[0]; });
    return card ? [s[0], s[1], card.opts[s[1]].lens, s[2]] : null;
  }).filter(function(a){ return a; });
}

var run = null;                     // {queue, i, deck, opened:{}, t0}

/* ---------------- onboarding ---------------- */
var INTRO = [{t:"i1",s:"i1s"},{t:"i2",s:"i2s",demo:true},{t:"i3",s:"i3s"}];

function screenIntro(step){
  step = step || 0;
  if(step===0){ TEL.intro.shown++; save(TKEY,TEL); }
  var b = INTRO[step], last = step===INTRO.length-1;
  app.innerHTML =
    '<div class="bar"><div class="dots">'+
      INTRO.map((x,k)=>'<div class="dot'+(k===step?" now":(k<step?" on":""))+'"></div>').join("")+
    '</div><button class="ghost" id="skip">'+U("iSkip")+'</button></div>'+
    '<div class="intro">'+
      '<div class="beat">'+U(b.t)+'</div>'+
      '<div class="beatsub">'+U(b.s)+'</div>'+
      (b.demo?
        '<div class="demo">'+
          '<div class="demorow fact"><span class="chip">'+U("fact")+'</span>'+
            '<div class="dt">'+U("factDemo")+'</div></div>'+
          '<div class="demorow mirror"><span class="chip">'+U("mirror")+'</span>'+
            '<div class="dt">'+U("mirrorDemo")+'</div></div>'+
        '</div>':'')+
      '<div class="introfoot"><button class="next" id="go">'+
        (last?U("iStart"):U("next"))+'</button></div>'+
    '</div>';
  document.getElementById("skip").onclick = () => { TEL.intro.skipped++; endIntro(); };
  document.getElementById("go").onclick = () => {
    if(last){ TEL.intro.done++; endIntro(); } else screenIntro(step+1);
  };
}
function endIntro(){ LS.set("prism.seen.v1","1"); save(TKEY,TEL); screenHome(); }

/* ---------------- screens ---------------- */
function screenHome(){
  run = null;
  var freeDecks = Object.keys(DECKS).filter(k => !DECKS[k].locked);
  var lockedDecks = Object.keys(DECKS).filter(k => DECKS[k].locked);
  app.innerHTML =
    '<div class="spread"><h1>PRISM</h1><div class="row" style="gap:10px">'+
      '<div class="lang" id="theme">'+(THEME==="light"?U("themeDark"):U("themeLight"))+'</div>'+
      '<div class="lang" id="lang">'+(LANG==="ru"?"EN":"RU")+'</div>'+
    '</div></div>'+
    '<div class="sub">'+U("tagline")+'<br><span style="color:var(--dim)">'+U("how")+'</span></div>'+
    freeDecks.map(deckBtn).join("")+
    '<button class="btn" data-deck="all"><div class="t">'+U("all")+'</div>'+
      '<div class="d">'+U("allD")+'</div></button>'+
    '<button class="btn" id="duet-cta" style="border-style:dashed"><div class="t">'+U("duetBtn")+'</div>'+
      '<div class="d">'+U("duetDesc")+'</div></button>'+
    lockedDecks.map(deckBtn).join("")+
    '<div class="row" style="margin-top:4px">'+
      '<button class="ghost" id="howto">'+U("howto")+'</button>'+
      (TEL.runs>0?'<button class="ghost" id="stats">'+
        (LANG==="ru"?"моя статистика · ":"my stats · ")+TEL.runs+'</button>':'')+
    '</div>'+
    '<div class="foot">'+U("honesty")+'<br><br>'+U("copyright")+'</div>';
  document.getElementById("lang").onclick = () => {
    LANG = LANG==="ru"?"en":"ru"; LS.set("prism.lang",LANG); screenHome();
  };
  document.getElementById("theme").onclick = () => {
    THEME = THEME==="light"?"dark":"light"; LS.set("prism.theme.v1",THEME);
    document.documentElement.setAttribute("data-theme",THEME); screenHome();
  };
  document.getElementById("howto").onclick = () => screenIntro(0);
  document.getElementById("duet-cta").onclick = () => screenDuet();
  var s = document.getElementById("stats"); if(s) s.onclick = () => screenEnd(true);
  [].forEach.call(app.querySelectorAll("[data-deck]"), b => b.onclick = () => {
    var k = b.dataset.deck;
    if(k!=="all" && DECKS[k].locked) screenMonetize(k); else start(k);
  });
}
function deckBtn(k){
  if(!DECKS[k].locked){
    return '<button class="btn" data-deck="'+k+'"><div class="t">'+T(DECKS[k].title)+'</div>'+
           '<div class="d">'+T(DECKS[k].desc)+'</div></button>';
  }
  var teaserCard = CARDS.find(c => c.deck===k);
  return '<button class="btn btn-locked" data-deck="'+k+'"><span class="lockchip">🔒 '+U("locked")+'</span>'+
         '<div class="t">'+T(DECKS[k].title)+'</div>'+
         '<div class="d">'+T(DECKS[k].desc)+'</div>'+
         (teaserCard?'<div class="teaser">«'+T(teaserCard.q)+'»</div>':'')+
         '</button>';
}

function start(deck){
  /* "all" must never leak locked-deck cards — the lock is the monetization fake-door */
  var pool = deck==="all" ? CARDS.filter(c => DECKS[c.deck] && !DECKS[c.deck].locked)
                          : CARDS.filter(c => c.deck===deck);
  for(var i=pool.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=pool[i];pool[i]=pool[j];pool[j]=t}
  run = {queue:pool,i:0,deck:deck,opened:{},t0:0,answered:0,skipped:0};
  TEL.runs++; TEL.decks[deck] = (TEL.decks[deck]||0)+1; save(TKEY,TEL);
  if(typeof gtag==="function") gtag("event","deck_start",{deck_id:deck});
  screenCard();
}

/* Fisher-Yates over option indices — so the correct answer isn't always in
   the same visual slot, while c.opts stays untouched and every index-based
   lookup (telemetry, lens comparisons, DIST) keeps working unchanged. */
function shuffledIdx(n){
  var order = []; for(var i=0;i<n;i++) order.push(i);
  for(var i=order.length-1;i>0;i--){
    var j = Math.floor(Math.random()*(i+1));
    var t = order[i]; order[i]=order[j]; order[j]=t;
  }
  return order;
}
function screenCard(){
  if(run.i >= run.queue.length) return screenEnd();
  var c = run.queue[run.i];
  var tp = TEL.byType[c.type]; tp.seen++; save(TKEY,TEL);
  run.t0 = Date.now(); run.opened = {};

  var dots = run.queue.map((x,k) =>
    '<div class="dot'+(k<run.i?" on":(k===run.i?" now":""))+'"></div>').join("");
  /* Hook 4: live mini-prism in the header — real data only, reuses prismSvg(mini=true) */
  var liveProf = load("prism.profile.v2",{});
  var liveTotal = LENS_ORDER.reduce((a,kk)=>a+(liveProf[kk]||0),0);
  var miniPrism = liveTotal ? '<div style="width:38px;height:38px;flex:0 0 auto">'+
    prismSvg(liveProf,liveTotal,true)+'</div>' : '';

  app.innerHTML =
    '<div class="bar"><div class="dots">'+dots+'</div>'+miniPrism+
      '<button class="ghost" id="quit">'+U("home")+'</button></div>'+
    '<div class="stack"><div class="card '+c.type+'" id="card">'+
      '<span class="chip">'+(c.type==="fact"?U("fact"):U("mirror"))+'</span>'+
      '<div class="q">'+T(c.q)+'</div>'+
      '<div class="opts" id="opts">'+
        shuffledIdx(c.opts.length).map(k => '<button class="opt" data-k="'+k+'">'+T(c.opts[k])+'</button>').join("")+
      '</div>'+
      '<div class="skiphint">'+U("skip")+'</div>'+
    '</div></div>';

  document.getElementById("quit").onclick = screenHome;
  [].forEach.call(app.querySelectorAll(".opt"), b =>
    b.onclick = () => answer(c, parseInt(b.dataset.k,10)));
  swipeToSkip(document.getElementById("card"), () => {
    TEL.byType[c.type].skip++; run.skipped++; save(TKEY,TEL); run.i++; screenCard();
  });
  MOTION.enterCard(document.getElementById("card"));
}

/* horizontal drag = skip; vertical stays free for scrolling.
   Rotation blends drag distance (small baseline, ~0.8deg/dx=70px) with
   release velocity (a fast flick rotates more than a slow drag of the same
   distance); a small rotateY riding on the .stack's perspective gives the
   drag a subtle paper-lift depth cue. */
var SWIPE_MAX_ROT = 12;
function swipeToSkip(el, onSkip){
  var x0=0,y0=0,dx=0,drag=false,lock=null,vx=0,lastT=0,lastDx=0;
  el.addEventListener("pointerdown", e => {
    if(e.target.closest("button")) return;
    drag=true;lock=null;x0=e.clientX;y0=e.clientY;vx=0;lastT=Date.now();lastDx=0;
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener("pointermove", e => {
    if(!drag) return;
    dx=e.clientX-x0; var dy=e.clientY-y0;
    if(lock===null && (Math.abs(dx)>8||Math.abs(dy)>8)) lock = Math.abs(dx)>Math.abs(dy)?"x":"y";
    if(lock!=="x") return;
    var now = Date.now(), dt = Math.max(now-lastT,1);
    vx = (dx-lastDx)/dt; lastT = now; lastDx = dx;
    var rot = Math.max(-SWIPE_MAX_ROT, Math.min(SWIPE_MAX_ROT, dx/90 + vx*3));
    var tiltY = Math.max(-3, Math.min(3, vx*4));
    el.style.transform="translateX("+dx+"px) rotate("+rot.toFixed(2)+"deg) rotateY("+tiltY.toFixed(2)+"deg)";
    el.style.opacity = String(1-Math.min(Math.abs(dx)/300,.55));
  });
  el.addEventListener("pointerup", () => {
    if(!drag) return; drag=false;
    if(lock==="x" && dx < -95){
      var flyRot = Math.max(-SWIPE_MAX_ROT-2, Math.min(SWIPE_MAX_ROT+2, dx/90 + vx*3)) - 3;
      el.style.transition="transform var(--dur-medium) var(--ease-spring),opacity var(--dur-medium) var(--ease-spring)";
      el.style.transform="translateX(-120%) rotate("+flyRot.toFixed(2)+"deg) rotateY(0deg)";
      el.style.opacity="0";
      setTimeout(onSkip,150);
    }else{
      el.style.transition="transform var(--dur-fast) var(--ease-spring),opacity var(--dur-fast) var(--ease-spring)";
      el.style.transform="";el.style.opacity="1";
      setTimeout(()=>{el.style.transition=""},MOTION.DUR_FAST+10);
    }
    dx=0;lock=null;vx=0;
  });
}

function answer(c, k){
  var dt = Date.now()-run.t0;
  var tp = TEL.byType[c.type]; tp.ans++; run.answered++;
  TEL.times.push(Math.round(dt/100)/10);
  var d = DIST[c.id] || (DIST[c.id] = c.opts.map(()=>0)); d[k]++; save(DKEY,DIST);
  var correct = c.type==="fact" && !!c.opts[k].ok;
  if(correct) tp.correct++;
  save(TKEY,TEL);
  if(typeof gtag==="function") gtag("event","card_answer",{card_type:c.type,deck_id:c.deck});

  /* mark options — keyed by data-k (the option's real index into c.opts),
     not DOM position, since screenCard() shuffles the display order. */
  var pickedBtn = null;
  [].forEach.call(app.querySelectorAll(".opt"), (b) => {
    var idx = parseInt(b.dataset.k,10);
    b.disabled = true;
    if(c.type==="fact"){
      if(c.opts[idx].ok) b.className="opt ok";
      else if(idx===k) b.className="opt pick";
      else b.className="opt no";
    }else{
      b.className = idx===k ? "opt pick" : "opt no";
    }
    if(idx===k) pickedBtn = b;
  });
  var hint = app.querySelector(".skiphint"); if(hint) hint.remove();

  if(pickedBtn){
    MOTION.springPress(pickedBtn);
    setTimeout(function(){ MOTION.releasePress(pickedBtn); }, MOTION.DUR_FAST);
    MOTION.sweepHighlight(pickedBtn);
  }

  /* reveal — content is built synchronously (unchanged), but appended and
     shown after a short "thinking" sequence rather than immediately. */
  var rev = document.createElement("div");
  rev.className="rev";
  var head, body="", verdictColor;
  if(c.type==="fact"){
    verdictColor = correct?"var(--mint)":"var(--gold)";
    head = '<div class="verdict" style="color:'+verdictColor+'">'+
           (correct?U("right"):U("wrong"))+'</div>';
    body = '<div class="ins">'+T(c.ins)+'</div>';
  }else{
    verdictColor = "var(--mirror)";
    var lensKey = c.opts[k].lens;
    /* Drift must be read BEFORE the new answer lands in the log, or it compares
       this answer against itself. */
    var drift = driftTier1(c, k, lensKey);
    head = '<div class="verdict" style="color:var(--mirror)">'+U("youAre")+' · '+
           '<span style="color:'+LC(lensKey)+'">'+T(LENS[lensKey])+'</span></div>';
    body = '<div class="ins" style="color:var(--mut);font-size:13px">'+U("noRight")+'</div>'+
           voicesHtml(c,k) + driftHtml(drift);
    var prof = load("prism.profile.v2",{});
    prof[lensKey] = (prof[lensKey]||0)+1; save("prism.profile.v2",prof);
    ANSWERS.push([c.id,k,lensKey,today()]); save(ANSKEY,ANSWERS);
    /* Hook 2 data: freeze a real snapshot once 2 Mirror answers exist, never fabricated */
    if(!SNAPFIRST){
      var totalSoFar = LENS_ORDER.reduce((a,kk)=>a+(prof[kk]||0),0);
      if(totalSoFar>=2){ SNAPFIRST = Object.assign({},prof); save(SNAPKEY,SNAPFIRST); }
    }
  }
  rev.innerHTML = head + body + distHtml(c,k) + ladderHtml(c) +
    '<div class="acts">'+
      '<button class="ghost" id="share">'+U("share")+'</button>'+
      '<button class="ghost" id="savec">'+(COMPASS.indexOf(c.id)>=0?U("saved"):U("save"))+'</button>'+
    '</div>'+
    '<button class="next" id="next">'+U("next")+'</button>';

  var cardEl = document.getElementById("card");
  var rm = MOTION.reduced();
  var pause = rm ? 0 : 40, sweepWait = rm ? 0 : 120;
  setTimeout(function(){
    MOTION.sweepHighlight(cardEl, {big:true});
    MOTION.pulseVerdict(cardEl, verdictColor);
    setTimeout(function(){
      cardEl.appendChild(rev);
      MOTION.revealBlock(rev);
      wireReveal(c);
      rev.scrollIntoView({behavior:"smooth",block:"nearest"});
    }, sweepWait);
  }, pause);
}

/* ---------------- voices argue (was: a flat list of all five paragraphs) ----------
   The old render put five traditions side by side like a display case — you compared
   them statically and moved on. Now: your own tradition grounds the choice, then ONE
   named voice is promoted as disagreeing with it specifically, and the rest collapse.

   The plan called for a hand-authored per-card opposition map. Dropped on inspection:
   lenses[] is positionally aligned to opts[] on 40 of 49 Mirror cards, but NOT on the
   9 oldest (A2/A4/A6/A8/A10/B4/B7/B10/B15 — 5 options, only 4 paragraphs), so a
   per-card index map would silently mis-attribute a tradition on those 9. A lens-level
   opposition table sidesteps the alignment problem entirely (it keys off c.opts[i].lens,
   never off raw index) and needs no per-card authoring. No new prose is invented
   anywhere: the "opposing" text is the tradition's own existing steelman, only
   foregrounded as opposition rather than filed in a flat list. */
var CLASH_LENS = {
  stoic:"existential", existential:"stoic",           // accept what's given vs author it yourself
  buddhist:"confucian", confucian:"buddhist",         // dissolve the self vs fulfill your role in it
  sufi:"science", science:"sufi",                     // submission to tradition vs empirical skepticism
  ubuntu:"existential"                                // personhood-through-community vs self-authored self
};
function clashIdx(c,k){
  var want = CLASH_LENS[c.opts[k].lens];
  for(var i=0;i<c.opts.length;i++){ if(i!==k && c.opts[i].lens===want) return i; }
  for(var i=0;i<c.opts.length;i++){ if(i!==k) return i; }  /* designated opponent absent on this card */
  return null;
}
function voicesHtml(c,k){
  /* Guard, and the reason for it: lenses[] is positionally aligned to opts[] on 40 of
     the 49 Mirror cards, but NOT on the 9 oldest (A2/A4/A6/A8/A10/B4/B7/B10/B15 carry
     5 options against 4 paragraphs). Where alignment fails we cannot say which
     paragraph belongs to which choice, so we degrade to the old flat list rather than
     confidently attribute the wrong tradition to someone. Self-correcting: fix those
     cards' paragraph counts and the feature switches itself on. */
  var opp = c.lenses.length===c.opts.length ? clashIdx(c,k) : null;
  if(opp==null || opp===k || !c.lenses[opp]){
    return '<div class="lenslist">'+c.lenses.map(l=>'<div class="lens">'+T(l)+'</div>').join("")+'</div>';
  }
  var oppLens = c.opts[opp].lens, myLens = c.opts[k].lens;
  var rest = c.lenses.map((l,i)=>i).filter(i=>i!==k && i!==opp);
  return '<div class="lenslist">'+
      '<div class="lens" style="border-left-color:'+LC(myLens)+'">'+T(c.lenses[k])+'</div>'+
    '</div>'+
    '<div class="clash" style="border-color:'+LC(oppLens)+'">'+
      '<div class="clashhead" style="color:'+LC(oppLens)+'">'+U("clashWith")+' · '+T(LENS[oppLens])+'</div>'+
      '<div class="clashbody">'+T(c.lenses[opp])+'</div>'+
    '</div>'+
    (rest.length?'<button class="rung morevoices" id="morev">'+U("moreVoices")+' ('+rest.length+')</button>'+
      '<div class="lenslist" id="restv" style="display:none">'+
        rest.map(i=>'<div class="lens" style="border-left-color:'+LC(c.opts[i].lens)+'">'+
          T(c.lenses[i])+'</div>').join("")+'</div>':'');
}

/* ---------------- drift, tier 1: the same question, answered differently ----------
   The only place a "you changed your mind" claim is strictly true — the question is
   literally identical, so nothing is inferred. Returns null (and renders nothing)
   unless a real prior answer exists with a different lens and a >=7 day gap; inside
   a week a repeat is replay noise, not drift. */
var DRIFT_MIN_DAYS = 7;
function driftTier1(c,k,lensKey){
  var now = today(), prior = null;
  for(var i=ANSWERS.length-1;i>=0;i--){ if(ANSWERS[i][0]===c.id){ prior = ANSWERS[i]; break; } }
  if(!prior) return null;
  var gap = now - prior[3];
  if(prior[2]===lensKey || gap < DRIFT_MIN_DAYS) return null;
  return {gap:gap, oldOpt:c.opts[prior[1]], oldLens:prior[2], newOpt:c.opts[k], newLens:lensKey};
}
function agoStr(days){
  if(days>=365){ var y=Math.floor(days/365); return LANG==="ru"?(y===1?"год назад":y+" г. назад"):(y===1?"a year ago":y+" years ago"); }
  if(days>=60){ var m=Math.floor(days/30); return LANG==="ru"?m+" мес. назад":m+" months ago"; }
  if(days>=30) return LANG==="ru"?"месяц назад":"a month ago";
  var w=Math.floor(days/7);
  return LANG==="ru"?(w===1?"неделю назад":w+" нед. назад"):(w===1?"a week ago":w+" weeks ago");
}
function driftHtml(d){
  if(!d) return "";
  /* Under a month we do not call it change — just "you answered differently". */
  var strong = d.gap>=30;
  return '<div class="drift">'+
    '<div class="drifthead">'+(strong?U("driftChanged"):U("driftDiffer"))+' · '+agoStr(d.gap)+'</div>'+
    '<div class="driftrow"><span class="driftlab">'+U("driftThen")+'</span>'+
      '<span style="color:'+LC(d.oldLens)+'">'+T(d.oldOpt)+'</span></div>'+
    '<div class="driftrow"><span class="driftlab">'+U("driftNow")+'</span>'+
      '<span style="color:'+LC(d.newLens)+'">'+T(d.newOpt)+'</span></div>'+
  '</div>';
}

/* ---------------- drift, tier 2: distribution shift inside one deck ----------------
   Much weaker than tier 1 — different questions, so nothing here proves a change of
   mind, only that the answers landed differently. Hence the gates and the hedged copy.
   Grouping is by `deck`, which is already in the data and objective; hand-tagged
   "themes" were considered and rejected — that judgement call can itself manufacture
   a shift that isn't there. Thresholds: >=4 answers in EACH window and the modal lens
   must hold >=40% of its window. At n=2 per side a "modal lens" is literally noise.
   The raw counts always ship with the claim, same principle as the evidence-status
   chips on FACT cards: show what the statement rests on. */
var SHIFT_MIN_PER_WINDOW = 4, SHIFT_MIN_SHARE = 0.4, SHIFT_SPLIT_DAYS = 30;
function driftTier2(){
  var byDeck = {}, now = today();
  ANSWERS.forEach(a => {
    var card = CARDS.find(c => c.id===a[0]); if(!card) return;
    var b = byDeck[card.deck] || (byDeck[card.deck] = {early:[],late:[]});
    ((now - a[3]) > SHIFT_SPLIT_DAYS ? b.early : b.late).push(a[2]);
  });
  var out = [];
  Object.keys(byDeck).forEach(deck => {
    var b = byDeck[deck];
    if(b.early.length < SHIFT_MIN_PER_WINDOW || b.late.length < SHIFT_MIN_PER_WINDOW) return;
    var top = arr => {
      var n = {}; arr.forEach(l => n[l] = (n[l]||0)+1);
      var best = null; Object.keys(n).forEach(l => { if(!best || n[l] > n[best]) best = l; });
      return {lens:best, n:n[best], of:arr.length};
    };
    var e = top(b.early), l = top(b.late);
    if(e.lens === l.lens) return;
    if(e.n/e.of < SHIFT_MIN_SHARE || l.n/l.of < SHIFT_MIN_SHARE) return;
    out.push({deck:deck, early:e, late:l});
  });
  return out;
}
function shiftHtml(shifts){
  if(!shifts.length) return "";
  return '<div class="h2">'+U("shiftTitle")+'</div>'+
    shifts.map(s =>
      '<div style="margin-bottom:14px">'+
        '<div class="sub" style="margin-bottom:6px">'+T(DECKS[s.deck].title)+'</div>'+
        '<div class="shiftrow">'+
          '<div class="shiftcol"><div class="shiftlab">'+U("shiftEarly")+'</div>'+
            '<div class="shiftval" style="color:'+LC(s.early.lens)+'">'+T(LENS[s.early.lens])+'</div>'+
            '<div class="shiftn">'+s.early.n+' / '+s.early.of+'</div></div>'+
          '<div class="shiftcol"><div class="shiftlab">'+U("shiftLate")+'</div>'+
            '<div class="shiftval" style="color:'+LC(s.late.lens)+'">'+T(LENS[s.late.lens])+'</div>'+
            '<div class="shiftn">'+s.late.n+' / '+s.late.of+'</div></div>'+
        '</div>'+
      '</div>').join("")+
    '<div class="dist">'+U("shiftNote")+'</div>';
}

function distHtml(c,mine){
  var d = DIST[c.id], total = d.reduce((a,b)=>a+b,0);
  if(total<=1) return '<div class="dist">'+U("first")+'</div>';
  return '<div class="dist">'+U("distLocal")+' · n='+total+
    '<div class="bars">'+c.opts.map((o,i) =>
      '<div class="barrow'+(i===mine?" me":"")+'"><div class="dbar"><i style="width:'+
      Math.round(d[i]/total*100)+'%"></i></div><span>'+Math.round(d[i]/total*100)+'%</span></div>'
    ).join("")+'</div>'+U("distNote")+'</div>';
}

function ladderHtml(c){
  return '<div class="ladder" id="ladder">'+
    '<button class="rung" data-r="1"><b>↓ '+U("why")+'</b></button>'+
    '<button class="rung" data-r="2"><b>↓ '+U("src")+'</b></button>'+
    '<button class="rung" data-r="3"><b>↓ '+U("act")+'</b></button></div>';
}

function wireReveal(c){
  /* "показать остальные голоса" reuses .rung for styling but is not a depth rung —
     scope this to [data-r] so it does not get wired as one. */
  var mv = document.getElementById("morev");
  if(mv) mv.onclick = () => {
    document.getElementById("restv").style.display = "";
    mv.remove();
  };
  [].forEach.call(app.querySelectorAll(".rung[data-r]"), b => b.onclick = () => {
    var r = b.dataset.r, tp = TEL.byType[c.type];
    if(!run.opened[r]){ run.opened[r]=1; tp["l"+r]++; save(TKEY,TEL); }
    /* Hook 1 data: persistent per-card depth log, survives across the whole deck/session */
    DEPTHLOG[c.id] = DEPTHLOG[c.id] || {}; DEPTHLOG[c.id]["l"+r] = true; save(DEPTHKEY,DEPTHLOG);
    var div = document.createElement("div"); div.className="body";
    if(r==="1") div.innerHTML = T(c.why);
    if(r==="2") div.innerHTML = '<div class="src">'+c.src.t+
      (c.src.u?'<br><a href="'+c.src.u+'" target="_blank" rel="noopener">'+c.src.u+'</a>':'')+'</div>'+
      '<span class="status s-'+c.src.s+'">'+T(STATUS[c.src.s])+'</span>';
    if(r==="3") div.innerHTML = T(c.act);
    b.replaceWith(div);
    /* Hook 5: soft nudge — only after opening "why" alone, never after source/practice too */
    if(r==="1" && !run.opened["2"] && !run.opened["3"]){
      var ladder = document.getElementById("ladder");
      if(ladder && !ladder.querySelector(".nudge")){
        var nudge = document.createElement("div");
        nudge.className = "dist nudge"; nudge.style.marginTop = "4px";
        nudge.textContent = U("nudge1");
        ladder.appendChild(nudge);
      }
    }
  });
  document.getElementById("share").onclick = () => {
    TEL.byType[c.type].share++; save(TKEY,TEL);
    var txt = T(c.q)+"\n\n"+(c.type==="fact"?T(c.ins):T(c.lenses[0]))+"\n\n— PRISM";
    if(navigator.share) navigator.share({text:txt}).catch(()=>{});
    else copy(txt);
    document.getElementById("share").textContent = U("copied");
  };
  document.getElementById("savec").onclick = () => {
    if(COMPASS.indexOf(c.id)<0){ COMPASS.push(c.id); save(CKEY,COMPASS);
      TEL.byType[c.type].save++; save(TKEY,TEL); }
    document.getElementById("savec").textContent = U("saved");
  };
  document.getElementById("next").onclick = () => { run.i++; screenCard(); };
}

function copy(t){
  try{navigator.clipboard.writeText(t)}catch(e){
    var a=document.createElement("textarea");a.value=t;document.body.appendChild(a);
    a.select();try{document.execCommand("copy")}catch(e2){}a.remove();
  }
}

/* ---------------- end screen ---------------- */
function screenEnd(fromHome){
  var f = TEL.byType.fact, m = TEL.byType.mirror;
  var ans = f.ans+m.ans, l1 = f.l1+m.l1;
  var pct = (a,b) => b? Math.round(a/b*100)+"%" : "—";
  var med = "—";
  if(TEL.times.length){
    var s = TEL.times.slice().sort((a,b)=>a-b);
    med = s[Math.floor(s.length/2)]+" "+(LANG==="ru"?"с":"s");
  }
  var prof = load("prism.profile.v2",{});
  var top = LENS_ORDER.filter(k=>prof[k]).sort((a,b)=>prof[b]-prof[a])[0];
  var totalM = LENS_ORDER.reduce((a,k)=>a+(prof[k]||0),0);

  /* Hook 1 data: how many cards have "why" open but not "source"/"practice" — real count, no fabrication */
  var unfinished = Object.keys(DEPTHLOG).filter(id => {
    var o = DEPTHLOG[id]; return o.l1 && !(o.l2 && o.l3);
  }).length;

  /* Hook 2: "then vs now" — renders ONLY when a real snapshot exists (>=2 real Mirror answers
     on this device, per answer()). No fabricated fallback — see plan §"убираю выдуманный fallback". */
  var snapTotal = SNAPFIRST ? LENS_ORDER.reduce((a,k)=>a+(SNAPFIRST[k]||0),0) : 0;
  /* Tier 2 supersedes the Hook-2 snapshot rather than stacking with it: two
     "you changed" widgets on one screen is noise, and tier 2 is the better-sourced
     of the two (dated answers vs a snapshot frozen at the 2nd answer ever). */
  var shifts = driftTier2();
  /* Named for what it gates (the legacy Hook-2 snapshot widget), not for "shifts" —
     that name collided with the Tier-2 `shifts`/`shiftHtml` below and read as a bug
     on re-read. Logic unchanged: legacy widget only when Tier 2 has nothing to show. */
  var showSnapFirst = !shifts.length && SNAPFIRST && snapTotal>=2 && totalM>=2;

  app.innerHTML =
    (DEMO?'<div class="demobar">'+U("demoBanner")+'</div>':'')+
    '<div class="spread"><h1 style="font-size:22px;letter-spacing:5px">'+
      (fromHome?"TELEMETRY":U("done"))+'</h1>'+
      '<button class="ghost" id="home">'+U("home")+'</button></div>'+
    '<div class="h2">'+U("profile")+'</div>'+
    (totalM? prismSvg(prof,totalM) +
      '<div class="sub" style="margin:8px 0 0">'+U("profileLead")+' <b style="color:'+
      LC(top)+'">'+T(LENS[top])+'</b> — '+Math.round(prof[top]/totalM*100)+'%</div>'
    : '<div class="sub">'+U("profileEmpty")+'</div>')+
    (showSnapFirst?
      '<div class="h2">'+U("profileShift")+'</div>'+
      '<div class="row" style="gap:14px;align-items:flex-start">'+
      '<div style="flex:1;text-align:center"><div class="sub" style="margin-bottom:4px">'+
        U("snapFirst")+'</div>'+prismSvg(SNAPFIRST,snapTotal,true)+'</div>'+
      '<div style="flex:1;text-align:center"><div class="sub" style="margin-bottom:4px">'+
        U("snapNow")+'</div>'+prismSvg(prof,totalM,true)+'</div></div>'
    : '')+
    shiftHtml(shifts)+
    '<div class="h2">'+U("metrics")+'</div>'+
    stat(U("mAns"), ans)+
    stat(U("mSkip"), f.skip+m.skip)+
    stat(U("mDepth"), pct(l1,ans)+" ("+l1+")")+
    stat(U("mUnfinished"), unfinished)+
    stat(U("mSrc"), pct(f.l2+m.l2,ans))+
    stat(U("mAct"), pct(f.l3+m.l3,ans))+
    stat(U("mShareF"), f.share+" / "+f.ans)+
    stat(U("mShareM"), m.share+" / "+m.ans)+
    stat(U("mSaved"), f.save+m.save)+
    stat(U("mTime"), med)+
    stat(U("mRuns"), TEL.runs)+
    stat(U("mIntro"), TEL.intro.done? (LANG==="ru"?"пройден":"completed")
        : TEL.intro.skipped? (LANG==="ru"?"пропущен":"skipped")
        : (LANG==="ru"?"не показан":"not shown"))+
    '<div class="row" style="margin-top:16px">'+
      '<button class="ghost" id="rs">'+U("reset")+'</button></div>'+
    '<div class="dist" style="margin-top:6px">'+U("resetNote")+'</div>'+
    '<button class="next" id="again" style="margin-top:14px">'+U("again")+'</button>'+
    '<div class="foot">'+U("honesty")+'<br><br>'+U("copyright")+'</div>';

  document.getElementById("home").onclick = screenHome;
  document.getElementById("again").onclick = screenHome;
  document.getElementById("rs").onclick = () => {
    /* "prism.seen.v1" is cleared too: the next tester must meet the app the way a new user does */
    [TKEY,DKEY,CKEY,DEPTHKEY,SNAPKEY,ANSKEY,"prism.profile.v2","prism.seen.v1"].forEach(k=>LS.del(k));
    TEL = load(TKEY,{runs:0,byType:{fact:blank(),mirror:blank()},times:[],decks:{},started:0});
    TEL.intro = {shown:0,done:0,skipped:0};
    TEL.monetizeViews = {}; TEL.buyIntent = {};
    DIST = {}; COMPASS = []; DEPTHLOG = {}; SNAPFIRST = null; ANSWERS = []; DEMO = false;
    screenIntro(0);
  };
}
function stat(k,v){return '<div class="stat"><span>'+k+'</span><b>'+v+'</b></div>'}

/* ---------------- monetization — visual mockup only, no payment code (Track B) ---------------- */
function screenMonetize(deck){
  var d = DECKS[deck];
  var others = Object.keys(DECKS).filter(k => DECKS[k].locked && k!==deck).slice(0,3);
  /* fake-door instrumentation: count the view now, the tap only if they act on it */
  TEL.monetizeViews[deck] = (TEL.monetizeViews[deck]||0)+1; save(TKEY,TEL);
  app.innerHTML =
    '<div class="spread"><h1 style="font-size:21px;letter-spacing:3px">'+T(d.title)+'</h1>'+
      '<button class="ghost" id="back">'+U("home")+'</button></div>'+
    '<span class="chip" style="color:var(--violet);border-color:#a78bfa44;background:#a78bfa10">🔒 '+
      U("locked")+'</span>'+
    '<div class="sub">'+T(d.desc)+'</div>'+
    '<div class="h2">'+U("bundleLabel")+'</div>'+
    '<div class="lenslist">'+others.map(k => '<div class="lens">'+T(DECKS[k].title)+'</div>').join("")+'</div>'+
    stat(U("price"), U("priceVal"))+
    '<button class="next" id="buy" style="margin-top:16px">'+U("buy")+'</button>'+
    '<div class="dist" id="buyHint" style="text-align:center;margin-top:8px">'+U("monetizeHint")+'</div>';
  document.getElementById("back").onclick = screenHome;
  document.getElementById("buy").onclick = () => {
    var btn = document.getElementById("buy");
    btn.disabled = true; btn.style.opacity=".45";
    document.getElementById("buyHint").textContent = U("buySoon");
    /* fake-door instrumentation: the real signal — did they act, not just look */
    TEL.buyIntent[deck] = (TEL.buyIntent[deck]||0)+1; save(TKEY,TEL);
  };
}

/* ---------------- duet invite — shareable code, copy only, no real sync (Track B) ---------------- */
function duetCode(){
  var saved = LS.get("prism.duet.code.v1");
  if(saved) return saved;
  var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", code = "";
  for(var i=0;i<6;i++) code += chars[Math.floor(Math.random()*chars.length)];
  LS.set("prism.duet.code.v1", code);
  return code;
}
function screenDuet(){
  var code = duetCode();
  app.innerHTML =
    '<div class="spread"><h1 style="font-size:21px;letter-spacing:3px">'+U("duetCard")+'</h1>'+
      '<button class="ghost" id="back">'+U("home")+'</button></div>'+
    '<div class="sub">'+U("duetDesc")+'</div>'+
    '<div class="h2">'+U("shareCode")+'</div>'+
    '<div class="body" style="text-align:center;font-size:30px;font-weight:700;letter-spacing:7px;'+
      'font-variant-numeric:tabular-nums;color:var(--ink)">'+code+'</div>'+
    '<button class="next" id="copycode" style="margin-top:16px">'+U("copyCode")+'</button>'+
    '<div class="dist" style="text-align:center;margin-top:8px">'+U("duetSoon")+'</div>';
  document.getElementById("back").onclick = screenHome;
  document.getElementById("copycode").onclick = () => {
    copy(code);
    document.getElementById("copycode").textContent = U("copied");
  };
}

/* radar of lenses — the "prism". mini=true drops labels for a small in-header use (Hook 4). */
function prismSvg(prof,total,mini){
  var R=68,cx=110,cy=84,n=LENS_ORDER.length,max=Math.max.apply(null,LENS_ORDER.map(k=>prof[k]||0))||1;
  var pt = (i,r) => {var a=-Math.PI/2+i*2*Math.PI/n;return [cx+r*Math.cos(a),cy+r*Math.sin(a)*0.82]};
  var grid = [0.33,0.66,1].map(f =>
    '<polygon points="'+LENS_ORDER.map((k,i)=>pt(i,R*f).map(v=>v.toFixed(1)).join(",")).join(" ")+
    '" fill="none" stroke="var(--line)"/>').join("");
  var poly = '<polygon points="'+LENS_ORDER.map((k,i)=>
    pt(i,8+R*0.92*((prof[k]||0)/max)).map(v=>v.toFixed(1)).join(",")).join(" ")+
    '" fill="var(--violet-wash)" stroke="var(--violet)" stroke-width="1.5"/>';
  var dots = LENS_ORDER.map((k,i)=>{
    if(!prof[k]) return "";
    var p = pt(i,8+R*0.92*(prof[k]/max));
    return '<circle cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="3.2" fill="'+LC(k)+'"/>';
  }).join("");
  var labs = mini ? "" : LENS_ORDER.map((k,i)=>{
    var p = pt(i,R+17);
    return '<text x="'+p[0].toFixed(1)+'" y="'+(p[1]+3).toFixed(1)+'" font-size="8.5" fill="'+
      (prof[k]?LC(k):"var(--dim)")+'" text-anchor="middle" font-family="system-ui">'+
      T(LENS[k]).split(" ")[0]+'</text>';
  }).join("");
  var vb = mini ? "18 6 184 156" : "0 0 220 170";
  return '<svg viewBox="'+vb+'" style="width:100%;'+(mini?'':'max-width:300px;')+'display:block;margin:0 auto">'+
         grid+poly+dots+labs+'</svg>';
}

/* first launch shows the intro; every later launch goes straight to the decks.
   #intro (or ?intro) in the URL forces the onboarding on this open — for demos. */
var FORCE_INTRO = /intro/.test(location.hash) || /[?&]intro/.test(location.search);
if(!FORCE_INTRO && LS.get("prism.seen.v1")) screenHome(); else screenIntro(0);
