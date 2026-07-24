// PROTOTYPE — throwaway shell around this module, see harness.html and README.md.
// This module itself is the part meant to survive: pure, no DOM, no timers of its own.
//
// Answers wayfinder ticket #7 (Multitouch20 spec map, #1):
// "When a touch bound to a token is unexpectedly lost (mini picked up or
// bumped), what recovery flow surfaces a contextual menu (delete the token,
// or reassign it to another touch point) WITHOUT firing on a brief/
// incidental contact loss?"
//
// Confirmed live on real touch hardware: touchcancel cannot be triggered by
// any real interaction — touchend is the only signal a bound contact ever
// produces on release, whether the loss was an accidental bump or a
// deliberate pick-up-and-move. There's no event-level way to tell those
// apart, so every touchend on a bound contact runs through this same flow
// (this corrects #5's original assumption that touchend was a separate,
// immediate "deliberate release" case — see #7's resolution).
//
// Builds on #5's contacts-map state model (src/touchState.prototype.js).
// This module decides what happens once a bound contact's touch ends: a
// grace period during which a reappearing touch near the same spot heals
// silently (no menu ever shown — this covers both an incidental bump and a
// deliberate reposition set back down promptly), and only past that grace
// period does a recovery menu (reassign / delete) actually appear.
//
// One `record` per token currently going through recovery, keyed by tokenId.

function initialState() {
  return { records: {}, log: [] }
}

function pushLog(log, message) {
  const next = log.concat(message)
  return next.length > 6 ? next.slice(next.length - 6) : next
}

function reduce(state, action) {
  switch (action.type) {
    // A bound contact just went TOUCH_CANCEL. Start the grace period —
    // no menu yet. `position` is the contact's last known point, used both
    // to render the (eventual) menu there and as the heal radius's center.
    case 'CONTACT_LOST': {
      const { tokenId, contactId, position, now, graceMs = 500, healRadiusPx = 60 } = action
      if (state.records[tokenId]) {
        // Already recovering this token (shouldn't normally happen — one
        // bound contact per token) — ignore rather than clobber.
        return { ...state, log: pushLog(state.log, `${tokenId} already recovering, ignored`) }
      }
      const record = {
        tokenId,
        contactId,
        position,
        lostAt: now,
        graceMs,
        healRadiusPx,
        phase: 'grace', // 'grace' -> 'menu' -> 'awaiting-reassign' | resolved (deleted from records)
      }
      return {
        ...state,
        records: { ...state.records, [tokenId]: record },
        log: pushLog(state.log, `${tokenId} contact lost @ (${position.x},${position.y}) — grace period started (${graceMs}ms)`),
      }
    }

    // A new touch appeared. If it lands near a token still in its grace
    // period, that's read as "the mini was set back down" — heal silently,
    // no menu ever shown. If a token is already past grace and waiting on
    // an explicit reassign choice, ANY new touch resolves that (the user is
    // deliberately picking where the mini goes now, so no radius gate).
    case 'TOUCH_START': {
      const { contactId, position } = action
      for (const tokenId of Object.keys(state.records)) {
        const record = state.records[tokenId]
        if (record.phase === 'grace') {
          const dx = position.x - record.position.x
          const dy = position.y - record.position.y
          const dist = Math.sqrt(dx * dx + dy * dy)
          if (dist <= record.healRadiusPx) {
            const { [tokenId]: _removed, ...rest } = state.records
            return {
              ...state,
              records: rest,
              log: pushLog(state.log, `${tokenId} healed silently — touch ${contactId} reappeared ${Math.round(dist)}px away during grace period, no menu shown`),
            }
          }
        } else if (record.phase === 'awaiting-reassign') {
          const { [tokenId]: _removed, ...rest } = state.records
          return {
            ...state,
            records: rest,
            log: pushLog(state.log, `${tokenId} reassigned to touch ${contactId} — recovery menu resolved`),
          }
        }
      }
      return state
    }

    // Clock tick — escalate any record whose grace period has elapsed from
    // silent-heal-eligible to menu-visible.
    case 'TICK': {
      const { now } = action
      let changed = false
      const records = { ...state.records }
      let log = state.log
      for (const tokenId of Object.keys(records)) {
        const record = records[tokenId]
        if (record.phase === 'grace' && now - record.lostAt >= record.graceMs) {
          records[tokenId] = { ...record, phase: 'menu' }
          log = pushLog(log, `${tokenId} grace period elapsed — recovery menu shown`)
          changed = true
        }
      }
      return changed ? { ...state, records, log } : state
    }

    // User tapped "Reassign" on the menu — wait for the next touch to land
    // anywhere; that's handled by TOUCH_START above.
    case 'MENU_SELECT_REASSIGN': {
      const record = state.records[action.tokenId]
      if (!record || record.phase !== 'menu') return state
      return {
        ...state,
        records: { ...state.records, [action.tokenId]: { ...record, phase: 'awaiting-reassign' } },
        log: pushLog(state.log, `${action.tokenId} — awaiting a touch to reassign to`),
      }
    }

    // User tapped "Delete" on the menu — token and recovery record both gone.
    case 'MENU_SELECT_DELETE': {
      const record = state.records[action.tokenId]
      if (!record || record.phase !== 'menu') return state
      const { [action.tokenId]: _removed, ...rest } = state.records
      return { ...state, records: rest, log: pushLog(state.log, `${action.tokenId} deleted from recovery menu`) }
    }

    case 'RESET': {
      return initialState()
    }

    default:
      return state
  }
}

function msRemaining(record, now) {
  if (record.phase !== 'grace') return 0
  return Math.max(0, record.graceMs - (now - record.lostAt))
}

function recordsInGrace(state) {
  return Object.values(state.records).filter(r => r.phase === 'grace')
}

function recordsShowingMenu(state) {
  return Object.values(state.records).filter(r => r.phase === 'menu' || r.phase === 'awaiting-reassign')
}

const RecoveryFlow = { initialState, reduce, msRemaining, recordsInGrace, recordsShowingMenu }

if (typeof module !== 'undefined' && module.exports) {
  module.exports = RecoveryFlow
}
if (typeof window !== 'undefined') {
  window.RecoveryFlow = RecoveryFlow
}
