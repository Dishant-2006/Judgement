const test = require("node:test");
const assert = require("node:assert");
const { Card, SUITS } = require("../server/game/Card");
const {
  validateCardPlay,
  determineTrickWinner,
} = require("../server/game/rules");

test("Trick - follow-suit enforcement", () => {
  const hand = [
    new Card(SUITS.SPADES, "2"),
    new Card(SUITS.SPADES, "K"),
    new Card(SUITS.HEARTS, "5"),
  ];

  const leadSuit = SUITS.SPADES;

  // Attempting to play HEARTS_5 when holding SPADES -> INVALID
  const invalidPlay = validateCardPlay(hand, "HEARTS_5", leadSuit);
  assert.strictEqual(invalidPlay.valid, false);
  assert.match(invalidPlay.error, /must follow suit/i);

  // Playing SPADES_K -> VALID
  const validPlay = validateCardPlay(hand, "SPADES_K", leadSuit);
  assert.strictEqual(validPlay.valid, true);

  // When player has no lead suit cards:
  const handNoSpades = [
    new Card(SUITS.CLUBS, "A"),
    new Card(SUITS.HEARTS, "5"),
  ];
  const offSuitPlay = validateCardPlay(handNoSpades, "HEARTS_5", leadSuit);
  assert.strictEqual(offSuitPlay.valid, true);

  // When leading (no lead suit established yet):
  const leadPlay = validateCardPlay(hand, "HEARTS_5", null);
  assert.strictEqual(leadPlay.valid, true);
});

test("Trick - winner determination without trump", () => {
  const trumpSuit = SUITS.HEARTS;
  const leadSuit = SUITS.CLUBS;

  const plays = [
    { playerId: "A", card: new Card(SUITS.CLUBS, "7") },
    { playerId: "B", card: new Card(SUITS.CLUBS, "K") },
    { playerId: "C", card: new Card(SUITS.DIAMONDS, "A") }, // Off-suit non-trump
    { playerId: "D", card: new Card(SUITS.CLUBS, "10") },
  ];

  const winner = determineTrickWinner(plays, trumpSuit, leadSuit);
  assert.strictEqual(
    winner.playerId,
    "B",
    "Highest club (K) should win when no trump is played",
  );
});

test("Trick - trump beats lead suit", () => {
  const trumpSuit = SUITS.HEARTS;
  const leadSuit = SUITS.CLUBS;

  const plays = [
    { playerId: "A", card: new Card(SUITS.CLUBS, "7") },
    { playerId: "B", card: new Card(SUITS.CLUBS, "K") },
    { playerId: "C", card: new Card(SUITS.HEARTS, "3") }, // Trump card!
    { playerId: "D", card: new Card(SUITS.CLUBS, "A") },
  ];

  const winner = determineTrickWinner(plays, trumpSuit, leadSuit);
  assert.strictEqual(winner.playerId, "C", "Trump ♥3 should beat high club ♣A");
});

test("Trick - highest trump wins when multiple trumps played", () => {
  const trumpSuit = SUITS.HEARTS;
  const leadSuit = SUITS.SPADES;

  const plays = [
    { playerId: "A", card: new Card(SUITS.SPADES, "A") },
    { playerId: "B", card: new Card(SUITS.HEARTS, "4") }, // Trump 4
    { playerId: "C", card: new Card(SUITS.HEARTS, "J") }, // Trump J
    { playerId: "D", card: new Card(SUITS.HEARTS, "8") }, // Trump 8
  ];

  const winner = determineTrickWinner(plays, trumpSuit, leadSuit);
  assert.strictEqual(winner.playerId, "C", "Highest trump ♥J should win");
});
