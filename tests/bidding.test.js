const test = require("node:test");
const assert = require("node:assert");
const { validateBid } = require("../server/game/rules");

test("Bidding - valid range bids", () => {
  const cardsPerPlayer = 4;
  const currentBids = [1, 0];

  // Non-last bidder can bid anything 0..4
  assert.strictEqual(
    validateBid(0, cardsPerPlayer, currentBids, false).valid,
    true,
  );
  assert.strictEqual(
    validateBid(3, cardsPerPlayer, currentBids, false).valid,
    true,
  );
  assert.strictEqual(
    validateBid(4, cardsPerPlayer, currentBids, false).valid,
    true,
  );

  // Invalid: negative or over max cards
  assert.strictEqual(
    validateBid(-1, cardsPerPlayer, currentBids, false).valid,
    false,
  );
  assert.strictEqual(
    validateBid(5, cardsPerPlayer, currentBids, false).valid,
    false,
  );
  assert.strictEqual(
    validateBid(1.5, cardsPerPlayer, currentBids, false).valid,
    false,
  );
  assert.strictEqual(
    validateBid("2", cardsPerPlayer, currentBids, false).valid,
    false,
  );
});

test("Bidding - special rule: sum(all bids) !== cardsPerPlayer for last bidder", () => {
  const cardsPerPlayer = 3;
  // Bids so far: A=1, B=0, C=1 (sum = 2)
  const currentBids = [1, 0, 1];
  const isLastBidder = true;

  // Total would be 2 + 1 = 3 (EQUALS cardsPerPlayer) -> INVALID!
  const invalidBid = validateBid(1, cardsPerPlayer, currentBids, isLastBidder);
  assert.strictEqual(
    invalidBid.valid,
    false,
    "Last bidder cannot make total sum equal cardsPerPlayer",
  );
  assert.match(invalidBid.error, /cannot equal 3/i);

  // Total would be 2 + 0 = 2 -> VALID
  assert.strictEqual(
    validateBid(0, cardsPerPlayer, currentBids, isLastBidder).valid,
    true,
  );

  // Total would be 2 + 2 = 4 -> VALID
  assert.strictEqual(
    validateBid(2, cardsPerPlayer, currentBids, isLastBidder).valid,
    true,
  );

  // Total would be 2 + 3 = 5 -> VALID
  assert.strictEqual(
    validateBid(3, cardsPerPlayer, currentBids, isLastBidder).valid,
    true,
  );
});

test("Bidding - non-last bidder is allowed to make partial sum equal cardsPerPlayer", () => {
  const cardsPerPlayer = 3;
  const currentBids = [1, 2]; // Sum is 3
  const isLastBidder = false;

  // 3rd bidder out of 4 bids 0 -> valid because they are NOT the last bidder
  const result = validateBid(0, cardsPerPlayer, currentBids, isLastBidder);
  assert.strictEqual(result.valid, true);
});
