// PROTOTYPE — throwaway shell around this module, see harness.html and README.md.
// This module itself is the part meant to survive: pure, no DOM, no timers of its own.
//
// Answers wayfinder ticket #8 (Multitouch20 spec map, #1):
// "How do we resolve the conflict between resting minis (continuous
// multi-touch contacts) and Touch20's existing two-finger pan/pinch-zoom
// gesture, given research/touch-api-mini-detection.md found no portable
// hardware signal (contact size/pressure/type) that tells a mini from a
// finger across Chrome/Firefox/Safari?"
//
// Recommended approach from that research: geometric hit-testing (does the
// contact coincide with a token?) plus the behavioral signals that ARE
// portable everywhere — contact duration and movement variance. This module
// is that classifier.
//
// Builds on #5's contacts-map state model (src/touchState.prototype.js),
// which deliberately left `hitTokenId` as an input at TOUCH_START rather
// than computing it — that hit-test, plus the pan/zoom pairing decision,
// is this ticket's job.
//
// Design: a touch that starts on top of a token is a CANDIDATE resting
// contact, not a confirmed one. It sits in 'settling' for a short window
// (settleWindowMs): if it stays within a small jitter radius the whole
// time, it's confirmed 'resting' and bound to the token (mirrors #5's
// boundTokenId). If it moves past the jitter radius before the window
// elapses, it's reclassified 'finger' instead — this is what keeps a
// genuine two-finger pinch from being swallowed just because one finger
// happened to land on a token. A touch that starts on open canvas is
// unambiguously 'finger' from frame one; it never needs to settle.
//
// Pan/zoom gesture detection (reusing src/main.js's existing opposite-
// direction-deltas = zoom, same-direction = pan heuristic) only ever
// considers the current set of 'finger'-classified contacts. Resting/
// settling contacts never participate, no matter how many are on screen —
// so N resting minis can't be misread as a zoom, and a real two-finger
// gesture elsewhere on the board still works regardless of how many minis
// are resting.

function initialState(overrides = {}) {
  return {
    now: 0,
    settleWindowMs: 200,
    jitterPx: 6,
    tokens: {
      tokenA: { id: 'tokenA', x: 120, y: 120, radius: 32 },
      tokenB: { id: 'tokenB', x: 320, y: 220, radius: 32 },
    },
    contacts: {},
    gesture: null, // { kind: 'pan' | 'zoom', contactIds: [a, b] } while exactly 2 'finger' contacts are active
    log: [],
    ...overrides,
  }
}

function pushLog(log, message) {
  const next = log.concat(message)
  return next.length > 6 ? next.slice(next.length - 6) : next
}

function hitTestToken(tokens, x, y) {
  for (const token of Object.values(tokens)) {
    const dx = x - token.x
    const dy = y - token.y
    if (Math.sqrt(dx * dx + dy * dy) <= token.radius) {
      return token.id
    }
  }
  return null
}

function sign(num) {
  if (num < 0) return -1
  if (num > 0) return 1
  return 0
}

// Re-derives the current gesture (or lack of one) from whichever contacts
// are classified 'finger' right now. Same shape as src/main.js's existing
// per-frame direction check, just scoped to unbound contacts only.
function deriveGesture(state) {
  const fingers = Object.values(state.contacts).filter(c => c.classification === 'finger')
  if (fingers.length !== 2) {
    return null
  }
  const [a, b] = fingers
  const dxAStart = a.x - a.startX
  const dxBStart = b.x - b.startX
  const dyAStart = a.y - a.startY
  const dyBStart = b.y - b.startY

  if (dxAStart === 0 && dxBStart === 0 && dyAStart === 0 && dyBStart === 0) {
    return null // neither finger has moved yet — nothing to classify as pan or zoom
  }

  const opposite = Math.abs(sign(dxAStart) - sign(dxBStart)) === 2 || Math.abs(sign(dyAStart) - sign(dyBStart)) === 2
  return { kind: opposite ? 'zoom' : 'pan', contactIds: [a.id, b.id] }
}

function reduce(state, action) {
  switch (action.type) {
    case 'TOUCH_START': {
      const { id, x, y } = action
      if (state.contacts[id]) {
        return { ...state, log: pushLog(state.log, `touch ${id} already tracked, ignored`) }
      }
      const hitTokenId = hitTestToken(state.tokens, x, y)
      const contact = {
        id,
        x, y,
        startX: x, startY: y,
        startTime: state.now,
        distanceTraveled: 0,
        hitTokenId,
        classification: hitTokenId ? 'settling' : 'finger',
        boundTokenId: null,
      }
      const contacts = { ...state.contacts, [id]: contact }
      const next = { ...state, contacts }
      return {
        ...next,
        gesture: deriveGesture(next),
        log: pushLog(state.log, hitTokenId
          ? `touch ${id} start @ (${x},${y}) — on ${hitTokenId}, settling`
          : `touch ${id} start @ (${x},${y}) — free finger`),
      }
    }

    case 'TOUCH_MOVE': {
      const existing = state.contacts[action.id]
      if (!existing) {
        return { ...state, log: pushLog(state.log, `move on unknown touch ${action.id}, ignored`) }
      }
      const { x, y } = action
      const dx = x - existing.x
      const dy = y - existing.y
      const segment = Math.sqrt(dx * dx + dy * dy)
      let contact = { ...existing, x, y, distanceTraveled: existing.distanceTraveled + segment }
      let log = state.log

      if (contact.classification === 'settling') {
        const distFromStart = Math.sqrt((x - contact.startX) ** 2 + (y - contact.startY) ** 2)
        const elapsed = state.now - contact.startTime
        if (distFromStart > state.jitterPx) {
          // Moved too far before settling — this was never a resting mini,
          // it's a finger that happened to land on a token. Never bind it.
          contact = { ...contact, classification: 'finger' }
          log = pushLog(log, `touch ${contact.id} moved ${Math.round(distFromStart)}px before settling — reclassified as finger, ${contact.hitTokenId} not bound`)
        } else if (elapsed >= state.settleWindowMs) {
          contact = { ...contact, classification: 'resting', boundTokenId: contact.hitTokenId }
          log = pushLog(log, `touch ${contact.id} settled for ${elapsed}ms within ${state.jitterPx}px — bound to ${contact.hitTokenId}`)
        }
      }

      const contacts = { ...state.contacts, [contact.id]: contact }
      const next = { ...state, contacts }
      return { ...next, gesture: deriveGesture(next), log }
    }

    case 'TOUCH_END': {
      const existing = state.contacts[action.id]
      if (!existing) {
        return { ...state, log: pushLog(state.log, `end on unknown touch ${action.id}, ignored`) }
      }
      const { [action.id]: _removed, ...contacts } = state.contacts
      const next = { ...state, contacts }
      return {
        ...next,
        gesture: deriveGesture(next),
        log: pushLog(state.log, `touch ${action.id} end (was ${existing.classification})`),
      }
    }

    // Clock tick — a 'settling' contact that has stayed within the jitter
    // radius long enough, without any TOUCH_MOVE arriving to check it
    // (a truly resting mini can go many frames with zero touchmove events),
    // still needs to graduate to 'resting'. TOUCH_MOVE checks the window on
    // motion; TICK checks it on the passage of time alone.
    case 'TICK': {
      const now = state.now + action.deltaMs
      let changed = false
      let log = state.log
      const contacts = { ...state.contacts }
      for (const id of Object.keys(contacts)) {
        const contact = contacts[id]
        if (contact.classification === 'settling' && now - contact.startTime >= state.settleWindowMs) {
          contacts[id] = { ...contact, classification: 'resting', boundTokenId: contact.hitTokenId }
          log = pushLog(log, `touch ${id} settled for ${state.settleWindowMs}ms without moving — bound to ${contact.hitTokenId}`)
          changed = true
        }
      }
      const next = { ...state, now, contacts }
      return changed ? { ...next, gesture: deriveGesture(next), log } : next
    }

    case 'SET_TUNING': {
      const { settleWindowMs, jitterPx } = action
      return {
        ...state,
        settleWindowMs: settleWindowMs ?? state.settleWindowMs,
        jitterPx: jitterPx ?? state.jitterPx,
        log: pushLog(state.log, `tuning changed — settleWindowMs=${settleWindowMs ?? state.settleWindowMs}, jitterPx=${jitterPx ?? state.jitterPx}`),
      }
    }

    case 'RESET': {
      return initialState({ settleWindowMs: state.settleWindowMs, jitterPx: state.jitterPx, tokens: state.tokens })
    }

    default:
      return state
  }
}

function restingContacts(state) {
  return Object.values(state.contacts).filter(c => c.classification === 'resting')
}

function fingerContacts(state) {
  return Object.values(state.contacts).filter(c => c.classification === 'finger')
}

const MiniVsZoomClassifier = { initialState, reduce, hitTestToken, restingContacts, fingerContacts }

if (typeof module !== 'undefined' && module.exports) {
  module.exports = MiniVsZoomClassifier
}
if (typeof window !== 'undefined') {
  window.MiniVsZoomClassifier = MiniVsZoomClassifier
}
