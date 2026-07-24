# PROTOTYPE — touch-lost recovery flow

Resolves [ticket #7](https://github.com/Kurohyou/multitouch20/issues/7) on the
[Multitouch20 spec map (#1)](https://github.com/Kurohyou/multitouch20/issues/1).
Throwaway — do not merge into `master`.

## Question

[#5's state model](https://github.com/Kurohyou/multitouch20/issues/5) already
keeps a `TOUCH_CANCEL`'d contact around as `phase: 'lost'`, still holding its
`boundTokenId`, specifically so a recovery flow could act on it. This ticket
is that flow: when a token's touch contact is unexpectedly lost (mini picked
up or bumped), what surfaces — a contextual menu offering to **delete** the
token or **reassign** it to another touch point — and, critically, how does
that *not* fire on a brief/incidental contact loss (a finger or mini grazing
off and immediately back down)?

## Design

[`recoveryFlow.js`](recoveryFlow.js) — a pure reducer, no DOM, no timers of
its own (`TICK` is driven externally, same pattern as [#5](https://github.com/Kurohyou/multitouch20/issues/5)'s reducer). One
record per token currently recovering:

- **`CONTACT_LOST`** — starts a **grace period** (default 500ms) at the
  contact's last position. No menu yet.
- While in grace, a **`TOUCH_START`** landing within a **heal radius**
  (default 60px) of that position is read as "the mini was set back down" —
  the record is silently dropped and the new touch is bound to the token.
  **No menu is ever shown for this case.**
- **`TICK`** escalates any record whose grace period has elaped from
  silent-heal-eligible to **menu-visible** — this is the only point a
  recovery menu appears.
- The menu offers **Reassign** (waits for the *next* touch anywhere — no
  radius gate, since the user is deliberately choosing where the mini goes
  now — and snaps the token to that point) or **Delete** (removes the token).

[`harness.html`](harness.html) — two draggable tokens on a touch-enabled
stage, real `touchstart`/`touchmove`/`touchend`/`touchcancel` handling, a
diagnostics log of raw event types per touch, tunable grace-period/heal-radius
inputs, and simulate buttons per token (real `touchcancel` is
browser/hardware-triggered and can be awkward to force by hand). Run it with:

```powershell
start prototype\touch-lost-recovery\harness.html
```

## An assumption worth checking, not yet validated on hardware

[#5](https://github.com/Kurohyou/multitouch20/issues/5)'s model — and this
prototype — treats `TOUCH_END` on a bound contact as a **deliberate,
immediate release** (token stays exactly where dropped, no recovery), and
only `TOUCH_CANCEL` triggers the grace period. That's carried forward here
unchanged, but it's an assumption, not a confirmed fact: a physical mini
lifting off the screen might just as plausibly fire an ordinary `touchend`
as a `touchcancel` — there's no VTT-drag-and-release gesture in this spec
that `touchend` is otherwise reserved for, since tokens stay bound
continuously until their touch disappears. The harness's diagnostics log
exists specifically so this can be checked empirically by lifting a real
mini (or a finger standing in for one) on real hardware and reading off
which event type actually fires — if it's `touchend`, the recovery flow
needs to key off *both* event types, not just `touchcancel`.

## Open questions for live validation

Not yet answered — needs live testing on real touch hardware, the way
[#6](https://github.com/Kurohyou/multitouch20/issues/6) was:

1. Does a **500ms** grace period feel right, or does it read as either
   sluggish (menu takes too long to show up when the mini is genuinely gone)
   or trigger-happy (menu pops up over a hesitation that would've resolved
   itself)?
2. Is a **60px** heal radius the right tolerance for "same spot" — wide
   enough for a mini being set back down slightly off-center, narrow enough
   not to silently heal onto an unrelated nearby touch?
3. `touchend` vs `touchcancel` on real hardware (see above) — which one(s)
   should actually drive this flow?
4. Is Reassign / Delete the complete menu, or does it need a third option
   (e.g. "leave it — dismiss the menu, token stays put") for the case where
   neither applies?

## Answer

_Pending live testing — not yet resolved._
