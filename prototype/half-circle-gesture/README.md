# PROTOTYPE — half-circle summon gesture

Resolves [ticket #6](https://github.com/Kurohyou/multitouch20/issues/6) on the
[Multitouch20 spec map (#1)](https://github.com/Kurohyou/multitouch20/issues/1).
Throwaway — do not merge into `master`.

## Question

While a touch is bound to a token (dragging it, per the `contacts` model from
[the multi-contact prototype, #5](https://github.com/Kurohyou/multitouch20/issues/5)),
a *second* touch drags a half-circle around that token's touch point. Releasing
it should summon a contextual menu (quick-action bar + health bar controls)
oriented toward wherever the drag stopped. Does a plausible classifier for
"that path was a half-circle" actually feel distinguishable from:

- an accidental extra touch (a stray finger/palm graze),
- the existing two-finger pinch/zoom gesture (one fifth-column finger pulling
  radially away from the token, the way one side of a pinch moves),
- an indecisive wobble that never commits to a direction,
- normal token dragging (trivially: this gesture requires a *second*
  concurrent touch, so a lone drag never engages it at all)?

And does it still work if the anchor (the token) is itself being dragged
*while* the second touch sweeps around it?

## Branch: logic, with a spatial harness instead of a terminal

This is a state-machine/classifier question (LOGIC.md), not a "what should it
look like" question (UI.md). But the standard terminal-TUI shell doesn't fit:
the input is an actual curved drag path, which is awkward to type as keystrokes
and easy to eyeball on a canvas. Since the surrounding code (`src/main.js`) is
itself browser touch/pointer handling, the harness is a small HTML canvas page
instead of an ANSI terminal — same principle (pure logic module + minimal
shell that renders full state after every action), different rendering medium.

## The logic (portable)

[`gestureRecognizer.js`](gestureRecognizer.js) — `HalfCircleGestureRecognizer`.
No DOM, no console; a `start`/`move`/`end`/`cancel` state machine over
`{x, y}` points relative to a mutable `anchor`. Tracks cumulative *signed*
angular sweep (with a small reversal tolerance so tremor doesn't reset it, but
a genuine direction change does), and requires a minimum radius so noise right
on top of the anchor doesn't fake a bearing. This is the part meant to survive
past the prototype.

## The harness (throwaway)

[`index.html`](index.html) — run it with:

```powershell
start prototype\half-circle-gesture\index.html
```

On a touchscreen: touch and hold the anchor dot with one finger (grabs the
"token"), then sweep a second finger around it — release to finalize. A
diagnostics panel shows raw per-touch position/radius and the live separation
between the two touches. Without a touchscreen, the mouse plays the second
touch (the anchor only moves via the replay buttons). Or use the replay
buttons for repeatable canned cases:

- **Clean half-circle** — should reach `arc-detected` and draw an oriented
  quick-action-bar placeholder at the release point.
- **Accidental brush** — stays inside the min-radius ring the whole time →
  `rejected: too-small`.
- **Radial pull (pinch-like)** — straight line directly away from the anchor,
  same shape as one finger of a pinch → `rejected: insufficient-sweep`
  (near-zero angular sweep despite real distance traveled).
- **Nervous wobble** — oscillates ±35° and never commits → `rejected:
  insufficient-sweep` (each reversal restarts the count).
- **Anchor drags mid-gesture** — the token is moving the whole time; the
  sweep is still measured relative to the anchor's *current* position each
  sample, so it still resolves to `arc-detected`.
- **Tight sweep hugging token** — same ~160° arc as the clean case, but at a
  radius (16px) inside the current `minRadiusPx` (28px) → currently
  `rejected: too-small`. This demonstrates a real gap, not a synthetic one:
  see "Known limit" below.

## Live hardware testing

A mouse can't stand in for two real fingers held close together, so the
harness was extended with real `touchstart`/`touchmove`/`touchend`/
`touchcancel` handling (one touch grabs the anchor, a second distinct touch
plays the sweep) and driven with actual fingers on dev touch hardware. Two
things fell out of that live testing that no synthetic replay would have
caught:

- **The initial defaults were too strict for a real one-handed gesture.**
  `sweepThresholdDeg` 140° and `reversalToleranceDeg` 18° were guesses; real
  natural sweeps mostly came back `rejected: insufficient-sweep`. Loosened to
  `sweepThresholdDeg` 90° and `reversalToleranceDeg` 30°, after which natural
  sweeps registered reliably, including a tight sweep brushing right against
  the anchor finger — the touchscreen kept reporting both touches as
  distinguishable, separately-tracked points at that distance (see the
  diagnostics panel / `finger separation (px)` readout), so `minRadiusPx`
  (28px) is fine as-is.
- **Lifting the anchor finger mid-sweep is a real, easy-to-trigger case**
  one-handed (keeping one finger perfectly still while another sweeps around
  it is awkward). The recognizer aborts cleanly (`cancel('anchor-lost')`),
  but the actual recovery behavior belongs to
  [the touch-lost recovery flow (#7)](https://github.com/Kurohyou/multitouch20/issues/7),
  not this recognizer — noted here as a cross-reference, not solved here.

Also found and fixed in the harness itself (a prototype-shell bug, not a
finding about the gesture): the oriented menu marker was being set *after*
the redraw that was supposed to show it, so it didn't visually appear until
some unrelated later redraw fired. Fixed by setting it first.

## Answer

The sweep classifier (cumulative signed angle of the second touch relative to
the anchor's *live* position, with a reversal tolerance for tremor and a
min-radius guard for bearing noise) cleanly separates the intended
half-circle gesture from an accidental brush, a pinch-like radial pull, and
an indecisive wobble, and keeps working while the anchor token is
simultaneously being dragged. Confirmed on real touch hardware with actual
fingers, including close-proximity sweeps — validated after tuning
`sweepThresholdDeg` to 90° and `reversalToleranceDeg` to 30° (defaults of 140°
and 18° were too strict for a real one-handed gesture). `minRadiusPx` (28px)
held up as-is. Anchor-loss mid-sweep is real and expected one-handed; its
recovery is out of scope here (see #7).
