/* PRISM motion system. Shared timing tokens and reusable animation
   primitives, used by app.js. Depends on nothing; must load before app.js. */
var MOTION = (function(){
  var DUR_FAST = 200, DUR_MEDIUM = 300, DUR_SLOW = 550;
  var EASE_OUT = "cubic-bezier(.16,1,.3,1)";
  var EASE_INOUT = "cubic-bezier(.65,0,.35,1)";
  var EASE_SPRING = "cubic-bezier(.34,1.2,.4,1)";

  function reduced(){
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function enterCard(el){
    if(!el) return;
    if(reduced()){
      el.animate([{opacity:0},{opacity:1}], {duration:80, easing:"linear"});
      return;
    }
    el.animate([
      {opacity:0, filter:"blur(8px)", transform:"scale(.985) translateY(6px)"},
      {opacity:1, filter:"blur(0)", transform:"scale(1) translateY(0)"}
    ], {duration:240, easing:EASE_OUT});
  }

  function springPress(el){
    if(!el || reduced()) return;
    el.style.transition = "transform "+DUR_FAST+"ms "+EASE_SPRING;
    el.style.transform = "scale(.99)";
  }
  function releasePress(el){
    if(!el || reduced()) return;
    el.style.transform = "scale(1)";
  }

  function sweepHighlight(el, opts){
    if(!el || reduced()) return;
    opts = opts || {};
    var sweep = document.createElement("div");
    sweep.className = "motion-sweep" + (opts.big ? " big" : "");
    el.appendChild(sweep);
    var anim = sweep.animate([
      {transform:"translateX(-120%)", opacity:0},
      {transform:"translateX(0%)", opacity:(opts.big?0.35:0.55), offset:.5},
      {transform:"translateX(120%)", opacity:0}
    ], {duration:(opts.big?350:250), easing:EASE_OUT});
    anim.onfinish = function(){ if(sweep.parentNode) sweep.parentNode.removeChild(sweep); };
  }

  function revealBlock(el){
    if(!el) return;
    if(reduced()){
      el.animate([{opacity:0},{opacity:1}], {duration:80, easing:"linear"});
      return;
    }
    el.animate([
      {opacity:0, filter:"blur(6px)", transform:"translateY(8px)", clipPath:"inset(0 0 100% 0)"},
      {opacity:1, filter:"blur(0)", transform:"translateY(0)", clipPath:"inset(0 0 0% 0)"}
    ], {duration:DUR_MEDIUM, easing:EASE_OUT});
  }

  function pulseVerdict(el, colorCss){
    if(!el || reduced()) return;
    el.animate([
      {boxShadow:"0 18px 50px -22px #000"},
      {boxShadow:"0 18px 50px -22px #000, 0 0 0 1px "+colorCss+", 0 0 24px -4px "+colorCss},
      {boxShadow:"0 18px 50px -22px #000"}
    ], {duration:DUR_SLOW-150, easing:EASE_INOUT});
  }

  return {
    DUR_FAST:DUR_FAST, DUR_MEDIUM:DUR_MEDIUM, DUR_SLOW:DUR_SLOW,
    EASE_OUT:EASE_OUT, EASE_INOUT:EASE_INOUT, EASE_SPRING:EASE_SPRING,
    reduced:reduced, enterCard:enterCard, springPress:springPress, releasePress:releasePress,
    sweepHighlight:sweepHighlight, revealBlock:revealBlock, pulseVerdict:pulseVerdict
  };
})();
