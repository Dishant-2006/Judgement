const test = require("node:test");
const assert = require("node:assert");
const { Deck } = require("../server/game/Deck");
const { SUITS, RANKS } = require("../server/game/Card");

test("Deck - standard 52-card deck properties", () => {
  const deck = new Deck();
  assert.strictEqual(
    deck.cards.length,
    52,
    "Deck should contain exactly 52 cards",
  );

  const cardIds = new Set(deck.cards.map((c) => c.id));
  assert.strictEqual(cardIds.size, 52, "All 52 cards must have unique IDs");

  for (const suit of Object.values(SUITS)) {
    const suitCards = deck.cards.filter((c) => c.suit === suit);
    assert.strictEqual(
      suitCards.length,
      13,
      `Deck should have 13 cards of suit ${suit}`,
    );
  }

  for (const rank of RANKS) {
    const rankCards = deck.cards.filter((c) => c.rank === rank);
    assert.strictEqual(
      rankCards.length,
      4,
      `Deck should have 4 cards of rank ${rank}`,
    );
  }
});

test("Deck - Fisher-Yates shuffle changes order and preserves 52 cards", () => {
  const deck1 = new Deck();
  const originalOrder = deck1.cards.map((c) => c.id);

  deck1.shuffle();
  const shuffledOrder = deck1.cards.map((c) => c.id);

  assert.strictEqual(shuffledOrder.length, 52);
  // It is statistically virtually impossible for a 52 card shuffle to match original unshuffled order
  assert.notDeepStrictEqual(shuffledOrder, originalOrder);
});

test("Deck - deal distributes correct number of cards without duplicates", () => {
  const deck = new Deck().shuffle();
  const playerCount = 4;
  const cardsPerPlayer = 5;

  const hands = deck.deal(playerCount, cardsPerPlayer);
  assert.strictEqual(hands.length, 4);

  const dealtCards = [];
  for (const hand of hands) {
    assert.strictEqual(hand.length, 5);
    for (const card of hand) {
      dealtCards.push(card.id);
    }
  }

  const uniqueDealt = new Set(dealtCards);
  assert.strictEqual(
    uniqueDealt.size,
    20,
    "All dealt cards must be unique across all hands",
  );
  assert.strictEqual(
    deck.remaining,
    32,
    "Remaining deck size should be 52 - 20 = 32",
  );
});
