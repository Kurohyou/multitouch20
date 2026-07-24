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

Drag anywhere on the canvas (away from the grey anchor dot) with the mouse to
play the second touch by hand — release to finalize. Or use the replay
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

## Known limit: this harness cannot validate close-proximity sweeps

A mouse can't stand in for two real fingers held close together. Whether a
deliberate sweep with a finger brushing right against the token should count
(vs. genuinely being "too small to have a reliable bearing") depends on real
touch hardware — contact-patch size, the minimum separation the digitizer can
resolve between two simultaneous touch points — and on hand ergonomics. That's
a physical-hardware question, not a classifier-tuning one, so it's split out
as its own task ticket rather than guessed at here. `minRadiusPx` (28px) is a
placeholder pending that on-device test.

## Answer

Validated in software/mouse-driven testing: the sweep classifier (cumulative
signed angle relative to the anchor's live position, with a reversal
tolerance) cleanly separates the intended half-circle gesture from an
accidental brush, a pinch-like radial pull, and an indecisive wobble — and
keeps working while the anchor token is simultaneously being dragged. Not
validated here (needs real touch hardware): whether a tight sweep close to or
touching the token is physically performable/distinguishable at all — tracked
as a follow-up task ticket. `minRadiusPx`/`sweepThresholdDeg`/
`reversalToleranceDeg` are reasonable defaults, not tuned against real touch
input.
