// PROTOTYPE — throwaway shell around this class, see index.html and README.md.
// This class itself is the part meant to survive: pure, no DOM, no console.
// It classifies a second touch's path *relative to a moving anchor* (the
// first, already-bound touch) as either a half-circle "summon menu" gesture,
// or something to reject (accidental brush, radial pinch-like pull, wobble).

class HalfCircleGestureRecognizer {
  constructor({
    anchor,                     // {x, y} — caller mutates this if the anchor (bound token) is being dragged concurrently
    sweepThresholdDeg = 90,     // cumulative signed sweep required to count as "a half circle" — lowered from 140
                                // after live testing showed real one-handed sweeps rarely clear 140 (see README).
    minRadiusPx = 28,           // ignore angle while the second touch is this close to the anchor (no reliable bearing).
                                // Placeholder value only — where a *deliberate* tight sweep (finger brushing right
                                // against the token) shades into "too close to have a reliable bearing" depends on
                                // real touch hardware (contact-patch size, minimum distinguishable separation between
                                // two simultaneous touch points) and hand ergonomics. Not decidable from mouse/synthetic
                                // input; needs on-device testing with real fingers (see follow-up task ticket).
    reversalToleranceDeg = 30,  // small direction flips within this tolerance don't reset the sweep (finger tremor) —
                                // widened from 18 after live testing showed natural sweeps wobble more than that
    minSamples = 6,             // guards against a single fast flick registering as a deliberate sweep
  } = {}) {
    this.anchor = anchor
    this.sweepThresholdDeg = sweepThresholdDeg
    this.minRadiusPx = minRadiusPx
    this.reversalToleranceDeg = reversalToleranceDeg
    this.minSamples = minSamples
    this.reset()
  }

  reset() {
    this.phase = 'idle' // 'idle' | 'tracking' | 'arc-detected' | 'rejected'
    this.samples = []
    this.lastAngle = null
    this.lastRadius = 0
    this.sweepDeg = 0
    this.totalUnsignedSweepDeg = 0
    this.direction = 0
    this.rejectReason = null
    this.result = null
  }

  start(point) {
    this.reset()
    this.phase = 'tracking'
    this._sample(point)
    return this.snapshot()
  }

  move(point) {
    if (this.phase !== 'tracking') return this.snapshot()
    this._sample(point)
    return this.snapshot()
  }

  end(point) {
    if (this.phase !== 'tracking') return this.snapshot()
    this._sample(point)
    if (this.lastRadius < this.minRadiusPx) {
      this.phase = 'rejected'
      this.rejectReason = 'too-small'
    } else if (this.samples.length < this.minSamples) {
      this.phase = 'rejected'
      this.rejectReason = 'too-few-samples'
    } else if (Math.abs(this.sweepDeg) < this.sweepThresholdDeg) {
      this.phase = 'rejected'
      this.rejectReason = 'insufficient-sweep'
    } else {
      this.phase = 'arc-detected'
      this.result = { orientationDeg: this._angleOf(point), sweepDeg: this.sweepDeg }
    }
    return this.snapshot()
  }

  // Anchor touch itself was lost (TOUCH_CANCEL) — abort regardless of progress so far.
  cancel(reason = 'anchor-lost') {
    if (this.phase === 'tracking') {
      this.phase = 'rejected'
      this.rejectReason = reason
    }
    return this.snapshot()
  }

  _radius(p) {
    return Math.hypot(p.x - this.anchor.x, p.y - this.anchor.y)
  }

  _angleOf(p) {
    return Math.atan2(p.y - this.anchor.y, p.x - this.anchor.x) * 180 / Math.PI
  }

  _sample(point) {
    this.samples.push(point)
    const r = this._radius(point)
    this.lastRadius = r
    if (r < this.minRadiusPx) {
      // Too close to the anchor for a stable bearing — don't let noise here count as rotation.
      this.lastAngle = null
      return
    }

    const angle = this._angleOf(point)
    if (this.lastAngle == null) {
      this.lastAngle = angle
      return
    }

    let delta = angle - this.lastAngle
    delta = ((delta + 180) % 360 + 360) % 360 - 180 // normalize to (-180, 180]
    this.lastAngle = angle

    const deltaDir = Math.sign(delta)
    if (deltaDir === 0) return

    if (this.direction !== 0 && deltaDir !== this.direction && Math.abs(delta) > this.reversalToleranceDeg) {
      // Genuine direction reversal (not tremor) — start counting fresh in the new direction.
      this.sweepDeg = delta
      this.direction = deltaDir
    } else {
      this.sweepDeg += delta
      this.direction = deltaDir
    }
    this.totalUnsignedSweepDeg += Math.abs(delta)
  }

  snapshot() {
    return {
      phase: this.phase,
      samples: this.samples.length,
      radius: Math.round(this.lastRadius),
      sweepDeg: Math.round(this.sweepDeg * 10) / 10,
      totalUnsignedSweepDeg: Math.round(this.totalUnsignedSweepDeg * 10) / 10,
      wouldOpen: this.phase === 'tracking' && Math.abs(this.sweepDeg) >= this.sweepThresholdDeg && this.lastRadius >= this.minRadiusPx,
      rejectReason: this.rejectReason,
      result: this.result,
    }
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = HalfCircleGestureRecognizer
}
