# PRISM Motion System Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a shared motion-token system and animate the card-entrance / answer-selection / post-answer-reveal / swipe-skip interactions in PRISM, without changing layout, spacing, color, or typography.

**Architecture:** A new `js/motion.js` module holds timing tokens and reusable WAAPI-based animation primitives (`enterCard`, `springPress`, `releasePress`, `sweepHighlight`, `revealBlock`, `pulseVerdict`), loaded before `js/app.js`. `app.js` calls these primitives at three existing call sites (`screenCard()`, `answer()`, `swipeToSkip()`) — no changes to data flow, telemetry, or screen-routing logic. `css/styles.css` gains motion-token custom properties and a few new/updated rules the primitives depend on.

**Tech Stack:** Vanilla JS (ES5-compatible style, matching existing code), native CSS transitions/keyframes, Web Animations API (`Element.animate()`). No build step, no test framework — this project has neither, and neither is being introduced. Every task ends with **manual verification**: serve the app locally and check specific, observable behavior in the browser, matching the verification approach already used by this project's own conventions (see spec §Verification plan).

## Global Constraints

- Layout, spacing, color values, and typography are **not** to change — only motion/timing/easing (per the approved design spec).
- All new animated properties must be compositor-friendly: `transform`, `opacity`, `filter`, `clip-path`, `box-shadow` only — no animating `width`/`height`/`top`/`left`.
- Every new animation primitive must degrade to an ~80ms opacity-only fade (no delay, no blur/scale/translate) when `matchMedia('(prefers-reduced-motion: reduce)').matches` is true.
- No new dependencies, no build tooling, no bundler — keep the "open `index.html` directly" workflow intact.
- Existing telemetry (`TEL`, `DIST`, `DEPTHLOG`, `ANSWERS`), localStorage keys, skip-threshold (`dx < -95`), and horizontal/vertical drag-lock logic must behave identically to today — only the visual/motion layer changes.
- Motion tokens: `--dur-fast:200ms`, `--dur-medium:300ms`, `--dur-slow:550ms`, `--ease-out:cubic-bezier(.16,1,.3,1)`, `--ease-inout:cubic-bezier(.65,0,.35,1)`, `--ease-spring:cubic-bezier(.34,1.2,.4,1)` (spring reserved for press/release only, no bounce/overshoot).

---

## File Structure

- **Create** `js/motion.js` — motion tokens (as JS constants, mirroring the CSS custom properties) + reduced-motion guard + reusable animation primitives. No dependency on `app.js` or `data.js`; pure DOM/WAAPI utility module, same pattern as `data.js` being a standalone dependency `app.js` loads first.
- **Modify** `index.html` — add `<script src="js/motion.js"></script>` before `js/app.js`'s script tag.
- **Modify** `css/styles.css` — add motion tokens to the base `:root{}` block; add `.motion-sweep` rule; update `.opt`, `.stack` rules to support the primitives.
- **Modify** `js/app.js` — call `MOTION.*` primitives at three call sites: `screenCard()` (card entrance), `answer()` (selection feedback + post-answer sequence + reveal), `swipeToSkip()` (physics tuning). No new functions added to `app.js` beyond what's shown below; no existing function signatures change except `swipeToSkip()`'s internals.

---

## Task 1: Motion tokens and primitives module

**Files:**
- Create: `js/motion.js`
- Modify: `index.html:21-22`
- Modify: `css/styles.css` (base `:root{}` block, currently `css/styles.css:4-14`)

**Interfaces:**
- Produces: global `MOTION` object with:
  - `MOTION.DUR_FAST` (200), `MOTION.DUR_MEDIUM` (300), `MOTION.DUR_SLOW` (550) — numbers, milliseconds
  - `MOTION.EASE_OUT`, `MOTION.EASE_INOUT`, `MOTION.EASE_SPRING` — strings, CSS easing function values
  - `MOTION.reduced()` — returns boolean
  - `MOTION.enterCard(el)` — animates `el` in place, no return value
  - `MOTION.springPress(el)` / `MOTION.releasePress(el)` — sets/resets `el.style.transform`, no return value
  - `MOTION.sweepHighlight(el, opts)` — `opts.big` (boolean, optional) selects the larger/dimmer sweep variant; appends and self-removes a `.motion-sweep` child of `el`, no return value
  - `MOTION.revealBlock(el)` — animates `el` in place, no return value
  - `MOTION.pulseVerdict(el, colorCss)` — `colorCss` is a CSS color string (e.g. `"var(--mint)"`); animates `el`'s `box-shadow`, no return value
- Consumes: nothing (first task, no prior code).

- [ ] **Step 1: Add motion tokens to `css/styles.css`**

In the base `:root{}` block (`css/styles.css:4-14`), the last line is:
```css
--next1:#8B6FD1;--next2:#7C5CC4;--on-accent:#FFFFFF;--violet-wash:rgba(124,92,196,.18);
--panel:rgba(28,26,23,.045);--dot-off:#E6E1D3;
--beam-op:.08;--q-font:ui-serif,Georgia,"Times New Roman",serif;
```
Add a new line directly after `--beam-op:.08;--q-font:ui-serif,Georgia,"Times New Roman",serif;` and before the closing `}`:
```css
--dur-fast:200ms;--dur-medium:300ms;--dur-slow:550ms;
--ease-out:cubic-bezier(.16,1,.3,1);--ease-inout:cubic-bezier(.65,0,.35,1);--ease-spring:cubic-bezier(.34,1.2,.4,1);
```
These are theme-independent, so they go in the base `:root{}` block (not the `:root[data-theme="dark"]{}` override block) — both themes inherit them unchanged.

- [ ] **Step 2: Create `js/motion.js`**

```js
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
    if(!el) return;
    el.style.transition = "transform "+DUR_FAST+"ms "+EASE_SPRING;
    el.style.transform = "scale(.99)";
  }
  function releasePress(el){
    if(!el) return;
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
```

- [ ] **Step 3: Add the `.motion-sweep` CSS rule**

Add to `css/styles.css`, directly after the `.card::before{...}` / `.card.fact::before{...}` / `.card.mirror::before{...}` rules (currently `css/styles.css:93-96`):
```css
.motion-sweep{position:absolute;inset:0;pointer-events:none;
  background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.55) 50%,transparent 70%);
  mix-blend-mode:screen}
.motion-sweep.big{background:linear-gradient(100deg,transparent 35%,rgba(255,255,255,.35) 50%,transparent 65%)}
:root[data-theme="dark"] .motion-sweep{background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.28) 50%,transparent 70%)}
```

- [ ] **Step 4: Wire the script tag**

In `index.html`, current lines 21-22:
```html
<script src="js/data.js"></script>
<script src="js/app.js"></script>
```
Change to:
```html
<script src="js/data.js"></script>
<script src="js/motion.js"></script>
<script src="js/app.js"></script>
```

- [ ] **Step 5: Manually verify**

Run: `cd app && python3 -m http.server 8000`, open `http://localhost:8000/`.
Open DevTools console, run `typeof MOTION` — expected: `"object"`.
Run `MOTION.reduced()` — expected: `false` (unless the OS is set to reduce motion).
Run `MOTION.EASE_SPRING` — expected: `"cubic-bezier(.34,1.2,.4,1)"`.
Confirm the app still loads to the intro/home screen with no console errors (motion.js must not throw on load, and must not be referenced by anything yet since no call sites exist).

- [ ] **Step 6: Commit**

```bash
git add js/motion.js index.html css/styles.css
git commit -m "Add motion system tokens and reusable animation primitives"
```

---

## Task 2: Card entrance animation

**Files:**
- Modify: `js/app.js:171-203` (`screenCard()`)

**Interfaces:**
- Consumes: `MOTION.enterCard(el)` from Task 1.
- Produces: nothing new consumed by later tasks (card entrance is a terminal effect).

- [ ] **Step 1: Call `MOTION.enterCard` after the card is built**

In `js/app.js`, `screenCard()` currently ends with (lines 196-203):
```js
  document.getElementById("quit").onclick = screenHome;
  [].forEach.call(app.querySelectorAll(".opt"), b =>
    b.onclick = () => answer(c, parseInt(b.dataset.k,10)));
  swipeToSkip(document.getElementById("card"), () => {
    TEL.byType[c.type].skip++; run.skipped++; save(TKEY,TEL); run.i++; screenCard();
  });
}
```
Change to:
```js
  document.getElementById("quit").onclick = screenHome;
  [].forEach.call(app.querySelectorAll(".opt"), b =>
    b.onclick = () => answer(c, parseInt(b.dataset.k,10)));
  swipeToSkip(document.getElementById("card"), () => {
    TEL.byType[c.type].skip++; run.skipped++; save(TKEY,TEL); run.i++; screenCard();
  });
  MOTION.enterCard(document.getElementById("card"));
}
```

- [ ] **Step 2: Manually verify**

Reload `http://localhost:8000/`, click through the intro (or add `?intro` to skip re-forcing it), start any deck.
Expected: each card fades in over ~240ms with a slight blur-to-sharp and scale-up-from-98.5% settle — most visible on the very first card of a run and on every "next" transition.
Tap "next" repeatedly through 3-4 cards — confirm the entrance plays every time, not just the first.
In DevTools > Rendering > "Emulate CSS media feature prefers-reduced-motion", set to `reduce`, reload, start a deck — confirm cards now appear with a fast plain fade (no blur/scale/slide).

- [ ] **Step 3: Commit**

```bash
git add js/app.js
git commit -m "Animate card entrance with the motion system"
```

---

## Task 3: Answer selection feedback

**Files:**
- Modify: `js/app.js:234-256` (`answer()`, marking-options section)
- Modify: `css/styles.css:104-106` (`.opt` rule)

**Interfaces:**
- Consumes: `MOTION.springPress(el)`, `MOTION.releasePress(el)`, `MOTION.sweepHighlight(el, opts)`, `MOTION.DUR_FAST` from Task 1.
- Produces: `pickedBtn` (local variable inside `answer()`) — a reference to the tapped `.opt` element, needed by Task 4's post-answer sequence in the same function.

- [ ] **Step 1: Give `.opt` a positioning context for the sweep overlay**

In `css/styles.css`, current `.opt` rule (lines 104-106):
```css
.opt{text-align:left;background:var(--opt-bg);border:1px solid var(--line);color:var(--ink);
  border-radius:13px;padding:13px 15px;font-size:16px;line-height:1.38;font-family:inherit;
  cursor:pointer;transition:.13s}
```
Change to:
```css
.opt{position:relative;overflow:hidden;text-align:left;background:var(--opt-bg);border:1px solid var(--line);color:var(--ink);
  border-radius:13px;padding:13px 15px;font-size:16px;line-height:1.38;font-family:inherit;
  cursor:pointer;transition:border-color var(--dur-fast) var(--ease-out),background-color var(--dur-fast) var(--ease-out)}
```
(`position:relative` + `overflow:hidden` contain the `.motion-sweep` child; the previous shorthand `transition:.13s` is replaced with the same effect using the shared tokens.)

- [ ] **Step 2: Capture the picked button and trigger press + sweep**

In `js/app.js`, `answer(c, k)` currently has this marking block (lines 244-255):
```js
  /* mark options */
  [].forEach.call(app.querySelectorAll(".opt"), (b,idx) => {
    b.disabled = true;
    if(c.type==="fact"){
      if(c.opts[idx].ok) b.className="opt ok";
      else if(idx===k) b.className="opt pick";
      else b.className="opt no";
    }else{
      b.className = idx===k ? "opt pick" : "opt no";
    }
  });
  var hint = app.querySelector(".skiphint"); if(hint) hint.remove();
```
Change to:
```js
  /* mark options */
  var pickedBtn = null;
  [].forEach.call(app.querySelectorAll(".opt"), (b,idx) => {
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
```

- [ ] **Step 3: Manually verify**

Reload, start a deck, tap an answer option.
Expected: the tapped option visibly scales down to ~99% and settles back over ~200ms; its border/background transitions smoothly (not instantly) to the "picked" color; a soft diagonal light band sweeps once across the tapped option only, over ~250ms, then disappears (inspect via DevTools Elements panel — the `.motion-sweep` child should appear and then remove itself from the DOM after the animation).
Confirm untapped options (which get `.opt.no` or `.opt.ok`) do **not** get a sweep — only the tapped one does.
Confirm this still works for both Fact-type cards (where the correct answer also gets marked `.ok`) and Mirror-type cards.

- [ ] **Step 4: Commit**

```bash
git add js/app.js css/styles.css
git commit -m "Add tactile press and refraction sweep to answer selection"
```

---

## Task 4: Post-answer sequence and reveal upgrade

**Files:**
- Modify: `js/app.js:257-292` (`answer()`, reveal section)
- Modify: `css/styles.css:114-115` (`.rev` rule / `up` keyframes)

**Interfaces:**
- Consumes: `pickedBtn` (from Task 3, same function scope), `MOTION.sweepHighlight(el,{big:true})`, `MOTION.pulseVerdict(el,colorCss)`, `MOTION.revealBlock(el)`, `MOTION.reduced()` from Task 1.
- Produces: nothing new consumed by later tasks (terminal effect within this phase).

- [ ] **Step 1: Update the `.rev` CSS — keep the old keyframe only as the reduced-motion shape**

Current (`css/styles.css:114-115`):
```css
.rev{margin-top:14px;border-top:1px solid var(--line);padding-top:13px;animation:up .22s ease}
@keyframes up{from{opacity:0;transform:translateY(7px)}to{opacity:1;transform:none}}
```
Change to:
```css
.rev{margin-top:14px;border-top:1px solid var(--line);padding-top:13px}
@keyframes up{from{opacity:0;transform:translateY(7px)}to{opacity:1;transform:none}}
```
(Drops the CSS `animation:` shorthand — the reveal is now driven by `MOTION.revealBlock()` via WAAPI in JS, so the class no longer self-animates on append. The `up` keyframe stays defined since `.clash` at `css/styles.css:121-122` still uses `animation:up .22s ease` independently and must be untouched.)

- [ ] **Step 2: Replace the synchronous reveal append with the sequenced version**

In `js/app.js`, `answer(c, k)` currently ends with (lines 257-292):
```js
  /* reveal */
  var rev = document.createElement("div");
  rev.className="rev";
  var head, body="";
  if(c.type==="fact"){
    head = '<div class="verdict" style="color:'+(correct?"var(--mint)":"var(--gold)")+'">'+
           (correct?U("right"):U("wrong"))+'</div>';
    body = '<div class="ins">'+T(c.ins)+'</div>';
  }else{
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
  document.getElementById("card").appendChild(rev);
  wireReveal(c);
  rev.scrollIntoView({behavior:"smooth",block:"nearest"});
}
```
Change to:
```js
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
  var pause = rm ? 0 : 150, sweepWait = rm ? 0 : 350;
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
```

- [ ] **Step 2: Manually verify**

Reload, start a deck, tap an answer.
Expected sequence, ~500ms total before the explanation appears: the option-level sweep from Task 3 plays, a brief pause, then a larger/dimmer light sweep crosses the whole card, the card's border/shadow briefly glows the verdict color (mint/gold for Fact, the mirror color for Mirror cards), and then the explanation block expands into view with a blur-to-sharp clip-reveal (not the old instant slide-up).
Confirm this reads as "the app is thinking," not as added lag — if the pause feels long, that's a tuning note, not a functional bug (the design spec's stated target is ~500-650ms perceived pause).
With DevTools reduced-motion emulation on: confirm the reveal appears almost immediately (no 150ms/350ms delays) with a plain fast fade, matching Task 1's reduced-motion contract.
Confirm `share`/`save`/`next`/the WHY-SOURCE-ACT ladder buttons inside the revealed block still work exactly as before (this task must not change `wireReveal()` itself).
Confirm Mirror-card drift/distribution data (`ANSWERS`, `DIST`, `prof`) is still written — check `localStorage.getItem("prism.answers.v1")` grows by one entry per Mirror answer, same as before this change.

- [ ] **Step 3: Commit**

```bash
git add js/app.js css/styles.css
git commit -m "Add post-answer thinking sequence and upgrade reveal animation"
```

---

## Task 5: Swipe-to-skip physics polish

**Files:**
- Modify: `js/app.js:205-232` (`swipeToSkip()`)
- Modify: `css/styles.css:88` (`.stack` rule)

**Interfaces:**
- Consumes: `MOTION.DUR_FAST`, `MOTION.DUR_MEDIUM` (values only, referenced via the CSS tokens `var(--dur-fast)`/`var(--dur-medium)` — no direct JS call into `MOTION` needed here since this task uses inline `style.transition` strings).
- Produces: nothing new consumed by later tasks.

- [ ] **Step 1: Add perspective to the swipe's parent**

Current (`css/styles.css:88`):
```css
.stack{position:relative;flex:1;display:flex;flex-direction:column}
```
Change to:
```css
.stack{position:relative;flex:1;display:flex;flex-direction:column;perspective:800px}
```

- [ ] **Step 2: Recalibrate rotation and easing in `swipeToSkip()`**

Current (`js/app.js:205-232`):
```js
/* horizontal drag = skip; vertical stays free for scrolling */
function swipeToSkip(el, onSkip){
  var x0=0,y0=0,dx=0,drag=false,lock=null;
  el.addEventListener("pointerdown", e => {
    if(e.target.closest("button")) return;
    drag=true;lock=null;x0=e.clientX;y0=e.clientY;el.setPointerCapture(e.pointerId);
  });
  el.addEventListener("pointermove", e => {
    if(!drag) return;
    dx=e.clientX-x0; var dy=e.clientY-y0;
    if(lock===null && (Math.abs(dx)>8||Math.abs(dy)>8)) lock = Math.abs(dx)>Math.abs(dy)?"x":"y";
    if(lock!=="x") return;
    el.style.transform="translateX("+dx+"px) rotate("+(dx/28)+"deg)";
    el.style.opacity = String(1-Math.min(Math.abs(dx)/300,.55));
  });
  el.addEventListener("pointerup", () => {
    if(!drag) return; drag=false;
    if(lock==="x" && dx < -95){
      el.style.transition="transform .18s,opacity .18s";
      el.style.transform="translateX(-120%) rotate(-14deg)";el.style.opacity="0";
      setTimeout(onSkip,150);
    }else{
      el.style.transition="transform .2s,opacity .2s";el.style.transform="";el.style.opacity="1";
      setTimeout(()=>{el.style.transition=""},210);
    }
    dx=0;lock=null;
  });
}
```
Change to:
```js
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
```

- [ ] **Step 3: Manually verify**

Reload, start a deck. Slowly drag a card left by ~60-90px and release without crossing the skip threshold — confirm it springs back smoothly (no bounce/overshoot) using the new easing.
Drag past `dx < -95` and release — confirm the card flies off to the left and the next card loads via `onSkip` (check that `TEL.byType[c.type].skip` in `localStorage.getItem("prism.telemetry.v2")` increments — this logic must be untouched).
Perform a fast flick (quick short drag then release) vs. a slow deliberate drag of the same final distance — confirm the fast flick visibly rotates more (velocity contribution) while the slow drag stays closer to the small baseline rotation.
Confirm vertical scroll (if content overflows) still works and is not hijacked by the horizontal drag lock.
Confirm tapping an answer option (a `<button>` inside the card) still works and does not trigger a drag (the `e.target.closest("button")` guard in `pointerdown` is unchanged).

- [ ] **Step 4: Commit**

```bash
git add js/app.js css/styles.css
git commit -m "Recalibrate swipe-to-skip rotation with velocity and perspective"
```

---

## Self-Review Notes

- **Spec coverage:** Motion tokens (Task 1) → Card entrance (Task 2) → Answer selection tactile/border/sweep (Task 3) → Post-answer pause/sweep/pulse/reveal (Task 4) → Swipe physics (Task 5). All five spec sections have a task. Reduced-motion handling is embedded in Task 1's primitives and exercised in every subsequent task's verification step, not a separate task (it has no independent deliverable).
- **Placeholder scan:** No TBD/TODO; every step shows complete, runnable code with exact file locations.
- **Type/name consistency:** `MOTION.*` primitive names and signatures introduced in Task 1 are used identically (same names, same argument order) in Tasks 2-4. `pickedBtn` is introduced in Task 3 and consumed in Task 4 within the same `answer()` function scope — verified no other task assumes a different name for it.
