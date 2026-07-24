// PROTOTYPE — throwaway terminal driver for touchState.prototype.js.
// Run: npm run prototype:touch-state
//
// Simulates raw touch events against the pure reducer so we can push the
// multi-contact state model through cases that are hard to reason about on
// paper: two independent drags at once, a contact going stationary mid-drag,
// a cancelled contact whose token has to sit "held" until recovery, etc.
//
// Token binding is supplied by hand at `start` — standing in for whatever
// ticket #8's hit-test/classifier will decide for real.

const readline = require('readline')
const { initialState, reduce, unboundActiveContacts } = require('./touchState.prototype')

let state = initialState()

const CLEAR = '\x1b[2J\x1b[H'
const BOLD = s => `\x1b[1m${s}\x1b[0m`
const DIM = s => `\x1b[2m${s}\x1b[0m`

function render() {
  process.stdout.write(CLEAR)
  console.log(BOLD('touchState prototype — Multitouch20 ticket #5\n'))

  console.log(BOLD('tokens'))
  for (const token of Object.values(state.tokens)) {
    console.log(`  ${token.id.padEnd(8)} x=${token.x.toString().padStart(4)} y=${token.y.toString().padStart(4)}`)
  }

  console.log('')
  console.log(BOLD('contacts'))
  const contacts = Object.values(state.contacts)
  if (contacts.length === 0) {
    console.log(DIM('  (none)'))
  } else {
    for (const c of contacts) {
      const age = state.now - c.startTime
      const idle = state.now - c.lastMoveTime
      const tag = c.phase === 'lost' ? '\x1b[31mLOST\x1b[0m' : '\x1b[32mactive\x1b[0m'
      console.log(
        `  #${String(c.id).padEnd(4)} ${tag.padEnd(18)} ` +
        `bound=${(c.boundTokenId || DIM('none')).toString().padEnd(8)} ` +
        `pos=(${c.x},${c.y}) dist=${c.distanceTraveled.toFixed(1)} ` +
        DIM(`age=${age}ms idle=${idle}ms`)
      )
    }
  }

  const unbound = unboundActiveContacts(state)
  console.log('')
  console.log(DIM(`unbound active contacts right now: ${unbound.length} ${unbound.length >= 2 ? '(pan/zoom candidate — ticket #8 territory)' : ''}`))

  console.log('')
  console.log(DIM(`virtual clock: ${state.now}ms`))
  console.log('')
  console.log(BOLD('recent'))
  for (const line of state.log) {
    console.log(DIM('  ' + line))
  }

  console.log('')
  console.log(BOLD('commands'))
  console.log(`  ${BOLD('start <touch> [token]')}   e.g. "start 1 tokenA" or "start 2" (unbound)`)
  console.log(`  ${BOLD('move <touch> <dx> <dy>')}  e.g. "move 1 5 0"`)
  console.log(`  ${BOLD('end <touch>')}             e.g. "end 1"`)
  console.log(`  ${BOLD('cancel <touch>')}          simulate touchcancel (contact lost)`)
  console.log(`  ${BOLD('reassign <lost> <touch> <x> <y>')}  adopt a lost contact's token onto a new touch`)
  console.log(`  ${BOLD('clear <touch>')}           drop a lost-contact record`)
  console.log(`  ${BOLD('tick [ms]')}               advance the virtual clock (default 100)`)
  console.log(`  ${BOLD('reset')}  /  ${BOLD('quit')}`)
  console.log('')
  process.stdout.write('> ')
}

function dispatch(action) {
  state = reduce(state, action)
}

function handleLine(line) {
  const [cmd, ...args] = line.trim().split(/\s+/)
  switch (cmd) {
    case 'start':
      dispatch({ type: 'TOUCH_START', id: args[0], x: 0, y: 0, hitTokenId: args[1] || null })
      break
    case 'move':
      dispatch({ type: 'TOUCH_MOVE', id: args[0], dx: Number(args[1]) || 0, dy: Number(args[2]) || 0 })
      break
    case 'end':
      dispatch({ type: 'TOUCH_END', id: args[0] })
      break
    case 'cancel':
      dispatch({ type: 'TOUCH_CANCEL', id: args[0] })
      break
    case 'reassign':
      dispatch({ type: 'REASSIGN_LOST', fromId: args[0], toId: args[1], x: Number(args[2]) || 0, y: Number(args[3]) || 0 })
      break
    case 'clear':
      dispatch({ type: 'CLEAR_LOST', id: args[0] })
      break
    case 'tick':
      dispatch({ type: 'TICK', deltaMs: Number(args[0]) || 100 })
      break
    case 'reset':
      state = initialState()
      break
    case 'quit':
    case 'q':
      rl.close()
      return
    case '':
      break
    default:
      state = { ...state, log: state.log.concat(`unknown command: ${line}`) }
  }
  render()
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: false })
render()
rl.on('line', handleLine)
rl.on('close', () => {
  console.log('\nbye')
  process.exit(0)
})
