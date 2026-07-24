# Multitouch20 Design Spec

Status: v1 draft, synthesized from the [Multitouch20 spec map](https://github.com/Kurohyou/multitouch20/issues/1) (issues #2–#15). All decisions below were made and validated (prototyped and/or confirmed on real touch hardware) during that planning effort; see each section's linked ticket for full detail, prototype code, and research sources.

## 1. Overview

Multitouch20 is a fork of [Touch20](../../src/main.js) that supports **true multi-contact touch input** on Roll20: multiple simultaneous, independent touch points, each capable of dragging its own token, on table-sized touch screens and tablets. It targets Manifest V3, Chrome and Firefox in v1 (Safari deferred, see §3).

The motivating use case is physical miniatures with copper-tape-conductive bases resting on a capacitive touchscreen table, each mini's contact independently driving one Roll20 token, alongside a GM's own fingers panning, zooming, and gesturing on the same surface.

Four capabilities make up the feature set:

1. Independent per-touch token dragging (§4), replacing Touch20's single-active-touch model.
2. A positional (not identity-based) gesture — drag a half-circle around a token's touch point — that summons a contextual quick-action/health-bar menu (§6).
3. A recovery flow for when a token's touch contact is unexpectedly lost (§7).
4. Resolution of the conflict between resting minis and Touch20's existing two-finger pan/pinch-zoom gestures (§5), plus graceful behavior as active contacts approach the hardware's touch-point ceiling (§8).

## 2. Baseline: what Touch20 already does

Touch20 today ([manifest.json](../../manifest.json), [src/main.js](../../src/main.js)) is a Manifest V2, Chrome-only content script injected into `*://*.roll20.net/*` at `document_end`. It has no background page and makes no network calls — it intercepts `touchstart`/`touchmove`/`touchend` on `#finalcanvas` in the capture phase and dispatches synthetic `MouseEvent`s so Roll20's existing mouse-driven selection, drag, pan, and zoom logic fires unchanged. State is a single global `activeMouseDown` plus `lastPositions`/`startPositions` keyed by touch identifier — i.e., one active touch drives one interaction at a time. This is the architecture Multitouch20 replaces at its core (§4) while reusing its DOM-interaction and synthetic-event techniques.

## 3. Platform & browser support

**Decision ([#11](https://github.com/Kurohyou/multitouch20/issues/11)):** v1 targets **Chrome and Firefox only**. Safari is deferred — a future packaging goal, not ruled out — and the spec avoids anything that would preclude adding it later.

**Why Safari is deferred, not dropped ([#3](https://github.com/Kurohyou/multitouch20/issues/3)):** there is no code blocker — Touch20's content-script-only shape (no background page, no `webRequest`) sidesteps the MV3 differences that usually cause cross-browser pain, and one MV3 codebase can run on all three engines. The cost is entirely in **packaging**: Safari requires wrapping the extension in a native macOS/iOS app via Xcode's `safari-web-extension-converter`, code-signed and distributed through the Mac App Store or notarized — which needs a Mac, an Apple Developer Program membership (~$99/yr), and a manual App Review cycle. The dev environment is Windows-only, making this a hard logistics blocker for v1, not a technical one.

**MV3 conversion checklist** (from [#3](https://github.com/Kurohyou/multitouch20/issues/3)):
- Bump `manifest_version` to 3.
- Move `*://*.roll20.net/*` from `permissions` to `host_permissions`.
- Convert `web_accessible_resources` from the MV2 flat array to the MV3 object form (`{ resources: [...], matches: [...] }`).
- Add `browser_specific_settings.gecko.id` for Firefox.
- Keep all logic in the content script; avoid adding a background context. If one becomes unavoidable, write it to the service-worker lowest common denominator (no DOM, no persistent globals, no `XMLHttpRequest`, no long timers) and declare both `background.service_worker` and `background.scripts` so Chrome, Firefox, and Safari each pick up what they support.
- Adopt `webextension-polyfill` if any extension API (`storage`, `runtime.sendMessage`) is added, to unify `chrome.*`/`browser.*` and callback/Promise differences.
- Do not design features around `webRequest`/`declarativeNetRequest` — Safari drops `webRequest` under MV3 and the two browsers diverge here; Multitouch20 needs neither.

## 4. Core touch state model

**Decision ([#5](https://github.com/Kurohyou/multitouch20/issues/5)):** replace the single global `activeMouseDown` (and the count-only `lastPositions`/`startPositions` maps) with a **`contacts` map keyed by touch identifier**. Each contact tracks independently:

- `phase`: `'active' | 'lost'`
- `boundTokenId` (optional)
- current position, start position
- `startTime`, `lastMoveTime`
- accumulated `distanceTraveled`

On `touchmove`, a bound contact moves *only* its own token by its own delta — validated with two simultaneous bound drags moving independently in the same animation frame, no shared state between them. This is the architectural replacement for Touch20's single-touch model and everything else in this spec builds on it.

Two structural decisions from validating this model constrain the tickets below:

- **Token binding is an input to this model, not computed by it.** `TOUCH_START` takes an already-decided `hitTokenId`; the hit-test/settle classifier in §5 is what supplies that value at touchstart.
- **A release does not delete a bound contact — it flips `phase` to `'lost'` and keeps `boundTokenId`.** This is what §7's recovery flow acts on. Confirmed on real hardware (see §7) that this transition is driven by `touchend` in all cases — `touchcancel` cannot be triggered by any real interaction on the tested hardware, so the model does not distinguish a "deliberate" release from a "cancelled" one at the event level.
- An `unboundActiveContacts` selector (free touches not bound to a token) is the signal §5's classifier uses to tell a real two-finger pan/zoom from two stationary resting minis.

Prototype (throwaway reference implementation): `src/touchState.prototype.js` (pure reducer) + `src/touchState.prototype.tui.js` (terminal driver) on branch `prototype/multi-contact-touch-state`.

## 5. Resting minis vs. pan/zoom gesture conflict

**Decision ([#8](https://github.com/Kurohyou/multitouch20/issues/8), informed by research in [#2](https://github.com/Kurohyou/multitouch20/issues/2)):** resolve via **hit-testing plus a settle-window/jitter check** — not by disabling touch-zoom, and not via an explicit mode toggle. Both alternative candidates were considered and rejected as unnecessary once this approach validated.

**Why hardware signals don't work ([#2](https://github.com/Kurohyou/multitouch20/issues/2)):** no Touch/Pointer API property portably distinguishes a resting mini from a finger across Chrome, Firefox, and Safari. Contact-area (`radiusX/Y`, `width`/`height`) is the only property with real discriminating power, but it's driver-dependent in Chrome, deliberately clamped to a fallback value in Firefox (anti-fingerprinting), and not comparable across engines. Pressure is a hardware-absent constant on capacitive touch panels; `pointerType`/`touchType` only distinguishes input device class (mouse/pen/touch), not a mini from a finger. The only signals available and reliable everywhere are the ones Touch20 already uses: a stable per-contact identifier, position, and therefore movement/velocity/variance over time and contact duration.

**The classifier:** a touch landing on a token settles for a tunable window (default **200ms / 6px**). If it stays within that radius for the window, it binds as a resting mini and is **permanently excluded from gesture pairing** for the life of that contact. If it moves before settling, it's classified as a free finger instead — so a pinch that happens to start on a token still works as a pinch. Pan/zoom pairing only ever considers current free-finger (non-resting) contacts, so any number of resting minis on the board cannot be misread as part of a gesture.

**Confirmed on real touch hardware:** resting fingers standing in for minis on two tokens stayed inert (never pulled into gesture pairing) while other fingers performed pan/pinch simultaneously.

Tuning note: the 200ms/6px/token-hit-radius defaults were validated but not stress-tested beyond this pass, and may want revisiting once real Roll20 token screen geometry is wired in — a residual detail, not a blocker.

Prototype: `prototype/mini-vs-zoom-classifier/classifier.js` + `harness.html` on branch `prototype/mini-vs-zoom-classifier`.

## 6. Half-circle summon gesture

**Decision ([#6](https://github.com/Kurohyou/multitouch20/issues/6)):** a **cumulative signed angular-sweep classifier**, tracking a second touch's sweep angle relative to the anchor's (the already-bound token touch) live position. Guards:

- **`minRadiusPx` = 28px** — suppresses bearing noise from a touch very close to the anchor; held up unchanged through real-hardware testing, including tight sweeps brushing right against the anchor finger (the digitizer keeps both touches distinguishable at that distance).
- **`sweepThresholdDeg` = 90°** (tuned down from an initial guess of 140°) — cumulative angular sweep required to register as a summon.
- **`reversalToleranceDeg` = 30°** (tuned up from an initial guess of 18°) — tremor/direction-reversal tolerance so an indecisive wobble doesn't reset progress, but a genuine change of mind still aborts.

Both tuned values were guesses too strict for a real one-handed gesture on the first hardware pass; retuning made natural sweeps register reliably.

**Confirmed distinguishable, on both synthetic replay and real touch hardware, from:** an accidental brush (rejected: too-small), the pinch/zoom gesture's radial pull (near-zero angular sweep despite real travel distance — rejected: insufficient-sweep), an indecisive wobble that never commits (rejected: insufficient-sweep, reversal resets), and normal token dragging (trivially, since it requires a second concurrent touch).

**Menu orientation:** the contextual menu (§ below) is oriented to the angle of the release point relative to the anchor — confirmed correct across multiple live tests.

**Anchor loss mid-sweep** is a real, easily-triggered case in one-handed use. The recognizer aborts cleanly; recovery of the anchor's own lost contact is §7's concern, not this recognizer's.

Prototype: `gestureRecognizer.js` + `index.html` (mouse + real multi-touch harness) on branch `prototype/half-circle-gesture`.

## 7. Touch-lost recovery flow

**Decision ([#7](https://github.com/Kurohyou/multitouch20/issues/7)):** a **grace-period reducer** sitting on top of §4's contacts model. When a bound contact releases, a **500ms grace period** starts at its last position. A touch reappearing within a **60px radius** during that window **heals silently** — no menu shown, regardless of whether the release was an accidental bump or the player resetting their grip. Once the grace period elapses without a heal, a contextual menu appears offering:

- **Reassign** — binds and snaps the token to the next touch anywhere.
- **Delete** — removes the token.

**Correction to §4's original assumption:** confirmed on real touch hardware that `touchcancel` cannot be triggered by any real interaction — `touchend` is the only signal a bound contact ever produces on release. The original model treated `TOUCH_END` as an immediate, deliberate release distinct from `TOUCH_CANCEL`'s recovery path; that distinction doesn't exist in practice, so **recovery routes off `touchend` entirely** — every release, accidental or deliberate, goes through the same grace-then-menu flow. There is no event-level way to tell a deliberate reposition from an accidental bump; a quick reposition set back down within the heal radius heals instantly, anything else requires an explicit Reassign tap.

**Confirmed working end-to-end on real touch hardware:** mini/finger lift → grace countdown → menu → both Reassign and Delete functioning correctly.

Prototype: `recoveryFlow.js` + `harness.html` on branch `prototype/touch-lost-recovery`.

## 8. Touch-point ceiling & overflow handling

**Measured ceiling ([#10](https://github.com/Kurohyou/multitouch20/issues/10)):** on the dev convertible, `navigator.maxTouchPoints` reports **10**, and observed simultaneous contacts matched exactly in both Chrome and Firefox — no drops or overruns in either direction. `navigator.maxTouchPoints` is a trustworthy record of the real hardware ceiling. **Safari untested** (not available on this Windows device).

**Decision ([#12](https://github.com/Kurohyou/multitouch20/issues/12)):** no software mechanism can reserve or evict native touch-point slots — JS cannot force a `touchend`, and refusing to classify a settling contact as resting doesn't free its hardware slot (already consumed the moment the contact registers); it would only make §5's classifier misread a motionless mini as a free finger. The only real lever is **warning the GM before the ceiling silently drops a contact** — informational, not behavioral.

- **Budget** = `navigator.maxTouchPoints`, read at runtime (not hardcoded), so it adapts across devices — including a lower ceiling on a future Safari device.
- **Two independent signals**, each compared against **`budget − 2`** (a fixed headroom, not a percentage — the physical requirement it protects, e.g. two-finger pan/zoom, doesn't scale with device size):
  - **Token-count-in-viewport** — tokens on the active page's token layer currently within the browser window's visible viewport (proactive; warns before a mini is even placed). See access path below.
  - **Live native touch-contact count** — every currently-active native contact regardless of software classification (resting, settling, free finger), since the OS ceiling operates beneath that classification layer (real-time).
- **No binding, classification, or gesture behavior changes** at either threshold — purely a GM-facing indicator.

**Presentation, prototyped and confirmed on real hardware ([#15](https://github.com/Kurohyou/multitouch20/issues/15)):** a single grouped badge — two icon chips (🧩 tokens-in-viewport, ✋ live-contact-count), each with its own tri-state color (plenty / moderate / running-out) — anchored top-right of the canvas, inset clear of Roll20's chat sidebar. Extends the binary quiet/prominent design into three headroom-tunable bands: **moderate at headroom ≤ 2, running-out at headroom ≤ 0** (the ceiling itself) — both tested defaults held on hardware, no retuning needed. Viewport-token count recomputes **on pan/zoom end**, not every frame — confirmed indistinguishable from live-updating on hardware, so on-release wins purely on cost. A toolbar-extension-badge alternative was considered and dropped early (4-character text limit can't carry two independent counts; would need a background service worker Touch20 currently has none of, conflicting with §3's minimal-background-context goal).

This exact badge look is a placeholder sufficient to lock in the *mechanism* (single grouped badge, tri-state color, top-right placement, on-release updates); visual polish may still be revisited without reopening the mechanism.

**Access paths, live-verified ([#14](https://github.com/Kurohyou/multitouch20/issues/14)):**

```js
// (a) enumerate tokens on the active page
const page = window.Campaign.activePage();
const tokens = page.thegraphics.models.filter(m => m.get('layer') === 'objects');

// (b) filter to those within the visible viewport
const vp = window.Campaign.engine.viewport;            // {x, y, width, height, zoom}
const worldW = vp.width / vp.zoom, worldH = vp.height / vp.zoom;  // width/height are canvas px — divide by zoom for world extent
const vpLeft = vp.x, vpRight = vp.x + worldW, vpTop = vp.y, vpBottom = vp.y + worldH;

const visibleTokens = tokens.filter(m => {
  const w = m.get('width'), h = m.get('height');
  const left = m.get('left') - w / 2, right = m.get('left') + w / 2;   // left/top are center points, not corners
  const top = m.get('top') - h / 2, bottom = m.get('top') + h / 2;
  return left < vpRight && right > vpLeft && top < vpBottom && bottom > vpTop;  // AABB overlap
});
```

Validated token-for-token against live screenshots, including re-verification after camera movement.

Prototype: `indicators.js` + `harness.html` + `README.md` on branch `prototype/overflow-indicators`.

## 9. Roll20 integration surface

### 9.1 Engine & model access

**Note:** Roll20's current build renders through a Babylon.js-based engine; `window.d20` is **not** a `window` global (unlike older assumptions) — it is module-scoped and only reachable as a per-object `.d20` property. Live-verified access path ([#13](https://github.com/Kurohyou/multitouch20/issues/13)):

```js
window.Campaign                                    // real global (Backbone-style model)
window.Campaign.engine                             // Babylon-based VTT engine
window.Campaign.engine.getSelection()              // array of selected canvas objects

const tok = window.Campaign.engine.getSelection()[0];
tok.model.get('bar1_value');                       // read — confirmed live
tok.model.save({ bar1_value: newVal });             // write — confirmed round-trip live
tok.d20;                                            // full legacy d20 namespace, reachable per-object if needed
```

`tok.model` is still a Backbone-style model (`.get`/`.save`) as originally assumed — only the discovery path was wrong.

### 9.2 Quick-action bar (radial menu)

Roll20's on-canvas quick-action bar is a real DOM element, `#radial-menu`, injected under `#editor-wrapper` when a single token is selected. **Live-confirmed structure and button mapping ([#9](https://github.com/Kurohyou/multitouch20/issues/9))**, correcting an earlier guessed set:

| Class | `data-action-type` | Notes |
| --- | --- | --- |
| `.button-1` | `tokensettings` | gear/settings |
| `.button-2` | `show_marker_menu` | opens status-marker submenu |
| `.button-3` | `modify_bar1` | bubble; `data-currentval` holds live bar value |
| `.button-4` | `modify_bar2` | same pattern |
| `.button-5` | `modify_bar3` | same pattern |
| `.button-optional` | `modify_bar4` | conditional 4th bar button |

The button set is **keyed by `[data-action-type]`, not a fixed positional `.button-1..6` set** — presence and count vary by which bars are configured on a token; the spec's menu-summon feature must read this attribute rather than assume a fixed layout.

### 9.3 Bar value editing

Health/resource bars (`bar1`/`bar2`/`bar3`) are **canvas-painted, not DOM elements** — there is no CSS selector for a bar itself. Values live on the token model (`bar{1,2,3}_{value,max,link}`, plus `showplayers_bar*`, `playersedit_bar*`, `bar*_num_permission`, `bar_location`, campaign-level `bar*_color`) and must be read/written through the model (§9.1), not scraped from the canvas.

Clicking a numeric radial-menu bubble reveals an inline edit input, **live-confirmed** as:

```html
<input type="text" class="tutorial" data-tutorial="quick-change-value" original-title="">
```

Key on `data-tutorial="quick-change-value"` — `class="tutorial"` is an unrelated shared tooltip-helper class and not safe to select on. **Enter commits** (relative `+N` input works); **blur discards** with no value change.

## 10. Out of scope

- **Foundry VTT support** — a future effort once Roll20 support is validated; no platform-abstraction layer is being designed now to anticipate it.
- **Full Roll20 token/character sheet interaction** beyond the quick-action bar and health bars (e.g. the sidebar Token Actions tab, the full character sheet dialog).
- **Physical-mini identity tracking** — encoding or recognizing *which* specific mini is which. Touch-to-token association is positional only (§4–§5), not identity-based.
- **Roll20 API (Mod) scripting** — Multitouch20 stays a purely client-side touch-input extension, same as Touch20 today.

## 11. Known gaps / follow-ups

These don't block v1 but are worth tracking:

- **Safari** is deferred, not designed for beyond "don't preclude it" (§3); no live validation exists on Safari/iPadOS for any of the above.
- **Classifier tuning** (§5's 200ms/6px settle window) should be revisited once real Roll20 token screen geometry is wired into the implementation.
- **Overflow badge visual polish** (§8) is a placeholder sufficient to lock the mechanism; final visual design may still change.
- **Edit Token dialog** per-bar `<input>` ids/names (the jQuery-UI dialog alternative to the radial-menu bubble) were not live-captured — only the radial-menu bubble path (§9.3) was confirmed. Relevant only if the touch menu ends up routing through the dialog instead of the bubble.
