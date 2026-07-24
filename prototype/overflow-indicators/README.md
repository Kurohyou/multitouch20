# PROTOTYPE — overflow-ceiling indicator badge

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

1. Where does the indicator sit without overlapping game content, the
   radial menu, or Roll20's chat sidebar?
2. How "prominent" is prominent enough to notice mid-gesture without being
   distracting during normal play?
3. Does the token-count-in-viewport indicator need to update live as the GM
   pans/zooms, or is on-release enough?

## Design history

This went through two rounds before landing on the current design — both
kept as commits on this branch rather than squashed, since the rejected
approaches (and *why*) are as useful a record as the accepted one:

1. **First pass:** three on-page placements (fixed corner badges, a shared
   bottom edge strip, a ring anchored to the live touch centroid), each with
   its own binary quiet/prominent state, switchable for comparison.
   Rejected — not because any one placement was wrong, but because the
   direction changed: **put it in the browser extension's toolbar badge**
   instead of drawing on the page at all.
2. **Second pass (considered, not built):** the toolbar badge idea ran into
   a real constraint before a prototype was built for it — `chrome.action`
   badge text is ~4 characters and one background color per icon, too
   little room to carry two independent counts. It also isn't reachable
   from a content script (Touch20 currently has no background service
   worker at all — [#3](https://github.com/Kurohyou/multitouch20/issues/3)
   explicitly found that absence was part of what kept MV3 low-pain), so
   it would've meant adding one just to relay two numbers. Dropped before
   building anything for it.

## Design (current)

[`indicators.js`](indicators.js) — pure helpers, no DOM, same split as
[`classifier.js`](../mini-vs-zoom-classifier/classifier.js) (#8):
`tokensInViewport` (world-space containment test) and `proximityBand`,
which extends #12's binary quiet/prominent into three independently-tunable
bands by headroom (`maxTouchPoints - count`):

- **plenty** — headroom above the `moderate` threshold.
- **moderate** — headroom at or below it (default `2`, matching #12's
  original binary trigger point exactly — so this reading is not a new
  decision so much as splitting #12's single "prominent" state into an
  earlier, softer step and a later, harder one).
- **running-out** — headroom at or below the `criticalHeadroom` threshold
  (default `0`, i.e. the ceiling itself).

[`harness.html`](harness.html) — a mock Roll20 board (pannable/pinch-
zoomable world with scattered tokens), a mock chat/sidebar panel on the
right (approximate width only — no confirmed Roll20 selector for it; #4/#9's
research scope didn't cover it), and a draggable mock `#radial-menu`
stand-in so it can be parked over the badge to check for overlap. Real
`touchstart`/`touchmove`/`touchend` handling drives the true live-contact-
count; a row of 12 simulate buttons fakes extra contacts from a desk
without needing that many fingers, and a `ceiling override` input plus two
headroom inputs make the bands reachable without real hardware.

**The badge itself:** one cluster — two icon chips side by side (🧩 tokens-
in-viewport, ✋ live-contact-count), each with its own numeric count and its
own tri-state border/background color — anchored top-right of the canvas
area, inset by the mock sidebar's width so it never sits over it. A
`viewport count updates: live / on pan/zoom end` toggle switches between
recomputing the viewport-token count every frame vs. only on the trailing
edge of a pan/zoom gesture, so the two strategies can be compared directly
on hardware (open question 3).

Desk-checked (no console errors, DOM wiring confirmed via accessibility-tree
read, `proximityBand`/`tokensInViewport` spot-checked directly for all three
bands, badge position confirmed to sit inset from the sidebar by exactly the
sidebar's width). The animation-frame render loop that drives the live
badge could not be exercised in the headless preview pane used for these
checks (`requestAnimationFrame` does not tick in a non-composited/background
tab) — it only runs live once the page is actually in the foreground, which
real hardware testing requires anyway.

Run it with:

```powershell
start prototype\overflow-indicators\harness.html
```

## Open questions for live validation

1. Does the single grouped badge, top-right of the canvas and clear of the
   sidebar, actually stay clear of real Roll20 content (token art near that
   corner, the radial menu when a token is selected there) during normal
   play?
2. Are the tri-state colors (neutral/amber/red) distinguishable at a glance
   — including in a quick side-eye glance mid-gesture, not a deliberate
   look — on real hardware, indoor/outdoor lighting on the dev convertible?
3. Is `moderate` at headroom `2` / `running-out` at headroom `0` the right
   split, or does it need retuning once felt on real hardware mid-gesture?
4. Live vs. on-release updates for the viewport-token count (toggle in the
   harness) — does live update read as jittery/distracting while panning,
   or does on-release feel laggy/stale?
5. This harness's tokens are simple circles on a synthetic grid and its
   sidebar is a plain gray panel of guessed width — real density/clutter
   and the real sidebar's actual width are untested here.

## Answer

**Confirmed on real touch hardware.** The single grouped badge — two icon
chips (🧩 tokens-in-viewport, ✋ live-contact-count), tri-state color, top-
right of the canvas and inset clear of the chat sidebar — read clearly
while actively dragging/gesturing, matching the bar #6/#7/#8 set.

- **Placement (open question 1):** confirmed clear of the sidebar and the
  radial menu during real use.
- **Legibility (open question 2):** confirmed noticeable without being
  distracting during normal play.
- **Live vs. on-release viewport-count updates (open question 3):** no
  noticeable difference on hardware between the two. Since they're
  indistinguishable in practice, go with **on pan/zoom end** — it's the
  cheaper of the two and there's no legibility cost to paying for the
  simpler one.
- **Band thresholds (open question in "Design"):** the tested defaults
  held — `moderate` at headroom ≤2, `running-out` at headroom ≤0 (i.e. the
  ceiling itself) — no retuning needed.

Design direction ("works for now"): this specific badge look is a
placeholder good enough to lock in the *mechanism* (single grouped badge,
tri-state color, top-right-of-canvas placement, on-release viewport-count
updates) — the exact visual polish may still get revisited later, but not
as a blocker for the spec.
