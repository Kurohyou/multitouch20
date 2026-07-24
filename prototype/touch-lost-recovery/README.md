# PROTOTYPE — touch-lost recovery flow

Resolves [ticket #7](https://github.com/Kurohyou/multitouch20/issues/7) on the
[Multitouch20 spec map (#1)](https://github.com/Kurohyou/multitouch20/issues/1).
Throwaway — do not merge into `master`.

## Question

[#5's state model](https://github.com/Kurohyou/multitouch20/issues/5) already
keeps a cancelled contact around as `phase: 'lost'`, still holding its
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
inputs, and simulate buttons per token. Run it with:

```powershell
start prototype\touch-lost-recovery\harness.html
```

## Corrects an assumption from #5

[#5](https://github.com/Kurohyou/multitouch20/issues/5)'s model treated
`TOUCH_END` on a bound contact as a **deliberate, immediate release** (token
stays exactly where dropped, no recovery), with only `TOUCH_CANCEL`
triggering the grace period. **Confirmed live on real touch hardware, this
is wrong: `touchcancel` cannot be triggered by any real interaction —
`touchend` is the only signal a bound contact ever produces on release**,
whether that release was an accidental bump or a deliberate pick-up-and-move.
There's no event-level way to tell those apart.

Decision (confirmed with the human): route recovery off `touchend` entirely.
Every release of a bound contact — accidental or deliberate — now runs
through the same grace-period flow. A quick reposition set back down within
the heal radius heals silently and instantly; anything else, including a
deliberate move elsewhere, sits through the grace period and then needs an
explicit Reassign tap once the menu appears. This trades a small bit of
friction on deliberate repositioning for a single, consistent rule with no
guessing at intent.

## Two harness bugs found and fixed during live testing

Neither is a finding about the design question — both are prototype-shell
bugs, same category as the ones [#6](https://github.com/Kurohyou/multitouch20/issues/6)'s README called out:

1. **Destructive re-render was eating touchend/touchcancel entirely.**
   `render()` originally did `stage.innerHTML = ''` and rebuilt every element
   from scratch, and `touchmove` called `render()` on every move event. Touch
   event targeting is fixed at `touchstart` and never retargets for the
   touch's lifetime — once the first `touchmove`'s render tore down the
   original token div, every later event for that touch (including the
   final `touchend`/`touchcancel`) was still addressed to a now-detached
   node with no path back to `stage` to bubble through, so it vanished
   silently. Fixed by mutating token elements in place instead of destroying
   them; only the ephemeral overlay (grace label / menu) is rebuilt per
   render, since it's never a touch's target.
2. **Mouse-drag glue bug.** `mousemove`/`mouseup` were bound to `#stage`
   only, so releasing outside the stage element's bounds never fired
   `mouseup`, leaving the token glued to the cursor indefinitely (and, since
   mouse had no way to simulate a lost contact at the time, no recovery menu
   ever appeared that way either). Fixed by moving move/up to `window`.

## Open questions for live validation

1. Does a **500ms** grace period feel right, or does it read as either
   sluggish (menu takes too long to show up when the mini is genuinely gone)
   or trigger-happy (menu pops up over a hesitation that would've resolved
   itself)?
2. Is a **60px** heal radius the right tolerance for "same spot" — wide
   enough for a mini being set back down slightly off-center, narrow enough
   not to silently heal onto an unrelated nearby touch?
3. Is Reassign / Delete the complete menu, or does it need a third option
   (e.g. "leave it — dismiss the menu, token stays put") for the case where
   neither applies?

## Answer

`touchend` (not `touchcancel`) drives the recovery flow — confirmed on real
touch hardware, correcting [#5](https://github.com/Kurohyou/multitouch20/issues/5)'s original assumption. Every release of a
bound contact runs through the same grace-period-then-menu flow, since
there's no way to distinguish an accidental loss from a deliberate
reposition at the event level. Grace period / heal radius tuning and the
menu's completeness are still open, pending further live testing.
