// PROTOTYPE — pure helpers for the overflow-ceiling ambient indicators (#15)
// Throwaway — do not merge into master.
//
// No DOM, no timers — same "pure reducer" split as classifier.js (#8) and
// touchState.prototype.js (#5). harness.html owns rendering.

function tokensInViewport(tokens, view) {
  // view: { offsetX, offsetY, width, height, scale } — world-space viewport rect.
  const left = view.offsetX;
  const top = view.offsetY;
  const right = left + view.width / view.scale;
  const bottom = top + view.height / view.scale;
  return tokens.filter((t) => t.x >= left && t.x <= right && t.y >= top && t.y <= bottom);
}

// Extends #12's binary "prominent once count >= maxTouchPoints - 2" into three bands,
// each independently tunable by headroom (maxTouchPoints - count):
//   plenty      — headroom > warnHeadroom
//   moderate    — warnHeadroom >= headroom > criticalHeadroom  (default warnHeadroom=2 matches #12's original trigger point)
//   running-out — headroom <= criticalHeadroom
function proximityBand(count, maxTouchPoints, warnHeadroom, criticalHeadroom) {
  if (maxTouchPoints == null || maxTouchPoints < 0) return 'plenty';
  const headroom = maxTouchPoints - count;
  if (headroom <= criticalHeadroom) return 'running-out';
  if (headroom <= warnHeadroom) return 'moderate';
  return 'plenty';
}

if (typeof module !== 'undefined') {
  module.exports = { tokensInViewport, proximityBand };
}
