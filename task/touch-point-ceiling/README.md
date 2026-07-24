# Touch-point ceiling test

For [issue #10](https://github.com/Kurohyou/multitouch20/issues/10) (child of the
Multitouch20 spec map, [#1](https://github.com/Kurohyou/multitouch20/issues/1)).

[Research on issue #2](../../docs/research/touch-api-mini-detection.md) (branch
`research/touch-api-mini-detection`) found `navigator.maxTouchPoints` is a
hardware/OS-reported ceiling — commonly `10` on Windows/Chrome, `~5` on iPadOS
Safari — and that contacts beyond it are silently dropped. That's a paper number;
this test confirms what the actual dev/deployment panel does in practice, since a
board full of resting minis plus GM fingers could realistically exceed it.

## What's here

`harness.html` — a standalone page, no build step. Open it directly in a browser
(no server needed). It:

- Prints `navigator.maxTouchPoints` as reported by the browser.
- Draws a live dot for every active touch contact, labeled with its `identifier`.
- Tracks "active contacts right now" and "max simultaneous contacts observed" as
  running counters.
- Flags it clearly if the observed count ever exceeds the reported max — that's
  the signal that the reported number doesn't match reality on this hardware.

## Procedure

Run this on the actual convertible laptop/tablet dev environment (not a desktop
without a touchscreen — `maxTouchPoints` will just read `0` there).

For **each** browser available on the device (Chrome, Firefox, and Safari where
applicable):

1. Open `harness.html` in the browser.
2. Note the reported `navigator.maxTouchPoints` value.
3. Rest as many fingers on the screen simultaneously as you can (get a second
   hand or a second person involved if needed — the point is to try to exceed
   the reported number). Watch "active contacts right now" and "max simultaneous
   contacts observed."
4. If you can physically reach more simultaneous contacts than the reported max
   (e.g. with knuckles, a multi-finger spread, or a helper's hand), try it and
   see whether "active contacts" ever climbs past the reported number, or caps
   there while extra contacts are visibly not tracked (no new dot appears).
5. Record: browser + version, OS, the reported `maxTouchPoints`, the actual max
   simultaneous contacts observed, and any notes (e.g. "contacts beyond N simply
   don't produce a touchstart at all").

Repeat for each browser. If Safari isn't available on this device (e.g. a
Windows convertible), note that explicitly rather than leaving it blank — it's
still a real answer for issue #10 (see [#11](https://github.com/Kurohyou/multitouch20/issues/11),
which is deciding whether Safari support ships in v1).

## Recording results

Post the findings as a comment on issue #10 — one line per browser tested, e.g.:

```
Chrome 126 / Windows 11 (convertible laptop, built-in touchscreen): reported 10, observed 10 (couldn't get an 11th contact to register).
Firefox 128 / Windows 11: reported 10, observed 10.
Safari: not available on this device.
```
