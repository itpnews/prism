# PRISM Motion System — Phase 1 Design

**Status:** approved, ready for implementation planning
**Scope of this document:** Phase 1 only (Motion System Foundation + Card + Answer core loop). Phases 2–4 are listed at the end for roadmap context but are not designed yet — each gets its own spec before it's built.

## Context

The full motion brief (see conversation / operator's brief, 2026-07-31) asks for a premium, Apple-Design-Award-caliber motion treatment across the entire PRISM app: living background, card entrance, answer selection, post-answer sequencing, accordion reveals, a light-beam progress indicator, button states, paper-like swipe physics, desktop parallax, a reusable light-effect library, a glass-prism motif, a splash sequence, loading states, and a 10-piece glass illustration system for empty states.

This is layout/spacing/color-neutral by explicit instruction — the approved UI does not change. Only motion, lighting, depth, and micro-interactions are in scope, system-wide.

That's roughly 20 largely-independent subsystems — too large for one spec or one implementation pass. Decomposed into 4 phases, built and verified one at a time:

1. **Core loop** — Motion System tokens + Card entrance + Answer selection + post-answer sequencing + swipe polish *(this document)*
2. **Chrome** — Progress beam, button hover/press/release states, WHY/SOURCE/ACTION accordion reveal
3. **Ambience** — Living background (gradient drift, volumetric light, glass noise), desktop parallax, reusable light-effect library (sweep, refraction, glass reflection, inner glow, edge highlight, spectrum beam)
4. **Identity** — Splash sequence, prism-refraction loading state, real glass-prism glyph (replacing phase 1's placeholder sweep), 10-piece glass illustration system for empty states

## Codebase constraints that shape this design

- PRISM is a dependency-free, no-build-step vanilla HTML/CSS/JS app (`app/index.html`, `app/css/styles.css`, `app/js/app.js`, `app/js/data.js`). No React, no Framer Motion. All motion is native CSS transitions/keyframes + the Web Animations API.
- Screens render via full `innerHTML` replacement (`screenHome()`, `screenCard()`, `screenEnd()`, etc. each wipe and rebuild the DOM). There is no "outgoing" DOM to animate against on a screen change. Phase 1 sidesteps this entirely by only animating *within* a freshly-built card (entrance, selection, reveal) — no cross-screen exit/enter choreography needed yet. Cross-screen transition orchestration, if ever needed, is deferred to whichever future phase actually requires it.
- Existing motion already in place and preserved: the rotating conic-gradient beam (`.beam`), the swipe-to-skip drag (`swipeToSkip()`), and the basic `.rev` fade/slide-up reveal (being upgraded, not replaced wholesale, in this phase).

## Architecture

**New file:** `js/motion.js`, loaded in `index.html` before `js/app.js`. Holds:
- The shared timing/easing tokens (mirrored as CSS custom properties for use in stylesheet transitions, and as JS constants for WAAPI calls)
- A `prefersReducedMotion()` guard, checked once
- Reusable primitives: `enterCard(el)`, `springPress(el)`, `releasePress(el)`, `sweepHighlight(el)`, `revealBlock(el)`

Kept separate from `app.js` the same way `data.js` already is — motion is a reusable, cross-cutting concern that later phases (2–4) will also import from, not application/business logic.

**Files touched this phase:**
- `index.html` — one new `<script src="js/motion.js"></script>` tag, before `app.js`
- `js/motion.js` — new file, tokens + primitives (above)
- `css/styles.css` — new `:root` motion tokens; updated `.opt`, `.rev`, `.card` rules to support the new sequences; new sweep/glow rule
- `js/app.js` — minimal call-site changes only, at `screenCard()` (card entrance), `answer()` (selection + post-answer sequencing), and `swipeToSkip()` (physics tuning). No changes to data flow, telemetry, or screen logic.

## Motion tokens

Added to `:root` in `styles.css`:

```css
--dur-fast: 200ms;
--dur-medium: 300ms;
--dur-slow: 550ms;
--ease-out: cubic-bezier(.16,1,.3,1);      /* entrances */
--ease-inout: cubic-bezier(.65,0,.35,1);   /* combined moves */
--ease-spring: cubic-bezier(.34,1.2,.4,1); /* press/release only — snappy, settles, no overshoot */
```

Mirrored as constants in `motion.js` for WAAPI calls (which don't read CSS custom properties directly without a getComputedStyle round-trip — cheaper to duplicate 6 small constants than to read them from the DOM on every animation call).

**Reduced motion:** `motion.js` exposes `prefersReducedMotion()` (wraps `matchMedia('(prefers-reduced-motion: reduce)')`). Every primitive checks it first and, if true, substitutes an ~80ms opacity-only fade with no blur/scale/translate/delay. This is a single guard point, not per-effect logic.

## Card entrance

On every `screenCard()` render, after the card's HTML is built: animate the `#card` element from `opacity:0, filter:blur(8px), transform:scale(.985) translateY(6px)` to `opacity:1, filter:blur(0), transform:scale(1) translateY(0)`, 240ms, `--ease-out`, via one `el.animate([...], {...})` WAAPI call in `enterCard()`.

## Answer selection (on tap, inside `answer(c, k)`)

1. **Tactile scale** — the tapped `.opt` scales to 99% immediately and holds (not just the existing `:active` pseudo-class, which releases on pointer-up mid-processing). Implemented as a class toggle with a CSS transition, `--dur-fast`.
2. **Border lights up** — existing `.pick`/`.ok`/`.no` class swap gets an explicit `transition: border-color, background-color var(--dur-fast) var(--ease-out)` (currently relies on the generic `.opt{transition:.13s}`; made explicit and tuned to the token).
3. **Refraction sweep** — a `::after` pseudo-element gradient (soft diagonal light band) animates `translateX(-100%) → translateX(100%)` across the selected `.opt` only, ~250ms, triggered by `sweepHighlight(el)`.
4. **Glow fade-out** — sweep opacity ramps to 0 over the tail of the same animation (no separate step).

## Post-answer "thinking" sequence

Replaces the current synchronous `rev` append in `answer()`:

1. Selection lands (sweep above plays).
2. ~150ms pause.
3. Placeholder light-sweep plays across the *whole card* (~350ms) — a soft diagonal gradient band, same visual family as the answer-selection sweep but larger and dimmer. This stands in for "light passes through prism"; the real prism glyph replaces this placeholder in Phase 4 (Identity) without changing the timing or trigger point.
4. Card border briefly pulses toward the verdict color (mint for correct/mirror-neutral, gold for incorrect) — a `box-shadow`/border-color transition, not a new element.
5. The `.rev` block is appended and revealed via `revealBlock(el)`: `clip-path` inset expand (top-down) + `blur(6px)→0` + `opacity:0→1` + `translateY(8px)→0`, `--dur-medium`, `--ease-out`. Replaces the current flat `up` keyframe (kept as the reduced-motion fallback shape, just faster).

Total perceived pause from tap to reveal fully settled: ~500–650ms. This is a deliberate design point from the brief ("the app should feel like it is thinking, not loading") — verified by feel during manual testing, not a hard assertion in code.

## Swipe-to-skip polish (`swipeToSkip()`)

- Add `perspective` to the card's parent (`.stack`) so the existing rotation reads with subtle depth instead of a flat 2D tilt.
- Recalibrate rotation: currently `rotate(dx/28deg)`, purely distance-driven, reaching ~3.4–10.7° over the existing 95–300px drag range. New formula blends distance with release velocity, capped near the brief's 0.8° baseline for small/slow drags and scaling up only for fast flicks — large slow drags no longer over-rotate.
- Release transition: swap the current ad hoc `.18s` transition for `--ease-spring` (settles cleanly, no bounce, matches the token used for press/release elsewhere).
- No change to the skip threshold (`dx < -95`), the vertical-scroll lock, or the telemetry/skip logic — physics only.

## Explicitly out of scope (this phase)

Background ambience, parallax, progress beam, button hover/press/release system (buttons elsewhere in the app besides the answer options), accordion (WHY/SOURCE/ACTION) reveal, the real prism glyph, splash screen, loading spinner replacement, empty-state illustrations, the reusable light-effect library beyond the two sweep uses defined above. These are Phases 2–4.

## Verification plan

- Manual: run `python3 -m http.server` in `app/`, walk a full card cycle (Fact and Mirror card types) in both themes (light/dark) and both languages, confirm entrance/selection/sweep/reveal read as designed and timings feel right.
- Confirm `prefers-reduced-motion: reduce` (via OS setting or DevTools emulation) collapses every new animation to the ~80ms fade fallback, with no leftover delay before the reveal appears.
- DevTools Performance panel: confirm the card-entrance and post-answer sequence stay on the compositor (transform/opacity/filter/clip-path only, no layout-triggering properties animated), sustain 60fps on a mid-tier device profile.
- Confirm swipe-to-skip still triggers on `dx < -95`, still locks to horizontal vs vertical the same as before, and telemetry (`TEL.byType[c.type].skip`) still increments correctly — physics changes must not touch this logic path.
- No regression: `screenHome()`, `screenEnd()`, `screenMonetize()`, `screenDuet()`, telemetry, localStorage keys, and language/theme toggles are untouched by this phase and should behave exactly as before.
