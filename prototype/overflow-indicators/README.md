# PROTOTYPE — overflow-ceiling ambient indicators

Resolves [ticket #15](https://github.com/Kurohyou/multitouch20/issues/15) on the
[Multitouch20 spec map (#1)](https://github.com/Kurohyou/multitouch20/issues/1).
Throwaway — do not merge into `master`.

## Question

[#12](https://github.com/Kurohyou/multitouch20/issues/12) decided the
touch-point ceiling problem is purely informational: two small, ambient
on-screen indicators — token-count-in-viewport (proactive) and
live-contact-count (real-time, every active native touch regardless of
classification) — quiet by default, prominent once
`count >= navigator.maxTouchPoints - 2`. No binding/gesture behavior
changes. Before that visual design locks into the spec, this ticket needs a
cheap, concrete prototype validating **placement and legibility**,
confirmed on real touch hardware while actively dragging/gesturing
(matching how [#6](https://github.com/Kurohyou/multitouch20/issues/6)/[#7](https://github.com/Kurohyou/multitouch20/issues/7)/[#8](https://github.com/Kurohyou/multitouch20/issues/8) were validated):

1. Where do the two indicators sit without overlapping game content or the
   radial menu?
2. How "prominent" is prominent enough to notice mid-gesture without being
   distracting during normal play?
3. Does the token-count-in-viewport indicator need to update live as the GM
   pans/zooms, or is on-release enough?

## Design

[`indicators.js`](indicators.js) — pure helpers, no DOM, same split as
[`classifier.js`](../mini-vs-zoom-classifier/classifier.js) (#8):
`tokensInViewport` (world-space containment test), `isProminent` (binary
quiet/prominent per #12's decision — deliberately not a multi-step severity
ramp), `touchCentroid` / `touchBoundingRadius` (screen-space geometry for
Variant C's ring).

[`harness.html`](harness.html) — a mock Roll20 board (pannable/pinch-zoomable
world with scattered tokens) plus a mock `#radial-menu` stand-in (draggable,
so it can be parked over each indicator to check for overlap), real
`touchstart`/`touchmove`/`touchend` handling for the true live-contact-count,
and a row of 12 simulate buttons to fake extra contacts from a desk without
needing that many fingers. A `ceiling override` input lets the effective
`maxTouchPoints` be lowered for cheap threshold testing. Three structurally
different placements, switchable via the floating bottom bar (`?variant=`,
per the prototype skill's UI convention):

- **A — Corner badges.** Two small pills pinned to fixed opposite corners
  (top-left / top-right) — static peripheral HUD chrome, always in the same
  place.
- **B — Shared edge strip.** One thin bar docked to the bottom edge, split
  into two halves — a single unified "system status" affordance instead of
  two separate widgets; either half brightening (and the whole strip
  thickening) on its own prominence.
- **C — Point-of-action anchored.** Live-contact-count renders as a ring
  drawn around the actual centroid of active touches (quiet thin ring →
  thick pulsing ring), so it's literally where the hands are instead of in
  peripheral vision. Token-count-in-viewport is a top-center chip that stays
  near-invisible (opacity 0.15) at rest and only asserts itself while a
  pan/zoom is actively in progress (plus a 600ms fade-out after release).

A `viewport count updates: live / on pan/zoom end` toggle switches between
recomputing the viewport-token count every frame vs. only on the trailing
edge of a pan/zoom gesture, so the two strategies can be compared directly
on hardware (open question 3).

Verified so far (desk-only, mouse/click-driven — see Answer below for what
still needs real hardware): no console errors on load; DOM wiring for all
three variants confirmed present via accessibility-tree read; the pure
geometry/threshold functions in `indicators.js` spot-checked directly
(`isProminent(8,8) === true`, `isProminent(7,8) === false`, viewport
containment and centroid/radius math all correct). The animation-frame
render loop that drives the live indicators could not be exercised in the
headless preview pane used for this pass (`requestAnimationFrame` does not
tick in a non-composited/background tab) — that loop only runs live once
the page is actually in the foreground, which real hardware testing
requires anyway.

Run it with:

```powershell
start prototype\overflow-indicators\harness.html
```

## Open questions for live validation

1. Which of the three placements (A/B/C) reads clearest without stepping on
   token art, the radial menu, or normal play — checked by parking the mock
   radial menu over each indicator and by dragging tokens/panning during
   ordinary use?
2. Does Variant C's finger-anchored ring actually get noticed mid-gesture
   better than a fixed corner (A) or edge strip (B), or does anchoring to a
   moving point make it easy to miss because attention is on the drag
   itself rather than the periphery?
3. Is the `maxTouchPoints - 2` headroom (from #12) the right moment to go
   prominent, or does it need tuning once felt on real hardware mid-gesture?
4. Live vs. on-release updates for the viewport-token count (toggle in the
   harness) — does live update read as jittery/distracting while panning,
   or does on-release feel laggy/stale?
5. This harness's tokens are simple circles on a synthetic grid, not real
   Roll20 board art — real density/clutter is untested here.

## Answer

_Pending real-hardware validation — not yet confirmed._
