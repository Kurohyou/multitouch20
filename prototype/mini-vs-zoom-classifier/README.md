# PROTOTYPE — resting-mini vs. pan/zoom classifier

Resolves [ticket #8](https://github.com/Kurohyou/multitouch20/issues/8) on the
[Multitouch20 spec map (#1)](https://github.com/Kurohyou/multitouch20/issues/1).
Throwaway — do not merge into `master`.

## Question

Touch20's existing two-finger gesture handling (`src/main.js`) treats *any*
two simultaneous touches as a pan/pinch-zoom candidate. Multitouch20 adds
resting minis — physical pieces left standing on the board as continuous
touch contacts — and any two of those look identical to that gesture even
though nobody intended to zoom. [Research from ticket #2](https://github.com/Kurohyou/multitouch20/issues/2)
found no portable hardware signal (contact size, pressure, touch type) that
tells a mini from a finger across Chrome/Firefox/Safari — the only signals
available everywhere are a contact's stable identifier, its position, and
therefore its duration and movement over time. So: given N simultaneous
touch contacts, some possibly resting on tokens, how do we decide which
pair (if any) is a genuine two-finger gesture, using only hit-testing plus
duration/motion?

[#5's state model](https://github.com/Kurohyou/multitouch20/issues/5) left
`hitTokenId` as an input at `TOUCH_START` rather than computing it, exactly
so this ticket could own that decision, and already sketched
`unboundActiveContacts` as the hook this classifier fills in.

## Design

[`classifier.js`](classifier.js) — a pure reducer, no DOM, no timers of its
own (`TICK` driven externally, same pattern as [#5](https://github.com/Kurohyou/multitouch20/issues/5)
and [#7](https://github.com/Kurohyou/multitouch20/issues/7)).

- **Hit-test at `TOUCH_START`**: a touch landing on a token's footprint
  becomes a *candidate* — `classification: 'settling'` — rather than
  immediately bound. A touch landing on open canvas is unambiguously
  `'finger'` from frame one.
- **Settle window** (default 200ms) + **jitter radius** (default 6px): a
  `'settling'` contact that stays within the jitter radius for the whole
  window graduates to `'resting'` and is bound to the token
  (`boundTokenId`). One that moves past the jitter radius *before* the
  window elapses is reclassified `'finger'` instead, and the token is never
  bound. This is what stops a genuine two-finger pinch from being eaten
  just because one finger happened to land on a token — it only takes one
  frame of real motion to prove it wasn't a resting mini.
- **Gesture pairing** only ever considers contacts currently classified
  `'finger'`. Exactly two of them re-applies `src/main.js`'s existing
  opposite-direction-deltas-vs-same-direction heuristic (zoom vs. pan) to
  decide which. Any number of `'resting'` or `'settling'` contacts on
  screen at the same time is invisible to this check — so N resting minis
  can never be misread as a zoom, and a genuine two-finger gesture
  elsewhere on the board still works regardless of how many minis are
  resting.

[`harness.html`](harness.html) — a touch-enabled stage with two fixed
tokens, real `touchstart`/`touchmove`/`touchend` handling for any number of
simultaneous contacts, live-tunable settle-window/jitter inputs, a
contact-by-contact classification readout, and a visible pan/zoom effect
(reusing `main.js`'s own math) so a genuine gesture is felt, not just
logged. Four scripted simulate buttons cover the cases a single mouse can't
drive (multiple simultaneous contacts): two resting minis, an open-canvas
pinch, a pinch where one finger starts on a token, and one resting mini
alongside a separate two-finger pan. Run it with:

```powershell
start prototype\mini-vs-zoom-classifier\harness.html
```

All four scripted scenarios were run against the classifier and behave as
designed: two resting minis never produce a gesture; an open-canvas pinch
reads as `zoom` immediately; a pinch where one finger starts on a token
reclassifies that finger before the settle window and never binds the
token; a resting mini alongside a separate two-finger pan reads `pan` on
the two free fingers only, with the resting contact undisturbed throughout.

## Open questions for live validation

1. Does a **200ms** settle window feel right on a real capacitive
   touchscreen — long enough that a deliberate pinch starting on a token
   reliably escapes before it elapses, short enough that a genuinely
   resting mini doesn't leave a visible "is it bound yet?" gap?
2. Is a **6px** jitter radius tight enough to catch a real pinch's earliest
   motion, or does natural finger tremor from a mini being set down (not
   moved) occasionally exceed it and misclassify a real resting mini as a
   finger?
3. This prototype hit-tests against two fixed circular tokens with a known
   radius. The real token geometry, radius, and how many tokens can be
   resting at once on actual Roll20 board art is untested here.
4. Real hardware may have compatibility-mouse-event quirks similar to what
   [#7](https://github.com/Kurohyou/multitouch20/issues/7)'s harness hit
   (synthesized mouse events racing real touch events) — this harness has
   no mouse-fallback path to conflict with, but that's untested with an
   actual multi-touch panel.

## Answer

**Confirmed on real touch hardware.** Resting fingers on both tokens
(standing in for minis) and then performing other gestures — including a
genuine two-finger pan/pinch — with other fingers while the tokens stayed
held worked as designed: the resting contacts stayed inert (never bound
into a gesture pairing) while the other fingers' gesture was read correctly.

Hit-testing + settle-window/jitter (default 200ms / 6px) is the approach:
option (c) from the original candidates, matching [#2](https://github.com/Kurohyou/multitouch20/issues/2)'s
research recommendation. Options (a) (drop touch-zoom entirely) and (b) (an
explicit mode toggle) are not needed.

The specific tuning values (200ms settle window, 6px jitter, exact token
hit-radius) were not stress-tested beyond this pass and may want revisiting
once real Roll20 token geometry ([#9](https://github.com/Kurohyou/multitouch20/issues/9)) is in place — flagged as a residual
detail, not blocking this decision.
