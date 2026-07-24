// PROTOTYPE — pure helpers for the overflow-ceiling ambient indicators (#15)
// Throwaway — do not merge into master.
//
// No DOM, no timers — same "pure reducer" split as classifier.js (#8) and
// touchState.prototype.js (#5). harness.html owns rendering per variant.

function tokensInViewport(tokens, view) {
  // view: { offsetX, offsetY, width, height, scale } — world-space viewport rect.
  const left = view.offsetX;
  const top = view.offsetY;
  const right = left + view.width / view.scale;
  const bottom = top + view.height / view.scale;
  return tokens.filter((t) => t.x >= left && t.x <= right && t.y >= top && t.y <= bottom);
}

// #12's decision: quiet by default, prominent once count >= maxTouchPoints - 2.
// Binary by design — not a multi-step severity ramp — to match that decision as ticketed.
function isProminent(count, threshold) {
  if (threshold == null || threshold < 0) return false;
  return count >= threshold;
}

function touchCentroid(touches) {
  // touches: [{ x, y }] in screen space.
  if (!touches.length) return null;
  let sx = 0;
  let sy = 0;
  for (const t of touches) {
    sx += t.x;
    sy += t.y;
  }
  return { x: sx / touches.length, y: sy / touches.length };
}

// Smallest screen-space radius that encloses every active touch around its centroid,
// used by Variant C to size the live-contact ring to where the hands actually are.
function touchBoundingRadius(touches, centroid) {
  if (!touches.length || !centroid) return 0;
  let max = 0;
  for (const t of touches) {
    const dx = t.x - centroid.x;
    const dy = t.y - centroid.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > max) max = d;
  }
  return max;
}

if (typeof module !== 'undefined') {
  module.exports = { tokensInViewport, isProminent, touchCentroid, touchBoundingRadius };
}
