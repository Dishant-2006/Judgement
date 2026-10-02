const test = require("node:test");
const assert = require("node:assert");
const { calculateScore, SCORING_MODES } = require("../server/game/scoring");

test("Scoring - exactBid mode (standard Judgement rule)", () => {
  const mode = SCORING_MODES.EXACT_BID;

  // Exact bid 2 -> 10 + 2 = 12
  assert.strictEqual(calculateScore(2, 2, mode), 12);

  // Exact bid 0 -> 10 + 0 = 10
  assert.strictEqual(calculateScore(0, 0, mode), 10);

  // Failed bid: bid 3, won 2 -> 0
  assert.strictEqual(calculateScore(3, 2, mode), 0);

  // Failed bid: bid 1, won 2 -> 0
  assert.strictEqual(calculateScore(1, 2, mode), 0);
});

test("Scoring - penalty mode", () => {
  const mode = SCORING_MODES.PENALTY;

  assert.strictEqual(calculateScore(2, 2, mode), 12);
  assert.strictEqual(calculateScore(3, 2, mode), -10);
  assert.strictEqual(calculateScore(0, 3, mode), -30);
});
