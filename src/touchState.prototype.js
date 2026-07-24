// PROTOTYPE — throwaway. Answers wayfinder ticket #5 (Multitouch20 spec map, #1):
// "what should the touch-handling architecture look like for tracking multiple
// independent, simultaneous touch contacts, each able to drag its own Roll20
// token — replacing Touch20's current single-`activeMouseDown` model?"
//
// Pure reducer, no I/O. Driven by src/touchState.prototype.tui.js.
//
// Design: today's src/main.js keeps ONE global `activeMouseDown` plus
// `lastPositions`/`startPositions` maps that are only used to COUNT touches
// (1 = drag/long-press, 2 = pan/zoom). This reducer replaces that with a
// per-contact map, so each touch independently owns its own lifecycle and
// (optionally) its own bound token, and N of them can be mid-drag at once.
//
// Token binding is NOT computed here — hit-testing / mini-vs-finger
// classification is ticket #8's job (research/touch-api-mini-detection
// found no portable hardware signal for it; the real implementation will
// hit-test contact position against token geometry). This reducer just
// accepts a `hitTokenId` at TOUCH_START and tracks whatever it's given,
// so the state model can be validated independently of that decision.
//
// `phase: 'lost'` contacts are deliberately kept in state (not deleted) on
// TOUCH_CANCEL, still holding their boundTokenId — that's the hook ticket #7
// (touch-lost recovery) needs: the token's last-known contact must survive
// long enough for a recovery UI to reassign or delete it.

function initialState() {
  return {
    contacts: {},
    tokens: {
      tokenA: { id: 'tokenA', x: 0, y: 0 },
      tokenB: { id: 'tokenB', x: 0, y: 0 },
      tokenC: { id: 'tokenC', x: 0, y: 0 },
    },
    now: 0,
    log: [],
  }
}

function pushLog(log, message) {
  const next = log.concat(message)
  return next.length > 6 ? next.slice(next.length - 6) : next
}

function reduce(state, action) {
  switch (action.type) {
    case 'TOUCH_START': {
      const { id, x, y, hitTokenId } = action
      if (state.contacts[id] && state.contacts[id].phase === 'active') {
        return { ...state, log: pushLog(state.log, `touch ${id} already active, ignored`) }
      }
      const contact = {
        id,
        phase: 'active',
        boundTokenId: hitTokenId || null,
        startX: x,
        startY: y,
        x,
        y,
        startTime: state.now,
        lastMoveTime: state.now,
        distanceTraveled: 0,
      }
      return {
        ...state,
        contacts: { ...state.contacts, [id]: contact },
        log: pushLog(state.log, hitTokenId
          ? `touch ${id} start @ (${x},${y}) — bound to ${hitTokenId}`
          : `touch ${id} start @ (${x},${y}) — unbound`),
      }
    }

    case 'TOUCH_MOVE': {
      const existing = state.contacts[action.id]
      if (!existing || existing.phase !== 'active') {
        return { ...state, log: pushLog(state.log, `move on unknown/inactive touch ${action.id}, ignored`) }
      }
      const nx = existing.x + action.dx
      const ny = existing.y + action.dy
      const segment = Math.sqrt(action.dx * action.dx + action.dy * action.dy)
      const contact = {
        ...existing,
        x: nx,
        y: ny,
        lastMoveTime: state.now,
        distanceTraveled: existing.distanceTraveled + segment,
      }

      let tokens = state.tokens
      if (contact.boundTokenId && tokens[contact.boundTokenId]) {
        // Positional binding: the bound token moves by exactly this contact's
        // delta, independent of every other contact's motion.
        const token = tokens[contact.boundTokenId]
        tokens = {
          ...tokens,
          [contact.boundTokenId]: { ...token, x: token.x + action.dx, y: token.y + action.dy },
        }
      }

      return {
        ...state,
        contacts: { ...state.contacts, [action.id]: contact },
        tokens,
        log: pushLog(state.log, `touch ${action.id} move -> (${nx},${ny})`),
      }
    }

    case 'TOUCH_END': {
      const existing = state.contacts[action.id]
      if (!existing || existing.phase !== 'active') {
        return { ...state, log: pushLog(state.log, `end on unknown/inactive touch ${action.id}, ignored`) }
      }
      const { [action.id]: _removed, ...rest } = state.contacts
      return {
        ...state,
        contacts: rest,
        log: pushLog(state.log, existing.boundTokenId
          ? `touch ${action.id} end — released ${existing.boundTokenId} at (${existing.x},${existing.y})`
          : `touch ${action.id} end — unbound contact released`),
      }
    }

    case 'TOUCH_CANCEL': {
      const existing = state.contacts[action.id]
      if (!existing || existing.phase !== 'active') {
        return { ...state, log: pushLog(state.log, `cancel on unknown/inactive touch ${action.id}, ignored`) }
      }
      // Unlike TOUCH_END, the contact is NOT removed: it survives as `lost`
      // still carrying boundTokenId, for ticket #7's recovery flow to act on.
      const contact = { ...existing, phase: 'lost' }
      return {
        ...state,
        contacts: { ...state.contacts, [action.id]: contact },
        log: pushLog(state.log, `touch ${action.id} CANCELLED — ${existing.boundTokenId || '(unbound)'} contact lost, held for recovery`),
      }
    }

    case 'REASSIGN_LOST': {
      const lost = state.contacts[action.fromId]
      if (!lost || lost.phase !== 'lost') {
        return { ...state, log: pushLog(state.log, `reassign: ${action.fromId} is not a lost contact, ignored`) }
      }
      if (state.contacts[action.toId] && state.contacts[action.toId].phase === 'active') {
        return { ...state, log: pushLog(state.log, `reassign: touch ${action.toId} already active, ignored`) }
      }
      const { [action.fromId]: _removed, ...rest } = state.contacts
      const contact = {
        ...lost,
        id: action.toId,
        phase: 'active',
        x: action.x,
        y: action.y,
        startX: action.x,
        startY: action.y,
        lastMoveTime: state.now,
      }
      return {
        ...state,
        contacts: { ...rest, [action.toId]: contact },
        log: pushLog(state.log, `touch ${action.toId} adopted lost contact from ${action.fromId} — ${lost.boundTokenId} reassigned`),
      }
    }

    case 'CLEAR_LOST': {
      const lost = state.contacts[action.id]
      if (!lost || lost.phase !== 'lost') {
        return { ...state, log: pushLog(state.log, `clear: ${action.id} is not a lost contact, ignored`) }
      }
      const { [action.id]: _removed, ...rest } = state.contacts
      return {
        ...state,
        contacts: rest,
        log: pushLog(state.log, `touch ${action.id} lost-contact record cleared (token ${lost.boundTokenId} left in place)`),
      }
    }

    case 'TICK': {
      return { ...state, now: state.now + action.deltaMs }
    }

    case 'RESET': {
      return initialState()
    }

    default:
      return state
  }
}

// Derived selectors — the kind of thing ticket #8 (pan/zoom conflict) will
// need: which active contacts are unbound right now, and how "quiet"
// (stationary) each one has been. Kept here, next to the state it reads,
// but not wired into TOUCH_MOVE itself — classification stays out of scope.
function activeContacts(state) {
  return Object.values(state.contacts).filter(c => c.phase === 'active')
}

function unboundActiveContacts(state) {
  return activeContacts(state).filter(c => !c.boundTokenId)
}

module.exports = { initialState, reduce, activeContacts, unboundActiveContacts }
